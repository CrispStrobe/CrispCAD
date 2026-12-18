// SPDX-License-Identifier: BSD-3-Clause
// Sheet metal (document version 61): plates, flanges, folds, cut-outs and the flat pattern, on the exact kernel.
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,exactFeatureKey,parseDocument,serializeDocument,staleExactFeatures,validateDocument} from '@brickwright/cad-core';
import type {CadDocument,CadSession,ExactCommandHost,ExactCommandRequest,FlatPatternReport} from '@brickwright/cad-core';
import {exactKernelIdentity} from '@brickwright/cad-exact';
import {createExactBackend,createInThreadExactHost,lowerDocumentBody} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let backend:ExactBackend;const host:ExactCommandHost=createInThreadExactHost();
beforeAll(async()=>{backend=await createExactBackend();});
const make=()=>{const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),runner=createCommandRunner(session,{exact:host});return {session,run:async(line:string)=>(await runner.runAsync(line)).output!,file:async(line:string)=>(await runner.runAsync(line)).file!};};
const root=(session:CadSession)=>session.state.document.roots[0];
const named=(session:CadSession,name:string)=>Object.values(session.state.document.nodes).find(n=>n.name===name)!;
/** The number the edges command gives the straight edge with this middle. */
async function edgeAt(session:CadSession,middle:readonly number[]):Promise<number>{
 const result=await host.run({operation:'edges',document:session.state.document,bodies:[root(session)]});
 if(result.operation!=='edges')throw new Error('edges');
 const found=result.bodies[0].edges.find(e=>middle.every((v,i)=>Math.abs((e.points[0][i]+e.points.at(-1)![i])/2-v)<1e-6));
 if(!found)throw new Error(`no edge at ${middle}`);
 return found.number;
}
const flat=async(session:CadSession,extra:Partial<NonNullable<ExactCommandRequest['flat']>>={}):Promise<FlatPatternReport>=>{
 const result=await host.run({operation:'flat-pattern',document:session.state.document,bodies:[root(session)],flat:extra});
 if(result.operation!=='flat-pattern')throw new Error('flat');
 return result.bodies[0];
};
const volume=(session:CadSession)=>backend.measure(session.state.document).bodies[0].volume;
const allowance=(angle:number,radius:number,k:number,t:number)=>angle*Math.PI/180*(radius+k*t);
/** The reference part: 100 × 60 × 2 with two 25 mm flanges, inside radius 3, K 0.44. */
async function channel(){
 const made=make();
 await made.run('sheetmetal plate 100x60x2 --radius 3');
 await made.run(`sheetmetal flange 25 --position edge edges ${await edgeAt(made.session,[50,0,2])} ${await edgeAt(made.session,[-50,0,2])}`);
 return made;
}
const faceNames=(doc:CadDocument)=>backend.faces(doc,doc.roots).bodies[0].faces;

describe('the reference part',()=>{
 it('unfolds to the length the formula gives and has the bent volume',async()=>{
  const {session,run}=await channel(),report=await flat(session);
  expect(report.size[0]).toBeCloseTo(100+2*(25-3-2)+2*allowance(90,3,.44,2),9);
  expect(Math.abs(report.size[0]-152.1893794959284)).toBeLessThan(1e-6);
  expect(report.size[1]).toBeCloseTo(60,9);expect(report.thickness).toBeCloseTo(2,9);
  expect(report.area).toBeCloseTo(report.size[0]*60,6);
  expect(volume(session)).toBeCloseTo(18307.96447,4);
  expect(report.bends).toHaveLength(2);
  for(const bend of report.bends){expect(bend).toMatchObject({name:'Flange',angle:90,radius:3,kFactor:.44,kSource:'feature',direction:'up'});expect(bend.allowance).toBeCloseTo(6.0946897,6);}
  expect(report.overlaps).toEqual([]);
  expect(session.state.document.version).toBe(61);
  expect(await run('sheetmetal flat')).toContain('flat 152.189379 × 60 mm');
 },60000);
 it('is undone in one step, saved, opened and pasted with its meshes',async()=>{
  const {session}=await channel(),doc=session.state.document;
  expect(staleExactFeatures(doc)).toEqual([]);
  const opened=parseDocument(serializeDocument(doc));expect(opened.nodes).toEqual(doc.nodes);
  const copy=createCadSession(opened);copy.select([root(copy)]);const fragment=copy.fragment();copy.insert(fragment,[200,0,0]);
  expect(copy.state.document.roots).toHaveLength(2);expect(staleExactFeatures(copy.state.document)).toEqual([]);
  expect(backend.measure(copy.state.document).bodies[1].volume).toBeCloseTo(18307.96447,4);
  session.undo();expect(Object.values(session.state.document.nodes).filter(n=>n.kind==='exact-feature')).toHaveLength(1);
  session.undo();expect(session.state.document.roots).toEqual([]);expect(session.state.document.sketches??{}).toEqual({});
 },60000);
 it('is refused in a document of an older version',async()=>{
  const {session}=await channel();expect(()=>validateDocument({...session.state.document,version:60})).toThrow();
 },60000);
 it('keeps its shape and bends in STEP, but not the K-factor, which is then said to be assumed',async()=>{
  const {session}=await channel(),{step}=backend.exportStep(session.state.document),k=backend.kernel;
  k.scope(()=>{const back=k.importStep(step);expect(k.volume(back)).toBeCloseTo(18307.96447,4);expect(k.sheetMetal.bends(back)).toHaveLength(2);});
  const imported=make(),read=await host.run({operation:'import-step',document:imported.session.state.document,bodies:[],step:{name:'a.step',bytes:new TextEncoder().encode(step)}});
  if(read.operation!=='import-step')throw new Error('import');
  imported.session.withKernel(read.kernel,()=>imported.session.addExactBodies(read.bodies.map(b=>({name:b.name,color:null,body:{...b.body!,origin:{file:'a.step',sha256:'0'.repeat(64),bytes:1,body:1,bodies:1}}}))));
  const report=await flat(imported.session,{kFactor:.3});
  expect(report.size[0]).toBeCloseTo(140+2*allowance(90,3,.3,2),6);expect(report.bends[0]).toMatchObject({kSource:'assumed',kFactor:.3});
  expect(await imported.run(`sheetmetal flat ${root(imported.session)}`)).toContain('assumed');
 },60000);
});

