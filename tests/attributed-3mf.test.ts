// SPDX-License-Identifier: BSD-3-Clause
// 3MF export with recorded sources (docs/MODEL-ATTRIBUTION.md): the package structure (content types,
// relationships, parts, core metadata), what it says, that it reopens with the same triangles, and the
// one export policy the editor, MCP, the CLI and the commands share.
import {afterEach,describe,expect,it} from 'vitest';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {unzipSync} from 'fflate';
import {attributedExport,createCadSession,createCommandRunner,exportPolicy,serializeDocument} from '@brickwright/cad-core';
import type {ModelProvenanceRecord} from '@brickwright/cad-core';
import {appendPortableRevision} from '@brickwright/cad-history';
import {createGeometryKernel,export3MF,import3MF} from '@brickwright/cad-geometry';
import {prepareMeshExport} from '../packages/editor/src/export-policy.js';

const cleanups:(()=>Promise<unknown>)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});
const source=(id:string,author:string,spdx:'CC-BY-4.0'|'MIT'):ModelProvenanceRecord=>{
 const file={url:`https://example.org/${id}.stl`,format:'stl',sha256:'a'.repeat(64),bytes:684};
 return {id,selectedFile:file,modificationNotes:'Inserted at declared scale.',asset:{id,version:'1',title:`Part <${id}>`,author,sourceUrl:`https://example.org/${id}`,
  licence:{spdx,scope:'asset',attribution:`${author}, ${spdx}`,evidenceUrl:'https://example.org/grant',capturedOn:'2026-11-13',review:'accepted',reviewer:'Curator'},original:file,derivatives:[],modificationNotes:'Original.',
  conversion:{sourceUnits:'mm',unitAssumption:'Declared millimetres.',sourceUpAxis:'Z',toMillimetresZUp:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}}};
};
/** A credited tool cut from a box, a box of one's own, and a credited reference (never exported). */
function project(){
 const session=createCadSession(),base=session.add({kind:'box',size:[10,10,10]}),tool=session.add({kind:'box',size:[2,2,2]});
 session.attachProvenance([tool],source('tool','A & B <a@b>','CC-BY-4.0'));
 const root=session.combine('subtract',[base,tool]),own=session.add({kind:'cylinder',radius:3,height:4,segments:12}),reference=session.add({kind:'box',size:[1,1,1]});
 session.attachProvenance([reference],source('reference','Someone else','MIT'));session.update(reference,{reference:true});
 return {session,root,own,reference};
}
const kernel=async()=>createGeometryKernel({wasmBinary:await readFile('node_modules/manifold-3d/manifold.wasm')});
const text=(files:Record<string,Uint8Array>,name:string)=>new TextDecoder().decode(files[name]);
const NOTES='Cut a pocket; "otherwise" unchanged & to scale.';
/** Checks the package as OPC and the 3MF core specification ask; returns its parts. */
function checkPackage(bytes:Uint8Array){
 const files=unzipSync(bytes),names=Object.keys(files);expect(names[0]).toBe('[Content_Types].xml');
 const types=new Map([...text(files,'[Content_Types].xml').matchAll(/<Default Extension="([^"]+)" ContentType="([^"]+)"\/>/g)].map(m=>[m[1],m[2]]));
 for(const name of names.slice(1))expect(types.get(name.split('.').pop()!),name).toBeTruthy();
 expect(types.get('txt')).toBe('text/plain');expect(types.get('json')).toBe('application/json');
 const rels=(name:string)=>[...text(files,name).matchAll(/<Relationship ([^>]*)\/>/g)].map(m=>Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map(a=>[a[1],a[2]])));
 const root=rels('_rels/.rels'),model=rels('3D/_rels/3dmodel.model.rels');
 expect(root.map(r=>r.Target)).toEqual(['/3D/3dmodel.model']);
 expect(model.map(r=>[r.Target,r.Type])).toEqual(['/Metadata/credits.txt','/Metadata/attribution.json'].map(target=>[target,'http://schemas.openxmlformats.org/package/2006/relationships/mustpreserve']));
 for(const list of [root,model]){expect(new Set(list.map(r=>r.Id)).size).toBe(list.length);for(const r of list)expect(files[r.Target.slice(1)],r.Target).toBeTruthy();}
 return files;
}

