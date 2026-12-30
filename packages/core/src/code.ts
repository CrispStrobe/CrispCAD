// SPDX-License-Identifier: BSD-3-Clause
import {parseCodeText,resolveCodeText} from './code-text.js';
import type {CodeTextAst} from './code-text.js';
import {parseCodeProfile,resolveCodeProfile,profileSize,normalizeCodeProfile,PROFILE_FUNCTIONS} from './code-profiles.js';
import type {CodeProfile,ProfileAst} from './code-profiles.js';
export type {CodeProfile} from './code-profiles.js';
import {t} from './i18n.js';
import {loftPolyhedron,smoothLoftPolyhedron} from './code-loft.js';
import type {LoftPairing} from './code-loft.js';
import {DEFAULT_SWEEP_STEPS,MAX_SWEEP_SEGMENTS,sweepLayout,turnsFreely} from './code-sweep.js';
import type {SweepDefinition,SweepPath} from './code-sweep.js';
import {DEFAULT_HELIX_STEPS,DEFAULT_THREAD_ANGLE,MAX_HELIX_TURNS,MAX_THREAD_ANGLE,MIN_THREAD_ANGLE,threadParts} from './code-helix.js';
import type {CoilDefinition,ThreadDefinition,ThreadEnds} from './code-helix.js';
import {MAX_RIB_DRAFT} from './rib.js';
import type {RibDefinition} from './rib.js';
import {ellipsoidMesh} from './code-curved.js';
import {ellipticFrustumMesh} from './code-elliptic.js';
// Original bounded CAD language. No OpenSCAD/JSCAD interpreter or runtime code.
import {formatSCADNumber} from './scad-numbers.js';
import {evaluateExpression,ParameterResourceLimitError} from './parameters.js';
import type {NamedParameter,ParameterUnit,Quantity} from './parameters.js';
import type {Vec3} from './document.js';
/** `version` is the CAD Script language revision. Revision 2 (2026-11-26) changed only `loft`:
 * twisted side quads are ruled surfaces instead of two triangles along a fixed diagonal. A program
 * keeps the revision it was saved with; see docs/CODE-MODE.md#language-revisions. */
export interface CodeProgram {version:1|2;language:'brickwright-cad-script';source:string;parameters:Record<string,string>}
/** The revision new programs are written in. Revision 2 needs document version 42. */
export const CAD_SCRIPT_REVISION=2 as const;
export type CodeFaceSelector='top'|'bottom'|'front'|'back'|'left'|'right';
export type CodeShape = {kind:'affine';matrix:number[];shape:CodeShape}|{kind:'polyhedron';points:Vec3[];faces:number[][];/** Present on revision-2 lofts with twisted sides: the sections (ascending Z, counter-clockwise) whose ruled surface the faces facet. */ruled?:Vec3[][];/** Present on `smoothLoft` through three or more sections: the sections as authored (re-started when paired closest), whose smooth surface (smoothLoftCurves) the faces sample. */smooth?:Vec3[][];/** Present with `ruled` or `smooth` on lofts with `{pairing: "closest"}`: the sections as authored, each vertex at its section's first Z, for a backend that pairs them itself (the exact kernel's `pairing: 'closest'`). */closest?:Vec3[][]}| {kind:'axisRotate';vector:Vec3;angle:number;shape:CodeShape}|{kind:'mirror';vector:Vec3;shape:CodeShape}|{kind:'resize';vector:Vec3;auto?:[boolean,boolean,boolean];shape:CodeShape}| {kind:'profile-extrude';height:number;profile:CodeProfile;twist:number;steps:number;scaleTop:[number,number]}|{kind:'revolve';profile:CodeProfile;angle:number;segments:number}|/** The profile along a path (code-sweep.ts). */{kind:'sweep';profile:CodeProfile;sweep:SweepDefinition}|/** A helical thread, and a profile wound to a spring (code-helix.ts). */{kind:'thread';thread:ThreadDefinition}|{kind:'coil';profile:CodeProfile;coil:CoilDefinition}|/** A body and a wall in it (rib.ts). */{kind:'rib';shape:CodeShape;rib:RibDefinition}| {kind:'empty'}| {kind:'box';size:Vec3}|{kind:'cylinder';radius:number;height:number;segments:number}|{kind:'frustum';bottom:number;top:number;height:number;segments:number}|{kind:'sphere';radius:number;segments:number}|{kind:'extrude';height:number;points:[number,number][]}|
 {kind:'union'|'subtract'|'intersect'|'hull'|'minkowski';shapes:CodeShape[]}|{kind:'move'|'rotate'|'scale';vector:Vec3;shape:CodeShape}|{kind:'repeat';count:number;step:Vec3;shape:CodeShape}|{kind:'fillet'|'chamfer'|'shell';size:number;endSize?:number;face?:CodeFaceSelector;edgeIndices?:number[];shape:CodeShape};
export interface CompiledCode {shape:CodeShape;parameters:Record<string,NamedParameter>;values:Record<string,Quantity>;expandedNodes:number;estimatedFaces:number;/** The source calls `loft` somewhere (whatever the parameters choose), so its revision matters. */usesLoft:boolean;/** The source calls `smoothLoft` somewhere: the document must be version 43. */usesSmoothLoft:boolean;/** A `loft` or `smoothLoft` call takes a pairing option somewhere: the document must be version 46. */usesLoftPairing:boolean;/** The source calls declarative 3D exact post-ops (`fillet`, `chamfer`, `shell`): document version 83. */usesExactPostOp:boolean;/** The source calls `sweep` somewhere: the document must be version 88. */usesSweep:boolean;/** The source calls `path2d` somewhere. */usesPath:boolean;/** The source calls `thread` or `coil` somewhere: the document must be version 90. */usesHelix:boolean;/** A `thread` call specifies a custom flank angle: the document must be version 111. */usesThreadAngle:boolean;/** The source binds a 2D profile with `let`: the document must be version 112. */usesProfileLet:boolean;/** The source calls `teardrop2d` somewhere: the document must be version 112. */usesTeardrop2d:boolean;/** The source calls `slot2d`, `roundedRectangle2d` or `regularPolygon2d` somewhere: the document must be version 121. */usesShapes2d:boolean;/** The source calls `polarRepeat`, `polarRepeat2d`, `repeat2d` or `mirror2d` somewhere: the document must be version 122. */usesPatterns:boolean;/** The source calls `rib` somewhere: the document must be version 91. */usesRib:boolean;/** Parameters that name a printer fit (`param d: mm = 4.9 fit "Brick stud";`): parameter → fit name. The document must be version 69. */fits:Record<string,string>}
export class CadCodeError extends Error {
 readonly line:number;readonly column:number;readonly detail:string;
 constructor(message:string,readonly offset:number,source:string,readonly code:string='invalid-source'){const before=source.slice(0,offset);const lines=before.split('\n');super(t`Line ${lines.length}, column ${lines.at(-1)!.length+1}: ${message}`);this.detail=message;this.name='CadCodeError';this.line=lines.length;this.column=lines.at(-1)!.length+1;}
}
export const CODE_LIMITS=Object.freeze({sourceBytes:32768,tokens:8192,statements:256,depth:32,expandedNodes:4096,estimatedFaces:200000,repeat:64});
interface Token {text:string;at:number}
interface Scalar {text:string;at:number}
type ShapeAst={kind:'reference';name:string;at:number}|{kind:'call';name:string;at:number;scalars:Scalar[];vector?:Scalar[];message?:CodeTextAst;points?:Scalar[][];faces?:Scalar[][];sections?:Scalar[][][];pairing?:LoftPairing;/** The path of `sweep`: one point for a corner or end, two (via, to) for an arc. */path?:{arc:boolean;points:Scalar[][]}[];sweepOptions?:Partial<Record<'twist'|'scale'|'segments',Scalar>>;ribOptions?:{direction?:Scalar[];draft?:Scalar};/** The options of `thread` and `coil`: words in quotes, or numbers. */helixOptions?:Record<string,Scalar&{word?:string}>;face?:CodeFaceSelector;edgeIndexScalars?:Scalar[];profile?:ProfileAst;variable?:string;shapes:ShapeAst[]};
/** A call of the script as the parser read it: `at` is where its name starts; each argument has its text and where it starts. */
export type CodeCallAst=Extract<ShapeAst,{kind:'call'}>;
/** Where the source says what (PLAN.md P13): each call with its arguments, each `param` and `const`, and which call made a shape. */
export interface CodeSourceMap {
 /** Every call in the order the parser met it (shape calls; profiles are inside theirs). */
 readonly calls:readonly CodeCallAst[];
 readonly declarations:readonly CodeDeclaration[];
 /** Where a call ends: just after its closing parenthesis. */
 end(call:CodeCallAst):number;
 /** The call that made a shape of the compiled tree, the loop values around it and the `let` it stands in. */
 shape(shape:CodeShape):{readonly call:CodeCallAst;readonly bindings:ReadonlyMap<string,Quantity>;readonly within:string}|undefined;
 /** The 2D profile AST bound by a `let` statement, if any. */
 profile(name:string):ProfileAst|undefined;
 /** Every 2D profile AST bound by a `let` statement. */
 readonly profiles:readonly ProfileAst[];
}
export interface CodeDeclaration {readonly kind:'param'|'const';readonly name:string;readonly unit?:ParameterUnit;/** Where the statement starts. */readonly at:number;readonly value:{readonly text:string;readonly at:number}}
const callEnds=new WeakMap<object,number>(),shapeSources=new WeakMap<CodeShape,{call:CodeCallAst;bindings:ReadonlyMap<string,Quantity>;within:string}>(),sourceMaps=new WeakMap<CompiledCode,CodeSourceMap>();
/** The calls, declarations and shape sources of a result of compileCode, or undefined for one made otherwise. */
export const codeSourceMap=(compiled:CompiledCode):CodeSourceMap|undefined=>sourceMaps.get(compiled);
const safeName=(name:string)=>/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name)&&!['constructor','prototype','__proto__'].includes(name);
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
/** Which call of the script made a shape: the call's place in the source, and the loop iterations around
 * it by number and value. Loops themselves have none (their iterations do), nor do shapes the compiler
 * rewrote. The same call in another iteration, or another call, is another operation. */
