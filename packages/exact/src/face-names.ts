// SPDX-License-Identifier: BSD-3-Clause
// Names for the faces of a freshly built body, after what made them (document version 59).
//
// The kernel lists a solid's faces in an order of its own; for an extrusion it even changes from one
// evaluation to the next, with whatever was built in between. So a face is recognised by its source:
//
//   extrusion           `b` and `t` (the ends), `s<i>.<n>` outline side i of n, `c` a circle
//   revolution, hole    the same; the ends of a partial turn are `b` and `t`
//   profiles            `s<contour>.<i>.<n>`, `l<loop>.<loops>.…` sketch loops, `p<k>.…` operand k of a 2D
//                       Boolean, `o.…` and `v.…` a side and a corner of an offset, `h.…` a hull's tangent side
//   polyhedron          `p<i>.<n>`, loft `l<section>.<i>.<n>`, hull `h<hash of the points it spans>`
//   box, cylinder, …    `<k>.<n>`: these always have the same faces in the same order
//
// In a script every one is preceded by the call that made the shape (codeShapeCall along the tree, hashed;
// `x<i>.<n>` where n calls read the same) and followed by `~<copy>` for repeat(). Faces of one name are
// pieces of one face, cut apart: `~<hash>` of their neighbours tells them apart, `~w<i>.<n>` (by position)
// where even those are the same. Faces nothing can be said about are `w<i>.<n>`, by position too.
import {MAX_FEATURE_FACE_NAME,codeShapeCall,codeShapeOperation,exactFeatureFaceName,isExactFaceName,shortHash,sketchBulgeMidpoint} from '@brickwright/cad-core';
import type {CodeShape,PlanarSketch,SketchPoint} from '@brickwright/cad-core';
import type {ExactFaceInfo,ExactKernel,ExactSolid,ExactTopology} from '@crispcad/exact-kernel';

type CodeProfile=Extract<CodeShape,{kind:'profile-extrude'}>['profile'];
type P2=readonly [number,number];
type P3=readonly number[];
/** What of an outline lies nearest to a point: its name, how far, and the corner's name if it is one of its ends. */
interface Near {d:number;id:string;corner?:string}
/** An outline that says which of its parts a boundary edge (its middle and its ends) belongs to. */
export type OutlineSource=(middle:P2,ends?:readonly [P2,P2])=>Near|undefined;

const EPS=1e-6;
const nearer=(a:Near|undefined,b:Near|undefined):Near|undefined=>!a?b:!b?a:b.d<a.d-EPS?b:a;
const prefixed=(near:Near|undefined,prefix:string):Near|undefined=>near&&{d:near.d,id:prefix+near.id,...(near.corner?{corner:prefix+near.corner}:{})};

