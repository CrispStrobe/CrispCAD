// SPDX-License-Identifier: BSD-3-Clause
/**
 * Numbers inside a script body, found from a face and changed one at a time (PLAN.md P13).
 *
 * A face of a script body is named after the call that made it (packages/exact/src/face-names.ts, document version 59), so
 * the call, the calls around it and their arguments can be found again from the name. Each argument is mapped to one
 * number that can be changed:
 *
 * - a number written in the call itself (`box(40, 30, 20)`: 20), also one added to a computed value (`floor_z + 10 mm`: 10);
 * - otherwise the one parameter or constant it is worked out from (`cylinder(pin_bore / 2, …)`: pin_bore). A parameter
 *   changes where its value is set: the object's own parameters when it has one there, else the script's `param` line;
 * - what cannot be mapped is refused with the reason: values worked out from a loop's variable or from several names,
 *   values that are no plain number, parameters a design parameter drives;
 * - a parameter that names a printer fit (`param d: mm = 4.9 fit "Brick stud";`, P28) changes the fit's value in the active
 *   printer profile, set by hand with the date, so every part that names the fit changes; without an active profile it
 *   changes the script's default.
 *
 * A change replaces the digits of one number and nothing else, so comments and formatting stay, and it names the text it
 * expects there: when the script reads otherwise now, nothing is changed. Face names ignore numbers, so faces, picked
 * edges and features built on the body stay attached. Structural edits (new calls, moving code) are not made here.
 */
import {compileCode,codeShapeCall,codeSourceMap} from './code.js';
import type {CodeCallAst,CodeDeclaration,CodeProgram,CodeShape,CodeSourceMap,CompiledCode} from './code.js';
import type {CodeProfile,ProfileAst} from './code-profiles.js';
import {applyParametricBindings,evaluateExpression,evaluateParameters,codeParameter} from './parameters.js';
import type {NamedParameter,ParameterUnit,Quantity} from './parameters.js';
import type {CadDocument,Vec3} from './document.js';
import {shortHash} from './hash.js';
import {splitExactFaceName} from './exact-edge-references.js';
import {t} from './i18n.js';
import {activeProfile,findFit,fitValue,profileLabel} from './printer-fits.js';
import type {PrinterProfile} from './printer-fits.js';

export type ScriptNumberUnit='mm'|'deg'|'scalar';
/** What a change of a number changes in the program. */
export interface ScriptNumberTarget {
 /** `fit`: a parameter that names a printer fit, with a printer profile active: the profile's value for the fit changes.
  * `design-parameter`: a script parameter driven by one design parameter in the Parameters panel. */
 readonly kind:'literal'|'parameter'|'constant'|'fit'|'design-parameter';
 /** The parameter or constant; none for a number written in the call itself. */
 readonly name?:string;
 /** Where: `@<offset>` of the number in the source, the parameter's name when its value is set in the object's parameters,
  * `fit:<id>` for a fit's value in the active printer profile, or `param:<name>` for a design parameter. */
 readonly site:string;
 /** The number as it is written there now. A change names it and is refused when the program reads otherwise. */
 readonly text:string;
 /** Millimetres or degrees per unit of the number as written: 10 after `cm`, 1 without a unit. */
 readonly factor:number;
 /** The value now in millimetres, degrees or as a plain number. */
 readonly value:number;
 /** The argument is `slope × value + offset`. */
 readonly slope:number;readonly offset:number;
 /** A parameter: set in the script's `param` line or in the object's own parameters; a fit: in the printer profile; a design parameter: in `parametric`. */
 readonly via?:'source'|'override'|'profile'|'parametric';
 /** A fit (`kind: 'fit'`): which one, and the profile whose value changes ("Bambu Lab A1 PLA"). */
 readonly fit?:{readonly id:string;readonly name:string;readonly profile:string;readonly profileName:string};
}
export interface ScriptNumber {
 /** Unique in the program: where the argument starts. */
 readonly key:string;
 readonly call:{readonly name:string;readonly at:number;readonly end:number;readonly line:number};
 /** "Height", "Position X", "Hole Ø". */
 readonly label:string;
 readonly unit:ScriptNumberUnit;
 /** What the argument says for the shape (`height`, `radius`, `x` of a position, …), for the view's arrow. */
 readonly role:string;
 /** A count, a number of segments or a factor: typed, not pulled. */
 readonly whole?:boolean;
 readonly argument:{readonly at:number;readonly end:number;readonly text:string};
 /** Its value where the face is (this copy and loop pass), when it can be worked out. */
 readonly value?:number;
 readonly target?:ScriptNumberTarget;
 readonly refused?:string;
 /** An argument of the call that made the face itself, not of one around it. */
 readonly own:boolean;
}

/** Line and column (from 1) of an offset in a source. */
export function sourcePosition(source:string,at:number):{line:number;column:number}{
 const before=source.slice(0,at).split('\n');return {line:before.length,column:before[before.length-1].length+1};
}

