// SPDX-License-Identifier: BSD-3-Clause
// Cutting with a body that stays (document version 101), and splitting a body by another: volumes on both kernels, what
// follows the tool and what does not, and what happens when the tool is changed, deleted, copied or cut itself.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCommandJournal,generateModelSource,KEPT_TOOL_DOCUMENT_VERSION,configuredDocument,createCadSession,createCommandRunner,exactFeatureKey,identityTransform,parseDocument,selectionFragment,serializeDocument} from '@brickwright/cad-core';
import type {CadDocument,CadSession,SolidNode,Vec3} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend} from '@brickwright/cad-exact';
import {prepareDocumentCollisions} from '@brickwright/cad-physics';

let mesh:Awaited<ReturnType<typeof createGeometryKernel>>,exact:Awaited<ReturnType<typeof createExactBackend>>;
beforeAll(async()=>{[mesh,exact]=await Promise.all([createGeometryKernel(),createExactBackend()]);},120000);
const volumes=(doc:CadDocument)=>Object.fromEntries(mesh.evaluate(doc).bodies.map(b=>[b.name,b.volume]));
const exactVolumes=(doc:CadDocument)=>Object.fromEntries(exact.measure(doc).bodies.map(b=>[doc.nodes[b.id].name,b.volume]));
const at=(position:Vec3)=>({transform:{...identityTransform(),position}});
/** A block of 20 with a 6 × 6 × 40 bar standing through it. */
function start(){
 const s=createCadSession(),block=s.add({kind:'box',size:[20,20,20]},{name:'Block',...at([0,0,10])}),bar=s.add({kind:'box',size:[6,6,40]},{name:'Bar',...at([0,0,10])});
 return {s,block,bar};
}
const cutOf=(s:CadSession,id:string)=>s.state.document.nodes[id] as Extract<SolidNode,{kind:'boolean'}>;

