// SPDX-License-Identifier: BSD-3-Clause
/**
 * Sketches on a flat face (document version 62).
 *
 * A sketch may lie on a flat face of a body instead of the XY, XZ or YZ plane: `plane: {face: <stable face name>}`
 * (the names of document versions 59 and 60, exact-edge-references.ts). The exact feature `extrude` adds the sketch
 * outward from the face by `size`; `cut` takes it out of the body to the depth `size`, or `through: true` all the way.
 *
 * **The frame of a face** (faceSketchFrame) is fixed by a rule that only depends on the face's plane and on the frame of
 * the construction that made the face (its leaf: the box, extrusion, script, … or the feature that made it), so that it
 * does not jump when the body grows, is turned or rounded:
 * - `n` is the outward normal of the face.
 * - The directions are chosen in the leaf's own frame (before the leaf and the bodies around it are placed): on a face that
 *   looks up or down (within 40° of the leaf's Z), `u` is the leaf's X laid onto the face and `v` = n × u; on any other
 *   face `v` is the leaf's Z laid onto the face (up) and `u` = v × n. Then they are placed with the leaf.
 * - The origin is the leaf's own origin (its 0, 0, 0, placed), dropped straight onto the plane of the face.
 * So on the top of a centred box the sketch's 0, 0 is the middle of the top, X runs along the box's X and Y along its Y;
 * on its front (looking at -Y) X runs along X and Y up. When the box grows the sketch stays in the middle of the top.
 *
 * A face that is gone, or no longer flat, is an error that names it and asks to choose another face; no other face is
 * taken instead.
 */
import {t} from './i18n.js';
import {rotationMatrix} from './fasteners.js';
import {moveMatrix} from './pattern-path.js';
import {describeFaceName,isExactFaceName,splitExactFaceName} from './exact-edge-references.js';
import {isOpenProfile,evaluatePattern,evaluateMirror,featureValue} from './features.js';
import type {FeatureScalar,PlanarSketch,SketchFaceFrame,SketchFacePlane} from './features.js';
import type {ExactFaceChoice} from './exact-feature.js';
import {constructionInputs} from './document.js';
import type {CadDocument,SolidNode,Transform,Vec3} from './document.js';

/** The first document version with sketches on faces and the exact features `extrude` and `cut`. */
export const FACE_SKETCH_DOCUMENT_VERSION=62;
export const FACE_SKETCH_OPERATIONS=['extrude','cut','mark'] as const;
export type FaceSketchOperation=typeof FACE_SKETCH_OPERATIONS[number];
export const isFaceSketchOperation=(value:unknown):value is FaceSketchOperation=>value==='extrude'||value==='cut'||value==='mark';
/** Only the exact features `extrude` and `cut` hold these. */
export interface FaceSketchSettings {
 /** The sketch (on a face of the source) that is extruded or cut. */
 sketchId?:string;
 /** Cut only: through the whole body; `size` is then kept but not used. */
 through?:true;
 /** Sketch on a cylinder or cone (version 95): pushed straight on instead of rolled on. */
 projected?:true;
 /** Extrude or cut up to a target flat face (document version 114); `size` is the signed offset (mm) from that face. */
 upTo?:ExactFaceChoice;
}
export const FACE_SKETCH_SETTING_KEYS=['sketchId','through','projected','upTo'] as const;
/** The face a sketch lies on: X along `u`, Y along `v`, the outward normal `n`, 0, 0 at `origin`. */
export interface FaceFrame {readonly origin:Vec3;readonly u:Vec3;readonly v:Vec3;readonly n:Vec3}
/** One face of a body as the exact kernel lists it: a point on it and its outward normal, in the frame its body is placed in. */
export interface FaceOnBody {readonly point:readonly number[];readonly normal:readonly number[]}

