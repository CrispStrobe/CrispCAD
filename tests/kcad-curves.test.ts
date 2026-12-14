// SPDX-License-Identifier: BSD-3-Clause
// Splines and sweeps of kernelCAD scripts. Control points, volumes and boxes marked "measured" come from kernelCAD
// itself (kernel lab 2214c81be, OpenCASCADE); the others are closed forms.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {importKernelCAD,importKernelCADFile} from '@brickwright/cad-core';
import {createGeometryKernel,inspectBodies} from '@brickwright/cad-geometry';
import {curvePoint,curvePoints,nurbsCurve,splineCurve} from '../packages/core/src/kcad-curves.js';
let kernel:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});},60_000);
const body=async(script:string)=>{const {fragment}=await importKernelCADFile('part.kcad.ts',`return ${script};`,{},{ownWork:true}),[b]=kernel.evaluate(fragment).bodies;return {v:b.volume,min:[...b.bounds.min],max:[...b.bounds.max]};};
const near=(a:readonly (readonly number[])[],b:readonly (readonly number[])[],digits:number)=>{expect(a).toHaveLength(b.length);a.forEach((p,i)=>p.forEach((v,c)=>expect(v).toBeCloseTo(b[i][c],digits)));};
const area=(points:readonly (readonly number[])[])=>Math.abs(points.reduce((s,a,i)=>{const b=points[(i+1)%points.length];return s+a[0]*b[1]-b[0]*a[1];},0)/2);

describe('splines',()=>{
 it('have the control points OpenCASCADE gives them (measured)',()=>{
  near(splineCurve([[14,-32],[7,-24],[0,-22],[-7,-24],[-14,-32]])!.points,[[14,-32],[11.9057907,-26.5154289],[0,-17.4845711],[-11.9057907,-26.5154289],[-14,-32]],6);
  const seven=splineCurve([[0,0],[10,5],[20,4],[30,0],[40,3],[44,12],[60,20]])!;
  near(seven.points,[[0,0],[3.3835474,2.7924475],[16.0368723,9.1577683],[28.9932122,-3.4533709],[49.7498474,6.227823],[40.193116,25.8067169],[60,20]],6);
  [.2309159,.4559895,.6749282].forEach((k,i)=>expect(seven.knots[4+i]).toBeCloseTo(k,6));
  near(splineCurve([[0,0],[3,9],[30,4]])!.points,[[0,0],[.367421,3.14086],[3.446402,17.444051],[22.470998,9.204988],[30,4]],5);
  // With end tangents.
  near(splineCurve([[0,0],[10,8],[25,6],[40,0]],[0,1],[0,-1])!.points,[[0,0],[0,1.3148372919],[12.5961976878,12.3384479137],[23.6577861355,5.3576949826],[40,1.93140033],[40,0]],8);
 });
 it('pass through their points, and refuse what is no curve',()=>{
  const points=[[0,0],[4,7],[9,3],[12,12],[20,10],[22,0]],curve=splineCurve(points)!;
  for(const p of points)expect(Math.min(...Array.from({length:4001},(_,i)=>{const q=curvePoint(curve,i/4000);return Math.hypot(q[0]-p[0],q[1]-p[1]);}))).toBeLessThan(.01);
  expect(splineCurve([[0,0],[0,0],[1,1]])).toBeUndefined();expect(splineCurve([[0,0]])).toBeUndefined();
  expect(nurbsCurve([[0,0],[1,1]],3)).toBeUndefined();expect(nurbsCurve([[0,0],[1,1]],1,[1,-1])).toBeUndefined();
 });
 it('become outlines that enclose the area of the curve',()=>{
  // A rational quarter circle of radius 10, closed over its centre.
  const quarter=nurbsCurve([[10,0],[10,10],[0,10]],2,[1,Math.SQRT1_2,1])!;
  expect(area([[0,0],[10,0],...curvePoints(quarter)])/(25*Math.PI)).toBeCloseTo(1,5);
  expect(curvePoints(splineCurve([[0,0],[5,0],[10,0],[20,0]])!)).toEqual([[20,0]]);
 });
 it.each([
  ['a control polygon (measured)','path().moveTo(0, 0).nurbsSegment([[0, 0], [5, 12], [20, 14], [30, 3], [40, 0]], { degree: 3 }).close().extrude(5)',1397.4976],
  ['smooth splines from a free start (measured)','path().moveTo(0, 0).smoothSpline(20, 10).smoothSpline(40, 0, { endTangent: [1, -1] }).close().extrude(5)',1126.57244],
 ])('%s',async(_name,script,expected)=>{expect((await body(script)).v/expected).toBeCloseTo(1,5);});
 it('refuses a spline that does not start at the pen',()=>{expect(()=>importKernelCAD('return path().moveTo(0, 0).spline([[1, 0], [2, 3], [4, 0]]).close().extrude(1);',{},{ownWork:true})).toThrow(/start where the path is/);});
});

