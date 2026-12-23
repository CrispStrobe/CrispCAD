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
/** The curve as it lies on the body now. With `on.place` the body counts where it lay when the curve was made. */
export async function readLaidCurve(doc:CadDocument,host:ExactCommandHost,on:LayRequest|LaidCurve,id:string,signal?:AbortSignal):Promise<{profile:SpaceProfile;kernel:ExactKernelReport;cut:boolean}>{
 const sketch=doc.sketches?.[on.sketch];if(!sketch)throw new Error(t`Sketch not found: ${on.sketch}`);
 if(sketch.profile.kind==='space')throw new Error(t('Only a line of a flat sketch can be laid onto a body.'));
 const body=doc.nodes[on.body];if(!body)throw new Error(t`Unknown object id: ${on.body}`);
 const of='place' in on?on:followBody(doc,on.body,sketchHome(doc,{})),see=seenFrom(doc,of),o=see([0,0,0]),ways=([[1,0,0],[0,1,0],[0,0,1]] as Vec3[]).map(e=>see(e).map((v,i)=>v-o[i]) as Vec3);
 const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],back=(p:Vec3):Vec3=>{const d=p.map((v,i)=>v-o[i]);return ways.map(w=>dot(w,d)) as Vec3;},turn=(d:Vec3):Vec3=>ways.map(w=>dot(w,d)) as Vec3;
 const {path}=sketchPath(doc,sketch),frame=sketchPlaneFrame(doc,sketch.plane),down=turn(frame.n.map(v=>on.flip?v:-v) as Vec3);
 const result=await host.run({operation:'lay-curve',document:bodyAlone(doc,on.body),bodies:[on.body],curve:{path:{start:back(path.start),segments:path.segments.map(s=>s.kind==='arc'?{kind:'arc',via:back(s.via),to:back(s.to)}:{kind:'line',to:back(s.to)})},down}},signal);
 if(result.operation!=='lay-curve')throw new Error(t('The exact kernel returned an unexpected result.'));
 const tidy=(v:number)=>Math.round(v*1e7)/1e7+0,local=(p:readonly number[]):Vec3=>{const d=see(p).map((v,i)=>v-frame.origin[i]);return [dot(d,frame.u),dot(d,frame.v),dot(d,frame.n)].map(tidy) as Vec3;};
 return {kernel:result.kernel,cut:result.cut,profile:{kind:'space',id,points:result.points.map(p=>({...p,at:local(p.at as Vec3)})),...(result.closed?{closed:true as const}:{}),
  on:{sketch:on.sketch,body:on.body,place:of.place,was:bodyFollowKey(doc,on.body),line:laidLineKey(doc,on),...(on.flip?{flip:true as const}:{})}}};
}
/** Lays a sketch's line onto a body as a curve of its own, or lays the curve `id` anew. One Undo step. */
export async function layCurveWithKernel(session:CadSession,host:ExactCommandHost|undefined,given:LayRequest,options:{id?:string;name?:string;signal?:AbortSignal;record?:CommitWrapper}={}):Promise<{id:string;output:string;kernel:ExactKernelReport;invocation:string}>{
 if(!host)throw new Error(t('The exact kernel is not available in this host.'));
 const doc=session.state.document,revision=session.state.revision,before=options.id?doc.sketches?.[options.id]:undefined;if(options.id&&before?.profile.kind!=='space')throw new Error(t('Select a curve through space'));
 const {profile,kernel,cut}=await readLaidCurve(doc,host,given,before?.profile.id??newId(),options.signal),source=doc.sketches![given.sketch],body=doc.nodes[given.body];
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 const name=options.name??before?.name??t`${source.name} on ${body.name}`,quote=(s:string)=>'"'+s.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
 const invocation=['draw-curve','lay',quote(given.sketch),'on',quote(given.body),...(given.flip?['--below']:[]),...(options.id?['--replace',quote(options.id)]:[]),'--name',quote(name)].join(' ');
 const id=(options.record??((_:string,commit:()=>unknown)=>commit()) as CommitWrapper)(invocation,()=>session.withKernel(kernel,()=>{if(options.id){session.updateSketch(options.id,{profile,name,plane:source.plane});return options.id;}return session.addSketch(profile,{name,plane:source.plane});})) as string;
 return {id,kernel,invocation,output:[t`Laid ${source.name} onto ${body.name}: ${session.state.document.sketches![id].name} (${kernelLabel(kernel)}).`,...(cut?[t('The part beside the body was left out.')]:[])].join('\n')};
}
