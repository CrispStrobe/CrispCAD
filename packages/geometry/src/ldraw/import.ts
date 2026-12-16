// SPDX-License-Identifier: BSD-3-Clause
// LDraw models (.ldr, .mpd, .dat) and library parts as a CrispCAD document fragment: one mesh body
// per part (or per colour), in millimetres, Z up, standing on the workplane, with each body's
// library credits as its provenance record. Shells that do not close come in as reference surfaces
// and are reported; a model with missing files, unreadable numbers or past the limits is refused whole.
//
// Adapted from ldraw-stl (https://github.com/CrispStrobe/ldraw-stl, src/core/convert.mjs at defa2e2) by
// its author, CrispStrobe, the sole copyright holder, who contributes this adaptation to CrispCAD
// under BSD-3-Clause (ldraw-stl itself is published under MPL-2.0). See THIRD-PARTY-NOTICES.md and
// docs/LDRAW.md.
import {DECLARED_LICENCE_DOCUMENT_VERSION,INSTRUCTIONS_DOCUMENT_VERSION,INSTRUCTIONS_VIEW_DOCUMENT_VERSION,LDRAW_COLOUR_PATTERN,LDRAW_PART_PATTERN,createDocument,declaredRecord,identityTransform,newId,t} from '@brickwright/cad-core';
import type {BuildInstructions,BuildPart,CadDocument,ModelProvenanceRecord,SolidNode,Vec3} from '@brickwright/cad-core';
import {LDRAW_CHANGES,collectCredits,creditsText,isoDate,ldrawAsset} from './credits.js';
import type {LdrawCredits} from './credits.js';
import type {LdrawLibrary} from './library.js';
import {checkLdrawLicences} from './licences.js';
import type {LdrawLicence} from './licences.js';
import {SAME_LOOK,SHEET_THICKNESS_MM,bounds,buildShells,meshReport,toPrintSpace} from './mesh.js';
import type {Shell} from './mesh.js';
import {LdrawError,Resolver,colourInfo,flatten,isStepLine,ldrawRotsteps,normName,parseColours,refsOf,splitMpd} from './parse.js';
import type {LdrawStepPlace} from './parse.js';

