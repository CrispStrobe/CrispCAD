// SPDX-License-Identifier: BSD-3-Clause
// Standalone STL repair deliberately avoids project placement and history.
import {constants,copyFile,link,mkdir,readFile,stat,unlink,writeFile} from 'node:fs/promises';
import {basename,dirname,extname,join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {parseArgs} from 'node:util';
import {setLocale,t} from '@brickwright/cad-core';
import {createGeometryKernel,exportSTL,readSTLForRepair,repairMesh,measureMeshDeviation} from '@brickwright/cad-geometry';

export const repairUsage=()=>t('node apps/cli/crispcad.mjs repair <input.stl> <output.stl> | repair <input.stl>... --out <directory> [--mode conservative|standard|aggressive] [--min-wall <mm>] [--report <file.json>] [--dry-run]\n');

// Publish only a complete file. link fails if a destination (including a
// symlink or another name for an input) already exists.
async function publish(path,bytes){
 const temp=join(dirname(path),'.repair-'+randomUUID());
 try{
  await writeFile(temp,bytes,{flag:'wx'});
  try{await link(temp,path);}
  catch(error){
   // Removable drives can use filesystems without hard links.
   if(!['ENOTSUP','EOPNOTSUPP','EPERM','ENOSYS'].includes(error.code))throw error;
   await copyFile(temp,path,constants.COPYFILE_EXCL);
  }
 }finally{await unlink(temp).catch(()=>{});}
}

function settings(argv){
 const str={type:'string'};
 const {values,positionals}=parseArgs({args:argv,allowPositionals:true,options:{
  locale:str,mode:str,'min-wall':str,report:str,out:str,'dry-run':{type:'boolean'},help:{type:'boolean'}
 }});
 if(values.locale)setLocale(values.locale);
 if(values.help)return;
 const [action,...inputs]=positionals,mode=values.mode??'standard',dryRun=!!values['dry-run'];
 const minWallMm=Number(values['min-wall']??0.8);
 const invalid=()=>{throw new Error(repairUsage());};
 if(action!=='repair'||!inputs.length||!['standard','conservative','aggressive'].includes(mode)
    ||!Number.isFinite(minWallMm)||minWallMm<=0||minWallMm>1e5||values.out===''||values.report==='')invalid();
 const output=!values.out&&!dryRun?inputs.pop():undefined;
 if(output!==undefined&&inputs.length!==1)invalid();
 if(!inputs.length||!inputs.every(file=>/\.stl$/i.test(file))||output!==undefined&&!/\.stl$/i.test(output)
    ||values.report&&!/\.json$/i.test(values.report))invalid();
 const files=inputs.map(input=>({input,output:dryRun?undefined:output??join(values.out,basename(input,extname(input))+'-repaired.stl')}));
 const targets=files.flatMap(f=>f.output?[resolve(f.output).toLowerCase()]:[]);
 if(new Set(targets).size!==targets.length||inputs.some(input=>targets.includes(resolve(input).toLowerCase())))throw new Error(t('Choose a distinct output path for each STL.'));
 return {files,mode,minWallMm,dryRun,report:values.report,out:values.out};
}

async function repairOne(file,options,kernel){
 const {input,output}=file;
 const info=await stat(input);
 if(!info.isFile()||info.size>16*1024*1024)throw new Error(t('Expected a regular STL file of at most 16 MiB.'));
 const raw=readSTLForRepair(await readFile(input));
 const config={mode:options.mode,union:shells=>kernel.unionShells(shells)};
 const {positions,indices,...review}=repairMesh(raw.positions,raw.indices,config);
 const result={input,...review,storedNormals:raw.storedNormals,written:false};
 if(!review.solid||review.refused.length)return {...result,ok:false,error:t('Unresolved mesh defects. No STL written.')};
 const bytes=exportSTL([{positions:new Float32Array(positions),indices:new Uint32Array(indices)}]);
 // Binary STL flattens indices and rounds to float32. Never certify the
 // pre-export mesh in place of the coordinates an STL reader actually sees.
 const saved=readSTLForRepair(bytes);
 const check=repairMesh(saved.positions,saved.indices,{...config,print:{minWallMm:options.minWallMm}});
 result.serialized={...check.before,storedNormals:saved.storedNormals};
 result.deviation=measureMeshDeviation(raw,saved);
 result.print=check.print;
 if(!check.before.closed||check.changes.length||check.refused.length||saved.storedNormals.opposed||saved.storedNormals.missing){
  return {...result,ok:false,error:t('The exported STL failed reinspection. No STL written.'),remaining:check.changes,unresolved:check.refused};
 }
 if(output){
  try{await publish(output,bytes);}
  catch(error){return {...result,ok:false,output,error:error.message};}
 }
 return {...result,ok:true,output,written:!!output};
}

export async function runRepair(argv){
 try{
  const options=settings(argv);
  if(!options){process.stdout.write(repairUsage());return;}
  if(options.out&&!options.dryRun)await mkdir(options.out,{recursive:true});
  const kernel=await createGeometryKernel({wasmBinary:await readFile(new URL(import.meta.resolve('manifold-3d/manifold.wasm')))});
  const files=[];
  for(const file of options.files){
   const start=performance.now();
   try{files.push(await repairOne(file,options,kernel));}
   catch(error){files.push({input:file.input,ok:false,written:false,error:error.message});}
   files.at(-1).elapsedMs=Math.round(performance.now()-start);
  }
  const ok=files.every(file=>file.ok);
  const report={version:1,units:'mm',dryRun:options.dryRun,mode:options.mode,ok,files};
  const json=JSON.stringify(report,null,2)+'\n';
  if(options.report){
   try{await publish(options.report,json);}
   catch(error){
    process.stdout.write(JSON.stringify({...report,ok:false,reportError:error.message},null,2)+'\n');
    process.exitCode=1;return;
   }
  }
  process.stdout.write(json);
  if(!ok)process.exitCode=1;
 }catch(error){process.stderr.write(JSON.stringify({ok:false,error:error.message})+'\n');process.exitCode=1;}
}
