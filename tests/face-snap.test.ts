// SPDX-License-Identifier: BSD-3-Clause
// Snapping on a face (P40, first part of P25): corners, middles of edges, the middle of the face, 0, 0 and edges, in that
// order, within the tolerance; else the step. Pure: points in the sketch's coordinates on the face.
import {expect,it} from 'vitest';
import {faceMiddle,snapOnFace} from '@brickwright/cad-core';
import type {SnapEdge} from '@brickwright/cad-core';

// The top of a 40 × 30 box, seen in its own frame: corners at ±20, ±15. The face's middle is 2, 1 off 0, 0 here.
const shift=([x,y]:readonly [number,number]):[number,number]=>[x+2,y+1];
const edges:SnapEdge[]=[[[-20,-15],[20,-15]],[[20,-15],[20,15]],[[20,15],[-20,15]],[[-20,15],[-20,-15]]].map(edge=>edge.map(p=>shift(p as [number,number])));
const snap=(x:number,y:number,tolerance=1,step=.5)=>snapOnFace([x,y],edges,{tolerance,step});

it('meets a corner first, then the middle of an edge, the middle of the face, 0, 0 and an edge',()=>{
 expect(snap(22.4,-13.7)).toMatchObject({point:[22,-14],reason:'corner',label:'corner of the face'});
 expect(snap(2.6,-13.6)).toMatchObject({point:[2,-14],reason:'edge-middle',label:'middle of the edge'});
 expect(snap(2.3,1.4)).toMatchObject({point:[2,1],reason:'face-middle',label:'middle of the face'});
 expect(snap(.3,-.2)).toMatchObject({point:[0,0],reason:'origin'});
 const on=snap(10.3,15.6);expect(on.reason).toBe('on-edge');expect(on.point[1]).toBeCloseTo(16,9);expect(on.point[0]).toBeCloseTo(10.3,9);
 expect(on.guides).toHaveLength(1);
});
it('rounds to the step where nothing is near, and the switch turns snapping off',()=>{
 expect(snap(7.3,5.8)).toMatchObject({point:[7.5,6],reason:'step',label:''});
 expect(snapOnFace([22.4,-13.7],edges,{tolerance:1,step:.1,off:true})).toMatchObject({point:[22.4,-13.7],reason:'step'});
 expect(snap(22.4,-13.7,.1)).toMatchObject({reason:'step'});
 expect(faceMiddle(edges)).toEqual([2,1]);
 // A curved edge: its middle is half way along it.
 const arc:SnapEdge=Array.from({length:9},(_,i)=>[10*Math.cos(Math.PI*i/8),10*Math.sin(Math.PI*i/8)] as const);
 const middle=snapOnFace([.2,9.6],[arc],{tolerance:1,step:0});expect(middle.reason).toBe('edge-middle');expect(middle.point[0]).toBeCloseTo(0,9);expect(middle.point[1]).toBeCloseTo(10,9);
});
