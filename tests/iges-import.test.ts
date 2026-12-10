// SPDX-License-Identifier: BSD-3-Clause
// IGES import as exact bodies: the clean-room IGES reader (packages/exact/src/iges/) turns the
// fixtures' solids into STEP for the exact kernel; volumes, areas and boxes are checked against
// analytic values, and the refusals import nothing. Fixtures are original, written by
// tests/iges-fixture-writer.ts (WRITE_IGES_FIXTURES=1 rewrites tests/fixtures/iges/).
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
import {igesFixtures,writeIgesFixture} from './iges-fixture-writer.js';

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
 it('are the files the fixture writer writes',()=>{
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
  await refused('conic-boundary.igs',fixture('conic-boundary.igs'),/entity 104 \(conic arc\) at directory entry 1: this curve type is not supported/);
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
