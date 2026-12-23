// SPDX-License-Identifier: BSD-3-Clause
// Curves in which two bodies cut through each other, on the exact kernel: checked against the formulas of the surfaces.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,pathPoints,spacePath} from '@brickwright/cad-core';
import type {CadSession,SpacePoint,Vec3} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend();},120_000);
const body=(s:CadSession,source:string,name:string)=>{s.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:`return ${source};`},name);return s.state.selection[0];};
type Piece={points:readonly SpacePoint[];closed:boolean};
const meet=(a:string,b:string):readonly Piece[]=>{
 const s=createCadSession(undefined,{kernels:[exactKernelIdentity]}),bodies=[body(s,a,'A'),body(s,b,'B')],result=runExactRequest(exact,{operation:'meet-curves',document:s.state.document,bodies},0,{limits:EXACT_LIMITS_DESKTOP});
 if(result.operation!=='meet-curves')throw new Error('wrong result');return result.pieces;
};
const line=(p:Piece):Vec3[]=>pathPoints(spacePath({kind:'space',id:'x',points:[...p.points],...(p.closed?{closed:true as const}:{})},v=>v as number),Math.PI/90);
const long=(l:Vec3[])=>l.slice(1).reduce((n,p,i)=>n+Math.hypot(...p.map((v,j)=>v-l[i][j])),0);
const round=(p:Piece)=>p.points.map(q=>q.at.map(v=>Math.round((v as number)*1e3)/1e3+0));
/** Every point of the curve within 0.012 mm of both surfaces. */
const near=(p:Piece,...off:((p:Vec3)=>number)[])=>{const l=line(p);expect(l.length).toBeGreaterThan(20);for(const q of l)for(const f of off)expect(Math.abs(f(q))).toBeLessThan(.012);};

describe('curves where two bodies meet',{timeout:120_000},()=>{
 it('a pin through a plate: a circle above and one below',()=>{
  const all=meet('box(30, 30, 10)','move([5, 5, 0], cylinder(4, 30))');
  expect(all.length).toBe(2);for(const p of all){expect(p.closed).toBe(true);near(p,q=>Math.hypot(q[0]-5,q[1]-5)-4);expect(long(line(p))).toBeCloseTo(8*Math.PI,1);}
 });
 it('two unequal pipes that cross: two rings, on both walls',()=>{
  const all=meet('cylinder(10, 60)','rotate([0, 90, 0], cylinder(6, 60))');
  expect(all.length).toBe(2);for(const p of all){expect(p.closed).toBe(true);expect(p.points.every(q=>q.smooth)).toBe(true);near(p,q=>Math.hypot(q[0],q[1])-10,q=>Math.hypot(q[1],q[2])-6);}
  expect(Math.sign(all[0].points[0].at[0] as number)).toBe(-1);expect(Math.sign(all[1].points[0].at[0] as number)).toBe(1);
 });
 it('two equal pipes that cross: the curves run straight on where they cross',()=>{
  const all=meet('cylinder(8, 60)','rotate([0, 90, 0], cylinder(8, 60))');
  expect(all.length).toBe(2);for(const p of all){expect(p.closed).toBe(true);near(p,q=>Math.hypot(q[0],q[1])-8,q=>Math.hypot(q[1],q[2])-8);
   // A flat ellipse in the plane x = z or x = −z.
   const l=line(p),s=Math.sign(l.reduce((n,q)=>n+q[0]*q[2],0));for(const q of l)expect(Math.abs(q[0]-s*q[2])).toBeLessThan(.02);}
 });
 it('two balls: one circle, however they lie',()=>{
  const all=meet('sphere(10)','move([6, 8, 0], sphere(10))');expect(all.length).toBe(1);near(all[0],q=>Math.hypot(...q)-10,q=>Math.hypot(q[0]-6,q[1]-8,q[2])-10);expect(long(line(all[0]))).toBeCloseTo(2*Math.PI*Math.sqrt(75),1);
 });
 it('the corners of two boxes: six straight lines with six corners',()=>{
  const all=meet('box(20, 20, 20)','move([10, 10, 10], box(20, 20, 20))');expect(all.length).toBe(1);const [p]=all;expect(p.closed).toBe(true);expect(p.points.length).toBe(6);expect(p.points.every(q=>q.straight&&!q.smooth)).toBe(true);expect(long([...round(p),round(p)[0]] as Vec3[])).toBeCloseTo(60,6);
 });
 it('a ball in the corner of a box: arcs that meet in corners',()=>{
  const all=meet('box(20, 20, 20)','sphere(12)');expect(all.length).toBe(6);for(const p of all){expect(p.closed).toBe(true);near(p,q=>Math.hypot(...q)-12,q=>Math.max(...q.map(Math.abs))-10);}
  // Larger, it comes out over the edges: eight curves of three arcs with corners between them.
  const cut=meet('box(20, 20, 20)','sphere(15)');expect(cut.length).toBe(8);for(const p of cut){expect(p.closed).toBe(true);expect(p.points.filter(q=>!q.smooth).length).toBe(3);near(p,q=>Math.hypot(...q)-15,q=>Math.max(...q.map(Math.abs))-10);}
 });
 it('faces that are flush make no curve: over a post on the workplane the bar has a bow on either side',()=>{
  const both=meet('move([0, 0, 15], cylinder(20, 30))','move([0, 0, 4], box(8, 60, 8))');expect(both.length).toBe(2);for(const p of both){expect(p.closed).toBe(false);const l=line(p);expect([l[0],l[l.length-1]].map(q=>Math.round(q[2]*1e6)/1e6+0)).toEqual([0,0]);expect(Math.max(...l.map(q=>q[2]))).toBeCloseTo(8,6);}
  // On one height, but beside each other: the top of the bar counts, for it is not flush with anything there.
  const step=meet('union(move([0, 0, 10], box(20, 20, 20)), move([40, 0, 4], box(20, 20, 8)))','move([0, 0, 4], box(8, 60, 8))');expect(step.length).toBe(2);for(const p of step)expect(Math.max(...line(p).map(q=>q[2]))).toBeCloseTo(8,6);
 });
 it('always gives the same curves in the same order',()=>{const a=()=>JSON.stringify(meet('cylinder(10, 60)','rotate([0, 90, 0], cylinder(6, 60))'));expect(a()).toBe(a());});
 it('says so when the bodies are apart, only touch, or one is inside the other',()=>{
  for(const [a,b] of [['box(10, 10, 10)','move([50, 0, 0], box(10, 10, 10))'],['box(10, 10, 10)','move([10, 0, 0], box(10, 10, 10))'],['sphere(20)','sphere(5)'],['sphere(10)','move([15, 15, 0], sphere(10))']])expect(()=>meet(a,b)).toThrow(/do not cut through each other/);
 });
 it('wants two bodies of the model',()=>{
  const s=createCadSession(undefined,{kernels:[exactKernelIdentity]}),id=body(s,'sphere(4)','A');for(const bodies of [[id],[id,id],[id,'nobody']])expect(()=>runExactRequest(exact,{operation:'meet-curves',document:s.state.document,bodies},0,{limits:EXACT_LIMITS_DESKTOP})).toThrow();
 });
});