export interface LdrawLimits {
 readonly maxModelBytes:number;
 /** LDraw files one import may read, each and all together. */
 readonly maxFiles:number;readonly maxFileBytes:number;readonly maxTotalBytes:number;
 readonly maxTriangles:number;
 /** Part instances. */
 readonly maxParts:number;
}
export const LDRAW_LIMITS_DESKTOP:LdrawLimits=Object.freeze({maxModelBytes:16*1048576,maxFiles:6000,maxFileBytes:8*1048576,maxTotalBytes:128*1048576,maxTriangles:1_500_000,maxParts:3000});
export const LDRAW_LIMITS_TABLET:LdrawLimits=Object.freeze({maxModelBytes:4*1048576,maxFiles:2000,maxFileBytes:4*1048576,maxTotalBytes:32*1048576,maxTriangles:400_000,maxParts:600});
/** Files the library (or the model's folder) does not have: nothing is imported. */
export class LdrawMissingError extends LdrawError{
 constructor(readonly missing:readonly string[],readonly hadLibrary:boolean){
  const shown=missing.slice(0,12).join(', ')+(missing.length>12?', …':'');
  super(hadLibrary?t`The LDraw library and the model do not have ${missing.length} needed files: ${shown}. Nothing was imported.`
   :t`The model needs LDraw library files (${shown}), and no LDraw library is chosen. Nothing was imported.`);
  this.name='LdrawMissingError';
 }
}
export type LdrawInput={readonly name:string;readonly text:string}|{readonly part:string};
export interface LdrawImportOptions {
 readonly limits?:LdrawLimits;
 /** One body per part (default) or per colour. */
 readonly split?:'part'|'colour';
 /** LDraw colour code for what the model leaves in the main colour (16). Parts: default 71, light bluish grey. */
 readonly colour?:string;
 /** Bodies as reference helpers: shown, never printed or exported. */
 readonly reference?:boolean;
 /** Middle of the underside (default 0, 0, 0). */
 readonly at?:Vec3;
 /** The user confirmed non-commercial use (files under a -NC licence). */
 readonly nonCommercial?:boolean;
 /** Companion files by name (sub-models beside the model). */
 readonly local?:ReadonlyMap<string,string>;
 readonly loadLocal?:(ref:string)=>Promise<string|null>;
 /** Import date kept in the credits (YYYY-MM-DD, default today). */
 readonly date?:string;
}
/** What makes a closed part's volume approximate. */
export interface LdrawApproximation {
 readonly name:string;
 /** A side the file leaves open, where one can see it, was closed; the area, where it was measured. */
 readonly closedSide:boolean;readonly closedMm2:number;
 /** Area closed inside, where nobody sees and the file does not say what is there. */
 readonly hiddenMm2:number;
 /** Area of sheets without thickness that got one (SHEET_THICKNESS_MM). */
 readonly sheetsMm2:number;
 /** Percent of the volume counted twice, because the part is drawn from shapes that overlap (0: below 0.5). */
 readonly countedTwice:number;
}
export interface LdrawImportReport {
 readonly title:string;
 readonly bodies:number;
 /** Part instances in the model. */
 readonly parts:number;
 readonly triangles:number;
 readonly sizeMm:readonly number[];
 readonly holesCapped:number;
 /** Shells that do not close, kept as reference surfaces. */
 readonly surfaces:readonly {readonly name:string;readonly openEdges:number;
  /** `opening`: closing it would cover something one can see; `unclosed`: its gaps bound no surface. */
  readonly reason:'opening'|'unclosed'}[];
 /** Closed parts whose shape or volume is not exactly the file's. */
 readonly approximate:readonly LdrawApproximation[];
 /** Parts with faces in several colours (the body has the one with the largest area). */
 readonly multicoloured:number;
 readonly uncertifiedFaces:number;
 readonly library?:string;
 readonly filesRead:number;
 readonly credits:{readonly files:number;readonly authors:readonly string[];readonly licences:readonly string[];readonly unlicensed:readonly string[];readonly own:readonly string[];
  /** Files with a licence of their own, as they state it. */
  readonly stated:readonly {readonly name:string;readonly licence:string}[]};
 /** Building steps the file gives (`0 STEP`), and sub-assemblies (sub-models of two parts or more); 0: none. */
 readonly steps:number;readonly subassemblies:number;
}
export interface LdrawImport {readonly fragment:CadDocument;readonly report:LdrawImportReport;
 /** The full credits, per file, as a text file to keep with the mesh. */
 readonly creditsText:string}

const coloursOf=new WeakMap<LdrawLibrary,ReturnType<typeof parseColours>>();
async function libraryColours(library:LdrawLibrary|undefined){
 if(!library)return new Map() as ReturnType<typeof parseColours>;
 let colours=coloursOf.get(library);
 if(!colours)coloursOf.set(library,colours=library.has('ldconfig.ldr')?parseColours(await library.read('ldconfig.ldr')):new Map());
 return colours;
}
const tidy=(name:string)=>name.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/^[~_=|]+/,'').replace(/\s+/g,' ').trim();
const round=(v:number)=>{const r=Math.round(v*1e4)/1e4;return r===0?0:r;};
/** `3001`, `3001.dat` or `3001.DAT` as a library part name. */
export function ldrawPartName(part:string):string{
 const name=part.trim().replace(/\.dat$/i,'').toLowerCase();
 if(!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(name))throw new LdrawError(t`${part.slice(0,80)} is not an LDraw part number (for example 3001 or 3062b).`);
 return `${name}.dat`;
}
/** A model with the sub-models found beside it, as one multi-part (MPD) text: for hosts that pass a
 * model on as one file. `beside` returns a neighbouring file's text, or null. */
