// SPDX-License-Identifier: BSD-3-Clause
// Curves where two bodies meet, in the model (document version 100): found by command, saved, followed when a body changes its
// shape or its place; and directions at points of curves through space.
import {beforeAll,describe,expect,it} from 'vitest';
import {MEETING_CURVES_DOCUMENT_VERSION,behindPlaneSketches,createCadSession,createCommandRunner,laidTogether,parseDocument,pathPoints,serializeDocument,sketchCurve,spacePath} from '@brickwright/cad-core';
import type {CadSession,SpacePoint,SpaceProfile,Vec3} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend();},120_000);
const host={run:async(request:Parameters<typeof runExactRequest>[1])=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};
const run=async(s:CadSession,line:string)=>(await createCommandRunner(s,{exact:host}).runAsync(line)).output;
const add=(s:CadSession,name:string,source:string)=>{s.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:`return ${source};`},name);return s.state.selection[0];};
/** A post of radius 10 along Z and a bar of radius 6 along X through it. */
function cross(bar='cylinder(6, 60)'){const s=createCadSession(undefined,{kernels:[exactKernelIdentity]}),post=add(s,'Post','cylinder(10, 60)'),b=add(s,'Bar',`rotate([0, 90, 0], ${bar})`);return {s,post,bar:b};}
const curves=(s:CadSession)=>Object.values(s.state.document.sketches??{}).filter(k=>k.profile.kind==='space').map(k=>({id:k.id,name:k.name,profile:k.profile as SpaceProfile}));
const reach=(s:CadSession,id:string,axis=0)=>{const {path}=sketchCurve(s.state.document,s.state.document.sketches![id]),all=pathPoints(path).map(p=>p[axis]);return [Math.min(...all),Math.max(...all)].map(v=>Math.round(v*100)/100+0);};

