// SPDX-License-Identifier: BSD-3-Clause
/**
 * Revision diff (read-only): what changed between two saved states of a project. Nodes added,
 * removed and changed (by name and id, with the fields that changed), document parameters added,
 * removed and changed, program sources as a line diff, the document's other fields, and, when a
 * host measures the evaluated meshes, the geometric change per body (volume and bounding box).
 *
 *   diff [undo <n> | revision <serial>] [--no-geometry]
 *
 * `undo <n>` compares the model as it was n Undo steps ago (default 1) with the current model;
 * `revision <serial>` a saved revision of the project's history (hosts that keep one: MCP, CLI).
 * Two files are compared by the CLI (`crispcad diff a.bcad b.bcad`), MCP `cad_diff` and the
 * Compare revisions dialog. Nothing here changes the model or adds persisted data.
 */
import type {CadDocument,SolidNode} from './document.js';
import type {CadSession} from './session.js';
import {commandNumber,commandTokens} from './command-arguments.js';
import type {DesignMeasureHost,DesignMeasureBody} from './parameter-sweep.js';
import {translateHistoryLabel} from './i18n-history.js';
import {t} from './i18n.js';

export const REVISION_DIFF_VERSION=1;
/** Lines of a text diff shown before it is cut short. */
export const DIFF_TEXT_MAX_LINES=400;
/** Above this many line pairs the text diff only counts lines (the program limits keep sources far below). */
const LCS_CELLS=4_000_000;

export interface DiffNodeRef {readonly id:string;readonly name:string;readonly kind:string;readonly root:boolean}
export interface TextDiff {
 readonly added:number;readonly removed:number;
 /** Unified-style hunks: lines starting with "+", "-" or " " (context), and "@@" between hunks. */
 readonly text:string;
 readonly truncated?:true;
}
export interface DiffParameterChange {readonly name:string;readonly from:string|null;readonly to:string|null}
export interface DiffNodeChange extends DiffNodeRef {
 readonly previousName?:string;
 /** Node fields whose value changed (`transform`, `color`, `program`, `primitive`, …). */
 readonly fields:readonly string[];
 /** The coded body's CAD Script source. */
 readonly source?:TextDiff;
 /** The coded body's parameter overrides. */
 readonly parameters?:readonly DiffParameterChange[];
}
export interface DiffBodyGeometry {
 readonly id:string;readonly name:string;
 readonly status:'added'|'removed'|'changed'|'unchanged';
 readonly from?:{readonly volumeMm3:number;readonly boundsMm:{readonly min:readonly number[];readonly max:readonly number[]}};
 readonly to?:{readonly volumeMm3:number;readonly boundsMm:{readonly min:readonly number[];readonly max:readonly number[]}};
 readonly volumeDeltaMm3?:number;
 /** Change of the box size along X, Y, Z (mm). */
 readonly sizeDeltaMm?:readonly number[];
}
export interface RevisionDiff {
 readonly version:typeof REVISION_DIFF_VERSION;
 /** What the two states are (for example "1 Undo step ago (before Add box)" and "Current model"). */
 readonly from:string;
 readonly to:string;
 readonly identical:boolean;
 readonly nodes:{readonly added:readonly DiffNodeRef[];readonly removed:readonly DiffNodeRef[];readonly changed:readonly DiffNodeChange[]};
 /** Document parameters (expressions). */
 readonly parameters:{readonly added:readonly DiffParameterChange[];readonly removed:readonly DiffParameterChange[];readonly changed:readonly DiffParameterChange[]};
 /** Other document fields that changed (`title`, `version`, `joints`, `assembly`, `drawings`, `roots` order, …). */
 readonly document:{readonly fields:readonly string[];readonly modelSource?:TextDiff};
 readonly geometry?:{readonly bodies:readonly DiffBodyGeometry[];readonly errors:{readonly from?:string;readonly to?:string}};
}

/** JSON with sorted keys, so key order never counts as a change. */
function stable(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.keys(value).sort().filter(key=>(value as Record<string,unknown>)[key]!==undefined).map(key=>JSON.stringify(key)+':'+stable((value as Record<string,unknown>)[key])).join(',')+'}';
 return JSON.stringify(value)??'null';
}
const same=(a:unknown,b:unknown)=>a===b||stable(a)===stable(b);

