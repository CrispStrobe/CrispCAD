// SPDX-License-Identifier: BSD-3-Clause
// Snapping that remembers (P25): points first, then where lines through two remembered points cross, in line with one,
// on the extension of an edge, parallel to an edge, on an edge, the step. And the same rules while bodies move.
import {expect,it} from 'vitest';
import {segmentsOf,snapAlongAxis,snapPoint} from '@brickwright/cad-core';
import type {SnapTarget,Vec3} from '@brickwright/cad-core';
import {bodiesAxisTargets,boxTargets,coplanarFaceBoundary,createMoveSnap,projectToPlane,unprojectFromPlane} from '../packages/editor/src/move-snap.js';
import type {MoveSnapPlane} from '../packages/editor/src/move-snap.js';

const A:SnapTarget={at:[0,0],kind:'corner',label:'corner A'},B:SnapTarget={at:[30,20],kind:'corner',label:'corner B'};
const scene={points:[A,B],edges:segmentsOf([[[0,0],[10,0]],[[30,20],[40,30]]])};
const options={tolerance:1,step:.5};

it('meets a point and remembers it, the last two at most',()=>{
 const first=snapPoint([.4,-.3],scene,[],options);
 expect(first).toMatchObject({point:[0,0],reason:'corner',label:'corner A'});expect(first.memory).toEqual([A]);
 const second=snapPoint([29.6,20.2],scene,first.memory,options);expect(second.memory).toEqual([B,A]);
 const third=snapPoint([.2,.2],scene,second.memory,options);expect(third.memory).toEqual([A,B]);
});
it('lands where the lines through two remembered points cross, after resting on both',()=>{
 const crossing=snapPoint([.6,19.4],scene,[B,A],options);
 expect(crossing).toMatchObject({point:[0,20],reason:'crossing',label:'in line with corner A and corner B'});
 expect(crossing.guides).toHaveLength(2);
 // Without memory the same pointer only rounds to the step.
 expect(snapPoint([.6,19.4],scene,[],options)).toMatchObject({point:[.5,19.5],reason:'step'});
});
it('stays in line with one remembered point, takes the extension of an edge, then parallels, edges and the step',()=>{
 expect(snapPoint([15.3,19.6],scene,[B],options)).toMatchObject({point:[15.5,20],reason:'aligned',label:'in line with corner B'});
 expect(snapPoint([14,.4],scene,[],options)).toMatchObject({point:[14,0],reason:'extension'});
 const parallel=snapPoint([6.2,10.8],scene,[],{...options,anchor:[0,5]});
 expect(parallel.reason).toBe('parallel');expect(parallel.point[1]).toBeCloseTo(parallel.point[0]+5,9);
 expect(snapPoint([5,.6],scene,[],options)).toMatchObject({point:[5,0],reason:'on-edge'});
 expect(snapPoint([.4,-.3],scene,[A],{...options,off:true})).toMatchObject({point:[.5,-.5],reason:'step',memory:[A]});
});
it('snaps a moved body onto another body, then where lines through what it met cross',()=>{
 const snap=createMoveSnap(),moved={id:'m',name:'Moved',min:[0,0,0] as [number,number,number],max:[10,10,10] as [number,number,number]};
 const other={id:'o',name:'Other',min:[30,0,0] as [number,number,number],max:[50,20,10] as [number,number,number]};
 expect(boxTargets(other).points.map(p=>p.kind)).toEqual(['corner','corner','corner','corner','edge-middle','edge-middle','edge-middle','edge-middle','middle']);
 snap.begin([moved],[other]);
 // The moved box's right side comes up to the other's left corner.
 const met=snap.adjust(19.6,.3,1);
 expect(met).toMatchObject({dx:20,dy:0});expect(met.snap?.reason).toBe('corner');expect(met.snap?.label).toBe('corner of Other');
 snap.end();
});
it('snaps a tool arrow along its 3D line to another body with a label and guide',()=>{
 const target={id:'t',name:'Target',min:[30,-10,0] as Vec3,max:[50,10,25] as Vec3};
 const targets=bodiesAxisTargets([target]);
 // Pulling an arrow upward from z=5: Target's top is at z=25 (s=20), its middle at z=12.5 (s=7.5).
 const top=snapAlongAxis(19.6,[0,0,5],[0,0,1],targets,{tolerance:1,step:.5,min:.1,max:100});
 expect(top).toMatchObject({value:20,reason:'corner',label:'corner of Target'});
 expect(top.guide?.[1]).toEqual([0,0,25]);
 const mid=snapAlongAxis(7.2,[0,0,5],[0,0,1],targets,{tolerance:1,step:.5,min:.1,max:100});
 expect(mid).toMatchObject({value:7.5,reason:'middle',label:'middle of Target'});
 // Outside tolerance or switched off: rounds to the step without a label.
 expect(snapAlongAxis(14.3,[0,0,5],[0,0,1],targets,{tolerance:1,step:.5,min:.1,max:100})).toEqual({value:14.5,reason:'step',label:''});
 expect(snapAlongAxis(19.6,[0,0,5],[0,0,1],targets,{tolerance:1,step:.5,min:.1,max:100,off:true})).toEqual({value:19.5,reason:'step',label:''});
});
it('snaps a body moved across a sloped face to the face corners, sides and middle',()=>{
 // A 45-degree sloped rectangular face (normal [0, -s, s], distance 0), split into two triangles.
 const s=Math.SQRT1_2,plane:MoveSnapPlane={x:[1,0,0],y:[0,s,s],z:[0,-s,s],distance:0};
 const p0:Vec3=[-20,0,0],p1:Vec3=[20,0,0],p2:Vec3=[20,20,20],p3:Vec3=[-20,20,20];
 const boundary=coplanarFaceBoundary([...p0,...p1,...p2,...p0,...p2,...p3],plane);
 expect(boundary.points).toHaveLength(4);expect(boundary.edges).toHaveLength(4);
 const snap=createMoveSnap();
 const mover={id:'m',name:'Mover',min:[-5,-5,0] as Vec3,max:[5,5,10] as Vec3},base:Vec3=[0,0,0];
 snap.begin([mover],[],plane,base,{name:'Ramp',...boundary});
 // Face middle in plane coordinates is [0, 20*sqrt(2)/2] = [0, 10*sqrt(2)].
 const midV=10*Math.SQRT2,nearMid=snap.adjust(.3,midV-.4,1);
 expect(nearMid.snap?.reason).toBe('middle');expect(nearMid.snap?.label).toBe('middle of Ramp');
 expect(nearMid.dx).toBeCloseTo(0,6);expect(nearMid.dy).toBeCloseTo(midV,6);
 const landed=unprojectFromPlane(nearMid.dx,nearMid.dy,plane,0);
 expect(landed[0]).toBeCloseTo(0,6);expect(landed[1]).toBeCloseTo(10,6);expect(landed[2]).toBeCloseTo(10,6);
 // Moving the mover's top-right corner (+5, +5) near Ramp's top-right corner p2:
 const [u2,v2]=projectToPlane(p2,plane);
 const nearCorner=snap.adjust(u2-5-.3,v2-5+.2,1);
 expect(nearCorner.snap?.reason).toBe('corner');expect(nearCorner.snap?.label).toBe('corner of Ramp');
 expect(nearCorner.dx).toBeCloseTo(u2-5,6);expect(nearCorner.dy).toBeCloseTo(v2-5,6);
 snap.end();
});
