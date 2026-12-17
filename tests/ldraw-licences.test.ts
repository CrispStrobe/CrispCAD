// SPDX-License-Identifier: BSD-3-Clause
// Licences of LDraw content (docs/LICENCES.md, docs/LDRAW.md): what each `0 !LICENSE` line leads to, the
// question for non-commercial files in every host, one record per licence, and the records of a 3MF
// that CrispCAD wrote coming back as untrusted input.
import {beforeAll,describe,expect,it} from 'vitest';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {unzipSync,zipSync} from 'fflate';
import {NonCommercialUseError,attributedExport,createCadSession,createCommandRunner,exportPolicy,parseDocument,serializeDocument,validateDocument} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {createGeometryKernel,entriesLdrawLibrary,exportAttributed3MF,formatLdrawReport,ldrawImport,meshFileFragment} from '@brickwright/cad-geometry';
import {libraryFiles,libraryZip,licensedParts} from './ldraw-fixture-writer.js';

let kernel:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});
const files=()=>({...libraryFiles(),...licensedParts()}),library=entriesLdrawLibrary(Object.entries(files()),'fixture');
const ref=(name:string,x=0)=>`1 4 ${x} 0 0 1 0 0 0 1 0 0 0 1 ${name}`,part=(name:string,nonCommercial=false)=>ldrawImport(library,{part:name},{nonCommercial});
const model=(text:string,nonCommercial=false)=>ldrawImport(library,{name:'m.ldr',text},{nonCommercial});
const recordsOf=(doc:CadDocument,root:number)=>(doc.nodes[doc.roots[root]].provenance??[]).map(id=>doc.provenance!.records.find(r=>r.id===id)!.asset);

