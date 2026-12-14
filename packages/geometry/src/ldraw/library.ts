// SPDX-License-Identifier: BSD-3-Clause
// Where LDraw files come from: the official complete.zip (read in place, one file at a time, from a
// picked file or a file on disk), an extracted library folder, files in memory, or the opt-in
// online mirror that ldraw-stl publishes (the same library repacked as one ZIP cut into chunks, of
// which only the bytes of the files a model needs are fetched with HTTP range requests).
//
// Adapted from ldraw-stl (https://github.com/CrispStrobe/ldraw-stl, src/core/zip.mjs, src/node/library.mjs
// and web/library.mjs at defa2e2) by its author, CrispStrobe, the sole copyright holder, who
// contributes this adaptation to CrispCAD under BSD-3-Clause (ldraw-stl itself is published under
// MPL-2.0). See THIRD-PARTY-NOTICES.md and docs/LDRAW.md. Changes: one random-access ZIP reader for
// browsers and Node, bounded directory and entry sizes, CRC checks, fflate's inflate (MIT).
import {inflateSync} from 'fflate';
import {t} from '@brickwright/cad-core';
import {LdrawError} from './parse.js';

/** An LDraw library: files by lowercase, `/`-separated path (`parts/3001.dat`, `p/stud.dat`, `ldconfig.ldr`). */
export interface LdrawLibrary {
 has(rel:string):boolean;
 read(rel:string):Promise<string>;
 /** What it is, for reports: a file name, a folder or the mirror. */
 readonly label:string;
 /** The library update it holds (YYYY-MM-DD), when known. */
 readonly date?:string;
 /** Files come over the network. */
 readonly online?:boolean;
}
/** Bytes that can be read in ranges: a picked File, a file on disk, an HTTP resource. */
export interface RandomAccessSource {readonly size:number;read(start:number,end:number):Promise<Uint8Array>}