describe('K-factor and radius',()=>{
 it('takes them from the sheet, lets a bend have its own, and shows what DIN 6935 gives',async()=>{
  const {session,run}=make();
  await run('sheetmetal plate 100x60x2 --radius 1 --k din6935');
  const right=await edgeAt(session,[50,0,2]),left=await edgeAt(session,[-50,0,2]);
  await run(`sheetmetal flange 25 --position edge edges ${right}`);void left;
  await run(`sheetmetal flange 25 --radius 3 --k 0.3 --position edge edges ${await edgeAt(session,[-50,0,2])}`);
  const report=await flat(session),din=report.bends.find(b=>b.kSource==='din6935')!,own=report.bends.find(b=>b.kSource==='feature')!;
  expect(din.kFactor).toBeCloseTo(.2497425,6);expect(din.allowance).toBeCloseTo(2.3553855,6);
  expect(own.allowance).toBeCloseTo(allowance(90,3,.3,2),9);
  expect(report.size[0]).toBeCloseTo(100+(25-3)+(25-5)+2.3553855334895+allowance(90,3,.3,2),6);
  const text=await run('sheetmetal flat');expect(text).toContain('K 0.2497 (DIN 6935)');
 },60000);
 it('follows parameters and recomputes',async()=>{
  const {session,run}=make();
  const design=(r:number,a:number,l:number)=>({version:1 as const,bindings:[],parameters:{r:{expression:`${r}`,unit:'mm' as const},a:{expression:`${a}`,unit:'deg' as const},l:{expression:`${l}`,unit:'mm' as const}}});
  session.setParametric(design(3,90,25));
  await run('sheetmetal plate 100x60x2 --radius r');
  await run(`sheetmetal flange l --angle a --position edge edges ${await edgeAt(session,[50,0,2])}`);
  session.setParametric(design(4,60,30));expect(staleExactFeatures(session.state.document)).toHaveLength(2);
  await run('recompute exact all');expect(staleExactFeatures(session.state.document)).toEqual([]);
  expect((await flat(session)).size[0]).toBeCloseTo(100+30-6*Math.tan(Math.PI/6)+allowance(60,4,.44,2),9);
 },60000);
});

describe('cut-outs stay where they are on their flange',()=>{
 it('when angle, radius or K-factor of the bend change',async()=>{
  const {session,run}=await channel(),flange=named(session,'Flange').id,outside=`${flange}:gfo0`;
  await run(`sheetmetal cut --circle 6 --at -18,15 --on ${outside}`);
  const hole=()=>faceNames(session.state.document).find(f=>f.surface==='cylinder'&&Math.abs(f.radius!-3)<1e-9&&f.name.startsWith(named(session,'Cut-out').id))!;
  // X as on the plate, 15 mm from its outer corner: at x = 55, y = -18, z = 15.
  expect(hole().axis!.origin[1]).toBeCloseTo(-18,6);expect(hole().axis!.origin[2]).toBeCloseTo(15,6);
  const area=(await flat(session)).area;
  for(const [change,angle,radius] of [['--angle 45',45,3],['--angle 120',120,3],['--angle 100 --radius 5',100,5],['--angle 90 --k 0.3',90,5]] as const){
   await run(`sheetmetal edit ${flange} ${change}`);
   expect(staleExactFeatures(session.state.document)).toEqual([]);
   const a=angle*Math.PI/180,corner=[50+(radius+2)*Math.tan(a/2),-18,0],{origin,direction}=hole().axis!;
   const place=[corner[0]+15*Math.cos(a),-18,15*Math.sin(a)],d=place.map((v,i)=>v-origin[i]),along=d.reduce((s,v,i)=>s+v*direction[i],0);
   expect(Math.hypot(...d.map((v,i)=>v-along*direction[i]))).toBeLessThan(1e-6);
   const report=await flat(session),cut=100+2*(25-(radius+2)*Math.tan(a/2))+2*allowance(angle,radius,change.includes('--k')?.3:.44,2);
   expect(report.size[0]).toBeCloseTo(cut,6);expect(report.area).toBeCloseTo(cut*60-Math.PI*9,6);
  }
  expect(area).toBeCloseTo(152.1893794959284*60-Math.PI*9,6);
 },120000);
 it('also when the flange got longer, and a step that no longer fits changes nothing',async()=>{
  const {session,run}=await channel(),flange=named(session,'Flange').id;
  await run(`sheetmetal cut --rect 20x6 --at 0,18 --on ${flange}:gfi0`);
  await run(`sheetmetal edit ${flange} --length 40`);expect((await flat(session)).size[0]).toBeCloseTo(182.1893794959284,6);
  const before=session.state;
  await expect(run(`sheetmetal edit ${flange} --radius 14`)).rejects.toThrow('reaches into the bend of Flange');
  expect(session.state.document).toBe(before.document);expect(session.state.canRedo).toBe(false);
  session.undo();expect((await flat(session)).size[0]).toBeCloseTo(152.1893794959284,6);
 },60000);
 it('takes the shape of a sketch, turned, with islands',async()=>{
  const {session,run}=await channel();
  session.addSketch({kind:'region',id:'r',loops:[{kind:'outline',id:'o',points:[[-8,-8],[8,-8],[8,8],[-8,8]]},{kind:'circle',id:'c',center:[0,0],radius:20,segments:48}]} as never,{name:'Frame'});
  session.addSketch({kind:'outline',id:'t',points:[[-10,-4],[10,-4],[0,12]]} as never,{name:'Triangle'});
  await run(`sheetmetal cut ${root(session)} --sketch Triangle --turn 30 --at 5,5`);
  expect((await flat(session)).area).toBeCloseTo(152.1893794959284*60-160,6);
  await expect(run(`sheetmetal cut ${root(session)} --sketch Frame`)).rejects.toThrow('into pieces');
 },60000);
});