describe('cutting with a body that stays',()=>{
 it('keeps the tool, on both kernels, in one Undo step and in the file',()=>{
  const {s,block,bar}=start(),cut=s.combine('subtract',[block,bar],{keepTools:true}),doc=s.state.document;
  expect(doc.version).toBe(KEPT_TOOL_DOCUMENT_VERSION);expect(doc.roots).toEqual([cut,bar]);expect(s.state.selection).toEqual([cut]);
  for(const v of [volumes(doc),exactVolumes(doc)]){expect(v.Subtract).toBeCloseTo(8000-720,6);expect(v.Bar).toBeCloseTo(1440,6);}
  expect(parseDocument(serializeDocument(doc))).toEqual(doc);
  s.undo();expect(s.state.document.roots).toEqual([block,bar]);expect(Object.keys(s.state.document.nodes).length).toBe(2);
 });
 it('without it the tool is used up, as before',()=>{const {s,block,bar}=start(),cut=s.combine('subtract',[block,bar]);expect(s.state.document.roots).toEqual([cut]);expect(s.state.document.version).toBeLessThan(KEPT_TOOL_DOCUMENT_VERSION);});
 it('intersecting keeps it too; joining cannot',()=>{
  const {s,block,bar}=start();expect(()=>s.combine('union',[block,bar],{keepTools:true})).toThrow(/keep the tool/);
  s.combine('intersect',[block,bar],{keepTools:true});for(const v of [volumes(s.state.document),exactVolumes(s.state.document)]){expect(v.Intersect).toBeCloseTo(720,6);expect(v.Bar).toBeCloseTo(1440,6);}
 });
 it('follows the shape and the size of the tool, not its place',()=>{
  const {s,block,bar}=start();s.combine('subtract',[block,bar],{keepTools:true});
  s.transform([{id:bar,transform:{...identityTransform(),position:[100,0,0],rotation:[0,0,45]}}]);expect(volumes(s.state.document).Subtract).toBeCloseTo(7280,6);
  s.update(bar,{size:[10,6,40]} as Partial<SolidNode>);for(const v of [volumes(s.state.document),exactVolumes(s.state.document)])expect(v.Subtract).toBeCloseTo(8000-1200,6);
  s.transform([{id:bar,transform:{...identityTransform(),position:[100,0,0],scale:[1,2,1]}}]);for(const v of [volumes(s.state.document),exactVolumes(s.state.document)])expect(v.Subtract).toBeCloseTo(8000-2400,6);
 });
 it('one tool stamps several bodies, each where it stood',()=>{
  const {s,block,bar}=start(),other=s.add({kind:'box',size:[20,20,10]},{name:'Plate',...at([50,0,5])});
  s.combine('subtract',[block,bar],{keepTools:true});s.transform([{id:bar,transform:{...identityTransform(),position:[50,0,5]}}]);s.combine('subtract',[other,bar],{keepTools:true});
  const made=s.state.document.roots.map(id=>mesh.evaluate(s.state.document).bodies.find(b=>b.id===id)!.volume);expect(made.map(v=>Math.round(v)).sort((a,b)=>a-b)).toEqual([1440,3640,7280]);
 });
 it('a cut stays when the tool is deleted or used up, and when it is unlinked',()=>{
  const {s,block,bar}=start(),cut=s.combine('subtract',[block,bar],{keepTools:true}),inner=cutOf(s,cut).inputs[1];
  s.remove([bar]);expect(s.state.document.roots).toEqual([cut]);expect(s.state.document.nodes[inner].kind).toBe('box');for(const v of [volumes(s.state.document),exactVolumes(s.state.document)])expect(v.Subtract).toBeCloseTo(7280,6);
  s.undo();s.unlinkInstances([inner]);s.update(bar,{size:[10,6,40]} as Partial<SolidNode>);expect(volumes(s.state.document).Subtract).toBeCloseTo(7280,6);
 });
 it('a tool that is cut itself hands the cut on; it is never cut by itself',()=>{
  const {s,block,bar}=start(),cut=s.combine('subtract',[block,bar],{keepTools:true}),pin=s.add({kind:'box',size:[2,2,60]},{name:'Pin',...at([0,0,10])});
  s.combine('subtract',[bar,pin]);expect(mesh.evaluate(s.state.document).bodies.find(b=>b.id===cut)!.volume).toBeCloseTo(8000-720+80,6);s.undo();
  // The bar loses what the cut block takes from it: the cut keeps the bar as it was.
  const again=s.combine('subtract',[bar,cut],{keepTools:true}),v=mesh.evaluate(s.state.document).bodies;expect(v.find(b=>b.id===cut)!.volume).toBeCloseTo(7280,6);expect(v.find(b=>b.id===again)!.volume).toBeCloseTo(1440,6);
 });
 it('a file in which a body cuts itself is refused, as is a kept tool in an older file or in the first place',()=>{
  const {s,block,bar}=start(),cut=s.combine('subtract',[block,bar],{keepTools:true}),doc=structuredClone(s.state.document) as CadDocument,inner=cutOf(s,cut).inputs[1];
  (doc.nodes[inner] as {source:string}).source=cut;expect(()=>parseDocument(JSON.stringify(doc))).toThrow(/cut by itself|orphaned/);
  const old=structuredClone(s.state.document) as CadDocument;(old as {version:number}).version=100;expect(()=>parseDocument(JSON.stringify(old))).toThrow(/top-level/);
  const first=structuredClone(s.state.document) as CadDocument;(first.nodes[cut] as {inputs:string[]}).inputs.reverse();expect(()=>parseDocument(JSON.stringify(first))).toThrow();
 });
 it('separating gives back the body; the tool is there already',()=>{const {s,block,bar}=start(),cut=s.combine('subtract',[block,bar],{keepTools:true});s.separate(cut);expect([...s.state.document.roots].sort()).toEqual([block,bar].sort());expect(Object.keys(s.state.document.nodes).length).toBe(2);});
 it('copies, clippings and configurations carry the cut',()=>{
  const {s,block,bar}=start(),cut=s.combine('subtract',[block,bar],{keepTools:true});s.duplicate([cut]);const copy=s.state.selection[0];s.update(bar,{size:[10,6,40]} as Partial<SolidNode>);
  const v=mesh.evaluate(s.state.document).bodies;expect(v.find(b=>b.id===cut)!.volume).toBeCloseTo(6800,6);expect(v.find(b=>b.id===copy)!.volume).toBeCloseTo(6800,6);
  const alone=selectionFragment(s.state.document,[cut]);expect(alone.roots).toEqual([cut]);expect(mesh.evaluate(alone).bodies[0].volume).toBeCloseTo(6800,6);
  const other=createCadSession();other.insert(alone);expect(mesh.evaluate(other.state.document).bodies[0].volume).toBeCloseTo(6800,6);
  const both=createCadSession();both.insert(selectionFragment(s.state.document,[cut,bar]));expect(mesh.evaluate(both.state.document).bodies.length).toBe(2);
  const off=structuredClone(s.state.document) as CadDocument;off.assembly={version:1,suppressed:[bar]} as never;const shown=configuredDocument(parseDocument(JSON.stringify(off)));expect(shown.roots).not.toContain(bar);expect(mesh.evaluate(shown).bodies.find(b=>b.id===cut)!.volume).toBeCloseTo(6800,6);
 });
 it('refuses holes and reference helpers as tools that stay',()=>{const {s,block,bar}=start();s.setRole('hole',[bar]);expect(()=>s.combine('subtract',[block,bar],{keepTools:true})).toThrow(/cannot be kept/);expect(s.state.document.roots).toEqual([block,bar]);});
 it('a joint of the tool stays, one of the cut body is in the way',()=>{
  const {s,block,bar}=start(),far=s.add({kind:'box',size:[5,5,5]},{name:'Far',...at([80,0,0])});s.addJoint('hinge',bar,far,[40,0,0],[0,0,1]);s.combine('subtract',[block,bar],{keepTools:true});expect(s.state.document.joints?.length).toBe(1);
  const t=start(),end=t.s.add({kind:'box',size:[5,5,5]},at([80,0,0]));t.s.addJoint('hinge',t.block,end,[40,0,0],[0,0,1]);expect(()=>t.s.combine('subtract',[t.block,t.bar],{keepTools:true})).toThrow(/joints/);
 });
});

