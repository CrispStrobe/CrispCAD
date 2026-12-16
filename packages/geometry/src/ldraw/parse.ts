// SPDX-License-Identifier: BSD-3-Clause
// LDraw parsing: name resolution, colours, MPD splitting, file headers (for credits) and flattening
// a model into coloured triangles, one shell per part instance.
//
// Adapted from ldraw-stl (https://github.com/CrispStrobe/ldraw-stl, src/core/ldraw.mjs at defa2e2) by
// its author, CrispStrobe, the sole copyright holder, who contributes this adaptation to CrispCAD
// under BSD-3-Clause (ldraw-stl itself is published under MPL-2.0). See THIRD-PARTY-NOTICES.md and
// docs/LDRAW.md. Changes: TypeScript, bounded inputs (files, bytes, triangles, part instances),
// refusals as LdrawError, the main colour (16) never taken from LDConfig.
import {t} from '@brickwright/cad-core';
import type {LdrawLibrary} from './library.js';

/** 1 LDraw unit (LDU) is 0.4 mm. */
export const MM_PER_LDU=0.4;
/** Reference nesting deeper than this is refused (a recursive model). */
export const LDRAW_MAX_DEPTH=64;
/** Reference lines followed while flattening: files that only multiply references are refused. */
const MAX_REFERENCES=5_000_000;

/** A refusal of the LDraw reader: nothing is imported. */
export class LdrawError extends Error{constructor(message:string){super(message);this.name='LdrawError';}}

/** A reference as the library names it: lowercase, `/`-separated (`parts/s/3001s01.dat` → `s/3001s01.dat`). */
export const normName=(ref:string)=>ref.trim().replace(/\\/g,'/').toLowerCase();

export interface LdrawColour {readonly name:string;readonly hex:string;readonly alpha:number}
/** `0 !COLOUR name CODE n VALUE #rrggbb [ALPHA a]` lines (LDConfig.ldr, or a model's own). */
export function parseColours(text:string):Map<string,LdrawColour>{
 const colours=new Map<string,LdrawColour>();
 for(const line of text.split(/\r?\n/)){
  const m=/^\s*0\s+!COLOUR\s+(\S+)\s+CODE\s+(\d+)\s+VALUE\s+#([0-9A-Fa-f]{6})(.*)$/.exec(line);
  if(!m)continue;
  const alpha=/\bALPHA\s+(\d+)/.exec(m[4])?.[1];
  colours.set(m[2],{name:m[1],hex:m[3].toUpperCase(),alpha:alpha===undefined?255:Number(alpha)});
 }
 return colours;
}
/** A few common solid colours for libraries without LDConfig.ldr (values as LDConfig.ldr gives them). */
export const FALLBACK_COLOURS:ReadonlyMap<string,LdrawColour>=new Map(([
 ['0','Black','1B2A34'],['1','Blue','1E5AA8'],['2','Green','00852B'],['4','Red','B40000'],['5','Dark_Pink','D3359D'],
 ['6','Brown','543324'],['7','Light_Grey','8A928D'],['8','Dark_Grey','545955'],['10','Bright_Green','58AB41'],
 ['14','Yellow','FAC80A'],['15','White','F4F4F4'],['19','Tan','E4CD9E'],['25','Orange','D67923'],['28','Dark_Tan','958A73'],
 ['70','Reddish_Brown','5F3109'],['71','Light_Bluish_Grey','A0A5A9'],['72','Dark_Bluish_Grey','6C6E68'],['320','Dark_Red','720012'],
] as const).map(([code,name,hex])=>[code,{name,hex,alpha:255}]));
/** Colour of a code: from the library's colours, a direct colour (0x2RRGGBB), or a neutral grey. The
 * main colour (16) that nothing has replaced is grey too, not LDConfig's placeholder. */
export function colourInfo(colours:ReadonlyMap<string,LdrawColour>,code:string):LdrawColour{
 if(code!=='16'){const known=colours.get(code)??FALLBACK_COLOURS.get(code);if(known)return known;}
 const direct=/^0x2([0-9A-Fa-f]{6})$/.exec(code);
 if(direct)return {name:`Direct_${direct[1].toUpperCase()}`,hex:direct[1].toUpperCase(),alpha:255};
 return {name:code==='16'?'Main':`Colour_${code}`,hex:'A0A5A9',alpha:255};
}

