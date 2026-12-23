// SPDX-License-Identifier: BSD-3-Clause
// The `loft` body on the exact kernel (core: loft-feature.ts): its sketches as true profiles on their own planes, joined by
// the kernel's own skin. No second kernel builds it: the kernel holds the result against its surfaces, and here its two end
// faces are held against the sketches they came from.
import {describeFaceName,evaluateLoft,faceSketchFrame,flatFaceOf,loftBodyPlace,t} from '@brickwright/cad-core';
import type {CadDocument,FaceFrame,PlanarSketch,SolidNode,Vec3} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactProfile,ExactSolid,LoftEnd} from '@crispcad/exact-kernel';
import {nameSkin} from './face-names.js';
import type {OutlineSource} from './face-names.js';

type P=readonly [number,number,number];
const dot=(a:P,b:P)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],minus=(a:P,b:P):P=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
/** The kernel's refusals in terms of the sketches. */
function explained(error:unknown,sections:readonly string[],guides:readonly string[]):unknown{
 if(!(error instanceof ExactKernelError))return error;
 const {code,message}=error,say=(text:string)=>new ExactKernelError(code,text,{cause:error});
 const miss=/^Rail (\d+) does not touch the outline of section (\d+): it passes ([\d.e+-]+) mm/.exec(message);
 if(miss)return say(t`“${guides[Number(miss[1])-1]}” passes ${Number(miss[3]).toPrecision(2)} mm from the outline of “${sections[Number(miss[2])-1]}”. A guide curve must touch every outline.`);
 if(/runs through itself/.test(message))return say(t('The loft would run through itself. Put the sketches in order from one end to the other, hold the direction less strongly, or move them further apart.'));
 if(/same centre/.test(message))return say(t('Two neighbouring sketches have the same centre. Move one of them, or give it an offset.'));
 if(/more than three rails/.test(message))return say(t('Sketches with holes take up to three guide curves.'));
 return error;
}
/** Where a face of a body lies for the loft, as the kernel finds it now. */
function faceFrames(k:ExactKernel,doc:CadDocument,loft:string,body:(id:string)=>ExactSolid){
 return (on:string,name:string):FaceFrame=>{
  const pieces=k.topology(body(on)).faces.filter(face=>face.name===name),frame=faceSketchFrame(doc,on,name,flatFaceOf(pieces,()=>describeFaceName(doc,name))),{m,d}=loftBodyPlace(doc,loft,on);
  const turn=(v:Vec3):Vec3=>[0,1,2].map(i=>m[3*i]*v[0]+m[3*i+1]*v[1]+m[3*i+2]*v[2]) as Vec3,unit=(v:Vec3):Vec3=>{const l=Math.hypot(...v);return v.map(x=>x/l) as Vec3;};
  return {origin:turn(frame.origin).map((v,i)=>v+d[i]) as Vec3,u:unit(turn(frame.u)),v:unit(turn(frame.v)),n:unit(turn(frame.n))};
 };
}
export function lowerLoft(k:ExactKernel,doc:CadDocument,node:Extract<SolidNode,{kind:'loft'}>,profileOf:(sketch:PlanarSketch)=>ExactProfile,named:((sketch:PlanarSketch)=>OutlineSource)|undefined,body:(id:string)=>ExactSolid):ExactSolid{
 const evaluated=evaluateLoft(node,doc,faceFrames(k,doc,node.id,body)),{guides,start,end,straight}=evaluated,sections=evaluated.sections.map(s=>({sketch:s.sketch,frame:s.frame!})),profiles=sections.map(({sketch})=>profileOf(sketch));
 const hold=(magnitude:number|undefined):LoftEnd|undefined=>magnitude===undefined?undefined:{direction:'normal',magnitude},first=hold(start),last=hold(end);
 let solid:ExactSolid;
 try{
  solid=k.loft(sections.map(({frame},i)=>({profile:profiles[i],at:frame.origin,normal:frame.n,xAxis:frame.u})),{pairing:'closest',...(straight?{ruled:true}:{}),...(guides.length?{rails:guides.map(g=>g.path)}:{}),...(first?{startTangent:first}:{}),...(last?{endTangent:last}:{})});
 }catch(error){throw explained(error,sections.map(s=>s.sketch.name),guides.map(g=>g.sketch.name));}
 const faces=k.topology(solid).faces;
 for(const i of [0,sections.length-1]){
  const {frame:{origin,n},sketch}=sections[i],area=k.profile.area(profiles[i]),reach=Math.sqrt(area);
  const cap=faces.filter(face=>face.surface==='plane'&&Math.abs(dot(face.normal,n))>1-1e-9&&Math.abs(dot(minus(face.point,origin),n))<1e-6*Math.max(1,reach));
  if(Math.abs(cap.reduce((sum,face)=>sum+face.area,0)-area)>1e-5*area)throw new ExactKernelError('kernel-failure',t`The loft does not end in the outline of “${sketch.name}”. It was not used.`);
 }
 return named?nameSkin(k,solid,sections.map(({sketch,frame})=>({frame,source:named(sketch)}))):solid;
}