describe('features on a cut with a kept tool',()=>{
 const rounded=()=>{const {s,block,bar}=start(),cut=s.combine('subtract',[block,bar],{keepTools:true});
  const all=exact.faces(s.state.document,[cut]).bodies[0].faces,face=all.find(f=>f.name.startsWith(bar)&&f.normal[0]>.9);return {s,block,bar,cut,face,all};};
 it('names the faces the tool made after the tool; they are known by those names after the tool is gone',()=>{
  const {s,block,bar,cut,face,all}=rounded();expect(face?.name).toBeTruthy();const inner=cutOf(s,cut).inputs[1];
  const other=all.find(f=>f.name.startsWith(block)&&f.normal[2]>.9)!;
  const top=s.addExactFeatures([{source:cut,settings:{operation:'chamfer',size:1,edges:{references:[{faces:[other.name,face!.name].sort()}]}} as never}])[0];
  const refs=()=>JSON.stringify((s.state.document.nodes[top] as unknown as {edges:unknown}).edges);expect(refs()).toContain(bar);
  const key=()=>exactFeatureKey(s.state.document,top),before=key();
  s.transform([{id:bar,transform:{...identityTransform(),position:[70,0,0]}}]);expect(key()).toBe(before);
  s.update(bar,{size:[8,6,40]} as Partial<SolidNode>);expect(key()).not.toBe(before);const volume=exact.measure(s.state.document).bodies.find(b=>b.id===top)!.volume;
  s.remove([bar]);expect(refs()).not.toContain(bar);expect(refs()).toContain(inner);expect(exact.measure(s.state.document).bodies.find(b=>b.id===top)!.volume).toBeCloseTo(volume,6);
 });
});

describe('splitting a body by another',()=>{
 it('gives what lies outside and inside; together they are the body',()=>{
  const {s,block,bar}=start(),[out,inn]=s.splitByBody(block,bar),doc=s.state.document;expect(doc.roots).toEqual([out,inn]);expect(doc.version).toBeLessThan(KEPT_TOOL_DOCUMENT_VERSION);
  for(const v of [volumes(doc),exactVolumes(doc)]){expect(v['Block (outside)']).toBeCloseTo(7280,6);expect(v['Block (inside)']).toBeCloseTo(720,6);}
  s.update(block,{size:[20,20,10]} as Partial<SolidNode>);const v=volumes(s.state.document);expect(v['Block (outside)']+v['Block (inside)']).toBeCloseTo(4000,6);s.undo();s.undo();expect(s.state.document.roots).toEqual([block,bar]);
 });
 it('keeps one part, and the tool, on request',()=>{
  const {s,block,bar}=start();const [inn]=s.splitByBody(block,bar,{keep:'inside',keepTool:true});expect(s.state.document.roots).toEqual([inn,bar]);expect(volumes(s.state.document)['Block (inside)']).toBeCloseTo(720,6);
  s.update(bar,{size:[10,6,40]} as Partial<SolidNode>);expect(exactVolumes(s.state.document)['Block (inside)']).toBeCloseTo(1200,6);
 });
 it('a round tool gives true cylinder walls',()=>{
  const s=createCadSession(),block=s.add({kind:'box',size:[20,20,20]},{name:'Block'}),rod=s.add({kind:'cylinder',radius:5,height:60,segments:64} as never,{name:'Rod'});s.splitByBody(block,rod,{keepTool:true});
  const v=exactVolumes(s.state.document);expect(v['Block (inside)']).toBeCloseTo(Math.PI*500,6);expect(v['Block (outside)']).toBeCloseTo(8000-Math.PI*500,6);
 });
 it('refuses a body with itself, holes and what is not there',()=>{const {s,block,bar}=start();expect(()=>s.splitByBody(block,block)).toThrow(/cuts it/);expect(()=>s.splitByBody(block,'none')).toThrow(/cuts it/);s.setRole('hole',[bar]);expect(()=>s.splitByBody(block,bar)).toThrow(/Hole/);});
 it('a linked instance is not joined or used up without being unlinked, but cuts when it stays',()=>{
  const {s,block,bar}=start(),[link]=s.addInstances(bar,[{position:[5,0,10],rotation:[0,0,0]}]),before=s.state.document;expect(()=>s.combine('union',[bar,link])).toThrow(/unlink it/);expect(()=>s.combine('subtract',[block,link])).toThrow(/unlink it/);expect(s.state.document).toBe(before);
  const cut=s.combine('subtract',[block,link],{keepTools:true});expect(s.state.document.roots).toEqual([cut,bar,link]);expect(volumes(s.state.document).Subtract).toBeCloseTo(7280,6);
 });
 it('a linked instance can be the tool',()=>{
  const {s,block,bar}=start(),[link]=s.addInstances(bar,[{position:[5,0,10],rotation:[0,0,0]}]);s.splitByBody(block,link);expect(s.state.document.roots).not.toContain(link);expect(volumes(s.state.document)['Block (inside)']).toBeCloseTo(720,6);
 });
});

