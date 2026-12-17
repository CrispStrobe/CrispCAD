// SPDX-License-Identifier: BSD-3-Clause
// LDraw (packages/geometry/src/ldraw/) on a made-up library (tests/ldraw-fixture-writer.ts): solids in
// millimetres, colours, credits saved with the bodies and in exports, open parts, refusals, limits,
// library sources, the .dat export and its round trip, commands, MCP and the CLI.
import {beforeAll,describe,expect,it} from 'vitest';
import {execFile} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {deflateSync,strToU8} from 'fflate';
import {createCadSession,createCommandJournal,createCommandRunner,hasModelAttribution,parseDocument,serializeDocument,setLocale,validateDocument} from '@brickwright/cad-core';
import type {LdrawHost} from '@brickwright/cad-core';
import {LDRAW_LIMITS_DESKTOP,LdrawError,LdrawMissingError,blobSource,createGeometryKernel,entriesLdrawLibrary,exportDocumentLdraw,exportLdrawPart,formatLdrawReport,ldrawImport,openLdrawMirror,openZipLdrawLibrary,packLdrawModel} from '@brickwright/cad-geometry';
import {gapParts,libraryFiles,libraryZip,model} from './ldraw-fixture-writer.js';

let kernel:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});
const library=(files=libraryFiles())=>entriesLdrawLibrary(Object.entries(files),'fixture',{date:'2026-01-31'});
const part=(name:string,options={})=>ldrawImport(library(),{part:name},{date:'2026-12-14',...options});
// 40 × 20 × 24 LDU and a 12 × 12 × 4 LDU knob, at 0.4 mm per LDU.
const BLOCK=(40*20*24+12*12*4)*0.4**3;