describe('sweeps along straight legs',()=>{
 const L='path().moveTo(0, 0).lineTo(6, 0).lineTo(6, 2).lineTo(2, 2).lineTo(2, 9).lineTo(0, 9).close()';
 // Where the section goes was measured: its boxes tell every turn and shift apart.
 it.each([
  ['+X','[40, 0, 0]',1040,[2.6667,0,-2.6667,42.6667,9,3.3333]],
  ['-X','[-40, 0, 0]',1040,[-37.3333,0,-3.3333,2.6667,9,2.6667]],
  ['+Y','[0, 40, 0]',1040,[0,3.6667,-3.6667,6,43.6667,5.3333]],
  ['-Y','[0, -40, 0]',1040,[0,-36.3333,-5.3333,6,3.6667,3.6667]],
  ['-Z','[0, 0, -40]',1040,[0,0,-40,6,9,0]],
  ['a slope','[20, 30, 10]',972.83092,[-2.0796,1.2673,-4.3653,26.8448,35.8806,13.9198]],
  ['a mitred corner','[40, 0, 0], [40, 40, 0]',1902,[2.6667,0,-2.6667,40,42.6667,3.3333]],
  ['corners in two planes','[40, 0, 0], [40, 40, 0], [40, 40, 50]',3240.66667,[2.6667,0,-2.6667,40,42.6667,52.6667]],
 ] as const)('to %s (measured)',async(_name,rail,volume,box)=>{
  const b=await body(`${L}.sweep([[0, 0, 0], ${rail}])`);expect(b.v/volume).toBeCloseTo(1,4);[...b.min,...b.max].forEach((v,i)=>expect(v).toBeCloseTo(box[i],3));
 });
 it('bends with a radius, rounds corners, and keeps rings hollow',async()=>{
  expect((await body(`${L}.sweep([[0, 0, 0], [40, 0, 0], [40, 40, 0], [40, 40, 50]], { bendRadius: 12 })`)).v/3002.74476).toBeCloseTo(1,3);
  // Two round legs that end at the corner, and a quarter ball between them, less what they share.
  expect((await body("path().circle(0, 0, 3).sweep([[0, 0, 0], [40, 0, 0], [40, 40, 0]], { transitionMode: 'round' })")).v/(720*Math.PI-36+9*Math.PI)).toBeCloseTo(1,2);
  // A slight bend must not come out empty (its turn is less than one step of 96).
  const a=4*Math.PI/180,far=[40+40*Math.cos(a),40*Math.sin(a)];
  expect((await body(`path().circle(0, 0, 3).sweep([[0, 0, 0], [40, 0, 0], [${far}, 0]], { bendRadius: 300 })`)).v/(9*Math.PI*(80-2*300*Math.tan(a/2)+300*a))).toBeCloseTo(1,2);
 });
 it('a round outline drawn with arcs is a true circle',async()=>{
  const d=5*Math.SQRT1_2,{fragment}=await importKernelCADFile('p.kcad.ts',`return path().moveTo(5, 0).threePointsArc(0, 5, ${d}, ${d}).threePointsArc(-5, 0, ${-d}, ${d}).threePointsArc(0, -5, ${-d}, ${-d}).threePointsArc(5, 0, ${d}, ${-d}).close().sweep([[0, 0, 0], [0, 0, 20]]);`,{},{ownWork:true});
  expect(JSON.stringify(fragment.nodes)).toMatch(/cylinder\(5, 20\)/);
 });
 // The legs meet in faces that stand slanted in space; the mesh kernel used to keep them as two faces a hair apart.
 it.each([
  ['a pipe',"path().circle(0, 0, 2).sweep([[0, 0, 0], [30, 0, 0], [30, 30, 0], [30, 30, 20]])",1005.31*.99715],
  ['a tube',"path().circle(0, 0, 4).subtract(path().circle(0, 0, 3)).sweep([[0, 0, 0], [0, 0, 30], [20, 0, 50], [20, 40, 50]])",2161.38*.99715],
  ['an L',`${L}.sweep([[0, 0, 0], [30, 0, 0], [30, 30, 0], [30, 30, 20]])`,1940.67],
  // Snapping this one to the export's grid loses 3 % of it: the repair must not take that.
  ['a bent bar',"path().moveTo(-2, -1).lineTo(2, -1).lineTo(2, 1).lineTo(-2, 1).close().sweep([[0, 0, 0], [0, 0, 30], [20, 0, 50], [20, 40, 50]], { bendRadius: 12 })",740.78],
 ])('%s round corners is one closed body',async(_name,script,volume)=>{
  const {fragment}=await importKernelCADFile('p.kcad.ts',`return ${script};`,{},{ownWork:true}),[b]=kernel.evaluate(fragment).bodies;
  expect(inspectBodies([b])[0].topology).toMatchObject({watertight:true,nonManifoldEdges:0});expect(b.volume/volume).toBeCloseTo(1,3);
 });
 it('refuses rails whose place in kernelCAD is not what they say',()=>{
  const bad=(rail:string,options='')=>()=>importKernelCAD(`return ${L}.sweep(${rail}${options});`,{},{ownWork:true});
  expect(bad('[[10, 5, 0], [10, 5, 40]]')).toThrow(/does not start at the origin/);
  expect(bad('[[0, 0, 0], [9, 0, 9], [0, 0, 20]]',", { spine: 'smooth' }")).toThrow(/smooth rail/);
  expect(()=>importKernelCAD('return path().circle(5, 0, 2).union(path().circle(9, 0, 1)).sweep([[0, 0, 0], [9, 0, 0]]);',{},{ownWork:true})).toThrow(/holes to the side/);
 });
});

