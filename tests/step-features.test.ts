// SPDX-License-Identifier: BSD-3-Clause
// A STEP part read back into features (P36): base outline, holes, counterbores, pockets, bosses, fillets and
// chamfers rebuilt with parameters and kept only where the rebuilt body is the same solid as the imported one;
// the rest stays the imported shape. Files: the kernel lab's plate (tests/fixtures/step-features/, see the
// README there), parts written by the exact kernel in this test, and our own round trip (a CrispCAD model
// exported as STEP and read back).
import {execFile} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,parseImportCommand,runStepFeatureImport,setLocale} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,StepFeatureOutcome} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createCodeHost} from '../apps/mcp/host.mjs';

const FIXTURES='tests/fixtures/step-features';
const kernels=[exactKernelIdentity];
let exact:ExactBackend,dir:string;
beforeAll(async()=>{exact=await createExactBackend();dir=mkdtempSync(join(tmpdir(),'crispcad-step-features-'));},120_000);
afterAll(()=>{if(dir)rmSync(dir,{recursive:true,force:true});});
const host:ExactCommandHost={run:async request=>runExactRequest(exact,request)};
const rel=(a:number,b:number)=>Math.abs(a-b)/Math.max(Math.abs(b),1e-12);
const volume=(doc:CadDocument)=>exact.measure(doc).bodies.reduce((s,b)=>s+b.volume,0);
const summary=(features:readonly StepFeatureOutcome[])=>features.map(f=>`${f.kind}: ${f.label}${f.parameters.length?` [${f.parameters.join(', ')}]`:''}${f.outcome==='imported'?' (imported)':''}`);

/** A bracket written by the exact kernel: plate 60 × 40 × 8, a Ø12 boss 6 high, a 20 × 10 pocket 3 deep, a
 * counterbored Ø4.4 through hole, a blind Ø3 hole; then R2 on the four top edges and 1 mm chamfers on the four
 * bottom edges. */
function bracket(stage:'sharp'|'fillet'|'chamfer'):Uint8Array{
 const k=exact.kernel;
 return k.scope(()=>{
  const at=(s:ReturnType<typeof k.box>,x:number,y:number,z:number)=>k.translate(s,[x,y,z]);
  let part=at(k.box([60,40,8]),30,20,4);
  part=k.union(part,at(k.cylinder(6,6),45,20,11));
  part=k.subtract(part,at(k.box([20,10,3.2]),18,12,6.6));
  part=k.subtract(part,at(k.cylinder(2.2,20),10,30,4),at(k.cylinder(4,4.4),10,30,6.2));
  part=k.subtract(part,at(k.cylinder(1.5,5),50,8,5.5));
  const outer=(z:number)=>k.topology(part).edges.filter(e=>e.curve==='line'&&e.points.every(p=>Math.abs(p[2]-z)<1e-9&&(Math.abs(p[0])<1e-9||Math.abs(p[0]-60)<1e-9||Math.abs(p[1])<1e-9||Math.abs(p[1]-40)<1e-9))).map(e=>e.index);
  if(stage!=='sharp')part=k.fillet(part,2,{edgeIndices:outer(8)});
  if(stage==='chamfer')part=k.chamfer(part,1,{edgeIndices:outer(0)});
  return new TextEncoder().encode(k.exportStep(part));
 });
}
async function read(name:string,bytes:Uint8Array){
 const session=createCadSession(undefined,{kernels});
 const done=await runStepFeatureImport(session,host,{name,bytes});
 return {session,done,doc:session.state.document};
}

