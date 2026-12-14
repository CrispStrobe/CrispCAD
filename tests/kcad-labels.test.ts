// SPDX-License-Identifier: BSD-3-Clause
// Labels, queries and cuts on any solid in kernelCAD scripts, and the names of faces that exact features make
// (document version 60). Volumes are closed forms, or measured in kernelCAD itself (lab 2214c81be, OpenCASCADE).
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,describeFaceName,exactFeatureFaceName,exactFaceNameIds,featureFaceSources,importKernelCAD,importKernelCADFile,isEdgeReferences,isExactFaceName,mapFaceNameIds,staleExactFeatures,validateDocument} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,ExactDrawingBody} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest,EXACT_LIMITS_DESKTOP} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{exact=await createExactBackend();host={run:async request=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};},120_000);
const read=async(script:string)=>{const {fragment}=await importKernelCADFile('part.kcad.ts',script,{},{ownWork:true},host);validateDocument(fragment);expect(staleExactFeatures(fragment)).toEqual([]);return fragment;};
const volume=async(script:string)=>exact.measure(await read(script)).bodies.reduce((sum,b)=>sum+b.volume,0);
const body=async(doc:CadDocument)=>(await host.run({operation:'drawing',document:doc,bodies:[]}) as {bodies:ExactDrawingBody[]}).bodies[0];
const plate="box(40, 40, 10).hole('top', { u: 0, v: 0, diameter: 6, depth: 'through', name: 'bolt' })",cut=(...volumes:number[])=>volumes.reduce((a,b)=>a-b);
/** What a chamfer of `c` takes from the rim of a round hole of radius r, and a fillet from a straight edge. */
const ring=(r:number,c:number)=>Math.PI*c*c*(r+c/3),round=(1-Math.PI/4);

describe('labels',()=>{
 it.each([
  ['the rim a hole enters at',`${plate}.chamfer(1, { face: 'bolt.entry-rim' })`,cut(16000,90*Math.PI,ring(3,1))],
  ['both rims, one after the other',`${plate}.chamfer(1, { face: 'bolt.entry-rim' }).chamfer(0.5, { face: 'bolt.exit-rim' })`,cut(16000,90*Math.PI,ring(3,1),ring(3,.5))],
  ['a hole by its number',`${plate}.chamfer(1, { face: 'hole1.wall' })`,cut(16000,90*Math.PI,2*ring(3,1))],
  ['a label that moves and turns with the solid',`${plate}.translate(5, 0, 0).rotate([1, 0, 0], 90).rotate([0, 0, 1], 30).chamfer(1, { face: 'bolt.wall' })`,cut(16000,90*Math.PI,2*ring(3,1))],
  ['every wall of several holes',"box(40, 40, 10).holes('top', { positions: [{ u: -10, v: 0 }, { u: 10, v: 0 }], diameter: 6, depth: 'through' }).chamfer(1, { face: 'wall' })",cut(16000,2*90*Math.PI,4*ring(3,1))],
  ['the floor rim of a blind hole',"box(40, 40, 10).hole('top', { u: 0, v: 0, diameter: 6, depth: 4, name: 'p' }).chamfer(1, { face: 'p.entry-rim' })",cut(16000,36*Math.PI,ring(3,1))],
  ['names a script gives to sides',"box(20, 10, 5, false, { faceLabels: { lid: 'top' } }).chamfer(1, { face: 'lid' })",1000-(1/2*(2*20+2*10)-4/3)],
  ['a side that turned with its box',"box(20, 10, 5).rotate([0, 1, 0], 90).chamfer(1, { face: 'top' })",1000-(1/2*(2*20+2*10)-4/3)],
  ['a named outline segment',"path().moveTo(0, 0).lineTo(20, 0).label('foot').lineTo(20, 10).lineTo(0, 10).close().extrude(5).chamfer(1, { face: 'foot' })",1000-(1/2*(2*20+2*5)-4/3)],
 ])('%s',async(_name,shape,expected)=>{expect(await volume(`return ${shape};`)).toBeCloseTo(expected,6);},60_000);
 it('refuses a label that is gone, unknown or given twice, by its name',async()=>{
  await expect(read(`return ${plate}.fillet(1, { face: 'nut.wall' });`)).rejects.toThrow(/edges labelled 'nut\.wall'/);
  await expect(read(`return ${plate}.union(cylinder(10, 4).translate(20, 20, 0)).chamfer(1, { face: 'bolt.wall' });`)).rejects.toThrow(/labelled 'bolt\.wall'/);
  await expect(read("const a = (x) => box(5, 5, 5, false, { faceLabels: { lid: 'top' } }).translate(x, 0, 0); return a(0).union(a(4)).fillet(1, { face: 'lid' });")).rejects.toThrow(/several solids give|cannot be found/);
 },60_000);
});

