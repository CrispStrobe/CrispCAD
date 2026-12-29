// SPDX-License-Identifier: BSD-3-Clause
// Mates (document version 51): coincident, concentric and distance relations between named faces
// of two top-level bodies (or linked instances), solved into the bodies' placements. Document
// version 53 adds angle, tangent (plane and cylinder), edge-coincident (named edges `faceA+faceB`)
// and symmetric mates, distance and angle limits (`min`/`max` instead of one value), and the
// assembly's chosen grounded bodies (`assembly.grounded`).
//
// - Faces are named as the exact backend names them for edge references (document version 44,
//   exact-edge-references.ts): `<leaf node id>:f<k>`, with pattern-copy prefixes. A linked
//   instance's faces carry its source's leaf names; the mate's body says which placement is meant.
// - The exact kernel lowers each mated body in world space with its faces named (exact operation
//   `faces`); a mate whose face no longer exists is an error naming the mate and the face, never
//   another face. Coincident and distance need planar faces, concentric faces with an axis
//   (cylinders, cones, tori, surfaces of revolution).
// - Solving: in each connected set of mated bodies the bodies with static physics and the bodies
//   the assembly grounds (version 53) stay where they are, or else the first body of the set's first
//   mate; every other body moves rigidly. A limit holds as long as the value lies between `min` and
//   `max` and pulls the value to the nearer bound otherwise. A
//   constructive pass turns and shifts each body onto its first mates, then a damped Gauss-Newton
//   solve satisfies all mates together. Mates that cannot all hold are over-constrained: the
//   error names the first mate that conflicts with the ones before it. A mate that adds nothing
//   the others do not already fix is over-constrained too (it is redundant). Remaining degrees of
//   freedom are reported, not an error.
//
// Original code. The mate kinds follow the kernel lab's assembly guides; the solver is our own.
import {t} from './i18n.js';
import {bodyShapeKey} from './document.js';
import type {CadDocument,Transform,Vec3} from './document.js';
import {isExactFaceName,exactFaceNameIds,formatEdgeReference,parseEdgeReference,isOldFaceName} from './exact-edge-references.js';
import {composeRigid,rigidOf,transformOf} from './instances.js';
import {MATE_CONNECTOR_DOCUMENT_VERSION} from './document-version.js';
import {resolveMateConnector} from './mate-connectors.js';
import type {MateConnector} from './mate-connectors.js';
import type {AssemblyDesign} from './assembly.js';
import type {FaceFrame} from './face-sketch.js';
import type {RigidPlacement} from './instances.js';

export const MATE_DOCUMENT_VERSION=51;
/** Angle, tangent, edge-coincident and symmetric mates, limits and grounded bodies. */
export const MATE_KINDS_DOCUMENT_VERSION=53;
export type MotionMateKind='revolute'|'slider';
export const isMotionMateKind=(kind:unknown):kind is MotionMateKind=>kind==='revolute'||kind==='slider';
export type MateKind='coincident'|'concentric'|'distance'|'angle'|'tangent'|'edge-coincident'|'symmetric'|MotionMateKind;
export const MATE_KINDS:readonly MateKind[]=Object.freeze(['coincident','concentric','distance','angle','tangent','edge-coincident','symmetric','revolute','slider']);
const V51_KINDS:readonly MateKind[]=['coincident','concentric','distance'];
/** One face of one top-level body. */
export interface MateFace {body:string;face:string}
/** One edge of one top-level body, as an exact edge reference `faceA+faceB` (`@k/n` when the two
 * faces meet more than once); edge-coincident mates only. */
export interface MateEdge {body:string;edge:string}
export interface MateConnectorSide {body:string;connector:string}
export type MateSide=MateFace|MateEdge|MateConnectorSide;
export interface AssemblyMate {
 id:string;
 kind:MateKind;
 a:MateSide;
 b:MateSide;
 /** `symmetric` only: the planar face a and b are mirrored in (a face of any top-level body). */
 plane?:MateFace;
 /** `distance` only: millimetres from face a to face b along face a's outward normal. */
 distance?:number;
 /** `angle` only: degrees between the outward normals of faces a and b, more than 0 and less than 180. */
 angle?:number;
 /** Limits in degrees for angle and revolute mates, millimetres for distance and slider mates. */
 min?:number;
 max?:number;
 /** Planar mates: the outward normals point the same way (default: against each other). */
 aligned?:true;
}
/** The face or edge name of a mate's side. */
export const mateSideName=(side:MateSide)=>'connector' in side?side.connector:'edge' in side?side.edge:side.face;
/** Every body a mate involves: its two bodies and, for a symmetric mate, the body of its plane. */
export const mateBodies=(mate:AssemblyMate)=>[mate.a.body,mate.b.body,...(mate.plane?[mate.plane.body]:[])];
/** The bodies of all mates, each once, in order. */
export const matedBodies=(mates:readonly AssemblyMate[])=>[...new Set(mates.flatMap(mateBodies))];
/** The document version mates (and grounded bodies) need: 51, or 53 for what version 53 added. */
export function mateDocumentVersion(mates:readonly AssemblyMate[],grounded?:readonly string[]):51|53|119{
 if(mates.some(m=>isMotionMateKind(m.kind)))return MATE_CONNECTOR_DOCUMENT_VERSION;
 return grounded?.length||mates.some(m=>!V51_KINDS.includes(m.kind)||m.min!==undefined||m.max!==undefined||m.plane!==undefined||'edge' in m.a||'edge' in m.b)?53:51;
}
export const MATE_LIMITS={mates:500,bodies:64} as const;

const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);