describe('STEP to features',()=>{
 it('reads parseImportCommand\'s features word',()=>{
  expect(parseImportCommand('step part.step features')).toEqual({format:'step',file:'part.step',features:true});
  expect(parseImportCommand('step features')).toEqual({format:'step',features:true});
  expect(parseImportCommand('step "features"')).toEqual({format:'step',file:'features'});
  expect(parseImportCommand('step part.step')).toEqual({format:'step',file:'part.step'});
  expect(()=>parseImportCommand('step a.step b.step features')).toThrow(/Usage/);
 });

 it('rebuilds the kernel lab plate: an outline with rounded corners and four through holes, the diameter a parameter',async()=>{
  const bytes=new Uint8Array(readFileSync(join(FIXTURES,'lab-plate.step')));
  const {session,done,doc}=await read('lab-plate.step',bytes);
  expect(done.bodies).toMatchObject([{outcome:'rebuilt',leftover:0}]);
  expect(done.bodies[0].difference!.mismatch).toBeLessThan(1e-6);
  expect(summary(done.features)).toEqual([
   'base: outline of 4 straight sides and 4 arcs, 10 mm, rounded corners R5 mm in the sketch',
   'hole: 4 × Ø6.6 mm, through [hole1_d]',
  ]);
  expect(doc.parametric?.parameters).toEqual({hole1_d:{expression:'6.6 mm',unit:'mm'}});
  // The imported solid's volume, and the edit: Ø8 instead of Ø6.6 removes 4 · π (4² − 3.3²) · 10 mm³ more.
  const before=volume(doc);
  expect(rel(before,38416.9204034937)).toBeLessThan(1e-9);
  session.setParametric({...doc.parametric!,parameters:{hole1_d:{expression:'8 mm',unit:'mm'}}});
  expect(volume(session.state.document)-before).toBeCloseTo(-4*Math.PI*(16-3.3*3.3)*10,4);
  // One Undo step takes the whole import back.
  session.undo();session.undo();
  expect(session.state.document.roots).toEqual([]);
  session.dispose();
 },300_000);

 it('rebuilds a bracket with boss, pocket, counterbored and blind holes, fillets and chamfers; each a parameter that edits it',async()=>{
  for(const stage of ['sharp','fillet','chamfer'] as const){
   const {done}=await read(`bracket-${stage}.step`,bracket(stage));
   expect(done.bodies[0].outcome,stage).toBe('rebuilt');
   const expected=[
    'base: rectangle 60 × 40 mm, 8 mm',
    'boss: circle Ø12 mm, 6 mm high, from 8 mm [boss1_height]',
    'pocket: rectangle 20 × 10 mm, 3 mm deep, from the top [pocket1_depth]',
    ...(stage!=='sharp'?['fillet: R2 mm on 4 edges [fillet1_r]']:[]),
    ...(stage==='chamfer'?['chamfer: 1 mm on 4 edges [chamfer1_d]']:[]),
    'hole: Ø4.4 mm, through, counterbore Ø8 mm × 4 mm [hole1_cb_d, hole1_cb_depth, hole1_d]',
    'hole: Ø3 mm, 5 mm deep [hole2_d, hole2_depth]',
   ];
   expect(summary(done.features),stage).toEqual(expected);
  }
  const {session,doc}=await read('bracket-chamfer.step',bracket('chamfer'));
  const before=volume(doc),p=doc.parametric!;
  // A deeper pocket: 20 × 10 × 1 mm³ more removed.
  session.setParametric({...p,parameters:{...p.parameters,pocket1_depth:{expression:'4 mm',unit:'mm'}}});
  expect(volume(session.state.document)-before).toBeCloseTo(-200,5);
  // A larger rounding removes more: (4 − π) r² per mm of edge, over the 4 edges' length.
  session.setParametric({...p,parameters:{...p.parameters,fillet1_r:{expression:'3 mm',unit:'mm'}}});
  expect(volume(session.state.document)).toBeLessThan(before);
  session.dispose();
 },600_000);

 it('rebuilds chamfered hole rims and drilled blind holes (with 118° point) as parametric cutters',async()=>{
  const k=exact.kernel;
  const bytes=k.scope(()=>{
   let part=k.translate(k.box([40,20,6]),[20,10,3]);
   part=k.subtract(part,k.translate(k.cylinder(2.75,20),[10,10,3]),k.translate(k.cylinder(2.75,20),[30,10,3]));
   const rims=k.topology(part).edges.filter(e=>e.curve==='circle'&&Math.abs((e.radius??0)-2.75)<1e-9).map(e=>e.index);
   part=k.chamfer(part,0.5,{edgeIndices:rims});
   // A drilled hole: Ø3 bore 4 mm deep from the top, then a 118° point.
   const tip=1.5/Math.tan(59*Math.PI/180);
   part=k.subtract(part,k.translate(k.cylinder(1.5,4.01),[20,4,6-2+0.005]),k.translate(k.cone(0,1.5,tip),[20,4,2-tip/2]));
   return new TextEncoder().encode(k.exportStep(part));
  });
  const {done,session}=await read('chamfered.step',bytes);
  expect(done.bodies[0]).toMatchObject({outcome:'rebuilt',leftover:0});
  expect(summary(done.features)).toEqual([
   'base: rectangle 40 × 20 mm, 6 mm',
   'hole: 2 × Ø5.5 mm, through, rim chamfered 0.5 mm [hole1_d, hole1_chamfer]',
   'hole: Ø3 mm, 4 mm deep, with a drill point [hole2_d, hole2_depth, hole2_tip_angle]',
  ]);
  expect(done.bodies[0].difference!.mismatch).toBeLessThan(1e-6);
  const doc=session.state.document,before=volume(doc),p=doc.parametric!;
  expect(p.parameters.hole2_tip_angle).toEqual({expression:'118 deg',unit:'deg'});
  // A deeper drilled hole moves both bore and drill point together: removes π·1.5²·0.5 mm³ more.
  session.setParametric({...p,parameters:{...p.parameters,hole2_depth:{expression:'4.5 mm',unit:'mm'}}});
  expect(volume(session.state.document)-before).toBeCloseTo(-Math.PI*1.5*1.5*0.5,4);
  // A larger rim chamfer removes more.
  session.setParametric({...p,parameters:{...p.parameters,hole1_chamfer:{expression:'1 mm',unit:'mm'}}});
  expect(volume(session.state.document)).toBeLessThan(before-1);
  session.dispose();
 },300_000);

 it('rebuilds countersunk holes (82°) as parametric cutters',async()=>{
  const k=exact.kernel;
  const bytes=k.scope(()=>{
   let part=k.translate(k.box([40,20,10]),[20,10,5]);
   // Ø4 through hole with 82° countersink to Ø8 at the top face (z=10).
   const rBore=2,rCs=4,csDepth=(rCs-rBore)/Math.tan(41*Math.PI/180);
   part=k.subtract(part,k.translate(k.cylinder(rBore,20),[20,10,5]),k.translate(k.cone(rBore,rCs,csDepth),[20,10,10-csDepth/2]));
   return new TextEncoder().encode(k.exportStep(part));
  });
  const {done,session}=await read('countersunk.step',bytes);
  expect(done.bodies[0]).toMatchObject({outcome:'rebuilt',leftover:0});
  expect(done.bodies[0].difference!.mismatch).toBeLessThan(1e-6);
  expect(summary(done.features)).toEqual([
   'base: rectangle 40 × 20 mm, 10 mm',
   'hole: Ø4 mm, through, countersunk Ø8 mm [hole1_cs_d, hole1_cs_angle, hole1_d]',
  ]);
  const doc=session.state.document,before=volume(doc),p=doc.parametric!;
  expect(p.parameters.hole1_cs_angle).toEqual({expression:'82 deg',unit:'deg'});
  // Widening the countersink diameter from 8 mm to 10 mm removes more material.
  session.setParametric({...p,parameters:{...p.parameters,hole1_cs_d:{expression:'10 mm',unit:'mm'}}});
  expect(volume(session.state.document)).toBeLessThan(before-10);
  session.dispose();
 },300_000);

 it('rebuilds bosses and pockets along a second direction with parameters',async()=>{
  const k=exact.kernel;
  const bytes=k.scope(()=>{
   let part=k.translate(k.box([60,40,12]),[30,20,6]);
   // Circular boss (Ø8, 6 mm high) protruding from the +X side face (x=60..66).
   const boss=k.translate(k.rotate(k.cylinder(4,6),[0,1,0],90,[0,0,0]),[63,20,6]);
   part=k.union(part,boss);
   // Rectangular pocket (12 × 6, 4 mm deep) cut into the +Y side face (y=36..40).
   const pocket=k.translate(k.box([12,4.2,6]),[30,38.1,6]);
   part=k.subtract(part,pocket);
   return new TextEncoder().encode(k.exportStep(part));
  });
  const {done,session}=await read('two-dir.step',bytes);
  expect(done.bodies[0]).toMatchObject({outcome:'rebuilt',leftover:0});
  expect(done.bodies[0].difference!.mismatch).toBeLessThan(1e-6);
  const doc=session.state.document,before=volume(doc),p=doc.parametric!;
  expect(p.parameters).toMatchObject({boss1_height:{expression:'6 mm',unit:'mm'},pocket1_depth:{expression:'4 mm',unit:'mm'}});
  // Taller side boss: +π·4²·2 mm³.
  session.setParametric({...p,parameters:{...p.parameters,boss1_height:{expression:'8 mm',unit:'mm'}}});
  expect(volume(session.state.document)-before).toBeCloseTo(Math.PI*16*2,4);
  // Deeper side pocket: -12·6·2 mm³.
  session.setParametric({...p,parameters:{...p.parameters,pocket1_depth:{expression:'6 mm',unit:'mm'}}});
  expect(volume(session.state.document)-before).toBeCloseTo(-12*6*2,4);
  session.dispose();
 },300_000);

 it('rebuilds 3-corner box fillets and curved-edge cylinder rim fillets via kernel removeFillets (0.1.18)',async()=>{
  const k=exact.kernel;
  const boxBytes=k.scope(()=>new TextEncoder().encode(k.exportStep(k.fillet(k.translate(k.box([40,30,20]),[20,15,10]),3,'all'))));
  const b=await read('filleted-box.step',boxBytes);
  expect(b.done.bodies[0]).toMatchObject({outcome:'rebuilt',leftover:0});
  expect(b.done.bodies[0].difference!.mismatch).toBeLessThan(1e-6);
  expect(summary(b.done.features)).toContain('fillet: R3 mm on 12 edges [fillet1_r]');
  const before=volume(b.doc),p=b.doc.parametric!;
  b.session.setParametric({...p,parameters:{...p.parameters,fillet1_r:{expression:'4 mm',unit:'mm'}}});
  expect(volume(b.session.state.document)).toBeLessThan(before-50);
  b.session.dispose();
  const cylBytes=k.scope(()=>new TextEncoder().encode(k.exportStep(k.fillet(k.translate(k.cylinder(15,20),[0,0,10]),2,'all'))));
  const c=await read('filleted-cyl.step',cylBytes);
  expect(c.done.bodies[0]).toMatchObject({outcome:'rebuilt',leftover:0});
  expect(c.done.bodies[0].difference!.mismatch).toBeLessThan(1e-6);
  expect(summary(c.done.features)).toContain('fillet: R2 mm on 2 edges [fillet1_r]');
  c.session.dispose();
 },300_000);

 it('round trip: a part built in CrispCAD, exported as STEP and read back, gives the same features and values',async()=>{
  const source=createCadSession();
  const at=(x:number,y:number,z:number)=>({transform:{position:[x,y,z] as [number,number,number],rotation:[0,0,0] as [number,number,number],scale:[1,1,1] as [number,number,number]}});
  const plate=source.add({kind:'box',size:[50,30,6]},{name:'Plate',...at(25,15,3)});
  const a=source.add({kind:'cylinder',radius:2.5,height:10,segments:64},{name:'Hole A',...at(10,15,3)});
  const b=source.add({kind:'cylinder',radius:2.5,height:10,segments:64},{name:'Hole B',...at(40,15,3)});
  const pin=source.add({kind:'cylinder',radius:4,height:5,segments:64},{name:'Pin',...at(25,15,8.5)});
  const joined=source.combine('union',[plate,pin]);
  source.combine('subtract',[joined,a,b]);
  const step=exact.exportStep(source.state.document).step,bytes=new TextEncoder().encode(step);
  const first=await read('plate.step',bytes);
  expect(first.done.bodies[0].outcome).toBe('rebuilt');
  expect(summary(first.done.features)).toEqual([
   'base: rectangle 50 × 30 mm, 6 mm',
   'boss: circle Ø8 mm, 5 mm high, from 6 mm [boss1_height]',
   'hole: 2 × Ø5 mm, through [hole1_d]',
  ]);
  expect(rel(volume(first.doc),volume(source.state.document))).toBeLessThan(1e-9);
  // Again: the rebuilt part exported and read back has the same features and parameters.
  const again=await read('plate-again.step',new TextEncoder().encode(exact.exportStep(first.doc).step));
  expect(summary(again.done.features)).toEqual(summary(first.done.features));
  expect(again.doc.parametric).toEqual(first.doc.parametric);
  source.dispose();first.session.dispose();again.session.dispose();
 },600_000);

 it('keeps what it does not recognise as the imported shape, named, and still rebuilds the holes',async()=>{
  // A plate whose hole has a rounded rim (a torus): the outline cannot be rebuilt, the hole can.
  const k=exact.kernel;
  const bytes=k.scope(()=>{
   let part=k.translate(k.box([40,30,10]),[20,15,5]);
   part=k.subtract(part,k.translate(k.cylinder(4,20),[20,15,5]));
   const rim=k.topology(part).edges.filter(e=>e.curve==='circle'&&Math.abs((e.center?.[2]??0)-10)<1e-9).map(e=>e.index);
   part=k.fillet(part,1,{edgeIndices:rim});
   return new TextEncoder().encode(k.exportStep(part));
  });
  const {done,doc}=await read('rim.step',bytes);
  expect(done.bodies[0]).toMatchObject({outcome:'partial'});
  expect(done.bodies[0].leftover).toBeGreaterThan(0);
  expect(done.features.find(f=>f.kind==='imported')).toMatchObject({outcome:'imported'});
  expect(done.features.find(f=>f.kind==='hole')).toMatchObject({outcome:'rebuilt',label:'Ø8 mm, through',parameters:['hole1_d']});
  expect(Object.values(doc.nodes).some(n=>n.kind==='exact-body'&&/imported shape/.test(n.name))).toBe(true);
  expect(done.output).toMatch(/: in part; \d+ of \d+ faces stay the imported shape/);
  // The result is the imported solid: the rounded rim stays, the hole is a parameter.
  expect(done.bodies[0].difference!.mismatch).toBeLessThan(1e-6);
 },300_000);

 it('avoids the model\'s parameter names, reports in German, and runs as a command',async()=>{
  const session=createCadSession(undefined,{kernels});
  session.setParametric({version:1,parameters:{hole1_d:{expression:'1 mm',unit:'mm'}},bindings:[]});
  const files=createCommandRunner(session,{exact:host,readFile:async name=>({name,bytes:new Uint8Array(readFileSync(join(FIXTURES,name)))})});
  setLocale('de');
  try{
   const out=await files.runAsync('import step lab-plate.step features');
   expect(out.output).toMatch(/^lab-plate\.step in Features gelesen: 1 Körper, 1 aus Features neu aufgebaut/);
   expect(out.output).toContain('Bohrung: 4 × Ø6.6 mm, durchgehend · Parameter hole1_d_2');
  }finally{setLocale('en');}
  expect(Object.keys(session.state.document.parametric!.parameters)).toEqual(['hole1_d','hole1_d_2']);
  expect(session.state.document.parametric!.parameters.hole1_d.expression).toBe('1 mm');
  session.dispose();
 },300_000);

 it('imports over MCP (cad_import_step with features) as one saved step, and the CLI import verb with --features',async()=>{
  const project=join(dir,'mcp.bcad'),mcp=await createCodeHost({project});
  const base64=readFileSync(join(FIXTURES,'lab-plate.step')).toString('base64');
  try{
   const {revision}=await mcp.call('cad_get_model');
   const preview=await mcp.call('cad_import_step',{name:'lab-plate.step',base64,expectedRevision:revision,preview:true,features:true});
   expect(preview.committed).toBe(false);
   expect(preview.bodies).toMatchObject([{outcome:'rebuilt'}]);
   expect(preview.output).toContain('Hole: 4 × Ø6.6 mm, through');
   const done=await mcp.call('cad_import_step',{name:'lab-plate.step',base64,expectedRevision:revision,features:true});
   expect(done).toMatchObject({committed:true});
   expect(done.features.map((f:StepFeatureOutcome)=>f.kind)).toEqual(['base','hole']);
  }finally{await mcp.dispose();}
  const cli=join(dir,'cli.bcad'),file=join(dir,'plate.step');
  writeFileSync(file,readFileSync(join(FIXTURES,'lab-plate.step')));
  const {stdout}=await promisify(execFile)(process.execPath,['apps/cli/crispcad.mjs','import',cli,file,'--features'],{timeout:240_000});
  expect(JSON.parse(stdout)).toMatchObject({committed:true,bodies:[{outcome:'rebuilt'}]});
 },600_000);

 it('recognises and rebuilds asymmetric two-distance chamfers with editable chamferN_d and chamferN_d2 parameters (P66)',async()=>{
  const k=exact.kernel;
  const bytes=k.scope(()=>{
   const box=k.translate(k.box([40,30,12]),[20,15,6]);
   const topEdges=k.topology(box).edges.filter(e=>e.curve==='line'&&e.points.every(p=>Math.abs(p[2]-12)<1e-9)).map(e=>e.index);
   const chamfered=k.chamfer(box,1.5,{edgeIndices:topEdges},{distance2:4,reference:{faceNormal:[0,0,1]}});
   return new TextEncoder().encode(k.exportStep(chamfered));
  });
  const {session,done,doc}=await read('asym-chamfer.step',bytes);
  expect(done.bodies[0].outcome).toBe('rebuilt');
  expect(done.bodies[0].difference!.mismatch).toBeLessThan(1e-6);
  expect(done.features.find(f=>f.kind==='chamfer')).toMatchObject({
   outcome:'rebuilt',
   label:'1.5 × 4 mm on 4 edges',
   parameters:['chamfer1_d','chamfer1_d2'],
  });
  expect(doc.parametric?.parameters).toMatchObject({
   chamfer1_d:{expression:'1.5 mm',unit:'mm'},
   chamfer1_d2:{expression:'4 mm',unit:'mm'},
  });
  const beforeVol=volume(doc);
  // Changing chamfer1_d2 from 4 mm to 2 mm increases volume strictly.
  session.setParametric({...doc.parametric!,parameters:{...doc.parametric!.parameters,chamfer1_d2:{expression:'2 mm',unit:'mm'}}});
  const afterVol=volume(session.state.document);
  expect(afterVol).toBeGreaterThan(beforeVol+100);
  session.dispose();
 },300_000);
});
