// SPDX-License-Identifier: BSD-3-Clause
// P34: requirements kept in the model (document version 64). Each is a bound on one measured value; every result says
// what it was measured on (mesh, exact body or the model). The UNO R3 case is the test: "fits 88 × 72 mm" holds; the
// board rests on the base's posts, so a gap of at least 0.2 mm between the two is broken, and says that they touch.
import {afterEach,beforeAll,describe,expect,it} from 'vitest';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkDocumentRequirements,compileCode,createCadSession,createCommandRunner,deletionImpact,evaluateRequirements,identityTransform,runParameterSweep,findSweepParameter,parseDocument,serializeDocument,setLocale,validateDocument,REQUIREMENTS_DOCUMENT_VERSION,REQUIREMENT_DETAILS_DOCUMENT_VERSION} from '@brickwright/cad-core';
import type {CadDocument,DesignMeasureHost} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {measureDesign} from '@brickwright/cad-geometry/design-measure';
import {unoReference} from '../examples/uno-r3-brick-case/reference.mjs';
import {createCodeHost} from '../apps/mcp/host.mjs';

let kernel:GeometryKernel,host:DesignMeasureHost;
beforeAll(async()=>{
 kernel=await createGeometryKernel({wasmBinary:await readFile('node_modules/manifold-3d/manifold.wasm')});
 host={async measure(doc,request){return measureDesign(kernel.evaluate(doc).bodies,request,(bodies,options)=>kernel.interference(bodies,options),(body,box)=>kernel.clipBody(body,box));}};
});
afterEach(()=>{setLocale('en');});
const program=(source:string)=>({version:1 as const,language:'brickwright-cad-script' as const,source,parameters:{}});
const at=(x:number,y=0,z=0)=>({...identityTransform(),position:[x,y,z] as [number,number,number]});

describe('the UNO R3 case',()=>{
 it('fits 88 × 72 mm; the board touches the posts it rests on, so a 0.2 mm gap is broken',async()=>{
  const base=await readFile('examples/uno-r3-brick-case/base.cadcode','utf8');
  const v=Object.fromEntries(Object.entries(compileCode(program(base)).values).map(([k,x])=>[k,typeof x==='number'?x:(x as {value:number}).value]));
  const {parts}=unoReference({x:7.9+v.board_fit,y:9.33,bottom:3.2+v.board_clearance,lidTop:22.4});
  const s=createCadSession(),b=s.addCode(program(base),'Base'),board=s.addCode(program(`return ${parts.pcb};`),'Board');
  const runner=createCommandRunner(s,{measure:host});
  expect(runner.run('require size x max 88 Base --note "fits the drawer"').output).toBe('Added: Base: width (X) at most 88 mm (fits the drawer). require check measures it.');
  runner.run('require size y max 72 Base');runner.run('require clearance Board Base min 0.2');
  expect(s.state.document.version).toBeGreaterThanOrEqual(REQUIREMENTS_DOCUMENT_VERSION);
  const results=await checkDocumentRequirements(s.state.document,{measure:host});
  expect(results.map(r=>[r.ok,r.basis])).toEqual([[true,'mesh'],[true,'mesh'],[false,'mesh']]);
  expect(results[0].measured).toBeCloseTo(87.8,3);expect(results[1].measured).toBeCloseTo(71.8,3);
  expect(results[2].message).toBe('Clearance between Board and Base at least 0.2 mm: 0 mm, broken (they touch; mesh).');
  expect(results[2].bodies).toEqual([board,b]);
  // The command names the broken one first.
  const checked=await runner.runAsync('require check');
  expect(checked.output.split('\n').slice(0,2)).toEqual(['1 of 3 requirements broken.','✗ Clearance between Board and Base at least 0.2 mm: 0 mm, broken (they touch; mesh).']);

  // Sideways the board can move a little: as the example's own check finds (0.15 mm free in 0.05 mm steps, 0.2 collides).
  runner.run('require clearance Board Base sideways min 0.1');runner.run('require clearance Board Base sideways min 0.3');
  expect(s.state.document.version).toBeGreaterThanOrEqual(REQUIREMENT_DETAILS_DOCUMENT_VERSION);
  const sideways=(await checkDocumentRequirements(s.state.document,{measure:host})).slice(3);
  expect(sideways.map(r=>r.ok)).toEqual([true,false]);
  expect(sideways[0].measured).toBeGreaterThan(0.15);expect(sideways[0].measured).toBeLessThan(0.2);
  expect(sideways[1].message).toMatch(/^Clearance of Board to Base sideways \(X, Y\) at least 0\.3 mm: 0\.19\d mm, broken \(first in [+-][XY]; mesh\)\.$/);
 },240_000);
});

