// SPDX-License-Identifier: BSD-3-Clause
// Solids of drawn sketches: the same sizes on both kernels, separate shapes in one step, and faces named after the curves.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,identityTransform,serializeDocument,parseDocument} from '@brickwright/cad-core';
import type {CadDocument,DrawnCurve,ExactCommandHost,SketchDrawingProfile,SketchPoint} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,exactKernelIdentity,runExactRequest,EXACT_LIMITS_DESKTOP} from '@brickwright/cad-exact';

let exact:Awaited<ReturnType<typeof createExactBackend>>,mesh:Awaited<ReturnType<typeof createGeometryKernel>>,host:ExactCommandHost;
beforeAll(async()=>{[exact,mesh]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);host={run:async request=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};},120_000);
const drawing=(points:Record<string,SketchPoint>,curves:DrawnCurve[]):SketchDrawingProfile=>({kind:'drawing',id:'d',points,curves});
const line=(id:string,from:string,to:string):DrawnCurve=>({id,kind:'line',from,to}),circle=(id:string,center:string,radius:number):DrawnCurve=>({id,kind:'circle',center,radius});
const plate=()=>drawing({a:[5,0],b:[45,0],c:[45,30],d:[5,30],m:[25,15],e:[60,10]},[line('s','a','b'),line('e','b','c'),line('n','c','d'),line('w','d','a'),circle('hole','m',8),circle('pin','m',3),circle('post','e',4)]);
const AREA=1200-Math.PI*64+Math.PI*9+Math.PI*16;
const faces=(doc:CadDocument,id:string)=>{const r=runExactRequest(exact,{operation:'faces',document:doc,bodies:[id]});if(r.operation!=='faces')throw new Error('faces');return r.bodies[0].faces;};

describe('a drawn sketch as a solid',()=>{
 it('is extruded with its hole, the pin in the hole and the post beside it',()=>{
  const session=createCadSession(),sketch=session.addSketch(plate(),{name:'Plate'}),id=session.extrudeSketch(sketch,{distance:10});
  const doc=session.state.document;expect(exact.measure(doc).bodies[0].volume).toBeCloseTo(AREA*10,4);
  const body=mesh.evaluate(doc).bodies[0];expect(volumeOf(body.positions,body.indices)/(AREA*10)).toBeCloseTo(1,2);
  const names=faces(doc,id).map(f=>f.name);for(const part of ['ks.','ke.','kn.','kw.','khole.','kpin.','kpost.'])expect(names.some(n=>n.includes(part)),part+' in '+names.join(' ')).toBe(true);
 });
 it('is turned round an axis',()=>{
  const session=createCadSession(),sketch=session.addSketch(plate(),{name:'Ring'});session.revolveSketch(sketch,{angle:360,axisOffset:0});
  const volume=2*Math.PI*(25*(1200-Math.PI*64+Math.PI*9)+60*Math.PI*16);
  expect(exact.measure(session.state.document).bodies[0].volume).toBeCloseTo(volume,2);
  const body=mesh.evaluate(session.state.document).bodies[0];expect(volumeOf(body.positions,body.indices)/volume).toBeCloseTo(1,1);
 });
 it('cuts four holes into a face in one step, and keeps the names of the walls when a hole goes',async()=>{
  const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),box=session.add({kind:'box',size:[60,40,10]},{name:'Block',transform:identityTransform()});
  const holes=drawing({a:[-20,-10],b:[20,-10],c:[20,10],d:[-20,10]},['a','b','c','d'].map(p=>circle('h'+p,p,3)));
  const id=session.addSketch(holes,{name:'Holes'}),run=(command:string)=>createCommandRunner(session,{exact:host}).runAsync(command);
  await run(`face-sketch cut through ${box} --face top --sketch ${id}`);
  const doc=session.state.document;expect(exact.measure(doc).bodies[0].volume).toBeCloseTo(24000-4*Math.PI*9*10,4);
  const walls=(d:CadDocument)=>faces(d,d.roots[0]).filter(f=>f.surface==='cylinder').map(f=>f.name).sort();expect(walls(doc)).toHaveLength(4);
  const next=JSON.parse(serializeDocument(doc)) as CadDocument,cut=Object.values(next.sketches!).find(s=>typeof s.plane==='object')!;
  const p=cut.profile as SketchDrawingProfile;p.curves=p.curves.filter(c=>c.id!=='ha');delete p.points.a;
  for(const node of Object.values(next.nodes))if(node.kind==='exact-feature')delete (node as {display?:unknown}).display;
  const left=walls(parseDocument(JSON.stringify(next)));expect(left).toHaveLength(3);for(const name of left)expect(walls(doc)).toContain(name);
 });
});
function volumeOf(p:ArrayLike<number>,t:ArrayLike<number>){let v=0;for(let i=0;i<t.length;i+=3){const [a,b,c]=[0,1,2].map(k=>[0,1,2].map(j=>p[t[i+k]*3+j]));v+=(a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;}return v;}
