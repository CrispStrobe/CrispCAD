// SPDX-License-Identifier: BSD-3-Clause
import {beforeAll,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {createCadSession,importKernelCAD} from '@brickwright/cad-core';
import {createGeometryKernel,type GeometryKernel} from '@brickwright/cad-geometry';
// @ts-expect-error untyped script module
import {convertKernelCAD} from '../scripts/convert-kcad.mjs';

let kernel:GeometryKernel;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});
const evaluate=(program:import('@brickwright/cad-core').CodeProgram)=>{const s=createCadSession();s.addCode(program);const r=kernel.evaluate(s.state.document);s.dispose();return r;};
const mit="meta({ name: 'ref', license: 'MIT' });\n";

// Scorecard sources from kernelCAD's assets/reference-parts/scorecard (MIT) with
// their analytic volumes and bboxes. Default conversion uses 48 segments, so curved
// parts carry the inscribed-polygon error (about 3e-3).
const parts:[string,string,number,number[],number[],number][]=[
 ['rectangular-block','return box(40, 30, 20);',24000,[0,0,0],[40,30,20],1e-9],
 ['centered-block','return box(24, 18, 6, true);',2592,[-12,-9,-3],[12,9,3],1e-9],
 ['cylinder','return cylinder(50, 10);',15707.963267948966,[-10,-10,0],[10,10,50],5e-3],
 ['cone-frustum-revolve','return path().moveTo(0, 0).lineTo(10, 0).lineTo(6, 20).lineTo(0, 20).close().revolve();',4105.014400690663,[-10,-10,0],[10,10,20],5e-3],
 ['annular-cylinder','return cylinder(20, 15).subtract(cylinder(20, 5));',12566.370614359172,[-15,-15,0],[15,15,20],5e-3],
 ['l-bracket-union','const base = box(40, 20, 8);\nconst wall = box(8, 20, 20).translate(0, 0, 8);\nreturn base.union(wall);',9600,[0,0,0],[40,20,28],1e-9],
 ['boolean-intersection','const a = box(20, 20, 20);\nconst b = box(10, 30, 20).translate(5, -5, 0);\nreturn a.intersect(b);',4000,[5,0,0],[15,20,20],1e-9],
 ['plate-through-slot','const plate = box(50, 30, 10);\nconst slot = box(20, 8, 12).translate(15, 11, -1);\nreturn plate.subtract(slot);',13400,[0,0,0],[50,30,10],1e-9],
 ['mirrored-blocks',"const block = box(10, 10, 10).translate(10, 0, 0);\nreturn block.union(block.mirror('yz'));",2000,[-20,0,0],[20,10,10],1e-9],
 ['loft-square-frustum','const bottom = path().moveTo(-10, -10).lineTo(10, -10).lineTo(10, 10).lineTo(-10, 10).close();\nconst top = path().moveTo(-6, -6).lineTo(6, -6).lineTo(6, 6).lineTo(-6, 6).close();\nreturn bottom.loft(top, { spacing: 10 });',2613.3333333333335,[-10,-10,0],[10,10,10],1e-9],
 ['stepped-shaft-revolve','return path().moveTo(0, 0).lineTo(4, 0).lineTo(4, 10).lineTo(8, 10).lineTo(8, 20).lineTo(0, 20).close().revolve();',2513.2741228718346,[-8,-8,0],[8,8,20],5e-3],
 ['rotated-box','return box(40, 20, 5).rotate([0, 0, 1], 30);',4000,[-10,0,0],[34.64101615137755,37.32050807568877,5],1e-9],
 ['loft-circular-frustum',`function circularSection(radius) {
  const diagonal = Math.SQRT1_2;
  return path().moveTo(radius, 0)
    .threePointsArc(0, radius, radius * diagonal, radius * diagonal)
    .threePointsArc(-radius, 0, -radius * diagonal, radius * diagonal)
    .threePointsArc(0, -radius, -radius * diagonal, -radius * diagonal)
    .threePointsArc(radius, 0, radius * diagonal, -radius * diagonal)
    .close();
}
return circularSection(10).loft(circularSection(5), { spacing: 20 });`,3665.1914291880917,[-10,-10,0],[10,10,20],2e-2],
];

