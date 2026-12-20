// SPDX-License-Identifier: BSD-3-Clause
// Original bounded interpreter for a subset of kernelCAD `.kcad` model scripts
// (https://github.com/w1ne/kernelCAD-web, MIT; catalog models declare their own
// content licence). Acorn parses JavaScript; no submitted code is executed.
// TypeScript annotations must be stripped first (see scripts/convert-kcad.mjs).
// Output is an evaluated snapshot: one CAD Script program per assembly part.
import {THREADS} from './fastener-tables.js';
import {compactCadScript} from './kcad-compact.js';
import * as outline from './kcad-outline.js';
import {assertLicenceForImport} from './content-licence.js';
import type {LicenceTerms} from './content-licence.js';
import {parse} from 'acorn';
import {CAD_SCRIPT_REVISION,CadCodeError,CODE_LIMITS,compileCode} from './code.js';
import type {CodeProgram} from './code.js';
import {t} from './i18n.js';
import {shapeBoundsBySide} from './kcad-bounds.js';
import {closestLoftOrders,twistedLoftQuad} from './code-loft.js';
import {KCAD_FEATURE,KCAD_SIDES,kcadFeatureName,inKcadLineage,labelsIn} from './kcad-features.js';
import {boxLabels,cutoutLabels,faceDirections,holeLabels,holeTools} from './kcad-placed.js';
import type {HoleSpec,KcadBirth} from './kcad-placed.js';
import {cubicCurve,curvePoints,nurbsCurve,splineCurve} from './kcad-curves.js';
import type {Curve} from './kcad-curves.js';
import {KCAD_QUERY_KINDS,KcadQuery,kindQuery,queryText} from './kcad-query.js';
import type {KcadQueryTree} from './kcad-query.js';
import type {KcadAlias,KcadEdgeQuery,KcadFaceQuery,KcadFeature,KcadFeaturePart,KcadLabels} from './kcad-features.js';
import {compatibleSections,computeOrigin,sectionCentre} from './kcad-compatible-sections.js';
import {rotationAxisAngle,solveKernelCADAssembly} from './kcad-assembly.js';
import type {KcadAssemblyMateData,KcadAssemblyPartData,KcadConnectorFrame,KcadMateKind,KernelCADJoint} from './kcad-assembly.js';
import type {Vec3} from './document.js';
export type {KernelCADJoint};

type Ast={type:string;start:number;[key:string]:any};
type RecordValue={[key:string]:Value};
type Value=undefined|null|number|boolean|string|Value[]|RecordValue|Shape|Sketch|PathBuilder|Assembly|PartRef|ConnectorRef|Procedure|Api|Pattern|MapValue|UncertainBound|KcadQuery|Selection;
class Pattern {constructor(readonly regex:RegExp){}}
class MapValue {readonly map=new Map<string|number,Value>();}
/** `op` keeps the operands of a top-level union or subtraction so chained calls stay one flat call
 * (both are associative that way) instead of nesting past CAD Script's depth limit. `frame` is the
 * axis-aligned box of an untransformed or translated box/cylinder, the frame of its named faces. */
type ShapeOp={kind:'union'|'subtract';items:string[]};
type Frame={min:number[];max:number[]};
class Shape {constructor(readonly source:string,readonly color?:string,readonly op?:ShapeOp,readonly frame?:Frame){}}
/** `circle` marks a sketch that is one exact circle (path().circle without a segment count). */
class Sketch {constructor(readonly contours:number[][][],readonly circle?:{cx:number;cy:number;r:number},
 /** A CAD Script profile expression for what is not a list of outlines (2D booleans, offsets, text). */
 readonly expression?:string,
 /** Outline segments the script named: the name and the segment's two ends. */
 readonly labels:readonly {name:string;from:number[];to:number[]}[]=[],
 /** A ring: a circle about the origin less a smaller one. */
 readonly ring?:{outer:number;inner:number}){}}
/** Edges chosen on a shape beforehand (selectEdges): they hold for that shape only. */
class Selection {constructor(readonly shape:Shape,readonly edges:KcadEdgeQuery){}}
/** Mutable, as the source format's builder is: each call appends and returns the builder. A
 * further moveTo starts another contour (an inner loop of the same profile). */
class PathBuilder {readonly contours:number[][][]=[];/** Per contour, the points at which a drawn line or curve starts. */readonly starts:number[][]=[];/** Direction at the pen, for tangentArc. */tangent?:number[];/** Named segments. */readonly labels:{name:string;from:number[];to:number[]}[]=[];}
interface AssemblyPartEntry extends KcadAssemblyPartData {rawShape:Shape;shape:Shape;connectors:Map<string,KcadConnectorFrame>}
class ConnectorRef {constructor(readonly assembly:Assembly,readonly partName:string,readonly connector:string,readonly worldOrigin:Vec3,readonly axis:Vec3){}}
class PartRef {constructor(readonly assembly:Assembly,readonly entry:AssemblyPartEntry){}}
class Assembly {
 readonly parts:AssemblyPartEntry[]=[];
 readonly mates:KcadAssemblyMateData[]=[];
 readonly connections:{name:string;partA:string;partB:string;anchor:Vec3;axis:Vec3}[]=[];
 constructor(readonly name:string){}
}
class Procedure {constructor(readonly node:Ast,readonly scope:Scope){}}
class Api {constructor(readonly path:string,readonly receiver?:Value){}}
/** A bounding-box side that cannot be guaranteed, known only to lie in [lower, upper]. Math.min/max
 * resolve it when another operand is certainly beyond it; any other numeric use is refused. */
class UncertainBound {constructor(readonly lower:number,readonly upper:number){}}
class Returned {constructor(readonly value:Value){}}
class Scope {readonly values=new Map<string,Value>();readonly constants=new Set<string>();constructor(readonly parent?:Scope){} find(key:string):Scope|undefined{return this.values.has(key)?this:this.parent?.find(key);}}

export const KCAD_IMPORT_LIMITS=Object.freeze({sourceBytes:65536,expandedBytes:2*1024*1024,steps:400000,loopIterations:1024,arrayItems:4096,callDepth:64,astNodes:40000,arcSegments:16,defaultSegments:48});
export interface KernelCADUse {
 /** Accept fillet, chamfer and shell: parts with them are returned in `featureParts` and need the exact kernel (kcad-features.ts). */
 features?:boolean;
 /** The user wrote this script: with no licence in meta() it is theirs, not under kernelCAD's CC-BY-4.0 default. */
 ownWork?:boolean;
 /** The user confirmed non-commercial use (needed for -NC licences). */
 nonCommercial?:boolean;
}
export interface KernelCADPart {name:string;color?:string;program:CodeProgram}
/** `license` is empty for the user's own script without one. */
export interface KernelCADImport {name?:string;title?:string;license:string;terms?:LicenceTerms;author?:string;sourceUrl?:string;description?:string;parts:KernelCADPart[];skippedParts:{name:string;reason:string}[];warnings:string[];parameters:Record<string,number|string|boolean>;
 /** Solved assembly joints mapped from kernelCAD `connect` and `mate` declarations (P9). */
 joints?:readonly KernelCADJoint[];
 /** With `use.features`, when the script uses a fillet, chamfer or shell: every part in order, the ones with
  * a feature only here (an expression that names entries of `features`), the others also in `parts`. */
 features?:readonly KcadFeature[];featureParts?:readonly KcadFeaturePart[];labels?:KcadLabels}

const fmt=(n:number)=>{const v=Math.abs(n)<1e-12?0:Number(n.toFixed(6));return String(Object.is(v,-0)?0:v);};
const vec=(v:readonly number[])=>`[${v.map(fmt).join(', ')}]`;
/** Every digit of a number (shortest round trip), for loft sections where rounding to fmt's 1e-6
 * would decide a tie of the closest pairing differently from the source's own numbers. */
const exact=(n:number)=>String(Object.is(n,-0)?0:n);

/** The plain expression when it fits the language's limits, else the same construction with repeated solids
 * named (kcad-compact.ts). Scripts that always fitted keep their exact spelling. */