describe('folds at a line',()=>{
 it('keep the flat blank, carry flanges and cut-outs along and leave the other side where it was',async()=>{
  const {session,run}=make();
  await run('sheetmetal plate 100x60x2 --radius 3');
  await run('sheetmetal cut --circle 8 --at 35,10');
  await run(`sheetmetal flange 20 --position edge edges ${await edgeAt(session,[50,0,2])}`);
  await run('sheetmetal bend 90 --line 20,-30,20,30 --moves right');
  const report=await flat(session);
  expect(report.size[0]).toBeCloseTo(100+15+allowance(90,3,.44,2),6);expect(report.area).toBeCloseTo(report.size[0]*60-16*Math.PI,5);
  expect(report.bends.map(b=>b.name).sort()).toEqual(['Bend','Flange']);
  const bend=named(session,'Bend').id;
  // A later cut-out on the moved side: the plate's own coordinates go on.
  await run(`sheetmetal cut --circle 5 --at 35,-10 --on ${bend}:gfi0`);
  const before=await flat(session);await run(`sheetmetal edit ${bend} --angle 60`);
  const after=await flat(session);expect(after.area).toBeCloseTo(before.area,5);expect(after.size[0]).toBeCloseTo(before.size[0],6);
  for(const face of faceNames(session.state.document))expect(face.name).toMatch(/^[\w-]+:g/);
 },120000);
 it('go both ways, twice, and all the way round',async()=>{
  const {session,run}=make();
  await run('sheetmetal plate 100x40x2 --radius 2 --k 0.4');
  await run('sheetmetal bend 90 --line -10,-20,-10,20 --moves left');
  const first=named(session,'Bend').id;
  await run(`sheetmetal bend 90 --line 10,-20,10,20 --on ${Object.values(session.state.document.nodes).find(n=>n.kind==='extrusion')!.id}:gb --moves left`);
  const report=await flat(session);
  expect(report.size[0]).toBeCloseTo(100,6);expect(report.bends.map(b=>b.direction).sort()).toEqual(['down','up']);void first;
  const hem=make();await hem.run('sheetmetal plate 60x20x1 --radius 0.5');await hem.run('sheetmetal bend 179 --line 20,-10,20,10');await expect(hem.run('sheetmetal bend 181 --line 0,-10,0,10')).rejects.toThrow('1 to 180');
  // 180° is allowed since version 64 (sheet-metal-complete.test.ts); here the second fold would land on the first.
  await expect(hem.run('sheetmetal bend 180 --line 0,-10,0,10')).rejects.toThrow('run into itself');
  expect((await flat(hem.session)).size[0]).toBeCloseTo(60,6);
 },60000);
 it('run across a cut-out made before them; the hole comes back round in the flat',async()=>{
  const {session,run,file}=make();
  await run('sheetmetal plate 100x60x2 --radius 3');await run('sheetmetal cut --circle 8 --at 21,0');await run('sheetmetal bend 90 --line 20,-30,20,30');
  const report=await flat(session);
  expect(report.area).toBeCloseTo(6000-16*Math.PI,3);
  const dxf=(await file('sheetmetal flat --dxf')).text;expect(dxf.match(/\nCIRCLE\n/g)).toHaveLength(1);
 },60000);
});

describe('the drawing for cutting',()=>{
 it('holds the contour only, and the bend lines on layers of their own when asked',async()=>{
  const {run,file}=await channel(),layers=(dxf:string)=>[...new Set([...dxf.slice(dxf.indexOf('\nENTITIES\n')).matchAll(/\n8\n(\w+)/g)].map(m=>m[1]))].sort();
  const cut=await file('sheetmetal flat --dxf');expect(cut.name).toMatch(/ flat\.dxf$/);expect(layers(cut.text)).toEqual(['OUTLINE']);
  expect(layers((await file('sheetmetal flat --dxf --bend-lines')).text)).toEqual(['BEND_UP','OUTLINE']);
  await expect(run('sheetmetal flat --bend-lines')).rejects.toThrow('Usage');
 },60000);
});

