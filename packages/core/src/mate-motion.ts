// SPDX-License-Identifier: BSD-3-Clause
import {applyMotion,composeMotion,IDENTITY_MOTION,rotationAbout,suppressedBodies} from './assembly.js';
import type {RigidMotion} from './assembly.js';
import type {CadDocument,Vec3} from './document.js';
import type {FaceFrame} from './face-sketch.js';
import {composeRigid,invertRigid,rigidOf} from './instances.js';
import {checkMotionMateLimits,isMotionMateKind,mateBodies,motionMateFrames,motionMateValue,solveMates} from './mates.js';
import type {MateBodyFaces} from './mates.js';
import {t} from './i18n.js';

export interface MateMotionPlan {
 range:[number,number];
 unit:'deg'|'mm';
 /** Connector-relative angle or displacement in the fitted pose. */
 value:number;
 pose(value:number):ReadonlyMap<string,RigidMotion>;
}

function transformFrame(frame:FaceFrame,motion:RigidMotion):FaceFrame{
 const direction=(v:Vec3)=>[
  motion[0]*v[0]+motion[1]*v[1]+motion[2]*v[2],
  motion[4]*v[0]+motion[5]*v[1]+motion[6]*v[2],
  motion[8]*v[0]+motion[9]*v[1]+motion[10]*v[2],
 ] as Vec3;
 return {origin:applyMotion(motion,frame.origin),u:direction(frame.u),v:direction(frame.v),n:direction(frame.n)};
}

/** Resolve and fit a connected set once, then move one rigid side of the selected mate.
 * Operations on the plan produce viewport transforms relative to the unchanged document. */
export function planMateMotion(doc:CadDocument,mateId:string,faces:readonly MateBodyFaces[]):MateMotionPlan{
 const all=doc.assembly?.mates??[],mate=all.find(m=>m.id===mateId);
 if(!mate||!isMotionMateKind(mate.kind))throw new Error(t('Choose a revolute or slider mate to preview.'));
 const kind=mate.kind,range=checkMotionMateLimits(kind,mate.min,mate.max),off=suppressedBodies(doc);
 if(off.has(mate.a.body)||off.has(mate.b.body))throw new Error(t('The mate connects a suppressed body.'));
 const others=all.filter(m=>m!==mate).map(m=>({mate:m,bodies:mateBodies(m)})).filter(link=>link.bodies.every(body=>!off.has(body)));
 const neighbours=new Map<string,Set<string>>();
 for(const {bodies} of others)for(const body of bodies){
  const adjacent=neighbours.get(body)??new Set<string>();
  for(const other of bodies)if(other!==body)adjacent.add(other);
  neighbours.set(body,adjacent);
 }
 const side=(first:string)=>{
  const seen=new Set<string>([first]),pending=[first];
  while(pending.length){
   const current=pending.pop()!;
   for(const next of neighbours.get(current)??[])if(!seen.has(next)){seen.add(next);pending.push(next);}
  }
  return seen;
 };
 const first=side(mate.a.body),second=side(mate.b.body);
 if(first.has(mate.b.body))throw new Error(t('This mate closes a loop. The two sides cannot be previewed independently.'));
 const grounded=new Set(doc.assembly?.grounded??[]);
 const fixed=(side:ReadonlySet<string>)=>[...side].some(id=>grounded.has(id)||doc.nodes[id]?.physics?.motion==='static');
 const fixedA=fixed(first),fixedB=fixed(second);
 if(fixedA&&fixedB)throw new Error(t('Both sides of this mate stay in place.'));
 const moving=fixedB?first:second,sign=fixedB?-1:1;
 const component=all.filter(m=>m===mate||mateBodies(m).every(body=>first.has(body)||second.has(body)));
 const fitted=new Map<string,RigidMotion>();
 for(const {id,transform} of solveMates(doc,component,faces).placements){
  const {rotation:r,translation:p}=composeRigid(rigidOf(transform),invertRigid(rigidOf(doc.nodes[id].transform)));
  fitted.set(id,[r[0],r[1],r[2],p[0],r[3],r[4],r[5],p[1],r[6],r[7],r[8],p[2]]);
 }
 const [a,b]=motionMateFrames(doc,mate,faces).map((frame,i)=>transformFrame(frame,fitted.get(i?mate.b.body:mate.a.body)??IDENTITY_MOTION));
 const clamp=(n:number)=>Math.max(range[0],Math.min(range[1],n));
 const value=clamp(motionMateValue(kind,range,a,b));
 return {
  range,unit:kind==='revolute'?'deg':'mm',value,
  pose(next){
   if(!Number.isFinite(next))throw new Error(t('Choose a finite mate preview value.'));
   const travel=(clamp(next)-value)*sign,[x,y,z]=a.n;
   const move=kind==='revolute'?rotationAbout(a.origin,a.n,travel*Math.PI/180):[1,0,0,x*travel,0,1,0,y*travel,0,0,1,z*travel];
   const motions=new Map(fitted);
   for(const id of moving)motions.set(id,composeMotion(move,motions.get(id)??IDENTITY_MOTION));
   return motions;
  },
 };
}
