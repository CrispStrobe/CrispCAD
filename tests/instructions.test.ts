// SPDX-License-Identifier: BSD-3-Clause
// Building instructions (P35, document version 66): LDraw steps and sub-models kept on import, the parts
// list grouped by part and colour with open parts, steps ordered by hand, credits, and the booklet PDF.
import {beforeAll,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {unzlibSync} from 'fflate';
import {INSTRUCTIONS_DOCUMENT_VERSION,billOfMaterials,createCadSession,createCommandRunner,createDocument,identityTransform,mergeSteps,moveStep,parseDocument,planBooklet,putBodies,removeStep,serializeDocument,setLocale,stepsFromModel,validateDocument} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {bookletPdf,createGeometryKernel,entriesLdrawLibrary,formatLdrawReport,ldrawImport,rasterize} from '@brickwright/cad-geometry';
import {gapParts,libraryFiles} from './ldraw-fixture-writer.js';

let kernel:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});
const library=()=>entriesLdrawLibrary(Object.entries({...libraryFiles(),...gapParts()}),'fixture',{date:'2026-01-31'});
const at=(x:number,part:string,colour=4)=>`1 ${colour} ${x} 0 0 1 0 0 0 1 0 0 0 1 ${part}`;
/** A model in steps: two bricks, then a wheel built twice and added, a one-part sub-model, a shortcut and an open sleeve. */
const mpd=()=>['0 FILE main.ldr','0 Test Car','0 Name: main.ldr','0 Author: Kit Maker [kit]','0 !LICENSE Licensed under CC BY 4.0 : see CAreadme.txt',
 at(0,'9001.dat'),at(60,'9001.dat'),'0 STEP',at(0,'wheel.ldr',16).replace('1 16 0','1 16 0'),at(120,'wheel.ldr',16),'0 STEP',at(200,'single.ldr',16),at(300,'9003.dat',71),'0 STEP',at(400,'9109.dat',71),'0 STEP','0 NOFILE',
 '0 FILE wheel.ldr','0 Wheel','0 Name: wheel.ldr','0 Author: Kit Maker [kit]','0 !LICENSE Licensed under CC BY 4.0 : see CAreadme.txt',at(0,'9001.dat',71),'0 STEP',at(0,'9002.dat',15),'0 STEP','0 NOFILE',
 '0 FILE single.ldr','0 Single','0 Name: single.ldr','0 Author: Kit Maker [kit]','0 !LICENSE Licensed under CC BY 4.0 : see CAreadme.txt',at(0,'9001.dat',14),'0 NOFILE'].join('\r\n');
async function imported(text=mpd(),name='car.mpd'){
 const {fragment,report}=await ldrawImport(library(),{name,text},{date:'2026-12-15'});
 const session=createCadSession();session.insert(fragment,[0,0,0],{label:'Import LDraw model'});
 return {session,report,fragment};
}
const nameOf=(doc:CadDocument,id:string)=>doc.nodes[id].name;

