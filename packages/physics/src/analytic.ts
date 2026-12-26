// SPDX-License-Identifier: BSD-3-Clause
import type {BodyMesh} from '@brickwright/cad-geometry';
import type {PreparedCollision} from './collision.js';

/** Conservative, optional smooth contact for solid round parts. Every source
 * vertex must lie inside the convex primitive, so the excess volume bounds
 * the complete difference. Reject internal walls and recessed end faces. */
export function analyticContact(mesh:BodyMesh,prepared:PreparedCollision){
 const {min,max}=mesh.bounds,center=min.map((v,i)=>(v+max[i])/2),half=min.map((v,i)=>(max[i]-v)/2);
 const tolerance=prepared.certificate.tolerance;
 for(let axis=0;axis<3;axis++){
  const u=(axis+1)%3,v=(axis+2)%3;
  if(Math.abs(half[u]-half[v])>1e-4)continue;
  const radius=Math.max(half[u],half[v]);
  if(radius<.1||half[axis]<.1)continue;
  for(const kind of ['cylinder','capsule'] as const){
   const h=half[axis]-(kind==='capsule'?radius:0);
   if(h<=.01)continue;
   const volume=Math.PI*radius**2*(2*h+(kind==='capsule'?4*radius/3:0));
   const excess=(volume-mesh.volume)/mesh.volume;
   if(excess< -1e-6||excess>Math.min(.01,tolerance.volumeFraction))continue;
   const p=mesh.positions;
   let valid=true;
   for(let i=0;i<p.length&&valid;i+=3){
    const z=Math.abs(p[i+axis]-center[axis]);
    const d=Math.hypot(p[i+u]-center[u],p[i+v]-center[v],Math.max(0,z-h));
    valid=d<=radius+1e-5&&(d>=radius-1e-4||kind==='cylinder'&&Math.abs(z-h)<1e-5);
   }
   // The centre of every side triangle must stay near the outer surface.
   // In particular a bored cylinder with vertices only on the caps is hollow.
   const tri=mesh.indices;
   for(let i=0;i<tri.length&&valid;i+=3){
    const coord=(j:number)=>(p[tri[i]*3+j]+p[tri[i+1]*3+j]+p[tri[i+2]*3+j])/3-center[j];
    const z=Math.abs(coord(axis));
    if(kind==='cylinder'&&Math.abs(z-h)<1e-5)continue;
    valid=Math.hypot(coord(u),coord(v),Math.max(0,z-h))>=radius-Math.min(radius*.015,tolerance.boundsMm);
   }
   if(valid)return {kind,axis,radius,h,center,excess};
  }
 }
}
