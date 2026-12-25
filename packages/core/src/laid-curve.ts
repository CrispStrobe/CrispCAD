// SPDX-License-Identifier: BSD-3-Clause
/**
 * Curves laid onto a body (document version 98): a line of a flat sketch goes straight along the sketch's normal until it
 * meets the body, and follows its faces. The exact kernel finds the points; the curve keeps them with what they came from,
 * so that it can be read again when the line or the shape of the body has changed (face-edges.ts, `recompute exact`).
 * The curves where two bodies cut through each other (document version 100) are kept and read again the same way.
 */
import {t} from './i18n.js';
import {newId} from './document.js';
import {uniqueObjectName} from './fragments.js';
import type {CadDocument,Vec3} from './document.js';
import {kernelLabel} from './exact-commands.js';
import type {CommitWrapper,ExactCommandHost,ExactKernelReport} from './exact-commands.js';
import {bodyFollowKey,laidLineKey} from './exact-feature.js';
import {bodyAlone} from './face-sketch-commands.js';
import {placementAfter,placementAround,placementBack} from './face-sketch.js';
import type {Affine} from './face-sketch.js';
import {followBody,seenFrom,sketchHome} from './followed-bodies.js';
import {sketchPath,sketchPlaneFrame} from './loft-sweep.js';
import type {CadSession} from './session.js';
import {formatEdgeReference} from './exact-edge-references.js';
import type {ExactEdgeReference} from './exact-edge-references.js';
import {pathPoints,spacePath} from './space-curve.js';
import type {EdgeLine,LaidCurve,MeetingCurve,SpacePoint,SpaceProfile} from './space-curve.js';