/** Whether settings hold what only document version 62 can. */
export const needsFaceSketchVersion=(feature:object&{operation?:unknown}):boolean=>isFaceSketchOperation(feature.operation)||FACE_SKETCH_SETTING_KEYS.some(key=>(feature as Record<string,unknown>)[key]!==undefined);
/** Whether settings use up-to-face end condition (document version 114). */
export const needsUpToFaceVersion=(feature:object):boolean=>(feature as {upTo?:unknown}).upTo!==undefined;
/** Whether a document holds a sketch on a face or a feature of version 62. */
export const documentUsesFaceSketches=(doc:Pick<CadDocument,'sketches'|'nodes'>):boolean=>
 Object.values(doc.sketches??{}).some(sketch=>typeof sketch.plane==='object')||Object.values(doc.nodes).some(node=>node.kind==='exact-feature'&&needsFaceSketchVersion(node));

const finiteVec3=(v:unknown,max=1e6):v is Vec3=>Array.isArray(v)&&v.length===3&&v.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=max);
const unitish=(v:unknown):v is Vec3=>finiteVec3(v,2)&&Math.hypot(v[0],v[1],v[2])>1e-6;
/** Validated cached flat face frame on a SketchFacePlane (document version 113). */
export function validFaceFrame(v:unknown):v is SketchFaceFrame{
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const {body,origin,u,v:vy,n,was,...rest}=v as Partial<SketchFaceFrame>;
 return typeof body==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(body)&&typeof was==='string'&&was.length>0&&was.length<=200&&finiteVec3(origin)&&unitish(u)&&unitish(vy)&&unitish(n)&&!Object.keys(rest).length;
}
/** A face plane as given: one stable face name, optional curved spot, or optional resolved flat face frame. */
export function checkFacePlane(plane:unknown):SketchFacePlane{
 if(!plane||typeof plane!=='object'||Array.isArray(plane)||!validFacePlane(plane))
  throw new Error(t('A sketch lies on XY, XZ, YZ or on a face given by its name.'));
 return {face:plane.face,...(plane.at?{at:[...plane.at]}:{}),...(plane.frame?{frame:{body:plane.frame.body,origin:[...plane.frame.origin] as Vec3,u:[...plane.frame.u] as Vec3,v:[...plane.frame.v] as Vec3,n:[...plane.frame.n] as Vec3,was:plane.frame.was}}:{})};
}
export function validFacePlane(plane:object):plane is SketchFacePlane{
 const {face,at,frame,...rest}=plane as Partial<SketchFacePlane>;
 if(!isExactFaceName(face)||Object.keys(rest).length)return false;
 const atOk=at===undefined?!('at' in plane):finiteVec3(at);
 const frameOk=frame===undefined?!('frame' in plane):at===undefined&&validFaceFrame(frame);
 return atOk&&frameOk;
}
/** Whether a document holds what only version 95 can: a sketch on a curved face. */
export const documentUsesCurvedSketches=(doc:Pick<CadDocument,'sketches'|'nodes'>):boolean=>
 Object.values(doc.sketches??{}).some(sketch=>typeof sketch.plane==='object'&&'at' in sketch.plane)||Object.values(doc.nodes).some(node=>node.kind==='exact-feature'&&node.projected!==undefined);
/** Whether a document holds what only version 113 can: a flat face sketch with a resolved frame for paths/pipes/patterns. */
export const documentUsesFacePathFrames=(doc:Pick<CadDocument,'sketches'>):boolean=>
 Object.values(doc.sketches??{}).some(sketch=>typeof sketch.plane==='object'&&'face' in sketch.plane&&sketch.plane.frame!==undefined);

