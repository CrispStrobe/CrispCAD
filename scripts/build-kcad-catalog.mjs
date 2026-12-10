#!/usr/bin/env node
// SPDX-License-Identifier: BSD-3-Clause
// Build the kernel lab's CC0 model catalog into CrispCAD's model library bundles (docs/MODEL-LIBRARY.md,
// "Kernel lab catalog").
//   node scripts/build-kcad-catalog.mjs <crispcad-kernel-lab checkout> [--commit <rev>] [--check]
// Reads catalog/index.json, catalog/kits/*/*.kcad.ts and the kits' preview renders from one lab commit
// (git objects, never the working tree, so another session's edits there cannot leak in), and writes
// library/kcad-catalog/:
//   catalog.json.gz       every model's title, kit, tags, description and conversion status
//   kits/<kit>.json.gz    the kit's scripts (TypeScript annotations and comments stripped), parameters, presets
//   thumbs/<kit>.webp     the kit's preview renders as one sprite of 128 px tiles
// The catalog pins each kit file and sprite by SHA-256 of its content. Only models whose meta() declares
// CC0-1.0 are included; each script is converted here at its default parameters with the same bounded
// interpreter the editor runs, and the result is recorded (converted, partial or refused with the reason).
// `--check` rebuilds in memory and fails when the committed files differ.
// sharp (Apache-2.0, already in node_modules through manifold-3d's glTF tooling) encodes the sprites; it is a
// build-time tool only and is not shipped.
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import ts from 'typescript';
import {importKernelCAD,KCAD_CATALOG_FORMAT,KCAD_CATALOG_KIT_FORMAT,KCAD_CATALOG_REPOSITORY,KCAD_CATALOG_TILE} from '../packages/core/dist/index.js';

const OUT='library/kcad-catalog',COLUMNS=8;
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
// Stable gzip: no name or time in the header, so the same JSON always gives the same bytes.
const gzip=text=>gzipSync(Buffer.from(text,'utf8'),{level:9});
export const stripScript=source=>ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,removeComments:true}}).outputText;

function gitObjects(lab,commit){
 // One `git cat-file --batch` for every object the build reads.
 return paths=>{
  const input=paths.map(path=>`${commit}:${path}`).join('\n')+'\n';
  const result=spawnSync('git',['-C',lab,'cat-file','--batch'],{input,maxBuffer:1<<30});
  if(result.status!==0)throw new Error(String(result.stderr));
  const out=result.stdout,files=new Map();let at=0;
  for(const path of paths){
   const end=out.indexOf(10,at),header=out.subarray(at,end).toString();
   if(header.endsWith(' missing'))throw new Error(`Missing in the lab at ${commit}: ${path}`);
   const size=Number(header.split(' ')[2]);files.set(path,out.subarray(end+1,end+1+size));at=end+1+size+1;
  }
  return files;
 };
}

async function sprite(sharp,images){
 const rows=Math.max(1,Math.ceil(images.length/COLUMNS)),tile=KCAD_CATALOG_TILE;
 const tiles=await Promise.all(images.map(async(png,i)=>({input:await sharp(png).resize(tile,tile,{fit:'contain',background:{r:238,g:243,b:248}}).flatten({background:{r:238,g:243,b:248}}).png().toBuffer(),left:(i%COLUMNS)*tile,top:Math.floor(i/COLUMNS)*tile})));
 return sharp({create:{width:COLUMNS*tile,height:rows*tile,channels:3,background:{r:238,g:243,b:248}}}).composite(tiles).webp({quality:72,effort:6,smartSubsample:true}).toBuffer();
}

