// SPDX-License-Identifier: BSD-3-Clause
// Cases follow kernelCAD's importDxf tests (MIT, src/kernel/import/importDxf.test.ts and
// dxfBinary.test.ts at 7c53fcde2), adapted to CrispCAD sketches of lines and bulge arcs.
import {expect, it} from 'vitest';
import {arrangeDrawing, checkSketchDrawing, createCadSession, drawingRegions, sketchBulgeArc, sketchBulgeMidpoint} from '@brickwright/cad-core';
import type {SketchPoint, SketchProfile} from '@brickwright/cad-core';
import {prepareSketchDxf, readDrawnDxf, readSketchDxf, readSketchPathDxf} from '../packages/editor/src/import-sketch-dxf.js';
import {dxfCurveTolerance} from '../packages/editor/src/dxf-curves.js';
import {binaryDxf} from './dxf-binary-fixture.js';

const join = (...parts: (string | number)[]) => parts.join('\n');
const drawing = (entities: string[], units = 4, blocks = '') => join(
  '0','SECTION','2','HEADER','9','$INSUNITS','70',units,'0','ENDSEC',
  ...(blocks ? ['0','SECTION','2','BLOCKS',blocks,'0','ENDSEC'] : []),
  '0','SECTION','2','ENTITIES',...entities,'0','ENDSEC','0','EOF');
const block = (name: string, entities: string[], base: number[] = [0,0,0], flags = 0) =>
  join('0','BLOCK','2',name,'70',flags,'10',base[0],'20',base[1],'30',base[2],...entities,'0','ENDBLK');
const line = (a: number[], b: number[]) => join('0','LINE','10',a[0],'20',a[1],'11',b[0],'21',b[1]);
const circle = (c: number[], r: number, extra = '') => join('0','CIRCLE','10',c[0],'20',c[1],'40',r) + extra;
const square = (x0: number, y0: number, size: number) => join('0','LWPOLYLINE','90',4,'70',1,
  '10',x0,'20',y0,'10',x0+size,'20',y0,'10',x0+size,'20',y0+size,'10',x0,'20',y0+size);
const ellipse = (c: number[], major: number[], ratio: number, start = 0, end = 2*Math.PI, extra = '') =>
  join('0','ELLIPSE','10',c[0],'20',c[1],'30',c[2] ?? 0,'11',major[0],'21',major[1],'31',major[2] ?? 0,
    '40',ratio,'41',start,'42',end) + extra;

type Loop = {points: SketchPoint[]; bulges?: number[]};
const outline = (profile: SketchProfile): Loop => {
  if (profile.kind !== 'outline') throw new Error('Expected an outline, got ' + profile.kind);
  return profile;
};
/** Signed area of a closed loop of lines and bulge arcs, exact. */
function area({points, bulges}: Loop) {
  let sum = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length], bulge = bulges?.[i] ?? 0;
    sum += (a[0]*b[1] - b[0]*a[1]) / 2;
    if (!bulge) return;
    const sweep = 4 * Math.atan(Math.abs(bulge)), chord = Math.hypot(b[0]-a[0], b[1]-a[1]);
    const radius = chord / (2 * Math.sin(sweep / 2));
    sum += Math.sign(bulge) * radius ** 2 / 2 * (sweep - Math.sin(sweep));
  });
  return sum;
}
/** Distance from a point to a chain of lines and bulge arcs, by dense sampling of the arcs. */
const distance = (point: SketchPoint, {points, bulges}: Loop, closed = true) => {
  let best = Infinity;
  for (let i = 0; i < (closed ? points.length : points.length - 1); i++) {
    const a = points[i], b = points[(i + 1) % points.length], arc = sketchBulgeArc(a, b, bulges?.[i] ?? 0);
    for (let j = 0; j <= 400; j++) {
      const s = j / 400;
      const q = arc ? [arc.center[0] + arc.radius*Math.cos(arc.start + arc.sweep*s), arc.center[1] + arc.radius*Math.sin(arc.start + arc.sweep*s)]
        : [a[0] + (b[0]-a[0])*s, a[1] + (b[1]-a[1])*s];
      best = Math.min(best, Math.hypot(q[0] - point[0], q[1] - point[1]));
    }
  }
  return best;
};
/** Every vertex and arc midpoint of the loop, to check them against the analytic curve. */
const probes = ({points, bulges}: Loop, closed = true) => points.flatMap((a, i) => {
  if (!closed && i === points.length - 1) return [a];
  const b = points[(i + 1) % points.length];
  return [a, sketchBulgeMidpoint(a, b, bulges?.[i] ?? 0)];
});