export async function packLdrawModel(name:string,text:string,beside:(ref:string)=>Promise<string|null>,maxFiles=256):Promise<string>{
 const mpd=/^\s*0\s+FILE\s/m.test(text)?splitMpd(text):null,own=new Set(mpd?mpd.files.keys():[normName(name)]),added:string[]=[],seen=new Set<string>();
 const queue=refsOf(text.split(/\r?\n/));
 while(queue.length){
  const ref=queue.pop()!,key=normName(ref);if(own.has(key)||seen.has(key))continue;seen.add(key);
  const found=await beside(ref);if(found===null)continue;
  if(added.length>=maxFiles)throw new LdrawError(t`The model uses more than ${maxFiles} files beside it.`);
  // A neighbour that is an MPD itself counts with its first file.
  const part=/^\s*0\s+FILE\s/m.test(found)?splitMpd(found):null,body=part?part.files.get(part.main!)!:found;
  added.push(`0 FILE ${key}\n${body}\n0 NOFILE`);queue.push(...refsOf(body.split(/\r?\n/)));
  if(part)for(const [k,v] of part.files)if(k!==part.main&&!own.has(k)&&!seen.has(k)){seen.add(k);added.push(`0 FILE ${k}\n${v}\n0 NOFILE`);queue.push(...refsOf(v.split(/\r?\n/)));}
 }
 return added.length?[mpd?text:`0 FILE ${normName(name)}\n${text}\n0 NOFILE`,...added].join('\n'):text;
}
/** Overlaps are reported from this share of the volume on. */
const DOUBLED=0.005;
const ROOT='__root__';

