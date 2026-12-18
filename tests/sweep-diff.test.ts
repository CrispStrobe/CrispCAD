// SPDX-License-Identifier: BSD-3-Clause
// Parameter sweep (terminal `sweep`, MCP cad_parameter_sweep, CLI sweep, the Parameter sweep dialog)
// and revision diff (terminal `diff`, MCP cad_diff, CLI diff, the Compare revisions dialog).
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createCadSession,createCommandRunner,diffDocuments,diffRevisions,identityTransform,lineDiff,parameterSweepCsv,parseParameterSweepCommand,runParameterSweep,serializeDocument,setLocale,sweepParameters,sweepRange,translateHistoryLabel} from '@brickwright/cad-core';
import type {CadSession,DesignMeasureHost,ParameterSweepRequest} from '@brickwright/cad-core';
import {appendPortableRevision,readPortableHistory} from '@brickwright/cad-history';
import {createGeometryKernel,measureDesign} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
// @ts-expect-error: plain JavaScript module
import {createCodeHost} from '../apps/mcp/host.mjs';

vi.setConfig({testTimeout:120_000});
let kernel:GeometryKernel;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});},120_000);
afterAll(()=>setLocale('en'));
let measured=0;
const host:DesignMeasureHost={measure:async(doc,request)=>{measured++;return measureDesign(kernel.evaluate(doc).bodies,request,(bodies,options)=>kernel.interference(bodies,options));}};
const at=(position:[number,number,number])=>({...identityTransform(),position});
const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args],{maxBuffer:64*1024*1024});

/** A 20 × 10 × 10 plate whose width is the document parameter w, and a coded 10 × 10 × h post (h = 10) beside it. */
function model(){
 const session=createCadSession();
 const plate=session.add({kind:'box',size:[20,10,10]},{name:'Plate',transform:at([0,0,5])});
 session.setParametric({version:1,parameters:{w:{expression:'20',unit:'mm'}},bindings:[{nodeId:plate,property:'width',expression:'w'}]});
 const post=session.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:'param h: mm = 10;\nreturn box(10, 10, h);'},'Post',{position:[40,0,0]});
 return {session,plate,post};
}
const sweep=(session:CadSession,line:string)=>{
 const parsed=parseParameterSweepCommand(session,line.replace(/^sweep /,''));
 if(parsed.kind!=='run')throw new Error('not a sweep');
 return runParameterSweep(session.state.document,parsed.request,host);
};

it('lists the document parameters and the coded bodies\' params',()=>{
 const {session,post}=model();
 const listed=sweepParameters(session.state.document);
 expect(listed.map(p=>[p.key,p.kind,p.unit,p.value])).toEqual([['w','document','mm',20],['Post.h','code','mm',10]]);
 expect(listed[1]).toMatchObject({nodeId:post,body:'Post',name:'h',expression:'10'});
 expect(sweepRange(10,30,{step:10})).toEqual([10,20,30]);
 expect(sweepRange(0,1,{count:5})).toEqual([0,.25,.5,.75,1]);
 expect(sweepRange(30,10,{step:5})).toEqual([30,25,20,15,10]);
 expect(()=>sweepRange(1,100,{step:1})).toThrow('The sweep would run 100 evaluations; the limit is 50.');
});

