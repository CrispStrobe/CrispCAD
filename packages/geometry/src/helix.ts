// SPDX-License-Identifier: BSD-3-Clause
// The meshes of CAD Script `thread` and `coil` (cad-core: code-helix.ts), and how far they are from the true surfaces.
import {checkCoil,coilRadius,coilStretch,threadVolume} from '@brickwright/cad-core';
import type {CoilDefinition,ThreadDefinition,Vec3} from '@brickwright/cad-core';
import type {CrossSection,Manifold,ManifoldToplevel} from 'manifold-3d';

type Keep=(solid:Manifold)=>Manifold;
type Rings=[number,number][][];
/** Two triangles for a twisted side: one diagonal bulges out, the other in, so taking them in turn keeps the volume right. */
const side=(out:number[],a:number,b:number,c:number,d:number,odd:boolean)=>{if(odd)out.push(a,b,d,b,c,d);else out.push(a,b,c,a,c,d);};
const solidOf=(module:ManifoldToplevel,points:readonly Vec3[],triangles:number[],mirrored:boolean,keep:Keep):Manifold=>{
 // A left-handed body is the mirror image of the right-handed one.
 const place=mirrored?points.map(([x,y,z])=>[x,-y,z]):points;
 if(mirrored)for(let i=0;i<triangles.length;i+=3)[triangles[i+1],triangles[i+2]]=[triangles[i+2],triangles[i+1]];
 return keep(new module.Manifold(new module.Mesh({numProp:3,vertProperties:new Float32Array(place.flat()),triVerts:new Uint32Array(triangles)})));
};

/** The four edges of the ridge run round the axis as helices; the strip between them, longer than the thread, is closed to
 * the axis below and above, and cut at the ends. */
export function threadSolid(module:ManifoldToplevel,thread:ThreadDefinition,keep:Keep):Manifold{
 const {crestRadius:R,rootRadius:r,crest,root,pitch,from,to,left,segments:n}=thread,flank=(pitch-crest-root)/2;
 const edges:[number,number][]=[[R,-crest/2],[R,crest/2],[r,crest/2+flank],[r,crest/2+flank+root]],first=Math.floor(n*(from/pitch-2.5)),last=Math.ceil(n*(to/pitch+1.5)),points:Vec3[]=[],triangles:number[]=[];
 for(let i=first;i<=last+n;i++)for(const [radius,z] of edges){const angle=2*Math.PI*((i%n+n)%n)/n;points.push([radius*Math.cos(angle),radius*Math.sin(angle),z+pitch*i/n]);}
 const at=(i:number,edge:number)=>edge<4?4*(i-first)+edge:4*(i-first+n);
 for(let i=first;i<last;i++)for(let e=0;e<4;e++)side(triangles,at(i,e),at(i+1,e),at(i+1,e+1),at(i,e+1),((i+e)%2+2)%2===1);
 // The rims: once round along the first edge, and back down its start.
 const below=points.push([0,0,from-4*pitch])-1,above=points.push([0,0,to+4*pitch])-1,rim=(start:number)=>[...Array.from({length:n},(_,k)=>at(start+k,0)),...[4,3,2,1].map(e=>at(start,e))];
 const low=rim(first),high=rim(last);
 low.forEach((a,k)=>triangles.push(below,low[(k+1)%low.length],a));high.forEach((a,k)=>triangles.push(above,a,high[(k+1)%high.length]));
 // Rows beyond the last strip only serve its upper rim; vertices nobody uses are dropped by the kernel.
 const long=solidOf(module,points,triangles,left,keep);
 return keep(keep(long.trimByPlane([0,0,1],from)).trimByPlane([0,0,-1],-to));
}
/** The triangles stand on circles of n sides, which take the same share off every radius; flanks are twisted besides. */
export function threadFaceting(thread:ThreadDefinition):{volume:number;sag:number}{
 const {crestRadius:R,rootRadius:r,crest,root,pitch,from,to,segments:n}=thread,step=2*Math.PI/n,flank=(pitch-crest-root)/2;
 // The ruled flank and the two triangles for one step of it enclose half the tetrahedron of its corners.
 const six=2*r*R*(1-Math.cos(step))*pitch/n+Math.sin(step)*(R-r)*(R-r)*pitch/n,area=Math.hypot(R-r,flank)*R*step,rows=2*n*(to-from)/pitch+4;
 return {volume:threadVolume(thread)*(1-Math.sin(step)/step)+rows*six/12,sag:R*(1-Math.cos(step/2))+six/area/4};
}

