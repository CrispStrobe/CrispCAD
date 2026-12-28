// SPDX-License-Identifier: BSD-3-Clause
// Ready to print (P29): put a face of a body on the bed, and split a body that is too large for the bed into
// pieces that fit, with holes for alignment pins at every joint (at least two per pair of pieces) and the pins
// themselves as bodies to print. Both are one Undo step and use only existing node kinds (transforms, split,
// cylinder, subtract), so no document version is needed.
//
//   lay-flat ["name"|id] <x|-x|y|-y|z|-z|X,Y,Z>
//     The direction (world) out of the face that should lie on the bed: the body turns about its middle so
//     that this direction points down, then drops onto the bed.
//   fit-bed ["name"|id] [bed X,Y,Z] [pin <diameter>] [pin-length <mm>] [clearance <mm>] [wall <mm>] [no-pins]
//
// A host supplies the evaluated meshes (world millimetres); the rest is plain geometry here. Original code.
import {t} from './i18n.js';
import {identityTransform,newId} from './document.js';
import type {CadDocument,SolidNode,Transform,Vec3} from './document.js';
import {rotatePoint} from './simulation.js';
import type {CadSession} from './session.js';
import {commandNumber,commandTokens} from './command-arguments.js';
import {uniqueObjectName} from './fragments.js';
import {upgradeModelFeatures} from './session.js';
import {SPLIT_DOCUMENT_VERSION} from './split.js';

/** The evaluated meshes, in world millimetres. */
export interface PrintMesh {readonly id:string;readonly positions:ArrayLike<number>;readonly indices:ArrayLike<number>;readonly reference?:boolean;readonly hole?:boolean}
export interface PrintHost {evaluate(document:CadDocument,signal?:AbortSignal):Promise<{readonly bodies:readonly PrintMesh[]}>}

/** The bed most printers of this size have (the printability check's default). */
export const DEFAULT_BED_MM:Vec3=[220,220,250];
/** Pins: diameter and length (mm); the hole is the pin plus the clearance on the diameter. */
export const DEFAULT_PIN_MM=4,DEFAULT_PIN_LENGTH_MM=12;
/** Diameter clearance of a pin in its hole. 0.3 mm is what a Brick pin hole needed on the owner's printer (PLAN.md P28:
 * 4.8 mm pin, best bore 5.1 mm as modelled); printer profiles (P28) are to replace it. */
export const DEFAULT_PIN_CLEARANCE_MM=0.3;
/** Material kept around a pin hole, and from the edge of a piece (mm). */
export const DEFAULT_PIN_WALL_MM=1.6;
/** Room left at each side of the bed (mm). */
const BED_MARGIN_MM=2;
const MAX_PIECES=64;

