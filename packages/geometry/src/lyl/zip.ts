// SPDX-License-Identifier: BSD-3-Clause
// A bounded ZIP reader for Layerling project files (.lyl): the central directory is read and
// checked before anything is expanded, so an archive that would expand past the limits (a zip
// bomb), holds unsafe paths, is encrypted or uses another compression than stored or deflate is
// refused before its first entry is inflated. Each entry is inflated into a buffer of the size its
// directory record declares (one byte more, to notice a stream that keeps going) and checked
// against its CRC-32.
//
// Clean-room provenance: original CrispCAD code, written on 2026-12-11 from the ZIP file format
// (PKWARE APPNOTE) and Layerling's published format description `docs/LYL_PROJECT_FORMAT.md`
// (henmedia/layerling at commit 1ddfbe1beb87f91adf29d1c5d50222186b4bf462). No Layerling code was
// read or used. See docs/LYL-IMPORT.md. Inflate is fflate's (MIT, already a dependency).
import {inflateSync} from 'fflate';
import {t} from '@brickwright/cad-core';

export interface ZipLimits {
 /** Archive entries (directories included). */
 readonly maxEntries:number;
 /** All entries together, expanded (bytes). */
 readonly maxExpandedBytes:number;
 /** One entry, expanded (bytes). */
 readonly maxEntryBytes:number;
 /** Expanded size over compressed size; entries above it are refused as a likely zip bomb
  * (only checked for entries that expand past 1 MiB). */
 readonly maxRatio:number;
}
export interface ZipEntry {readonly name:string;readonly method:0|8;readonly compressedSize:number;readonly size:number;readonly crc:number;readonly offset:number}

/** A refusal of the .lyl reader: the whole file is refused, nothing is imported. */
export class LylError extends Error{constructor(message:string){super(message);this.name='LylError';}}