export interface LayRequest {sketch:string;body:string;flip?:boolean}
/** The curves in which two bodies cut through each other. */
export interface MeetRequest {bodies:readonly [string,string]}
/** Along edges of a body: one line for all that go on from one another. */
export interface EdgeLineRequest {body:string;edges:readonly ExactEdgeReference[]}
export type CurveSource=LayRequest|MeetRequest|EdgeLineRequest;
/** The sketches whose line can be laid onto a body: one line or outline, not itself a curve through space. */
export const layableSketches=(doc:CadDocument)=>Object.values(doc.sketches??{}).filter(s=>{if(s.profile.kind==='space')return false;try{return sketchPath(doc,s).path.segments.length>0;}catch{return false;}});
/** The curves as they lie on the body now, one for each part of the line that is over it. With `on.place` the body counts where it lay when the curve was made. */
export async function readLaidCurves(doc:CadDocument,host:ExactCommandHost,on:LayRequest|LaidCurve|MeetRequest|EdgeLineRequest|EdgeLine,signal?:AbortSignal):Promise<{profiles:SpaceProfile[];kernel:ExactKernelReport;cut:boolean}>{
 if('bodies' in on)return readMeetingCurves(doc,host,on.bodies,signal);if('edges' in on)return readEdgeLines(doc,host,on,signal);
 const sketch=doc.sketches?.[on.sketch];if(!sketch)throw new Error(t`Sketch not found: ${on.sketch}`);
 if(sketch.profile.kind==='space')throw new Error(t('Only a line of a flat sketch can be laid onto a body.'));
 const body=doc.nodes[on.body];if(!body)throw new Error(t`Unknown object id: ${on.body}`);
 const of='place' in on?on:followBody(doc,on.body,sketchHome(doc,{})),see=seenFrom(doc,of),o=see([0,0,0]),ways=([[1,0,0],[0,1,0],[0,0,1]] as Vec3[]).map(e=>see(e).map((v,i)=>v-o[i]) as Vec3);
 const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],back=(p:Vec3):Vec3=>{const d=p.map((v,i)=>v-o[i]);return ways.map(w=>dot(w,d)) as Vec3;},turn=(d:Vec3):Vec3=>ways.map(w=>dot(w,d)) as Vec3;
 const {path}=sketchPath(doc,sketch),frame=sketchPlaneFrame(doc,sketch.plane),down=turn(frame.n.map(v=>on.flip?v:-v) as Vec3);
 const result=await host.run({operation:'lay-curve',document:bodyAlone(doc,on.body),bodies:[on.body],curve:{path:{start:back(path.start),segments:path.segments.map(s=>s.kind==='arc'?{kind:'arc',via:back(s.via),to:back(s.to)}:{kind:'line',to:back(s.to)})},down}},signal);
 if(result.operation!=='lay-curve')throw new Error(t('The exact kernel returned an unexpected result.'));
 const tidy=(v:number)=>Math.round(v*1e7)/1e7+0,local=(p:readonly number[]):Vec3=>{const d=see(p).map((v,i)=>v-frame.origin[i]);return [dot(d,frame.u),dot(d,frame.v),dot(d,frame.n)].map(tidy) as Vec3;};
 const home={sketch:on.sketch,body:on.body,place:of.place,was:bodyFollowKey(doc,on.body),line:laidLineKey(doc,on),...(on.flip?{flip:true as const}:{})},parts=result.pieces.length;
 return {kernel:result.kernel,cut:result.cut,profiles:result.pieces.map(({points,closed},piece)=>({kind:'space',id:newId(),points:points.map(p=>({...p,at:local(p.at as Vec3)})),...(closed?{closed:true as const}:{}),on:{...home,...(parts>1?{piece,parts}:{})}}))};
}
/** The lines along edges of a body, on the XY plane of the model. With `place` the body counts where it lay when the line was made. */
async function readEdgeLines(doc:CadDocument,host:ExactCommandHost,on:EdgeLineRequest|EdgeLine,signal?:AbortSignal):Promise<{profiles:SpaceProfile[];kernel:ExactKernelReport;cut:boolean}>{
 if(!doc.nodes[on.body])throw new Error(t`Unknown object id: ${on.body}`);const {body,place,was}='place' in on?{...on,was:bodyFollowKey(doc,on.body)}:followBody(doc,on.body,sketchHome(doc,{})),see=seenFrom(doc,{body,place,was}),zero=see([0,0,0]);
 const result=await host.run({operation:'edge-curves',document:bodyAlone(doc,body),bodies:[body],along:on.edges},signal);if(result.operation!=='edge-curves')throw new Error(t('The exact kernel returned an unexpected result.'));
 const tidy=(v:number)=>Math.round(v*1e7)/1e7+0,to=(p:readonly unknown[]):Vec3=>see(p as Vec3).map(tidy) as Vec3;
 return {kernel:result.kernel,cut:false,profiles:result.pieces.map(({points,closed,edges})=>({kind:'space',id:newId(),points:points.map(p=>({...p,at:to(p.at),...(p.through?{through:to(p.through)}:{}),...(p.way?{way:see(p.way).map((v,i)=>tidy(v-zero[i])) as Vec3}:{})})),...(closed?{closed:true as const}:{}),along:{body,place:[...place],was,edges:edges.map(i=>structuredClone(on.edges[i]))}}))};
}
/** The same line run through the other way; a ring keeps its first point. */
export function turnedLine(p:SpaceProfile):SpaceProfile{
 const n=p.points.length,points=p.points.map((_,j):SpacePoint=>{
  const {straight:_s,through:_t,way,...own}=p.points[p.closed?(n-j)%n:n-1-j],before=p.closed?p.points[(2*n-j-1)%n]:p.points[n-2-j];
  return {...own,...(way?{way:way.map(v=>-v+0) as Vec3}:{}),...(before?.straight?{straight:true as const}:{}),...(before?.through?{through:before.through}:{})};
 });
 return {...p,points,...(p.along?{along:{...p.along,edges:[...p.along.edges].reverse()}}:{})};
}
/** Whether a line read anew runs against the one before: compared are its ends, of a ring two places on its way. */
function runsAgainst(now:SpaceProfile,was:SpaceProfile):boolean{
 const at=(p:SpaceProfile):[Vec3,Vec3]=>{const l=pathPoints(spacePath(p,Number)),far=[0];for(let i=1;i<l.length;i++)far.push(far[i-1]+Math.hypot(...l[i].map((v,k)=>v-l[i-1][k])));const spot=(f:number)=>l[Math.max(0,far.findIndex(v=>v>=f*far[far.length-1]-1e-9))];return p.closed?[spot(.25),spot(.75)]:[l[0],l[l.length-1]];};
 const [a,b]=at(now),[c,d]=at(was),gap=(p:Vec3,q:Vec3)=>Math.hypot(...p.map((v,i)=>v-q[i]));return gap(a,d)+gap(b,c)<gap(a,c)+gap(b,d)-1e-9;
}
/** Where two bodies cut through each other, on the XY plane of the model. */
async function readMeetingCurves(doc:CadDocument,host:ExactCommandHost,ids:readonly [string,string],signal?:AbortSignal):Promise<{profiles:SpaceProfile[];kernel:ExactKernelReport;cut:boolean}>{
 for(const id of ids)if(!doc.nodes[id])throw new Error(t`Unknown object id: ${id}`);if(ids[0]===ids[1])throw new Error(t('Name two bodies.'));
 // The kernel lists both without what is above them: that has to be the same.
 const [over,other]=ids.map(id=>placementAround(doc,id));if([...over.m,...over.d].some((v,i)=>Math.abs(v-[...other.m,...other.d][i])>1e-9))throw new Error(t('The two bodies are parts of different bodies. Take them apart first.'));
 const result=await host.run({operation:'meet-curves',document:bodyAlone(doc,...ids),bodies:[...ids]},signal);if(result.operation!=='meet-curves')throw new Error(t('The exact kernel returned an unexpected result.'));
 const place=({m,d}:typeof over,p:readonly number[]):Vec3=>[0,1,2].map(i=>Math.round((m[3*i]*p[0]+m[3*i+1]*p[1]+m[3*i+2]*p[2]+d[i])*1e7)/1e7+0) as Vec3,parts=result.pieces.length,home=sketchHome(doc,{}),bodies=ids.map(id=>followBody(doc,id,home)) as MeetingCurve['bodies'];
 return {kernel:result.kernel,cut:false,profiles:result.pieces.map(({points,closed},piece)=>({kind:'space',id:newId(),points:points.map(p=>({...p,at:place(over,p.at as Vec3)})),...(closed?{closed:true as const}:{}),meets:{bodies:structuredClone(bodies),...(parts>1?{piece,parts}:{})}}))};
}
const middleOf=(p:SpaceProfile):Vec3=>[0,1,2].map(i=>p.points.reduce((n,q)=>n+(q.at[i] as number),0)/p.points.length) as Vec3;
/** Which of the curves found anew goes on from which. When both bodies moved together, the old ones go with them first; then those that lie most alike belong together. */
function matchCurves(before:readonly SpaceProfile[],now:readonly SpaceProfile[],was:MeetingCurve,is:MeetingCurve):Map<SpaceProfile,SpaceProfile>{
 const affine=(q:readonly number[]):Affine=>({m:[0,1,2].flatMap(i=>q.slice(4*i,4*i+3)),d:[q[3],q[7],q[11]]}) as Affine,[one,two]=[0,1].map(i=>placementAfter(affine(is.bodies[i].place),placementBack(affine(was.bodies[i].place))));
 const together=[...one.m,...one.d].every((v,i)=>Math.abs(v-[...two.m,...two.d][i])<1e-6),go=(p:Vec3):Vec3=>together?[0,1,2].map(i=>one.m[3*i]*p[0]+one.m[3*i+1]*p[1]+one.m[3*i+2]*p[2]+one.d[i]) as Vec3:p;
 const centred=(all:Vec3[]):Vec3[]=>{const c=[0,1,2].map(i=>all.reduce((n,p)=>n+p[i],0)/all.length);return all.map(p=>p.map((v,i)=>v-c[i]) as Vec3);};
 const a=centred(before.map(p=>go(middleOf(p)))),b=centred(now.map(middleOf)),out=new Map<SpaceProfile,SpaceProfile>(),taken=new Set<number>();
 const pairs=a.flatMap((p,i)=>b.map((q,j)=>({i,j,d:Math.hypot(...p.map((v,k)=>v-q[k])),turned:i===j?0:1}))).sort((x,y)=>Math.abs(x.d-y.d)>1e-6?x.d-y.d:x.turned-y.turned);
 for(const {i,j} of pairs)if(!out.has(before[i])&&!taken.has(j)){out.set(before[i],now[j]);taken.add(j);}
 return out;
}
/** A laid curve or one where bodies meet read again. There must be as many parts as before: which of them would it be? */
export async function followLaidCurve(doc:CadDocument,host:ExactCommandHost,curve:SpaceProfile,signal?:AbortSignal,/** Before any curve was read again: those found together are told apart in it. */before0:CadDocument=doc):Promise<{profile:SpaceProfile;kernel:ExactKernelReport}>{
 const {meets}=curve;
 if(meets){
  const {profiles,kernel}=await readMeetingCurves(doc,host,[meets.bodies[0].body,meets.bodies[1].body],signal),before=meets.parts??1;
  if(profiles.length!==before)throw new Error(t`The bodies now meet in ${profiles.length} curves, before in ${before}. Find them again.`);
  // Those found together keep apart: each of them goes on from another one.
  const own=Object.values(before0.sketches??{}).flatMap(s=>s.profile.kind==='space'&&s.profile.meets&&sameMeeting(s.profile.meets,meets)&&sameLying(s.profile.meets,meets)?[s.profile]:[]),all=new Map(own.map(p=>[p.meets!.piece??0,p])).set(meets.piece??0,curve),next=matchCurves([...all.values()],profiles,meets,profiles[0].meets!).get(curve)!;
  return {kernel,profile:{...next,id:curve.id,meets:{...next.meets!,...(meets.piece===undefined?{}:{piece:meets.piece})}}};
 }
 const {along}=curve;
 if(along){
  const {profiles,kernel}=await readEdgeLines(doc,host,along,signal);if(profiles.length!==1)throw new Error(t('Its edges no longer go on from one another. Choose them again.'));
  const now=runsAgainst(profiles[0],curve)?turnedLine(profiles[0]):profiles[0];return {kernel,profile:{...now,id:curve.id,along:{...now.along!,edges:along.edges}}};
 }
 const on=curve.on!,{profiles,kernel}=await readLaidCurves(doc,host,on,signal),before=on.parts??1;
 if(profiles.length!==before)throw new Error(t`The line now lies on the body in ${profiles.length} parts, before in ${before}. Lay it on again.`);
 return {kernel,profile:{...profiles[on.piece??0],id:curve.id}};
}
const sameLying=(a:MeetingCurve,b:MeetingCurve)=>a.bodies.every((m,i)=>m.was===b.bodies[i].was&&m.place.every((v,j)=>v===b.bodies[i].place[j]));
const sameMeeting=(a:MeetingCurve,b:MeetingCurve)=>a.parts===b.parts&&a.bodies.every((m,i)=>m.body===b.bodies[i].body);
/** The curves that came from one line, or from the same two bodies, together with `curve`, in their order. */
export function laidTogether(doc:CadDocument,curve:string):string[]{
 const source=(id:string)=>{const p=doc.sketches?.[id]?.profile;return p?.kind==='space'?p.on??p.meets:undefined;},own=source(curve);if(!own||own.parts===undefined)return [curve];
 const alike=(o:LaidCurve|MeetingCurve)=>'bodies' in own?'bodies' in o&&sameMeeting(o,own):!('bodies' in o)&&o.parts===own.parts&&o.sketch===own.sketch&&o.body===own.body&&!!o.flip===!!own.flip;
 const all=Object.keys(doc.sketches??{}).filter(id=>{const o=source(id);return !!o&&alike(o);}).sort((a,b)=>source(a)!.piece!-source(b)!.piece!);
 // Laid on twice, the parts exist twice: only this one is meant then.
 return new Set(all.map(id=>source(id)!.piece)).size===all.length?all:[curve];
}
/** Finds the curves where two bodies meet, or lays a sketch's line onto a body, a curve for each part of it over the body, or lays the curve `id` and those laid with it anew. One Undo step. */
export async function layCurveWithKernel(session:CadSession,host:ExactCommandHost|undefined,given:CurveSource,options:{id?:string;name?:string;signal?:AbortSignal;record?:CommitWrapper}={}):Promise<{ids:string[];output:string;kernel:ExactKernelReport;invocation:string}>{
 if(!host)throw new Error(t('The exact kernel is not available in this host.'));
 const doc=session.state.document,revision=session.state.revision,before=options.id?doc.sketches?.[options.id]:undefined;if(options.id&&before?.profile.kind!=='space')throw new Error(t('Select a curve through space'));
 const {profiles,kernel,cut}=await readLaidCurves(doc,host,given,options.signal),meet='bodies' in given,edges='edges' in given,[from,onto]=meet?given.bodies.map(id=>doc.nodes[id].name):edges?['',doc.nodes[given.body].name]:[doc.sketches![given.sketch].name,doc.nodes[given.body].name],plane=meet||edges?'XY' as const:doc.sketches![given.sketch].plane;
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 const old=options.id?laidTogether(doc,options.id):[],name=options.name??before?.name.replace(/ \d+$/,old.length>1?'':'$&')??(meet?t`${from} meets ${onto}`:edges?uniqueObjectName(t`Edge of ${onto}`,new Set(Object.values(doc.sketches??{}).map(s=>s.name))):t`${from} on ${onto}`),quote=(s:string)=>'"'+s.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
 const invocation=['draw-curve',...('bodies' in given?['meet',...given.bodies.map(quote)]:'edges' in given?['edges',quote(given.body),...given.edges.map(formatEdgeReference)]:['lay',quote(given.sketch),'on',quote(given.body),...(given.flip?['--below']:[])]),...(options.id?['--replace',quote(options.id)]:[]),'--name',quote(name)].join(' ');
 const taken=new Set(Object.values(doc.sketches??{}).filter(s=>!old.includes(s.id)).map(s=>s.name)),named=(i:number)=>{if(profiles.length===1)return name;let n=i+1;while(taken.has(`${name} ${n}`))n++;taken.add(`${name} ${n}`);return `${name} ${n}`;};
 const curves=profiles.map((profile,i)=>{const id=old[i],was=id?doc.sketches![id]:undefined;return {...(id?{id}:{}),profile:was?{...profile,id:was.profile.id}:profile,name:named(i),plane};});
 const ids=(options.record??((_:string,commit:()=>unknown)=>commit()) as CommitWrapper)(invocation,()=>session.withKernel(kernel,()=>session.saveCurves(curves,old.slice(curves.length)))) as string[];
 return {ids,kernel,invocation,output:[edges?t`Lines along edges of ${onto}: ${ids.map(id=>session.state.document.sketches![id].name).join(', ')} (${kernelLabel(kernel)}).`:meet?t`${from} and ${onto} meet in ${ids.map(id=>session.state.document.sketches![id].name).join(', ')} (${kernelLabel(kernel)}).`:t`Laid ${from} onto ${onto}: ${ids.map(id=>session.state.document.sketches![id].name).join(', ')} (${kernelLabel(kernel)}).`,...(cut?[t('The part beside the body was left out.')]:[])].join('\n')};
}
