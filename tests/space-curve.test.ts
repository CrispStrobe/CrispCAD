// SPDX-License-Identifier: BSD-3-Clause
// Curves through space (document version 98): points with a height, laid out as lines and true arcs; pipes and sweeps that
// follow them; a sketch's line laid onto a body by the exact kernel, and read again when either changes.
import {beforeAll,describe,expect,it} from 'vitest';
import {arcCircle,awayFrom,createCadSession,mendPath,recomputeExactFeatures,createCommandRunner,sketchCrossings,sketchPlaneFrame,sketchCurve,spacePath,staleExactFeatures,sweepOf,validateDocument,serializeDocument,parseDocument} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,SpacePoint,SweepPath,Vec3} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel,sketchLetters} from '@brickwright/cad-geometry';
import {solveSketch} from '../apps/shared/sketch-solver.mjs';

let exact:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{exact=await createExactBackend();host={run:async request=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};},120000);
const newSession=()=>createCadSession(undefined,{kernels:[exactKernelIdentity]});
const runCommandLine=async(session:CadSession,line:string)=>(await createCommandRunner(session,{solveOutline:solveSketch,letters:sketchLetters,exact:host}).runAsync(line)).output;

const plain=(v:unknown)=>v as number,sub=(a:readonly number[],b:readonly number[])=>a.map((v,i)=>v-b[i]),len=(a:readonly number[])=>Math.hypot(...a);
const path=(points:SpacePoint[],closed=false)=>spacePath({kind:'space',id:'c',points,...(closed?{closed:true as const}:{})},plain);
/** Where a path turns a corner (degrees), largest first. */
function corners(p:SweepPath,closed=false){
 const ways=p.segments.map((s,i)=>{const a=i?p.segments[i-1].to:p.start;if(s.kind==='line'){const d=sub(s.to,a),w=d.map(v=>v/len(d));return [w,w];}const c=arcCircle(a,s)!,r=len(c.x);return [c.y.map(v=>v/r),c.x.map((v,i)=>(-v*Math.sin(c.angle)+c.y[i]*Math.cos(c.angle))/r)];});
 const at=ways.map((w,i)=>i||closed?2*Math.asin(Math.min(1,len(sub(w[0],ways[(i+ways.length-1)%ways.length][1]))/2))*180/Math.PI:0);return at.sort((a,b)=>b-a);
}
describe('a curve through space',()=>{
 it('is straight between corners and round where asked',()=>{
  const p=path([{at:[0,0,0]},{at:[0,0,20],radius:5},{at:[30,0,20]}]);
  expect(p.segments.map(s=>s.kind)).toEqual(['line','arc','line']);expect(p.segments[0].to).toEqual([0,0,15]);expect(p.segments[1].to[0]).toBeCloseTo(5,9);expect(corners(p)[0]).toBeLessThan(1e-5);
  expect(()=>path([{at:[0,0,0]},{at:[0,0,4],radius:5},{at:[30,0,4]}])).toThrow(/too large/);
 });
 it('runs smoothly through its points, and carries straight lines on',()=>{
  const at:Vec3[]=[[0,0,0],[20,5,10],[30,25,20],[10,40,35]],p=path(at.map(q=>({at:q,smooth:true})));
  expect(corners(p)[0]).toBeLessThan(.005);expect(p.segments.length).toBeLessThan(30);
  for(const q of at)expect(Math.min(...p.segments.map((s,i)=>awayFrom(q,i?p.segments[i-1].to:p.start,s)))).toBeLessThan(1e-9);
  const led=path([{at:[0,0,0]},{at:[0,0,20],smooth:true},{at:[20,0,40],smooth:true},{at:[40,0,40]}].map((q,i)=>({...q,...(i===0||i===2?{straight:true as const}:{})})) as SpacePoint[]);
  expect(led.segments[0]).toEqual({kind:'line',to:[0,0,20]});expect(corners(led)[0]).toBeLessThan(.005);
  const ring=path([[20,0,0],[0,20,5],[-20,0,0],[0,-20,5]].map(q=>({at:q as Vec3,smooth:true})),true);expect(corners(ring,true)[0]).toBeLessThan(.005);
 });
 it('mends arcs that miss each other by a hair',()=>{
  const p:SweepPath={start:[0,0,0],segments:[{kind:'arc',via:[2.93,7.06,0],to:[10,10,0]},{kind:'arc',via:[17.07,12.93,0],to:[20,20.02,0]}]};
  expect(corners(p)[0]).toBeGreaterThan(.02);expect(corners(mendPath(p))[0]).toBeLessThan(1e-5);
 });
 it('crosses other planes at exact points',()=>{
  const session=newSession();session.addSketch({kind:'space',id:'c',points:[{at:[0,0,-10]},{at:[0,0,10],radius:4},{at:[20,8,10]}]},{name:'Lead'});
  const [one]=sketchCrossings(session.state.document,sketchPlaneFrame(session.state.document,'XY'));expect(one.sketch).toBe('Lead');expect(one.at[0]).toBeCloseTo(0,9);
 });
});