// The arguments of a call ------------------------------------------------------------------------------------------
interface Scalar {readonly text:string;readonly at:number}
interface Argument {readonly scalar:Scalar;readonly label:string;readonly unit:ScriptNumberUnit;readonly role:string;readonly whole?:boolean}
const AXES=['X','Y','Z'];
const SHAPE_SLOTS:Record<string,readonly [string,ScriptNumberUnit,string,boolean?][]>={
 box:[['Width','mm','size-x'],['Depth','mm','size-y'],['Height','mm','size-z']],
 cylinder:[['Radius','mm','radius'],['Height','mm','height'],['Segments','scalar','segments',true]],
 frustum:[['Bottom radius','mm','radius-bottom'],['Top radius','mm','radius-top'],['Height','mm','height'],['Segments','scalar','segments',true]],
 sphere:[['Radius','mm','radius'],['Segments','scalar','segments',true]],
 extrude:[['Height','mm','height']],
 extrudeProfile:[['Height','mm','height'],['Twist','deg','twist'],['Steps','scalar','steps',true],['Top scale X','scalar','scale',true],['Top scale Y','scalar','scale',true]],
 revolve:[['Angle','deg','angle'],['Segments','scalar','segments',true]],
 repeat:[['Count','scalar','count',true]],
 polarRepeat:[['Count','scalar','count',true],['Sweep angle','deg','angle']],
 axisRotate:[['Angle','deg','angle']],
};
const PROFILE_SLOTS:Record<string,readonly [string,ScriptNumberUnit,string,boolean?][]>={
 circle2d:[['Circle radius','mm','profile-radius'],['Segments','scalar','segments',true]],
 rectangle2d:[['Rectangle width','mm','profile-width'],['Rectangle height','mm','profile-height']],
 teardrop2d:[['Teardrop radius','mm','profile-radius'],['Overhang angle','deg','profile'],['Segments','scalar','segments',true]],
 slot2d:[['Slot length','mm','profile-width'],['Slot width','mm','profile-height'],['Segments','scalar','segments',true]],
 roundedRectangle2d:[['Rectangle width','mm','profile-width'],['Rectangle height','mm','profile-height'],['Corner radius','mm','profile-corner-radius'],['Segments','scalar','segments',true]],
 regularPolygon2d:[['Sides','scalar','profile',true],['Across flats','mm','profile-width'],['Across corners','scalar','profile',true]],
 move2d:[['Outline position X','mm','profile-move-x'],['Outline position Y','mm','profile-move-y']],
 rotate2d:[['Outline turn','deg','profile-turn']],
 scale2d:[['Outline scale X','scalar','profile-scale',true],['Outline scale Y','scalar','profile-scale',true]],
 repeat2d:[['Count','scalar','count',true],['Spacing X','mm','profile-move-x'],['Spacing Y','mm','profile-move-y']],
 polarRepeat2d:[['Count','scalar','count',true],['Sweep angle','deg','profile-turn']],
 offset2d:[['Offset','mm','profile-offset'],['Rounded','scalar','profile',true],['Segments','scalar','segments',true]],
 text2d:[['Text size','mm','profile-text-size']],
 spurGear2d:[['Module','mm','profile-module'],['Teeth','scalar','profile',true],['Pressure angle','deg','profile'],['Backlash','mm','profile']],
 internalSpurGear2d:[['Module','mm','profile-module'],['Teeth','scalar','profile',true],['Pressure angle','deg','profile'],['Backlash','mm','profile']],
};
function profileArguments(profile:ProfileAst,out:Argument[],map?:CodeSourceMap,depth=0,visited=new Set<string>(),seenScalars=new Set<number>()){
 if(depth>32)return;
 if(profile.ref!==undefined){
  if(visited.has(profile.ref))return;
  const def=map?.profile(profile.ref);
  if(def){visited.add(profile.ref);profileArguments(def,out,map,depth+1,visited,seenScalars);visited.delete(profile.ref);}
  return;
 }
 const push=(arg:Argument)=>{if(!seenScalars.has(arg.scalar.at)){seenScalars.add(arg.scalar.at);out.push(arg);}};
 const slots=PROFILE_SLOTS[profile.name];
 if(slots)profile.scalars.forEach((scalar,i)=>{const slot=slots[i];if(slot)push({scalar,label:slot[0],unit:slot[1],role:slot[2],...(slot[3]?{whole:true}:{})});});
 if(profile.name==='polygon2d'&&profile.points){
  profile.points.forEach((pt,i)=>{pt.slice(0,2).forEach((scalar,c)=>push({scalar,label:t`Point ${i+1} ${AXES[c]}`,unit:'mm',role:`profile-point-${'xy'[c]}:${i}`}));});
 }
 for(const inner of profile.profiles)profileArguments(inner,out,map,depth+1,visited,seenScalars);
}
/** The arguments of a call that are sizes, places, angles, counts or point coordinates (not conditions or texts). */
function callArguments(call:CodeCallAst,map?:CodeSourceMap):Argument[]{
 const out:Argument[]=[],{name}=call;
 const slots=SHAPE_SLOTS[name];
 if(slots)call.scalars.forEach((scalar,i)=>{const slot=slots[i];if(slot)out.push({scalar,label:slot[0],unit:slot[1],role:slot[2],...(slot[3]?{whole:true}:{})});});
 if(call.vector){
  const kind=name==='move'?['Position','mm','position']:name==='rotate'?['Turn','deg','turn']:name==='scale'?['Scale','scalar','scale']:name==='repeat'?['Spacing','mm','spacing']:name==='resize'?['Size','mm','resize']:undefined;
  if(kind)call.vector.forEach((scalar,i)=>out.push({scalar,label:`${kind[0]} ${AXES[i]}`,unit:kind[1] as ScriptNumberUnit,role:`${kind[2]}-${'xyz'[i]}`,...(kind[2]==='scale'?{whole:true}:{})}));
 }
 if(name==='affine')call.scalars.forEach((scalar,i)=>{if(i%4===3)out.push({scalar,label:`Offset ${AXES[(i-3)/4]}`,unit:'mm',role:`position-${'xyz'[(i-3)/4]}`});});
 if(call.points){
  if(name==='extrude')call.points.forEach((pt,i)=>{pt.slice(0,2).forEach((scalar,c)=>out.push({scalar,label:t`Point ${i+1} ${AXES[c]}`,unit:'mm',role:`point-${'xy'[c]}:${i}`}));});
  else if(name==='revolve')call.points.forEach((pt,i)=>{pt.slice(0,2).forEach((scalar,c)=>out.push({scalar,label:t`Point ${i+1} ${c===0?'R':'Z'}`,unit:'mm',role:`point-${c===0?'r':'z'}:${i}`}));});
  else if(name==='polyhedron')call.points.forEach((pt,i)=>{pt.slice(0,3).forEach((scalar,c)=>out.push({scalar,label:t`Point ${i+1} ${AXES[c]}`,unit:'mm',role:`point-${'xyz'[c]}:${i}`}));});
 }
 if(call.sections&&name==='loft'){
  call.sections.forEach((sec,s)=>{sec.forEach((pt,i)=>{pt.slice(0,3).forEach((scalar,c)=>out.push({scalar,label:t`Section ${s+1} point ${i+1} ${AXES[c]}`,unit:'mm',role:`section-${'xyz'[c]}:${s}:${i}`}));});});
 }
 if(call.profile)profileArguments(call.profile,out,map);
 return out;
}
const LABELS:Record<string,()=>string>={
 'Width':()=>t('Width'),'Depth':()=>t('Depth'),'Height':()=>t('Height'),'Radius':()=>t('Radius'),'Segments':()=>t('Segments'),'Bottom radius':()=>t('Bottom radius'),
 'Top radius':()=>t('Top radius'),'Twist':()=>t('Twist'),'Steps':()=>t('Steps'),'Top scale X':()=>t('Top scale X'),'Top scale Y':()=>t('Top scale Y'),'Angle':()=>t('Angle'),'Sweep angle':()=>t('Sweep angle'),'Count':()=>t('Count'),
 'Circle radius':()=>t('Circle radius'),'Rectangle width':()=>t('Rectangle width'),'Rectangle height':()=>t('Rectangle height'),'Teardrop radius':()=>t('Teardrop radius'),'Overhang angle':()=>t('Overhang angle'),'Slot length':()=>t('Slot length'),'Slot width':()=>t('Slot width'),'Corner radius':()=>t('Corner radius'),'Sides':()=>t('Sides'),'Across flats':()=>t('Across flats'),'Across corners':()=>t('Across corners'),'Outline position X':()=>t('Outline position X'),
 'Outline position Y':()=>t('Outline position Y'),'Outline turn':()=>t('Outline turn'),'Outline scale X':()=>t('Outline scale X'),'Outline scale Y':()=>t('Outline scale Y'),'Offset':()=>t('Offset'),
 'Rounded':()=>t('Rounded'),'Text size':()=>t('Text size'),'Module':()=>t('Module'),'Teeth':()=>t('Teeth'),'Pressure angle':()=>t('Pressure angle'),'Backlash':()=>t('Backlash'),
 'Position X':()=>t('Position X'),'Position Y':()=>t('Position Y'),'Position Z':()=>t('Position Z'),'Turn X':()=>t('Turn X'),'Turn Y':()=>t('Turn Y'),'Turn Z':()=>t('Turn Z'),
 'Scale X':()=>t('Scale X'),'Scale Y':()=>t('Scale Y'),'Scale Z':()=>t('Scale Z'),'Spacing X':()=>t('Spacing X'),'Spacing Y':()=>t('Spacing Y'),'Spacing Z':()=>t('Spacing Z'),
 'Size X':()=>t('Size X'),'Size Y':()=>t('Size Y'),'Size Z':()=>t('Size Z'),'Offset X':()=>t('Offset X'),'Offset Y':()=>t('Offset Y'),'Offset Z':()=>t('Offset Z'),
};
const label=(key:string)=>LABELS[key]?.()??key;

