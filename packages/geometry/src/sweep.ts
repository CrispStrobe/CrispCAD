// SPDX-License-Identifier: BSD-3-Clause
// The mesh of a CAD Script `sweep`: the profile's outlines at every station of the path (cad-core: code-sweep.ts), joined
// side by side and closed at the ends. A sweep that would run through itself is refused, not built.
import {sweepLayout,sweepPoint,t} from '@brickwright/cad-core';
import type {SweepDefinition,SweepStation,Vec3} from '@brickwright/cad-core';
import type {CrossSection,Manifold,ManifoldToplevel} from 'manifold-3d';

type Rings=[number,number][][];
const folds=()=>new Error(t('The sweep would run through itself at a tight bend or corner. Use a smaller profile, a larger radius or longer straight parts.'));
const crosses=()=>new Error(t('The sweep would run through itself: its path comes too close to another part of itself.'));
interface Skin {rings:Rings;caps:readonly (readonly number[])[];rows:Vec3[][]}
/** Triangles of the rows from `first` to `last` (which may run past the end of a closed path). */
function skin({rings,caps,rows}:Skin,first:number,last:number,ends:boolean):{points:Vec3[];triangles:number[]}{
 const width=rows[0].length,wraps=!ends,count=wraps?last-first:last-first+1,points:Vec3[]=[],triangles:number[]=[];
 for(let i=0;i<count;i++)points.push(...rows[(first+i)%rows.length]);
 for(let i=0;i<last-first;i++){
  const a=i*width,b=(wraps?(i+1)%count:i+1)*width;let begin=0;
  for(const ring of rings){for(let j=0;j<ring.length;j++){const p=begin+j,q=begin+(j+1)%ring.length;
    // A twisted side bulges out with one diagonal and in with the other; taking them in turn, the volume comes out right.
    if((first+i+j)%2)triangles.push(a+p,a+q,b+p,a+q,b+q,b+p);else triangles.push(a+p,a+q,b+q,a+p,b+q,b+p);}begin+=ring.length;}
 }
 if(ends){const end=(count-1)*width;for(const [a,b,c] of caps)triangles.push(a,c,b,end+a,end+b,end+c);}
 return {points,triangles};
}
const CHUNKS=24;
export function sweepSolid(module:ManifoldToplevel,profile:CrossSection,sweep:SweepDefinition,keep:(solid:Manifold)=>Manifold,limited:()=>Error):Manifold{
 const layout=sweepLayout(sweep),{stations,closed}=layout,rings=profile.toPolygons() as unknown as Rings,width=rings.reduce((n,ring)=>n+ring.length,0);
 if(!width)return keep(module.Manifold.union([]));
 if(2*width*(stations.length+1)>200000)throw limited();
 const place=(s:SweepStation)=>rings.flatMap(ring=>ring.map(([x,y])=>sweepPoint(s,x,y))),rows=stations.map(place),spans=closed?rows.length:rows.length-1;
 // Every point of the outline has to move forwards from station to station.
 for(let i=0;i<spans;i++){
  const n=(i+1)%rows.length,a=stations[i].at,b=stations[n].at,on=b.map((v,k)=>v-a[k]),length=Math.hypot(...on);
  for(let j=0;j<width;j++){const p=rows[i][j],q=rows[n][j];if(!((q[0]-p[0])*on[0]+(q[1]-p[1])*on[1]+(q[2]-p[2])*on[2]>1e-9*length*length))throw folds();}
 }
 const body:Skin={rings,caps:module.triangulate(rings) as unknown as number[][],rows};
 const solid=(first:number,last:number,ends:boolean)=>{
  const {points,triangles}=skin(body,first,last,ends),mesh=new module.Mesh({numProp:3,vertProperties:new Float32Array(points.flat()),triVerts:new Uint32Array(triangles)});
  return keep(new module.Manifold(mesh));
 };
 const whole=solid(0,spans,!closed);
 // Parts that are not neighbours must not share any space.
 const parts=Math.min(CHUNKS,spans);
 if(parts>2){
  const pieces=Array.from({length:parts},(_,i)=>solid(Math.floor(i*spans/parts),Math.floor((i+1)*spans/parts),true)),boxes=pieces.map(p=>p.boundingBox()),least=1e-6*Math.abs(whole.volume());
  for(let i=0;i<parts;i++)for(let j=i+2;j<parts;j++){
   if(closed&&i===0&&j===parts-1||[0,1,2].some(k=>boxes[i].min[k]>=boxes[j].max[k]||boxes[j].min[k]>=boxes[i].max[k]))continue;
   if(keep(module.Manifold.intersection([pieces[i],pieces[j]])).volume()>least)throw crosses();
  }
 }
 return whole;
}
/** How far the triangles can be from the true sweep: by the profile's own straight sides, by the straight steps along the
 * path, and by the two flat triangles that stand for each twisted side. */
export function sweepFaceting(profile:CrossSection,flat:{area:number;sag:number},sweep:SweepDefinition,surface:number):{volume:number;sag:number}{
 const {stations,closed,length,radius,step,twistStep}=sweepLayout(sweep),rings=profile.toPolygons() as unknown as Rings,most=Math.max(1,sweep.scale);
 const reach=most*rings.flat().reduce((m,[x,y])=>Math.max(m,Math.hypot(x,y)),0),both=step+twistStep,wide=stations.length>1?Math.abs(sweep.scale-1)*reach/(stations.length-1):0;
 const bend=maxRadius(sweep),chord=bend*step*step/8+reach*both*both/8+(both?wide*both/4:0);
 let beside=0,off=0;
 if(twistStep||wide||step){
  const rows=stations.map(s=>rings.map(ring=>ring.map(([x,y])=>sweepPoint(s,x,y)))),spans=closed?rows.length:rows.length-1;
  for(let i=0;i<spans;i++)rows[i].forEach((ring,r)=>ring.forEach((a,j)=>{
   const n=(j+1)%ring.length,next=rows[(i+1)%rows.length][r],b=ring[n],c=next[n],d=next[j],u=b.map((v,k)=>v-a[k]),v=c.map((w,k)=>w-a[k]),w=d.map((z,k)=>z-a[k]);
   const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],six=Math.abs(normal[0]*w[0]+normal[1]*w[1]+normal[2]*w[2]);
   // The ruled face and the two triangles enclose half the volume of the tetrahedron of the four corners.
   off+=six/12;const twice=Math.hypot(...normal);if(twice>1e-12)beside=Math.max(beside,six/twice/4);
  }));
 }
 return {volume:flat.area*most*most*length*(1+(Number.isFinite(radius)?reach/radius:0))+chord*surface+off,sag:flat.sag*most+chord+beside};
}
const maxRadius=(sweep:SweepDefinition):number=>{
 const points=[sweep.path.start,...sweep.path.segments.map(s=>s.to)];
 // The radius of each arc, from its three points: a·b·c / (4·area).
 return sweep.path.segments.reduce((most,s,i)=>{if(s.kind!=='arc')return most;const [a,b,c]=[points[i],s.via,s.to],d=(p:Vec3,q:Vec3)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]),u=b.map((v,k)=>v-a[k]),v=c.map((w,k)=>w-a[k]);return Math.max(most,d(a,b)*d(b,c)*d(c,a)/(2*Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])));},0);
};