/** Reads a model or a library part and builds its bodies; nothing is added to a session here. */
export async function ldrawImport(library:LdrawLibrary|undefined,input:LdrawInput,options:LdrawImportOptions={}):Promise<LdrawImport>{
 const limits=options.limits??LDRAW_LIMITS_DESKTOP,files=new Map([...options.local??[]].map(([k,v])=>[normName(k),v] as const));
 const colour=options.colour??('part' in input?'71':'16');
 if(!/^(?:\d{1,5}|0x2[0-9A-Fa-f]{6})$/.test(colour))throw new LdrawError(t`${colour} is not an LDraw colour code.`);
 if(options.at&&!options.at.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e5))throw new LdrawError(t('The position needs three numbers in millimetres.'));
 let base:string,root:string;
 if('part' in input){
  root=ldrawPartName(input.part);base=root.replace(/\.dat$/,'');
  if(!library)throw new LdrawMissingError([root],false);
  if(!library.has('parts/'+root))throw new LdrawError(t`Part ${base} is not in the LDraw library (${library.label}).`);
 }else{
  if(new TextEncoder().encode(input.text).length>limits.maxModelBytes)throw new LdrawError(t`The LDraw model is larger than ${Math.floor(limits.maxModelBytes/1048576)} MiB.`);
  if(input.text.includes('\u0000')||!/^\s*[0-5]\s/m.test(input.text))throw new LdrawError(t('This is not an LDraw file: no line starts with an LDraw line type (0 to 5).'));
  base=tidy(input.name.replace(/^.*[\\/]/,'').replace(/\.(ldr|mpd|dat)$/i,''))||'LDraw';root=ROOT;
  const mpd=/^\s*0\s+FILE\s/m.test(input.text)?splitMpd(input.text):null;
  if(mpd)for(const [k,v] of mpd.files)files.set(k,v);
  files.set(ROOT,mpd?mpd.files.get(mpd.main!)!:input.text);
 }
 const rootLines=[`1 ${colour} 0 0 0 1 0 0 0 1 0 0 0 1 ${root}`];
 const resolver=new Resolver(library,{local:files,...(options.loadLocal?{loadLocal:options.loadLocal}:{}),limits});
 await resolver.prefetch(rootLines);
 const state={uncertified:0,missing:new Set<string>(),names:new Map([[0,base]]),instances:0,placements:new Map<number,{matrix:readonly number[];colour:string}>(),containers:new Map<number,readonly string[]>(),steps:new Map<number,readonly LdrawStepPlace[]>()};
 const ldu=flatten(resolver,rootLines,state,limits);
 if(state.missing.size)throw new LdrawMissingError([...state.missing],!!library);
 // Licences before geometry: a refusal or a question costs nothing yet.
 const fileTitle=(name:string)=>{const header=resolver.origin.get(name)?.header,title=tidy(header?.title??''),shown=name===ROOT?base:name;return title&&title!==shown?`${title} (${shown})`:shown;};
 const licences=checkLdrawLicences([...resolver.origin].map(([name,origin])=>({name,title:fileTitle(name),origin})),{nonCommercial:options.nonCommercial});
 if(!ldu.length)throw new LdrawError(t('The LDraw model has no surfaces.'));
 const tris=toPrintSpace(ldu),box=bounds(tris),at=options.at??[0,0,0];
 const shift=[at[0]-(box.min[0]+box.max[0])/2,at[1]-(box.min[1]+box.max[1])/2,at[2]-box.min[2]];
 for(const {v} of tris)for(let i=0;i<9;i++)v[i]+=shift[i%3];
 const shells=buildShells(tris,{names:state.names,base,placements:state.placements,shift}).filter(s=>s.mesh.faces.length),colours=await libraryColours(library);
 if(!shells.length)throw new LdrawError(t('The LDraw model has no surfaces.'));

 // Credits: one record per distinct set of library files.
 const used=(names:Iterable<string>)=>[...names].filter(n=>n!==ROOT).flatMap(n=>{const o=resolver.origin.get(n);return o?[{name:n,...o}]:[];});
 const date=options.date??isoDate(),libraryDate=library?.date,texts=new Map([...resolver.origin.values()].filter(o=>o.source==='library').map(o=>[o.rel,o.text]));
 const records=new Map<string,string>(),fragment=createDocument(base),provenance:NonNullable<CadDocument['provenance']>={version:1,records:[]};
 const titleOf=(shell:Shell)=>tidy(resolver.origin.get(normName(shell.instance?shell.name:root))?.header.title??'');
 // One record per licence: the official library files of a body together (reviewed), and for each other
 // licence the files that state it. The sub-models and shortcuts a part was reached through count too:
 // their arrangement is their author's work.
 const partFiles=new Set<string>(),creditOf=new Map<string,readonly string[]>();
 for(const [instance,name] of state.names)if(instance)partFiles.add(normName(name));
 const addRecord=(signature:string,make:()=>Omit<ModelProvenanceRecord,'id'>|null):string|null=>{
  let id=records.get(signature);if(id)return id;
  const record=make();if(!record)return null;
  id=newId();records.set(signature,id);provenance.records.push({...record,id});return id;
 };
 const credit=(shell:Shell):readonly string[]=>{
  const ref=shell.instance?normName(shell.name):root,via=shell.instance?state.containers.get(shell.instance)??[]:[],key=[shell.instance?ref:'',...via].join('\n'),known=creditOf.get(key);
  if(known)return known;
  // Faces outside any part (instance 0) come from the model's own files and the primitives they use.
  const files=[...new Set([...resolver.closure(ref,shell.instance?undefined:partFiles),...via])],kinds=(n:string)=>licences.get(n),ids:string[]=[];
  const official=collectCredits(used(files.filter(n=>kinds(n)?.kind==='official'))),own=resolver.origin.get(ref);
  if(official.library.length){
   const main=kinds(ref)?.kind==='official',id=addRecord(`official\n${main?ref:''}\n${official.library.map(f=>f.rel).join('\n')}`,()=>{
    const asset=ldrawAsset(official,{title:main?titleOf(shell)||base:'',...(main?{rel:own!.rel}:{})},r=>texts.get(r),{date,...(libraryDate?{libraryDate}:{})});
    return asset&&{asset,selectedFile:{...asset.original},modificationNotes:asset.modificationNotes};
   });
   if(id)ids.push(id);
  }
  const stated=new Map<string,string[]>();
  for(const n of files){const licence=kinds(n);if(licence?.kind==='stated'){const list=stated.get(licence.terms.id);if(list)list.push(n);else stated.set(licence.terms.id,[n]);}}
  for(const [licence,list] of stated)ids.push(addRecord(`${licence}\n${list.slice().sort().join('\n')}`,()=>{
   const first=resolver.origin.get(list[0])!,authors=[...new Set(list.map(n=>tidy(resolver.origin.get(n)!.header.author??'')).filter(Boolean))],kind=licences.get(list[0])!;
   return declaredRecord({title:list.length>1?`${fileTitle(list[0])} and ${list.length-1} more files`:fileTitle(list[0]),author:authors.join('; '),licence:(kind as Extract<LdrawLicence,{kind:'stated'}>).terms},{bytes:new TextEncoder().encode(first.text),format:'ldraw'},
    `${LDRAW_CHANGES} Files: ${list.map(n=>n===ROOT?base:n).join(', ')}`,new Date(`${date}T00:00:00Z`));
  })!);
  creditOf.set(key,ids);return ids;
 };

 const names=new Set<string>(),surfaces:{name:string;openEdges:number;reason:'opening'|'unclosed'}[]=[];
 const bodyOf=new Map<number,string>(),tags:Record<string,BuildPart>={};
 const approximate:LdrawApproximation[]=[];
 const add=(shells:readonly Shell[],title:string,code:string,surface:boolean)=>{
  let name=title.slice(0,150)||base;for(let n=2;names.has(name);n++)name=`${title.slice(0,140)} ${n}`;names.add(name);
  const verts:number[][]=[],indices:number[]=[];
  for(const {mesh} of shells){const offset=verts.length;for(const v of mesh.verts)verts.push(v);for(const [a,b,c] of mesh.faces)indices.push(a+offset,b+offset,c+offset);}
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const v of verts)for(let i=0;i<3;i++){min[i]=Math.min(min[i],v[i]);max[i]=Math.max(max[i],v[i]);}
  const centre=min.map((v,i)=>round((v+max[i])/2)) as Vec3,id=newId(),refs=[...new Set(shells.flatMap(credit))];
  fragment.nodes[id]={id,kind:'mesh',name,color:`#${colourInfo(colours,code).hex.toLowerCase()}`,transform:{...identityTransform(),position:centre},
   positions:verts.flatMap(v=>v.map((x,i)=>round(x-centre[i]))),indices,...(surface?{surface:true as const}:{}),...(surface||options.reference?{reference:true}:{}),...(refs.length?{provenance:refs}:{})} as SolidNode;
  fragment.roots.push(id);
  if(shells.length===1&&options.split!=='colour'){
   const s=shells[0];bodyOf.set(s.instance,id);
   const part=s.instance?normName(s.name).replace(/\.dat$/,''):'',info=colourInfo(colours,code),title=titleOf(s);
   if(part&&LDRAW_PART_PATTERN.test(part)&&LDRAW_COLOUR_PATTERN.test(code))tags[id]={part,colour:code,colourName:info.name.slice(0,64),...(title?{title:title.slice(0,160)}:{})};
  }
  if(!surface){
   const sum=(of:(s:Shell)=>number)=>+shells.reduce((n,s)=>n+of(s),0).toFixed(2),volume=shells.reduce((n,s)=>n+s.report.volume,0),twice=shells.reduce((n,s)=>n+s.doubled*s.report.volume,0)/volume;
   const entry={name,closedSide:shells.some(s=>s.visible.count>0||(s.repair?.look.unfinished??0)>SAME_LOOK),closedMm2:sum(s=>s.visible.areaMm2),hiddenMm2:sum(s=>s.repair?.unseenMm2??0),sheetsMm2:sum(s=>s.repair?.sheets.areaMm2??0),countedTwice:twice>=DOUBLED?+(twice*100).toFixed(1):0};
   if(entry.closedSide||entry.hiddenMm2>=1||entry.sheetsMm2||entry.countedTwice)approximate.push(entry);
  }
  if(surface){surfaces.push({name,openEdges:shells.reduce((n,s)=>n+s.report.boundaryEdges+s.report.nonManifoldEdges,0),reason:shells[0].reason??'unclosed'});fragment.version=30;}
 };
 const closed=(s:Shell)=>s.report.watertight&&meshReport({...s.mesh,verts:s.mesh.verts.map(v=>v.map(round))}).watertight;
 const label=(s:Shell)=>{const title=titleOf(s),part=s.instance?s.name.replace(/^.*[\\/]/,'').replace(/\.(dat|ldr)$/i,''):'';return title&&part?`${title} (${part})`:part||base;};
 if(options.split==='colour'){
  const groups=new Map<string,Shell[]>();
  for(const s of shells)if(closed(s)){const g=groups.get(s.colour);if(g)g.push(s);else groups.set(s.colour,[s]);}
  for(const [code,group] of groups)add(group,`${base} ${colourInfo(colours,code).name.replace(/_/g,' ')}`,code,false);
  for(const s of shells)if(!closed(s))add([s],label(s),s.colour,true);
 }else for(const s of shells)add([s],label(s),s.colour,!closed(s));
 const plan=options.split==='colour'?null:buildSteps(state.steps,bodyOf,fragment.roots,(file:string)=>resolver.get(file)??[],resolver,(file:string)=>tidy(resolver.origin.get(file)?.header.title??'')||file.replace(/\.(ldr|dat|mpd)$/i,''),root);
 if(plan&&((!('part' in input)&&plan.steps.length)||Object.keys(tags).length)){
  const steps='part' in input?[]:plan.steps;
  const hasView=steps.some(s=>s.view!==undefined);
  fragment.instructions={version:1,steps,...(plan.subassemblies.length&&!('part' in input)?{subassemblies:plan.subassemblies}:{}),...(Object.keys(tags).length?{parts:tags}:{})};
  fragment.version=Math.max(fragment.version,hasView?INSTRUCTIONS_VIEW_DOCUMENT_VERSION:INSTRUCTIONS_DOCUMENT_VERSION) as CadDocument['version'];
 }
 if(provenance.records.length){
  fragment.provenance=provenance;
  const declared=provenance.records.some(r=>r.asset.licence.review==='declared');
  fragment.version=Math.max(fragment.version,declared?DECLARED_LICENCE_DOCUMENT_VERSION:5) as CadDocument['version'];
 }

 const rootFile=resolver.origin.get(ROOT),credits:LdrawCredits=collectCredits([...used(resolver.origin.keys()),...(rootFile?.header.license?[{name:base,...rootFile}]:[])]);
 const report:LdrawImportReport={title:base,bodies:fragment.roots.length,parts:state.instances,triangles:shells.reduce((n,s)=>n+s.mesh.faces.length,0),sizeMm:box.size.map(x=>+x.toFixed(2)),
  holesCapped:shells.reduce((n,s)=>n+s.holes.capped,0),surfaces,approximate,multicoloured:shells.filter(s=>new Set(s.mesh.faces.map(f=>f[3])).size>1).length,uncertifiedFaces:state.uncertified,
  ...(library?{library:library.label}:{}),filesRead:resolver.fetched,
  credits:{files:credits.library.length,authors:credits.authors,licences:credits.licenses,unlicensed:[...licences].filter(([n,l])=>l.kind==='none'&&resolver.origin.get(n)!.source==='library').map(([n])=>resolver.origin.get(n)!.rel),own:credits.local.filter(f=>licences.get(f.name)?.kind==='none').map(f=>f.name),
   stated:[...licences].flatMap(([n,l])=>l.kind==='stated'?[{name:fileTitle(n),licence:l.terms.id}]:[])},
  steps:plan&&!('part' in input)?plan.fileSteps:0,subassemblies:plan&&!('part' in input)?plan.subassemblies.length:0};
 return {fragment,report,creditsText:creditsText(credits,{title:base,...(libraryDate?{libraryDate}:{})})};
}