const shapeOperations=new WeakMap<CodeShape,string>();
/**
 * What the call that made a shape says, for naming its faces (document version 59): the `let` it stands in, the
 * function, and its arguments with every number literal left out, then the number of each loop pass around it (with
 * the first value of a range: once that changes, the n-th pass may mean another one) and each branch taken. So it
 * stays the same when a number or parameter changes or another call is added elsewhere; equal calls are told
 * apart by whoever walks the whole shape (packages/exact/src/face-names.ts).
 */
const shapeCalls=new WeakMap<CodeShape,(whole:boolean)=>string>();
/** `whole`: with the arguments; else only where the call stands and its function, for the calls around a shape. */
export const codeShapeCall=(shape:CodeShape,whole=true):string|undefined=>shapeCalls.get(shape)?.(whole);
const plainText=(text:string)=>text.replace(/\/\/[^\n]*/g,'').replace(/\s+/g,'').replace(/(?<![A-Za-z0-9_.])(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/g,'#').replace(/^-#/,'#');
const callTexts=new WeakMap<object,string>();
/** A call's own arguments as text without numbers and offsets; nested shapes only where `nested`. */
function callText(ast:ShapeAst,nested=false):string{
 const known=nested?undefined:callTexts.get(ast);if(known)return known;
 const text=JSON.stringify(ast,(key,value)=>key==='at'||key==='message'||key==='shapes'&&!nested?undefined:key==='text'&&typeof value==='string'?plainText(value):value);
 if(!nested)callTexts.set(ast,text);return text;
}
export const codeShapeOperation=(shape:CodeShape):string|undefined=>shapeOperations.get(shape);
const CODE_CACHE_MAX=64;
const codeCompileCache=new Map<string,CompiledCode>();
const TOKEN_RE=/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|(?:==|!=|<=|>=|&&|\|\|)|[=;:,()[\]{}+*/%!?<>|-]/y;
function codeCacheKey(program:CodeProgram):string|undefined{
 if(!object(program)||(program.version!==1&&program.version!==2)||program.language!=='brickwright-cad-script'||typeof program.source!=='string'||!object(program.parameters)||Object.keys(program).some(key=>!['version','language','source','parameters'].includes(key)))return undefined;
 const params=program.parameters,keys=Object.keys(params);
 if(!keys.length)return `${program.version}\0${program.source}`;
 keys.sort();
 const parts:string[]=[];
 for(const k of keys){const v=params[k];if(typeof v!=='string')return undefined;parts.push(`${k}=${v}`);}
 return `${program.version}\0${program.source}\0${parts.join('\0')}`;
}
export function compileCode(program:CodeProgram):CompiledCode{
 const key=codeCacheKey(program);
 if(key!==undefined){
  const hit=codeCompileCache.get(key);
  if(hit){codeCompileCache.delete(key);codeCompileCache.set(key,hit);return hit;}
 }
 try{
  const compiled=compileCodeInner(program);
  if(key!==undefined){
   codeCompileCache.set(key,compiled);
   if(codeCompileCache.size>CODE_CACHE_MAX)codeCompileCache.delete(codeCompileCache.keys().next().value!);
  }
  return compiled;
 }catch(error){if(error instanceof ParameterResourceLimitError)throw new CadCodeError(error.message,0,program?.source??'','resource-limit');throw error;}
}
function compileCodeInner(program:CodeProgram):CompiledCode {
 const source=program?.source;
 const fail=(message:string,at=0):never=>{throw new CadCodeError(message,at,typeof source==='string'?source:'');};
 const limited=(message:string,at=0):never=>{throw new CadCodeError(message,at,typeof source==='string'?source:'','resource-limit');};
 if(!object(program)||(program.version!==1&&program.version!==2)||program.language!=='brickwright-cad-script'||typeof source!=='string'||!object(program.parameters)||Object.keys(program).some(key=>!['version','language','source','parameters'].includes(key)))fail(t('Unsupported code program schema'));
 if(new TextEncoder().encode(source).length>CODE_LIMITS.sourceBytes)limited(t('Source exceeds 32 KiB'));
 const tokens:Token[]=[];let at=0;
 while(at<source.length){if(/\s/.test(source[at])){at++;continue;}if(source.charCodeAt(at)===47&&source.charCodeAt(at+1)===47){const end=source.indexOf('\n',at);at=end<0?source.length:end+1;continue;}
  if(source[at]===String.fromCharCode(34)){const begin=at++;let escaped=false;while(at<source.length){const ch=source[at++];if(ch===String.fromCharCode(34)&&!escaped)break;if(ch===String.fromCharCode(92)&&!escaped)escaped=true;else escaped=false;}const literal=source.slice(begin,at);try{JSON.parse(literal);}catch{fail(t('Invalid text literal'),begin);}tokens.push({text:literal,at:begin});if(tokens.length>CODE_LIMITS.tokens)limited(t('Too many source tokens'),at);continue;}
  TOKEN_RE.lastIndex=at;const text=TOKEN_RE.exec(source)?.[0];
  if(!text)fail(t('Unsupported token; use CAD expressions and modeling functions'),at);tokens.push({text:text!,at});at+=text!.length;if(tokens.length>CODE_LIMITS.tokens)limited(t('Too many source tokens'),at);
 }
 const calls:CodeCallAst[]=[],declarations:CodeDeclaration[]=[];
 let cursor=0,usesLoft=false,usesSmoothLoft=false,usesLoftPairing=false,usesExactPostOp=false,usesSweep=false,usesHelix=false,usesThreadAngle=false,usesRib=false;const peek=()=>tokens[cursor]?.text,offset=()=>tokens[cursor]?.at??source.length;
 const take=()=>{const token=tokens[cursor++];if(!token)fail(t('Unexpected end of source'),source.length);return token;};
 const expect=(value:string)=>{if(peek()!==value)fail(t`Expected “${value}”`,offset());return take();};
 const name=()=>{const token=take();if(!safeName(token.text))fail(t('Expected a name'),token.at);return token.text;};
 function scalar(stops:string[]):Scalar {const start=offset(),values:string[]=[];let depth=0;while(cursor<tokens.length){const next=peek()!;if(depth===0&&stops.includes(next))break;if(next==='(')depth++;if(next===')'){if(depth===0)break;depth--;}values.push(take().text);if(depth>32)limited(t('Expression nesting exceeds 32'),start);}if(!values.length||depth!==0)fail(t('Expected a complete dimensional expression'),start);return {text:source.slice(start,(tokens[cursor]?.at??source.length)).trim(),at:start};}
 function vector():Scalar[]{expect('[');const result=[scalar([',']),...(expect(','),[scalar([','])]),...(expect(','),[scalar([']'])])];expect(']');return result;}
 function shape(depth=0):ShapeAst {if(depth>CODE_LIMITS.depth)limited(t('Shape nesting exceeds 32'),offset());const token=take();if(!safeName(token.text))fail(t('Expected a shape function or named shape'),token.at);if(peek()!=='(')return {kind:'reference',name:token.text,at:token.at};expect('(');
  const call:Extract<ShapeAst,{kind:'call'}>={kind:'call',name:token.text,at:token.at,scalars:[],shapes:[]};calls.push(call);
  if(call.name==='empty'){}
  else if(call.name==='assertShape'){call.scalars.push(scalar([',']));expect(',');call.shapes.push(shape(depth+1));}
  else if(call.name==='assertCode'){call.scalars.push(scalar([',']));expect(',');if(peek()?.startsWith('"')||peek()==='formatText'||peek()==='formatSCAD'){call.message=parseCodeText({peek,take,expect,scalar,fail,limited});expect(',');}call.shapes.push(shape(depth+1));}
  else if(call.name==='choose'){call.scalars.push(scalar([',']));expect(',');call.shapes.push(shape(depth+1));expect(',');call.shapes.push(shape(depth+1));}
  else if(call.name==='forRange'||call.name==='forValues'){
   call.variable=name();expect(',');
   if(call.name==='forRange'){for(let i=0;i<3;i++){call.scalars.push(scalar([',']));expect(',');}}
   else{expect('[');while(peek()!==']'){call.scalars.push(scalar([',',']']));if(call.scalars.length>256)limited(t('Loop exceeds 256 values'),call.at);if(peek()!==',')break;expect(',');}expect(']');expect(',');}
   call.shapes.push(shape(depth+1));
  }
  else if(call.name==='extrudeProfile'||call.name==='revolve'){
   if(call.name==='extrudeProfile'){call.scalars.push(scalar([',']));expect(',');}
   call.profile=parseCodeProfile({peek,take,expect,scalar,fail,limited});
   while(peek()===','){expect(',');call.scalars.push(scalar([',',')']));if(call.scalars.length>5)fail(t('Unexpected profile arguments'),call.at);}
  }
  // `sweep(profile, [[0,0,0], [0,0,20], arc([6,0,34],[20,0,40])], {twist: 90, scale: 0.5, segments: 96})`
  else if(call.name==='sweep'||call.name==='rib'){
   if(call.name==='rib'){usesRib=true;call.shapes.push(shape(depth+1));}else{usesSweep=true;call.profile=parseCodeProfile({peek,take,expect,scalar,fail,limited});}
   expect(',');expect('[');call.path=[];
   while(peek()!==']'){
    if(peek()==='arc'){take();expect('(');const via=vector();expect(',');call.path.push({arc:true,points:[via,vector()]});expect(')');}else call.path.push({arc:false,points:[vector()]});
    if(call.path.length>MAX_SWEEP_SEGMENTS+1)limited(t('The sweep path exceeds 256 segments'),call.at);if(peek()!==',')break;expect(',');
   }
   expect(']');
   if(call.name==='rib'){
    expect(',');call.scalars.push(scalar([',',')']));
    if(peek()===','){
     expect(',');expect('{');call.ribOptions={};
     while(peek()!=='}'){
      const key=take();if(key.text!=='direction'&&key.text!=='draft'||call.ribOptions[key.text])return fail(t('Rib options are direction and draft'),key.at);expect(':');
      if(key.text==='direction')call.ribOptions.direction=vector();else call.ribOptions.draft=scalar([',','}']);
      if(peek()!==',')break;expect(',');
     }
     expect('}');
    }
   }
   else if(peek()===','){expect(',');expect('{');call.sweepOptions={};while(peek()!=='}'){const key=take();if(key.text!=='twist'&&key.text!=='scale'&&key.text!=='segments'||call.sweepOptions[key.text])return fail(t('Sweep options are twist, scale and segments'),key.at);expect(':');call.sweepOptions[key.text]=scalar([',','}']);if(peek()!==',')break;expect(',');}expect('}');}
  }
  // `thread(8, 1.25, 20, {type: "internal", hand: "left", clearance: 0.1, ends: "start", angle: 90})`, `coil(circle2d(1, 48), 10, 4, 6, {endRadius: 5})`
  else if(call.name==='thread'||call.name==='coil'){
   usesHelix=true;const coil=call.name==='coil',words:Record<string,readonly string[]>=coil?{hand:['right','left']}:{type:['external','internal'],hand:['right','left'],ends:['both','start','end','none']},numbers=coil?['endRadius','segments']:['clearance','angle','segments'];
   if(coil)call.profile=parseCodeProfile({peek,take,expect,scalar,fail,limited});else call.scalars.push(scalar([',']));
   for(let i=coil?0:1;i<3;i++){expect(',');call.scalars.push(scalar([',',')']));}
   if(peek()===','){
    expect(',');expect('{');call.helixOptions=Object.create(null) as Record<string,Scalar&{word?:string}>;
    while(peek()!=='}'){
     const key=take(),choices=Object.hasOwn(words,key.text)?words[key.text]:undefined;if(!choices&&!numbers.includes(key.text)||call.helixOptions[key.text])return fail(coil?t('Coil options are endRadius, hand and segments'):t('Thread options are type, hand, clearance, ends, angle and segments'),key.at);expect(':');
     if(!coil&&key.text==='angle')usesThreadAngle=true;
     if(choices){const value=take(),word=value.text.startsWith('"')?JSON.parse(value.text) as string:'';if(!choices.includes(word))return fail(t`${key.text} must be one of ${choices.map(v=>`"${v}"`).join(', ')}`,value.at);call.helixOptions[key.text]={text:value.text,at:value.at,word};}
     else call.helixOptions[key.text]=scalar([',','}']);
     if(peek()!==',')break;expect(',');
    }
    expect('}');
   }
  }
  else if(call.name==='loft'||call.name==='smoothLoft'){if(call.name==='loft')usesLoft=true;else usesSmoothLoft=true;expect('[');call.sections=[];let vertices=0;while(peek()!==']'){expect('[');const ring:Scalar[][]=[];while(peek()!==']'){ring.push(vector());vertices++;if(ring.length>256||vertices>4096)limited(t('Loft exceeds the section or vertex budget'),call.at);if(peek()!==',')break;expect(',');}expect(']');call.sections.push(ring);if(call.sections.length>128)limited(t('Loft exceeds the section or vertex budget'),call.at);if(peek()!==',')break;expect(',');}expect(']');
   // Options (2026-11-27, document version 46): `{pairing: "authored"}` (the default) or `{pairing: "closest"}`.
   if(peek()===','){expect(',');expect('{');usesLoftPairing=true;const key=take();if(key.text!=='pairing')fail(t('Loft options take only pairing'),key.at);expect(':');const value=take();const pairing=value.text.startsWith('"')?JSON.parse(value.text):undefined;if(pairing!=='authored'&&pairing!=='closest')fail(t('Loft pairing must be "authored" or "closest"'),value.at);call.pairing=pairing;if(peek()===',')expect(',');if(peek()!=='}')fail(t('Loft options take only pairing'),offset());expect('}');}}
  else if(call.name==='polyhedron'){const rows=(columns:number|undefined)=>{expect('[');const result:Scalar[][]=[];while(peek()!==']'){expect('[');const row:Scalar[]=[];while(peek()!==']'){row.push(scalar([',',']']));if(row.length>64)limited(t('Polyhedron face budget exceeded'),call.at);if(peek()!==',')break;expect(',');}expect(']');if(columns&&row.length!==columns)fail(t('Polyhedron points need three coordinates'),call.at);result.push(row);if(result.length>512)limited(t('Polyhedron point or face budget exceeded'),call.at);if(peek()!==',')break;expect(',');}expect(']');return result;};call.points=rows(3);expect(',');call.faces=rows(undefined);}
  else if(call.name==='extrude'){call.scalars.push(scalar([',']));expect(',');expect('[');call.points=[];while(peek()!==']'){expect('[');call.points.push([scalar([',']),...(expect(','),[scalar([']'])])]);expect(']');if(call.points.length>256)limited(t('Extrusion profile exceeds 256 points'),call.at);if(peek()!==',')break;expect(',');}expect(']');}
  else if(['box','cylinder','sphere','frustum','ellipticFrustum','torus','ellipsoid','roundedCylinder'].includes(call.name)){while(peek()!==')'){call.scalars.push(scalar([',',')']));if(peek()!==',')break;expect(',');}}
  else if(call.name==='affine'){expect('[');for(let i=0;i<12;i++){call.scalars.push(scalar([',',']']));if(i<11)expect(',');}expect(']');expect(',');call.shapes.push(shape(depth+1));}
  else if(call.name==='axisRotate'){call.vector=vector();expect(',');call.scalars.push(scalar([',']));expect(',');call.shapes.push(shape(depth+1));}
  else if(['move','rotate','scale','mirror','resize'].includes(call.name)){call.vector=vector();expect(',');if(call.name==='resize'&&peek()==='['){call.scalars.push(...vector());expect(',');}call.shapes.push(shape(depth+1));}
  else if(call.name==='repeat'){call.scalars.push(scalar([',']));expect(',');call.vector=vector();expect(',');call.shapes.push(shape(depth+1));}
  else if(call.name==='polarRepeat'){call.scalars.push(scalar([',']));expect(',');call.vector=vector();expect(',');call.shapes.push(shape(depth+1));if(peek()===','){expect(',');call.scalars.push(scalar([')']));}}
  else if(['fillet','chamfer','shell'].includes(call.name)){usesExactPostOp=true;if(call.name==='fillet'&&peek()==='['){expect('[');call.scalars.push(scalar([',']));expect(',');call.scalars.push(scalar([']']));expect(']');}else call.scalars.push(scalar([',']));expect(',');call.shapes.push(shape(depth+1));if(peek()===','){expect(',');if(call.name!=='shell'&&peek()==='['){expect('[');call.edgeIndexScalars=[];while(peek()!==']'){call.edgeIndexScalars.push(scalar([',',']']));if(peek()!==',')break;expect(',');}expect(']');}else if(call.name!=='shell'&&!peek().startsWith('"')){call.edgeIndexScalars=[scalar([')'])];}else{const tok=take(),face=tok.text.startsWith('"')?JSON.parse(tok.text):undefined;if(!['top','bottom','front','back','left','right'].includes(face))fail(t('Face selector must be "top", "bottom", "front", "back", "left" or "right"'),tok.at);call.face=face;}}}
  else if(['union','subtract','intersect','hull','minkowski'].includes(call.name)){while(peek()!==')'){call.shapes.push(shape(depth+1));if(call.shapes.length>64)limited(t('At most 64 boolean operands'),call.at);if(peek()!==',')break;expect(',');}}
  else fail(t`Unknown modeling function “${call.name}”`,call.at);
  callEnds.set(call,expect(')').at+1);return call;
 }
 const fits:Record<string,string>=Object.create(null),parameters:Record<string,NamedParameter>=Object.create(null),constants:Record<string,{expression:string;unit?:ParameterUnit}>=Object.create(null),parameterOffsets=new Map<string,number>(),definitions=new Map<string,ShapeAst>(),profileDefinitions=new Map<string,ProfileAst>();let output:ShapeAst|undefined,statements=0;
 while(cursor<tokens.length){if(++statements>CODE_LIMITS.statements)limited(t('Too many statements'),offset());const statement=take();
  if(output)fail(t('Return must be the final statement'),statement.at);
  if(statement.text==='param'||statement.text==='const'){const id=name();if(Object.hasOwn(parameters,id)||Object.hasOwn(constants,id)||definitions.has(id)||profileDefinitions.has(id))fail(t`Duplicate name “${id}”`,statement.at);let unit:ParameterUnit|undefined;if(statement.text==='param'||peek()===':'){expect(':');const token=take();if(!['mm','deg','scalar'].includes(token.text))fail(t('Parameter unit must be mm, deg or scalar'),token.at);unit=token.text as ParameterUnit;}expect('=');const value=scalar(statement.text==='param'?[';','fit']:[';']);if(statement.text==='param'&&peek()==='fit'){take();const named=take();if(!named||named.text[0]!==String.fromCharCode(34))fail(t('A fit is named in quotes: fit "Brick stud"'),named?.at??offset());const fitName=JSON.parse(named.text) as string;if(!fitName.trim()||fitName.length>80)fail(t('A fit is named in quotes: fit "Brick stud"'),named.at);if(unit!=='mm')fail(t('Only a parameter in mm can name a fit'),named.at);fits[id]=fitName;}if(statement.text==='param')parameters[id]={unit:unit!,expression:value.text};else constants[id]={unit,expression:value.text};if(Object.keys(parameters).length>64)limited(t('at most 64 named parameters are supported'),statement.at);parameterOffsets.set(id,value.at);declarations.push({kind:statement.text as 'param'|'const',name:id,...(unit?{unit}:{}),at:statement.at,value:{text:value.text,at:value.at}});}
  else if(statement.text==='let'){const id=name();if(definitions.has(id)||profileDefinitions.has(id)||Object.hasOwn(parameters,id)||Object.hasOwn(constants,id))fail(t`Duplicate name “${id}”`,statement.at);expect('=');const head=peek();if(head&&(PROFILE_FUNCTIONS.has(head)||tokens[cursor+1]?.text!=='('&&profileDefinitions.has(head)))profileDefinitions.set(id,parseCodeProfile({peek,take,expect,scalar,fail,limited}));else definitions.set(id,shape());}
  else if(statement.text==='return')output=shape();else fail(t('Expected param, const, let or return'),statement.at);
  expect(';');
 }
 if(!output)fail(t('Finish the program with return shape;'));
 const resolved=structuredClone({...parameters,...constants});for(const [key,value] of Object.entries(program.parameters)){if(!Object.hasOwn(parameters,key))fail(t`Unknown parameter override “${key}”`);if(typeof value!=='string'||!value.trim())fail(t`Invalid override for “${key}”`);resolved[key].expression=value;}
 let loopBindings=new Map<string,Quantity>(),loopPath='',loopPasses='',defined='';let evaluationSteps=0;
 // Constants are lazy expressions, evaluated in their consuming loop/reduction scope.
 // Cache keys include reduction bindings: evaluateExpression mutates those bindings
 // while walking a retained range; an identity-only cache would reuse stale values.
 const values:Record<string,Quantity>=Object.create(null),constantCaches=new WeakMap<Map<string,Quantity>,Map<string,Quantity>>(),resolvingConstants=new Set<string>();let constantSteps=0;
 function lookupValue(key:string,scope?:ReadonlyMap<string,Quantity>):Quantity{
  if(scope?.has(key))return scope.get(key)!;if(loopBindings.has(key))return loopBindings.get(key)!;if(Object.hasOwn(values,key))return values[key];
  const declaration=resolved[key];if(!declaration)throw new Error(t`Unknown parameter “${key}”`);
  if(++constantSteps>65536)limited(t('Code evaluation budget exceeded'),parameterOffsets.get(key));
  if(resolvingConstants.has(key))fail(t`dependency cycle at “${key}”`,parameterOffsets.get(key));
  if(resolvingConstants.size>=32)limited(t('Dependency depth exceeds 32'),parameterOffsets.get(key));
  let cache=constantCaches.get(loopBindings);if(!cache){cache=new Map();constantCaches.set(loopBindings,cache);}const cacheKey=key+'|'+(scope?.size?JSON.stringify([...scope]):'');const cached=cache.get(cacheKey);if(cached)return cached;
  resolvingConstants.add(key);try{const q=evaluateExpression(declaration.expression,lookupValue,{bindings:scope}),unit=declaration.unit;let result=q;if(unit!==undefined){const length=unit==='mm'?1:0,angle=unit==='deg'?1:0;if(q.boolean&&unit!=='scalar'||(q.length||q.angle)&&(q.length!==length||q.angle!==angle))throw new Error(t`Expected ${unit}`);result={...q,length,angle};}if(cache.size<4096)cache.set(cacheKey,result);if(Object.hasOwn(parameters,key))values[key]=result;return result;}finally{resolvingConstants.delete(key);}
 }
 try{for(const key of Object.keys(parameters))lookupValue(key);}catch(error){if(error instanceof CadCodeError)throw error;fail(error instanceof Error?error.message:String(error));}
 function number(expr:Scalar,unit:ParameterUnit,min:number,max:number,integer=false,allowBoolean=false):number {try{const q=evaluateExpression(expr.text,lookupValue);if(q.boolean&&!allowBoolean)throw new Error(t('Expected a numeric modeling argument'));const length=unit==='mm'?1:0,angle=unit==='deg'?1:0;if((q.length||q.angle)&&(q.length!==length||q.angle!==angle))throw new Error(t`Expected ${unit}`);if(q.value<min||q.value>max||integer&&!Number.isInteger(q.value))throw new Error(t`Expected ${integer?t('an integer'):t('a value')} between ${min} and ${max}`);return q.value;}catch(error){if(error instanceof CadCodeError)throw error;if(error instanceof ParameterResourceLimitError)limited(error.message,expr.at);return fail(error instanceof Error?error.message:String(error),expr.at);}}
 const builtByScope=new WeakMap<Map<string,Quantity>,Map<string,CodeShape>>(),visiting=new Set<string>(),builtProfilesByScope=new WeakMap<Map<string,Quantity>,Map<string,CodeProfile>>(),visitingProfiles=new Set<string>();
 function resolveProfile(profileAst:ProfileAst,at:number):CodeProfile{
  const step=()=>{if(++evaluationSteps>16384)limited(t('Code evaluation budget exceeded'),at);};
  const bind=<T>(name:string,value:number,body:()=>T)=>{const outer=loopBindings;loopBindings=new Map(outer);loopBindings.set(name,{value,length:0,angle:0});try{return body();}finally{loopBindings=outer;}};
  const format=(s:Scalar,scad?:boolean)=>{const q=evaluateExpression(s.text,lookupValue);return q.boolean?String(q.value!==0):scad?formatSCADNumber(q.value):String(q.value);};
  const resolveRef=(refName:string,refAt:number):CodeProfile=>{
   let built=builtProfilesByScope.get(loopBindings);if(!built){built=new Map();builtProfilesByScope.set(loopBindings,built);}
   if(built.has(refName))return built.get(refName)!;
   if(visitingProfiles.has(refName))fail(t`Profile dependency cycle at “${refName}”`,refAt);
   const def=profileDefinitions.get(refName);
   if(!def){if(definitions.has(refName))fail(t`“${refName}” is a 3D shape, not a 2D profile`,refAt);fail(t`Unknown profile “${refName}”`,refAt);}
   if(visitingProfiles.size>=32)limited(t('Dependency depth exceeds 32'),refAt);
   visitingProfiles.add(refName);try{const resolvedProfile=resolveCodeProfile(def!,number,fail,step,bind,format,resolveRef);built.set(refName,resolvedProfile);return resolvedProfile;}finally{visitingProfiles.delete(refName);}
  };
  return resolveCodeProfile(profileAst,number,fail,step,bind,format,resolveRef);
 }
 function resolve(ast:ShapeAst,depth=0):CodeShape{
  const shape=resolveShape(ast,depth);
  if(ast.kind==='call'&&ast.name!=='forRange'&&ast.name!=='forValues'&&!shapeOperations.has(shape)){shapeOperations.set(shape,ast.at+loopPath);shapeSources.set(shape,{call:ast,bindings:loopBindings,within:defined});const where=defined,passes=loopPasses;shapeCalls.set(shape,whole=>`${where}=${whole?callText(ast,ast.name==='hull'):ast.name}${passes}`);}
  return shape;
 }
 function resolveShape(ast:ShapeAst,depth=0):CodeShape {if(++evaluationSteps>16384)throw new CadCodeError(t('Code evaluation budget exceeded'),ast.at,source,'resource-limit');if(depth>32)limited(t('Dependency depth exceeds 32'),ast.at);if(ast.kind==='reference'){let built=builtByScope.get(loopBindings);if(!built){built=new Map();builtByScope.set(loopBindings,built);}if(built.has(ast.name))return built.get(ast.name)!;if(visiting.has(ast.name))fail(t`Shape dependency cycle at “${ast.name}”`,ast.at);const definition=definitions.get(ast.name);if(!definition){if(profileDefinitions.has(ast.name))fail(t`“${ast.name}” is a 2D profile; pass it to extrudeProfile, revolve, sweep or coil`,ast.at);fail(t`Unknown shape “${ast.name}”`,ast.at);}visiting.add(ast.name);const outside=defined;defined=ast.name;const result=resolve(definition!,depth+1);defined=outside;visiting.delete(ast.name);built.set(ast.name,result);return result;}
  const n=ast.scalars.length,arity=(min:number,max=min)=>{if(n<min||n>max)fail(t`${ast.name} requires ${min}${max===min?'':`–${max}`} numeric arguments`,ast.at);},mm=(i:number)=>number(ast.scalars[i],'mm',.01,100000),segments=(i:number,min=4,max=4096)=>ast.scalars[i]?number(ast.scalars[i],'scalar',min,max,true):48;
  if(ast.name==='empty'){arity(0);return {kind:'empty'};}
  if(ast.name==='assertShape'){arity(1);if(!number(ast.scalars[0],'scalar',-1e9,1e9,false,true))fail(t('Assertion failed'),ast.at);return resolve(ast.shapes[0],depth+1);}
  if(ast.name==='assertCode'){if(!number(ast.scalars[0],'scalar',-1e9,1e9,false,true)){const message=ast.message?resolveCodeText(ast.message,(s,scad)=>{const q=evaluateExpression(s.text,lookupValue);return q.boolean?String(q.value!==0):scad?formatSCADNumber(q.value):String(q.value);}):undefined;fail(message?t`Source assertion failed: ${message}`:t('Source assertion failed'),ast.at);}return resolve(ast.shapes[0],depth+1);}
  if(ast.name==='choose'){arity(1);const taken=number(ast.scalars[0],'scalar',-1e9,1e9,false,true)!==0?0:1,outer=loopPasses;loopPasses+=`?${taken}`;try{return resolve(ast.shapes[taken],depth+1);}finally{loopPasses=outer;}}
  if(ast.name==='forRange'||ast.name==='forValues'){
   let items:number[];
   if(ast.name==='forRange'){
    arity(3);const start=number(ast.scalars[0],'scalar',-1e6,1e6),end=number(ast.scalars[1],'scalar',-1e6,1e6),step=number(ast.scalars[2],'scalar',-1e6,1e6);
    if(step===0)fail(t('Loop step must be nonzero'),ast.at);const q=(end-start)/step,count=q<0?0:Math.floor(q+4*Number.EPSILON*Math.max(1,Math.abs(q)))+1;
    if(!Number.isSafeInteger(count)||count>256)throw new CadCodeError(t('Loop exceeds 256 values'),ast.at,source,'resource-limit');items=Array.from({length:count},(_,i)=>start+i*step);
   }else items=ast.scalars.map(expr=>number(expr,'scalar',-1e6,1e6));
   const shapes:CodeShape[]=[],outer=loopBindings,outerPath=loopPath,outerPasses=loopPasses;
   try{for(const [i,value] of items.entries()){loopPath=`${outerPath}[${i}:${value}]`;loopPasses=`${outerPasses}[${i}${ast.name==='forRange'?':'+items[0]:''}]`;loopBindings=new Map(outer);loopBindings.set(ast.variable!,{value,length:0,angle:0});shapes.push(resolve(ast.shapes[0],depth+1));}}
   finally{loopBindings=outer;loopPath=outerPath;loopPasses=outerPasses;}
   return shapes.length===0?{kind:'empty'}:shapes.length===1?shapes[0]:{kind:'union',shapes};
  }
  if(ast.name==='rib'){
   arity(1);const point=(p:Scalar[])=>p.map(v=>number(v,'mm',-100000,100000)) as Vec3,[first,...rest]=ast.path!,{direction,draft}=ast.ribOptions??{};
   if(!first||first.arc)return fail(t('The line of a rib starts with a point'),ast.at);
   if(!rest.length)return fail(t('A rib needs a line with at least two points.'),ast.at);
   const rib:RibDefinition={path:{start:point(first.points[0]),segments:rest.map(s=>s.arc?{kind:'arc' as const,via:point(s.points[0]),to:point(s.points[1])}:{kind:'line' as const,to:point(s.points[0])})},thickness:mm(0),direction:direction?direction.map(v=>number(v,'scalar',-1e6,1e6)) as Vec3:[0,0,-1],draft:draft?number(draft,'deg',0,MAX_RIB_DRAFT):0};
   if(!(Math.hypot(...rib.direction)>1e-9))return fail(t('The rib needs a direction to grow in.'),ast.at);
   const body=resolve(ast.shapes[0],depth+1);return body.kind==='empty'?body:{kind:'rib',shape:body,rib};
  }
  if(ast.name==='thread'){
   arity(3);const o=ast.helixOptions??{},steps=o.segments?number(o.segments,'scalar',16,1024,true):DEFAULT_HELIX_STEPS;
   try{
    const {thread,rings,cones}=threadParts({diameter:number(ast.scalars[0],'mm',.2,10000),pitch:number(ast.scalars[1],'mm',.05,1000),length:number(ast.scalars[2],'mm',.05,100000),internal:o.type?.word==='internal',left:o.hand?.word==='left',ends:o.ends?.word as ThreadEnds|undefined,clearance:o.clearance?number(o.clearance,'mm',0,100):0,angle:o.angle?number(o.angle,'deg',MIN_THREAD_ANGLE,MAX_THREAD_ANGLE):DEFAULT_THREAD_ANGLE,segments:steps}),body:CodeShape={kind:'thread',thread};
    if(rings.length)return {kind:'subtract',shapes:[body,...rings.map((points):CodeShape=>({kind:'rotate',vector:[0,0,180/steps],shape:{kind:'revolve',profile:{kind:'polygon',contours:[points]},angle:360,segments:steps}}))]};
    if(cones.length)return {kind:'union',shapes:[body,...cones.map(({z,...cone}):CodeShape=>({kind:'move',vector:[0,0,z],shape:{kind:'rotate',vector:[0,0,180/steps],shape:{kind:'frustum',...cone,segments:steps}}}))]};
    return body;
   }catch(error){if(error instanceof CadCodeError)throw error;return fail(error instanceof Error?error.message:String(error),ast.at);}
  }
  if(ast.name==='extrudeProfile'||ast.name==='revolve'||ast.name==='sweep'||ast.name==='coil'){
   const profile=resolveProfile(ast.profile!,ast.at);
   if(ast.name==='sweep'){
    const point=(p:Scalar[])=>p.map(v=>number(v,'mm',-100000,100000)) as Vec3,[first,...rest]=ast.path!,{twist,scale,segments:steps}=ast.sweepOptions??{};
    if(!first||first.arc)return fail(t('A sweep path starts with a point'),ast.at);
    const path:SweepPath={start:point(first.points[0]),segments:rest.map(s=>s.arc?{kind:'arc' as const,via:point(s.points[0]),to:point(s.points[1])}:{kind:'line' as const,to:point(s.points[0])})};
    const sweep:SweepDefinition={path,twist:twist?number(twist,'deg',-36000,36000):0,scale:scale?number(scale,'scalar',.01,100):1,segments:steps?number(steps,'scalar',16,2048,true):DEFAULT_SWEEP_STEPS};
    try{const layout=sweepLayout(sweep);if(layout.closing&&layout.cornered&&!turnsFreely(profile))throw new Error(t('A closed path with corners has to lie in one plane, unless the profile is round.'));}catch(error){return fail(error instanceof Error?error.message:String(error),ast.at);}
    return profile.kind==='empty'?{kind:'empty'}:{kind:'sweep',profile,sweep};
   }
   if(ast.name==='coil'){
    arity(3);const o=ast.helixOptions??{},radius=mm(0);
    const coil:CoilDefinition={radius,endRadius:o.endRadius?number(o.endRadius,'mm',.01,100000):radius,pitch:number(ast.scalars[1],'mm',0,100000),turns:number(ast.scalars[2],'scalar',.01,MAX_HELIX_TURNS),left:o.hand?.word==='left',segments:o.segments?number(o.segments,'scalar',16,1024,true):DEFAULT_HELIX_STEPS};
    return profile.kind==='empty'?{kind:'empty'}:{kind:'coil',profile,coil};
   }
   if(ast.name==='revolve'){arity(0,2);const angle=ast.scalars[0]?number(ast.scalars[0],'deg',-360,360):360,count=segments(1,3);return profile.kind==='empty'?{kind:'empty'}:{kind:'revolve',profile,angle,segments:count};}
   arity(1,5);const height=mm(0),twist=ast.scalars[1]?number(ast.scalars[1],'deg',-360000,360000):0,steps=ast.scalars[2]?number(ast.scalars[2],'scalar',1,4096,true):1,scaleTop:[number,number]=[ast.scalars[3]?number(ast.scalars[3],'scalar',0,10000):1,ast.scalars[4]?number(ast.scalars[4],'scalar',0,10000):ast.scalars[3]?number(ast.scalars[3],'scalar',0,10000):1];
   return profile.kind==='empty'?{kind:'empty'}:{kind:'profile-extrude',height,profile,twist,steps,scaleTop};
  }
  if(ast.name==='affine'){const matrix=ast.scalars.map((v,i)=>number(v,i%4===3?'mm':'scalar',-100000,100000));return {kind:'affine',matrix,shape:resolve(ast.shapes[0],depth+1)};}
  if(ast.name==='loft'||ast.name==='smoothLoft'){try{const sections=ast.sections!.map(r=>r.map(p=>p.map(v=>number(v,'mm',-100000,100000)) as Vec3));return {kind:'polyhedron',...(ast.name==='loft'?loftPolyhedron(sections,program.version===2,ast.pairing):smoothLoftPolyhedron(sections,ast.pairing))};}catch(error){if(error instanceof CadCodeError)throw error;const message=error instanceof Error?error.message:String(error);if(message===t('Loft exceeds the section or vertex budget')||message===t('Estimated mesh budget exceeds 200000 faces'))limited(message,ast.at);return fail(message,ast.at);}}
  if(ast.name==='polyhedron'){const points=ast.points!.map(row=>row.map(v=>number(v,'mm',-100000,100000)) as Vec3),faces=ast.faces!.map(row=>row.map(v=>number(v,'scalar',0,points.length-1,true)));if(points.length<4||faces.length<4||faces.some(face=>face.length<3||new Set(face).size!==face.length))fail(t('Polyhedron needs four points and valid indexed faces'),ast.at);return {kind:'polyhedron',points,faces};}
  if(ast.name==='extrude'){arity(1);let points=ast.points!.map(p=>p.map(v=>number(v,'mm',-100000,100000)) as [number,number]);if(points.length>3&&points[0].every((v,i)=>v===points.at(-1)![i]))points=points.slice(0,-1);if(points.length<3)fail(t('Extrusion profile needs at least three points'),ast.at);const area=points.reduce((a,p,i)=>a+p[0]*points[(i+1)%points.length][1]-points[(i+1)%points.length][0]*p[1],0);if(Math.abs(area)<1e-8)fail(t('Extrusion profile has zero area'),ast.at);const cross=(a:number[],b:number[],c:number[])=> (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];if(Math.hypot(a[0]-b[0],a[1]-b[1])<1e-9)fail(t('Extrusion profile contains a zero-length edge'),ast.at);for(let j=i+2;j<points.length;j++){if(i===0&&j===points.length-1)continue;const c=points[j],d=points[(j+1)%points.length];const overlap=[0,1].every(k=>Math.max(Math.min(a[k],b[k]),Math.min(c[k],d[k]))<=Math.min(Math.max(a[k],b[k]),Math.max(c[k],d[k]))+1e-9);if(overlap&&cross(a,b,c)*cross(a,b,d)<=1e-10&&cross(c,d,a)*cross(c,d,b)<=1e-10)fail(t('Extrusion profile intersects itself'),ast.at);}}if(area<0)points.reverse();return {kind:'extrude',height:mm(0),points};}
  if(ast.name==='box'){arity(3);const size=ast.scalars.map(v=>number(v,'mm',0,100000)) as Vec3;return size.includes(0)?{kind:'empty'}:{kind:'box',size};}
  if(ast.name==='cylinder'){arity(2,3);const radius=number(ast.scalars[0],'mm',0,100000),height=number(ast.scalars[1],'mm',0,100000),count=segments(2,3,4096);return radius===0||height===0?{kind:'empty'}:{kind:'cylinder',radius,height,segments:count};}
  if(ast.name==='frustum'){arity(3,4);const bottom=number(ast.scalars[0],'mm',0,100000),top=number(ast.scalars[1],'mm',0,100000);const height=number(ast.scalars[2],'mm',0,100000),count=segments(3,3,4096);return !Math.max(bottom,top)||!height?{kind:'empty'}:{kind:'frustum',bottom,top,height,segments:count};}
  if(ast.name==='ellipticFrustum'){arity(5,9);const start=[number(ast.scalars[0],'mm',0,100000),number(ast.scalars[1],'mm',0,100000)],end=[number(ast.scalars[2],'mm',0,100000),number(ast.scalars[3],'mm',0,100000)],height=number(ast.scalars[4],'mm',0,100000),count=segments(5,4,4096);if([start,end].some(r=>r.some(v=>v===0)&&r.some(v=>v!==0)))fail(t('Elliptical taper ends need two positive radii or a point'),ast.at);const first=ast.scalars[6]?number(ast.scalars[6],'deg',-360000,360000):0,last=ast.scalars[7]?number(ast.scalars[7],'deg',-360000,360000):360,angular=ast.scalars[8]?number(ast.scalars[8],'scalar',1,4096,true):undefined;try{return !height||!Math.max(...start,...end)?{kind:'empty'}:{kind:'polyhedron',...ellipticFrustumMesh(start,end,height,count,first,last,angular)};}catch(error){return fail(error instanceof Error?error.message:String(error),ast.at);}}
  if(ast.name==='ellipsoid'){arity(3,4);const radius=[0,1,2].map(i=>number(ast.scalars[i],'mm',0,100000)) as Vec3,count=segments(3);if(radius.some(r=>!r))return {kind:'empty'};if(count*(4*Math.ceil(count/4)-2)>CODE_LIMITS.estimatedFaces)limited(t('Estimated mesh budget exceeds 200000 faces'),ast.at);return {kind:'polyhedron',...ellipsoidMesh(radius,count)};}
  if(ast.name==='torus'){
   arity(2,7);const major=mm(0),minor=mm(1),inner=segments(2,3),outer=segments(3,3),rotation=ast.scalars[4]?number(ast.scalars[4],'deg',-360000,360000):0,sweep=ast.scalars[5]?number(ast.scalars[5],'deg',0,360):360,start=ast.scalars[6]?number(ast.scalars[6],'deg',-360000,360000):0;
   if(minor>=major)fail(t('Torus tube radius must be smaller than its major radius'),ast.at);
   const profile:CodeProfile={kind:'move',vector:[major,0],profile:{kind:'rotate',angle:rotation,profile:{kind:'circle',radius:minor,segments:inner}}};
   const shape:CodeShape={kind:'revolve',profile,angle:sweep,segments:outer};return {kind:'rotate',vector:[0,0,start],shape};
  }
  if(ast.name==='roundedCylinder'){
   arity(3,4);const radius=mm(0),height=mm(1),round=number(ast.scalars[2],'mm',0,100000),count=segments(3),quarters=Math.floor(count/4);
   if(round>=radius||round>=height/2)fail(t('Cylinder rounding must be smaller than its radius and half its height'),ast.at);
   if(!round)return {kind:'rotate',vector:[0,0,90],shape:{kind:'cylinder',radius,height,segments:count}};
   const points:[number,number][]=[[0,-height/2]];
   for(let i=1;i<=quarters;i++){const angle=-Math.PI/2+i*Math.PI/(2*quarters);points.push([radius*Math.cos(angle),-height/2+round+round*Math.sin(angle)]);}
   for(let i=0;i<quarters;i++){const angle=i*Math.PI/(2*quarters);points.push([radius*Math.cos(angle),height/2-round+round*Math.sin(angle)]);}
   points.push([0,height/2]);return {kind:'rotate',vector:[0,0,90],shape:{kind:'revolve',profile:{kind:'polygon',contours:[points]},angle:360,segments:count}};
  }
  if(ast.name==='sphere'){arity(1,2);const radius=number(ast.scalars[0],'mm',0,100000),count=segments(1);return radius===0?{kind:'empty'}:{kind:'sphere',radius,segments:count};}
  if(['fillet','chamfer','shell'].includes(ast.name)){arity(1,ast.name==='fillet'?2:1);const size=mm(0),endSize=ast.scalars.length===2?mm(1):undefined,edgeIndices=ast.edgeIndexScalars?.length?ast.edgeIndexScalars.map(s=>number(s,'scalar',0,4096,true)):undefined,child=resolve(ast.shapes[0],depth+1);return child.kind==='empty'?{kind:'empty'}:{kind:ast.name as 'fillet'|'chamfer'|'shell',size,...(endSize!==undefined?{endSize}:{}),...(ast.face?{face:ast.face}:{}),...(edgeIndices?{edgeIndices}:{}),shape:child};}
  if(['union','subtract','intersect','hull','minkowski'].includes(ast.name)){if(ast.shapes.length<(ast.name==='hull'?1:2))fail(t('Boolean operations need at least two shapes'),ast.at);return {kind:ast.name as 'union'|'subtract'|'intersect'|'hull'|'minkowski',shapes:ast.shapes.map(child=>resolve(child,depth+1))};}
  if(['mirror','axisRotate','resize'].includes(ast.name)){const vector=ast.vector!.map(v=>number(v,ast.name==='resize'?'mm':'scalar',ast.name==='resize'?0:-100000,100000)) as Vec3;if(ast.name!=='resize'&&Math.hypot(...vector)<1e-12)fail(t('Transform axis must be nonzero'),ast.at);const child=resolve(ast.shapes[0],depth+1);if(ast.name==='resize'&&ast.scalars.length){const auto=ast.scalars.map(v=>!!number(v,'scalar',0,1,false,true)) as [boolean,boolean,boolean];return {kind:'resize',vector,auto,shape:child};}return ast.name==='axisRotate'?{kind:'axisRotate',vector,angle:number(ast.scalars[0],'deg',-360000,360000),shape:child}:{kind:ast.name as 'mirror'|'resize',vector,shape:child};}
  if(ast.name==='polarRepeat'){
   arity(1,2);const count=number(ast.scalars[0],'scalar',1,CODE_LIMITS.repeat,true),axis=ast.vector!.map(v=>number(v,'scalar',-100000,100000)) as Vec3;
   if(Math.hypot(...axis)<1e-12)fail(t('Transform axis must be nonzero'),ast.at);
   const sweep=ast.scalars[1]?number(ast.scalars[1],'deg',-360,360):360;
   if(count>1&&Math.abs(sweep)<1e-9)fail(t('Polar repeat sweep must be nonzero'),ast.at);
   const child=resolve(ast.shapes[0],depth+1);
   if(child.kind==='empty'||count===1)return child;
   const step=sweep/(Math.abs(sweep)===360?count:count-1);
   return {kind:'union',shapes:Array.from({length:count},(_,i)=>i===0?child:{kind:'axisRotate',vector:axis,angle:i*step,shape:child})};
  }
  const unit=ast.name==='scale'?'scalar':ast.name==='rotate'?'deg':'mm';const vec=ast.vector!.map(v=>number(v,unit,ast.name==='scale'?-1000:ast.name==='rotate'?-360000:-1e6,ast.name==='scale'?1000:ast.name==='rotate'?360000:1e6)) as Vec3;
  const child=resolve(ast.shapes[0],depth+1);if(ast.name==='scale'&&vec.includes(0))return {kind:'empty'};if(ast.name==='repeat')return {kind:'repeat',count:number(ast.scalars[0],'scalar',1,CODE_LIMITS.repeat,true),step:vec,shape:child};
  return {kind:ast.name as 'move'|'rotate'|'scale',vector:vec,shape:child};
 }
 // Check the declaration graph without evaluating out-of-scope loop variables
 // or inactive numerical domains. Numeric values resolve in the consuming scope.
 const checkedDefinitions=new Set<string>(),checkingDefinitions=new Set<string>(),checkedProfiles=new Set<string>(),checkingProfiles=new Set<string>();
 function checkProfileReferences(ast:ProfileAst,depth=0):void{if(depth>32)limited(t('Dependency depth exceeds 32'),ast.at);if(ast.ref!==undefined){if(checkedProfiles.has(ast.ref))return;if(checkingProfiles.has(ast.ref))fail(t`Profile dependency cycle at “${ast.ref}”`,ast.at);const def=profileDefinitions.get(ast.ref);if(!def){if(definitions.has(ast.ref))fail(t`“${ast.ref}” is a 3D shape, not a 2D profile`,ast.at);fail(t`Unknown profile “${ast.ref}”`,ast.at);}checkingProfiles.add(ast.ref);checkProfileReferences(def!,depth+1);checkingProfiles.delete(ast.ref);checkedProfiles.add(ast.ref);}else if(ast.name==='choose2d'){let condition:number;try{condition=number(ast.scalars[0],'scalar',-1e9,1e9,false,true);}catch(error){if(error instanceof CadCodeError&&error.code==='resource-limit')throw error;return;}checkProfileReferences(ast.profiles[condition!==0?0:1],depth);}else if(ast.name!=='forRange2d'&&ast.name!=='forValues2d')ast.profiles.forEach(child=>checkProfileReferences(child,depth));}
 function checkReferences(ast:ShapeAst,depth=0):void{if(depth>32)limited(t('Dependency depth exceeds 32'),ast.at);if(ast.kind==='reference'){if(checkedDefinitions.has(ast.name))return;if(checkingDefinitions.has(ast.name))fail(t`Shape dependency cycle at “${ast.name}”`,ast.at);const definition=definitions.get(ast.name);if(!definition){if(profileDefinitions.has(ast.name))fail(t`“${ast.name}” is a 2D profile; pass it to extrudeProfile, revolve, sweep or coil`,ast.at);fail(t`Unknown shape “${ast.name}”`,ast.at);}checkingDefinitions.add(ast.name);checkReferences(definition!,depth+1);checkingDefinitions.delete(ast.name);checkedDefinitions.add(ast.name);}else if(ast.name==='choose'){let condition:number;try{condition=number(ast.scalars[0],'scalar',-1e9,1e9,false,true);}catch(error){if(error instanceof CadCodeError&&error.code==='resource-limit')throw error;return;}checkReferences(ast.shapes[condition!==0?0:1],depth);}else if(ast.name!=='forRange'&&ast.name!=='forValues'){if(ast.profile)checkProfileReferences(ast.profile,depth);ast.shapes.forEach(child=>checkReferences(child,depth));}}
 for(const [id,ast] of profileDefinitions)checkProfileReferences({name:'$ref',ref:id,at:ast.at,scalars:[],profiles:[]});
 for(const [id,ast] of definitions)checkReferences({kind:'reference',name:id,at:ast.at});
 let result=resolve(output!);let expandedNodes=0,estimatedFaces=0;
 function budget(s:CodeShape,multiplier=1,depth=0){if(depth>32)limited(t('Expanded dependency depth exceeds 32'));expandedNodes+=multiplier;if(expandedNodes>CODE_LIMITS.expandedNodes)limited(t`Expanded shape budget exceeds ${CODE_LIMITS.expandedNodes} nodes`);if(s.kind==='empty')return;if(s.kind==='box')estimatedFaces+=12*multiplier;else if((s.kind==='cylinder'||s.kind==='frustum'))estimatedFaces+=4*s.segments*multiplier;else if(s.kind==='sphere')estimatedFaces+=.5*(Math.ceil(s.segments/4)*4)**2*multiplier;else if(s.kind==='polyhedron')estimatedFaces+=s.faces.reduce((sum,face)=>sum+face.length-2,0)*multiplier;else if(s.kind==='extrude')estimatedFaces+=4*s.points.length*multiplier;else if(s.kind==='thread')estimatedFaces+=8*s.thread.segments*((s.thread.to-s.thread.from)/s.thread.pitch+4)*multiplier;else if(s.kind==='profile-extrude'||s.kind==='revolve'||s.kind==='sweep'||s.kind==='coil'){const size=profileSize(s.profile);expandedNodes+=size.nodes*multiplier;if(expandedNodes>CODE_LIMITS.expandedNodes)limited(t`Expanded shape budget exceeds ${CODE_LIMITS.expandedNodes} nodes`);estimatedFaces+=2*size.vertices*(s.kind==='coil'?Math.ceil(s.coil.segments*s.coil.turns)+2:s.kind==='sweep'?sweepLayout(s.sweep).stations.length+1:s.kind==='revolve'?s.segments+1:s.steps+1)*multiplier;}else if('shapes' in s)s.shapes.forEach(child=>budget(child,multiplier,depth+1));else budget(s.shape,multiplier*(s.kind==='repeat'?s.count:1),depth+1);if(estimatedFaces>CODE_LIMITS.estimatedFaces)limited(t('Estimated mesh budget exceeds 200000 faces'));}
 try{budget(result);}catch(error){if(!(error instanceof CadCodeError)||error.code!=='resource-limit'||!error.detail.includes(String(CODE_LIMITS.expandedNodes)))throw error;
  const normalize=(s:CodeShape):CodeShape=>{if('shapes'in s){let children=s.shapes.map(normalize);if(s.kind==='intersect'&&children.some(c=>c.kind==='empty')||s.kind==='subtract'&&children[0]?.kind==='empty'||s.kind==='minkowski'&&children.some(c=>c.kind==='empty'))return {kind:'empty'};children=children.filter(c=>c.kind!=='empty');if(s.kind==='union')children=children.flatMap(c=>c.kind==='union'?c.shapes:[c]);return !children.length?{kind:'empty'}:children.length===1&&s.kind!=='hull'?children[0]:{...s,shapes:children};}if('profile'in s)return {...s,profile:normalizeCodeProfile(s.profile)};if('shape'in s){const child=normalize(s.shape);if(child.kind==='empty')return child;if((s.kind==='move'||s.kind==='rotate'||s.kind==='scale')&&s.vector.every(v=>v===(s.kind==='scale'?1:0)))return child;return {...s,shape:child};}return s;};result=normalize(result);expandedNodes=estimatedFaces=0;budget(result);
 }const usesPath=tokens.some(token=>token.text==='path2d'),usesTeardrop2d=tokens.some(token=>token.text==='teardrop2d'),usesShapes2d=tokens.some(token=>token.text==='slot2d'||token.text==='roundedRectangle2d'||token.text==='regularPolygon2d'),usesPatterns=tokens.some(token=>token.text==='polarRepeat'||token.text==='polarRepeat2d'||token.text==='repeat2d'||token.text==='mirror2d'),usesProfileLet=profileDefinitions.size>0;const compiled:CompiledCode={shape:result,parameters,values:Object.fromEntries(Object.keys(parameters).map(key=>[key,values![key]])),expandedNodes,estimatedFaces,usesLoft,usesSmoothLoft,usesLoftPairing,usesExactPostOp,usesSweep,usesPath,usesHelix,usesThreadAngle,usesProfileLet,usesTeardrop2d,usesShapes2d,usesPatterns,usesRib,fits:{...fits}};
 sourceMaps.set(compiled,{calls,declarations,end:call=>callEnds.get(call)??call.at,shape:shape=>shapeSources.get(shape),profile:name=>profileDefinitions.get(name),profiles:[...profileDefinitions.values()]});return compiled;
}
export const defaultCodeProgram=():CodeProgram=>({version:1,language:'brickwright-cad-script',parameters:{},source:`// A dimensioned plate with three bores. Coordinates are millimetres.\nparam width: mm = 60;\nparam depth: mm = 30;\nparam thickness: mm = 5;\nparam bore: mm = 3;\nlet plate = move([0, 0, thickness / 2], box(width, depth, thickness));\nlet holes = move([-20, 0, thickness / 2], repeat(3, [20, 0, 0], cylinder(bore, thickness * 2)));\nreturn subtract(plate, holes);\n`});