/** Validated settings of `extrude` and `cut`, with the size resolved. */
export function evaluateFaceSketchFeature(node:{operation:FaceSketchOperation;size:FeatureScalar;sketchId?:unknown;through?:unknown;projected?:unknown;upTo?:unknown},doc:Pick<CadDocument,'parametric'>,checkFace?:(value:unknown)=>ExactFaceChoice):{operation:FaceSketchOperation;size:number;sketchId:string;through?:true;projected?:true;upTo?:ExactFaceChoice}{
 if(typeof node.sketchId!=='string'||!node.sketchId)throw new Error(t('Choose the sketch on a face to extrude or cut.'));
 if(node.through!==undefined&&(node.through!==true||node.operation!=='cut'))throw new Error(t('Only a cut can go through the whole body.'));
 if(node.projected!==undefined&&node.projected!==true)throw new Error(t('Say whether the sketch is pushed straight onto the face with true, or leave it out.'));
 // A mark only splits the face along the sketch (version 109).
 if(node.operation==='mark'){
  if(node.projected!==undefined)throw new Error(t('Only a sketch on a flat face splits it.'));
  if(node.upTo!==undefined)throw new Error(t('A split face has no end face.'));
  return {operation:node.operation,size:0,sketchId:node.sketchId};
 }
 const size=featureValue(node.size,doc);
 if(node.upTo!==undefined){
  if(node.through)throw new Error(t('Choose either through or up to a face, not both.'));
  if(node.projected)throw new Error(t('Up to face is only supported for sketches on a flat face.'));
  const upTo=checkFace?checkFace(node.upTo):node.upTo as ExactFaceChoice;
  if(!(Math.abs(size)<=1e4))throw new Error(t('Up-to-face offset must be between -10000 and 10000 mm.'));
  return {operation:node.operation,size,sketchId:node.sketchId,upTo};
 }
 if(!(size>=.01&&size<=1e5))throw new Error(node.operation==='cut'?t('Cut to a depth between 0.01 and 100000 mm, or through.'):t('Extrude by 0.01 to 100000 mm.'));
 return {operation:node.operation,size,sketchId:node.sketchId,...(node.through?{through:true as const}:{}),...(node.projected?{projected:true as const}:{})};
}
/** Checks the document makes: the sketch exists, lies on a face and is closed. */
export function checkFaceSketchFeature(doc:Pick<CadDocument,'sketches'>,sketchId:string,name:string):PlanarSketch{
 const sketch=doc.sketches?.[sketchId];
 if(!sketch)throw new Error(t`${name}: its sketch no longer exists.`);
 if(typeof sketch.plane!=='object')throw new Error(t`${name}: its sketch does not lie on a face. Extrude a sketch on XY, XZ or YZ as a body of its own.`);
 if(isOpenProfile(sketch.profile))throw new Error(t('Close the sketch path before creating a solid.'));
 return sketch;
}

/** 3 × 3 matrix (rows) and a move: p → m p + d. */
export interface Affine {readonly m:readonly number[];readonly d:Vec3}
const IDENTITY:Affine={m:[1,0,0,0,1,0,0,0,1],d:[0,0,0]};
const apply=(m:readonly number[],v:readonly number[]):Vec3=>[m[0]*v[0]+m[1]*v[1]+m[2]*v[2],m[3]*v[0]+m[4]*v[1]+m[5]*v[2],m[6]*v[0]+m[7]*v[1]+m[8]*v[2]];
const times=(a:readonly number[],b:readonly number[])=>{const o=new Array(9).fill(0);for(let i=0;i<3;i++)for(let j=0;j<3;j++)for(let k=0;k<3;k++)o[3*i+j]+=a[3*i+k]*b[3*k+j];return o;};
/** a after b: first b, then a. */
const then=(a:Affine,b:Affine):Affine=>({m:times(a.m,b.m),d:apply(a.m,b.d).map((v,i)=>v+a.d[i]) as Vec3});
const own=(transform:Transform):Affine=>{const r=rotationMatrix(transform.rotation),[x,y,z]=transform.scale;return {m:[r[0]*x,r[1]*y,r[2]*z,r[3]*x,r[4]*y,r[5]*z,r[6]*x,r[7]*y,r[8]*z],d:[...transform.position] as Vec3};};
export {own as ownPlacement,then as placementAfter};
/** The other way round. */
export function placementBack({m,d}:Affine):Affine{
 const [a,b,c,e,f,g,h,i,j]=m,det=a*(f*j-g*i)-b*(e*j-g*h)+c*(e*i-f*h),back=[f*j-g*i,c*i-b*j,b*g-c*f,g*h-e*j,a*j-c*h,c*e-a*g,e*i-f*h,b*h-a*i,a*f-b*e].map(v=>v/det);
 return {m:back,d:apply(back,d).map(v=>-v) as Vec3};
}
/** Where the frame that body `id` is placed in lies in the model: every transform above it. */
export function placementAround(doc:CadDocument,id:string):Affine{
 let place=IDENTITY;
 for(let child=id,guard=0;!doc.roots.includes(child)&&guard<64;guard++){
  const parent=Object.values(doc.nodes).find(node=>constructionInputs(node).includes(child));if(!parent)break;
  place=then(own(parent.transform),place);child=parent.id;
 }
 return place;
}
/** Turn about `axis` (0 X, 1 Y, 2 Z) through `center` by `degrees`. */
function turn(axis:number,degrees:number,center:Vec3):Affine{
 const rotation=[0,0,0] as Vec3;rotation[axis]=degrees;
 const m=rotationMatrix(rotation),moved=apply(m,center);
 return {m,d:center.map((v,i)=>v-moved[i]) as Vec3};
}