describe('LDraw licence lines',()=>{
 it('keeps official CC BY files reviewed and records what other files state',async()=>{
  const official=(await part('9201')).fragment;expect(official.version).toBe(66);expect(recordsOf(official,0)[0].licence).toMatchObject({spdx:'CC-BY-4.0',review:'accepted'});
  for(const [name,spdx] of [['9206','CC-BY-2.0'],['9207','CC-BY-SA-4.0'],['9208','CC0-1.0']]){
   const {fragment,report}=await part(name);validateDocument(fragment);expect(fragment.version).toBe(66);
   expect(recordsOf(fragment,0)).toMatchObject([{title:`Test ${name} (${name}.dat)`,author:'Maker Two [two]',licence:{spdx,review:'declared'},original:{sha256:createHash('sha256').update(files()[`parts/${name}.dat` as never] as string).digest('hex')}}]);
   expect(formatLdrawReport(report)).toContain(`not verified: Test ${name} (${name}.dat): ${spdx}`);
  }
 });
 it('asks before non-commercial use, once for all files, and refuses what may not be changed or passed on',async()=>{
  await expect(part('9202')).rejects.toBeInstanceOf(NonCommercialUseError);
  await expect(model(`0 Mine\n0 !LICENSE CC-BY-NC-SA-4.0\n${ref('9202.dat')}`)).rejects.toMatchObject({items:['Mine (m) (CC-BY-NC-SA-4.0)','Test 9202 (9202.dat) (CC-BY-NC-4.0)']});
  expect(recordsOf((await part('9202',true)).fragment,0)).toMatchObject([{licence:{spdx:'CC-BY-NC-4.0',review:'declared'}}]);
  // Confirming does not help where the licence says no.
  await expect(part('9203',true)).rejects.toThrow(/9203.*does not allow sharing changed versions/);
  await expect(part('9204',true)).rejects.toThrow(/9204.*says “Not redistributable : see NonCAreadme\.txt”, so it must not be passed on/);
  await expect(part('9205',true)).rejects.toThrow(/9205.*“Ask me first” is not one CrispCAD knows/);
  await expect(model(`0 !LICENSE All rights reserved\n${ref('9201.dat')}`,true)).rejects.toThrow(/must not be passed on/);
  // No licence line at all is different: imported, named, nothing recorded for it.
  const none=await part('9004');expect(none.fragment.provenance).toBeUndefined();expect(none.report.credits.unlicensed).toEqual(['parts/9004.dat']);
 });
 it('keeps one record per licence, so the freely licensed bodies export without a question',async()=>{
  const {fragment}=await model([ref('9001.dat'),ref('9202.dat',100),ref('9202.dat',200),ref('9208.dat',300)].join('\n'),true);
  expect(fragment.provenance!.records.map(r=>r.asset.licence.spdx)).toEqual(['CC-BY-4.0','CC-BY-NC-4.0','CC0-1.0']);
  const notes={modificationNotes:'unchanged'};
  expect(attributedExport(fragment,'stl',{...notes,rootIds:[fragment.roots[0],fragment.roots[3]]}).records).toHaveLength(2);
  expect(()=>attributedExport(fragment,'stl',notes)).toThrow(NonCommercialUseError);expect(attributedExport(fragment,'stl',{...notes,nonCommercial:true}).terms.nonCommercial).toEqual(['Test 9202 (9202.dat) (CC-BY-NC-4.0)']);
  // A sub-model's own licence goes with the parts it places, not with the others.
  const nested=(await ldrawImport(library,{name:'m.mpd',text:`0 FILE m.ldr\n0 M\n${ref('9001.dat')}\n${ref('sub.ldr',100)}\n0 FILE sub.ldr\n0 Sub\n0 !LICENSE CC BY-NC 4.0\n${ref('9001.dat')}`},{nonCommercial:true})).fragment;
  expect([0,1].map(i=>recordsOf(nested,i).map(a=>a.licence.spdx))).toEqual([['CC-BY-4.0'],['CC-BY-4.0','CC-BY-NC-4.0']]);
 });
 it('takes the confirmation through commands, MCP and the CLI; without it nothing is imported',async()=>{
  const session=createCadSession(),read=async(request:any)=>{const r=await ldrawImport(library,request.part?{part:request.part}:{name:'m.ldr',text:ref('9202.dat')},{nonCommercial:request.nonCommercial});return {fragment:r.fragment,output:formatLdrawReport(r.report)};};
  const runner=createCommandRunner(session,{ldraw:{part:read,model:(_f,request)=>read(request)},readFile:async name=>({name,bytes:new Uint8Array()})});
  for(const line of ['ldraw part 9202','import ldraw "m.ldr"']){
   const before=session.state.document.roots.length;await expect(runner.runAsync(line)).rejects.toThrow(/non-commercial use only/);expect(session.state.document.roots).toHaveLength(before);
   expect((await runner.runAsync(`${line} --non-commercial`)).invocation).toContain('--non-commercial');expect(session.state.document.roots).toHaveLength(before+1);
  }
  const folder=await mkdtemp(join(tmpdir(),'cad-ldraw-licence-')),zip=join(folder,'complete.zip');
  try{
   await writeFile(zip,libraryZip(files()));
   const {createCodeHost}=await import('../apps/mcp/host.mjs') as any,host=await createCodeHost({ldrawLibrary:zip});
   try{
    const {revision}=await host.call('cad_get_model'),base64=Buffer.from(ref('9202.dat')).toString('base64');
    await expect(host.call('cad_insert_ldraw_part',{part:'9202',expectedRevision:revision})).rejects.toThrow(/non-commercial use only/);
    await expect(host.call('cad_import_ldraw',{name:'m.ldr',base64,expectedRevision:revision})).rejects.toThrow(/non-commercial use only/);
    expect((await host.call('cad_get_model')).revision).toBe(revision);
    expect(await host.call('cad_insert_ldraw_part',{part:'9202',nonCommercial:true,expectedRevision:revision})).toMatchObject({committed:true});
    const imported=await host.call('cad_import_ldraw',{name:'m.ldr',base64,nonCommercial:true,expectedRevision:revision+1});
    // Out as 3MF and back in: the records return, and the question with them.
    const packed=await host.call('cad_export_3mf',{modificationNotes:'unchanged',nonCommercial:true}),again={name:'again.3mf',base64:packed.base64,expectedRevision:imported.revision};
    await expect(host.call('cad_import_mesh',again)).rejects.toThrow(/non-commercial use only/);expect(await host.call('cad_import_mesh',{...again,nonCommercial:true})).toMatchObject({committed:true,attribution:{records:1,changed:false}});
   }finally{await host.dispose();}
   const path=join(folder,'m.ldr'),cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),'import',join(folder,'p.bcad'),path,'--ldraw-lib',zip,...args]);await writeFile(path,ref('9202.dat'));
   await expect(cli()).rejects.toMatchObject({stderr:expect.stringContaining('non-commercial use only')});expect(JSON.parse((await cli('--non-commercial')).stdout).committed).toBe(true);
  }finally{await rm(folder,{recursive:true,force:true});}
 },120000);
});

