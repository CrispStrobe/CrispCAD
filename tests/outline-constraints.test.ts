// SPDX-License-Identifier: BSD-3-Clause
// Extended sketch outline constraints (P18, document version 76): angle, concentric, midpoint,
// symmetric and equal — through the compiled dart_csp solver, document validation, and commands.
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {
 EXTENDED_SKETCH_CONSTRAINTS_DOCUMENT_VERSION,
 createCadSession,
 createCommandRunner,
 inferOutlineConstraints,
 outlineSatisfiesRelations,
 validateDocument,
} from '@brickwright/cad-core';
import type {OutlineSolveRequest,SketchPoint} from '@brickwright/cad-core';

// Load the compiled dart_csp outline solver once for Node unit tests.
const solverSource=readFileSync(new URL('../packages/editor/assets/sketch-constraints.dart.js',import.meta.url),'utf8');
let loadedSolver:((input:string)=>string)|undefined;
function getDartSolver():(input:string)=>string{
 if(!loadedSolver){
  const g=globalThis as unknown as {self?:unknown;solveBrickwrightOutline?:(input:string)=>string};
  const prevSelf=g.self;
  g.self=g;
  try{
   // eslint-disable-next-line no-eval
   (0,eval)(solverSource);
   loadedSolver=g.solveBrickwrightOutline!;
  }finally{
   if(prevSelf===undefined)delete g.self;else g.self=prevSelf;
  }
 }
 return loadedSolver;
}

async function solveWithDart(request:OutlineSolveRequest):Promise<SketchPoint[]>{
 const res=JSON.parse(getDartSolver()(JSON.stringify(request))) as {status:string;points?:SketchPoint[]};
 if(res.status!=='solved'||!res.points)throw new Error(`Solver returned ${res.status}`);
 return res.points;
}