/** A line diff of two texts (longest common subsequence), as unified-style hunks with two lines of context. */
export function lineDiff(before:string,after:string):TextDiff{
 const a=before.split('\n'),b=after.split('\n');
 if(before===after)return {added:0,removed:0,text:''};
 // Common head and tail first: most edits touch a few lines of a long source.
 let head=0;while(head<a.length&&head<b.length&&a[head]===b[head])head++;
 let tail=0;while(tail<a.length-head&&tail<b.length-head&&a[a.length-1-tail]===b[b.length-1-tail])tail++;
 const x=a.slice(head,a.length-tail),y=b.slice(head,b.length-tail);
 type Op={kind:' '|'-'|'+';text:string};
 let ops:Op[];
 if(x.length*y.length>LCS_CELLS){
  ops=[...x.map(text=>({kind:'-' as const,text})),...y.map(text=>({kind:'+' as const,text}))];
 }else{
  const n=x.length,m=y.length,table=new Uint32Array((n+1)*(m+1));
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)table[i*(m+1)+j]=x[i]===y[j]?table[(i+1)*(m+1)+j+1]+1:Math.max(table[(i+1)*(m+1)+j],table[i*(m+1)+j+1]);
  ops=[];let i=0,j=0;
  while(i<n||j<m){
   if(i<n&&j<m&&x[i]===y[j]){ops.push({kind:' ',text:x[i]});i++;j++;}
   else if(i<n&&(j===m||table[(i+1)*(m+1)+j]>=table[i*(m+1)+j+1])){ops.push({kind:'-',text:x[i]});i++;}
   else{ops.push({kind:'+',text:y[j]});j++;}
  }
 }
 const all:Op[]=[...a.slice(0,head).map(text=>({kind:' ' as const,text})),...ops,...a.slice(a.length-tail).map(text=>({kind:' ' as const,text}))];
 const added=all.filter(op=>op.kind==='+').length,removed=all.filter(op=>op.kind==='-').length;
 // Keep changed lines and two lines of context around them.
 const keep=new Uint8Array(all.length);
 all.forEach((op,i)=>{if(op.kind!==' ')for(let k=Math.max(0,i-2);k<=Math.min(all.length-1,i+2);k++)keep[k]=1;});
 const lines:string[]=[];let gap=false,truncated=false;
 for(let i=0;i<all.length;i++){
  if(!keep[i]){gap=lines.length>0;continue;}
  if(gap){lines.push('@@');gap=false;}
  if(lines.length>=DIFF_TEXT_MAX_LINES){truncated=true;break;}
  lines.push(all[i].kind+' '+all[i].text);
 }
 return {added,removed,text:lines.join('\n'),...(truncated?{truncated:true as const}:{})};
}

const ref=(doc:CadDocument,id:string):DiffNodeRef=>{const node=doc.nodes[id];return {id,name:node.name,kind:node.kind,root:doc.roots.includes(id)};};
function nodeChange(doc:CadDocument,before:SolidNode,after:SolidNode):DiffNodeChange|undefined{
 const keys=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(key=>key!=='id').sort();
 const fields=keys.filter(key=>!same((before as unknown as Record<string,unknown>)[key],(after as unknown as Record<string,unknown>)[key]));
 if(!fields.length)return undefined;
 let source:TextDiff|undefined,parameters:DiffParameterChange[]|undefined;
 if(before.kind==='code'&&after.kind==='code'){
  if(before.program.source!==after.program.source)source=lineDiff(before.program.source,after.program.source);
  const names=[...new Set([...Object.keys(before.program.parameters),...Object.keys(after.program.parameters)])].sort();
  const changed=names.filter(name=>before.program.parameters[name]!==after.program.parameters[name]).map(name=>({name,from:before.program.parameters[name]??null,to:after.program.parameters[name]??null}));
  if(changed.length)parameters=changed;
 }
 return {...ref(doc,after.id),...(before.name!==after.name?{previousName:before.name}:{}),fields,...(source?{source}:{}),...(parameters?{parameters}:{})};
}