describe('credits of a CrispCAD 3MF, imported again',()=>{
 async function packed(){
  const {fragment}=await model([ref('9001.dat'),ref('9208.dat',100)].join('\n')),session=createCadSession(fragment);session.add({kind:'box',size:[2,2,2]});
  const document=session.state.document;return {document,bytes:(await exportAttributed3MF(document,kernel.evaluate(document).bodies,exportPolicy(document,'3mf'),'unchanged')).bytes};
 }
 const edit=(bytes:Uint8Array,change:(files:Record<string,Uint8Array>,manifest:any)=>unknown)=>{const parts=unzipSync(bytes),manifest=JSON.parse(new TextDecoder().decode(parts['Metadata/attribution.json'])),next=change(parts,manifest);parts['Metadata/attribution.json']=next instanceof Uint8Array?next:new TextEncoder().encode(JSON.stringify(manifest));return zipSync(parts);};
 it('attaches each record to its own body again, as a statement, and survives saving',async()=>{
  const {document,bytes}=await packed(),read=meshFileFragment('a.3mf',bytes)!;
  expect(read.attribution).toEqual({records:2,changed:false});expect([0,1,2].map(i=>recordsOf(read.fragment,i).map(a=>a.licence.spdx))).toEqual([['CC-BY-4.0'],['CC0-1.0'],[]]);
  const [record]=read.fragment.provenance!.records,[original]=document.provenance!.records;
  expect(record.asset.licence).toEqual({...original.asset.licence,review:'declared',reviewer:'Stated by the imported 3MF; not verified again'});expect(record.asset.original).toEqual(original.asset.original);
  expect(parseDocument(serializeDocument(validateDocument(read.fragment))).provenance!.records).toHaveLength(2);
  // Exported once more, the credits are still there.
  expect(exportPolicy(read.fragment,'3mf').records).toHaveLength(2);
 });
 it('counts every record for every body when the model part was changed or the objects are not named',async()=>{
  const {bytes}=await packed();
  const changed=meshFileFragment('a.3mf',edit(bytes,parts=>{parts['3D/3dmodel.model']=new TextEncoder().encode(new TextDecoder().decode(parts['3D/3dmodel.model']).replace('<build>','<build >'));}))!;
  expect(changed.attribution).toEqual({records:2,changed:true});expect([0,1,2].map(i=>recordsOf(changed.fragment,i).length)).toEqual([2,2,2]);
  for(const break_ of [(m:any)=>delete m.objects,(m:any)=>{m.objects[0].provenanceIds=['__proto__'];},(m:any)=>{m.objects='x';}]){const read=meshFileFragment('a.3mf',edit(bytes,(_,m)=>{break_(m);}))!;expect(recordsOf(read.fragment,2)).toHaveLength(2);}
 });
 it('refuses a damaged or hostile manifest as a whole, and leaves other programs alone',async()=>{
  const {bytes}=await packed(),read=(change:(m:any)=>unknown,confirmed={})=>()=>meshFileFragment('a.3mf',edit(bytes,(_,m)=>change(m)),confirmed);
  expect(read(()=>new TextEncoder().encode('{"format":'))).toThrow(/damaged: not readable JSON/);
  for(const change of [(m:any)=>{m.version=2;},(m:any)=>{m.records=[];},(m:any)=>{m.records[0].id='__proto__';},(m:any)=>{m.records[1].id=m.records[0].id;},(m:any)=>{m.records[0].asset.sourceUrl='javascript:alert(1)';},(m:any)=>{m.records[0].extra=1;},(m:any)=>{m.records[0].asset.licence.spdx='Free';},(m:any)=>{m.records[0].asset.title='a\u0000b';},(m:any)=>{m.records=Array(1001).fill(m.records[0]);}])expect(read(m=>{change(m);})).toThrow(/Metadata\/attribution\.json\) are damaged/);
  expect(read(()=>new Uint8Array(9*1024*1024))).toThrow(/too large/);
  const nonCommercial=(m:any)=>{m.records[1].asset.licence.spdx='CC-BY-NC-4.0';m.records[1].asset.licence.review='declared';};
  expect(read(nonCommercial)).toThrow(NonCommercialUseError);expect(read(nonCommercial,{nonCommercial:true})()!.attribution).toEqual({records:2,changed:false});
  expect(read(m=>{m.format='someone-else';})()!.attribution).toBeUndefined();expect(read(()=>new TextEncoder().encode('[]'))()!.attribution).toBeUndefined();
 });
});
