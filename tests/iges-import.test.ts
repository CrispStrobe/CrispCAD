// SPDX-License-Identifier: BSD-3-Clause
// IGES import as exact bodies: the clean-room IGES reader (packages/exact/src/iges/) turns the
// fixtures' solids into STEP for the exact kernel; volumes, areas and boxes are checked against
// analytic values, and the refusals import nothing. WRITE_IGES_FIXTURES=1 rewrites the fixtures
// from tests/iges-fixture-writer.ts. The external sample is documented in docs/IGES-IMPORT.md.
import {execFile} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,EXACT_BODY_DOCUMENT_VERSION,parseDocument,runIgesImport,serializeDocument,setLocale,validateDocument} from '@brickwright/cad-core';
import type {ExactCommandHost} from '@brickwright/cad-core';
import {createExactBackend,EXACT_LIMITS_TABLET,exactKernelIdentity,igesToStep,readIges,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createCodeHost} from '../apps/mcp/host.mjs';
import {igesFixtures,ref,writeIgesFixture} from './iges-fixture-writer.js';

const FIXTURES='tests/fixtures/iges';
let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend();},120_000);
afterAll(()=>setLocale('en'));
const host:ExactCommandHost={run:async request=>runExactRequest(exact,request)};
const tablet:ExactCommandHost={run:async request=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_TABLET})};
const kernels=[exactKernelIdentity];
const fixture=(name:string)=>new Uint8Array(readFileSync(join(FIXTURES,name)));
const rel=(a:number,b:number)=>Math.abs(a-b)/Math.abs(b);

async function imported(name:string,bytes=fixture(name),use=host){
 const session=createCadSession(undefined,{kernels});
 const done=await runIgesImport(session,use,{name,bytes});
 const doc=session.state.document;
 const bodies=doc.roots.map(id=>doc.nodes[id]).map(node=>{
  if(node.kind!=='exact-body')throw new Error(`not an exact body: ${node.kind}`);
  return node;
 });
 return {session,done,bodies};
}
/** Volume and area of each body, checked against analytic values (relative 1e-9 unless given). */
async function expectSolids(name:string,expected:{volume:number;area:number;min?:number[];max?:number[]}[],tolerance=1e-9){
 const {session,done,bodies}=await imported(name);
 expect(bodies.map(b=>b.measures.volume).length,name).toBe(expected.length);
 bodies.forEach((b,i)=>{
  const e=expected[i];
  expect(rel(b.measures.volume,e.volume),`${name} volume ${b.measures.volume}`).toBeLessThan(tolerance);
  expect(rel(b.measures.area,e.area),`${name} area ${b.measures.area}`).toBeLessThan(tolerance);
  if(e.min)b.measures.min.forEach((v,k)=>expect(v).toBeCloseTo(e.min![k],6));
  if(e.max)b.measures.max.forEach((v,k)=>expect(v).toBeCloseTo(e.max![k],6));
  expect(b.origin).toMatchObject({file:name,bytes:fixture(name).byteLength,body:i+1,bodies:expected.length});
 });
 // The exact kernel reads every stored B-rep back as imported.
 const measured=exact.measure(session.state.document).bodies;
 measured.forEach((m,i)=>expect(rel(m.volume,expected[i].volume)).toBeLessThan(tolerance));
 session.dispose();
 return done;
}

describe('fixtures',()=>{
 it('match the fixture writer output for generated fixtures',()=>{
  const all=igesFixtures();
  if(process.env.WRITE_IGES_FIXTURES){mkdirSync(FIXTURES,{recursive:true});for(const [name,f] of Object.entries(all))writeFileSync(join(FIXTURES,name),writeIgesFixture(f));}
  for(const [name,f] of Object.entries(all))expect(readFileSync(join(FIXTURES,name),'utf8'),`${name}: run WRITE_IGES_FIXTURES=1 npx vitest run tests/iges-import.test.ts`).toBe(writeIgesFixture(f));
 });
 it('are fixed 80-column IGES with consistent sections',()=>{
  for(const name of Object.keys(igesFixtures())){
   const text=readFileSync(join(FIXTURES,name),'utf8');
   for(const line of text.split('\n').filter(Boolean)){expect(line).toHaveLength(80);expect('SGDPT').toContain(line[72]);}
   const file=readIges(fixture(name));
   expect(file.entities.length).toBeGreaterThan(0);
   for(const e of file.entities)expect(file.parameters(e).length).toBeGreaterThan(0);
  }
 },60_000);
});