describe('queries',()=>{
 const q="const s = box(60, 60, 6); ";
 it('finds labelled edges of the solid they were made on, and edges chosen beforehand',async()=>{
  expect(await volume(`${q}return s.fillet(5, q.edge(q.createdBy(s.id)).and(q.withLabel('corner')));`)).toBeCloseTo(21600-4*round*25*6,6);
  expect(await volume(`${q}return s.chamfer(1, kc.q.edge(kc.q.withLabel('top-perimeter')));`)).toBeCloseTo(21600-(1/2*240-4/3),6);
  expect(await volume(`${q}return s.fillet(5, await selectEdges(s, { parallel: 'Z' }));`)).toBeCloseTo(21600-4*round*25*6,6);
  expect(await volume(`${q}return s.chamfer(1, { face: q.face(q.closestTo([30, 30, 9])) });`)).toBeCloseTo(21600-(1/2*240-4/3),6);
 },60_000);
 it('stores the faces and edges it found, never the query',async()=>{
  const doc=await read(`${q}return s.fillet(5, q.edge(q.createdBy(s.id)).and(q.withLabel('corner')));`),feature=Object.values(doc.nodes).find(node=>node.kind==='exact-feature');
  expect(feature?.kind==='exact-feature'&&isEdgeReferences(feature.edges)&&feature.edges.references).toHaveLength(4);
  expect(JSON.stringify(doc)).not.toMatch(/kcq|withLabel|shape-1/);
 },60_000);
 it('shows a script the same query values as the source format',()=>{
  const ok=(script:string)=>expect(importKernelCAD(`${script} return box(1, 1, 1);`,{},{ownWork:true}).parts).toHaveLength(1);
  ok("const a = q.face().and(q.withLabel('lid')); if (a._kind !== 'kc.query' || a.target !== 'face' || a.ast.op !== 'intersection') throw new Error('x');");
  ok("const a = q.union(q.face(q.withLabel('a')), q.face()); if (a.lenient !== undefined || a.asLenient().lenient !== true || JSON.parse(JSON.stringify(a.asLenient())).lenient !== true) throw new Error('x');");
  ok("if (q.face().and(q.withFeatureName('box1')).toString() !== '@kcq[intersection(everything(face), withFeatureName(\"box1\"))]') throw new Error('x');");
  ok("if (q.face(q.withLabel('a')).minus(q.face()).ast.op !== 'subtraction') throw new Error('x');");
 });
 it('refuses what it cannot answer with certainty',async()=>{
  await expect(read(`${q}return s.chamfer(1, { face: q.face(q.closestTo([30, 30, 3])) });`)).rejects.toThrow(/equally near/);
  await expect(read(`${q}return s.fillet(1, q.edge(q.withLabel('nothing')));`)).rejects.toThrow(/matches nothing/);
  await expect(read(`${q}const other = box(1, 2, 3); return s.fillet(1, await selectEdges(other, { parallel: 'Z' }));`)).rejects.toThrow(/selected on another shape/);
  await expect(read(`${q}return s.fillet(1, q.edge(q.nthElement(q.edge(), 2)));`)).rejects.toThrow(/nthElement/);
  // A round face could be the one kernelCAD means by "looking along X".
  await expect(read("return cylinder(10, 5).chamfer(1, { face: { byNormal: 'X' } });")).rejects.toThrow(/curved face/);
 },60_000);
});

