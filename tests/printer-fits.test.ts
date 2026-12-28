// SPDX-License-Identifier: BSD-3-Clause
// P28: fits by name, measured per printer (document version 69). The UNO case's scripts name three fits; a printer profile
// gives their values, and a second printer needs no change in the scripts. Test pieces are made like the real part.
import {beforeAll,describe,expect,it} from 'vitest';
import {readFile} from 'node:fs/promises';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {BRICK_FIT_DOCUMENT_VERSION,PRINTER_FITS,PRINTER_FITS_DOCUMENT_VERSION,activeProfile,fitValue,firstStepsGuide,compileCode,couponSource,couponValues,createCadSession,createCommandRunner,findFit,parseDocument,parsePrinterProfileJson,serializeDocument,serializePrinterProfile,starterProfiles,validateDocument} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createCodeHost} from '../apps/mcp/host.mjs';

let kernel:GeometryKernel;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:await readFile('node_modules/manifold-3d/manifold.wasm')});});
const program=(source:string)=>({version:1 as const,language:'brickwright-cad-script' as const,source,parameters:{}});
const uno=async(name:'base'|'lid')=>readFile(`examples/uno-r3-brick-case/${name}.cadcode`,'utf8');

describe('a script names a fit',()=>{
 it('on a parameter in mm, keeping its own default without a profile',()=>{
  const compiled=compileCode(program('param d: mm = 4.9 fit "Brick stud";\nparam h: mm = 2;\nreturn cylinder(d / 2, h, 64);'));
  expect(compiled.fits).toEqual({d:'Brick stud'});expect(compiled.values.d).toMatchObject({value:4.9});
  expect(()=>compileCode(program('param n: scalar = 4 fit "Brick stud";\nreturn box(n, n, n);'))).toThrow(/Only a parameter in mm can name a fit/);
  expect(()=>compileCode(program('param d: mm = 4.9 fit Brick;\nreturn box(d, d, d);'))).toThrow(/A fit is named in quotes/);
  // The UNO case's base and lid name three fits between them.
  return Promise.all([uno('base'),uno('lid')]).then(([base,lid])=>{
   expect(compileCode(program(base)).fits).toEqual({stud_diameter:'Brick stud',pin_bore:'Brick pin hole',socket_clutch:'Brick socket'});
   expect(compileCode(program(lid)).fits).toEqual({stud_diameter:'Brick stud',socket_clutch:'Brick socket'});
  });
 });
});

describe('the UNO case takes its values from a printer profile',()=>{
 it('the A1 profile gives 4.9, 5.1 and 5.1; a second printer changes the geometry, not the script; Undo goes back',async()=>{
  const base=await uno('base'),s=createCadSession(),runner=createCommandRunner(s),id=s.addCode(program(base),'base');
  // The scripts name the brick fits by their new names: document version 73.
  expect(s.state.document.version).toBe(BRICK_FIT_DOCUMENT_VERSION);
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
  const s=createCadSession(),id=s.addCode(program('param d: mm = 4.9 fit "Brick stud";\nreturn cylinder(d / 2, 2, 64);'),'Stud');
  createCommandRunner(s).run('printer add "A1" from bambu-a1-pla');
  const node=s.state.document.nodes[id];if(node.kind!=='code')throw new Error('code');
  expect(()=>s.updateCode(id,{...node.program,parameters:{d:'5.2 mm'}})).toThrow('d comes from the printer profile A1 (fit “Brick stud”); change it there.');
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
  expect(()=>runner.run('hole clearance M3 fit "Brick stud" 5')).toThrow(/There is no hole fit/);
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
  expect(couponSource(findFit('Brick pin hole')!,[5])).toMatch(/cylinder\(3\.2, 1, 64\)/);
  const s=createCadSession(),runner=createCommandRunner(s);
  runner.run('printer add "A1" from bambu-a1-pla');
  expect(runner.run('printer coupon "Brick stud"').output).toMatch(/4\.7 mm, 4\.8 mm, 4\.9 mm, 5 mm, 5\.1 mm, left to right/);
  expect(s.state.document.roots.map(r=>s.state.document.nodes[r].name)).toEqual(['Test piece · Brick stud']);
  expect(runner.run('printer pick brick-stud 5').output).toMatch(/A1: Brick stud is 5 mm \(measured \d{4}-\d{2}-\d{2}\)/);
  expect(s.state.document.printers!.profiles[0].fits['brick-stud']).toMatchObject({value:5,source:'measured'});
  expect(runner.run('printer list').output).toMatch(/Brick stud: 5 mm · measured/);
  expect(()=>runner.run('printer pick brick-stud 9')).toThrow(/takes a value near 4\.8 mm/);
 },120_000);
});