it('sweeps one parameter without changing the model, and reports volume, area, box and mass',async()=>{
 const {session,plate}=model();
 session.applyPhysicsMaterial('steel',[plate]);
 const before=session.state.revision,document=session.state.document;
 const report=await sweep(session,'sweep w 10..30 step 10');
 expect(session.state.revision).toBe(before);expect(session.state.document).toBe(document);
 expect(report.cases.map(c=>c.values)).toEqual([[10],[20],[30]]);
 expect(report.built).toBe(3);
 // Plate w × 10 × 10 plus the 1000 mm³ post.
 report.cases.forEach((c,i)=>expect(c.total.volumeMm3).toBeCloseTo((i+1)*1000+1000,6));
 const plate10=report.cases[0].bodies.find(b=>b.id===plate)!;
 expect(plate10.areaMm2).toBeCloseTo(2*(10*10)*3,6);
 expect(plate10.boundsMm.max[0]-plate10.boundsMm.min[0]).toBeCloseTo(10,9);
 // Steel 7800 kg/m³: 1000 mm³ = 7.8 g; the post has no physics material, so no mass.
 expect(plate10.massG).toBeCloseTo(7.8,9);
 expect(report.cases[0].bodies.find(b=>b.id!==plate)!.massG).toBeUndefined();
 expect(report.cases[2].total.massG).toBeCloseTo(23.4,9);
 const csv=parameterSweepCsv(report).trim().split('\n');
 expect(csv[0]).toBe('w,builds,error,volume_mm3,area_mm2,min_x,min_y,min_z,max_x,max_y,max_z,size_x,size_y,size_z,mass_g');
 expect(csv[1].startsWith('10,yes,,2000,')).toBe(true);
 expect(csv).toHaveLength(4);
});

it('crosses two parameters, reports a case that does not build, and runs the checks',async()=>{
 const {session}=model();
 const crossed=await sweep(session,'sweep w 10,20 by Post.h 5,10');
 expect(crossed.cases.map(c=>c.values)).toEqual([[10,5],[10,10],[20,5],[20,10]]);
 expect(crossed.cases.map(c=>Math.round(c.total.volumeMm3))).toEqual([1500,2000,2500,3000]);
 const failing=await sweep(session,'sweep Post.h -1,5');
 expect(failing.cases[0]).toMatchObject({ok:false,bodies:[]});
 expect(failing.cases[0].error).toBeTruthy();
 expect(failing.cases[1].ok).toBe(true);
 expect(failing).toMatchObject({built:1,failed:1});
 // Wide enough (w = 100, centred at 0) the plate reaches the post at x = 40.
 const checked=await sweep(session,'sweep w 20,100 interference printability');
 expect(checked.cases.map(c=>c.interference!.pairs)).toEqual([0,1]);
 expect(checked.cases[0].printability!.issues).toBeInstanceOf(Array);
 const csv=parameterSweepCsv(checked).split('\n')[0];
 expect(csv.endsWith(',overlapping_pairs,overlap_mm3,closer_pairs,printability_issues')).toBe(true);
});

it('refuses sweeps above the limit and unknown parameters',()=>{
 const {session}=model();
 expect(()=>parseParameterSweepCommand(session,'w 1..10 count 10 by Post.h 1..10 count 10')).toThrow('The sweep would run 100 evaluations; the limit is 50. Use fewer values or a larger step.');
 expect(()=>parseParameterSweepCommand(session,'nope 1,2')).toThrow('Unknown parameter “nope”. Type sweep to list the parameters.');
 expect(()=>parseParameterSweepCommand(session,'w 1,2 by w 3,4')).toThrow('Sweep two different parameters.');
 expect(()=>parseParameterSweepCommand(session,'w 1,2 bogus')).toThrow('Usage: sweep');
 const parsed=parseParameterSweepCommand(session,'"Post".h 4..8 count 3 interference 0.5');
 expect(parsed).toMatchObject({kind:'run',invocation:'sweep Post.h 4,6,8 interference 0.5'});
 expect((parsed as {request:ParameterSweepRequest}).request.checks).toEqual({interference:{clearanceMm:.5}});
});

