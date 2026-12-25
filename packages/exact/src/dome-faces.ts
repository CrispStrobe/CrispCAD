// SPDX-License-Identifier: BSD-3-Clause
// Raises a flat face to a dome, or hollows it (PLAN.md P49, document version 109).
// A round face gets a cap of a sphere. A face between straight sides gets the product of the distances to its sides: zero on every side,
// one smooth hill inside. As a tensor polynomial that is an exact Bezier surface. Rounded corners and holes of the face are cut out of
// the dome over the sharp outline, as if the corners were rounded and the holes drilled after it.
import {t} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactEdgeInfo,ExactKernel,ExactSheet,ExactSolid,Vec3} from '@crispcad/exact-kernel';
import {putOn} from './sheet-metal.js';

type P2=[number,number];
export const MAX_DOME_SIDES=8;
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:readonly number[],b:readonly number[]):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const invalid=(message:string)=>new ExactKernelError('invalid-input',message),failed=(message:string)=>new ExactKernelError('kernel-failure',message);

/** The closed loops of the edges around a face. */
function loops(edges:readonly ExactEdgeInfo[],near:number):ExactEdgeInfo[][]{
 const rest=new Set(edges),out:ExactEdgeInfo[][]=[],same=(a:readonly number[],b:readonly number[])=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<near;
 while(rest.size){
  const [first]=rest;rest.delete(first);const loop=[first],ends=[first.points[0],first.points.at(-1)!];
  for(let more=true;more;){more=false;for(const edge of rest){const a=edge.points[0],b=edge.points.at(-1)!;if([a,b].some(p=>ends.some(q=>same(p,q)))){rest.delete(edge);loop.push(edge);ends.push(a,b);more=true;}}}
  out.push(loop);
 }
 return out;
}
/** One side as a line: nx·x + ny·y + c is the distance to it, positive on the face's side. */
interface Side {nx:number;ny:number;c:number}
const distance=(side:Side,p:P2)=>side.nx*p[0]+side.ny*p[1]+side.c;
/** The convex polygon between the sides, counter-clockwise, or undefined when they enclose none. */
function between(sides:readonly Side[],reach:number):P2[]|undefined{
 let polygon:P2[]=[[-reach,-reach],[reach,-reach],[reach,reach],[-reach,reach]];
 for(const side of sides){
  const next:P2[]=[];
  polygon.forEach((p,i)=>{const q=polygon[(i+1)%polygon.length],a=distance(side,p),b=distance(side,q);if(a>=0)next.push(p);if(a>0&&b<0||a<0&&b>0){const u=a/(a-b);next.push([p[0]+(q[0]-p[0])*u,p[1]+(q[1]-p[1])*u]);}});
  polygon=next;if(polygon.length<3)return undefined;
 }
 return polygon.some(p=>Math.max(Math.abs(p[0]),Math.abs(p[1]))>reach*.999)?undefined:polygon;
}
/** The largest value of the product of the distances: its logarithm has one summit, found by Newton's method. */
function summit(sides:readonly Side[],polygon:readonly P2[]):number{
 let p:P2=[0,1].map(i=>polygon.reduce((s,q)=>s+q[i],0)/polygon.length) as P2;
 const value=(q:P2)=>sides.reduce((s,side)=>{const d=distance(side,q);return d>0?s+Math.log(d):-Infinity;},0);
 for(let i=0;i<60;i++){
  let gx=0,gy=0,a=0,b=0,c=0;for(const side of sides){const d=distance(side,p),x=side.nx/d,y=side.ny/d;gx+=x;gy+=y;a+=x*x;b+=x*y;c+=y*y;}
  const det=a*c-b*b,dx=(c*gx-b*gy)/det,dy=(a*gy-b*gx)/det,was=value(p);let step=1;
  while(step>1e-9&&!(value([p[0]+dx*step,p[1]+dy*step])>=was))step/=2;
  p=[p[0]+dx*step,p[1]+dy*step];if(Math.hypot(dx,dy)<1e-13*(1+Math.hypot(...p)))break;
 }
 return Math.exp(value(p));
}
const choose=(n:number,k:number)=>{let r=1;for(let i=0;i<k;i++)r=r*(n-i)/(i+1);return r;};
/** Powers of t to Bezier coefficients of the same degree. */
const bezier=(a:readonly number[])=>a.map((_,i)=>{let s=0;for(let j=0;j<=i;j++)s+=choose(i,j)/choose(a.length-1,j)*a[j];return s;});
/** The hill over the box around the polygon as a Bezier surface, `height` high at its summit. */
function hill(k:ExactKernel,sides:readonly Side[],polygon:readonly P2[],height:number,place:(x:number,y:number,z:number)=>Vec3){
 const [x0,y0]=[0,1].map(i=>Math.min(...polygon.map(p=>p[i]))),[x1,y1]=[0,1].map(i=>Math.max(...polygon.map(p=>p[i]))),n=sides.length;
 let powers=[[1]];
 for(const side of sides){
  const a=distance(side,[x0,y0]),b=side.nx*(x1-x0),d=side.ny*(y1-y0),next=Array.from({length:powers.length+1},()=>new Array<number>(powers.length+1).fill(0));
  powers.forEach((row,u)=>row.forEach((v,w)=>{next[u][w]+=v*a;next[u+1][w]+=v*b;next[u][w+1]+=v*d;}));powers=next;
 }
 const rows=powers.map(bezier),columns=rows[0].map((_,w)=>bezier(rows.map(row=>row[w]))),scale=height/summit(sides,polygon),knots=[...new Array(n+1).fill(0),...new Array(n+1).fill(1)] as number[];
 return k.sheet.nurbs({degrees:[n,n],knots:[knots,knots],points:Array.from({length:n+1},(_,u)=>Array.from({length:n+1},(_,w)=>place(x0+(x1-x0)*u/n,y0+(y1-y0)*w/n,columns[w][u]*scale)))});
}

