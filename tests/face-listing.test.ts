// SPDX-License-Identifier: BSD-3-Clause
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,findCommandSpec,identityTransform,listFaces,parseFacesCommand} from '@brickwright/cad-core';
import type {ExactCommandHost,MateBodyFaces} from '@brickwright/cad-core';
import {createExactBackend,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend();},120000);

const host:ExactCommandHost={run:async request=>runExactRequest(exact,request)};
const rig=()=>{
 const session=createCadSession();
 const box=session.add({kind:'box',size:[20,10,4]},{name:'Plate',transform:{...identityTransform(),position:[0,0,2]}});
 const pin=session.add({kind:'cylinder',radius:3,height:10,segments:48},{name:'Pin',transform:{...identityTransform(),position:[30,0,5]}});
 return {session,box,pin};
};

describe('faces',()=>{
 it('parses bodies, a surface kind and a point',()=>{
  const {session,box}=rig();
  expect(parseFacesCommand(session,'"Plate" --kind Plane --near 1,2,3')).toMatchObject({invocation:`faces ${box} --kind plane --near 1,2,3`,bodies:[box],kind:'plane',near:[1,2,3]});
  expect(parseFacesCommand(session,'').bodies).toEqual([]);
  expect(()=>parseFacesCommand(session,'--near')).toThrow(/Usage: faces/);
  expect(findCommandSpec('faces')).toMatchObject({kernel:'exact',editsModel:false,headless:true});
 });
 it('sorts by distance on the face mesh and falls back to the surface',()=>{
  const plane=(name:string,z:number)=>({name,surface:'plane',area:1,point:[0,0,z] as [number,number,number],normal:[0,0,1] as [number,number,number]});
  const body:MateBodyFaces={id:'b',name:'B',unnamed:0,faces:[plane('b:f0',0),plane('b:f1',10)]};
  const listed=listFaces([body],{near:[0,0,9]})[0];
  expect(listed.faces.map(f=>[f.name,f.distanceMm,f.distanceFrom])).toEqual([['b:f1',1,'surface'],['b:f0',9,'surface']]);
  // A triangle of face 0 far off to the side: the mesh distance wins over the plane's.
  const withMesh:MateBodyFaces={...body,mesh:{positions:new Float32Array([100,0,0,101,0,0,100,1,0]),indices:new Uint32Array([0,1,2]),face:new Int32Array([0])}};
  const measured=listFaces([withMesh],{near:[0,0,0]})[0].faces;
  expect(measured[0]).toMatchObject({name:'b:f1',distanceFrom:'surface'});expect(measured[1]).toMatchObject({name:'b:f0',distanceMm:100,distanceFrom:'mesh'});
  expect(listFaces([body],{kind:'cylinder'})[0].faces).toEqual([]);
  expect(listFaces([body],{limit:1})[0]).toMatchObject({total:2,faces:[{number:1}]});
 });
 it('lists exact faces with stable names, filtered and nearest first, as a registry command',async()=>{
  const {session,box,pin}=rig(),runner=createCommandRunner(session,{exact:host});
  const all=await runner.runAsync('faces');
  expect(all.edited).toBe(false);
  expect(all.output).toMatch(/Plate \([\w-]+\): 6 of 6 faces/);
  const round=await runner.runAsync('faces "Pin" --kind cylinder');
  expect(round.output).toMatch(new RegExp(`${pin}:f\\d+ · cylinder · [\\d.]+ mm² · r 3 mm`));
  const near=await runner.runAsync('faces "Plate" --near 0,0,4.5');
  const first=/\n {2}(\d+): ([\w-]+:f\d+) · plane .* · ([\d.]+) mm away/.exec(near.output!)!;
  expect(first[2].startsWith(box)).toBe(true);expect(Number(first[3])).toBeCloseTo(.5,3);
  expect(near.output).toContain('normal [0, 0, 1]');
  expect(()=>runner.run('faces')).toThrow(/exact kernel/);
 },120000);
});

it('cad_faces lists the same faces over MCP',async()=>{
 const {createCodeHost}=await import('../apps/mcp/host.mjs');
 const mcp=await createCodeHost();
 try{
  const {revision}=await mcp.call('cad_get_model');
  await mcp.call('cad_run_commands',{commands:'box 20,10,4 0,0,2',expectedRevision:revision});
  const listed=await mcp.call('cad_faces',{kind:'plane',near:[0,0,10],limit:2});
  expect(listed.bodies).toHaveLength(1);expect(listed.bodies[0].total).toBe(6);expect(listed.bodies[0].faces).toHaveLength(2);
  expect(listed.bodies[0].faces[0]).toMatchObject({surface:'plane',normal:[0,0,1],distanceFrom:'mesh'});
  expect(listed.bodies[0].faces[0].distanceMm).toBeCloseTo(6,3);
  expect(listed.kernel.id).toBe('smlib');
  await expect(mcp.call('cad_faces',{near:[0,0]})).rejects.toThrow(/Invalid near/);
  // Direction, radius, and box filters on cad_faces and cad_edges (P33).
  const {revision:r2}=await mcp.call('cad_get_model');
  await mcp.call('cad_run_commands',{commands:'cylinder 3 10 30,0,5',expectedRevision:r2});
  const topFaces=await mcp.call('cad_faces',{direction:'+z',box:[-15,-10,3,15,10,5]});
  expect(topFaces.bodies.flatMap((b:{faces:unknown[]})=>b.faces)).toHaveLength(1);
  const cylFaces=await mcp.call('cad_faces',{kind:'cylinder',minRadiusMm:2.5,maxRadiusMm:3.5});
  expect(cylFaces.bodies.flatMap((b:{faces:unknown[]})=>b.faces)).toHaveLength(1);
  const vertEdges=await mcp.call('cad_edges',{kind:'line',direction:'z'});
  expect(vertEdges.bodies.flatMap((b:{edges:unknown[]})=>b.edges)).toHaveLength(4);
  const circEdges=await mcp.call('cad_edges',{kind:'circle',minRadiusMm:2.5,maxRadiusMm:3.5});
  expect(circEdges.bodies.flatMap((b:{edges:unknown[]})=>b.edges)).toHaveLength(2);
 }finally{await mcp.dispose();}
},240000);
