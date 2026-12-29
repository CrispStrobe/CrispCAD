// SPDX-License-Identifier: BSD-3-Clause
// Unit tests for 3D tape-measure construction guides (PLAN.md P52, SketchUp parity):
// edge/face offset builders, 3D intersections, plane/sketch projection, move-snap, axis-snap, and 3D pick snapping.
import {describe,expect,it} from 'vitest';
import {snapAlongAxis} from '@brickwright/cad-core';
import type {Vec3} from '@brickwright/cad-core';
import {
 guideAxisTargets,
 guideIntersections3D,
 guideLineFromPoints,
 guideLineOffsetFromEdge,
 guidePointAlong,
 guidePointOffsetFromFace,
 guidesForPlane,
 guidesForSketchFrame,
 nearestFaceEdge,
 snap3DPickPoint,
} from '../packages/editor/src/construction-guides.js';
import {WORKPLANE,bodiesAxisTargets,createMoveSnap} from '../packages/editor/src/move-snap.js';
import type {MoveSnapBody,MoveSnapPlane} from '../packages/editor/src/move-snap.js';

const near=(a:readonly number[],b:readonly number[],digits=4)=>a.forEach((v,i)=>expect(v).toBeCloseTo(b[i],digits));

describe('3D tape-measure construction guides',()=>{
 it('builds exact guide points along a span and offset from a flat face',()=>{
  const gp=guidePointAlong([0,0,0],[30,40,0],15,'15 mm');
  expect(gp.kind).toBe('point');
  near(gp.at,[9,12,0]);
  near(gp.from!,[0,0,0]);

  const facePt=guidePointOffsetFromFace([5,2,20],[0,0,1],10,'Top +10');
  near(facePt.at,[5,2,30]);
  near(facePt.from!,[5,2,20]);

  const negPt=guidePointOffsetFromFace([5,2,20],[0,0,1],-4,'Top -4');
  near(negPt.at,[5,2,16]);
 });

 it('finds the nearest straight face edge with inward normal and offsets guide lines inward or outward',()=>{
  // Top face of a 40x30x20 box: X in [-20, 20], Y in [-15, 15], Z = 20.
  const edges:[Vec3,Vec3][]=[
   [[-20,-15,20],[20,-15,20]],
   [[20,-15,20],[20,15,20]],
   [[20,15,20],[-20,15,20]],
   [[-20,15,20],[-20,-15,20]],
  ];
  const hit=nearestFaceEdge([18,2,20],edges,[0,0,1])!;
  expect(hit).toBeDefined();
  expect(hit.length).toBeCloseTo(30,4);
  near(hit.inward,[-1,0,0]);

  // Positive +5 mm offset moves inward across the top face to X = 15, Z = 20.
  const inwardLine=guideLineOffsetFromEdge(hit.a,hit.b,hit.inward,5)!;
  expect(inwardLine.origin[0]).toBeCloseTo(15,4);
  expect(inwardLine.origin[2]).toBeCloseTo(20,4);
  expect(Math.abs(inwardLine.dir[1])).toBeCloseTo(1,4);

  // Negative -5 mm offset moves outward outside the face to X = 25, Z = 20.
  const outwardLine=guideLineOffsetFromEdge(hit.a,hit.b,hit.inward,-5)!;
  expect(outwardLine.origin[0]).toBeCloseTo(25,4);
 });

 it('finds coplanar 3D guide-line intersections and ignores parallel or skew lines',()=>{
  const lx=guideLineFromPoints([0,10,20],[40,10,20])!;
  const ly=guideLineFromPoints([15,0,20],[15,30,20])!;
  const parallel=guideLineFromPoints([0,15,20],[40,15,20])!;
  const skew=guideLineFromPoints([15,0,25],[15,30,25])!;
  expect(guideIntersections3D([lx,parallel,skew])).toEqual([]);
  const hits=guideIntersections3D([lx,ly,parallel,skew]);
  expect(hits).toHaveLength(2);
  near(hits[0],[15,10,20]);
  near(hits[1],[15,15,20]);
 });

 it('projects in-plane guide lines, guide points, pairwise crossings, and pierce points onto planes and sketch frames',()=>{
  const lx=guideLineFromPoints([0,10,20],[40,10,20])!;
  const ly=guideLineFromPoints([15,0,20],[15,30,20])!;
  const vertical=guideLineFromPoints([-5,4,0],[-5,4,40])!;
  const onTop=guidePointOffsetFromFace([8,-3,20],[0,0,1],0,'Hole mark');
  const offPlane=guidePointOffsetFromFace([8,-3,20],[0,0,1],10,'Floating');

  const topPlane:MoveSnapPlane={...WORKPLANE,distance:20};
  const proj=guidesForPlane([lx,ly,vertical,onTop,offPlane],topPlane);
  expect(proj.edges).toHaveLength(2);
  // Expect 3 points: onTop (8,-3), pierce of vertical (-5,4), and crossing of lx & ly (15,10). offPlane (Z=30) excluded!
  expect(proj.points).toHaveLength(3);
  expect(proj.points.some(p=>Math.hypot(p.at[0]-8,p.at[1]+3)<1e-3)).toBe(true);
  expect(proj.points.some(p=>Math.hypot(p.at[0]+5,p.at[1]-4)<1e-3)).toBe(true);
  expect(proj.points.some(p=>Math.hypot(p.at[0]-15,p.at[1]-10)<1e-3)).toBe(true);

  // Offset sketch frame centered at (10, 5, 20) shifts local coordinates by (-10, -5).
  const sk=guidesForSketchFrame([lx,ly,onTop],{origin:[10,5,20],u:[1,0,0],v:[0,1,0],n:[0,0,1]});
  expect(sk.lines).toHaveLength(2);
  expect(sk.points.some(p=>Math.hypot(p.at[0]-5,p.at[1]-5)<1e-3)).toBe(true); // (15,10) - (10,5) = (5,5)
  expect(sk.points.some(p=>Math.hypot(p.at[0]+2,p.at[1]+8)<1e-3)).toBe(true); // (8,-3) - (10,5) = (-2,-8)
 });

 it('snaps dragged bodies in createMoveSnap and tool arrows in snapAlongAxis to visible construction guides',()=>{
  const lx=guideLineFromPoints([0,12,0],[40,12,0])!;
  const ly=guideLineFromPoints([18,0,0],[18,40,0])!;
  const topPt=guidePointOffsetFromFace([0,0,20],[0,0,1],10,'Target Z=30');

  // 1) Move a 10x10x10 box (min [0,0,0], max [10,10,10]) near crossing (18, 12) -> box corner snaps right onto (18, 12)!
  const moved:MoveSnapBody={id:'b1',name:'Box',min:[0,0,0],max:[10,10,10]};
  const snap=createMoveSnap();
  snap.begin([moved],[],WORKPLANE,undefined,undefined,guidesForPlane([lx,ly],WORKPLANE));
  const res=snap.adjust(17.7,12.2,1.5);
  expect(res.snap).toBeDefined();
  expect(res.dx).toBeCloseTo(18,4);
  expect(res.dy).toBeCloseTo(12,4);

  // When guides are hidden (no extra passed), no guide snap occurs at (17.7, 12.2).
  snap.begin([moved],[],WORKPLANE);
  const noGuide=snap.adjust(17.7,12.2,1.5);
  expect(noGuide.snap).toBeUndefined();

  // 2) 1D tool arrow snaps to face-offset guide point at Z = 30.
  const axisTargets=bodiesAxisTargets([moved],guideAxisTargets([topPt]));
  const pulled=snapAlongAxis(29.6,[0,0,0],[0,0,1],axisTargets,{tolerance:1,step:0.5,min:0.1,max:100});
  expect(pulled.value).toBeCloseTo(30,4);
  expect(pulled.reason).toBe('corner');
 });

 it('snaps 3D tape-measure picks to guide points, crossings, corners, midpoints, and guide lines in priority order',()=>{
  const lx=guideLineFromPoints([0,10,20],[40,10,20])!;
  const ly=guideLineFromPoints([15,0,20],[15,30,20])!;
  const gp=guidePointOffsetFromFace([5,5,20],[0,0,1],0,'Pin');
  const facePoints:Vec3[]=[[20,15,20],[-20,15,20]];
  const faceEdges:[Vec3,Vec3][]=[[[-20,15,20],[20,15,20]]];

  // Pick near guide point (5, 5, 20) from camera directly above.
  const hitGp=snap3DPickPoint([5.2,4.9,20],[5.2,4.9,100],[0,0,-1],{guides:[lx,ly,gp],facePoints,faceEdges,toleranceMm:1.5});
  expect(hitGp.kind).toBe('guide-point');
  near(hitGp.point,[5,5,20]);

  // Pick near crossing (15, 10, 20).
  const hitCross=snap3DPickPoint([15.3,9.8,20],[15.3,9.8,100],[0,0,-1],{guides:[lx,ly],facePoints,faceEdges,toleranceMm:1.5});
  expect(hitCross.kind).toBe('guide-crossing');
  near(hitCross.point,[15,10,20]);

  // Pick near midpoint (0, 15, 20) of face edge.
  const hitMid=snap3DPickPoint([0.2,14.8,20],[0.2,14.8,100],[0,0,-1],{guides:[lx,ly],facePoints,faceEdges,toleranceMm:1.5});
  expect(hitMid.kind).toBe('edge-middle');
  near(hitMid.point,[0,15,20]);

  // Pick along guide line lx away from crossing (e.g. X = 30, Y = 10.3).
  const hitLine=snap3DPickPoint([30,10.3,20],[30,10.3,100],[0,0,-1],{guides:[lx,ly],facePoints,faceEdges,toleranceMm:1.5});
  expect(hitLine.kind).toBe('guide-line');
  near(hitLine.point,[30,10,20]);
 });
});
