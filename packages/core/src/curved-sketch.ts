// SPDX-License-Identifier: BSD-3-Clause
/**
 * Sketches on a curved face (document version 95): raised from it or sunk into it, as lettering on a shaft is.
 *
 * The sketch lies on the plane that touches the face at a spot: `plane: {face, at}`. `at` is a point near the face in the
 * frame of the construction that made the face (its leaf, faceLeafPlacement), so the spot goes with the body, and when the
 * body changes the nearest point of the face is taken. 0, 0 is that point and `n` the outward normal there. On a cylinder
 * or cone Y runs along its axis; on any other face the directions follow the rule of flat faces (frameOnFace).
 *
 * Two ways onto the face:
 * - **rolled on** (cylinders and cones, which unroll without distortion): lengths and angles stay those of the sketch, the
 *   walls stand square to the face;
 * - **pushed straight on** (`projected`, and every other face): along the normal at the spot, as a stamp would.
 */
import {t} from './i18n.js';
import {faceLeafPlacement,frameOnFace} from './face-sketch.js';
import type {FaceFrame,FaceOnBody} from './face-sketch.js';
import type {CadDocument,Vec3} from './document.js';
import type {SketchFacePlane} from './features.js';

type V=readonly number[];
const dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],minus=(a:V,b:V):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a:V,b:V,s=1):Vec3=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]],times=(a:V,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const cross=(a:V,b:V):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],size=(a:V)=>Math.hypot(a[0],a[1],a[2]),unit=(a:V):Vec3=>times(a,1/(size(a)||1));

/** A curved face as the kernel lists it. */
export interface CurvedFace extends FaceOnBody {readonly surface:string;readonly radius?:number;readonly axis?:{readonly origin:V;readonly direction:V}}
/** Faces that a sketch can be rolled onto. */
export const canRollOn=(face:Pick<CurvedFace,'surface'|'axis'>):boolean=>(face.surface==='cylinder'||face.surface==='cone')&&!!face.axis;

