// SPDX-License-Identifier: BSD-3-Clause
/**
 * Curves laid onto a body (document version 98): a line of a flat sketch goes straight along the sketch's normal until it
 * meets the body, and follows its faces. The exact kernel finds the points; the curve keeps them with what they came from,
 * so that it can be read again when the line or the shape of the body has changed (face-edges.ts, `recompute exact`).
 */
import {t} from './i18n.js';
import {newId} from './document.js';
import type {CadDocument,Vec3} from './document.js';
import {kernelLabel} from './exact-commands.js';
import type {CommitWrapper,ExactCommandHost,ExactKernelReport} from './exact-commands.js';
import {bodyFollowKey,laidLineKey} from './exact-feature.js';
import {bodyAlone} from './face-sketch-commands.js';
import {followBody,seenFrom,sketchHome} from './followed-bodies.js';
import {sketchPath,sketchPlaneFrame} from './loft-sweep.js';
import type {CadSession} from './session.js';
import type {LaidCurve,SpaceProfile} from './space-curve.js';

export interface LayRequest {sketch:string;body:string;flip?:boolean}
/** The sketches whose line can be laid onto a body: one line or outline, not itself a curve through space. */
export const layableSketches=(doc:CadDocument)=>Object.values(doc.sketches??{}).filter(s=>{if(s.profile.kind==='space')return false;try{return sketchPath(doc,s).path.segments.length>0;}catch{return false;}});
/** The curves as they lie on the body now, one for each part of the line that is over it. With `on.place` the body counts where it lay when the curve was made. */
export async function readLaidCurves(doc:CadDocument,host:ExactCommandHost,on:LayRequest|LaidCurve,signal?:AbortSignal):Promise<{profiles:SpaceProfile[];kernel:ExactKernelReport;cut:boolean}>{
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
/** A laid curve read again. Its line must still lie on the body in as many parts as before: which of them would it be? */
export async function followLaidCurve(doc:CadDocument,host:ExactCommandHost,curve:SpaceProfile,signal?:AbortSignal):Promise<{profile:SpaceProfile;kernel:ExactKernelReport}>{
 const on=curve.on!,{profiles,kernel}=await readLaidCurves(doc,host,on,signal),before=on.parts??1;
 if(profiles.length!==before)throw new Error(t`The line now lies on the body in ${profiles.length} parts, before in ${before}. Lay it on again.`);
 return {kernel,profile:{...profiles[on.piece??0],id:curve.id}};
}
/** The curves that came from one line together with `curve`, in the order of the line. */
export function laidTogether(doc:CadDocument,curve:string):string[]{
 const on=(id:string)=>{const p=doc.sketches?.[id]?.profile;return p?.kind==='space'?p.on:undefined;},own=on(curve);if(!own||own.parts===undefined)return [curve];
 const all=Object.keys(doc.sketches??{}).filter(id=>{const o=on(id);return !!o&&o.parts===own.parts&&o.sketch===own.sketch&&o.body===own.body&&!!o.flip===!!own.flip;}).sort((a,b)=>on(a)!.piece!-on(b)!.piece!);
 // Laid on twice, the parts exist twice: only this one is meant then.
 return new Set(all.map(id=>on(id)!.piece)).size===all.length?all:[curve];
}
/** Lays a sketch's line onto a body, a curve for each part of it over the body, or lays the curve `id` and those laid with it anew. One Undo step. */
export async function layCurveWithKernel(session:CadSession,host:ExactCommandHost|undefined,given:LayRequest,options:{id?:string;name?:string;signal?:AbortSignal;record?:CommitWrapper}={}):Promise<{ids:string[];output:string;kernel:ExactKernelReport;invocation:string}>{
 if(!host)throw new Error(t('The exact kernel is not available in this host.'));
 const doc=session.state.document,revision=session.state.revision,before=options.id?doc.sketches?.[options.id]:undefined;if(options.id&&before?.profile.kind!=='space')throw new Error(t('Select a curve through space'));
 const {profiles,kernel,cut}=await readLaidCurves(doc,host,given,options.signal),source=doc.sketches![given.sketch],body=doc.nodes[given.body];
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 const old=options.id?laidTogether(doc,options.id):[],name=options.name??before?.name.replace(/ \d+$/,old.length>1?'':'$&')??t`${source.name} on ${body.name}`,quote=(s:string)=>'"'+s.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
 const invocation=['draw-curve','lay',quote(given.sketch),'on',quote(given.body),...(given.flip?['--below']:[]),...(options.id?['--replace',quote(options.id)]:[]),'--name',quote(name)].join(' ');
 const taken=new Set(Object.values(doc.sketches??{}).filter(s=>!old.includes(s.id)).map(s=>s.name)),named=(i:number)=>{if(profiles.length===1)return name;let n=i+1;while(taken.has(`${name} ${n}`))n++;taken.add(`${name} ${n}`);return `${name} ${n}`;};
 const curves=profiles.map((profile,i)=>{const id=old[i],was=id?doc.sketches![id]:undefined;return {...(id?{id}:{}),profile:was?{...profile,id:was.profile.id}:profile,name:named(i),plane:source.plane};});
 const ids=(options.record??((_:string,commit:()=>unknown)=>commit()) as CommitWrapper)(invocation,()=>session.withKernel(kernel,()=>session.saveCurves(curves,old.slice(curves.length)))) as string[];
 return {ids,kernel,invocation,output:[t`Laid ${source.name} onto ${body.name}: ${ids.map(id=>session.state.document.sketches![id].name).join(', ')} (${kernelLabel(kernel)}).`,...(cut?[t('The part beside the body was left out.')]:[])].join('\n')};
}