describe('curves where two bodies meet, in the model',{timeout:120_000},()=>{
 it('are found by command, both in one Undo step, and saved',async()=>{
  const {s,post,bar}=cross(),out=await run(s,'draw-curve meet "Post" "Bar" --name "Seam"');expect(out).toMatch(/Post and Bar meet in Seam 1, Seam 2/);
  const made=curves(s);expect(made.map(c=>[c.name,c.profile.meets!.piece,c.profile.meets!.parts,c.profile.closed])).toEqual([['Seam 1',0,2,true],['Seam 2',1,2,true]]);
  expect(made.map(c=>c.profile.meets!.bodies.map(b=>b.body))).toEqual([[post,bar],[post,bar]]);expect(made.map(c=>reach(s,c.id))).toEqual([[-10,-8],[8,10]]);
  expect(s.state.document.version).toBe(MEETING_CURVES_DOCUMENT_VERSION);expect(behindPlaneSketches(s.state.document)).toEqual([]);expect(laidTogether(s.state.document,made[1].id)).toEqual(made.map(c=>c.id));
  const text=serializeDocument(s.state.document);expect(parseDocument(text)).toEqual(s.state.document);expect(()=>parseDocument(JSON.stringify({...JSON.parse(text),version:99}))).toThrow();
  expect(await run(s,'draw-curve show "Seam 1"')).toMatch(/Where Post and Bar meet/);s.undo();expect(curves(s)).toEqual([]);
 });
 it('refuses damaged ones',async()=>{
  const {s}=cross();await run(s,'draw-curve meet "Post" "Bar"');const text=serializeDocument(s.state.document);
  const spoil=(edit:(p:any)=>void)=>{const doc=JSON.parse(text),k=Object.values(doc.sketches as Record<string,{profile:any}>)[0];edit(k.profile);return ()=>parseDocument(JSON.stringify(doc));};
  expect(spoil(()=>{})).not.toThrow();
  for(const edit of [(p:any)=>{p.meets.piece=2;},(p:any)=>{delete p.meets.piece;},(p:any)=>{p.meets.bodies.pop();},(p:any)=>{p.meets.bodies[1]=p.meets.bodies[0];},(p:any)=>{p.meets.bodies[0].place.pop();},(p:any)=>{p.meets.extra=1;},(p:any)=>{p.rules=[];}])expect(spoil(edit)).toThrow();
 });
 it('follow the shape of a body',async()=>{
  const {s,post}=cross();await run(s,'draw-curve meet "Post" "Bar"');const before=curves(s),node=s.state.document.nodes[post];if(node.kind!=='code')throw new Error('no code');
  s.updateCode(post,{...node.program,source:'return cylinder(14, 60);'});expect(behindPlaneSketches(s.state.document).sort()).toEqual(before.map(c=>c.id).sort());
  await run(s,'recompute exact all');const after=curves(s);expect(after.map(c=>[c.id,c.name,c.profile.id])).toEqual(before.map(c=>[c.id,c.name,c.profile.id]));expect(after.map(c=>reach(s,c.id))).toEqual([[-14,-12.65],[12.65,14]]);expect(behindPlaneSketches(s.state.document)).toEqual([]);
 });
 it('follow a body that is moved, and each stays on its side',async()=>{
  const {s,bar,post}=cross();await run(s,'draw-curve meet "Post" "Bar"');const before=curves(s);s.update(bar,{transform:{...s.state.document.nodes[bar].transform,position:[0,0,12]}});
  expect(behindPlaneSketches(s.state.document).length).toBe(2);await run(s,'recompute exact all');expect(curves(s).map(c=>reach(s,c.id,2))).toEqual([[6,18],[6,18]]);expect(curves(s).map(c=>reach(s,c.id))).toEqual([[-10,-8],[8,10]]);
  // The whole cross moved far along X: the left ring stays the left ring.
  for(const id of [bar,post]){const {transform}=s.state.document.nodes[id];s.update(id,{transform:{...transform,position:[transform.position[0]+100,transform.position[1],transform.position[2]]}});}
  await run(s,'recompute exact all');expect(curves(s).map(c=>[c.id,reach(s,c.id)])).toEqual([[before[0].id,[90,92]],[before[1].id,[108,110]]]);
 });
 it('takes a pipe along with it',async()=>{
  const {s,bar}=cross();await run(s,'draw-curve meet "Post" "Bar" --name "Seam"');await run(s,'pipe "Seam 2" 1.5 --name "Weld"');const weld=()=>{const n=Object.values(s.state.document.nodes).find(e=>e.name==='Weld');if(n?.kind!=='code')throw new Error('no pipe');return n.program.source;},first=weld();
  s.update(bar,{transform:{...s.state.document.nodes[bar].transform,position:[0,0,5]}});await run(s,'recompute exact all');expect(weld()).not.toBe(first);
 });
 it('says so when they no longer meet as before, and changes nothing',async()=>{
  const {s,bar}=cross();await run(s,'draw-curve meet "Post" "Bar"');s.update(bar,{transform:{...s.state.document.nodes[bar].transform,position:[30,0,0]}});const before=s.state.document;
  await expect(run(s,'recompute exact all')).rejects.toThrow(/now meet in 1 curves, before in 2/);expect(s.state.document).toBe(before);
  s.update(bar,{transform:{...s.state.document.nodes[bar].transform,position:[200,0,0]}});await expect(run(s,'recompute exact all')).rejects.toThrow(/do not cut through each other/);
  s.update(bar,{transform:{...s.state.document.nodes[bar].transform,position:[30,0,0]}});await run(s,`draw-curve meet "Post" "Bar" --replace "${curves(s)[0].name}"`);const now=curves(s);expect(now.length).toBe(1);expect(now[0].profile.meets!.parts).toBeUndefined();
 });
 it('stays where it was when a body is deleted',async()=>{const {s,bar}=cross();await run(s,'draw-curve meet "Post" "Bar"');const before=curves(s).map(c=>c.profile);s.select([bar]);s.remove([bar]);expect(behindPlaneSketches(s.state.document)).toEqual([]);expect(curves(s).map(c=>c.profile)).toEqual(before);});
 it('no body can be made from the curve in which it meets another',async()=>{
  const {s}=cross();await run(s,'draw-curve meet "Post" "Bar" --name "Seam"');await run(s,'pipe "Seam 1" 2 --name "Weld"');await run(s,'draw-curve new "Free" : 0,0,0 ; 0,0,50');await run(s,'pipe "Free" 30 --name "Own"');
  await run(s,'draw-curve meet "Own" "Bar" --name "Mine"');await expect(run(s,'draw-curve meet "Own" "Bar" --replace "Free"')).rejects.toThrow();
 });
 it('its points are not its own: no rules; wrong names are refused',async()=>{
  const {s}=cross();await run(s,'draw-curve meet "Post" "Bar" --name "Seam"');await expect(run(s,'draw-curve rules "Seam 1" : length 1 2 5')).rejects.toThrow(/two bodies meet/);
  await expect(run(s,'draw-curve meet "Post"')).rejects.toThrow(/Usage/);await expect(run(s,'draw-curve meet "Post" "Post"')).rejects.toThrow(/two bodies/);await expect(run(s,'draw-curve meet "Post" "Nobody"')).rejects.toThrow(/Nobody/);
 });
});