function onLine(p:P2,a:P2,b:P2):{d:number;corner:boolean}{
 const x=b[0]-a[0],y=b[1]-a[1],l=x*x+y*y,u=l?((p[0]-a[0])*x+(p[1]-a[1])*y)/l:0,v=Math.max(0,Math.min(1,u));
 return {d:Math.hypot(p[0]-a[0]-v*x,p[1]-a[1]-v*y),corner:v!==u||v===0||v===1};
}
function onArc(p:P2,a:P2,via:P2,b:P2):{d:number;corner:boolean}{
 const [ax,ay]=a,bx=via[0]-ax,by=via[1]-ay,cx=b[0]-ax,cy=b[1]-ay,det=2*(bx*cy-by*cx);
 if(Math.abs(det)<1e-12)return onLine(p,a,b);
 const x=ax+(cy*(bx*bx+by*by)-by*(cx*cx+cy*cy))/det,y=ay+(bx*(cx*cx+cy*cy)-cx*(bx*bx+by*by))/det,r=Math.hypot(ax-x,ay-y);
 const angle=(q:P2)=>Math.atan2(q[1]-y,q[0]-x),turn=(v:number)=>((v%(2*Math.PI))+2*Math.PI)%(2*Math.PI),from=angle(a),ccw=turn(angle(via)-from)<turn(angle(b)-from),along=(q:P2)=>ccw?turn(angle(q)-from):turn(from-angle(q));
 if(along(p)<=along(b))return {d:Math.abs(Math.hypot(p[0]-x,p[1]-y)-r),corner:false};
 return {d:Math.min(Math.hypot(p[0]-a[0],p[1]-a[1]),Math.hypot(p[0]-b[0],p[1]-b[1])),corner:true};
}
const outline=(points:readonly SketchPoint[],prefix='',bulges?:readonly number[]):OutlineSource=>p=>{
 let best:Near|undefined;const n=points.length;
 for(let i=0;i<n;i++){const a=points[i] as P2,b=points[(i+1)%n] as P2,bulge=bulges?.[i]??0;const {d,corner}=bulge?onArc(p,a,sketchBulgeMidpoint(points[i],points[(i+1)%n],bulge) as P2,b):onLine(p,a,b),at=Math.hypot(p[0]-a[0],p[1]-a[1])<=Math.hypot(p[0]-b[0],p[1]-b[1])?i:(i+1)%n;best=nearer(best,{d,id:`${prefix}${i}.${n}`,...(corner?{corner:`${prefix}${at}.${n}`}:{})});}
 return best;
};
const circle=(x:number,y:number,r:number):OutlineSource=>p=>({d:Math.abs(Math.hypot(p[0]-x,p[1]-y)-r),id:'c'});
const first=(sources:readonly {source:OutlineSource;prefix:string}[]):OutlineSource=>(p,ends)=>sources.reduce<Near|undefined>((best,{source,prefix})=>nearer(best,prefixed(source(p,ends),prefix)),undefined);

/** The outline of a sketch, as the exact lowering builds it. */
export function sketchSource(sketch:PlanarSketch,value:(v:never)=>number):OutlineSource{
 const p=sketch.profile,num=value as (v:unknown)=>number;
 switch(p.kind){
  case 'rectangle':{const w=num(p.width)/2,d=num(p.depth)/2;return outline([[-w,-d],[w,-d],[w,d],[-w,d]],'s');}
  case 'circle':return circle(p.center?.[0]??0,p.center?.[1]??0,num(p.radius));
  case 'outline':return outline(p.points,'s',p.bulges);
  case 'region':return first(p.loops.map((loop,i)=>({prefix:`l${i}.${p.loops.length}.`,source:loop.kind==='circle'?circle(num(loop.center[0]),num(loop.center[1]),num(loop.radius)):outline(loop.points,'s',loop.bulges)})));
  // A side is named after the curve that made it: what else is drawn does not rename it.
  case 'drawing':return first(p.curves.filter(c=>!c.construction).map(c=>({prefix:`k${c.id}.`,source:c.kind==='circle'?circle(p.points[c.center][0],p.points[c.center][1],c.radius):openCurve(p.points[c.from] as P2,p.points[c.to] as P2,c.kind==='arc'?c.bulge:0)})));
  default:return ()=>undefined;
 }
}
/** One line or arc on its own. */
const openCurve=(a:P2,b:P2,bulge:number):OutlineSource=>p=>({d:(bulge?onArc(p,a,sketchBulgeMidpoint([a[0],a[1]],[b[0],b[1]],bulge) as P2,b):onLine(p,a,b)).d,id:'s'});
export const polygonSource=(points:readonly SketchPoint[])=>outline(points,'s');
/** The same outline moved along the first axis (a revolution's distance from its axis). */
export const shiftedSource=(source:OutlineSource,x:number):OutlineSource=>(p,ends)=>source([p[0]-x,p[1]],ends&&[[ends[0][0]-x,ends[0][1]],[ends[1][0]-x,ends[1][1]]]);