/** Where the profile stands after `part` of a coil: its angle, distance from the axis, height, and stretch along the axis. */
const station=(coil:CoilDefinition,part:number)=>{const radius=coilRadius(coil,part);return {angle:2*Math.PI*coil.turns*part,radius,z:coil.pitch*coil.turns*part,stretch:coilStretch(coil,radius)};};
const steps=(coil:CoilDefinition)=>Math.max(1,Math.ceil(coil.segments*coil.turns-1e-9));
export function coilSolid(module:ManifoldToplevel,profile:CrossSection,coil:CoilDefinition,keep:Keep,limited:()=>Error):Manifold{
 const rings=profile.toPolygons() as unknown as Rings,width=rings.reduce((sum,ring)=>sum+ring.length,0),count=steps(coil);
 if(!width)return keep(module.Manifold.union([]));
 const box=profile.bounds();checkCoil(coil,box.min,box.max);
 if(2*width*(count+1)>200000)throw limited();
 const points:Vec3[]=[],triangles:number[]=[];
 for(let i=0;i<=count;i++){const {angle,radius,z,stretch}=station(coil,i/count),c=Math.cos(angle),s=Math.sin(angle);for(const ring of rings)for(const [x,y] of ring)points.push([(radius+x)*c,(radius+x)*s,z+y*stretch]);}
 // Seen from ahead the profile (x outwards, y up) runs clockwise.
 for(let i=0;i<count;i++){let begin=0;for(const ring of rings){ring.forEach((_,j)=>{const p=i*width+begin+j,q=i*width+begin+(j+1)%ring.length;side(triangles,p,p+width,q+width,q,(i+j)%2===1);});begin+=ring.length;}}
 for(const [a,b,c] of module.triangulate(rings) as unknown as number[][])triangles.push(a,b,c,count*width+a,count*width+c,count*width+b);
 return solidOf(module,points,triangles,coil.left,keep);
}
export function coilFaceting(profile:CrossSection,flat:{area:number;sag:number},coil:CoilDefinition,surface:number):{volume:number;sag:number}{
 const rings=profile.toPolygons() as unknown as Rings,count=steps(coil),step=2*Math.PI*coil.turns/count,most=Math.max(coil.radius,coil.endRadius),reach=most+profile.bounds().max[0],stretch=coilStretch(coil,Math.min(coil.radius,coil.endRadius)),aside=Math.abs(coil.endRadius-coil.radius)/count;
 const length=Math.hypot(2*Math.PI*most,coil.pitch)*coil.turns+Math.abs(coil.endRadius-coil.radius),chord=reach*(1-Math.cos(step/2))+aside*step/4;
 let off=0,beside=0;
 const place=(i:number)=>{const {angle,radius,z,stretch:k}=station(coil,i/count),c=Math.cos(angle),s=Math.sin(angle);return rings.map(ring=>ring.map(([x,y]):Vec3=>[(radius+x)*c,(radius+x)*s,z+y*k]));};
 let row=place(0);
 for(let i=1;i<=count;i++){
  const next=place(i);
  row.forEach((ring,r)=>ring.forEach((a,j)=>{
   const n=(j+1)%ring.length,b=ring[n],c=next[r][n],d=next[r][j],u=b.map((v,k)=>v-a[k]),v=c.map((w,k)=>w-a[k]),w=d.map((q,k)=>q-a[k]),normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
   const six=Math.abs(normal[0]*w[0]+normal[1]*w[1]+normal[2]*w[2]),twice=Math.hypot(...normal);off+=six/12;if(twice>1e-12)beside=Math.max(beside,six/twice/4);
  }));
  row=next;
 }
 return {volume:flat.area*stretch*length+chord*surface/2+off,sag:flat.sag*stretch+chord+beside};
}
