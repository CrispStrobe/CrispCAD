// SPDX-License-Identifier: BSD-3-Clause
// Section probe (terminal `section`, MCP cad_section_probe, the Section probe dialog): area,
// perimeter and loops of the bodies cut at a plane, and the stack scan for the thinnest section.
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createCadSession,createCommandRunner,identityTransform,parseSectionProbeCommand,setLocale} from '@brickwright/cad-core';
import type {CadSession,SectionProbeHost} from '@brickwright/cad-core';
import {appendPortableRevision} from '@brickwright/cad-history';
import {createGeometryKernel,sectionFrame} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
// @ts-expect-error: plain JavaScript module
import {createCodeHost} from '../apps/mcp/host.mjs';

vi.setConfig({testTimeout:120_000});
let kernel:GeometryKernel;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});},120_000);
afterAll(()=>setLocale('en'));
const host:SectionProbeHost={probe:async(doc,request)=>kernel.probeSections(kernel.evaluate(doc).bodies,request)};
const at=(position:[number,number,number])=>({...identityTransform(),position});

/** A 40 × 40 × 10 base (z 0–10) with a 10 × 10 × 10 neck on top (z 10–20), and a plate with a hole. */
function model(){
 const session=createCadSession();
 const base=session.add({kind:'box',size:[40,40,10]},{name:'Base',transform:at([0,0,5])});
 const neck=session.add({kind:'box',size:[10,10,10]},{name:'Neck',transform:at([0,0,15])});
 const plate=session.addSketchExtrusion({kind:'region',id:'plate',loops:[
  {kind:'outline',id:'outer',points:[[100,0],[140,0],[140,20],[100,20]]},
  {kind:'circle',id:'hole',center:[120,10],radius:4,segments:32},
 ]},{name:'Plate'});
 return {session,base,neck,plate};
}
const probe=(session:CadSession,line:string)=>host.probe(session.state.document,parseSectionProbeCommand(session,line.replace(/^section /,'')).request);

it('measures area, perimeter and loops of each body at a plane',async()=>{
 const {session,base,plate}=model();
 const report=await probe(session,`section z at 5 ${base} ${plate}`);
 expect(report.normal).toEqual([0,0,1]);
 expect(report.offset).toBe(5);
 const [cutBase,cutPlate]=report.bodies;
 expect(cutBase).toMatchObject({id:base,name:'Base',loops:1,holes:0,regions:1});
 expect(cutBase.areaMm2).toBeCloseTo(1600,6);
 expect(cutBase.perimeterMm).toBeCloseTo(160,6);
 // The plate's hole is a 32-gon: 800 mm² less its area, the outline plus its perimeter.
 const polygon=16*32*Math.sin(2*Math.PI/32)/2,side=8*32*Math.sin(Math.PI/32);
 expect(cutPlate).toMatchObject({loops:2,holes:1,regions:1});
 expect(cutPlate.areaMm2).toBeCloseTo(800-polygon,4);
 expect(cutPlate.perimeterMm).toBeCloseTo(120+side,4);
 expect(report.total.areaMm2).toBeCloseTo(cutBase.areaMm2+cutPlate.areaMm2,6);
 expect(report.missed).toEqual([]);
 // A plane above the base misses it; the neck alone is cut.
 const high=await probe(session,'section z at 15');
 expect(high.bodies.map(body=>body.name)).toEqual(['Neck']);
 expect(high.missed.map(body=>body.name)).toEqual(['Base','Extrusion']);
});