describe('over MCP and the CLI',()=>{
 it('a profile and a fit from the agent',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'cad-p28-'));const mcp=await createCodeHost({project:join(folder,'p.bcad')});
  try{
   const made=await mcp.call('cad_create_code_object',{source:'param d: mm = 4.9 fit "Brick stud";\nreturn cylinder(d / 2, 2, 64);',name:'Stud',expectedRevision:(await mcp.call('cad_get_model')).revision});
   const added=await mcp.call('cad_run_commands',{commands:'printer add "A1" from bambu-a1-pla\nprinter set "Brick stud" 4.95',expectedRevision:made.revision});
   expect(JSON.stringify(added)).toMatch(/Brick stud is 4\.95 mm/);
   const listed=await mcp.call('cad_run_commands',{commands:'printer list',expectedRevision:added.revision});
   expect(JSON.stringify(listed)).toMatch(/Brick stud: 4\.95 mm · measured/);
  }finally{await mcp.dispose();await rm(folder,{recursive:true,force:true});}
 },120_000);
});

describe('a fit set by hand',()=>{
 it('is an assumed value with a date: printer set … by-hand, listed as set by hand',()=>{
  const s=createCadSession(),runner=createCommandRunner(s),today=new Date().toISOString().slice(0,10);
  runner.run('printer add "A1" from bambu-a1-pla');s.editPrinters('Edit printer profile',settings=>{settings.profiles[0].date='2026-12-14';});
  expect(runner.run('printer set "Brick stud" 4.95 by-hand').output).toBe(`A1: Brick stud is 4.95 mm (set by hand ${today}). Every script that names it follows.`);
  expect(s.state.document.printers!.profiles[0].fits['brick-stud']).toEqual({value:4.95,source:'assumed',date:today});
  // The profile's date stays that of its last measurement.
  expect(s.state.document.printers!.profiles[0].date).toBe('2026-12-14');
  expect(runner.run('printer list').output).toContain(`Brick stud: 4.95 mm · set by hand ${today}`);
  runner.run('printer set "Brick stud" 4.9 assumed');
  expect(runner.run('printer list').output).toContain('Brick stud: 4.9 mm · assumed');
  // Saved as version 73 data (the brick fits under their new ids): a reader sees an assumed value.
  const doc=parseDocument(serializeDocument(s.state.document));expect(doc.version).toBe(BRICK_FIT_DOCUMENT_VERSION);
  expect(doc.printers!.profiles[0].fits['brick-stud']).toEqual({value:4.9,source:'assumed'});
 });
});