// Numbers in an expression ------------------------------------------------------------------------------------------
const NUMBER=/(?<![A-Za-z0-9_.])(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/g;
const UNIT_FACTORS:Record<string,number>={mm:1,cm:10,m:1000,in:25.4,deg:1,rad:180/Math.PI};
interface Literal {readonly at:number;readonly end:number;readonly text:string;readonly factor:number}
/** The numbers written in an expression, with the factor of the unit after each. `at` counts from `offset`. */
function literals(text:string,offset=0):Literal[]{
 const out:Literal[]=[];
 for(const match of text.matchAll(NUMBER)){
  const unit=/^\s*(mm|cm|m|in|deg|rad)(?![A-Za-z0-9_])/.exec(text.slice(match.index+match[0].length))?.[1];
  out.push({at:offset+match.index,end:offset+match.index+match[0].length,text:match[0],factor:unit?UNIT_FACTORS[unit]:1});
 }
 return out;
}
/** An expression that is one number, maybe with a minus sign right before it and a unit after it: that number with its
 * sign, else undefined. */
function plainLiteral(text:string,offset=0):Literal|undefined{
 const match=/^(\s*)(-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(mm|cm|m|in|deg|rad)?\s*$/.exec(text);
 if(!match)return undefined;
 const at=offset+match[1].length;
 return {at,end:at+match[2].length,text:match[2],factor:match[3]?UNIT_FACTORS[match[3]]:1};
}
/** A number as it is written into a script: plain decimals, at most 12 digits. */
export function formatScriptNumber(value:number):string{
 const rounded=Number(value.toPrecision(12))+0;
 if(!Number.isFinite(rounded))throw new Error(t('Give a finite number.'));
 const plain=String(rounded);if(!/e/i.test(plain))return plain;
 return rounded.toFixed(Math.min(20,Math.max(0,-Math.floor(Math.log10(Math.abs(rounded)))+11))).replace(/\.?0+$/,'');
}
const replaceAt=(text:string,at:number,end:number,by:string)=>text.slice(0,at)+by+text.slice(end);

// Values -------------------------------------------------------------------------------------------------------------
interface Context {
 readonly doc:CadDocument;
 readonly program:CodeProgram;readonly declarations:ReadonlyMap<string,CodeDeclaration>;
 /** Parameters a design parameter drives (`code:<name>` bindings), with the expression. */
 readonly driven:ReadonlyMap<string,string>;
 /** Parameters that name a printer fit (parameter → fit name), and the active printer profile. */
 readonly fits:Readonly<Record<string,string>>;readonly profile?:PrinterProfile;
}
const coerce=(q:Quantity,unit:ParameterUnit|undefined):Quantity=>{
 if(unit===undefined)return q;
 const length=unit==='mm'?1:0,angle=unit==='deg'?1:0;
 if(q.boolean&&unit!=='scalar'||(q.length||q.angle)&&(q.length!==length||q.angle!==angle))throw new Error(t`Expected ${unit}`);
 return {...q,length,angle};
};
/** The expression a name stands for: the object's own value for a parameter, else the script's. */
const expressionOf=(context:Context,name:string)=>{const d=context.declarations.get(name);return d?.kind==='param'&&Object.hasOwn(context.program.parameters,name)?context.program.parameters[name]:d?.value.text;};
function valueOf(context:Context,text:string,bindings:ReadonlyMap<string,Quantity>,given:ReadonlyMap<string,Quantity>=new Map(),replaced?:{name:string;text:string}):number{
 const resolving=new Set<string>();
 const lookup=(name:string,scope?:ReadonlyMap<string,Quantity>):Quantity=>{
  if(scope?.has(name))return scope.get(name)!;
  if(given.has(name))return given.get(name)!;
  if(bindings.has(name))return bindings.get(name)!;
  const declaration=context.declarations.get(name);if(!declaration)throw new Error(t`Unknown parameter “${name}”`);
  if(resolving.has(name)||resolving.size>32)throw new Error(t`dependency cycle at “${name}”`);
  resolving.add(name);
  try{return coerce(evaluateExpression(replaced?.name===name?replaced.text:expressionOf(context,name)!,lookup,{bindings:scope}),declaration.unit);}finally{resolving.delete(name);}
 };
 const q=evaluateExpression(text,lookup);if(q.boolean)throw new Error(t('Expected a numeric modeling argument'));return q.value;
}
const references=(text:string):Set<string>=>{const found=new Set<string>();try{evaluateExpression(text,()=>({value:1,length:0,angle:0}),{references:found});}catch{/* Only the names are wanted. */}return found;};
/** f(x0+1) − f(x0) when f is linear around x0 (the same step again), else undefined. */
function slopeOf(f:(x:number)=>number,x0:number):number|undefined{
 try{const a=f(x0),b=f(x0+1),c=f(x0+2),s=b-a;return Math.abs(c-b-s)<=1e-9*(1+Math.abs(s))&&Number.isFinite(s)&&Number.isFinite(a)?s:undefined;}catch{return undefined;}
}
const quoted=(names:Iterable<string>)=>[...names].map(name=>`“${name}”`).join(', ');

type Mapping={target:ScriptNumberTarget}|{refused:string};
/** What changing the argument `scalar` changes, where the loop variables have the values `bindings`. */
function mapArgument(context:Context,scalar:Scalar,bindings:ReadonlyMap<string,Quantity>,depth=0):Mapping{
 const {text,at}=scalar,source=context.program.source;
 const plain=plainLiteral(text,at);
 if(plain)return {target:{kind:'literal',site:`@${plain.at}`,text:source.slice(plain.at,plain.end),factor:plain.factor,value:Number(plain.text)*plain.factor,slope:1,offset:0}};
 const evaluate=(changed:string,given?:ReadonlyMap<string,Quantity>,within=bindings)=>valueOf(context,changed,within,given);
 let now:number;
 try{now=evaluate(text);}catch(error){return {refused:error instanceof Error?error.message:String(error)};}
 // A number added to the rest, the same in every loop pass: that number.
 const loops=[...bindings.keys()].filter(name=>references(text).has(name)||[...references(text)].some(other=>dependsOn(context,other,name)));
 const added=literals(text,at).filter(literal=>{
  const x0=Number(literal.text),f=(within:ReadonlyMap<string,Quantity>)=>(x:number)=>evaluate(replaceAt(text,literal.at-at,literal.end-at,formatScriptNumber(x)),undefined,within);
  const s=slopeOf(f(bindings),x0);if(s===undefined||Math.abs(Math.abs(s)-literal.factor)>1e-9*literal.factor)return false;
  // A spacing (8 in 4 + 8 × i) can read like an added number in one pass; it must hold in the next pass too.
  return loops.every(name=>{const next=new Map(bindings);next.set(name,{...bindings.get(name)!,value:bindings.get(name)!.value+1});return slopeOf(f(next),x0)===s;});
 });
 if(added.length===1){
  const literal=added[0],x0=Number(literal.text),slope=(slopeOf(x=>evaluate(replaceAt(text,literal.at-at,literal.end-at,formatScriptNumber(x))),x0)??literal.factor)/literal.factor;
  const value=x0*literal.factor;return {target:{kind:'literal',site:`@${literal.at}`,text:literal.text,factor:literal.factor,value,slope,offset:now-slope*value}};
 }
 if(added.length>1)return {refused:t`Several numbers add up here (${added.map(literal=>literal.text).join(', ')}); change it in the script.`};
 const names=[...references(text)].filter(name=>!bindings.has(name));
 if(loops.length)return {refused:t`It is worked out from the loop’s ${quoted(loops)}, so it differs in each pass; change it in the script.`};
 if(names.length>1)return {refused:t`It is worked out from ${quoted(names)}; change one of them in the parameters or the script.`};
 if(!names.length)return {refused:t`It is worked out (${text.trim()}); change it in the script.`};
 const [name]=names,declaration=context.declarations.get(name);
 if(!declaration)return {refused:t`Unknown parameter “${name}”`};
 const current=valueOf(context,name,bindings),f=(x:number)=>evaluate(text,new Map([[name,{...coerce({value:x,length:0,angle:0},declaration.unit),value:x}]]));
 const slope=slopeOf(f,current);
 if(slope===undefined||Math.abs(slope)<1e-12)return {refused:t`It is worked out from ${quoted([name])}, but not in proportion; change it in the script.`};
 const outer=(inner:ScriptNumberTarget):ScriptNumberTarget=>({...inner,slope:slope*inner.slope,offset:now-slope*inner.slope*inner.value});
 if(declaration.kind==='param'){
  const driven=context.driven.get(name);
  if(driven!==undefined){
   const dpTarget=mapDesignParameter(context,driven,declaration.unit,current);
   if(dpTarget)return {target:outer(dpTarget)};
   return {refused:t`The parameter ${quoted([name])} is driven by the design parameter expression ${driven}; change it in the Parameters panel.`};
  }
  const fit=fitOf(context,name);
  if(fit&&context.profile){
   // The value comes from the printer profile: the fit changes there, for every part that names it.
   const value=fitValue(context.profile,fit).value;
   return {target:outer({kind:'fit',name,via:'profile',site:`fit:${fit.id}`,text:formatScriptNumber(value),factor:1,value,slope:1,offset:0,fit:{id:fit.id,name:fit.name,profile:context.profile.id,profileName:profileLabel(context.profile)}})};
  }
  // Without a profile a fit-bound parameter is the script's default (an override would be the profile's, and is gone).
  if(!fit&&Object.hasOwn(context.program.parameters,name)){
   const override=context.program.parameters[name],own=plainLiteral(override);
   if(!own)return {refused:t`The parameter ${quoted([name])} is set to the formula ${override} in this object’s parameters.`};
   return {target:outer({kind:'parameter',name,via:'override',site:name,text:own.text,factor:own.factor,value:Number(own.text)*own.factor,slope:1,offset:0})};
  }
  const own=plainLiteral(declaration.value.text,declaration.value.at);
  if(!own)return {refused:t`The value of the parameter ${quoted([name])} is the formula ${declaration.value.text}; change it in the script.`};
  return {target:outer({kind:'parameter',name,via:'source',site:`@${own.at}`,text:source.slice(own.at,own.end),factor:own.factor,value:Number(own.text)*own.factor,slope:1,offset:0})};
 }
 if(depth>=4)return {refused:t`It is worked out from ${quoted([name])}; change it in the script.`};
 const inner=mapArgument(context,declaration.value,bindings,depth+1);
 if('refused' in inner)return {refused:t`It is worked out from the constant ${quoted([name])}: ${inner.refused}`};
 return {target:outer(inner.target.kind==='literal'?{...inner.target,kind:'constant',name}:inner.target)};
}
/** Map a binding expression driven by one plain-literal design parameter to a `design-parameter` target, or undefined. */
function mapDesignParameter(context:Context,expression:string,unit:ParameterUnit|undefined,current:number):ScriptNumberTarget|undefined{
 const parametric=context.doc.parametric;if(!parametric)return undefined;
 const names=[...references(expression)];if(names.length!==1)return undefined;
 const [dpName]=names,dp:NamedParameter|undefined=Object.hasOwn(parametric.parameters,dpName)?parametric.parameters[dpName]:undefined;
 if(!dp)return undefined;
 const own=plainLiteral(dp.expression);if(!own)return undefined;
 let values:Record<string,Quantity>;try{values=evaluateParameters(parametric);}catch{return undefined;}
 const base=values[dpName];if(!base)return undefined;
 const dpValue=Number(own.text)*own.factor;
 const g=(x:number)=>coerce(evaluateExpression(expression,k=>k===dpName?{...base,value:x}:values[k]),unit).value;
 const bSlope=slopeOf(g,dpValue);
 if(bSlope===undefined||Math.abs(bSlope)<1e-12)return undefined;
 return {kind:'design-parameter',name:dpName,via:'parametric',site:`param:${dpName}`,text:own.text,factor:own.factor,value:dpValue,slope:bSlope,offset:current-bSlope*dpValue};
}
/** The printer fit parameter `name` names, if any. */
const fitOf=(context:Context,name:string)=>{const named=context.fits[name];return named===undefined?undefined:findFit(named);};
/** Whether constant or parameter `name` is worked out from `other` (one level of names at a time, at most 32 deep). */
function dependsOn(context:Context,name:string,other:string,depth=0):boolean{
 if(depth>32)return false;const text=context.declarations.get(name)?.value.text;if(!text)return false;
 const found=references(text);return found.has(other)||[...found].some(next=>next!==name&&dependsOn(context,next,other,depth+1));
}

// Faces and shapes ---------------------------------------------------------------------------------------------------
/** 3 × 4 row-major: a linear part and an offset. */
export type Placement=readonly number[];
const IDENTITY:Placement=[1,0,0,0,0,1,0,0,0,0,1,0];
const mul=(a:Placement,b:Placement):Placement=>{const r:number[]=[];for(let i=0;i<3;i++){for(let j=0;j<3;j++)r.push(a[4*i]*b[j]+a[4*i+1]*b[4+j]+a[4*i+2]*b[8+j]);r.push(a[4*i]*b[3]+a[4*i+1]*b[7]+a[4*i+2]*b[11]+a[4*i+3]);}return [r[0],r[1],r[2],r[3],r[4],r[5],r[6],r[7],r[8],r[9],r[10],r[11]];};
export const applyPlacement=(m:Placement,p:readonly number[]):Vec3=>[0,1,2].map(i=>m[4*i]*p[0]+m[4*i+1]*p[1]+m[4*i+2]*p[2]+m[4*i+3]) as Vec3;
const turnAbout=(axis:readonly number[],degrees:number):Placement=>{const l=Math.hypot(axis[0],axis[1],axis[2]),[x,y,z]=axis.map(v=>v/l),a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),k=1-c;return [k*x*x+c,k*x*y-s*z,k*x*z+s*y,0,k*x*y+s*z,k*y*y+c,k*y*z-s*x,0,k*x*z-s*y,k*y*z+s*x,k*z*z+c,0];};
/** About X, then Y, then Z, as the geometry builds `rotate`. */
const euler=(v:readonly number[]):Placement=>mul(turnAbout([0,0,1],v[2]),mul(turnAbout([0,1,0],v[1]),turnAbout([1,0,0],v[0])));
function invert(m:Placement):Placement|undefined{
 const [a,b,c,,d,e,f,,g,h,i]=m,det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);if(Math.abs(det)<1e-15)return undefined;
 const r=[(e*i-f*h)/det,(c*h-b*i)/det,(b*f-c*e)/det,(f*g-d*i)/det,(a*i-c*g)/det,(c*d-a*f)/det,(d*h-e*g)/det,(b*g-a*h)/det,(a*e-b*d)/det];
 const o=[m[3],m[7],m[11]];
 return [r[0],r[1],r[2],-(r[0]*o[0]+r[1]*o[1]+r[2]*o[2]),r[3],r[4],r[5],-(r[3]*o[0]+r[4]*o[1]+r[5]*o[2]),r[6],r[7],r[8],-(r[6]*o[0]+r[7]*o[1]+r[8]*o[2])];
}
/** The placement a shape gives its operand (copy `copy` of a repeat); undefined where it depends on the operand (resize). */
function ownPlacement(shape:CodeShape,copy:number):Placement|undefined{
 switch(shape.kind){
  case 'move':return [1,0,0,shape.vector[0],0,1,0,shape.vector[1],0,0,1,shape.vector[2]];
  case 'rotate':return euler(shape.vector);
  case 'scale':return [shape.vector[0],0,0,0,0,shape.vector[1],0,0,0,0,shape.vector[2],0];
  case 'mirror':{const l=Math.hypot(...shape.vector),[x,y,z]=shape.vector.map(v=>v/l);return [1-2*x*x,-2*x*y,-2*x*z,0,-2*x*y,1-2*y*y,-2*y*z,0,-2*x*z,-2*y*z,1-2*z*z,0];}
  case 'axisRotate':return turnAbout(shape.vector,shape.angle);
  case 'affine':return shape.matrix.slice(0,12);
  case 'repeat':return [1,0,0,shape.step[0]*copy,0,1,0,shape.step[1]*copy,0,0,1,shape.step[2]*copy];
  case 'resize':return undefined;
  default:return IDENTITY;
 }
}
/** Shapes that shapes are made of (as face-names.ts walks them): a hull is a leaf. */
const operands=(shape:CodeShape):readonly CodeShape[]=>shape.kind==='hull'?[]:'shapes' in shape?shape.shapes:'shape' in shape?[shape.shape]:[];

