// SPDX-License-Identifier: BSD-3-Clause
// P28: fits by name, measured per printer (document version 69). The UNO case's scripts name three fits; a printer profile
// gives their values, and a second printer needs no change in the scripts. Test pieces are made like the real part.
import {beforeAll,describe,expect,it} from 'vitest';
import {readFile} from 'node:fs/promises';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PRINTER_FITS,PRINTER_FITS_DOCUMENT_VERSION,compileCode,couponSource,couponValues,createCadSession,createCommandRunner,findFit,parseDocument,serializeDocument,validateDocument} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createCodeHost} from '../apps/mcp/host.mjs';

let kernel:GeometryKernel;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:await readFile('node_modules/manifold-3d/manifold.wasm')});});
const program=(source:string)=>({version:1 as const,language:'brickwright-cad-script' as const,source,parameters:{}});
const uno=async(name:'base'|'lid')=>readFile(`examples/uno-r3-lego-case/${name}.cadcode`,'utf8');

describe('a script names a fit',()=>{
 it('on a parameter in mm, keeping its own default without a profile',()=>{
  const compiled=compileCode(program('param d: mm = 4.9 fit "LEGO stud";\nparam h: mm = 2;\nreturn cylinder(d / 2, h, 64);'));
  expect(compiled.fits).toEqual({d:'LEGO stud'});expect(compiled.values.d).toMatchObject({value:4.9});
  expect(()=>compileCode(program('param n: scalar = 4 fit "LEGO stud";\nreturn box(n, n, n);'))).toThrow(/Only a parameter in mm can name a fit/);
  expect(()=>compileCode(program('param d: mm = 4.9 fit LEGO;\nreturn box(d, d, d);'))).toThrow(/A fit is named in quotes/);
  // The UNO case's base and lid name three fits between them.
  return Promise.all([uno('base'),uno('lid')]).then(([base,lid])=>{
   expect(compileCode(program(base)).fits).toEqual({stud_diameter:'LEGO stud',pin_bore:'Technic pin',socket_clutch:'LEGO socket'});
   expect(compileCode(program(lid)).fits).toEqual({stud_diameter:'LEGO stud',socket_clutch:'LEGO socket'});
  });
 });
});

describe('the UNO case takes its values from a printer profile',()=>{
 it('the A1 profile gives 4.9, 5.1 and 5.1; a second printer changes the geometry, not the script; Undo goes back',async()=>{
  const base=await uno('base'),s=createCadSession(),runner=createCommandRunner(s),id=s.addCode(program(base),'base');
  expect(s.state.document.version).toBe(PRINTER_FITS_DOCUMENT_VERSION);
  expect(s.state.document.nodes[id].kind==='code'&&s.state.document.nodes[id].program.parameters).toEqual({});
  expect(runner.run('printer add "Bambu Lab A1" from bambu-a1-pla').output).toMatch(/it is active/);
  const params=()=>{const n=s.state.document.nodes[id];return n.kind==='code'?n.program.parameters:{};};
  expect(params()).toEqual({stud_diameter:'4.9 mm',pin_bore:'5.1 mm',socket_clutch:'5.1 mm'});
  const a1=kernel.evaluate(s.state.document).bodies[0].volume;
  runner.run('printer add "Other printer" material PETG nozzle 0.6');
  expect(params()).toEqual({stud_diameter:'4.8 mm',pin_bore:'5 mm',socket_clutch:'4.9 mm'});
  const other=kernel.evaluate(s.state.document).bodies[0].volume;
  expect(other).not.toBeCloseTo(a1,1);
  const node=s.state.document.nodes[id];expect(node.kind==='code'&&node.program.source).toBe(base);
  s.undo();expect(params()).toEqual({stud_diameter:'4.9 mm',pin_bore:'5.1 mm',socket_clutch:'5.1 mm'});
  s.redo();runner.run('printer use "Bambu Lab A1"');expect(params().pin_bore).toBe('5.1 mm');
  runner.run('printer use none');expect(params()).toEqual({});
  // Saved and read back; an older version is refused.
  const doc=parseDocument(serializeDocument(s.state.document));expect(doc.printers).toEqual(s.state.document.printers);
  expect(()=>validateDocument({...doc,version:68})).toThrow(/version 69/);
 },120_000);
 it('refuses a hand-set value for a parameter the profile gives, naming where to change it',()=>{
  const s=createCadSession(),id=s.addCode(program('param d: mm = 4.9 fit "LEGO stud";\nreturn cylinder(d / 2, 2, 64);'),'Stud');
  createCommandRunner(s).run('printer add "A1" from bambu-a1-pla');
  const node=s.state.document.nodes[id];if(node.kind!=='code')throw new Error('code');
  expect(()=>s.updateCode(id,{...node.program,parameters:{d:'5.2 mm'}})).toThrow('d comes from the printer profile A1 (fit “LEGO stud”); change it there.');
 });
});