/** The structural diff of two documents (no geometry): `from` is the older state, `to` the newer. */
export function diffDocuments(from:CadDocument,to:CadDocument,labels:{from:string;to:string}):RevisionDiff{
 const added=Object.keys(to.nodes).filter(id=>!Object.hasOwn(from.nodes,id)).map(id=>ref(to,id));
 const removed=Object.keys(from.nodes).filter(id=>!Object.hasOwn(to.nodes,id)).map(id=>ref(from,id));
 const changed:DiffNodeChange[]=[];
 for(const id of Object.keys(to.nodes))if(Object.hasOwn(from.nodes,id)){const change=nodeChange(to,from.nodes[id],to.nodes[id]);if(change)changed.push(change);}
 // Top-level bodies first, then by name, so the list reads like the Objects panel.
 const order=(a:DiffNodeRef,b:DiffNodeRef)=>Number(b.root)-Number(a.root)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id);
 added.sort(order);removed.sort(order);changed.sort(order);
 const p0=from.parametric?.parameters??{},p1=to.parametric?.parameters??{};
 const parameters={
  added:Object.keys(p1).filter(name=>!Object.hasOwn(p0,name)).sort().map(name=>({name,from:null,to:p1[name].expression})),
  removed:Object.keys(p0).filter(name=>!Object.hasOwn(p1,name)).sort().map(name=>({name,from:p0[name].expression,to:null})),
  changed:Object.keys(p1).filter(name=>Object.hasOwn(p0,name)&&!same(p0[name],p1[name])).sort().map(name=>({name,from:p0[name].expression+(p0[name].unit!==p1[name].unit?` (${p0[name].unit})`:''),to:p1[name].expression+(p0[name].unit!==p1[name].unit?` (${p1[name].unit})`:'')})),
 };
 const header=(doc:CadDocument)=>doc as unknown as Record<string,unknown>;
 const skip=new Set(['nodes','roots','parametric','modelSource','id']);
 const keys=[...new Set([...Object.keys(from),...Object.keys(to)])].filter(key=>!skip.has(key)).sort();
 const fields=keys.filter(key=>!same(header(from)[key],header(to)[key]));
 if(!same(from.parametric?.bindings??[],to.parametric?.bindings??[]))fields.push('parametric.bindings');
 // The roots as a set are the added and removed bodies; their order is a change of its own.
 const kept0=from.roots.filter(id=>to.roots.includes(id)),kept1=to.roots.filter(id=>from.roots.includes(id));
 if(!same(kept0,kept1))fields.push('roots');
 const sourceOf=(doc:CadDocument)=>doc.version>=6&&doc.modelSource?doc.modelSource.source:'';
 const modelSource=sourceOf(from)!==sourceOf(to)?lineDiff(sourceOf(from),sourceOf(to)):undefined;
 const identical=!added.length&&!removed.length&&!changed.length&&!parameters.added.length&&!parameters.removed.length&&!parameters.changed.length&&!fields.length&&!modelSource&&from.id===to.id;
 if(from.id!==to.id)fields.unshift('id');
 return {version:REVISION_DIFF_VERSION,from:labels.from,to:labels.to,identical,nodes:{added,removed,changed},parameters,document:{fields,...(modelSource?{modelSource}:{})}};
}

const box=(b:DesignMeasureBody)=>({volumeMm3:b.volumeMm3,boundsMm:{min:[...b.boundsMm.min],max:[...b.boundsMm.max]}});
/** Per body: volume and box before and after, matched by id. */
export function diffGeometry(from:readonly DesignMeasureBody[],to:readonly DesignMeasureBody[]):DiffBodyGeometry[]{
 const before=new Map(from.map(b=>[b.id,b])),after=new Map(to.map(b=>[b.id,b])),result:DiffBodyGeometry[]=[];
 for(const b of to){
  const a=before.get(b.id);
  if(!a){result.push({id:b.id,name:b.name,status:'added',to:box(b),volumeDeltaMm3:b.volumeMm3});continue;}
  const sizeA=a.boundsMm.max.map((v,i)=>v-a.boundsMm.min[i]),sizeB=b.boundsMm.max.map((v,i)=>v-b.boundsMm.min[i]);
  const scale=Math.max(1,Math.abs(a.volumeMm3),Math.abs(b.volumeMm3));
  const moved=[0,1,2].some(i=>Math.abs(a.boundsMm.min[i]-b.boundsMm.min[i])>1e-6||Math.abs(a.boundsMm.max[i]-b.boundsMm.max[i])>1e-6);
  const changed=moved||Math.abs(a.volumeMm3-b.volumeMm3)>1e-9*scale+1e-9;
  result.push({id:b.id,name:b.name,status:changed?'changed':'unchanged',from:box(a),to:box(b),volumeDeltaMm3:b.volumeMm3-a.volumeMm3,sizeDeltaMm:sizeB.map((v,i)=>v-sizeA[i])});
 }
 for(const a of from)if(!after.has(a.id))result.push({id:a.id,name:a.name,status:'removed',from:box(a),volumeDeltaMm3:-a.volumeMm3});
 return result;
}