/** The outline of a script profile. `bounds` gives a child profile's extent (for resize). */
export function profileSource(p:CodeProfile,bounds:(p:CodeProfile)=>{min:readonly number[];max:readonly number[]}|undefined):OutlineSource{
 // A point of the result taken back into the child's frame.
 const through=(child:CodeProfile,back:(q:P2)=>P2,scale:number):OutlineSource=>{const source=profileSource(child,bounds);return (m,ends)=>{const near=source(back(m),ends&&[back(ends[0]),back(ends[1])]);return near&&{...near,d:near.d*scale};};};
 switch(p.kind){
  case 'polygon':return p.arcs?outline(p.arcs.points,'s',p.arcs.bulges):p.contours.length===1?outline(p.contours[0],'s'):first(p.contours.map((c,i)=>({prefix:'',source:outline(c,`s${i}.`)})));
  case 'circle':return circle(0,0,p.radius);
  case 'rectangle':{const [w,h]=p.size,x=p.center?-w/2:0,y=p.center?-h/2:0;return outline([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],'s');}
  case 'move':return through(p.profile,q=>[q[0]-p.vector[0],q[1]-p.vector[1]],1);
  case 'scale':return through(p.profile,q=>[q[0]/p.vector[0],q[1]/p.vector[1]],Math.sqrt(Math.abs(p.vector[0]*p.vector[1])));
  case 'rotate':{const a=p.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return through(p.profile,q=>[c*q[0]+s*q[1],c*q[1]-s*q[0]],1);}
  case 'affine':{const [a,b,x,c,d,y]=p.matrix,det=a*d-b*c;return through(p.profile,q=>{const u=q[0]-x,v=q[1]-y;return [(d*u-b*v)/det,(a*v-c*u)/det];},Math.sqrt(Math.abs(det)));}
  case 'resize':{const b=bounds(p.profile),all=bounds(p);if(!b||!all)return ()=>undefined;const f=[0,1].map(i=>(all.max[i]-all.min[i])/(b.max[i]-b.min[i]));return through(p.profile,q=>[q[0]/f[0],q[1]/f[1]],Math.sqrt(f[0]*f[1]));}
  case 'union':case 'subtract':case 'intersect':return first(p.profiles.map((child,i)=>({prefix:`p${i}.`,source:profileSource(child,bounds)})));
  case 'offset':{const source=profileSource(p.profile,bounds),by=Math.abs(p.distance);return m=>{const near=source(m);return near&&{d:Math.abs(near.d-by),id:near.corner?`v.${near.corner}`:`o.${near.id}`};};}
  case 'minkowski':{
   const disk=(q:CodeProfile):{r:number;c:P2}|undefined=>{
    if(q.kind==='circle')return {r:q.radius,c:[0,0]};
    if(q.kind==='move'){const d=disk(q.profile);return d&&{r:d.r,c:[d.c[0]+q.vector[0],d.c[1]+q.vector[1]]};}
    return undefined;
   };
   let r=0,tx=0,ty=0;const rest:CodeProfile[]=[];
   for(const child of p.profiles){const d=disk(child);if(d){r+=d.r;tx+=d.c[0];ty+=d.c[1];}else rest.push(child);}
   if(!rest.length&&r>0)return circle(tx,ty,r);
   if(rest.length===1){const source=profileSource(rest[0],bounds);return m=>{const near=source([m[0]-tx,m[1]-ty]);return near&&{d:Math.abs(near.d-r),id:r>0?(near.corner?`v.${near.corner}`:`o.${near.id}`):near.id};};}
   return ()=>undefined;
  }
  case 'hull':{
   const source=first(p.profiles.map((child,i)=>({prefix:`p${i}.`,source:profileSource(child,bounds)})));
   return (m,ends)=>{
    const on=source(m);if(on&&on.d<1e-5||!ends)return on;
    // A side the hull added: named after what it touches at its two ends, in order around the hull.
    const all=bounds(p),[a,b]=ends,middle=all&&[(all.min[0]+all.max[0])/2,(all.min[1]+all.max[1])/2],touched=ends.map(end=>{const near=source(end);return near?.corner??near?.id??'';});
    if(middle&&(b[0]-a[0])*(middle[1]-a[1])-(b[1]-a[1])*(middle[0]-a[0])<0)touched.reverse();
    return {d:0,id:`h${shortHash(touched.join('+')).slice(0,8)}`};
   };
  }
  default:return ()=>undefined;
 }
}

