// SPDX-License-Identifier: BSD-3-Clause
// Section probe: each body's evaluated mesh turned so the plane normal is +Z (a proper rotation, so
// the mesh winding and Manifold's outer-counterclockwise / hole-clockwise loops are kept) and cut
// with Manifold's slice; area, perimeter and loops from the section polygons. A stack scan cuts the
// same solids at evenly spaced planes across their extent along the normal.
import {SECTION_PROBE_VERSION,SECTION_SCAN_MAX_PLANES,t} from '@brickwright/cad-core';
import type {SectionBody,SectionMeasure,SectionProbeReport,SectionProbeRequest,SectionSample,Vec3} from '@brickwright/cad-core';
import type {CrossSection,Manifold,ManifoldToplevel} from 'manifold-3d';
import type {BodyMesh} from '../kernel.js';
import {GeometryResourceLimitError} from '../limits.js';

const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(v:Vec3):Vec3=>{const l=Math.hypot(...v);return [v[0]/l,v[1]/l,v[2]/l];};

/** A right-handed frame (u, v, n) with n the unit normal: u × v = n. */
export function sectionFrame(normal:Vec3){
 if(normal.length!==3||!normal.every(Number.isFinite)||!(Math.hypot(...normal)>1e-9))throw new Error(t('The section normal must not be zero.'));
 const n=unit(normal),u=unit(cross(Math.abs(n[2])<.9?[0,0,1]:[1,0,0],n)),v=cross(n,u);
 return {u,v,n};
}

function measure(section:CrossSection):SectionMeasure{
 let perimeter=0,holes=0,regions=0;
 const polygons=section.toPolygons();
 for(const loop of polygons){
  let signed=0;
  for(let i=0;i<loop.length;i++){
   const a=loop[i],b=loop[(i+1)%loop.length];
   perimeter+=Math.hypot(b[0]-a[0],b[1]-a[1]);
   signed+=a[0]*b[1]-b[0]*a[1];
  }
  if(signed<0)holes++;else regions++;
 }
 return {areaMm2:Math.max(0,section.area()),perimeterMm:perimeter,loops:polygons.length,holes,regions};
}
const empty=():SectionMeasure=>({areaMm2:0,perimeterMm:0,loops:0,holes:0,regions:0});
const add=(a:SectionMeasure,b:SectionMeasure):SectionMeasure=>({areaMm2:a.areaMm2+b.areaMm2,perimeterMm:a.perimeterMm+b.perimeterMm,loops:a.loops+b.loops,holes:a.holes+b.holes,regions:a.regions+b.regions});

export function probeSections(module:ManifoldToplevel,meshes:readonly BodyMesh[],request:SectionProbeRequest):SectionProbeReport{
 const {u,v,n}=sectionFrame(request.normal);
 const wanted=new Set(request.bodies);
 const bodies=meshes.filter(body=>!body.reference&&!body.hole&&body.indices.length&&(!wanted.size||wanted.has(body.id)));
 if(!bodies.length)throw new Error(t('The design has no solid bodies to section.'));
 if(bodies.length>64)throw new GeometryResourceLimitError(t('The section probe is limited to 64 bodies.'));
 const planes=request.scan?.planes;
 if(planes!==undefined&&(!Number.isInteger(planes)||planes<2||planes>SECTION_SCAN_MAX_PLANES))throw new Error(t`Scan between 2 and ${SECTION_SCAN_MAX_PLANES} planes.`);
 const solids:{body:BodyMesh;solid:Manifold;min:number;max:number}[]=[];
 let min=Infinity,max=-Infinity;
 try{
  for(const body of bodies){
   const P=body.positions,rotated=new Float32Array(P.length);
   let low=Infinity,high=-Infinity;
   for(let i=0;i<P.length;i+=3){
    const x=P[i],y=P[i+1],z=P[i+2],h=x*n[0]+y*n[1]+z*n[2];
    rotated[i]=x*u[0]+y*u[1]+z*u[2];rotated[i+1]=x*v[0]+y*v[1]+z*v[2];rotated[i+2]=h;
    if(h<low)low=h;if(h>high)high=h;
   }
   const mesh=new module.Mesh({numProp:3,vertProperties:rotated,triVerts:new Uint32Array(body.indices)});
   mesh.merge();
   const solid=new module.Manifold(mesh);
   solids.push({body,solid,min:low,max:high});
   if(solid.status()!=='NoError')throw new Error(t`Cannot section the evaluated body “${body.name}”.`);
   min=Math.min(min,low);max=Math.max(max,high);
  }
  const cut=(offset:number)=>{
   const results:{body:BodyMesh;measure:SectionMeasure}[]=[];
   for(const {body,solid,min:low,max:high} of solids){
    if(offset<=low||offset>=high){results.push({body,measure:empty()});continue;}
    const section=solid.slice(offset);
    try{results.push({body,measure:section.isEmpty()?empty():measure(section)});}finally{section.delete();}
   }
   return results;
  };
  const offset=request.offset??(min+max)/2;
  const at=cut(offset);
  const cutBodies:SectionBody[]=at.filter(item=>item.measure.areaMm2>0).map(item=>({id:item.body.id,name:item.body.name,...item.measure}));
  const report:SectionProbeReport={version:SECTION_PROBE_VERSION,normal:n,offset,range:{min,max},bodies:cutBodies,
   missed:at.filter(item=>!(item.measure.areaMm2>0)).map(item=>({id:item.body.id,name:item.body.name})),
   total:cutBodies.reduce<SectionMeasure>((sum,body)=>add(sum,body),empty())};
  if(planes===undefined)return report;
  const samples:SectionSample[]=[];
  for(let i=0;i<planes;i++){
   const value=min+(i+.5)*(max-min)/planes;
   samples.push({offset:value,...cut(value).reduce<SectionMeasure>((sum,item)=>add(sum,item.measure),empty())});
  }
  const filled=samples.filter(sample=>sample.areaMm2>0);
  const pick=(better:(a:SectionSample,b:SectionSample)=>boolean)=>filled.reduce<SectionSample|null>((best,sample)=>!best||better(sample,best)?sample:best,null);
  return {...report,scan:{samples,thinnest:pick((a,b)=>a.areaMm2<b.areaMm2),largest:pick((a,b)=>a.areaMm2>b.areaMm2)}};
 }finally{
  for(const {solid} of solids)solid.delete();
 }
}