/** The spot of a sketch in the frame its body is placed in. */
export function sketchSpot(doc:CadDocument,source:string,plane:SketchFacePlane):Vec3{
 const {m,d}=faceLeafPlacement(doc,source,plane.face),p=plane.at??[0,0,0];
 return [0,1,2].map(i=>m[3*i]*p[0]+m[3*i+1]*p[1]+m[3*i+2]*p[2]+d[i]) as Vec3;
}
/** The plane at a point of a face (in the frame its body is placed in). */
export function planeAtSpot(doc:CadDocument,source:string,face:string,spot:V):SketchFacePlane{
 const {m,d}=faceLeafPlacement(doc,source,face),p=minus(spot,d),det=m[0]*(m[4]*m[8]-m[5]*m[7])-m[1]*(m[3]*m[8]-m[5]*m[6])+m[2]*(m[3]*m[7]-m[4]*m[6]);
 const back=[m[4]*m[8]-m[5]*m[7],m[2]*m[7]-m[1]*m[8],m[1]*m[5]-m[2]*m[4],m[5]*m[6]-m[3]*m[8],m[0]*m[8]-m[2]*m[6],m[2]*m[3]-m[0]*m[5],m[3]*m[7]-m[4]*m[6],m[1]*m[6]-m[0]*m[7],m[0]*m[4]-m[1]*m[3]].map(v=>v/det);
 return {face,at:[0,1,2].map(i=>Math.round((back[3*i]*p[0]+back[3*i+1]*p[1]+back[3*i+2]*p[2])*1e6)/1e6+0) as Vec3};
}
/** The nearest point of a cylinder, cone or sphere and the normal there; undefined for other faces (the kernel knows). */
export function nearestOnFace(face:CurvedFace,near:V):FaceOnBody|undefined{
 if(face.surface==='sphere'&&face.radius){
  const out=times(unit(face.normal),face.radius),a=add(face.point,out,-1),b=add(face.point,out),center=face.axis&&size(minus(face.axis.origin,b))<size(minus(face.axis.origin,a))?b:a,side=center===b?-1:1,d=minus(near,center);
  if(size(d)<1e-9)return {point:face.point,normal:unit(face.normal)};
  return {point:add(center,unit(d),face.radius),normal:times(unit(d),side)};
 }
 if(!canRollOn(face))return undefined;
 const {origin}=face.axis!,axis=unit(face.axis!.direction),off=(p:V)=>{const q=minus(p,origin);return add(q,axis,-dot(q,axis));},from=off(face.point),to=off(near);
 let e=unit(from);if(size(to)>1e-9)e=unit(to);
 // The listed point and normal turned about the axis to where the spot is, then along the straight line of the face there.
 const h=dot(minus(face.point,origin),axis),r=size(from),rise=dot(face.normal,axis),out=dot(face.normal,unit(from)),point=add(add(origin,axis,h),e,r),normal=unit(add(times(axis,rise),e,out)),line=unit(add(times(axis,out),e,-rise));
 return {point:add(point,line,dot(minus(near,point),line)),normal};
}
/** The frame of a sketch at a point of a curved face, by the rule above. */
export function frameAtSpot(doc:CadDocument,source:string,face:CurvedFace&{readonly name:string},at:FaceOnBody):FaceFrame{
 const placement=faceLeafPlacement(doc,source,face.name),origin:Vec3=[at.point[0],at.point[1],at.point[2]];
 if(!canRollOn(face))return {...frameOnFace(placement,at),origin};
 const n=unit(at.normal),m=placement.m,axis=unit(face.axis!.direction),local=[0,1,2].map(i=>m[i]*axis[0]+m[3+i]*axis[1]+m[6+i]*axis[2]),lead=[2,0,1].reduce((best,i)=>Math.abs(local[i])>Math.abs(local[best])+1e-6?i:best);
 const v=unit(add(axis,n,-dot(axis,n))),up=local[lead]<0?times(v,-1):v;
 return {origin,u:unit(cross(up,n)),v:up,n};
}
export interface RolledFace {
 /** Where the point (x, y) of the sketch comes to lie, `h` above the face. */
 at(x:number,y:number,h:number):Vec3;
 /** The point of the sketch that comes to lie at a point on or above the face. */
 back(p:V):[number,number];
 /** How far the face goes round at height y of the sketch, measured in the sketch (mm). */
 round(y:number):number;
 /** 1 / radius at height y: positive where the face bends away from its normal. */
 bend(y:number):number;
 /** The sketch must stay on this side: heights at which the cone ends in its tip. */
 readonly tip?:number;
}
/** A cylinder or cone unrolled from the frame of a sketch on it. */
export function rollOn(face:CurvedFace,frame:FaceFrame):RolledFace{
 if(!canRollOn(face))throw new Error(t('Only a cylinder or cone can be unrolled.'));
 const {origin:p,u,v,n}=frame,{origin}=face.axis!,axis=unit(face.axis!.direction),q=minus(p,origin),foot=add(origin,axis,dot(q,axis)),radial=minus(p,foot),r=size(radial),e=unit(radial),side=dot(n,e)>0?1:-1,angle=(p2:V)=>{const w=minus(p2,origin);return Math.atan2(dot(w,u),dot(w,e));};
 if(Math.abs(dot(axis,n))<1e-9){
  // The cylinder: x runs round it.
  return {at:(x,y,h)=>{const a=x/r,l=r+side*h;return add(add(add(foot,v,y),e,l*Math.cos(a)),u,l*Math.sin(a));},back:w=>[angle(w)*r,dot(minus(w,foot),v)],round:()=>2*Math.PI*r,bend:()=>side/r};
 }
 // The cone: its unrolled tip lies on the Y axis, `q` away; lines through it stay straight. `down` runs from the tip along the axis.
 const sin=Math.abs(dot(n,axis)),cos=Math.sqrt(1-sin*sin),slant=r/sin,narrows=dot(v,e)<0?1:-1,tip=narrows*slant,down=times(unit(add(v,e,-dot(v,e))),-narrows),apex=add(p,v,tip);
 const flat=(x:number,y:number)=>{const dy=(tip-y)*narrows;return {l:Math.hypot(x,dy),a:Math.atan2(x,dy)/sin};};
 return {
  at:(x,y,h)=>{const {l,a}=flat(x,y),out=add(times(e,Math.cos(a)),u,Math.sin(a));return add(add(add(apex,down,l*cos),out,l*sin),add(times(out,cos),down,-sin),side*h);},
  back:w=>{const a=angle(w)*sin,d=minus(w,apex),along=dot(d,down),out=size(add(d,down,-along)),l=along*cos+out*sin;return [l*Math.sin(a),tip-narrows*l*Math.cos(a)];},
  round:y=>2*Math.PI*sin*Math.abs(tip-y),bend:y=>side*cos/(sin*Math.max(1e-9,Math.abs(tip-y))),tip,
 };
}