const natural=(a:string,b:string)=>a.localeCompare(b,'en',{numeric:true});
const middleOf=(points:readonly P3[]):P3=>points.length===2?points[0].map((v,i)=>(v+points[1][i])/2):points[Math.floor(points.length/2)];
const rounded=(v:number)=>Math.round(v*1e5)/1e5+0;
/** Every face gets `local(face)`; what that leaves unnamed gets `w<i>.<n>` by position. */
function nameAll(k:ExactKernel,solid:ExactSolid,topology:ExactTopology,local:(face:ExactFaceInfo)=>string|undefined,prefix=''):ExactSolid{
 const names=topology.faces.map(local),middles=faceMiddles(topology);
 const rest=topology.faces.map((_,i)=>i).filter(i=>!names[i]).sort((a,b)=>byPlace(middles[a],middles[b])||topology.faces[a].area-topology.faces[b].area);
 rest.forEach((i,n)=>{names[i]=`w${n}.${rest.length}`;});
 return k.nameFaces(solid,names.map(name=>prefix+name));
}
const byPlace=(a:P3,b:P3)=>rounded(a[0])-rounded(b[0])||rounded(a[1])-rounded(b[1])||rounded(a[2])-rounded(b[2]);
/** The mean of each face's boundary points: unlike a point the kernel picks, the same on every evaluation. */
function faceMiddles(topology:ExactTopology):P3[]{
 const sums=topology.faces.map(()=>[0,0,0]),weights=topology.faces.map(()=>0);
 for(const edge of topology.edges){const m=[0,1,2].map(i=>edge.points.reduce((s,p)=>s+p[i],0)/edge.points.length);for(const f of edge.faces){weights[f]+=edge.length;for(let i=0;i<3;i++)sums[f][i]+=m[i]*edge.length;}}
 return sums.map((s,i)=>weights[i]?s.map(v=>v/weights[i]):[...topology.faces[i].point]);
}

/** Faces of a profile extruded from Z = 0. */
export function nameExtruded(k:ExactKernel,solid:ExactSolid,source:OutlineSource,prefix=''):ExactSolid{
 const topology=k.topology(solid),size=topology.edges.reduce((m,e)=>e.points.reduce((n,p)=>Math.max(n,Math.abs(p[0]),Math.abs(p[1]),Math.abs(p[2])),m),1),flat=(p:P3)=>Math.abs(p[2])<1e-7*size;
 const sides=topology.faces.map(():string[]=>[]);
 for(const edge of topology.edges){
  if(!edge.points.every(flat))continue;
  const m=middleOf(edge.points),a=edge.points[0],b=edge.points.at(-1)!,near=source([m[0],m[1]],[[a[0],a[1]],[b[0],b[1]]]);
  if(near&&near.d<1e-4*size)for(const f of edge.faces)sides[f].push(near.id);
 }
 return nameAll(k,solid,topology,face=>{
  if(face.surface==='plane'&&Math.abs(face.normal[2])>1-1e-9)return flat(face.point)?'b':'t';
  // Sides in one plane that the kernel joined carry the first one's name.
  return [...new Set(sides[face.index])].sort(natural)[0];
 },prefix);
}
/** Faces of a layer over a curved face that was cut along the rolled outline: `back` unrolls a point. The walls carry the names of
 * the outline's sides; the face itself, its offset and what is left of its rim are told apart by position. */