/** The diff, with the geometric change per body when `measure` is given (a model that does not build is reported, not thrown). */
export async function diffRevisions(from:CadDocument,to:CadDocument,labels:{from:string;to:string},options:{measure?:DesignMeasureHost;signal?:AbortSignal}={}):Promise<RevisionDiff>{
 const diff=diffDocuments(from,to,labels);
 if(!options.measure)return diff;
 const errors:{from?:string;to?:string}={};
 const measure=async(doc:CadDocument,side:'from'|'to')=>{
  try{return (await options.measure!.measure(doc,{},options.signal)).bodies;}
  catch(error){if(options.signal?.aborted)throw error;errors[side]=error instanceof Error?error.message:String(error);return undefined;}
 };
 const a=await measure(from,'from'),b=await measure(to,'to');
 const bodies=a&&b?diffGeometry(a,b):[];
 return {...diff,geometry:{bodies,errors}};
}

export type RevisionReference={readonly kind:'undo';readonly steps:number}|{readonly kind:'revision';readonly serial:number};
/** Saved revisions of the project (MCP and CLI: the project's history archive). */
export interface RevisionSourceHost {
 revision(serial:number):Promise<{document:CadDocument;label:string}>;
}
export function parseRevisionDiffCommand(tail:string):{reference:RevisionReference;geometry:boolean;invocation:string}{
 const tokens=commandTokens(tail),usage=t('Usage: diff [undo <n> | revision <serial>] [--no-geometry]');
 let reference:RevisionReference={kind:'undo',steps:1},geometry=true,given=false;
 for(let i=0;i<tokens.length;i++){
  const word=tokens[i].quoted?'':tokens[i].value.toLowerCase();
  if(word==='--no-geometry'){geometry=false;continue;}
  if((word==='undo'||word==='revision')&&!given){
   given=true;
   const next=tokens[i+1];
   if(word==='undo'&&(!next||next.value.startsWith('-')&&!/^-?\d/.test(next.value))){reference={kind:'undo',steps:1};continue;}
   if(!next)throw new Error(usage);
   const n=commandNumber(next.value);i++;
   if(!Number.isSafeInteger(n)||n<1)throw new Error(word==='undo'?t('Give the number of Undo steps back, a whole number of at least 1.'):t('Give a revision serial, a whole number of at least 1.'));
   reference=word==='undo'?{kind:'undo',steps:n}:{kind:'revision',serial:n};
   continue;
  }
  throw new Error(usage);
 }
 const invocation=`diff ${reference.kind==='undo'?`undo ${reference.steps}`:`revision ${reference.serial}`}${geometry?'':' --no-geometry'}`;
 return {reference,geometry,invocation};
}
/** "2 Undo steps ago (before Add box)". */
export function undoStepLabel(session:CadSession,steps:number):string{
 const past=session.history.past,label=past[past.length-steps];
 return t`${steps} Undo steps ago (before ${translateHistoryLabel(label??'')})`;
}
/** Runs a `diff` command line against the session's current model. */
export async function runRevisionDiffCommand(session:CadSession,tail:string,options:{measure?:DesignMeasureHost;revisions?:RevisionSourceHost;signal?:AbortSignal}={}):Promise<{invocation:string;output:string;diff:RevisionDiff}>{
 const parsed=parseRevisionDiffCommand(tail),current=session.state.document;
 let base:CadDocument,label:string;
 if(parsed.reference.kind==='undo'){
  const steps=parsed.reference.steps,document=session.pastDocument(steps);
  if(!document)throw new Error(session.history.past.length?t`The Undo history has ${session.history.past.length} steps; there is no step ${steps} back.`:t('There is no Undo history to compare with yet.'));
  base=document;label=undoStepLabel(session,steps);
 }else{
  if(!options.revisions)throw new Error(t('Saved revisions are not available in this host: compare Undo steps (diff undo <n>), or two files with the CLI or cad_diff.'));
  const found=await options.revisions.revision(parsed.reference.serial);
  base=found.document;label=t`Revision #${parsed.reference.serial} (${translateHistoryLabel(found.label)})`;
 }
 const diff=await diffRevisions(base,current,{from:label,to:t('Current model')},{...(parsed.geometry&&options.measure?{measure:options.measure}:{}),signal:options.signal});
 return {invocation:parsed.invocation,output:formatRevisionDiff(diff),diff};
}