/**
 * Where the leaf that made face `name` lies in the frame body `source` is placed in (that is, the frame of a feature on
 * it): its own frame, placed with every transform, mirror and pattern copy on the way down. Throws when the face is
 * not one of `source`.
 */
export function faceLeafPlacement(doc:CadDocument,source:string,name:string):Affine{
 const {copies,node:leaf}=splitExactFaceName(name);
 const fail=():never=>{throw new Error(t`The face ${describeFaceName(doc,name)} is not a face of ${doc.nodes[source]?.name??source}. Choose another face.`);};
 const walk=(id:string,above:Affine,copy:number,local?:Transform,depth=0):Affine|undefined=>{
  const node=doc.nodes[id] as SolidNode|undefined;if(!node||depth>64)return undefined;
  const here=then(above,own(local??node.transform));
  if(id===leaf&&copy===copies.length)return here;
  switch(node.kind){
   case 'boolean':for(const input of node.inputs){const found=walk(input,here,copy,undefined,depth+1);if(found)return found;}return undefined;
   case 'split':case 'rib':case 'exact-feature':return walk(node.source,here,copy,undefined,depth+1);
   case 'mirror':{
    const {axis,offset}=evaluateMirror(node,doc),m=[1,0,0,0,1,0,0,0,1];m[4*axis]=-1;const d=[0,0,0] as Vec3;d[axis]=2*offset;
    return walk(node.source,then(here,{m,d}),copy,undefined,depth+1);
   }
   case 'pattern':{
    const next=copies[copy];if(!next||next.pattern!==id)return undefined;
    const pattern=evaluatePattern(node,doc),i=next.copy;
    let step:Affine;
    if(pattern.mode==='linear'||pattern.mode==='points'){
     const instance=pattern.copies.find(copy=>copy.index===i);if(!instance)return undefined;
     step={m:IDENTITY.m,d:instance.offset};
    }else{
     if(!(i>=0&&i<pattern.count))return undefined;
     if(pattern.mode==='path')step=i?moveMatrix(pattern.moves[i-1]):IDENTITY;
     else{const sweep=pattern.sweep,angle=i*sweep/(Math.abs(sweep)===360?pattern.count:pattern.count-1);step=turn(pattern.axis,angle,pattern.center);}
    }
    return walk(node.source,then(here,step),copy+1,undefined,depth+1);
   }
   case 'instance':{const base=doc.nodes[node.source];return base?walk(node.source,here,copy,{position:[0,0,0],rotation:[0,0,0],scale:[...base.transform.scale] as Vec3},depth+1):undefined;}
   default:return undefined;
  }
 };
 return walk(source,IDENTITY,0)??fail();
}