describe('requirements in the model',()=>{
 it('are saved, read back, and refused in an older document version',()=>{
  const s=createCadSession(),box=s.add({kind:'box',size:[10,10,10]},{name:'Block'});
  s.addRequirement({kind:'volume',bound:'max',value:2000,body:box});
  const doc=parseDocument(serializeDocument(s.state.document));
  expect(doc.requirements).toEqual(s.state.document.requirements);
  expect(()=>validateDocument({...doc,version:63})).toThrow(/Requirements need document version 64/);
  expect(()=>validateDocument({...doc,requirements:[{...doc.requirements![0],extra:1}]})).toThrow(/Invalid requirement/);
  expect(()=>validateDocument({...doc,requirements:[{...doc.requirements![0],body:'gone'}]})).toThrow(/Invalid requirement/);
  // A direction or a face name needs version 65.
  expect(()=>validateDocument({...doc,requirements:[{...doc.requirements![0],kind:'clearance',other:box,direction:'xy'}]})).toThrow();
  expect(()=>validateDocument({...doc,version:65,requirements:[{id:'h',kind:'hole',body:box,face:'x:f1',at:[0,0,0],bound:'min',value:3}]})).toThrow(/Invalid requirement/);
  expect(()=>validateDocument({...doc,requirements:[{id:'h',kind:'hole',body:box,face:'x:f1',bound:'min',value:3}]})).toThrow(/need document version 65/);
 });
 it('checks volume, mass and parameters, edits and removes them in one Undo step each',async()=>{
  const s=createCadSession(),runner=createCommandRunner(s);
  const box=s.add({kind:'box',size:[10,20,30]},{name:'Block'});
  s.setParametric({version:1,parameters:{wall:{expression:'1.2',unit:'mm'}},bindings:[]});
  runner.run('require volume max 5000 Block');runner.run('require mass max 10 Block');runner.run('require param wall min 1.5');
  let results=await checkDocumentRequirements(s.state.document,{measure:host});
  expect(results.map(r=>[r.ok,r.basis,Number(r.measured?.toFixed(3))])).toEqual([[false,'mesh',6000],[true,'mesh',expect.any(Number)],[false,'model',1.2]]);
  runner.run('require set 1 max 6000');
  results=await checkDocumentRequirements(s.state.document,{measure:host});
  expect(results[0].ok).toBe(true);
  runner.run('require remove 3');expect(s.state.document.requirements).toHaveLength(2);
  s.undo();expect(s.state.document.requirements).toHaveLength(3);
  expect(runner.run('require list').output).toMatch(/1\. Block: volume at most 6000 mm³/);
  expect(box).toBeTruthy();
 });
 it('go with a deleted body, and the delete question names them',()=>{
  const s=createCadSession(),a=s.add({kind:'box',size:[10,10,10]},{name:'A'}),b=s.add({kind:'box',size:[10,10,10]},{name:'B',transform:at(30)});
  s.addRequirement({kind:'clearance',body:a,other:b,bound:'min',value:1});
  expect(deletionImpact(s.state.document,[b]).sentence).toBe('The requirement “Clearance between A and B at least 1 mm” goes too.');
  s.remove([b]);expect(s.state.document.requirements).toBeUndefined();
  s.undo();expect(s.state.document.requirements).toHaveLength(1);
 });
 it('says an open result is not checked, and in German',()=>{
  const s=createCadSession(),box=s.add({kind:'box',size:[10,10,10]},{name:'Block'});
  s.addRequirement({kind:'hole',body:box,at:[0,0,0],bound:'min',value:3});
  const [open]=evaluateRequirements(s.state.document,undefined);
  expect(open).toMatchObject({ok:null,basis:'exact'});
  setLocale('de');
  expect(evaluateRequirements(s.state.document,undefined)[0].message).toBe('Block: Bohrung bei 0, 0, 0 mindestens 3 mm Durchmesser: nicht geprüft: wartet auf den exakten Kern (exakter Körper).');
 });
});