export function nameRaised(k:ExactKernel,solid:ExactSolid,back:(p:P3)=>P2,source:OutlineSource,prefix=''):ExactSolid{
 const topology=k.topology(solid),size=topology.edges.reduce((m,e)=>e.points.reduce((n,p)=>{const q=back(p);return Math.max(n,Math.abs(q[0]),Math.abs(q[1]));},m),1);
 const middles=topology.faces.map(():string[]=>[]);
 // A wall lies over one line of the sketch: every edge of it does.
 for(const edge of topology.edges){
  const near=source(back(middleOf(edge.points))),a=back(edge.points[0]),b=back(edge.points.at(-1)!),up=!edge.closed&&Math.hypot(a[0]-b[0],a[1]-b[1])<1e-6*size;
  // An edge that stands up from a corner says nothing about which side it is.
  if(!up)for(const f of edge.faces)middles[f].push(near&&near.d<2e-4*size?near.id:'');
 }
 const flat=topology.faces.map(face=>{const near=source(back(face.point));return near&&near.d<2e-4*size?near.id:undefined;});
 return nameAll(k,solid,topology,face=>flat[face.index]&&middles[face.index].every(Boolean)?[...new Set(middles[face.index])].sort(natural)[0]:undefined,prefix);
}
/** Faces of a profile (radius, height) turned about Z from the XZ half plane. */
export function nameRevolved(k:ExactKernel,solid:ExactSolid,source:OutlineSource,mirrored:boolean,prefix=''):ExactSolid{
 const topology=k.topology(solid),side=mirrored?-1:1;
 return nameAll(k,solid,topology,face=>{
  const [x,y,z]=face.point;
  if(face.surface==='plane'&&Math.abs(face.normal[2])<1e-9&&Math.abs(x*face.normal[0]+y*face.normal[1])<1e-6*Math.max(1,Math.hypot(x,y)))return Math.abs(y)<1e-6*Math.max(1,Math.abs(x))&&x*side>0?'b':'t';
  return source([side*Math.hypot(x,y),z])?.id;
 },prefix);
}
/** Primitives: always the same faces in the same order. */
export const nameNumbered=(k:ExactKernel,solid:ExactSolid,prefix=''):ExactSolid=>{const {faces}=k.topology(solid);return k.nameFaces(solid,faces.map(face=>`${prefix}${face.index}.${faces.length}`));};

