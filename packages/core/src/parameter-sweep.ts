// SPDX-License-Identifier: BSD-3-Clause
/**
 * Parameter sweep (read-only): the model evaluated over a list or range of values of one parameter,
 * optionally crossed with a second, without changing the document. A parameter is either a named
 * parameter of the document (the Parameters panel's table) or a `param` of a coded body (its
 * override). Each case reports whether the model builds (and the message when it does not), volume,
 * area, bounding box, mass where a body has a physics material, and optionally the interference and
 * printability checks.
 *
 *   sweep                                         list the parameters a sweep can vary
 *   sweep <parameter> <values> [by <parameter> <values>] [interference [<clearance mm>]] [printability]
 *   sweep apply <parameter> <value> [by <parameter> <value>]     commit values as one Undo step
 *
 * <parameter> is a document parameter's name, or `<body>.<param>` for a coded body (the body's name
 * or id; quote names with spaces: "Lid plate".wall). <values> is a list `10,15,20` or a range
 * `10..30 [step 5 | count 5]` (count 5 when neither is given), in the parameter's own unit.
 *
 * Core holds the plain data, the parser, the variant builder and the formatters; a host measures the
 * evaluated meshes (`DesignMeasureHost`, packages/geometry/src/analysis/design-measure.ts). Nothing
 * here adds persisted data: variants are built on private trial sessions, and only `sweep apply`
 * commits, through the session's ordinary parameter and code edits.
 */
import type {CadDocument,SolidNode} from './document.js';
import type {CadSession} from './session.js';
import {createCadSession} from './session.js';
import {createDocumentCommand} from './session-commands.js';
import type {KernelIdentity} from './session-commands.js';
import {commandNumber,commandTokens} from './command-arguments.js';
import type {CommandToken} from './command-arguments.js';
import {evaluateParameters} from './parameters.js';
import type {ParameterUnit} from './parameters.js';
import {compileCode} from './code.js';
import {generatorFields} from './generators.js';
import type {GeneratorRecipe} from './generators.js';
import type {SketchSolver} from './sketch-rules.js';
import {t} from './i18n.js';
import {evaluateRequirements,measureRequirementHoles,requirementGaps} from './requirements.js';
import type {HoleMeasures,RequirementResult} from './requirements.js';
import type {ExactCommandHost} from './exact-commands.js';

export const PARAMETER_SWEEP_VERSION=1;
/** Model evaluations one sweep may run (values of the first parameter × values of the second). */
export const SWEEP_MAX_EVALUATIONS=50;
/** Values a range gets when it names neither a step nor a count. */
export const SWEEP_DEFAULT_COUNT=5;
/** History label of `sweep apply` and the dialog's Apply (translated by `translateHistoryLabel`). */
export const SWEEP_APPLY_LABEL='Apply parameter sweep value';

// Measurement of an evaluated model (the sweep's cases, and the revision diff's geometry).
export interface DesignMeasureRequest {
 /** Overlapping solid pairs (and pairs closer than the clearance, when given). */
 readonly interference?:{readonly clearanceMm?:number;readonly minVolumeMm3?:number};
 /** The printability check's issues (watertightness, thin walls, overhangs) at its default settings. */
 readonly printability?:boolean;
 /** The smallest gap between pairs of bodies, searched up to `searchMm` (requirements: clearance). */
 readonly gaps?:readonly {readonly a:string;readonly b:string;readonly searchMm:number;
  /** Free travel of `a` along ±this axis, or ±X and ±Y (`xy`), before it runs into `b`, instead of the smallest gap. */
  readonly direction?:'x'|'y'|'z'|'xy'}[];
}
export interface DesignMeasureBody {
 readonly id:string;readonly name:string;
 readonly volumeMm3:number;readonly areaMm2:number;
 readonly boundsMm:{readonly min:readonly number[];readonly max:readonly number[]};
}
export interface DesignMeasurement {
 /** Solid top-level bodies (no reference helpers or hole cutters). */
 readonly bodies:readonly DesignMeasureBody[];
 readonly interference?:{
  readonly interfering:readonly {readonly a:string;readonly b:string;readonly volumeMm3:number}[];
  readonly closerThanClearance:readonly {readonly a:string;readonly b:string;readonly gapMm:number}[];
 };
 readonly printability?:{readonly issues:readonly string[]};
 /** Per asked pair: the common volume when they overlap, else the gap, or null when none is closer than `searchMm`. */
 readonly gaps?:readonly {readonly a:string;readonly b:string;readonly searchMm:number;readonly overlapMm3:number;readonly gapMm:number|null;
  readonly direction?:'x'|'y'|'z'|'xy';
  /** Directional: the way it runs into `b` first ("+X", "-Y", …). */
  readonly towards?:string}[];
}
export interface DesignMeasureHost {
 measure(document:CadDocument,request:DesignMeasureRequest,signal?:AbortSignal):Promise<DesignMeasurement>;
}

