// SPDX-License-Identifier: BSD-3-Clause
// Sketches with edges of other bodies follow the shape of those bodies, not where they lie, with the exact kernel and dart_csp.
import {beforeAll,describe,expect,it} from 'vitest';
import {behindPlaneSketches,createCadSession,createCommandRunner,identityTransform,parseDocument,serializeDocument,staleExactFeatures,validateDocument} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,SketchDrawingProfile,Vec3} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {sketchLetters} from '@brickwright/cad-geometry';
import {solveSketch} from '../apps/shared/sketch-solver.mjs';

let exact:ExactBackend,host:ExactCommandHost,asked:string[]=[];
beforeAll(async()=>{exact=await createExactBackend();host={run:async request=>{asked.push(request.operation);return runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP});}};},120_000);
const at=(position:Vec3,rotation:Vec3=[0,0,0])=>({...identityTransform(),position,rotation});
function start(){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),runner=createCommandRunner(session,{solveOutline:solveSketch,letters:sketchLetters,exact:host});
 const block=session.add({kind:'box',size:[60,40,10]},{name:'Plate',transform:at([0,0,5])}),peg=session.add({kind:'cylinder',radius:5,height:20,segments:64},{name:'Peg',transform:at([12,4,30],[0,0,30])});
 return {session,block,peg,run:async(line:string)=>(await runner.runAsync(line)).output,volume:(name:string)=>{const doc=session.state.document,id=doc.roots.find(id=>doc.nodes[id].name===name)!;return exact.measure(doc,[id]).bodies[0].volume;}};
}
const sketchOf=(s:CadSession,name:string)=>Object.values(s.state.document.sketches!).find(k=>k.name===name)!.profile as SketchDrawingProfile;
const circle=(p:SketchDrawingProfile)=>{const c=p.curves.find(c=>c.kind==='circle')!;if(c.kind!=='circle')throw new Error('circle');return {r:c.radius,x:p.points[c.center][0],y:p.points[c.center][1]};};
const radius=(s:CadSession,id:string,r:number)=>s.update(id,{radius:r} as never);