describe('extended sketch constraints (P18, document version 76)',()=>{
 it('solves angle, midpoint, symmetric, concentric and equal via constraint command and gates at version 76',async()=>{
  const session=createCadSession();
  const runner=createCommandRunner(session,{solveOutline:solveWithDart});

  // 1. Angle + equal + length on a triangle (equilateral: 120° external turn between directed edges 1->2 and 2->3)
  const triId=session.addSketch({kind:'outline',id:'tri',points:[[0,0],[10,0],[5,6]]},{name:'Tri',plane:'XY'});
  await runner.runAsync('constraint add Tri horizontal 1');
  await runner.runAsync('constraint add Tri length 1 10');
  await runner.runAsync('constraint add Tri equal 1 2');
  const angleOut=await runner.runAsync('constraint add Tri angle 1 2 120');
  expect(angleOut.output).toMatch(/angle segment 1–2 segment 2–3 120°/);
  expect(session.state.document.version).toBe(EXTENDED_SKETCH_CONSTRAINTS_DOCUMENT_VERSION);
  const tri=session.state.document.sketches![triId].profile;
  expect(tri.kind).toBe('outline');
  if(tri.kind==='outline'){
   expect(tri.points[2][0]).toBeCloseTo(5,5);
   expect(tri.points[2][1]).toBeCloseTo(Math.sqrt(75),5);
  }
  // Document version 75 must reject angle/midpoint/symmetric/concentric
  const down=structuredClone(session.state.document);
  expect(()=>validateDocument({...down,version:75})).toThrow(/document version 76/);

  // 2. Midpoint on a 5-point outline
  const midId=session.addSketch({kind:'outline',id:'notch',points:[[0,0],[20,0],[1,11],[10,20],[0,20]]},{name:'Notch',plane:'XY'});
  await runner.runAsync('constraint add Notch horizontal 1');
  await runner.runAsync('constraint add Notch vertical 5');
  await runner.runAsync('constraint add Notch length 1 20');
  await runner.runAsync('constraint add Notch length 5 20');
  await runner.runAsync('constraint add Notch midpoint 3 5');
  const notch=session.state.document.sketches![midId].profile;
  if(notch.kind==='outline'){
   expect(notch.points[2][0]).toBeCloseTo(0,5);
   expect(notch.points[2][1]).toBeCloseTo(10,5);
  }

  // 3. Symmetric vertices across a horizontal axis segment (p2 and p4 mirrored across edge 1: p0->p1)
  const symId=session.addSketch({kind:'outline',id:'house',points:[[0,0],[10,0],[16,-9],[22,0],[14,11]]},{name:'House',plane:'XY'});
  await runner.runAsync('constraint add House horizontal 1');
  await runner.runAsync('constraint add House length 1 10');
  await runner.runAsync('constraint add House symmetric 3 5 1');
  const house=session.state.document.sketches![symId].profile;
  if(house.kind==='outline'){
   expect(house.points[2][0]).toBeCloseTo(house.points[4][0],5);
   expect(house.points[2][1]).toBeCloseTo(-house.points[4][1],5);
  }

  // 4. Concentric arcs (two semicircular bulges sharing a center)
  const arcId=session.addSketch({kind:'outline',id:'ring',points:[[0,0],[10,0],[8,1],[2,1]],bulges:[1,0,-1,0]},{name:'RingArc',plane:'XY'});
  await runner.runAsync('constraint add RingArc horizontal 1');
  await runner.runAsync('constraint add RingArc length 1 10');
  await runner.runAsync('constraint add RingArc horizontal 3');
  await runner.runAsync('constraint add RingArc length 3 6');
  await runner.runAsync('constraint add RingArc concentric 1 3');
  const ring=session.state.document.sketches![arcId].profile;
  if(ring.kind==='outline'){
   // Both arc midpoints (and centers) sit at (5, 0)
   expect((ring.points[2][0]+ring.points[3][0])/2).toBeCloseTo(5,5);
   expect(ring.points[2][1]).toBeCloseTo(0,5);
   expect(ring.points[3][1]).toBeCloseTo(0,5);
  }

  // 5. List, remove, and clear
  const listed=await runner.runAsync('constraint list Tri');
  expect(listed.output).toContain('angle segment 1–2 segment 2–3 120°');
  await runner.runAsync('constraint remove Tri 4');
  const afterRemove=await runner.runAsync('constraint list Tri');
  expect(afterRemove.output).not.toContain('angle');
  await runner.runAsync('constraint clear Tri');
  const afterClear=await runner.runAsync('constraint list Tri');
  expect(afterClear.output).toContain('has no constraints');
 });

 it('verifies outlineSatisfiesRelations rejects violated angle/midpoint/symmetric/concentric',()=>{
  expect(outlineSatisfiesRelations({
   points:[[0,0],[10,0],[5,6]],
   constraints:[{kind:'angle',edge:0,other:1,angle:120}],
  },[[0,0],[10,0],[5,6]])).toBe(false);
  expect(outlineSatisfiesRelations({
   points:[[0,0],[20,0],[1,11],[10,20],[0,20]],
   constraints:[{kind:'midpoint',point:2,edge:4}],
  },[[0,0],[20,0],[1,11],[10,20],[0,20]])).toBe(false);
  expect(outlineSatisfiesRelations({
   points:[[0,0],[12,10],[5,20],[-8,11],[0,20]],
   constraints:[{kind:'symmetric',point:1,otherPoint:3,axis:4}],
  },[[0,0],[12,10],[5,20],[-8,11],[0,20]])).toBe(false);
  expect(outlineSatisfiesRelations({
   points:[[0,0],[10,0],[8,1],[2,1]],
   constraints:[{kind:'concentric',edge:0,other:2,bulge:1,otherBulge:-1}],
  },[[0,0],[10,0],[8,1],[2,1]])).toBe(false);
 });

 it('infers horizontal, vertical, equal, parallel, perpendicular and concentric constraints on imported outlines',()=>{
  // Axis-aligned rectangle -> 2 horizontal, 2 vertical, 2 equal
  const rect=inferOutlineConstraints({points:[[0,0],[20,0],[20,10],[0,10]]});
  expect(rect).toBeDefined();
  const kinds=rect!.relations.map(r=>r.kind);
  expect(kinds.filter(k=>k==='horizontal')).toHaveLength(2);
  expect(kinds.filter(k=>k==='vertical')).toHaveLength(2);
  expect(kinds.filter(k=>k==='equal')).toHaveLength(2);

  // 45° rotated rectangle -> parallel + perpendicular + equal
  const c=Math.SQRT1_2;
  const rot=inferOutlineConstraints({points:[[0,0],[20*c,20*c],[20*c-10*c,20*c+10*c],[-10*c,10*c]]});
  expect(rot).toBeDefined();
  const rKinds=rot!.relations.map(r=>r.kind);
  expect(rKinds).toContain('parallel');
  expect(rKinds).toContain('perpendicular');
  expect(rKinds).toContain('equal');

  // Concentric semicircular arcs -> concentric
  const ring=inferOutlineConstraints({points:[[0,0],[10,0],[8,0],[2,0]],bulges:[1,0,-1,0]});
  expect(ring).toBeDefined();
  expect(ring!.relations.some(r=>r.kind==='concentric')).toBe(true);
 });
});