describe('the sweep',()=>{
 it('shows pass or fail per case',async()=>{
  const s=createCadSession(),id=s.addCode({...program('param width: mm = 40;\nreturn box(width, 30, 10);'),parameters:{}},'Plate');
  s.addRequirement({kind:'size',axis:'x',bound:'max',value:50,body:id});
  const parameter=findSweepParameter(s.state.document,'Plate.width');
  const report=await runParameterSweep(s.state.document,{axes:[{parameter,values:[40,50,60]}]},host);
  expect(report.cases.map(c=>c.requirements?.broken.length)).toEqual([0,0,1]);
  expect(report.cases[2].requirements?.broken).toEqual(['Plate: width (X) at most 50 mm']);
 });
});

describe('over MCP and the CLI',()=>{
 it('names a broken requirement after an edit, and checks a hole on the exact body',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'cad-p34-'));
  const mcp=await createCodeHost({project:join(folder,'project.bcad')});
  try{
   const a=await mcp.call('cad_create_code_object',{source:'return subtract(box(40, 30, 10), cylinder(1.6, 30, 48));',name:'Plate',expectedRevision:(await mcp.call('cad_get_model')).revision});
   const added=await mcp.call('cad_run_commands',{commands:'require size x max 50 Plate\nrequire hole Plate at 1.6,0,0 min 3.1',expectedRevision:a.revision});
   expect(added.requirements.results.map((r:{ok:boolean|null;basis:string})=>[r.ok,r.basis])).toEqual([[true,'mesh'],[true,'exact']]);
   expect(added.requirements.results[1].measured).toBeCloseTo(3.2,6);
   // By the name of the face instead of a point.
   const listing=await mcp.call('cad_run_commands',{commands:'faces Plate --kind cylinder',expectedRevision:added.revision});
   const face=/^\s+\d+: (\S+) · cylinder/m.exec(JSON.stringify(listing).replace(/\\n/g,'\n'))?.[1];expect(face).toBeTruthy();
   const byName=await mcp.call('cad_run_commands',{commands:`require hole Plate face ${face} max 3.3`,expectedRevision:added.revision});
   expect(byName.requirements.results[2]).toMatchObject({ok:true,basis:'exact',measured:expect.closeTo(3.2,6)});
   const grown=await mcp.call('cad_update_code_object',{objectId:a.objectId,source:'return subtract(box(60, 30, 10), cylinder(1.6, 30, 48));',expectedRevision:byName.revision});
   expect(grown.requirements.broken).toBe(1);
   expect(grown.warnings).toContainEqual('Requirement broken: Plate: width (X) at most 50 mm: 60 mm, broken (mesh).');
   // P34 follow-up: parameter sweep also checks hole requirements on the exact body.
   const paramObj=await mcp.call('cad_update_code_object',{objectId:a.objectId,source:'param r: mm = 1.6;\nreturn subtract(box(40, 30, 10), cylinder(r, 30, 48));',expectedRevision:grown.revision});
   const list2=await mcp.call('cad_run_commands',{commands:'faces Plate --kind cylinder',expectedRevision:paramObj.revision});
   const face2=/^\s+\d+: (\S+) · cylinder/m.exec(JSON.stringify(list2).replace(/\\n/g,'\n'))?.[1];expect(face2).toBeTruthy();
   const req2=await mcp.call('cad_run_commands',{commands:`require remove 3\nrequire hole Plate face ${face2} max 3.3`,expectedRevision:paramObj.revision});
   const swept=await mcp.call('cad_parameter_sweep',{parameter:'Plate.r',values:[1.4,1.6,1.8]});
   expect(swept.cases.map((c:{requirements:{broken:string[];unchecked:number}})=>[c.requirements.broken.length,c.requirements.unchecked])).toEqual([[1,0],[0,0],[1,0]]);
   void req2;
  }finally{await mcp.dispose();await rm(folder,{recursive:true,force:true});}
 },120_000);
});

void ({} as CadDocument);