describe('LDraw import',()=>{
 it('builds a library part as a closed solid in millimetres, Z up, with its credits',async()=>{
  const {fragment,report,creditsText}=await part('9001');
  validateDocument(fragment);expect(fragment.version).toBe(66);
  const [body]=kernel.evaluate(fragment).bodies;
  expect(body.name).toBe('Test Block 1 x 2 (9001)');expect(body.color).toBe('#969696');
  expect(body.volume).toBeCloseTo(BLOCK,3);
  [-8,-4,0].forEach((v,i)=>expect(body.bounds.min[i]).toBeCloseTo(v,4));[8,4,11.2].forEach((v,i)=>expect(body.bounds.max[i]).toBeCloseTo(v,4));
  expect(report).toMatchObject({bodies:1,parts:1,surfaces:[],holesCapped:1,uncertifiedFaces:0,credits:{files:3,authors:['Part Maker [maker]','Prim Maker [prim]'],unlicensed:[],own:[]}});
  const [record]=fragment.provenance!.records;
  expect(fragment.nodes[fragment.roots[0]].provenance).toEqual([record.id]);
  expect(record.asset).toMatchObject({sourceUrl:'https://library.ldraw.org/library/official/parts/9001.dat',licence:{spdx:'CC-BY-4.0',capturedOn:'2026-12-14'},original:{format:'ldraw',bytes:strToU8(libraryFiles()['parts/9001.dat']).length}});
  expect(record.asset.licence.attribution).toMatch(/Authors: Part Maker \[maker\], Prim Maker \[prim\]\. Files: parts\/9001\.dat, parts\/s\/9001s01\.dat, p\/knob\.dat\./);
  expect(record.asset.licence.attribution).toContain('CC BY 2.0');
  expect(creditsText).toContain('parts/s/9001s01.dat - ~Block without top - Part Maker [maker] [edits: Prim Maker [prim]] - Licensed under CC BY 2.0 and CC BY 4.0');
 });
 it('imports a model as one body per part or per colour, at their place, with their colours',async()=>{
  const read=await ldrawImport(library(),{name:'model.ldr',text:model()});validateDocument(read.fragment);
  const bodies=kernel.evaluate(read.fragment).bodies;
  expect(bodies.map(b=>[b.name,b.color])).toEqual([['Test Block 1 x 2 (9001)','#c91a09'],['Test Block 1 x 2 (9001) 2','#ffcc00'],['model','#c91a09']]);
  expect(bodies[1].bounds.max[0]-bodies[1].bounds.min[0]).toBeCloseTo(8,3);expect(bodies[1].bounds.min[2]).toBeCloseTo(9.6,3);
  expect(bodies[2].volume).toBeCloseTo(20*24*20*0.064,3);
  // Both parts share one record; the model's own box has none.
  expect(read.fragment.provenance!.records).toHaveLength(1);expect(read.fragment.nodes[read.fragment.roots[2]].provenance).toBeUndefined();
  const colours=await ldrawImport(library(),{name:'model.ldr',text:model()},{split:'colour'});
  const merged=kernel.evaluate(validateDocument(colours.fragment)).bodies;
  expect(merged.map(b=>b.name)).toEqual(['model Red','model Direct FFCC00']);expect(merged[0].volume).toBeCloseTo(BLOCK+20*24*20*0.064,3);
 });
 it('follows shortcuts to their parts (mirrored ones stay solid) and reads MPD sub-models without a library',async()=>{
  const pair=kernel.evaluate((await part('9003',{reference:true})).fragment).bodies;
  expect(pair).toHaveLength(2);for(const b of pair){expect(b.volume).toBeCloseTo(BLOCK,3);expect(b.reference).toBe(true);}
  const own=libraryFiles()['parts/9004.dat'];
  const mpd=`0 FILE main.ldr\n0 Main\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 sub part.dat\n0 FILE sub part.dat\n${own}`;
  const {report,fragment}=await ldrawImport(undefined,{name:'main.mpd',text:mpd});
  expect(report).toMatchObject({bodies:1,filesRead:0,credits:{files:0,own:['sub part.dat']}});expect(fragment.provenance).toBeUndefined();
  const packed=await packLdrawModel('main.ldr','0 Main\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 Sub.dat',async ref=>ref==='Sub.dat'?own:null);
  expect((await ldrawImport(undefined,{name:'main.ldr',text:packed})).report.bodies).toBe(1);
 });
 it('repairs a repeated part once and moves the copies to their place',async()=>{
  const lib=library({...libraryFiles(),...gapParts()}),c=Math.cos(0.5),s=Math.sin(0.5),ref=(place:string)=>`1 4 ${place} 9101.dat`;
  // Upright, turned and tipped, mirrored (built on its own): each as if it were alone.
  const places=['0 0 0 1 0 0 0 1 0 0 0 1',`100 8 40 ${c} 0 ${s} 0 1 0 ${-s} 0 ${c}`,'0 0 100 1 0 0 0 0 -1 0 1 0','0 0 -100 -1 0 0 0 1 0 0 0 1'];
  const all=kernel.evaluate((await ldrawImport(lib,{name:'m.ldr',text:places.map(ref).join('\n')})).fragment).bodies;expect(all).toHaveLength(4);
  for(const [i,place] of places.entries()){
   const alone=kernel.evaluate((await ldrawImport(lib,{name:'m.ldr',text:ref(place)})).fragment).bodies[0],size=(b:typeof alone)=>b.bounds.max.map((v,k)=>v-b.bounds.min[k]);
   expect(all[i].volume).toBeCloseTo(alone.volume,1);size(all[i]).forEach((v,k)=>expect(v).toBeCloseTo(size(alone)[k],3));
  }
  // Their places relative to each other are the file's: 100 LDU apart along LDraw's z is 40 mm along y.
  const middle=(b:any,k:number)=>(b.bounds.min[k]+b.bounds.max[k])/2;expect(middle(all[0],1)-middle(all[3],1)).toBeCloseTo(40,3);
 });
 it('closes parts drawn without their hidden faces, with their size and shape unchanged, and says what is approximate',async()=>{
  const lib=library({...libraryFiles(),...gapParts()}),read=async(name:string)=>{const r=await ldrawImport(lib,{part:name}),[body]=kernel.evaluate(r.fragment).bodies;return {report:r.report,volume:body.volume/0.064,size:body.bounds.max.map((v:number,i:number)=>+((v-body.bounds.min[i])/0.4).toFixed(2))};};
  // The rib closes inside the block: nothing shows, only the hidden part of it counts twice.
  const rib=await read('9101');expect(rib.report).toMatchObject({surfaces:[],bodies:1});expect(rib.size).toEqual([42,20,26]);
  expect(rib.volume).toBeGreaterThanOrEqual(19200+200-1);expect(rib.volume).toBeLessThanOrEqual(19200+360);expect(rib.report.approximate.every(a=>!a.closedMm2)).toBe(true);
  const web=await read('9102');expect(web.report.surfaces).toEqual([]);expect(web.size).toEqual([40,20,20]);expect(web.volume).toBeCloseTo(2*15*20*20+2*10*5*20+10*10*4,0);
  // The bore gets its wall; it is not filled.
  const ring=await read('9103');expect(ring.report.surfaces).toEqual([]);expect(ring.volume).toBeCloseTo((1600-400)*8,0);
  const touching=await read('9104');expect(touching.report).toMatchObject({surfaces:[],approximate:[]});expect(touching.volume).toBeCloseTo(2*20*20*10,0);
  const openBox=await read('9105');expect(openBox.volume).toBeCloseTo(8000,0);expect(openBox.report.approximate).toEqual([{name:'Test Open Box (9105)',closedSide:true,closedMm2:64,hiddenMm2:0,sheetsMm2:0,countedTwice:0}]);expect(formatLdrawReport(openBox.report)).toContain('Closed where the file leaves a side open, so the volume is approximate: Test Open Box (9105) (64 mm²)');
  // 10 × 16 × 16 of the two blocks' 25 × 20 × 20 + 25 × 16 × 16 count twice: 15.6 %.
  const overlap=await read('9106');expect(overlap.report.approximate).toMatchObject([{name:'Test Overlap (9106)',closedMm2:0,hiddenMm2:0}]);expect(Math.abs(overlap.report.approximate[0].countedTwice-100*2560/16400)).toBeLessThan(1);expect(formatLdrawReport(overlap.report)).toContain('what overlapping shapes count twice');
 });
 it('never closes what one can see through: a bore stays open, a sleeve stays a surface, a sheet gets a stated thickness',async()=>{
  const lib=library({...libraryFiles(),...gapParts()}),read=async(name:string)=>{const r=await ldrawImport(lib,{part:name}),[body]=kernel.evaluate(r.fragment).bodies;return {...r,body};};
  const stub=await read('9107');expect(stub.report.surfaces).toEqual([]);
  // No face crosses the bore (radius 7.39 LDU at its flats): looking along it, nothing is in the way.
  const {positions:P,indices:I}=stub.body,middle=[0,1].map(k=>k?(stub.body.bounds.min[1]+stub.body.bounds.max[1])/2:stub.body.bounds.max[0]-30*0.4);
  for(let i=0;i<I.length;i+=3){const c=[0,1].map(k=>(P[I[i]*3+k]+P[I[i+1]*3+k]+P[I[i+2]*3+k])/3-middle[k]);expect(Math.hypot(c[0],c[1])).toBeGreaterThan(7*0.4);}
  const flag=await read('9108');expect(flag.report).toMatchObject({surfaces:[],approximate:[{sheetsMm2:57.6}]});expect(flag.body.volume).toBeCloseTo(8*8*8+57.6*0.2,1);expect(flag.body.bounds.max[1]-flag.body.bounds.min[1]).toBeLessThanOrEqual(8.2+1e-4);expect(formatLdrawReport(flag.report)).toContain('Sheets without thickness made 0.2 mm thick');
  const sleeve=await read('9109');expect(sleeve.report.surfaces).toMatchObject([{name:'Test Sleeve (9109)',reason:'opening'}]);expect(formatLdrawReport(sleeve.report)).toContain('closing them would cover something one can see: Test Sleeve (9109)');
 });
 it('keeps a part that does not close as a reference surface and says so',async()=>{
  const {fragment,report}=await ldrawImport(library({...libraryFiles(),...gapParts()}),{part:'9109'});validateDocument(fragment);
  expect(fragment.nodes[fragment.roots[0]]).toMatchObject({surface:true,reference:true});expect(fragment.version).toBe(66);
  expect(kernel.evaluate(fragment).bodies[0].indices.length).toBeGreaterThan(0);
  expect(formatLdrawReport(report)).toMatch(/1 parts came in as reference surfaces[^]*Test Sleeve \(9109\)/);
  // A fin of no thickness on one edge becomes a thin wall, and the report says so.
  const fin=await part('9002');expect(fin.report.surfaces).toEqual([]);expect(fin.report.approximate).toMatchObject([{name:'Test Shell (9002)',sheetsMm2:32}]);
 });
 it('reports library files without a licence instead of inventing credits',async()=>{
  const {fragment,report}=await part('9004');
  expect(fragment.provenance).toBeUndefined();expect(report.credits.unlicensed).toEqual(['parts/9004.dat']);expect(formatLdrawReport(report)).toContain('Library files without a licence line');
 });
 it('refuses missing files, unreadable numbers, recursion, other files and the limits as a whole',async()=>{
  const read=(text:string,options={})=>ldrawImport(library(),{name:'m.ldr',text},options),ref=(name:string)=>`1 4 0 0 0 1 0 0 0 1 0 0 0 1 ${name}`;
  await expect(read([ref('9001.dat'),ref('nope.dat')].join('\n'))).rejects.toThrow(/1 needed files: nope\.dat\. Nothing was imported/);
  await expect(ldrawImport(undefined,{name:'m.ldr',text:ref('9001.dat')})).rejects.toMatchObject({name:'LdrawMissingError',hadLibrary:false,missing:['9001.dat']});
  await expect(read('1 4 x 0 0 1 0 0 0 1 0 0 0 1 9001.dat')).rejects.toThrow(/cannot be read/);
  await expect(read('3 4 0 0 0 1 0 0 0 1')).rejects.toThrow(/face line/);
  await expect(read(`0 FILE a.ldr\n${ref('a.ldr')}`)).rejects.toThrow(/recursive/);
  await expect(read('solid cube\nendsolid')).rejects.toThrow(/not an LDraw file/);
  await expect(read('0 Nothing here')).rejects.toThrow(/no surfaces/);
  await expect(read(model(),{limits:{...LDRAW_LIMITS_DESKTOP,maxParts:1}})).rejects.toThrow(/more than 1 parts/);
  await expect(read(model(),{limits:{...LDRAW_LIMITS_DESKTOP,maxTriangles:20}})).rejects.toThrow(/more than 20 triangles/);
  await expect(read(model(),{limits:{...LDRAW_LIMITS_DESKTOP,maxFiles:2}})).rejects.toThrow(/more than 2 LDraw files/);
  await expect(part('../9001')).rejects.toBeInstanceOf(LdrawError);await expect(part('1234')).rejects.toThrow(/1234 is not in the LDraw library/);
  setLocale('de');try{await expect(part('1234')).rejects.toThrow(/Teil 1234 ist nicht/);}finally{setLocale('en');}
 });
});

