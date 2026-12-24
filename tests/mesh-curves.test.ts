// SPDX-License-Identifier: BSD-3-Clause
// Arcs and free curves in the outlines of meshes, and the meshes that keep their straight sides because something counts their faces.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,createDocument,evenSpurGearPolygon,numberedMeshes,outlineLoss,spurGearPolygon,validateDocument} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,SolidNode} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,lowerDocumentNode,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createSmlibKernel} from '@crispcad/exact-kernel';
import type {ExactKernel} from '@crispcad/exact-kernel';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {outlineCurves} from '../packages/core/src/mesh-curves.js';
import {constructionDocument} from '../packages/editor/src/advanced-shapes.js';

type P=[number,number];
const arc=(x:number,y:number,r:number,from:number,to:number,sides:number):P[]=>Array.from({length:sides+1},(_,i)=>{const a=(from+(to-from)*i/sides)*Math.PI/180;return [x+r*Math.cos(a),y+r*Math.sin(a)];});
const kinds=(points:P[])=>outlineCurves(points,1e-5)?.map(c=>(c.arc?'arc':c.spline?'free':'side')+c.sides);
const slot=(sides:number):P[]=>[...arc(10,0,4,-90,90,sides),...arc(-10,0,4,90,270,sides)];
const ellipse=(n:number):P[]=>Array.from({length:n},(_,i)=>[12*Math.cos(2*Math.PI*i/n),8*Math.sin(2*Math.PI*i/n)]);

describe('curves in an outline of straight sides',()=>{
 it('finds the arcs of a slot and the straight sides between them, wherever the outline starts and either way round',()=>{
  const points=slot(16);for(const turn of [0,5,16,20])for(const back of [false,true]){
   const shifted=[...points.slice(turn),...points.slice(0,turn)];if(back)shifted.reverse();
   expect([...kinds(shifted)!].sort()).toEqual(['arc16','arc16','side1','side1']);
   for(const c of outlineCurves(shifted,1e-5)!)if(c.arc){expect(c.arc.radius).toBeCloseTo(4,9);expect(Math.abs(c.arc.at[0])).toBeCloseTo(10,9);}
  }
 });
 it('leaves corners alone: steps wider than those of 16 sides, and too few of them',()=>{
  expect(kinds(slot(6))).toBeUndefined();expect(kinds(slot(3))).toBeUndefined();
  expect(kinds([[0,0],[10,0],[10,5],[0,5]])).toBeUndefined();expect(kinds(arc(0,0,5,0,360,12).slice(1))).toBeUndefined();
  expect(kinds([[0,0],[10,0],...arc(8,8,2,0,90,3),[0,10]])).toBeUndefined();
 });
 it('finds one free curve in an ellipse, closed smoothly, and none in a star or a stepped edge',()=>{
  const [curve,...rest]=outlineCurves(ellipse(64),1e-5)!;expect(rest).toEqual([]);expect(curve).toMatchObject({sides:64,spline:true});expect(curve.starts).toEqual(curve.ends);
  expect(kinds(Array.from({length:40},(_,i):P=>{const a=2*Math.PI*i/40,r=i%2?6:9;return [r*Math.cos(a),r*Math.sin(a)];}))).toBeUndefined();
  expect(kinds([...Array.from({length:20},(_,i):P=>[i>>1,(i+1)>>1]),[0,30]])).toBeUndefined();
 });
 it('gives a free curve the direction of a straight side that runs into it, and none at a corner',()=>{
  // A parabola that leaves the straight side level at the origin and ends in a corner.
  const points:P[]=[[-8,0],...Array.from({length:21},(_,i):P=>[i/2,(i/2)**2/20]),[-8,5]],free=outlineCurves(points,1e-5)!.find(c=>c.spline)!;
  expect(free.sides).toBe(20);expect(free.starts![0]).toBeCloseTo(1,9);expect(free.starts![1]).toBeCloseTo(0,9);expect(free.ends).toBeUndefined();
 });
 it('knows how much the straight sides leave out',()=>{
  const points=slot(16),loss=outlineLoss(points,outlineCurves(points,1e-5)!);expect(loss.area).toBeCloseTo(Math.PI*16-32*8*Math.sin(Math.PI/16),9);expect(loss.sag).toBeCloseTo(4*(1-Math.cos(Math.PI/32)),9);
  const round=ellipse(64),off=Math.PI*96-32*96*Math.sin(2*Math.PI/64),free=outlineLoss(round,outlineCurves(round,1e-5)!).area;expect(free).toBeGreaterThanOrEqual(off*.999);expect(free).toBeLessThan(off*1.2);
 });
});