it('cuts at any normal and defaults to the middle of the bodies',async()=>{
 const {session,base}=model();
 const diagonal=await probe(session,`section 1,1,0 at 0 ${base}`);
 expect(diagonal.bodies[0].areaMm2).toBeCloseTo(40*Math.SQRT2*10,4);
 expect(diagonal.bodies[0].perimeterMm).toBeCloseTo(2*(40*Math.SQRT2+10),4);
 const middle=await probe(session,`section x ${base}`);
 expect(middle.offset).toBeCloseTo(0,9);
 expect(middle.bodies[0].areaMm2).toBeCloseTo(400,6);
 // A right-handed frame for every normal: u × v = n keeps the loops' orientation.
 for(const normal of [[0,0,1],[0,0,-1],[1,0,0],[0,-1,0],[.3,-.4,.866]] as [number,number,number][]){
  const {u,v,n}=sectionFrame(normal),c=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  c.forEach((value,i)=>expect(value).toBeCloseTo(n[i],12));
 }
 const flipped=await probe(session,`section -z at -5 ${base}`);
 expect(flipped.bodies[0]).toMatchObject({loops:1,holes:0,regions:1});
});

it('finds the thinnest section with a stack scan',async()=>{
 const {session,base,neck}=model();
 const report=await probe(session,`section z scan 10 ${base} ${neck}`);
 expect(report.range).toEqual({min:0,max:20});
 expect(report.scan!.samples.map(sample=>sample.offset)).toEqual([1,3,5,7,9,11,13,15,17,19]);
 expect(report.scan!.thinnest!.areaMm2).toBeCloseTo(100,6);
 expect(report.scan!.thinnest!.offset).toBe(11);
 expect(report.scan!.largest!.areaMm2).toBeCloseTo(1600,6);
});

it('runs as the terminal command, with a canonical invocation, in English and German',async()=>{
 const {session,base}=model(),runner=createCommandRunner(session,{section:host});
 const before=session.state.revision;
 const result=await runner.runAsync(`section z at 5 Base scan 4`);
 expect(result).toMatchObject({command:'section',edited:false,invocation:`section z at 5 scan 4 ${base}`});
 expect(result.output).toContain('Section at z = 5 mm: 1 bodies cut');
 expect(result.output).toContain('Base: area 1600 mm² · perimeter 160 mm · 1 loops (0 holes) · 1 regions');
 expect(result.output).toContain('Thinnest section: 1600 mm² at z = 1.25 mm');
 expect(session.state.revision).toBe(before);
 await expect(createCommandRunner(session).runAsync('section z')).rejects.toThrow('The section probe is not available in this host.');
 expect(()=>runner.run('section z')).toThrow('section cuts the evaluated bodies');
 expect(()=>parseSectionProbeCommand(session,'0,0,0')).toThrow('The section normal must not be zero.');
 expect(()=>parseSectionProbeCommand(session,'z scan 500')).toThrow('Scan between 2 and 200 planes.');
 setLocale('de');
 try{expect((await runner.runAsync('section z at 5 Base')).output).toContain('Base: Fläche 1600 mm² · Umfang 160 mm');}
 finally{setLocale('en');}
});

it('answers cad_section_probe over MCP, read-only',async()=>{
 const {session,base}=model();
 const folder=await mkdtemp(join(tmpdir(),'cad-section-')),path=join(folder,'model.bcad');
 try{
  await writeFile(path,await appendPortableRevision(undefined,session.state.document,'Model'));
  const mcp=await createCodeHost({project:path});
  try{
   const {revision}=await mcp.call('cad_get_model');
   const report=await mcp.call('cad_section_probe',{normal:'z',offset:5,objectIds:[base]});
   expect(report.revision).toBe(revision);
   expect(report.bodies[0].areaMm2).toBeCloseTo(1600,6);
   expect(report.text).toContain('Section at z = 5 mm');
   const scanned=await mcp.call('cad_section_probe',{normal:[0,0,1],scan:10});
   expect(scanned.scan.thinnest.areaMm2).toBeGreaterThan(0);
   await expect(mcp.call('cad_section_probe',{normal:'w'})).rejects.toThrow('Invalid normal');
   const ran=await mcp.call('cad_run_commands',{commands:'section z at 5 Base',expectedRevision:revision});
   expect(ran).toMatchObject({committed:false});
   expect(ran.results[0].output).toContain('Base: area 1600 mm²');
   expect((await mcp.call('cad_get_model')).revision).toBe(revision);
  }finally{await mcp.dispose();}
 }finally{await rm(folder,{recursive:true,force:true});}
});