describe('a standard hole takes a printer fit',()=>{
 it('M3 loose: the assumed 3.4 mm without a profile, then the profile value, which it follows',()=>{
  const s=createCadSession(),runner=createCommandRunner(s);s.add({kind:'box',size:[20,20,5]},{name:'Plate'});
  runner.run('hole clearance M3 fit "M3 loose" through 5 at 0,0,2.5 in Plate');
  const hole=()=>Object.values(s.state.document.nodes).find(n=>n.kind==='hole')!;
  expect(hole()).toMatchObject({diameter:3.4,standard:{type:'clearance',thread:'M3',printerFit:'m3-loose'}});
  runner.run('printer add "A1" from generic-pla');runner.run('printer set "M3 loose" 3.3');
  expect(hole()).toMatchObject({diameter:3.3});
  expect(s.state.document.version).toBe(PRINTER_FITS_DOCUMENT_VERSION);
  expect(()=>runner.run('hole tapped M3 fit "M3 loose" 5')).toThrow(/Only a clearance hole takes a printer fit/);
  expect(()=>runner.run('hole clearance M3 fit "LEGO stud" 5')).toThrow(/There is no hole fit/);
 });
});

describe('test pieces',()=>{
 it('are made like the real part, build as closed solids, and the one picked goes into the profile as measured',async()=>{
  // The plays of joints have test pieces of their own (tests/print-joints.test.ts).
  for(const fit of PRINTER_FITS.filter(f=>f.kind!=='play')){
   const values=couponValues(fit,fit.assumedMm),source=couponSource(fit,values);
   expect(values).toHaveLength(fit.coupon.count);expect(values[Math.floor(values.length/2)]).toBeCloseTo(fit.assumedMm,6);
   expect(source).toContain(`, ${fit.coupon.sides})`);
   const s=createCadSession();s.addCode(program(source),fit.name);
   const body=kernel.evaluate(s.state.document).bodies[0];
   expect(body.volume,fit.name).toBeGreaterThan(0);
  }
  expect(couponSource(findFit('Technic pin')!,[5])).toMatch(/cylinder\(3\.2, 1, 64\)/);
  const s=createCadSession(),runner=createCommandRunner(s);
  runner.run('printer add "A1" from bambu-a1-pla');
  expect(runner.run('printer coupon "LEGO stud"').output).toMatch(/4\.7 mm, 4\.8 mm, 4\.9 mm, 5 mm, 5\.1 mm, left to right/);
  expect(s.state.document.roots.map(r=>s.state.document.nodes[r].name)).toEqual(['Test piece · LEGO stud']);
  expect(runner.run('printer pick lego-stud 5').output).toMatch(/A1: LEGO stud is 5 mm \(measured \d{4}-\d{2}-\d{2}\)/);
  expect(s.state.document.printers!.profiles[0].fits['lego-stud']).toMatchObject({value:5,source:'measured'});
  expect(runner.run('printer list').output).toMatch(/LEGO stud: 5 mm · measured/);
  expect(()=>runner.run('printer pick lego-stud 9')).toThrow(/takes a value near 4\.8 mm/);
 },120_000);
});

describe('over MCP and the CLI',()=>{
 it('a profile and a fit from the agent',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'cad-p28-'));const mcp=await createCodeHost({project:join(folder,'p.bcad')});
  try{
   const made=await mcp.call('cad_create_code_object',{source:'param d: mm = 4.9 fit "LEGO stud";\nreturn cylinder(d / 2, 2, 64);',name:'Stud',expectedRevision:(await mcp.call('cad_get_model')).revision});
   const added=await mcp.call('cad_run_commands',{commands:'printer add "A1" from bambu-a1-pla\nprinter set "LEGO stud" 4.95',expectedRevision:made.revision});
   expect(JSON.stringify(added)).toMatch(/LEGO stud is 4\.95 mm/);
   const listed=await mcp.call('cad_run_commands',{commands:'printer list',expectedRevision:added.revision});
   expect(JSON.stringify(listed)).toMatch(/LEGO stud: 4\.95 mm · measured/);
  }finally{await mcp.dispose();await rm(folder,{recursive:true,force:true});}
 },120_000);
});

describe('a fit set by hand',()=>{
 it('is an assumed value with a date: printer set … by-hand, listed as set by hand',()=>{
  const s=createCadSession(),runner=createCommandRunner(s),today=new Date().toISOString().slice(0,10);
  runner.run('printer add "A1" from bambu-a1-pla');s.editPrinters('Edit printer profile',settings=>{settings.profiles[0].date='2026-12-14';});
  expect(runner.run('printer set "LEGO stud" 4.95 by-hand').output).toBe(`A1: LEGO stud is 4.95 mm (set by hand ${today}). Every script that names it follows.`);
  expect(s.state.document.printers!.profiles[0].fits['lego-stud']).toEqual({value:4.95,source:'assumed',date:today});
  // The profile's date stays that of its last measurement.
  expect(s.state.document.printers!.profiles[0].date).toBe('2026-12-14');
  expect(runner.run('printer list').output).toContain(`LEGO stud: 4.95 mm · set by hand ${today}`);
  runner.run('printer set "LEGO stud" 4.9 assumed');
  expect(runner.run('printer list').output).toContain('LEGO stud: 4.9 mm · assumed');
  // Saved as version 69 data: a reader of version 69 sees an assumed value.
  const doc=parseDocument(serializeDocument(s.state.document));expect(doc.version).toBe(69);
 });
});