describe('kernelCAD .kcad converter',()=>{
 for(const [id,source,volume,min,max,tolerance] of parts)it(`matches the ${id} reference part`,()=>{
  const converted=importKernelCAD(mit+source);expect(converted.parts).toHaveLength(1);
  const r=evaluate(converted.parts[0].program);
  expect(Math.abs(r.volume-volume)/volume).toBeLessThanOrEqual(tolerance);
  for(let i=0;i<3;i++){expect(r.bodies[0].bounds.min[i]).toBeCloseTo(min[i],1);expect(r.bodies[0].bounds.max[i]).toBeCloseTo(max[i],1);}
 });

 it('reads the licence, asks before non-commercial use and refuses no-derivatives models',()=>{
  expect(importKernelCAD('return box(1, 1, 1);').license).toBe('CC-BY-4.0'); // kernelCAD's default
  expect(importKernelCAD('return box(1, 1, 1);',{},{ownWork:true}).license).toBe('');
  expect(importKernelCAD("meta({ license: 'CC-BY-SA-4.0' });\nreturn box(1, 1, 1);").terms?.shareAlike).toBe(true);
  const nc="meta({ license: 'CC BY-NC 4.0' });\nreturn box(1, 1, 1);";
  expect(()=>importKernelCAD(nc)).toThrow(/non-commercial use only/);expect(()=>importKernelCAD(nc,{},{ownWork:true})).toThrow(/non-commercial use only/);
  expect(importKernelCAD(nc,{},{nonCommercial:true}).license).toBe('CC-BY-NC-4.0');
  expect(()=>importKernelCAD("meta({ license: 'CC-BY-ND-4.0' });\nreturn box(1, 1, 1);",{},{nonCommercial:true})).toThrow(/does not allow sharing changed versions/);
  expect(()=>importKernelCAD("meta({ license: 'All rights reserved' });\nreturn box(1, 1, 1);")).toThrow(/not one CrispCAD knows/);
  expect(importKernelCAD("meta({ license: 'CC0-1.0' });\nreturn box(1, 1, 1);").license).toBe('CC0-1.0');
 });

 it('reports unsupported constructs and never executes the source',()=>{
  expect(()=>importKernelCAD(mit+'return box(10, 10, 10).fillet(1);')).toThrow(/Unsupported kernelCAD feature “shape.fillet”/);
  expect(()=>importKernelCAD(mit+'globalThis.x = 1; return box(1, 1, 1);')).toThrow(/Unknown kernelCAD name/);
  expect(()=>importKernelCAD(mit+'while (true) {}')).toThrow(/loop limit/);
  expect(()=>importKernelCAD(mit+'const s: number = 1; return box(s, s, s);')).toThrow(/strip TypeScript/);
 });

 it('converts a CC0 catalog assembly into coloured parts with parameter overrides',()=>{
  const source=readFileSync('tests/fixtures/kcad/reflector-board.kcad.ts','utf8'),converted=convertKernelCAD(source);
  expect(converted.license).toBe('CC0-1.0');expect(converted.title).toBe('Reflector board');
  expect(converted.parts.map((p:{name:string})=>p.name)).toEqual(['left-panel','right-panel','hinge','kickstand','kickstand-foot']);
  expect(converted.parts[0].color).toBe('#d0d7d7');
  const base=evaluate(converted.parts[0].program).volume,scaled=evaluate(convertKernelCAD(source,{scale:1.2}).parts[0].program).volume;
  expect(scaled/base).toBeCloseTo(1.2**3,6);
 });

 for(const file of ['tripod-work-light','air-rinse-enclosure'])it(`evaluates every part of the CC0 ${file} model`,()=>{
  const converted=convertKernelCAD(readFileSync(`tests/fixtures/kcad/${file}.kcad.ts`,'utf8'));
  expect(converted.skippedParts).toEqual([]);expect(converted.parts.length).toBeGreaterThan(3);
  for(const part of converted.parts)expect(evaluate(part.program).volume).toBeGreaterThan(0);
 });

 it('maps holes, mask prisms, mutable paths, ParamRef arithmetic and flat boolean chains (2026-12-10)',()=>{
  const volume=(src:string)=>{const c=importKernelCAD(mit+src);return c.parts.reduce((v,p)=>v+evaluate(p.program).volume,0);};
  // A through hole in a translated box's top face, (u, v) from the face centre; a blind hole 4 deep on the left face.
  const disc=48/2*Math.sin(2*Math.PI/48);
  expect(volume("return box(40, 20, 10).translate(5, 0, 0).holes('top', { positions: [{ u: -10, v: 0 }, { u: 10, v: 0 }], diameter: 4, depth: 'through' });")).toBeCloseTo(8000-2*disc*4*10,6);
  expect(volume("return box(40, 20, 10, true).hole('left', { u: 0, v: 0, diameter: 6, depth: 4 });")).toBeCloseTo(8000-disc*9*4,6);
  expect(()=>importKernelCAD(mit+"return box(10, 10, 10).rotateZ(30).hole('top', { u: 0, v: 0, diameter: 2 });")).toThrow(/shape.hole on a solid other than a box or cylinder/);
  expect(()=>importKernelCAD(mit+"return box(10, 10, 10).hole('top', { u: 9, v: 0, diameter: 2 });")).toThrow(/off its face/);
  // prismSideY: (s, z) polygon through Y from y0 to y1; prismFront: (y, z) along X.
  const side=importKernelCAD(mit+'return prismSideY([[0, 0], [10, 0], [10, 5], [0, 5]], -2, 3);').parts[0].program;
  const sideResult=evaluate(side);expect(sideResult.volume).toBeCloseTo(250,6);
  expect(volume('return prismFront([[0, 0], [10, 0], [10, 5], [0, 5]], 1, 4);')).toBeCloseTo(150,6);
  // The path builder is mutable (calls append), a second moveTo starts an inner loop.
  expect(volume('const p = path().moveTo(0, 0); p.lineTo(10, 0); p.lineTo(10, 10); p.lineTo(0, 10); return p.close().extrude(1);')).toBeCloseTo(100,6);
  expect(volume('return path().moveTo(0, 0).lineTo(10, 0).lineTo(10, 10).lineTo(0, 10).moveTo(2, 2).lineTo(4, 2).lineTo(4, 4).lineTo(2, 4).close().extrude(1);')).toBeCloseTo(96,6);
  expect(volume("const w = param('w', 4); return box(w.multiply(2).add(2), [...Array(3)].length, 'ab'[1] === 'b' ? 1 : 2);")).toBeCloseTo(30,6);
  // Chained booleans stay one flat call, so long chains stay under CAD Script's nesting limit.
  const chain=importKernelCAD(mit+'let s = box(100, 10, 10); for (let i = 0; i < 40; i++) s = s.subtract(box(1, 12, 12).translate(i * 2 + 10, -1, -1)); return s;').parts[0].program.source;
  expect(chain.startsWith('return subtract(move(')).toBe(true);expect(chain.match(/subtract\(/g)).toHaveLength(1);
 });

 it('matches loft sections with different point counts by the polar rule and lofts on YZ planes',()=>{
  const ngon=(r:number,n:number)=>`(() => { const p = path().moveTo(${r}, 0); for (let k = 1; k < ${n}; k++) p.lineTo(${r} * Math.cos(2 * Math.PI * k / ${n}), ${r} * Math.sin(2 * Math.PI * k / ${n})); return p.close(); })()`;
  // A square (4) to a smaller square drawn with 8 points (4 corners, 4 midpoints): the same frustum.
  const square8='path().moveTo(5, 0).lineTo(5, 5).lineTo(0, 5).lineTo(-5, 5).lineTo(-5, 0).lineTo(-5, -5).lineTo(0, -5).lineTo(5, -5).close()';
  const frustum=importKernelCAD(mit+`return path().moveTo(10, 10).lineTo(-10, 10).lineTo(-10, -10).lineTo(10, -10).close().loft(${square8}, { spacing: 6, ruled: true });`);
  expect(evaluate(frustum.parts[0].program).volume).toBeCloseTo(6/3*(400+100+200),6);
  const mixed=importKernelCAD(mit+`return ${ngon(10,6)}.loft(${ngon(6,5)}, { spacing: 8, ruled: true });`);
  expect(evaluate(mixed.parts[0].program).volume).toBeGreaterThan(0);
  // YZ planes: sections in (Y, Z), stacked along X.
  const yz=importKernelCAD(mit+"return path().moveTo(-5, -5).lineTo(5, -5).lineTo(5, 5).lineTo(-5, 5).close().loft(path().moveTo(-5, -5).lineTo(5, -5).lineTo(5, 5).lineTo(-5, 5).close(), { planes: [{ plane: 'YZ', origin: [0, 0, 0] }, { plane: 'YZ', origin: [20, 0, 0] }], ruled: true });");
  const r=evaluate(yz.parts[0].program);expect(r.volume).toBeCloseTo(2000,6);
  const xs=r.bodies[0].positions.filter((_,i)=>i%3===0);expect(Math.min(...xs)).toBeCloseTo(0,6);expect(Math.max(...xs)).toBeCloseTo(20,6);
 });
 it('sweeps along exact helices, lofts sections out of order or to points, and splits touching outlines',()=>{
  const volume=(src:string)=>evaluate(importKernelCAD(mit+src).parts[0].program).volume;
  const rect="path().moveTo(-2, -0.5).lineTo(2, -0.5).lineTo(2, 0.5).lineTo(-2, 0.5).close()";
  // Transverse: the section in XY, turned and raised: a twisted extrusion of area × height (360 slices a
  // turn; this thin, flat section is the faceting worst case).
  expect(volume("return path().moveTo(8, -0.5).lineTo(12, -0.5).lineTo(12, 0.5).lineTo(8, 0.5).close().sweep(helix({ radius: 10, pitch: 6, turns: 2 }), { spine: 'helix', section: 'transverse' });")/48).toBeCloseTo(1,1);
  // Axial: a 4 × 1 section 10 mm from the axis swept three turns: Pappus, 2π·10·4·3 (faceted at 24 per turn).
  expect(volume(`return ${rect}.sweep(helix({ radius: 10, pitch: 5, turns: 3 }), { spine: 'helix' });`)/(2*Math.PI*10*4*3)).toBeCloseTo(1,1);
  expect(volume(`return ${rect}.sweep([[0, 0, 0], [0, 0, 10]]);`)).toBeCloseTo(40,6);
  expect(()=>importKernelCAD(mit+`return ${rect}.sweep([[0, 0, 0], [0, 0, 10]], { spine: 'other' });`)).toThrow(/sweep along a rail other than an exact helix/);
  // A lathed ring whose sections turn back down (heights 0, 10, 0): written as its polyhedron.
  const sq=(r:number)=>`path().moveTo(${r}, ${r}).lineTo(${-r}, ${r}).lineTo(${-r}, ${-r}).lineTo(${r}, ${-r}).close()`;
  const ring=importKernelCAD(mit+`return ${sq(10)}.loft([${sq(10)}, ${sq(5)}], { ruled: true, planes: [{ plane: 'XY', origin: [0, 0, 0] }, { plane: 'XY', origin: [0, 0, 10] }, { plane: 'XY', origin: [0, 0, 0] }] });`);
  expect(ring.parts[0].program.source).toContain('polyhedron(');
  // Point ends: a double pyramid over a 20 × 20 square, 10 down and 10 up.
  expect(volume(`return ${sq(10)}.loft(${sq(10)}, { ruled: true, planes: [{ plane: 'XY', origin: [0, 0, 0] }, { plane: 'XY', origin: [0, 0, 0.001] }], startPoint: [0, 0, -10], endPoint: [0, 0, 10.001] });`)).toBeCloseTo(2*400*10/3+0.4,2);
  // A keyhole outline (the two loops share a vertex) and a spike back along the first edge.
  expect(volume('return extrudePolygon([[0, 0], [4, 0], [2, 2], [4, 0], [8, 0], [6, 2]], 1);')).toBeCloseTo(8,6);
  expect(volume('return extrudePolygon([[-10, 0], [10, 0], [10, 10], [-5, 0]], 1);')).toBeCloseTo(75,6);
  // Outlines over 256 points are written as generated point sequences.
  const many=importKernelCAD(mit+'const pts = []; for (let i = 0; i < 600; i++) pts.push([10 * Math.cos(2 * Math.PI * i / 600), 10 * Math.sin(2 * Math.PI * i / 600)]); return extrudePolygon(pts, 1);');
  expect(many.parts[0].program.source).toContain('polygonGenerated2d(pointConcat(');
  expect(evaluate(many.parts[0].program).volume).toBeCloseTo(Math.PI*100,0);
 },120000);
 it('samples long shallow arcs within 0.01 mm chord sagitta error (PLAN.md P9)',()=>{
  // A 100 mm chord with a 1.5 mm sagitta (radius ~834 mm, sweep ~0.12 rad): previously sampled as 2 flat chords
  // losing ~0.37 mm at the quarter points; sagitta-bounded sampling keeps the volume within 0.1%.
  const r=(50*50+1.5*1.5)/(2*1.5),theta=2*Math.asin(50/r),exactSegmentArea=0.5*r*r*(theta-Math.sin(theta));
  const exactVol=(100*10+exactSegmentArea)*10;
  const viaThreePt=importKernelCAD(mit+'return path().moveTo(-50, 0).lineTo(50, 0).lineTo(50, 10).threePointsArc(-50, 10, 0, 11.5).close().extrude(10);');
  const viaSagitta=importKernelCAD(mit+'return path().moveTo(-50, 0).lineTo(50, 0).lineTo(50, 10).sagittaArc(-50, 10, -1.5).close().extrude(10);');
  expect(Math.abs(evaluate(viaThreePt.parts[0].program).volume-exactVol)/exactVol).toBeLessThan(0.001);
  expect(Math.abs(evaluate(viaSagitta.parts[0].program).volume-exactVol)/exactVol).toBeLessThan(0.001);
 });
 it('sweeps axial helix profiles with holes, circles, and hollow rings (PLAN.md P9)',()=>{
  const vol=(src:string)=>evaluate(importKernelCAD(mit+src).parts[0].program).volume;
  // Multi-contour hollow square (4x4 outer minus 2x2 hole) swept 2 turns at radius 10, pitch 8 -> Pappus: 12 * 2π*10 * 2.
  const hollowSquare="path().moveTo(-2,-2).lineTo(2,-2).lineTo(2,2).lineTo(-2,2).moveTo(-1,-1).lineTo(1,-1).lineTo(1,1).lineTo(-1,1).close()";
  expect(vol(`return ${hollowSquare}.sweep(helix({ radius: 10, pitch: 8, turns: 2 }), { spine: 'helix', section: 'axial' });`)/(12*2*Math.PI*10*2)).toBeCloseTo(1,1);
  // Hollow circular ring (rOut=2, rIn=1) swept 1 turn at radius 10, pitch 8 -> Pappus: π*(4-1) * 2π*10.
  expect(vol("return path().circle(0, 0, 2).subtract(path().circle(0, 0, 1)).sweep(helix({ radius: 10, pitch: 8, turns: 1 }), { spine: 'helix', section: 'axial' });")/(3*Math.PI*2*Math.PI*10)).toBeGreaterThan(0.85);
  expect(vol("return path().circle(0, 0, 2).subtract(path().circle(0, 0, 1)).sweep(helix({ radius: 10, pitch: 8, turns: 1 }), { spine: 'helix', section: 'axial' });")/(3*Math.PI*2*Math.PI*10)).toBeLessThan(1.02);
  // Solid circular wire spring (r=1.5) swept 1 turn at radius 10, pitch 8 -> Pappus: π*2.25 * 2π*10 (faceted 12-gon).
  const springRatio=vol("return path().circle(0, 0, 1.5).sweep(helix({ radius: 10, pitch: 8, turns: 1 }), { spine: 'helix', section: 'axial' });")/(2.25*Math.PI*2*Math.PI*10);
  expect(springRatio).toBeGreaterThan(0.9);
  expect(springRatio).toBeLessThan(1.02);
 });
});
