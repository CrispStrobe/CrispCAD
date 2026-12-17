// SPDX-License-Identifier: BSD-3-Clause
// Layerling project (.lyl) import: the clean-room reader (packages/geometry/src/lyl/) on fixtures
// written by tests/lyl-fixture-writer.ts: structure, colours, placements, groups and bundles,
// imported and baked meshes, the report of what does not carry over, refusals (also in German),
// limits, one Undo step, the registry command, MCP and the CLI.
import {describe,expect,it} from 'vitest';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {zipSync,strToU8} from 'fflate';
import {createCadSession,createCommandRunner,eulerFromMatrix,setLocale,validateDocument} from '@brickwright/cad-core';
import type {CadDocument,SolidNode} from '@brickwright/cad-core';
import {lylImport,formatLylReport,readLylMesh,LylError,LYL_LIMITS_TABLET,LYL_LIMITS_DESKTOP} from '@brickwright/cad-geometry';
import {createPresetDocument} from '@brickwright/cad-editor';
import {boxSTL,boxSoup,lylMesh,shape,writeLyl} from './lyl-fixture-writer.js';

const generated=(recipe:any,title:string)=>createPresetDocument(recipe.preset,title,{recipe});
const read=(bytes:Uint8Array,limits=LYL_LIMITS_DESKTOP)=>lylImport('fixture.lyl',bytes,{generated,limits});
const byName=(doc:CadDocument,name:string)=>Object.values(doc.nodes).find(n=>n.name===name) as SolidNode;
const close=(a:readonly number[],b:readonly number[],eps=1e-6)=>a.every((v,i)=>Math.abs(v-b[i])<eps);
/** Layerling's turn Rx·Ry·Rz (y up) in CrispCAD's frame, as Euler angles. */
function expectedRotation(rx:number,ry:number,rz:number){
 const r=(a:number)=>a*Math.PI/180,[a,b,c]=[r(rx),r(ry),r(rz)];
 const X=[1,0,0,0,Math.cos(a),-Math.sin(a),0,Math.sin(a),Math.cos(a)],Y=[Math.cos(b),0,Math.sin(b),0,1,0,-Math.sin(b),0,Math.cos(b)],Z=[Math.cos(c),-Math.sin(c),0,Math.sin(c),Math.cos(c),0,0,0,1];
 const mul=(p:number[],q:number[])=>Array.from({length:9},(_,k)=>[0,1,2].reduce((s,j)=>s+p[3*Math.floor(k/3)+j]*q[3*j+k%3],0));
 const M=[1,0,0,0,0,-1,0,1,0],Mt=[1,0,0,0,0,1,0,-1,0];
 return eulerFromMatrix(mul(mul(M,mul(mul(X,Y),Z)),Mt) as any);
}

