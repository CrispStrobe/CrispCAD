// SPDX-License-Identifier: BSD-3-Clause
/**
 * Sketches with edges of other bodies (document version 97): which body a sketch follows, where that body lay, and whether the
 * lines are still those of its shape. A sketch follows the shape of the body, not its place, so that bodies can be moved apart.
 */
import {t} from './i18n.js';
import {modelInputs} from './document.js';
import type {CadDocument} from './document.js';
import {bodyFollowKey} from './exact-feature.js';
import {mapEdgeReferenceIds,mapFaceNameIds} from './exact-edge-references.js';
import {ownPlacement,placementAfter,placementAround,placementBack} from './face-sketch.js';
import type {Affine} from './face-sketch.js';
import {nodeSketchIds} from './loft-feature.js';
import {otherBodies} from './sketch-made.js';
import type {OtherBody} from './sketch-made.js';

/** Whether a body is made with a sketch, also by way of bodies that its own sketches follow. */
export function bodyUsesSketch(doc:Pick<CadDocument,'nodes'|'sketches'>,body:string,sketch:string):boolean{
 const seen=new Set<string>(),uses=(key:string):boolean=>{const profile=doc.sketches?.[key]?.profile;return key===sketch||!!profile&&(otherBodies(profile).some(m=>visit(m.body))||profile.kind==='space'&&!!profile.on&&uses(profile.on.sketch));},visit=(id:string):boolean=>{
  const node=doc.nodes[id];if(seen.has(id)||!node)return false;seen.add(id);
  return nodeSketchIds(node).some(uses)||modelInputs(node).some(visit);
 };
 return visit(body);
}
/** A body cannot be made from its own edges. */
export function checkFollowedBodies(doc:Pick<CadDocument,'nodes'|'sketches'>):void{
 for(const sketch of Object.values(doc.sketches??{}))for(const {body} of otherBodies(sketch.profile))if(bodyUsesSketch(doc,body,sketch.id))
  throw new Error(sketch.profile.kind==='space'?sketch.profile.meets?t`“${sketch.name}” cannot be where ${doc.nodes[body]?.name??body} meets another body: that body is made with this curve.`:sketch.profile.along?t`“${sketch.name}” cannot run along edges of ${doc.nodes[body]?.name??body}: that body is made with this curve.`:t`“${sketch.name}” cannot be laid onto ${doc.nodes[body]?.name??body}: that body is made with this curve.`:t`“${sketch.name}” cannot use edges of ${doc.nodes[body]?.name??body}: that body is made with this sketch.`);
}
/** The top-level bodies whose edges a sketch can use: not the one it lies on, and none that is made with it. */
export const bodiesToFollow=(doc:CadDocument,sketch?:string,own?:string):string[]=>doc.roots.filter(id=>{
 if(sketch&&bodyUsesSketch(doc,id,sketch))return false;if(!own)return true;
 const seen=new Set<string>(),holds=(key:string):boolean=>key===own||!seen.has(key)&&!!doc.nodes[key]&&(seen.add(key),modelInputs(doc.nodes[key]).some(holds));return !holds(id);
});
/** Where a body lies as a whole: turned and moved, not sized, since its size is part of its shape. */
const lies=(doc:CadDocument,body:string):Affine=>placementAfter(placementAround(doc,body),ownPlacement({...doc.nodes[body].transform,scale:[1,1,1]}));
/** Where a sketch lies: in the frame of the body its face is on, or of the feature that is made of it on a plane; else the model. */
export const sketchHome=(doc:CadDocument,on:{face:string}|{feature?:string}):Affine=>'face' in on?placementAround(doc,on.face):on.feature&&doc.nodes[on.feature]?placementAfter(placementAround(doc,on.feature),ownPlacement(doc.nodes[on.feature].transform)):placementAround(doc,'');
const tidy=(v:number)=>Math.round(v*1e10)/1e10+0;
/** A body as a sketch follows it from now on. */
export function followBody(doc:CadDocument,body:string,home:Affine):OtherBody{
 const {m,d}=placementAfter(placementBack(home),lies(doc,body));
 return {body,place:[0,1,2].flatMap(i=>[...m.slice(3*i,3*i+3),d[i]]).map(tidy),was:bodyFollowKey(doc,body)};
}
/** From a point as the kernel lists it for the body now to where it is for the sketch. */
export function seenFrom(doc:CadDocument,of:OtherBody):(p:readonly number[])=>[number,number,number]{
 // The kernel lists a body where it is placed, without what is above it.
 const back=placementBack(ownPlacement({...doc.nodes[of.body].transform,scale:[1,1,1]})),q=of.place,{m,d}=placementAfter({m:[0,1,2].flatMap(i=>q.slice(4*i,4*i+3)),d:[q[3],q[7],q[11]]},back);
 return p=>[0,1,2].map(i=>m[3*i]*p[0]+m[3*i+1]*p[1]+m[3*i+2]*p[2]+d[i]) as [number,number,number];
}
/** Copied sketches follow the copies of their bodies, where those were copied too; lines that were up to date stay so. */
export function copyFollowedBodies(from:CadDocument,to:CadDocument,ids:ReadonlyMap<string,string>,sketches:Iterable<string>):void{
 const current:{body:string;was:string}[]=[];
 for(const id of new Set(sketches)){
  const sketch=to.sketches?.[id],profile=sketch?.profile;if(!sketch||!profile)continue;
  if(typeof sketch.plane==='object'&&'face' in sketch.plane&&sketch.plane.frame){
   const oldBody=sketch.plane.frame.body,nextBody=ids.get(oldBody);
   if(nextBody){
    const wasCurrent=!!from.nodes[oldBody]&&sketch.plane.frame.was===bodyFollowKey(from,oldBody);
    const nextFrame={...sketch.plane.frame,body:nextBody};
    sketch.plane={...sketch.plane,face:mapFaceNameIds(sketch.plane.face,key=>ids.get(key)),frame:nextFrame};
    if(wasCurrent)current.push(nextFrame);
   }
  }
  for(const maker of otherBodies(profile)){
   const body=ids.get(maker.body);if(!body)continue;if(from.nodes[maker.body]&&maker.was===bodyFollowKey(from,maker.body))current.push(maker);
   maker.body=body;if(maker.edges)maker.edges=maker.edges.map(edge=>edge&&mapEdgeReferenceIds({references:[edge]},key=>ids.get(key)).references[0]);
  }
 }
 // The key of a body tells whether its own sketches are up to date: those further down first.
 for(let n=0,changed=true;changed&&n<=current.length;n++){changed=false;for(const maker of current){const was=bodyFollowKey(to,maker.body);if(was!==maker.was){maker.was=was;changed=true;}}}
}