/** A multi-part document (MPD): its files by name; the first is the main model. */
export function splitMpd(text:string):{main:string|null;files:Map<string,string>}{
 const files=new Map<string,string[]>();let main:string|null=null,current:string|null=null;
 for(const line of text.split(/\r?\n/)){
  const m=/^\s*0\s+FILE\s+(.+?)\s*$/.exec(line);
  if(m){current=normName(m[1]);if(main===null)main=current;files.set(current,[]);continue;}
  if(/^\s*0\s+NOFILE/.test(line)){current=null;continue;}
  if(current)files.get(current)!.push(line);
 }
 return {main,files:new Map([...files].map(([k,v])=>[k,v.join('\n')]))};
}

export interface LdrawHeader {readonly title:string;readonly name:string|null;readonly author:string|null;readonly license:string|null;readonly org:string|null;readonly editors:readonly string[]}
/** The header fields credits need (CC BY: creator, licence and source of each file). */
export function parseHeader(text:string):LdrawHeader{
 const first=/^\s*0\s+(.*?)\s*$/m.exec(text)?.[1]??'';
 const field=(re:RegExp)=>re.exec(text)?.[1]?.trim()??null;
 const editors=new Set<string>();
 for(const m of text.matchAll(/^\s*0\s+!HISTORY\s+\S+\s+(?:\[([^\]]+)\]|\{([^}]+)\})/gm)){
  const who=(m[1]??m[2]).trim();
  if(!/^PTadmin$/i.test(who))editors.add(who);
 }
 return {title:first.startsWith('Name:')?'':first,name:field(/^\s*0\s+Name:\s*(.+?)\s*$/m),author:field(/^\s*0\s+Author:\s*(.+?)\s*$/m),
  license:field(/^\s*0\s+!LICENSE\s+(.+?)\s*$/m),org:field(/^\s*0\s+!LDRAW_ORG\s+(.+?)\s*$/m),editors:[...editors]};
}

type M34=number[];// row-major 3×4: a b c x / d e f y / g h i z
const IDENTITY:M34=[1,0,0,0,0,1,0,0,0,0,1,0];
function mul(m:M34,n:M34):M34{
 const r=new Array<number>(12);
 for(let i=0;i<3;i++){
  for(let j=0;j<3;j++)r[i*4+j]=m[i*4]*n[j]+m[i*4+1]*n[4+j]+m[i*4+2]*n[8+j];
  r[i*4+3]=m[i*4]*n[3]+m[i*4+1]*n[7]+m[i*4+2]*n[11]+m[i*4+3];
 }
 return r;
}
const det3=(m:M34)=>m[0]*(m[5]*m[10]-m[6]*m[9])-m[1]*(m[4]*m[10]-m[6]*m[8])+m[2]*(m[4]*m[9]-m[5]*m[8]);
const apply=(m:M34,x:number,y:number,z:number)=>[m[0]*x+m[1]*y+m[2]*z+m[3],m[4]*x+m[5]*y+m[6]*z+m[7],m[8]*x+m[9]*y+m[10]*z+m[11]];
/** The rigid motion that takes one placement to another (LDU), or null when either is not a rotation. */
export function motionBetween(from:readonly number[],to:readonly number[]):number[]|null{
 const rigid=(m:readonly number[])=>Math.abs(det3(m as M34)-1)<1e-4&&[0,1,2].every(c=>Math.abs(Math.hypot(m[c],m[4+c],m[8+c])-1)<1e-4)&&Math.abs(m[0]*m[1]+m[4]*m[5]+m[8]*m[9])<1e-4;
 if(!rigid(from)||!rigid(to))return null;
 const [a,b,c,x,d,e,f,y,g,h,i,z]=from,back=[a,d,g,-(a*x+d*y+g*z),b,e,h,-(b*x+e*y+h*z),c,f,i,-(c*x+f*y+i*z)];
 return mul(to as M34,back);
}
/** The files a file references (type 1 lines). */
export const refsOf=(lines:readonly string[])=>lines.map(l=>l.trim().split(/\s+/)).filter(tk=>tk[0]==='1'&&tk.length>=15).map(tk=>tk.slice(14).join(' '));

