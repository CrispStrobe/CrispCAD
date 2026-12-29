// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {faceBoundaryRegion} from '../packages/core/src/face-boundary.js';
import type {FaceFrame} from '../packages/core/src/face-sketch.js';

const frame:FaceFrame={origin:[32,-11,5],u:[0,1,0],v:[0,0,1],n:[1,0,0]};
const point=(x:number,y:number)=>[32,-11+x,5+y];
const edge=(a:number[],b:number[])=>({curve:'line',points:[a,b]});
const round=(x:number,y:number,r:number,start=0,sweep=2*Math.PI)=>({
 curve:'circle',points:Array.from({length:17},(_,i)=>{
  const angle=start+sweep*i/16;
  return point(x+r*Math.cos(angle),y+r*Math.sin(angle));
 }),
});
const square=(x:number,y:number,r:number)=>{
 const vertices=[point(x-r,y-r),point(x+r,y-r),point(x+r,y+r),point(x-r,y+r)];
 return vertices.map((p,i)=>edge(p,vertices[(i+1)%vertices.length]));
};

describe('face boundary region',()=>{
 it('projects unordered and reversed edges, preserving an outer arc and circular hole',()=>{
  const arc=round(0,0,10,Math.PI,-Math.PI);
  const diam=edge(point(10,0),point(-10,0));
  const result=faceBoundaryRegion([round(0,4,1),diam,arc],frame);
  expect(result.outer.kind).toBe('outline');
  if(result.outer.kind==='outline')expect(Math.max(...result.outer.bulges)).toBeCloseTo(1);
  expect(result.holes).toHaveLength(1);
  expect(result.holes[0].kind).toBe('circle');
  if(result.holes[0].kind==='circle')expect(result.holes[0].radius).toBeCloseTo(1);
 });

 it('rejects open edges, disconnected loops, and unsupported curves',()=>{
  expect(()=>faceBoundaryRegion(square(0,0,10).slice(1),frame)).toThrow(/one closed outer loop/);
  expect(()=>faceBoundaryRegion([round(0,0,2),round(8,0,2)],frame)).toThrow(/one closed outer loop/);
  expect(()=>faceBoundaryRegion([{...round(0,0,2),curve:'spline'}],frame)).toThrow(/straight and circular/);
 });

 it('rejects holes that cross, touch, or contain another loop',()=>{
  const outer=square(0,0,20);
  for(const hole of [round(3,0,2),round(4,0,2),round(0,0,1)]){
   expect(()=>faceBoundaryRegion([...outer,round(0,0,2),hole],frame)).toThrow(/one closed outer loop/);
  }
 });
});