describe('LDraw library sources',()=>{
 it('reads complete.zip in place and refuses damaged archives',async()=>{
  const bytes=libraryZip();let read=0;const source=blobSource(new Blob([bytes as BlobPart]));
  const zip=await openZipLdrawLibrary({size:source.size,read:(a,b)=>{read+=b-a;return source.read(a,b);}},'complete.zip');
  expect(zip.has('parts/9001.dat')).toBe(true);expect(zip.has('ldconfig.ldr')).toBe(true);
  expect(await zip.read('p/knob.dat')).toBe(libraryFiles()['p/knob.dat']);expect(read).toBeGreaterThan(0);
  expect((await ldrawImport(zip,{part:'9001.DAT'})).report.bodies).toBe(1);
  const damaged=bytes.slice(),name=Buffer.from(bytes).indexOf('ldraw/p/knob.dat');damaged[name+30]^=0xff;
  await expect((await openZipLdrawLibrary(blobSource(new Blob([damaged as BlobPart])),'x')).read('p/knob.dat')).rejects.toBeInstanceOf(LdrawError);
  await expect(openZipLdrawLibrary(blobSource(new Blob(['not a zip, but long enough'])),'x')).rejects.toThrow(/not a ZIP/);
 });
 it('fetches only the needed byte ranges from the mirror, also across chunks and without range support',async()=>{
  const files=libraryFiles(),index:Record<string,number[]>={},packed:Uint8Array[]=[];let at=0;
  for(const [path,text] of Object.entries(files)){const raw=strToU8(text),data=deflateSync(raw);index[path.toLowerCase()]=[at,data.length,raw.length,8];packed.push(data);at+=data.length;}
  const all=Buffer.concat(packed),chunkSize=100,chunks=Array.from({length:Math.ceil(all.length/chunkSize)},(_,i)=>({file:`z.${i}`,size:Math.min(chunkSize,all.length-i*chunkSize)}));
  for(const ranges of [true,false]){
   const asked:string[]=[];
   const fetcher=(async(url:string,init?:RequestInit)=>{
    const file=String(url).split('/').pop()!;asked.push(file);
    if(file==='manifest.json')return Response.json({format:1,source:{url:'x',date:'2026-11-29'},chunkSize,chunks});if(file==='files.json')return Response.json(index);
    const chunk=all.subarray(Number(file.slice(2))*chunkSize).subarray(0,chunkSize),m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')??'');
    return ranges&&m?new Response(chunk.subarray(+m[1],+m[2]+1),{status:206}):new Response(chunk);
   }) as typeof fetch;
   const mirror=await openLdrawMirror('https://example.org/library/',fetcher);
   expect(asked).toHaveLength(2);expect(mirror).toMatchObject({online:true,date:'2026-11-29'});
   expect(await mirror.read('p/knob.dat')).toBe(files['p/knob.dat']);expect((await ldrawImport(mirror,{part:'9001'})).report.filesRead).toBe(3);
  }
  await expect(openLdrawMirror('http://example.org/library/')).rejects.toThrow(/https/);
  await expect(openLdrawMirror('https://example.org/l/',(async()=>new Response('',{status:404})) as typeof fetch)).rejects.toThrow(/HTTP 404/);
 });
});