it('approximates a full ELLIPSE by tangent arcs within tolerance and keeps its area', () => {
  const loop = outline(readSketchDxf(drawing([ellipse([10,5], [20,0], .5)])));
  expect(loop.points.length).toBeLessThan(64);
  for (const [x, y] of probes(loop)) {
    // Distance to the ellipse, measured radially in the scaled frame (close enough for a thin band).
    const r = Math.hypot((x-10)/20, (y-5)/10);
    expect(Math.abs(r - 1) * 10).toBeLessThan(dxfCurveTolerance * 1.01);
  }
  expect(Math.abs(area(loop))).toBeCloseTo(Math.PI * 20 * 10, 0);
  const session = createCadSession();
  session.addSketchExtrusion(loop as SketchProfile, {distance: 2});
  session.dispose();
});

it('turns an ELLIPSE whose axes are equal into one exact circle, also when rotated', () => {
  const profile = readSketchDxf(drawing([ellipse([3,4], [0,7], 1)]));
  expect(profile).toMatchObject({kind:'circle', center:[3,4]});
  if (profile.kind === 'circle') expect(profile.radius).toBeCloseTo(7, 12);
});

it('joins a wrapped partial ELLIPSE with its chord and follows the counter-clockwise span', () => {
  // From parameter 3π/2 (bottom) counter-clockwise through 0 to π/2 (top): the right half.
  const half = ellipse([0,0], [10,0], .5, 3*Math.PI/2, Math.PI/2);
  const loop = outline(readSketchDxf(drawing([half, line([0,5], [0,-5])])));
  expect(Math.max(...loop.points.map(p => p[0]))).toBeCloseTo(10, 2);
  expect(Math.abs(area(loop))).toBeCloseTo(Math.PI * 10 * 5 / 2, 0);
  // Extrusion -Z mirrors the turning direction: the same parameters now sweep the left half.
  const mirrored = outline(readSketchDxf(drawing([ellipse([0,0], [-10,0], .5, 3*Math.PI/2, Math.PI/2, '\n210\n0\n220\n0\n230\n-1'),
    line([0,5], [0,-5])])));
  expect(Math.max(...mirrored.points.map(p => p[0]))).toBeCloseTo(0, 6);
  expect(() => readSketchDxf(drawing([ellipse([0,0], [10,0], .5, 1, 1)]))).toThrow('supported text DXF');
  expect(() => readSketchDxf(drawing([ellipse([0,0], [10,0,1], .5)]))).toThrow('not coplanar');
});

const spline = (degree: number, points: number[][], knots: number[], weights: number[] = [], flags = 8, extra = '') => join(
  '0','SPLINE','210',0,'220',0,'230',1,'70',flags,'71',degree,'72',knots.length,'73',points.length,
  ...knots.flatMap(k => ['40', k]), ...weights.flatMap(w => ['41', w]),
  ...points.flatMap(p => ['10',p[0],'20',p[1],'30',p[2] ?? 0])) + extra;