describe('LDraw steps on import',()=>{
 it('keeps the file’s steps, sub-models as sub-assemblies built before the step that adds them, part numbers and colours',async()=>{
  const {session,report,fragment}=await imported(),doc=session.state.document,b=doc.instructions!;
  expect(fragment.version).toBe(INSTRUCTIONS_DOCUMENT_VERSION);expect(doc.version).toBe(66);
  expect(report).toMatchObject({steps:6,subassemblies:1});
  expect(formatLdrawReport(report)).toContain('Building steps: 6 in the file, 1 sub-assemblies');
  // Steps: 1 two bricks; the wheel's two steps; 2 the wheel added (twice); 3 the single part and the shortcut's two blocks; 4 the sleeve.
  expect(b.steps.map(s=>[s.bodies.length,s.sub?'wheel':'',s.add?.length??0])).toEqual([[2,'',0],[1,'wheel',0],[1,'wheel',0],[0,'',1],[3,'',0],[1,'',0]]);
  expect(b.subassemblies).toMatchObject([{name:'Wheel',count:2}]);expect(b.subassemblies![0].copies).toHaveLength(2);
  // Every body has its part and colour; the shortcut 9003 is its two blocks, the one-part sub-model its brick.
  const tags=Object.values(b.parts!);expect(tags).toHaveLength(10);
  expect(tags.filter(p=>p.part==='9001'&&p.colour==='4')).toHaveLength(2);
  expect(b.parts![b.steps[0].bodies[0]]).toMatchObject({part:'9001',colour:'4',title:'Test Block 1 x 2'});
  expect(b.parts![b.steps[5].bodies[0]]).toMatchObject({part:'9109',colour:'71'});
  expect(round(doc).instructions).toEqual(b);
 });
 it('makes one step of a model without steps and counts its non-empty steps',async()=>{
  const {session,report}=await imported(['0 Flat','0 Name: flat.ldr',at(0,'9001.dat'),'0 STEP','0 STEP',at(60,'9001.dat')].join('\n'),'flat.ldr');
  expect(session.state.document.instructions!.steps.map(s=>s.bodies.length)).toEqual([1,1]);expect(report.steps).toBe(2);
  const flat=await imported(['0 Flat','0 Name: flat.ldr',at(0,'9001.dat'),at(60,'9002.dat')].join('\n'),'flat.ldr');
  expect(flat.session.state.document.instructions!.steps.map(s=>s.bodies.length)).toEqual([2]);expect(flat.report.steps).toBe(0);
  // A single library part gets no steps, but keeps its part number and colour (P35b) for parts grouping.
  const part=await ldrawImport(library(),{part:'9001'});expect(part.fragment.instructions!.steps).toEqual([]);expect(Object.values(part.fragment.instructions!.parts!)[0]).toMatchObject({part:'9001'});expect(part.fragment.version).toBe(66);
 });
});
const round=(doc:CadDocument)=>parseDocument(serializeDocument(doc));

describe('Parts list',()=>{
 it('groups equal parts by part and colour wherever they stand, and counts open parts',async()=>{
  const {session}=await imported(),doc=session.state.document,booklet=planBooklet(doc);
  const rows=Object.fromEntries(booklet.parts.map(r=>[`${r.part}/${r.colour}`,r.quantity]));
  expect(rows).toEqual({'9001/4':2,'9001/71':4,'9002/15':2,'9001/14':1,'9109/71':1});
  expect(booklet.parts.find(r=>r.part==='9109')).toMatchObject({open:true,name:'Test Sleeve'});
  // The bill of materials: one row per part and colour, the open sleeve included without a volume.
  const volumes=new Map(kernel.evaluate(doc).bodies.filter(b=>!b.reference).map(b=>[b.id,b.volume]));
  const bom=billOfMaterials(doc,volumes);
  expect(bom.rows.map(r=>[r.ldraw?.part,r.ldraw?.colour,r.quantity,!!r.open])).toEqual([['9001','4',2,false],['9001','71',4,false],['9002','15',2,false],['9001','14',1,false],['9109','71',1,true]]);
  expect(bom.totalQuantity).toBe(10);
 });
 it('counts the parts of one step, one build of a sub-assembly, and its copies once in the whole list',async()=>{
  const {session}=await imported(),booklet=planBooklet(session.state.document);
  expect(booklet.steps.map(s=>[s.number,s.fresh.length,s.drawn.length,s.parts.reduce((n,r)=>n+r.quantity,0),s.adds.length])).toEqual([[1,2,2,2,0],[2,1,1,1,0],[3,1,2,1,0],[4,4,6,0,1],[5,3,9,3,0],[6,1,10,1,0]]);
  expect(booklet.steps[1].sub).toMatchObject({name:'Wheel',count:2});
  expect(booklet.unplaced).toEqual([]);expect(booklet.warnings).toEqual([]);
 });
});

