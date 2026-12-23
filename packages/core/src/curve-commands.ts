// SPDX-License-Identifier: BSD-3-Clause
/**
 * `draw-curve`: curves through space from the terminal, the CLI and MCP. Points are X,Y,Z in the sketch's plane and over it,
 * with ; between them; @X,Y,Z counts from the point before. After a point: `smooth`, `radius <mm>`, or `straight` for the
 * line to the next one. `lay` puts a sketch's line onto a body, on the exact kernel.
 */
import {t} from './i18n.js';
import {commandTokens} from './command-arguments.js';
import {newId} from './document.js';
import type {CadDocument} from './document.js';
import type {CommitWrapper,ExactCommandHost} from './exact-commands.js';
import {evaluateSketch,featureValue} from './features.js';
import type {FeatureScalar,PlanarSketch} from './features.js';
import {layCurveWithKernel} from './laid-curve.js';
import type {CadSession} from './session.js';
import type {SpacePoint,SpaceProfile,SpaceSpot} from './space-curve.js';

export interface CurveHost {exact?:ExactCommandHost;signal?:AbortSignal;record?:CommitWrapper}
export interface CurveOutput {output:string;edited:boolean;invocation:string}
const usage=()=>t('Usage: draw-curve new "name" [--plane XY|XZ|YZ|"datum"] [--smooth] [--closed] : X,Y,Z [smooth|radius <mm>] [straight] ; … | draw-curve edit "curve" [--smooth] [--closed] : <points> | draw-curve show "curve" | draw-curve lay "sketch" on "body" [--below] [--replace "curve"] [--name "name"].');
const shown=(v:FeatureScalar)=>typeof v==='number'?String(Number(v.toFixed(4))+0):v;
/** The points of a curve as the command takes them. */
export const formatCurvePoints=(p:SpaceProfile):string=>p.points.map(q=>[q.at.map(shown).join(','),...(q.smooth?['smooth']:[]),...(q.radius===undefined?[]:['radius',shown(q.radius)]),...(q.straight?['straight']:[])].join(' ')).join(' ; ');
/** Commas inside brackets belong to a formula. */
function spotParts(text:string):string[]{const out=[''];let depth=0;for(const c of text){if(c==='(')depth++;else if(c===')')depth--;if(c===','&&!depth)out.push('');else out[out.length-1]+=c;}return out.map(s=>s.trim());}
export function parseCurvePoints(text:string,doc:CadDocument,smooth=false):SpacePoint[]{
 const number=(s:string):FeatureScalar=>{if(!s)throw new Error(usage());if(Number.isFinite(Number(s)))return Number(s);featureValue(s,doc);return s;};
 const points:SpacePoint[]=[];
 for(const step of text.split(';').map(s=>s.trim()).filter(Boolean)){
  const [first,...words]=commandTokens(step).map(token=>token.value),from=first.startsWith('@'),parts=spotParts(from?first.slice(1):first);if(parts.length!==3)throw new Error(t`A point is X,Y,Z: ${step}`);
  let at=parts.map(number) as SpaceSpot;const before=points[points.length-1];
  if(from){if(!before)throw new Error(t('The first point cannot count from another one.'));at=at.map((v,i)=>{const b=before.at[i];return typeof v==='number'&&typeof b==='number'?b+v:v===0?b:b===0?v:`(${b}) + (${v})`;}) as SpaceSpot;}
  const point:SpacePoint={at,...(smooth?{smooth:true as const}:{})};
  for(let i=0;i<words.length;i++){
   const word=words[i].toLowerCase();
   if(word==='smooth')point.smooth=true;else if(word==='corner')delete point.smooth;else if(word==='straight')point.straight=true;
   else if(word==='radius'&&words[i+1]!==undefined){point.radius=number(words[++i]);delete point.smooth;}
   else throw new Error(usage());
  }
  points.push(point);
 }
 if(points.length<2)throw new Error(t('A curve needs at least two points.'));return points;
}
export async function runCurveCommand(session:CadSession,tail:string,host:CurveHost={}):Promise<CurveOutput>{
 const doc=session.state.document,colon=commandTokens(tail).find(token=>!token.quoted&&token.value===':'),head=colon?tail.slice(0,colon.start):tail,body=colon?tail.slice(colon.end):'',tokens=commandTokens(head),word=tokens[0]?.quoted?'':tokens[0]?.value.toLowerCase();
 const record=host.record??((_:string,commit:()=>unknown)=>commit()) as CommitWrapper,invocation=`draw-curve ${tail.trim()}`;
 const sketch=(key:string|undefined):PlanarSketch=>{if(!key)throw new Error(usage());const all=Object.values(doc.sketches??{}),found=doc.sketches?.[key]?[doc.sketches[key]]:all.filter(s=>s.name===key);if(!found.length)throw new Error(t`Sketch not found: ${key}`);if(found.length>1)throw new Error(t`Choose one existing sketch ID or unique name: ${key}`);return found[0];};
 const curve=(key:string|undefined)=>{const s=sketch(key);if(s.profile.kind!=='space')throw new Error(t`“${s.name}” is not a curve through space.`);return {...s,profile:s.profile};};
 const flags=new Map<string,string>(),rest:string[]=[];
 for(let i=1;i<tokens.length;i++){const {value,quoted}=tokens[i];if(quoted||!value.startsWith('--')){rest.push(value);continue;}const key=value.toLowerCase();if(['--smooth','--closed','--below'].includes(key))flags.set(key,'');else if(['--plane','--name','--replace'].includes(key)&&tokens[i+1])flags.set(key,tokens[++i].value.trim());else throw new Error(usage());}
 const allow=(...keys:string[])=>{if([...flags.keys()].some(key=>!keys.includes(key)))throw new Error(usage());};
 if(word==='show'){
  allow();if(rest.length!==1||colon)throw new Error(usage());const s=curve(rest[0]),{points,closed,on}=s.profile;
  return {edited:false,invocation,output:[t`${s.name}: ${points.length} points`+(closed?t(', closed'):''),...(on?[t`Laid from ${doc.sketches?.[on.sketch]?.name??on.sketch} onto ${doc.nodes[on.body]?.name??on.body}`]:[]),formatCurvePoints(s.profile)].join('\n')};
 }
 if(word==='lay'){
  allow('--below','--replace','--name');if(rest.length!==3||rest[1].toLowerCase()!=='on'||colon)throw new Error(usage());
  const matches=doc.roots.filter(id=>id===rest[2]||doc.nodes[id].name===rest[2]);if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${rest[2]}`);
  const replace=flags.get('--replace'),done=await layCurveWithKernel(session,host.exact,{sketch:sketch(rest[0]).id,body:matches[0],flip:flags.has('--below')},{...(replace?{id:curve(replace).id}:{}),...(flags.get('--name')?{name:flags.get('--name')}:{}),signal:host.signal,record});
  return {output:done.output,edited:true,invocation:done.invocation};
 }
 if(word!=='new'&&word!=='edit'||rest.length!==1||!colon)throw new Error(usage());
 const closed=flags.has('--closed')?{closed:true as const}:{},points=parseCurvePoints(body,doc,flags.has('--smooth'));
 if(word==='edit'){
  allow('--smooth','--closed');const s=curve(rest[0]),profile:SpaceProfile={kind:'space',id:s.profile.id,points,...closed};evaluateSketch({...s,profile},doc);
  record(invocation,()=>session.updateSketch(s.id,{profile}));return {output:t`Changed ${s.name}: ${points.length} points.`,edited:true,invocation};
 }
 allow('--smooth','--closed','--plane');const name=rest[0].trim();if(!name)throw new Error(usage());
 if(Object.values(doc.sketches??{}).some(s=>s.name===name))throw new Error(t`There is already a sketch named “${name}”.`);
 const wanted=flags.get('--plane')??'XY',upper=wanted.toUpperCase(),datums=Object.values(doc.datumPlanes??{}),datum=doc.datumPlanes?.[wanted]??datums.find(d=>d.name===wanted);
 if(!['XY','XZ','YZ'].includes(upper)&&!datum)throw new Error(t`Datum plane not found: ${wanted}`);
 const plane=['XY','XZ','YZ'].includes(upper)?upper as 'XY'|'XZ'|'YZ':{datum:datum!.id},profile:SpaceProfile={kind:'space',id:newId(),points,...closed};evaluateSketch({version:1,id:newId(),name,plane,profile},doc);
 record(invocation,()=>session.addSketch(profile,{name,plane}));return {output:t`Drew ${name}: ${points.length} points.`,edited:true,invocation};
}