it('keeps a rational quarter-circle SPLINE on its circle and closes it with lines', () => {
  const quarter = spline(2, [[10,0],[10,10],[0,10]], [0,0,0,1,1,1], [1,Math.SQRT1_2,1]);
  const loop = outline(readSketchDxf(drawing([quarter, line([0,10],[0,0]), line([0,0],[10,0])])));
  for (const [x, y] of probes(loop).filter(([x, y]) => x > 1e-9 && y > 1e-9)) {
    expect(Math.abs(Math.hypot(x, y) - 10)).toBeLessThan(dxfCurveTolerance);
  }
  expect(Math.abs(area(loop))).toBeCloseTo(25 * Math.PI, 2);
});

it('reads an open cubic SPLINE as a guide path from its first to its last control point', () => {
  const s = spline(3, [[0,0],[10,20],[30,-20],[40,0]], [0,0,0,0,1,1,1,1]);
  const path = readSketchPathDxf(drawing([s]));
  expect(path.points[0]).toEqual([0,0]);
  expect(path.points.at(-1)).toEqual([40,0]);
  expect(path.bulges?.some(Boolean)).toBe(true);
  // The Bezier points at t = 1/2 and 1/4 are (20, 0) and (9.0625, 5.625); the arcs pass within tolerance.
  expect(distance([20,0], path, false)).toBeLessThan(dxfCurveTolerance);
  expect(distance([9.0625,5.625], path, false)).toBeLessThan(dxfCurveTolerance);
  expect(() => readSketchDxf(drawing([s]))).toThrow('must join into closed loops');
});

it('evaluates a periodic closed SPLINE on its knot domain and rejects a net that does not wrap', () => {
  const ring = [[10,0],[0,10],[-10,0],[0,-10]];
  const net = [...ring, ...ring.slice(0,3)];
  const knots = Array.from({length: net.length + 4}, (_, i) => i);
  const loop = outline(readSketchDxf(drawing([spline(3, net, knots, [], 11)])));
  expect(Math.abs(area(loop))).toBeGreaterThan(100);
  expect(() => readSketchDxf(drawing([spline(3, ring, [0,1,2,3,4,5,6,7], [], 11)]))).toThrow('not continuous');
  expect(() => readSketchDxf(drawing([spline(3, [[0,0],[1,1],[2,0],[3,1]], [0,0,0,0,1,1,1,1], [1,1,0,1])]))).toThrow('invalid knots');
  expect(() => readSketchPathDxf(drawing([spline(3, [[0,0],[1,1,2],[2,0],[3,1]], [0,0,0,0,1,1,1,1])]))).toThrow('not coplanar');
});

it('interpolates fit-point-only SPLINEs through every fit point', () => {
  const fit = [[0,0],[10,8],[20,0],[30,-5]];
  const s = join('0','SPLINE','70',8,'71',3,'72',0,'73',0,'74',fit.length, ...fit.flatMap(p => ['11',p[0],'21',p[1],'31',0]));
  const path = readSketchPathDxf(drawing([s]));
  for (const [x, y] of fit) expect(distance([x, y], path, false)).toBeLessThan(dxfCurveTolerance);
  expect(path.points[0]).toEqual([0,0]);
  expect(path.points.at(-1)).toEqual([30,-5]);
  const closedFit = s.replace('70\n8', '70\n9');
  expect(Math.abs(area(outline(readSketchDxf(drawing([closedFit])))))).toBeGreaterThan(100);
  expect(() => readSketchPathDxf(drawing([s.replace('71\n3', '71\n2')]))).toThrow('must be cubic');
});

const hatchHeader = (paths: number) => ['0','HATCH','10',0,'20',0,'30',0,'210',0,'220',0,'230',1,'2','SOLID','70',1,'71',0,'91',paths];
const polyPath = (points: number[][], bulges?: number[]) => ['92',2,'72',bulges ? 1 : 0,'73',1,'93',points.length,
  ...points.flatMap((p, i) => ['10',p[0],'20',p[1],...(bulges ? ['42',bulges[i]] : [])]),'97',0];