it('runs sweep in the terminal: list, sweep (read-only) and apply (one Undo step), in English and German',async()=>{
 const {session,post}=model(),runner=createCommandRunner(session,{measure:host});
 const listed=await runner.runAsync('sweep');
 expect(listed.output).toContain('w = 20  (20 mm) · document parameter');
 expect(listed.output).toContain('Post.h = 10  (10 mm) · coded body Post');
 const before=session.state.revision;
 const swept=await runner.runAsync('sweep w 10,20');
 expect(swept).toMatchObject({command:'sweep',edited:false,invocation:'sweep w 10,20'});
 expect(swept.output).toContain('Parameter sweep: 2 evaluations, 2 build, 0 fail (the model is unchanged)');
 expect(swept.output).toContain('w = 10 mm: volume 2000 mm³ · area');
 expect(session.state.revision).toBe(before);
 const applied=await runner.runAsync('sweep apply w 25 by Post.h 12');
 expect(applied).toMatchObject({edited:true,invocation:'sweep apply w 25 by Post.h 12'});
 expect(session.state.revision).toBe(before+1);
 expect(session.history.past.at(-1)).toBe('Apply parameter sweep value');
 expect(session.state.document.parametric!.parameters.w.expression).toBe('25');
 expect((session.state.document.nodes[post] as {program:{parameters:Record<string,string>}}).program.parameters.h).toBe('12');
 session.undo();
 expect(session.state.document.parametric!.parameters.w.expression).toBe('20');
 expect(()=>runner.run('sweep w 1,2')).toThrow('runAsync');
 await expect(createCommandRunner(session).runAsync('sweep w 1,2')).rejects.toThrow('The parameter sweep is not available in this host.');
 setLocale('de');
 try{
  expect((await runner.runAsync('sweep w 10')).output).toContain('w = 10 mm: Volumen 2000 mm³');
  expect(translateHistoryLabel('Apply parameter sweep value')).not.toBe('Apply parameter sweep value');
 }finally{setLocale('en');}
});

it('diffs the model against an Undo step: nodes, parameters, sources and geometry',async()=>{
 const {session,plate,post}=model();
 const start=session.state.document;
 session.update(plate,{name:'Base plate'});
 session.setParametric({...structuredClone(session.state.document.parametric!),parameters:{w:{expression:'30',unit:'mm'},gap:{expression:'2',unit:'mm'}}});
 const node=session.state.document.nodes[post] as {program:{version:1;language:'brickwright-cad-script';parameters:Record<string,string>;source:string}};
 session.updateCode(post,{...node.program,source:'param h: mm = 10;\n// taller\nreturn box(10, 10, h * 2);'});
 const extra=session.add({kind:'sphere',radius:3,segments:16},{name:'Ball',transform:at([0,30,3])});
 const runner=createCommandRunner(session,{measure:host});
 const result=await runner.runAsync('diff undo 4');
 expect(result).toMatchObject({command:'diff',edited:false,invocation:'diff undo 4'});
 expect(session.pastDocument(4)).toBe(start);
 const diff=await diffRevisions(start,session.state.document,{from:'start',to:'now'},{measure:host});
 expect(diff.identical).toBe(false);
 expect(diff.nodes.added.map(n=>[n.id,n.name])).toEqual([[extra,'Ball']]);
 expect(diff.nodes.removed).toEqual([]);
 const changed=Object.fromEntries(diff.nodes.changed.map(n=>[n.id,n]));
 expect(changed[plate]).toMatchObject({name:'Base plate',previousName:'Plate'});
 expect(changed[plate].fields).toContain('name');
 expect(changed[plate].fields).toContain('size');
 expect(changed[post].fields).toEqual(['program']);
 expect(changed[post].source).toMatchObject({added:2,removed:1});
 expect(changed[post].source!.text).toContain('+ // taller');
 expect(changed[post].source!.text).toContain('- return box(10, 10, h);');
 expect(diff.parameters).toEqual({added:[{name:'gap',from:null,to:'2'}],removed:[],changed:[{name:'w',from:'20',to:'30'}]});
 const geometry=Object.fromEntries(diff.geometry!.bodies.map(b=>[b.id,b]));
 expect(geometry[plate]).toMatchObject({status:'changed'});
 expect(geometry[plate].volumeDeltaMm3).toBeCloseTo(1000,6);
 expect(geometry[plate].sizeDeltaMm![0]).toBeCloseTo(10,9);
 expect(geometry[post].volumeDeltaMm3).toBeCloseTo(1000,6);
 expect(geometry[extra]).toMatchObject({status:'added'});
 expect(result.output).toContain('4 Undo steps ago (before Edit object)');
 expect(result.output).toContain('Added (1):');
 expect(result.output).toContain('~ Base plate (box, '+plate+') renamed from Plate');
 expect(result.output).toContain('  ~ w: 20 → 30');
 expect(result.output).toContain('Base plate: volume 2000 → 3000 mm³ (+1000)');
 const structure=await runner.runAsync('diff undo 1 --no-geometry');
 expect(structure.output).not.toContain('Geometry');
 await expect(runner.runAsync('diff undo 99')).rejects.toThrow('The Undo history has 7 steps; there is no step 99 back.');
 await expect(runner.runAsync('diff revision 1')).rejects.toThrow('Saved revisions are not available in this host');
 expect(diffDocuments(start,start,{from:'a',to:'b'}).identical).toBe(true);
 setLocale('de');
 try{expect((await runner.runAsync('diff undo 1')).output).toContain('Hinzugefügt (1):');}
 finally{setLocale('en');}
});

