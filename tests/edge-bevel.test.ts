// SPDX-License-Identifier: BSD-3-Clause
// A bevel on a straight edge below the corner of two roundings (packages/exact/src/edge-bevel.ts), as reported from a
// cube with a rounded top: the kernel followed the crease between the roundings and refused every width.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {createExactBackend} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {chamferEdges} from '../packages/exact/src/edge-bevel.js';

let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend({},await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')}));},120_000);
type Vec=readonly number[];
const upright=(p:Vec,q:Vec)=>Math.hypot(p[0]-q[0],p[1]-q[1])<1e-6;
/** What the flat x + y = 40 − w takes off a corner of the 40 mm cube whose top edges are rounded with radius r. */
function expected(w:number,r:number):number{
 let sum=0;const n=20000,low=40-r;
 // In the rounding, at height z both sides stand back by s: the cut triangle has the legs w − 2s.
 for(let i=0;i<n;i++){const s=r-Math.sqrt(r*r-((i+.5)/n*r)**2);sum+=Math.max(0,w-2*s)**2/2;}
 return w*w/2*low+sum*r/n;
}
describe('bevel below a rounded corner',{timeout:120_000},()=>{
 it('runs out in the rounding, on one edge and on all four, in every direction of the body',()=>{
  const k=exact.kernel;
  k.scope(()=>{
   const cube=k.box([40,40,40]),top=k.topology(cube).edges.flatMap((e,i)=>e.points.every(p=>Math.abs(p[2]-20)<1e-6)?[i]:[]);
   const rounded=k.fillet(cube,3,{edgeIndices:top}),sides=k.topology(rounded).edges.flatMap((e,i)=>upright(e.points[0],e.points.at(-1)!)?[i]:[]);
   expect(sides).toHaveLength(4);
   for(const width of [1.4,5]){
    for(const edge of sides){const made=chamferEdges(k,rounded,width,{edgeIndices:[edge]});expect(k.volume(rounded)-k.volume(made)).toBeCloseTo(expected(width,3),3);expect(k.solidCount(made)).toBe(1);}
    expect(k.volume(rounded)-k.volume(chamferEdges(k,rounded,width,{edgeIndices:sides}))).toBeCloseTo(4*expected(width,3),2);
   }
   for(const [axis,angle] of [[[1,0,0],90],[[0,1,0],180],[[1,2,3],77]] as const){
    const turned=k.translate(k.rotate(rounded,axis,angle),[7,-3,11]);
    expect(k.volume(turned)-k.volume(chamferEdges(k,turned,1.4,{edgeIndices:[sides[0]]}))).toBeCloseTo(expected(1.4,3),3);
   }
   // No room: refused as before. And where the kernel can do it itself, its result is used.
   expect(()=>chamferEdges(k,rounded,50,{edgeIndices:[sides[0]]})).toThrow();
   expect(k.volume(cube)-k.volume(chamferEdges(k,cube,2,{edgeIndices:[top[0]]}))).toBeCloseTo(80,6);
  });
 });
 it('takes two widths, or a width and an angle, there as it does on a plain edge',()=>{
  const k=exact.kernel;
  k.scope(()=>{
   const cube=k.box([40,40,40]),flat=(s:typeof cube)=>k.topology(s),top=flat(cube).edges.flatMap((e,i)=>e.points.every(p=>Math.abs(p[2]-20)<1e-6)?[i]:[]);
   const rounded=k.fillet(cube,3,{edgeIndices:top});
   for(const options of [{distance2:4},{angle:60},{angle:30}]){
    // The bevel cuts the same triangle at the bottom of the plain cube and of the rounded one.
    const foot=(solid:typeof cube)=>{const t=flat(solid),edge=t.edges.findIndex(e=>upright(e.points[0],e.points.at(-1)!)),reference={faceIndices:[t.edges[edge].faces[0]]},made=chamferEdges(k,solid,2,{edgeIndices:[edge]},{reference,...options} as never);return flat(made).faces.find(f=>f.surface==='plane'&&f.normal[2]<-.99)!.area;};
    expect(foot(rounded)).toBeCloseTo(foot(cube),6);expect(foot(cube)).toBeCloseTo(1600-(options.distance2??2*Math.tan(options.angle!*Math.PI/180)),4);
   }
  });
 });
});
