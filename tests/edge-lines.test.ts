// SPDX-License-Identifier: BSD-3-Clause
// Lines through space along edges of a body (document version 105): true lines and arcs, pipes along them, and following the body.
import {beforeAll,describe,expect,it} from 'vitest';
import {arcCircle,behindPlaneSketches,createCadSession,createCommandRunner,identityTransform,parseDocument,serializeDocument,sketchCurve,spacePath,staleExactFeatures,turnedLine,validateDocument} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,SpacePoint,SpaceProfile,Vec3} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{exact=await createExactBackend();host={run:async request=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};},120_000);
const value=(v:unknown)=>v as number,gap=(a:readonly number[],b:readonly number[])=>Math.hypot(...a.map((v,i)=>v-b[i]));
function start(){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),runner=createCommandRunner(session,{exact:host});
 const run=async(line:string)=>(await runner.runAsync(line)).output,edges=(id:string)=>exact.edges(session.state.document,[id]).bodies[0].edges;
 const line=(name:string)=>Object.values(session.state.document.sketches??{}).find(s=>s.name===name)!,profile=(name:string)=>line(name).profile as SpaceProfile,path=(name:string)=>sketchCurve(session.state.document,line(name)).path;
 return {session,run,edges,line,profile,path};
}
const at=(position:Vec3,rotation:Vec3=[0,0,0])=>({...identityTransform(),position,rotation});
const length=(p:{start:Vec3;segments:readonly any[]})=>{let a=p.start,sum=0;for(const s of p.segments){if(s.kind==='line')sum+=gap(s.to,a);else{const c=arcCircle(a,s)!;sum+=c.angle*Math.hypot(...c.x);}a=s.to;}return sum;};
const top=(edges:ReturnType<ReturnType<typeof start>['edges']>,z:number)=>edges.filter(e=>e.points.every(p=>Math.abs(p[2]-z)<1e-6)).map(e=>e.number);

describe('arcs between points of a curve',()=>{
 const p:SpacePoint[]=[{at:[0,0,0],straight:true},{at:[10,0,0],through:[10+5*Math.SQRT1_2,5-5*Math.SQRT1_2,0]},{at:[15,5,0],straight:true},{at:[15,20,0]}];
 it('are true arcs, and what runs on smoothly takes their direction',()=>{
  const {segments}=spacePath({kind:'space',id:'a',points:p},value);expect(segments.map(s=>s.kind)).toEqual(['line','arc','line']);
  const smooth=spacePath({kind:'space',id:'a',points:[p[1],{at:[15,5,0],smooth:true},{at:[20,15,4]}]},value),[arc,next]=smooth.segments;expect(arc).toMatchObject({kind:'arc',to:[15,5,0]});
  // The arc ends upwards along Y, and so the next piece begins.
  expect(next.kind).toBe('arc');const c=arcCircle([15,5,0],next as never)!,n=Math.hypot(...c.y);expect(gap(c.y.map(v=>v/n),[0,1,0])).toBeLessThan(1e-6);
 });
 it('cannot be rounded at their ends, and are refused in older documents',()=>{
  expect(()=>spacePath({kind:'space',id:'a',points:[p[0],{...p[1],radius:1},p[2]]},value)).toThrow(/two straight lines/);
  const s=createCadSession();s.addSketch({kind:'space',id:'a',points:p},{name:'A'});const doc=JSON.parse(serializeDocument(s.state.document));expect(doc.version).toBe(105);doc.version=104;expect(()=>validateDocument(doc)).toThrow(/105/);
 });
 it('run the other way round along the same way',()=>{
  const open:SpaceProfile={kind:'space',id:'a',points:p},ring:SpaceProfile={kind:'space',id:'b',closed:true,points:[{at:[0,0,0],straight:true},{at:[10,0,0],through:[15,5,0]},{at:[10,10,0],straight:true},{at:[0,10,0],straight:true}]};
  for(const one of [open,ring]){const a=spacePath(one,value),b=spacePath(turnedLine(one),value);expect(length(b)).toBeCloseTo(length(a),9);expect(spacePath(turnedLine(turnedLine(one)),value)).toEqual(a);}
  expect(turnedLine(open).points[0].at).toEqual([15,20,0]);expect(turnedLine(ring).points[0].at).toEqual([0,0,0]);expect(turnedLine(ring).points[1].at).toEqual([0,10,0]);
 });
});

