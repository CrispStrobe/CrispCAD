// SPDX-License-Identifier: BSD-3-Clause
// CAD Script `thread(...)` and `coil(...)` (document version 90, docs/CODE-MODE.md#threads-and-coils): screw threads and
// springs as true helical surfaces. Both kernels build from the numbers here: the mesh kernel samples them
// (packages/geometry/src/helix.ts), the exact kernel makes helicoids (packages/exact/src/helix.ts).
//
// A thread runs about Z. Without `left` it is right-handed: turning anticlockwise, seen from +Z, it climbs. The middle of its
// crest is at angle 0 where z = 0, so an external and an internal thread of the same size at the same place mesh.
import {t} from './i18n.js';

export interface ThreadDefinition {
 /** Crest and root radius, and the widths of crest and root along the axis; straight flanks join them. */
 crestRadius:number;rootRadius:number;crest:number;root:number;
 pitch:number;from:number;to:number;left:boolean;
 /** Steps of a full turn, for the mesh. */
 segments:number;
}
export interface CoilDefinition {
 /** From the axis to the origin of the profile, at the start and at the end; it changes evenly. */
 radius:number;endRadius:number;pitch:number;turns:number;left:boolean;segments:number;
}
/** Which ends have a lead-in: the start (z = 0), the end, both or none. */
export type ThreadEnds='both'|'start'|'end'|'none';
export interface ThreadRequest {diameter:number;pitch:number;length:number;internal?:boolean;left?:boolean;/** Gap to the ideal thread, square to its faces. */clearance?:number;ends?:ThreadEnds;/** Included flank angle in degrees (default 60° ISO metric; 90° gives 45° printable overhangs). */angle?:number;segments?:number}
export const DEFAULT_HELIX_STEPS=72,MAX_HELIX_TURNS=250,DEFAULT_THREAD_ANGLE=60,MIN_THREAD_ANGLE=25,MAX_THREAD_ANGLE=120;
/** ISO 68-1: depth of the external thread to its root (h3) and of the internal one (H1), in pitches. */
const EXTERNAL_DEPTH=.61343,INTERNAL_DEPTH=5*Math.sqrt(3)/16;
const TAN30=Math.tan(Math.PI/6),COS30=Math.cos(Math.PI/6);