const cross=(a:P3,b:P3):P3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],minus=(a:P3,b:P3):P3=>a.map((v,i)=>v-b[i]),dot=(a:P3,b:P3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
/** Faces of a polyhedron after the source's faces; where the kernel joined neighbours in one plane, the first of them. */
export function namePolyhedron(k:ExactKernel,solid:ExactSolid,points:readonly P3[],faces:readonly (readonly number[])[],prefix=''):ExactSolid{
 const topology=k.topology(solid),size=points.reduce((m,p)=>Math.max(m,...p.map(Math.abs)),1),tolerance=1e-6*size;
 const planes=faces.map(face=>{let n:number[]=[0,0,0];for(let i=0;i<face.length;i++){const a=points[face[i]],b=points[face[(i+1)%face.length]],c=cross(a,b);n=n.map((v,j)=>v+c[j]);}const l=Math.hypot(...n)||1;return {normal:n.map(v=>v/l),offset:dot(n.map(v=>v/l),points[face[0]])};});
 // Neighbours in one plane.
 const group=faces.map((_,i)=>i),root=(i:number):number=>group[i]===i?i:group[i]=root(group[i]);
 if(topology.faces.length!==faces.length){
  const sides=new Map<string,number>();
  faces.forEach((face,f)=>face.forEach((a,i)=>{const b=face[(i+1)%face.length],key=a<b?`${a},${b}`:`${b},${a}`,other=sides.get(key);if(other===undefined)sides.set(key,f);else if(dot(planes[f].normal,planes[other].normal)>1-1e-9&&Math.abs(planes[f].offset-planes[other].offset)<tolerance){const [x,y]=[root(f),root(other)].sort((p,q)=>p-q);group[y]=x;}}));
 }
 return nameAll(k,solid,topology,face=>{
  let best=-1,worst=Infinity;
  faces.forEach((loop,f)=>{
   const {normal,offset}=planes[f];
   if(dot(normal,face.normal)<1-1e-6||Math.abs(dot(normal,face.point)-offset)>tolerance)return;
   // How far outside the (convex or nearly convex) face the point lies.
   let out=0;for(let i=0;i<loop.length;i++){const a=points[loop[i]],b=points[loop[(i+1)%loop.length]],e=minus(b,a);out=Math.max(out,-dot(cross(e,minus(face.point,a)),normal)/(Math.hypot(...e)||1));}
   if(out<worst-tolerance){worst=out;best=f;}
  });
  return best<0?undefined:`p${root(best)}.${faces.length}`;
 },prefix);
}
/** Faces of a convex hull, after the points (by their number in the source) that lie in each face's plane. */
export function nameHull(k:ExactKernel,solid:ExactSolid,points:readonly P3[],prefix=''):ExactSolid{
 const size=points.reduce((m,p)=>Math.max(m,...p.map(Math.abs)),1);
 return nameAll(k,solid,k.topology(solid),face=>{
  const on=points.flatMap((p,i)=>Math.abs(dot(minus(p,face.point),face.normal))<1e-6*size?[i]:[]);
  return on.length>2?`h${shortHash(on.join()).slice(0,8)}`:undefined;
 },prefix);
}
/** Faces of a loft, after the section side each one starts at. */
export function nameLoft(k:ExactKernel,solid:ExactSolid,sections:readonly (readonly P3[])[],prefix=''):ExactSolid{
 const topology=k.topology(solid),size=sections.flat().reduce((m,p)=>Math.max(m,...p.map(Math.abs)),1),same=(a:P3,b:P3)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<1e-5*size;
 const found=topology.faces.map(():string[]=>[]);
 for(const edge of topology.edges){
  const a=edge.points[0],b=edge.points.at(-1)!;
  sections.forEach((ring,r)=>ring.forEach((p,i)=>{const z=ring[0][2],lift=(q:P3):P3=>[q[0],q[1],z],from=lift(p),to=lift(ring[(i+1)%ring.length]);if(same(a,from)&&same(b,to)||same(a,to)&&same(b,from))for(const f of edge.faces)found[f].push(`l${r}.${i}.${ring.length}`);}));
 }
 const low=sections[0][0][2];
 return nameAll(k,solid,topology,face=>{
  const z=face.point[2];
  if(face.surface==='plane'&&Math.abs(face.normal[2])>1-1e-9)return Math.abs(z-low)<1e-5*size?'b':'t';
  return [...new Set(found[face.index])].sort(natural)[0];
 },prefix);
}
/** Faces of a skin through sketches: its ends, and its sides after the part of the sketch they start at. */
export function nameSkin(k:ExactKernel,solid:ExactSolid,sections:readonly {frame:{origin:P3;u:P3;v:P3;n:P3};source:OutlineSource;middle?:P3}[],prefix='',ring?:'smooth'|'straight'):ExactSolid{
 const topology=k.topology(solid),size=topology.edges.reduce((m,e)=>e.points.reduce((n,p)=>Math.max(n,...p.map(Math.abs)),m),1),found=topology.faces.map(():string[]=>[]);
 const local=({origin,u,v,n}:{origin:P3;u:P3;v:P3;n:P3},p:P3):P3=>{const d=minus(p,origin);return [dot(d,u),dot(d,v),dot(d,n)];};
 sections.forEach(({frame,source},r)=>{for(const edge of topology.edges){
  const points=edge.points.map(p=>local(frame,p));if(!points.every(p=>Math.abs(p[2])<1e-6*size))continue;
  const m=middleOf(points),a=points[0],b=points.at(-1)!,near=source([m[0],m[1]],[[a[0],a[1]],[b[0],b[1]]]);
  if(near&&near.d<1e-4*size)for(const f of edge.faces)found[f].push(r?`r${r}.${near.id}`:near.id);
 }});
 const cap=(face:ExactFaceInfo,r:number)=>face.surface==='plane'&&Math.abs(dot(face.normal,sections[r].frame.n))>1-1e-9&&Math.abs(local(sections[r].frame,face.point)[2])<1e-6*size;
 if(ring==='smooth'){
  // Its faces run all the way round and none has an edge on a sketch. Cut open at the first one, a copy has them there.
  const {frame,source}=sections[0],marked=k.nameFaces(solid,topology.faces.map((_,i)=>`f${i}`)),names=topology.faces.map(():string|undefined=>undefined);
  const cut=k.topology(k.splitByPlane(marked,[...frame.n] as [number,number,number],dot(frame.origin,frame.n))[0]);
  for(const edge of cut.edges){
   const points=edge.points.map(p=>local(frame,p));if(!points.every(p=>Math.abs(p[2])<1e-5*size))continue;
   const m=middleOf(points),a=points[0],b=points.at(-1)!,near=source([m[0],m[1]],[[a[0],a[1]],[b[0],b[1]]]);
   if(near&&near.d<1e-4*size)for(const f of edge.faces){const mark=/^f(\d+)$/.exec(cut.faces[f].name??'');if(mark)names[Number(mark[1])]??=near.id;}
  }
  return nameAll(k,solid,topology,face=>names[face.index],prefix);
 }
 if(ring){
  // Without ends every face lies between two sketches: it is called after the one it starts at, going round.
  const count=sections.length,middles=faceMiddles(topology),middle=(i:number)=>sections[i%count].middle??sections[i%count].frame.origin,between=sections.map((_,i)=>{const a=middle(i),b=middle(i+1);return [0,1,2].map(j=>(a[j]+b[j])/2) as unknown as P3;});
  return nameAll(k,solid,topology,face=>{
   const far=between.map(p=>Math.hypot(...minus(middles[face.index],p))),from=far.indexOf(Math.min(...far)),own=found[face.index].filter(id=>from?id.startsWith(`r${from}.`):!/^r\d/.test(id));
   return own.sort(natural)[0]??found[face.index].sort(natural)[0];
  },prefix);
 }
 return nameAll(k,solid,topology,face=>cap(face,0)?'b':cap(face,sections.length-1)?'t':found[face.index].filter(id=>!/^r\d/.test(id)).sort(natural)[0]??found[face.index].sort(natural)[0],prefix);
}
/** Faces of a box with every edge rounded, after the corner, edge or side they lie at. */
export function nameRoundedBox(k:ExactKernel,solid:ExactSolid,prefix=''):ExactSolid{
 const topology=k.topology(solid),{min,max}=k.bbox(solid),middles=faceMiddles(topology);
 return nameAll(k,solid,topology,face=>'n'+[0,1,2].map(i=>{const at=(middles[face.index][i]-(min[i]+max[i])/2)/((max[i]-min[i])/2);return at>.2?'p':at<-.2?'m':'o';}).join(''),prefix);
}

/** For one script: which call made each shape of its tree. Positions are paths of operand numbers. */
export interface ScriptNames {
 /** `<call>.` for the shape at a position. */
 prefix(position:string):string;
 /** Faces of a primitive: the name given and the origin documents of version 58 store. */
 readonly origins:Map<string,string>;
}
/** Shapes that other shapes are made of, and those that make faces. */
export const shapeOperands=(shape:CodeShape):readonly CodeShape[]=>shape.kind==='hull'?[]:'shapes' in shape?shape.shapes:'shape' in shape?[shape.shape]:[];
export function scriptNames(shape:CodeShape):ScriptNames{
 const bases=new Map<string,string[]>(),at=new Map<string,string>();
 const visit=(s:CodeShape,path:string,position:string)=>{
  const operands=shapeOperands(s),here=`${path}>${codeShapeCall(s,!operands.length)??s.kind}`;
  if(operands.length)return operands.forEach((child,i)=>visit(child,here,`${position}/${i}`));
  const base=shortHash(here).slice(0,10),same=bases.get(base);at.set(position,base);if(same)same.push(position);else bases.set(base,[position]);
 };
 visit(shape,'','');
 return {
  origins:new Map(),
  prefix(position){const base=at.get(position)!,same=bases.get(base)!;return base+(same.length>1?`x${same.indexOf(position)}.${same.length}`:'')+'.';},
 };
}
export {codeShapeOperation};

/**
 * Names for the faces an exact feature makes on its named source (document version 60): a round or bevel after the
 * named faces it touches, the new side of a shell's wall after the face it runs along. Only where the name is the only
 * one of its kind: the others stay without, as every such face did before.
 */
export function nameFeatureFaces(k:ExactKernel,solid:ExactSolid,source:ExactSolid,nodeId:string,operation:string,size:number):ExactSolid{
 const topology=k.topology(solid),unnamed=topology.faces.filter(face=>!face.name);
 if(!unnamed.length||unnamed.length>2000)return solid;
 const made=topology.faces.map(():string|null=>null);
 if(operation==='shell'){
  // Both sides of a wall are one thickness apart: a plane shifted, a cylinder, sphere or torus of another radius.
  const before=k.topology(source).faces.filter(face=>isExactFaceName(face.name)),near=1e-5*Math.max(1,size);
  const along=(a:P3,b:P3)=>Math.abs(dot(a,b))/(Math.hypot(...a)*Math.hypot(...b)||1)>1-1e-9;
  const wall=(a:ExactFaceInfo,b:ExactFaceInfo)=>{
   if(a.surface!==b.surface)return false;
   if(a.surface==='plane')return dot(a.normal,b.normal)<-1+1e-9&&Math.abs(Math.abs(dot(minus(b.point,a.point),a.normal))-size)<near;
   if(!a.axis||!b.axis||a.radius===undefined||b.radius===undefined||Math.abs(Math.abs(a.radius-b.radius)-size)>near)return false;
   const apart=minus(b.axis.origin,a.axis.origin);
   if(a.surface==='cylinder')return along(a.axis.direction,b.axis.direction)&&Math.hypot(...cross(apart,a.axis.direction))<near*Math.hypot(...a.axis.direction);
   return (a.surface==='sphere'||a.surface==='torus'&&along(a.axis.direction,b.axis.direction))&&Math.hypot(...apart)<near;
  };
  for(const face of unnamed){const from=before.filter(other=>wall(other,face));if(from.length===1)made[face.index]=exactFeatureFaceName(nodeId,'along',[from[0].name!]);}
 }else{
  const touched=topology.faces.map(()=>new Set<string>());
  for(const edge of topology.edges)if(edge.faces.length===2){const [a,b]=edge.faces;for(const [one,other] of [[a,b],[b,a]]){const name=topology.faces[other].name;if(isExactFaceName(name))touched[one].add(name);}}
  for(const face of unnamed)if(touched[face.index].size>1)made[face.index]=exactFeatureFaceName(nodeId,'between',[...touched[face.index]]);
 }
 const count=new Map<string,number>();for(const name of made)if(name)count.set(name,(count.get(name)??0)+1);
 const names=made.map(name=>name&&count.get(name)===1&&name.length<=MAX_FEATURE_FACE_NAME&&isExactFaceName(name)?name:null);
 return names.some(Boolean)?k.nameFaces(solid,names):solid;
}

/** The final names of a leaf's faces: `names` (as made, kept by the kernel through Booleans) told apart where
 * several faces carry the same one. Indexed like the topology. */
export function settledNames(topology:ExactTopology):string[]{
 const middles=faceMiddles(topology),weak=topology.faces.map((_,i)=>i).filter(i=>!topology.faces[i].name).sort((a,b)=>byPlace(middles[a],middles[b]));
 const names=topology.faces.map((face,i)=>face.name??`w${weak.indexOf(i)}.${weak.length}`),groups=new Map<string,number[]>();
 names.forEach((name,i)=>{const group=groups.get(name);if(group)group.push(i);else groups.set(name,[i]);});
 const out=[...names];
 if([...groups.values()].every(group=>group.length===1))return out;
 const neighbours=topology.faces.map(()=>new Set<string>());
 for(const edge of topology.edges)if(edge.faces.length===2){const [a,b]=edge.faces;if(a!==b){neighbours[a].add(names[b]);neighbours[b].add(names[a]);}}
 for(const group of groups.values()){
  if(group.length===1)continue;
  const around=group.map(i=>shortHash([...neighbours[i]].sort().join('&')).slice(0,8)),equal=new Map<string,number[]>();
  group.forEach((i,n)=>{const list=equal.get(around[n]);if(list)list.push(i);else equal.set(around[n],[i]);});
  for(const [hash,list] of equal){
   if(list.length===1)out[list[0]]+=`~${hash}`;
   else [...list].sort((a,b)=>byPlace(middles[a],middles[b])||topology.faces[a].area-topology.faces[b].area).forEach((i,n)=>{out[i]+=`~${hash}~w${n}.${list.length}`;});
  }
 }
 return out;
}

/** Whether the kernel lists the faces of this shape in the same order every time, as measured (docs/CODE-MODE.md):
 * not for anything extruded, and not for unions, whose coinciding faces may fall to either operand. */
export function steadyOrder(shape:CodeShape):boolean{
 return !['extrude','profile-extrude','union','intersect','hull','repeat','rib'].includes(shape.kind)&&shapeOperands(shape).every(steadyOrder);
}