describe('edges of another body in a sketch',()=>{
 it('make a hole that takes the size of the peg, and stay when the peg is moved or deleted',async()=>{
  const {session,peg,run,volume}=start();
  await run('draw-sketch new "Hole" --face top --body "Plate" : edges all of "Peg"');const p=sketchOf(session,'Hole');
  // Top and bottom rim fall on each other and count once.
  expect(p.curves).toHaveLength(1);expect(circle(p).r).toBeCloseTo(5,6);expect(circle(p).x).toBeCloseTo(12,6);expect(circle(p).y).toBeCloseTo(4,6);
  expect(session.state.document.version).toBe(97);expect(parseDocument(serializeDocument(session.state.document)).sketches).toEqual(session.state.document.sketches);
  await run('face-sketch cut through --sketch "Hole"');const name=session.state.document.nodes[session.state.document.roots.find(id=>id!==peg)!].name;
  expect(volume(name)).toBeCloseTo(24000-Math.PI*25*10,3);expect(staleExactFeatures(session.state.document)).toEqual([]);
  session.update(peg,{transform:at([-20,0,80],[10,0,0])} as never);expect(staleExactFeatures(session.state.document)).toEqual([]);
  radius(session,peg,7);expect(staleExactFeatures(session.state.document)).toHaveLength(1);
  const before=session.state.revision;await run('recompute exact all');expect(session.state.revision).toBe(before+1);expect(staleExactFeatures(session.state.document)).toEqual([]);
  expect(volume(name)).toBeCloseTo(24000-Math.PI*49*10,3);expect(circle(sketchOf(session,'Hole')).x).toBeCloseTo(12,5);
  session.undo();expect(circle(sketchOf(session,'Hole')).r).toBeCloseTo(5,6);session.redo();
  session.select([peg]);session.remove();expect(staleExactFeatures(session.state.document)).toEqual([]);validateDocument(session.state.document);expect(volume(name)).toBeCloseTo(24000-Math.PI*49*10,3);
 });
 it('follow on a plane too, with what is built on it, in one step and only as far as needed',async()=>{
  const {session,peg,run,volume}=start();await run('draw-sketch new "Ring" --plane XY : edges all of "Peg"');
  const sketch=Object.values(session.state.document.sketches!)[0].id;session.extrudeSketch(sketch,{distance:4});const washer=session.state.document.roots.at(-1)!;await run(`fillet 0.5 "${session.state.document.nodes[washer].name}"`);const rounded=session.state.document.nodes[session.state.document.roots.at(-1)!].name,first0=volume(rounded);
  const first=circle(sketchOf(session,'Ring')).r;expect(first).toBeCloseTo(5,6);
  radius(session,peg,6);expect(behindPlaneSketches(session.state.document)).toEqual([sketch]);
  await run('recompute exact all');expect(behindPlaneSketches(session.state.document)).toEqual([]);expect(circle(sketchOf(session,'Ring')).r).toBeCloseTo(6,6);
  expect(staleExactFeatures(session.state.document)).toEqual([]);expect(volume(rounded)/first0).toBeCloseTo(36/25,1);
  // A higher peg has the same rim from above: read again, nothing computed.
  const before=sketchOf(session,'Ring');session.update(peg,{height:26} as never);asked=[];expect(await run('recompute exact all')).toMatch(/Ring/);expect(asked).not.toContain('feature-display');
  expect(sketchOf(session,'Ring').curves).toEqual(before.curves);expect(behindPlaneSketches(session.state.document)).toEqual([]);expect(await run('recompute exact all')).toMatch(/up to date/);
 },60_000);
 it('pass a change on from body to body in one step',async()=>{
  const {session,peg,run}=start();const third=session.add({kind:'box',size:[50,50,6]},{name:'Lid',transform:at([0,0,100])});void third;
  await run('draw-sketch new "Hole" --face top --body "Plate" : edges all of "Peg"');await run('face-sketch cut through --sketch "Hole"');
  const cut=session.state.document.roots.map(id=>session.state.document.nodes[id]).find(n=>n.kind==='exact-feature')!;
  await run(`draw-sketch new "Same" --face top --body "Lid" : edges @17,4 of "${cut.name}"`);await run('face-sketch cut 2 --sketch "Same"');
  expect(circle(sketchOf(session,'Same')).r).toBeCloseTo(5,6);radius(session,peg,8);expect(staleExactFeatures(session.state.document)).toHaveLength(2);
  await run('recompute exact all');expect(staleExactFeatures(session.state.document)).toEqual([]);expect(circle(sketchOf(session,'Same')).r).toBeCloseTo(8,6);
 });
 it('never make a body from its own edges',async()=>{
  const {session,run}=start();await run('draw-sketch new "Ring" --plane XY : edges all of "Peg"');const sketch=Object.values(session.state.document.sketches!)[0].id;
  session.extrudeSketch(sketch,{distance:4});const ring=session.state.document.roots.at(-1)!,name=session.state.document.nodes[ring].name;
  await expect(run(`draw-sketch Ring edges all of "${name}"`)).rejects.toThrow(/is made with this sketch/);
  await expect(run('draw-sketch new "Own" --face top --body "Plate" : edges all of "Plate"')).rejects.toThrow(/the sketch lies on/);
  const bad=JSON.parse(serializeDocument(session.state.document));bad.sketches[sketch].profile.made[0].body=ring;expect(()=>validateDocument(bad)).toThrow(/made with this sketch/);
  const old=JSON.parse(serializeDocument(session.state.document));old.version=96;expect(()=>validateDocument(old)).toThrow(/version 97/);
 });
 it('follow the copy when both bodies are copied, and the first one when only theirs is',async()=>{
  const {session,peg,run}=start();await run('draw-sketch new "Hole" --face top --body "Plate" : edges all of "Peg"');await run('face-sketch cut through --sketch "Hole"');
  const plate=session.state.document.roots.find(id=>id!==peg)!,bodies=()=>Object.values(session.state.document.sketches!).map(s=>((s.profile as SketchDrawingProfile).made![0] as {body:string}).body);
  session.select([plate,peg]);session.insert(session.fragment(),[200,0,0]);const doc=session.state.document;expect(staleExactFeatures(doc)).toEqual([]);
  const copy=doc.roots.at(doc.nodes[doc.roots.at(-1)!].kind==='exact-feature'?-2:-1)!;expect(new Set(bodies())).toEqual(new Set([peg,copy]));
  radius(session,copy,9);expect(staleExactFeatures(session.state.document)).toHaveLength(1);await run('recompute exact all');
  expect(Object.values(session.state.document.sketches!).map(s=>Math.round(circle(s.profile as SketchDrawingProfile).r)).sort()).toEqual([5,9]);
  session.select([plate]);session.duplicate();expect(staleExactFeatures(session.state.document)).toEqual([]);expect(bodies().filter(b=>b===peg)).toHaveLength(2);
 });
 it('see a body through a turned plate',async()=>{
  const {session,block,run}=start();session.update(block,{transform:at([5,0,0],[0,90,0])} as never);
  // Its top looks along X now: from there the peg is a rectangle.
  await run('draw-sketch new "Shadow" --face right --body "Plate" : edges all of "Peg"');const p=sketchOf(session,'Shadow'),x=Object.values(p.points).map(q=>q[0]),y=Object.values(p.points).map(q=>q[1]);
  expect([Math.max(...x)-Math.min(...x),Math.max(...y)-Math.min(...y)].map(v=>Math.round(v*100)/100).sort((a,b)=>a-b)).toEqual([10,20]);
 });
});