describe('springs, turned lofts, rings and lathe axes',()=>{
 it('a spring keeps the volume of its wire',async()=>{
  const b=await body('spring({ length: 20, coilRadius: 5, wireRadius: 0.5, turns: 3 })');
  expect(b.v/(Math.PI*.25*Math.hypot(2*Math.PI*5*3,20))).toBeCloseTo(1,2);expect(b.max[2]).toBeCloseTo(20.49,1);
  expect(()=>importKernelCAD('return spring({ length: 3, coilRadius: 5, wireRadius: 0.5, turns: 4 });',{},{ownWork:true})).toThrow(/coils touch/);
 });
 it('a loft between rings is a cone in a cone',async()=>{
  expect((await body('path().circle(0, 0, 18).subtract(path().circle(0, 0, 14)).loft(path().circle(0, 0, 10).subtract(path().circle(0, 0, 6)), { spacing: 40 })')).v/(Math.PI*40/3*288)).toBeCloseTo(1,2);
 });
 it('loft sections turn in their planes',async()=>{
  const square='path().moveTo(-5, -5).lineTo(5, -5).lineTo(5, 5).lineTo(-5, 5).close()',b=await body(`${square}.loft(${square}, { planes: [{ plane: 'XY' }, { plane: 'XY', origin: [0, 0, 20], rotationDeg: 30 }], ruled: true })`);
  // Between two squares turned against each other by a, sections have the area 100·(1 − 2t(1−t)(1 − cos a)).
  expect(b.v/(2000*(1-(1-Math.cos(Math.PI/6))/3))).toBeCloseTo(1,3);expect(b.max[0]).toBeCloseTo(5*Math.SQRT2*Math.cos(15*Math.PI/180),3);
 });
 it('a revolution about a line of the sketch',async()=>{
  const b=await body('path().moveTo(0, 2).lineTo(10, 2).lineTo(10, 6).lineTo(0, 6).close().revolve({ axis: { through: [0, 0], direction: [1, 0] } })');
  expect(b.v/(Math.PI*10*32)).toBeCloseTo(1,2);expect(b.min[0]).toBeCloseTo(0,6);expect(b.max[0]).toBeCloseTo(10,6);expect(b.max[2]).toBeCloseTo(6,2);
  expect(()=>importKernelCAD('return path().moveTo(0, -2).lineTo(10, 2).lineTo(10, 6).close().revolve({ axis: { through: [0, 0], direction: [1, 0] } });',{},{ownWork:true})).toThrow(/crosses its axis/);
 });
});