describe('odd cases',()=>{
 it('refuses a flange without length, one shorter than its bend, and a radius that is too small',async()=>{
  const {session,run}=make();await run('sheetmetal plate 100x60x2 --radius 3');const edge=await edgeAt(session,[50,0,2]),before=session.state.document;
  await expect(run(`sheetmetal flange 0 --position edge edges ${edge}`)).rejects.toThrow('longer than 0 mm');
  await expect(run(`sheetmetal flange 4 --position edge edges ${edge}`)).rejects.toThrow('longer than 5 mm');
  await expect(run(`sheetmetal flange 25 --radius 0.1 --position edge edges ${edge}`)).rejects.toThrow('at least 0.11 mm');
  await expect(run('sheetmetal plate 100x60x2 --radius 0')).rejects.toThrow('at least 0.11 mm');
  await expect(run(`sheetmetal flange 25 --angle 180 --position edge edges ${edge}`)).rejects.toThrow('1 to 179');
  await expect(run(`sheetmetal flange 25 --k 1.2 --position edge edges ${edge}`)).rejects.toThrow('K-factor');
  await expect(run(`sheetmetal flange 25 --position edge edges ${await edgeAt(session,[50,30,1])}`)).rejects.toThrow('between a flat side');
  expect(session.state.document).toBe(before);
 },60000);
 it('builds a flange longer than the plate, but not one that runs into another',async()=>{
  const long=make();await long.run('sheetmetal plate 100x60x2 --radius 3');await long.run(`sheetmetal flange 500 --position edge edges ${await edgeAt(long.session,[50,0,2])}`);
  expect((await flat(long.session)).size[0]).toBeCloseTo(100+495+allowance(90,3,.44,2),6);
  const {session,run}=make();await run('sheetmetal plate 30x60x2 --radius 3');
  await run(`sheetmetal flange 45 --angle 135 --position edge edges ${await edgeAt(session,[15,0,2])}`);
  await expect(run(`sheetmetal flange 45 --angle 135 --position edge edges ${await edgeAt(session,[-15,0,2])}`)).rejects.toThrow('run into another part');
  await expect(run('sheetmetal bend 90 --line 5,-30,5,30 --moves left')).rejects.toThrow('run into itself');
 },60000);
 it('lets two flanges meet at a corner, and four sides make a tray whose lips stop short of each other',async()=>{
  const corner=make();await corner.run('sheetmetal plate 100x60x2 --radius 3');
  await corner.run(`sheetmetal flange 25 --position edge edges ${await edgeAt(corner.session,[50,0,2])} ${await edgeAt(corner.session,[0,30,2])}`);
  const report=await flat(corner.session);expect(report.size[1]).toBeCloseTo(60+20+allowance(90,3,.44,2),6);expect(report.overlaps).toEqual([]);
  const {session,run}=make();await run('sheetmetal plate 100x60x1 --radius 1');
  await run(`sheetmetal flange 20 --position edge edges ${(await Promise.all([[50,0,1],[-50,0,1],[0,30,1],[0,-30,1]].map(m=>edgeAt(session,m)))).join(' ')}`);
  // Walls 20 high; the inner edges of their rims, with an inward lip on each.
  const rims=()=>Promise.all([[51,0,20],[-51,0,20],[0,31,20],[0,-31,20]].map(m=>edgeAt(session,m))).then(numbers=>numbers.join(' '));
  // Lips over the whole length would meet in the corners.
  await expect(run(`sheetmetal flange 6 --position edge edges ${await rims()}`)).rejects.toThrow('run into another part');
  const walls=named(session,'Flange').id;
  for(const wall of [0,1])for(const x of [-30,30])await run(`sheetmetal cut --rect 16x4 --at ${x},20 --on ${walls}:gfo${wall}`);
  await run(`sheetmetal flange 6 --position edge edges ${await rims()}`);
  const tray=await flat(session);
  expect(tray.bends).toHaveLength(8);expect(tray.overlaps).toEqual([]);expect(backend.measure(session.state.document).bodies[0].solids).toBe(1);
  const sides=2*(20-2)+2*(6-2)+4*allowance(90,1,.44,1);expect(tray.size[0]).toBeCloseTo(100+sides,6);expect(tray.size[1]).toBeCloseTo(60+sides,6);
 },120000);
 it('refuses a cut-out that reaches into a bend, misses the sheet or lies on a bend',async()=>{
  const {session,run}=await channel(),flange=named(session,'Flange').id;
  await expect(run('sheetmetal cut --circle 8 --at 50,0')).rejects.toThrow('reaches into the bend of Flange');
  await expect(run(`sheetmetal cut --circle 8 --at -20,6 --on ${flange}:gfo0`)).rejects.toThrow('reaches into the bend of Flange');
  await expect(run('sheetmetal cut --circle 8 --at 0,200')).rejects.toThrow('misses the sheet');
  await expect(run(`sheetmetal cut --circle 8 --on ${flange}:gfbi0`)).rejects.toThrow('flat side');
 },60000);
 it('refuses to bend between standing sheet, and names flanges that overlap in the flat',async()=>{
  const {session,run}=make();
  const u=(points:number[][])=>session.addSketch({kind:'outline',id:'u',points} as never,{name:'U'});
  u([[0,0],[100,0],[100,60],[70,60],[70,24],[76,24],[76,18],[24,18],[24,24],[30,24],[30,60],[0,60]]);
  await run('sheetmetal plate 2 --sketch U --radius 3');
  await run(`sheetmetal flange 30 --position edge edges ${await edgeAt(session,[70,42,2])}`);await run(`sheetmetal flange 30 --position edge edges ${await edgeAt(session,[30,42,2])}`);
  const report=await flat(session);
  expect(report.overlaps).toHaveLength(1);expect(report.overlaps[0].names).toEqual(['Flange','Flange 2']);
  expect(report.overlaps[0].area).toBeCloseTo((2*(25+allowance(90,3,.44,2))-40)*36,3);
  await expect(run('sheetmetal flat --dxf')).rejects.toThrow('overlap');expect(await run('sheetmetal flat')).toContain('cannot be cut from one sheet');
  const tight=make();tight.session.addSketch({kind:'outline',id:'l',points:[[0,0],[100,0],[100,40],[40,40],[40,100],[0,100]]} as never,{name:'L'});
  await tight.run('sheetmetal plate 2 --sketch L --radius 3');
  await expect(tight.run(`sheetmetal flange 25 --position edge edges ${await edgeAt(tight.session,[70,40,2])}`)).rejects.toThrow('Cut a slot at both ends');
 },60000);
 it('only makes a sheet of a flat plate, and says which feature broke one',async()=>{
  const {session,run}=make();session.add({kind:'sphere',radius:10,segments:32});
  await expect(run(`sheetmetal plate ${root(session)} --radius 1`)).rejects.toThrow('flat plate of one thickness');
  const broken=await channel(),tool=broken.session.add({kind:'box',size:[30,30,2]},{transform:{position:[0,0,2],rotation:[0,0,0],scale:[1,1,1]}} as never);
  broken.session.combine('subtract',[root(broken.session),tool]);
  await expect(broken.run(`sheetmetal flat ${root(broken.session)}`)).rejects.toThrow(/cannot be laid flat since .*sheetmetal cut/);
 },60000);
 it('makes a sheet of a box and of a plate drawn upright',async()=>{
  const {session,run}=make();session.add({kind:'box',size:[2,60,100]});
  await run(`sheetmetal plate ${root(session)} --radius 3`);await run(`sheetmetal flange 25 --position edge edges ${await edgeAt(session,[1,0,50])}`);
  expect((await flat(session)).size[0]).toBeCloseTo(126.0946897479642,6);
  await run('sheetmetal cut --circle 5 --at 10,20');const hole=faceNames(session.state.document).find(f=>f.surface==='cylinder'&&Math.abs(f.radius!-2.5)<1e-9)!;
  expect(hole.axis!.origin[1]).toBeCloseTo(10,6);expect(hole.axis!.origin[2]).toBeCloseTo(20,6);
 },60000);
 it('lays a placed, mirrored and drilled part flat like the part itself',async()=>{
  const {session}=await channel();
  session.transform([{id:root(session),transform:{position:[10,20,30],rotation:[20,30,40],scale:[1,1,1]}}]);
  session.select([root(session)]);const [mirrored]=[session.mirrorBody(root(session),{plane:'YZ',offset:5} as never)];void mirrored;
  const report=await flat(session);expect(report.size[0]).toBeCloseTo(152.1893794959284,6);expect(report.bends.every(b=>b.name==='Flange')).toBe(true);
 },60000);
});