it('diffs lines with context and cuts long diffs short',()=>{
 expect(lineDiff('a\nb\nc','a\nb\nc')).toEqual({added:0,removed:0,text:''});
 const d=lineDiff('1\n2\n3\n4\n5\n6\n7\n8','1\n2\n3\n4\nX\n6\n7\n8');
 expect(d).toMatchObject({added:1,removed:1});
 expect(d.text).toBe('  3\n  4\n- 5\n+ X\n  6\n  7');
 const long=lineDiff('','x\n'.repeat(1000));
 expect(long.truncated).toBe(true);
 expect(long.added).toBe(1000);
});

it('answers cad_parameter_sweep and cad_diff over MCP, and runs sweep and diff in cad_run_commands',async()=>{
 const {session}=model();
 const folder=await mkdtemp(join(tmpdir(),'cad-sweep-')),path=join(folder,'model.bcad');
 try{
  await writeFile(path,await appendPortableRevision(undefined,session.state.document,'Model'));
  const mcp=await createCodeHost({project:path});
  try{
   const {revision}=await mcp.call('cad_get_model');
   const listed=await mcp.call('cad_parameter_sweep',{});
   expect(listed.parameters.map((p:{key:string})=>p.key)).toEqual(['w','Post.h']);
   const report=await mcp.call('cad_parameter_sweep',{parameter:'w',from:10,to:30,step:10,parameter2:'Post.h',values2:[5],format:'csv'});
   expect(report.revision).toBe(revision);
   expect(report.cases.map((c:{total:{volumeMm3:number}})=>Math.round(c.total.volumeMm3))).toEqual([1500,2500,3500]);
   expect(report.csv.split('\n')[0].startsWith('w,Post.h,builds')).toBe(true);
   expect(report.text).toContain('Parameter sweep: 3 evaluations');
   await expect(mcp.call('cad_parameter_sweep',{parameter:'w',from:1,to:60,step:1})).rejects.toThrow('the limit is 50');
   await expect(mcp.call('cad_parameter_sweep',{parameter:'w',values:[1],from:1,to:2})).rejects.toThrow('not both');
   await expect(mcp.call('cad_parameter_sweep',{interference:true})).rejects.toThrow('Name a parameter to sweep');
   expect((await mcp.call('cad_get_model')).revision).toBe(revision);
   // Commit a case through the registry; then compare it with the first revision.
   const applied=await mcp.call('cad_run_commands',{commands:'sweep apply w 40',expectedRevision:revision});
   expect(applied.committed).toBe(true);
   const ran=await mcp.call('cad_run_commands',{commands:`diff revision ${revision}`,expectedRevision:applied.revision});
   expect(ran.committed).toBe(false);
   expect(ran.results[0].output).toContain('~ w: 20 → 40');
   const bySerial=await mcp.call('cad_diff',{serial:revision});
   expect(bySerial.parameters.changed).toEqual([{name:'w',from:'20',to:'40'}]);
   expect(bySerial.from).toBe('Revision #1 (Model)');
   expect(bySerial.geometry.bodies.find((b:{name:string})=>b.name==='Plate').volumeDeltaMm3).toBeCloseTo(2000,6);
   const other=createCadSession(session.state.document);other.add({kind:'box',size:[5,5,5]},{name:'Extra'});
   const byFile=await mcp.call('cad_diff',{base64:Buffer.from(serializeDocument(other.state.document)).toString('base64'),name:'other.json',geometry:false});
   expect(byFile.nodes.removed.map((n:{name:string})=>n.name)).toEqual(['Extra']);
   expect(byFile.geometry).toBeUndefined();
   await expect(mcp.call('cad_diff',{})).rejects.toThrow('Give either serial');
   await expect(mcp.call('cad_diff',{serial:99})).rejects.toThrow('No saved revision #99');
  }finally{await mcp.dispose();}
 }finally{await rm(folder,{recursive:true,force:true});}
});

