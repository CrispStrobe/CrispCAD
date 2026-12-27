// SPDX-License-Identifier: BSD-3-Clause
import {it,expect} from 'vitest';
import {repairMesh,readSTLForRepair} from '@brickwright/cad-geometry';
import type {MeshRepairOptions} from '@brickwright/cad-core';
import {asciiSTL,cube,flip,flipAll,indexed,without} from './mesh-repair-fixtures.js';

function review(soup:number[],options:MeshRepairOptions={}){
 const {positions,indices}=indexed(soup);
 return repairMesh(positions,indices,{marks:true,...options});
}

it('counts and locates opposite slivers even when the first cleanup pass removes both',()=>{
 const sliver=[0,0,0,10,0,0,5,0.0000006,0];
 const r=review([...cube(),...sliver,...flipAll(sliver)]);
 expect(r.before).toMatchObject({vertices:9,triangles:14,openEdges:0,nonManifoldEdges:1,duplicateFaces:2,
  oppositePairs:1,degenerateTriangles:0,sliverTriangles:2,flippedEdges:0,planarHoles:0,nonPlanarHoles:0});
 expect(r.before.marks?.nonManifoldEdges?.[0]).toEqual([[0,0,0],[10,0,0]]);
 expect(r.before.marks?.duplicateFaces).toHaveLength(2);
 expect(r.changes).toEqual([{kind:'degenerate',count:2}]);
 expect(r.after).toMatchObject({vertices:8,triangles:12,closed:true,nonManifoldEdges:0,duplicateFaces:0,sliverTriangles:0});
 expect(r.indices.flatMap(i=>r.positions.slice(3*i,3*i+3))).toEqual(cube());
 expect(repairMesh(r.positions,r.indices).changes).toEqual([]);
});

it('separates local winding errors, stored normals, and nonplanar rims',()=>{
 const r=review(flip(without(cube(),[2,3]),[0]));
 expect(r.before).toMatchObject({openEdges:4,planarHoles:1,nonPlanarHoles:0,inconsistentFaces:1,flippedEdges:3});
 expect(r.before.marks?.inconsistentFaces).toHaveLength(1);
 expect(r.after.inconsistentFaces).toBe(0);
 expect(review(without(cube(),[2,7])).before).toMatchObject({nonPlanarHoles:1,planarHoles:0});
 const raw=readSTLForRepair(new TextEncoder().encode(asciiSTL(cube()).replace('normal 0 0 0','normal 0 0 1')));
 expect(raw.storedNormals).toEqual({opposed:1,missing:11});
 expect(review(raw.positions).before.inconsistentFaces).toBe(0);
});

it('allows a single opening to remain and independently disables orientation correction',()=>{
 const soup=without(cube(),[0,1,2,3]);
 const full=review(soup),partial=review(soup,{leaveOpen:[0]});
 expect(full.changes.filter(c=>c.kind==='closed-opening')).toHaveLength(2);
 expect(partial.after).toMatchObject({openEdges:4,planarHoles:1,closed:false});
 expect(partial.changes).toMatchObject([{kind:'closed-opening',opening:1}]);
 expect(review(soup,{skip:['closed-opening']}).changes).toEqual([]);
 const flipped=review(flip(cube(),[3]),{skip:['turned-triangles']});
 expect(flipped.solid).toBe(false);expect(flipped.after.flippedEdges).toBe(3);
});

it('limits large caps in conservative mode and measures scaled walls in the actual placement',()=>{
 const part=without(cube(),[2,3]);
 const cautious=review(part,{mode:'conservative'});
 expect(cautious.refused.map(f=>f.kind)).toContain('large-flat');
 expect(cautious.solid).toBe(false);
 const standard=review(part,{print:{minWallMm:.8,transform:{position:[30,0,0],rotation:[0,0,0],scale:[1,1,.05]}}});
 expect(standard.print?.thinnestMm).toBeCloseTo(.5,3);
 expect(standard.print?.thinSpots[0].location[0]).toBeGreaterThan(29);
 expect(standard.after.volumeMm3).toBeCloseTo(1000);
 expect(review(part,{mode:'aggressive'}).weldMm).toBeCloseTo(standard.weldMm*5,9);
 expect(()=>review(part,{weldMm:0})).toThrow();
});

it('never offers an empty replacement and distinguishes coincident faces from extra copies',()=>{
 const r=review([0,0,0,0,0,0,0,0,0]);
 expect(r.solid).toBe(false);expect(r.changes).toEqual([]);expect(r.refused[0].kind).toBe('empty');
 const repeated=review([...cube(),...cube(),...cube()]);
 expect(repeated.before.duplicateFaces).toBe(36);
 expect(repeated.changes).toEqual([{kind:'duplicate',count:24}]);
});