/** Non-empty building steps of a model file: groups of lines between `0 STEP`s that place something. */
export function ldrawStepCount(lines:readonly string[]):number{
 let steps=0,placed=false;
 for(const line of lines){if(isStepLine(line)){if(placed)steps++;placed=false;}else if(/^\s*1\s/.test(line))placed=true;}
 return steps+(placed?1:0);
}
/**
 * Building steps from where each part was placed: the model's steps in order; a sub-model of two parts or
 * more is a sub-assembly, built in its own steps just before the step that adds it, once for all its uses
 * in that step (the further uses are its copies). Smaller sub-models count as parts of the step using them.
 */
function buildSteps(places:ReadonlyMap<number,readonly LdrawStepPlace[]>,bodyOf:ReadonlyMap<number,string>,roots:readonly string[],linesOf:(file:string)=>readonly string[],resolver:Resolver,nameOf:(file:string)=>string,mainFile:string){
 const partCount=new Map<string,number>(),parts=(file:string,depth=0):number=>{
  const known=partCount.get(file);if(known!==undefined)return known;
  if(depth>64)return 0;
  let n=0;for(const ref of refsOf(linesOf(file)))n+=resolver.isPart(ref)?1:parts(normName(ref),depth+1);
  partCount.set(file,n);return n;
 };
 interface Sub {key:string;file:string;parent:string;step:number;uses:number[];copies:string[];id:string}
 const subs=new Map<string,Sub>(),buckets=new Map<string,Map<number,string[]>>(),put=(ctx:string,step:number,id:string)=>{let m=buckets.get(ctx);if(!m)buckets.set(ctx,m=new Map());const list=m.get(step);if(list)list.push(id);else m.set(step,[id]);};
 const placedBodies=new Set<string>();
 for(const [instance,body] of [...bodyOf].sort((a,b)=>a[0]-b[0])){
  const path=(places.get(instance)??[]).filter(p=>p.file!=='');
  if(!path.length){put('',0,body);placedBodies.add(body);continue;}
  let ctx='',step=path[0].step,copy:Sub|undefined;
  for(let i=1;i<path.length&&!copy;i++){
   // Only the model's own sub-models of two parts or more; one that is all its parent holds is the parent itself.
   const file=path[i].file;
   if(resolver.origin.get(file)?.source==='local'&&refsOf(linesOf(path[i-1].file)).length<2){step=path[i].step;continue;}
   if(resolver.origin.get(file)?.source!=='local'||parts(file)<2)continue;
   const key=`${ctx}>${step}>${file}`;let sub=subs.get(key);
   if(!sub)subs.set(key,sub={key,file,parent:ctx,step,uses:[],copies:[],id:newId()});
   if(!sub.uses.includes(path[i].use))sub.uses.push(path[i].use);
   if(path[i].use!==sub.uses[0]){copy=sub;break;}
   ctx=key;step=path[i].step;
  }
  if(copy)copy.copies.push(body);else put(ctx,step,body);
  placedBodies.add(body);
 }
 for(const id of roots)if(!placedBodies.has(id))put('',0,id);
 const rotCache=new Map<string,ReturnType<typeof ldrawRotsteps>>();
 const rotOf=(file:string,step:number)=>{let m=rotCache.get(file);if(!m)rotCache.set(file,m=ldrawRotsteps(linesOf(file)));return m.get(step);};
 const steps:BuildInstructions['steps']=[],subassemblies:NonNullable<BuildInstructions['subassemblies']>=[];
 const emit=(ctx:string,sub?:Sub,depth=0)=>{
  if(depth>64)return;
  const own=buckets.get(ctx)??new Map<number,string[]>(),children=[...subs.values()].filter(s=>s.parent===ctx);
  const order=[...new Set([...own.keys(),...children.map(c=>c.step)])].sort((a,b)=>a-b);
  const file=sub?sub.file:mainFile;
  for(const step of order){
   const adds=children.filter(c=>c.step===step);
   for(const child of adds){
    subassemblies.push({id:child.id,name:nameOf(child.file).slice(0,160),...(child.uses.length>1?{count:Math.min(child.uses.length,999)}:{}),...(child.copies.length?{copies:child.copies}:{})});
    emit(child.key,child,depth+1);
   }
   const bodies=own.get(step)??[],view=rotOf(file,step);
   if(bodies.length||adds.length)steps.push({id:newId(),bodies,...(sub?{sub:sub.id}:{}),...(adds.length?{add:adds.map(a=>a.id)}:{}),...(view?{view}:{})});
  }
 };
 emit('');
 const stepped=[...resolver.origin].some(([file,o])=>o.source==='local'&&ldrawStepCount(linesOf(file))>1);
 return {steps,subassemblies,fileSteps:stepped?steps.length:0};
}