describe('Steps by hand',()=>{
 it('reorders, fills, joins and removes steps, one Undo step each, and keeps sub-assemblies consistent',async()=>{
  const {session}=await imported(),run=createCommandRunner(session);
  const first=session.state.document.instructions!.steps.map(s=>s.id);
  expect(run.run('steps move 6 to 1').output).toContain('Step 6 is step 1 now.');
  expect(session.state.document.instructions!.steps[0].id).toBe(first[5]);
  session.undo();expect(session.state.document.instructions!.steps.map(s=>s.id)).toEqual(first);
  // Two loose bricks into step 6; a new step 7 with the first brick.
  const [a,b2]=session.state.document.instructions!.steps[0].bodies;
  run.run(`steps put ${a} in 6`);let steps=session.state.document.instructions!.steps;
  expect(steps[0].bodies).toEqual([b2]);expect(steps[5].bodies).toContain(a);
  run.run(`steps add ${a}`);steps=session.state.document.instructions!.steps;expect(steps).toHaveLength(7);expect(steps[6].bodies).toEqual([a]);
  expect(()=>run.run('steps merge 1')).toThrow(/different things/);
  run.run('steps merge 6');expect(session.state.document.instructions!.steps).toHaveLength(6);
  run.run('steps remove 1');expect(planBooklet(session.state.document).unplaced).toEqual([b2]);
  expect(run.run('steps').output).toMatch(/In no step: Test Block 1 x 2 \(9001\)/);
  // Removing the wheel's steps leaves its copies, which the step still adds whole.
  run.run('steps remove 2');run.run('steps remove 1');
  const left=session.state.document.instructions!;expect(left.subassemblies).toHaveLength(1);expect(left.steps[0].add).toHaveLength(1);
  // Deleting bodies takes them out of their steps; a step with nothing left goes.
  session.remove(left.steps.at(-1)!.bodies);expect(session.state.document.instructions!.steps.every(s=>s.bodies.length||s.add?.length)).toBe(true);
  run.run('steps clear');expect(session.state.document.instructions!.steps).toEqual([]);expect(session.state.document.instructions!.parts).toBeDefined();
 });
 it('makes steps for an own assembly from its order, by body, group or all at once',()=>{
  const session=createCadSession(),base=session.add({kind:'box',size:[80,60,10]},{name:'Base'}),board=session.add({kind:'box',size:[68,53,2]},{name:'Board',transform:{...identityTransform(),position:[0,0,12]}}),lid=session.add({kind:'box',size:[80,60,3]},{name:'Lid',transform:{...identityTransform(),position:[0,0,30]}});
  const run=createCommandRunner(session);
  run.run('steps new');expect(session.state.document.instructions!.steps.map(s=>s.bodies)).toEqual([[base],[board],[lid]]);expect(session.state.document.version).toBe(66);
  run.run('steps move 3 to 2');expect(session.state.document.instructions!.steps.map(s=>s.bodies)).toEqual([[base],[lid],[board]]);
  run.run('steps new --per all');expect(session.state.document.instructions!.steps.map(s=>s.bodies)).toEqual([[base,board,lid]]);
  expect(stepsFromModel(session.state.document,'group',()=>'x').steps).toHaveLength(3);
  // Pure helpers say what is wrong.
  const doc=session.state.document;
  expect(()=>moveStep(doc.instructions!,1,4)).toThrow(/There are 1 steps/);expect(()=>putBodies(doc,['nope'],1,{newId:()=>'n'})).toThrow(/Unknown body/);
  expect(()=>mergeSteps(doc,1)).toThrow(/Give a step/);expect(removeStep(doc,1)).toBeUndefined();
 });
 it('refuses instructions that name missing bodies, put a body twice, or come with an older version',()=>{
  const doc=createDocument('x');doc.version=66;doc.nodes.a={id:'a',name:'A',color:'#ffffff',transform:identityTransform(),kind:'box',size:[1,1,1]};doc.roots=['a'];
  expect(()=>validateDocument({...doc,instructions:{version:1,steps:[{id:'s',bodies:['a','a']}]}})).toThrow(/two steps/);
  expect(()=>validateDocument({...doc,instructions:{version:1,steps:[{id:'s',bodies:['b']}]}})).toThrow(/not in the model/);
  expect(()=>validateDocument({...doc,version:65,instructions:{version:1,steps:[{id:'s',bodies:['a']}]}})).toThrow(/version 66/);
  expect(()=>validateDocument({...doc,instructions:{version:1,steps:[{id:'s',bodies:['a'],extra:1}]}})).toThrow(/bad step/);
  expect(validateDocument({...doc,instructions:{version:1,steps:[{id:'s',bodies:['a']}],parts:{a:{part:'3001',colour:'4'}}}}).instructions!.parts!.a.part).toBe('3001');
 });
});

