// SPDX-License-Identifier: BSD-3-Clause
/**
 * `draw-curve`: curves through space from the terminal, the CLI and MCP. Points are X,Y,Z in the sketch's plane and over it,
 * with ; between them; @X,Y,Z counts from the point before. After a point: `smooth`, `radius <mm>`, or `straight` for the
 * line to the next one. `rules` gives the sizes and rules between the points, counted from 1. `lay` puts a sketch's line
 * onto a body, on the exact kernel.
 */
import {t} from './i18n.js';
import {commandTokens} from './command-arguments.js';
import {newId} from './document.js';
import type {CadDocument} from './document.js';
import type {CommitWrapper,ExactCommandHost} from './exact-commands.js';
import {evaluateSketch,featureValue} from './features.js';
import type {FeatureScalar,PlanarSketch} from './features.js';
import {listedEdges} from './face-edges.js';
import {parseEdgeReference} from './exact-edge-references.js';
import {layCurveWithKernel} from './laid-curve.js';
import type {CadSession} from './session.js';
import type {SpacePoint,SpaceProfile,SpaceSpot} from './space-curve.js';
import {drawnValueIn} from './sketch-rules.js';
import type {SketchSolver} from './sketch-rules.js';
import {SPACE_AXES,nameSpacePoints,solveSpace,solveSpaceFor,spaceHolds,tidySpaceRules} from './space-rules.js';
import type {SpaceAxis,SpaceRule} from './space-rules.js';