/** A parameter a sweep can vary. */
export interface SweepParameter {
 /** How a command names it: the document parameter's name, or `<body>.<param>`. */
 readonly key:string;
 readonly kind:'document'|'code'|'generator';
 readonly name:string;
 /** The coded or generated body. */
 readonly nodeId?:string;
 readonly body?:string;
 readonly unit:ParameterUnit;
 /** Current value in `unit`, and the expression that gives it. */
 readonly value:number;
 readonly expression:string;
 /** Declared range ends when the parameter carries explicit bounds (e.g. shape-generator fields). */
 readonly min?:number;
 readonly max?:number;
}
/** Async outline-constraint solver matching `CadSession.setParametricWithOutlineSolve`. */
export type SweepOutlineSolver=SketchSolver;
export interface SweepBuildOptions {
 readonly kernels?:readonly KernelIdentity[];
 readonly generated?:(recipe:GeneratorRecipe,name:string)=>CadDocument;
 readonly solveOutline?:SweepOutlineSolver;
 readonly signal?:AbortSignal;
}
export interface SweepAxis {readonly parameter:SweepParameter;readonly values:readonly number[]}
export interface ParameterSweepRequest {
 readonly axes:readonly [SweepAxis]|readonly [SweepAxis,SweepAxis];
 readonly checks?:DesignMeasureRequest;
}
export interface SweepBody extends DesignMeasureBody {
 /** At the body's physics density; absent when the body has no physics material. */
 readonly massG?:number;
}
export interface SweepCase {
 /** One value per axis, in axis order. */
 readonly values:readonly number[];
 readonly ok:boolean;
 /** Why the model does not build (or the check fails) for these values. */
 readonly error?:string;
 readonly bodies:readonly SweepBody[];
 readonly total:{readonly volumeMm3:number;readonly areaMm2:number;readonly boundsMm:{readonly min:readonly number[];readonly max:readonly number[]}|null;readonly massG:number|null};
 readonly interference?:{readonly pairs:number;readonly overlapMm3:number;readonly closer:number};
 readonly printability?:{readonly issues:readonly string[]};
 /** The model's requirements in this case (holes, which need the exact body, are not checked in a sweep). */
 readonly requirements?:{readonly held:number;readonly broken:readonly string[];readonly unchecked:number;readonly results:readonly RequirementResult[]};
}
export interface ParameterSweepReport {
 readonly version:typeof PARAMETER_SWEEP_VERSION;
 readonly parameters:readonly SweepParameter[];
 readonly checks:{readonly interference:boolean;readonly clearanceMm?:number;readonly printability:boolean};
 readonly cases:readonly SweepCase[];
 readonly built:number;
 readonly failed:number;
}
/** One parameter set to one value (a case, or `sweep apply`). */
export interface SweepAssignment {readonly parameter:SweepParameter;readonly value:number}