describe('pipes and sweeps that follow their line',()=>{
 it('are written again when the curve, the sizes or a parameter change',async()=>{
  const session=newSession(),run=(line:string)=>runCommandLine(session,line);
  await run('param rise 20 mm');
  await run('draw-curve new "Lead" : 0,0,0 ; 0,0,rise radius 5 ; @30,0,0 ; @0,20,0 smooth');await run('pipe "Lead" 4 --name "Tube"');
  const tube=()=>Object.values(session.state.document.nodes)[0],source=()=>(tube() as {program:{source:string}}).program.source,first=source();
  expect(session.state.document.version).toBe(98);expect(sweepOf(tube())).toMatchObject({diameter:4});
  await run('draw-curve edit "Lead" : 0,0,0 ; 0,0,rise radius 5 ; 40,0,rise');const second=source();expect(second).not.toBe(first);
  await run('pipe edit "Tube" "Lead" 6 --wall 1');expect(source()).not.toBe(second);expect(sweepOf(tube())).toMatchObject({diameter:6,wall:1});
  session.undo();expect(source()).toBe(second);session.undo();expect(source()).toBe(first);
  expect(parseDocument(serializeDocument(session.state.document))).toEqual(session.state.document);
  // A copy has its own line; a script changed by hand is its own from then on.
  session.duplicate([tube().id]);expect(Object.keys(session.state.document.sketches!).length).toBe(2);
  const node=tube() as {id:string;program:never};session.updateCode(node.id,{...(node.program as object),source:'return box(1, 1, 1);'} as never);expect(sweepOf(session.state.document.nodes[node.id])).toBeUndefined();
 });
 it('cannot lose their line',()=>{
  const session=newSession(),id=session.addSketch({kind:'space',id:'c',points:[{at:[0,0,0]},{at:[0,0,10]}]},{name:'Lead'});session.addSweep({path:id,diameter:2});
  expect(()=>session.removeSketchPath(id)).toThrow(/follows this line/);
  expect(()=>validateDocument({...session.state.document,version:97} as never)).toThrow(/version 98/);
 });
 it('follow a drawn curve with handles as well',()=>{
  const session=newSession();return runCommandLine(session,'draw-sketch new "Wave" --plane XZ : curve 0,0 20,15 40,-5 60,10').then(async()=>{
   const p=sketchCurve(session.state.document,Object.values(session.state.document.sketches!)[0]).path;expect(corners(p)[0]).toBeLessThan(.005);await runCommandLine(session,'pipe "Wave" 3');expect(session.state.document.roots.length).toBe(1);});
 });
});