/** A face of a script body, found again in the compiled program. */
export interface ScriptFace {
 /** The script object (a code node). */
 readonly node:string;
 readonly program:CodeProgram;readonly compiled:CompiledCode;readonly map:CodeSourceMap;
 /** The shapes from the top down to the one that made the face, and which operand was taken at each. */
 readonly path:readonly CodeShape[];readonly operands:readonly number[];
 /** Which copy of each repeat on the way, innermost first, as the face's name says. */
 readonly copies:readonly number[];
 /** Where the shape that made the face lies in the object's own frame; undefined under a resize. */
 readonly placement?:Placement;
}
/** The code node a face name belongs to, or undefined. */
export function scriptNodeOfFace(doc:CadDocument,name:string):string|undefined{
 try{const {node,face}=splitExactFaceName(name);return doc.nodes[node]?.kind==='code'&&typeof face==='string'?node:undefined;}catch{return undefined;}
}
interface Leaf {readonly path:CodeShape[];readonly operands:number[]}
function leaves(shape:CodeShape):Map<string,Leaf[]>{
 const found=new Map<string,Leaf[]>();
 const visit=(s:CodeShape,calls:string,path:CodeShape[],taken:number[])=>{
  const inner=operands(s),here=`${calls}>${codeShapeCall(s,!inner.length)??s.kind}`;
  if(path.length>64)return;
  if(inner.length){inner.forEach((child,i)=>visit(child,here,[...path,s],[...taken,i]));return;}
  const base=shortHash(here).slice(0,10),list=found.get(base);const leaf={path:[...path,s],operands:taken};if(list)list.push(leaf);else found.set(base,[leaf]);
 };
 visit(shape,'',[],[]);return found;
}
function placementAlong(path:readonly CodeShape[],copies:readonly number[]):Placement|undefined{
 let m=IDENTITY,repeats=path.slice(0,-1).filter(s=>s.kind==='repeat').length;
 for(const shape of path.slice(0,-1)){
  const copy=shape.kind==='repeat'?copies[--repeats]??0:0,own=ownPlacement(shape,copy);
  if(!own)return undefined;m=mul(m,own);
 }
 return m;
}
/** The shape of the program that made face `name`, or an error that says why it cannot be found. */
export function scriptFace(doc:CadDocument,name:string,program?:CodeProgram):ScriptFace{
 const node=scriptNodeOfFace(doc,name);
 if(!node)throw new Error(t('This face was not made by a script. Choose a face of a script body.'));
 const given=program??(doc.nodes[node] as Extract<CadDocument['nodes'][string],{kind:'code'}>).program,compiled=compileCode(given),map=codeSourceMap(compiled)!;
 const token=String(splitExactFaceName(name).face),base=token.slice(0,10),rest=token.slice(10);
 const numbered=/^x(\d+)\.(\d+)\./.exec(rest),index=numbered?Number(numbered[1]):0;
 const list=leaves(compiled.shape).get(base),leaf=list?.[index];
 if(!leaf||numbered&&list!.length!==Number(numbered[2]))throw new Error(t('The script no longer makes this face. Tap the face again.'));
 const copies:number[]=[];
 for(const part of rest.split('~').slice(1)){if(!/^\d{1,3}$/.test(part))break;copies.push(Number(part));}
 const placement=placementAlong(leaf.path,copies);
 return {node,program:given,compiled,map,path:leaf.path,operands:leaf.operands,copies,...(placement?{placement}:{})};
}