describe('what else reads the model',()=>{
 const kept=()=>{const {s,block,bar}=start(),cut=s.combine('subtract',[block,bar],{keepTools:true});s.transform([{id:bar,transform:{...identityTransform(),position:[60,0,10]}}]);return {s,bar,cut};};
 it('the source view writes it and reads it back, and a size changed there changes the cut',()=>{
  const {s,cut}=kept(),source=generateModelSource(s.state.document),before=s.state.document.nodes;s.applyModelSource(source.replace('"Bar"','"Punch"'));expect(Object.keys(s.state.document.nodes)).toEqual(Object.keys(before));
  s.applyModelSource(source.replace(/\[\s*6,\s*6,\s*40\s*\]/,'[10, 6, 40]'));expect(mesh.evaluate(s.state.document).bodies.find(b=>b.id===cut)!.volume).toBeCloseTo(6800,6);
 });
 it('STEP takes both bodies, each once',()=>{
  const {s}=kept(),{step,bodies}=exact.exportStep(s.state.document);expect(bodies.length).toBe(2);expect(exact.importStep(new TextEncoder().encode(step),'a.step').bodies.length).toBe(2);
  exact.kernel.scope(()=>{const back=exact.kernel.importStep(step);expect(exact.kernel.volume(back)).toBeCloseTo(7280+1440,4);return 0;});
 });
 it('collision shapes for the simulation see the cut',async()=>{
  const {s,cut,bar}=kept(),made=await prepareDocumentCollisions(s.state.document,mesh.evaluate(s.state.document),mesh);expect([...made.keys()].sort()).toEqual([bar,cut].sort());expect(made.get(cut)!.hulls.length).toBeGreaterThan(made.get(bar)!.hulls.length);
 });
 it('goes back and forward through the history unchanged',()=>{const {s}=kept(),doc=serializeDocument(s.state.document);s.undo();s.undo();s.redo();s.redo();expect(serializeDocument(s.state.document)).toBe(doc);});
 it('the record of commands can be written after it',async()=>{
  const s=createCadSession(),journal=createCommandJournal(s),runner=createCommandRunner(s,{journal});runner.run('box 20,20,20 0,0,10');runner.run('box 6,6,40 0,0,10');const [a,b]=s.state.document.roots;runner.run(`subtract ${a} ${b} --keep-tool`);
  expect(s.state.document.roots.length).toBe(2);const text=journal.export();expect(text).toContain('--keep-tool');
 });
});

describe('from the command line',()=>{
 it('subtract --keep-tool and split by',async()=>{
  const {s}=start(),runner=createCommandRunner(s),run={run:async(line:string)=>runner.run(line)};
  await run.run('subtract "Block" "Bar" --keep-tool');expect(s.state.document.roots.length).toBe(2);expect(volumes(s.state.document).Subtract).toBeCloseTo(7280,6);s.undo();
  await run.run('split "Block" by "Bar" inside --keep-tool');expect(Object.keys(volumes(s.state.document)).sort()).toEqual(['Bar','Block (inside)']);s.undo();
  await run.run('split "Block" by "Bar"');expect(Object.keys(volumes(s.state.document)).sort()).toEqual(['Block (inside)','Block (outside)']);s.undo();
  await expect(run.run('union "Block" "Bar" --keep-tool')).rejects.toThrow(/keep the tool/);
  await expect(run.run('split "Block" by "Nothing"')).rejects.toThrow(/Nothing/);
  await run.run('split "Block" z 10');expect(s.state.document.roots.length).toBe(3);
 });
});