describe('holes, cutouts and pads on any solid',()=>{
 const step='box(40, 20, 20).subtract(box(20, 20, 10).translate(20, 0, 10))';
 it.each([
  ['on a face chosen by its height, from its middle',`${step}.hole({ byNormal: 'Z', atZ: 10 }, { u: 2, v: 0, diameter: 4, depth: 'through' })`,12000-40*Math.PI],
  ['up to a face',`${step}.hole('top', { u: 0, v: 0, diameter: 4, upToFace: { atZ: 10, parallelTo: 'XY' } })`,12000-40*Math.PI],
  ['through a wall only, where the axis leaves the material',"box(40, 40, 40).subtract(box(30, 30, 30).translate(5, 5, 5)).hole('left', { u: 0, v: 0, diameter: 4, depth: 'through' })",64000-27000-20*Math.PI],
  ['at a point',`${step}.hole({ byNormal: 'X' }, { at: [40, 10, 5], diameter: 4, depth: 5 })`,12000-20*Math.PI],
  ['a cutout',`${step}.cutout(path().moveTo(-2, -2).lineTo(2, -2).lineTo(2, 2).lineTo(-2, 2).close(), { face: { byNormal: 'Z', atZ: 10 }, depth: 3 })`,12000-48],
  ['a pad',`${step}.pad(path().moveTo(-2, -2).lineTo(2, -2).lineTo(2, 2).lineTo(-2, 2).close(), { face: { byNormal: 'Z', atZ: 10 }, upToFace: { atZ: 20, parallelTo: 'XY' } })`,12000+160],
  ['nothing when it is switched off',`${step}.hole('top', { u: 0, v: 0, diameter: 4, depth: 3, enabled: false })`,12000],
 ])('%s',async(_name,shape,expected)=>{expect(await volume(`return ${shape};`)).toBeCloseTo(expected,5);},60_000);
 it('measures from the middle of the outer boundary, also round a corner and with a hole already there',async()=>{
  const script="return box(40, 20, 10).fillet(8, { parallel: 'Z', atX: 0 }).hole({ byNormal: 'Z' }, { u: 0, v: 0, diameter: 4, depth: 2 }).hole({ byNormal: 'Z', minArea: 100 }, { u: 10, v: 0, diameter: 2, depth: 2 });";
  // The middle of a 40 × 20 plate with two corners of radius 8 rounded, from its moments.
  const area=800-2*64*round;
  const b=await body(await read(script)),rims=b.edges.filter(e=>e.circle&&e.circle.radius<3&&Math.abs(e.circle.center[2]-10)<1e-6);
  const xs=rims.map(e=>e.circle!.center[0]).sort((x,y)=>x-y);
  expect(xs[1]-xs[0]).toBeCloseTo(10,6);
  // First moment of a corner piece (square of 8 less its quarter disc) about the rounded end.
  const piece=8*8*4-(Math.PI*64/4)*(8-4*8/(3*Math.PI));
  expect(xs[0]).toBeCloseTo((800*20-2*piece)/area,6);
 },60_000);
 it('drills a round face at an angle, and stops at the bore',async()=>{
  // Measured in kernelCAD: a collar with a radial set-screw hole.
  expect(await volume("return cylinder(10, 12).hole('top', { u: 0, v: 0, diameter: 10, depth: 'through' }).hole({ ofSurfaceType: 'CYLINDER', minArea: 400 }, { at: { angleDeg: 0, z: 5 }, diameter: 4, depth: 'through' });")).toBeCloseTo(10*Math.PI*(144-25)-radial(12,5,2),1);
 },60_000);
 it('refuses a place that is not certain',async()=>{
  await expect(read(`return ${step}.hole({ byNormal: 'Z' }, { u: 0, v: 0, diameter: 2, depth: 2 });`)).rejects.toThrow(/several faces/);
  await expect(read(`return ${step}.hole({ ofSurfaceType: 'CYLINDER' }, { u: 0, v: 0, diameter: 2, depth: 2 });`)).rejects.toThrow(/matches no face/);
  await expect(read(`return ${step}.hole('top', { u: 0, v: 0, diameter: 2, upToFace: 'left' });`)).rejects.toThrow(/not across it/);
 },60_000);
});
/** Volume of a radial drill of radius r through a tube wall, from its outside to the depth where its axis enters the bore. */
function radial(R:number,bore:number,r:number){let sum=0;const n=400;for(let i=0;i<n;i++)for(let j=0;j<n;j++){const y=-r+2*r*(i+.5)/n,z=-r+2*r*(j+.5)/n;if(y*y+z*z<r*r)sum+=Math.max(0,Math.sqrt(R*R-y*y)-Math.max(bore-.01,Math.sqrt(Math.max(0,bore*bore-y*y))));}return sum*(2*r/n)**2;}