export interface CurveHost {exact?:ExactCommandHost;solve?:SketchSolver;signal?:AbortSignal;record?:CommitWrapper}
export interface CurveOutput {output:string;edited:boolean;invocation:string}
const usage=()=>t('Usage: draw-curve new "name" [--plane XY|XZ|YZ|"datum"] [--smooth] [--closed] : X,Y,Z [smooth|radius <mm>] [way <dX,dY,dZ|x|y|z|-x|-y|-z>] [straight|through X,Y,Z] ; … | draw-curve edit "curve" [--smooth] [--closed] : <points> | draw-curve rules "curve" : length 1 2 <mm> ; x|y|z 1 2 <mm> ; angle 1 2 3 <deg> ; along 1 2 x|y|z ; equal|parallel|square 1 2 3 4 ; fix 1 | draw-curve show "curve" | draw-curve lay "sketch" on "body" [--below] [--replace "curve"] [--name "name"] | draw-curve meet "body" "body" [--replace "curve"] [--name "name"] | draw-curve edges "body" <number|reference> … [--name "name"].');
const shown=(v:FeatureScalar)=>typeof v==='number'?String(Number(v.toFixed(4))+0):v;
const formatWay=(w:readonly number[])=>{const i=w.findIndex(v=>v!==0);return w.filter(v=>v!==0).length===1?(w[i]<0?'-':'')+'xyz'[i]:w.map(v=>String(Number(v.toFixed(6))+0)).join(',');};
function parseWay(text:string):[number,number,number]{const axis=/^(-?)([xyz])$/i.exec(text),w=axis?[0,1,2].map(i=>'xyz'[i]===axis[2].toLowerCase()?axis[1]?-1:1:0):text.split(',').map(s=>s.trim()?Number(s):NaN);if(w.length!==3||!w.every(Number.isFinite)||!(Math.hypot(...w)>1e-6))throw new Error(t`A direction is dX,dY,dZ or x, y, z, -x, -y, -z: ${text}`);return w as [number,number,number];}
/** The points of a curve as the command takes them. */
export const formatCurvePoints=(p:SpaceProfile):string=>p.points.map(q=>[q.at.map(shown).join(','),...(q.smooth?['smooth']:[]),...(q.radius===undefined?[]:['radius',shown(q.radius)]),...(q.way?['way',formatWay(q.way)]:[]),...(q.straight?['straight']:[]),...(q.through?['through',q.through.map(shown).join(',')]:[])].join(' ')).join(' ; ');
const WORDS={distance:'length','distance-x':'x','distance-y':'y','distance-z':'z',angle:'angle',along:'along',equal:'equal',parallel:'parallel',perpendicular:'square',fix:'fix'} as const;
const word=(v:FeatureScalar)=>{const s=shown(v);return /[\s;:"\\]/.test(s)?'"'+s.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"':s;};
/** The sizes and rules of a curve as the command takes them. */
export const formatSpaceRules=(p:SpaceProfile):string=>(p.rules??[]).map(rule=>{
 const n=(id:string)=>String(p.points.findIndex(q=>q.id===id)+1),of=rule.kind==='fix'?[rule.point]:[rule.a,rule.b,...('c' in rule?[rule.c]:[]),...('d' in rule?[rule.d]:[])];
 return [WORDS[rule.kind],...of.map(n),...(rule.kind==='along'?[rule.axis]:[]),...('value' in rule?[word(rule.value)]:[])].join(' ');
}).join(' ; ');
/** Sizes and rules as the command gives them; names the points they speak of. */
export function parseSpaceRules(text:string,points:SpacePoint[],doc:CadDocument):SpaceRule[]{
 return text.split(';').map(s=>s.trim()).filter(Boolean).map((step,i):SpaceRule=>{
  const words=commandTokens(step).map(token=>token.value),kind=(Object.keys(WORDS) as (keyof typeof WORDS)[]).find(key=>WORDS[key]===words[0].toLowerCase()),id=`r${i+1}`;if(!kind)throw new Error(usage());
  const count=kind==='fix'?1:kind==='angle'?3:kind==='equal'||kind==='parallel'||kind==='perpendicular'?4:2,sized=kind==='angle'||kind.startsWith('distance'),numbers=words.slice(1,1+count).map(Number),rest=words.slice(1+count);
  if(numbers.length!==count||rest.length!==(sized||kind==='along'?1:0))throw new Error(usage());
  const missing=numbers.findIndex(n=>!Number.isInteger(n)||n<1||n>points.length);if(missing>=0)throw new Error(t`The curve has no point ${words[1+missing]}.`);
  if(count<4?new Set(numbers).size<count:numbers[0]===numbers[1]||numbers[2]===numbers[3]||new Set(numbers).size<3)throw new Error(t`Name different points: ${step}`);
  const [a,b,c,d]=nameSpacePoints(points,numbers.map(n=>n-1));
  if(kind==='fix')return {id,kind,point:a,at:points[numbers[0]-1].at.map(v=>featureValue(v,doc)) as [number,number,number]};
  if(kind==='along'){const axis=rest[0].toLowerCase() as SpaceAxis;if(!SPACE_AXES.includes(axis))throw new Error(usage());return {id,kind,a,b,axis};}
  if(sized){const value:FeatureScalar=Number.isFinite(Number(rest[0]))?Number(rest[0]):rest[0],size=featureValue(value,doc,kind==='angle'?'deg':'mm');if(!(size>=0)||kind==='angle'&&size>180)throw new Error(t`This size does not fit: ${step}`);return kind==='angle'?{id,kind,a,b,c,value}:{id,kind,a,b,value} as SpaceRule;}
  return {id,kind,a,b,c,d} as SpaceRule;
 });
}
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
   else if(word==='through'&&words[i+1]!==undefined){const via=words[++i].split(',').map(s=>s.trim()?Number(s):NaN);if(via.length!==3||!via.every(Number.isFinite))throw new Error(usage());point.through=via as [number,number,number];}
   else if(word==='way'&&words[i+1]!==undefined)point.way=parseWay(words[++i]);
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
  allow();if(rest.length!==1||colon)throw new Error(usage());const s=curve(rest[0]),{points,closed,on,meets,along}=s.profile;
  return {edited:false,invocation,output:[t`${s.name}: ${points.length} points`+(closed?t(', closed'):''),...(on?[t`Laid from ${doc.sketches?.[on.sketch]?.name??on.sketch} onto ${doc.nodes[on.body]?.name??on.body}`]:[]),...(along?[t`Along ${along.edges.length} edges of ${doc.nodes[along.body]?.name??along.body}`]:[]),...(meets?[t`Where ${doc.nodes[meets.bodies[0].body]?.name??meets.bodies[0].body} and ${doc.nodes[meets.bodies[1].body]?.name??meets.bodies[1].body} meet`]:[]),formatCurvePoints(s.profile),...(s.profile.rules?[t`Rules: ${formatSpaceRules(s.profile)}`]:[])].join('\n')};
 }
 if(word==='lay'){
  allow('--below','--replace','--name');if(rest.length!==3||rest[1].toLowerCase()!=='on'||colon)throw new Error(usage());
  const matches=doc.roots.filter(id=>id===rest[2]||doc.nodes[id].name===rest[2]);if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${rest[2]}`);
  const replace=flags.get('--replace'),done=await layCurveWithKernel(session,host.exact,{sketch:sketch(rest[0]).id,body:matches[0],flip:flags.has('--below')},{...(replace?{id:curve(replace).id}:{}),...(flags.get('--name')?{name:flags.get('--name')}:{}),signal:host.signal,record});
  return {output:done.output,edited:true,invocation:done.invocation};
 }
 if(word==='edges'){
  allow('--name');if(rest.length<2||colon)throw new Error(usage());
  const [key,...chosen]=rest,found=doc.roots.filter(id=>id===key||doc.nodes[id].name===key);if(found.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${key}`);
  if(!host.exact)throw new Error(t('The exact kernel is not available in this host.'));
  const [body]=found,listed=chosen.some(s=>/^\d+$/.test(s))?(await listedEdges(doc,host.exact,body,host.signal)).bodies[0]?.edges??[]:[];
  const edges=chosen.map(s=>{if(!/^\d+$/.test(s))return parseEdgeReference(s);const edge=listed.find(e=>e.number===Number(s));if(!edge?.reference)throw new Error(t`${doc.nodes[body].name} has no edge ${s} to run along. The edges command lists them.`);return edge.reference;});
  if(session.state.document!==doc)throw new Error(t('The model changed meanwhile. Run the command again.'));
  const done=await layCurveWithKernel(session,host.exact,{body,edges},{...(flags.get('--name')?{name:flags.get('--name')}:{}),signal:host.signal,record});
  return {output:done.output,edited:true,invocation:done.invocation};
 }
 if(word==='meet'){
  allow('--replace','--name');if(rest.length!==2||colon)throw new Error(usage());
  const bodies=rest.map(key=>{const found=doc.roots.filter(id=>id===key||doc.nodes[id].name===key);if(found.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${key}`);return found[0];}) as [string,string],replace=flags.get('--replace');
  const done=await layCurveWithKernel(session,host.exact,{bodies},{...(replace?{id:curve(replace).id}:{}),...(flags.get('--name')?{name:flags.get('--name')}:{}),signal:host.signal,record});
  return {output:done.output,edited:true,invocation:done.invocation};
 }
 const signal=host.signal??new AbortController().signal;
 if(word==='rules'){
  allow();if(rest.length!==1||!colon)throw new Error(usage());const s=curve(rest[0]);if(s.profile.on)throw new Error(t`“${s.name}” is laid onto a body: its points come from there.`);if(s.profile.meets)throw new Error(t`“${s.name}” is where two bodies meet: its points come from there.`);if(s.profile.along)throw new Error(t`“${s.name}” runs along edges of a body: its points come from there.`);
  const {rules:_,...bare}=structuredClone(s.profile),rules=parseSpaceRules(body,bare.points,doc),given=tidySpaceRules({...bare,...(rules.length?{rules}:{})}),profile=await solveSpaceFor(given,doc,host.solve,signal);evaluateSketch({...s,profile},doc);
  let freedom='';if(rules.length&&host.solve?.drawing){const ask=host.solve.drawing,free=await solveSpace(profile,drawnValueIn(doc),request=>ask(request,signal),{freedom:true});if(free.ok&&free.freedom)freedom=free.freedom.degrees?' '+t`${free.freedom.degrees} numbers are still free.`:' '+t('Every point is settled.');if(free.ok&&free.freedom?.spare.length)freedom+=' '+t`Says nothing new: ${formatSpaceRules({...profile,rules:rules.filter(r=>free.freedom!.spare.includes(r.id))})}.`;}
  if(session.state.document!==doc)throw new Error(t('The model changed meanwhile. Run the command again.'));
  record(invocation,()=>session.updateSketch(s.id,{profile}));return {output:t`${s.name}: ${rules.length} rules.`+freedom,edited:true,invocation};
 }
 if(word!=='new'&&word!=='edit'||rest.length!==1||!colon)throw new Error(usage());
 const closed=flags.has('--closed')?{closed:true as const}:{},points=parseCurvePoints(body,doc,flags.has('--smooth'));
 if(word==='edit'){
  allow('--smooth','--closed');const s=curve(rest[0]),{rules}=s.profile;let profile:SpaceProfile={kind:'space',id:s.profile.id,points,...closed};
  if(rules){
   if(points.length!==s.profile.points.length)throw new Error(t`“${s.name}” has rules between its ${s.profile.points.length} points. Give as many points, or take the rules off first: draw-curve rules "${s.name}" :`);
   // A point that stays, stays where it is put now.
   const named=points.map((p,i)=>s.profile.points[i].id===undefined?p:{id:s.profile.points[i].id,...p});
   profile={...profile,points:named,rules:rules.map(rule=>rule.kind==='fix'?{...rule,at:named.find(p=>p.id===rule.point)!.at.map(v=>featureValue(v,doc)) as [number,number,number]}:rule)};
   if(!spaceHolds(profile,doc))profile=await solveSpaceFor(profile,doc,host.solve,signal);if(session.state.document!==doc)throw new Error(t('The model changed meanwhile. Run the command again.'));
  }
  evaluateSketch({...s,profile},doc);
  record(invocation,()=>session.updateSketch(s.id,{profile}));return {output:t`Changed ${s.name}: ${points.length} points.`,edited:true,invocation};
 }
 allow('--smooth','--closed','--plane');const name=rest[0].trim();if(!name)throw new Error(usage());
 if(Object.values(doc.sketches??{}).some(s=>s.name===name))throw new Error(t`There is already a sketch named “${name}”.`);
 const wanted=flags.get('--plane')??'XY',upper=wanted.toUpperCase(),datums=Object.values(doc.datumPlanes??{}),datum=doc.datumPlanes?.[wanted]??datums.find(d=>d.name===wanted);
 if(!['XY','XZ','YZ'].includes(upper)&&!datum)throw new Error(t`Datum plane not found: ${wanted}`);
 const plane=['XY','XZ','YZ'].includes(upper)?upper as 'XY'|'XZ'|'YZ':{datum:datum!.id},profile:SpaceProfile={kind:'space',id:newId(),points,...closed};evaluateSketch({version:1,id:newId(),name,plane,profile},doc);
 record(invocation,()=>session.addSketch(profile,{name,plane}));return {output:t`Drew ${name}: ${points.length} points.`,edited:true,invocation};
}