/** One file of a library at most this large, expanded. */
export const LDRAW_MAX_LIBRARY_FILE_BYTES=8*1024*1024;
const MAX_DIRECTORY_BYTES=32*1024*1024,MAX_ENTRIES=200000;
const decoder=new TextDecoder();
const CRC_TABLE=(()=>{const table=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;table[n]=c>>>0;}return table;})();
function crc32(bytes:Uint8Array){let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=CRC_TABLE[(c^bytes[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
/** A library path from a path inside an archive or folder: lowercase, without a leading `ldraw/`
 * (or any folder above `parts/`, `p/`, `models/`). */
export function libraryPath(name:string):string|null{
 const parts=name.replace(/\\/g,'/').toLowerCase().split('/').filter(Boolean);
 if(parts.some(p=>p==='..'||p==='.'))return null;
 const at=parts.findIndex(p=>p==='parts'||p==='p'||p==='models');
 if(at>=0)return parts.slice(at).join('/');
 const last=parts[parts.length-1];
 return last==='ldconfig.ldr'?last:null;
}
interface ZipEntry {method:number;csize:number;usize:number;local:number;crc:number}
function inflate(entry:ZipEntry,data:Uint8Array,rel:string):Uint8Array{
 let out:Uint8Array;
 if(entry.method===0)out=data;
 else if(entry.method===8){try{out=inflateSync(data,{out:new Uint8Array(entry.usize+1)});}catch{throw new LdrawError(t`${rel} in the LDraw library cannot be expanded.`);}}
 else throw new LdrawError(t`${rel} in the LDraw library uses an unsupported compression.`);
 if(out.length!==entry.usize||crc32(out)!==entry.crc)throw new LdrawError(t`${rel} in the LDraw library is damaged (size or CRC-32 differ).`);
 return out;
}
/** The LDraw library in a ZIP archive (the official complete.zip, or ldraw-stl's repacked mirror),
 * read in place: the central directory once, then one entry per file a model needs. */
export async function openZipLdrawLibrary(source:RandomAccessSource,label:string,options:{date?:string}={}):Promise<LdrawLibrary>{
 const size=source.size;
 if(size<22)throw new LdrawError(t('The LDraw library is not a ZIP archive.'));
 const tailStart=Math.max(0,size-65557),tail=await source.read(tailStart,size),view=new DataView(tail.buffer,tail.byteOffset,tail.byteLength);
 let eocd=-1;
 for(let i=tail.length-22;i>=0;i--)if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}
 if(eocd<0)throw new LdrawError(t('The LDraw library is not a ZIP archive.'));
 const count=view.getUint16(eocd+10,true),cdSize=view.getUint32(eocd+12,true),cdOffset=view.getUint32(eocd+16,true);
 if(count===0xffff||cdSize===0xffffffff||cdOffset===0xffffffff)throw new LdrawError(t('ZIP64 archives are not supported for the LDraw library.'));
 if(cdSize>MAX_DIRECTORY_BYTES||count>MAX_ENTRIES||cdOffset+cdSize>size)throw new LdrawError(t('The LDraw library ZIP has a damaged or oversized directory.'));
 const cd=await source.read(cdOffset,cdOffset+cdSize),dv=new DataView(cd.buffer,cd.byteOffset,cd.byteLength),entries=new Map<string,ZipEntry>();
 let p=0;
 for(let n=0;n<count;n++){
  if(p+46>cd.length||dv.getUint32(p,true)!==0x02014b50)throw new LdrawError(t('The LDraw library ZIP has a damaged or oversized directory.'));
  const flags=dv.getUint16(p+8,true),method=dv.getUint16(p+10,true),crc=dv.getUint32(p+16,true),csize=dv.getUint32(p+20,true),usize=dv.getUint32(p+24,true);
  const nlen=dv.getUint16(p+28,true),elen=dv.getUint16(p+30,true),clen=dv.getUint16(p+32,true),local=dv.getUint32(p+42,true);
  const name=decoder.decode(cd.subarray(p+46,p+46+nlen));p+=46+nlen+elen+clen;
  if(name.endsWith('/')||flags&1)continue;// folders; encrypted entries are never read
  const rel=libraryPath(name);
  if(rel&&!entries.has(rel))entries.set(rel,{method,csize,usize,local,crc});
 }
 if(!entries.size)throw new LdrawError(t('The ZIP archive holds no LDraw parts (parts/ or p/).'));
 return {label,...(options.date?{date:options.date}:{}),
  has:rel=>entries.has(rel),
  async read(rel){
   const entry=entries.get(rel);
   if(!entry)throw new LdrawError(t`${rel} is not in the LDraw library.`);
   if(entry.usize>LDRAW_MAX_LIBRARY_FILE_BYTES||entry.csize>LDRAW_MAX_LIBRARY_FILE_BYTES)throw new LdrawError(t`${rel} in the LDraw library is too large.`);
   const header=await source.read(entry.local,Math.min(size,entry.local+30));
   const hv=new DataView(header.buffer,header.byteOffset,header.byteLength);
   if(header.length<30||hv.getUint32(0,true)!==0x04034b50)throw new LdrawError(t`${rel} in the LDraw library is damaged (size or CRC-32 differ).`);
   const start=entry.local+30+hv.getUint16(26,true)+hv.getUint16(28,true);
   if(start+entry.csize>size)throw new LdrawError(t`${rel} in the LDraw library is damaged (size or CRC-32 differ).`);
   return decoder.decode(inflate(entry,await source.read(start,start+entry.csize),rel));
  }};
}
/** A library from files by path (an extracted folder, a picked folder, test fixtures). Paths are
 * mapped with libraryPath; text is read on demand. */
export function entriesLdrawLibrary(files:Iterable<readonly [string,string|(()=>Promise<string>)]>,label:string,options:{date?:string}={}):LdrawLibrary{
 const map=new Map<string,string|(()=>Promise<string>)>();
 for(const [path,text] of files){const rel=libraryPath(path);if(rel&&!map.has(rel))map.set(rel,text);}
 return {label,...(options.date?{date:options.date}:{}),has:rel=>map.has(rel),
  async read(rel){
   const entry=map.get(rel);if(entry===undefined)throw new LdrawError(t`${rel} is not in the LDraw library.`);
   const text=typeof entry==='string'?entry:await entry();
   if(text.length>LDRAW_MAX_LIBRARY_FILE_BYTES)throw new LdrawError(t`${rel} in the LDraw library is too large.`);
   return text;
  }};
}

/** ldraw-stl's online mirror of the LDraw.org Parts Library (CC BY 4.0; parts/, p/ and LDConfig.ldr). */
export const LDRAW_MIRROR_URL='https://crispstrobe.github.io/ldraw-stl/library/';
interface MirrorManifest {format:1;source:{url:string;date:string};zip:{bytes:number;sha256:string};chunkSize:number;chunks:{file:string;size:number}[]}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** Opens the online mirror: its manifest and file index (about 1.6 MB), then for each file only its
 * bytes, by HTTP range request (a server that ignores ranges sends whole 8 MiB chunks, kept once). */
export async function openLdrawMirror(base:string=LDRAW_MIRROR_URL,fetcher:typeof fetch=globalThis.fetch.bind(globalThis),options:{onFetch?:(rel:string)=>void}={}):Promise<LdrawLibrary>{
 if(!/^https:\/\/[^/?#]+\/(?:[^?#]*\/)?$/.test(base))throw new LdrawError(t('The LDraw mirror address must be an https:// folder.'));
 const json=async(file:string)=>{
  let response:Response;
  try{response=await fetcher(base+file);}catch(error){throw new LdrawError(t`The online LDraw library cannot be reached: ${error instanceof Error?error.message:String(error)}`);}
  if(!response.ok)throw new LdrawError(t`The online LDraw library answered ${file} with HTTP ${response.status}.`);
  try{return await response.json() as unknown;}catch{throw new LdrawError(t`The online LDraw library sent an unreadable ${file}.`);}
 };
 const [manifest,files]=await Promise.all([json('manifest.json'),json('files.json')]);
 const m=manifest as MirrorManifest;
 if(!record(manifest)||m.format!==1||!Number.isSafeInteger(m.chunkSize)||m.chunkSize<1||!Array.isArray(m.chunks)||!m.chunks.length||m.chunks.length>64||
  !m.chunks.every(c=>record(c)&&typeof c.file==='string'&&/^[A-Za-z0-9._-]+$/.test(c.file)&&Number.isSafeInteger(c.size))||!record(files))throw new LdrawError(t('The online LDraw library sent an index this version cannot read.'));
 const index=files as Record<string,unknown>,total=m.chunks.reduce((s,c)=>s+c.size,0);
 const whole=new Map<number,Promise<Uint8Array>>();let ranges:boolean|null=null;
 const fetchChunk=async(c:number,init?:RequestInit)=>{
  let response:Response;
  try{response=await fetcher(base+m.chunks[c].file,init);}catch(error){throw new LdrawError(t`The online LDraw library cannot be reached: ${error instanceof Error?error.message:String(error)}`);}
  if(!response.ok)throw new LdrawError(t`The online LDraw library answered ${m.chunks[c].file} with HTTP ${response.status}.`);
  return response;
 };
 const wholeChunk=(c:number)=>{let chunk=whole.get(c);if(!chunk){chunk=fetchChunk(c).then(async r=>new Uint8Array(await r.arrayBuffer()));whole.set(c,chunk);}return chunk;};
 async function slice(c:number,s:number,e:number):Promise<Uint8Array>{
  if(ranges!==false){
   const response=await fetchChunk(c,{headers:{Range:`bytes=${s}-${e-1}`}});
   if(response.status===206){ranges=true;return new Uint8Array(await response.arrayBuffer());}
   ranges=false;const all=new Uint8Array(await response.arrayBuffer());whole.set(c,Promise.resolve(all));return all.subarray(s,e);
  }
  return (await wholeChunk(c)).subarray(s,e);
 }
 const source:RandomAccessSource={size:total,async read(start,end){
  const parts:Uint8Array[]=[];
  for(let c=Math.floor(start/m.chunkSize);c*m.chunkSize<end&&c<m.chunks.length;c++)parts.push(await slice(c,Math.max(start,c*m.chunkSize)-c*m.chunkSize,Math.min(end,(c+1)*m.chunkSize)-c*m.chunkSize));
  if(parts.length===1)return parts[0];
  const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let o=0;for(const p of parts){out.set(p,o);o+=p.length;}return out;
 }};
 const entry=(rel:string)=>{const e=index[rel];return Array.isArray(e)&&e.length>=4&&e.slice(0,4).every(Number.isSafeInteger)?e as number[]:undefined;};
 const date=typeof m.source?.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(m.source.date)?m.source.date:undefined;
 return {label:t`LDraw.org Parts Library, online mirror ${base}${date?` (update ${date})`:''}`,online:true,...(date?{date}:{}),
  has:rel=>entry(rel)!==undefined,
  async read(rel){
   const e=entry(rel);if(!e)throw new LdrawError(t`${rel} is not in the LDraw library.`);
   const [start,csize,usize,method]=e;
   if(usize>LDRAW_MAX_LIBRARY_FILE_BYTES||csize>LDRAW_MAX_LIBRARY_FILE_BYTES||start+csize>total)throw new LdrawError(t`${rel} in the LDraw library is too large.`);
   options.onFetch?.(rel);
   const data=await source.read(start,start+csize);
   let out:Uint8Array;
   if(method===0)out=data;
   else if(method===8){try{out=inflateSync(data,{out:new Uint8Array(usize+1)});}catch{throw new LdrawError(t`${rel} in the LDraw library cannot be expanded.`);}}
   else throw new LdrawError(t`${rel} in the LDraw library uses an unsupported compression.`);
   if(out.length!==usize)throw new LdrawError(t`${rel} in the LDraw library is damaged (size or CRC-32 differ).`);
   return decoder.decode(out);
  }};
}
/** A random-access view of a Blob (a picked File): only the ranges asked for are read. */
export function blobSource(blob:Blob):RandomAccessSource{
 return {size:blob.size,async read(start,end){return new Uint8Array(await blob.slice(start,end).arrayBuffer());}};
}