// The numbers --------------------------------------------------------------------------------------------------------
function contextOf(doc:CadDocument,node:string,program:CodeProgram,map:CodeSourceMap,compiled:CompiledCode):Context{
 const driven=new Map<string,string>();
 for(const binding of doc.parametric?.bindings??[]){const name=binding.nodeId===node?codeParameter(binding.property):undefined;if(name!==undefined)driven.set(name,binding.expression);}
 const profile=activeProfile(doc);
 return {doc,program,declarations:new Map(map.declarations.map(d=>[d.name,d])),driven,fits:compiled.fits,...(profile?{profile}:{})};
}
function numbersOf(context:Context,map:CodeSourceMap,call:CodeCallAst,bindings:ReadonlyMap<string,Quantity>,own:boolean,hole:boolean):ScriptNumber[]{
 const source=context.program.source,line=sourcePosition(source,call.at).line,end=map.end(call);
 return callArguments(call,map).map(argument=>{
  const {scalar}=argument,mapped=mapArgument(context,scalar,bindings);let value:number|undefined;
  try{value=valueOf(context,scalar.text,bindings);}catch{value=undefined;}
  let name=label(argument.label);
  if(hole&&own&&!argument.whole)name=argument.role.startsWith('radius')&&'target' in mapped&&Math.abs(Math.abs(mapped.target.slope)-.5)<1e-12?t('Hole Ø'):t`Hole ${name}`;
  else if(argument.role.startsWith('radius')&&'target' in mapped&&Math.abs(Math.abs(mapped.target.slope)-.5)<1e-12)name=t('Ø');
  return {key:String(scalar.at),call:{name:call.name,at:call.at,end,line},label:name,unit:argument.unit,role:argument.role,...(argument.whole?{whole:true}:{}),
   argument:{at:scalar.at,end:scalar.at+scalar.text.length,text:scalar.text},...(value===undefined?{}:{value}),...mapped,own};
 });
}
/** Whether the shape at the end of the path is cut away (an odd number of times a later operand of subtract). */
const isHole=(path:readonly CodeShape[],taken:readonly number[])=>path.slice(0,-1).reduce((odd,shape,i)=>shape.kind==='subtract'&&taken[i]>0?!odd:odd,false);
/** The numbers that made a face: those of its own call first, then those of each call around it, inside out. */
export function scriptNumbersOfFace(doc:CadDocument,name:string,face:ScriptFace=scriptFace(doc,name)):ScriptNumber[]{
 const context=contextOf(doc,face.node,face.program,face.map,face.compiled),hole=isHole(face.path,face.operands),seen=new Set<CodeCallAst>(),out:ScriptNumber[]=[];
 for(let i=face.path.length-1;i>=0;i--){
  const source=face.map.shape(face.path[i]);if(!source||seen.has(source.call))continue;seen.add(source.call);
  out.push(...numbersOf(context,face.map,source.call,source.bindings,i===face.path.length-1,hole));
 }
 return out;
}
/** Every number of a script object, call by call in the order of the source. */
export function scriptNumbersOfBody(doc:CadDocument,node:string):ScriptNumber[]{
 const code=doc.nodes[node];if(code?.kind!=='code')throw new Error(t('Select a code object'));
 const compiled=compileCode(code.program),map=codeSourceMap(compiled)!,context=contextOf(doc,node,code.program,map,compiled);
 // Loop values of the first pass that reached each call.
 const bindings=new Map<CodeCallAst,ReadonlyMap<string,Quantity>>(),visit=(s:CodeShape,depth=0)=>{if(depth>64)return;const source=map.shape(s);if(source&&!bindings.has(source.call))bindings.set(source.call,source.bindings);for(const child of 'shapes' in s?s.shapes:'shape' in s?[s.shape]:[])visit(child,depth+1);};
 visit(compiled.shape);
 return [...map.calls].sort((a,b)=>a.at-b.at).flatMap(call=>bindings.has(call)?numbersOf(context,map,call,bindings.get(call)!,false,false):[]);
}

// Changing one number ------------------------------------------------------------------------------------------------
export interface ScriptNumberEdit {
 /** `@<offset>` of a number in the source, or the name of a parameter of the script. */
 readonly site:string;
 /** The number as the caller read it there; the change is refused when the program reads otherwise now. */
 readonly expected:string;
 /** The new number, in the unit written after it (none: millimetres or degrees, as the argument takes it). */
 readonly value:string;
}
export interface ScriptNumberChange {
 readonly program:CodeProgram;
 /** What changed, in words: "line 52: 5.1 → 5.3 (parameter “pin_bore”)". */
 readonly description:string;
 readonly parameter?:string;
 readonly line:number;
 /** A fit's value in the active printer profile changes instead of the script: set it there (by hand, with the date).
  * `program` is this object as it then builds (its fit parameters set to the new value), for previews. */
 readonly fit?:{readonly id:string;readonly name:string;readonly profile:string;readonly profileName:string;readonly value:number;readonly before:number};
 /** A design parameter changes in `doc.parametric`: `program` is this object after bindings are applied, for previews. */
 readonly designParameter?:{readonly name:string;readonly expression:string;readonly before:string};
}
const DECIMAL=/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
/** Change one number of the program of code node `node` (PLAN.md P13). Throws, changing nothing, when the program reads
 * otherwise at that place, when the place is no number or when the new program does not compile. */