const finiteWithin=(v:unknown,limit:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=limit;
export function checkMotionMateLimits(kind:MotionMateKind,min:unknown,max:unknown):[number,number]{
 const bound=kind==='revolute'?180:100000;
 if(!finiteWithin(min,bound)||!finiteWithin(max,bound)||min>=max)
  throw new Error(kind==='revolute'?t('Revolute mate limits must increase and stay between −180° and 180°.'):t('Slider mate limits must increase and stay between −100000 and 100000 mm.'));
 return [min,max];
}
const edgeOk=(v:unknown)=>{if(typeof v!=='string')return false;try{return formatEdgeReference(parseEdgeReference(v))===v;}catch{return false;}};
/** Refuses malformed mates (called from checkAssembly for version 51 documents and later). Face and
 * edge names are checked for form only: one an edit removed is reported when the mates are solved. */
export function checkMates(doc:CadDocument,value:unknown,fail:(why:string)=>never){
 if(doc.version<MATE_DOCUMENT_VERSION)fail(t('mates require document version 51'));
 if(!Array.isArray(value)||value.length>MATE_LIMITS.mates)fail(t('too many mates'));
 const roots=new Set(doc.roots),ids=new Set<string>();
 const connectors=new Map((doc.assembly?.connectors??[]).map(connector=>[connector.id,connector.body]));
 for(const m of value as unknown[]){
  if(!record(m)||!idOk(m.id)||ids.has(m.id)||!(MATE_KINDS as readonly unknown[]).includes(m.kind))fail(t('bad mate'));
  const mate=m as unknown as AssemblyMate;ids.add(mate.id);
  for(const key of Object.keys(m))if(!['id','kind','a','b','plane','distance','angle','min','max','aligned'].includes(key))fail(t`unknown mate field ${key}`);
  if(isMotionMateKind(mate.kind)){
   if(doc.version<MATE_CONNECTOR_DOCUMENT_VERSION)fail(t('connector mates require document version 119'));
   for(const side of [m.a,m.b])if(!record(side)||!idOk(side.connector)||typeof side.body!=='string'||!roots.has(side.body)||
    connectors.get(side.connector)!==side.body||Object.keys(side).some(key=>key!=='body'&&key!=='connector'))fail(t('A motion mate needs one connector on each of two different bodies.'));
   if(mate.a.body===mate.b.body)fail(t('a mate joins two different bodies'));
   if(mate.aligned!==undefined||mate.distance!==undefined||mate.angle!==undefined||mate.plane!==undefined)fail(t('A motion mate uses limits and two connectors.'));
   checkMotionMateLimits(mate.kind,mate.min,mate.max);
   continue;
  }
  const edges=mate.kind==='edge-coincident';
  for(const side of [m.a,m.b])if(!record(side)||typeof side.body!=='string'||!roots.has(side.body)||(edges
   ?Object.keys(side).some(k=>k!=='body'&&k!=='edge')||!edgeOk(side.edge)
   :Object.keys(side).some(k=>k!=='body'&&k!=='face')||!isExactFaceName(side.face)))fail(edges?t('an edge-coincident mate names an edge of a top-level body as <face>+<face>'):t('a mate names a face of a top-level body as <node>:f<k>'));
  if(mate.a.body===mate.b.body)fail(t('a mate joins two different bodies'));
  if((mate.kind==='symmetric')!==(m.plane!==undefined))fail(t('only a symmetric mate has a plane'));
  if(m.plane!==undefined&&(!record(m.plane)||Object.keys(m.plane).some(k=>k!=='body'&&k!=='face')||typeof m.plane.body!=='string'||!roots.has(m.plane.body)||!isExactFaceName(m.plane.face)))fail(t('a mate names a face of a top-level body as <node>:f<k>'));
  const limited=mate.min!==undefined||mate.max!==undefined;
  if(limited&&!(mate.kind==='distance'||mate.kind==='angle'))fail(t('only distance and angle mates have limits'));
  if((mate.kind==='distance')!==(mate.distance!==undefined||limited&&mate.kind==='distance')||mate.distance!==undefined&&(limited||!finiteWithin(mate.distance,100000)))fail(t('only a distance mate has a distance (at most 100000 mm)'));
  if((mate.kind==='angle')!==(mate.angle!==undefined||limited&&mate.kind==='angle')||mate.angle!==undefined&&(limited||!(finiteWithin(mate.angle,180)&&mate.angle>0&&mate.angle<180)))fail(t('only an angle mate has an angle (more than 0° and less than 180°)'));
  if(limited&&!(mate.min!==undefined&&mate.max!==undefined&&(mate.kind==='angle'?finiteWithin(mate.min,180)&&finiteWithin(mate.max,180)&&mate.min>=0:finiteWithin(mate.min,100000)&&finiteWithin(mate.max,100000))&&mate.min<=mate.max))fail(t('a limit has a least and a greatest value, the least first (angles from 0° to 180°)'));
  if(mate.aligned!==undefined&&(mate.aligned!==true||!(mate.kind==='coincident'||mate.kind==='distance')))fail(t('only planar mates can be aligned'));
  if(mateDocumentVersion([mate])>doc.version)fail(t('angle, tangent, edge-coincident and symmetric mates and limits require document version 53'));
 }
}
/** Refuses a malformed list of grounded bodies (document version 53). */
export function checkGroundedBodies(doc:CadDocument,value:unknown,fail:(why:string)=>never){
 if(doc.version<MATE_KINDS_DOCUMENT_VERSION)fail(t('grounded bodies require document version 53'));
 const roots=new Set(doc.roots);
 if(!Array.isArray(value)||!value.length||value.length>MATE_LIMITS.bodies||new Set(value).size!==value.length||!value.every(id=>typeof id==='string'&&roots.has(id)))fail(t('grounded bodies must list existing top-level bodies once each'));
}
/** Mates whose bodies are all top-level (the others are dropped with their body). */
export const prunedMates=(mates:readonly AssemblyMate[],roots:ReadonlySet<string>)=>mates.filter(m=>mateBodies(m).every(b=>roots.has(b)));
/** Rewrites the node ids inside a face name or edge reference. */
const renamed=(name:string,map:(id:string)=>string|undefined)=>name.replace(/(^|[\/+])([a-zA-Z0-9][a-zA-Z0-9_-]{0,95})(?=[#:])/g,(_,lead:string,id:string)=>lead+(map(id)??id));
function remapSide<S extends MateSide>(side:S,map:(id:string)=>string|undefined,body:(id:string)=>string=id=>id,connector:(id:string)=>string=id=>id):S{
 const next={...side,body:body(side.body)};
 return ('connector' in side?{...next,connector:connector(side.connector)}:'edge' in side?{...next,edge:renamed(side.edge,map)}:{...next,face:renamed(side.face,map)}) as S;
}
/** Rewrites the node ids inside the face and edge names of mates on `body` (an instance made independent). */
export function remapMateFaces(mates:readonly AssemblyMate[],body:string,map:(id:string)=>string|undefined):AssemblyMate[]{
 const side=<S extends MateSide>(s:S)=>s.body===body?remapSide(s,map):s;
 return mates.map(m=>({...m,a:side(m.a),b:side(m.b),...(m.plane?{plane:side(m.plane)}:{})}));
}
const mappedAnchor=(anchor:MateConnector['anchor'],map:(id:string)=>string|undefined):MateConnector['anchor']=>
 'face' in anchor?{face:renamed(anchor.face,map)}:{edge:renamed(anchor.edge,map)};
export function remapAssemblyMateNames(assembly:AssemblyDesign,body:string,map:(id:string)=>string|undefined):AssemblyDesign{
 return {
  ...assembly,
  ...(assembly.mates?.length?{mates:remapMateFaces(assembly.mates,body,map)}:{}),
  ...(assembly.connectors?.length?{connectors:assembly.connectors.map(c=>c.body===body?{...c,anchor:mappedAnchor(c.anchor,map)}:c)}:{}),
 };
}
export function copiedMateConnectors(input:readonly MateConnector[],ids:ReadonlyMap<string,string>,refs:ReadonlyMap<string,string>):MateConnector[]{
 return input.map(c=>({...structuredClone(c),id:refs.get(c.id)!,body:ids.get(c.body)!,anchor:mappedAnchor(c.anchor,id=>ids.get(id))}));
}
/** Mates copied with their bodies (paste, insert): new mate ids, bodies and node ids mapped. */
export function copiedMates(mates:readonly AssemblyMate[],ids:ReadonlyMap<string,string>,newId:()=>string,connectors?:ReadonlyMap<string,string>):AssemblyMate[]{
 const map=(id:string)=>ids.get(id),body=(id:string)=>ids.get(id)!,connector=(id:string)=>connectors?.get(id)??id;
 return mates.map(m=>({...structuredClone(m),id:newId(),a:remapSide(m.a,map,body,connector),b:remapSide(m.b,map,body,connector),...(m.plane?{plane:remapSide(m.plane,map,body)}:{})}));
}
/** The leaf node a face name belongs to. */
export const mateFaceLeaf=(face:string)=>exactFaceNameIds(face).at(-1);

// --- Face geometry -------------------------------------------------------------------------------

/** One named face of a body as the exact kernel reports it, in world millimetres (exact operation
 * `faces`). Pieces of one face (split by a Boolean) are merged: the largest piece's point. */
export interface MateFaceGeometry {
 name:string;
 /** The kernel's surface kind: plane, cylinder, cone, sphere, torus, revolution, … */
 surface:string;
 area:number;
 point:Vec3;
 normal:Vec3;
 radius?:number;
 axis?:{origin:Vec3;direction:Vec3};
 /** What documents before version 59 call this face; `sure` when that number always means it. */
 old?:{name:string;sure:boolean};
}
/** A body's exact faces as triangles in world millimetres, for picking faces in the 3D view:
 * `face[i]` is triangle i's face (its position in `MateBodyFaces.faces`), -1 for a face without one
 * of our names. */
export interface MateFaceMesh {readonly positions:Float32Array;readonly indices:Uint32Array;readonly face:Int32Array}
/** One named straight or circular edge of a body, in world millimetres (exact operation `faces`). */
export interface MateEdgeGeometry {
 /** The edge reference, `faceA+faceB` (`@k/n` when the two faces meet more than once). */
 name:string;
 /** Its number in the `edges` command's list of the body (1-based). */
 number:number;
 curve:'line'|'circle';
 length:number;
 /** A line: its start; a circle: its centre. */
 point:Vec3;
 /** A line: its direction; a circle: its axis. */
 direction:Vec3;
 radius?:number;
 /** As for faces. */
 old?:{name:string;sure:boolean};
}
export interface MateBodyFaces {id:string;name:string;faces:readonly MateFaceGeometry[];
 /** The body's named lines and circles, for edge-coincident mates (absent when the body has more
  * edges than can be listed). */
 edges?:readonly MateEdgeGeometry[];
 /** Faces without one of our names (a fillet's round): not mateable. */
 unnamed:number;
 /** With the `faceMesh` request: the triangles, unless the kernel could not mesh the body face by
  * face or it has more triangles than picking takes. */
 mesh?:MateFaceMesh}

export type MateErrorCode='stale-face'|'stale-edge'|'wrong-surface'|'over-constrained'|'redundant'|'too-many'|'unknown-body';
/** Why mates cannot be solved; `mate` is the id of the mate the message names. */
export class MateError extends Error {
 constructor(readonly code:MateErrorCode,message:string,readonly mate?:string){super(message);this.name='MateError';}
}
const planar=(f:MateFaceGeometry)=>f.surface==='plane';
const axial=(f:MateFaceGeometry)=>!!f.axis&&f.surface!=='plane'&&f.surface!=='sphere';
/** Text label of a mate: its number and kind. */
export const mateLabel=(mates:readonly AssemblyMate[],mate:AssemblyMate)=>t`Mate ${mates.indexOf(mate)+1} (${t(mate.kind)})`;
/** The value of a distance or angle mate as text: `12 mm`, `30°`, or a limit `0–40 mm`. */
export function mateValue(mate:AssemblyMate):string{
 const n=(v:number)=>String(+v.toFixed(4)),unit=mate.kind==='angle'||mate.kind==='revolute'?'°':' mm';
 if(mate.min!==undefined&&mate.max!==undefined)return `${n(mate.min)}–${n(mate.max)}${unit}`;
 if(mate.kind==='distance')return `${n(mate.distance!)} mm`;
 if(mate.kind==='angle')return `${n(mate.angle!)}°`;
 return '';
}

// --- Small linear algebra -----------------------------------------------------------------------

type V=[number,number,number];
type M3=[number,number,number,number,number,number,number,number,number];
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:readonly number[],b:readonly number[]):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a:readonly number[],b:readonly number[]):V=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a:readonly number[],b:readonly number[]):V=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const scale=(a:readonly number[],s:number):V=>[a[0]*s,a[1]*s,a[2]*s];
const norm=(a:readonly number[])=>Math.hypot(a[0],a[1],a[2]);
const unit=(a:readonly number[]):V=>{const n=norm(a);return n>1e-15?scale(a,1/n):[0,0,0];};
const apply=(m:M3,v:readonly number[]):V=>[m[0]*v[0]+m[1]*v[1]+m[2]*v[2],m[3]*v[0]+m[4]*v[1]+m[5]*v[2],m[6]*v[0]+m[7]*v[1]+m[8]*v[2]];
const mul=(a:M3,b:M3):M3=>{const o=new Array(9).fill(0) as M3;for(let i=0;i<3;i++)for(let j=0;j<3;j++)for(let k=0;k<3;k++)o[i*3+j]+=a[i*3+k]*b[k*3+j];return o;};
const IDENTITY:M3=[1,0,0,0,1,0,0,0,1];
/** Rotation by angle |w| about w (Rodrigues). */
function rotationVector(w:readonly number[]):M3{
 const angle=norm(w);if(angle<1e-15)return [1,-w[2],w[1],w[2],1,-w[0],-w[1],w[0],1];
 const [x,y,z]=scale(w,1/angle),c=Math.cos(angle),s=Math.sin(angle),k=1-c;
 return [c+x*x*k,x*y*k-z*s,x*z*k+y*s,y*x*k+z*s,c+y*y*k,y*z*k-x*s,z*x*k-y*s,z*y*k+x*s,c+z*z*k];
}
/** The smallest rotation turning unit `from` onto unit `to` (half a turn about a perpendicular when opposite). */
function rotationBetween(from:V,to:V):M3{
 const c=dot(from,to),axis=cross(from,to),s=norm(axis);
 if(s<1e-12){
  if(c>0)return IDENTITY;
  const helper:V=Math.abs(from[0])<.9?[1,0,0]:[0,1,0];
  return rotationVector(scale(unit(cross(from,helper)),Math.PI));
 }
 return rotationVector(scale(axis,Math.atan2(s,c)/s));
}
/** Solves A x = b (n × n, row-major) by Gaussian elimination with partial pivoting. */
function solveLinear(A:Float64Array,b:Float64Array,n:number):Float64Array|undefined{
 const a=Float64Array.from(A),x=Float64Array.from(b);
 for(let col=0;col<n;col++){
  let pivot=col,best=Math.abs(a[col*n+col]);
  for(let r=col+1;r<n;r++){const v=Math.abs(a[r*n+col]);if(v>best){best=v;pivot=r;}}
  if(!(best>1e-300))return undefined;
  if(pivot!==col){for(let c=0;c<n;c++){const tmp=a[col*n+c];a[col*n+c]=a[pivot*n+c];a[pivot*n+c]=tmp;}const tmp=x[col];x[col]=x[pivot];x[pivot]=tmp;}
  const inv=1/a[col*n+col];
  for(let r=col+1;r<n;r++){const f=a[r*n+col]*inv;if(!f)continue;for(let c=col;c<n;c++)a[r*n+c]-=f*a[col*n+c];x[r]-=f*x[col];}
 }
 for(let r=n-1;r>=0;r--){let s=x[r];for(let c=r+1;c<n;c++)s-=a[r*n+c]*x[c];x[r]=s/a[r*n+r];}
 return x;
}

// --- Solving --------------------------------------------------------------------------------------

/** A face's or edge's frame on the body that carries it, moved with the body during the solve. */
interface Frame {body:string;point:V;dir:V}
/** What a mate asks of its frames (see mateResidual). */
type Shape='plane'|'axis'|'circle'|'angle'|'tangent'|'symmetric'|MotionMateKind;
interface Prepared {
 mate:AssemblyMate;shape:Shape;frames:Frame[];
 /** Planar mates: 1 when the normals oppose, -1 when aligned. */
 sign:1|-1;
 /** The scalar condition's allowed values: one value (lo = hi) or a limit. */
 lo:number;hi:number;range:boolean;
 /** A limit held at this bound (it bound in an earlier pass of the solve). */
 active?:number;
 /** Tangent: the cylinder's radius. */
 radius:number;
}
const ROWS:Record<Shape,number>={plane:4,axis:6,circle:6,angle:1,tangent:2,symmetric:4,revolute:7,slider:10};
export interface MateSolution {
 /** New transforms of the bodies the mates move (bodies already in place are left out). */
 placements:{id:string;transform:Transform}[];
 /** Bodies that stayed where they were (one per connected set of mated bodies, or static or grounded ones). */
 grounded:string[];
 /** Degrees of freedom the mates leave (0: every moved body is fully placed). */
 freedom:number;
 /** Largest remaining mate error (mm or, for directions, the sine of the angle). */
 residual:number;
}
/**
 * The session's mates as currentMates has them. Faces numbered before document version 59 are read off the bodies'
 * places: those of this model, or of the last one of this session in which each mate still held.
 */
export async function sessionMates(session:{readonly state:{readonly document:CadDocument};pastDocument(steps:number):CadDocument|undefined},faces:(doc:CadDocument,ids:readonly string[])=>Promise<readonly MateBodyFaces[]>):Promise<AssemblyMate[]>{
 const now=session.state.document,out:AssemblyMate[]=[];
 for(const mate of now.assembly?.mates??[]){
  const sides=[mate.a,mate.b,...(mate.plane?[mate.plane]:[])];
  if(!sides.some(side=>oldMateSide(now,side))){out.push(mate);continue;}
  const ids=mateBodies(mate),saved=JSON.stringify(mate),shape=(doc:CadDocument)=>JSON.stringify(ids.map(id=>bodyShapeKey(doc,id)+JSON.stringify(doc.nodes[id]?.transform)));
  let problem:unknown,found:AssemblyMate|undefined;const tried=new Set<string>();
  for(let steps=0,doc:CadDocument|undefined=now;doc&&!found&&tried.size<8;doc=session.pastDocument(++steps)){
   if(!doc.assembly?.mates?.some(m=>JSON.stringify(m)===saved)||ids.some(id=>!doc!.roots.includes(id)))break;
   const key=shape(doc);if(tried.has(key))continue;tried.add(key);
   try{[found]=currentMates(doc,[mate],await faces(doc,ids));}catch(error){if(!(error instanceof MateError))throw error;problem??=error;}
  }
  if(!found)throw problem;
  out.push(found);
 }
 return out;
}
const TOLERANCE=1e-7;
const DEGREE=Math.PI/180;

const leafPath=(name:string)=>name.slice(0,name.lastIndexOf(':'));
const oldMateSide=(doc:CadDocument,side:MateSide)=>'connector' in side?false:
 'edge' in side?parseEdgeReference(side.edge).faces.some(f=>isOldFaceName(doc,f)):isOldFaceName(doc,side.face);

/** Angle around the first frame's Z, represented on the turn closest to the middle of its limits. */
const turnNear=(angle:number,reference:number)=>reference+Math.atan2(Math.sin(angle-reference),Math.cos(angle-reference));
const signedTurn=(u:V,v:V,axis:V)=>Math.atan2(dot(cross(u,v),axis),dot(u,v));
export function motionMateFrames(doc:CadDocument,mate:AssemblyMate,faces:readonly MateBodyFaces[]):[FaceFrame,FaceFrame]{
 const connectors=doc.assembly?.connectors??[];
 const frame=(side:MateSide)=>{
  const connector='connector' in side?connectors.find(c=>c.id===side.connector&&c.body===side.body):undefined;
  if(!connector)throw new Error(t('A motion mate needs one connector on each of two different bodies.'));
  return resolveMateConnector(doc,connector,faces);
 };
 if(mate.a.body===mate.b.body)throw new Error(t('a mate joins two different bodies'));
 return [frame(mate.a),frame(mate.b)];
}
export function motionMateValue(kind:MotionMateKind,range:readonly [number,number],a:FaceFrame,b:FaceFrame):number{
 if(kind==='slider')return dot(sub(b.origin,a.origin),a.n);
 return turnNear(signedTurn(a.u,b.u,a.n),(range[0]+range[1])*DEGREE/2)/DEGREE;
}
/**
 * The mates with every face and edge called as it is now. Mates from before version 59 name faces of extruded
 * and coded bodies by numbers the kernel does not keep. Such a number is followed where it is certain, or where
 * the mate holds in the bodies' present places with that face and with no other face of the same leaf; if it
 * holds with exactly one other, that one was meant. Anything else is a MateError for that mate: choose again.
 */
export function currentMates(doc:CadDocument,mates:readonly AssemblyMate[],faces:readonly MateBodyFaces[]):AssemblyMate[]{
 const bodies=new Map(faces.map(b=>[b.id,b]));
 return mates.map(mate=>{
  const sides=(['a','b','plane'] as const).filter(key=>mate[key]&&oldMateSide(doc,mate[key]!));
  if(!sides.length)return mate;
  const fail=():never=>{throw new MateError('stale-face',t`${mateLabel(mates,mate)} was made in an older version with a face number that can change, and the bodies do not show any more which face was meant. Choose the faces again or delete the mate; nothing was moved.`,mate.id);};
  const options=sides.map(key=>{
   const side=mate[key]!,body=bodies.get(side.body),edge='edge' in side,name=mateSideName(side);
   const list:readonly (MateFaceGeometry|MateEdgeGeometry)[]=(edge?body?.edges:body?.faces)??[],numbered=list.find(item=>item.old?.name===name);
   if(!numbered&&!list.length)return fail();
   const path=edge?undefined:leafPath(name),all=list.filter(item=>edge?item.old&&!item.old.sure:leafPath(item.name)===path);
   return {key,numbered,all,with:(item:MateFaceGeometry|MateEdgeGeometry):MateSide=>(edge?{body:side.body,edge:item.name}:{body:side.body,face:item.name}) as MateSide};
  });
  const made=(picked:readonly (MateFaceGeometry|MateEdgeGeometry)[])=>({...mate,...Object.fromEntries(options.map((option,i)=>[option.key,option.with(picked[i])]))}) as AssemblyMate;
  if(options.every(option=>option.numbered?.old?.sure))return made(options.map(option=>option.numbered!));
  const choices=options.map(option=>option.numbered?.old?.sure?[option.numbered]:option.all);
  if(choices.reduce((n,list)=>n*list.length,1)>4096)return fail();
  const holding:AssemblyMate[]=[],visit=(picked:(MateFaceGeometry|MateEdgeGeometry)[])=>{
   if(holding.length>1)return;
   if(picked.length<choices.length){for(const item of choices[picked.length])visit([...picked,item]);return;}
   const candidate=made(picked);
   try{if(!solveMates(doc,[candidate],faces).placements.length)holding.push(candidate);}catch{/* Not this one. */}
  };
  visit([]);
  return holding.length===1?holding[0]:fail();
 });
}

/**
 * Places the bodies so that every mate holds (see the module header). `faces` holds each mated
 * body's named faces (and lines and circles) in world space at its current placement. Throws
 * MateError for a stale face or edge, one of the wrong kind, or over-constrained mates; nothing is
 * moved then.
 */
export function solveMates(doc:CadDocument,given:readonly AssemblyMate[],faces:readonly MateBodyFaces[]):MateSolution{
 const mates=currentMates(doc,given,faces);
 if(!mates.length)return {placements:[],grounded:[],freedom:0,residual:0};
 const bodyFaces=new Map(faces.map(b=>[b.id,b]));
 const name=(id:string)=>doc.nodes[id]?.name??id;
 const bodies=matedBodies(mates);
 if(bodies.length>MATE_LIMITS.bodies)throw new MateError('too-many',t`Mates are limited to ${MATE_LIMITS.bodies} bodies.`);
 const known=(mate:AssemblyMate,body:string)=>{if(!doc.roots.includes(body))throw new MateError('unknown-body',t`${mateLabel(mates,mate)}: ${name(body)} is not a top-level body.`,mate.id);};
 const lookup=(mate:AssemblyMate,side:MateSide)=>{
  known(mate,side.body);
  const face=bodyFaces.get(side.body)?.faces.find(f=>f.name===mateSideName(side));
  if(!face)throw new MateError('stale-face',t`${mateLabel(mates,mate)}: ${name(side.body)} has no face ${mateSideName(side)} any more (an upstream change removed it). Choose the face again or delete the mate; nothing was moved.`,mate.id);
  return face;
 };
 const lookupEdge=(mate:AssemblyMate,side:MateSide)=>{
  known(mate,side.body);
  const edge=bodyFaces.get(side.body)?.edges?.find(e=>e.name===mateSideName(side));
  if(!edge)throw new MateError('stale-edge',t`${mateLabel(mates,mate)}: ${name(side.body)} has no edge ${mateSideName(side)} that is a line or a circle (an upstream change removed it, or it is another curve). Choose the edge again or delete the mate; nothing was moved.`,mate.id);
  return edge;
 };
 const wrong=(mate:AssemblyMate,side:MateSide,f:MateFaceGeometry,want:string)=>new MateError('wrong-surface',t`${mateLabel(mates,mate)}: face ${mateSideName(side)} of ${name(side.body)} is a ${t(f.surface)}, not ${want}.`,mate.id);
 const plane=(mate:AssemblyMate,side:MateSide):Frame=>{const f=lookup(mate,side);if(!planar(f))throw wrong(mate,side,f,t('a plane'));return {body:side.body,point:[...f.point] as V,dir:unit(f.normal)};};
 const axisOf=(mate:AssemblyMate,side:MateSide,f:MateFaceGeometry):Frame=>({body:side.body,point:[...f.axis!.origin] as V,dir:unit(f.axis!.direction)});
 const base={sign:1 as const,lo:0,hi:0,range:false,radius:0};
 const prepared:Prepared[]=mates.map(mate=>{
  switch(mate.kind){
   case 'revolute':case 'slider':{
    const [min,max]=checkMotionMateLimits(mate.kind,mate.min,mate.max);
    const [a,b]=motionMateFrames(doc,mate,faces),factor=mate.kind==='revolute'?DEGREE:1,bodyA=mate.a.body,bodyB=mate.b.body;
    const frames=[{body:bodyA,point:a.origin,dir:a.n},{body:bodyB,point:b.origin,dir:b.n},
     {body:bodyA,point:a.origin,dir:a.u},{body:bodyB,point:b.origin,dir:b.u}];
    return {...base,mate,shape:mate.kind,frames,lo:min*factor,hi:max*factor,range:true};
   }
   case 'concentric':{
    const frames=[mate.a,mate.b].map(side=>{const f=lookup(mate,side);if(!axial(f))throw wrong(mate,side,f,t('a face with an axis (cylinder, cone)'));return axisOf(mate,side,f);});
    return {...base,mate,shape:'axis',frames};
   }
   case 'tangent':{
    const fa=lookup(mate,mate.a),fb=lookup(mate,mate.b);
    const [planeSide,roundSide,round]=planar(fa)?[mate.a,mate.b,fb] as const:[mate.b,mate.a,fa] as const;
    if(!planar(planar(fa)?fa:fb))throw wrong(mate,mate.a,fa,t('a plane'));
    if(round.surface!=='cylinder'||!round.axis||round.radius===undefined)throw wrong(mate,roundSide,round,t('a cylinder'));
    return {...base,mate,shape:'tangent',frames:[plane(mate,planeSide),axisOf(mate,roundSide,round)],radius:round.radius};
   }
   case 'edge-coincident':{
    const ea=lookupEdge(mate,mate.a),eb=lookupEdge(mate,mate.b);
    if(ea.curve!==eb.curve)throw new MateError('wrong-surface',t`${mateLabel(mates,mate)}: edge ${mateSideName(mate.a)} is a ${t(ea.curve)} and edge ${mateSideName(mate.b)} a ${t(eb.curve)}; edge-coincident mates join two lines or two circles.`,mate.id);
    const frames=[[mate.a,ea],[mate.b,eb]].map(([side,e])=>({body:(side as MateSide).body,point:[...(e as MateEdgeGeometry).point] as V,dir:unit((e as MateEdgeGeometry).direction)}));
    return {...base,mate,shape:ea.curve==='line'?'axis':'circle',frames};
   }
   case 'symmetric':return {...base,mate,shape:'symmetric',frames:[plane(mate,mate.a),plane(mate,mate.b),plane(mate,mate.plane!)]};
   case 'angle':{
    const range=mate.min!==undefined&&mate.max!==undefined;
    // The scalar is the cosine of the angle between the normals (it falls as the angle grows).
    const lo=Math.cos((range?mate.max!:mate.angle!)*DEGREE),hi=range?Math.cos(mate.min!*DEGREE):lo;
    return {...base,mate,shape:'angle',frames:[plane(mate,mate.a),plane(mate,mate.b)],lo,hi,range};
   }
   default:{
    const range=mate.min!==undefined&&mate.max!==undefined,value=mate.kind==='distance'&&!range?mate.distance!:0;
    return {...base,mate,shape:'plane',frames:[plane(mate,mate.a),plane(mate,mate.b)],sign:mate.aligned?-1:1,lo:range?mate.min!:value,hi:range?mate.max!:value,range};
   }
  }
 });
 // Connected sets of mated bodies, each with its grounded bodies.
 const parent=new Map(bodies.map(b=>[b,b])),find=(b:string):string=>{let r=b;while(parent.get(r)!==r)r=parent.get(r)!;parent.set(b,r);return r;};
 for(const m of mates){const [first,...rest]=mateBodies(m);for(const b of rest)parent.set(find(b),find(first));}
 const grounded=new Set<string>(),chosen=new Set(doc.assembly?.grounded??[]);
 for(const b of bodies)if(doc.nodes[b].physics?.motion==='static'||chosen.has(b))grounded.add(b);
 for(const m of mates){const root=find(m.a.body);if(![...grounded].some(g=>find(g)===root))grounded.add(m.a.body);}
 const run=(list:readonly Prepared[])=>solvePrepared(list,bodies,grounded);
 const result=run(prepared);
 if(result.residual>TOLERANCE){
  // Name the first mate that cannot hold together with the ones before it.
  for(let k=1;k<=prepared.length;k++){
   const prefix=run(prepared.slice(0,k));
   if(prefix.residual>TOLERANCE){const m=prepared[k-1].mate;throw new MateError('over-constrained',t`${mateLabel(mates,m)} conflicts with the mates before it: they cannot all hold (over-constrained; ${+prefix.residual.toFixed(4)} left). Delete or change one of them; nothing was moved.`,m.id);}
  }
  throw new MateError('over-constrained',t`The mates cannot all hold (over-constrained; ${+result.residual.toFixed(4)} left). Nothing was moved.`);
 }
 if(result.redundant){const m=result.redundant;throw new MateError('redundant',t`${mateLabel(mates,m)} adds nothing the other mates do not already fix (over-constrained). Delete it; nothing was moved.`,m.id);}
 const placements:{id:string;transform:Transform}[]=[];
 for(const [id,motion] of result.motions){
  // Bodies that already sat where the mates want them (to solver precision) are left as they are.
  const node=doc.nodes[id],before=rigidOf(node.transform),after=composeRigid(motion,before);
  if(after.rotation.every((v,i)=>Math.abs(v-before.rotation[i])<1e-9)&&after.translation.every((v,i)=>Math.abs(v-before.translation[i])<1e-7))continue;
  placements.push({id,transform:transformOf(after,node.transform.scale)});
 }
 return {placements,grounded:bodies.filter(b=>grounded.has(b)),freedom:result.freedom,residual:result.residual};
}

/** How far `v` lies outside [lo, hi] (signed; 0 inside). */
const outside=(v:number,lo:number,hi:number)=>v<lo?v-lo:v>hi?v-hi:0;

function solvePrepared(input:readonly Prepared[],bodies:readonly string[],grounded:ReadonlySet<string>){
 const list=input.map(p=>({...p,frames:p.frames.map(f=>({body:f.body,point:[...f.point] as V,dir:[...f.dir] as V}))}));
 const involved=new Set(list.flatMap(p=>p.frames.map(f=>f.body)));
 const movable=bodies.filter(b=>involved.has(b)&&!grounded.has(b));
 const motions=new Map<string,RigidPlacement>(movable.map(b=>[b,{rotation:[...IDENTITY] as M3,translation:[0,0,0]}]));
 // Rigidly move every frame of `body` by rotation R about c, then by τ (and record it).
 const move=(body:string,R:M3,c:V,tau:V)=>{
  for(const p of list)for(const frame of p.frames){
   if(frame.body!==body)continue;
   const q=add(add(apply(R,sub(frame.point,c)),c),tau);frame.point[0]=q[0];frame.point[1]=q[1];frame.point[2]=q[2];
   const d=unit(apply(R,frame.dir));frame.dir[0]=d[0];frame.dir[1]=d[1];frame.dir[2]=d[2];
  }
  const step:RigidPlacement={rotation:R,translation:add(sub(c,apply(R,c)),tau)};
  motions.set(body,composeRigid(step,motions.get(body)!));
 };
 const centre=(body:string):V=>{const pts=list.flatMap(p=>p.frames.filter(f=>f.body===body).map(f=>f.point));return pts.length?scale(pts.reduce((s,q)=>add(s,q),[0,0,0] as V),1/pts.length):[0,0,0];};
 // Constructive pass: each body, once reached from a placed one, is turned and shifted onto the
 // planar, axis and circle mates it has with placed bodies (the other kinds are left to the solve).
 const placed=new Set(grounded);
 const constructive=list.filter(p=>p.shape==='plane'||p.shape==='axis'||p.shape==='circle'||isMotionMateKind(p.shape));
 for(let progress=true;progress;){
  progress=false;
  for(const body of movable){
   if(placed.has(body))continue;
   const links=constructive.filter(p=>p.frames[0].body===body&&placed.has(p.frames[1].body)||p.frames[1].body===body&&placed.has(p.frames[0].body));
   if(!links.length)continue;
   const oriented=links.map(p=>{const second=p.frames[1].body===body;return {p,moving:second?p.frames[1]:p.frames[0],fixed:second?p.frames[0]:p.frames[1],second};});
   const c=centre(body);
   // Directions: a planar mate wants the moving normal at −sign × the fixed one; an axis either way.
   const directions=oriented.flatMap(o=>{
    const fixed=o.fixed.dir,from=o.moving.dir;
    const to=o.p.shape==='plane'?scale(fixed,-o.p.sign):isMotionMateKind(o.p.shape)||dot(from,fixed)>=0?fixed:scale(fixed,-1);
    const list=[{from,to}];
    if(o.p.shape==='slider')list.push({from:o.p.frames[o.second?3:2].dir,to:o.p.frames[o.second?2:3].dir});
    return list;
   });
   const first=directions[0],w1=first.to;
   let R=rotationBetween(first.from,w1);
   for(const {from,to:w} of directions.slice(1)){
    const v=apply(R,from),vp=sub(v,scale(w1,dot(v,w1))),wp=sub(w,scale(w1,dot(w,w1)));
    if(norm(vp)<1e-6||norm(wp)<1e-6)continue;
    const angle=Math.atan2(dot(cross(unit(vp),unit(wp)),w1),dot(unit(vp),unit(wp)));
    R=mul(rotationVector(scale(w1,angle)),R);break;
   }
   move(body,R,c,[0,0,0]);
   // Shift: least squares over the linear position conditions, smallest move for free directions.
   const rows:{a:V;b:number}[]=[];
   for(const o of oriented){
    if(o.p.shape==='plane'){
     // The distance runs from face a to face b along a's normal; b's normal is −sign × a's. A limit
     // asks for the nearer bound when the distance lies outside it, and for nothing inside.
     const [fa,fb]=o.p.frames,now=dot(sub(fb.point,fa.point),fa.dir),value=o.p.range?Math.min(o.p.hi,Math.max(o.p.lo,now)):o.p.lo;
     if(o.p.range&&value===now)continue;
     const n=o.fixed.dir;
     if(o.second)rows.push({a:n,b:value-dot(sub(o.moving.point,o.fixed.point),n)});
     else rows.push({a:n,b:dot(sub(o.fixed.point,o.moving.point),n)+o.p.sign*value});
    }else if(o.p.shape==='axis'||o.p.shape==='slider'){
     const d=o.fixed.dir,helper:V=Math.abs(d[0])<.9?[1,0,0]:[0,1,0],u=unit(cross(d,helper)),w=cross(d,u),off=sub(o.moving.point,o.fixed.point);
     rows.push({a:u,b:-dot(off,u)},{a:w,b:-dot(off,w)});
    }else{
     const off=sub(o.fixed.point,o.moving.point);
     rows.push({a:[1,0,0],b:off[0]},{a:[0,1,0],b:off[1]},{a:[0,0,1],b:off[2]});
    }
   }
   const AtA=new Float64Array(9),Atb=new Float64Array(3);
   for(const r of rows)for(let i=0;i<3;i++){Atb[i]+=r.a[i]*r.b;for(let j=0;j<3;j++)AtA[i*3+j]+=r.a[i]*r.a[j];}
   const ridge=1e-10*(AtA[0]+AtA[4]+AtA[8]+1);for(let i=0;i<3;i++)AtA[i*4]+=ridge;
   const tau=solveLinear(AtA,Atb,3);
   if(tau)move(body,IDENTITY,[0,0,0],[tau[0],tau[1],tau[2]]);
   placed.add(body);progress=true;
  }
 }
 // An angle mate between parallel faces has no slope to follow (the cosine is flat there): turn a
 // movable body of it about an axis across the normals, straight to the nearest allowed angle.
 for(const p of list){
  if(p.shape!=='angle')continue;
  const [a,b]=p.frames,c=dot(a.dir,b.dir);
  if(!outside(c,p.lo,p.hi)||norm(cross(a.dir,b.dir))>1e-6)continue;
  const moving=movable.includes(b.body)?b:movable.includes(a.body)?a:undefined;if(!moving)continue;
  const other=moving===b?a:b,clamp=(v:number)=>Math.max(-1,Math.min(1,v));
  const turn=Math.acos(clamp(c<p.lo?p.lo:p.hi))-Math.acos(clamp(c));
  const helper:V=Math.abs(other.dir[0])<.9?[1,0,0]:[0,1,0];
  move(moving.body,rotationVector(scale(unit(cross(other.dir,helper)),turn)),centre(moving.body),[0,0,0]);
 }
 // Residuals of every mate with the movable bodies moved by x (6 values each: rotation vector about
 // the body's centre, then translation).
 const index=new Map(movable.map((b,i)=>[b,i])),centres=new Map(movable.map(b=>[b,centre(b)]));
 const rowsOf=(p:Prepared)=>ROWS[p.shape];
 const m=list.reduce((s,p)=>s+rowsOf(p),0),n=6*movable.length;
 const framed=(frame:Frame,x:Float64Array):{p:V;d:V}=>{
  const i=index.get(frame.body);if(i===undefined)return {p:frame.point,d:frame.dir};
  const R=rotationVector([x[6*i],x[6*i+1],x[6*i+2]]),c=centres.get(frame.body)!;
  return {p:add(add(apply(R,sub(frame.point,c)),c),[x[6*i+3],x[6*i+4],x[6*i+5]]),d:apply(R,frame.dir)};
 };
 // A limit asks for nothing until a pass of the solve finds it outside; then it holds the nearer bound.
 const held=(p:Prepared,value:number)=>p.range?p.active===undefined?0:value-p.active:value-p.lo;
 const scalar=(p:Prepared)=>{
  const [a,b,u,v]=p.frames;
  if(p.shape==='revolute')return turnNear(signedTurn(u.dir,v.dir,a.dir),(p.lo+p.hi)/2);
  return p.shape==='plane'||p.shape==='slider'?dot(sub(b.point,a.point),a.dir):dot(a.dir,b.dir);
 };
 const mateResidual=(p:Prepared,x:Float64Array,out:Float64Array,at:number)=>{
  const [a,b,s,v]=p.frames.map(f=>framed(f,x));
  const put=(...values:number[])=>values.forEach((v,i)=>{out[at+i]=v;});
  switch(p.shape){
   case 'plane':put(...add(a.d,scale(b.d,p.sign)),held(p,dot(sub(b.p,a.p),a.d)));break;
   case 'axis':put(...cross(a.d,b.d),...cross(sub(b.p,a.p),a.d));break;
   case 'circle':put(...cross(a.d,b.d),...sub(b.p,a.p));break;
   case 'angle':put(held(p,dot(a.d,b.d)));break;
   case 'revolute':{
    const turn=turnNear(signedTurn(s.d,v.d,a.d),p.active??(p.lo+p.hi)/2);
    put(...sub(a.d,b.d),...sub(b.p,a.p),held(p,turn));break;
   }
   case 'slider':put(...sub(a.d,b.d),...sub(s.d,v.d),...cross(sub(b.p,a.p),a.d),held(p,dot(sub(b.p,a.p),a.d)));break;
   // a: the plane, b: the cylinder's axis, parallel to the plane at the radius on its outer side.
   case 'tangent':put(dot(b.d,a.d),dot(sub(b.p,a.p),a.d)-p.radius);break;
   case 'symmetric':{
    // b is a mirrored in s: its normal is a's reflected, and it passes through a's reflected point.
    const reflect=(v:V)=>sub(v,scale(s.d,2*dot(v,s.d))),mirrored=sub(a.p,scale(s.d,2*dot(sub(a.p,s.p),s.d)));
    put(...sub(reflect(a.d),b.d),dot(sub(b.p,mirrored),b.d));break;
   }
  }
 };
 const residual=(x:Float64Array)=>{const out=new Float64Array(m);let at=0;for(const p of list){mateResidual(p,x,out,at);at+=rowsOf(p);}return out;};
 const jacobian=(x:Float64Array)=>{
  const J=new Float64Array(m*n),h=1e-6,plus=Float64Array.from(x),minus=Float64Array.from(x);
  for(let col=0;col<n;col++){
   const body=movable[Math.floor(col/6)];
   plus[col]=x[col]+h;minus[col]=x[col]-h;
   let at=0;
   for(const p of list){
    const rows=rowsOf(p);
    if(p.frames.some(f=>f.body===body)){
     const rp=new Float64Array(rows),rm=new Float64Array(rows);mateResidual(p,plus,rp,0);mateResidual(p,minus,rm,0);
     for(let r=0;r<rows;r++)J[(at+r)*n+col]=(rp[r]-rm[r])/(2*h);
    }
    at+=rows;
   }
   plus[col]=x[col];minus[col]=x[col];
  }
  // Central differences leave rounding noise (about 1e-10 of the coordinates) where a derivative is
  // zero; damped steps would amplify it along the directions the mates leave free. Drop it.
  const floor=1e-8*Math.max(1,J.reduce((s,v)=>Math.max(s,Math.abs(v)),0));
  for(let i=0;i<J.length;i++)if(Math.abs(J[i])<floor)J[i]=0;
  return J;
 };
 const zero=new Float64Array(n),sumSq=(r:Float64Array)=>r.reduce((s,v)=>s+v*v,0),maxAbs=(r:Float64Array)=>r.reduce((s,v)=>Math.max(s,Math.abs(v)),0);
 // Damped Gauss-Newton (Levenberg-Marquardt) from the constructive placement.
 const descend=()=>{
 let r=residual(zero),lambda=1e-3;
 for(let iteration=0;iteration<200&&n&&maxAbs(r)>TOLERANCE*1e-2;iteration++){
  const J=jacobian(zero),A=new Float64Array(n*n),g=new Float64Array(n);
  for(let i=0;i<m;i++){const ri=r[i];if(!ri&&!J.subarray(i*n,(i+1)*n).some(Boolean))continue;for(let a=0;a<n;a++){const ja=J[i*n+a];if(!ja)continue;g[a]+=ja*ri;for(let b=0;b<n;b++)A[a*n+b]+=ja*J[i*n+b];}}
  let improved=false;
  // First the plain Gauss-Newton step (the smallest one that solves the linearised mates: a tiny
  // Tikhonov term only steadies the free directions); damped steps only when it does not help, as
  // damping trades one mate's error for another's where bodies are far apart.
  const steady=1e-10*Math.max(1,...Array.from({length:n},(_,i)=>A[i*n+i]));
  for(let attempt=-1;attempt<20&&!improved;attempt++){
   const D=Float64Array.from(A);for(let i=0;i<n;i++)D[i*n+i]+=attempt<0?steady:lambda*(A[i*n+i]+1e-9);
   const step=solveLinear(D,g.map(v=>-v),n);
   if(!step){if(attempt>=0)lambda*=10;continue;}
   const next=residual(step);
   if(sumSq(next)<sumSq(r)){
    for(const body of movable){const i=index.get(body)!,c=centres.get(body)!;move(body,rotationVector([step[6*i],step[6*i+1],step[6*i+2]]),c,[step[6*i+3],step[6*i+4],step[6*i+5]]);centres.set(body,centre(body));}
    r=residual(zero);if(attempt>=0)lambda=Math.max(1e-12,lambda/3);improved=true;
   }else if(attempt>=0)lambda*=4;
  }
  if(!improved)break;
 }
 return r;
 };
 // Limits: solve with the ones that do not bind left out, then hold each that ends up outside at its
 // nearer bound and solve again (a bound once held stays held).
 let r=descend();
 for(let pass=0;pass<list.length;pass++){
  let binding=false;
  for(const p of list){
   if(!p.range||p.active!==undefined||!(p.shape==='plane'||p.shape==='angle'||isMotionMateKind(p.shape)))continue;
   const value=scalar(p);
   if(value<p.lo-1e-9||value>p.hi+1e-9){p.active=value<p.lo?p.lo:p.hi;binding=true;}
  }
  if(!binding)break;
  r=descend();
 }
 // Rank of the conditions at the solution: redundancy per mate and the freedom left. A limit that
 // does not bind adds nothing now and is not redundant for that.
 const J=jacobian(zero),basis:Float64Array[]=[];let redundant:AssemblyMate|undefined,at=0;
 for(const p of list){
  let added=0;
  for(let row=0;row<rowsOf(p);row++){
   const v=Float64Array.from(J.subarray((at+row)*n,(at+row+1)*n)),length=Math.sqrt(sumSq(v));
   if(length<1e-9)continue;
   for(const b of basis){let d=0;for(let i=0;i<n;i++)d+=v[i]*b[i];for(let i=0;i<n;i++)v[i]-=d*b[i];}
   const rest=Math.sqrt(sumSq(v));
   if(rest>1e-6*length){for(let i=0;i<n;i++)v[i]/=rest;basis.push(v);added++;}
  }
  if(!added&&!p.range&&!redundant)redundant=p.mate;
  at+=rowsOf(p);
 }
 return {motions,residual:maxAbs(r),freedom:n-basis.length,redundant};
}

/** Text for a solve (the mate command's output). */
export function formatMateSolution(doc:CadDocument,mates:readonly AssemblyMate[],solution:MateSolution):string{
 const name=(id:string)=>doc.nodes[id]?.name??id;
 const lines=[t`${mates.length} mates hold; ${solution.placements.length} bodies moved${solution.placements.length?`: ${solution.placements.map(p=>name(p.id)).join(', ')}`:''}.`];
 if(solution.grounded.length)lines.push(t`Stayed in place: ${solution.grounded.map(name).join(', ')}.`);
 lines.push(solution.freedom?t`${solution.freedom} degrees of freedom are left (the mates do not fix every moved body completely).`:t('Every moved body is fully placed.'));
 return lines.join('\n');
}
/** Text listing of the mates. */
export function listMates(doc:CadDocument):string{
 const mates=doc.assembly?.mates??[];
 if(!mates.length)return t('No mates. Add one with mate coincident|concentric|distance|angle|tangent|edge-coincident|symmetric; list a body\'s faces with mate faces "body".');
 const name=(id:string)=>doc.nodes[id]?.name??id,grounded=doc.assembly?.grounded??[];
 const value=(m:AssemblyMate)=>m.kind==='distance'&&m.min===undefined?` ${+m.distance!.toFixed(6)} mm`:mateValue(m)?` ${mateValue(m)}`:'';
 return [...mates.map((m,i)=>`${i+1}. ${t(m.kind)}${value(m)}${m.aligned?t(' (aligned)'):''}: ${name(m.a.body)} ${mateSideName(m.a)} – ${name(m.b.body)} ${mateSideName(m.b)}${m.plane?t` about ${name(m.plane.body)} ${m.plane.face}`:''}  ${m.id}`),
  ...(grounded.length?[t`Grounded: ${grounded.map(name).join(', ')}.`]:[])].join('\n');
}

/** The mateable faces of a body, numbered as `mate` accepts them (1-based, in kernel order). */
export function formatMateFaces(body:MateBodyFaces):string{
 const point=(p:readonly number[])=>`[${p.map(v=>+v.toFixed(4)).join(', ')}]`;
 return [t`${body.name} (${body.id}): ${body.faces.length} faces${body.unnamed?t`, ${body.unnamed} without a stable name`:''}`,...body.faces.map((f,i)=>`  ${i+1}: ${f.name} · ${f.surface} · ${+f.area.toFixed(3)} mm² · ${f.axis?t`axis ${point(f.axis.origin)} ${point(f.axis.direction)}`:t`normal ${point(f.normal)} at ${point(f.point)}`}`)].join('\n');
}