/** `height` mm high at its summit, negative: that deep. The new surface is called `name`. */
export function domeFace(k:ExactKernel,solid:ExactSolid,index:number,height:number,name=''):ExactSolid{
 const {faces,edges}=k.topology(solid),face=faces[index];
 if(face.surface!=='plane')throw invalid(t('Only a flat face can be raised to a dome.'));
 const n=face.normal,flat=Math.abs(n[2])<.9?[0,0,1]:[1,0,0],raw=cross(flat,n),size=Math.hypot(...raw),u=raw.map(v=>v/size) as [number,number,number],v=cross(n,u) as [number,number,number],around=edges.filter(edge=>edge.faces.includes(index));
 const all=around.flatMap(edge=>edge.points),middle=[0,1,2].map(i=>(Math.min(...all.map(p=>p[i]))+Math.max(...all.map(p=>p[i])))/2),origin=middle.map((c,i)=>c+n[i]*(dot(n,face.point)-dot(n,middle))) as unknown as Vec3;
 const local=(p:readonly number[]):P2=>{const d=p.map((c,i)=>c-origin[i]);return [dot(d,u),dot(d,v)];},reach=Math.max(...all.map(p=>Math.hypot(...local(p)))),near=1e-6*Math.max(1,reach);
 const extent=(loop:readonly ExactEdgeInfo[])=>{const q=loop.flatMap(edge=>edge.points).map(local);return Math.hypot(...[0,1].map(i=>Math.max(...q.map(p=>p[i]))-Math.min(...q.map(p=>p[i]))));};
 const [outer,...holes]=loops(around,10*near).sort((a,b)=>extent(b)-extent(a)),h=Math.abs(height),place=(x:number,y:number,z:number)=>origin.map((c,i)=>c+u[i]*x+v[i]*y+n[i]*z) as unknown as Vec3;
 let dome:ExactSolid,sharp=!holes.length,lid:ExactSheet|undefined;
 const [ring]=outer;
 if(outer.every(edge=>edge.curve==='circle'&&edge.center&&Math.abs(edge.radius!-ring.radius!)<near&&Math.hypot(...edge.center.map((c,i)=>c-ring.center![i]))<near)){
  const r=ring.radius!,centre=ring.center!;
  if(h>r*(1+1e-9))throw invalid(t`A round face takes a dome of at most half a ball, here ${Number(r.toFixed(3))} mm.`);
  const ball=(r*r+h*h)/(2*h),depth=(ball-h)*Math.sign(height);
  dome=k.translate(k.sphere(ball),centre.map((c,i)=>c-n[i]*depth) as unknown as Vec3);
  const wide=2.5*ball+1,half=k.box([wide,wide,2*h]),own=k.bbox(half),level=putOn(k,k.translate(half,[-(own.min[0]+own.max[0])/2,-(own.min[1]+own.max[1])/2,(height>0?0:-2*h)-own.min[2]]),{u,v},centre);
  dome=k.intersect(dome,level);
 }else{
  const inside=outer.flatMap(edge=>edge.points).map(local),sides:Side[]=[];
  for(const edge of outer){
   if(edge.curve!=='line'){sharp=false;continue;}
   const a=local(edge.points[0]),b=local(edge.points.at(-1)!),long=Math.hypot(b[0]-a[0],b[1]-a[1]);let side:Side={nx:(a[1]-b[1])/long,ny:(b[0]-a[0])/long,c:0};side.c=-(side.nx*a[0]+side.ny*a[1]);
   if(inside.reduce((s,p)=>s+distance(side,p),0)<0)side={nx:-side.nx,ny:-side.ny,c:-side.c};
   if(inside.some(p=>distance(side,p)<-10*near))throw invalid(t('This face has a corner that points inward. A dome needs a round face or one whose corners all point outward.'));
   if(!sides.some(other=>Math.abs(other.nx-side.nx)+Math.abs(other.ny-side.ny)<1e-9&&Math.abs(other.c-side.c)<near))sides.push(side);
  }
  const polygon=sides.length<3?undefined:between(sides,1e3*Math.max(1,reach));
  if(!polygon)throw invalid(t('A dome needs a round face, or one with at least three straight sides that enclose it.'));
  if(sides.length>MAX_DOME_SIDES)throw invalid(t`A dome takes a face with at most ${MAX_DOME_SIDES} straight sides; this one has ${sides.length}.`);
  // Between the flat polygon and the hill over it.
  const column=putOn(k,k.translate(k.extrude(k.profile.polygon([polygon]),4*h),[0,0,-2*h]),{u,v},origin),base=putOn(k,k.extrude(k.profile.polygon([polygon]),1),{u,v},origin);
  const floor=k.sheet.facesOf(base,k.topology(base).faces.filter(f=>dot(f.normal,n)<-.999).map(f=>f.index)),surface=k.sheet.trim(hill(k,sides,polygon,height,place),column,'inside');
  const closed=k.sheet.stitch([floor,surface],{tolerance:Math.max(1e-5,1e-6*reach)});
  if(closed.kind!=='solid')throw failed(t('The exact kernel could not close the dome over this face.'));
  dome=closed.solid;lid=surface;
 }
 dome=k.nameFaces(dome,k.topology(dome).faces.map(f=>f.surface==='plane'?null:name||null));
 // Over the face only: its rounded corners and its holes go on through the dome.
 if(!sharp)dome=k.intersect(dome,k.sheet.thicken(k.sheet.facesOf(solid,[index]),Math.sign(height)*1.5*h));
 const before=k.volume(solid),part=k.volume(dome),fits=(made:ExactSolid|undefined):made is ExactSolid=>!!made&&k.isValid(made)&&k.solidCount(made)===k.solidCount(solid)&&(k.volume(made)-before)*height>0;
 let result:ExactSolid|undefined;
 try{result=height>0?k.union(solid,dome):k.subtract(solid,dome);}catch(error){if(!(error instanceof ExactKernelError))throw error;}
 // The Boolean can fail where the hill runs out flat into many corners: then the hill is sewn in where the face was.
 if(!fits(result)&&sharp&&lid)try{
  const sewn=k.sheet.stitch([k.sheet.facesOf(solid,faces.map(f=>f.index).filter(i=>i!==index)),lid],{tolerance:Math.max(1e-5,1e-6*reach)});
  if(sewn.kind==='solid'&&Math.abs(k.volume(sewn.solid)-before-Math.sign(height)*part)<1e-6*Math.max(1,part)){
   const old=new Set(faces.map(f=>f.name));result=k.nameFaces(sewn.solid,k.topology(sewn.solid).faces.map(f=>f.surface==='plane'||f.name&&old.has(f.name)?f.name:name||null));
  }
 }catch(error){if(!(error instanceof ExactKernelError))throw error;}
 const change=result?k.volume(result)-before:0;
 if(!fits(result))throw failed(height>0?t('The exact kernel could not join this dome to the body.'):t('This hollow is too deep: it would cut the body apart.'));
 if(height<0&&Math.abs(change+part)>1e-6*Math.max(1,part))throw failed(t('This hollow is too deep: it would break through the body.'));
 return result;
}
