// SPDX-License-Identifier: BSD-3-Clause
// The LDraw library on this machine for the MCP host and the CLI: the official complete.zip (read in
// place) or an extracted folder. The online mirror is opened only when a call asks for it.
// Adapted from ldraw-stl (src/node/library.mjs) by its author; see docs/LDRAW.md.
import {open,readFile,readdir,stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {t} from '@brickwright/cad-core';
import {entriesLdrawLibrary,openLdrawMirror,openZipLdrawLibrary} from '@brickwright/cad-geometry';

const home=path=>path.replace(/^~(?=$|[\\/])/,homedir());
/** Where a library is looked for: $LDRAW_LIB, then the usual places. */
export const ldrawLibraryPaths=()=>[process.env.LDRAW_LIB,'~/.cache/ldraw/complete.zip','~/ldraw','~/Library/Caches/BrickStore/ldraw/complete.zip'].filter(Boolean).map(path=>resolve(home(path)));
async function openPath(path){
 const info=await stat(path).catch(()=>undefined);if(!info)return undefined;
 if(info.isDirectory()){
  // complete.zip unpacks into a folder named ldraw; a folder holding it works too.
  const inner=join(path,'ldraw'),root=(await stat(join(path,'parts')).catch(()=>undefined))?.isDirectory()?path:(await stat(join(inner,'parts')).catch(()=>undefined))?.isDirectory()?inner:undefined;
  if(!root)throw new Error(t`${path} holds no LDraw parts folder.`);
  const files=[];
  for(const folder of ['parts','parts/s','p','p/8','p/48','models'])for(const name of await readdir(join(root,folder)).catch(()=>[]))if(/\.(dat|ldr|mpd)$/i.test(name))files.push([`${folder}/${name}`,()=>readFile(join(root,folder,name),'utf8')]);
  for(const name of await readdir(root))if(/^ldconfig\.ldr$/i.test(name))files.push([name,()=>readFile(join(root,name),'utf8')]);
  return entriesLdrawLibrary(files,path);
 }
 const source={size:info.size,async read(start,end){
  const file=await open(path,'r');
  try{const bytes=new Uint8Array(end-start),{bytesRead}=await file.read(bytes,0,bytes.length,start);if(bytesRead!==bytes.length)throw new Error(t`${path} changed while it was read.`);return bytes;}finally{await file.close();}
 }};
 return openZipLdrawLibrary(source,path);
}
/** Finds the library once per host. `path` (the --ldraw-lib option) must exist; the usual places may be empty. */
export function createLdrawLibraries(path){
 let local,mirror;
 return async online=>{
  if(online)return mirror??=openLdrawMirror().catch(error=>{mirror=undefined;throw error;});
  return local??=(async()=>{
   if(path){const library=await openPath(resolve(home(path)));if(!library)throw new Error(t`No LDraw library at ${path}.`);return library;}
   for(const candidate of ldrawLibraryPaths()){const library=await openPath(candidate);if(library)return library;}
   return undefined;
  })().catch(error=>{local=undefined;throw error;});
 };
}
/** What to do without a library, added to a refusal. */
export const ldrawLibraryHint=()=>t`Set LDRAW_LIB (or pass --ldraw-lib) to complete.zip from library.ldraw.org or an extracted library folder, or allow the online mirror with online: true (--online). Looked in: ${ldrawLibraryPaths().join(', ')}.`;