describe('further parts, by the formula',()=>{
 /** 100 × 60 × 2, radius 2, K 0.44, flanges of 30 on the 100 mm edges. */
 const plate=async()=>{const made=make();await made.run('sheetmetal plate 100x60x2 --radius 2');return made;};
 it.each([[90,90.5239,18142.478],[45,90.6051,18139.868],[135,87.1290,17482.346]])('a flange at %i degrees: the bend starts at the edge, the part grows',async(angle,long,solid)=>{
  const {session,run}=await plate(),said=await run(`sheetmetal flange 30 --angle ${angle} --position edge edges ${await edgeAt(session,[0,30,2])}`);
  const a=angle*Math.PI/180,leg=30-4*Math.tan(a/2),length=60+leg+allowance(angle,2,.44,2),report=await flat(session);
  expect(length).toBeCloseTo(long,4);expect(report.size[1]).toBeCloseTo(length,9);
  const bent=100*2*(60+leg+a*3);expect(bent).toBeCloseTo(solid,3);expect(volume(session)).toBeCloseTo(bent,5);
  expect(said).toContain('The bend starts at the edge (edge)');expect(said).toContain('K-factor 0.44');
 },60000);
 it('two flanges, and a fold whose K-factor changes the folded volume but not the flat',async()=>{
  const two=await plate();await two.run(`sheetmetal flange 30 --position edge edges ${await edgeAt(two.session,[0,30,2])} ${await edgeAt(two.session,[0,-30,2])}`);
  expect(Math.max(...(await flat(two.session)).size)).toBeCloseTo(60+2*(26+allowance(90,2,.44,2)),9);
  const {session,run}=await plate();await run('sheetmetal bend 90 --line -50,0,50,0 --moves left');
  expect(volume(session)).toBeCloseTo(12037.699,3);expect((await flat(session)).size[1]).toBeCloseTo(60,9);
  const bounds=backend.measure(session.state.document).bodies[0].bounds;expect(bounds.max[2]).toBeCloseTo(31.738,3);
  const bend=named(session,'Bend').id,before=volume(session);await run(`sheetmetal edit ${bend} --k 0.3`);
  expect(volume(session)-before).toBeCloseTo(100*Math.PI/2*4*.14,5);const report=await flat(session);expect(report.size[1]).toBeCloseTo(60,9);expect(report.bends[0].kFactor).toBe(.3);
 },60000);
 it('a round notch, slots and rounded corners: the DXF has their arcs on the contour',async()=>{
  const {session,run,file}=make();
  // Corner radius 10 at two corners, a half-round notch of radius 8 in the lower edge.
  const q=Math.tan(Math.PI/8);
  session.addSketch({kind:'outline',id:'n',points:[[-50,-30],[-8,-30],[8,-30],[50,-30],[50,20],[40,30],[-40,30],[-50,20]],bulges:[0,-1,0,0,q,0,q,0]} as never,{name:'Notched'});
  session.addSketch({kind:'outline',id:'s',points:[[-10,-3],[10,-3],[10,3],[-10,3]],bulges:[0,1,0,1]} as never,{name:'Slot'});
  await run('sheetmetal plate 2 --sketch Notched --radius 2');
  await run(`sheetmetal cut ${root(session)} --sketch Slot --turn 90 --at 25,0`);
  // The straight part of an edge that runs into rounded corners.
  await run(`sheetmetal flange 30 --position edge edges ${await edgeAt(session,[0,30,2])}`);
  const report=await flat(session),area=100*60-32*Math.PI-2*(100-25*Math.PI)-(120+9*Math.PI)+80*(26+allowance(90,2,.44,2));
  expect(report.area).toBeCloseTo(area,5);
  const dxf=(await file('sheetmetal flat --dxf')).text.split('\n').map(v=>v.trim()),arcs:{x:number;y:number;r:number;from:number;to:number}[]=[];
  for(let i=0;i<dxf.length;i++)if(dxf[i]==='ARC'){const value=(code:string)=>{for(let j=i+1;j<dxf.length;j+=2)if(dxf[j]===code)return Number(dxf[j+1]);return NaN;};arcs.push({x:value('10'),y:value('20'),r:value('40'),from:value('50'),to:value('51')});}
  expect(arcs.map(a=>Math.round(a.r)).sort((a,b)=>a-b)).toEqual([3,3,8,10,10]);
  const near=(x:number,y:number)=>Math.min(...report.outline.flatMap(line=>{const d:number[]=[];for(let i=0;i+3<line.length;i+=2){const [ax,ay,bx,by]=line.slice(i,i+4),l=(bx-ax)**2+(by-ay)**2,s=Math.max(0,Math.min(1,((x-ax)*(bx-ax)+(y-ay)*(by-ay))/l));d.push(Math.hypot(x-ax-s*(bx-ax),y-ay-s*(by-ay)));}return d;}));
  for(const arc of arcs){const turn=((arc.to-arc.from)%360+360)%360,middle=(arc.from+turn/2)*Math.PI/180;expect(near(arc.x+arc.r*Math.cos(middle),arc.y+arc.r*Math.sin(middle))).toBeLessThan(.02);}
 },60000);
 it.each([2,20])('a second flange beside an earlier bend, at radius %i',async radius=>{
  const {session,run}=make();await run(`sheetmetal plate 100x60x2 --radius ${radius}`);
  await run(`sheetmetal flange 40 --position edge edges ${await edgeAt(session,[50,0,2])}`);await run(`sheetmetal flange 40 --position edge edges ${await edgeAt(session,[0,30,2])}`);
  const report=await flat(session),grown=40-radius-2+allowance(90,radius,.44,2);
  expect(report.size[0]).toBeCloseTo(100+grown,6);expect(report.size[1]).toBeCloseTo(60+grown,6);expect(report.area).toBeCloseTo(6000+160*grown,5);expect(report.overlaps).toEqual([]);
 },60000);
 it('thickness from 2 to 3 under flange, fold and cut-outs, in one step',async()=>{
  const {session,run}=make();await run('sheetmetal plate 100x60x2 --radius 3');await run('sheetmetal cut --circle 8 --at 10,0');
  await run(`sheetmetal flange 25 --position edge edges ${await edgeAt(session,[50,0,2])}`);const flange=named(session,'Flange').id;
  await run('sheetmetal bend 90 --line -20,-30,-20,30 --moves left');await run(`sheetmetal cut --circle 6 --at -10,15 --on ${flange}:gfo0`);
  const before=session.state.document;await run(`sheetmetal edit ${named(session,'Sheet').id} --thickness 3`);
  expect(staleExactFeatures(session.state.document)).toEqual([]);
  const report=await flat(session),length=100+25-6+allowance(90,3,.44,3);
  expect(report.thickness).toBeCloseTo(3,9);expect(report.size[0]).toBeCloseTo(length,6);expect(report.area).toBeCloseTo(length*60-25*Math.PI,4);
  expect(report.bends.map(b=>b.name).sort()).toEqual(['Bend','Flange']);
  session.undo();expect(session.state.document).toBe(before);
 },60000);
 it('a plate away from Z = 0 and tilted',async()=>{
  const {session,run}=make();session.add({kind:'box',size:[100,60,2]},{transform:{position:[10,-20,35],rotation:[25,-40,70],scale:[1,1,1]}} as never);
  await run(`sheetmetal plate ${root(session)} --radius 2`);
  const listed=await host.run({operation:'edges',document:session.state.document,bodies:[root(session)]});if(listed.operation!=='edges')throw new Error('edges');
  await run(`sheetmetal flange 30 --position edge edges ${listed.bodies[0].edges.find(e=>Math.abs(e.length-100)<1e-6)!.number}`);
  await run('sheetmetal cut --circle 5 --at 0,0').catch(error=>expect(String(error)).toContain('misses the sheet'));
  const report=await flat(session);expect(Math.min(...report.size)).toBeCloseTo(86+allowance(90,2,.44,2),6);expect(volume(session)).toBeGreaterThan(18000);
 },60000);
});