const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:readonly number[],b:readonly number[]):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(a:readonly number[]):Vec3=>{const l=Math.hypot(a[0],a[1],a[2]);if(!(l>1e-12))throw new Error(t('The face has no direction.'));return [a[0]/l,a[1]/l,a[2]/l];};
const along=(a:readonly number[],n:readonly number[]):Vec3=>{const s=dot(a,n);return [a[0]-s*n[0],a[1]-s*n[1],a[2]-s*n[2]];};
/** Rounding noise off directions: 0 and ±1 where the kernel computed them to rounding. */
const tidy=(v:readonly number[]):Vec3=>v.map(c=>Math.abs(c)<1e-12?0:Math.abs(Math.abs(c)-1)<1e-12?Math.sign(c):c) as Vec3;
/** Within 40° of up or down: the face is treated as a top or bottom (cos 40°). */
export const FACE_UP_COSINE=Math.cos(40*Math.PI/180);

/** The frame of a flat face by the rule above, from the leaf's placement and the face's point and outward normal. */
export function frameOnFace(placement:Affine,face:FaceOnBody):FaceFrame{
 const n=tidy(unit(face.normal)),m=placement.m;
 // Normals go into the leaf's frame with the transpose of the placement.
 const t=[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]],local=unit(apply(t,n));
 let u:Vec3;
 if(Math.abs(local[2])>=FACE_UP_COSINE)u=unit(along([1,0,0],local));
 else{const up=unit(along([0,0,1],local));u=cross(up,local);}
 const placedU=tidy(unit(along(apply(m,u),n))),v=tidy(cross(n,placedU));
 const o=placement.d,lift=dot(o.map((c,i)=>c-face.point[i]),n);
 return {origin:o.map((c,i)=>c-lift*n[i]) as Vec3,u:placedU,v,n};
}
/** The frame of face `name` of body `source` (a point and the outward normal of it as the kernel lists it). */
export const faceSketchFrame=(doc:CadDocument,source:string,name:string,face:FaceOnBody):FaceFrame=>frameOnFace(faceLeafPlacement(doc,source,name),face);
/** A point of the sketch (u, v) and a height above the face, in the frame of the face's body. */
export const facePoint=(frame:FaceFrame,u:number,v:number,n=0):Vec3=>[0,1,2].map(i=>frame.origin[i]+u*frame.u[i]+v*frame.v[i]+n*frame.n[i]) as Vec3;

/** The faces one name stands for must all be flat and in one plane: their point and normal, else what is wrong. */
export function flatFaceOf(pieces:readonly {surface:string;point:readonly number[];normal:readonly number[]}[],describe:()=>string):FaceOnBody{
 if(!pieces.length)throw new Error(t`The face ${describe()} no longer exists after a change. Choose another face; nothing was rebuilt.`);
 const [first]=pieces,size=Math.max(1,...pieces.flatMap(p=>p.point.map(Math.abs)));
 if(pieces.some(p=>p.surface!=='plane'))throw new Error(t`The face ${describe()} is no longer flat. Choose another face; nothing was rebuilt.`);
 if(pieces.some(p=>dot(p.normal,first.normal)<1-1e-9||Math.abs(dot(p.point.map((c,i)=>c-first.point[i]),first.normal))>1e-7*size))
  throw new Error(t`The face ${describe()} is no longer one flat face. Choose another face; nothing was rebuilt.`);
 return {point:first.point,normal:first.normal};
}