it('runs sweep and diff from the CLI, with CSV and JSON',async()=>{
 const {session}=model();
 const folder=await mkdtemp(join(tmpdir(),'cad-sweep-cli-')),a=join(folder,'a.bcad'),b=join(folder,'b.bcad');
 try{
  await writeFile(a,await appendPortableRevision(undefined,session.state.document,'Model'));
  session.setParametric({...structuredClone(session.state.document.parametric!),parameters:{w:{expression:'35',unit:'mm'}}});
  await writeFile(b,await appendPortableRevision(await readFile(a),session.state.document,'Wider'));
  const csv=(await cli('sweep',a,'w','10..30','step','10','--format','csv')).stdout.trim().split('\n');
  expect(csv).toHaveLength(4);expect(csv[0].startsWith('w,builds,')).toBe(true);
  const json=JSON.parse((await cli('sweep',a,'w','10,20','by','Post.h','5','--interference','--csv',join(folder,'out.csv'))).stdout);
  expect(json.cases).toHaveLength(2);expect(json.csvPath).toBe(join(folder,'out.csv'));
  expect((await readFile(join(folder,'out.csv'),'utf8')).split('\n')[0]).toContain('overlapping_pairs');
  expect(JSON.parse((await cli('sweep',a)).stdout).parameters).toHaveLength(2);
  await expect(cli('sweep',a,'w','1..100','step','1')).rejects.toMatchObject({stderr:expect.stringMatching(/limit is 50/)});
  const diff=JSON.parse((await cli('diff',a,b)).stdout);
  expect(diff.parameters.changed).toEqual([{name:'w',from:'20',to:'35'}]);
  expect(diff.from).toBe('a.bcad');expect(diff.to).toBe('b.bcad');
  expect(diff.text).toContain('Changes from a.bcad to b.bcad');
  const history=JSON.parse((await cli('diff',b,'--revision','1','--no-geometry')).stdout);
  expect(history.parameters.changed).toHaveLength(1);expect(history.geometry).toBeUndefined();
  // Neither file was changed by the comparison.
  expect((await readPortableHistory(new Uint8Array(await readFile(b)))).revisions).toHaveLength(2);
  await expect(cli('diff',a,join(folder,'missing.bcad'))).rejects.toMatchObject({stderr:expect.stringMatching(/Not a project file/)});
 }finally{await rm(folder,{recursive:true,force:true});}
},300_000);

