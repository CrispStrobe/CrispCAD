// SPDX-License-Identifier: BSD-3-Clause
// Snapping that remembers (P25): points first, then where lines through two remembered points cross, in line with one,
// on the extension of an edge, parallel to an edge, on an edge, the step. And the same rules while bodies move.
import {expect,it} from 'vitest';
import {segmentsOf,snapPoint} from '@brickwright/cad-core';
import type {SnapTarget} from '@brickwright/cad-core';
import {boxTargets,createMoveSnap} from '../packages/editor/src/move-snap.js';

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
