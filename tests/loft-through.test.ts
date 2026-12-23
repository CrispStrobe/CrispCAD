// SPDX-License-Identifier: BSD-3-Clause
// The `loft` body (document version 94): through sketches where they lie, along guide curves, square to its ends.
import {beforeAll,describe,expect,it} from 'vitest';
import {sketchCrossings,sketchPlaneFrame,createCadSession,createCommandRunner,createDocument,parseDocument,serializeDocument,selectionFragment,staleExactFeatures,updateModelSource,compileModelSource,loftKey} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,SketchProfile} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

let backend:ExactBackend,mesh:Awaited<ReturnType<typeof createGeometryKernel>>,host:ExactCommandHost;
beforeAll(async()=>{
 backend=await createExactBackend();mesh=await createGeometryKernel();
 host={async run(request){
  if(request.operation==='feature-display')return {operation:'feature-display',...backend.featureDisplays(request.document,request.bodies)} as never;
  if(request.operation==='edges')return {operation:'edges',...backend.edges(request.document,request.bodies)} as never;
  throw new Error(`not served: ${request.operation}`);
 }};
},60000);
const circle=(radius:number|string,center?:[number,number]):SketchProfile=>({kind:'circle',id:'c',radius,segments:64,...(center?{center}:{})}) as SketchProfile;
const rectangle=(width:number,depth:number):SketchProfile=>({kind:'rectangle',id:'r',width,depth}) as SketchProfile;
const bow=(x:number,out:number):SketchProfile=>({kind:'path',id:'p',points:[[x,0],[x,30]],bulges:[out,0]}) as unknown as SketchProfile;
function model(){
 const session=createCadSession(createDocument('Lofts'),{kernels:[exactKernelIdentity]}),run=createCommandRunner(session,{exact:host});
 const add=(name:string,profile:SketchProfile,plane:unknown='XY')=>session.addSketch(profile,{name,plane:plane as never});
 const volume=(id:string)=>mesh.evaluate(session.state.document).bodies.find(b=>b.id===id)!.volume;
 return {session,run:(line:string)=>run.runAsync(line),add,volume,last:()=>session.state.document.roots.at(-1)!};
}
const exactVolume=(session:CadSession,id:string)=>backend.measure(session.state.document,[id]).bodies[0].volume;

it('finds where the lines of other sketches run through a plane',()=>{
 const {session,add}=model();session.addDatumPlane({name:'Up',base:'XY',offset:30});const datum=Object.values(session.state.document.datumPlanes!)[0].id;
 add('Low',circle(10));add('Up',rectangle(16,12),{datum});add('Far',circle(3,[0,20]));
 const at=(plane:'XZ'|'XY')=>sketchCrossings(session.state.document,sketchPlaneFrame(session.state.document,plane)).map(c=>[c.sketch,...c.at.map(v=>Math.round(v*1e9)/1e9+0)].join(' ')).sort();
 expect(at('XZ')).toEqual(['Low -10 0','Low 10 0','Up -8 30','Up 8 30']);expect(at('XY')).toEqual([]);
});