it('sweeps shape-generator presets and solver-driven sketch parameters (P5)',async()=>{
 const {createPresetDocument}=await import('@brickwright/cad-editor');
 const {applySweepValuesAsync,findSweepParameter}=await import('@brickwright/cad-core');
 const generated=(recipe:Parameters<typeof createPresetDocument>[2]['recipe'],name:string)=>createPresetDocument(recipe!.preset,name,{recipe});
 // 1. Shape-generator preset (rounded-box): sweep width 20, 40 and apply 40 as one Undo step.
 const s1=createCadSession();
 s1.insert(createPresetDocument('rounded-box','Rounded'),[0,0,0],{label:'Insert rounded box'});
 const params1=sweepParameters(s1.state.document);
 const widthParam=params1.find(p=>p.kind==='generator'&&p.name==='width');
 expect(widthParam).toBeDefined();
 const report1=await runParameterSweep(s1.state.document,{axes:[{parameter:widthParam!,values:[20,40]}]},host,{generated});
 expect(report1.built).toBe(2);
 expect(report1.cases[1].total.volumeMm3).toBeGreaterThan(report1.cases[0].total.volumeMm3*1.8);
 const beforeRev=s1.state.revision;
 expect(await applySweepValuesAsync(s1,[{parameter:widthParam!,value:40}],{generated})).toBe(true);
 expect(s1.state.revision).toBe(beforeRev+1);
 expect(s1.state.document.nodes[s1.state.document.roots[0]].generator?.values.width).toBe(40);
 s1.dispose();

 // 2. Solver-driven parameter: document parameter drives a constrained outline's edge length; solver updates vertices.
 const s2=createCadSession();
 s2.setParametric({version:1,parameters:{len:{expression:'20',unit:'mm'}},bindings:[]});
 const skId=s2.addSketch({kind:'outline',id:'o1',points:[[0,0],[20,0],[20,10],[0,10]],vertexIds:['p0','p1','p2','p3'],bulges:[0,0,0,0],relations:[{kind:'length',edge:['p0','p1'],length:'len'}]},{name:'Rect'});
 s2.extrudeSketch(skId,10,{name:'Bar'});
 const solveOutline=async(req:import('@brickwright/cad-core').OutlineSolveRequest)=>{
  const c=req.constraints.find(r=>r.kind==='length');
  const target=c&&c.kind==='length'?c.length:20;
  return [[0,0],[target,0],[target,10],[0,10]] as [number,number][];
 };
 const lenParam=findSweepParameter(s2.state.document,'len');
 const report2=await runParameterSweep(s2.state.document,{axes:[{parameter:lenParam,values:[10,30]}]},host,{solveOutline});
 expect(report2.built).toBe(2);
 expect(report2.cases.map(c=>Math.round(c.total.volumeMm3))).toEqual([1000,3000]);
 expect(await applySweepValuesAsync(s2,[{parameter:lenParam,value:30}],{solveOutline})).toBe(true);
 const sk=s2.state.document.sketches![skId];
 expect(sk.profile.kind==='outline'?sk.profile.points[1][0]:0).toBe(30);
 s2.dispose();
});

it('checks both ends of every parameter range via sweep bounds without mutating the model (P33)',async()=>{
 const {session}=model(),beforeRev=session.state.revision;
 const runner=createCommandRunner(session,{measure:host});
 const out=await runner.runAsync('sweep bounds');
 expect(out.edited).toBe(false);
 expect(session.state.revision).toBe(beforeRev);
 expect(out.output).toContain('Parameter bounds check: 2 parameters (4 ends), 4 pass, 0 fail');
 expect(out.output).toContain('PASS w — low 18 mm:');
 expect(out.output).toContain('high 22 mm:');
 expect(out.output).toContain('PASS Post · h — low 9 mm:');
 expect(out.output).toContain('high 11 mm:');
 // Explicit custom percentage margin works too.
 const wide=await runner.runAsync('sweep bounds 25%');
 expect(wide.output).toContain('low 15 mm:');
 expect(wide.output).toContain('high 25 mm:');
});