export async function buildCatalog(lab,commit){
 commit=execFileSync('git',['-C',lab,'rev-parse',`${commit}^{commit}`],{encoding:'utf8'}).trim();
 const read=gitObjects(lab,commit),indexBytes=read(['catalog/index.json']).get('catalog/index.json');
 const index=JSON.parse(indexBytes.toString('utf8'));
 if(index.schemaVersion!==1)throw new Error('Unsupported lab catalog index schema');
 const assets=index.assets,kits=index.kits;
 const files=read(assets.flatMap(a=>[a.source,`catalog/kits/${a.kit}/previews/${a.id}.png`]));
 const sharp=createRequire(import.meta.url)('sharp');
 const committedOn=execFileSync('git',['-C',lab,'show','-s','--format=%cs',commit],{encoding:'utf8'}).trim();
 const out=new Map(),models=[],kitEntries=[],counts={converted:0,partial:0,refused:0};
 for(const kit of kits){
  const members=assets.filter(a=>a.kit===kit.id).sort((a,b)=>a.id.localeCompare(b.id));
  if(!members.length)continue;
  const bundle=[];
  for(const [tile,a] of members.entries()){
   const source=files.get(a.source),sourceSha256=sha256(source);
   if(sourceSha256!==a.sourceSha256)throw new Error(`${a.source}: SHA-256 differs from the lab index`);
   if(a.license!=='CC0-1.0')throw new Error(`${a.source}: licence ${a.license} is not CC0-1.0`);
   const script=stripScript(source.toString('utf8'));
   let status,reason,parts=0,skipped=[];
   try{const converted=importKernelCAD(script);if(converted.license!=='CC0-1.0')throw new Error('meta() licence is not CC0-1.0');parts=converted.parts.length;skipped=converted.skippedParts.map(p=>p.name);status=skipped.length?'partial':'converted';}
   catch(error){status='refused';reason=String(error?.message??error).split('\n')[0].slice(0,240);}
   counts[status]++;
   models.push({id:a.id,kit:a.kit,title:a.title,description:a.description,tags:a.tags.filter(tag=>tag!=='CC0'),status,...(reason?{reason}:{}),parts,...(skipped.length?{skipped}:{}),tile});
   if(status!=='refused')bundle.push({id:a.id,path:a.source,sourceSha256,sourceBytes:source.byteLength,script,scriptSha256:sha256(Buffer.from(script,'utf8')),params:a.params??[],presets:a.presets??{}});
  }
  const kitJson=JSON.stringify({format:KCAD_CATALOG_KIT_FORMAT,version:1,kit:kit.id,commit,models:bundle});
  const thumbs=await sprite(sharp,members.map(a=>files.get(`catalog/kits/${a.kit}/previews/${a.id}.png`)));
  out.set(`kits/${kit.id}.json.gz`,gzip(kitJson));out.set(`thumbs/${kit.id}.webp`,thumbs);
  kitEntries.push({id:kit.id,title:kit.title,description:kit.description,models:members.length,
   bundle:{file:`kits/${kit.id}.json.gz`,sha256:sha256(Buffer.from(kitJson,'utf8'))},
   thumbnails:{file:`thumbs/${kit.id}.webp`,sha256:sha256(thumbs),columns:COLUMNS,rows:Math.ceil(members.length/COLUMNS)}});
 }
 const catalog={format:KCAD_CATALOG_FORMAT,version:1,source:{repository:KCAD_CATALOG_REPOSITORY,commit,committedOn,index:'catalog/index.json',indexSha256:sha256(indexBytes)},licence:'CC0-1.0',counts,kits:kitEntries,models};
 out.set('catalog.json.gz',gzip(JSON.stringify(catalog)));
 return {files:out,counts,commit};
}

if(import.meta.url===`file://${process.argv[1]}`){
 const args=process.argv.slice(2),lab=args.find((a,i)=>!a.startsWith('--')&&args[i-1]!=='--commit');
 if(!lab){process.stderr.write('Usage: node scripts/build-kcad-catalog.mjs <crispcad-kernel-lab checkout> [--commit <rev>] [--check]\n');process.exit(1);}
 const at=args.indexOf('--commit'),check=args.includes('--check');
 let commit=at<0?undefined:args[at+1];
 if(!commit&&check)commit=JSON.parse(gunzipSync(await readFile(join(OUT,'catalog.json.gz'))).toString('utf8')).source.commit;
 const {files,counts,commit:built}=await buildCatalog(resolve(lab),commit??'HEAD');
 let bytes=0;for(const data of files.values())bytes+=data.byteLength;
 if(check){
  const stale=[];for(const [name,data] of files){let current;try{current=await readFile(join(OUT,name));}catch{}if(!current||!current.equals(data))stale.push(name);}
  if(stale.length){process.stderr.write(`Stale kernel lab catalog files (rerun without --check):\n${stale.join('\n')}\n`);process.exit(1);}
 }else{
  await rm(OUT,{recursive:true,force:true});
  for(const [name,data] of files){await mkdir(join(OUT,name,'..'),{recursive:true});await writeFile(join(OUT,name),data);}
 }
 process.stdout.write(JSON.stringify({commit:built,counts,files:files.size,bytes},null,1)+'\n');
}