export function editScriptNumber(doc:CadDocument,node:string,edit:ScriptNumberEdit):ScriptNumberChange{
 const code=doc.nodes[node];if(code?.kind!=='code')throw new Error(t('Select a code object'));
 const program=code.program,{source}=program,value=edit.value.trim().replace(/^\+/,''),expected=edit.expected.trim();
 if(!DECIMAL.test(value)||!Number.isFinite(Number(value)))throw new Error(t`Give the new value as a plain number, not ${edit.value}.`);
 const written=formatScriptNumber(Number(value));
 const compiled=compileCode(program),map=codeSourceMap(compiled)!,context=contextOf(doc,node,program,map,compiled);
 const param=(name:string)=>{const d=context.declarations.get(name);return d?.kind==='param'?d:undefined;};
 const stale=(found:string)=>new Error(t`The script reads ${found} there now, not ${expected}. Read its numbers again; nothing was changed.`);
 const setOverride=(name:string):ScriptNumberChange=>{
  const driven=context.driven.get(name);if(driven!==undefined)throw new Error(t`The parameter ${quoted([name])} is driven by the design parameter expression ${driven}; change it in the Parameters panel.`);
  const override=program.parameters[name],own=plainLiteral(override);
  if(!own)throw new Error(t`The parameter ${quoted([name])} is set to the formula ${override} in this object’s parameters.`);
  const next=replaceAt(override,own.at,own.end,written);
  return finish({...program,parameters:{...program.parameters,[name]:next}},t`parameter ${quoted([name])} of the object: ${override.trim()} → ${next.trim()}`,name,sourcePosition(source,param(name)!.at).line);
 };
 function finish(next:CodeProgram,description:string,parameter:string|undefined,line:number):ScriptNumberChange{
  try{compileCode(next);}catch(error){throw new Error(t`The script does not work with ${written}: ${error instanceof Error?error.message:String(error)} Nothing was changed.`);}
  return {program:next,description,line,...(parameter?{parameter}:{})};
 }
 if(edit.site.startsWith('param:')){
  const dpName=edit.site.slice(6),parametric=doc.parametric,dp=parametric&&Object.hasOwn(parametric.parameters,dpName)?parametric.parameters[dpName]:undefined;
  if(!parametric||!dp)throw new Error(t`The design has no parameter ${quoted([dpName])}.`);
  const own=plainLiteral(dp.expression);
  if(!own)throw new Error(t`The value of the design parameter ${quoted([dpName])} is the formula ${dp.expression}; change it in the Parameters panel.`);
  if(own.text!==expected)throw stale(own.text);
  const nextExpr=replaceAt(dp.expression,own.at,own.end,written);
  const trialDoc=structuredClone(doc);
  trialDoc.parametric!.parameters[dpName]={...dp,expression:nextExpr};
  applyParametricBindings(trialDoc);
  const nextProgram=(trialDoc.nodes[node] as Extract<CadDocument['nodes'][string],{kind:'code'}>).program;
  const bound=parametric.bindings.find(b=>b.nodeId===node&&codeParameter(b.property)!==undefined&&references(b.expression).has(dpName));
  const paramName=bound?codeParameter(bound.property):undefined,decl=paramName?param(paramName):undefined;
  const change=finish(nextProgram,t`design parameter ${quoted([dpName])}: ${dp.expression.trim()} → ${nextExpr.trim()}`,dpName,decl?sourcePosition(source,decl.at).line:1);
  return {...change,designParameter:{name:dpName,expression:nextExpr,before:dp.expression.trim()}};
 }
 if(edit.site.startsWith('fit:')){
  const fit=findFit(edit.site.slice(4)),names=fit?Object.keys(context.fits).filter(name=>findFit(context.fits[name])?.id===fit.id):[];
  if(!fit||!names.length)throw new Error(t`The script names no fit ${edit.site.slice(4)}.`);
  if(!context.profile)throw new Error(t('No printer profile is active: scripts keep their own defaults.'));
  for(const name of names){const driven=context.driven.get(name);if(driven!==undefined)throw new Error(t`The parameter ${quoted([name])} is driven by the design parameter expression ${driven}; change it in the Parameters panel.`);}
  const before=fitValue(context.profile,fit).value;
  if(Number(expected)!==Number(formatScriptNumber(before)))throw stale(formatScriptNumber(before));
  const amount=Number(written);
  if(Math.abs(amount-fit.nominalMm)>Math.max(1,fit.nominalMm*.1))throw new Error(t`${t(fit.name)} takes a value near ${String(fit.nominalMm)} mm.`);
  const label=profileLabel(context.profile),parameters={...program.parameters};for(const name of names)parameters[name]=`${written} mm`;
  const change=finish({...program,parameters},t`fit “${t(fit.name)}” in the profile ${label}: ${formatScriptNumber(before)} → ${written} mm (set by hand)`,names[0],sourcePosition(source,param(names[0])!.at).line);
  return {...change,fit:{id:fit.id,name:fit.name,profile:context.profile.id,profileName:label,value:amount,before}};
 }
 if(!edit.site.startsWith('@')){
  const name=edit.site,declaration=param(name);
  if(!declaration)throw new Error(t`The script has no parameter ${quoted([name])}.`);
  const driven=context.driven.get(name);if(driven!==undefined)throw new Error(t`The parameter ${quoted([name])} is driven by the design parameter expression ${driven}; change it in the Parameters panel.`);
  if(fitOf(context,name)&&context.profile)return editScriptNumber(doc,node,{...edit,site:`fit:${fitOf(context,name)!.id}`});
  if(!fitOf(context,name)&&Object.hasOwn(program.parameters,name)){const own=plainLiteral(program.parameters[name]);if(!own||own.text!==expected)throw stale(program.parameters[name].trim());return setOverride(name);}
  const own=plainLiteral(declaration.value.text,declaration.value.at);
  if(!own)throw new Error(t`The value of the parameter ${quoted([name])} is the formula ${declaration.value.text}; change it in the script.`);
  return editScriptNumber(doc,node,{site:`@${own.at}`,expected,value:edit.value});
 }
 const at=Number(edit.site.slice(1));
 if(!Number.isSafeInteger(at)||at<0||at>=source.length)throw new Error(t`There is no number at ${edit.site} in the script.`);
 // The number must be one the parser read in an argument or a declaration, not one in a comment or a text.
 const scalars:Scalar[]=[...map.declarations.map(d=>d.value)];
 const collect=(value:unknown,depth=0):void=>{if(depth>40||!value||typeof value!=='object')return;if(Array.isArray(value)){for(const item of value)collect(item,depth+1);return;}const record=value as Record<string,unknown>;if(typeof record.text==='string'&&typeof record.at==='number'&&!('name' in record)){scalars.push(record as unknown as Scalar);return;}for(const [key,inner] of Object.entries(record))if(key!=='message')collect(inner,depth+1);};
 for(const call of map.calls)collect(call);
 for(const prof of map.profiles)collect(prof);
 const within=scalars.find(s=>s.at<=at&&at<s.at+s.text.length);
 const literal=within&&[...literals(within.text,within.at),...(()=>{const p=plainLiteral(within.text,within.at);return p?[p]:[];})()].find(l=>l.at===at);
 if(!within||!literal)throw new Error(t`There is no number at ${edit.site} in the script.`);
 const found=source.slice(literal.at,literal.end);
 if(found!==expected)throw stale(found);
 // A parameter's value: the parameter changes, where its value is set.
 const owner=map.declarations.find(d=>d.value===within||d.value.at===within.at);
 if(owner?.kind==='param'){
  const driven=context.driven.get(owner.name);if(driven!==undefined)throw new Error(t`The parameter ${quoted([owner.name])} is driven by the design parameter expression ${driven}; change it in the Parameters panel.`);
  if(fitOf(context,owner.name)&&context.profile)throw new Error(t`The parameter ${quoted([owner.name])} comes from the printer profile ${profileLabel(context.profile)} (fit “${t(fitOf(context,owner.name)!.name)}”); change the fit: fit:${fitOf(context,owner.name)!.id}.`);
  if(!fitOf(context,owner.name)&&Object.hasOwn(program.parameters,owner.name))return setOverride(owner.name);
 }
 const next={...program,source:replaceAt(source,literal.at,literal.end,written)};
 const {line,column}=sourcePosition(source,at);
 return finish(next,(owner?owner.kind==='param'?t`parameter ${quoted([owner.name])}, line ${line}: ${found} → ${written}`:t`constant ${quoted([owner.name])}, line ${line}: ${found} → ${written}`:t`line ${line}, column ${column}: ${found} → ${written}`),owner?.kind==='param'?owner.name:undefined,line);
}
/** The program with target `target` set to `value` (millimetres or degrees; a plain number for a scalar). */
export function scriptNumberEdit(target:ScriptNumberTarget,value:number):ScriptNumberEdit{
 return {site:target.site,expected:target.text,value:formatScriptNumber(value/target.factor)};
}

// What a change does -------------------------------------------------------------------------------------------------
interface Instance {readonly leaf:CodeShape;readonly placement:Placement|undefined}
const leafKeys=new WeakMap<CodeShape,string>();
const leafKey=(leaf:CodeShape)=>{let key=leafKeys.get(leaf);if(key===undefined){key=JSON.stringify(leaf);leafKeys.set(leaf,key);}return key;};
/** Every copy of every shape that makes faces, by its place in the tree and its copy of each repeat. */
export function scriptInstances(shape:CodeShape):Map<string,Instance>{
 const out=new Map<string,Instance>();
 const visit=(s:CodeShape,at:string,m:Placement|undefined,depth:number)=>{
  if(depth>64||out.size>20000)return;
  const inner=operands(s);
  if(!inner.length){out.set(at,{leaf:s,placement:m});return;}
  if(s.kind==='repeat'){for(let copy=0;copy<s.count;copy++){const own=ownPlacement(s,copy);visit(s.shape,`${at}/0~${copy}`,m&&own&&mul(m,own),depth+1);}return;}
  const own=ownPlacement(s,0);inner.forEach((child,i)=>visit(child,`${at}/${i}`,m&&own&&mul(m,own),depth+1));
 };
 visit(shape,'',IDENTITY,0);return out;
}
const samePlacement=(a:Placement|undefined,b:Placement|undefined)=>!a||!b?a===b:a.every((v,i)=>Math.abs(v-b[i])<=1e-9*(1+Math.abs(v)));
/** The copies of shapes that differ between two compiled programs: changed and new ones, with their new form. */
export function changedInstances(before:CodeShape,after:CodeShape):Instance[]{
 const old=scriptInstances(before),out:Instance[]=[];
 for(const [at,instance] of scriptInstances(after)){const was=old.get(at);if(!was||leafKey(was.leaf)!==leafKey(instance.leaf)||!samePlacement(was.placement,instance.placement))out.push(instance);}
 return out;
}
/** The program with one number changed, compiled; or the reason it does not compile. */
export function trialProgram(doc:CadDocument,node:string,target:ScriptNumberTarget,value:number):{program:CodeProgram;compiled:CompiledCode}{
 const program=editScriptNumber(doc,node,scriptNumberEdit(target,value)).program;
 return {program,compiled:compileCode(program)};
}
/** How many copies of shapes a change of `target` by a small step changes ("changes all 6"). */
export function scriptNumberReach(doc:CadDocument,node:string,target:ScriptNumberTarget,compiled?:CompiledCode):number{
 const code=doc.nodes[node];if(code?.kind!=='code')return 0;
 const before=compiled??compileCode(code.program),step=Math.max(Math.abs(target.value)*.01,.01*target.factor)*(target.value<0?-1:1);
 try{return changedInstances(before.shape,trialProgram(doc,node,target,target.value+step).compiled.shape).length;}
 catch{try{return changedInstances(before.shape,trialProgram(doc,node,target,target.value-step).compiled.shape).length;}catch{return 0;}}
}