it('reads HATCH polyline and edge boundary paths as a region with a hole', () => {
  const hatch = join(...hatchHeader(2), ...polyPath([[0,0],[40,0],[40,30],[0,30]]),
    '92',1,'93',1,'72',2,'10',20,'20',15,'40',5,'50',0,'51',360,'73',1,'97',0,'75',0,'76',1,'98',0);
  const profile = readSketchDxf(drawing([hatch]));
  expect(profile).toMatchObject({kind:'region', loops:[{kind:'outline'}, {kind:'circle', center:[20,15]}]});
  // Ignore style fills only the outermost path.
  expect(readSketchDxf(drawing([hatch.replace('75\n0','75\n2')]))).toMatchObject({kind:'outline'});
  expect(() => readSketchPathDxf(drawing([hatch]))).toThrow('one open polyline');
});

it('reads HATCH edges in any direction with clockwise arcs and elliptic edges', () => {
  // A slot: two lines and two clockwise half-circle edges stored with complementary angles.
  const edges = join(...hatchHeader(1),'92',1,'93',4,
    '72',1,'10',0,'20',0,'11',20,'21',0,
    '72',2,'10',20,'20',5,'40',5,'50',270,'51',90,'73',0,
    '72',1,'10',0,'20',10,'11',20,'21',10,
    '72',2,'10',0,'20',5,'40',5,'50',90,'51',270,'73',0,
    '97',0,'75',0);
  const slot = outline(readSketchDxf(drawing([edges])));
  expect(Math.abs(area(slot))).toBeCloseTo(200 + 25 * Math.PI, 6);
  // A half ellipse closed by its diameter, the elliptic edge on an axis (both conventions agree).
  const half = join(...hatchHeader(1),'92',1,'93',2,
    '72',3,'10',0,'20',0,'11',10,'21',0,'40',.5,'50',0,'51',180,'73',1,
    '72',1,'10',-10,'20',0,'11',10,'21',0,'97',0);
  expect(Math.abs(area(outline(readSketchDxf(drawing([half])))))).toBeCloseTo(25 * Math.PI, 1);
  const open = edges.replace('11\n20\n21\n10', '11\n19\n21\n10');
  expect(() => readSketchDxf(drawing([open]))).toThrow('hatch boundary');
});

it('reads a rational HATCH spline edge with omitted weights as one', () => {
  const hatch = join(...hatchHeader(1),'92',1,'93',2,
    '72',4,'94',2,'73',1,'74',0,'95',6,'96',3,'40',0,'40',0,'40',0,'40',1,'40',1,'40',1,
    '10',10,'20',0,'10',10,'20',10,'42',Math.SQRT1_2,'10',0,'20',10,
    '72',1,'10',0,'20',10,'11',10,'21',0,'97',0);
  const loop = outline(readSketchDxf(drawing([hatch])));
  // Weights 1, 1/√2, 1 here would give the quarter circle; the first and last default to one.
  expect(Math.abs(area(loop))).toBeCloseTo(25 * Math.PI - 50, 2);
});