const path=(points:SpacePoint[],closed=false)=>spacePath({kind:'space',id:'c',points,...(closed?{closed:true as const}:{})},v=>v as number);
const way=(from:Vec3,to:Vec3)=>{const d=to.map((v,i)=>v-from[i]),l=Math.hypot(...d);return d.map(v=>v/l);};
describe('directions at points',()=>{
 const S:SpacePoint[]=[{at:[0,0,0]},{at:[20,0,10],smooth:true},{at:[40,0,0]}];
 const at=(points:SpacePoint[],place:Vec3)=>{const l=pathPoints(path(points),Math.PI/720),i=l.findIndex(p=>Math.hypot(...p.map((v,j)=>v-place[j]))<1e-6);return {before:i?way(l[i-1],l[i]):undefined,after:i<l.length-1?way(l[i],l[i+1]):undefined};};
 it('hold at the ends and in between, without a corner',()=>{
  const p=S.map((q,i)=>({...q,way:([[0,0,3],[1,1,0],[0,0,-1]] as Vec3[])[i]}));
  expect(at(p,[0,0,0]).after![2]).toBeGreaterThan(.9999);expect(at(p,[40,0,0]).before![2]).toBeLessThan(-.9999);const m=at(p,[20,0,10]);for(const d of [m.before!,m.after!]){expect(d[0]).toBeCloseTo(Math.SQRT1_2,2);expect(d[1]).toBeCloseTo(Math.SQRT1_2,2);}
 });
 it('bend a line of two points, and a ring',()=>{
  const bow=path([{at:[0,0,0],way:[0,0,1]},{at:[20,0,0],way:[0,0,-1]}]);expect(bow.segments.every(s=>s.kind==='arc')).toBe(true);expect(Math.max(...pathPoints(bow).map(p=>p[2]))).toBeGreaterThan(4);
  const ring=([[10,0,0],[0,10,0],[-10,0,0],[0,-10,0]] as Vec3[]).map((q,i)=>({at:q,smooth:true as const,...(i?{}:{way:[0,1,1] as Vec3})})),l=pathPoints(path(ring,true),Math.PI/720);expect(way(l[0],l[1])[2]).toBeCloseTo(Math.SQRT1_2,2);expect(way(l[l.length-2],l[l.length-1])[2]).toBeCloseTo(Math.SQRT1_2,2);
 });
 it('are refused at corners and beside straight lines',()=>{
  expect(()=>path([{at:[0,0,0]},{at:[1,0,0],way:[0,0,1]},{at:[2,0,1]}])).toThrow(/corner/);expect(()=>path([{at:[0,0,0],straight:true,way:[0,0,1]},{at:[1,0,0],smooth:true},{at:[2,0,1]}])).toThrow(/straight line/);
 });
 it('leave curves without them as they were',()=>{expect(JSON.stringify(path(S))).toBe(JSON.stringify(path(S.map(q=>({...q})))));const s=createCadSession();s.addSketch({kind:'space',id:'c',points:S});expect(s.state.document.version).toBe(98);});
 it('are given, shown and kept by command',async()=>{
  const s=createCadSession();await run(s,'draw-curve new "W" : 0,0,0 way z ; 20,0,10 smooth way 1,1,0 ; 40,0,0 way -z');const [c]=curves(s);expect(c.profile.points.map(p=>p.way)).toEqual([[0,0,1],[1,1,0],[0,0,-1]]);expect(s.state.document.version).toBe(100);
  const shown=await run(s,'draw-curve show "W"');expect(shown).toContain('0,0,0 way z ; 20,0,10 smooth way 1,1,0 ; 40,0,0 way -z');expect(parseDocument(serializeDocument(s.state.document))).toEqual(s.state.document);
  for(const bad of ['q','0,0,0','1,2','1,2,x'])await expect(run(s,`draw-curve edit "W" : 0,0,0 way ${bad} ; 1,1,1`)).rejects.toThrow(/direction/);await expect(run(s,'draw-curve edit "W" : 0,0,0 ; 5,0,0 way z ; 9,9,9')).rejects.toThrow(/corner/);
 });
});