const fmt=(value:number,digits=3)=>String(Number(value.toFixed(digits))+0);
const signed=(value:number,digits=3)=>(value>0?'+':'')+fmt(value,digits);
const named=(node:DiffNodeRef)=>`${node.name} (${node.kind}, ${node.id})`;
/** The diff as text for the terminal and the CLI. */
export function formatRevisionDiff(diff:RevisionDiff):string{
 const lines=[t`Changes from ${diff.from} to ${diff.to}:`];
 if(diff.identical){lines.push('  '+t('No changes.'));}
 const {added,removed,changed}=diff.nodes;
 if(added.length)lines.push(t`Added (${added.length}):`,...added.map(n=>'  + '+named(n)));
 if(removed.length)lines.push(t`Removed (${removed.length}):`,...removed.map(n=>'  - '+named(n)));
 if(changed.length){
  lines.push(t`Changed (${changed.length}):`);
  for(const n of changed){
   lines.push(`  ~ ${named(n)}${n.previousName!==undefined?' '+t`renamed from ${n.previousName}`:''}: ${n.fields.join(', ')}`);
   for(const p of n.parameters??[])lines.push(`      ${p.name}: ${p.from??'—'} → ${p.to??'—'}`);
   if(n.source)lines.push('    '+t`Source: +${n.source.added} −${n.source.removed} lines`,...n.source.text.split('\n').map(line=>'      '+line),...(n.source.truncated?['      …']:[]));
  }
 }
 const p=diff.parameters;
 if(p.added.length||p.removed.length||p.changed.length){
  lines.push(t('Parameters:'));
  for(const x of p.added)lines.push(`  + ${x.name} = ${x.to}`);
  for(const x of p.removed)lines.push(`  - ${x.name} = ${x.from}`);
  for(const x of p.changed)lines.push(`  ~ ${x.name}: ${x.from} → ${x.to}`);
 }
 if(diff.document.fields.length)lines.push(t`Document fields changed: ${diff.document.fields.join(', ')}`);
 if(diff.document.modelSource)lines.push(t`Model source: +${diff.document.modelSource.added} −${diff.document.modelSource.removed} lines`);
 if(diff.geometry){
  const {bodies,errors}=diff.geometry;
  if(errors.from)lines.push(t`The earlier state does not build: ${errors.from}`);
  if(errors.to)lines.push(t`The later state does not build: ${errors.to}`);
  const moved=bodies.filter(b=>b.status!=='unchanged');
  if(bodies.length){
   lines.push(moved.length?t`Geometry (${moved.length} of ${bodies.length} bodies changed):`:t`Geometry: all ${bodies.length} bodies unchanged.`);
   for(const b of moved){
    const size=(x:NonNullable<DiffBodyGeometry['to']>)=>x.boundsMm.max.map((v,i)=>fmt(v-x.boundsMm.min[i])).join(' × ');
    if(b.status==='added')lines.push('  + '+t`${b.name}: ${fmt(b.to!.volumeMm3)} mm³, box ${size(b.to!)} mm`);
    else if(b.status==='removed')lines.push('  - '+t`${b.name}: ${fmt(b.from!.volumeMm3)} mm³, box ${size(b.from!)} mm`);
    else lines.push('  ~ '+t`${b.name}: volume ${fmt(b.from!.volumeMm3)} → ${fmt(b.to!.volumeMm3)} mm³ (${signed(b.volumeDeltaMm3!)}), box ${size(b.from!)} → ${size(b.to!)} mm`);
   }
  }
 }
 return lines.join('\n');
}