export interface LdrawOrigin {readonly rel:string;readonly source:'library'|'local';readonly header:LdrawHeader;readonly bytes:number;readonly text:string}
export interface ResolverLimits {readonly maxFiles:number;readonly maxFileBytes:number;readonly maxTotalBytes:number}
export interface ResolverOptions {
 /** Files by lowercase name (MPD sub-files, companions beside a model). */
 readonly local?:ReadonlyMap<string,string>;
 /** Files next to a model, read on demand; null when there is none. */
 readonly loadLocal?:(ref:string)=>Promise<string|null>;
 readonly limits:ResolverLimits;
}
/** Finds and reads every file a model needs: its own files first, then the library. */
export class Resolver {
 readonly cache=new Map<string,string[]|null>();
 readonly origin=new Map<string,LdrawOrigin>();
 private readonly parts=new Map<string,boolean>();
 private bytes=0;
 /** Files read from the library. */
 fetched=0;
 constructor(readonly library:LdrawLibrary|undefined,readonly options:ResolverOptions){}
 /** Library path a reference resolves to, without reading it. */
 locate(name:string):{rel:string;dir:string}|null{
  if(!this.library)return null;
  for(const dir of ['parts/','p/','models/',''])if(this.library.has(dir+name))return {rel:dir+name,dir};
  return null;
 }
 async load(ref:string):Promise<string[]|null>{
  const name=normName(ref);
  if(this.cache.has(name))return this.cache.get(name)!;
  if(this.cache.size>=this.options.limits.maxFiles)throw new LdrawError(t`The model needs more than ${this.options.limits.maxFiles} LDraw files.`);
  let text:string|null=this.options.local?.get(name)??null,found:{rel:string;dir:string|null;source:'library'|'local'}|null=null;
  if(text===null&&this.options.loadLocal)text=await this.options.loadLocal(ref.trim());
  if(text!==null)found={rel:name,dir:null,source:'local'};
  else{
   const at=this.locate(name);
   if(at){text=await this.library!.read(at.rel);this.fetched++;found={...at,source:'library'};}
  }
  if(text===null||!found){this.cache.set(name,null);return null;}
  const size=new TextEncoder().encode(text).length;
  if(size>this.options.limits.maxFileBytes)throw new LdrawError(t`${name} is larger than ${Math.floor(this.options.limits.maxFileBytes/1048576)} MiB.`);
  if((this.bytes+=size)>this.options.limits.maxTotalBytes)throw new LdrawError(t`The model's LDraw files exceed ${Math.floor(this.options.limits.maxTotalBytes/1048576)} MiB together.`);
  const lines=text.split(/\r?\n/);
  this.cache.set(name,lines);
  const header=parseHeader(text);
  this.origin.set(name,{rel:found.rel,source:found.source,header,bytes:size,text});
  // A Part is one shell; a Shortcut (a torso with arms) is several parts.
  const org=/^(?:Unofficial_)?(\w+)/.exec(header.org??'')?.[1];
  let part=org?org==='Part':found.dir==='parts/'&&!name.startsWith('s/');
  // Some "Part"s are aliases or assemblies (970c00 → 3815c01): no geometry of their own, only
  // references to other parts. Those are not a shell either.
  if(part){
   const own=lines.some(l=>/^\s*[34]\s/.test(l)),refs=refsOf(lines).map(normName);
   if(!own&&refs.length&&refs.every(r=>!r.startsWith('s/')&&!!this.library?.has('parts/'+r)))part=false;
  }
  this.parts.set(name,part);
  return lines;
 }
 get(ref:string){return this.cache.get(normName(ref))??null;}
 isPart(ref:string){return this.parts.get(normName(ref))===true;}
 /** Loads everything `lines` references, a level at a time, several files at once. */
 async prefetch(lines:readonly string[],concurrency=24){
  let level=refsOf(lines);const seen=new Set<string>();
  while(level.length){
   const todo=[...new Set(level.map(normName))].filter(n=>!seen.has(n)&&!this.cache.has(n));
   todo.forEach(n=>seen.add(n));
   const next:string[]=[];
   for(let i=0;i<todo.length;i+=concurrency){
    const batch=await Promise.all(todo.slice(i,i+concurrency).map(n=>this.load(n)));
    for(const sub of batch)if(sub)next.push(...refsOf(sub));
   }
   level=next;
  }
 }
 /** The files a loaded file needs, itself included (lowercase names); `without` and what only they need is left out. */
 closure(ref:string,without?:ReadonlySet<string>):string[]{
  const out=new Set<string>(),stack=[normName(ref)];
  while(stack.length){const name=stack.pop()!;if(out.has(name)||without?.has(name))continue;const lines=this.cache.get(name);if(!lines)continue;out.add(name);for(const r of refsOf(lines))stack.push(normName(r));}
  return [...out];
 }
}