describe('with the kernels',()=>{
 const measure=(session:CadSession,id:string)=>exact.measure(session.state.document,[id]).bodies[0];
 it('a pipe along a smooth curve is one round solid on both',async()=>{
  const session=newSession();await runCommandLine(session,'draw-curve new "Lead" --smooth : 0,0,0 ; 20,5,10 ; 30,25,20 ; 10,40,35');await runCommandLine(session,'pipe "Lead" 6');
  const [id]=session.state.document.roots,{path:p}=sketchCurve(session.state.document,Object.values(session.state.document.sketches!)[0]);
  const length=p.segments.reduce((sum,s,i)=>{const a=i?p.segments[i-1].to:p.start,c=s.kind==='arc'?arcCircle(a,s)!:undefined;return sum+(c?c.angle*len(c.x):len(sub(s.to,a)));},0);
  const solid=measure(session,id);expect(solid.solids).toBe(1);expect(solid.volume/(Math.PI*9*length)).toBeCloseTo(1,6);
  const mesh=await createGeometryKernel(),built=await mesh.evaluate(session.state.document);expect(built.bodies.length).toBe(1);
 },60000);

 const rolled=()=>{
  const session=newSession(),rod=session.add({kind:'cylinder',radius:20,height:60,segments:96} as never);
  session.update(rod,{name:'Rod',transform:{position:[0,0,0],rotation:[90,0,0],scale:[1,1,1]}} as never);return {session,rod};
 };
 it('a line lies on a round body to a hundredth of a millimetre and follows it',async()=>{
  const {session,rod}=rolled();await runCommandLine(session,'draw-sketch new "Flat" : line -15,-20 15,20');
  const laid=await runCommandLine(session,'draw-curve lay "Flat" on "Rod" --name "Rib line"');expect(laid).toMatch(/Rib line/);
  const curve=()=>Object.values(session.state.document.sketches!).find(s=>s.name==='Rib line')!,check=(r:number)=>{
   const {path:p}=sketchCurve(session.state.document,curve());expect(corners(p)[0]).toBeLessThan(.005);let off=0,a=p.start;
   for(const s of p.segments){const c=s.kind==='arc'?arcCircle(a,s):undefined;for(const f of [0,.3,.6,1]){const q=c?c.centre.map((v,i)=>v+c.x[i]*Math.cos(c.angle*f)+c.y[i]*Math.sin(c.angle*f)):a.map((v,i)=>v+(s.to[i]-v)*f);off=Math.max(off,Math.abs(Math.hypot(q[0],q[2])-r));}a=s.to;}
   return off;};
  expect(check(20)).toBeLessThan(.015);
  await runCommandLine(session,'pipe "Rib line" 3 --name "Bead"');expect(session.state.document.roots.length).toBe(2);
  // Thicker: the curve is out of date, then lies on the new skin, and the pipe with it, in one step.
  session.update(rod,{radius:22} as never);const revision=session.state.revision;await recomputeExactFeatures(session,host,staleExactFeatures(session.state.document));
  expect(check(22)).toBeLessThan(.015);expect(session.state.revision).toBe(revision+1);
  // Moved: nothing to read again.
  const before=curve();session.update(rod,{transform:{position:[100,0,0],rotation:[90,0,0],scale:[1,1,1]}} as never);await recomputeExactFeatures(session,host,[]);expect(curve()).toEqual(before);
  // The body cannot be made from its own curve.
  const bead=session.state.document.roots[1];expect(()=>session.updateSketch(before.id,{profile:{...before.profile,on:{...(before.profile as {on:object}).on,body:bead}} as never})).toThrow(/made with this curve/);
 },60000);
 it('goes down a step, and says when it is not on the body',async()=>{
  const session=newSession();session.add({kind:'box',size:[40,40,10]} as never);const [low]=session.state.document.roots;session.update(low,{name:'Low'} as never);
  const high=session.add({kind:'box',size:[20,40,20]} as never);session.combine('union',[low,high]);
  const body=session.state.document.roots[0];session.update(body,{name:'Stair'} as never);
  const box=measure(session,body).bounds;const y=(box.min[1]+box.max[1])/2;
  await runCommandLine(session,`draw-sketch new "Cable" : line ${box.min[0]+2},${y} ${box.max[0]-2},${y}`);await runCommandLine(session,`draw-sketch new "Far" : line 500,0 520,0`);
  await runCommandLine(session,'draw-curve lay "Cable" on "Stair" --name "Drop"');
  const {profile}=Object.values(session.state.document.sketches!).find(s=>s.name==='Drop')! as {profile:{points:SpacePoint[]}};
  expect(profile.points.length).toBe(profile.points.filter(p=>!p.smooth).length);expect(new Set(profile.points.map(p=>p.at[2])).size).toBeGreaterThan(1);
  await expect(runCommandLine(session,'draw-curve lay "Far" on "Stair"')).rejects.toThrow(/does not lie over/);
 },60000);
});
