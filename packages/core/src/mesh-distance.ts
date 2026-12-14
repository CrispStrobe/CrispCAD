// SPDX-License-Identifier: BSD-3-Clause
const sub=(a:readonly number[],b:readonly number[])=>a.map((v,i)=>v-b[i]),dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:readonly number[],b:readonly number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
/** Distance of a point to a triangle mesh. */
export function distanceToMesh(p:readonly number[],mesh:{readonly positions:ArrayLike<number>;readonly indices:ArrayLike<number>}):number{
 const corner=(i:number)=>[mesh.positions[3*i],mesh.positions[3*i+1],mesh.positions[3*i+2]];let best=Infinity;
 for(let k=0;k<mesh.indices.length;k+=3){
  const t3=[corner(mesh.indices[k]),corner(mesh.indices[k+1]),corner(mesh.indices[k+2])],normal=cross(sub(t3[1],t3[0]),sub(t3[2],t3[0])),l=Math.hypot(...normal);if(l<1e-18)continue;
  let inside=true;
  for(let j=0;j<3;j++){
   const s=t3[j],d=sub(t3[(j+1)%3],s),w=sub([...p],s);if(dot(cross(d,w),normal)<0)inside=false;
   const u=Math.max(0,Math.min(1,dot(w,d)/(dot(d,d)||1)));best=Math.min(best,Math.hypot(...w.map((v,i)=>v-u*d[i])));
  }
  if(inside)best=Math.min(best,Math.abs(dot(sub([...p],t3[0]),normal))/l);
 }
 return best;
}