describe('the outside size stays (the default)',()=>{
 const plate=async(size='100x60x2',radius=2)=>{const made=make();await made.run(`sheetmetal plate ${size} --radius ${radius}`);return made;};
 it.each([[90,86.5239],[45,88.9483],[135,77.4722]])('at %i degrees the outside planes meet where the edge was',async(angle,long)=>{
  const {session,run}=await plate(),said=await run(`sheetmetal flange 30 --angle ${angle} edges ${await edgeAt(session,[0,30,2])}`),node=named(session,'Flange');
  expect(node).toMatchObject({bendPosition:'inward'});
  const a=angle*Math.PI/180,back=4*Math.tan(a/2),length=60-back+30-back+allowance(angle,2,.44,2),report=await flat(session);
  expect(length).toBeCloseTo(long,3);expect(report.size[1]).toBeCloseTo(length,9);
  expect(said).toContain('The outside size stays (inward)');expect(said).toContain(`cut back by ${Number(back.toFixed(3))} mm`);
  // The outside planes: the underside of the plate (z = 0) and the outside of the flange meet at y = 30.
  const out=faceNames(session.state.document).find(f=>f.name===`${node.id}:gfo0`)!,n=out.normal,at=out.point;
  expect(at[1]+(n[2]/n[1])*at[2]).toBeCloseTo(30,6);
  const {min,max}=backend.measure(session.state.document).bodies[0].bounds;
  // At a right angle that is the outside size; beyond it the round of the bend stays behind the corner.
  if(angle===90)expect(max[1]-min[1]).toBeCloseTo(60,9);if(angle===135)expect(max[1]).toBeCloseTo(30-back+4,6);
 },60000);
 it('on both sides, on all four, and one after the other with the same result',async()=>{
  const two=await plate();await two.run(`sheetmetal flange 30 edges ${await edgeAt(two.session,[0,30,2])} ${await edgeAt(two.session,[0,-30,2])}`);
  expect(Math.max(...(await flat(two.session)).size)).toBeCloseTo(113.0478,4);
  const edges=[[50,0,2],[-50,0,2],[0,30,2],[0,-30,2]],box=await plate();await box.run(`sheetmetal flange 30 edges ${(await Promise.all(edges.map(m=>edgeAt(box.session,m)))).join(' ')}`);
  const {min,max}=backend.measure(box.session.state.document).bodies[0].bounds;
  for(let i=0;i<3;i++)expect(max[i]-min[i]).toBeCloseTo([100,60,30][i],6);
  // Both edges moved at every corner: walls of 92 and 52 on a floor of 92 × 52.
  const grown=26+allowance(90,2,.44,2),whole=await flat(box.session);expect(whole.area).toBeCloseTo(92*52+2*(92+52)*grown,5);expect(whole.overlaps).toEqual([]);
  const steps=await plate();for(const m of edges){const all=await host.run({operation:'edges',document:steps.session.state.document,bodies:[root(steps.session)]});if(all.operation!=='edges')throw new Error('edges');
   const e=all.bodies[0].edges.filter(x=>x.curve==='line'&&x.points.every(p=>p[2]>1.999&&p[2]<2.001&&Math.abs(p[m[0]?0:1]-(m[0]||m[1]))<1e-6))[0];await steps.run(`sheetmetal flange 30 edges ${e.number}`);}
  expect(volume(steps.session)).toBeCloseTo(volume(box.session),6);expect((await flat(steps.session)).area).toBeCloseTo(whole.area,6);
 },120000);
 it('keeps cut-outs of the flange in place, also when the corner beside them moves',async()=>{
  const {session,run}=await plate();await run(`sheetmetal flange 30 edges ${await edgeAt(session,[0,-30,2])}`);const first=named(session,'Flange').id;
  await run(`sheetmetal flange 30 edges ${await edgeAt(session,[50,2,2])}`);const second=named(session,'Flange 2').id;
  await run(`sheetmetal cut --circle 5 --at 10,20 --on ${second}:gfo0`);
  const hole=()=>faceNames(session.state.document).find(f=>f.surface==='cylinder'&&Math.abs(f.radius!-2.5)<1e-9)!.axis!.origin;
  expect(hole()[1]).toBeCloseTo(10,6);expect(hole()[2]).toBeCloseTo(20,6);
  await run(`sheetmetal edit ${first} --angle 60 --radius 3`);expect(hole()[1]).toBeCloseTo(10,6);expect(hole()[2]).toBeCloseTo(20,6);
  await run(`sheetmetal edit ${second} --position edge`);expect(hole()[1]).toBeCloseTo(10,6);expect(session.state.document.nodes[second]).toMatchObject({bendPosition:'edge'});
 },60000);
 it('names a cut-out that would be lost or cut open, and leaves the model as it was',async()=>{
  for(const at of ['0,28.5','0,26']){
   const {session,run}=await plate();await run(`sheetmetal cut --circle 2 --at ${at}`);const before=session.state.document,edge=await edgeAt(session,[0,30,2]);
   await expect(run(`sheetmetal flange 30 edges ${edge}`)).rejects.toThrow('Cut-out lies where this flange bends');expect(session.state.document).toBe(before);
   await run(`sheetmetal flange 30 --position edge edges ${edge}`);
  }
  // A change of the bend that would swallow one.
  const {session,run}=await plate();await run('sheetmetal cut --circle 4 --at 0,20');await run(`sheetmetal flange 30 edges ${await edgeAt(session,[0,30,2])}`);
  const before=session.state.document;await expect(run(`sheetmetal edit ${named(session,'Flange').id} --radius 8`)).rejects.toThrow('Cut-out lies where');expect(session.state.document).toBe(before);
  // A hole drawn with the plate, a notch in the edge.
  const drawn=make();drawn.session.addSketch({kind:'region',id:'r',loops:[{kind:'outline',id:'o',points:[[-50,-30],[50,-30],[50,30],[-50,30]]},{kind:'circle',id:'c',center:[0,28],radius:1,segments:32}]} as never,{name:'Holed'});
  await drawn.run('sheetmetal plate 2 --sketch Holed --radius 2');await expect(drawn.run(`sheetmetal flange 30 edges ${await edgeAt(drawn.session,[0,30,2])}`)).rejects.toThrow('A hole lies where');
  const notched=await plate();await notched.run('sheetmetal cut --rect 10x4 --at 0,30');await expect(notched.run(`sheetmetal flange 30 edges ${await edgeAt(notched.session,[27.5,30,2])}`)).rejects.toThrow('Cut-out lies where');
 },120000);
 it('bends between slots, and says how long they must be',async()=>{
  const {session,run}=await plate();for(const x of [-21,21])await run(`sheetmetal cut --rect 2x30 --at ${x},30`);
  await run(`sheetmetal flange 30 edges ${await edgeAt(session,[0,30,2])}`);
  expect((await flat(session)).size[1]).toBeCloseTo(86.5239,4);expect((await flat(session)).area).toBeCloseTo(6000-60-160+40*(26+allowance(90,2,.44,2)),5);
  const short=await plate();for(const x of [-21,21])await short.run(`sheetmetal cut --rect 2x4 --at ${x},30`);
  await expect(short.run(`sheetmetal flange 30 edges ${await edgeAt(short.session,[0,30,2])}`)).rejects.toThrow(/Cut a slot|Cut-out lies where/);
 },60000);
 it('at rounded corners the bend is as long as the sheet where it starts; lips on walls keep the height',async()=>{
  const {session,run}=make(),q=Math.tan(Math.PI/8);
  session.addSketch({kind:'outline',id:'n',points:[[-50,-30],[50,-30],[50,20],[40,30],[-40,30],[-50,20]],bulges:[0,0,q,0,q,0]} as never,{name:'Rounded'});
  await run('sheetmetal plate 2 --sketch Rounded --radius 2');await run(`sheetmetal flange 30 edges ${await edgeAt(session,[0,30,2])}`);
  const report=await flat(session);expect(report.size[1]).toBeCloseTo(86.5239,4);expect(report.bends[0].length).toBeCloseTo(80+2*8,6);
  const wall=await plate();await wall.run(`sheetmetal flange 30 edges ${await edgeAt(wall.session,[0,30,2])}`);
  await wall.run(`sheetmetal flange 12 edges ${await edgeAt(wall.session,[0,28,30])}`);
  expect(backend.measure(wall.session.state.document).bodies[0].bounds.max[2]).toBeCloseTo(30,9);
 },60000);
 it('is stored with every flange, and a flange without it is refused',async()=>{
  const {session}=await channel(),doc=structuredClone(session.state.document) as CadDocument,flange=Object.values(doc.nodes).find(n=>n.name==='Flange') as {bendPosition?:string};
  expect(flange.bendPosition).toBe('edge');delete flange.bendPosition;expect(()=>validateDocument(doc)).toThrow('Say where a flange bends');
 },60000);
 it('says so where the corner is not square or the sheet too small',async()=>{
  const {session,run}=make(),c=Math.cos(Math.PI/6);
  session.addSketch({kind:'outline',id:'h',points:[[40,0],[20,40*c],[-20,40*c],[-40,0],[-20,-40*c],[20,-40*c]]} as never,{name:'Hexagon'});
  await run('sheetmetal plate 2 --sketch Hexagon --radius 2');await run(`sheetmetal flange 20 edges ${await edgeAt(session,[0,40*c,2])}`);
  const all=await host.run({operation:'edges',document:session.state.document,bodies:[root(session)]});if(all.operation!=='edges')throw new Error('edges');
  const next=all.bodies[0].edges.find(e=>e.points.every(p=>Math.abs(p[2]-2)<1e-6)&&e.points.some(p=>Math.hypot(p[0]-40,p[1])<1e-6)&&e.points.every(p=>p[1]>-1e-6))!.number;
  await expect(run(`sheetmetal flange 20 edges ${next}`)).rejects.toThrow('not square');await run(`sheetmetal edit ${named(session,'Flange').id} --position edge`);
  // The kernel refuses flanges on both sides of a wide corner; narrow ones work at the edge.
  await expect(run(`sheetmetal flange 20 --position edge edges ${next}`)).rejects.toThrow('wider than 90°');
  const sharp=make();sharp.session.addSketch({kind:'outline',id:'t',points:[[40,0],[-20,40*c],[-20,-40*c]]} as never,{name:'Triangle'});await sharp.run('sheetmetal plate 2 --sketch Triangle --radius 2');
  await sharp.run(`sheetmetal flange 15 --position edge edges ${(await Promise.all([[10,20*c,2],[-20,0,2],[10,-20*c,2]].map(m=>edgeAt(sharp.session,m)))).join(' ')}`);expect((await flat(sharp.session)).bends).toHaveLength(3);
  const small=await plate('100x6x2',4);await expect(small.run(`sheetmetal flange 30 edges ${await edgeAt(small.session,[0,3,2])}`)).rejects.toThrow('not that much sheet');
 },60000);
});