/** A triangle: colour code, three corners (LDU), the part instance it belongs to (0: none). */
export interface LdrawTriangle {c:string;v:number[];p:number}
export interface FlattenState {uncertified:number;readonly missing:Set<string>;readonly names:Map<number,string>;instances:number;
 /** Where each part instance stands (row-major 3 × 4, LDU) and the colour it was given. */
 readonly placements?:Map<number,{matrix:readonly number[];colour:string}>;
 /** The files each part instance was reached through (sub-models, shortcuts), outermost first. */
 readonly containers?:Map<number,readonly string[]>;
 /** Where each part instance is built: the step of each model file on its way, outermost first (building instructions). */
 readonly steps?:Map<number,readonly LdrawStepPlace[]>}
/** A part's place in a model file's steps: the file, its step (0-based, counted at `0 STEP` and `0 ROTSTEP`) and
 * which use of the file it is (0: the model itself; each reference to a sub-model is a use of its own). */
export interface LdrawStepPlace {readonly file:string;readonly step:number;readonly use:number}
/** `0 STEP` or `0 ROTSTEP`: the end of a building step. */
export const isStepLine=(line:string)=>/^\s*0\s+(?:STEP|ROTSTEP)\b/i.test(line);
const norm3=(v:[number,number,number]):[number,number,number]=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};
const rotX=(v:[number,number,number],d:number):[number,number,number]=>{const r=d*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return [v[0],v[1]*c-v[2]*s,v[1]*s+v[2]*c];};
const rotY=(v:[number,number,number],d:number):[number,number,number]=>{const r=d*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return [v[0]*c+v[2]*s,v[1],-v[0]*s+v[2]*c];};
const rotZ=(v:[number,number,number],d:number):[number,number,number]=>{const r=d*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return [v[0]*c-v[1]*s,v[0]*s+v[1]*c,v[2]];};
const rotLdraw=(v:[number,number,number],rx:number,ry:number,rz:number):[number,number,number]=>norm3(rotY(rotZ(rotX(v,-rx),ry),-rz));
/** Per-step viewing directions from `0 ROTSTEP <x> <y> <z> [REL|ABS|ADD]` and `0 ROTSTEP END` in an LDraw file (0-based step index). */
export function ldrawRotsteps(lines:readonly string[]):Map<number,{eye:[number,number,number];up:[number,number,number]}>{
 const out=new Map<number,{eye:[number,number,number];up:[number,number,number]}>();
 const defEye=norm3([-1,-1.35,1.05]),defUp:[number,number,number]=[0,0,1];
 let step=0,current:{eye:[number,number,number];up:[number,number,number]}|undefined;
 for(const raw of lines){
  const tk=raw.trim().split(/\s+/);
  if(tk[0]!=='0')continue;
  const cmd=tk[1]?.toUpperCase();
  if(cmd==='STEP'){if(current)out.set(step,current);step++;continue;}
  if(cmd!=='ROTSTEP')continue;
  if(tk[2]?.toUpperCase()==='END'){current=undefined;step++;continue;}
  const rx=Number(tk[2]),ry=Number(tk[3]),rz=Number(tk[4]),mode=(tk[5]??'REL').toUpperCase();
  if(Number.isFinite(rx)&&Number.isFinite(ry)&&Number.isFinite(rz)){
   const base=mode==='ABS'?{eye:[0,-1,0] as [number,number,number],up:defUp}:mode==='ADD'&&current?current:{eye:defEye,up:defUp};
   const next={eye:rotLdraw(base.eye,rx,ry,rz),up:rotLdraw(base.up,rx,ry,rz)};
   current=next;out.set(step,next);
  }
  step++;
 }
 if(current)out.set(step,current);
 return out;
}
/** Flattens a model into triangles; everything it references must be loaded (Resolver.prefetch). */
export function flatten(resolver:Resolver,lines:readonly string[],state:FlattenState,limits:{maxTriangles:number;maxParts:number}):LdrawTriangle[]{
 const tris:LdrawTriangle[]=[];let references=0,uses=0;
 const walk=(lines:readonly string[],m:M34,colour:string,invert:boolean,depth:number,inst:number|null,via:readonly string[]=[],file='',place:readonly LdrawStepPlace[]=[])=>{
  if(depth>LDRAW_MAX_DEPTH)throw new LdrawError(t`LDraw references nest deeper than ${LDRAW_MAX_DEPTH} levels (a recursive model?).`);
  let certified=false,localCW=false,invertNext=false,step=0;
  const flipLeaf=det3(m)<0,use=inst===null&&depth>0?++uses:0;
  for(const raw of lines){
   const tk=raw.trim().split(/\s+/);
   if(!tk[0])continue;
   const type=tk[0];
   if(type==='0'){
    if(inst===null&&(tk[1]==='STEP'||tk[1]==='ROTSTEP'))step++;
    if(tk[1]!=='BFC')continue;
    const words=tk.slice(2);
    if(words.includes('CERTIFY'))certified=!words.includes('NOCERTIFY');
    if(words.includes('NOCERTIFY'))certified=false;
    if(words.includes('CW'))localCW=true;
    if(words.includes('CCW'))localCW=false;
    if(words.includes('INVERTNEXT'))invertNext=true;
    continue;
   }
   const c=tk[1]==='16'?colour:tk[1];
   if(type==='1'){
    if(tk.length<15)continue;
    if(++references>MAX_REFERENCES)throw new LdrawError(t`The model follows more than ${MAX_REFERENCES} LDraw references.`);
    const n=tk.slice(2,14).map(Number);
    if(n.some(x=>!Number.isFinite(x)))throw new LdrawError(t`An LDraw reference line has a number that cannot be read: ${raw.trim().slice(0,80)}`);
    const child=[n[3],n[4],n[5],n[0],n[6],n[7],n[8],n[1],n[9],n[10],n[11],n[2]];
    const ref=tk.slice(14).join(' '),sub=resolver.get(ref);
    if(!sub){state.missing.add(ref);invertNext=false;continue;}
    let childInst=inst;
    if(inst===null&&resolver.isPart(ref)){
     childInst=++state.instances;
     if(childInst>limits.maxParts)throw new LdrawError(t`The model has more than ${limits.maxParts} parts.`);
     state.names.set(childInst,ref);state.containers?.set(childInst,via);state.placements?.set(childInst,{matrix:mul(m,child),colour:c});
     state.steps?.set(childInst,[...place,{file,step,use}]);
    }
    const here=inst===null&&childInst===null?[...place,{file,step,use}]:place;
    walk(sub,mul(m,child),c,invert!==invertNext,depth+1,childInst,childInst===null?[...via,normName(ref)]:via,normName(ref),here);
    invertNext=false;
   }else if(type==='3'||type==='4'){
    const p=tk.slice(2).map(Number),corners=type==='3'?3:4;
    if(p.length<corners*3||p.slice(0,corners*3).some(x=>!Number.isFinite(x)))throw new LdrawError(t`An LDraw face line has a number that cannot be read: ${raw.trim().slice(0,80)}`);
    const pts:number[][]=[];
    for(let i=0;i<corners;i++)pts.push(apply(m,p[i*3],p[i*3+1],p[i*3+2]));
    const flip=flipLeaf!==invert!==localCW;
    if(!certified)state.uncertified++;
    const emit=(a:number[],b:number[],d:number[])=>tris.push({c,v:flip?[...a,...d,...b]:[...a,...b,...d],p:inst??0});
    emit(pts[0],pts[1],pts[2]);
    if(corners===4)emit(pts[0],pts[2],pts[3]);
    if(tris.length>limits.maxTriangles)throw new LdrawError(t`The model has more than ${limits.maxTriangles} triangles.`);
   }
   // Types 2 and 5 (edge and conditional lines) have no surface.
  }
 };
 walk(lines,IDENTITY,'16',false,0,null);
 return tris;
}