describe('Credits and the booklet',()=>{
 it('names the model’s authors and the library parts’ authors with their licences',async()=>{
  const {session}=await imported(),credits=planBooklet(session.state.document).credits;
  expect(credits.find(c=>c.kind==='model')).toMatchObject({authors:['Kit Maker [kit]'],licence:'CC-BY-4.0'});
  expect(credits.find(c=>c.kind==='library')).toMatchObject({title:'LDraw.org Parts Library',licence:'CC-BY-4.0',authors:expect.arrayContaining(['Part Maker [maker]'])});
 });
 // The booklet draws every page in software (about 1 s on an idle Mac, past 5 s at load 60): a longer limit, not a smaller model,
 // because the six steps with a sub-assembly are what is tested.
 it('writes a PDF: cover, parts, one page per step, credits; in German when asked',async()=>{
  const {session}=await imported(),doc=session.state.document,meshes=kernel.evaluate(doc).bodies;
  let calls=0;
  const {pdf,pages,booklet}=bookletPdf(doc,meshes,{locale:'de',dpi:72,title:'Testauto',progress:()=>calls++});
  expect(pages).toBe(1+1+booklet.steps.length+1);expect(calls).toBe(pages);
  const text=new TextDecoder('latin1').decode(pdf);
  expect(text.startsWith('%PDF-1.4')).toBe(true);expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  expect(text.match(/\/Type \/Page /g)).toHaveLength(pages);
  const hex=(s:string)=>[...s].map(c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
  for(const word of ['Bauanleitung','Teile','Baugruppe: Wheel  2×','Nachweise','Kit Maker [kit]','Testauto'])expect(text).toContain(hex(word));
  // The xref offsets point at their objects.
  const xref=Number(/startxref\n(\d+)/.exec(text)![1]),offsets=text.slice(xref).split('\n').slice(3).filter(l=>/^\d{10} 00000 n/.test(l)).map(l=>Number(l.slice(0,10)));
  offsets.forEach((o,i)=>expect(text.slice(o,o+12)).toMatch(new RegExp(`^${i+1} 0 obj`)));
  // Pictures are Flate-compressed RGB.
  const image=/\/Width (\d+) \/Height (\d+) [^>]*\/Length (\d+) >>\nstream\n/.exec(text)!,start=image.index+image[0].length;
  expect(unzlibSync(pdf.subarray(start,start+Number(image[3]))).length).toBe(Number(image[1])*Number(image[2])*3);
  setLocale('en');
 },60_000);
 it('draws new parts with a rim, earlier ones paler, and outlines',()=>{
  const cube=(x:number)=>{const p:number[]=[];for(let i=0;i<8;i++)p.push(x+(i&1?10:0),i&2?10:0,i&4?10:0);return p;};
  const faces=[0,2,1,1,2,3,4,5,6,5,7,6,0,1,4,1,5,4,2,6,3,3,6,7,0,4,2,2,4,6,1,3,5,3,7,5];
  const img=rasterize([{id:'a',positions:cube(0),indices:faces,color:'#c91a09',style:'old'},{id:'b',positions:cube(20),indices:faces,color:'#c91a09',style:'new'}],{eye:[0,-1,0.6]},{width:120,height:60,background:'#ffffff',highlight:'#00ff00'});
  const px=(x:number,y:number)=>[...img.subarray((y*120+x)*3,(y*120+x)*3+3)];
  let rim=0,dark=0;for(let i=0;i<img.length;i+=3){if(img[i+1]>200&&img[i]<80)rim++;if(img[i]<60&&img[i+1]<60&&img[i+2]<60)dark++;}
  expect(rim).toBeGreaterThan(20);expect(dark).toBeGreaterThan(20);expect(px(0,0)).toEqual([255,255,255]);
 });
 it('refuses a booklet without steps, and one of non-commercial sources until the user confirms',async()=>{
  const session=createCadSession();session.add({kind:'box',size:[10,10,10]},{name:'Box'});
  expect(()=>bookletPdf(session.state.document,kernel.evaluate(session.state.document).bodies)).toThrow(/no building steps/);
  const run=createCommandRunner(session);run.run('steps new');run.run('licence all CC-BY-NC-4.0 --title "Mine" --author Ada');
  expect(()=>bookletPdf(session.state.document,kernel.evaluate(session.state.document).bodies,{dpi:72})).toThrow(/non-commercial/i);
  expect(bookletPdf(session.state.document,kernel.evaluate(session.state.document).bodies,{dpi:72,nonCommercial:true}).pages).toBe(4);
 },60_000);
 it('P35b: ROTSTEP turns, per-step views, 2-up pages, placement arrows, sub-assembly callout and single-part numbers',async()=>{
  // 1. ROTSTEP in LDraw sets per-step view (document version 74) and draws a Turned badge.
  const rotMpd=[
   '0 FILE rot.ldr','0 Rotated model','0 Name: rot.ldr','0 Author: Kit Maker [kit]','0 !LICENSE Redistributable under CCAL version 2.0 : see CAreadme.txt',
   '1 4 0 0 0 1 0 0 0 1 0 0 0 1 9001.dat',
   '0 ROTSTEP 0 180 0 REL',
   '1 1 0 -24 0 1 0 0 0 1 0 0 0 1 9001.dat',
   '0 ROTSTEP END',
   '1 14 20 -24 0 1 0 0 0 1 0 0 0 1 9001.dat',
  ].join('\n');
  const rotRead=await ldrawImport(library(),{name:'rot.ldr',text:rotMpd});
  expect(rotRead.fragment.version).toBe(74);
  expect(rotRead.fragment.instructions!.steps[0].view).toBeDefined();
  expect(rotRead.fragment.instructions!.steps[1].view).toBeUndefined();

  // 2. Single library part inserted by hand keeps its LDraw part number & colour for parts grouping.
  const single=await ldrawImport(library(),{part:'9001.dat'},{colour:'4'});
  expect(single.fragment.instructions?.parts).toBeDefined();
  expect(Object.values(single.fragment.instructions!.parts!)[0]).toMatchObject({part:'9001',colour:'4'});

  // 3. steps view command, 2-up small steps on one page, and placement arrow in the booklet PDF.
  const session=createCadSession();
  session.add({kind:'box',size:[20,20,8]},{name:'Base'});
  session.add({kind:'box',size:[10,10,8]},{name:'Mid',transform:{position:[0,0,8],rotation:[0,0,0],scale:[1,1,1]}});
  session.add({kind:'box',size:[8,8,8]},{name:'Top',transform:{position:[0,0,16],rotation:[0,0,0],scale:[1,1,1]}});
  const run=createCommandRunner(session);
  run.run('steps new');
  run.run('steps view 2 back');
  expect(session.state.document.version).toBe(74);
  expect(session.state.document.instructions!.steps[1].view).toEqual({eye:[0,1,0.25],up:[0,0,1]});
  const meshes=kernel.evaluate(session.state.document).bodies;
  const onePer=bookletPdf(session.state.document,meshes,{dpi:72,stepsPerPage:1});
  const twoPer=bookletPdf(session.state.document,meshes,{dpi:72,stepsPerPage:'auto'});
  // Cover + parts + 2 step pages (steps 1&2 paired, step 3 alone) + credits = 5 pages vs 6 pages for 1-up.
  expect(onePer.pages).toBe(6);
  expect(twoPer.pages).toBe(5);
  // Resetting a step view works in one Undo step.
  run.run('steps view 2 default');
  expect(session.state.document.instructions!.steps[1].view).toBeUndefined();
 },60_000);
});
