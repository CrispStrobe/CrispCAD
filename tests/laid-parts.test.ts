// SPDX-License-Identifier: BSD-3-Clause
// Lines laid onto a body that leave it and come back: a curve for each part, followed part by part (document version 99).
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,laidTogether,parseDocument,serializeDocument,sketchCurve} from '@brickwright/cad-core';
import type {CadSession,SpaceProfile} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend();},120_000);
const host={run:async(request:Parameters<typeof runExactRequest>[1])=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};
const run=async(s:CadSession,line:string)=>(await createCommandRunner(s,{exact:host}).runAsync(line)).output;
/** Two ribs 10 wide on X = −20…−10 and 10…20, height 10, and a line across them 20 over the ground. */
function ribs(gap=20){
 const s=createCadSession(undefined,{kernels:[exactKernelIdentity]}),source=`return union(move([${-gap/2-5}, 0, 0], extrudeProfile(10, rectangle2d(10, 20, true))), move([${gap/2+5}, 0, 0], extrudeProfile(10, rectangle2d(10, 20, true))), move([0, 8, 0], extrudeProfile(2, rectangle2d(80, 4, true))));`;
 const body=s.addCode({version:2,language:'brickwright-cad-script',parameters:{},source},'Ribs') as unknown as string,id=typeof body==='string'?body:s.state.selection[0];
 const line=s.addSketch({kind:'path',id:'l',points:[[-35,0],[35,0]]},{name:'Line',plane:'XY'});return {s,id,line};
}
const curves=(s:CadSession)=>Object.values(s.state.document.sketches!).filter(k=>k.profile.kind==='space').map(k=>({id:k.id,name:k.name,profile:k.profile as SpaceProfile}));
const reach=(s:CadSession,id:string)=>{const {path}=sketchCurve(s.state.document,s.state.document.sketches![id]),all=[path.start,...path.segments.map(g=>g.to)].map(p=>p[0]);return [Math.min(...all),Math.max(...all)].map(v=>Math.round(v*1e3)/1e3+0);};