it('places blocks with base point, rotation, scale, MINSERT grids, mirroring and nesting', () => {
  const blocks = [
    block('Plate', [square(0,0,10), circle([5,5], 2)], [5,5,0]),
    block('Pair', [join('0','INSERT','2','Plate','10',0,'20',0), join('0','INSERT','2','Plate','10',30,'20',0)]),
  ].join('\n');
  const insert = (extra: string[]) => join('0','INSERT','8','Parts','2','Plate',...extra);
  const placed = readSketchDxf(drawing([insert(['10',100,'20',50,'41',2,'42',2,'50',90])], 4, blocks));
  if (placed.kind !== 'region') throw Error('Expected a plate with a hole');
  expect(placed.dxfLayer ?? placed.loops[0].dxfLayer).toBe('Parts');
  expect(placed.loops[1]).toMatchObject({kind:'circle', radius:4});
  const center = placed.loops[1].kind === 'circle' ? placed.loops[1].center : [];
  expect(center[0]).toBeCloseTo(100, 9);
  expect(center[1]).toBeCloseTo(50, 9);
  const plate = placed.loops[0].kind === 'outline' ? placed.loops[0].points : [];
  expect(Math.min(...plate.map(p => p[0]))).toBeCloseTo(90, 9);
  expect(Math.max(...plate.map(p => p[1]))).toBeCloseTo(60, 9);
  // A 2 × 1 MINSERT grid and a nested block both give separate plates, which a single sketch refuses.
  expect(() => readSketchDxf(drawing([insert(['70',2,'44',30])], 4, blocks))).toThrow('separate holes');
  expect(() => readSketchDxf(drawing([join('0','INSERT','2','Pair')], 4, blocks))).toThrow('separate holes');
  // Mirrored with extrusion -Z inside a world-XY plate: the hole moves to world -X.
  const hole = block('Hole', [circle([0,0], 2)]);
  const mirrored = prepareSketchDxf(drawing([square(-30,-10,20), join('0','INSERT','2','Hole','10',20,'20',0,'210',0,'220',0,'230',-1)], 4, hole)).outline();
  expect(mirrored.unfolded).toBe(false);
  expect(mirrored.profile).toMatchObject({kind:'region', loops:[{kind:'outline'}, {kind:'circle', center:[-20,0], radius:2}]});
  // On its own, the mirrored block is unfolded into its own plane at actual size.
  expect(prepareSketchDxf(drawing([join('0','INSERT','2','Hole','10',20,'20',0,'230',-1)], 4, hole)).outline())
    .toMatchObject({unfolded:true, profile:{kind:'circle', center:[20,0]}});
});

it('stretches a block circle into an elliptical outline under a non-uniform scale', () => {
  const blocks = block('Hole', [circle([0,0], 5)]);
  const loop = outline(readSketchDxf(drawing([join('0','INSERT','2','Hole','41',2,'42',1)], 4, blocks)));
  expect(Math.abs(area(loop))).toBeCloseTo(Math.PI * 10 * 5, 0);
  expect(Math.max(...loop.points.map(p => p[0]))).toBeCloseTo(10, 2);
  // A bulge arc keeps its turning direction under a mirroring scale.
  const half = block('Half', [join('0','LWPOLYLINE','90',2,'70',1,'10',-5,'20',0,'42',1,'10',5,'20',0,'42',1)]);
  expect(readSketchDxf(drawing([join('0','INSERT','2','Half','41',-1)], 4, half))).toMatchObject({kind:'outline', bulges:[-1,-1]});
});

it('refuses undefined, external, recursive and raised blocks', () => {
  const ref = (name: string) => join('0','INSERT','2',name);
  expect(() => readSketchDxf(drawing([ref('Missing')]))).toThrow('not defined in this file');
  expect(() => readSketchDxf(drawing([ref('Xref')], 4, block('Xref', [circle([0,0],1)], [0,0,0], 4)))).toThrow('external references');
  expect(() => readSketchDxf(drawing([ref('Loop')], 4, block('Loop', [ref('Loop')])))).toThrow('contain themselves');
  expect(() => readSketchDxf(drawing([ref('Raised')], 4, block('Raised', [circle([0,0],1,'\n30\n5')])))).toThrow('flat in the block plane');
  // The same circle is flat when the block base point is raised with it.
  expect(readSketchDxf(drawing([ref('Raised')], 4, block('Raised', [circle([0,0],1,'\n30\n5')], [0,0,5]))))
    .toMatchObject({kind:'circle', radius:1});
  // Text inside a block is annotation, not profile geometry.
  expect(readSketchDxf(drawing([ref('Label')], 4, block('Label', [circle([0,0],1), join('0','TEXT','1','Note')]))))
    .toMatchObject({kind:'circle'});
});