describe('the brick fits keep their former ids and names (before document version 73)',()=>{
 const legacy=()=>{
  // A version-69 project as saved before the rename: a profile keyed by the former ids, a script and a hole naming them.
  const s=createCadSession(),runner=createCommandRunner(s);
  s.add({kind:'box',size:[20,20,8]},{name:'Plate'});
  const stud=s.addCode(program('param d: mm = 4.8 fit "LEGO stud";\nparam p: mm = 5 fit "Technic pin";\nreturn cylinder(d / 2, 1.8, 64);'),'Stud');
  runner.run('hole clearance M3 fit "M3 loose" through 8 at 0,0,4 in Plate');
  const raw=JSON.parse(serializeDocument(s.state.document));
  raw.printers={active:'a1',profiles:[{id:'a1',name:'A1',material:'PLA',nozzleMm:.4,date:'2026-12-14',fits:{'lego-stud':{value:4.9,source:'measured',date:'2026-12-14'},'lego-socket':{value:5.1,source:'measured',date:'2026-12-14'},'technic-pin':{value:5.1,source:'measured',date:'2026-12-14'}}}]};
  for(const node of Object.values(raw.nodes) as {kind:string;standard?:{printerFit?:string}}[])if(node.kind==='hole')node.standard!.printerFit='technic-pin';
  return {raw,stud};
 };
 it('finds every former id and name, English and German, as the new fit',()=>{
  for(const [name,id] of [['lego-stud','brick-stud'],['LEGO stud','brick-stud'],['lego stud','brick-stud'],['LEGO-Noppe','brick-stud'],['lego-socket','brick-socket'],['LEGO socket','brick-socket'],['LEGO-Kupplung','brick-socket'],['technic-pin','brick-pin'],['Technic pin','brick-pin'],['Technic-Pin','brick-pin'],['Brick stud','brick-stud'],['Brick socket','brick-socket'],['Brick pin hole','brick-pin']])expect(findFit(name)?.id,name).toBe(id);
 });
 it('reads a version-69 project with the former ids: profile, script and hole keep working and the version stays',()=>{
  const {raw,stud}=legacy();expect(raw.version).toBe(PRINTER_FITS_DOCUMENT_VERSION);
  const doc=parseDocument(JSON.stringify(raw));expect(doc.version).toBe(69);
  const profile=doc.printers!.profiles[0];
  expect(fitValue(profile,findFit('Brick stud')!)).toEqual({value:4.9,source:'measured',date:'2026-12-14'});
  expect(fitValue(profile,findFit('brick-pin')!).value).toBe(5.1);
  const s=createCadSession(doc),runner=createCommandRunner(s);
  // The script's parameters take the profile's values through the former names.
  s.rename('Renamed');
  const node=s.state.document.nodes[stud];expect(node.kind==='code'&&node.program.parameters).toEqual({d:'4.9 mm',p:'5.1 mm'});
  expect(s.state.document.version).toBe(69);
  expect(runner.run('printer list').output).toMatch(/Brick stud: 4\.9 mm · measured 2026-12-14/);
  // A command with a former name still works; the value is written under the new id, the former key goes: version 73.
  runner.run('printer set "LEGO stud" 4.95 measured');
  const fits=s.state.document.printers!.profiles[0].fits;
  expect(fits['brick-stud']).toMatchObject({value:4.95});expect(fits['lego-stud']).toBeUndefined();expect(fits['lego-socket']).toMatchObject({value:5.1});
  expect(s.state.document.version).toBe(BRICK_FIT_DOCUMENT_VERSION);
  runner.run('printer pick technic-pin 5.2');expect(s.state.document.printers!.profiles[0].fits['brick-pin']).toMatchObject({value:5.2});
  expect(parseDocument(serializeDocument(s.state.document)).printers).toEqual(s.state.document.printers);
 });
 it('refuses the new ids below version 73, and a profile that holds a fit under both ids',()=>{
  const {raw}=legacy();
  const renamed={...raw,printers:{...raw.printers,profiles:[{...raw.printers.profiles[0],fits:{'brick-stud':{value:4.9,source:'measured',date:'2026-12-14'}}}]}};
  expect(()=>parseDocument(JSON.stringify(renamed))).toThrow(/version 73/);
  expect(parseDocument(JSON.stringify({...renamed,version:73})).version).toBe(73);
  const both={...raw,version:73,printers:{...raw.printers,profiles:[{...raw.printers.profiles[0],fits:{'brick-stud':{value:4.9,source:'measured'},'lego-stud':{value:4.9,source:'measured'}}}]}};
  expect(()=>parseDocument(JSON.stringify(both))).toThrow(/Invalid printer profiles: a1\./);
  const hole=structuredClone(raw);for(const node of Object.values(hole.nodes) as {kind:string;standard?:{printerFit?:string}}[])if(node.kind==='hole')node.standard!.printerFit='brick-pin';
  expect(()=>parseDocument(JSON.stringify(hole))).toThrow();
  expect(()=>parseDocument(JSON.stringify({...hole,version:73}))).not.toThrow();
 });
 it('a script naming a new brick fit makes the document version 73; one naming only a former one keeps 69',()=>{
  const old=createCadSession();old.addCode(program('param d: mm = 4.9 fit "LEGO socket";\nreturn cylinder(d / 2, 2, 64);'),'Old');expect(old.state.document.version).toBe(69);
  const now=createCadSession();now.addCode(program('param d: mm = 4.9 fit "Brick socket";\nreturn cylinder(d / 2, 2, 64);'),'New');expect(now.state.document.version).toBe(73);
  const hole=createCadSession(),runner=createCommandRunner(hole);hole.add({kind:'box',size:[20,20,8]},{name:'Plate'});
  runner.run('hole clearance M3 fit "Technic pin" through 8 at 0,0,4 in Plate');
  expect(Object.values(hole.state.document.nodes).find(n=>n.kind==='hole')).toMatchObject({standard:{printerFit:'brick-pin'}});
  expect(hole.state.document.version).toBe(73);
 });
 it('the first-steps guide kept as lego-holder in browser storage is the brick holder',()=>{
  expect(firstStepsGuide('lego-holder')?.id).toBe('brick-holder');expect(firstStepsGuide('lego-holder')?.title).toBe('A holder for brick plates');
 });
 it('serializes and imports a shared printer profile across projects (P28b)',()=>{
  const a1=starterProfiles('2026-12-18').find(p=>p.id==='bambu-a1-pla')!;
  const json=serializePrinterProfile(a1);
  const parsed=parsePrinterProfileJson(json);
  expect(parsed).toMatchObject({name:a1.name,material:'PLA',nozzleMm:0.4,date:a1.date});
  expect(parsed.fits['brick-stud']).toEqual(a1.fits['brick-stud']);
  const target=createCadSession();
  target.addPrinterProfile(parsed);
  expect(activeProfile(target.state.document)?.name).toBe(a1.name);
  expect(()=>parsePrinterProfileJson('not json')).toThrow(/Invalid printer profile file/);
  expect(()=>parsePrinterProfileJson(JSON.stringify({format:'other',version:1,profile:{}}))).toThrow(/Invalid printer profile file/);
 });
 it('supports the thread-clearance fit, its M16x3 printable coupon, and document version 111 gating',()=>{
  const fit=findFit('Thread clearance')!;
  expect(fit.id).toBe('thread-clearance');
  const values=couponValues(fit,fit.assumedMm),source=couponSource(fit,values);
  expect(values).toEqual([0.1,0.15,0.2,0.25,0.3]);
  const s=createCadSession(),runner=createCommandRunner(s);
  runner.run('printer add "A1" from bambu-a1-pla');
  const added=runner.run('printer coupon "Thread clearance"');
  expect(added.output).toMatch(/0\.1 mm, 0\.15 mm, 0\.2 mm, 0\.25 mm, 0\.3 mm/);
  expect(s.state.document.version).toBe(111);
  const couponBody=kernel.evaluate(s.state.document).bodies[0];
  expect(couponBody.volume).toBeGreaterThan(15000);
  expect(source).toContain('angle: 90');
  runner.run('printer pick thread-clearance 0.25');
  expect(s.state.document.printers!.profiles[0].fits['thread-clearance']).toMatchObject({value:0.25,source:'measured'});
  const json=serializeDocument(s.state.document);
  expect(()=>parseDocument(JSON.stringify({...JSON.parse(json),version:110}))).toThrow(/version 111/);
  const scriptOnly=createCadSession();
  scriptOnly.addCode(program('param gap: mm = 0.2 fit "Thread clearance";\nreturn box(10, 10, 10);'),'Box');
  expect(scriptOnly.state.document.version).toBe(111);
  const sj=serializeDocument(scriptOnly.state.document);
  expect(()=>parseDocument(JSON.stringify({...JSON.parse(sj),version:110}))).toThrow(/version 111/);
  s.dispose();scriptOnly.dispose();
 },120_000);
});