/** 2D bounding box `[minX, minY, maxX, maxY]` of a compiled profile, or undefined when empty. */
function profileBounds(profile:CodeProfile,depth=0):[number,number,number,number]|undefined{
 if(depth>32)return undefined;
 const boxOf=(pts:readonly (readonly [number,number])[]):[number,number,number,number]|undefined=>{
  if(!pts.length)return undefined;
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const [x,y] of pts){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}
  return [x0,y0,x1,y1];
 };
 switch(profile.kind){
  case 'empty':return undefined;
  case 'circle':return [-profile.radius,-profile.radius,profile.radius,profile.radius];
  case 'rectangle':return profile.center?[-profile.size[0]/2,-profile.size[1]/2,profile.size[0]/2,profile.size[1]/2]:[0,0,profile.size[0],profile.size[1]];
  case 'polygon':return boxOf(profile.contours.flat());
  case 'text':return [0,0,Math.max(profile.size,profile.text.length*profile.size*.6),profile.size];
  case 'resize':return [0,0,profile.size[0],profile.size[1]];
  case 'move':{const b=profileBounds(profile.profile,depth+1);return b?[b[0]+profile.vector[0],b[1]+profile.vector[1],b[2]+profile.vector[0],b[3]+profile.vector[1]]:undefined;}
  case 'scale':{const b=profileBounds(profile.profile,depth+1);if(!b)return undefined;const xs=[b[0]*profile.vector[0],b[2]*profile.vector[0]],ys=[b[1]*profile.vector[1],b[3]*profile.vector[1]];return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];}
  case 'rotate':{const b=profileBounds(profile.profile,depth+1);if(!b)return undefined;const a=profile.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return boxOf([[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]]].map(([x,y])=>[x*c-y*s,x*s+y*c] as const));}
  case 'offset':{const b=profileBounds(profile.profile,depth+1);return b?[b[0]-profile.distance,b[1]-profile.distance,b[2]+profile.distance,b[3]+profile.distance]:undefined;}
  case 'affine':{const b=profileBounds(profile.profile,depth+1);if(!b)return undefined;const m=profile.matrix;return boxOf([[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]]].map(([x,y])=>[m[0]*x+m[1]*y+m[2],m[3]*x+m[4]*y+m[5]] as const));}
  case 'subtract':case 'intersect':return profile.profiles[0]?profileBounds(profile.profiles[0],depth+1):undefined;
  case 'union':case 'hull':case 'minkowski':{const bs=profile.profiles.map(p=>profileBounds(p,depth+1)).filter((b):b is [number,number,number,number]=>!!b);return bs.length?[Math.min(...bs.map(b=>b[0])),Math.min(...bs.map(b=>b[1])),Math.max(...bs.map(b=>b[2])),Math.max(...bs.map(b=>b[3]))]:undefined;}
 }
}
/** The `index`-th vertex of the first `polygon` inside `profile`, transformed through enclosing 2D transforms. */
function profilePolygonPoint(profile:CodeProfile,index:number,depth=0):[number,number]|undefined{
 if(depth>32)return undefined;
 switch(profile.kind){
  case 'polygon':{const pt=profile.contours[0]?.[index];return pt?[pt[0],pt[1]]:undefined;}
  case 'move':{const p=profilePolygonPoint(profile.profile,index,depth+1);return p?[p[0]+profile.vector[0],p[1]+profile.vector[1]]:undefined;}
  case 'scale':{const p=profilePolygonPoint(profile.profile,index,depth+1);return p?[p[0]*profile.vector[0],p[1]*profile.vector[1]]:undefined;}
  case 'rotate':{const p=profilePolygonPoint(profile.profile,index,depth+1);if(!p)return undefined;const a=profile.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return [p[0]*c-p[1]*s,p[0]*s+p[1]*c];}
  case 'affine':{const p=profilePolygonPoint(profile.profile,index,depth+1);if(!p)return undefined;const m=profile.matrix;return [m[0]*p[0]+m[1]*p[1]+m[2],m[3]*p[0]+m[4]*p[1]+m[5]];}
  case 'offset':case 'resize':return profilePolygonPoint(profile.profile,index,depth+1);
  case 'union':case 'subtract':case 'intersect':case 'hull':case 'minkowski':{for(const child of profile.profiles){const p=profilePolygonPoint(child,index,depth+1);if(p)return p;}return undefined;}
  default:return undefined;
 }
}
/** Points of the shape that made the face which may move with number `number`: on the sides that number sizes, the one
 * nearer the tap first; else the tapped point. For a bore, offers visible rim points around both ends too. */
function referencePoints(leaf:CodeShape,number:ScriptNumber,point:Vec3,normal:Vec3,hole=false):Vec3[]{
 const sign=(v:number,fallback:number)=>Math.abs(v)>.3?Math.sign(v):fallback>=0?1:-1;
 if(!number.own)return [point];
 const role=number.role,both=(p:Vec3,i:number,half:number):Vec3[]=>{const s=sign(normal[i],point[i]);return [s,-s].map(k=>{const q=[...p] as Vec3;q[i]=k*half;return q;});};
 if(leaf.kind==='box'&&role.startsWith('size-')){const i='xyz'.indexOf(role.slice(5));return both(point,i,leaf.size[i]/2);}
 if((leaf.kind==='cylinder'||leaf.kind==='frustum')&&role==='height')return both(point,2,leaf.height/2);
 if((leaf.kind==='cylinder'||leaf.kind==='frustum')&&role.startsWith('radius')&&hole){
  const angle=Math.hypot(point[0],point[1])>1e-9?Math.atan2(point[1],point[0]):0;
  const clampedZ=Math.max(-leaf.height/2,Math.min(leaf.height/2,point[2]));
  const nearEnd=point[2]>=0?leaf.height/2:-leaf.height/2,farEnd=-nearEnd;
  const zs=leaf.kind==='frustum'?(role==='radius-bottom'?[-leaf.height/2]:role==='radius-top'?[leaf.height/2]:[nearEnd,farEnd,clampedZ]):[nearEnd,farEnd,clampedZ];
  const rAt=(z:number)=>leaf.kind==='cylinder'?leaf.radius:leaf.bottom+(leaf.top-leaf.bottom)*(z/leaf.height+.5);
  const out:Vec3[]=[];
  for(const z of zs){const r=rAt(z);for(const da of [0,Math.PI,Math.PI/2,-Math.PI/2])out.push([r*Math.cos(angle+da),r*Math.sin(angle+da),z]);}
  return out;
 }
 // Point lists: extrude, revolve, polyhedron, loft, polygon2d.
 if(leaf.kind==='extrude'&&/^point-[xy]:\d+$/.test(role)){
  const idx=Number(role.split(':')[1]),pt=leaf.points[idx];
  if(pt)return [[pt[0],pt[1],leaf.height],[pt[0],pt[1],Math.max(0,Math.min(leaf.height,point[2]))]];
 }
 if(leaf.kind==='revolve'&&/^point-[rz]:\d+$/.test(role)){
  const idx=Number(role.split(':')[1]),pt=profilePolygonPoint(leaf.profile,idx),angle=Math.hypot(point[0],point[1])>1e-9?Math.atan2(point[1],point[0]):0;
  if(pt)return [[pt[0]*Math.cos(angle),pt[0]*Math.sin(angle),pt[1]]];
 }
 if(leaf.kind==='polyhedron'&&/^point-[xyz]:\d+$/.test(role)){
  const idx=Number(role.split(':')[1]),pt=leaf.points[idx];
  if(pt)return [[pt[0],pt[1],pt[2]]];
 }
 if(leaf.kind==='polyhedron'&&/^section-[xyz]:\d+:\d+$/.test(role)){
  const [,s,i]=role.split(':'),secs=leaf.closest??leaf.smooth??leaf.ruled,pt=secs?.[Number(s)]?.[Number(i)];
  if(pt)return [[pt[0],pt[1],pt[2]]];
  if(leaf.points.length)return leaf.points.slice(0,16);
 }
 if(leaf.kind==='profile-extrude'&&/^profile-point-[xy]:\d+$/.test(role)){
  const idx=Number(role.split(':')[1]),pt=profilePolygonPoint(leaf.profile,idx);
  if(pt)return [[pt[0],pt[1],leaf.height],[pt[0],pt[1],Math.max(0,Math.min(leaf.height,point[2]))]];
 }
 // Profile numbers: offer cardinal sides of the 2D profile bounds as well as the tapped point.
 if((leaf.kind==='profile-extrude'||leaf.kind==='revolve')&&role.startsWith('profile')){
  const b=profileBounds(leaf.profile),z=leaf.kind==='profile-extrude'?Math.max(0,Math.min(leaf.height,point[2])):point[2];
  if(b){
   const cx=(b[0]+b[2])/2,cy=(b[1]+b[3])/2;
   return [[point[0],point[1],z],[b[2],cy,z],[b[0],cy,z],[cx,b[3],z],[cx,b[1],z]];
  }
 }
 return [referencePoint(leaf,number,point)];
}
function referencePoint(leaf:CodeShape,number:ScriptNumber,point:Vec3):Vec3{
 const role=number.role;
 if((leaf.kind==='cylinder'||leaf.kind==='frustum'||leaf.kind==='sphere')&&role.startsWith('radius')){
  const angle=Math.hypot(point[0],point[1])>1e-9?Math.atan2(point[1],point[0]):0;
  if(leaf.kind==='sphere'){const l=Math.hypot(...point);return l>1e-9?point.map(v=>v/l*leaf.radius) as Vec3:[leaf.radius,0,0];}
  const z=leaf.kind==='frustum'?(role==='radius-bottom'?-1:role==='radius-top'?1:0)*leaf.height/2:Math.max(-leaf.height/2,Math.min(leaf.height/2,point[2]));
  const r=leaf.kind==='cylinder'?leaf.radius:role==='radius-bottom'?leaf.bottom:leaf.top;
  return [r*Math.cos(angle),r*Math.sin(angle),z];
 }
 if((leaf.kind==='extrude'||leaf.kind==='profile-extrude')&&role==='height')return [point[0],point[1],leaf.height];
 return point;
}
/** Where a point of a shape goes when the shape takes another size: scaled with it. */
function scaledPoint(before:CodeShape,after:CodeShape,p:Vec3,role='',delta=0):Vec3{
 const ratio=(a:number,b:number)=>Math.abs(a)>1e-12?b/a:1;
 if(before.kind==='box'&&after.kind==='box')return p.map((v,i)=>v*ratio(before.size[i],after.size[i])) as Vec3;
 if(before.kind==='sphere'&&after.kind==='sphere')return p.map(v=>v*ratio(before.radius,after.radius)) as Vec3;
 if(before.kind==='cylinder'&&after.kind==='cylinder'){const r=ratio(before.radius,after.radius);return [p[0]*r,p[1]*r,p[2]*ratio(before.height,after.height)];}
 if(before.kind==='frustum'&&after.kind==='frustum'){
  const at=(s:{bottom:number;top:number;height:number},z:number)=>s.bottom+(s.top-s.bottom)*(z/s.height+.5),z=p[2]*ratio(before.height,after.height),r=ratio(at(before,p[2]),at(after,z));
  return [p[0]*r,p[1]*r,z];
 }
 if(before.kind==='extrude'&&after.kind==='extrude'){
  if(/^point-[xy]:\d+$/.test(role)){const idx=Number(role.split(':')[1]),pt=after.points[idx];if(pt)return [pt[0],pt[1],p[2]*ratio(before.height,after.height)];}
  return [p[0],p[1],p[2]*ratio(before.height,after.height)];
 }
 if(before.kind==='revolve'&&after.kind==='revolve'&&/^point-[rz]:\d+$/.test(role)){
  const idx=Number(role.split(':')[1]),pt=profilePolygonPoint(after.profile,idx),angle=Math.hypot(p[0],p[1])>1e-9?Math.atan2(p[1],p[0]):0;
  if(pt)return [pt[0]*Math.cos(angle),pt[0]*Math.sin(angle),pt[1]];
 }
 if(before.kind==='polyhedron'&&after.kind==='polyhedron'&&/^point-[xyz]:\d+$/.test(role)){
  const idx=Number(role.split(':')[1]),pt=after.points[idx];if(pt)return [pt[0],pt[1],pt[2]];
 }
 if(before.kind==='polyhedron'&&after.kind==='polyhedron'&&/^section-[xyz]:\d+:\d+$/.test(role)){
  const [,s,i]=role.split(':'),secs=after.closest??after.smooth??after.ruled,pt=secs?.[Number(s)]?.[Number(i)];
  if(pt)return [pt[0],pt[1],pt[2]];
  const match=before.points.findIndex(q=>q[0]===p[0]&&q[1]===p[1]&&q[2]===p[2]);
  if(match>=0&&after.points[match])return after.points[match];
 }
 if(before.kind==='profile-extrude'&&after.kind==='profile-extrude'){
  const z=p[2]*ratio(before.height,after.height);
  if(/^profile-point-[xy]:\d+$/.test(role)){const idx=Number(role.split(':')[1]),pt=profilePolygonPoint(after.profile,idx);if(pt)return [pt[0],pt[1],z];}
  if(role.startsWith('profile')){
   const b0=profileBounds(before.profile),b1=profileBounds(after.profile);
   if(b0&&b1){
    if(role==='profile-turn'){const cx=(b0[0]+b0[2])/2,cy=(b0[1]+b0[3])/2,a=delta*Math.PI/180,c=Math.cos(a),s=Math.sin(a),dx=p[0]-cx,dy=p[1]-cy;return [cx+dx*c-dy*s,cy+dx*s+dy*c,z];}
    const map1=(v:number,a0:number,a1:number,c0:number,c1:number)=>Math.abs(a1-a0)>1e-9?c0+(v-a0)/(a1-a0)*(c1-c0):(c0+c1)/2+(v-(a0+a1)/2);
    return [map1(p[0],b0[0],b0[2],b1[0],b1[2]),map1(p[1],b0[1],b0[3],b1[1],b1[3]),z];
   }
  }
  return [p[0],p[1],z];
 }
 if(before.kind==='revolve'&&after.kind==='revolve'&&role.startsWith('profile')){
  const b0=profileBounds(before.profile),b1=profileBounds(after.profile);
  if(b0&&b1){
   const map1=(v:number,a0:number,a1:number,c0:number,c1:number)=>Math.abs(a1-a0)>1e-9?c0+(v-a0)/(a1-a0)*(c1-c0):(c0+c1)/2+(v-(a0+a1)/2);
   return [map1(p[0],b0[0],b0[2],b1[0],b1[2]),map1(p[1],b0[1],b0[3],b1[1],b1[3]),p[2]];
  }
 }
 return p;
}
export interface ScriptNumberMotion {readonly at:Vec3;readonly direction:Vec3;readonly perMm:number}
/**
 * Candidate arrows for changing `number` on `face`: where each arrow stands (`at`, in the object's frame), the direction
 * the number grows to, and how much the number grows per millimetre. Returns multiple candidates for hidden bores so the
 * view can pick a visible rim point, and falls back to copy 1 for repeat spacing on copy 0.
 */