it('a copy keeps a flange that stands on a piece a fold made, and can be rebuilt and changed',async()=>{
 const {session,run}=make();await run('sheetmetal plate 100x60x2 --radius 2');await run('sheetmetal bend 90 --line 0,-30,0,30');
 const all=await host.run({operation:'edges',document:session.state.document,bodies:[root(session)]});if(all.operation!=='edges')throw new Error('edges');
 // The inner edge of the part that was folded up, on the side y = 30.
 const edge=all.bodies[0].edges.find(e=>e.curve==='line'&&e.length>20&&e.points.every(p=>Math.abs(p[1]-30)<1e-6)&&Math.abs(e.points[0][2]-e.points.at(-1)![2])>20&&JSON.stringify(e.reference).includes(':gfi0'))!;
 expect(JSON.stringify(edge.reference)).toContain(':go(');
 await run(`sheetmetal flange 15 --position edge edges ${edge.number}`);
 session.select([root(session)]);session.insert(session.fragment(),[0,200,0]);const copy=session.state.document.roots[1];
 expect(staleExactFeatures(session.state.document)).toEqual([]);
 const flange=session.state.document.nodes[copy] as {id:string};await run(`sheetmetal edit ${flange.id} --angle 60`);
 expect(staleExactFeatures(session.state.document)).toEqual([]);expect(backend.measure(session.state.document).bodies.map(b=>b.solids)).toEqual([1,1]);
},60000);

