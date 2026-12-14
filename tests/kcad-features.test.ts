// SPDX-License-Identifier: BSD-3-Clause
// Fillets, chamfers and shells in kernelCAD scripts: kept as exact features between code bodies. Volumes are
// worked out by hand, and were checked against kernelCAD itself (OpenCASCADE) for the lab's scripts.
import {beforeAll,expect,it} from 'vitest';
import {importKernelCADFile,importKernelCAD,validateDocument,exactFeatureKey,staleExactFeatures,createCadSession} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost} from '@brickwright/cad-core';
import {createExactBackend,runExactRequest,EXACT_LIMITS_DESKTOP} from '@brickwright/cad-exact';
let exact:ExactCommandHost,calls=0;
beforeAll(async()=>{const backend=await createExactBackend();exact={run:async request=>{calls++;return runExactRequest(backend,request,0,{limits:EXACT_LIMITS_DESKTOP});}};},60000);
const read=(script:string)=>importKernelCADFile('part.kcad.ts',script,{},{ownWork:true},exact);
const measure=async(document:CadDocument)=>{const r=await exact.run({operation:'measure',document,bodies:[]});if(r.operation!=='measure')throw new Error('measure');return r.bodies;};
const volume=async(script:string)=>{const {fragment}=await read(script);validateDocument(fragment);expect(staleExactFeatures(fragment)).toEqual([]);return (await measure(fragment)).reduce((sum,b)=>sum+b.volume,0);};
const corner=1-Math.PI/4;