describe('chamfers and shells of kernelCAD scripts',()=>{
 it('two legs, outward and closed shells',async()=>{
  expect(await volume("return box(40, 30, 10).chamfer(2, 'top', { distance2: 5 });")).toBeCloseTo(11326.666666666668,6);
  expect(await volume('return box(30, 30, 20).shell(3, { closed: true });')).toBeCloseTo(18000-24*24*14,6);
  expect(await volume("return box(30, 20, 10).shell(2, { face: 'top', direction: 'outward' });")).toBeCloseTo(34*24*12-6000,6);
  expect((await read('return box(30, 30, 20).shell(3, { closed: true });')).version).toBe(60);
 },60_000);
});

describe('faces an exact feature makes',()=>{
 const rounded="box(40, 30, 20).fillet(5, { parallel: 'Z', atX: 40 })";
 it('have names after the faces they touch, so later features can use them',async()=>{
  // The rounded corners' upper edges lie at faces the first fillet made. Measured in kernelCAD (same script).
  const doc=await read(`return ${rounded}.chamfer(1, { face: 'top' });`);
  expect(doc.version).toBe(60);
  const names=(await body(await read(`return ${rounded};`))).faces.map(f=>f.name!);
  expect(new Set(names).size).toBe(names.length);expect(names.every(isExactFaceName)).toBe(true);
  const made=names.filter(name=>featureFaceSources(name));
  expect(made).toHaveLength(2);expect(featureFaceSources(made[0])!.faces.length).toBeGreaterThan(1);
  expect(describeFaceName(doc,made[0])).toMatch(/,/);
 },60_000);
 it('are drafted together with the faces they run into, as kernelCAD does',async()=>{
  expect(await volume("return box(40, 30, 20).fillet(5, { parallel: 'Z' }).draft(5, { face: 'front' });")).toBeCloseTo(await volume("return box(40, 30, 20).fillet(5, { parallel: 'Z' }).draft(5, { face: ['front', 'back', 'left', 'right'] });"),6);
 },60_000);
 it('keep their names in copies, and report a loss instead of taking another face',async()=>{
  const doc=await read(`return ${rounded}.chamfer(1, { face: 'top' });`),session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),[id]=session.insert(doc)??session.state.document.roots;
  const root=id??session.state.document.roots[0];session.duplicate([root]);
  expect(staleExactFeatures(session.state.document)).toEqual([]);expect(exact.measure(session.state.document).bodies.map(b=>b.volume.toFixed(6))).toHaveLength(2);
  // Without the round the edges at it are gone: the feature says so.
  const changed=structuredClone(doc) as any,fillet=Object.values(changed.nodes).find((n:any)=>n.operation==='fillet') as any,chamfer=Object.values(changed.nodes).find((n:any)=>n.operation==='chamfer') as any;
  chamfer.source=fillet.source;delete changed.nodes[fillet.id];delete chamfer.display;
  expect(()=>exact.measure(validateDocument(changed))).toThrow(/no longer exist/);
  changed.version=59;expect(()=>validateDocument(changed)).toThrow(/version 60|bad exact feature/);
 },60_000);
 it('spell out the faces inside, with ids that follow a copy',()=>{
  const name=exactFeatureFaceName('round','between',['b:f2','p#3/a:gs1.4']);
  expect(name).toBe('round:g(b=f2!p*3|a=gs1.4)');expect(isExactFaceName(name)).toBe(true);
  expect(featureFaceSources(name)).toEqual({kind:'between',faces:['b:f2','p#3/a:gs1.4']});
  expect(mapFaceNameIds(name,id=>({round:'r2',a:'a2',p:'p2'} as Record<string,string>)[id])).toBe('r2:g(b=f2!p2*3|a2=gs1.4)');
  expect(exactFaceNameIds(`q#1/${name}`)).toEqual(['q','round']);
  const twice=exactFeatureFaceName('next','along',[name]);expect(featureFaceSources(twice)).toEqual({kind:'along',faces:[name]});
  expect(mapFaceNameIds(twice,id=>`z-${id}`)).toBe(exactFeatureFaceName('z-next','along',[mapFaceNameIds(name,id=>`z-${id}`)]));
  // Inside, the faces stay in order when their ids change places.
  expect(mapFaceNameIds(name,id=>({b:'z',p:'a'} as Record<string,string>)[id])).toBe(exactFeatureFaceName('round','between',['z:f2','a#3/a:gs1.4']));
  for(const bad of ['round:g()','round:g(a b)','round:gx(a=f1)','round:g(a=f1'])expect(isExactFaceName(bad),bad).toBe(false);
 });
});