let k:ExactKernel,exact:ExactBackend,host:ExactCommandHost,mesh:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{k=await createSmlibKernel();exact=await createExactBackend();mesh=await createGeometryKernel();host={run:async request=>runExactRequest(exact,request as never,0,{limits:EXACT_LIMITS_DESKTOP}) as never};},120_000);
const topology=(doc:CadDocument,id=doc.roots[0])=>k.topology(lowerDocumentNode(k,doc,id,{named:true}));
const volume=(doc:CadDocument)=>exact.measure(doc,[doc.roots[0]]).bodies[0].volume;
async function run(doc:CadDocument,command:string):Promise<CadDocument>{const session=createCadSession(doc,{kernels:[exactKernelIdentity]});await createCommandRunner(session,{exact:host}).runAsync(command);return session.state.document;}
const numberedName=/:f\d+$/;

describe('library shapes with curved outlines',()=>{
 it.each([['teardrop',5],['heart',4],['crescent',4],['port',6]] as const)('%s has a face for each curve and takes a round',async(id,faces)=>{
  const doc=constructionDocument(id,'P','#888888','ABC'),shown=mesh.evaluate(doc).bodies[0].volume,found=topology(doc);
  expect(found.faces).toHaveLength(faces);expect(found.faces.every(f=>!numberedName.test(f.name!))).toBe(true);expect(new Set(found.faces.map(f=>f.name)).size).toBe(faces);
  expect(volume(doc)/shown).toBeGreaterThan(1);expect(volume(doc)/shown).toBeLessThan(1.003);
  const side=id==='teardrop'?'y':'z',now=await run(doc,`fillet 0.3 "${doc.roots[0]}" --face ${side}`);
  expect(now.nodes[now.roots[0]].kind).toBe('exact-feature');expect(volume(now)).toBeLessThan(volume(doc));expect(volume(now)).toBeGreaterThan(volume(doc)*.98);
 },60_000);
 it('lettering has smooth letters',()=>{expect(topology(constructionDocument('text','P','#888888','ABC')).faces.length).toBeLessThan(60);},60_000);
 it('a new gear has one face for each fillet, flank, tip and root, and takes a bevel on its rim',async()=>{
  const doc=constructionDocument('gear','P','#888888','ABC'),found=topology(doc);expect(found.faces).toHaveLength(20*6+3);
  const now=await run(doc,`chamfer 0.3 "${doc.roots[0]}" --face z`);expect(now.nodes[now.roots[0]].kind).toBe('exact-feature');expect(volume(now)/volume(doc)).toBeCloseTo(.998,2);
 },240_000);
 it('the gear of older projects, with few and uneven steps in its roots, is left as it is',()=>{
  const gear={module:1.5,teeth:20,pressureAngleDeg:20,backlash:0},old=spurGearPolygon(gear) as P[],even=evenSpurGearPolygon(gear) as P[],area=(p:P[])=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+(a[0]*b[1]-b[0]*a[1])/2;},0);
  expect(outlineCurves(old,2e-5)).toBeUndefined();expect(outlineCurves(even,2e-5)).toHaveLength(120);expect(area(even)/area(old)).toBeCloseTo(1,2);
 },60_000);
});