it('asks the exact kernel only for scripts that need it, and converts the others unchanged',async()=>{
 const script="return assembly('a').part('p', box(10, 20, 5).subtract(cylinder(9, 2).translate(5, 5, -1))).part('q', sphere(3)).model();";
 calls=0;const with_=await read(script),without=await importKernelCADFile('part.kcad.ts',script,{},{ownWork:true});
 expect(calls).toBe(0);
 const programs=(d:CadDocument)=>d.roots.map(id=>{const n=d.nodes[id];return n.kind==='code'?n.program:n.kind;});
 expect(programs(with_.fragment)).toEqual(programs(without.fragment));expect(with_.fragment.version).toBe(without.fragment.version);
 await expect(importKernelCADFile('part.kcad.ts','return box(9, 9, 9).fillet(1);',{},{ownWork:true})).rejects.toThrow(/shape\.fillet/);
 expect(()=>importKernelCAD('return box(9, 9, 9).shell(1, { face: "top" });',{},{ownWork:true})).toThrow(/shape\.shell/);
});
it.each([
 ['one direction',"box(20, 10, 5).fillet(2, { parallel: 'z' })",1000-4*corner*4*5],
 ['a vector direction','box(20, 10, 5).fillet(2, { parallel: [0, 1, 0] })',1000-4*corner*4*10],
 ['the edges of a named face',"box(20, 10, 5).chamfer(1, { face: 'top' })",1000-(1/2*(2*20+2*10)-4/3)],
 ['an edge height',"box(20, 10, 5).chamfer(1, { atZ: 5 })",1000-(1/2*(2*20+2*10)-4/3)],
 ['a normal and extreme face',"box(20, 10, 5).chamfer(1, { face: { byNormal: [0, 0, 1], extreme: 'Z' } })",1000-(1/2*(2*20+2*10)-4/3)],
 ['inside corners only',"box(20, 20, 10).subtract(box(10, 10, 12).translate(10, 10, -1)).fillet(2, { parallel: 'z', concave: true })",3000+corner*4*10],
 ['outside corners only',"box(20, 20, 10).subtract(box(10, 10, 12).translate(10, 10, -1)).fillet(2, { parallel: 'z', convex: true })",3000-5*corner*4*10],
 ['groups with different radii',"box(20, 10, 5).fillet([{ edges: { parallel: 'z', atX: 0 }, radius: 2 }, { edges: { parallel: 'z', atX: 20 }, radius: 1 }])",1000-2*corner*4*5-2*corner*5],
 ['an open shell',"box(20, 10, 5).shell(1, { face: 'top' })",1000-18*8*4],
 ['a shell open on two faces',"box(20, 10, 5).shell(1, { face: ['top', 'bottom'] })",1000-18*8*5],
 ['a feature on a feature',"box(20, 10, 5).fillet(2, { parallel: 'z' }).subtract(cylinder(9, 1).translate(10, 5, -1))",1000-4*corner*4*5-Math.PI*5],
])('selects %s as kernelCAD does',async(_name,shape,expected)=>{expect(await volume(`return ${shape};`)).toBeCloseTo(expected,4);},60000);
it('rounds every sharp edge without a selector',async()=>{
 // Minkowski sum of the inner box with a ball of the radius.
 const [a,b,c,r]=[18,8,3,1];expect(await volume('return box(20, 10, 5).fillet(1);')).toBeCloseTo(a*b*c+2*r*(a*b+b*c+a*c)+Math.PI*r*r*(a+b+c)+4/3*Math.PI*r**3,4);
},60000);
it('places features by what the script does afterwards: moves, turns, scales, mirrors, copies',async()=>{
 const part="box(20, 10, 5).fillet(2, { parallel: 'z', atX: 0, atY: 0 })",box=async(tail:string)=>{const {fragment}=await read(`return ${part}${tail};`),[body]=await measure(fragment);return {v:body.volume,min:body.bounds.min,max:body.bounds.max};};
 const one=1000-corner*4*5,close=(a:readonly number[],b:number[])=>a.forEach((v,i)=>expect(v).toBeCloseTo(b[i],6));
 const turned=await box('.rotateZ(90).translate(1, 2, 3)');expect(turned.v).toBeCloseTo(one,5);close(turned.min,[-9,2,3]);close(turned.max,[1,22,8]);
 const scaled=await box('.scale(2)');expect(scaled.v).toBeCloseTo(8*one,4);close(scaled.max,[40,20,10]);
 const flipped=await box('.reflect("yz")');expect(flipped.v).toBeCloseTo(one,5);close(flipped.min,[-20,0,0]);close(flipped.max,[0,10,5]);
 // The rounded corner goes with the mirror image: a probe at the corner meets nothing but the round.
 const {fragment}=await read(`return ${part}.reflect('yz').intersect(box(2, 2, 5).translate(-2, 0, 0));`);expect((await measure(fragment))[0].volume).toBeCloseTo(Math.PI*5,4);
 const copies=await read(`let s = ${part}; for (const x of [30, 60]) s = s.union(${part}.translate(x, 0, 0)); return s;`);
 expect(staleExactFeatures(copies.fragment)).toEqual([]);expect((await measure(copies.fragment))[0].volume).toBeCloseTo(3*one,4);
},90000);
it('refuses by name what it cannot select with certainty',async()=>{
 for(const [shape,message] of [["box(9, 9, 9).fillet(1, { face: 'rim' })",/labelled 'rim'/],["box(9, 9, 9).chamfer(1, 'top', {})",/second leg/],["box(9, 9, 9).fillet(1, 'top', 2)",/changes along the edge/],["box(9, 9, 9).draft(3)",/shape\.draft/],["box(9, 9, 9).shell(1)",/without an open face/],["box(9, 9, 9).fillet(1, { minAngle: 20 })",/minAngle/],
  // The corner between three rounds has no name of its own.
  ["box(9, 9, 9).fillet(1).chamfer(0.2, { atX: 8.6, atY: 8.6, atZ: 8.6, tolerance: 0.3 })",/earlier fillet|matches no edge/]] as const)await expect(read(`return ${shape};`)).rejects.toThrow(message);
 await expect(read("return box(9, 9, 9).fillet(1, { atZ: 2 });")).rejects.toThrow(/Line 1/);
},60000);
it('enters the model as an editable tree without stale features',async()=>{
 const {fragment}=await read("meta({ license: 'CC-BY-4.0', author: 'A' });\nreturn assembly('a').part('lid', box(20, 10, 5).fillet(1, { parallel: 'z' }).shell(1, { face: 'top' }).union(box(2, 2, 9)).color('#ff0000')).part('pin', cylinder(5, 2)).model();");
 expect(fragment.version).toBeGreaterThanOrEqual(44);expect(fragment.roots).toHaveLength(2);
 expect(Object.values(fragment.nodes).map(n=>n.kind).sort()).toEqual(['boolean','code','code','code','exact-feature','exact-feature']);
 const lid=fragment.nodes[fragment.roots[0]];expect(lid.name).toMatch(/lid$/);expect(lid.color.toLowerCase()).toBe('#ff0000');expect(lid.provenance).toHaveLength(1);
 // A feature on a feature keeps its mesh when insertion gives every node a new id.
 const session=createCadSession(undefined);session.insert(fragment,[0,0,0]);
 expect(staleExactFeatures(session.state.document)).toEqual([]);session.dispose();
},60000);
it('builds again when the kernel numbers the faces differently between two evaluations, and never rounds another edge',async()=>{
 // The request for the result names the edge at (10, 10) instead, as after a renumbering of the side faces.
 const turned=(times:number):ExactCommandHost=>{let left=times,other:string[]=[];return {run:async request=>{
  if(request.operation==='drawing'){const result=await exact.run(request);if(result.operation!=='drawing')throw new Error('drawing');
   const [body]=result.bodies,edge=body.edges.find(e=>Array.from({length:e.points.length/3},(_,i)=>i).every(i=>Math.hypot(e.points[3*i]-10,e.points[3*i+1]-10)<1e-6))!;other=edge.faces.map(i=>body.faces[i].name!).sort();return result;}
  if(request.operation!=='feature-display'||left--<=0)return exact.run(request);
  const document=structuredClone(request.document);
  for(const node of Object.values(document.nodes))if(node.kind==='exact-feature')node.edges={references:[{faces:other as [string,string]}]};
  const result=await exact.run({...request,document});if(result.operation!=='feature-display')throw new Error('display');
  return {...result,features:result.features.map(f=>({...f,display:{...f.display,sourceKey:exactFeatureKey(request.document,f.id)}}))};
 }};};
 const script="return extrudePolygon([[0, 0], [10, 0], [10, 10], [0, 10]], 5).fillet(2, { parallel: 'z', atX: 0, atY: 0 });";
 const once=await importKernelCADFile('a.kcad.ts',script,{},{ownWork:true},turned(1)),[node]=Object.values(once.fragment.nodes).filter(n=>n.kind==='exact-feature'),p=node.kind==='exact-feature'?node.display!.positions:[];
 const has=(x:number,y:number)=>Array.from({length:p.length/3},(_,i)=>Math.hypot(p[3*i]-x,p[3*i+1]-y)).some(d=>d<1e-6);
 expect([has(0,0),has(10,0),has(10,10),has(0,10)]).toEqual([false,true,true,true]);
 await expect(importKernelCADFile('a.kcad.ts',script,{},{ownWork:true},turned(99))).rejects.toThrow(/Line 1: .*does not find again with certainty|Line 1: .*no longer exist/);
},60000);