describe('lines along edges of a body',{timeout:120_000},()=>{
 it('the rim of a cylinder is a circle of three true arcs, and a pipe along it a torus',async()=>{
  const {session,run,edges,path}=start(),id=session.add({kind:'cylinder',radius:10,height:20,segments:64},{name:'Post',transform:at([5,0,10])});
  await run(`draw-curve edges "Post" ${top(edges(id),20).join(' ')} --name "Rim"`);const p=path('Rim');expect(p.segments.map(s=>s.kind)).toEqual(['arc','arc','arc']);
  let a=p.start;for(const s of p.segments){const c=arcCircle(a,s as never)!;expect(gap(c.centre,[5,0,20])).toBeLessThan(1e-6);a=s.to;}
  expect(length(p)).toBeCloseTo(20*Math.PI,6);await run('pipe "Rim" 2 --name "Bead"');const bead=session.state.document.roots.at(-1)!;
  expect(exact.measure(session.state.document,[bead]).bodies[0].volume).toBeCloseTo(2*Math.PI**2*10,3);
 });
 it('follows the size of the body with its pipe, stays when the body moves, and undoes in one step',async()=>{
  const {session,run,edges,line,path}=start(),id=session.add({kind:'cylinder',radius:10,height:20,segments:64},{name:'Post',transform:at([0,0,10],[0,0,40])});
  await run(`draw-curve edges "Post" ${top(edges(id),20).join(' ')} --name "Rim"`);await run('pipe "Rim" 2 --name "Bead"');const bead=session.state.document.roots.at(-1)!,volume=()=>exact.measure(session.state.document,[bead]).bodies[0].volume;
  session.update(id,{transform:at([50,0,10])} as never);expect(behindPlaneSketches(session.state.document)).toEqual([]);
  session.update(id,{radius:12} as never);expect(behindPlaneSketches(session.state.document)).toEqual([line('Rim').id]);const revision=session.state.revision;
  await run('recompute exact all');expect(session.state.revision).toBe(revision+1);expect(behindPlaneSketches(session.state.document)).toEqual([]);expect(staleExactFeatures(session.state.document)).toEqual([]);
  expect(length(path('Rim'))).toBeCloseTo(24*Math.PI,6);expect(volume()).toBeCloseTo(2*Math.PI**2*12,3);session.undo();expect(length(path('Rim'))).toBeCloseTo(20*Math.PI,6);
 });
 it('a chain with rounds is one ring of lines and arcs, in whatever order it was chosen',async()=>{
  const {session,run,edges,profile,path}=start();const block=session.add({kind:'box',size:[40,30,8]},{name:'Plate'}),upright=edges(block).filter(e=>Math.abs(e.points[0][2]-e.points.at(-1)![2])>7).map(e=>e.number);expect(upright).toHaveLength(4);
  await run(`fillet 6 Plate edges ${upright.join(' ')}`);const id=session.state.document.roots[0];
  const all=edges(id),z=Math.max(...all.flatMap(e=>e.points.map(p=>p[2]))),rim=top(all,z);expect(rim).toHaveLength(8);
  await run(`draw-curve edges "${id}" ${[rim[3],rim[0],rim[6],rim[1],rim[7],rim[2],rim[5],rim[4]].join(' ')} --name "Rim"`);
  const p=profile('Rim');expect(p.closed).toBe(true);expect(p.along!.edges).toHaveLength(8);expect(path('Rim').segments.map(s=>s.kind).sort()).toEqual([...Array(4).fill('arc'),...Array(4).fill('line')]);
  expect(length(path('Rim'))).toBeCloseTo(2*28+2*18+12*Math.PI,6);
 });
 it('edges that do not go on from one another give a line each; corners stay corners',async()=>{
  const {session,run,edges}=start(),id=session.add({kind:'box',size:[20,30,10]},{name:'Block',transform:at([0,0,5])}),all=edges(id),upright=all.filter(e=>Math.abs(e.points[0][2]-e.points.at(-1)![2])>9).map(e=>e.number);
  await run(`draw-curve edges "Block" ${upright.slice(0,2).join(' ')}`);expect(Object.values(session.state.document.sketches!).map(s=>s.name)).toEqual(['Edge of Block 1','Edge of Block 2']);
  await run(`draw-curve edges "Block" ${top(all,10).join(' ')} --name "Top"`);const p=Object.values(session.state.document.sketches!).at(-1)!.profile as SpaceProfile;expect(p.points).toHaveLength(4);expect(p.closed).toBe(true);expect(p.points.some(q=>q.smooth)).toBe(false);
 });
 it('an edge that is no circle keeps within 0.012 mm of its surfaces',async()=>{
  const {session,run,path}=start();session.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:'return subtract(cylinder(10, 40), rotate([0, 90, 0], cylinder(6, 60)));'},'Cross');const id=session.state.document.roots[0];
  const rim=exact.edges(session.state.document,[id]).bodies[0].edges.filter(e=>e.points.every(p=>Math.abs(Math.hypot(p[1],p[2])-6)<1e-3&&p[0]>0)).map(e=>e.number);expect(rim.length).toBeGreaterThan(0);
  await run(`draw-curve edges "Cross" ${rim.join(' ')} --name "Mouth"`);const p=path('Mouth');let a=p.start;
  for(const s of p.segments){const c=s.kind==='arc'?arcCircle(a,s as never):undefined;for(const f of [.25,.5,.75]){const q=c?c.centre.map((v,i)=>v+c.x[i]*Math.cos(c.angle*f)+c.y[i]*Math.sin(c.angle*f)):a.map((v,i)=>v+(s.to[i]-v)*f);expect(Math.abs(Math.hypot(q[0],q[1])-10)).toBeLessThan(.012);expect(Math.abs(Math.hypot(q[1],q[2])-6)).toBeLessThan(.012);}a=s.to;}
 });
 it('is saved and read again unchanged, goes along with a copy, and says so when an edge is gone',async()=>{
  const {session,run,edges,line}=start(),id=session.add({kind:'cylinder',radius:10,height:20,segments:64},{name:'Post',transform:at([0,0,10])});
  await run(`draw-curve edges "Post" ${top(edges(id),20).join(' ')} --name "Rim"`);const doc=session.state.document;expect(doc.version).toBe(105);expect(parseDocument(serializeDocument(doc)).sketches).toEqual(doc.sketches);
  await expect(run('draw-curve rules "Rim" : length 1 2 5')).rejects.toThrow(/runs along edges/);expect(await run('draw-curve show "Rim"')).toMatch(/Along 1 edges of Post/);
  await run('pipe "Rim" 2 --name "Bead"');session.select([...session.state.document.roots]);session.insert(session.fragment(),[60,0,0]);const copies=Object.values(session.state.document.sketches!).map(s=>s.profile as SpaceProfile).filter(p=>p.along);
  expect(new Set(copies.map(p=>p.along!.body)).size).toBe(2);for(const p of copies)for(const e of p.along!.edges)expect(e.faces.every(f=>f.startsWith(p.along!.body))).toBe(true);expect(behindPlaneSketches(session.state.document)).toEqual([]);
  await expect(run('draw-curve edges "Bead" 99')).rejects.toThrow(/no edge 99/);
  const bad=JSON.parse(serializeDocument(session.state.document));bad.sketches[line('Rim').id].profile.along.edges=[];expect(()=>validateDocument(bad)).toThrow();
 });
});