describe('3MF with recorded sources',()=>{
 it('is one valid package with credits, manifest and core metadata that reopens unchanged',async()=>{
  const {session,root,own}=project(),document=session.state.document,k=await kernel();
  const file=await prepareMeshExport(document,'3mf',async doc=>k.evaluate(doc),()=>{},NOTES);
  expect(file).toMatchObject({mime:'model/3mf',meshIssues:[]});expect(file.name).toMatch(/\.3mf$/);
  const files=checkPackage(file.bytes),model=text(files,'3D/3dmodel.model');
  // Metadata comes before the resources, escaped, with names the core specification defines.
  const metadata=[...model.slice(0,model.indexOf('<resources>')).matchAll(/<metadata name="([^"]+)">([^<]*)<\/metadata>/g)].map(m=>[m[1],m[2]]);
  expect(metadata.map(m=>m[0])).toEqual(['Title','Application','Copyright','LicenseTerms']);
  expect(metadata[2][1]).toBe('Contains sources by: A &amp; B &lt;a@b&gt;');expect(metadata[3][1]).toContain('CC-BY-4.0');
  const manifest=JSON.parse(text(files,'Metadata/attribution.json'));
  expect(manifest).toMatchObject({format:'brickwright-model-attribution',rootIds:[root,own],output:{filename:'3dmodel.model',format:'3mf',modificationNotes:NOTES,sha256:createHash('sha256').update(files['3D/3dmodel.model']).digest('hex')}});
  expect(manifest.records.map((r:any)=>r.id)).toEqual(['tool']);
  const credits=text(files,'Metadata/credits.txt');expect(credits).toContain('A & B <a@b>, CC-BY-4.0');expect(credits).toContain(NOTES);expect(credits).not.toContain('Someone else');
  const bodies=k.evaluate(document).bodies.filter(b=>!b.reference),back=import3MF(file.bytes);
  expect(back.map(b=>[b.name,b.indices.length])).toEqual(bodies.map(b=>[b.name,b.indices.length]));
 });
 it('needs notes exactly as STL does, and leaves plain packages byte for byte as they were',async()=>{
  const {session,root,own}=project(),k=await kernel(),evaluate=async(doc:any)=>k.evaluate(doc);
  for(const format of ['stl','3mf'] as const)for(const notes of [undefined,'','  ','a\nb','x'.repeat(4097)])
   await expect(prepareMeshExport(session.state.document,format,evaluate,()=>{},notes)).rejects.toThrow(/Describe changes/);
  session.remove([root]);const plain=await prepareMeshExport(session.state.document,'3mf',evaluate,()=>{});
  expect(Object.keys(unzipSync(plain.bytes))).toEqual(['[Content_Types].xml','_rels/.rels','3D/3dmodel.model']);
  expect(text(unzipSync(plain.bytes),'3D/3dmodel.model')).toBe(text(unzipSync(export3MF(k.evaluate(session.state.document).bodies)),'3D/3dmodel.model'));expect(session.state.document.roots).toContain(own);
 });
 it('decides by the exported bodies, linked copies included, for every format',()=>{
  const {session,root,own,reference}=project(),document=session.state.document;
  expect(exportPolicy(document,'3mf')).toMatchObject({attributed:true,carrier:'embedded',notesRequired:true});expect(exportPolicy(document,'stl').carrier).toBe('sidecar');
  expect(exportPolicy(document,'ldraw')).toMatchObject({carrier:'comments',notesRequired:false});
  for(const format of ['obj','step'] as const){expect(()=>attributedExport(document,format,{modificationNotes:NOTES})).toThrow(/as STL or 3MF/);expect(attributedExport(document,format,{rootIds:[own]}).attributed).toBe(false);}
  expect(exportPolicy(document,'stl',[reference])).toMatchObject({attributed:false,rootIds:[]});
  const runner=createCommandRunner(session);runner.run(`instance ${JSON.stringify(document.nodes[root].name)}`);
  const copy=session.state.document.roots.find(id=>session.state.document.nodes[id].kind==='instance')!;
  expect(copy).toBeTruthy();expect(exportPolicy(session.state.document,'stl',[copy]).records.map(r=>r.id)).toEqual(['tool']);
 });
 it('goes through MCP, the commands and the CLI alike',async()=>{
  const {session,own}=project(),folder=await mkdtemp(join(tmpdir(),'cad-3mf-')),path=join(folder,'p.bcad');cleanups.push(()=>rm(folder,{recursive:true,force:true}));
  await writeFile(path,await appendPortableRevision(undefined,session.state.document,'Attributed'));
  const {createCodeHost}=await import('../apps/mcp/host.mjs') as any,host=await createCodeHost({project:path});
  try{
   await expect(host.call('cad_export_3mf',{})).rejects.toThrow(/modificationNotes/);
   const done=await host.call('cad_export_3mf',{modificationNotes:NOTES});checkPackage(Buffer.from(done.base64,'base64'));expect(done.attribution).toEqual({records:1,parts:['Metadata/credits.txt','Metadata/attribution.json']});
   const {revision}=await host.call('cad_get_model');
   expect(await host.call('cad_import_mesh',{name:'again.3mf',base64:done.base64,expectedRevision:revision,preview:true})).toMatchObject({committed:false});
   // Bodies of one's own export plainly, also next to credited ones.
   expect(await host.call('cad_export_3mf',{objectIds:[own]})).not.toHaveProperty('attribution');expect(await host.call('cad_export_stl',{objectIds:[own]})).toHaveProperty('base64');expect((await host.call('cad_export_obj',{objectIds:[own]})).files).toHaveLength(2);
   await expect(host.call('cad_export_obj',{})).rejects.toThrow(/OBJ/);await expect(host.call('cad_export_step',{})).rejects.toThrow(/STEP/);
   await expect(host.call('cad_run_commands',{commands:'export step',expectedRevision:revision})).rejects.toThrow(/STEP export is not available/);
  }finally{await host.dispose();}
  const out=join(folder,'out.3mf'),cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),'3mf',path,out,...args]);
  await expect(cli()).rejects.toMatchObject({stderr:expect.stringContaining('modificationNotes')});await cli('--notes',NOTES);checkPackage(await readFile(out));
  expect(serializeDocument(session.state.document)).toContain('"tool"');
 },120000);
});