describe('LDraw part export',()=>{
 it('writes a certified part with edges that imports back to the same solid',async()=>{
  const session=createCadSession();session.add({kind:'box',size:[16,8,9.6]});const {bodies}=kernel.evaluate(session.state.document);
  const file=exportDocumentLdraw(session.state.document,bodies,[],{title:'My\nblock',author:'Me',license:'Licensed under CC0'});
  expect(file.name).toBe('my-block.dat');expect(file.report).toMatchObject({triangles:12,edgeLines:12,conditionalLines:0,watertight:true,sizeMm:[16,8,9.6],sizeLdu:[40,24,20]});
  expect(file.text).toMatch(/^0 My block\r\n0 Name: my-block\.dat\r\n0 Author: Me\r\n0 !LDRAW_ORG Unofficial_Part\r\n0 !LICENSE Licensed under CC0\r\n/);expect(file.text).toContain('0 BFC CERTIFY CCW');
  const back=kernel.evaluate((await ldrawImport(undefined,{name:file.name,text:file.text})).fragment).bodies[0];
  expect(back.volume).toBeCloseTo(16*8*9.6,2);expect(back.bounds.min[2]).toBeCloseTo(0,4);
  session.add({kind:'cylinder',radius:4,height:5,segments:24});
  const round=exportDocumentLdraw(session.state.document,kernel.evaluate(session.state.document).bodies,[session.state.document.roots[1]],{conditionalLines:true});
  expect(round.report).toMatchObject({edgeLines:48,conditionalLines:24});expect(round.text).not.toContain('!LICENSE');
  const two=exportLdrawPart([{name:'a',color:'#ff0000',positions:bodies[0].positions,indices:bodies[0].indices},{name:'b',color:'#00ff00',positions:bodies[0].positions,indices:bodies[0].indices}]);
  expect(two.text).toContain('3 0x2FF0000 ');expect(two.text).toContain('3 0x200FF00 ');
 });
 it('credits recorded sources in the file and never exports references',async()=>{
  const {fragment}=await part('9001');
  expect(exportDocumentLdraw(fragment,kernel.evaluate(fragment).bodies,[]).text).toMatch(/0 \/\/ Attribution: "Test Block 1 x 2".*Prim Maker/);
  const reference=(await part('9001',{reference:true})).fragment,bodies=kernel.evaluate(reference).bodies;
  expect(()=>exportDocumentLdraw(reference,bodies,[])).toThrow(/no solid body/);expect(()=>exportDocumentLdraw(reference,bodies,reference.roots)).toThrow(/reference body/);
 });
});