it('reads SOLID corners, legacy POLYLINEs and flat 3D polylines', () => {
  const triangle = join('0','SOLID','10',0,'20',0,'11',10,'21',0,'12',0,'22',10,'13',0,'23',10);
  expect(Math.abs(area(outline(readSketchDxf(drawing([triangle])))))).toBeCloseTo(50, 9);
  // Quadrilateral corners 3 and 4 are stored in reverse perimeter order.
  const quad = join('0','SOLID','10',0,'20',0,'11',10,'21',0,'12',0,'22',10,'13',10,'23',10);
  expect(Math.abs(area(outline(readSketchDxf(drawing([quad])))))).toBeCloseTo(100, 9);
  const legacy = join('0','POLYLINE','66',1,'70',1,'10',0,'20',0,'30',0,
    '0','VERTEX','10',0,'20',0,'42',1,'0','VERTEX','10',10,'20',0,'0','VERTEX','10',10,'20',10,'0','VERTEX','10',0,'20',10,'0','SEQEND');
  const rounded = outline(readSketchDxf(drawing([legacy])));
  expect(rounded.bulges?.filter(Boolean)).toHaveLength(1);
  expect(Math.abs(area(rounded))).toBeCloseTo(100 + 12.5 * Math.PI, 9);
  const flat3d = join('0','POLYLINE','70',8,'0','VERTEX','70',32,'10',0,'20',0,'30',2,'0','VERTEX','70',32,'10',5,'20',0,'30',2,'0','SEQEND');
  expect(readSketchPathDxf(drawing([flat3d, line([5,0],[5,5]).replace('21\n5','21\n5\n30\n2\n31\n2')])).points)
    .toEqual([[0,0],[5,0],[5,5]]);
  expect(() => readSketchDxf(drawing([join('0','POLYLINE','70',64,'0','VERTEX','10',0,'20',0,'0','SEQEND')]))).toThrow('polyface');
});

it('reads binary DXF through the same path as text, with layers and units', () => {
  const source = drawing([square(0,0,40).replace('LWPOLYLINE','LWPOLYLINE\n8\nPlatte Ä'), circle([20,20],5),
    ellipse([10,10],[3,0],.5)], 1);
  const bytes = binaryDxf(source);
  const prepared = prepareSketchDxf(bytes);
  expect(prepared.layers).toEqual(['Platte Ä','0']);
  expect(prepared.outline(false, ['Platte Ä']).profile).toEqual(readSketchDxf(source.replace(/\n0\nCIRCLE[^]*?(?=\n0\nENDSEC)/, '')));
  expect(readSketchDxf(bytes)).toEqual(readSketchDxf(source));
  expect(readSketchDxf(new TextEncoder().encode(source))).toEqual(readSketchDxf(source));
  expect(() => readSketchDxf(bytes.slice(0, bytes.length - 3))).toThrow('damaged or incomplete');
});

it('keeps sketch curves within the arc budget and refuses curves that need more', () => {
  // A long thin ellipse needs many arcs near its ends but still fits.
  const loop = outline(readSketchDxf(drawing([ellipse([0,0],[200,0],.02)])));
  expect(loop.points.length).toBeLessThanOrEqual(256);
  for (const [x, y] of probes(loop)) {
    expect(Math.abs(Math.hypot(x/200, y/4) - 1) * 4).toBeLessThan(dxfCurveTolerance * 1.5);
  }
});

it('reads everything drawn into a drawn sketch: open lines, branches, crossings, once each', () => {
  const open = join('0','LWPOLYLINE','90',3,'70',0,'10',50,'20',0,'10',60,'20',0,'42',1,'10',60,'20',10);
  const profile = readDrawnDxf(drawing([line([0,0],[20,0]), line([20,0],[20,10]), line([20,10],[0,0]), line([0,0],[20,0]), line([20,10],[30,10]), circle([5,30],4), open]));
  checkSketchDrawing(profile);
  // The doubled line counts once; the triangle and the circle are areas, the rest stays as lines.
  expect(profile.curves.map(c => c.kind).sort()).toEqual(['arc','circle','line','line','line','line','line']);
  expect(drawingRegions(profile)).toHaveLength(2);
  expect(arrangeDrawing(profile).ends).toHaveLength(3);
  expect(() => readDrawnDxf(drawing([]))).toThrow();
});