function richFixture(){
 const box=shape('box',{name:'Plate',color:'#112233',x:10,z:-20,elevation:3,width:10,depth:40,height:6,rotation:30,rotationX:20,rotationZ:35});
 const cylinder=shape('cylinder',{name:'Post',color:'#00aa00',x:-30,z:5,width:8,depth:8,height:30,segments:1,bevel:0});
 const sphere=shape('sphere',{name:'Ball',x:40,width:22,depth:22,height:22,steps:24});
 const cone=shape('cone',{name:'Hidden cone',hidden:true,baseRadius:10,topRadius:0});
 const wedge=shape('wedge',{name:'Locked wedge',locked:true,x:-60});
 const text=shape('text',{name:'Label',text:'TEXT',font:'Sans'});
 const groupBox=shape('box',{name:'Body',x:0,z:0,elevation:0}),hole=shape('cylinder',{name:'Bore',hole:true,x:7,z:-3,elevation:5,height:30,color:'#d97813'});
 const group=shape('mesh',{id:'grouped-1',name:'Holder',x:-19,z:13,elevation:7,rotation:30,groupedBaseWidth:20,groupedBaseDepth:20,groupedBaseHeight:20,groupOperation:'group',color:'#d41721'});
 const a=shape('box',{name:'Left',x:-20}),b=shape('sphere',{name:'Right',x:20,width:22,depth:22,height:22});
 const bundle=shape('mesh',{id:'bundle-1',name:'Pair',x:0,z:60,width:62,depth:22,height:22,groupedBaseWidth:62,groupedBaseDepth:22,groupedBaseHeight:22,groupOperation:'bundle'});
 const imported=shape('mesh',{name:'Bracket',color:'#0098c7',x:70,z:-10,width:12,depth:6,height:4});
 delete imported.elevation;
 return writeLyl({name:'Workshop',history:2,
  roots:[{def:box},{def:cylinder},{def:sphere},{def:cone},{def:wedge},{def:text},
   {def:group,objectType:'group',importedMesh:{meshAssetId:'derived-mesh-1',baseWidth:20,baseDepth:20,baseHeight:20,triangleCount:12,sourceFormat:'json'},children:[{def:groupBox},{def:hole}]},
   {def:bundle,objectType:'group',children:[{def:a},{def:b}]},
   {def:imported,objectType:'imported',importedMesh:{sourceAssetId:'source-1',baseWidth:12,baseDepth:6,baseHeight:4,triangleCount:12,sourceFormat:'stl'}}],
  assets:{'derived-mesh-1':{kind:'derived-mesh',bytes:lylMesh(boxSoup(20,20,20)),extension:'lylmesh',mediaType:'application/vnd.layerling.mesh'},
   'source-1':{kind:'source',bytes:boxSTL(12,6,4),extension:'stl',mediaType:'model/stl',sourceFormat:'stl',fileName:'bracket.stl'}},
  groups:[{id:'group/grouped-1',objectId:'grouped-1',operation:'boolean-subtraction'},{id:'group/bundle-1',objectId:'bundle-1',operation:'group'}],
  formatVersion:3,attachments:[{id:'a1',fileName:'notes.md',assetId:'attachment-1'}],
 });
}