export function scriptNumberMotions(doc:CadDocument,face:ScriptFace,number:ScriptNumber,point:Vec3,normal:Vec3):ScriptNumberMotion[]{
 const target=number.target;if(!target||!face.placement)return [];
 const inverse=invert(face.placement);if(!inverse)return [];
 const leaf=face.path[face.path.length-1],local=applyPlacement(inverse,point),n=applyPlacement([inverse[0],inverse[1],inverse[2],0,inverse[4],inverse[5],inverse[6],0,inverse[8],inverse[9],inverse[10],0],normal);
 const hole=isHole(face.path,face.operands),step=Math.max(Math.abs(target.value)*.02,.05*target.factor);
 for(const delta of [step,-step]){
  let moved:ScriptFace;
  try{const {program}=trialProgram(doc,face.node,target,target.value+delta);moved=withProgram(face,program);}catch{continue;}
  if(!moved.placement)return [];
  const sign=delta>0?1:-1,out:ScriptNumberMotion[]=[];
  for(const p of referencePoints(leaf,number,local,n,hole)){
   const at=applyPlacement(face.placement,p),after=applyPlacement(moved.placement,scaledPoint(leaf,moved.path[moved.path.length-1],p,number.role,delta)),d=after.map((v,i)=>v-at[i]),length=Math.hypot(...d);
   if(length<1e-9*(1+Math.abs(delta)))continue;
   out.push({at,direction:d.map(v=>sign*v/length) as Vec3,perMm:Math.abs(delta)/length});
  }
  if(out.length)return out;
  // Repeat spacing on copy 0: copy 0 stays put when spacing changes, so place the spacing arrow on copy 1 instead.
  if(number.role.startsWith('spacing-')){
   const repeats=face.path.slice(0,-1).filter(s=>s.kind==='repeat');
   const rPos=repeats.findIndex(s=>face.map.shape(s)?.call.at===number.call.at);
   const copyIndex=rPos>=0?repeats.length-1-rPos:-1;
   if(copyIndex>=0&&(face.copies[copyIndex]??0)===0){
    const nextCopies=Array.from({length:repeats.length},(_,i)=>i===copyIndex?1:face.copies[i]??0);
    const p0=placementAlong(face.path,nextCopies),p1=placementAlong(moved.path,nextCopies);
    if(p0&&p1){
     const at=applyPlacement(p0,local),after=applyPlacement(p1,local),d=after.map((v,i)=>v-at[i]),length=Math.hypot(...d);
     if(length>=1e-9*(1+Math.abs(delta)))return [{at,direction:d.map(v=>sign*v/length) as Vec3,perMm:Math.abs(delta)/length}];
    }
   }
  }
  return [];
 }
 return [];
}
/**
 * Which way and how fast the face moves when `number` changes: `point` and `normal` lie on the face in the object's own
 * frame. Returns where the arrow stands (`at`, in the object's frame), the direction the number grows to, and how much the
 * number grows per millimetre; undefined when the face does not move with it.
 */
export function scriptNumberMotion(doc:CadDocument,face:ScriptFace,number:ScriptNumber,point:Vec3,normal:Vec3):ScriptNumberMotion|undefined{
 return scriptNumberMotions(doc,face,number,point,normal)[0];
}
/** The same face in another version of the program (the same place in the tree, the same copies). */
function withProgram(face:ScriptFace,program:CodeProgram):ScriptFace{
 const compiled=compileCode(program),map=codeSourceMap(compiled)!,path:CodeShape[]=[compiled.shape];
 for(const i of face.operands){const next=operands(path[path.length-1])[i];if(!next)throw new Error(t('The script no longer makes this face. Tap the face again.'));path.push(next);}
 const placement=placementAlong(path,face.copies);
 return {...face,program,compiled,map,path,...(placement?{placement}:{placement:undefined})};
}
export type {CodeProfile};