it('keeps the keys of exact features from before sheet metal',()=>{
 const session=createCadSession(),box=session.add({kind:'box',size:[20,20,20]}),[id]=session.addExactFeatures([{source:box,settings:{operation:'fillet',size:2,edges:'all'}}]);
 expect(exactFeatureKey(session.state.document,id)).toMatch(/^\d+:\d+:\d+$/);
 expect(()=>session.addExactFeatures([{source:id,settings:{operation:'fillet',size:2,edges:'all',radius:1}}])).toThrow('Only a sheet-metal feature');
});
it('offsets the flat-pattern DXF contour outward by kerf/2 for laser cutting (P33)',async()=>{
 const {session,run}=make();
 await run('sheetmetal plate 60x40x2');
 await run('sheetmetal cut --circle 10 --at 0,0');
 const plain=await flat(session,{dxf:true});
 const kerfed=await flat(session,{dxf:true,kerfMm:0.2});
 const dxfBounds=(text:string)=>{
  const body=text.slice(text.indexOf('ENTITIES')),lines=body.split(/\r?\n/),xs:number[]=[],ys:number[]=[];let radius:number|undefined;
  for(let i=0;i<lines.length-1;i++){
   const code=lines[i].trim(),val=lines[i+1].trim();
   if(code==='10'||code==='11')xs.push(Number(val));
   if(code==='20'||code==='21')ys.push(Number(val));
   if(code==='40'&&Number(val)>1)radius=Number(val);
  }
  return {w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys),radius};
 };
 const b0=dxfBounds(plain.dxf!),b1=dxfBounds(kerfed.dxf!);
 expect(b1.w-b0.w).toBeCloseTo(0.2,3);
 expect(b1.h-b0.h).toBeCloseTo(0.2,3);
 if(b0.radius!==undefined&&b1.radius!==undefined)expect(b0.radius-b1.radius).toBeCloseTo(0.1,3);
 // Also verify CLI command parsing for --kerf.
 await run('sheetmetal flat --dxf --kerf 0.2');
},60000);

afterAll(()=>{});
void lowerDocumentBody;