describe('layerling import',()=>{
 it('carries the current state over: primitives, shape generators, groups, bundles, meshes, colours and placements',()=>{
  const {fragment,report}=read(richFixture());
  validateDocument(fragment);
  // Box: x/z the middle, elevation the bottom before turning, turned Rx·Ry·Rz about its middle.
  const plate=byName(fragment,'Plate');
  expect(plate).toMatchObject({kind:'box',size:[10,40,6],color:'#112233'});
  expect(close(plate.transform.position,[10,20,6])).toBe(true);
  expect(close(plate.transform.rotation,expectedRotation(20,30,35))).toBe(true);
  expect(byName(fragment,'Post')).toMatchObject({kind:'cylinder',radius:4,height:30,color:'#00aa00'});
  expect(close(byName(fragment,'Post').transform.position,[-30,-5,15])).toBe(true);
  expect(byName(fragment,'Ball')).toMatchObject({kind:'sphere',radius:11});
  // Cone and wedge become shape generators (editable).
  expect(byName(fragment,'Hidden cone').generator?.preset).toBe('cone');
  expect(byName(fragment,'Locked wedge').generator?.preset).toBe('wedge');
  // The group: a solid/hole union of its parts, placed in the group's turned, lifted frame.
  const holder=byName(fragment,'Holder');
  expect(holder).toMatchObject({kind:'boolean',operation:'union',useHoleRoles:true});
  const [body,bore]=(holder as any).inputs.map((id:string)=>fragment.nodes[id]);
  expect(body.name).toBe('Body');expect(bore).toMatchObject({name:'Bore',role:'hole',kind:'cylinder'});
  // Body sits at the group's middle (x −19, z 13) 7 mm up; Bore 7, −3 off it, turned by 30° with the group.
  expect(close(body.transform.position,[-19,-13,17])).toBe(true);
  const c=Math.cos(Math.PI/6),s=Math.sin(Math.PI/6),dx=7*c+(-3)*s,dz=-7*s+(-3)*c;
  expect(close(bore.transform.position,[-19+dx,-(13+dz),7+5+15])).toBe(true);
  // The bundle: an assembly group of two bodies.
  expect(fragment.assembly?.groups).toEqual([expect.objectContaining({name:'Pair'})]);
  const members=fragment.assembly!.groups![0].members.map(id=>fragment.nodes[id].name);
  expect(members).toEqual(['Left','Right']);
  expect(close(byName(fragment,'Left').transform.position,[-20,-60,10])).toBe(true);
  // The imported STL: a mesh body at its size, centred on its box.
  const bracket=byName(fragment,'Bracket');
  expect(bracket.kind).toBe('mesh');
  const p=(bracket as any).positions as number[],ext=[0,1,2].map(k=>Math.max(...p.filter((_,i)=>i%3===k))-Math.min(...p.filter((_,i)=>i%3===k)));
  expect(close(ext,[12,6,4],1e-4)).toBe(true);expect(close(bracket.transform.position,[70,10,2])).toBe(true);
  // The hidden cone is suppressed; Label text now imports as an editable text generator (P4).
  expect(fragment.assembly?.suppressed).toEqual([byName(fragment,'Hidden cone').id]);
  expect(byName(fragment,'Label').generator?.preset).toBe('text');
  expect(report).toMatchObject({project:'Workshop',formatVersion:3,editable:10,meshes:1,groups:1,bundles:1,suppressed:1});
  expect(report.skipped).toEqual(expect.arrayContaining([{kind:'undo states',count:2,names:[]},{kind:'attachments',count:1,names:[]}]));
  expect(report.simplified).toEqual([{kind:'lock',count:1,names:['Locked wedge']}]);
  const text=formatLylReport(report);
  expect(text).toMatch(/^Imported Workshop \(layerling format 3\): 10 bodies/);expect(text).toContain('Not carried over:');
 });

 it('imports round roofs, N-sided and truncated pyramids, and text with exact box and volume (P4)',async()=>{
  const {createGeometryKernel}=await import('@brickwright/cad-geometry');
  const bytes=writeLyl({roots:[
   {def:shape('roundRoof',{name:'Arch',width:20,height:10,depth:30,segments:32})},
   {def:shape('pyramid',{name:'Frustum',sides:4,width:20,depth:16,height:12,topWidth:10,topDepth:8})},
   {def:shape('pyramid',{name:'HexPyr',sides:6,width:20,depth:20,height:15})},
   {def:shape('text',{name:'Sign',text:'HI',width:24,depth:10,height:4})},
  ]});
  const {fragment,report}=read(bytes);
  expect(report.skipped).toEqual([]);
  const engine=await createGeometryKernel();
  const geom=await engine.evaluate(fragment);
  const body=(name:string)=>geom.bodies.find(b=>fragment.nodes[b.id].name===name)!;
  // Round roof: box 20 × 30 × 10, volume (π/4) * 20 * 10 * 30 ≈ 4712.4 mm³ (within 1% at 32 segments).
  const arch=body('Arch');
  expect(close(arch.bounds.max.map((v,i)=>v-arch.bounds.min[i]),[20,30,10],0.01)).toBe(true);
  expect(Math.abs(arch.volume-Math.PI/4*20*10*30)/(Math.PI/4*20*10*30)).toBeLessThan(0.01);
  // 4-sided truncated pyramid: box 20 × 16 × 12, exact volume h/6*(w*d + tw*td + (w+tw)*(d+td)) = 2240 mm³.
  const frustum=body('Frustum');
  expect(close(frustum.bounds.max.map((v,i)=>v-frustum.bounds.min[i]),[20,16,12],0.01)).toBe(true);
  expect(Math.abs(frustum.volume-2240)/2240).toBeLessThan(0.001);
  // 6-sided pyramid: box 20 × 20 × 15, positive solid volume.
  const hex=body('HexPyr');
  expect(close(hex.bounds.max.map((v,i)=>v-hex.bounds.min[i]),[20,20,15],0.01)).toBe(true);
  expect(hex.volume).toBeGreaterThan(1000);
  // Text: editable text generator with positive solid volume and z height 4 mm.
  const sign=body('Sign');
  expect(byName(fragment,'Sign').generator?.preset).toBe('text');
  expect(sign.bounds.max[2]-sign.bounds.min[2]).toBeCloseTo(4,2);
  expect(sign.volume).toBeGreaterThan(10);
 });

 it('keeps a group as its baked mesh when a part cannot be rebuilt, and reports unknown settings',()=>{
  const odd=shape('gear',{name:'Gear'}),box=shape('box',{name:'Base',radius:2,twist:15});
  const group=shape('mesh',{id:'g',name:'Assembly',groupedBaseWidth:20,groupedBaseDepth:20,groupedBaseHeight:20,groupOperation:'group'});
  const {fragment,report}=read(writeLyl({roots:[{def:group,importedMesh:{meshAssetId:'m'},children:[{def:odd},{def:shape('box')}]},{def:box}],assets:{m:{kind:'derived-mesh',bytes:lylMesh(boxSoup(20,20,20),'SKFMSH1'),extension:'lylmesh'}}}));
  expect(byName(fragment,'Assembly').kind).toBe('mesh');
  expect(Object.values(fragment.nodes).some(n=>n.name==='Gear')).toBe(false);
  expect(report.simplified.map(r=>r.kind)).toEqual(expect.arrayContaining(['group with parts that cannot be rebuilt, kept as a mesh','box: rounded edges','setting twist']));
  expect(report.skipped.map(r=>r.kind)).not.toContain('shape gear');
 });

 it('reads the mesh asset layout and nothing else',()=>{
  expect(readLylMesh(lylMesh([0,0,0,1,0,0,0,1,0]))).toEqual([0,0,0,1,0,0,0,1,0]);
  expect(readLylMesh(lylMesh([0,0,0,1,0,0,0,1]))).toBeUndefined();
  expect(readLylMesh(strToU8('NOTAMSH\0\x09\0\0\0\0\0\0\0'))).toBeUndefined();
 });

 it('refuses broken packages as a whole, with a reason (also in German)',()=>{
  const good=()=>({roots:[{def:shape('box')}]});
  const refuse=(bytes:Uint8Array,pattern:RegExp)=>expect(()=>read(bytes)).toThrow(pattern);
  refuse(strToU8('not a zip'),/not a ZIP archive/);
  refuse(strToU8('{"schema":"com.layerling.project"}'),/plain-JSON layerling prototype/);
  refuse(writeLyl({...good(),schema:'org.other.project'}),/not a layerling project/);
  refuse(writeLyl({...good(),formatVersion:5}),/needs a reader for format version 5/);
  refuse(writeLyl({...good(),minimumReaderVersion:9}),/format version 9/);
  refuse(writeLyl({...good(),assets:{m:{kind:'derived-mesh',bytes:lylMesh(boxSoup(1,1,1)),extension:'lylmesh'}},mutate:p=>{(p.assets as any)[0].sha256='0'.repeat(64);}}),/does not match its SHA-256/);
  refuse(writeLyl({...good(),mutate:p=>{(p.assets as any[]).push({id:'x',kind:'source',path:'assets/source/x.stl',byteLength:3,sha256:'0'.repeat(64)});}}),/asset x is missing/);
  refuse(writeLyl({...good(),entries:{'../evil.txt':strToU8('x')}}),/unsafe path/);
  refuse(writeLyl({...good(),mutate:p=>{const s=(p.states as any[]).at(-1);s.nodes.push({...s.nodes[0]});}}),/listed twice/);
  refuse(writeLyl({...good(),mutate:p=>{const s=(p.states as any[]).at(-1);s.nodes[0].groupedShapeNodeIds=[s.nodes[0].nodeId];}}),/two groups|cycle/);
  refuse(writeLyl({...good(),mutate:p=>{(p.states as any[]).at(-1).nodes[0].definition.width=-1;}}),/invalid width/);
  refuse(writeLyl({...good(),mutate:p=>{(p.states as any[]).at(-1).nodes[0].importedMesh={meshAssetId:'nope'};}}),/missing asset/);
  refuse(writeLyl({...good(),formatVersion:2,attachments:[{id:'a',fileName:'x.md',assetId:'b'}]}),/older than version 3/);
  refuse(writeLyl({roots:[{def:shape('text')}]}),/no object CrispCAD can import/);
  setLocale('de');
  try{expect(()=>read(writeLyl({...good(),formatVersion:7}))).toThrow(/braucht einen Leser für Formatversion 7; CrispCAD liest die Versionen 1 bis 4/);
   expect(()=>read(strToU8('x'))).toThrow(/kein ZIP-Archiv/);}
  finally{setLocale('en');}
 });

 it('bounds the package: zip bombs, entry counts, sizes, objects, nesting, tablet limits',()=>{
  // An entry that inflates far beyond its compressed size is refused before it is expanded.
  const bomb=zipSync({'project.json':strToU8('{}'),'assets/x':new Uint8Array(8*1048576)},{level:9});
  expect(()=>read(bomb)).toThrow(/likely zip bomb/);
  // Its declared size past the per-entry limit (tablet: 16 MiB).
  const big=zipSync({'project.json':strToU8('{}'),'assets/y':new Uint8Array(17*1048576).map((_,i)=>i*7919%251)},{level:0});
  expect(()=>read(big,LYL_LIMITS_TABLET)).toThrow(/larger than 16 MiB|more than 16 MiB/);
  const many=Object.fromEntries(Array.from({length:4097},(_,i)=>[`assets/f${i}`,strToU8('x')]));
  expect(()=>read(zipSync({'project.json':strToU8('{}'),...many},{level:0}))).toThrow(/more than 4096 entries/);
  const objects=writeLyl({roots:Array.from({length:30},()=>({def:shape('box')}))});
  expect(()=>read(objects,{...LYL_LIMITS_TABLET,maxNodes:20})).toThrow(/more than 20 objects/);
  let deep={def:shape('box')} as any;for(let i=0;i<6;i++)deep={def:shape('mesh',{groupOperation:'group',groupedBaseWidth:20,groupedBaseDepth:20,groupedBaseHeight:20}),children:[deep]};
  expect(()=>read(writeLyl({roots:[deep]}),{...LYL_LIMITS_TABLET,maxDepth:4})).toThrow(/nest deeper than 4 levels/);
  expect(LYL_LIMITS_TABLET.maxFileBytes).toBeLessThan(LYL_LIMITS_DESKTOP.maxFileBytes);
  expect(LYL_LIMITS_TABLET.maxMeshCoordinates).toBeLessThan(LYL_LIMITS_DESKTOP.maxMeshCoordinates);
  expect(()=>read(richFixture(),{...LYL_LIMITS_TABLET,maxMeshCoordinates:30})).toThrow(/more than 10 vertices/);
 },120000);

 it('imports as one Undo step, keeps hidden bodies suppressed, and runs as the registry command import lyl',async()=>{
  const session=createCadSession(),{fragment}=read(richFixture());
  const before=session.state.revision;
  session.insert(fragment,[0,0,0],{label:'Import layerling project',keepSuppressed:true});
  expect(session.state.document.roots).toHaveLength(10);
  expect(session.state.document.assembly?.suppressed).toHaveLength(1);
  session.undo();
  expect(session.state.document.roots).toHaveLength(0);expect(session.state.revision).not.toBe(before);
  const bytes=richFixture(),runner=createCommandRunner(session,{readFile:async name=>({name,bytes}),lyl:file=>{const r=read(file.bytes);return {fragment:r.fragment,output:formatLylReport(r.report)};}});
  const done=await runner.runAsync('import lyl workshop.lyl');
  expect(done.output).toMatch(/^Imported Workshop/);expect(session.state.document.roots).toHaveLength(10);
  await expect(createCommandRunner(session).runAsync('import lyl a.lyl')).rejects.toThrow(/needs a host that can read files/);
 });
});