export function programSource(expression:string):string{
 const plain=`return ${expression};`;
 try{compileCode({version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',parameters:{},source:plain});return plain;}
 catch(error){if(!(error instanceof CadCodeError)||error.code!=='resource-limit')throw error;return compactCadScript(expression);}
}
/** One CAD Script program of an expression, in the lowest language revision that means the same. */
export function kcadProgram(expression:string):CodeProgram{
 const program:CodeProgram={version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',parameters:{},source:programSource(expression)};
 if(!compileCode(program).usesLoft)program.version=1;
 return program;
}
export function importKernelCAD(source:string,overrides:Record<string,number|string|boolean>={},use:KernelCADUse={}):KernelCADImport{
 if(typeof source!=='string')throw new CadCodeError(t('Expected source text'),0,'');
 let steps=0,depth=0,location=0,ended:Value;const warnings=new Set<string>(),features:KcadFeature[]=[],births:KcadBirth[]=[],aliases:KcadAlias[]=[],ids:string[]=[],ordinals:Record<string,number>={hole:0,holes:0,cutout:0};
 const fail:(message:string,node?:Ast,code?:string)=>never=(message,node,code='invalid-source')=>{throw new CadCodeError(message,node?.start??location,source,code);};
 const unsupported:(feature:string,node?:Ast)=>never=(feature,node)=>fail(t`Unsupported kernelCAD feature “${feature}”`,node,'unsupported-feature');
 const tick=(node:Ast)=>{location=node.start;if(++steps>KCAD_IMPORT_LIMITS.steps)fail(t('kernelCAD evaluation budget exceeded'),node,'resource-limit');};
 if(new TextEncoder().encode(source).length>KCAD_IMPORT_LIMITS.sourceBytes)fail(t('kernelCAD source exceeds 64 KiB'));
 // `export default <model>` is how module scripts return theirs; the replacement keeps every position.
 const body=source.replace(/^export default /m,'return         ');
 let tree:Ast;try{tree=parse(body,{ecmaVersion:2022,sourceType:'script',allowReturnOutsideFunction:true,allowAwaitOutsideFunction:true}) as Ast;}catch(error){if(error instanceof RangeError)fail(t('kernelCAD syntax nesting limit exceeded'),undefined,'resource-limit');return fail(t('Invalid JavaScript syntax; strip TypeScript annotations first'),{type:'error',start:(error as {pos?:number}).pos??0});}
 {const pending=[tree];let nodes=0;while(pending.length){const node=pending.pop()!;if(++nodes>KCAD_IMPORT_LIMITS.astNodes)fail(t('kernelCAD syntax tree limit exceeded'),node,'resource-limit');for(const value of Object.values(node))for(const child of Array.isArray(value)?value:[value])if(child&&typeof child==='object'&&typeof child.type==='string')pending.push(child);}}
 const safe=(key:string)=>{if(['__proto__','prototype','constructor'].includes(key))unsupported(key);return key;};
 const record=():RecordValue=>Object.create(null);
 const plain=(v:Value):v is RecordValue=>typeof v==='object'&&v!==null&&Object.getPrototypeOf(v)===null;
 const number=(v:Value):number=>{if(v instanceof UncertainBound)unsupported('shape.boundingBox side of a cut, intersected or partially revolved solid whose extreme is not certain');if(typeof v==='string'&&v.trim()!==''&&Number.isFinite(Number(v)))return Number(v);if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>1e9)fail(t('Expected a finite kernelCAD number'));return v;};
 // Infinity is a JavaScript sentinel (e.g. a running minimum); it may flow through Math and comparisons, never into geometry.
 const extended=(v:Value):number=>typeof v==="number"&&(v===Infinity||v===-Infinity)?v:number(v);
 // Script arithmetic (e.g. seeded pseudo-random generators) may pass 1e9 in intermediates; geometry may not.
 const integerSafe=(v:Value):number=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER?v:number(v);
 /** Plain data (JSON) as the interpreter keeps it. */
 const values=(v:unknown):Value=>Array.isArray(v)?v.map(values):v!==null&&typeof v==='object'?Object.assign(record(),Object.fromEntries(Object.entries(v).filter(([key,item])=>safe(key)&&item!==undefined).map(([key,item])=>[key,values(item)]))):v as Value;
 const list=(v:Value):Value[]=>{if(!Array.isArray(v)||v.length>KCAD_IMPORT_LIMITS.arrayItems)fail(t('Expected a bounded kernelCAD array'));return v;};
 const vector=(v:Value,size=3):number[]=>{const a=list(v);if(a.length!==size)fail(t`Expected a kernelCAD vector with ${size} components`);return a.map(number);};
 const array=(v:Value[]):Value[]=>{if(v.length>KCAD_IMPORT_LIMITS.arrayItems)fail(t('kernelCAD array limit exceeded'),undefined,'resource-limit');return v;};
 const shape=(text:string,color?:string,op?:ShapeOp,frame?:Frame)=>{if(text.length>KCAD_IMPORT_LIMITS.expandedBytes)fail(t('kernelCAD expanded source limit exceeded'),undefined,'resource-limit');return new Shape(text,color,op,frame);};
 const asShape=(v:Value):Shape=>{if(!(v instanceof Shape))fail(t('Expected kernelCAD solid geometry'));return v;};
 const optionsOf=(v:Value,allowed:string[],what:string):RecordValue=>{if(v===undefined)return record();if(!plain(v))return unsupported(`${what} options`);for(const key of Object.keys(v))if(!allowed.includes(key))unsupported(`${what} option ${key}`);return v;};
 const segments=(v:Value)=>{if(v===undefined)return KCAD_IMPORT_LIMITS.defaultSegments;const n=Math.round(number(v));if(n<3||n>512)fail(t('kernelCAD segment count must be from 3 to 512'));return n;};

 let meta:RecordValue|undefined;const parameters:Record<string,number|string|boolean>=Object.create(null);
 const root=new Scope();for(const name of ['Math','Object','Number','String','Array','meta','param','params','presets','assembly','sheetMetal','box','cylinder','sphere','torus','path','helix','extrudePolygon','extrudeRect','extrudeCircle','extrudeRoundedRect','filletPolygon','prismSide','prismSideY','prismFront','prismPlan','union','rib','sketch','spurGear','Promise','dfmSpec','setCameraTarget','setCameraDistance','setRenderEnvironment','animationView','selectEdges','JSON','spring'])root.values.set(name,new Api(name));root.values.set('undefined',undefined);root.values.set('q',new Api('q'));root.values.set('kc',new Api('kc'));root.values.set('Infinity',Infinity);

 function lookup(scope:Scope,key:string):Value{safe(key);const found=scope.find(key);if(!found)fail(t`Unknown kernelCAD name “${key}”`);return found.values.get(key);}
 function member(value:Value,key:string,node?:Ast):Value{safe(key);
  if(value instanceof Api){if(value.path==='Math'&&key in {PI:1,E:1,SQRT2:1,SQRT1_2:1})return Math[key as 'PI'];if(value.path==='kc'&&key==='q')return new Api('q');if(value.receiver===undefined)return new Api(`${value.path}.${key}`);}
  if((typeof value==='number'||typeof value==='string'||typeof value==='boolean')&&key==='value')return value; // param refs evaluate to their value
  if(typeof value==='string'){if(key==='length')return value.length;if(/^\d+$/.test(key))return value[Number(key)];if(['startsWith','endsWith','includes','toUpperCase','toLowerCase','slice','padStart','split','replace','replaceAll','trim'].includes(key))return new Api(`string.${key}`,value);}
  if(typeof value==='number'&&['toFixed','add','subtract','multiply','divide','negate','min','max','abs','clamp'].includes(key))return new Api(`number.${key}`,value); // add…negate: the source format's ParamRef arithmetic
  if(value instanceof Pattern&&key==='test')return new Api('pattern.test',value);
  if(value instanceof MapValue){if(key==='size')return value.map.size;if(['get','set','has','keys','values','entries','forEach'].includes(key))return new Api(`map.${key}`,value);}
  if(Array.isArray(value)){if(key==='length')return value.length;if(['push','concat','map','forEach','slice','filter','reduce','some','every','find','findIndex','includes','indexOf','splice','join','flatMap','flat','reverse','fill','at','entries','unshift','sort'].includes(key))return new Api(`array.${key}`,value);if(/^\d+$/.test(key))return value[Number(key)];}
  if(value instanceof KcadQuery){
   if(key==='_kind')return 'kc.query';if(key==='target')return value.target;if(key==='lenient')return value.lenient||undefined;if(key==='ast')return values(value.ast);
   if(['and','or','minus','asLenient','nth','toString','toJSON'].includes(key))return new Api(`Query.${key}`,value);return unsupported(`query ${key}`,node);}
  // A shape's id names what made it, for q.createdBy and q.derivedFrom.
  if(value instanceof Shape&&key==='id'){let i=ids.indexOf(value.source);if(i<0)i=ids.push(value.source)-1;return `shape-${i+1}`;}
  if(value instanceof PartRef){if(key==='name')return value.entry.name;return new Api(`PartRef.${key}`,value);}
  if(value instanceof ConnectorRef){if(key==='partName')return value.partName;if(key==='connector')return value.connector;if(key==='origin')return [...value.worldOrigin];if(key==='axis')return [...value.axis];return unsupported(`connector property ${key}`,node);}
  // Explicit names: a minified build renames the classes, so constructor.name cannot be the dispatch key.
  const kind=value instanceof Shape?'Shape':value instanceof Sketch?'Sketch':value instanceof PathBuilder?'PathBuilder':value instanceof Assembly?'Assembly':undefined;if(kind)return new Api(`${kind}.${key}`,value);
  if(plain(value))return value[key];
  if(value===undefined||value===null)return fail(t`Cannot read “${key}” of nothing`,node);
  return unsupported(`property ${key}`,node);}
 function keyOf(node:Ast,scope:Scope):string{const key=node.computed?evaluate(node.property,scope):node.property.name;if(typeof key!=='string'&&typeof key!=='number')unsupported('computed property',node);return safe(String(key));}
 function bind(pattern:Ast,value:Value,scope:Scope,constant=false){if(pattern.type==='Identifier'){safe(pattern.name);scope.values.set(pattern.name,value);if(constant)scope.constants.add(pattern.name);return;}if(pattern.type==='AssignmentPattern'){bind(pattern.left,value===undefined?evaluate(pattern.right,scope):value,scope,constant);return;}if(pattern.type==='ObjectPattern'){for(const p of pattern.properties){if(p.type!=='Property'||p.computed)unsupported('destructuring',p);bind(p.value,member(value,String(p.key.name??p.key.value)),scope,constant);}return;}if(pattern.type==='ArrayPattern'){const a=list(value);pattern.elements.forEach((p:Ast|null,i:number)=>{if(!p)return;if(p.type==='RestElement')bind(p.argument,a.slice(i),scope,constant);else bind(p,a[i],scope,constant);});return;}unsupported(pattern.type,pattern);}
 function set(node:Ast,value:Value,scope:Scope){if(node.type==='Identifier'){const target=scope.find(safe(node.name));if(!target)fail(t`Unknown kernelCAD name “${node.name}”`,node);if(target.constants.has(node.name))unsupported('const reassignment',node);target.values.set(node.name,value);return;}if(node.type==='MemberExpression'){const object=evaluate(node.object,scope),key=keyOf(node,scope);if(plain(object)){object[key]=value;return;}if(Array.isArray(object)&&/^\d+$/.test(key)&&Number(key)<KCAD_IMPORT_LIMITS.arrayItems){object[Number(key)]=value;return;}}unsupported('assignment target',node);}
 function binary(operator:string,a:Value,b:Value):Value{if(operator==='===')return a===b;if(operator==='!==')return a!==b;if(operator==='==')return a==b;if(operator==='!=')return a!=b;if(operator==='+'&&(typeof a==='string'||typeof b==='string'))return String(a)+String(b);const comparison=['<','<=','>','>='].includes(operator),x=comparison?extended(a):integerSafe(a),y=comparison?extended(b):integerSafe(b);switch(operator){case '+':return x+y;case '-':return x-y;case '*':return x*y;case '/':return x/y;case '%':return x%y;case '**':return x**y;case '<':return x<y;case '<=':return x<=y;case '>':return x>y;case '>=':return x>=y;}return unsupported(operator);}
 function evaluate(node:Ast,scope:Scope):Value{tick(node);switch(node.type){
  case 'Literal':if(node.value===null||['boolean','string','number'].includes(typeof node.value))return node.value;if(node.regex){const {pattern,flags}=node.regex;if(pattern.length>1024||!/^[gimsu]*$/.test(flags))unsupported('regular expression',node);return new Pattern(new RegExp(pattern,flags.replace('g','')));}return unsupported('literal',node);
  case 'TemplateLiteral':return node.quasis.map((q:Ast,i:number)=>q.value.cooked+(i<node.expressions.length?String(evaluate(node.expressions[i],scope)):'')).join('');
  case 'Identifier':return lookup(scope,node.name);
  case 'ArrayExpression':{const values:Value[]=[];for(const item of node.elements){if(!item)unsupported('array holes',node);if(item.type==='SpreadElement')values.push(...list(evaluate(item.argument,scope)));else values.push(evaluate(item,scope));array(values);}return values;}
  case 'ObjectExpression':{const value=record();for(const p of node.properties){if(p.type==='SpreadElement'){const other=evaluate(p.argument,scope);if(!plain(other))return unsupported('object spread',p);for(const [key,item]of Object.entries(other))value[safe(key)]=item;continue;}if(p.type!=='Property'||p.kind!=='init'||p.method)unsupported('object property',p);const key=p.computed?String(evaluate(p.key,scope)):String(p.key.name??p.key.value);value[safe(key)]=evaluate(p.value,scope);}return value;}
  case 'MemberExpression':{const object=evaluate(node.object,scope);if(node.optional&&(object===undefined||object===null))return undefined;return member(object,keyOf(node,scope),node);}
  case 'ChainExpression':return evaluate(node.expression,scope);
  case 'ArrowFunctionExpression':case 'FunctionExpression':if(node.generator)unsupported('generator',node);return new Procedure(node,scope);
  case 'CallExpression':{const fn=evaluate(node.callee,scope);if(node.optional&&(fn===undefined||fn===null))return undefined;const args:Value[]=[];for(const a of node.arguments){if(a.type==='SpreadElement')args.push(...list(evaluate(a.argument,scope)));else args.push(evaluate(a,scope));array(args);}location=node.start;return call(fn,args);}
  case 'NewExpression':{if(node.callee.type==='Identifier'&&node.callee.name==='Array'){const args=node.arguments.map((a:Ast)=>evaluate(a,scope));return call(new Api('Array'),args);}if(node.callee.type!=='Identifier'||node.callee.name!=='Map')return unsupported('new',node);const out=new MapValue();if(node.arguments[0])for(const entry of list(evaluate(node.arguments[0],scope))){const [k,v]=list(entry);if(typeof k!=='string'&&typeof k!=='number')unsupported('Map key',node);out.map.set(k,v);}return out;}
  case 'BinaryExpression':if(node.operator==='in'){const key=evaluate(node.left,scope),target=evaluate(node.right,scope);if((typeof key==='string'||typeof key==='number')&&plain(target))return Object.hasOwn(target,safe(String(key)));if(typeof key==='number'&&Array.isArray(target))return Number.isInteger(key)&&key>=0&&key<target.length;return unsupported('in',node);}if(node.operator==='instanceof')return unsupported(node.operator,node);return binary(node.operator,evaluate(node.left,scope),evaluate(node.right,scope));
  case 'LogicalExpression':{const a=evaluate(node.left,scope);return node.operator==='&&'?(a?evaluate(node.right,scope):a):node.operator==='||'?(a?a:evaluate(node.right,scope)):a??evaluate(node.right,scope);}
  case 'ConditionalExpression':return evaluate(evaluate(node.test,scope)?node.consequent:node.alternate,scope);
  case 'UnaryExpression':{const value=evaluate(node.argument,scope);if(node.operator==='!')return !value;if(node.operator==='void')return undefined;if(node.operator==='-')return -number(value);if(node.operator==='+')return number(value);if(node.operator==='typeof')return value instanceof Procedure||value instanceof Api?'function':value===null?'object':typeof value;return unsupported(node.operator,node);}
  case 'AssignmentExpression':{if(['&&=','||=','??='].includes(node.operator))return unsupported(node.operator,node);const value=node.operator==='='?evaluate(node.right,scope):binary(node.operator.slice(0,-1),evaluate(node.left,scope),evaluate(node.right,scope));set(node.left,value,scope);return value;}
  case 'UpdateExpression':{const before=number(evaluate(node.argument,scope)),after=before+(node.operator==='++'?1:-1);set(node.argument,after,scope);return node.prefix?after:before;}
  case 'AwaitExpression':return evaluate(node.argument,scope); // every value is already evaluated; await is the identity
  case 'SequenceExpression':{let last:Value;for(const e of node.expressions)last=evaluate(e,scope);return last;}
  default:return unsupported(node.type,node);
 }}
 function block(nodes:Ast[],scope:Scope):Returned|'break'|'continue'|undefined{for(const node of nodes)if(node.type==='FunctionDeclaration'){if(node.generator)unsupported('generator',node);scope.values.set(safe(node.id.name),new Procedure(node,scope));}for(const node of nodes){const result=statement(node,scope);if(result)return result;}}
 function loopBody(body:Ast,scope:Scope):Returned|'break'|undefined{const result=statement(body,scope);if(result==='continue')return;return result;}
 function statement(node:Ast,scope:Scope):Returned|'break'|'continue'|undefined{tick(node);switch(node.type){
  case 'VariableDeclaration':for(const d of node.declarations)bind(d.id,d.init?evaluate(d.init,scope):undefined,scope,node.kind==='const');return;
  case 'FunctionDeclaration':return;
  case 'ExpressionStatement':ended=evaluate(node.expression,scope);return;
  case 'ReturnStatement':return new Returned(node.argument?evaluate(node.argument,scope):undefined);
  case 'BlockStatement':return block(node.body,new Scope(scope));
  case 'EmptyStatement':return;
  case 'BreakStatement':if(node.label)unsupported('labelled break',node);return 'break';
  case 'ContinueStatement':if(node.label)unsupported('labelled continue',node);return 'continue';
  case 'IfStatement':return evaluate(node.test,scope)?statement(node.consequent,scope):node.alternate?statement(node.alternate,scope):undefined;
  case 'ForStatement':{
   // `let` loop variables get a fresh binding per iteration (as in JavaScript), so closures made in the body keep that iteration's value.
   const head=new Scope(scope);if(node.init)node.init.type==='VariableDeclaration'?statement(node.init,head):evaluate(node.init,head);
   const perIteration=node.init?.type==='VariableDeclaration'&&node.init.kind==='let';
   const copy=(from:Scope)=>{if(!perIteration)return from;const next=new Scope(scope);for(const [key,value] of from.values)next.values.set(key,value);return next;};
   let local=copy(head),iterations=0;while(!node.test||evaluate(node.test,local)){if(++iterations>KCAD_IMPORT_LIMITS.loopIterations)fail(t('kernelCAD loop limit exceeded'),node,'resource-limit');const result=loopBody(node.body,local);if(result==='break')break;if(result)return result;local=copy(local);if(node.update)evaluate(node.update,local);}return;}
  case 'ForOfStatement':{const source=evaluate(node.right,scope),items=typeof source==='string'?[...source]:list(source);if(items.length>KCAD_IMPORT_LIMITS.loopIterations)fail(t('kernelCAD loop limit exceeded'),node,'resource-limit');for(const item of items){const local=new Scope(scope);if(node.left.type!=='VariableDeclaration')unsupported('for-of target',node);bind(node.left.declarations[0].id,item,local,node.left.kind==='const');const result=loopBody(node.body,local);if(result==='break')break;if(result)return result;}return;}
  case 'WhileStatement':{let iterations=0;while(evaluate(node.test,scope)){if(++iterations>KCAD_IMPORT_LIMITS.loopIterations)fail(t('kernelCAD loop limit exceeded'),node,'resource-limit');const result=loopBody(node.body,new Scope(scope));if(result==='break')break;if(result)return result;}return;}
  case 'ThrowStatement':return fail(t('kernelCAD source threw an error'),node);
  case 'SwitchStatement':{const value=evaluate(node.discriminant,scope),local=new Scope(scope);let matched=false;for(const c of node.cases){if(!matched)matched=c.test===null?false:evaluate(c.test,local)===value;if(!matched)continue;const result=block(c.consequent,local);if(result==='break')return;if(result)return result;}if(!matched){const fallback=node.cases.findIndex((c:Ast)=>c.test===null);if(fallback>=0)for(const c of node.cases.slice(fallback)){const result=block(c.consequent,local);if(result==='break')return;if(result)return result;}}return;}
  default:return unsupported(node.type,node);
 }}
 const deg=(v:Value)=>number(v);
 function rotation(target:Shape,axis:number[],angle:number,pivot?:Value):Shape{if(Math.hypot(...axis)<1e-12)fail(t('Transform axis must be nonzero'));let body=`axisRotate(${vec(axis)}, ${fmt(angle)}, ${target.source})`;if(pivot!==undefined){const p=vector(pivot);body=`move(${vec(p)}, axisRotate(${vec(axis)}, ${fmt(angle)}, move(${vec(p.map(v=>-v))}, ${target.source})))`;}return shape(body,target.color);}
 function arc(from:number[],to:number[],mid:number[]):number[][]{const [ax,ay]=from,[bx,by]=mid,[cx,cy]=to,d=2*(ax*(by-cy)+bx*(cy-ay)+cx*(ay-by));if(Math.abs(d)<1e-12)return [to];const ux=((ax*ax+ay*ay)*(by-cy)+(bx*bx+by*by)*(cy-ay)+(cx*cx+cy*cy)*(ay-by))/d,uy=((ax*ax+ay*ay)*(cx-bx)+(bx*bx+by*by)*(ax-cx)+(cx*cx+cy*cy)*(bx-ax))/d,r=Math.hypot(ax-ux,ay-uy),angle=(x:number,y:number)=>Math.atan2(y-uy,x-ux),a0=angle(ax,ay),norm=(a:number)=>{while(a<0)a+=2*Math.PI;while(a>=2*Math.PI)a-=2*Math.PI;return a;},ccwMid=norm(angle(bx,by)-a0),ccwEnd=norm(angle(cx,cy)-a0),sweep=ccwMid<=ccwEnd?ccwEnd:ccwEnd-2*Math.PI,n=outline.arcSegmentCount(r,sweep,KCAD_IMPORT_LIMITS.arcSegments);return Array.from({length:n},(_,i)=>i===n-1?to:[ux+r*Math.cos(a0+sweep*(i+1)/n),uy+r*Math.sin(a0+sweep*(i+1)/n)]);}
 // polygon2d lists take at most 256 points; a longer outline is a generated sequence of point(x, y) in
 // pointConcat groups of up to 256 (CAD Script keeps up to 4,096 outline points).
 const generated=(c:number[][])=>`polygonGenerated2d(pointConcat(${Array.from({length:Math.ceil(c.length/256)},(_,g)=>`pointConcat(${c.slice(g*256,g*256+256).map(p=>`point(${fmt(p[0])}, ${fmt(p[1])})`).join(', ')})`).join(', ')}))`;
 // An outline that touches itself (a vertex on another edge, or a vertex visited twice: a keyhole band,
 // scallops meeting the base line) is weakly simple: the source format builds the face it encloses.
 // Split it into simple loops at the touching points; even-odd filling of the loops is the same region.
 function simpleLoops(contour:number[][]):number[][][]{
  if(contour.length>1024)return [contour];
  let size=0;for(const p of contour)size=Math.max(size,Math.abs(p[0]),Math.abs(p[1]));const eps=1e-9*Math.max(1,size);
  const pts=contour.slice();
  for(let pass=0,changed=true;changed&&pass<64;pass++){changed=false;
   for(let v=0;v<pts.length&&!changed;v++)for(let e=0;e<pts.length&&!changed;e++){const a=pts[e],b=pts[(e+1)%pts.length];if(v===e||v===(e+1)%pts.length)continue;
    const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;if(l<eps*eps)continue;const t=((pts[v][0]-a[0])*dx+(pts[v][1]-a[1])*dy)/l;if(t<=1e-9||t>=1-1e-9)continue;
    if(Math.hypot(a[0]+t*dx-pts[v][0],a[1]+t*dy-pts[v][1])<eps){pts.splice(e+1,0,[...pts[v]]);changed=true;}}}
  const area=(loop:number[][])=>loop.reduce((s,p,i)=>{const q=loop[(i+1)%loop.length];return s+p[0]*q[1]-q[0]*p[1];},0)/2;
  const split=(loop:number[][],depth:number):number[][][]=>{
   const clean=loop.filter((p,i)=>Math.hypot(p[0]-loop[(i+1)%loop.length][0],p[1]-loop[(i+1)%loop.length][1])>=eps);
   if(clean.length<3||Math.abs(area(clean))<eps)return [];
   if(depth<64)for(let i=0;i<clean.length;i++)for(let j=i+2;j<clean.length;j++){if(i===0&&j===clean.length-1)continue;if(Math.hypot(clean[i][0]-clean[j][0],clean[i][1]-clean[j][1])<eps)return [...split(clean.slice(i,j),depth+1),...split([...clean.slice(j),...clean.slice(0,i)],depth+1)];}
   return [clean];
  };
  const loops=split(pts,0);return loops.length?loops:[contour];
 }
 const profile=(s:Sketch)=>{if(s.expression)return s.expression;if(!s.circle&&s.contours.length===1){const loops=simpleLoops(s.contours[0]);if(loops.length>1||loops[0]!==s.contours[0]&&loops[0].length!==s.contours[0].length)return rawProfile(new Sketch(loops));}return rawProfile(s);};
 const rawProfile=(s:Sketch)=>s.circle?`move2d(${fmt(s.circle.cx)}, ${fmt(s.circle.cy)}, circle2d(${fmt(s.circle.r)}))`:s.contours.length===1&&s.contours[0].length>256?generated(s.contours[0]):s.contours.length===1?`polygon2d(${JSON.stringify(s.contours[0].map(p=>p.map(v=>Number(fmt(v)))))})`:`polygon2d(${JSON.stringify(s.contours.flat().map(p=>p.map(v=>Number(fmt(v)))))}, ${JSON.stringify(s.contours.reduce<number[][]>((paths,c)=>{const start=paths.flat().length;paths.push(c.map((_,i)=>start+i));return paths;},[]))})`;
 // Original corner rounding: tangent arcs cut back along both edges, capped at half of each edge.
 function filletCorners(points:number[][],r:number,n:number):number[][]{if(points.length<3||r===0)return points;const out:number[][]=[];for(let i=0;i<points.length;i++){const p=points[(i+points.length-1)%points.length],c=points[i],q=points[(i+1)%points.length],u=[p[0]-c[0],p[1]-c[1]],v=[q[0]-c[0],q[1]-c[1]],lu=Math.hypot(...u),lv=Math.hypot(...v);if(lu<1e-12||lv<1e-12){out.push(c);continue;}const ua=[u[0]/lu,u[1]/lu],va=[v[0]/lv,v[1]/lv],cos=Math.max(-1,Math.min(1,ua[0]*va[0]+ua[1]*va[1])),theta=Math.acos(cos);if(theta<1e-6||Math.PI-theta<1e-6){out.push(c);continue;}let d=r/Math.tan(theta/2);d=Math.min(d,lu/2,lv/2);const radius=d*Math.tan(theta/2),a=[c[0]+ua[0]*d,c[1]+ua[1]*d],b=[c[0]+va[0]*d,c[1]+va[1]*d],bis=[ua[0]+va[0],ua[1]+va[1]],lb=Math.hypot(...bis),h=radius/Math.sin(theta/2),centre=[c[0]+bis[0]/lb*h,c[1]+bis[1]/lb*h],a0=Math.atan2(a[1]-centre[1],a[0]-centre[0]);let sweep=Math.atan2(b[1]-centre[1],b[0]-centre[0])-a0;while(sweep>Math.PI)sweep-=2*Math.PI;while(sweep<-Math.PI)sweep+=2*Math.PI;for(let k=0;k<=n;k++)out.push([centre[0]+radius*Math.cos(a0+sweep*k/n),centre[1]+radius*Math.sin(a0+sweep*k/n)]);}if(out.length>KCAD_IMPORT_LIMITS.arrayItems)fail(t('kernelCAD array limit exceeded'),undefined,'resource-limit');return out;}
 // A ruled loft as a polyhedron: sections matched as the source's loft matches them (compatibleSections,
 // "closest"), side quads as two triangles or, where the quad is twisted, four around its mean (the ruled
 // surface's volume), ends as fans from the end point or the section's centre, faces turned outwards.
 /** Outlines with curves: the points at which their edges start (an outline without an entry has an edge per point). */
 const edgeStarts=new WeakMap<object,number[]>();
 const helices=new WeakMap<object,{radius:number;pitch:number;turns:number;start:number}>();
 const area2=(loop:number[][])=>loop.reduce((sum,p,i)=>{const q=loop[(i+1)%loop.length];return sum+p[0]*q[1]-q[0]*p[1];},0);
 function screwPolyhedra(contour:number[][],helix:{radius:number;pitch:number;turns:number;start:number},digits=6,perTurn=24):string{
  const loop=area2(contour)<0?contour.slice().reverse():contour,n=loop.length;
  if(loop.some(p=>helix.radius+p[0]<=0))fail(t('kernelCAD helix sweep profile crosses the helix axis'));
  const total=Math.max(2,Math.ceil(helix.turns*perTurn)),perPiece=Math.max(1,Math.min(Math.floor((512-2*n)/(2*n)),Math.floor((512-n)/n)-1));
  const ring=(k:number)=>{const th=2*Math.PI*helix.turns*k/total,a=helix.start+th,c=Math.cos(a),si=Math.sin(a),dz=helix.pitch*th/(2*Math.PI);return loop.map(([x,y])=>[(helix.radius+x)*c,(helix.radius+x)*si,y+dz]);};
  const pieces:string[]=[];
  // Triangulate the 2D profile once so both end caps are always planar triangles (even for concave or rounded profiles).
  const capTris:number[][]=[];
  {const idx=loop.map((_,i)=>i),cross=(a:number[],b:number[],c:number[])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
   const inTri=(p:number[],a:number[],b:number[],c:number[])=>cross(a,b,p)>=-1e-12&&cross(b,c,p)>=-1e-12&&cross(c,a,p)>=-1e-12;
   let guard=idx.length*idx.length+4;
   while(idx.length>3&&guard-->0){
    let cut=false;
    for(let i=0;i<idx.length;i++){
     const p=idx[(i+idx.length-1)%idx.length],c=idx[i],q=idx[(i+1)%idx.length];
     if(cross(loop[p],loop[c],loop[q])<=1e-12)continue;
     if(idx.some(k=>k!==p&&k!==c&&k!==q&&inTri(loop[k],loop[p],loop[c],loop[q])))continue;
     capTris.push([p,c,q]);idx.splice(i,1);cut=true;break;
    }
    if(!cut)break;
   }
   if(idx.length===3)capTris.push([idx[0],idx[1],idx[2]]);
  }
  for(let k0=0;k0<total;k0+=perPiece){const k1=Math.min(total,k0+perPiece),points:number[][]=[],faces:number[][]=[];
   for(let k=k0;k<=k1;k++)points.push(...ring(k));
   for(let r=0;r<k1-k0;r++)for(let i=0;i<n;i++){const j=(i+1)%n,a=r*n+i,b=r*n+j,c=(r+1)*n+j,d=(r+1)*n+i;faces.push([a,b,c],[a,c,d]);}
   const last=(k1-k0)*n;for(const [a,b,c] of capTris)faces.push([c,b,a],[last+a,last+b,last+c]);
   let volume=0;for(const f of faces)for(let i=1;i+1<f.length;i++){const [p,q,r]=[points[f[0]],points[f[i]],points[f[i+1]]];volume+=p[0]*(q[1]*r[2]-q[2]*r[1])-p[1]*(q[0]*r[2]-q[2]*r[0])+p[2]*(q[0]*r[1]-q[1]*r[0]);}
   if(volume<0)for(const f of faces)f.reverse();
   pieces.push(`polyhedron(${JSON.stringify(points.map(p=>p.map(v=>digits===6?Number(fmt(v)):Number(v.toFixed(digits))+0)))}, ${JSON.stringify(faces)})`);}
  return pieces.length===1?pieces[0]:`union(${pieces.join(', ')})`;
 }
 /** Axial helix sweep of one or more 2D contours (even-odd nesting: outer contours minus hole contours). */
 function screwProfile(contours:readonly number[][][],helix:{radius:number;pitch:number;turns:number;start:number}):string{
  const totalPts=contours.reduce((sum,c)=>sum+c.length,0);
  const perTurn=Math.max(6,Math.min(24,Math.floor(190/(Math.max(1,totalPts)*Math.max(0.5,helix.turns)))));
  if(contours.length===1)return screwPolyhedra(contours[0],helix,6,perTurn);
  const inside=(pt:number[],poly:number[][])=>{let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,yi]=poly[i],[xj,yj]=poly[j];if((yi>pt[1])!==(yj>pt[1])&&pt[0]<(xj-xi)*(pt[1]-yi)/(yj-yi)+xi)hit=!hit;}return hit;};
  const outers:number[][][]=[],holes:number[][][]=[];
  for(let i=0;i<contours.length;i++){
   let depth=0;for(let j=0;j<contours.length;j++)if(i!==j&&inside(contours[i][0],contours[j]))depth++;
   if(depth%2===0)outers.push(contours[i]);else holes.push(contours[i]);
  }
  if(!outers.length)return screwPolyhedra(contours[0],helix,6,perTurn);
  // Keep combined polyhedron token count comfortably under CAD Script's token limit.
  const outerExprs=outers.map(c=>screwPolyhedra(c,helix,6,perTurn));
  const outerBody=outerExprs.length===1?outerExprs[0]:`union(${outerExprs.join(', ')})`;
  if(!holes.length)return outerBody;
  // Extend hole sweeps slightly past both ends along the helix so end-cap subtraction is never coplanar.
  const pad=Math.min(0.005,Math.max(0.001,helix.turns*0.002));
  const holeHelix={radius:helix.radius,pitch:helix.pitch,turns:helix.turns+2*pad,start:helix.start-2*Math.PI*pad};
  const holeExprs=holes.map(c=>screwPolyhedra(c.map(([x,y])=>[x,y-helix.pitch*pad]),holeHelix,6,perTurn));
  const holeBody=holeExprs.length===1?holeExprs[0]:`union(${holeExprs.join(', ')})`;
  return `subtract(${outerBody}, ${holeBody})`;
 }
 /** Sections with different numbers of edges: every one cut where another has a corner, seen from the sections'
  * centres (OpenCASCADE's polar rule), so that edges can be paired. Undefined for an outline its centre does not see whole. */
 function cutAtCorners(rings:number[][][],starts:number[][]):{rings:number[][][];starts:number[][];at:number[][]}|undefined{
  const full=2*Math.PI,turn=(a:number)=>((a%full)+full)%full,sections=rings.map((ring,i)=>{
   const centre=sectionCentre(ring as [number,number,number][]),ccw=area2(ring)>0,angle=(p:number[])=>turn(Math.atan2(p[1]-centre[1],p[0]-centre[0]));
   const points=ccw?ring:ring.slice().reverse(),corners=new Set(ccw?starts[i]:starts[i].map(k=>ring.length-1-k)),angles=points.map(angle);
   return {points,corners,angles,seen:points.every((_,k)=>{const step=turn(angles[(k+1)%points.length]-angles[k]);return step>1e-9&&step<Math.PI;})};
  });
  if(sections.some(s=>!s.seen))return undefined;
  const cuts:number[]=[];for(const s of sections)for(const k of s.corners)if(!cuts.some(a=>Math.abs(turn(a-s.angles[k]+Math.PI)-Math.PI)<1e-6))cuts.push(s.angles[k]);
  cuts.sort((a,b)=>a-b);if(cuts.length<3||cuts.length>256)return undefined;
  const out=sections.map(({points,corners,angles})=>{
   // `at`: where each point lies on its curve, counted in the curve's own steps.
   const ring:number[][]=[],marks:number[]=[],at:number[]=[];
   cuts.forEach((from,c)=>{
    const span=turn(cuts[(c+1)%cuts.length]-from)||full;marks.push(ring.length);
    // The point of the outline on the ray at this angle, then the curve's own points up to the next cut.
    const near=angles.findIndex(a=>Math.abs(turn(a-from+Math.PI)-Math.PI)<1e-6);
    if(near>=0){ring.push(points[near]);at.push(near);}
    else{
     const k=angles.findIndex((a,i)=>turn(from-a)<turn(angles[(i+1)%angles.length]-a)),p=points[k],q=points[(k+1)%points.length],n=[-Math.sin(from),Math.cos(from)],centre=sectionCentre(points as [number,number,number][]);
     const dp=(p[0]-centre[0])*n[0]+(p[1]-centre[1])*n[1],dq=(q[0]-centre[0])*n[0]+(q[1]-centre[1])*n[1],u=dp/(dp-dq);ring.push(p.map((v,i)=>v+(q[i]-v)*u));at.push(k+u);
    }
    angles.map((a,i)=>({i,d:turn(a-from)})).filter(x=>x.d>1e-6&&x.d<span-1e-6&&!corners.has(x.i)).sort((a,b)=>a.d-b.d).forEach(x=>{ring.push(points[x.i]);at.push(x.i);});
   });
   const length=points.length;return {ring,marks,at:at.map(a=>a%length)};
  });
  return {rings:out.map(o=>o.ring),starts:out.map(o=>o.marks),at:out.map(o=>o.at)};
 }
 /** Sections with equally many edges, edge paired with edge as OpenCASCADE pairs them (each section started at the
  * corner, and run in the direction, that keeps the corners closest), every pair cut into the same number of steps. */
 function pairedEdges(rings:number[][][],starts:number[][],measure?:number[][],sizes?:number[]):number[][][]{
  const corners=starts.map((e,i)=>e.map(k=>[rings[i][k][0],rings[i][k][1],rings[i][k][2]] as const)),ordered=!measure&&corners[0].length>2?computeOrigin(corners):corners,count=corners[0].length;
  // Each section's edges in their new order, as runs of points from corner to corner.
  const runs=rings.map((ring,i)=>{
   const at=ordered[i].map(p=>corners[i].indexOf(p)),forward=(at[1]-at[0]+count)%count===1;
   return at.map((edge,k)=>{const a=starts[i][forward?edge:at[(k+1)%count]],b=starts[i][forward?(edge+1)%count:edge],steps=(b-a+ring.length)%ring.length||ring.length,run=Array.from({length:steps+1},(_,n)=>{const k=(a+n)%ring.length;return {p:ring[k],f:n/steps,w:measure?.[i][k]};});
    // Cut curves keep their own measure: a piece may begin or end between two of the curve's points.
    if(measure&&steps>1){const size=sizes![i],from=run[0].w!,reach=(w:number)=>((w-from)%size+size)%size||0,whole=reach(run[steps].w!)||size;for(const q of run.slice(1,-1))q.f=reach(q.w!)/whole;}
    return forward?run:run.reverse().map(q=>({...q,f:1-q.f}));});
  });
  const along=(run:{p:number[];f:number}[],f:number)=>{let k=0;while(k<run.length-2&&run[k+1].f<=f+1e-12)k++;const u=(f-run[k].f)/(run[k+1].f-run[k].f);return u<1e-9?run[k].p:run[k].p.map((v,c)=>v+(run[k+1].p[c]-v)*u);};
  return runs.map(section=>section.flatMap((run,k)=>{const steps=Math.max(...runs.map(other=>other[k].length-1));return Array.from({length:steps},(_,n)=>along(run,n/steps));}));
 }
 function loftMesh(rings:number[][][],start?:number[],end?:number[]):string{
  const matched=compatibleSections(rings as [number,number,number][][],'closest');if(!matched)return unsupported('loft sections that the polar rule cannot match');
  const points:number[][]=[],faces:number[][]=[],add=(p:readonly number[])=>points.push([...p])-1;
  const index=matched.map(r=>r.map(add)),n=index[0].length;
  for(let s=0;s+1<matched.length;s++)for(let i=0;i<n;i++){const j=(i+1)%n,a=index[s][i],b=index[s][j],c=index[s+1][j],d=index[s+1][i];
   if(twistedLoftQuad(points[a] as [number,number,number],points[b] as [number,number,number],points[c] as [number,number,number],points[d] as [number,number,number])){const m=add([0,1,2].map(k=>(points[a][k]+points[b][k]+points[c][k]+points[d][k])/4));faces.push([a,b,m],[b,c,m],[c,d,m],[d,a,m]);}
   else faces.push([a,b,c],[a,c,d]);}
  const cap=(ring:number[],apex:number[]|undefined,flip:boolean)=>{const centre=add(apex??[0,1,2].map(k=>ring.reduce((v,i)=>v+points[i][k],0)/ring.length));for(let i=0;i<n;i++){const f=[ring[i],ring[(i+1)%n],centre];faces.push(flip?f.reverse():f);}};
  cap(index[0],start,true);cap(index.at(-1)!,end,false);
  if(points.length>512||faces.length>512)return unsupported('loft over the CAD Script polyhedron limits');
  // Signed volume: turn every face if the solid came out inside out.
  let volume=0;for(const [a,b,c] of faces){const [p,q,r]=[points[a],points[b],points[c]];volume+=p[0]*(q[1]*r[2]-q[2]*r[1])-p[1]*(q[0]*r[2]-q[2]*r[0])+p[2]*(q[0]*r[1]-q[1]*r[0]);}
  if(volume<0)for(const f of faces)f.reverse();
  return `polyhedron(${JSON.stringify(points.map(p=>p.map(v=>Number(fmt(v)))))}, ${JSON.stringify(faces)})`;
 }
 /**
  * A section along a rail of straight legs, with mitred, round or bent corners. Where the section goes was measured on
  * kernelCAD: its +Z turns to the direction against the first leg, about the mean of the outline's corners (a
  * circle's middle), unless the leg runs along Z already; from there it keeps its place beside the rail, also
  * the bit it may stand ahead of the rail's start. A rail that does not start at the origin displaces or even
  * reverses the body there, so it is refused. Circles stay true cylinders and torus bends, exact for STEP.
  */
 function alongRail(s:Sketch,railValue:Value,o:RecordValue):Shape{
  const refuse=()=>unsupported('sweep along a rail other than an exact helix');
  if(o.section!==undefined||o.spine!==undefined&&o.spine!=='polyline'&&o.spine!=='smooth'||o.transitionMode!==undefined&&o.transitionMode!=='right'&&o.transitionMode!=='round'||!Array.isArray(railValue))return refuse();
  type V=number[];const add=(a:V,b:V,k=1)=>a.map((v,i)=>v+b[i]*k),dot=(a:V,b:V)=>a.reduce((x,v,i)=>x+v*b[i],0),size=(v:V)=>Math.hypot(...v),norm=(v:V)=>v.map(x=>x/size(v)),cross=(a:V,b:V)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const rail=railValue.map(p=>vector(p)),bend=number(o.bendRadius??0);if(rail.length<2||rail.length>256)return refuse();
  if(o.spine==='smooth'&&rail.length>2)return unsupported('sweep along a smooth rail');if(size(rail[0])>1e-9)return unsupported('sweep along a rail that does not start at the origin');
  const legs=rail.slice(1).map((p,i)=>add(p,rail[i],-1));if(legs.some(l=>size(l)<1e-9))fail(t('A kernelCAD rail needs distinct points'));const u=legs.map(norm);
  // An outline of arcs that closes to one circle about the origin is that circle.
  const drawn=!s.circle&&!s.expression&&s.contours.length===1&&edgeStarts.has(s.contours[0])?s.contours[0]:undefined,radius=drawn?Math.hypot(drawn[0][0],drawn[0][1]):0;
  const around=!!drawn&&radius>0&&drawn.every((p,i)=>{const q=drawn[(i+1)%drawn.length],t=Math.abs(p[0]*q[1]-p[1]*q[0])/radius**2;return Math.abs(Math.hypot(p[0],p[1])-radius)<1e-9*radius&&t<Math.sin(Math.PI/12)&&p[0]*q[0]+p[1]*q[1]>0;});
  const circle=around?radius:s.circle&&Math.hypot(s.circle.cx,s.circle.cy)<1e-9?s.circle.r:undefined,upright=Math.abs(u[0][2])>1-1e-12;
  // Steps per full turn, so that a small turn still gets several (with less than one it would come out empty). A
  // turn under 11.5° is mitred instead of rounded: the corner stands out by less than 0.5 % of the profile's reach.
  const fine=(angle:number)=>Math.max(96,Math.min(256,Math.ceil(12*Math.PI/angle))),slight=.2;
  /** v turned by what takes a to b. */
  const turn=(v:V,a:V,b:V)=>{const c=dot(a,b),x=cross(a,b),n=size(x);if(n<1e-12)return v;const k=x.map(q=>q/n);return add(add(v.map(q=>q*c),cross(k,v),n),k,dot(k,v)*(1-c));};
  // Where the section stands: the places of its x, y and origin, seen from the rail.
  let middle=[0,0];
  if(circle===undefined&&!s.ring&&!upright){
   if(s.expression||s.contours.length!==1)return unsupported('sweep of a profile with holes to the side');
   const c=s.contours[0],at=edgeStarts.get(c)?.map(i=>c[i])??c;middle=s.circle?[s.circle.cx,s.circle.cy]:[0,1].map(i=>at.reduce((m,p)=>m+p[i],0)/at.length);
  }
  const against=u[0].map(v=>-v),put=(v:V)=>upright?v:turn(v,[0,0,1],against);
  let x=put([1,0,0]),y=put([0,1,0]),from0=add([middle[0],middle[1],0],put([-middle[0],-middle[1],0]));
  const ahead=dot(from0,u[0]);from0=add(from0,u[0],-ahead);
  const outline=s.contours[0]?.length&&!s.expression?s.contours.flat():undefined,seen=(p:V)=>add(add(from0,x,p[0]),y,p[1]);
  const reach=circle??s.ring?.outer??(outline?Math.max(...outline.map(p=>size(seen(p)))):undefined);
  const placed=(p:V,a:V,b:V,c:V,body:string)=>`affine([${[0,1,2].flatMap(k=>[a[k],b[k],c[k],p[k]]).map(v=>exact(Math.abs(v)<1e-15?0:v)).join(', ')}], ${body})`,across=(z:V)=>{const a=norm(cross(z,Math.abs(z[0])<.9?[1,0,0]:[0,1,0]));return [a,cross(z,a)];};
  const ends=legs.map((l,i)=>[i?0:ahead,size(l)+(i===legs.length-1?ahead:0)]),used=legs.map(()=>0),cuts:string[][]=legs.map(()=>[]),pieces:string[]=[],frames:{x:V;y:V;at:V}[]=[],big=4*((reach??0)+Math.abs(ahead)+legs.reduce((a,l)=>a+size(l),0));
  const text=circle===undefined?profile(s):`circle2d(${fmt(circle)}, ${KCAD_IMPORT_LIMITS.defaultSegments})`;
  frames.push({x,y,at:from0});
  for(let i=1;i<legs.length;i++){
   const a=u[i-1],b=u[i],angle=Math.acos(Math.max(-1,Math.min(1,dot(a,b)))),here=frames[i-1];
   frames.push({x:turn(here.x,a,b),y:turn(here.y,a,b),at:turn(here.at,a,b)});
   if(angle<1e-9)continue;if(Math.PI-angle<.02)return unsupported('sweep rail that turns back on itself');if(reach===undefined)return unsupported('sweep of a combined profile round a corner');
   const inward=norm(add(b,a,-dot(a,b))),out=inward.map(v=>-v),axis=cross(out,a);
   // The section as seen by a turn: the distance from its axis across, the height along it.
   const radial=(r:number)=>`affine2d(${[dot(here.x,out),dot(here.y,out),r+dot(here.at,out),dot(here.x,axis),dot(here.y,axis),dot(here.at,axis)].map(v=>exact(Math.abs(v)<1e-15?0:v)).join(', ')}, ${text})`,flat=circle!==undefined;
   if(bend>0&&angle>=.08){
    if(bend<=(flat?circle:outline?Math.max(...outline.map(p=>dot(add(add(here.at,here.x,p[0]),here.y,p[1]),inward))):reach))fail(t('The kernelCAD bend radius must be larger than the pipe'));
    const cut=bend*Math.tan(angle/2);used[i-1]+=cut;used[i]+=cut;ends[i-1][1]-=cut;ends[i][0]+=cut;
    pieces.push(placed(add(add(rail[i],a,-cut),inward,bend),out,a,axis,`revolve(${flat?`move2d(${fmt(bend)}, 0, ${text})`:radial(bend)}, ${fmt(angle*180/Math.PI)}, ${fine(angle)})`));
   }else if(o.transitionMode==='round'&&angle>=slight){
    // Both legs end at the corner; the outer half of the section turns about it and closes the gap.
    if(!outline&&circle===undefined&&!s.ring)return refuse();
    if(flat||!outline||outline.some(p=>dot(add(add(here.at,here.x,p[0]),here.y,p[1]),out)>1e-9))pieces.push(placed(rail[i],out,a,axis,`revolve(intersect2d(${flat?text:radial(0)}, move2d(${fmt(big/2)}, 0, rectangle2d(${fmt(big)}, ${fmt(2*big)}, true))), ${fmt(angle*180/Math.PI)}, ${fine(angle)})`));
   }else{
    // A mitre: both legs run past the corner and are cut at the plane between them.
    const n=norm(add(a,b)),past=reach*Math.tan(angle/2)+reach/10,block=(dir:V)=>{const [p,q]=across(dir);return placed(add(rail[i],dir,big/2),p,q,dir,`box(${fmt(big)}, ${fmt(big)}, ${fmt(big)})`);};
    ends[i-1][1]+=past;ends[i][0]-=past;cuts[i-1].push(block(n));cuts[i].push(block(n.map(v=>-v)));}
  }
  if(legs.some((l,i)=>used[i]>size(l)+1e-9))fail(t('A leg of the kernelCAD rail is too short for its bends'));
  legs.forEach((_,i)=>{
   const [a,b]=ends[i],l=b-a;if(l<1e-9)return;const {x,y,at}=frames[i],z=cross(x,y),forward=dot(z,u[i])>0;
   const leg=circle!==undefined?(()=>{const [p,q]=across(u[i]);return placed(add(rail[i],u[i],(a+b)/2),p,q,u[i],`cylinder(${fmt(circle)}, ${fmt(l)})`);})():placed(add(add(rail[i],at),u[i],forward?a:b),x,y,z,`extrudeProfile(${fmt(l)}, ${text})`);
   pieces.push(cuts[i].length?`subtract(${leg}, ${cuts[i].join(', ')})`:leg);});
  return shape(pieces.length===1?pieces[0]:`union(${pieces.join(', ')})`,undefined,pieces.length===1?undefined:{kind:'union',items:pieces});
 }
 const CARDINAL:Record<string,number[]>={xy:[0,0,1],xz:[0,1,0],yz:[1,0,0]};
 /** A mirror plane as its normal and a point on it. */
 function mirrorPlane(v:Value,what:string):{normal:number[];origin:number[]}{
  if(typeof v==='string'&&CARDINAL[v])return {normal:CARDINAL[v],origin:[0,0,0]};
  if(plain(v)&&typeof v.plane==='string'&&CARDINAL[v.plane]&&Object.keys(v).every(k=>k==='plane'||k==='offset')){const n=CARDINAL[v.plane],d=number(v.offset??0);return {normal:n,origin:n.map(x=>x*d)};}
  if(what==='mirror'&&plain(v)&&v.normal!==undefined&&Object.keys(v).every(k=>k==='normal'||k==='origin')){const n=vector(v.normal);if(Math.hypot(...n)<1e-12)fail(t('Transform axis must be nonzero'));return {normal:n,origin:vector(v.origin)};}
  return unsupported(`${what} plane`);
 }
 const reflected=(s:Shape,{normal,origin}:{normal:number[];origin:number[]})=>origin.every(x=>x===0)?`mirror(${vec(normal)}, ${s.source})`:`move(${vec(origin)}, mirror(${vec(normal)}, move(${vec(origin.map(x=>-x))}, ${s.source})))`;
 const reflectSketch=(s:Sketch,f:(p:number[])=>number[],expression:(inner:string)=>string,circle?:(c:{cx:number;cy:number;r:number})=>{cx:number;cy:number;r:number})=>s.expression?new Sketch([],undefined,expression(s.expression)):new Sketch(s.contours.map(c=>{const moved=c.map(f),starts=edgeStarts.get(c);if(starts)edgeStarts.set(moved,starts);return moved;}),s.circle&&circle?.(s.circle));
 /** extrude(): straight, twisted about the sketch origin, drafted, or centred on the sketch plane. */
 function extruded(s:Sketch,depth:number,options:Value,what:string):Shape{
  const o=optionsOf(options,what==='extrude'?['twistAngle','taperDeg','symmetric','faceLabels']:['twistAngle','faceLabels'],what),twist=number(o.twistAngle??0),taper=number(o.taperDeg??0),centred=o.symmetric===true;
  if(depth<=0)fail(t('Expected a positive kernelCAD extrusion depth'));if((twist!==0||centred)&&taper!==0||twist!==0&&centred)return unsupported(`${what} with two of twistAngle, taperDeg and symmetric`);
  let body:string;
  if(taper!==0){
   if(Math.abs(taper)>=90)fail(t('Expected a kernelCAD taper between -90 and 90 degrees'));const inset=depth*Math.tan(taper*Math.PI/180);
   if(s.circle){const top=s.circle.r-inset;if(top<=0)fail(t('The kernelCAD taper closes the profile'));body=`move(${vec([s.circle.cx,s.circle.cy,depth/2])}, frustum(${fmt(s.circle.r)}, ${fmt(top)}, ${fmt(depth)}))`;}
   else{
    if(s.expression||s.contours.length!==1||s.contours[0].length>256)return unsupported(`${what} taperDeg of a profile with holes`);
    const top=outline.insetOutline(s.contours[0],inset);if(!top)return fail(t('The kernelCAD taper closes the profile'));
    body=`loft([[${s.contours[0].map(p=>vec([p[0],p[1],0])).join(', ')}], [${top.map(p=>vec([p[0],p[1],depth])).join(', ')}]])`;}
  }else body=twist===0?`extrudeProfile(${fmt(depth)}, ${profile(s)})`:`extrudeProfile(${fmt(depth)}, ${profile(s)}, ${fmt(twist)}, ${Math.min(4096,Math.max(1,Math.ceil(Math.abs(twist))))})`;
  const made=shape(centred?`move(${vec([0,0,-depth/2])}, ${body})`:body);
  // A named outline segment stands for the edges around the side it makes, at the place it was drawn.
  for(const {name,from,to} of s.labels){const side=(pick:(...v:number[])=>number,by:number)=>[0,1].map(a=>pick(from[a],to[a])+by);aliases.push({origin:made.source,name,edges:{within:{min:[...side(Math.min,-1e-3),-1e-3],max:[...side(Math.max,1e-3),depth+1e-3]}}});}
  named(made.source,o.faceLabels);return made;
 }
 /** faceLabels: other names for a side or a face query, answered on the solid they are used on. */
 function named(origin:string,given:Value):void{
  if(given===undefined)return;if(!plain(given))return unsupported('faceLabels');
  for(const [name,face] of Object.entries(given))aliases.push({origin,name,face:faceQuery(face,'faceLabels')});
 }
 /** The axis-aligned box of a converted part, only when every side is certain. */
 function certainBounds(s:Shape,what:string):{min:number[];max:number[]}{
  if(KCAD_FEATURE.test(s.source))return unsupported(`${what} after a fillet, chamfer, shell or draft`);
  let tree;try{tree=compileCode({version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',parameters:{},source:programSource(s.source)}).shape;}catch{return unsupported(`${what} of a part over the CAD Script limits`);}
  const b=shapeBoundsBySide(tree);if([...b.min,...b.max].some(v=>v===undefined))return unsupported(`${what} of a cut or intersected solid whose bounds are not certain`);
  return {min:b.min as number[],max:b.max as number[]};
 }
 const FACES:Record<string,[number,number,number,number]>={top:[2,1,0,1],bottom:[2,-1,0,1],front:[1,-1,0,2],back:[1,1,0,2],left:[0,-1,1,2],right:[0,1,1,2]};
 const deferred=(self:Shape,what:string,face:Value,known:boolean)=>{if(known)return false;if(!use.features)return unsupported(typeof face==='string'&&face in FACES?`shape.${what} on a solid other than a box or cylinder`:`${what} face ${typeof face==='string'?face:'selector'}`);return true;};
 /** The frame of a named side of a box or cylinder that was only moved, or undefined where the exact solid has to tell. */
 function faceFrame(self:Shape,name:Value){
  if(typeof name!=='string'||!self.frame)return undefined;
  const found=aliases.filter(a=>a.name===name&&a.face&&inKcadLineage(self.source,a.origin,features)),alias=found.length===1?found[0].face:undefined,side=alias&&'side' in alias?alias.side:name,face=FACES[side];
  if(!face)return undefined;const [n,sign,ua,va]=face;return {frame:self.frame,n,sign,ua,va};
 }
 /** Turns +Z onto a face's outward normal with x along u. */
 const outward=(n:number,sign:number,s:string)=>n===2?(sign>0?s:`axisRotate([1, 0, 0], 180, ${s})`):n===1?`axisRotate([1, 0, 0], ${sign>0?-90:90}, ${s})`:sign>0?`axisRotate([1, 1, 1], 120, ${s})`:`axisRotate([0, 0, 1], 90, axisRotate([1, 0, 0], ${-90}, ${s}))`;
 const circleContour=(cx:number,cy:number,r:number,n:number)=>Array.from({length:n},(_,i)=>[cx+r*Math.cos(2*Math.PI*i/n),cy+r*Math.sin(2*Math.PI*i/n)]);
 const DIRECTIONS:Record<string,number[]>={X:[1,0,0],Y:[0,1,0],Z:[0,0,1]};
 /** An axis letter (with a sign) or a vector. */
 const direction=(v:Value,what:string):number[]=>{
  if(typeof v==='string'){const m=/^([+-]?)([xyz])$/i.exec(v);return m?DIRECTIONS[m[2].toUpperCase()].map(x=>m[1]==='-'?-x:x):unsupported(`${what} ${v}`);}
  const d=vector(v);if(Math.hypot(...d)<1e-12)fail(t('Transform axis must be nonzero'));return d;
 };
 const positions=(o:RecordValue)=>{const p=['atX','atY','atZ'].map(k=>o[k]===undefined?undefined:number(o[k]));return p.some(v=>v!==undefined)?{at:p}:{};};
 const optional=(o:RecordValue,key:string)=>o[key]===undefined?{}:{[key]:number(o[key])};
 const SURFACES:Record<string,string>={PLANE:'plane',CYLINDER:'cylinder',CYLINDRE:'cylinder',CONE:'cone',SPHERE:'sphere',TORUS:'torus'};
 function faceQuery(v:Value,what:string):KcadFaceQuery{
  if(v instanceof KcadQuery){if(v.target!=='face'&&v.target!=='any')return unsupported(`${what} face by a query for ${v.target}s`);return {query:v.ast};}
  if(typeof v==='string'){
   if(v in FACES)return {side:v as 'top'};
   // `pilot.wall`, `hole1.floor`, a bare label, or the printed form `@kc[pilot/face/wall]`.
   const printed=/^@kc\[([^/\]]+)\/(?:face|edge)\/([^/\]]+)\]$/.exec(v),dotted=/^([A-Za-z][\w-]*)\.(.+)$/.exec(v);
   return printed?{label:printed[2],...(printed[1]==='base'?{}:{owner:printed[1]})}:dotted?{label:dotted[2],owner:dotted[1]}:/^[\w-]+$/.test(v)?{label:v}:unsupported(`${what} at the named face '${v}'`);
  }
  const o=plain(v)?optionsOf(v,['atX','atY','atZ','containsPoint','byNormal','parallelTo','parallel','extreme','minArea','maxArea','ofSurfaceType','tolerance'],`${what} face`):unsupported(`${what} face`);
  const along=o.parallelTo??o.parallel,planes:Record<string,number[]>={XY:[0,0,1],XZ:[0,1,0],YZ:[1,0,0]},surface=o.ofSurfaceType===undefined?undefined:SURFACES[String(o.ofSurfaceType)]??unsupported(`${what} face of type ${String(o.ofSurfaceType)}`);
  return {...positions(o),...(o.containsPoint===undefined?{}:{contains:vector(o.containsPoint)}),...(o.byNormal===undefined?{}:{normal:direction(o.byNormal,`${what} face normal`)}),...(along===undefined?{}:{parallel:typeof along==='string'&&planes[along]||direction(along,`${what} face`)}),
   ...(o.extreme===undefined?{}:{extreme:direction(o.extreme,`${what} face`)}),...optional(o,'minArea'),...optional(o,'maxArea'),...optional(o,'tolerance'),...(surface?{surface}:{})};
 }
 const CURVES:Record<string,string>={LINE:'line',CIRCLE:'circle',ELLIPSE:'ellipse'};
 /** The edges a fillet or chamfer names, by any of the forms the source format takes. */
 function edgeQuery(v:Value,what:string,self?:Shape):KcadEdgeQuery{
  if(v===undefined)return {all:true};
  if(v instanceof KcadQuery)return v.target==='edge'?{query:v.ast}:{faces:[faceQuery(v,what)]};
  if(v instanceof Selection)return self&&v.shape.source===self.source?v.edges:unsupported(`${what} edges selected on another shape`);
  if(typeof v==='string')return {faces:[faceQuery(v,what)]};
  if(!plain(v))return unsupported(`${what} edges chosen by a query object or an earlier selection`);
  if('face' in v){optionsOf(v,['face'],`${what} edges`);return {faces:(Array.isArray(v.face)?v.face:[v.face]).map(f=>faceQuery(f,what))};}
  // `near` only sorts the matches, so it changes nothing for an operation on all of them.
  const o=optionsOf(v,['atX','atY','atZ','near','within','parallel','parallelTo','perpendicular','perpendicularTo','convex','concave','ofCurveType','tolerance','angleTolerance','ofFace'],`${what} edges`);
  const along=o.parallel??o.parallelTo,across=o.perpendicular??o.perpendicularTo,curve=o.ofCurveType===undefined?undefined:CURVES[String(o.ofCurveType)]??unsupported(`${what} edges of type ${String(o.ofCurveType)}`);
  for(const key of ['convex','concave'])if(o[key]!==undefined&&typeof o[key]!=='boolean')return unsupported(`${what} edges option ${key}`);
  const bulges=o.convex!==undefined?o.convex as boolean:o.concave!==undefined?!o.concave:undefined;
  if(o.convex!==undefined&&o.concave!==undefined&&o.convex===o.concave)return unsupported(`${what} edges both convex and concave`);
  let within:{min:(number|undefined)[];max:(number|undefined)[]}|undefined;
  if(o.within!==undefined){const w=optionsOf(o.within,['min','max','xMin','xMax','yMin','yMax','zMin','zMax'],`${what} edges within`),side=(corner:'min'|'max',end:string)=>w[corner]!==undefined?vector(w[corner]):['x','y','z'].map(a=>w[a+end]===undefined?undefined:number(w[a+end]));within={min:side('min','Min'),max:side('max','Max')};}
  return {...positions(o),...(along===undefined?{}:{parallel:direction(along,`${what} edges along`)}),...(across===undefined?{}:{perpendicular:direction(across,`${what} edges across`)}),...(bulges===undefined?{}:{convex:bulges}),
   ...(curve?{curve}:{}),...optional(o,'tolerance'),...optional(o,'angleTolerance'),...(within?{within}:{}),...(o.ofFace===undefined?{}:{ofFace:faceQuery(o.ofFace,what)})};
 }
 /** A fillet, chamfer, shell or draft: noted, and named in the expression where its result goes. */
 function feature(self:Shape,operation:'fillet'|'chamfer'|'shell'|'draft',args:Value[]):Shape{
  const what=`shape.${operation}`,line=source.slice(0,location).split('\n').length;
  const size=(v:Value)=>{const n=number(v);if(!(n>=.01&&n<=10000))fail(t('Fillet and chamfer sizes must be between 0.01 and 10000 mm'));return n;};
  if(operation==='draft'){
   const o=optionsOf(args[1],['face','neutralPlane','pullDir'],what),angle=number(args[0]);
   if(!(Math.abs(angle)>=.01&&Math.abs(angle)<=89))fail(t('The draft angle must be between 0.01 and 89 degrees, or negative to tilt the other way'));
   if(o.face===undefined)return unsupported(`${what} without a face`);
   features.push({operation,source:self.source,line,draft:{angle,faces:(Array.isArray(o.face)?o.face:[o.face]).map(f=>faceQuery(f,what)),...(o.neutralPlane===undefined?{}:{neutral:faceQuery(o.neutralPlane,what)}),...(o.pullDir===undefined?{}:{pull:direction(o.pullDir,`${what} pull direction`)})}});
  }else if(operation==='shell'){
   const o=optionsOf(args[1],['face','direction','closed'],what);if(o.direction!==undefined&&o.direction!=='inward'&&o.direction!=='outward')return unsupported(`${what} direction ${String(o.direction)}`);
   if((o.face===undefined)!==(o.closed===true))return unsupported(`${what} without an open face`);
   features.push({operation,source:self.source,wall:size(args[0]),open:o.face===undefined?[]:(Array.isArray(o.face)?o.face:[o.face]).map(f=>faceQuery(f,what)),...(o.direction==='outward'?{outward:true}:{}),line});
  }else if(Array.isArray(args[0])){
   const key=operation==='fillet'?'radius':'distance';if(!args[0].length)fail(t('Expected a bounded kernelCAD array'));
   features.push({operation,source:self.source,line,groups:args[0].map(g=>{const o=optionsOf(g,['edges',key],`${what} group`);return {size:size(o[key]),edges:edgeQuery(o.edges,what,self)};})});
  }else{
   if(plain(args[0])||operation==='fillet'&&args.length>2)return unsupported(`${what} with a radius that changes along the edge`);
   let leg:KcadFeature['leg'];
   if(args[2]!==undefined){
    const o=optionsOf(args[2],['distance2','angleDeg','face'],what);if((o.distance2===undefined)===(o.angleDeg===undefined))return unsupported(`${what} without one second leg`);
    // Without a face of its own, the first leg is measured on the face whose edges are bevelled.
    const on=o.face??(typeof args[1]==='string'?args[1]:plain(args[1])&&Object.keys(args[1]).length===1?args[1].face:undefined);if(on===undefined||Array.isArray(on))return unsupported(`${what} with two legs and no face to measure on`);
    leg={...(o.distance2!==undefined?{distance2:size(o.distance2)}:{angle:number(o.angleDeg)}),on:faceQuery(on,what)};
   }
   features.push({operation,source:self.source,line,groups:[{size:size(args[0]),edges:edgeQuery(args[1],what,self)}],...(leg?{leg}:{})});
  }
  if(features.length>64)fail(t('kernelCAD array limit exceeded'),undefined,'resource-limit');
  // Faces keep their middle only when every side is treated alike; holes placed on them afterwards need that.
  const groups=features.at(-1)!.groups,alike=operation!=='shell'&&operation!=='draft'&&groups?.length===1&&('all' in groups[0].edges||Object.keys(groups[0].edges).every(k=>['parallel','convex','tolerance','angleTolerance'].includes(k)));
  return shape(kcadFeatureName(features.length-1),self.color,undefined,alike?self.frame:undefined);
 }
 /** A hole, cutout or pad whose place only the exact solid tells: noted like a fillet. */
 function placed(self:Shape,place:NonNullable<KcadFeature['place']>):Shape{
  features.push({operation:place.pad?'pad':'cut',source:self.source,line:source.slice(0,location).split('\n').length,place});
  if(features.length>64)fail(t('kernelCAD array limit exceeded'),undefined,'resource-limit');
  return shape(kcadFeatureName(features.length-1),self.color,undefined,place.pad?undefined:self.frame);
 }
 const asQuery=(v:Value):KcadQuery=>v instanceof KcadQuery?v:unsupported('query argument');
 function queryCall(name:string,args:Value[],self?:KcadQuery):Value{
  const text=(v:Value)=>typeof v==='string'?v:unsupported(`query ${name} argument`),tree=(ast:KcadQueryTree)=>new KcadQuery('any',ast),kind=(v:Value)=>v===undefined?{}:{kind:KCAD_QUERY_KINDS.find(k=>k===v)??unsupported('query kind')};
  if(self){
   if(name==='asLenient')return new KcadQuery(self.target,self.ast,true);if(name==='toString')return queryText(self);
   if(name==='toJSON')return values({_kind:'kc.query',target:self.target,ast:self.ast,...(self.lenient?{lenient:true}:{})});
   if(name==='nth')return new KcadQuery(self.target,{op:'nthElement',query:self.ast,index:number(args[0])},self.lenient);
   const other=asQuery(args[0]).ast;return new KcadQuery(self.target,name==='minus'?{op:'subtraction',a:self.ast,b:other}:{op:name==='and'?'intersection':'union',queries:[self.ast,other]},self.lenient);
  }
  if(KCAD_QUERY_KINDS.some(k=>k===name))return kindQuery(name as 'face',args.map(asQuery));
  switch(name){
   case 'nothing':return tree({op:'nothing'});case 'everything':{const of=kind(args[0]).kind;return of?new KcadQuery(of,{op:'everything',kind:of}):unsupported('query kind');}
   case 'createdBy':case 'newSince':case 'derivedFrom':return tree({op:name,id:text(args[0]),...kind(args[1])});
   case 'ownedByPart':return tree({op:name,query:asQuery(args[0]).ast});case 'ownerPart':return new KcadQuery('part',{op:name,query:asQuery(args[0]).ast});
   case 'union':case 'intersection':{const all=args.map(asQuery);if(!all.length)return unsupported(`query ${name} of nothing`);return new KcadQuery(all[0].target,{op:name,queries:all.map(v=>v.ast)});}
   case 'subtraction':{const [a,b]=[asQuery(args[0]),asQuery(args[1])];return new KcadQuery(a.target,{op:name,a:a.ast,b:b.ast});}
   case 'containsPoint':return tree({op:name,query:{op:'nothing'},point:vector(args[0])});
   case 'closestTo':return tree({op:name,query:{op:'nothing'},point:vector(args[0]),...(args[1]===undefined?{}:{k:number(args[1])})});
   case 'geometryType':return tree({op:name,query:{op:'nothing'},geomType:text(args[0])});
   case 'withLabel':return tree({op:name,query:{op:'nothing'},label:text(args[0])});case 'withFeatureName':return tree({op:name,query:{op:'nothing'},name:text(args[0])});
   case 'nthElement':{const a=asQuery(args[0]);return new KcadQuery(a.target,{op:name,query:a.ast,index:number(args[1])});}
   case 'fromString':return tree({op:name,ref:text(args[0])});
   default:return unsupported(`query ${name}`);
  }
 }
 /** Values as JSON.stringify sees them. */
 const data=(v:Value):unknown=>v instanceof KcadQuery?data(queryCall('toJSON',[],v)):Array.isArray(v)?v.map(data):plain(v)?Object.fromEntries(Object.entries(v).map(([key,item])=>[key,data(item)])):v===undefined||v===null||['number','string','boolean'].includes(typeof v)?v:unsupported('JSON.stringify of a shape');
 /** The K-factors of the sheets of this script, by the expression of the blank. */
 const sheets=new Map<string,number>();
 function sheetMetal(args:Value[]):Shape{
  const o=optionsOf(args[1],['thickness','kFactor','faceLabels'],'sheetMetal');if(!(args[0] instanceof Sketch))return unsupported('sheetMetal of something other than a closed profile');
  const k=number(o.kFactor);if(!(k>=0&&k<=1))fail(t('The K-factor must be between 0 (inside) and 1 (outside).'));
  const blank=extruded(args[0],number(o.thickness),undefined,'sheetMetal');sheets.set(blank.source,k);return blank;
 }
 /** shape.bend({ atX | atY }, angle, radius): noted for the exact kernel, as the other features. */
 function bend(self:Shape,args:Value[]):Shape{
  const line=source.slice(0,location).split('\n').length;
  if(!plain(args[0])||Object.keys(args[0]).length!==1||args[0].atX===undefined&&args[0].atY===undefined)return unsupported('shape.bend at something other than { atX } or { atY }');
  const axis=args[0].atX!==undefined?'x' as const:'y' as const,at=number(args[0].atX??args[0].atY),angle=number(args[1]),radius=number(args[2]);
  let text=self.source,first=true;for(let m=KCAD_FEATURE.exec(text);m;m=KCAD_FEATURE.exec(text)){const before=features[Number(m[1])];if(before.bend)first=false;text=before.source;}
  const found=[...sheets].filter(([blank])=>text.includes(blank));if(found.length!==1)return unsupported('shape.bend of something other than one sheetMetal() blank');
  features.push({operation:'bend',source:self.source,line,bend:{axis,at,angle,radius,kFactor:found[0][1],first}});
  if(features.length>64)fail(t('kernelCAD array limit exceeded'),undefined,'resource-limit');
  return shape(kcadFeatureName(features.length-1),self.color);
 }
 function call(fn:Value,args:Value[]):Value{
  if(++depth>KCAD_IMPORT_LIMITS.callDepth)fail(t('kernelCAD call depth exceeded'),undefined,'resource-limit');try{
   if(fn instanceof Procedure){const local=new Scope(fn.scope);if(fn.node.id)local.values.set(fn.node.id.name,fn);fn.node.params.forEach((p:Ast,i:number)=>{if(p.type==='RestElement')bind(p.argument,args.slice(i),local);else bind(p,args[i],local);});if(fn.node.body.type!=='BlockStatement')return evaluate(fn.node.body,local);const result=block(fn.node.body.body,local);return result instanceof Returned?result.value:undefined;}
   if(!(fn instanceof Api))return unsupported('call target');const path=fn.path,self=fn.receiver;
   if(path.startsWith('Math.')){const functions:Record<string,(...x:number[])=>number>={sin:Math.sin,cos:Math.cos,tan:Math.tan,asin:Math.asin,acos:Math.acos,atan:Math.atan,atan2:Math.atan2,sqrt:Math.sqrt,cbrt:Math.cbrt,abs:Math.abs,floor:Math.floor,ceil:Math.ceil,round:Math.round,trunc:Math.trunc,sign:Math.sign,min:Math.min,max:Math.max,pow:Math.pow,hypot:Math.hypot,exp:Math.exp,log:Math.log,log2:Math.log2,log10:Math.log10,sinh:Math.sinh,cosh:Math.cosh,tanh:Math.tanh};const method=functions[path.slice(5)];if(!method)return unsupported(path);
    if((path==='Math.min'||path==='Math.max')&&args.some(a=>a instanceof UncertainBound)){
     const known=args.filter(a=>!(a instanceof UncertainBound)).map(extended),open=args.filter((a):a is UncertainBound=>a instanceof UncertainBound),low=path==='Math.min';
     const best=low?Math.min(...known):Math.max(...known);
     if(known.length&&open.every(u=>low?u.lower>=best:u.upper<=best))return best;
     return new UncertainBound(low?Math.min(best,...open.map(u=>u.lower)):Math.max(best,...open.map(u=>u.lower)),low?Math.min(best,...open.map(u=>u.upper)):Math.max(best,...open.map(u=>u.upper)));
    }
    return method(...args.map(extended));}
   if(path.startsWith('q.'))return queryCall(path.slice(2),args);if(path.startsWith('Query.'))return queryCall(path.slice(6),args,self as KcadQuery);
   switch(path){
    case 'JSON.stringify':if(args.length!==1)return unsupported('JSON.stringify options');return JSON.stringify(data(args[0]));
    case 'JSON.parse':{if(args.length!==1||typeof args[0]!=='string')return unsupported('JSON.parse options');let parsed:unknown;try{parsed=JSON.parse(args[0]);}catch{return fail(t('kernelCAD source threw an error'));}return values(parsed);}
    case 'spring':{
     // A round wire along an exact helix about the axis, square to it: the screw motion of what the axial plane cuts from it.
     const o=optionsOf(args[0],['length','coilRadius','wireRadius','turns','axis','endStyle','pointsPerTurn'],'spring'),[length,R,r,turns]=['length','coilRadius','wireRadius','turns'].map(k=>number(o[k])),axis=o.axis??'Z',pitch=length/turns;
     if(!(length>0&&r>0&&turns>0&&R>r))fail(t('Expected a kernelCAD spring with positive sizes and a wire thinner than its coil'));if(o.endStyle!==undefined&&o.endStyle!=='open'||!['X','Y','Z'].includes(axis as string))return unsupported('spring option endStyle or axis');
     const lean=Math.atan(pitch/(2*Math.PI*R));if(pitch*Math.cos(lean)<=2*r)return unsupported('spring whose coils touch');
     // Written as equal pieces of a third of a turn at most, so that one text serves them all. The straight steps
     // stand as far outside as inside the true curves, so that the wire keeps its volume.
     const pieces=Math.ceil(turns*3-1e-9),each=turns/pieces,steps=Math.max(2,Math.ceil(each*24-1e-9)),even=(angle:number)=>Math.sqrt(angle/Math.sin(angle)),out=even(2*Math.PI*each/steps),wire=r*even(Math.PI/10);if(pieces>400)return unsupported('spring with more than 133 turns');
     const cut=Array.from({length:20},(_,i)=>{const a=2*Math.PI*i/20,x=R+wire*Math.cos(a),y=-wire*Math.sin(a)*Math.sin(lean),z=wire*Math.sin(a)*Math.cos(lean);return [Math.hypot(x,y)*out-R,z-pitch*Math.atan2(y,x)/(2*Math.PI)];});
     const piece=screwPolyhedra(cut,{radius:R,pitch,turns:each,start:0},10),parts=Array.from({length:pieces},(_,i)=>i?`move([0, 0, ${exact(i*each*pitch)}], axisRotate([0, 0, 1], ${exact(i*each*360)}, ${piece}))`:piece),body=parts.length===1?piece:`union(${parts.join(', ')})`;
     return shape(axis==='Z'?body:axis==='X'?`axisRotate([0, 1, 0], 90, ${body})`:`axisRotate([1, 0, 0], -90, ${body})`);}
    case 'selectEdges':{if(!use.features)return unsupported('selectEdges');const of=asShape(args[0]);return new Selection(of,edgeQuery(args[1],'selectEdges',of));}
    case 'Array':{if(args.length!==1||typeof args[0]!=='number')return array([...args]);const n=args[0];if(!Number.isInteger(n)||n<0||n>KCAD_IMPORT_LIMITS.arrayItems)fail(t('kernelCAD array limit exceeded'),undefined,'resource-limit');return Array.from({length:n},()=>undefined);}
    case 'Number':return Number(args[0]);case 'String':return String(args[0]);case 'Number.isFinite':return typeof args[0]==='number'&&Number.isFinite(args[0]);case 'Array.isArray':return Array.isArray(args[0]);
    case 'Array.from':{const spec=args[0];if(!plain(spec)||typeof spec.length!=='number')return unsupported('Array.from source');const n=number(spec.length);if(n<0||n>KCAD_IMPORT_LIMITS.arrayItems)fail(t('kernelCAD array limit exceeded'),undefined,'resource-limit');return Array.from({length:n},(_,i)=>args[1]===undefined?undefined:call(args[1],[undefined,i]));}
    case 'Object.entries':if(!plain(args[0]))return unsupported('Object.entries source');return Object.entries(args[0]).map(([k,v])=>[k,v]);
    case 'Object.keys':if(!plain(args[0]))return unsupported('Object.keys source');return Object.keys(args[0]);
    case 'Object.values':if(!plain(args[0]))return unsupported('Object.values source');return Object.values(args[0]);
    case 'meta':if(!plain(args[0]))return unsupported('meta arguments');meta=args[0];return undefined;
    case 'presets':return undefined;
    case 'param':{const name=args[0];if(typeof name!=='string')return unsupported('param name');const value=Object.hasOwn(overrides,name)?overrides[name]:args[1];if(!['number','string','boolean'].includes(typeof value))return unsupported('param default');const opts=plain(args[2])?args[2]:undefined;if(typeof value==='number'&&opts&&(typeof opts.min==='number'&&value<opts.min||typeof opts.max==='number'&&value>opts.max))fail(t`kernelCAD parameter “${name}” is outside its declared range`);parameters[name]=value as number|string|boolean;return value;}
    case 'params':{if(!plain(args[0]))return unsupported('params declaration');const out=record();for(const [name,spec] of Object.entries(args[0])){const value=Object.hasOwn(overrides,name)?overrides[name]:plain(spec)?spec.default:spec;if(!['number','string','boolean'].includes(typeof value))return unsupported('params default');parameters[name]=value as number;out[name]=value;}return out;}
    case 'Promise.all':return args[0];case 'Promise.resolve':return args[0];
    case 'assembly':return new Assembly(typeof args[0]==='string'?args[0]:'model');
    case 'box':{
     // A negative size spans [size, 0] from the corner, as in OCCT; centred boxes use |size|.
     const [x,y,z]=args.slice(0,3).map(number);if(x===0||y===0||z===0)fail(t('Expected nonzero kernelCAD box dimensions'));const labels=args[4]===undefined?undefined:optionsOf(args[4],['faceLabels'],'box').faceLabels;const body=`box(${fmt(Math.abs(x))}, ${fmt(Math.abs(y))}, ${fmt(Math.abs(z))})`,size=[x,y,z],frame=args[3]===true?{min:size.map(v=>-Math.abs(v)/2),max:size.map(v=>Math.abs(v)/2)}:{min:size.map(v=>Math.min(0,v)),max:size.map(v=>Math.max(0,v))};const made=shape(args[3]===true?body:`move(${vec([x/2,y/2,z/2])}, ${body})`,undefined,undefined,frame);births.push(boxLabels(frame.min,frame.max,made.source));named(made.source,labels);return made;}
    case 'cylinder':{const h=number(args[0]),r=number(args[1]);if(h<=0||r<=0)fail(t('Expected positive kernelCAD cylinder dimensions'));if(plain(args[2]))unsupported('cylinder options in the segments argument');const labels=args[3]===undefined?undefined:optionsOf(args[3],['faceLabels'],'cylinder').faceLabels;
     // The source format ignores the segment count: its cylinder is always exact, so it keeps CAD Script's default (a true circle).
     const made=shape(`move([0, 0, ${fmt(h/2)}], cylinder(${fmt(r)}, ${fmt(h)}))`,undefined,undefined,{min:[-r,-r,0],max:[r,r,h]});named(made.source,labels);births.push({origin:made.source,labels:([['top',h,1],['bottom',0,-1]] as const).map(([side,z,sign])=>({owners:[],slot:`side:${side}`,patch:{kind:'plane' as const,origin:[0,0,z],normal:[0,0,sign]}}))});return made;}
    case 'sphere':{const r=number(args[0]);if(r<=0)fail(t('Expected a positive kernelCAD sphere radius'));return shape(`sphere(${fmt(r)}, ${KCAD_IMPORT_LIMITS.defaultSegments})`);}
    case 'torus':{const R=number(args[0]),r=number(args[1]);if(R<=r||r<=0)fail(t('Expected a kernelCAD torus with a positive tube inside its ring'));
     // Without a count the tube is an exact circle; with one it is an n-gon (first vertex at the
     // outer equator) revolved exactly. Only the tube is faceted, never the ring.
     if(args[2]===undefined)return shape(`torus(${fmt(R)}, ${fmt(r)})`);
     return shape(`revolve(${profile(new Sketch([circleContour(R,0,r,segments(args[2]))]))}, 360)`);}
    case 'extrudePolygon':{const points=list(args[0]).map(p=>vector(p,2)),d=number(args[1]);return extruded(new Sketch([points]),d,args[2],'extrudePolygon');}
    case 'extrudeRect':{const [w,h,d]=args.slice(0,3).map(number);return extruded(new Sketch([],undefined,`rectangle2d(${fmt(w)}, ${fmt(h)}, true)`),d,args[3],'extrudeRect');}
    case 'extrudeCircle':{const [r,d]=args.slice(0,2).map(number);return extruded(new Sketch([],undefined,`circle2d(${fmt(r)}, ${KCAD_IMPORT_LIMITS.defaultSegments})`),d,args[2],'extrudeCircle');}
    case 'sheetMetal':return sheetMetal(args);
    case 'path':return new PathBuilder();
    case 'union':{const all=args.flat().map(asShape);if(!all.length)fail(t('Expected kernelCAD solid geometry'));return all.length===1?all[0]:call(new Api('Shape.union',all[0]),all.slice(1));}
    case 'dfmSpec':case 'setCameraTarget':case 'setCameraDistance':case 'setRenderEnvironment':case 'animationView':warnings.add(t`Ignored kernelCAD metadata ${path}()`);return undefined;
    case 'spurGear':{const o=optionsOf(args[0],['module','teeth','faceWidth','bore','backlash','pressureAngle','faceLabels'],'spurGear'),width=number(o.faceWidth),bore=number(o.bore??0),gear=`spurGear2d(${fmt(number(o.module))}, ${fmt(number(o.teeth))}, ${fmt(number(o.pressureAngle??20))}, ${fmt(number(o.backlash??.05*number(o.module)))})`; // kernelCAD's default play
     if(!(width>0))fail(t('Expected a positive kernelCAD extrusion depth'));return shape(`extrudeProfile(${fmt(width)}, ${bore>0?`subtract2d(${gear}, circle2d(${fmt(bore/2)}, ${KCAD_IMPORT_LIMITS.defaultSegments}))`:gear})`);}
    case 'sketch.text':{
     if(typeof args[0]!=='string'||!args[0].trim())return unsupported('sketch.text content');const o=optionsOf(args[1],['size','align','position','rotation'],'sketch.text'),size=number(o.size),align=o.align===undefined?'left':String(o.align),[x,y]=o.position===undefined?[0,0]:vector(o.position,2);
     if(size<=0||!['left','center','right'].includes(align))fail(t('Invalid kernelCAD text size or alignment'));
     warnings.add(t('Text is drawn in CrispCAD’s own sans font; letter shapes and widths can differ from kernelCAD’s'));
     return new Sketch([],undefined,`move2d(${fmt(x)}, ${fmt(y)}, rotate2d(${fmt(number(o.rotation??0))}, text2d(${JSON.stringify(args[0])}, ${fmt(size)}, "sans", "${align}", "baseline", 1, 8)))`);}
    case 'rib':{const base=asShape(args[0]),line=list(args[1]).map(p=>vector(p,2)),o=optionsOf(args[2],['thickness','height','startZ'],'rib'),z=number(o.startZ??0);if(line.length<2||!(number(o.thickness)>0&&number(o.height)>0))fail(t('Invalid kernelCAD rib'));
     const edge=outline.strip(line,number(o.thickness));if(!edge)return unsupported('rib with a bend too sharp to mitre');
     return call(new Api('Shape.union',base),[shape(`move(${vec([0,0,z])}, extrudeProfile(${fmt(number(o.height))}, ${profile(new Sketch([edge]))}))`)]);}
    // helix(): the rail points as the source builds them, remembered as a helix for sweep(rail, {spine:'helix'}).
    case 'helix':{const o=optionsOf(args[0],['radius','pitch','turns','axis','pointsPerTurn','startAngle'],'helix'),radius=number(o.radius),pitch=number(o.pitch),turns=number(o.turns),perTurn=o.pointsPerTurn===undefined?32:number(o.pointsPerTurn),start=o.startAngle===undefined?0:number(o.startAngle),axis=o.axis===undefined?'Z':String(o.axis);
     if(!(radius>0&&pitch>0&&turns>0&&perTurn>=1))fail(t('Expected a kernelCAD helix with positive radius, pitch and turns'));if(axis!=='Z')return unsupported('helix axis other than Z');
     const count=Math.round(turns*perTurn)+1;if(count>4096)return unsupported('helix with more than 4,096 rail points');
     const rail=Array.from({length:count},(_,i)=>{const a=2*Math.PI*i/perTurn+start;return [radius*Math.cos(a),radius*Math.sin(a),pitch*i/perTurn];});helices.set(rail,{radius,pitch,turns,start});return rail;}
    case 'extrudeRoundedRect':{
     // Centred w × h profile swept along +Z; the radius is clamped below half the shorter side as in
     // the source format. axis 'x' maps (x, y, z) to (z, x, y), axis 'y' maps it to (x, z, -y).
     const [w,h,rIn,d]=args.slice(0,4).map(number),o=optionsOf(args[4],['axis','twistAngle','faceLabels'],'extrudeRoundedRect'),axis=o.axis===undefined?'z':o.axis;
     if(o.twistAngle!==undefined&&number(o.twistAngle)!==0)unsupported('extrudeRoundedRect twistAngle');if(axis!=='x'&&axis!=='y'&&axis!=='z')return unsupported(`extrudeRoundedRect axis ${String(axis)}`);
     if(w<=0||h<=0||d<=0||rIn<0)fail(t('Invalid kernelCAD rounded rectangle'));const r=Math.min(rIn,Math.min(w,h)/2*0.9999);
     const body=r===0?`extrudeProfile(${fmt(d)}, rectangle2d(${fmt(w)}, ${fmt(h)}, true))`:`extrudeProfile(${fmt(d)}, offset2d(${fmt(r)}, 1, ${KCAD_IMPORT_LIMITS.defaultSegments}, rectangle2d(${fmt(w-2*r)}, ${fmt(h-2*r)}, true)))`;
     return shape(axis==='z'?body:axis==='x'?`axisRotate([1, 1, 1], 120, ${body})`:`axisRotate([1, 0, 0], -90, ${body})`);}
    // Mask prisms: a polygon extruded by the span between two bounds, then turned onto its view.
    case 'prismSide':case 'prismSideY':case 'prismFront':case 'prismPlan':{const points=list(args[0]).map(p=>vector(p,2));if(points.length<3)fail(t('kernelCAD path needs at least three points'));
     const half=path==='prismSide'?(args[1]===undefined?1200:number(args[1])):0,[lo,hi]=path==='prismSide'?[-half,half]:[number(args[1]),number(args[2])];if(!(hi-lo>0))fail(t('Expected a positive kernelCAD extrusion depth'));
     const base=shape(`extrudeProfile(${fmt(hi-lo)}, ${profile(new Sketch([points]))})`);
     if(path==='prismPlan')return shape(`move(${vec([0,0,lo])}, ${base.source})`);
     const side=rotation(base,[1,0,0],90);
     if(path==='prismFront')return shape(`move(${vec([lo,0,0])}, ${rotation(side,[0,0,1],90).source})`);
     return shape(`move(${vec([0,hi,0])}, ${side.source})`);}
    case 'filletPolygon':{const points=list(args[0]).map(p=>vector(p,2)),r=number(args[1]),o=optionsOf(args[2],['segments'],'filletPolygon'),n=o.segments===undefined?8:Math.max(1,Math.min(64,Math.round(number(o.segments))));if(r<0)fail(t('Invalid kernelCAD fillet radius'));return filletCorners(points,r,n);}
   }
   if(self instanceof PathBuilder){const contours=self.contours,current=()=>{const c=contours.at(-1);if(!c?.length)fail(t('kernelCAD path needs moveTo first'));self.starts.at(-1)!.push(c.length-1);return c;};
    switch(path){
     case 'PathBuilder.moveTo':contours.push([[number(args[0]),number(args[1])]]);self.starts.push([]);self.tangent=undefined;return self;
     case 'PathBuilder.lineTo':{const c=current(),from=c.at(-1)!,to=[number(args[0]),number(args[1])];if(Math.hypot(to[0]-from[0],to[1]-from[1])>1e-12)self.tangent=[to[0]-from[0],to[1]-from[1]];c.push(to);return self;}
     case 'PathBuilder.threePointsArc':{const c=current(),from=c.at(-1)!,to=[number(args[0]),number(args[1])],mid=[number(args[2]),number(args[3])];c.push(...arc(from,to,mid));
      // Direction at the end: the chord turned by the angle the arc's middle sees.
      const u=[to[0]-from[0],to[1]-from[1]],a=[mid[0]-from[0],mid[1]-from[1]],b=[to[0]-mid[0],to[1]-mid[1]],turn=Math.atan2(a[0]*b[1]-a[1]*b[0],a[0]*b[0]+a[1]*b[1]),k=Math.cos(turn),q=Math.sin(turn);self.tangent=[u[0]*k-u[1]*q,u[0]*q+u[1]*k];return self;}
     case 'PathBuilder.spline':case 'PathBuilder.nurbsSegment':case 'PathBuilder.smoothSpline':{
      const c=current(),from=c.at(-1)!,kind=path.slice(12),pair=(v:Value)=>v===undefined?undefined:vector(v,2);let made:Curve|undefined,tangent:number[]|undefined;
      if(kind==='smoothSpline'){
       // A cubic whose inner control points lie a quarter of the chord from its ends: on the line before it (or +X
       // after a free start), and on the end direction (+X unless given).
       const o=optionsOf(args[2],['startTangent','endTangent'],kind),to=[number(args[0]),number(args[1])],reach=Math.hypot(to[0]-from[0],to[1]-from[1])/4,unit=(v:number[])=>{const l=Math.hypot(v[0],v[1]);return l>1e-9?v.map(x=>x/l):fail(t('Transform axis must be nonzero'));};
       const a=unit(pair(o.startTangent)??self.tangent??[1,0]),b=unit(pair(o.endTangent)??[1,0]);if(reach<1e-9)fail(t('A kernelCAD arc needs two different end points'));
       made=cubicCurve(from,[from[0]+a[0]*reach,from[1]+a[1]*reach],[to[0]-b[0]*reach,to[1]-b[1]*reach],to);tangent=b;
      }else{
       const points=list(args[0]).map(p=>vector(p,2)),o=optionsOf(args[1],kind==='spline'?['startTangent','endTangent','tension']:['degree','weights','knots'],`path.${kind}`);
       if(!points.length||Math.hypot(points[0][0]-from[0],points[0][1]-from[1])>1e-6)fail(t('A kernelCAD spline must start where the path is'));if(points.length>512)fail(t('kernelCAD array limit exceeded'),undefined,'resource-limit');
       const numbers=(v:Value)=>v===undefined?undefined:list(v).map(number);
       made=kind==='spline'?splineCurve(points,pair(o.startTangent),pair(o.endTangent)):nurbsCurve(points,o.degree===undefined?3:number(o.degree),numbers(o.weights),numbers(o.knots));
      }
      if(!made)return unsupported(`path.${kind} with these points`);
      // The next smoothSpline starts freely after a spline, as in the source format.
      c.push(...curvePoints(made));self.tangent=tangent;return self;}
     case 'PathBuilder.sagittaArc':case 'PathBuilder.bulgeArc':case 'PathBuilder.radiusArc':case 'PathBuilder.tangentArc':case 'PathBuilder.bezierTo':case 'PathBuilder.quadraticTo':case 'PathBuilder.ellipseArc':{
      const c=current(),from=c.at(-1)!,kind=path.slice(12);let made:outline.Segment|undefined;
      if(kind==='bezierTo'||kind==='quadraticTo')made=outline.bezier([from,...args.slice(0,kind==='bezierTo'?3:2).map(p=>vector(p,2))]);
      else{
       const to=[number(args[0]),number(args[1])];if(Math.hypot(to[0]-from[0],to[1]-from[1])<1e-9)fail(t('A kernelCAD arc needs two different end points'));
       if(kind==='tangentArc'){if(!self.tangent)fail(t('kernelCAD tangentArc needs a segment before it'));made=outline.tangentArc(from,to,self.tangent);}
       else if(kind==='ellipseArc'){const o=optionsOf(args[4],['rotationDeg','largeArc','clockwise'],'ellipseArc'),rx=number(args[2]),ry=number(args[3]);if(rx<=0||ry<=0)fail(t('Expected positive kernelCAD ellipse radii'));made=outline.ellipseArc(from,to,rx,ry,number(o.rotationDeg??0),o.largeArc===true,o.clockwise===true);}
       else made=kind==='sagittaArc'?outline.sagittaArc(from,to,number(args[2])):kind==='bulgeArc'?outline.bulgeArc(from,to,number(args[2])):outline.radiusArc(from,to,number(args[2]));
       if(!made)return fail(t('The radius of a kernelCAD radiusArc is smaller than half its chord'));}
      c.push(...made.points);self.tangent=made.tangent;return self;}
     case 'PathBuilder.ellipse':{const [cx,cy,rx,ry]=args.slice(0,4).map(number),o=optionsOf(args[4],['rotationDeg'],'ellipse');if(rx<=0||ry<=0)fail(t('Expected positive kernelCAD ellipse radii'));return new Sketch([outline.ellipse(cx,cy,rx,ry,number(o.rotationDeg??0),KCAD_IMPORT_LIMITS.defaultSegments)]);}
     case 'PathBuilder.slot':{const o=optionsOf(args[2],['width','centerDistance','length','angleDeg'],'slot'),width=number(o.width);if((o.length===undefined)===(o.centerDistance===undefined))fail(t('A kernelCAD slot takes either centerDistance or length'));const centres=o.length===undefined?number(o.centerDistance):number(o.length)-width;
      if(!(width>0&&centres>0))fail(t('Expected a kernelCAD slot longer than it is wide'));return new Sketch([outline.slot(number(args[0]),number(args[1]),width,centres,number(o.angleDeg??0))]);}
     case 'PathBuilder.label':{const points=contours.at(-1),start=self.starts.at(-1)?.at(-1),from=start===undefined?undefined:points?.[start],to=points?.at(-1);if(typeof args[0]==='string'&&from&&to)self.labels.push({name:args[0],from:[...from],to:[...to]});return self;}
     case 'PathBuilder.close':{const loops=contours.map((points,index)=>{const contour=points.slice(),starts=self.starts[index].slice();if(contour.length>1&&Math.hypot(contour[0][0]-contour.at(-1)![0],contour[0][1]-contour.at(-1)![1])<1e-9)contour.pop();else starts.push(contour.length-1);if(contour.length<3)fail(t('kernelCAD path needs at least three points'));if(starts.length<contour.length)edgeStarts.set(contour,starts);return contour;});if(!loops.length)fail(t('kernelCAD path needs moveTo first'));return new Sketch(loops,undefined,undefined,[...self.labels]);}
     case 'PathBuilder.circle':{const [cx,cy,r]=args.slice(0,3).map(number);if(r<=0)fail(t('Expected a positive kernelCAD circle radius'));
      // Without a segment count the source circle is exact: keep it a true circle2d (the contour only serves lofts).
      return new Sketch([circleContour(cx,cy,r,segments(args[3]))],args[3]===undefined?{cx,cy,r}:undefined);}
    }
    return unsupported(path.replace('PathBuilder.','path.'));
   }
   if(self instanceof Sketch){
    switch(path){
     // A sweep along an exact helix is a screw motion of the section (the source places it, then turns it
     // about Z while it rises pitch per turn). A transverse section (in XY, origin on the axis) is a twisted
     // extrusion; an axial one (x radial from the helix start point, y along the axis) is written as the
     // swept polyhedron, in pieces within the polyhedron limits.
     case 'Sketch.sweep':{const o=optionsOf(args[1],['spine','section','bendRadius','transitionMode','frenet','faceLabels'],'sweep'),helix=Array.isArray(args[0])?helices.get(args[0]):undefined;
      if(o.spine!=='helix'||!helix)return alongRail(self,args[0],o);
      const section=o.section===undefined?'axial':String(o.section),height=helix.pitch*helix.turns,deg=helix.start*180/Math.PI;
      if(section==='transverse')return shape(`axisRotate([0, 0, 1], ${fmt(deg)}, extrudeProfile(${fmt(height)}, ${profile(self)}, ${fmt(360*helix.turns)}, ${Math.min(4096,Math.max(1,Math.ceil(helix.turns*360)))}))`);
      if(section!=='axial')fail(t('Expected a kernelCAD sweep section of axial or transverse'));
      const sweepContours=self.ring?[circleContour(0,0,self.ring.outer,10),circleContour(0,0,self.ring.inner,10)]:self.circle?[circleContour(self.circle.cx,self.circle.cy,self.circle.r,12)]:self.expression?[]:self.contours;
      if(!sweepContours.length||sweepContours.some(c=>c.length<3||c.length>64))return unsupported('axial helix sweep of a profile with over 64 points or boolean expression');
      return shape(screwProfile(sweepContours,helix));}
     case 'Sketch.extrude':return extruded(self,number(args[0]),args[1],'extrude');
     case 'Sketch.translate':{const x=number(args[0]),y=number(args[1]);return reflectSketch(self,p=>[p[0]+x,p[1]+y],e=>`move2d(${fmt(x)}, ${fmt(y)}, ${e})`,c=>({...c,cx:c.cx+x,cy:c.cy+y}));}
     case 'Sketch.rotate':{const a=number(args[0]),[ox,oy]=args[1]===undefined?[0,0]:vector(args[1],2),c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180),turn=(x:number,y:number)=>[ox+(x-ox)*c-(y-oy)*s,oy+(x-ox)*s+(y-oy)*c];
      return reflectSketch(self,p=>turn(p[0],p[1]),e=>`move2d(${fmt(ox)}, ${fmt(oy)}, rotate2d(${fmt(a)}, move2d(${fmt(-ox)}, ${fmt(-oy)}, ${e})))`,k=>{const [cx,cy]=turn(k.cx,k.cy);return {...k,cx,cy};});}
     case 'Sketch.scale':{const f=number(args[0]),[ox,oy]=args[1]===undefined?[0,0]:vector(args[1],2);if(f<=0)fail(t('Expected a positive kernelCAD scale'));
      return reflectSketch(self,p=>[ox+(p[0]-ox)*f,oy+(p[1]-oy)*f],e=>`move2d(${fmt(ox*(1-f))}, ${fmt(oy*(1-f))}, scale2d(${fmt(f)}, ${fmt(f)}, ${e}))`,c=>({cx:ox+(c.cx-ox)*f,cy:oy+(c.cy-oy)*f,r:c.r*f}));}
     case 'Sketch.reflect':{const spec=typeof args[0]==='string'?{axis:args[0],offset:0}:plain(args[0])?args[0]:record(),axis=spec.axis,d=number(spec.offset??0);if(axis!=='x'&&axis!=='y')return unsupported('sketch.reflect axis');const x=axis==='y';
      return reflectSketch(self,p=>x?[2*d-p[0],p[1]]:[p[0],2*d-p[1]],e=>`move2d(${x?fmt(2*d):0}, ${x?0:fmt(2*d)}, scale2d(${x?-1:1}, ${x?1:-1}, ${e}))`,c=>x?{...c,cx:2*d-c.cx}:{...c,cy:2*d-c.cy});}
     case 'Sketch.offset':{const d=number(args[0]),o=optionsOf(args[1],['corners'],'offset'),corners=o.corners===undefined?'round':o.corners;if(corners!=='round'&&corners!=='sharp')return unsupported('offset corners');if(d===0)return self;
      if(self.circle){if(self.circle.r+d<=0)fail(t('The kernelCAD offset leaves nothing of the profile'));const c={...self.circle,r:self.circle.r+d};return new Sketch([circleContour(c.cx,c.cy,c.r,KCAD_IMPORT_LIMITS.defaultSegments)],c);}
      return new Sketch([],undefined,`offset2d(${fmt(d)}, ${corners==='round'?1:0}, ${KCAD_IMPORT_LIMITS.defaultSegments}, ${profile(self)})`);}
     case 'Sketch.union':case 'Sketch.subtract':case 'Sketch.intersect':{const others=args.flat();if(!others.length||!others.every(s=>s instanceof Sketch))return unsupported(`${path.slice(7)} of something other than sketches`);
      const centred=(q:Sketch)=>q.circle&&Math.hypot(q.circle.cx,q.circle.cy)<1e-9?q.circle.r:0,[outer,inner]=[self,others[0] as Sketch].map(centred),ring=path==='Sketch.subtract'&&others.length===1&&inner>0&&outer>inner?{outer,inner}:undefined;
      return new Sketch([],undefined,`${path.slice(7)}2d(${[self,...others as Sketch[]].map(profile).join(', ')})`,[],ring);}
     case 'Sketch.revolve':{const o=optionsOf(args[0],['angleDeg','symmetric','axis','faceLabels'],'revolve'),angle=o.angleDeg===undefined?360:number(o.angleDeg),body=`revolve(${profile(self)}, ${fmt(angle)}, ${KCAD_IMPORT_LIMITS.defaultSegments})`;
      if(o.axis!==undefined){
       // A full turn about a line of the sketch plane: distances from it across, heights along it.
       const line=optionsOf(o.axis,['through','direction'],'revolve axis'),[px,py]=vector(line.through??[0,0],2),d=vector(line.direction,2),l=Math.hypot(d[0],d[1]);if(angle!==360||l<1e-12)return unsupported('part turn about a given axis');
       const [a,b]=[d[0]/l,d[1]/l];if(self.expression||!self.contours.length)return unsupported('revolve of a combined profile about a given axis');
       const side=self.contours.flat().map(([x,y])=>(x-px)*b-(y-py)*a),sign=Math.min(...side)<-1e-9?-1:1;if(sign<0&&Math.max(...side)>1e-9)return unsupported('revolve of a profile that crosses its axis');
       // Columns: across the axis in the sketch plane, out of it, along the axis; then the point on the axis.
       return shape(`affine([${[sign*b,0,a,px,-sign*a,0,b,py,0,-sign,0,0].map(fmt).join(', ')}], revolve(affine2d(${[sign*b,-sign*a,-sign*(px*b-py*a),a,b,-(px*a+py*b)].map(fmt).join(', ')}, ${profile(self)}), 360, ${KCAD_IMPORT_LIMITS.defaultSegments}))`);
      }return shape(o.symmetric===true&&angle!==360?`axisRotate([0, 0, 1], ${fmt(-angle/2)}, ${body})`:body);}
     case 'Sketch.loft':{const others=Array.isArray(args[0])?args[0]:[args[0]],o=optionsOf(args[1],['spacing','planes','ruled','startPoint','endPoint','twistCenter'],'loft'),spacing=o.spacing===undefined?10:number(o.spacing),sections=[self,...others];
      // Two rings: the loft of their outsides less the loft of their insides, both cones.
      if(sections.length===2&&o.planes===undefined&&o.startPoint===undefined&&o.endPoint===undefined&&sections.every(s=>s instanceof Sketch&&s.ring)){const [a,b]=(sections as Sketch[]).map(s=>s.ring!),cone=(p:number,q:number)=>`frustum(${fmt(p)}, ${fmt(q)}, ${fmt(spacing)})`;return shape(`move([0, 0, ${fmt(spacing/2)}], subtract(${cone(a.outer,b.outer)}, ${cone(a.inner,b.inner)}))`);}
      if(!sections.every(s=>s instanceof Sketch&&s.contours.length===1))return unsupported('loft sections');
      // Planes: all XY, all YZ or all XZ, one per section (or one per added section, with the base at the origin).
      // A section on plane P at origin o is o + u·xDir + v·yDir (XY: X, Y; YZ: Y, Z; XZ: X, Z). The loft is
      // written in a frame whose Z is the planes' normal and turned into place: (a, b, c) is
      // (Y, Z, X) for YZ and (X, Z, -Y) for XZ.
      let turns=sections.map(()=>0);const about=o.twistCenter===undefined?[0,0]:vector(o.twistCenter,2),turned=([x,y]:number[],degrees:number)=>{if(!degrees)return [x,y];const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),u=x-about[0],v=y-about[1];return [about[0]+u*c-v*s,about[1]+u*s+v*c];};
      let kind='XY',origins=sections.map((_,i)=>[0,0,i*spacing]);if(o.planes!==undefined){const planes=list(o.planes).map(p=>{if(!plain(p)||!['XY','YZ','XZ'].includes(p.plane as string)||Object.keys(p).some(k=>!['plane','origin','rotationDeg'].includes(k)))return unsupported('loft plane options');return {plane:p.plane as string,origin:p.origin===undefined?[0,0,0]:vector(p.origin),turn:p.rotationDeg===undefined?0:number(p.rotationDeg)};});
       // A section may be turned in its own plane, about the sketch origin or a given point of it.
       if(planes.length===sections.length)turns=planes.map(p=>p.turn);else if(planes.length===sections.length-1)turns=[0,...planes.map(p=>p.turn)];
       if(new Set(planes.map(p=>p.plane)).size>1)return unsupported('loft through planes of different orientations');kind=planes[0]?.plane??'XY';
       if(planes.length===sections.length)origins=planes.map(p=>p.origin);else if(planes.length===sections.length-1)origins=[[0,0,0],...planes.map(p=>p.origin)];else return unsupported('loft plane count');}
      const local=(u:number,v:number,[x,y,z]:number[])=>kind==='XY'?[u+x,v+y,z]:kind==='YZ'?[u+y,v+z,x]:[u+x,v+z,-y];
      const place=(body:string)=>kind==='XY'?body:kind==='YZ'?`axisRotate([1, 1, 1], 120, ${body})`:`axisRotate([1, 0, 0], 90, ${body})`;
      let rings=(sections as Sketch[]).map((s,i)=>s.contours[0].map(p=>{const [x,y]=turned(p,turns[i]);return local(x,y,origins[i]);}));
      // Curved outlines: the source's loft pairs whole edges (an arc with the side it meets), not our points on
      // them. With as many edges in every section they are paired here, each pair divided alike.
      const starts=(sections as Sketch[]).map(s=>edgeStarts.get(s.contours[0]));
      let paired=false;
      const round=(sections as Sketch[]).map(s=>!!s.circle);
      if(starts.some(Boolean)||round.some(Boolean)&&!round.every(Boolean)){
       // A circle is one edge, closed at its first point.
       const edges=rings.map((r,i)=>round[i]?[0]:starts[i]??r.map((_,k)=>k));
       if(edges.every(e=>e.length===edges[0].length)){if(edges[0].length>1){rings=pairedEdges(rings,edges);paired=true;}}
       else{const cut=cutAtCorners(rings,edges);if(cut){rings=pairedEdges(cut.rings,cut.starts,cut.at,rings.map(r=>r.length));paired=true;}}
      }
      const smooth=o.ruled!==true&&sections.length>2;
      // Point ends, or sections that are not stacked in one direction (a profile turning back, as in a
      // lathed rim): CAD Script's loft needs neither, so the ruled loft is written as its polyhedron.
      const heights=rings.map(r=>r[0][2]),stacked=heights.every((h,i)=>i===0||h>heights[i-1])||heights.every((h,i)=>i===0||h<heights[i-1]);
      if(o.startPoint!==undefined||o.endPoint!==undefined||!stacked){
       if(smooth)return unsupported('smooth loft with point ends or sections out of order');
       const ends=[o.startPoint,o.endPoint].map(p=>{if(p===undefined)return undefined;const [x,y,z]=vector(p);return kind==='XY'?[x,y,z]:kind==='YZ'?[y,z,x]:[x,z,-y];});
       return shape(place(loftMesh(rings,ends[0],ends[1])));}
      if(paired)return shape(place(`${smooth?'smoothLoft':'loft'}([${rings.map(r=>`[${r.map(p=>vec(p)).join(', ')}]`).join(', ')}])`));
      if(new Set(rings.map(r=>r.length)).size!==1){
       // Different point counts: matched as the source format's loft (OpenCASCADE's ThruSections) matches
       // them, by the polar rule; the matched sections are then joined vertex by vertex.
       const matched=compatibleSections(rings as [number,number,number][][]);if(!matched)return unsupported('loft sections with different point counts that the polar rule cannot match');
       rings=matched.map(r=>r.map(p=>[...p]));
       return shape(place(`${smooth?'smoothLoft':'loft'}([${rings.map(r=>`[${r.map(p=>vec(p)).join(', ')}]`).join(', ')}])`));}
      // kernelCAD lofts are smooth unless ruled: true; through two sections both are the ruled loft.
      // Its loft (OpenCASCADE's ThruSections) re-starts each section at the vertex and direction
      // closest to the previous one: CAD Script's pairing "closest" (document version 46).
      // Sections whose pairing is a (near) tie keep every digit, so the written program pairs them
      // as the source's numbers do; all others are rounded as usual.
      const rounded=rings.map(r=>r.map(p=>p.map(v=>Number(fmt(v)))));
      const tie=JSON.stringify(closestLoftOrders(rings as [number,number,number][][]))!==JSON.stringify(closestLoftOrders(rounded as [number,number,number][][]));
      return shape(place(`${smooth?'smoothLoft':'loft'}([${rings.map(r=>`[${r.map(p=>tie?`[${p.map(exact).join(', ')}]`:vec(p)).join(', ')}]`).join(', ')}], {pairing: "closest"})`));}
    }
    return unsupported(path.replace('Sketch.','sketch.'));
   }
   if(self instanceof Shape){
    switch(path){
     case 'Shape.translate':{const v=Array.isArray(args[0])?vector(args[0]):[0,1,2].map(i=>number(args[i]??0));return shape(`move(${vec(v)}, ${self.source})`,self.color,undefined,self.frame&&{min:self.frame.min.map((m,i)=>m+v[i]),max:self.frame.max.map((m,i)=>m+v[i])});}
     case 'Shape.rotate':return rotation(self,vector(args[0]),deg(args[1]),args[2]);
     case 'Shape.rotateX':return rotation(self,[1,0,0],deg(args[0]),args[1]);
     case 'Shape.rotateY':return rotation(self,[0,1,0],deg(args[0]),args[1]);
     case 'Shape.rotateZ':return rotation(self,[0,0,1],deg(args[0]),args[1]);
     case 'Shape.alongAxis':{const a=vector(args[0]),l=Math.hypot(...a);if(l<1e-12)fail(t('Transform axis must be nonzero'));const [x,y,z]=a.map(v=>v/l);if(z>1-1e-12)return self;if(z<-1+1e-12)return rotation(self,[1,0,0],180);return rotation(self,[-y,x,0],Math.acos(z)*180/Math.PI);}
     case 'Shape.scale':{const v=Array.isArray(args[0])?vector(args[0]):args.length>=3?args.slice(0,3).map(number):Array(3).fill(number(args[0]));if(v.every(x=>x===1))return self;return shape(`scale(${vec(v)}, ${self.source})`,self.color);}
     case 'Shape.color':if(typeof args[0]!=='string')return unsupported('color value');return shape(self.source,args[0],self.op,self.frame);
     case 'Shape.union':case 'Shape.subtract':case 'Shape.intersect':{const others=args.flat().map(asShape);if(!others.length)return self;const kind=path.slice(6) as 'union'|'subtract'|'intersect';
      // union(union(a, b), c) is union(a, b, c) and subtract(subtract(a, b), c) is subtract(a, b, c):
      // keep chains flat. Unions also absorb union operands.
      if(kind==='intersect')return shape(`intersect(${[self,...others].map(s=>s.source).join(', ')})`,self.color);
      const head=self.op?.kind===kind?self.op.items:[self.source],tail=others.flatMap(o=>kind==='union'&&o.op?.kind==='union'?o.op.items:[o.source]),items=[...head,...tail];
      return shape(`${kind}(${items.join(', ')})`,self.color,{kind,items});}
     case 'Shape.hole':case 'Shape.holes':case 'Shape.threadedHole':{
      // Holes on a named face of a box or cylinder (translated, not turned): (u, v) from the centre of the
      // face's outer boundary, top/bottom u=+X v=+Y, front/back u=+X v=+Z, left/right u=+Y v=+Z.
      const what=path.slice(6),side=faceFrame(self,args[0]);
      const shared=['diameter','depth','name','counterbore','countersink','drillPoint','thread','upToFace','enabled'],o=optionsOf(args[1],path==='Shape.hole'?['u','v','at',...shared]:path==='Shape.holes'?['positions',...shared]:['u','v','spec','depth','name','modeled'],what);
      const kind=what==='holes'?'holes':'hole',owners=[`${kind}${++ordinals[kind]}`,...(typeof o.name==='string'?[o.name]:[])];
      if(o.enabled===false)return self;if(o.enabled!==undefined&&o.enabled!==true)return unsupported(`${what} option enabled`);
      const positions=path==='Shape.holes'?list(o.positions).map(p=>{if(!plain(p))return unsupported('holes position');return [number(p.u??0),number(p.v??0)];}):[[number(o.u??0),number(o.v??0)]];
      let d:number;
      if(path==='Shape.threadedHole'||o.thread!==undefined&&o.thread!==false){
       // Tapped: the bore is the thread's minor diameter; the groove itself is not cut here.
       const spec=path==='Shape.threadedHole'?/^M(\d+(?:\.\d+)?)(?:x(\d+(?:\.\d+)?))?$/.exec(String(o.spec)):null,given=plain(o.thread)?o.thread:record();
       if(path==='Shape.threadedHole'&&!spec)return unsupported(`thread ${String(o.spec)}`);if(o.modeled===true||given.modeled===true)return unsupported('modelled thread in a hole');
       d=spec?Number(spec[1]):number(o.diameter);const coarse=(THREADS as Record<string,{pitch:number}|undefined>)[`M${d}`]?.pitch,pitch=spec?.[2]?Number(spec[2]):given.pitch===undefined?coarse:number(given.pitch);
       if(!pitch)return unsupported(`thread pitch of M${d}`);d-=1.0825*pitch;warnings.add(t('Tapped holes are drilled to the thread’s minor diameter; the thread itself is not modelled'));
      }else d=number(o.diameter);
      if(!(d>0))fail(t('Expected a positive kernelCAD hole diameter'));
      const through=o.upToFace===undefined&&(o.depth===undefined||o.depth==='through'),given=through||o.upToFace!==undefined?undefined:number(o.depth);if(given!==undefined&&!(given>0))fail(t('Expected a positive kernelCAD hole depth'));
      const spec:HoleSpec={diameter:d};
      if(o.counterbore!==undefined){const c=optionsOf(o.counterbore,['diameter','depth'],'counterbore'),D=number(c.diameter),deep=number(c.depth);if(!(D>d&&deep>0))fail(t('A kernelCAD counterbore must be wider than its hole'));spec.counterbore={diameter:D,depth:deep};}
      if(o.countersink!==undefined){const c=optionsOf(o.countersink,['diameter','angleDeg'],'countersink'),D=number(c.diameter),slope=Math.tan(number(c.angleDeg??90)*Math.PI/360);if(!(D>d&&slope>0))fail(t('A kernelCAD countersink must be wider than its hole'));spec.countersink={diameter:D,slope};}
      if(o.drillPoint!==undefined&&o.drillPoint!==false){if(given===undefined)fail(t('A kernelCAD drill point needs a numeric depth'));const c=o.drillPoint===true?record():optionsOf(o.drillPoint,['angleDeg'],'drillPoint');spec.tip=d/2/Math.tan(number(c.angleDeg??118)*Math.PI/360);}
      if(deferred(self,what,args[0],!!side&&o.at===undefined&&o.upToFace===undefined)){
       const at=o.at===undefined?undefined:plain(o.at)?(()=>{const p=optionsOf(o.at,['angleDeg','z'],'hole at');return {angle:number(p.angleDeg),z:number(p.z)};})():vector(o.at);
       return placed(self,{face:faceQuery(args[0],what),owners,hole:spec,...(at?{at}:{positions}),...(given!==undefined?{depth:given}:{}),...(o.upToFace===undefined?{}:{upTo:faceQuery(o.upToFace,what)})});
      }
      const {frame,n,sign,ua,va}=side!,extent=frame.max[n]-frame.min[n],depth=given??extent;
      // Cutters are made along Z with the entry face at 0 and the body below, then turned onto the face.
      const deep=Math.min(depth,extent),tools=holeTools(spec,deep,1,depth>=extent?1:0),into=[0,0,0];into[n]=-sign;
      const cutters=positions.flatMap(([u,v])=>{const c=[0,0,0];c[ua]=(frame.min[ua]+frame.max[ua])/2+u;c[va]=(frame.min[va]+frame.max[va])/2+v;c[n]=sign>0?frame.max[n]:frame.min[n];
       if(c[ua]<frame.min[ua]||c[ua]>frame.max[ua]||c[va]<frame.min[va]||c[va]>frame.max[va])fail(t('kernelCAD hole centre lies off its face'));
       const made=tools.map(tool=>`move(${vec(c)}, ${outward(n,sign,tool)})`);births.push({origin:made[0],labels:holeLabels(spec,owners,c,into,deep,depth>=extent)});return made;});
      const items=[...(self.op?.kind==='subtract'?self.op.items:[self.source]),...cutters];
      return shape(`subtract(${items.join(', ')})`,self.color,{kind:'subtract',items},frame);}
     case 'Shape.cutout':case 'Shape.pad':{
      // A closed profile in the face's frame, cut inwards or grown outwards. x runs along hole u; on bottom,
      // back and left y runs against hole v.
      const pad=path==='Shape.pad',what=path.slice(6),s=args[0],o=optionsOf(args[1],['face','depth','name','enabled','upToFace'],what);if(!(s instanceof Sketch))return unsupported(`${what} of something other than a closed profile`);
      const owners=pad?[]:[`cutout${++ordinals.cutout}`,...(typeof o.name==='string'?[o.name]:[])];
      if(o.enabled===false)return self;if(o.enabled!==undefined&&o.enabled!==true)return unsupported(`${what} option enabled`);
      const side=faceFrame(self,o.face),through=!pad&&o.upToFace===undefined&&(o.depth===undefined||o.depth==='through'),given=through||o.upToFace!==undefined?undefined:number(o.depth);if(given!==undefined&&!(given>0))fail(t('Expected a positive kernelCAD hole depth'));
      if(deferred(self,what,o.face,!!side&&o.upToFace===undefined))return placed(self,{face:faceQuery(o.face,what),owners,profile:profile(s),outlines:s.expression?[]:s.contours,...(pad?{pad}:{}),...(given!==undefined?{depth:given}:{}),...(o.upToFace===undefined?{}:{upTo:faceQuery(o.upToFace,what)})});
      const {frame,n,sign,ua,va}=side!,extent=frame.max[n]-frame.min[n],depth=given??extent+1;
      const c=[0,0,0];c[ua]=(frame.min[ua]+frame.max[ua])/2;c[va]=(frame.min[va]+frame.max[va])/2;c[n]=sign>0?frame.max[n]:frame.min[n];
      // x, y and the outward normal form a right-handed frame for every face, which is why y turns round on three.
      const body=`extrudeProfile(${fmt(depth+(pad?.01:1))}, ${profile(s)})`,tool=`move(${vec(c)}, ${outward(n,sign,`move(${vec([0,0,pad?-.01:-depth])}, ${body})`)})`;
      if(pad)return shape(`union(${[...(self.op?.kind==='union'?self.op.items:[self.source]),tool].join(', ')})`,self.color);
      const normal=[0,0,0];normal[n]=sign;const {u}=faceDirections(normal),y=[normal[1]*u[2]-normal[2]*u[1],normal[2]*u[0]-normal[0]*u[2],normal[0]*u[1]-normal[1]*u[0]];
      if(!s.expression)births.push({origin:tool,labels:cutoutLabels(owners,s.contours,c,u,y,normal.map(v=>-v),Math.min(depth,extent),depth>=extent)});
      const items=[...(self.op?.kind==='subtract'?self.op.items:[self.source]),tool];return shape(`subtract(${items.join(', ')})`,self.color,{kind:'subtract',items},frame);}
     case 'Shape.fillet':case 'Shape.chamfer':case 'Shape.shell':case 'Shape.draft':if(!use.features)return unsupported(path.replace('Shape.','shape.'));return feature(self,path.slice(6) as 'fillet',args);
     case 'Shape.bend':if(!use.features)return unsupported('shape.bend');return bend(self,args);
     case 'Shape.flattenPattern':return unsupported('shape.flattenPattern (leave it out: sheetmetal flat unfolds the converted part)');
     case 'Shape.finish':{const o=plain(args[1])?args[1]:record();warnings.add(t`Ignored kernelCAD metadata ${path.slice(6)}()`);return typeof o.color==='string'?shape(self.source,o.color,self.op,self.frame):self;}
     case 'Shape.mirror':return shape(`union(${self.source}, ${reflected(self,mirrorPlane(args[0],'mirror'))})`,self.color);
     case 'Shape.reflect':return shape(reflected(self,mirrorPlane(args[0],'reflect')),self.color);
     case 'Shape.patternLinear':case 'Shape.patternGrid':case 'Shape.patternCircular':{
      const copies:string[]=[],place=(v:number[])=>copies.push(v.every(x=>x===0)?self.source:`move(${vec(v)}, ${self.source})`),count=(v:Value)=>{const n=number(v);if(!Number.isInteger(n)||n<1)fail(t('Expected a whole kernelCAD pattern count'));return n;};
      const row=(v:Value)=>{const o=optionsOf(v,['count','direction','spacing'],'pattern'),d=vector(o.direction),s=number(o.spacing);return {n:count(o.count),step:d.map(x=>x*s)};};
      if(path==='Shape.patternLinear'){const {n,step}=row(args[0]);for(let i=0;i<n;i++)place(step.map(x=>x*i));}
      else if(path==='Shape.patternGrid'){const o=optionsOf(args[0],['x','y'],'patternGrid'),x=row(o.x),y=row(o.y);for(let i=0;i<x.n;i++)for(let k=0;k<y.n;k++)place(x.step.map((v,a)=>v*i+y.step[a]*k));}
      else{const o=optionsOf(args[0],['count','axis','angleDeg','pivot'],'patternCircular'),n=count(o.count),axes:Record<string,number[]>={X:[1,0,0],Y:[0,1,0],Z:[0,0,1],'-X':[-1,0,0],'-Y':[0,-1,0],'-Z':[0,0,-1]},axis=typeof o.axis==='string'?axes[o.axis]??unsupported('pattern axis'):vector(o.axis),total=number(o.angleDeg??360);
       for(let i=0;i<n;i++)copies.push(i?rotation(self,axis,total/n*i,o.pivot).source:self.source);}
      return copies.length===1?self:shape(`union(${copies.join(', ')})`,self.color,{kind:'union',items:copies});}
     // The half space of a plane as a block far larger than any part within the CAD Script limits.
     case 'Shape.splitByPlane':{const n=vector(args[0]),l=Math.hypot(...n),d=number(args[1]);if(l<1e-12)fail(t('Transform axis must be nonzero'));const u=n.map(v=>v/l),size=20000,block=shape(`move([0, 0, ${size/2}], box(${size}, ${size}, ${size}))`);
      const half=`move(${vec(u.map(v=>v*d/l))}, ${(call(new Api('Shape.alongAxis',block),[u]) as Shape).source})`;
      return [shape(`intersect(${self.source}, ${half})`,self.color),shape(`subtract(${self.source}, ${half})`,self.color)];}
     case 'Shape.split':{const other=asShape(args[0]),o=optionsOf(args[1],['keep'],'split');if(o.keep==='intersection')return shape(`intersect(${self.source}, ${other.source})`,self.color);if(o.keep==='a_only')return shape(`subtract(${self.source}, ${other.source})`,self.color);if(o.keep==='b_only')return shape(`subtract(${other.source}, ${self.source})`,other.color);return unsupported('shape.split that keeps all parts');}
     case 'Shape.recenter':{const o=optionsOf(args[0],['x','y','z'],'recenter'),b=certainBounds(self,'shape.recenter');return call(new Api('Shape.translate',self),['x','y','z'].map((k,i)=>o[k]===false?0:-(b.min[i]+b.max[i])/2));}
     case 'Shape.seatOnFloor':{const o=optionsOf(args[0],['center'],'seatOnFloor'),b=certainBounds(self,'shape.seatOnFloor'),c=o.center!==false;return call(new Api('Shape.translate',self),[c?-(b.min[0]+b.max[0])/2:0,c?-(b.min[1]+b.max[1])/2:0,-b.min[2]]);}
     case 'Shape.boundingBox':{
      // Evaluated at conversion time from the converted part: exact bounds of the modelled solid
      // (true circles, cylinders and spheres), which is what { exact: true } asks for.
      const o=optionsOf(args[0],['exact'],'boundingBox');if(o.exact!==true)return unsupported('shape.boundingBox without { exact: true } (padded kernel bounds)');
      if(KCAD_FEATURE.test(self.source))return unsupported('shape.boundingBox after a fillet, chamfer, shell or draft');
      let tree;try{tree=compileCode({version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',parameters:{},source:programSource(self.source)}).shape;}catch{return unsupported('shape.boundingBox of a part over the CAD Script limits');}
      // A side that is not guaranteed (a cutter reaching it, an intersection) becomes a marker that
      // refuses conversion only when the script actually reads it.
      const b=shapeBoundsBySide(tree),side=(v:number|undefined,lower:number,upper:number):Value=>v===undefined?new UncertainBound(lower,upper):Number(fmt(v)),both=(f:(lo:number,hi:number)=>number)=>b.min.map((lo,i)=>lo===undefined||b.max[i]===undefined?new UncertainBound(-Infinity,Infinity):Number(fmt(f(lo,b.max[i]!))));
      const box=record();box.min=b.min.map((v,i)=>side(v,b.limit.min[i],Infinity));box.max=b.max.map((v,i)=>side(v,-Infinity,b.limit.max[i]));box.size=both((lo,hi)=>hi-lo);box.center=both((lo,hi)=>(lo+hi)/2);return box;}
     case 'Shape.name':case 'Shape.label':case 'Shape.material':case 'Shape.tag':case 'Shape.datum':case 'Shape.tolerance':case 'Shape.dimension':warnings.add(t`Ignored kernelCAD metadata ${path.slice(6)}()`);return self;
    }
    return unsupported(path.replace('Shape.','shape.'));
   }
   const patchFrame=(patch:KcadBirth['labels'][number]['patch']):{origin:Vec3;axis:Vec3}|undefined=>{
    switch(patch.kind){
     case 'cylinder':case 'cone':{
      const mid=(patch.from+patch.to)/2;
      return {origin:[patch.origin[0]+patch.axis[0]*mid,patch.origin[1]+patch.axis[1]*mid,patch.origin[2]+patch.axis[2]*mid],axis:[patch.axis[0],patch.axis[1],patch.axis[2]]};
     }
     case 'disc':case 'plane':return {origin:[patch.origin[0],patch.origin[1],patch.origin[2]],axis:[patch.normal[0],patch.normal[1],patch.normal[2]]};
     case 'circle':return {origin:[patch.center[0],patch.center[1],patch.center[2]],axis:[patch.axis[0],patch.axis[1],patch.axis[2]]};
     case 'segment':{
      const dx=patch.b[0]-patch.a[0],dy=patch.b[1]-patch.a[1],dz=patch.b[2]-patch.a[2],len=Math.hypot(dx,dy,dz);
      if(len<1e-12)return undefined;
      return {origin:[(patch.a[0]+patch.b[0])/2,(patch.a[1]+patch.b[1])/2,(patch.a[2]+patch.b[2])/2],axis:[dx/len,dy/len,dz/len]};
     }
     case 'prism':{
      const mid=(patch.from+patch.to)/2;
      return {origin:[patch.origin[0]+patch.axis[0]*mid,patch.origin[1]+patch.axis[1]*mid,patch.origin[2]+patch.axis[2]*mid],axis:[patch.axis[0],patch.axis[1],patch.axis[2]]};
     }
    }
   };
   const unwrapFeatures=(source:string):{baseSource:string;applied:KcadFeature[]}=>{
    const applied:KcadFeature[]=[],seen=new Set<number>();
    let cur=source,guard=0;
    while(KCAD_FEATURE.test(cur)&&guard++<32){
     cur=cur.replace(/\bkcadFeature_(\d+)\b/g,(full,idxStr)=>{
      const i=Number(idxStr),feat=features[i];
      if(!feat||seen.has(i))return full;
      seen.add(i);applied.push(feat);
      return feat.source;
     });
    }
    return {baseSource:cur,applied};
   };
   const resolveTopologyOrigin=(ref:string,partShape:Shape):{origin:Vec3;axis:Vec3}|undefined=>{
    const trimmed=ref.trim();
    const canonical=/^(?:@kc\[[^/\]]+\/face\/)?(top|bottom|front|back|left|right|center)\]?$/i.exec(trimmed);
    const innerMatch=/^(?:@kc\[[^/\]]+\/face\/|(?:[A-Za-z][\w-]*)\.)?(inner-(?:top|bottom|front|back|left|right)|cavity|inner-floor)\]?$/i.exec(trimmed);
    if(canonical||innerMatch){
     const {baseSource,applied}=unwrapFeatures(partShape.source);
     if(!KCAD_FEATURE.test(baseSource)){
      let tree;try{tree=compileCode({version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',parameters:{},source:programSource(baseSource)}).shape;}catch{tree=undefined;}
      if(tree){
       const b=shapeBoundsBySide(tree);
       if(!b.min.some(v=>v===undefined)&&!b.max.some(v=>v===undefined)){
        const min=[...(b.min as Vec3)] as Vec3,max=[...(b.max as Vec3)] as Vec3;
        const shells=applied.filter(f=>f.operation==='shell'&&typeof f.wall==='number'&&f.wall>0);
        for(const sh of shells){
         if(sh.outward){
          const openSides=new Set((sh.open??[]).map(q=>'side' in q?q.side:undefined));
          if(!openSides.has('left'))min[0]-=sh.wall!;
          if(!openSides.has('right'))max[0]+=sh.wall!;
          if(!openSides.has('front'))min[1]-=sh.wall!;
          if(!openSides.has('back'))max[1]+=sh.wall!;
          if(!openSides.has('bottom'))min[2]-=sh.wall!;
          if(!openSides.has('top'))max[2]+=sh.wall!;
         }
        }
        const cx=(min[0]+max[0])/2,cy=(min[1]+max[1])/2,cz=(min[2]+max[2])/2;
        if(canonical){
         switch(canonical[1].toLowerCase()){
          case 'top':return {origin:[cx,cy,max[2]],axis:[0,0,1]};
          case 'bottom':return {origin:[cx,cy,min[2]],axis:[0,0,-1]};
          case 'front':return {origin:[cx,min[1],cz],axis:[0,-1,0]};
          case 'back':return {origin:[cx,max[1],cz],axis:[0,1,0]};
          case 'left':return {origin:[min[0],cy,cz],axis:[-1,0,0]};
          case 'right':return {origin:[max[0],cy,cz],axis:[1,0,0]};
          case 'center':return {origin:[cx,cy,cz],axis:[0,0,1]};
         }
        }else if(innerMatch&&shells.length){
         const wall=shells[0].wall!,inward=shells[0].outward?0:wall;
         const key=innerMatch[1].toLowerCase();
         if(key==='inner-bottom'||key==='inner-floor')return {origin:[cx,cy,min[2]+inward],axis:[0,0,1]};
         if(key==='inner-top'||key==='cavity')return {origin:[cx,cy,max[2]-inward],axis:[0,0,-1]};
         if(key==='inner-front')return {origin:[cx,min[1]+inward,cz],axis:[0,1,0]};
         if(key==='inner-back')return {origin:[cx,max[1]-inward,cz],axis:[0,-1,0]};
         if(key==='inner-left')return {origin:[min[0]+inward,cy,cz],axis:[1,0,0]};
         if(key==='inner-right')return {origin:[max[0]-inward,cy,cz],axis:[-1,0,0]};
        }
       }
      }
     }
    }
    // Named-feature topology origins: `@kc[pilot/face/wall]`, `@kc[hole1/edge/entry-rim]`,
    // `pilot.wall`, `hole1.floor`, or a `faceLabels` alias on the part's lineage.
    const printed=/^@kc\[([^/\]]+)\/(face|edge)\/([^/\]]+)\]$/.exec(trimmed);
    const dotted=!printed?/^([A-Za-z][\w-]*)\.(.+)$/.exec(trimmed):null;
    let owner=printed?(printed[1]==='base'?undefined:printed[1]):dotted?dotted[1]:undefined;
    let slot=printed?printed[3]:dotted?dotted[2]:/^[\w-]+$/.test(trimmed)?trimmed:undefined;
    if(!slot)return undefined;
    // Resolve `faceLabels` aliases pointing at a canonical side or another named feature.
    if(!owner){
     const matchingAliases=aliases.filter(a=>a.name===slot&&a.face&&inKcadLineage(partShape.source,a.origin,features));
     if(matchingAliases.length===1&&matchingAliases[0].face){
      const target=matchingAliases[0].face;
      if('side' in target&&target.side)return resolveTopologyOrigin(target.side,partShape);
      if('label' in target&&target.label){owner=target.owner;slot=target.label;}
     }
    }
    const placed=labelsIn(partShape.source,births,features,[]);
    const matches=placed.filter(item=>{
     if(owner&&!item.owners.includes(owner))return false;
     return item.slot===slot||item.slot===`side:${slot}`;
    });
    if(matches.length===1)return patchFrame(matches[0].patch);
    return undefined;
   };
   const parseConnectorDef=(raw:Value,partShape:Shape):KcadConnectorFrame=>{
    if(!plain(raw))return unsupported('connector definition');
    const orig=raw.origin;
    let origin:Vec3,defaultAxis:Vec3=[0,0,1];
    if(Array.isArray(orig))origin=vector(orig) as Vec3;
    else if(plain(orig)&&orig.kind==='vec3')origin=vector(orig.value) as Vec3;
    else if(typeof orig==='string'||(plain(orig)&&orig.kind==='topology')){
     const ref=typeof orig==='string'?orig:typeof orig.ref==='string'?orig.ref:typeof orig.id==='string'?orig.id:'';
     const resolved=ref?resolveTopologyOrigin(ref,partShape):undefined;
     if(!resolved)return unsupported('topology connector origin');
     origin=resolved.origin;defaultAxis=resolved.axis;
    }
    else origin=[0,0,0];
    const axRaw=raw.axis??raw.normal;
    const axis=(axRaw!==undefined?vector(axRaw):defaultAxis) as Vec3;
    return {origin,axis};
   };
   if(self instanceof PartRef){
    if(path==='PartRef.connector'){
     const cname=args[0];if(typeof cname!=='string')return unsupported('connector name');
     if(args.length>=2&&args[1]!==undefined){self.entry.connectors.set(cname,parseConnectorDef(args[1],self.entry.rawShape));return self;}
     const c=self.entry.connectors.get(cname);if(!c)return fail(t`Unknown connector “${cname}” on part “${self.entry.name}”`);
     const wo:Vec3=[self.entry.at[0]+c.origin[0],self.entry.at[1]+c.origin[1],self.entry.at[2]+c.origin[2]];
     return new ConnectorRef(self.assembly,self.entry.name,cname,wo,c.axis);
    }
    if(['PartRef.part','PartRef.model','PartRef.mate','PartRef.connect','PartRef.place','PartRef.coupleMates'].includes(path)){
     return call(new Api(`Assembly.${path.slice(8)}`,self.assembly),args);
    }
    return unsupported(path.replace('PartRef.','part.'));
   }
   if(self instanceof Assembly){
    switch(path){
     case 'Assembly.part':{const name=args[0];if(typeof name!=='string')return unsupported('part name');const value=args[1] instanceof Procedure?call(args[1],[]):args[1];if(value instanceof Assembly)return unsupported('nested assembly');
      const rawShape=asShape(value),opts=plain(args[2])?args[2]:undefined;
      const connectors=new Map<string,KcadConnectorFrame>();
      if(opts&&plain(opts.connectors)){for(const [cname,cdef] of Object.entries(opts.connectors))connectors.set(cname,parseConnectorDef(cdef,rawShape));}
      let at:Vec3=[0,0,0],connectParent:string|undefined;
      if(opts&&opts.connect!==undefined){
       if(opts.at!==undefined)return fail(t('assembly.part cannot combine at and connect'));
       if(!plain(opts.connect)||typeof opts.connect.connector!=='string'||!(opts.connect.to instanceof ConnectorRef))return unsupported('assembly part option connect');
       const to=opts.connect.to;
       if(to.assembly!==self)return fail(t('Connected parts must belong to the same assembly'));
       const local=connectors.get(opts.connect.connector);
       if(!local)return fail(t`Unknown connector “${opts.connect.connector}” on part “${name}”`);
       at=[to.worldOrigin[0]-local.origin[0],to.worldOrigin[1]-local.origin[1],to.worldOrigin[2]-local.origin[2]];
       connectParent=to.partName;
       const connName=typeof opts.connect.name==='string'?opts.connect.name:`${to.partName}.${to.connector}-${name}.${opts.connect.connector}`;
       self.connections.push({name:connName,partA:to.partName,partB:name,anchor:to.worldOrigin,axis:to.axis});
      }else if(opts&&opts.at!==undefined){
       at=vector(opts.at) as Vec3;
      }
      const entry:AssemblyPartEntry={name,rawShape,shape:rawShape,at,connectors,...(connectParent?{connectParent}:{})};
      self.parts.push(entry);
      return new PartRef(self,entry);}
     case 'Assembly.model':return self;
     case 'Assembly.connect':{
      const connName=typeof args[0]==='string'?args[0]:'connect',from=args[1],to=args[2];
      if(!(from instanceof ConnectorRef)||!(to instanceof ConnectorRef))return unsupported('assembly.connect');
      if(from.assembly!==self||to.assembly!==self)return fail(t('Connected parts must belong to the same assembly'));
      const dup=self.connections.some(c=>(c.partA===from.partName&&c.partB===to.partName)||(c.partA===to.partName&&c.partB===from.partName));
      if(!dup)self.connections.push({name:connName,partA:from.partName,partB:to.partName,anchor:from.worldOrigin,axis:from.axis});
      return self;}
     case 'Assembly.connector':warnings.add(t`Ignored kernelCAD assembly ${path.slice(9)}(); parts keep their authored placement`);return self;
     case 'Assembly.mate':{
      const parseRef=(v:Value):{part:string;conn:string}|undefined=>{
       if(v instanceof ConnectorRef)return {part:v.partName,conn:v.connector};
       if(typeof v==='string'){const dot=v.indexOf('.');if(dot>0&&dot<v.length-1)return {part:v.slice(0,dot),conn:v.slice(dot+1)};}
       return undefined;
      };
      const mName=typeof args[0]==='string'?args[0]:'mate',refA=parseRef(args[1]),refB=parseRef(args[2]);
      const kindRaw=typeof args[3]==='string'?args[3]:'fastened';
      const o=args.find(plain) as RecordValue|undefined;
      const partA=refA?self.parts.find(p=>p.name===refA.part):undefined;
      const partB=refB?self.parts.find(p=>p.name===refB.part):undefined;
      if(partA&&partB&&refA&&refB&&partA.connectors.has(refA.conn)&&partB.connectors.has(refB.conn)){
       const validKinds:readonly KcadMateKind[]=['fastened','planar','revolute','prismatic','cylindrical','pin_slot','ball'];
       if(!validKinds.includes(kindRaw as KcadMateKind))return unsupported(`assembly.mate kind ${kindRaw}`);
       const pose=o?.pose===undefined?undefined:Array.isArray(o.pose)?vector(o.pose) as Vec3:number(o.pose);
       const limitsDeg=o?.limitsDeg!==undefined&&Array.isArray(o.limitsDeg)&&o.limitsDeg.length===2?[number(o.limitsDeg[0]),number(o.limitsDeg[1])] as const:undefined;
       const limitsMm=o?.limitsMm!==undefined&&Array.isArray(o.limitsMm)&&o.limitsMm.length===2?[number(o.limitsMm[0]),number(o.limitsMm[1])] as const:undefined;
       self.mates.push({name:mName,partA:partA.name,connA:refA.conn,partB:partB.name,connB:refB.conn,kind:kindRaw as KcadMateKind,...(pose!==undefined?{pose}:{}),...(limitsDeg?{limitsDeg}:{}),...(limitsMm?{limitsMm}:{})});
       return self;
      }
      if(o&&o.pose!==undefined&&number(o.pose)!==0)return unsupported('assembly.mate with a nonzero pose');
      warnings.add(t`Ignored kernelCAD assembly mate(); parts keep their authored placement`);return self;}
     case 'Assembly.coupleMates':warnings.add(t`Ignored kernelCAD assembly ${path.slice(9)}(); parts keep their authored placement`);return self;
     case 'Assembly.place':warnings.add(t`Ignored kernelCAD assembly ${path.slice(9)}(); parts keep their authored placement`);return self;
    }
    return unsupported(path.replace('Assembly.','assembly.'));
   }
   if(Array.isArray(self)){const values=self as Value[],fnArg=args[0];switch(path){
    case 'array.push':array([...values,...args]);values.push(...args);return values.length;
    case 'array.concat':return array(values.concat(...args.map(v=>Array.isArray(v)?v:[v])));
    case 'array.slice':return values.slice(args[0]===undefined?0:number(args[0]),args[1]===undefined?undefined:number(args[1]));
    case 'array.map':return values.map((v,i)=>call(fnArg,[v,i,values]));
    case 'array.flatMap':return array(values.flatMap((v,i)=>{const r=call(fnArg,[v,i,values]);return Array.isArray(r)?r:[r];}));
    case 'array.forEach':values.forEach((v,i)=>call(fnArg,[v,i,values]));return undefined;
    case 'array.filter':return values.filter((v,i)=>call(fnArg,[v,i,values]));
    case 'array.some':return values.some((v,i)=>call(fnArg,[v,i,values]));
    case 'array.every':return values.every((v,i)=>call(fnArg,[v,i,values]));
    case 'array.find':return values.find((v,i)=>call(fnArg,[v,i,values]));
    case 'array.findIndex':return values.findIndex((v,i)=>call(fnArg,[v,i,values]));
    case 'array.splice':{const start=number(args[0]),count=args.length>1?number(args[1]):values.length;array([...values,...args.slice(2)]);return values.splice(start,count,...args.slice(2));}
    case 'array.reduce':{let acc=args.length>1?args[1]:values[0];for(let i=args.length>1?0:1;i<values.length;i++)acc=call(fnArg,[acc,values[i],i,values]);return acc;}
    case 'array.includes':return values.includes(args[0]);case 'array.indexOf':return values.indexOf(args[0]);
    case 'array.join':return values.map(String).join(args[0]===undefined?',':String(args[0]));
    case 'array.flat':return array(values.flat() as Value[]);case 'array.reverse':return values.reverse();
    case 'array.at':return values.at(number(args[0]));case 'array.fill':return values.fill(args[0]);
    case 'array.entries':return values.map((v,i)=>[i,v]);
    case 'array.unshift':array([...args,...values]);values.unshift(...args);return values.length;
    case 'array.sort':{if(fnArg===undefined){if(!values.every(v=>typeof v==='number')&&!values.every(v=>typeof v==='string'))return unsupported('sort without comparator');return values.sort();}return values.sort((a,b)=>number(call(fnArg,[a,b])));}
   }}
   if(typeof self==='string'){const s=self;switch(path){case 'string.startsWith':return s.startsWith(String(args[0]));case 'string.endsWith':return s.endsWith(String(args[0]));case 'string.includes':return s.includes(String(args[0]));case 'string.toUpperCase':return s.toUpperCase();case 'string.toLowerCase':return s.toLowerCase();case 'string.trim':return s.trim();case 'string.slice':return s.slice(args[0]===undefined?0:number(args[0]),args[1]===undefined?undefined:number(args[1]));case 'string.padStart':return s.padStart(number(args[0]),args[1]===undefined?' ':String(args[1]));case 'string.split':return s.split(String(args[0]));case 'string.replace':case 'string.replaceAll':{if(typeof args[0]!=='string'||typeof args[1]!=='string')return unsupported(`${path} with a non-string pattern or replacement`);return path==='string.replace'?s.replace(args[0],args[1]):s.replaceAll(args[0],args[1]);}}}
   if(path==='number.toFixed')return number(self).toFixed(args[0]===undefined?0:number(args[0]));
   if(typeof self==='number'&&path.startsWith('number.')){const a=self,b=()=>number(args[0]);switch(path){case 'number.add':return a+b();case 'number.subtract':return a-b();case 'number.multiply':return a*b();case 'number.divide':return a/b();case 'number.negate':return -a;case 'number.abs':return Math.abs(a);case 'number.min':return Math.min(a,b());case 'number.max':return Math.max(a,b());case 'number.clamp':return Math.max(b(),Math.min(number(args[1]),a));}}
   if(self instanceof Pattern&&path==='pattern.test'){const text=String(args[0]);if(text.length>256)return unsupported('long regular-expression subject');return self.regex.test(text);}
   if(self instanceof MapValue){const m=self.map,key=(v:Value)=>{if(typeof v!=='string'&&typeof v!=='number')return unsupported('Map key');return v;};switch(path){case 'map.get':return m.get(key(args[0]));case 'map.has':return m.has(key(args[0]));case 'map.set':if(m.size>=KCAD_IMPORT_LIMITS.arrayItems)fail(t('kernelCAD array limit exceeded'),undefined,'resource-limit');m.set(key(args[0]),args[1]);return self;case 'map.keys':return [...m.keys()];case 'map.values':return [...m.values()];case 'map.entries':return [...m.entries()].map(([k,v])=>[k,v]);case 'map.forEach':m.forEach((v,k)=>call(args[0],[v,k]));return undefined;}}
   return unsupported(path);
  }finally{depth--;}
 }
 const result=block(tree.body,root);
 const license=typeof meta?.license==='string'?meta.license:use.ownWork?'':'CC-BY-4.0',said=(v:Value)=>typeof v==='string'&&v.trim()?v:undefined;
 const terms=license?assertLicenceForImport(license,said(meta?.title)??said(meta?.name)??t('kernelCAD script'),use):undefined;
 // Without a return the source format takes the last shape; that is certain when the script ends with one.
 const last=tree.body.at(-1),returned=result instanceof Returned?result.value:!result&&last?.type==='ExpressionStatement'&&ended instanceof Shape?ended:undefined;
 const listed=Array.isArray(returned)&&returned.length&&returned.every(v=>v instanceof Shape)?(returned as Shape[]).map((shape,i)=>({name:`part ${i+1}`,shape})):plain(returned)&&Object.keys(returned).length&&Object.values(returned).every(v=>v instanceof Shape)?Object.entries(returned).map(([name,shape])=>({name,shape:shape as Shape})):undefined;
 let assemblyJoints:KernelCADJoint[]|undefined;
 const resolveAssembly=(asm:Assembly):{name:string;shape:Shape}[]=>{
  const solved=solveKernelCADAssembly(asm.parts,asm.mates,asm.connections,mateName=>unsupported(`closed mate loop ${mateName}`));
  if(solved.joints.length)assemblyJoints=solved.joints;
  return asm.parts.map(p=>{
   const T=solved.transforms.get(p.name);
   if(!T)return {name:p.name,shape:p.rawShape};
   const rot=rotationAxisAngle(T.R);
   let placed=rot?rotation(p.rawShape,rot.axis,rot.deg):p.rawShape;
   if(Math.hypot(T.t[0],T.t[1],T.t[2])>1e-12)placed=call(new Api('Shape.translate',placed),[T.t]) as Shape;
   return {name:p.name,shape:placed};
  });
 };
 const parts=listed??(returned instanceof Assembly?resolveAssembly(returned):returned instanceof PartRef?resolveAssembly(returned.assembly):returned instanceof Shape?[{name:typeof meta?.name==='string'?meta.name:'model',shape:returned}]:fail(t('kernelCAD source must return a shape or an assembly model')));
 const out:KernelCADPart[]=[],skippedParts:{name:string;reason:string}[]=[];
 // kernelCAD's ruled lofts are ruled surfaces: programs with a loft are revision 2, the others revision 1 (identical).
 const featureParts:KcadFeaturePart[]=[],withFeatures=parts.some(part=>KCAD_FEATURE.test(part.shape.source));
 for(const part of parts){
  if(withFeatures)featureParts.push({name:part.name,...(part.shape.color?{color:part.shape.color}:{}),expression:part.shape.source});
  if(KCAD_FEATURE.test(part.shape.source))continue;
  const program:CodeProgram={version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',parameters:{},source:programSource(part.shape.source)};try{if(!compileCode(program).usesLoft)program.version=1;out.push({name:part.name,...(part.shape.color?{color:part.shape.color}:{}),program});}catch(error){skippedParts.push({name:part.name,reason:error instanceof Error?error.message:String(error)});}}
 if(!out.length&&!withFeatures)fail(t`No kernelCAD part fits the CAD Script limits: ${skippedParts[0]?.reason??''}`,undefined,'resource-limit');
 const text=(v:Value)=>typeof v==='string'?v:undefined;
 return {...(text(meta?.name)?{name:text(meta?.name)}:{}),...(text(meta?.title)?{title:text(meta?.title)}:{}),...(text(meta?.description)?{description:text(meta?.description)}:{}),license:terms?.id??'',...(terms?{terms}:{}),...(said(meta?.author)?{author:said(meta?.author)}:{}),...(/^https:\/\/\S+$/.test(said(meta?.source)??'')?{sourceUrl:said(meta?.source)}:{}),parts:out,skippedParts,warnings:[...warnings],parameters:{...parameters},...(assemblyJoints?{joints:assemblyJoints}:{}),...(withFeatures?{features,featureParts,labels:{births,aliases,ids}}:{})};
}