describe('loft through sketches',()=>{
 it('keeps circles round, follows its sketches and takes a fillet',async()=>{
  const {session,run,add,volume,last}=model(),low=add('Low',circle(10));add('High',circle(6));
  await run('loft-through Low High --offset 30');const id=last();
  const cone=(a:number,b:number)=>Math.PI*30/3*(a*a+a*b+b*b);
  expect(exactVolume(session,id)).toBeCloseTo(cone(10,6),2);
  expect(volume(id)/cone(10,6)).toBeCloseTo(1,2);
  session.updateSketch(low,{profile:{...session.state.document.sketches![low].profile,radius:12} as SketchProfile});
  expect(staleExactFeatures(session.state.document)).toEqual([id]);
  expect(()=>volume(id)).toThrow(/out of date/);
  await run('recompute exact all');
  expect(volume(id)/cone(12,6)).toBeCloseTo(1,2);
  await run(`fillet 1 ${id} --face 0,0,1`);
  expect(volume(last())).toBeLessThan(cone(12,6));
 });
 it('runs along two guides',async()=>{
  const {session,run,add,last}=model();add('A',circle(10));add('B',circle(10));add('Right',bow(10,.3),'XZ');add('Left',bow(-10,-.3),'XZ');
  await run('loft-through A B --offset 30 --guide Right --guide Left');
  const box=backend.measure(session.state.document,[last()]).bodies[0];
  // The bow of .3 on 30 mm stands 4.5 mm out.
  expect(box.bounds.max[0]).toBeCloseTo(14.5,2);expect(box.bounds.min[0]).toBeCloseTo(-14.5,2);expect(box.bounds.max[1]).toBeCloseTo(10,1);
  add('Off',bow(10.5,.3),'XZ');const before=session.state.revision;
  await expect(run('loft-through A B --offset 30 --guide Off')).rejects.toThrow(/“Off” passes 0\.50 mm from the outline of “A”/);
  await expect(run('loft-through A B --offset 30 --guide Right --start 1')).rejects.toThrow(/guides give the direction/);
  expect(session.state.revision).toBe(before);
 });
 it('leaves its sketches square to them, also on a tilted plane',async()=>{
  const {session,run,add,last}=model();session.addDatumPlane({name:'Tilted',base:'YZ',offset:30});
  const plane=Object.values(session.state.document.datumPlanes!)[0].id;
  add('Base',rectangle(20,16));const end=add('End',circle(5,[0,30]),{datum:plane});
  await run('loft-through Base End --start 1 --end 1.5');const id=last(),before=loftKey(session.state.document,id),v=exactVolume(session,id);
  expect(v).toBeGreaterThan(3000);expect(end).toBeTruthy();
  const faces=backend.faces(session.state.document,[id]).bodies[0].faces;
  expect(new Set(faces.map(f=>f.name)).size).toBe(faces.length);
  session.updateDatumPlane(plane,{offset:40});
  expect(loftKey(session.state.document,id)).not.toBe(before);expect(staleExactFeatures(session.state.document)).toEqual([id]);
 });
 it('a fillet on a body drawn on a datum plane notices that the plane has moved',async()=>{
  const {session,run,add,last}=model();session.addDatumPlane({name:'Up',base:'XY',offset:10});session.addDatumPlane({name:'Second',base:'XY',offset:20});
  const plane=Object.values(session.state.document.datumPlanes!)[0].id,sketch=add('On it',rectangle(20,20),{datum:plane});
  session.extrudeSketch(sketch,{distance:10});await run('fillet 2 '+last());expect(staleExactFeatures(session.state.document)).toEqual([]);
  session.updateDatumPlane(plane,{offset:15});expect(staleExactFeatures(session.state.document)).toEqual([last()]);
 });
 it('is saved, written as source, copied and changed with what stands on it',async()=>{
  const {session,run,add,volume,last}=model(),low=add('Low',rectangle(20,20)),high=add('High',rectangle(10,10));
  await run('loft-through Low High --offset 20 --name Cap');const id=last(),v=volume(id);
  const doc=session.state.document;expect(doc.version).toBe(94);
  expect(parseDocument(serializeDocument(doc))).toEqual(doc);
  const source=updateModelSource(undefined,doc);expect(source).toContain('loft(');
  expect(compileModelSource(source,doc).nodes[id]).toEqual(doc.nodes[id]);
  session.select([id]);session.duplicate();const copy=last();expect(copy).not.toBe(id);expect(volume(copy)).toBeCloseTo(v,6);
  const part=selectionFragment(session.state.document,[copy]);expect(Object.keys(part.sketches!)).toHaveLength(2);
  const other=createCadSession(createDocument('Other'));other.insert(part,[0,0,0]);expect(staleExactFeatures(other.state.document)).toEqual([]);
  await run(`fillet 1 ${id} --face 0,0,1`);
  await run(`loft-through edit ${id} ${low} ${high} --offset 30`);
  expect(staleExactFeatures(session.state.document)).toEqual([]);
  expect(session.state.document.nodes[id].kind).toBe('loft');session.undo();
  expect(session.state.document.nodes[id]).toMatchObject({sections:[{},{offset:20}]});
 });
});