describe('LDraw commands, MCP and CLI',()=>{
 it('runs ldraw part, import ldraw and export ldraw with one Undo step each',async()=>{
  const seen:unknown[]=[],ldraw:LdrawHost={
   async part(request){seen.push(request);const read=await part(request.part,{reference:!request.solid,...(request.at?{at:request.at}:{}),...(request.colour?{colour:request.colour}:{})});return {fragment:read.fragment,output:formatLdrawReport(read.report)};},
   async model(file,request){const read=await ldrawImport(library(),{name:file.name,text:new TextDecoder().decode(file.bytes)},request.split?{split:request.split}:{});return {fragment:read.fragment,output:formatLdrawReport(read.report)};},
   async export(document,ids,request){const file=exportDocumentLdraw(document,kernel.evaluate(document).bodies,ids,request);return {file,output:file.name};}};
  const session=createCadSession(),journal=createCommandJournal(session),runner=createCommandRunner(session,{ldraw,journal,readFile:async name=>({name,bytes:strToU8(model())})});
  const inserted=await runner.runAsync('ldraw part 9001 --color 4 --at 10,0,5');
  expect(inserted).toMatchObject({edited:true,invocation:'ldraw part "9001" --colour 4 --at 10,0,5'});expect(seen).toEqual([{part:'9001',colour:'4',at:[10,0,5]}]);
  const node=session.state.document.nodes[session.state.document.roots[0]];expect(node).toMatchObject({reference:true,color:'#c91a09'});expect(node.transform.position).toEqual([10,0,10.6]);
  expect(session.history.past).toHaveLength(1);expect(hasModelAttribution(session.state.document)).toBe(false);// a reference never ships
  await runner.runAsync('import ldraw "model.ldr" --by-colour');expect(session.history.past).toHaveLength(2);expect(session.state.document.roots).toHaveLength(3);
  const exported=await runner.runAsync('export ldraw "model Red" --title "Red part" --edge-angle 45');
  expect(exported).toMatchObject({edited:false,file:{name:'red-part.dat',mime:'application/x-ldraw'}});
  expect(parseDocument(serializeDocument(session.state.document)).provenance!.records).toHaveLength(2);
  session.undo();session.undo();expect(session.state.document.roots).toHaveLength(0);
  for(const line of ['ldraw','ldraw part','ldraw part 1 2','ldraw part 1 --nope','import ldraw a b'])await expect(runner.runAsync(line)).rejects.toThrow(/Usage/);
  expect(()=>runner.run('ldraw part 9001')).toThrow(/runAsync/);
 });
 it('imports, inserts and exports through MCP and the CLI with a library on disk',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'cad-ldraw-'));
  try{
   const zip=join(folder,'complete.zip'),extracted=join(folder,'lib');await writeFile(zip,libraryZip());
   for(const [path,text] of Object.entries(libraryFiles())){await mkdir(dirname(join(extracted,'ldraw',path)),{recursive:true});await writeFile(join(extracted,'ldraw',path),text);}
   const {createCodeHost}=await import('../apps/mcp/host.mjs') as any,host=await createCodeHost({ldrawLibrary:zip});
   try{
    const {revision}=await host.call('cad_get_model'),base64=Buffer.from(model()).toString('base64');
    const preview=await host.call('cad_import_ldraw',{name:'model.ldr',base64,expectedRevision:revision,preview:true});expect(preview).toMatchObject({committed:false,revision});
    const placed=await host.call('cad_insert_ldraw_part',{part:'9001',solid:true,position:[0,0,0],expectedRevision:revision});
    expect(placed).toMatchObject({committed:true,objectIds:[expect.any(String)]});expect(placed.credits).toContain('p/knob.dat');
    const printed=await host.call('cad_run_commands',{commands:'box 4,4,4 0,0,2',expectedRevision:placed.revision});
    const {interfering}=await host.call('cad_check_interference',{});expect(interfering).toHaveLength(1);expect([interfering[0].a,interfering[0].b]).toContain(placed.objectIds[0]);
    const stl=await host.call('cad_export_stl',{modificationNotes:'unchanged'});
    expect(Buffer.from(stl.files[1].base64,'base64').toString()).toContain('Prim Maker');
    const dat=await host.call('cad_export_ldraw',{objectIds:[placed.objectIds[0]],title:'Copy'});expect(Buffer.from(dat.base64,'base64').toString()).toContain('0 Name: copy.dat');
    await expect(host.call('cad_insert_ldraw_part',{part:'4242',expectedRevision:printed.revision})).rejects.toThrow(/4242 is not in/);
    const ran=await host.call('cad_run_commands',{commands:'ldraw part 9001 --at 0,20,0\nexport ldraw "Box"',expectedRevision:printed.revision});
    expect(ran.results[1].file.name).toBe('box.dat');
   }finally{await host.dispose();}
   const project=join(folder,'p.bcad'),cli=async(...args:string[])=>JSON.parse((await promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args,'--ldraw-lib',extracted],{maxBuffer:64*1024*1024})).stdout);
   await writeFile(join(folder,'main.ldr'),'0 Main\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 sub.ldr\n');await writeFile(join(folder,'sub.ldr'),model());
   const imported=await cli('import',project,join(folder,'main.ldr'),'--by-colour','--credits',join(folder,'credits.txt'));
   expect(imported).toMatchObject({committed:true,report:{bodies:2,parts:2}});expect(await readFile(join(folder,'credits.txt'),'utf8')).toContain('Prim Maker');
   const written=await cli('dat',project,join(folder,'out.dat'),'--author','Me');expect(written.report.watertight).toBe(true);
   expect(await readFile(join(folder,'out.dat'),'utf8')).toContain('0 Author: Me');
  }finally{await rm(folder,{recursive:true,force:true});}
 },180000);
 it('names the library places when there is none',async()=>{
  const {createLdrawLibraries,ldrawLibraryHint}=await import('../apps/mcp/ldraw-library.mjs') as any;
  await expect(createLdrawLibraries('/nonexistent/ldraw')(false)).rejects.toThrow(/No LDraw library at/);expect(ldrawLibraryHint()).toMatch(/LDRAW_LIB.*--online/);
  expect(new LdrawMissingError(['a.dat'],false)).toBeInstanceOf(LdrawError);
 });
 it('closes concentric wheel/gear ring gaps (> 2.5 mm) and handles 800 rims quickly (P4b)',async()=>{
  const {weld,capLoops,buildShells}=await import('../packages/geometry/src/ldraw/mesh.js');
  // 1. 400 open square chimneys (800 flat rims): AABB-culled capLoops completes well under 2 s.
  const tris:{c:string;v:number[]}[]=[];
  for(let gx=0;gx<20;gx++)for(let gy=0;gy<20;gy++){
   const x=gx*4,y=gy*4,s=2,h=2;
   const walls:[number[],number[],number[],number[]][]=[
    [[x,y,0],[x+s,y,0],[x+s,y,h],[x,y,h]],
    [[x+s,y,0],[x+s,y+s,0],[x+s,y+s,h],[x+s,y,h]],
    [[x+s,y+s,0],[x,y+s,0],[x,y+s,h],[x+s,y+s,h]],
    [[x,y+s,0],[x,y,0],[x,y,h],[x,y+s,h]],
   ];
   for(const [a,b,c,d] of walls){tris.push({c:'4',v:[...a,...b,...c]},{c:'4',v:[...a,...c,...d]});}
  }
  const t0=performance.now();
  const capped=capLoops(weld(tris,1e-3),0.02);
  expect(capped.capped).toBe(800);expect(capped.skipped).toBe(0);
  expect(performance.now()-t0).toBeLessThan(2000);
  // 2. Concentric wheel/gear flange with a 6 mm radial gap (> TUBE_WALL_MM=2.5) and 0.15 mm axial step:
  //    outer wall r=12, inner bore wall r=6, closed at bottom z=0, open at top (z=10 outer, z=9.85 inner).
  const ringTris:{c:string;p:number;v:number[]}[]=[];
  const N=16,R=12,r=6,H=10,hInner=9.85;
  for(let i=0;i<N;i++){
   const a0=i*2*Math.PI/N,a1=(i+1)%N*2*Math.PI/N;
   const o0=[R*Math.cos(a0),R*Math.sin(a0)],o1=[R*Math.cos(a1),R*Math.sin(a1)];
   const i0=[r*Math.cos(a0),r*Math.sin(a0)],i1=[r*Math.cos(a1),r*Math.sin(a1)];
   ringTris.push({c:'4',p:0,v:[o0[0],o0[1],0,o1[0],o1[1],0,o1[0],o1[1],H]},{c:'4',p:0,v:[o0[0],o0[1],0,o1[0],o1[1],H,o0[0],o0[1],H]});
   ringTris.push({c:'4',p:0,v:[i1[0],i1[1],0,i0[0],i0[1],0,i0[0],i0[1],hInner]},{c:'4',p:0,v:[i1[0],i1[1],0,i0[0],i0[1],hInner,i1[0],i1[1],hInner]});
   ringTris.push({c:'4',p:0,v:[o1[0],o1[1],0,o0[0],o0[1],0,i0[0],i0[1],0]},{c:'4',p:0,v:[o1[0],o1[1],0,i0[0],i0[1],0,i1[0],i1[1],0]});
  }
  const shells=buildShells(ringTris);
  expect(shells).toHaveLength(1);
  expect(shells[0].report.watertight).toBe(true);
  expect(shells[0].report.volume).toBeGreaterThan(Math.PI*(R*R-r*r)*H*0.85);
 });
});
