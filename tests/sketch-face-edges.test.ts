// SPDX-License-Identifier: BSD-3-Clause
// Edges of a face used in the sketch on it follow the body when it changes, with the exact kernel and dart_csp.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {SketchDraft,createCadSession,curvesOfPolylines,emptyDrawing,facePieces,faceSketchFrame,identityTransform,madeCurves,recomputeExactFeatures,replaceMade,runFaceSketchFeature,staleExactFeatures} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,ExactEdgeReference,SketchDrawingProfile,SketchPoint,SketchSolver} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

const g=globalThis as unknown as {self?:unknown;solveBrickwrightDrawing?:(input:string)=>string};
const had=g.self;g.self=g;(0,eval)(readFileSync(new URL('../packages/editor/assets/sketch-constraints.dart.js',import.meta.url),'utf8'));if(had===undefined)delete g.self;else g.self=had;
const solve:SketchSolver=Object.assign(async()=>[],{drawing:async(request:unknown)=>JSON.parse(g.solveBrickwrightDrawing!(JSON.stringify(request)))});
let exact:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{exact=await createExactBackend();host={run:async request=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};},120_000);
const volume=(s:CadSession)=>exact.measure(s.state.document).bodies[0].volume;

/** A 40 × 30 × 20 box whose top is known by its edges, in the order right, back, left, front, in the sketch's own millimetres. */
async function top(){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),box=session.add({kind:'box',size:[40,30,20]},{name:'Block',transform:identityTransform()}),doc=session.state.document;
 const listed=await host.run({operation:'edges',document:doc,bodies:[box]}),faces=await host.run({operation:'faces',document:doc,bodies:[box]});if(listed.operation!=='edges'||faces.operation!=='faces')throw new Error('kernel');
 const face=faces.bodies[0].faces.find(f=>f.normal[2]>.9)!,frame=faceSketchFrame(doc,box,face.name!,face);
 const local=(p:readonly number[]):SketchPoint=>[p[0]-frame.origin[0],p[1]-frame.origin[1]],mid=(e:{points:readonly (readonly number[])[]})=>{const a=local(e.points[0]),b=local(e.points.at(-1)!);return [(a[0]+b[0])/2,(a[1]+b[1])/2];};
 const edges=listed.bodies[0].edges.filter(e=>e.reference?.faces.includes(face.name!)).sort((a,b)=>Math.atan2(mid(a)[1],mid(a)[0]+1e-9*mid(a)[1])-Math.atan2(mid(b)[1],mid(b)[0]+1e-9*mid(b)[1]));
 const at=(x:number,y:number)=>edges.find(e=>Math.hypot(mid(e)[0]-x,mid(e)[1]-y)<1e-6)!;
 const take=(list:typeof edges)=>{const p:SketchDrawingProfile=emptyDrawing('s');p.made=[{id:'edges0',kind:'face',edges:list.map(e=>e.reference!) as ExactEdgeReference[]}];replaceMade(p,'edges0',facePieces('edges0',list.map(e=>curvesOfPolylines([e.points.map(local)]))));return new SketchDraft(p);};
 return {session,box,face:face.name!,at,take};
}
const size=(s:CadSession,box:string,size:[number,number,number])=>s.update(box,{size} as never);
const again=(s:CadSession)=>recomputeExactFeatures(s,host,staleExactFeatures(s.state.document),{solve});

describe('edges of the face in a sketch',()=>{
 it('close an area with a drawn line, and the pocket follows when the body grows',async()=>{
  const {session,box,face,at,take}=await top(),d=take([at(20,0),at(0,15)]);expect(madeCurves(d,'edges0')).toHaveLength(2);
  // A corner cut off: from 10 before the end of the right edge to 10 before the end of the back edge.
  const corner=Object.keys(d.points).find(id=>d.points[id][0]===20&&d.points[id][1]===15)!,a=d.point([20,5]),b=d.point([10,15]);d.line(a,b);
  const [right,back]=madeCurves(d,'edges0').map(c=>c.id);d.rule({kind:'on',point:a,curve:right});d.rule({kind:'on',point:b,curve:back});d.rule({kind:'distance',a:corner,b:a,value:10});d.rule({kind:'distance',a:corner,b,value:10});
  await runFaceSketchFeature(session,host,{source:box,sketch:{profile:d.profile,name:'Corner',plane:{face}},settings:{operation:'cut',size:20,through:true}});
  expect(volume(session)).toBeCloseTo(24000-50*20,4);expect(session.state.document.version).toBe(93);
  size(session,box,[60,50,20]);expect(staleExactFeatures(session.state.document)).toHaveLength(1);const undoable=session.state.revision;await again(session);
  expect(staleExactFeatures(session.state.document)).toEqual([]);expect(session.state.revision).toBe(undoable+1);expect(volume(session)).toBeCloseTo(60000-50*20,4);
  const p=Object.values(session.state.document.sketches!)[0].profile as SketchDrawingProfile;expect(p.points[a][0]).toBeCloseTo(30,6);expect(p.points[a][1]).toBeCloseTo(15,6);
  // Without a solver the change is refused, and nothing is half done.
  size(session,box,[70,50,20]);await expect(recomputeExactFeatures(session,host,staleExactFeatures(session.state.document))).rejects.toThrow(/Corner.*solver/);
  await again(session);expect(volume(session)).toBeCloseTo(70000-1000,4);
 });
 it('are named after the copy when the body is duplicated, and say so when they are gone',async()=>{
  const {session,box,face,at,take}=await top(),d=take([at(20,0)]),edge=madeCurves(d,'edges0')[0].id,m=d.point([10,0]);d.circle(m,3);d.rule({kind:'line-distance',point:m,curve:edge,value:10});
  await runFaceSketchFeature(session,host,{source:box,sketch:{profile:d.profile,name:'Hole',plane:{face}},settings:{operation:'cut',size:5}});
  session.select([session.state.document.roots[0]]);session.insert(session.fragment(),[100,0,0]);
  const doc=session.state.document;expect(doc.roots).toHaveLength(2);const second=doc.nodes[doc.roots[1]];if(second.kind!=='exact-feature')throw new Error('kind');
  size(session,second.source,[60,30,20]);await again(session);
  const centre=(i:number)=>{const n=session.state.document.nodes[session.state.document.roots[i]];if(n.kind!=='exact-feature')throw new Error('kind');const p=session.state.document.sketches![n.sketchId!].profile as SketchDrawingProfile;return p.points[(p.curves.find(c=>c.kind==='circle') as {center:string}).center][0];};
  expect(centre(0)).toBeCloseTo(10,6);expect(centre(1)).toBeCloseTo(20,6);
 });
});
it('a body from a sketch on a datum plane goes into another design with its plane, once',()=>{
 const from=createCadSession(),plane=from.addDatumPlane({name:'Shelf',base:'XY',offset:12} as never) as unknown as string,body=from.addSketchExtrusion({kind:'circle',id:'c',radius:5,segments:32},{name:'Peg',plane:{datum:plane},distance:4});
 const to=createCadSession();from.select([body]);const fragment=from.fragment();to.insert(fragment);to.insert(fragment);
 const doc=to.state.document;expect(Object.values(doc.datumPlanes!).map(p=>p.name)).toEqual(['Shelf','Shelf 2']);for(const s of Object.values(doc.sketches!))expect(doc.datumPlanes![(s.plane as {datum:string}).datum]).toBeDefined();
});