describe('solids against analytic values',()=>{
 const PI=Math.PI;
 it('a box as a manifold solid B-rep (186 with 502/504/508/510/514 on 190 planes)',async()=>{
  const done=await expectSolids('box-brep.igs',[{volume:6000,area:2200,min:[0,0,0],max:[10,20,30]}]);
  expect(done.invocation).toBe('import iges box-brep.igs');
  expect(done.output).toMatch(/^Imported 1 exact bodies from box-brep\.igs/);
  expect(done.output).toMatch(/IGES file from CrispCAD fixture writer: \d+ entities, units mm\./);
  expect(done.output).toMatch(/Closed solids: 1 \(6 faces from entity 186 \(manifold solid B-rep object\)/);
  const {session,bodies}=await imported('box-brep.igs');
  expect(session.state.document.version).toBeGreaterThanOrEqual(EXACT_BODY_DOCUMENT_VERSION);
  expect(session.state.document.nodes[session.state.document.roots[0]]).toMatchObject({name:'BOX',color:'#ff0000'});
  expect(bodies[0].brep.text.startsWith('ISO-10303-21;')).toBe(true);
  session.dispose();
 },120_000);
 it('keeps a solid root when its directory entry equals a conical surface radius',()=>{
  const box=igesFixtures()['box-brep.igs'];
  const solidDe=2*box.entities.findIndex(e=>e.type===186)+1;
  const point=box.entities.length+1;
  const bytes=new TextEncoder().encode(writeIgesFixture({...box,entities:[
   ...box.entities,
   {type:116,params:[0,0,0,0],status:[0,1,0,0]},
   {type:123,params:[0,0,1],status:[0,1,0,0]},
   {type:194,params:[ref(point),ref(point+1),solidDe,3]},
  ]}));
  const {bodies}=igesToStep(bytes,'box-and-cone.igs');
  expect(bodies).toEqual([{name:'BOX',color:'#ff0000',faces:6}]);
 });
 it('imports one plate from a group (402) containing a logically dependent solid (186)',async()=>{
  await expectSolids('sample-plate-with-holes.igs',[{volume:40000-1280*PI,area:10600+64*PI,min:[0,0,0],max:[80,50,10]}]);
 },120_000);
 it('does not report logically grouped 504 edge curves or 141 boundary curves as unused wireframe',()=>{
  const box=igesFixtures()['box-brep.igs'];
  const groupedEdges=new TextEncoder().encode(writeIgesFixture({
   ...box,
   entities:box.entities.map(e=>e.type===110?{...e,status:[0,2,0,0] as [number,number,number,number]}:e),
  }));
  const res1=igesToStep(groupedEdges,'box-grouped-edges.igs');
  expect(res1.bodies).toEqual([{name:'BOX',color:'#ff0000',faces:6}]);
  expect(res1.report.join('\n')).not.toMatch(/wireframe/i);

  // Also test a 143 bounded surface + 141 boundary entity whose 110 curves are logically grouped (subordinate=2).
  // Attach a dummy 143/141 pair on top of box-brep? Better: 6 bounded 143 faces forming a 10x10x10 cube.
  const pts:readonly [number,number,number][]=[[0,0,0],[10,0,0],[10,10,0],[0,10,0],[0,0,10],[10,0,10],[10,10,10],[0,10,10]];
  const quads:readonly [number,number,number,number,number,number,number,number][]=[
   [0,3,2,1,0,0,-1,0],[4,5,6,7,0,0,1,10],[0,1,5,4,0,-1,0,0],
   [2,3,7,6,0,1,0,10],[0,4,7,3,-1,0,0,0],[1,2,6,5,1,0,0,10],
  ];
  const entities:{type:number;form?:number;params:(number|ReturnType<typeof ref>)[];status?:[number,number,number,number]}[]=[];
  const add=(e:{type:number;form?:number;params:(number|ReturnType<typeof ref>)[];status?:[number,number,number,number]})=>{entities.push(e);return entities.length;};
  for(const [a,b,c,d,nx,ny,nz,dist] of quads){
   const plane=add({type:108,form:0,params:[nx,ny,nz,dist,0,0,0,0,0],status:[0,2,0,0]});
   const loop=[[a,b],[b,c],[c,d],[d,a]].map(([u,v])=>add({type:110,params:[...pts[u],...pts[v]],status:[0,2,0,0]}));
   const bnd=add({type:141,params:[0,0,ref(plane),4,...loop.flatMap(crv=>[ref(crv),1,0])],status:[0,2,0,0]});
   add({type:143,params:[0,ref(plane),1,ref(bnd)],status:[0,2,0,0]});
  }
  const res2=igesToStep(new TextEncoder().encode(writeIgesFixture({entities})),'bounded-143-grouped.igs');
  expect(res2.bodies).toHaveLength(1);
  expect(res2.bodies[0].faces).toBe(6);
  expect(res2.report.join('\n')).not.toMatch(/wireframe/i);
 });
 it('orients loops written the wrong way round, and keeps a void shell',async()=>{
  await expectSolids('box-brep-reversed-loops.igs',[{volume:6000,area:2200}]);
  await expectSolids('box-brep-cavity.igs',[{volume:1000-64,area:600+96}]);
 },120_000);
 it('inches and a transformation matrix (124): a 1 × 2 × 3 inch box turned and moved',async()=>{
  const done=await expectSolids('box-inch-transform.igs',[{volume:6*25.4**3,area:22*25.4**2,min:[8*25.4,0,0],max:[10*25.4,25.4,3*25.4]}]);
  expect(done.output).toContain('units inch (× 25.4 to millimetres)');
 },120_000);
 it('subfigure instances (408 of 308), scaled, moved and turned',async()=>{
  await expectSolids('box-subfigures.igs',[{volume:1,area:6,min:[0,0,0],max:[1,1,1]},{volume:8,area:24,min:[-2,5,10],max:[0,7,12]}]);
 },120_000);
 it('a cylinder from a surface of revolution (120) and from a tabulated cylinder (122), capped by bounded planes (108)',async()=>{
  for(const name of ['cylinder-revolution.igs','cylinder-tabulated.igs'])
   await expectSolids(name,[{volume:PI*25*10,area:2*PI*5*10+2*PI*25,min:[-5,-5,0],max:[5,5,10]}]);
 },120_000);
 it('a trimmed rational B-spline patch (144 over 128, bounded by a 142 composite of arcs and lines)',async()=>{
  const done=await expectSolids('half-cylinder-trimmed-bspline.igs',[{volume:PI*25*10/2,area:PI*5*10+100+PI*25,min:[0,-5,0],max:[10,5,5]}]);
  expect(done.output).toMatch(/4 surfaces stitched into a closed shell \(108, 144\)/);
 },120_000);
 it('poles, apexes and closed directions: sphere, cone, torus, a turned spline and a spline prism',async()=>{
  await expectSolids('sphere.igs',[{volume:4/3*PI*125,area:4*PI*25}]);
  await expectSolids('cone.igs',[{volume:PI*25*10/3,area:PI*5*Math.hypot(5,10)+PI*25}]);
  await expectSolids('torus.igs',[{volume:2*PI*PI*10*4,area:4*PI*PI*10*2}]);
  // Profile x(t) = 2 + 4t − 4t², z = 5t: V = 5π∫x² dt = 36π.
  const vase=await imported('vase.igs');
  expect(rel(vase.bodies[0].measures.volume,36*PI)).toBeLessThan(1e-9);
  vase.session.dispose();
  await expectSolids('spline-prism.igs',[{volume:PI*25*10,area:2*PI*5*10+2*PI*25}]);
  // Faces meeting at T-junctions: the edges are split at the neighbours' vertices.
  await expectSolids('t-junction-cube.igs',[{volume:1000,area:600}]);
 },300_000);
});

describe('the report and the refusals',()=>{
 it('lists what it leaves out, by entity type and directory entry',async()=>{
  const {done,bodies,session}=await imported('box-with-extras.igs');
  expect(bodies).toHaveLength(1);
  expect(done.output).toMatch(/Not imported: 1 × entity 212 \(general note\), annotation or structure, not geometry: directory entries \d+\./);
  expect(done.output).toMatch(/Not imported: 1 × entity 110 \(line\), wireframe geometry \(curves and points are not imported\): directory entries \d+\./);
  expect(done.output).toMatch(/Not imported: 1 × entity 406 \(property\), not geometry/);
  expect(done.output).toMatch(/Not imported: 1 × entity 108 \(plane\), hidden \(blanked\)/);
  session.dispose();
 },120_000);
 async function refused(name:string,bytes:Uint8Array,pattern:RegExp,use=host){
  const session=createCadSession(undefined,{kernels}),before=session.state.revision;
  await expect(runIgesImport(session,use,{name,bytes})).rejects.toThrow(pattern);
  expect(session.state.revision).toBe(before);
  expect(session.state.document.roots).toEqual([]);
  session.dispose();
 }
 it('refuses what is not a readable closed IGES solid, importing nothing',async()=>{
  const box=readFileSync(join(FIXTURES,'box-brep.igs'),'utf8'),encode=(s:string)=>new TextEncoder().encode(s);
  await refused('sheet.igs',fixture('sheet.igs'),/1 of the file's 1 surfaces do not close into a solid \(4 open edges; entity 144 \(trimmed surface\)/);
  await refused('wireframe.igs',fixture('wireframe.igs'),/holds no solid and no surfaces that close into one \(it holds 2 × 110\)/);
  // conic-boundary.igs now parses entity 104 (ellipse), failing only because 1 plane does not close a solid.
  await refused('conic-boundary.igs',fixture('conic-boundary.igs'),/1 of the file's 1 surfaces do not close into a solid/);
  // Constant-distance offset curves (130 flag 1) are now supported; variable-distance (flag 2) is refused.
  const offsetCurve=writeIgesFixture({name:'offset-curve.igs',entities:[
   {type:110,params:[0,0,0,10,0,0]},
   {type:130,params:[1,2,0,0,1,0,0,0,0,0,0,1]},
   {type:108,form:1,params:[0,0,1,0,3,0,0,0,1]},
  ]});
  await refused('offset-curve.igs',encode(offsetCurve),/entity 130 \(offset curve\) at directory entry 3: only constant-distance offset curves/);
  await refused('cut.igs',encode(box.slice(0,box.length>>1)),/incomplete: it has no Terminate section/);
  await refused('short.igs',encode(box.split('\n').filter(l=>l[72]!=='P'||Number(l.slice(73))<20).join('\n')),/incomplete: its Terminate section counts \d+ P records but the file has 19/);
  await refused('notes.igs',encode('solid cube\nendsolid cube\n'),/not an IGES file/);
  await refused('packed.igs',encode(box.replace(/^(.{72})S/,'$1C')),/binary or compressed form/);
  await refused('units.igs',encode(writeIgesFixture({...igesFixtures()['box-brep.igs'],units:{flag:12,name:'XX'}})),/units flag 12 is not defined/);
  await refused('empty.igs',new Uint8Array(),/empty/);
  await refused('box.step',fixture('box-brep.igs'),/accepts \.igs and \.iges/);
 },300_000);
 it('refuses a file over the tablet limit before reading it',async()=>{
  const big=new Uint8Array(4*1048576+1).fill(32);
  await refused('big.igs',big,/this device imports IGES files of up to 4 MiB/,tablet);
 });
 it('says so in German',async()=>{
  setLocale('de');
  try{
   await refused('wireframe.igs',fixture('wireframe.igs'),/Die IGES-Datei enthält keinen Volumenkörper/);
   const {done,session}=await imported('box-with-extras.igs');
   expect(done.output).toMatch(/Nicht importiert: 1 × Entität 212 \(allgemeine Notiz\)/);
   session.dispose();
  }finally{setLocale('en');}
 },120_000);
 it('translates to STEP without the kernel, deterministically',()=>{
  const a=igesToStep(fixture('half-cylinder-trimmed-bspline.igs'),'half.igs'),b=igesToStep(fixture('half-cylinder-trimmed-bspline.igs'),'half.igs');
  expect(a.step).toBe(b.step);
  expect(a.step).toMatch(/RATIONAL_B_SPLINE_SURFACE/);
  expect(a.bodies).toEqual([{name:'half',color:null,faces:4}]);
 });
 it('imports conic arcs (104), parametric spline curves (112), parametric spline surfaces (114) and repeated 408 linked instances (P6)',async()=>{
  const enc=(s:string)=>new TextEncoder().encode(s);
  // 1. Conic arc (104, ellipse rx=10, ry=6) extruded by 122 to h=15 and capped by two 108 bounded planes.
  const ellipseIgs=writeIgesFixture({name:'ellipse-cyl.igs',entities:[
   {type:104,form:1,params:[1/100,0,1/36,0,0,-1,0,10,0,10,0]}, // DE 1: bottom ellipse z=0
   {type:104,form:1,params:[1/100,0,1/36,0,0,-1,15,10,0,10,0]}, // DE 3: top ellipse z=15
   {type:122,params:[1,10,0,15]}, // DE 5: tabulated cylinder along +z
   {type:108,form:1,params:[0,0,1,0,1,0,0,0,1]}, // DE 7: bottom cap z=0
   {type:108,form:1,params:[0,0,1,15,3,0,0,0,1]}, // DE 9: top cap z=15
  ]});
  const s1=createCadSession(undefined,{kernels});
  await runIgesImport(s1,host,{name:'ellipse-cyl.igs',bytes:enc(ellipseIgs)});
  const n1=s1.state.document.nodes[s1.state.document.roots[0]];
  expect(n1.kind).toBe('exact-body');
  expect(n1.kind==='exact-body'?n1.measures.volume:0).toBeCloseTo(Math.PI*10*6*15,1);
  s1.dispose();

  // 2. Parametric spline curve (112, cubic arch x=10s, y=4s-4s^2, z=0) + closing line, extruded h=8.
  const splineCurveIgs=writeIgesFixture({name:'spline112.igs',entities:[
   {type:112,params:[3,2,3,1,0,1, 0,10,0,0, 0,4,-4,0, 0,0,0,0]}, // DE 1: bottom arch z=0
   {type:110,params:[10,0,0,0,0,0]}, // DE 3: bottom line z=0
   {type:102,params:[2,1,3]}, // DE 5: bottom loop
   {type:112,params:[3,2,3,1,0,1, 0,10,0,0, 0,4,-4,0, 8,0,0,0]}, // DE 7: top arch z=8
   {type:110,params:[10,0,8,0,0,8]}, // DE 9: top line z=8
   {type:102,params:[2,7,9]}, // DE 11: top loop
   {type:122,params:[1,0,0,8]}, // DE 13: curved side
   {type:122,params:[3,10,0,8]}, // DE 15: flat side
   {type:108,form:1,params:[0,0,1,0,5,0,0,0,1]}, // DE 17: bottom cap
   {type:108,form:1,params:[0,0,1,8,11,0,0,0,1]}, // DE 19: top cap
  ]});
  const s2=createCadSession(undefined,{kernels});
  await runIgesImport(s2,host,{name:'spline112.igs',bytes:enc(splineCurveIgs)});
  const n2=s2.state.document.nodes[s2.state.document.roots[0]];
  expect(n2.kind).toBe('exact-body');
  expect(n2.kind==='exact-body'?n2.measures.volume:0).toBeCloseTo(160/3,1);
  s2.dispose();

  // 3. Parametric spline surface (114, 1x1 bicubic patch z=6 over [0,10]x[0,10]) stitched with 5 planar faces.
  const pad48=new Array(48).fill(0);
  const patch0=[
   0,10,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0, // X(u,v) = 10*u
   0,0,0,0, 10,0,0,0, 0,0,0,0, 0,0,0,0, // Y(u,v) = 10*v
   6,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  // Z(u,v) = 6
  ];
  const rectLoop=(pts:[number,number,number][])=>({type:106,form:63,params:[2,pts.length,...pts.flat()]});
  const splineSurfIgs=writeIgesFixture({name:'spline114.igs',entities:[
   {type:114,params:[3,0,1,1, 0,1, 0,1, ...patch0,...pad48,...pad48,...pad48]}, // DE 1: top face z=6
   rectLoop([[0,0,0],[10,0,0],[10,10,0],[0,10,0]]), // DE 3
   {type:108,form:1,params:[0,0,1,0,3,0,0,0,1]}, // DE 5: bottom z=0
   rectLoop([[0,0,0],[10,0,0],[10,0,6],[0,0,6]]), // DE 7
   {type:108,form:1,params:[0,1,0,0,7,0,0,0,1]}, // DE 9: y=0
   rectLoop([[10,0,0],[10,10,0],[10,10,6],[10,0,6]]), // DE 11
   {type:108,form:1,params:[1,0,0,10,11,0,0,0,1]}, // DE 13: x=10
   rectLoop([[10,10,0],[0,10,0],[0,10,6],[10,10,6]]), // DE 15
   {type:108,form:1,params:[0,1,0,10,15,0,0,0,1]}, // DE 17: y=10
   rectLoop([[0,10,0],[0,0,0],[0,0,6],[0,10,6]]), // DE 19
   {type:108,form:1,params:[1,0,0,0,19,0,0,0,1]}, // DE 21: x=0
  ]});
  const s3=createCadSession(undefined,{kernels});
  await runIgesImport(s3,host,{name:'spline114.igs',bytes:enc(splineSurfIgs)});
  const n3=s3.state.document.nodes[s3.state.document.roots[0]];
  expect(n3.kind).toBe('exact-body');
  expect(n3.kind==='exact-body'?n3.measures.volume:0).toBeCloseTo(600,1);
  s3.dispose();

  // 4. Repeated rigid 408 subfigure instances of a 308 box become linked `instance` nodes.
  const boxDef=igesFixtures()['box-brep.igs'];
  const solidDe=boxDef.entities.length*2-1;
  const repeated408=writeIgesFixture({name:'repeated-408.igs',entities:[
   ...boxDef.entities,
   {type:308,params:[0,'BOX',1,solidDe]}, // subfigure definition
   {type:408,params:[solidDe+2,0,0,0,1]}, // instance 1 at origin
   {type:408,params:[solidDe+2,50,0,0,1]}, // instance 2 shifted +50 X
  ]});
  const s4=createCadSession(undefined,{kernels});
  await runIgesImport(s4,host,{name:'repeated-408.igs',bytes:enc(repeated408)});
  const roots=s4.state.document.roots.map(id=>s4.state.document.nodes[id]);
  expect(roots).toHaveLength(2);
  expect(roots[0].kind).toBe('exact-body');
  expect(roots[1].kind).toBe('instance');
  expect(roots[1].kind==='instance'?roots[1].transform.position:[0,0,0]).toEqual([50,0,0]);
  s4.dispose();
 },120_000);
 it('imports ruled surfaces (118) with incompatible curves, composite 120/122 profiles, and analytic 190/192 parameter-space-only 142 trims (P60)',async()=>{
  const enc=(s:string)=>new TextEncoder().encode(s);
  const mk=()=>({entities:[] as {type:number;form?:number;params:(number|ReturnType<typeof ref>)[];status?:[number,number,number,number]}[]});
  const push=(m:ReturnType<typeof mk>,e:{type:number;form?:number;params:(number|ReturnType<typeof ref>)[];status?:[number,number,number,number]})=>{m.entities.push(e);return m.entities.length;};

  // 1a. Ruled 118 between incompatible B-splines (deg-2 1-span parabola at z=0 ruled to deg-3 2-span same parabola at z=8).
  const r1=mk();
  const b0=push(r1,{type:126,params:[2,2,0,0,1,0, 0,0,0,1,1,1, 1,1,1, 0,0,0, 5,2,0, 10,0,0, 0,1, 0,0,1]});
  const b8=push(r1,{type:126,params:[6,3,0,0,1,0, 0,0,0,0,0.5,0.5,0.5,1,1,1,1, 1,1,1,1,1,1,1, 0,0,8, 5/3,2/3,8, 10/3,1,8, 5,1,8, 20/3,1,8, 25/3,2/3,8, 10,0,8, 0,1, 0,0,1]});
  push(r1,{type:118,params:[ref(b0),ref(b8),0,1]});
  const back0=push(r1,{type:110,params:[10,0,0,0,0,0]});
  const back8=push(r1,{type:110,params:[10,0,8,0,0,8]});
  const backR=push(r1,{type:110,params:[10,0,0,10,0,8]});
  const backL=push(r1,{type:110,params:[0,0,8,0,0,0]});
  const backLoop=push(r1,{type:102,params:[4,ref(back0),ref(backL),ref(back8),ref(backR)]});
  push(r1,{type:108,form:1,params:[0,1,0,0,ref(backLoop),0,0,0,0]});
  const cap0Loop=push(r1,{type:102,params:[2,ref(b0),ref(back0)]});
  push(r1,{type:108,form:1,params:[0,0,1,0,ref(cap0Loop),0,0,0,0]});
  const cap8Loop=push(r1,{type:102,params:[2,ref(b8),ref(back8)]});
  push(r1,{type:108,form:1,params:[0,0,1,8,ref(cap8Loop),0,0,0,0]});
  const s1=createCadSession(undefined,{kernels});
  await runIgesImport(s1,host,{name:'ruled-incompat.igs',bytes:enc(writeIgesFixture(r1))});
  const n1=s1.state.document.nodes[s1.state.document.roots[0]];
  expect(n1.kind).toBe('exact-body');
  expect(rel(n1.kind==='exact-body'?n1.measures.volume:0,160/3)).toBeLessThan(1e-7);
  s1.dispose();

  // 1b. Ruled 118 from a 100 quarter-circle arc (z=0) to a 110 straight hypotenuse (z=10): square-to-round transition.
  const r2=mk();
  const arc0=push(r2,{type:100,params:[0, 0,0, 5,0, 0,5]});
  const hyp=push(r2,{type:110,params:[5,0,10, 0,5,10]});
  push(r2,{type:118,params:[ref(arc0),ref(hyp),0,1]});
  const bx=push(r2,{type:110,params:[0,0,0, 5,0,0]});
  const by=push(r2,{type:110,params:[0,5,0, 0,0,0]});
  const botLoop=push(r2,{type:102,params:[3,ref(bx),ref(arc0),ref(by)]});
  push(r2,{type:108,form:1,params:[0,0,1,0,ref(botLoop),0,0,0,0]});
  const tx=push(r2,{type:110,params:[0,0,10, 5,0,10]});
  const ty=push(r2,{type:110,params:[0,5,10, 0,0,10]});
  const topLoop=push(r2,{type:102,params:[3,ref(tx),ref(hyp),ref(ty)]});
  push(r2,{type:108,form:1,params:[0,0,1,10,ref(topLoop),0,0,0,0]});
  const v0=push(r2,{type:110,params:[0,0,0, 0,0,10]});
  const vx=push(r2,{type:110,params:[5,0,0, 5,0,10]});
  const vy=push(r2,{type:110,params:[0,5,0, 0,5,10]});
  const sideX=push(r2,{type:102,params:[4,ref(bx),ref(vx),ref(tx),ref(v0)]});
  push(r2,{type:108,form:1,params:[0,1,0,0,ref(sideX),0,0,0,0]});
  const sideY=push(r2,{type:102,params:[4,ref(by),ref(v0),ref(ty),ref(vy)]});
  push(r2,{type:108,form:1,params:[1,0,0,0,ref(sideY),0,0,0,0]});
  const s2=createCadSession(undefined,{kernels});
  await runIgesImport(s2,host,{name:'ruled-arc-line.igs',bytes:enc(writeIgesFixture(r2))});
  const n2=s2.state.document.nodes[s2.state.document.roots[0]];
  expect(n2.kind).toBe('exact-body');
  // Volume lies strictly between triangular prism (125) and quarter-cylinder (196.35).
  expect(n2.kind==='exact-body'?n2.measures.volume:0).toBeCloseTo(159.9208,3);
  s2.dispose();

  // 2a. Composite 102 generatrix in a single 120 surface of revolution (stepped shaft).
  const rev=mk();
  const axis=push(rev,{type:110,params:[0,0,0,0,0,1]});
  const rSegs=[[[0,0,0],[8,0,0]],[[8,0,0],[8,0,4]],[[8,0,4],[5,0,4]],[[5,0,4],[5,0,10]],[[5,0,10],[0,0,10]]].map(([a,b])=>push(rev,{type:110,params:[...a,...b]}));
  const rComp=push(rev,{type:102,params:[rSegs.length,...rSegs.map(ref)]});
  push(rev,{type:120,params:[ref(axis),ref(rComp),0,2*Math.PI]});
  const s3=createCadSession(undefined,{kernels});
  await runIgesImport(s3,host,{name:'shaft-composite-120.igs',bytes:enc(writeIgesFixture(rev))});
  const n3=s3.state.document.nodes[s3.state.document.roots[0]];
  expect(n3.kind).toBe('exact-body');
  expect(rel(n3.kind==='exact-body'?n3.measures.volume:0,406*Math.PI)).toBeLessThan(1e-8);
  expect(rel(n3.kind==='exact-body'?n3.measures.area:0,252*Math.PI)).toBeLessThan(1e-8);
  s3.dispose();

  // 2b. Composite 102 directrix (slot: 2 lines + 2 semicircles) in a single 122 tabulated cylinder + 108 caps.
  const tab=mk();
  const slotLoop=(z:number)=>{
   const e1=push(tab,{type:110,params:[-6,-3,z,6,-3,z]});
   const e2=push(tab,{type:100,params:[z, 6,0, 6,-3, 6,3]});
   const e3=push(tab,{type:110,params:[6,3,z,-6,3,z]});
   const e4=push(tab,{type:100,params:[z, -6,0, -6,3, -6,-3]});
   return push(tab,{type:102,params:[4,ref(e1),ref(e2),ref(e3),ref(e4)]});
  };
  const slot0=slotLoop(0),slot5=slotLoop(5);
  push(tab,{type:122,params:[ref(slot0),-6,-3,5]});
  push(tab,{type:108,form:1,params:[0,0,1,0,ref(slot0),0,0,0,0]});
  push(tab,{type:108,form:1,params:[0,0,1,5,ref(slot5),0,0,0,0]});
  const s4=createCadSession(undefined,{kernels});
  await runIgesImport(s4,host,{name:'slot-composite-122.igs',bytes:enc(writeIgesFixture(tab))});
  const n4=s4.state.document.nodes[s4.state.document.roots[0]];
  expect(n4.kind).toBe('exact-body');
  expect(rel(n4.kind==='exact-body'?n4.measures.volume:0,5*(72+9*Math.PI))).toBeLessThan(1e-8);
  expect(rel(n4.kind==='exact-body'?n4.measures.area:0,2*(72+9*Math.PI)+5*(24+6*Math.PI))).toBeLessThan(1e-8);
  s4.dispose();

  // 3. Parameter-space-only 142 trims (CPTR=0, BPTR!=0) on 190 planes and 192 cylinder (in inches).
  const ps=mk();
  const p0=push(ps,{type:116,params:[0,0,0,0],status:[0,1,0,0]});
  const pTop=push(ps,{type:116,params:[0,0,10,0],status:[0,1,0,0]});
  const dZ=push(ps,{type:123,params:[0,0,1],status:[0,1,0,0]});
  const dNZ=push(ps,{type:123,params:[0,0,-1],status:[0,1,0,0]});
  const dX=push(ps,{type:123,params:[1,0,0],status:[0,1,0,0]});
  const cylS=push(ps,{type:192,form:1,params:[ref(p0),ref(dZ),5,ref(dX)],status:[0,1,0,0]});
  const uv1=push(ps,{type:110,params:[0,0,0, 2*Math.PI,0,0],status:[0,1,5,0]});
  const uv2=push(ps,{type:110,params:[2*Math.PI,0,0, 2*Math.PI,10,0],status:[0,1,5,0]});
  const uv3=push(ps,{type:110,params:[2*Math.PI,10,0, 0,10,0],status:[0,1,5,0]});
  const uv4=push(ps,{type:110,params:[0,10,0, 0,0,0],status:[0,1,5,0]});
  const uvRect=push(ps,{type:102,params:[4,ref(uv1),ref(uv2),ref(uv3),ref(uv4)],status:[0,1,5,0]});
  const cylTrim=push(ps,{type:142,params:[0,ref(cylS),ref(uvRect),0,1],status:[0,1,0,0]});
  push(ps,{type:144,params:[ref(cylS),1,0,ref(cylTrim)]});
  for(const [pt,norm] of [[p0,dNZ],[pTop,dZ]] as const){
   const pl=push(ps,{type:190,form:1,params:[ref(pt),ref(norm),ref(dX)],status:[0,1,0,0]});
   const uvCirc=push(ps,{type:100,params:[0, 0,0, 5,0, 5,0],status:[0,1,5,0]});
   const plTrim=push(ps,{type:142,params:[0,ref(pl),ref(uvCirc),0,1],status:[0,1,0,0]});
   push(ps,{type:144,params:[ref(pl),1,0,ref(plTrim)]});
  }
  const s5=createCadSession(undefined,{kernels});
  await runIgesImport(s5,host,{name:'analytic-pspace-142.igs',bytes:enc(writeIgesFixture({units:{flag:1,name:'IN'},entities:ps.entities}))});
  const n5=s5.state.document.nodes[s5.state.document.roots[0]];
  expect(n5.kind).toBe('exact-body');
  const R=5*25.4,H=10*25.4;
  expect(rel(n5.kind==='exact-body'?n5.measures.volume:0,Math.PI*R*R*H)).toBeLessThan(1e-8);
  expect(rel(n5.kind==='exact-body'?n5.measures.area:0,2*Math.PI*R*H+2*Math.PI*R*R)).toBeLessThan(1e-8);
  s5.dispose();
 },120_000);
 it('imports rectangular/circular array instances (412/414), solid instances (430), and analytic offset surfaces (140) (P61)',async()=>{
  const enc=(s:string)=>new TextEncoder().encode(s);
  const boxDef=igesFixtures()['box-brep.igs'];
  const solidIdx=boxDef.entities.length;

  // 1. 412 rectangular array (3x2 grid, DON'T list excluding position 5 -> 5 copies: 1 exact-body + 4 linked instances).
  const rect412=writeIgesFixture({entities:[
   ...boxDef.entities,
   {type:308,params:[0,'GRIDBOX',1,ref(solidIdx)]},
   {type:412,params:[ref(solidIdx+1), 1, 0,0,0, 3,2, 20,30, 0, 2,1,5]},
  ]});
  const s1=createCadSession(undefined,{kernels});
  await runIgesImport(s1,host,{name:'grid-412.igs',bytes:enc(rect412)});
  const r1=s1.state.document.roots.map(id=>s1.state.document.nodes[id]);
  expect(r1).toHaveLength(5);
  expect(r1[0].kind).toBe('exact-body');
  expect(r1.slice(1).every(n=>n.kind==='instance')).toBe(true);
  const pos1=r1.slice(1).map(n=>n.kind==='instance'?n.transform.position:[0,0,0]);
  expect(pos1).toEqual([[20,0,0],[40,0,0],[0,30,0],[40,30,0]]);
  s1.dispose();

  // 2. 414 circular array (6 positions on radius 40, DO list [1, 3, 5] -> 3 copies at 0°, 120°, 240°).
  const circ414=writeIgesFixture({entities:[
   ...boxDef.entities,
   {type:308,params:[0,'RINGBOX',1,ref(solidIdx)]},
   {type:414,params:[ref(solidIdx+1), 6, 0,0,0, 40, 0, Math.PI/3, 1,3, 1,3,5]},
  ]});
  const s2=createCadSession(undefined,{kernels});
  await runIgesImport(s2,host,{name:'ring-414.igs',bytes:enc(circ414)});
  const r2=s2.state.document.roots.map(id=>s2.state.document.nodes[id]);
  expect(r2).toHaveLength(3);
  expect(r2[0].kind).toBe('exact-body');
  expect(r2[1].kind).toBe('instance');
  expect(r2[2].kind).toBe('instance');
  // Instance 1 is shifted from pos 1 (40,0,0) to pos 3 (-20, 40*sin(120°), 0) -> relative (-60, 20*sqrt(3), 0).
  const p21=r2[1].kind==='instance'?r2[1].transform.position:[0,0,0];
  expect(p21[0]).toBeCloseTo(-60,5);
  expect(p21[1]).toBeCloseTo(20*Math.sqrt(3),5);
  s2.dispose();

  // 3. 430 solid instances placing one 186 solid at two 124 transforms -> 1 exact-body + 1 linked instance.
  const inst430=writeIgesFixture({entities:[
   ...boxDef.entities,
   {type:124,params:[1,0,0,0, 0,1,0,0, 0,0,1,0],status:[0,1,0,0]},
   {type:124,params:[1,0,0,0, 0,1,0,50, 0,0,1,10],status:[0,1,0,0]},
   {type:430,params:[ref(solidIdx)],transform:solidIdx+1},
   {type:430,params:[ref(solidIdx)],transform:solidIdx+2},
  ]});
  const s3=createCadSession(undefined,{kernels});
  await runIgesImport(s3,host,{name:'solid-430.igs',bytes:enc(inst430)});
  const r3=s3.state.document.roots.map(id=>s3.state.document.nodes[id]);
  expect(r3).toHaveLength(2);
  expect(r3[0].kind).toBe('exact-body');
  expect(r3[1].kind).toBe('instance');
  expect(r3[1].kind==='instance'?r3[1].transform.position:[0,0,0]).toEqual([0,50,10]);
  s3.dispose();

  // 4. 140 offset surfaces on analytic 192 cylinder (r=5 offset +2 -> r=7) and 190 plane (z=0 offset +10 -> z=10).
  const off={entities:[] as {type:number;form?:number;params:(number|ReturnType<typeof ref>)[];status?:[number,number,number,number]}[]};
  const push=(e:{type:number;form?:number;params:(number|ReturnType<typeof ref>)[];status?:[number,number,number,number]})=>{off.entities.push(e);return off.entities.length;};
  const p0=push({type:116,params:[0,0,0,0],status:[0,1,0,0]});
  const dZ=push({type:123,params:[0,0,1],status:[0,1,0,0]});
  const dX=push({type:123,params:[1,0,0],status:[0,1,0,0]});
  const baseCyl=push({type:192,form:1,params:[ref(p0),ref(dZ),5,ref(dX)],status:[0,1,0,0]});
  const offCyl=push({type:140,params:[1,0,0, 2, ref(baseCyl)],status:[0,1,0,0]});
  const basePl=push({type:190,form:1,params:[ref(p0),ref(dZ),ref(dX)],status:[0,1,0,0]});
  const offTopPl=push({type:140,params:[0,0,1, 10, ref(basePl)],status:[0,1,0,0]});
  // Model-space boundaries on r=7 cylinder [z=0..10] and r=7 top/bottom disks.
  const c0=push({type:100,params:[0, 0,0, 7,0, 7,0],status:[0,1,0,0]});
  const c10=push({type:100,params:[10, 0,0, 7,0, 7,0],status:[0,1,0,0]});
  const seamUp=push({type:110,params:[7,0,0, 7,0,10],status:[0,1,0,0]});
  const seamDn=push({type:110,params:[7,0,10, 7,0,0],status:[0,1,0,0]});
  const c10Rev=push({type:100,params:[10, 0,0, 7,0, 7,0],status:[0,1,0,0]});
  // Trim the offset cylinder with a 143/141 loop (bottom circle, seam up, top circle reversed, seam down).
  const bndCyl=push({type:141,params:[0,0,ref(offCyl),4, ref(c0),1,0, ref(seamUp),1,0, ref(c10Rev),2,0, ref(seamDn),1,0],status:[0,1,0,0]});
  push({type:143,params:[0,ref(offCyl),1,ref(bndCyl)]});
  const bndTop=push({type:141,params:[0,0,ref(offTopPl),1, ref(c10),1,0],status:[0,1,0,0]});
  push({type:143,params:[0,ref(offTopPl),1,ref(bndTop)]});
  const bndBot=push({type:141,params:[0,0,ref(basePl),1, ref(c0),2,0],status:[0,1,0,0]});
  push({type:143,params:[0,ref(basePl),1,ref(bndBot)]});
  const s4=createCadSession(undefined,{kernels});
  await runIgesImport(s4,host,{name:'offset-140.igs',bytes:enc(writeIgesFixture(off))});
  const n4=s4.state.document.nodes[s4.state.document.roots[0]];
  expect(n4.kind).toBe('exact-body');
  expect(rel(n4.kind==='exact-body'?n4.measures.volume:0,Math.PI*49*10)).toBeLessThan(1e-8);
  expect(rel(n4.kind==='exact-body'?n4.measures.area:0,2*Math.PI*7*10+2*Math.PI*49)).toBeLessThan(1e-8);
  s4.dispose();
 },120_000);
 it('imports CSG primitive solids (150–164) and solid assemblies (184) (P62)',async()=>{
  const enc=(s:string)=>new TextEncoder().encode(s);
  const importOne=async(name:string,entities:{type:number;form?:number;params:(number|string|ReturnType<typeof ref>)[];status?:[number,number,number,number];transform?:number}[])=>{
   const s=createCadSession(undefined,{kernels});
   await runIgesImport(s,host,{name,bytes:enc(writeIgesFixture({entities}))});
   const roots=s.state.document.roots.map(id=>s.state.document.nodes[id]);
   s.dispose();
   return roots;
  };
  const expectSolid=(roots:Awaited<ReturnType<typeof importOne>>,vol:number,area:number)=>{
   expect(roots).toHaveLength(1);
   const n=roots[0];
   expect(n.kind).toBe('exact-body');
   expect(rel(n.kind==='exact-body'?n.measures.volume:0,vol)).toBeLessThan(1e-8);
   expect(rel(n.kind==='exact-body'?n.measures.area:0,area)).toBeLessThan(1e-8);
  };

  // 150 Block: 10 x 20 x 30 at (5,-3,2) with X=(0,1,0), Z=(0,0,1)
  expectSolid(await importOne('block-150.igs',[{type:150,params:[10,20,30, 5,-3,2, 0,1,0, 0,0,1]}]),6000,2200);

  // 152 Right Angular Wedge: triangular (LTX=0) and trapezoidal (LTX=4)
  expectSolid(await importOne('wedge-tri-152.igs',[{type:152,params:[10,8,6,0]}]),240,80+48+8*Math.hypot(10,6)+60);
  expectSolid(await importOne('wedge-trap-152.igs',[{type:152,params:[10,8,6,4]}]),336,80+32+48+8*Math.hypot(6,6)+84);

  // 154 Right Circular Cylinder: H=12, R=5 along X axis
  expectSolid(await importOne('cyl-154.igs',[{type:154,params:[12,5, 0,0,0, 1,0,0]}]),300*Math.PI,170*Math.PI);

  // 156 Right Circular Cone Frustum: frustum (R1=6, R2=2) and pointed cone (R2=0)
  expectSolid(await importOne('frustum-156.igs',[{type:156,params:[9,6,2]}]),156*Math.PI,40*Math.PI+8*Math.PI*Math.hypot(9,4));
  expectSolid(await importOne('cone-156.igs',[{type:156,params:[9,6,0]}]),108*Math.PI,36*Math.PI+6*Math.PI*Math.hypot(9,6));

  // 158 Sphere: R=5 at (1,2,3)
  expectSolid(await importOne('sphere-158.igs',[{type:158,params:[5, 1,2,3]}]),(4/3)*Math.PI*125,100*Math.PI);

  // 160 Torus: R1=10, R2=3 along Y axis
  expectSolid(await importOne('torus-160.igs',[{type:160,params:[10,3, 0,0,0, 0,1,0]}]),180*Math.PI*Math.PI,120*Math.PI*Math.PI);

  // 162 Solid of Revolution: full axis-touching rectangle -> cylinder R=5, H=8
  expectSolid(await importOne('rev-full-162.igs',[
   {type:110,params:[0,0,0, 5,0,0],status:[0,1,0,0]},
   {type:110,params:[5,0,0, 5,0,8],status:[0,1,0,0]},
   {type:110,params:[5,0,8, 0,0,8],status:[0,1,0,0]},
   {type:110,params:[0,0,8, 0,0,0],status:[0,1,0,0]},
   {type:102,params:[4,ref(1),ref(2),ref(3),ref(4)],status:[0,1,0,0]},
   {type:162,params:[ref(5),1, 0,0,0, 0,0,1]},
  ]),200*Math.PI,130*Math.PI);

  // 162 Solid of Revolution: half revolution (F=0.5) of off-axis rectangle [4..8] x [0..6]
  expectSolid(await importOne('rev-half-162.igs',[
   {type:110,params:[4,0,0, 8,0,0],status:[0,1,0,0]},
   {type:110,params:[8,0,0, 8,0,6],status:[0,1,0,0]},
   {type:110,params:[8,0,6, 4,0,6],status:[0,1,0,0]},
   {type:110,params:[4,0,6, 4,0,0],status:[0,1,0,0]},
   {type:102,params:[4,ref(1),ref(2),ref(3),ref(4)],status:[0,1,0,0]},
   {type:162,params:[ref(5),0.5, 0,0,0, 0,0,1]},
  ]),144*Math.PI,120*Math.PI+48);

  // 164 Solid of Linear Extrusion: 6-8-10 right triangle extruded L=7 along Z
  expectSolid(await importOne('ext-164.igs',[
   {type:110,params:[0,0,0, 6,0,0],status:[0,1,0,0]},
   {type:110,params:[6,0,0, 0,8,0],status:[0,1,0,0]},
   {type:110,params:[0,8,0, 0,0,0],status:[0,1,0,0]},
   {type:102,params:[3,ref(1),ref(2),ref(3)],status:[0,1,0,0]},
   {type:164,params:[ref(4),7, 0,0,1]},
  ]),168,216);

  // 184 Solid Assembly: two placed instances of a 150 block + one 154 cylinder -> linked instance dedup
  const asm=await importOne('asm-184.igs',[
   {type:150,params:[10,10,10],status:[0,1,0,0]},
   {type:154,params:[12,4],status:[0,1,0,0]},
   {type:124,params:[1,0,0,0, 0,1,0,0, 0,0,1,0],status:[0,1,0,0]},
   {type:124,params:[1,0,0,25, 0,1,0,0, 0,0,1,5],status:[0,1,0,0]},
   {type:184,params:[3, ref(1),ref(1),ref(2), ref(3),ref(4),0]},
  ]);
  expect(asm).toHaveLength(3);
  expect(asm[0].kind).toBe('exact-body');
  expect(rel(asm[0].kind==='exact-body'?asm[0].measures.volume:0,1000)).toBeLessThan(1e-8);
  expect(asm[1].kind).toBe('instance');
  expect(asm[1].kind==='instance'?asm[1].transform.position:[0,0,0]).toEqual([25,0,5]);
  expect(asm[2].kind).toBe('exact-body');
  expect(rel(asm[2].kind==='exact-body'?asm[2].measures.volume:0,192*Math.PI)).toBeLessThan(1e-8);
 },120_000);
 it('imports ellipsoids (168), offset curves (130), and CSG boolean trees (180) (P63)',async()=>{
  const enc=(s:string)=>new TextEncoder().encode(s);
  const nref=(n:number)=>-(2*n-1);
  const importOne=async(name:string,entities:{type:number;form?:number;params:(number|string|ReturnType<typeof ref>)[];status?:[number,number,number,number];transform?:number}[])=>{
   const s=createCadSession(undefined,{kernels});
   await runIgesImport(s,host,{name,bytes:enc(writeIgesFixture({entities}))});
   const roots=s.state.document.roots.map(id=>s.state.document.nodes[id]);
   s.dispose();
   return roots;
  };
  const expectVol=(roots:Awaited<ReturnType<typeof importOne>>,vol:number,area?:number)=>{
   expect(roots).toHaveLength(1);
   const n=roots[0];
   expect(n.kind).toBe('exact-body');
   expect(rel(n.kind==='exact-body'?n.measures.volume:0,vol)).toBeLessThan(1e-8);
   if(area!==undefined)expect(rel(n.kind==='exact-body'?n.measures.area:0,area)).toBeLessThan(1e-8);
   return n;
  };

  // 1. 168 Ellipsoid: semi-axes (10, 6, 4) at (2,-1,3) rotated X=(0,1,0), Z=(0,0,1)
  const ell=expectVol(await importOne('ellipsoid-168.igs',[{type:168,params:[10,6,4, 2,-1,3, 0,1,0, 0,0,1]}]),(4/3)*Math.PI*240);
  if(ell.kind==='exact-body'){
   expect(ell.measures.min[0]).toBeCloseTo(-4,5);expect(ell.measures.max[0]).toBeCloseTo(8,5);
   expect(ell.measures.min[1]).toBeCloseTo(-11,5);expect(ell.measures.max[1]).toBeCloseTo(9,5);
   expect(ell.measures.min[2]).toBeCloseTo(-1,5);expect(ell.measures.max[2]).toBeCloseTo(7,5);
  }
  // 168 with non-uniform 124 scaling (5, 3, 2) of unit ellipsoid -> volume 40*pi
  expectVol(await importOne('ellipsoid-scaled-168.igs',[
   {type:124,params:[5,0,0,0, 0,3,0,0, 0,0,2,0],status:[0,1,0,0]},
   {type:168,params:[1,1,1],transform:1},
  ]),(4/3)*Math.PI*30);

  // 2. 130 Offset Curve: circle R=6 offset outward (-2 -> R=8) and inward (+2 -> R=4), extruded L=10
  expectVol(await importOne('offset-circ-out-130.igs',[
   {type:100,params:[0, 0,0, 6,0, 6,0],status:[0,1,0,0]},
   {type:130,params:[ref(1),1,0,0,0, -2,0,0,0, 0,0,1],status:[0,1,0,0]},
   {type:164,params:[ref(2),10, 0,0,1]},
  ]),640*Math.PI,288*Math.PI);
  expectVol(await importOne('offset-circ-in-130.igs',[
   {type:100,params:[0, 0,0, 6,0, 6,0],status:[0,1,0,0]},
   {type:130,params:[ref(1),1,0,0,0, 2,0,0,0, 0,0,1],status:[0,1,0,0]},
   {type:164,params:[ref(2),10, 0,0,1]},
  ]),160*Math.PI,112*Math.PI);
  // 130 mitered polygon offset: CCW 10x6 rectangle offset outward by -2 -> 14x10 extruded L=5
  expectVol(await importOne('offset-rect-130.igs',[
   {type:106,form:63,params:[1,4,0, 0,0, 10,0, 10,6, 0,6],status:[0,1,0,0]},
   {type:130,params:[ref(1),1,0,0,0, -2,0,0,0, 0,0,1],status:[0,1,0,0]},
   {type:164,params:[ref(2),5, 0,0,1]},
  ]),700,520);
  // 130 with TT1/TT2 trimming: line (0,0)->(20,0) offset +5 in Y and trimmed [0.25, 0.75] -> (5,5)->(15,5)
  // closed into a 10x5 rectangle and extruded L=4 -> V=200
  expectVol(await importOne('offset-trim-130.igs',[
   {type:110,params:[0,0,0, 20,0,0],status:[0,1,0,0]},
   {type:130,params:[ref(1),1,0,0,0, 5,0,0,0, 0,0,1, 0.25,0.75],status:[0,1,0,0]},
   {type:110,params:[15,5,0, 15,0,0],status:[0,1,0,0]},
   {type:110,params:[15,0,0, 5,0,0],status:[0,1,0,0]},
   {type:110,params:[5,0,0, 5,5,0],status:[0,1,0,0]},
   {type:102,params:[4,ref(2),ref(3),ref(4),ref(5)],status:[0,1,0,0]},
   {type:164,params:[ref(6),4, 0,0,1]},
  ]),200,220);
  // 130 flag 2 refused cleanly
  const badOff=createCadSession(undefined,{kernels});
  await expect(runIgesImport(badOff,host,{name:'offset-flag2.igs',bytes:enc(writeIgesFixture({entities:[
   {type:100,params:[0, 0,0, 6,0, 6,0],status:[0,1,0,0]},
   {type:130,params:[ref(1),2,0,0,1, 1,0,2,1, 0,0,1],status:[0,1,0,0]},
   {type:164,params:[ref(2),5, 0,0,1]},
  ]}))})).rejects.toThrow(/constant-distance offset curves/);
  badOff.dispose();

  // 3. 180 CSG Boolean Trees: difference (box - cylinder), intersection (box & box), compound (box1 U box2) - cyl
  expectVol(await importOne('csg-diff-180.igs',[
   {type:150,params:[20,20,10, -10,-10,0],status:[0,1,0,0]},
   {type:154,params:[20,5, 0,0,-5, 0,0,1],status:[0,1,0,0]},
   {type:180,params:[3, nref(1),nref(2),3]},
  ]),4000-250*Math.PI,1600+50*Math.PI);

  expectVol(await importOne('csg-inter-180.igs',[
   {type:150,params:[10,10,10, 0,0,0],status:[0,1,0,0]},
   {type:150,params:[10,10,10, 4,2,0],status:[0,1,0,0]},
   {type:180,params:[3, nref(1),nref(2),2]},
  ]),480,376);

  expectVol(await importOne('csg-compound-180.igs',[
   {type:150,params:[10,10,10, 0,0,0],status:[0,1,0,0]},
   {type:150,params:[10,10,10, 5,0,0],status:[0,1,0,0]},
   {type:154,params:[14,2, 7.5,5,-2, 0,0,1],status:[0,1,0,0]},
   {type:180,params:[5, nref(1),nref(2),1, nref(3),3]},
  ]),1500-40*Math.PI);

  // 4. 180 placed twice in a 184 Solid Assembly -> 1 exact-body + 1 linked instance
  const csgAsm=await importOne('csg-asm-180-184.igs',[
   {type:150,params:[10,10,10, 0,0,0],status:[0,1,0,0]},
   {type:154,params:[14,2, 5,5,-2, 0,0,1],status:[0,1,0,0]},
   {type:180,params:[3, nref(1),nref(2),3],status:[0,1,0,0]},
   {type:124,params:[1,0,0,30, 0,1,0,0, 0,0,1,0],status:[0,1,0,0]},
   {type:184,params:[2, ref(3),ref(3), 0,ref(4)]},
  ]);
  expect(csgAsm).toHaveLength(2);
  expect(csgAsm[0].kind).toBe('exact-body');
  expect(rel(csgAsm[0].kind==='exact-body'?csgAsm[0].measures.volume:0,1000-40*Math.PI)).toBeLessThan(1e-8);
  expect(csgAsm[1].kind).toBe('instance');
  expect(csgAsm[1].kind==='instance'?csgAsm[1].transform.position:[0,0,0]).toEqual([30,0,0]);

  // 5. Malformed 180 RPN expression refused cleanly
  const badCsg=createCadSession(undefined,{kernels});
  await expect(runIgesImport(badCsg,host,{name:'bad-180.igs',bytes:enc(writeIgesFixture({entities:[
   {type:150,params:[10,10,10],status:[0,1,0,0]},
   {type:180,params:[2, nref(1),3]},
  ]}))})).rejects.toThrow(/invalid boolean expression/);
  badCsg.dispose();
 },120_000);
});

describe('stored like STEP bodies: exact work, persistence and Undo',()=>{
 it('fillets an imported IGES box exactly, saves and loads it, and undoes the import in one step',async()=>{
  const {session}=await imported('box-brep.igs');
  const doc=session.state.document;
  expect(validateDocument(parseDocument(serializeDocument(doc))).nodes[doc.roots[0]]).toEqual(doc.nodes[doc.roots[0]]);
  const runner=createCommandRunner(session,{exact:host});
  await runner.runAsync(`fillet 1 ${doc.roots[0]}`);
  // Every edge of the 10 × 20 × 30 box rounded by 1: the rounded box's closed-form volume.
  const [a,b,c,r]=[10,20,30,1],core=[a-2*r,b-2*r,c-2*r];
  const rounded=core[0]*core[1]*core[2]+2*r*(core[0]*core[1]+core[1]*core[2]+core[0]*core[2])+Math.PI*r*r*(core[0]+core[1]+core[2])+4/3*Math.PI*r**3;
  expect(rel(exact.measure(session.state.document).bodies[0].volume,rounded)).toBeLessThan(1e-6);
  session.undo();session.undo();
  expect(session.state.document.roots).toEqual([]);
  session.dispose();
 },300_000);
});

describe('commands: registry, MCP and CLI',()=>{
 let dir:string;
 beforeAll(()=>{dir=mkdtempSync(join(tmpdir(),'crispcad-iges-import-'));});
 afterAll(()=>rmSync(dir,{recursive:true,force:true}));
 it('runs import iges <file> where the host reads files',async()=>{
  const session=createCadSession(undefined,{kernels});
  const files=createCommandRunner(session,{exact:host,readFile:async path=>({name:path,bytes:fixture(path)})});
  const result=await files.runAsync('import iges cylinder-revolution.igs');
  expect(result).toMatchObject({command:'import',invocation:'import iges cylinder-revolution.igs',edited:true});
  expect(exact.measure(session.state.document).bodies[0].volume).toBeCloseTo(Math.PI*250,9);
  await expect(createCommandRunner(session,{exact:host}).runAsync('import iges x.igs')).rejects.toThrow(/import iges needs a host that can read files/);
  await expect(files.runAsync('import iges')).rejects.toThrow(/Usage: import iges <file>/);
  session.dispose();
 },120_000);
 it('imports over MCP (cad_import_iges) as one saved step, and the CLI import verb',async()=>{
  const project=join(dir,'mcp.bcad'),mcp=await createCodeHost({project});
  try{
   const {revision}=await mcp.call('cad_get_model');
   const base64=Buffer.from(fixture('box-inch-transform.igs')).toString('base64');
   const preview=await mcp.call('cad_import_iges',{name:'box-inch-transform.igs',base64,expectedRevision:revision,preview:true});
   expect(preview.committed).toBe(false);
   expect(preview.output).toContain('units inch');
   const done=await mcp.call('cad_import_iges',{name:'box-inch-transform.igs',base64,expectedRevision:revision});
   expect(done).toMatchObject({committed:true,objects:[{kind:'exact-body',name:'BOX'}]});
   expect((await mcp.call('cad_measure_exact',{})).bodies[0].volume).toBeCloseTo(6*25.4**3,6);
   await expect(mcp.call('cad_import_iges',{name:'sheet.igs',base64:Buffer.from(fixture('sheet.igs')).toString('base64'),expectedRevision:done.revision})).rejects.toThrow(/do not close into a solid/);
   expect((await mcp.call('cad_get_model')).revision).toBe(done.revision);
  }finally{await mcp.dispose();}
  const cli=join(dir,'cli.bcad');
  const {stdout}=await promisify(execFile)(process.execPath,['apps/cli/crispcad.mjs','import',cli,join(FIXTURES,'sphere.igs')],{timeout:120_000});
  expect(JSON.parse(stdout)).toMatchObject({committed:true,objects:[{kind:'exact-body'}]});
 },300_000);
});