const quote=(value:string)=>/^[A-Za-z0-9_-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const fmt=(value:number,digits=1)=>String(Number(value.toFixed(digits))+0);
const sub=(a:readonly number[],b:readonly number[]):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:readonly number[],b:readonly number[]):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(a:readonly number[]):Vec3=>{const l=Math.hypot(a[0],a[1],a[2]);return [a[0]/l,a[1]/l,a[2]/l];};
type Mat=[number,number,number,number,number,number,number,number,number];
const apply=(m:Mat,p:readonly number[]):Vec3=>[m[0]*p[0]+m[1]*p[1]+m[2]*p[2],m[3]*p[0]+m[4]*p[1]+m[5]*p[2],m[6]*p[0]+m[7]*p[1]+m[8]*p[2]];
const multiply=(a:Mat,b:Mat):Mat=>[0,1,2].flatMap(r=>[0,1,2].map(c=>a[r*3]*b[c]+a[r*3+1]*b[3+c]+a[r*3+2]*b[6+c])) as Mat;
/** The rotation of an Euler XYZ transform (degrees; X first, about world axes), as a matrix. */
function eulerMatrix(rotation:Vec3):Mat{
 const columns=[[1,0,0],[0,1,0],[0,0,1]].map(axis=>rotatePoint(axis as Vec3,rotation));
 return [columns[0][0],columns[1][0],columns[2][0],columns[0][1],columns[1][1],columns[2][1],columns[0][2],columns[1][2],columns[2][2]];
}
/** Euler XYZ angles (degrees) of a rotation matrix R = Rz·Ry·Rx. */
export function matrixEuler(m:Mat):Vec3{
 const sy=-m[6],cy=Math.hypot(m[0],m[3]),deg=(r:number)=>{const d=r*180/Math.PI,rounded=Math.round(d*1e6)/1e6;return Math.abs(rounded)<1e-9?0:rounded;};
 if(cy>1e-9)return [deg(Math.atan2(m[7],m[8])),deg(Math.atan2(sy,cy)),deg(Math.atan2(m[3],m[0]))];
 return [0,deg(Math.atan2(sy,cy)),deg(Math.atan2(-m[1],m[4]))];
}
/** The smallest rotation that turns unit `from` into unit `to`. */
function rotationBetween(from:Vec3,to:Vec3):Mat{
 const c=Math.max(-1,Math.min(1,dot(from,to)));
 if(c>1-1e-12)return [1,0,0,0,1,0,0,0,1];
 let axis=cross(from,to);
 if(Math.hypot(...axis)<1e-9)axis=Math.abs(from[0])<.9?cross(from,[1,0,0]):cross(from,[0,1,0]);
 const [x,y,z]=unit(axis),a=Math.acos(c),s=Math.sin(a),k=1-Math.cos(a),cs=Math.cos(a);
 return [k*x*x+cs,k*x*y-s*z,k*x*z+s*y,k*x*y+s*z,k*y*y+cs,k*y*z-s*x,k*x*z-s*y,k*y*z+s*x,k*z*z+cs];
}
/** `x`, `-z` or `X,Y,Z` as a unit direction. */
export function parseDirection(text:string):Vec3{
 const word=text.trim().toLowerCase(),axis=/^([+-]?)([xyz])$/.exec(word);
 if(axis){const d:Vec3=[0,0,0];d['xyz'.indexOf(axis[2])]=axis[1]==='-'?-1:1;return d;}
 const parts=word.split(',').map(Number);
 if(parts.length!==3||!parts.every(Number.isFinite)||!(Math.hypot(...parts)>1e-9))throw new Error(t('Give the direction as x, -z or X,Y,Z.'));
 return unit(parts);
}
const formatDirection=(d:readonly number[])=>{for(let i=0;i<3;i++)if(Math.abs(Math.abs(d[i])-1)<1e-9)return (d[i]<0?'-':'')+'xyz'[i];return d.map(v=>fmt(v,6)).join(',');};
function oneRoot(session:CadSession,word:string|undefined):string{
 const doc=session.state.document;
 if(word!==undefined){const matches=doc.roots.includes(word)?[word]:doc.roots.filter(id=>doc.nodes[id].name===word);if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${word}`);return matches[0];}
 const selected=session.state.selection.filter(id=>doc.roots.includes(id));
 if(selected.length!==1)throw new Error(t('Select one top-level body.'));
 return selected[0];
}
const looksLikeDirection=(word:string)=>/^[+-]?[xyz]$/i.test(word)||word.split(',').length===3;
function meshOf(result:{bodies:readonly PrintMesh[]},id:string,name:string):PrintMesh{
 const mesh=result.bodies.find(b=>b.id===id);
 if(!mesh||!mesh.indices.length)throw new Error(t`${name} has no evaluated geometry.`);
 return mesh;
}
function boundsOf(points:ArrayLike<number>):{min:Vec3;max:Vec3}{
 const min:Vec3=[Infinity,Infinity,Infinity],max:Vec3=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<points.length;i++){const k=i%3;if(points[i]<min[k])min[k]=points[i];if(points[i]>max[k])max[k]=points[i];}
 return {min,max};
}

// ---- lay-flat -------------------------------------------------------------------------------------------

export interface LayFlatCommand {readonly body:string;readonly direction:Vec3;readonly invocation:string}
export function parseLayFlatCommand(session:CadSession,tail:string):LayFlatCommand{
 const tokens=commandTokens(tail),usage=t('Usage: lay-flat ["name"|id] <x|-x|y|-y|z|-z|X,Y,Z>.');
 if(!tokens.length||tokens.length>2)throw new Error(usage);
 const named=tokens.length===2||tokens[0].quoted||!looksLikeDirection(tokens[0].value);
 const body=oneRoot(session,named?tokens[0].value:undefined),word=tokens[named?1:0]?.value;
 if(word===undefined)throw new Error(usage);
 const node=session.state.document.nodes[body];
 if(node.reference)throw new Error(t`${node.name} is a reference and is not printed.`);
 const direction=parseDirection(word);
 return {body,direction,invocation:`lay-flat ${quote(node.name)} ${formatDirection(direction)}`};
}
export interface LayFlatResult {readonly output:string;readonly contactMm2:number;readonly transform:Transform}
/** The body's transform after turning `direction` down about the body's middle and dropping it onto the bed, and the
 * area that then lies on the bed. Pure: `world` is the body's evaluated mesh. */
export function layFlatTransform(node:SolidNode,world:PrintMesh,direction:Vec3):{transform:Transform;contactMm2:number;turnedDeg:number}{
 const q=rotationBetween(unit(direction),[0,0,-1]),{min,max}=boundsOf(world.positions),pivot:Vec3=[(min[0]+max[0])/2,(min[1]+max[1])/2,(min[2]+max[2])/2];
 const P=world.positions,moved=new Float64Array(P.length);let low=Infinity;
 for(let i=0;i<P.length;i+=3){const p=apply(q,[P[i]-pivot[0],P[i+1]-pivot[1],P[i+2]-pivot[2]]);moved[i]=p[0]+pivot[0];moved[i+1]=p[1]+pivot[1];moved[i+2]=p[2]+pivot[2];if(moved[i+2]<low)low=moved[i+2];}
 // What touches the bed: triangles within 0.01 mm of it.
 let contact=0;const I=world.indices;
 for(let i=0;i<I.length;i+=3){
  const a=I[i]*3,b=I[i+1]*3,c=I[i+2]*3;
  if(moved[a+2]-low>.01||moved[b+2]-low>.01||moved[c+2]-low>.01)continue;
  contact+=Math.abs((moved[b]-moved[a])*(moved[c+1]-moved[a+1])-(moved[c]-moved[a])*(moved[b+1]-moved[a+1]))/2;
 }
 const position=apply(q,sub(node.transform.position,pivot)),rotation=matrixEuler(multiply(q,eulerMatrix(node.transform.rotation)));
 const turned=Math.acos(Math.max(-1,Math.min(1,(q[0]+q[4]+q[8]-1)/2)))*180/Math.PI;
 return {transform:{...node.transform,position:[position[0]+pivot[0],position[1]+pivot[1],position[2]+pivot[2]-low].map(v=>Math.abs(v)<1e-9?0:Number(v.toFixed(9))) as Vec3,rotation},contactMm2:contact,turnedDeg:turned};
}
export async function runLayFlatCommand(session:CadSession,host:PrintHost|undefined,command:LayFlatCommand,options:{signal?:AbortSignal;record?:<T>(line:string,commit:()=>T)=>T}={}):Promise<LayFlatResult>{
 if(!host)throw new Error(t('lay-flat needs evaluated geometry; run it in a host that provides it.'));
 const doc=session.state.document,revision=session.state.revision,node=doc.nodes[command.body];
 const world=meshOf(await host.evaluate(doc,options.signal),command.body,node.name);
 if(session.state.revision!==revision)throw new Error(t('The model changed meanwhile. Try again.'));
 const {transform,contactMm2,turnedDeg}=layFlatTransform(node,world,command.direction);
 const commit=()=>session.transform([{id:command.body,transform}]);
 if(options.record)options.record(command.invocation,commit);else commit();
 const lies=contactMm2<1?t`Only an edge or a point of ${node.name} touches the bed (${fmt(contactMm2,2)} mm²): choose a flat face, or the part may tip over.`
  :t`${node.name} lies on the bed with ${fmt(contactMm2)} mm².`;
 return {output:(turnedDeg<.01?t`${node.name} already had that side down; dropped onto the bed.`:t`Turned ${node.name} by ${fmt(turnedDeg)}° and dropped it onto the bed.`)+' '+lies,contactMm2,transform};
}

// ---- fit-bed: split into pieces that fit, with pins --------------------------------------------------------

export interface FitBedSettings {readonly bed:Vec3;readonly pins:boolean;readonly pinMm:number;readonly pinLengthMm:number;readonly clearanceMm:number;readonly wallMm:number}
export interface FitBedCommand {readonly body:string;readonly settings:FitBedSettings;readonly invocation:string}
export function parseFitBedCommand(session:CadSession,tail:string):FitBedCommand{
 const tokens=commandTokens(tail),usage=t('Usage: fit-bed ["name"|id] [bed X,Y,Z] [pin <diameter>] [pin-length <mm>] [clearance <mm>] [wall <mm>] [no-pins].');
 const keys=['bed','pin','pin-length','clearance','wall','no-pins'];
 let i=0,word:string|undefined;
 if(tokens.length&&(tokens[0].quoted||!keys.includes(tokens[0].value.toLowerCase()))){word=tokens[0].value;i=1;}
 const body=oneRoot(session,word),node=session.state.document.nodes[body];
 if(node.reference||node.role==='hole')throw new Error(t`${node.name} is not printed: references and hole cutters are not split.`);
 let bed=[...DEFAULT_BED_MM] as Vec3,pins=true,pinMm=DEFAULT_PIN_MM,pinLengthMm=DEFAULT_PIN_LENGTH_MM,clearanceMm=DEFAULT_PIN_CLEARANCE_MM,wallMm=DEFAULT_PIN_WALL_MM;
 const number=(label:string,min:number,max:number)=>{const token=tokens[++i];if(!token)throw new Error(usage);const value=commandNumber(token.value);if(value<min||value>max)throw new Error(t`${label} must be between ${fmt(min,3)} and ${fmt(max,3)} mm.`);return value;};
 for(;i<tokens.length;i++){
  const key=tokens[i].value.toLowerCase();
  if(key==='bed'){const token=tokens[++i];const parts=token?.value.split(',').map(Number);if(!parts||parts.length!==3||!parts.every(v=>Number.isFinite(v)&&v>=20&&v<=2000))throw new Error(t('Give the bed as X,Y,Z in millimetres, each between 20 and 2000.'));bed=parts as Vec3;}
  else if(key==='pin')pinMm=number(t('Pin diameter'),1,20);
  else if(key==='pin-length')pinLengthMm=number(t('Pin length'),3,100);
  else if(key==='clearance')clearanceMm=number(t('Clearance on the diameter (mm)'),0,2);
  else if(key==='wall')wallMm=number(t('Wall'),.4,10);
  else if(key==='no-pins')pins=false;
  else throw new Error(usage);
 }
 const settings:FitBedSettings={bed,pins,pinMm,pinLengthMm,clearanceMm,wallMm};
 const parts=[`fit-bed ${quote(node.name)}`,`bed ${bed.map(v=>fmt(v,3)).join(',')}`];
 if(pins)parts.push(`pin ${fmt(pinMm,3)}`,`pin-length ${fmt(pinLengthMm,3)}`,`clearance ${fmt(clearanceMm,3)}`,`wall ${fmt(wallMm,3)}`);else parts.push('no-pins');
 return {body,settings,invocation:parts.join(' ')};
}

/** A cell of the grid of pieces: its range per axis. */
interface Cell {readonly index:readonly [number,number,number];readonly min:Vec3;readonly max:Vec3}
export interface FitBedJoint {
 readonly axis:0|1|2;readonly at:number;readonly pieces:readonly [number,number];
 /** Pin centres on the cut plane (world). */
 readonly pins:readonly Vec3[];
 /** Why there are no pins (too thin for them). */
 readonly refused?:string;
}
export interface FitBedPlan {
 readonly size:Vec3;readonly counts:readonly [number,number,number];readonly cuts:readonly (readonly number[])[];
 readonly cells:readonly Cell[];readonly joints:readonly FitBedJoint[];
 /** Set when turning the body about Z makes it fit the bed without cutting (P29b). */
 readonly turnedZDeg?:number;
}
/** 2D convex hull (Andrew's monotone chain) of mesh XY vertices, for fast bed-rotation checks. */
function xyHull(positions:ArrayLike<number>):[number,number][]{
 const pts:[number,number][]=[];
 for(let i=0;i<positions.length;i+=3)pts.push([positions[i],positions[i+1]]);
 if(pts.length<=3)return pts;
 pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const cross2=(o:[number,number],a:[number,number],b:[number,number])=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
 const lower:[number,number][]=[],upper:[number,number][]=[];
 for(const p of pts){while(lower.length>=2&&cross2(lower[lower.length-2],lower[lower.length-1],p)<=0)lower.pop();lower.push(p);}
 for(let i=pts.length-1;i>=0;i--){const p=pts[i];while(upper.length>=2&&cross2(upper[upper.length-2],upper[upper.length-1],p)<=0)upper.pop();upper.push(p);}
 lower.pop();upper.pop();
 return lower.concat(upper);
}
/** Returns a Z rotation angle (degrees, 0..180) that fits `world` inside `bed` without cutting, or undefined. */
export function findBedRotationZ(world:PrintMesh,bed:Vec3):number|undefined{
 const {min,max}=boundsOf(world.positions);
 const limX=bed[0]-2*BED_MARGIN_MM,limY=bed[1]-2*BED_MARGIN_MM,limZ=bed[2]-2*BED_MARGIN_MM;
 if(max[2]-min[2]>limZ+1e-6)return undefined;
 const hull=xyHull(world.positions);
 if(!hull.length)return undefined;
 const marginAt=(deg:number)=>{
  const r=deg*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const [x,y] of hull){const rx=x*c-y*s,ry=x*s+y*c;if(rx<x0)x0=rx;if(rx>x1)x1=rx;if(ry<y0)y0=ry;if(ry>y1)y1=ry;}
  return Math.min(limX-(x1-x0),limY-(y1-y0));
 };
 let bestDeg:number|undefined,bestMargin=-1e-6;
 for(let d=1;d<180;d++){const m=marginAt(d);if(m>bestMargin){bestMargin=m;bestDeg=d;}}
 if(bestDeg===undefined)return undefined;
 // Refine to 0.1° around the best integer degree.
 const base=bestDeg;
 for(let k=-9;k<=9;k++){const d=base+k*0.1;if(d<=0||d>=180)continue;const m=marginAt(d);if(m>bestMargin){bestMargin=m;bestDeg=d;}}
 return Math.round(bestDeg*10)/10;
}
/** Transform that turns `node` by `deg` degrees about Z around its bounding-box centre. */
export function turnToFitBedTransform(node:SolidNode,world:PrintMesh,deg:number):Transform{
 const r=deg*Math.PI/180,c=Math.cos(r),s=Math.sin(r),q:Mat=[c,-s,0,s,c,0,0,0,1];
 const {min,max}=boundsOf(world.positions),pivot:Vec3=[(min[0]+max[0])/2,(min[1]+max[1])/2,(min[2]+max[2])/2];
 const pos=apply(q,sub(node.transform.position,pivot)),rotation=matrixEuler(multiply(q,eulerMatrix(node.transform.rotation)));
 return {...node.transform,position:[pos[0]+pivot[0],pos[1]+pivot[1],pos[2]+pivot[2]].map(v=>Math.abs(v)<1e-9?0:Number(v.toFixed(9))) as Vec3,rotation};
}
/** Section of a closed mesh at an axis plane: its segments in the other two coordinates. */
function section(mesh:PrintMesh,axis:0|1|2,at:number):[number,number,number,number][]{
 const [u,v]=[0,1,2].filter(k=>k!==axis),P=mesh.positions,I=mesh.indices,out:[number,number,number,number][]=[];
 for(let i=0;i<I.length;i+=3){
  const pts=[I[i],I[i+1],I[i+2]].map(j=>[P[j*3],P[j*3+1],P[j*3+2]]),d=pts.map(p=>p[axis]-at),hits:number[][]=[];
  for(let k=0;k<3;k++){const a=d[k],b=d[(k+1)%3];if((a<0&&b>=0)||(a>=0&&b<0)){const s=a/(a-b),p=pts[k],q=pts[(k+1)%3];hits.push([p[u]+(q[u]-p[u])*s,p[v]+(q[v]-p[v])*s]);}}
  if(hits.length===2)out.push([hits[0][0],hits[0][1],hits[1][0],hits[1][1]]);
 }
 return out;
}
function segmentDistance(x:number,y:number,[ax,ay,bx,by]:readonly number[]):number{
 const dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy,s=l?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/l)):0;
 return Math.hypot(x-ax-s*dx,y-ay-s*dy);
}
/** Pin places on one joint: inside the material, `keep` from every edge of the section and of the cell, at least two
 * and as far apart as can be; one more per 80 mm of the longest span, at most six. Undefined if two do not fit. */
export function pinPlaces(segments:readonly (readonly number[])[],rect:{min:[number,number];max:[number,number]},keep:number,apart:number):[number,number][]|undefined{
 const w=rect.max[0]-rect.min[0]-2*keep,h=rect.max[1]-rect.min[1]-2*keep;
 if(w<0||h<0||!segments.length)return undefined;
 const spread=Math.max(w,1e-6)*Math.max(h,1e-6),step=Math.max(Math.sqrt(spread/40000),Math.min(Math.sqrt(spread/1600),keep/2),.1),candidates:[number,number][]=[],depths:number[]=[];
 for(let x=rect.min[0]+keep;x<=rect.max[0]-keep+1e-9;x+=step)for(let y=rect.min[1]+keep;y<=rect.max[1]-keep+1e-9;y+=step){
  // Inside: a ray to +x crosses the section an odd number of times.
  let crossings=0;for(const [ax,ay,bx,by] of segments)if((ay>y)!==(by>y)&&x<ax+(y-ay)*(bx-ax)/(by-ay))crossings++;
  if(crossings%2===0)continue;
  const depth=Math.min(...segments.map(s=>segmentDistance(x,y,s)),x-rect.min[0],rect.max[0]-x,y-rect.min[1],rect.max[1]-y);
  if(depth<keep)continue;
  candidates.push([x,y]);depths.push(depth);
 }
 if(candidates.length<2)return undefined;
 // Pins sit deep in the material where they can: the deeper half of the places that fit, when two of those are far enough apart.
 const deepest=Math.max(...depths),deep=candidates.filter((_,i)=>depths[i]>=keep+(deepest-keep)/2);
 const reach=(list:readonly [number,number][])=>{let most=0;for(let i=0;i<list.length;i+=Math.ceil(list.length/200))for(let j=0;j<list.length;j+=Math.ceil(list.length/200))most=Math.max(most,Math.hypot(list[i][0]-list[j][0],list[i][1]-list[j][1]));return most;};
 if(deep.length>=2&&reach(deep)>=apart)candidates.splice(0,candidates.length,...deep);
 // The farthest pair, then farthest-point picks while the span asks for more.
 let best:[number,number]=[0,1],far=-1;
 const sample=candidates.length>1500?candidates.filter((_,i)=>i%Math.ceil(candidates.length/1500)===0):candidates;
 for(let i=0;i<sample.length;i++)for(let j=i+1;j<sample.length;j++){const d=Math.hypot(sample[i][0]-sample[j][0],sample[i][1]-sample[j][1]);if(d>far){far=d;best=[i,j];}}
 if(far<apart)return undefined;
 const chosen=[sample[best[0]],sample[best[1]]],count=Math.min(6,2+Math.floor(far/80));
 while(chosen.length<count){
  let pick:[number,number]|undefined,most=-1;
  for(const c of sample){const d=Math.min(...chosen.map(p=>Math.hypot(p[0]-c[0],p[1]-c[1])));if(d>most){most=d;pick=c;}}
  if(!pick||most<Math.max(apart,40))break;chosen.push(pick);
 }
 return chosen;
}
/** Does any material of a closed mesh lie in the box (a triangle crossing it, or the box inside the mesh)? */
function hasMaterial(mesh:PrintMesh,min:Vec3,max:Vec3):boolean{
 const P=mesh.positions,I=mesh.indices,inside=(p:readonly number[])=>p.every((v,k)=>v>min[k]+1e-6&&v<max[k]-1e-6);
 for(let i=0;i<I.length;i+=3){
  let poly=[I[i],I[i+1],I[i+2]].map(j=>[P[j*3],P[j*3+1],P[j*3+2]]);
  if(poly.some(inside))return true;
  // Clip the triangle by the six faces of the box; something left with area means it crosses the box.
  for(let k=0;k<3&&poly.length;k++)for(const [limit,sign] of [[min[k],1],[max[k],-1]] as const){
   const next:number[][]=[];
   for(let a=0;a<poly.length;a++){const p=poly[a],q=poly[(a+1)%poly.length],dp=(p[k]-limit)*sign,dq=(q[k]-limit)*sign;
    if(dp>=0)next.push(p);if((dp>=0)!==(dq>=0)){const s=dp/(dp-dq);next.push(p.map((v,j)=>v+(q[j]-v)*s));}}
   poly=next;
  }
  if(poly.length>=3){let area=0;for(let a=1;a+1<poly.length;a++)area+=Math.hypot(...cross(sub(poly[a],poly[0]),sub(poly[a+1],poly[0])));if(area>1e-6)return true;}
 }
 // No surface in the box: it is all inside or all outside. Ray parity from its middle along +x.
 const c=min.map((v,k)=>(v+max[k])/2);let crossings=0;
 for(let i=0;i<I.length;i+=3){
  const [a,b,d]=[I[i],I[i+1],I[i+2]].map(j=>[P[j*3],P[j*3+1],P[j*3+2]]);
  // Project on YZ and test the point; count triangles in front (+x).
  const det=(b[1]-a[1])*(d[2]-a[2])-(d[1]-a[1])*(b[2]-a[2]);if(Math.abs(det)<1e-12)continue;
  const s=((c[1]-a[1])*(d[2]-a[2])-(d[1]-a[1])*(c[2]-a[2]))/det,r=((b[1]-a[1])*(c[2]-a[2])-(c[1]-a[1])*(b[2]-a[2]))/det;
  if(s<0||r<0||s+r>1)continue;
  if(a[0]+s*(b[0]-a[0])+r*(d[0]-a[0])>c[0])crossings++;
 }
 return crossings%2===1;
}
/** How the body is cut and where the pins go. Pure: `world` is the body's evaluated mesh. */
export function planFitBed(world:PrintMesh,settings:FitBedSettings):FitBedPlan{
 const {min,max}=boundsOf(world.positions),size=sub(max,min) as Vec3;
 const counts=[0,1,2].map(k=>Math.max(1,Math.ceil((size[k]-1e-6)/(settings.bed[k]-2*BED_MARGIN_MM)))) as [number,number,number];
 if(counts[0]*counts[1]*counts[2]>MAX_PIECES)throw new Error(t`Splitting into more than ${MAX_PIECES} pieces is refused: the body is ${size.map(v=>fmt(v)).join(' × ')} mm for a ${settings.bed.map(v=>fmt(v)).join(' × ')} mm bed.`);
 const cuts=[0,1,2].map(k=>Array.from({length:counts[k]-1},(_,i)=>min[k]+size[k]*(i+1)/counts[k]));
 const edges=(k:number)=>[min[k],...cuts[k],max[k]];
 const cells:Cell[]=[],at=new Map<string,number>();
 for(let i=0;i<counts[0];i++)for(let j=0;j<counts[1];j++)for(let l=0;l<counts[2];l++){
  const index=[i,j,l] as [number,number,number],lo=index.map((n,k)=>edges(k)[n]) as Vec3,hi=index.map((n,k)=>edges(k)[n+1]) as Vec3;
  if(!hasMaterial(world,lo,hi))continue;
  at.set(index.join(),cells.length);cells.push({index,min:lo,max:hi});
 }
 const joints:FitBedJoint[]=[],keep=(settings.pinMm+settings.clearanceMm)/2+settings.wallMm;
 for(let a=0;a<cells.length;a++)for(const axis of [0,1,2] as const){
  const next=[...cells[a].index] as [number,number,number];next[axis]++;const b=at.get(next.join());if(b===undefined)continue;
  const plane=cells[a].max[axis],[u,v]=[0,1,2].filter(k=>k!==axis),segments=section(world,axis,plane);
  if(!segments.length)continue;// the pieces do not touch there
  const base={axis,at:plane,pieces:[a,b] as [number,number]};
  if(!settings.pins){joints.push({...base,pins:[]});continue;}
  const places=pinPlaces(segments,{min:[cells[a].min[u],cells[a].min[v]],max:[cells[a].max[u],cells[a].max[v]]},keep,settings.pinMm+settings.clearanceMm+2*settings.wallMm);
  if(!places){joints.push({...base,pins:[],refused:t`No room for two pins of ${fmt(settings.pinMm)} mm at ${'xyz'[axis]} = ${fmt(plane)}: the joint needs material ${fmt(2*keep)} mm wide around each pin. Glue it, or choose thinner pins.`});continue;}
  joints.push({...base,pins:places.map(([p,q])=>{const point:Vec3=[0,0,0];point[axis]=plane;point[u]=p;point[v]=q;return point;})});
 }
 return {size,counts,cuts,cells,joints};
}

const CUTTER_SEGMENTS=32;
/** The split chain, holes and pins of a plan, as nodes in `doc` (one edit). Returns the pieces and pins. */
export function applyFitBedPlan(doc:CadDocument,body:string,plan:FitBedPlan,settings:FitBedSettings):{pieces:string[];pins:string[]}{
 const node=doc.nodes[body],index=doc.roots.indexOf(body);
 if(index<0||!node||node.reference)throw new Error(t('Select one top-level body.'));
 if(doc.joints?.some(j=>j.bodyA===body||j.bodyB===body))throw new Error(t('Detach this body’s joints before splitting it'));
 if(doc.tracers?.some(trace=>trace.bodyId===body))throw new Error(t('Remove this body’s motion tracers before splitting it'));
 upgradeModelFeatures(doc,SPLIT_DOCUMENT_VERSION);
 const physics=node.physics,names=new Set(doc.roots.map(id=>doc.nodes[id].name));
 const copyPhysics=()=>physics?{physics:structuredClone(physics)}:{};
 const pieces:string[]=[],pins:string[]=[];
 const total=plan.cells.length;
 plan.cells.forEach((cell,n)=>{
  // One side of each inner cut plane, innermost first.
  let source=body;
  for(const k of [0,1,2]){
   const i=cell.index[k];
   for(const [side,offset] of [['positive',i>0?plan.cuts[k][i-1]:undefined],['negative',i<plan.counts[k]-1?plan.cuts[k][i]:undefined]] as const){
    if(offset===undefined)continue;
    const id=newId(),normal:Vec3=[0,0,0];normal[k]=1;
    doc.nodes[id]={id,kind:'split',splitVersion:1,source,normal,offset:Number(offset.toFixed(6)),side,name:t`${node.name} cut`,color:node.color,transform:identityTransform(),...copyPhysics()} as SolidNode;
    source=id;
   }
  }
  const name=uniqueObjectName(t`${node.name}, piece ${n+1} of ${total}`,names);names.add(name);
  // Pin holes on every joint of this piece: a cylinder through the plane, as deep as half a pin and a little more.
  const holes=plan.joints.filter(j=>j.pieces.includes(n)).flatMap(j=>j.pins.map(p=>({axis:j.axis,p})));
  if(!holes.length){doc.nodes[source].name=name;pieces.push(source);return;}
  const cutters=holes.map(({axis,p})=>{
   const id=newId(),depth=settings.pinLengthMm/2+.5;
   doc.nodes[id]={id,kind:'cylinder',radius:(settings.pinMm+settings.clearanceMm)/2,height:2*depth,segments:CUTTER_SEGMENTS,name:t`Pin hole`,color:node.color,
    transform:{position:[...p] as Vec3,rotation:axis===0?[0,90,0]:axis===1?[90,0,0]:[0,0,0],scale:[1,1,1]},...copyPhysics()} as SolidNode;
   return id;
  });
  const id=newId();
  doc.nodes[id]={id,kind:'boolean',operation:'subtract',inputs:[source,...cutters],name,color:node.color,transform:identityTransform(),...copyPhysics()} as SolidNode;
  pieces.push(id);
 });
 // The pins, lying along X beside the model (printed lying down, they are strongest).
 const count=plan.joints.reduce((n,j)=>n+j.pins.length,0),{min,max}=plan.cells.reduce((box,c)=>({min:box.min.map((v,k)=>Math.min(v,c.min[k])) as Vec3,max:box.max.map((v,k)=>Math.max(v,c.max[k])) as Vec3}),{min:[Infinity,Infinity,Infinity] as Vec3,max:[-Infinity,-Infinity,-Infinity] as Vec3});
 for(let i=0;i<count;i++){
  const id=newId(),name=uniqueObjectName(t`Pin ${i+1} of ${count}`,names);names.add(name);
  doc.nodes[id]={id,kind:'cylinder',radius:settings.pinMm/2,height:settings.pinLengthMm,segments:CUTTER_SEGMENTS,name,color:node.color,
   transform:{position:[min[0]+settings.pinLengthMm/2+(i%8)*(settings.pinLengthMm+4),max[1]+10+Math.floor(i/8)*(settings.pinMm+4),settings.pinMm/2],rotation:[0,90,0],scale:[1,1,1]},...copyPhysics()} as SolidNode;
  pins.push(id);
 }
 doc.roots.splice(index,1,...pieces,...pins);
 return {pieces,pins};
}

export function formatFitBedPlan(name:string,plan:FitBedPlan,settings:FitBedSettings):string{
 const lines=[t`${name} (${plan.size.map(v=>fmt(v)).join(' × ')} mm) in ${plan.cells.length} pieces for a ${settings.bed.map(v=>fmt(v)).join(' × ')} mm bed:`];
 plan.cells.forEach((c,i)=>lines.push('  '+t`Piece ${i+1}: ${c.max.map((v,k)=>fmt(v-c.min[k])).join(' × ')} mm at most`));
 for(const j of plan.joints){
  const where=`${'xyz'[j.axis]} = ${fmt(j.at)}`;
  if(j.refused)lines.push('  '+j.refused);
  else if(!settings.pins)lines.push('  '+t`Joint of pieces ${j.pieces[0]+1} and ${j.pieces[1]+1} at ${where}: no pins (glue it).`);
  else lines.push('  '+t`Joint of pieces ${j.pieces[0]+1} and ${j.pieces[1]+1} at ${where}: ${j.pins.length} pins at ${j.pins.map(p=>'('+p.map(v=>fmt(v)).join(', ')+')').join(', ')}.`);
 }
 const pins=plan.joints.reduce((n,j)=>n+j.pins.length,0);
 if(pins)lines.push(t`${pins} pins of ${fmt(settings.pinMm)} × ${fmt(settings.pinLengthMm)} mm to print lying down; holes ${fmt(settings.pinMm+settings.clearanceMm,2)} mm (clearance ${fmt(settings.clearanceMm,2)} mm on the diameter, measured for a Brick pin hole on the owner's printer; change it with clearance), ${fmt(settings.pinLengthMm/2+.5)} mm deep.`);
 return lines.join('\n');
}
export async function runFitBedCommand(session:CadSession,host:PrintHost|undefined,command:FitBedCommand,options:{signal?:AbortSignal;record?:<T>(line:string,commit:()=>T)=>T}={}):Promise<{output:string;plan:FitBedPlan;pieces:string[];pins:string[];turnedZDeg?:number}>{
 if(!host)throw new Error(t('fit-bed needs evaluated geometry; run it in a host that provides it.'));
 const doc=session.state.document,revision=session.state.revision,node=doc.nodes[command.body];
 const world=meshOf(await host.evaluate(doc,options.signal),command.body,node.name);
 const plan=planFitBed(world,command.settings);
 if(plan.cells.length<=1)return {output:t`${node.name} (${plan.size.map(v=>fmt(v)).join(' × ')} mm) fits the ${command.settings.bed.map(v=>fmt(v)).join(' × ')} mm bed as it lies; nothing to split.`,plan,pieces:[],pins:[]};
 // Check if turning the body about Z fits the bed in one piece before cutting (P29b).
 const turnedZDeg=findBedRotationZ(world,command.settings.bed);
 if(turnedZDeg!==undefined){
  if(session.state.revision!==revision)throw new Error(t('The model changed meanwhile. Try again.'));
  const transform=turnToFitBedTransform(node,world,turnedZDeg);
  const commit=()=>session.transform([{id:command.body,transform}]);
  if(options.record)options.record(command.invocation,commit);else commit();
  return {output:t`${node.name} (${plan.size.map(v=>fmt(v)).join(' × ')} mm) fits the ${command.settings.bed.map(v=>fmt(v)).join(' × ')} mm bed when turned ${fmt(turnedZDeg)}° about Z; nothing to split.`,plan:{...plan,counts:[1,1,1],cuts:[[],[],[]],cells:[],joints:[],turnedZDeg},pieces:[],pins:[],turnedZDeg};
 }
 // Built first on a copy: every piece must have material.
 const trial=structuredClone(doc) as CadDocument;const made=applyFitBedPlan(trial,command.body,plan,command.settings);
 const built=await host.evaluate(trial,options.signal);
 const empty=made.pieces.filter(id=>!built.bodies.find(b=>b.id===id)?.indices.length);
 if(empty.length)throw new Error(t`Not split: ${empty.length} pieces would be empty.`);
 if(session.state.revision!==revision)throw new Error(t('The model changed meanwhile. Try again.'));
 let result={pieces:[] as string[],pins:[] as string[]};
 const commit=()=>session.editAssembly('Split to fit the bed',draft=>{result=applyFitBedPlan(draft,command.body,plan,command.settings);});
 if(options.record)options.record(command.invocation,commit);else commit();
 return {output:formatFitBedPlan(node.name,plan,command.settings),plan,...result};
}

// ---- arrange --------------------------------------------------------------------------------------------

export interface ArrangeSettings {readonly bed:[number,number];readonly gapMm:number;readonly marginMm:number;readonly allowRotate:boolean;readonly plateSpacingMm:number}
export interface ArrangePlacement {readonly id:string;readonly name:string;readonly plate:number;readonly x:number;readonly y:number;readonly width:number;readonly depth:number;readonly height:number;readonly rotated90:boolean;readonly transform:Transform}
export interface ArrangePlateSummary {readonly plate:number;readonly bodies:readonly string[];readonly names:readonly string[];readonly usedWidthMm:number;readonly usedDepthMm:number;readonly utilization:number;readonly centerXMm:number}
export interface ArrangePlan {readonly plates:readonly ArrangePlateSummary[];readonly placements:readonly ArrangePlacement[]}
export interface ArrangeCommand {readonly bodies?:readonly string[];readonly settings:ArrangeSettings;readonly invocation:string}

export const DEFAULT_ARRANGE_GAP_MM=4,DEFAULT_ARRANGE_MARGIN_MM=4,DEFAULT_PLATE_SPACING_MM=20;
const RZ90:Mat=[0,-1,0,1,0,0,0,0,1];

/** Infer a default build-plate footprint [X, Y] in mm from the document's active printer profile name. */
export function defaultBedForDocument(doc:CadDocument):[number,number]{
 const activeId=doc.printers?.active;
 const name=activeId?doc.printers?.profiles.find(p=>p.id===activeId)?.name.toLowerCase()??'':'';
 if(/a1\s*mini|prusa\s*mini/.test(name))return [180,180];
 if(/bambu|x1|p1[ps]|\ba1\b/.test(name))return [256,256];
 if(/mk3|mk4|core\s*one/.test(name))return [250,210];
 if(/voron\s*350/.test(name))return [350,350];
 if(/voron\s*300/.test(name))return [300,300];
 return [DEFAULT_BED_MM[0],DEFAULT_BED_MM[1]];
}

export function parseArrangeCommand(session:CadSession,tail:string):ArrangeCommand{
 const tokens=commandTokens(tail),doc=session.state.document;
 const usage=t('Usage: arrange [bodies…] [bed X,Y] [gap <mm>] [margin <mm>] [no-rotate].');
 const targets:string[]=[];
 let bed:[number,number]=defaultBedForDocument(doc),gapMm=DEFAULT_ARRANGE_GAP_MM,marginMm=DEFAULT_ARRANGE_MARGIN_MM,allowRotate=true;
 const takeNumber=(index:number,min:number,max:number)=>{if(index>=tokens.length)throw new Error(usage);const v=commandNumber(tokens[index].value);if(v<min||v>max)throw new Error(usage);return v;};
 for(let i=0;i<tokens.length;i++){
  const w=tokens[i].quoted?'':tokens[i].value.toLowerCase();
  if(w==='bed'){
   if(i+1>=tokens.length)throw new Error(usage);
   const parts=tokens[++i].value.split(',').map(Number);
   if((parts.length!==2&&parts.length!==3)||!parts.every(n=>Number.isFinite(n)&&n>=20&&n<=2000))throw new Error(t('Give the bed size as X,Y in mm (20 to 2000).'));
   bed=[parts[0],parts[1]];
  }
  else if(w==='gap')gapMm=takeNumber(++i,0,100);
  else if(w==='margin')marginMm=takeNumber(++i,0,100);
  else if(w==='no-rotate')allowRotate=false;
  else{
   const matches=doc.roots.includes(tokens[i].value)?[tokens[i].value]:doc.roots.filter(id=>doc.nodes[id].name===tokens[i].value);
   if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${tokens[i].value}`);
   const node=doc.nodes[matches[0]];
   if(node.reference)throw new Error(t`${node.name} is a reference and is not printed.`);
   if(!targets.includes(matches[0]))targets.push(matches[0]);
  }
 }
 if(2*marginMm>=bed[0]||2*marginMm>=bed[1])throw new Error(t('Margin leaves no room on the bed.'));
 const settings:ArrangeSettings={bed,gapMm,marginMm,allowRotate,plateSpacingMm:DEFAULT_PLATE_SPACING_MM};
 const opts=[`bed ${bed.map(v=>fmt(v)).join(',')}`,...(gapMm!==DEFAULT_ARRANGE_GAP_MM?[`gap ${fmt(gapMm)}`]:[]),...(marginMm!==DEFAULT_ARRANGE_MARGIN_MM?[`margin ${fmt(marginMm)}`]:[]),...(!allowRotate?['no-rotate']:[])];
 return {...(targets.length?{bodies:targets}:{}),settings,invocation:['arrange',...targets.map(id=>quote(doc.nodes[id].name)),...opts].join(' ')};
}

interface FreeRect {x:number;y:number;w:number;h:number}
function splitFreeRects(free:FreeRect[],used:FreeRect):FreeRect[]{
 const next:FreeRect[]=[];
 for(const r of free){
  if(used.x>=r.x+r.w-1e-9||used.x+used.w<=r.x+1e-9||used.y>=r.y+r.h-1e-9||used.y+used.h<=r.y+1e-9){next.push(r);continue;}
  if(used.x>r.x+1e-9)next.push({x:r.x,y:r.y,w:used.x-r.x,h:r.h});
  if(used.x+used.w<r.x+r.w-1e-9)next.push({x:used.x+used.w,y:r.y,w:(r.x+r.w)-(used.x+used.w),h:r.h});
  if(used.y>r.y+1e-9)next.push({x:r.x,y:r.y,w:r.w,h:used.y-r.y});
  if(used.y+used.h<r.y+r.h-1e-9)next.push({x:r.x,y:used.y+used.h,w:r.w,h:(r.y+r.h)-(used.y+used.h)});
 }
 return next.filter((a,i)=>!next.some((b,j)=>i!==j&&a.x>=b.x-1e-9&&a.y>=b.y-1e-9&&a.x+a.w<=b.x+b.w+1e-9&&a.y+a.h<=b.y+b.h+1e-9));
}

/** Pack bodies onto one or more build plates (MaxRects Best Short Side Fit), dropping every body onto Z=0. */
export function planArrangeBed(doc:CadDocument,meshes:readonly PrintMesh[],settings:ArrangeSettings,bodyIds?:readonly string[]):ArrangePlan{
 const ids=bodyIds?.length?[...bodyIds]:doc.roots.filter(id=>{const n=doc.nodes[id];return n&&!n.reference&&!n.suppressed&&n.role!=='hole';});
 const usableW=settings.bed[0]-2*settings.marginMm,usableH=settings.bed[1]-2*settings.marginMm,gap=settings.gapMm;
 const items=ids.map(id=>{
  const node=doc.nodes[id],mesh=meshes.find(m=>m.id===id);
  if(!node||!mesh||!mesh.indices.length)return undefined;
  const {min,max}=boundsOf(mesh.positions),sx=max[0]-min[0],sy=max[1]-min[1],sz=max[2]-min[2];
  const fitsNormal=sx<=usableW+1e-6&&sy<=usableH+1e-6,fitsRotated=settings.allowRotate&&sy<=usableW+1e-6&&sx<=usableH+1e-6;
  if(!fitsNormal&&!fitsRotated)throw new Error(t`${node.name} (${fmt(sx)} × ${fmt(sy)} mm) is larger than the ${fmt(settings.bed[0])} × ${fmt(settings.bed[1])} mm plate; run fit-bed first.`);
  return {id,name:node.name,node,min,max,sx,sy,sz};
 }).filter((item):item is NonNullable<typeof item>=>!!item);
 items.sort((a,b)=>(Math.max(b.sx,b.sy)-Math.max(a.sx,a.sy))||(b.sx*b.sy-a.sx*a.sy)||a.name.localeCompare(b.name));
 const plates:{free:FreeRect[];entries:{item:typeof items[number];x:number;y:number;w:number;h:number;rotated90:boolean}[]}[]=[];
 const tryFit=(free:readonly FreeRect[],sx:number,sy:number)=>{
  let best:{x:number;y:number;w:number;h:number;rotated90:boolean;shortFit:number;longFit:number}|undefined;
  const candidates:[number,number,boolean][]=[[sx,sy,false],...(settings.allowRotate&&Math.abs(sx-sy)>1e-6?[[sy,sx,true] as [number,number,boolean]]:[])];
  for(const r of free){
   for(const [w,h,rotated90] of candidates){
    const pw=w+gap,ph=h+gap;
    if(pw<=r.w+1e-6&&ph<=r.h+1e-6){
     const dx=r.w-pw,dy=r.h-ph,shortFit=Math.min(dx,dy),longFit=Math.max(dx,dy);
     if(!best||shortFit<best.shortFit-1e-9||Math.abs(shortFit-best.shortFit)<=1e-9&&longFit<best.longFit-1e-9)best={x:r.x,y:r.y,w,h,rotated90,shortFit,longFit};
    }
   }
  }
  return best;
 };
 for(const item of items){
  let chosen=-1,hit:ReturnType<typeof tryFit>;
  for(let p=0;p<plates.length;p++){const found=tryFit(plates[p].free,item.sx,item.sy);if(found){chosen=p;hit=found;break;}}
  if(chosen<0){plates.push({free:[{x:0,y:0,w:usableW+gap,h:usableH+gap}],entries:[]});chosen=plates.length-1;hit=tryFit(plates[chosen].free,item.sx,item.sy)!;}
  plates[chosen].entries.push({item,x:hit!.x,y:hit!.y,w:hit!.w,h:hit!.h,rotated90:hit!.rotated90});
  plates[chosen].free=splitFreeRects(plates[chosen].free,{x:hit!.x,y:hit!.y,w:hit!.w+gap,h:hit!.h+gap});
 }
 const placements:ArrangePlacement[]=[],summaries:ArrangePlateSummary[]=[];
 const plateArea=settings.bed[0]*settings.bed[1];
 plates.forEach((plate,index)=>{
  const usedW=plate.entries.reduce((m,e)=>Math.max(m,e.x+e.w),0),usedH=plate.entries.reduce((m,e)=>Math.max(m,e.y+e.h),0);
  const centerX=index*(settings.bed[0]+settings.plateSpacingMm),originX=centerX-usedW/2,originY=-usedH/2;
  let area=0;
  for(const e of plate.entries){
   const targetMinX=originX+e.x,targetMinY=originY+e.y,tOld=e.item.node.transform;
   let transform:Transform;
   if(e.rotated90){
    const rotation=matrixEuler(multiply(RZ90,eulerMatrix(tOld.rotation)));
    const rx=-tOld.position[1],ry=tOld.position[0],rz=tOld.position[2];
    transform={position:[rx+targetMinX+e.item.max[1],ry+targetMinY-e.item.min[0],rz-e.item.min[2]],rotation,scale:[...tOld.scale] as Vec3};
   }else{
    transform={position:[tOld.position[0]+targetMinX-e.item.min[0],tOld.position[1]+targetMinY-e.item.min[1],tOld.position[2]-e.item.min[2]],rotation:[...tOld.rotation] as Vec3,scale:[...tOld.scale] as Vec3};
   }
   area+=e.w*e.h;
   placements.push({id:e.item.id,name:e.item.name,plate:index+1,x:targetMinX,y:targetMinY,width:e.w,depth:e.h,height:e.item.sz,rotated90:e.rotated90,transform});
  }
  summaries.push({plate:index+1,bodies:plate.entries.map(e=>e.item.id),names:plate.entries.map(e=>e.item.name),usedWidthMm:Number(usedW.toFixed(2)),usedDepthMm:Number(usedH.toFixed(2)),utilization:Number((area/plateArea).toFixed(3)),centerXMm:Number(centerX.toFixed(2))});
 });
 return {plates:summaries,placements};
}

export function formatArrangePlan(plan:ArrangePlan,settings:ArrangeSettings):string{
 if(!plan.placements.length)return t('No printable bodies to arrange.');
 const header=t`Arranged ${plan.placements.length} bodies on ${plan.plates.length} build plates (${settings.bed.map(v=>fmt(v)).join(' × ')} mm, gap ${fmt(settings.gapMm)} mm):`;
 const lines=plan.plates.map(p=>'  '+t`Plate ${p.plate}: ${p.bodies.length} parts (${fmt(p.usedWidthMm)} × ${fmt(p.usedDepthMm)} mm, ${Math.round(p.utilization*100)}% bed area) — ${p.names.join(', ')}`);
 return [header,...lines].join('\n');
}

export async function runArrangeCommand(session:CadSession,host:PrintHost|undefined,command:ArrangeCommand,options:{signal?:AbortSignal;record?:<T>(line:string,commit:()=>T)=>T}={}):Promise<{output:string;plan:ArrangePlan}>{
 if(!host)throw new Error(t('arrange needs evaluated geometry; run it in a host that provides it.'));
 const doc=session.state.document,revision=session.state.revision;
 const evaluated=await host.evaluate(doc,options.signal);
 const plan=planArrangeBed(doc,evaluated.bodies,command.settings,command.bodies);
 if(!plan.placements.length)return {output:formatArrangePlan(plan,command.settings),plan};
 if(session.state.revision!==revision)throw new Error(t('The model changed meanwhile. Try again.'));
 const commit=()=>session.transform(plan.placements.map(p=>({id:p.id,transform:p.transform})));
 if(options.record)options.record(command.invocation,commit);else commit();
 return {output:formatArrangePlan(plan,command.settings),plan};
}

