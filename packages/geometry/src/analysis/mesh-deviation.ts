// SPDX-License-Identifier: BSD-3-Clause
import {localToWorldPoint,t} from '@brickwright/cad-core';
import type {MeshDeviation,SurfaceDeviation,Transform,Vec3} from '@brickwright/cad-core';
import {TriangleBvh} from './meshBvh.js';

type Mesh={positions:ArrayLike<number>;indices:ArrayLike<number>};
type Options={perFace?:boolean;transform?:Transform};

function placed(mesh:Mesh,transform?:Transform):Mesh{
 const {positions:p,indices}=mesh;
 const invalid=()=>{throw new Error(t('The mesh has invalid or excessive triangle data.'));};
 if(p.length%3||indices.length%3)invalid();
 const a=transform?new Float64Array(p.length):undefined;
 for(let i=0;i<p.length;i+=3){
  if(a&&transform)a.set(localToWorldPoint([p[i],p[i+1],p[i+2]],transform),i);
  const v=a??p;
  if(!Number.isFinite(v[i])||!Number.isFinite(v[i+1])||!Number.isFinite(v[i+2]))invalid();
 }
 for(let i=0;i<indices.length;i++)if(!Number.isInteger(indices[i])||indices[i]<0||indices[i]>=p.length/3)invalid();
 return {positions:a??p,indices};
}

function point(mesh:Mesh,index:number):Vec3{
 const i=mesh.indices[index]*3,p=mesh.positions;
 return [p[i],p[i+1],p[i+2]];
}
const midpoint=(a:Vec3,b:Vec3):Vec3=>[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2];
function key(a:Vec3,b:Vec3,c:Vec3){
 return [a.join(),b.join(),c.join()].sort().join('|');
}

// A matching triangle has exactly zero distance regardless of vertex sharing,
// winding or triangle order. Only unpaired faces require nearest-point probes.
function directed(source:Mesh,target:Mesh,perFace:boolean):SurfaceDeviation{
 const empty={maxMm:null,rmsMm:null,samples:0};
 if(!source.indices.length||!target.indices.length)return empty;
 const same=new Set<string>();
 for(let i=0;i<target.indices.length;i+=3){
  const a=point(target,i),b=point(target,i+1),c=point(target,i+2);
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
  // Use the BVH's area cutoff so a collapsed target cannot witness itself.
  if(Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)>=2e-12)same.add(key(a,b,c));
 }
 if(!same.size)return empty;
 let bvh:TriangleBvh|undefined,maximum=0,sum=0;
 let worst:SurfaceDeviation['worst'];
 const faceMm=perFace?new Float64Array(source.indices.length/3):undefined;
 for(let i=0;i<source.indices.length;i+=3){
  const a=point(source,i),b=point(source,i+1),c=point(source,i+2);
  if(same.has(key(a,b,c)))continue;
  bvh??=new TriangleBvh({vertices:target.positions,triangles:target.indices});
  const centre:Vec3=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3,(a[2]+b[2]+c[2])/3];
  for(const sample of [a,b,c,midpoint(a,b),midpoint(b,c),midpoint(c,a),centre]){
   const hit=bvh.closestPoint(sample);
   if(!hit)return empty;
   const d=hit.distance;
   sum+=d*d;
   if(d>maximum){
    maximum=d;
    worst={triangle:i/3,point:sample,nearest:hit.point};
   }
   if(faceMm&&d>faceMm[i/3])faceMm[i/3]=d;
  }
 }
 const samples=source.indices.length/3*7;
 return {maxMm:maximum,rmsMm:Math.sqrt(sum/samples),samples,...(worst?{worst}:{}),...(faceMm?{faceMm}:{})};
}

/** Symmetric sampled surface distances in mm. Both meshes must share a frame.
 * This is neither a Hausdorff bound nor an area-weighted integral. */
export function measureMeshDeviation(original:Mesh,repaired:Mesh,options:Options={}):MeshDeviation{
 const a=placed(original,options.transform),b=placed(repaired,options.transform);
 const forward=directed(a,b,!!options.perFace),reverse=directed(b,a,!!options.perFace);
 return {originalToRepaired:forward,repairedToOriginal:reverse,
  maxMm:forward.maxMm===null||reverse.maxMm===null?null:Math.max(forward.maxMm,reverse.maxMm)};
}