/** A project from before outlines became smooth: a round on one upright edge, chosen by the numbers of its two faces. */
function stored(id:string):{doc:CadDocument;name:string}{
 const doc=structuredClone(constructionDocument(id,'P','#888888','ABC')),name=doc.roots[0];
 doc.nodes.old={id:'old',name:'Old',kind:'exact-feature',featureVersion:1,operation:'fillet',source:name,size:.2,edges:{references:[{faces:[`${name}:f0`,`${name}:f1`]}]},color:'#888888',transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}} as unknown as SolidNode;
 doc.roots=['old'];return {doc,name};
}
describe('meshes whose faces are counted somewhere',()=>{
 it.each([['heart',66],['teardrop',68]] as const)('the %s of a stored round keeps its %i flat faces, its numbers and the chosen edge',(id,count)=>{
  const {doc,name}=stored(id);expect([...numberedMeshes(doc)]).toEqual([name]);
  const before=topology(doc,name);expect(before.faces).toHaveLength(count);expect(before.faces.map(f=>f.name)).toEqual(before.faces.map((_,i)=>`${name}:f${i}`));
  // Any edge that is one by its two faces, chosen as a saved project names it.
  const pairs=before.edges.map(e=>e.faces.map(f=>before.faces[f].name!).sort() as [string,string]),upright=before.edges.findIndex(e=>e.faces.every(f=>before.faces[f].area<before.faces.reduce((m,g)=>Math.max(m,g.area),0)*.9));
  (doc.nodes.old as unknown as {edges:unknown}).edges={references:[{faces:pairs[upright]}]};
  const after=topology(doc,'old'),edge=before.edges[upright];
  // The edge is gone, and only that one: its neighbours are where they were.
  const middle=(e:{points:readonly (readonly number[])[]})=>[0,1,2].map(i=>(e.points[0][i]+e.points.at(-1)![i])/2),there=(at:number[],edges:typeof after.edges)=>edges.some(e=>Math.hypot(...middle(e).map((v,i)=>v-at[i]))<1e-6);
  expect(there(middle(edge),after.edges)).toBe(false);
  const kept=before.edges.filter(e=>e!==edge&&!e.faces.some(f=>edge.faces.includes(f))&&there(middle(e),after.edges)).length;expect(kept).toBeGreaterThan(before.edges.length*.8);
 },60_000);
 it('becomes smooth once the round is gone, and a round chosen on the smooth body stays on it',async()=>{
  const {doc,name}=stored('heart');delete doc.nodes.old;doc.roots=[name];expect(numberedMeshes(doc).size).toBe(0);
  const {faces,edges}=topology(doc,name);expect(faces).toHaveLength(4);
  expect(edges).toHaveLength(6);const upright=exact.edges(doc,[name]).bodies[0].edges.find(e=>Math.abs(e.points[0][2]-e.points.at(-1)![2])>1)!;expect(upright.reference).toBeDefined();
  const now=await run(doc,`fillet 0.5 "${name}" edges ${upright.number}`),feature=now.nodes[now.roots[0]];
  expect(JSON.stringify((feature as unknown as {edges:unknown}).edges)).not.toMatch(/:f\d/);expect(numberedMeshes(now).size).toBe(0);
  const again=validateDocument(JSON.parse(JSON.stringify(now)));expect(volume(again)).toBeCloseTo(volume(now),6);expect(topology(again,name).faces).toHaveLength(4);
 },60_000);
 it('finds the numbers in copies, made faces, drawings and mates, and nothing else',()=>{
  const doc=createDocument('N'),solid=(id:string)=>{doc.nodes[id]={id,name:id,kind:'mesh',color:'#888888',positions:[],indices:[],transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}} as unknown as SolidNode;};for(const id of ['a','b','c','d','e','ab'])solid(id);
  const place=doc as unknown as Record<string,unknown>;
  place.drawings=[{notes:['row#2/a:f3','r:g(b=f1!x=gt)','c~mesh.4/12']}];place.assembly={mates:[{face:'d:gs0.1.2'}]};
  expect([...numberedMeshes(doc)].sort()).toEqual(['a','b','c']);
  place.assembly={mates:[{face:'ab:f10'}]};expect([...numberedMeshes(structuredClone(doc))].sort()).toEqual(['a','ab','b','c']);
 });
});