describe('layerling import over MCP and the CLI',()=>{
 it('cad_import_lyl previews and commits in one step; the CLI imports by extension',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'cad-lyl-'));
  try{
   const {createCodeHost}=await import('../apps/mcp/host.mjs');
   const host=await createCodeHost({project:join(folder,'mcp.bcad')});
   try{
    const base64=Buffer.from(richFixture()).toString('base64'),{revision}=await host.call('cad_get_model');
    await expect(host.call('cad_import_lyl',{name:'w.stl',base64,expectedRevision:revision})).rejects.toThrow(/accepts \.lyl and \.skf/);
    const preview=await host.call('cad_import_lyl',{name:'w.lyl',base64,expectedRevision:revision,preview:true});
    expect(preview).toMatchObject({committed:false});expect(preview.objectIds).toHaveLength(10);
    const done=await host.call('cad_import_lyl',{name:'w.lyl',base64,expectedRevision:revision});
    expect(done.committed).toBe(true);
    expect(done.report.editable).toBe(10);
    await expect(host.call('cad_import_lyl',{name:'w.lyl',base64:Buffer.from('nope').toString('base64'),expectedRevision:done.revision})).rejects.toThrow(/not a ZIP archive/);
   }finally{await host.close?.();}
   const file=join(folder,'workshop.lyl');await writeFile(file,richFixture());
   const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args],{maxBuffer:64*1024*1024});
   const result=JSON.parse((await cli('import',join(folder,'cli.bcad'),file)).stdout);
   expect(result.committed).toBe(true);expect(result.objectIds).toHaveLength(10);
  }finally{await rm(folder,{recursive:true,force:true});}
 },600000);
});