/** The body of a V-thread (default 60° ISO metric; e.g. 90° for 45° FDM-printable flanks): a rod with the external thread, or the solid that cuts the internal one. */
export function threadProfile({diameter,pitch,internal=false,clearance=0,angle=DEFAULT_THREAD_ANGLE}:Pick<ThreadRequest,'diameter'|'pitch'|'internal'|'clearance'|'angle'>):Pick<ThreadDefinition,'crestRadius'|'rootRadius'|'crest'|'root'>{
 if(!(Number.isFinite(angle)&&angle>=MIN_THREAD_ANGLE&&angle<=MAX_THREAD_ANGLE))throw new Error(t`Thread angle must be between ${MIN_THREAD_ANGLE} and ${MAX_THREAD_ANGLE} degrees.`);
 const iso=angle===DEFAULT_THREAD_ANGLE,halfRad=(angle/2)*Math.PI/180,tanHalf=iso?TAN30:Math.tan(halfRad),cosHalf=iso?COS30:Math.cos(halfRad);
 const H=pitch/(2*tanHalf),depth=iso?pitch*(internal?INTERNAL_DEPTH:EXTERNAL_DEPTH):H*(internal?5/8:17/24),minDepth=iso?pitch/4:Math.min(pitch/4,H*.35);
 const R=diameter/2,out=internal?clearance:-clearance,least=pitch/40;
 // Half the width of the ridge at radius r, its faces moved out by the clearance; and back.
 const half=(r:number)=>pitch/16+(R-r)*tanHalf+out/cosHalf,at=(width:number)=>R-(width-pitch/16-out/cosHalf)/tanHalf;
 let crestRadius=R+out,rootRadius=R-depth+out;
 if(half(crestRadius)<least)crestRadius=at(least);
 if(pitch/2-half(rootRadius)<least)rootRadius=at(pitch/2-least);
 if(!(crestRadius-rootRadius>=minDepth))throw new Error(t('The clearance leaves too little of this thread. Use less clearance or a coarser pitch.'));
 if(!(rootRadius>=diameter/10))throw new Error(t('The pitch is too coarse for this diameter.'));
 return {crestRadius,rootRadius,crest:2*half(crestRadius),root:pitch-2*half(rootRadius)};
}
/** What stands on the axis for a thread: the helical body, and cones that widen (internal) or bevel (external) its ends. */
export interface ThreadParts {thread:ThreadDefinition;/** Rings to take off an external thread, as (radius, z) outlines. */rings:[number,number][][];/** Cones to add to an internal one. */cones:{z:number;height:number;bottom:number;top:number}[]}
export function threadParts(request:ThreadRequest):ThreadParts{
 const {pitch,length,internal=false,left=false,ends='both',segments=DEFAULT_HELIX_STEPS}=request,profile=threadProfile(request);
 if(length/pitch>MAX_HELIX_TURNS)throw new Error(t`A thread can have at most ${MAX_HELIX_TURNS} turns.`);
 const {crestRadius,rootRadius}=profile,top=ends==='both'||ends==='end',bottom=ends==='both'||ends==='start',spare=pitch/10,deep=crestRadius-rootRadius+spare,count=Number(top)+Number(bottom);
 if(count&&length<count*deep+spare)throw new Error(t`A thread with bevelled ends must be at least ${Math.ceil((count*deep+spare)*100)/100} mm long.`);
 const parts:ThreadParts={thread:{...profile,pitch,from:0,to:length,left,segments},rings:[],cones:[]};
 for(const [on,z,out] of [[bottom,0,-1],[top,length,1]] as const){
  if(!on)continue;
  if(internal){
   // The cone runs out past the face, so that the cut goes cleanly through it, and holds the end of the helical body.
   parts.thread[out<0?'from':'to']=z+out*spare/2;
   const wide=crestRadius+spare/2+spare,narrow=rootRadius-spare/2,height=wide-narrow,middle=z+out*(spare-height/2);
   parts.cones.push({z:middle,height,bottom:out<0?wide:narrow,top:out<0?narrow:wide});
  }else{
   const inner=rootRadius-spare/2,outer=crestRadius+spare,ring:[number,number][]=[[inner-spare,z+out*spare],[outer,z-out*(outer-inner)],[outer,z+out*spare]];
   parts.rings.push(out>0?ring:ring.reverse());
  }
 }
 return parts;
}
/** Volume of the helical body between its flat ends. */
export function threadVolume({crestRadius:R,rootRadius:r,crest,root,pitch,from,to}:ThreadDefinition):number{
 return Math.PI*(crest*R*R+root*r*r+(pitch-crest-root)*(R*R+R*r+r*r)/3)*(to-from)/pitch;
}

/** How far the profile is drawn out along the axis at each radius, so that the wire keeps its size measured square to itself. */
export const coilStretch=({pitch,turns}:Pick<CoilDefinition,'pitch'|'turns'>,radius:number):number=>turns?Math.hypot(1,pitch/(2*Math.PI*radius)):1;
export const coilRadius=(coil:CoilDefinition,part:number):number=>coil.radius+(coil.endRadius-coil.radius)*part;
/** Refuse a coil whose turns would touch, or that reaches the axis. `min` and `max` bound the profile (x outwards, y up). */
export function checkCoil(coil:CoilDefinition,min:readonly number[],max:readonly number[]):void{
 const least=Math.min(coil.radius,coil.endRadius);
 if(!(least+min[0]>1e-6*Math.max(1,least)))throw new Error(t('The coil reaches its axis. Use a larger radius or a thinner profile.'));
 if(coil.turns<1-1e-9)return;
 const high=(max[1]-min[1])*coilStretch(coil,least),wide=max[0]-min[0],aside=Math.abs(coil.endRadius-coil.radius)/coil.turns;
 if(!(coil.pitch>high*(1+1e-6)||aside>wide*(1+1e-6)))throw new Error(t`The turns of the coil would touch. Its pitch must be more than ${Math.ceil(high*100+1e-6)/100} mm.`);
}
