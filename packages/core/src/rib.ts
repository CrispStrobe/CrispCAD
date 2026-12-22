// SPDX-License-Identifier: BSD-3-Clause
// Ribs, webs and gussets (document version 91, docs/CODE-MODE.md#ribs): an open line becomes a wall that runs on to the
// body around it. Both kernels build from this one description. The line is drawn out past the body at both ends and in
// the direction of the fill (`ribLayout`), the body is taken away from that, and the pieces the line runs through are
// joined to the body (`packages/{geometry,exact}/src/rib.ts`). A piece that reaches the far end was not closed in.
import {t} from './i18n.js';
import type {Vec3} from './document.js';
import {DEFAULT_SWEEP_STEPS,sweepLayout} from './code-sweep.js';
import type {SweepPath,SweepSegment} from './code-sweep.js';
import type {CodeShape} from './code.js';

export interface RibDefinition {
 path:SweepPath;
 thickness:number;
 /** Where the wall grows from the line, towards the body. Square to the plane of the line: a web. In that plane: a gusset. */
 direction:Vec3;
 /** Degrees each side leans outwards on the way from the line. */
 draft:number;
}
export interface RibLayout {
 /** The wall before the body cuts it off. */
 tool:CodeShape;
 /** Slivers just inside the wall along the drawn line: the pieces to keep are those they touch. */
 probes:CodeShape[];
}
export type RibBounds={min:ArrayLike<number>;max:ArrayLike<number>};
export const MAX_RIB_DRAFT=45;

const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a:Vec3,b:Vec3):Vec3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a:Vec3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const size=(a:Vec3)=>Math.hypot(...a),unit=(a:Vec3):Vec3=>mul(a,1/size(a));

