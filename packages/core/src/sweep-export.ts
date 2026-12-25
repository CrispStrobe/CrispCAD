// SPDX-License-Identifier: BSD-3-Clause
// A sweep for programs that have none (OpenSCAD, JSCAD): one polyhedron per outline, put together as the profile was. That
// gives the same solid, because a sweep keeps apart what is apart in its profile.
import {t} from './i18n.js';
import {sweepCutBox,sweepLayout,sweepPoint,sweepSections} from './code-sweep.js';
import type {SweepDefinition,SweepStation} from './code-sweep.js';
import type {CodeProfile,CodeShape} from './code.js';
import type {Vec3} from './document.js';

type P2=[number,number];type M2=readonly [number,number,number,number,number,number];
const times=(a:M2,b:M2):M2=>[a[0]*b[0]+a[1]*b[3],a[0]*b[1]+a[1]*b[4],a[0]*b[2]+a[1]*b[5]+a[2],a[3]*b[0]+a[4]*b[3],a[3]*b[1]+a[4]*b[4],a[3]*b[2]+a[4]*b[5]+a[5]];
const area=(ring:readonly P2[])=>ring.reduce((sum,p,i)=>{const q=ring[(i+1)%ring.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2;
const side=(a:P2,b:P2,c:P2)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
/** Triangles (indices) of a simple anticlockwise outline, cut off corner by corner. */
export function outlineTriangles(ring:readonly P2[]):[number,number,number][]{
 const left=ring.map((_,i)=>i),out:[number,number,number][]=[];
 while(left.length>3){
  let best=-1,shape=-Infinity;
  for(let i=0;i<left.length;i++){
   const [p,q,r]=[left[(i+left.length-1)%left.length],left[i],left[(i+1)%left.length]],[a,b,c]=[ring[p],ring[q],ring[r]],turn=side(a,b,c);
   if(turn<0||left.some(j=>j!==p&&j!==q&&j!==r&&side(a,b,ring[j])>=0&&side(b,c,ring[j])>=0&&side(c,a,ring[j])>=0))continue;
   // Fat triangles first; a corner that lies on a straight line is only cut when nothing else is left.
   const quality=turn/(Math.hypot(a[0]-b[0],a[1]-b[1])**2+Math.hypot(b[0]-c[0],b[1]-c[1])**2+Math.hypot(c[0]-a[0],c[1]-a[1])**2);if(quality>shape){shape=quality;best=i;}
  }
  if(best<0)throw new Error(t('Extrusion profile intersects itself'));
  out.push([left[(best+left.length-1)%left.length],left[best],left[(best+1)%left.length]]);left.splice(best,1);
 }
 out.push([left[0],left[1],left[2]]);return out;
}
function solid(ring:readonly P2[],sweep:SweepDefinition):CodeShape{
 const outline=area(ring)<0?[...ring].reverse():ring,layout=sweepLayout(sweep),row=(s:SweepStation)=>outline.map(([x,y])=>sweepPoint(s,x,y));
 if(!layout.breaks.length)return tube(outline,layout.stations.map(row),layout.closed);
 // Corners at arcs: as the mesh kernel makes them (packages/geometry/src/sweep.ts), each section runs on and is cut at the mitre plane.
 const shapes=sweepSections(layout).map(({stations,begin,end}):CodeShape=>{
  const rows=stations.map(row),boxes:CodeShape[]=[];
  for(const [cut,last] of [[begin,false],[end,true]] as const){
   if(!cut)continue;
   const edge=last?rows[rows.length-1]:rows[0],{extra,x,y,wide,high,deep}=sweepCutBox(cut,edge.map((p):Vec3=>[p[0]-cut.at[0],p[1]-cut.at[1],p[2]-cut.at[2]])),on=edge.map(p=>p.map((v,i)=>v+cut.along[i]*extra) as Vec3);
   if(last)rows.push(on);else rows.unshift(on);
   const corner=(a:number,b:number,c:number)=>cut.at.map((v,i)=>v+x[i]*a*wide+y[i]*b*high+cut.normal[i]*c*deep) as Vec3;
   boxes.push({kind:'polyhedron',points:[0,1].flatMap(c=>[corner(-1,-1,c),corner(1,-1,c),corner(1,1,c),corner(-1,1,c)]),faces:[[0,2,1],[0,3,2],[4,5,6],[4,6,7],...[0,1,2,3].flatMap(i=>{const n=(i+1)%4;return [[i,n,n+4],[i,n+4,i+4]];})]});
  }
  const whole=tube(outline,rows,false);return boxes.length?{kind:'subtract',shapes:[whole,...boxes]}:whole;
 });
 return {kind:'union',shapes};
}
function tube(outline:readonly P2[],places:readonly (readonly Vec3[])[],closed:boolean):CodeShape{
 const n=outline.length,points:Vec3[]=places.flat(),faces:number[][]=[],rows=places.length;
 for(let i=0;i<(closed?rows:rows-1);i++)for(let j=0;j<n;j++){
  const a=i*n+j,b=i*n+(j+1)%n,d=(i+1)%rows*n+j,c=(i+1)%rows*n+(j+1)%n;
  if((i+j)%2)faces.push([a,b,d],[b,c,d]);else faces.push([a,b,c],[a,c,d]);
 }
 if(!closed){const end=(rows-1)*n;for(const [a,b,c] of outlineTriangles(outline))faces.push([a,c,b],[end+a,end+b,end+c]);}
 return {kind:'polyhedron',points,faces};
}
const inside=([x,y]:P2,ring:readonly P2[])=>ring.reduce((odd,a,i)=>{const b=ring[(i+1)%ring.length];return a[1]>y!==b[1]>y&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]?!odd:odd;},false);
/** The sweep as polyhedra; undefined where the profile needs an operation on outlines that only a kernel can do. */
export function sweepPolyhedra(profile:CodeProfile,sweep:SweepDefinition):CodeShape|undefined{
 const visit=(p:CodeProfile,m:M2):CodeShape|undefined=>{
  const made=(ring:readonly (readonly number[])[])=>solid(ring.map(([x,y]):P2=>[m[0]*x+m[1]*y+m[2],m[3]*x+m[4]*y+m[5]]),sweep);
  switch(p.kind){
   case 'empty':return {kind:'empty'};
   case 'circle':return made(Array.from({length:p.segments},(_,i)=>[p.radius*Math.cos(2*Math.PI*i/p.segments),p.radius*Math.sin(2*Math.PI*i/p.segments)]));
   case 'rectangle':{const [w,h]=p.size,x=p.center?-w/2:0,y=p.center?-h/2:0;return made([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);}
   case 'polygon':{
    // Outlines inside one another take turns: solid, hole, island.
    const depths=p.contours.map((c,i)=>p.contours.filter((o,k)=>k!==i&&inside(c[0],o)).length),levels=Array.from({length:Math.max(...depths)+1},(_,d):CodeShape=>{const shapes=p.contours.filter((_,i)=>depths[i]===d).map(made);return shapes.length===1?shapes[0]:{kind:'union',shapes};});
    return levels.slice(1).reduce<CodeShape>((body,level,i)=>({kind:i%2?'union':'subtract',shapes:[body,level]}),levels[0]);
   }
   case 'move':return visit(p.profile,times(m,[1,0,p.vector[0],0,1,p.vector[1]]));
   case 'scale':return visit(p.profile,times(m,[p.vector[0],0,0,0,p.vector[1],0]));
   case 'rotate':{const a=p.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return visit(p.profile,times(m,[c,-s,0,s,c,0]));}
   case 'affine':return visit(p.profile,times(m,p.matrix as unknown as M2));
   case 'union':case 'subtract':case 'intersect':{const shapes=p.profiles.map(q=>visit(q,m));return shapes.some(s=>!s)?undefined:{kind:p.kind,shapes:shapes as CodeShape[]};}
   default:return undefined;
  }
 };
 return visit(profile,[1,0,0,0,1,0]);
}