const fmt=(value:number,digits=3)=>String(Number(value.toFixed(digits))+0);
/** A value as the expression a parameter is set to (plain decimal, in the parameter's unit). */
export const sweepValueExpression=(value:number)=>String(Number(value.toPrecision(12))+0);
const quote=(value:string)=>/^[A-Za-z0-9_.-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const unitSuffix=(unit:ParameterUnit)=>unit==='scalar'?'':unit==='deg'?'°':' mm';
const usage=()=>t('Usage: sweep [<parameter> <values> [by <parameter> <values>] [interference [<clearance mm>]] [printability] | apply <parameter> <value> [by <parameter> <value>]]');

/** The parameters of `doc` a sweep can vary: document parameters, coded bodies' params, and shape-generator preset parameters. */
export function sweepParameters(doc:CadDocument):SweepParameter[]{
 const result:SweepParameter[]=[];
 const design=doc.parametric;
 if(design&&Object.keys(design.parameters).length){
  let values:ReturnType<typeof evaluateParameters>|undefined;
  try{values=evaluateParameters(design);}catch{values=undefined;}
  for(const [name,p] of Object.entries(design.parameters))result.push({key:name,kind:'document',name,unit:p.unit,value:values?.[name]?.value??Number.NaN,expression:p.expression});
 }
 const coded=Object.values(doc.nodes).filter((node):node is Extract<SolidNode,{kind:'code'}>=>node.kind==='code');
 const generated=doc.roots.map(id=>doc.nodes[id]).filter((node):node is SolidNode&{generator:GeneratorRecipe}=>Boolean(node?.generator));
 const names=new Map<string,number>();for(const node of [...coded,...generated])names.set(node.name,(names.get(node.name)??0)+1);
 for(const node of coded){
  let compiled:ReturnType<typeof compileCode>;
  try{compiled=compileCode(node.program);}catch{continue;}
  const body=names.get(node.name)===1&&!/^\s|\s$/.test(node.name)?node.name:node.id;
  for(const [name,p] of Object.entries(compiled.parameters)){
   result.push({key:`${body}.${name}`,kind:'code',name,nodeId:node.id,body:node.name,unit:p.unit,value:compiled.values[name]?.value??Number.NaN,expression:node.program.parameters[name]??p.expression});
  }
 }
 for(const node of generated){
  const body=names.get(node.name)===1&&!/^\s|\s$/.test(node.name)?node.name:node.id;
  const fieldMeta=new Map(generatorFields(node.generator.preset).map(f=>[f.key,f]));
  for(const [name,val] of Object.entries(node.generator.values)){
   if(typeof val!=='number'||!Number.isFinite(val))continue;
   const meta=fieldMeta.get(name);
   const label=meta?.label??'';
   const unit:ParameterUnit=/\(mm\)/i.test(label)?'mm':/\(°|deg\)/i.test(label)?'deg':'scalar';
   result.push({key:`${body}.${name}`,kind:'generator',name,nodeId:node.id,body:node.name,unit,value:val,expression:sweepValueExpression(val),...(meta?{min:meta.min,max:meta.max}:{})});
  }
 }
 return result;
}
/** "width" or "Lid · wall". */
export function sweepParameterLabel(parameter:SweepParameter):string{
 return parameter.kind==='document'?parameter.name:`${parameter.body} · ${parameter.name}`;
}
/** "width = 15 mm". */
export function sweepValueLabel(parameter:SweepParameter,value:number):string{
 return `${sweepParameterLabel(parameter)} = ${fmt(value,6)}${unitSuffix(parameter.unit)}`;
}

/** Finds a parameter by its key, `<id>.<param>`, or a document parameter's name. */
export function findSweepParameter(doc:CadDocument,text:string,parameters=sweepParameters(doc)):SweepParameter{
 const exact=parameters.filter(p=>p.key===text);
 if(exact.length===1)return exact[0];
 const dot=text.lastIndexOf('.');
 if(dot>0){
  const body=text.slice(0,dot),name=text.slice(dot+1);
  const matches=parameters.filter(p=>(p.kind==='code'||p.kind==='generator')&&p.name===name&&(p.nodeId===body||p.body===body));
  if(matches.length===1)return matches[0];
  if(matches.length>1)throw new Error(t`Several coded bodies are named ${body}; name the body by its id: <id>.${name}`);
 }
 throw new Error(t`Unknown parameter “${text}”. Type sweep to list the parameters.`);
}

/** Values of a range `from..to` with a step or a count (inclusive of both ends where the step lands on them). */
export function sweepRange(from:number,to:number,options:{step?:number;count?:number}={}):number[]{
 if(!Number.isFinite(from)||!Number.isFinite(to))throw new Error(t('Enter a finite number.'));
 if(options.step!==undefined&&options.count!==undefined)throw new Error(t('Give a step or a count for the range, not both.'));
 let count:number,step:number;
 if(options.step!==undefined){
  step=Math.abs(options.step);
  if(!(step>0)||!Number.isFinite(step))throw new Error(t('The sweep step must be greater than zero.'));
  const span=Math.abs(to-from);
  count=Math.floor(span/step+1e-9)+1;
  if(to<from)step=-step;
 }else{
  count=options.count??SWEEP_DEFAULT_COUNT;
  if(!Number.isInteger(count)||count<1)throw new Error(t('The sweep count must be a whole number of at least 1.'));
  if(count===1&&from!==to)throw new Error(t('A range of one value needs equal ends.'));
  step=count>1?(to-from)/(count-1):0;
 }
 if(count>SWEEP_MAX_EVALUATIONS)throw new Error(t`The sweep would run ${count} evaluations; the limit is ${SWEEP_MAX_EVALUATIONS}. Use fewer values or a larger step.`);
 const values:number[]=[];
 for(let i=0;i<count;i++)values.push(Number((i===count-1&&options.step===undefined?to:from+i*step).toPrecision(12)));
 return values;
}
/** `10,15,20` or `10..30` (with `step`/`count` from the following tokens). Returns the values and tokens used. */
function parseValues(tokens:readonly CommandToken[],at:number):{values:number[];next:number}{
 const token=tokens[at];
 if(!token)throw new Error(usage());
 const range=/^(.+?)\.\.(.+)$/.exec(token.value);
 if(range){
  const from=commandNumber(range[1]),to=commandNumber(range[2]);
  const word=tokens[at+1]&&!tokens[at+1].quoted?tokens[at+1].value.toLowerCase():'';
  if(word==='step'||word==='count'){
   if(!tokens[at+2])throw new Error(usage());
   const n=commandNumber(tokens[at+2].value);
   return {values:sweepRange(from,to,word==='step'?{step:n}:{count:n}),next:at+3};
  }
  return {values:sweepRange(from,to),next:at+1};
 }
 const values=token.value.split(',').map(part=>commandNumber(part));
 if(values.length>SWEEP_MAX_EVALUATIONS)throw new Error(t`The sweep would run ${values.length} evaluations; the limit is ${SWEEP_MAX_EVALUATIONS}. Use fewer values or a larger step.`);
 return {values,next:at+1};
}
function checkFinite(values:readonly number[]){
 if(values.some(v=>!Number.isFinite(v)||Math.abs(v)>1e9))throw new Error(t('Enter a finite number.'));
}
/** Checks the total number of evaluations of a request. */
export function checkSweepSize(axes:readonly SweepAxis[]){
 if(!axes.length||axes.length>2)throw new Error(t('Sweep one or two parameters.'));
 if(axes.some(axis=>!axis.values.length))throw new Error(t('Give at least one value for each swept parameter.'));
 if(axes.length===2&&axes[0].parameter.key===axes[1].parameter.key&&axes[0].parameter.nodeId===axes[1].parameter.nodeId)throw new Error(t('Sweep two different parameters.'));
 const total=axes.reduce((n,axis)=>n*axis.values.length,1);
 if(total>SWEEP_MAX_EVALUATIONS)throw new Error(t`The sweep would run ${total} evaluations; the limit is ${SWEEP_MAX_EVALUATIONS}. Use fewer values or a larger step.`);
 for(const axis of axes)checkFinite(axis.values);
 return total;
}

export interface ParameterBoundsEntry {
 readonly parameter:SweepParameter;
 readonly low:number;
 readonly high:number;
 readonly lowCase:SweepCase;
 readonly highCase:SweepCase;
 readonly ok:boolean;
}
export interface ParameterBoundsReport {
 readonly version:typeof PARAMETER_SWEEP_VERSION;
 readonly marginPercent:number;
 readonly checks:DesignMeasureRequest;
 readonly parameters:readonly ParameterBoundsEntry[];
 readonly checked:number;
 readonly passed:number;
 readonly failed:number;
}
export type ParsedSweepCommand=
 |{readonly kind:'list';readonly invocation:string}
 |{readonly kind:'run';readonly request:ParameterSweepRequest;readonly invocation:string}
 |{readonly kind:'bounds';readonly checks:DesignMeasureRequest;readonly marginPercent:number;readonly explicitMargin:boolean;readonly invocation:string}
 |{readonly kind:'apply';readonly assignments:readonly SweepAssignment[];readonly invocation:string};

const valuesWord=(values:readonly number[])=>values.map(sweepValueExpression).join(',');
export function parseParameterSweepCommand(session:CadSession,tail:string):ParsedSweepCommand{
 const tokens=commandTokens(tail),doc=session.state.document;
 if(!tokens.length)return {kind:'list',invocation:'sweep'};
 const parameters=sweepParameters(doc);
 const word=(i:number)=>tokens[i]&&!tokens[i].quoted?tokens[i].value.toLowerCase():'';
 if(word(0)==='bounds'){
  if(!parameters.length)throw new Error(t('The model has no parameters to sweep: add a named parameter (Parameters) or a param to a coded body.'));
  let i=1,marginPercent=10,explicitMargin=false,interference:{clearanceMm?:number}|undefined,printability=false;
  if(tokens[i]&&!tokens[i].quoted&&/^\d+(?:\.\d+)?%$/.test(tokens[i].value)){
   marginPercent=commandNumber(tokens[i].value.slice(0,-1));
   if(marginPercent<=0||marginPercent>=100)throw new Error(t('Enter a bounds percentage between 0 and 100.'));
   explicitMargin=true;i++;
  }
  for(;i<tokens.length;i++){
   if(word(i)==='interference'){
    interference={};
    if(tokens[i+1]&&!tokens[i+1].quoted&&/^[\d.]+$/.test(tokens[i+1].value)){
     const gap=commandNumber(tokens[++i].value);
     if(gap<0||gap>100)throw new Error(t('Enter a clearance between 0 and 100 mm.'));
     if(gap>0)interference={clearanceMm:gap};
    }
   }else if(word(i)==='printability')printability=true;
   else throw new Error(usage());
  }
  const total=parameters.length*2;
  if(total>SWEEP_MAX_EVALUATIONS)throw new Error(t`The sweep would run ${total} evaluations; the limit is ${SWEEP_MAX_EVALUATIONS}. Use fewer values or a larger step.`);
  const checks:DesignMeasureRequest={...(interference?{interference}:{}),...(printability?{printability:true}:{})};
  const invocation=['sweep','bounds',...(explicitMargin?[`${sweepValueExpression(marginPercent)}%`]:[]),...(interference?['interference'+(interference.clearanceMm!==undefined?' '+sweepValueExpression(interference.clearanceMm):'')]:[]),...(printability?['printability']:[])].join(' ');
  return {kind:'bounds',checks,marginPercent,explicitMargin,invocation};
 }
 if(word(0)==='apply'){
  const assignments:SweepAssignment[]=[];let i=1;
  for(;;){
   if(!tokens[i]||!tokens[i+1])throw new Error(usage());
   assignments.push({parameter:findSweepParameter(doc,tokens[i].value,parameters),value:commandNumber(tokens[i+1].value)});
   i+=2;
   if(i>=tokens.length)break;
   if(word(i)!=='by'||assignments.length>=2)throw new Error(usage());
   i++;
  }
  if(assignments.length===2&&assignments[0].parameter===assignments[1].parameter)throw new Error(t('Sweep two different parameters.'));
  checkFinite(assignments.map(a=>a.value));
  return {kind:'apply',assignments,invocation:'sweep apply '+assignments.map(a=>`${quote(a.parameter.key)} ${sweepValueExpression(a.value)}`).join(' by ')};
 }
 const axes:SweepAxis[]=[];let i=0,interference:{clearanceMm?:number}|undefined,printability=false;
 const first=findSweepParameter(doc,tokens[0].value,parameters),firstValues=parseValues(tokens,1);
 axes.push({parameter:first,values:firstValues.values});i=firstValues.next;
 if(word(i)==='by'){
  if(!tokens[i+1])throw new Error(usage());
  const second=findSweepParameter(doc,tokens[i+1].value,parameters),secondValues=parseValues(tokens,i+2);
  axes.push({parameter:second,values:secondValues.values});i=secondValues.next;
 }
 for(;i<tokens.length;i++){
  if(word(i)==='interference'){
   interference={};
   if(tokens[i+1]&&!tokens[i+1].quoted&&/^[\d.]+$/.test(tokens[i+1].value)){
    const gap=commandNumber(tokens[++i].value);
    if(gap<0||gap>100)throw new Error(t('Enter a clearance between 0 and 100 mm.'));
    if(gap>0)interference={clearanceMm:gap};
   }
  }else if(word(i)==='printability')printability=true;
  else throw new Error(usage());
 }
 checkSweepSize(axes);
 const request:ParameterSweepRequest={axes:axes as unknown as ParameterSweepRequest['axes'],checks:{...(interference?{interference}:{}),...(printability?{printability:true}:{})}};
 const invocation=['sweep',...axes.map((axis,n)=>`${n?'by ':''}${quote(axis.parameter.key)} ${valuesWord(axis.values)}`),...(interference?['interference'+(interference.clearanceMm!==undefined?' '+sweepValueExpression(interference.clearanceMm):'')]:[]),...(printability?['printability']:[])].join(' ');
 return {kind:'run',request,invocation};
}

/** Sets each parameter of `assignments` on `session` (a trial or the real one), as plain edits. */
function assign(session:CadSession,assignments:readonly SweepAssignment[],generated?:(recipe:GeneratorRecipe,name:string)=>CadDocument){
 for(const {parameter,value} of assignments){
  const doc=session.state.document,expression=sweepValueExpression(value);
  if(parameter.kind==='document'){
   const design=doc.parametric;
   if(!design||!Object.hasOwn(design.parameters,parameter.name))throw new Error(t`Unknown parameter “${parameter.key}”. Type sweep to list the parameters.`);
   const next=structuredClone(design);next.parameters[parameter.name]={...next.parameters[parameter.name],expression};
   session.setParametric(next);
  }else if(parameter.kind==='generator'){
   const node=doc.nodes[parameter.nodeId!];
   if(!node?.generator||!Object.hasOwn(node.generator.values,parameter.name))throw new Error(t`Unknown parameter “${parameter.key}”. Type sweep to list the parameters.`);
   if(!generated)throw new Error(t('Sweeping shape-generator presets requires a host that builds shape presets.'));
   const recipe:GeneratorRecipe={...structuredClone(node.generator),values:{...node.generator.values,[parameter.name]:value}};
   const fragment=generated(recipe,node.name);
   session.replaceGenerated(node.id,fragment);
  }else{
   const node=doc.nodes[parameter.nodeId!];
   if(node?.kind!=='code')throw new Error(t`Unknown parameter “${parameter.key}”. Type sweep to list the parameters.`);
   session.updateCode(node.id,{...node.program,parameters:{...node.program.parameters,[parameter.name]:expression}});
  }
 }
}
/** Whether any sketch in `doc` has outline constraints that need re-solving when a document parameter changes. */
function hasConstrainedSketches(doc:CadDocument):boolean{
 return Object.values(doc.sketches??{}).some(sk=>(sk.profile.kind==='drawing'||sk.profile.kind==='space')&&!!sk.profile.rules?.length||sk.profile.kind==='outline'&&(sk.profile.relations?.length??0)>0||sk.profile.kind==='region'&&sk.profile.loops.some(l=>l.kind==='outline'&&(l.relations?.length??0)>0));
}
/** The model with these parameter values, built on a private trial session (the document is unchanged). */
export function sweepVariant(document:CadDocument,assignments:readonly SweepAssignment[],options:{kernels?:readonly KernelIdentity[];generated?:(recipe:GeneratorRecipe,name:string)=>CadDocument}={}):CadDocument{
 const trial=createCadSession(document,{kernels:options.kernels});
 try{assign(trial,assignments,options.generated);return trial.state.document;}
 finally{trial.dispose();}
}
/** Async variant builder that also re-solves sketch constraints when a document parameter drives constrained outlines. */
export async function sweepVariantAsync(document:CadDocument,assignments:readonly SweepAssignment[],options:SweepBuildOptions={}):Promise<CadDocument>{
 const trial=createCadSession(document,{kernels:options.kernels});
 try{
  const docAssignments=assignments.filter(a=>a.parameter.kind==='document');
  const otherAssignments=assignments.filter(a=>a.parameter.kind!=='document');
  if(docAssignments.length){
   const design=trial.state.document.parametric;
   if(!design)throw new Error(t`Unknown parameter “${docAssignments[0].parameter.key}”. Type sweep to list the parameters.`);
   const next=structuredClone(design);
   for(const {parameter,value} of docAssignments){
    if(!Object.hasOwn(next.parameters,parameter.name))throw new Error(t`Unknown parameter “${parameter.key}”. Type sweep to list the parameters.`);
    next.parameters[parameter.name]={...next.parameters[parameter.name],expression:sweepValueExpression(value)};
   }
   if(options.solveOutline&&hasConstrainedSketches(trial.state.document)){
    await trial.setParametricWithOutlineSolve(next,options.solveOutline,options.signal??new AbortController().signal);
   }else{
    trial.setParametric(next);
   }
  }
  if(otherAssignments.length)assign(trial,otherAssignments,options.generated);
  return trial.state.document;
 }finally{trial.dispose();}
}
/** `sweep apply` and the dialog's Apply: the values committed as one Undo step. */
export function applySweepValues(session:CadSession,assignments:readonly SweepAssignment[],options:{record?:<T>(invocation:string,commit:()=>T)=>T;invocation?:string;generated?:(recipe:GeneratorRecipe,name:string)=>CadDocument}={}):boolean{
 const before=session.state.document,after=sweepVariant(before,assignments,{kernels:session.kernels,generated:options.generated});
 const command=createDocumentCommand(before,after,SWEEP_APPLY_LABEL,session.state.selection);
 if(!command.changes.length)return false;
 const commit=()=>session.executeCommand(command);
 return options.record&&options.invocation?options.record(options.invocation,commit):commit();
}
/** Async `sweep apply` supporting solver-driven parameters and shape-generator presets as one Undo step. */
export async function applySweepValuesAsync(session:CadSession,assignments:readonly SweepAssignment[],options:SweepBuildOptions&{record?:<T>(invocation:string,commit:()=>T)=>T;invocation?:string}={}):Promise<boolean>{
 const before=session.state.document,after=await sweepVariantAsync(before,assignments,{kernels:session.kernels,generated:options.generated,solveOutline:options.solveOutline,signal:options.signal});
 const command=createDocumentCommand(before,after,SWEEP_APPLY_LABEL,session.state.selection);
 if(!command.changes.length)return false;
 const commit=()=>session.executeCommand(command);
 return options.record&&options.invocation?options.record(options.invocation,commit):commit();
}

function caseFrom(document:CadDocument,values:readonly number[],measured:DesignMeasurement,checks:DesignMeasureRequest,holes?:HoleMeasures):SweepCase{
 const bodies:SweepBody[]=measured.bodies.map(body=>{
  const node=document.nodes[body.id],density=node?.physics?.densityKgM3;
  return {...body,...(density!==undefined&&Number.isFinite(density)?{massG:body.volumeMm3*density*1e-6}:{})};
 });
 let bounds:{min:number[];max:number[]}|null=null;
 for(const body of bodies){
  if(!bounds)bounds={min:[...body.boundsMm.min],max:[...body.boundsMm.max]};
  else for(let i=0;i<3;i++){bounds.min[i]=Math.min(bounds.min[i],body.boundsMm.min[i]);bounds.max[i]=Math.max(bounds.max[i],body.boundsMm.max[i]);}
 }
 const masses=bodies.filter(body=>body.massG!==undefined);
 const total={volumeMm3:bodies.reduce((n,b)=>n+b.volumeMm3,0),areaMm2:bodies.reduce((n,b)=>n+b.areaMm2,0),boundsMm:bounds,massG:masses.length?masses.reduce((n,b)=>n+b.massG!,0):null};
 const i=measured.interference;
 return {values:[...values],ok:true,bodies,total,
  ...(checks.interference&&i?{interference:{pairs:i.interfering.length,overlapMm3:i.interfering.reduce((n,p)=>n+p.volumeMm3,0),closer:i.closerThanClearance.length}}:{}),
  ...(checks.printability&&measured.printability?{printability:{issues:[...measured.printability.issues]}}:{}),
  ...(document.requirements?.length?{requirements:requirementsOf(document,measured,holes)}:{})};
}
function requirementsOf(document:CadDocument,measured:DesignMeasurement,measuredHoles?:HoleMeasures):NonNullable<SweepCase['requirements']>{
 const holes=measuredHoles??new Map((document.requirements??[]).filter(r=>r.kind==='hole').map(r=>[r.id,{error:t('a sweep measures meshes; check holes on the exact body with require check')}]));
 const results=evaluateRequirements(document,measured,holes);
 return {held:results.filter(r=>r.ok===true).length,broken:results.filter(r=>r.ok===false).map(r=>r.text),unchecked:results.filter(r=>r.ok===null).length,results};
}
/** Runs the sweep: one variant and one measurement per case. A case that does not build is reported, not thrown. */
export async function runParameterSweep(document:CadDocument,request:ParameterSweepRequest,host:DesignMeasureHost,options:{signal?:AbortSignal;kernels?:readonly KernelIdentity[];exact?:ExactCommandHost;generated?:(recipe:GeneratorRecipe,name:string)=>CadDocument;solveOutline?:SweepOutlineSolver;progress?:(done:number,total:number)=>void}={}):Promise<ParameterSweepReport>{
 const axes=request.axes,total=checkSweepSize(axes),checks=request.checks??{};
 const combos:number[][]=[];
 for(const a of axes[0].values){if(axes.length===2)for(const b of axes[1]!.values)combos.push([a,b]);else combos.push([a]);}
 const cases:SweepCase[]=[];
 for(const values of combos){
  options.signal?.throwIfAborted();
  let result:SweepCase;
  try{
   const variant=await sweepVariantAsync(document,values.map((value,n)=>({parameter:axes[n]!.parameter,value})),{kernels:options.kernels,generated:options.generated,solveOutline:options.solveOutline,signal:options.signal});
   const gaps=variant.requirements?.length?requirementGaps(variant.requirements):[];
   const measured=await host.measure(variant,gaps.length?{...checks,gaps}:checks,options.signal);
   const holes=options.exact&&variant.requirements?.some(r=>r.kind==='hole')?await measureRequirementHoles(variant,options.exact,variant.requirements,options.signal):undefined;
   result=caseFrom(variant,values,measured,checks,holes);
  }catch(error){
   if(options.signal?.aborted)throw error;
   result={values,ok:false,error:error instanceof Error?error.message:String(error),bodies:[],total:{volumeMm3:0,areaMm2:0,boundsMm:null,massG:null}};
  }
  cases.push(result);options.progress?.(cases.length,total);
 }
 return {version:PARAMETER_SWEEP_VERSION,parameters:axes.map(axis=>axis.parameter),
  checks:{interference:!!checks.interference,...(checks.interference?.clearanceMm!==undefined?{clearanceMm:checks.interference.clearanceMm}:{}),printability:!!checks.printability},
  cases,built:cases.filter(c=>c.ok).length,failed:cases.filter(c=>!c.ok).length};
}

/** The parameters a sweep can vary, as text. */
export function formatSweepParameters(parameters:readonly SweepParameter[]):string{
 if(!parameters.length)return t('The model has no parameters to sweep: add a named parameter (Parameters) or a param to a coded body.');
 return [t('Parameters to sweep:'),...parameters.map(p=>`  ${p.key} = ${p.expression}  (${Number.isFinite(p.value)?fmt(p.value,6):'?'}${unitSuffix(p.unit)}) · ${p.kind==='document'?t('document parameter'):p.kind==='generator'?t`shape preset ${p.body}`:t`coded body ${p.body}`}`)].join('\n');
}
const size=(bounds:{min:readonly number[];max:readonly number[]})=>bounds.max.map((v,i)=>fmt(v-bounds.min[i])).join(' × ');
/** One case as text: its values, then the measures or the failure. */
export function formatSweepCase(report:ParameterSweepReport,entry:SweepCase):string{
 const head=entry.values.map((v,n)=>sweepValueLabel(report.parameters[n],v)).join(', ');
 if(!entry.ok)return t`${head}: fails: ${entry.error}`;
 const parts=[t`volume ${fmt(entry.total.volumeMm3)} mm³`,t`area ${fmt(entry.total.areaMm2)} mm²`];
 if(entry.total.boundsMm)parts.push(t`box ${size(entry.total.boundsMm)} mm`);
 if(entry.total.massG!==null)parts.push(t`mass ${fmt(entry.total.massG,2)} g`);
 if(entry.interference)parts.push(report.checks.clearanceMm!==undefined?t`${entry.interference.pairs} overlapping pairs, ${entry.interference.closer} closer than ${fmt(report.checks.clearanceMm)} mm`:t`${entry.interference.pairs} overlapping pairs`);
 if(entry.printability)parts.push(t`${entry.printability.issues.length} printability issues`);
 if(entry.requirements)parts.push(entry.requirements.broken.length?t`requirements broken: ${entry.requirements.broken.join('; ')}`:t`requirements: ${entry.requirements.held} hold`);
 return `${head}: ${parts.join(' · ')}`;
}
export function formatParameterSweepReport(report:ParameterSweepReport):string{
 const lines=[t`Parameter sweep: ${report.cases.length} evaluations, ${report.built} build, ${report.failed} fail (the model is unchanged)`];
 for(const entry of report.cases)lines.push('  '+formatSweepCase(report,entry));
 return lines.join('\n');
}
const csvCell=(value:string)=>/[",\n\r]/.test(value)?'"'+value.replace(/"/g,'""')+'"':value;
const csvNumber=(value:number|null|undefined)=>value===null||value===undefined||!Number.isFinite(value)?'':String(Number(value.toPrecision(10)));
/** The cases as CSV: one row per case, totals over the solid bodies (headers in English, for spreadsheets). */
export function parameterSweepCsv(report:ParameterSweepReport):string{
 const head=[...report.parameters.map(p=>p.key),'builds','error','volume_mm3','area_mm2','min_x','min_y','min_z','max_x','max_y','max_z','size_x','size_y','size_z','mass_g'];
 if(report.checks.interference)head.push('overlapping_pairs','overlap_mm3','closer_pairs');
 if(report.checks.printability)head.push('printability_issues');
 const requirements=report.cases.some(c=>c.requirements);
 if(requirements)head.push('requirements','requirements_broken');
 const rows=report.cases.map(entry=>{
  const b=entry.total.boundsMm,row=[...entry.values.map(v=>csvNumber(v)),entry.ok?'yes':'no',entry.error??'',
   entry.ok?csvNumber(entry.total.volumeMm3):'',entry.ok?csvNumber(entry.total.areaMm2):'',
   ...[0,1,2].map(i=>csvNumber(b?.min[i])),...[0,1,2].map(i=>csvNumber(b?.max[i])),...[0,1,2].map(i=>b?csvNumber(b.max[i]-b.min[i]):''),csvNumber(entry.total.massG)];
  if(report.checks.interference)row.push(csvNumber(entry.interference?.pairs),csvNumber(entry.interference?.overlapMm3),csvNumber(entry.interference?.closer));
  if(report.checks.printability)row.push(csvNumber(entry.printability?.issues.length));
  if(requirements)row.push(entry.requirements?(entry.requirements.broken.length?'fail':'pass'):'',entry.requirements?.broken.join('; ')??'');
  return row;
 });
 return [head,...rows].map(row=>row.map(csvCell).join(',')).join('\n')+'\n';
}

/** Evaluates the model at the low and high ends of every sweepable parameter (P33). */
export async function runParameterBoundsCheck(
 document:CadDocument,
 host:DesignMeasureHost,
 options:SweepBuildOptions&{readonly signal?:AbortSignal;readonly exact?:ExactCommandHost;readonly checks?:DesignMeasureRequest;readonly marginPercent?:number;readonly explicitMargin?:boolean}={},
):Promise<ParameterBoundsReport>{
 const parameters=sweepParameters(document),marginPercent=options.marginPercent??10,checks=options.checks??{};
 if(!parameters.length)throw new Error(t('The model has no parameters to sweep: add a named parameter (Parameters) or a param to a coded body.'));
 if(parameters.length*2>SWEEP_MAX_EVALUATIONS)throw new Error(t`The sweep would run ${parameters.length*2} evaluations; the limit is ${SWEEP_MAX_EVALUATIONS}. Use fewer values or a larger step.`);
 const entries:ParameterBoundsEntry[]=[];
 let passed=0,failed=0;
 const caseOk=(c:SweepCase)=>c.ok&&!(c.requirements?.broken.length)&&!(c.interference?.pairs)&&!(c.interference?.closer)&&!(c.printability?.issues.length);
 for(const parameter of parameters){
  const f=marginPercent/100;
  const fallbackLow=parameter.value===0?-1:parameter.value*(1-f);
  const fallbackHigh=parameter.value===0?1:parameter.value*(1+f);
  const useDeclared=!options.explicitMargin&&parameter.min!==undefined&&parameter.max!==undefined;
  let low=useDeclared?parameter.min!:fallbackLow;
  let high=useDeclared?parameter.max!:fallbackHigh;
  if(parameter.min!==undefined)low=Math.max(parameter.min,low);
  if(parameter.max!==undefined)high=Math.min(parameter.max,high);
  if(low>high)[low,high]=[high,low];
  const sweep=await runParameterSweep(document,{axes:[{parameter,values:[low,high]}],checks},host,options);
  const lowCase=sweep.cases[0],highCase=sweep.cases[1];
  const ok=caseOk(lowCase)&&caseOk(highCase);
  if(caseOk(lowCase))passed++;else failed++;
  if(caseOk(highCase))passed++;else failed++;
  entries.push({parameter,low,high,lowCase,highCase,ok});
 }
 return {version:PARAMETER_SWEEP_VERSION,marginPercent,checks,parameters:entries,checked:passed+failed,passed,failed};
}
export function formatParameterBoundsReport(report:ParameterBoundsReport):string{
 const head=t`Parameter bounds check: ${report.parameters.length} parameters (${report.checked} ends), ${report.passed} pass, ${report.failed} fail (the model is unchanged)`;
 const lines=report.parameters.map(entry=>{
  const endText=(label:string,val:number,c:SweepCase)=>{
   const tag=`${label} ${fmt(val,6)}${unitSuffix(entry.parameter.unit)}`;
   if(!c.ok)return `${tag}: ${t`fails: ${c.error??''}`}`;
   const issues:string[]=[];
   if(c.requirements?.broken.length)issues.push(c.requirements.broken.join('; '));
   if(c.interference?.pairs)issues.push(t`${c.interference.pairs} overlapping pairs`);
   if(c.printability?.issues.length)issues.push(t`${c.printability.issues.length} printability issues`);
   return issues.length?`${tag}: ${issues.join(', ')}`:`${tag}: ${t`volume ${fmt(c.total.volumeMm3,2)} mm³`}`;
  };
  return `${entry.ok?'PASS':'FAIL'} ${sweepParameterLabel(entry.parameter)} — ${endText('low',entry.low,entry.lowCase)}; ${endText('high',entry.high,entry.highCase)}`;
 });
 return [head,...lines].join('\n');
}

/** Runs a `sweep` command line: lists, sweeps (read-only), checks bounds or applies. */
export async function runParameterSweepCommand(session:CadSession,tail:string,host:DesignMeasureHost|undefined,options:{signal?:AbortSignal;exact?:ExactCommandHost;generated?:(recipe:GeneratorRecipe,name:string)=>CadDocument;solveOutline?:SweepOutlineSolver;record?:<T>(invocation:string,commit:()=>T)=>T}={}):Promise<{invocation:string;output:string;report?:ParameterSweepReport;bounds?:ParameterBoundsReport}>{
 const parsed=parseParameterSweepCommand(session,tail);
 if(parsed.kind==='list')return {invocation:parsed.invocation,output:formatSweepParameters(sweepParameters(session.state.document))};
 if(parsed.kind==='apply'){
  const changed=await applySweepValuesAsync(session,parsed.assignments,{record:options.record,invocation:parsed.invocation,generated:options.generated,solveOutline:options.solveOutline,signal:options.signal});
  const text=parsed.assignments.map(a=>sweepValueLabel(a.parameter,a.value)).join(', ');
  return {invocation:parsed.invocation,output:changed?t`Applied ${text} as one Undo step.`:t`${text}: already the current value; nothing changed.`};
 }
 if(!host)throw new Error(t('The parameter sweep is not available in this host.'));
 if(parsed.kind==='bounds'){
  const bounds=await runParameterBoundsCheck(session.state.document,host,{signal:options.signal,kernels:session.kernels,exact:options.exact,generated:options.generated,solveOutline:options.solveOutline,checks:parsed.checks,marginPercent:parsed.marginPercent,explicitMargin:parsed.explicitMargin});
  return {invocation:parsed.invocation,output:formatParameterBoundsReport(bounds),bounds};
 }
 const report=await runParameterSweep(session.state.document,parsed.request,host,{signal:options.signal,kernels:session.kernels,exact:options.exact,generated:options.generated,solveOutline:options.solveOutline});
 return {invocation:parsed.invocation,output:formatParameterSweepReport(report),report};
}