/** A solid between two quadrilaterals, corner to corner. All its sides are flat. */
function prism(near:Vec3[],far:Vec3[]):CodeShape{
 const points=[...near,...far],middle=mul(points.reduce(add),1/8),faces=[[0,1,2,3],[4,5,6,7],...[0,1,2,3].map(i=>[i,(i+1)%4,(i+1)%4+4,i+4])];
 return {kind:'polyhedron',points,faces:faces.map(face=>{const [a,b,c]=face.map(i=>points[i]);return dot(cross(sub(b,a),sub(c,a)),sub(a,middle))>0?face:[...face].reverse();})};
}
const joined=(shapes:CodeShape[]):CodeShape=>shapes.length===1?shapes[0]:{kind:'union',shapes};
export function ribLayout(rib:RibDefinition,body:RibBounds):RibLayout{
 const {path,thickness,draft}=rib;
 if(!(thickness>=.01&&thickness<=100000))throw new Error(t('Give the rib a thickness in millimetres.'));
 if(!(draft>=0&&draft<=MAX_RIB_DRAFT))throw new Error(t`The draft of a rib must be between 0 and ${MAX_RIB_DRAFT} degrees.`);
 if(!path.segments.length)throw new Error(t('A rib needs a line with at least two points.'));
 if(!(size(rib.direction)>1e-9))throw new Error(t('The rib needs a direction to grow in.'));
 const points=[path.start,...path.segments.map(s=>s.to)],all=[path.start,...path.segments.flatMap(s=>s.kind==='arc'?[s.via,s.to]:[s.to])];
 const min=[0,1,2].map(i=>Math.min(body.min[i],...all.map(p=>p[i]))),max=[0,1,2].map(i=>Math.max(body.max[i],...all.map(p=>p[i]))),span=Math.hypot(...min.map((v,i)=>max[i]-v)),tiny=1e-7*Math.max(1,span);
 if(size(sub(points[points.length-1],path.start))<=tiny)throw new Error(t('A rib needs an open line. This one is closed.'));
 const arcs=path.segments.some(s=>s.kind==='arc');
 // The plane of the line; a single straight line has none of its own.
 let normal:Vec3|undefined;const first=sub(all[1],all[0]);
 if(!(size(first)>tiny))throw new Error(t('The line of the rib repeats a point.'));
 for(const p of all.slice(2)){const c=cross(first,sub(p,all[0]));if(size(c)>1e-6*size(first)*Math.max(1e-6,size(sub(p,all[0])))){normal=unit(c);break;}}
 if(normal&&all.some(p=>Math.abs(dot(sub(p,all[0]),normal!))>1e-5*Math.max(1,span)))throw new Error(t('The line of a rib must lie in one plane.'));
 for(let i=1;i<points.length;i++)if(!(size(sub(points[i],points[i-1]))>tiny))throw new Error(t('The line of the rib repeats a point.'));
 let down=unit(rib.direction);
 const lean=Math.tan(draft*Math.PI/180),reach=span*1.5+2*thickness+1;
 // Only what is square to a straight line counts: its wall is the same, however slanted it is drawn out.
 if(!normal){const along=unit(sub(points[points.length-1],points[0]));down=sub(down,mul(along,dot(down,along)));if(!(size(down)>1e-3))throw new Error(t('A rib cannot grow along its own line. Give another direction.'));down=unit(down);}
 const upright=normal?Math.abs(dot(down,normal)):0;
 if(normal&&upright>1e-6&&upright<1-1e-9)throw new Error(t('A rib along a bent line grows square to the plane of the line, or in it.'));
 const ends=(s:SweepSegment[]):[Vec3,Vec3]=>{
  // The line runs on straight at both ends; an arc runs on along its tangent.
  const tangent=(from:Vec3,seg:SweepSegment,atEnd:boolean):Vec3=>{
   if(seg.kind==='line')return unit(sub(seg.to,from));
   const u=sub(seg.via,from),v=sub(seg.to,from),n=cross(u,v),n2=dot(n,n);if(!(n2>1e-18))throw new Error(t('An arc of the rib’s line needs three different points that are not in one line.'));
   const centre=add(from,mul(add(mul(cross(v,n),dot(u,u)),mul(cross(n,u),dot(v,v))),1/(2*n2)));return unit(cross(n,sub(atEnd?seg.to:from,centre)));
  };
  return [tangent(path.start,s[0],false),tangent(points[points.length-2],s[s.length-1],true)];
 };
 const [out,on]=ends(path.segments),head=sub(points[0],mul(out,reach)),tail=add(points[points.length-1],mul(on,reach));
 const probes=(across:(i:number)=>Vec3):CodeShape[]=>{
  const wide=thickness/4,top=thickness*.01,low=thickness*.03,list:CodeShape[]=[];
  points.slice(1).forEach((to,i)=>{
   const segment=path.segments[i];if(segment.kind==='arc')return;
   const from=points[i],d=sub(to,from),a=add(from,mul(d,.02)),b=add(from,mul(d,.98)),side=mul(across(i),wide),ring=(z:number)=>[sub(a,side),sub(b,side),add(b,side),add(a,side)].map(p=>add(p,mul(down,z)));
   list.push(prism(ring(top),ring(low)));
  });
  return list;
 };
 // Straight and bent lines without arcs, seen from the front: corners are mitred, so every side stays flat.
 const corners=[head,...points.slice(1,-1),tail],web=!normal||upright>.5;
 if(web){
  const plane=normal?mul(normal,dot(normal,down)>0?1:-1):down;
  if(arcs){
   if(draft)throw new Error(t('A rib along an arc cannot have a draft. Use straight lines, or draft 0.'));
   const segments:SweepSegment[]=[{kind:'line',to:points[0]},...path.segments,{kind:'line',to:tail}];
   const sweep={path:{start:head,segments},twist:0,scale:1,segments:DEFAULT_SWEEP_STEPS},{u,v,along}=sweepLayout(sweep),side=mul(cross(down,along),thickness/2),flat=(p:Vec3):[number,number]=>[dot(p,u),dot(p,v)],deep=mul(down,reach);
   return {tool:{kind:'sweep',sweep,profile:{kind:'polygon',contours:[[flat(mul(side,-1)),flat(side),flat(add(side,deep)),flat(sub(deep,side))]]}},probes:[...probes(i=>unit(cross(plane,sub(points[i+1],points[i])))),...arcProbes(path,points,plane,down,thickness)]};
  }
  const outline=(half:number,z:number)=>{
   const left:Vec3[]=[],right:Vec3[]=[];
   corners.forEach((p,i)=>{
    const before=i?unit(sub(p,corners[i-1])):undefined,after=i+1<corners.length?unit(sub(corners[i+1],p)):undefined,n1=cross(plane,before??after!),n2=cross(plane,after??before!),sum=add(n1,n2),k=dot(sum,n1);
    if(k<.12)throw new Error(t('The line of the rib turns back on itself. Open the corner.'));
    const shift=mul(sum,half/k),at=add(p,mul(down,z));left.push(add(at,shift));right.push(sub(at,shift));
   });
   return {left,right};
  };
  const near=outline(thickness/2,0),far=outline(thickness/2+reach*lean,reach);
  const quad=({left,right}:typeof near,i:number)=>[left[i],left[i+1],right[i+1],right[i]];
  return {tool:joined(corners.slice(1).map((_,i)=>prism(quad(near,i),quad(far,i)))),probes:probes(i=>unit(cross(plane,sub(points[i+1],points[i]))))};
 }
 // In the plane of the line: everything between the line and the body, as thick as asked for.
 if(arcs)throw new Error(t('A gusset needs straight lines. Draw the line of the rib square to its direction to use arcs.'));
 if(draft)throw new Error(t('Only a gusset along one straight line can have a draft.'));
 const sideways=corners.slice(1).map((p,i)=>dot(cross(sub(p,corners[i]),down),normal!)),turn=Math.sign(sideways[0]);
 if(sideways.some(s=>s*turn<=1e-6*span))throw new Error(t('The line of a gusset must not fold back over itself, seen in the direction it grows.'));
 const deep=Math.max(...corners.map(p=>dot(p,down)))+reach,half=mul(normal!,thickness/2),low=(p:Vec3)=>add(p,mul(down,deep-dot(p,down)));
 return {tool:joined(corners.slice(1).map((q,i)=>{const p=corners[i],face=[p,q,low(q),low(p)];return prism(face.map(v=>sub(v,half)),face.map(v=>add(v,half)));})),probes:probes(()=>normal!)};
}
/** Chords of the arcs short enough to stay in the middle half of the wall. */
function arcProbes(path:SweepPath,points:Vec3[],plane:Vec3,down:Vec3,thickness:number):CodeShape[]{
 const list:CodeShape[]=[];
 path.segments.forEach((segment,i)=>{
  if(segment.kind!=='arc')return;
  const from=points[i],u=sub(segment.via,from),v=sub(segment.to,from),n=cross(u,v),centre=add(from,mul(add(mul(cross(v,n),dot(u,u)),mul(cross(n,u),dot(v,v))),1/(2*dot(n,n)))),axis=unit(n),a=sub(from,centre),b=sub(segment.to,centre),radius=size(a);
  let angle=Math.atan2(dot(cross(a,b),axis),dot(a,b));if(angle<=0)angle+=2*Math.PI;
  const step=2*Math.acos(Math.max(0,1-thickness/8/radius)),count=Math.min(256,Math.max(1,Math.ceil(angle/step))),at=(k:number)=>{const w=angle*k/count;return add(centre,add(mul(a,Math.cos(w)),mul(cross(axis,a),Math.sin(w))));};
  for(let k=0;k<count;k++){
   const p=at(k+.02),q=at(k+.98),side=mul(unit(cross(plane,sub(q,p))),thickness/4),ring=(z:number)=>[sub(p,side),sub(q,side),add(q,side),add(p,side)].map(w=>add(w,mul(down,z)));
   list.push(prism(ring(thickness*.01),ring(thickness*.03)));
  }
 });
 return list;
}
/** Whether a piece of the wall reaches past the body: then nothing closed it in there. */
export function ribEscapes(piece:RibBounds,body:RibBounds):boolean{
 const slack=1e-5*Math.max(1,...[0,1,2].map(i=>body.max[i]-body.min[i]));
 return [0,1,2].some(i=>piece.min[i]<body.min[i]-slack||piece.max[i]>body.max[i]+slack);
}
export const ribMessages={
 open:()=>t('The rib is not closed in by the body: it would run past it. Move the line, or turn its direction towards the body.'),
 empty:()=>t('The line of the rib lies inside the body or does not reach it, so there is nothing to fill.'),
};