const CRC_TABLE=(()=>{const table=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;table[n]=c>>>0;}return table;})();
export function crc32(bytes:Uint8Array):number{let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=CRC_TABLE[(c^bytes[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}

/** A path inside the archive that is safe to name: relative, `/`-separated, no `.` or `..` parts,
 * no backslashes, drive letters or control characters. */
export function safeEntryName(name:string):boolean{
 if(!name||name.length>512||name.startsWith('/')||/[\\\u0000-\u001f\u007f]/.test(name)||/^[A-Za-z]:/.test(name))return false;
 return name.split('/').every((part,i,parts)=>part!=='.'&&part!=='..'&&(part!==''||i===parts.length-1));
}

/** Reads the central directory: every entry, checked against the limits, nothing expanded yet. */
export function readZipDirectory(bytes:Uint8Array,limits:ZipLimits,kind='.lyl'):Map<string,ZipEntry>{
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.length<22||view.getUint32(0,true)!==0x04034b50)throw new LylError(t`The ${kind} file is not a ZIP archive.`);
 // The end-of-central-directory record: the last 22 bytes, or earlier by a comment of at most 64 KiB.
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-22-65535);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break;}
 if(end<0)throw new LylError(t`The ${kind} file is not a complete ZIP archive (no central directory).`);
 const disk=view.getUint16(end+4,true),startDisk=view.getUint16(end+6,true),count=view.getUint16(end+10,true),size=view.getUint32(end+12,true),start=view.getUint32(end+16,true);
 if(disk!==0||startDisk!==0||view.getUint16(end+8,true)!==count)throw new LylError(t('Split ZIP archives are not supported.'));
 if(count===0xffff||start===0xffffffff||size===0xffffffff)throw new LylError(t`ZIP64 archives are not supported in ${kind} files.`);
 if(count>limits.maxEntries)throw new LylError(t`The ${kind} file has more than ${limits.maxEntries} entries.`);
 if(start+size>end)throw new LylError(t`The ${kind} file has a damaged ZIP directory.`);
 const entries=new Map<string,ZipEntry>(),decoder=new TextDecoder('utf-8',{fatal:true});let total=0,at=start;
 for(let i=0;i<count;i++){
  if(at+46>end||view.getUint32(at,true)!==0x02014b50)throw new LylError(t`The ${kind} file has a damaged ZIP directory.`);
  const flags=view.getUint16(at+8,true),method=view.getUint16(at+10,true),crc=view.getUint32(at+16,true),compressedSize=view.getUint32(at+20,true),entrySize=view.getUint32(at+24,true);
  const nameLength=view.getUint16(at+28,true),extraLength=view.getUint16(at+30,true),commentLength=view.getUint16(at+32,true),offset=view.getUint32(at+42,true);
  if(at+46+nameLength>end)throw new LylError(t`The ${kind} file has a damaged ZIP directory.`);
  let name:string;try{name=decoder.decode(bytes.subarray(at+46,at+46+nameLength));}catch{throw new LylError(t`The ${kind} file has an entry whose name is not UTF-8.`);}
  at+=46+nameLength+extraLength+commentLength;
  if(flags&1||flags&0x40)throw new LylError(t`The ${kind} file is encrypted.`);
  if(!safeEntryName(name))throw new LylError(t`The ${kind} file has an unsafe path: ${name.slice(0,80)}`);
  if(entries.has(name))throw new LylError(t`The ${kind} file holds ${name.slice(0,80)} twice.`);
  if(name.endsWith('/'))continue;
  if(method!==0&&method!==8)throw new LylError(t`The ${kind} file uses an unsupported compression (method ${method}).`);
  if(compressedSize===0xffffffff||entrySize===0xffffffff)throw new LylError(t`ZIP64 archives are not supported in ${kind} files.`);
  if(method===0&&compressedSize!==entrySize)throw new LylError(t`The ${kind} file has a damaged ZIP directory.`);
  if(entrySize>limits.maxEntryBytes)throw new LylError(t`${name.slice(0,80)} in the ${kind} file expands to more than ${Math.floor(limits.maxEntryBytes/1048576)} MiB.`);
  if(entrySize>1048576&&entrySize>limits.maxRatio*Math.max(1,compressedSize))throw new LylError(t`${name.slice(0,80)} in the ${kind} file is compressed more than ${limits.maxRatio}:1 (a likely zip bomb).`);
  total+=entrySize;
  if(total>limits.maxExpandedBytes)throw new LylError(t`The ${kind} file expands to more than ${Math.floor(limits.maxExpandedBytes/1048576)} MiB.`);
  if(offset+30>bytes.length)throw new LylError(t`The ${kind} file has a damaged ZIP directory.`);
  entries.set(name,{name,method:method as 0|8,compressedSize,size:entrySize,crc,offset});
 }
 return entries;
}

/** One entry's bytes: inflated into exactly its declared size and checked against its CRC-32. */
export function readZipEntry(bytes:Uint8Array,entry:ZipEntry,kind='.lyl'):Uint8Array{
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),at=entry.offset;
 if(view.getUint32(at,true)!==0x04034b50)throw new LylError(t`The ${kind} file has a damaged entry: ${entry.name.slice(0,80)}`);
 const dataStart=at+30+view.getUint16(at+26,true)+view.getUint16(at+28,true),data=bytes.subarray(dataStart,dataStart+entry.compressedSize);
 if(data.length!==entry.compressedSize)throw new LylError(t`The ${kind} file is cut short: ${entry.name.slice(0,80)}`);
 let out:Uint8Array;
 if(entry.method===0)out=data;
 else{
  try{out=inflateSync(data,{out:new Uint8Array(entry.size+1)});}catch{throw new LylError(t`The ${kind} file has a damaged entry: ${entry.name.slice(0,80)}`);}
  // fflate stops at the end of the buffer it is given: a full extra byte means the stream is longer than declared.
  if(out.length!==entry.size)throw new LylError(t`The ${kind} file has a damaged entry: ${entry.name.slice(0,80)}`);
 }
 if(crc32(out)!==entry.crc)throw new LylError(t`The ${kind} file has a damaged entry (checksum): ${entry.name.slice(0,80)}`);
 return out;
}