describe('a line over two ribs with a gap between them',{timeout:120_000},()=>{
 it('becomes two curves in one Undo step',async()=>{
  const {s}=ribs(),out=await run(s,'draw-curve lay "Line" on "Ribs" --name "Wire"');expect(out).toMatch(/Wire 1, Wire 2/);expect(out).toMatch(/left out/);
  const made=curves(s);expect(made.map(c=>[c.name,c.profile.on!.piece,c.profile.on!.parts])).toEqual([['Wire 1',0,2],['Wire 2',1,2]]);
  expect(made.map(c=>reach(s,c.id))).toEqual([[-20,-10],[10,20]]);for(const c of made)for(const p of c.profile.points)expect(p.at[2]).toBeCloseTo(10,6);
  expect(s.state.document.version).toBe(99);s.undo();expect(curves(s)).toEqual([]);
 });
 it('comes back from a file; a part that cannot be is refused',async()=>{
  const {s}=ribs();await run(s,'draw-curve lay "Line" on "Ribs"');const text=serializeDocument(s.state.document);expect(parseDocument(text)).toEqual(s.state.document);
  for(const on of [{piece:2},{piece:-1},{parts:1},{piece:undefined}]){const doc=JSON.parse(text),k=Object.values(doc.sketches as Record<string,{profile:SpaceProfile}>).find(e=>e.profile.kind==='space')!;Object.assign(k.profile.on!,on);expect(()=>parseDocument(JSON.stringify(doc))).toThrow();}
  expect(()=>parseDocument(JSON.stringify({...JSON.parse(text),version:98}))).toThrow();
 });
 it('each part follows the body by itself',async()=>{
  const {s,id}=ribs();await run(s,'draw-curve lay "Line" on "Ribs"');const before=curves(s);
  const node=s.state.document.nodes[id];if(node.kind!=='code')throw new Error('no code');s.updateCode(id,{...node.program,source:node.program.source.replaceAll('extrudeProfile(10,','extrudeProfile(14,')});
  await run(s,'recompute exact all');const after=curves(s);expect(after.map(c=>c.id)).toEqual(before.map(c=>c.id));expect(after.map(c=>reach(s,c.id))).toEqual([[-20,-10],[10,20]]);for(const c of after)expect(c.profile.points[0].at[2]).toBeCloseTo(14,6);
 });
 it('says so when the number of parts changes, and leaves the model alone',async()=>{
  const {s,id}=ribs();await run(s,'draw-curve lay "Line" on "Ribs"');const node=s.state.document.nodes[id];if(node.kind!=='code')throw new Error('no code');
  s.updateCode(id,{...node.program,source:'return extrudeProfile(10, rectangle2d(40, 20, true));'});const doc=s.state.document;
  await expect(run(s,'recompute exact all')).rejects.toThrow(/in 1 parts, before in 2/);expect(s.state.document).toEqual(doc);
  // Laid on again, one curve is left and the other is gone.
  await run(s,`draw-curve lay "Line" on "Ribs" --replace "${curves(s)[1].name}"`);const now=curves(s);expect(now.length).toBe(1);expect(now[0].profile.on!.parts).toBeUndefined();expect(reach(s,now[0].id)).toEqual([-20,20]);
 });
 it('keeps a part that a pipe follows from being dropped',async()=>{
  const {s,id}=ribs();await run(s,'draw-curve lay "Line" on "Ribs"');const [,second]=curves(s);s.addSweep({path:second.id,diameter:2},'Tube');const node=s.state.document.nodes[id];if(node.kind!=='code')throw new Error('no code');
  s.updateCode(id,{...node.program,source:'return extrudeProfile(10, rectangle2d(40, 20, true));'});await expect(run(s,`draw-curve lay "Line" on "Ribs" --replace "${second.name}"`)).rejects.toThrow(/Tube follows/);expect(curves(s).length).toBe(2);
 });
 it('replaces all parts together and keeps what they are called by',async()=>{
  const {s}=ribs();await run(s,'draw-curve lay "Line" on "Ribs"');const ids=curves(s).map(c=>c.id);expect(laidTogether(s.state.document,ids[1])).toEqual(ids);
  await run(s,`draw-curve lay "Line" on "Ribs" --replace "${ids[1]}"`);expect(curves(s).map(c=>c.id)).toEqual(ids);
 });
 it('a pipe along every part is one step',async()=>{
  const {s}=ribs();await run(s,'draw-curve lay "Line" on "Ribs"');const [a,b]=curves(s),n=s.state.document.roots.length;s.addSweep({path:a.id,diameter:2},undefined,[b.id]);
  expect(s.state.document.roots.length).toBe(n+2);expect(s.state.selection.length).toBe(2);expect(exact.measure(s.state.document,[...s.state.selection]).bodies.map(m=>m.volume/(Math.PI*10))).toEqual([expect.closeTo(1,6),expect.closeTo(1,6)]);s.undo();expect(s.state.document.roots.length).toBe(n);
 });
});
describe('other gaps',{timeout:120_000},()=>{
 it('a ring that is on the body twice gives two open curves',async()=>{
  const {s}=ribs();s.addSketch({kind:'circle',id:'c',radius:15,segments:32},{name:'Ring',plane:'XY'});await run(s,'draw-curve lay "Ring" on "Ribs"');
  const made=curves(s);expect(made.length).toBeGreaterThanOrEqual(2);for(const c of made){expect(c.profile.closed).toBeUndefined();for(const p of c.profile.points)expect(Math.hypot(p.at[0] as number,p.at[1] as number)).toBeCloseTo(15,2);}
 });
 it('a line over a hole stops at its rim on both sides',async()=>{
  const s=createCadSession(undefined,{kernels:[exactKernelIdentity]});s.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:'return extrudeProfile(5, subtract2d(rectangle2d(40, 40, true), circle2d(6, 96)));'},'Plate');s.addSketch({kind:'path',id:'l',points:[[-15,0],[15,0]]},{name:'Line',plane:'XY'});
  await run(s,'draw-curve lay "Line" on "Plate"');expect(curves(s).map(c=>reach(s,c.id))).toEqual([[-15,-6],[6,15]]);
 });
 it('a line that is on the body all the way stays one curve without parts',async()=>{const {s}=ribs();s.addSketch({kind:'path',id:'m',points:[[11,0],[19,0]]},{name:'Short',plane:'XY'});await run(s,'draw-curve lay "Short" on "Ribs" --name "One"');const [c]=curves(s);expect(c.name).toBe('One');expect(c.profile.on).not.toHaveProperty('parts');expect(s.state.document.version).toBe(98);});
 it('one curve laid anew over a gap gets a second one beside it',async()=>{const {s,line}=ribs();s.updateSketch(line,{profile:{kind:'path',id:'l',points:[[11,0],[19,0]]}});await run(s,'draw-curve lay "Line" on "Ribs" --name "Wire"');const [one]=curves(s);s.updateSketch(line,{profile:{kind:'path',id:'l',points:[[-35,0],[35,0]]}});await run(s,'draw-curve lay "Line" on "Ribs" --replace "Wire"');const now=curves(s);expect(now.length).toBe(2);expect(now.map(c=>c.id)).toContain(one.id);});
});