/** The report as the terminal, the status line and MCP show it. */
export function formatLdrawReport(r:LdrawImportReport):string{
 const some=(names:readonly string[],max=8)=>names.slice(0,max).join(', ')+(names.length>max?', …':'');
 const listed=(names:readonly string[],say:(names:string)=>string)=>names.length?[say(some(names))]:[];
 return [t`Imported ${r.title} (LDraw): ${r.bodies} bodies from ${r.parts} parts, ${r.triangles} triangles, ${r.sizeMm.join(' × ')} mm.`,
  ...(r.surfaces.length?[t`${r.surfaces.length} parts came in as reference surfaces (shown, not printed or exported).`]:[]),
  ...listed(r.surfaces.filter(s=>s.reason==='opening').map(s=>s.name),names=>t`Open, because closing them would cover something one can see: ${names}.`),
  ...listed(r.surfaces.filter(s=>s.reason==='unclosed').map(s=>s.name),names=>t`Open, because their gaps do not bound a surface: ${names}.`),
  ...listed(r.approximate.filter(a=>a.closedSide).map(a=>a.closedMm2?`${a.name} (${a.closedMm2} mm²)`:a.name),names=>t`Closed where the file leaves a side open, so the volume is approximate: ${names}.`),
  ...listed(r.approximate.filter(a=>a.hiddenMm2>=1).map(a=>`${a.name} (${a.hiddenMm2} mm²)`),names=>t`Closed inside, where nobody sees it, so the volume is approximate: ${names}.`),
  ...listed(r.approximate.filter(a=>a.sheetsMm2).map(a=>`${a.name} (${a.sheetsMm2} mm²)`),names=>t`Sheets without thickness made ${SHEET_THICKNESS_MM} mm thick: ${names}.`),
  ...listed(r.approximate.filter(a=>a.countedTwice).map(a=>`${a.name} (${a.countedTwice} %)`),names=>t`Volume too large by what overlapping shapes count twice: ${names}.`),
  ...(r.multicoloured?[t`${r.multicoloured} parts have several colours; each body has the one with the largest area.`]:[]),
  ...(r.steps?[t`Building steps: ${r.steps} in the file${r.subassemblies?t`, ${r.subassemblies} sub-assemblies`:''}; steps lists them, the instructions panel makes a booklet.`]:r.subassemblies?[t`No building steps in the file; ${r.subassemblies} sub-models became sub-assemblies. Order the steps by hand (steps).`]:[]),
  ...(r.uncertifiedFaces?[t`${r.uncertifiedFaces} faces came from files without BFC certification (winding as authored).`]:[]),
  ...(r.library&&r.filesRead?[t`Library: ${r.library}, ${r.filesRead} files read.`]:[]),
  ...(r.credits.files?[t`Credits: ${r.credits.files} files of the LDraw.org Parts Library (${r.credits.licences.join(', ')}) by ${some(r.credits.authors,12)}. Keep the credits with the mesh when you share it; they are saved with the bodies.`]:[]),
  ...(r.credits.unlicensed.length?[t`Library files without a licence line, so without recorded credits: ${some(r.credits.unlicensed)}. Check their licence before sharing.`]:[]),
  ...(r.credits.stated.length?[t`Licences the files state, recorded with the bodies and not verified: ${some(r.credits.stated.map(f=>`${f.name}: ${f.licence}`))}.`]:[])].join('\n');
}