/** The top-level body a face belongs to (the root whose construction holds its leaf), or undefined. */
export function faceSketchBody(doc:CadDocument,name:string):string|undefined{
 return doc.roots.find(root=>{try{faceLeafPlacement(doc,root,name);return true;}catch{return false;}});
}
const round10=(v:number)=>{const r=Math.round(v*1e10)/1e10;return Object.is(r,-0)?0:r;};
const roundVec=(v:Vec3):Vec3=>[round10(v[0]),round10(v[1]),round10(v[2])];
/** Applies an affine placement to a face frame (directions normalized, origin transformed). */
export function placeFaceFrame(frame:FaceFrame,{m,d}:Affine):FaceFrame{
 return {origin:apply(m,frame.origin).map((v,i)=>v+d[i]) as Vec3,u:tidy(unit(apply(m,frame.u))),v:tidy(unit(apply(m,frame.v))),n:tidy(unit(apply(m,frame.n)))};
}
/** Where the frame that `body` is placed in lies, as seen inside `consumer`'s local frame (or in world coordinates when `consumer` is omitted). */
export function relativeBodyPlacement(doc:CadDocument,body:string,consumer?:string):Affine{
 if(!consumer)return placementAround(doc,body);
 let place=IDENTITY;
 for(let child=body,guard=0;!doc.roots.includes(child)&&guard<64;guard++){
  const parent=Object.values(doc.nodes).find(node=>constructionInputs(node).includes(child));if(!parent)break;
  if(parent.id===consumer)return place;
  place=then(own(parent.transform),place);child=parent.id;
 }
 return then(placementBack(placementAround(doc,consumer)),place);
}
/** Converts a flat face's frame on `body` (as read by the exact kernel on `bodyAlone`) into `body`'s un-moved, un-rotated frame so rigid moves/rotations follow immediately. */
export function localFaceFrame(doc:CadDocument,body:string,face:string,faceOnBody:FaceOnBody,was:string):SketchFaceFrame{
 const placed=faceSketchFrame(doc,body,face,faceOnBody);
 const back=placementBack(own({...doc.nodes[body].transform,scale:[1,1,1]}));
 const {origin,u,v,n}=placeFaceFrame(placed,back);
 return {body,origin:roundVec(origin),u:roundVec(u),v:roundVec(v),n:roundVec(n),was};
}
/** Transforms a stored `SketchFaceFrame` from its body's un-placed frame into the consumer's local frame (or world frame). */
export function worldFaceFrame(doc:CadDocument,frame:SketchFaceFrame,consumer?:string):FaceFrame{
 const node=doc.nodes[frame.body];
 if(!node)return {origin:[...frame.origin] as Vec3,u:[...frame.u] as Vec3,v:[...frame.v] as Vec3,n:[...frame.n] as Vec3};
 return placeFaceFrame(frame,then(relativeBodyPlacement(doc,frame.body,consumer),own({...node.transform,scale:[1,1,1]})));
}
/** The body currently holding a face-plane sketch's face: prefers the top-level root unless `avoid(root)` is true (e.g. a combined body that itself uses the sketch), falling back to `plane.frame.body`. */
export function facePathBody(doc:CadDocument,plane:SketchFacePlane,avoid?:(bodyId:string)=>boolean):string|undefined{
 const root=faceSketchBody(doc,plane.face);
 if(root&&!avoid?.(root))return root;
 if(plane.frame?.body&&doc.nodes[plane.frame.body]){
  try{faceLeafPlacement(doc,plane.frame.body,plane.face);return plane.frame.body;}catch{/* Face no longer on stored body. */}
 }
 return root;
}
/** If `upTo` names a face on a DIFFERENT body from `featureId`'s source, returns that other top-level body ID; otherwise `undefined` (same body). */
export function upToFaceBody(doc:CadDocument,featureId:string,upTo?:ExactFaceChoice):string|undefined{
 if(!upTo||!('face' in upTo))return undefined;
 const node=doc.nodes[featureId];
 if(node?.kind==='exact-feature'){
  try{faceLeafPlacement(doc,node.source,upTo.face);return undefined;}catch{/* Not a face of source; check other bodies. */}
 }
 const seen=new Set<string>(),reaches=(id:string):boolean=>{if(id===featureId)return true;if(seen.has(id)||!doc.nodes[id])return false;seen.add(id);return constructionInputs(doc.nodes[id]).some(reaches);};
 return doc.roots.find(root=>{
  if(reaches(root))return false;
  try{faceLeafPlacement(doc,root,upTo.face);return true;}catch{return false;}
 });
}
