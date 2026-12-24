// SPDX-License-Identifier: BSD-3-Clause
// A bevel on a straight edge that ends at a rounding. Where two rounded edges meet in a corner, the crease between the two
// roundings leaves the corner in the direction of the straight edge below it, so the kernel takes the crease as part of
// the edge. Along it the angle between the faces falls from 90 degrees to nothing, and no bevel of one width follows that:
// the kernel refuses. The flat face of the straight edge's bevel is still well defined, and runs out in the rounding.
// So these edges are cut with a prism, and the end of a thread, beveled or rounded, with a turned ring; all others go to
// the kernel as before.
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ChamferOptions,ExactKernel,ExactSolid,ExactTopology,Vec2,Vec3} from '@crispcad/exact-kernel';

type EdgeChoice=Parameters<ExactKernel['chamfer']>[2];
const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const size=(a:Vec3)=>Math.hypot(a[0],a[1],a[2]),scaled=(a:Vec3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s],unit=(a:Vec3):Vec3=>scaled(a,1/(size(a)||1));

/** The prism that cuts the bevel, or undefined where this is not such an edge. */
function runOut(k:ExactKernel,{edges,faces}:ExactTopology,index:number,width:number,other?:(face:number)=>readonly [number,number]|undefined):ExactSolid|undefined{
 const edge=edges[index];if(edge?.curve!=='line'||edge.faces.length!==2)return undefined;
 const widths=other?edge.faces.map(face=>other(face)):undefined,own=widths&&(widths[0]??(widths[1]&&[widths[1][1],widths[1][0]] as const));if(other&&(!own||widths![0]&&widths![1]))return undefined;
 const [wa,wb]=own??[width,width],[one,two]=edge.faces.map(face=>faces[face]);if(one.surface!=='plane'||two.surface!=='plane')return undefined;
 const start=edge.points[0] as Vec3,end=edge.points[edge.points.length-1] as Vec3,length=size(sub(end,start)),along=unit(sub(end,start)),near=1e-6*Math.max(1,length);
 // How far the creases that run on from each end reach along the edge.
 let creases=0;const reach=[0,0];
 for(const [side,at,out] of [[0,start,scaled(along,-1)],[1,end,along]] as const){
  let square=true;
  for(const [i,other] of edges.entries()){
   if(i===index)continue;const ps=other.points as readonly Vec3[],last=ps.length-1,from=size(sub(ps[0],at))<near?0:size(sub(ps[last],at))<near?last:-1;if(from<0||last<1)continue;
   // Sampled points: the first chord of a curve leaves its tangent by a few degrees.
   const way=unit(sub(ps[from?last-1:1],ps[from]));
   if(other.curve!=='line'&&dot(way,out)>.9&&!other.faces.some(face=>edge.faces.includes(face))){creases++;reach[side]=Math.max(reach[side],...ps.map(p=>dot(sub(p,at),out)));}
   else if(Math.abs(dot(way,out))>1e-3)square=false;
  }
  // The other end has to be cut off square: there the prism ends with the edge.
  if(!reach[side]&&!square)return undefined;
 }
 if(!creases)return undefined;
 // Into each face, away from the edge, square to it. The edge must stand out: from it both faces fall away.
 const into=(face:typeof one,beside:typeof one)=>{const d=unit(cross(face.normal as Vec3,along));return dot(d,beside.normal as Vec3)<0?d:scaled(d,-1);};
 const a=into(one,two),b=into(two,one);if(!(dot(a,two.normal as Vec3)<-1e-3)||!(dot(b,one.normal as Vec3)<-1e-3))return undefined;
 const flip=dot(cross(a,b),along)<0,x=a,y=cross(along,x),flat=(p:Vec3):Vec2=>[dot(p,x),dot(p,y)];
 const mix=(s:number,t:number):Vec3=>[a[0]*s+b[0]*t,a[1]*s+b[1]*t,a[2]*s+b[2]*t];
 // The triangle at the edge, a little larger on the outside, where there is nothing to cut.
 // Its long side runs through the two points `wa` and `wb` from the edge.
 const slack=Math.max(.01,Math.min(wa,wb)*.05),corners=[mix(wa+slack,-slack*wb/wa),mix(-slack*wa/wb,wb+slack),mix(-slack*Math.max(1,wa/wb),-slack*Math.max(1,wb/wa))].map(flat);
 const prism=k.extrude(k.profile.polygon([flip?[...corners].reverse():corners]),length+reach[0]+reach[1]+(reach[0]?slack:0)+(reach[1]?slack:0));
 return place(k,prism,x,y,along,[0,1,2].map(i=>start[i]-along[i]*(reach[0]+(reach[0]?slack:0))) as unknown as Vec3);
}
/** The turned cut that bevels or rounds the end of a thread, as on a lathe: `width` from the crest inwards and along the axis. The outline
 * of such an end is an arc of the core and the flanks, cut to spirals; at the tip of the ridge no bevel along the edges closes.
 * Undefined unless all edges of one flat end are chosen and the faces beside its spirals wind on (a flat cam has upright ones). */
function threadEnd(k:ExactKernel,{edges,faces}:ExactTopology,chosen:readonly number[],width:number,round=false):ExactSolid|undefined{
 const index=faces.findIndex((face,i)=>face.surface==='plane'&&chosen.length>1&&edges.every((e,j)=>e.faces.includes(i)===chosen.includes(j)));if(index<0)return undefined;
 const normal=unit(faces[index].normal as Vec3),mine=chosen.map(i=>edges[i]),arc=mine.find(e=>e.curve==='circle'),center=arc&&circleMiddle(arc.points as readonly Vec3[]);if(!center)return undefined;
 const x=unit(sub(arc!.points[0] as Vec3,center)),y=cross(normal,x),polar=(p:Vec3)=>{const d=sub(p,center);return [Math.hypot(dot(d,x),dot(d,y)),Math.atan2(dot(d,y),dot(d,x))] as const;};
 const outer=Math.max(...mine.flatMap(e=>e.points.map(p=>polar(p as Vec3)[0]))),near=1e-3*outer,full=2*Math.PI;let spirals=0;
 for(const edge of mine){
  if(edge.curve==='circle'||edge.curve==='line')continue;
  // Distance grows evenly with the angle.
  const at=(edge.points as readonly Vec3[]).map(polar),angles=[at[0][1]];for(let i=1;i<at.length;i++)angles.push(angles[i-1]+at[i][1]-at[i-1][1]-full*Math.round((at[i][1]-at[i-1][1])/full));
  const last=at.length-1,turn=angles[last]-angles[0],rate=(at[last][0]-at[0][0])/turn;if(!(Math.abs(turn)>.1&&Math.abs(rate)>1e-6))return undefined;
  if(at.some((p,i)=>Math.abs(p[0]-at[0][0]-rate*(angles[i]-angles[0]))>near))return undefined;
  const side=edge.faces.find(f=>f!==index),winds=edges.some(e=>e.faces.includes(side!)&&e.points.some(p=>{const [r,a]=polar(p as Vec3),t=((a-angles[0])*Math.sign(turn)%full+full)%full;return t<Math.abs(turn)&&Math.abs(r-at[0][0]-rate*Math.sign(turn)*t)>10*near;}));
  if(!winds)return undefined;spirals++;
 }
 if(!spirals||!(width<outer))return undefined;
 const over=Math.max(.05,width*.1);
 if(round){
  // What stands out of a cylinder with a rounded rim: its round meets the end and the crest without a step.
  const core=k.fillet(k.translate(k.cylinder(outer,6*width),[0,0,-3*width]),width,{faceNormal:[0,0,1]});
  return place(k,k.subtract(k.translate(k.cylinder(outer+over,width+over),[0,0,(over-width)/2]),core),x,y,normal,center);
 }
 const ring=k.revolve(k.profile.polygon([[[Math.max(0,outer-width-over),over],[outer+over,-width-over],[outer+over,over]]]),360);
 return place(k,ring,x,y,normal,center);
}
/** The middle of the circle through sampled points. */
function circleMiddle(points:readonly Vec3[]):Vec3|undefined{
 if(points.length<3)return undefined;const a=points[0],u=sub(points[Math.floor(points.length/3)],a),v=sub(points[Math.floor(points.length*2/3)],a),n=cross(u,v),nn=dot(n,n);if(!(nn>1e-18))return undefined;
 const p=cross(n,u),q=cross(v,n),s=dot(v,v)/(2*nn),t=dot(u,u)/(2*nn);return [0,1,2].map(i=>a[i]+p[i]*s+q[i]*t) as unknown as Vec3;
}
/** Turn a solid's axes to x, y, z and move its origin. */
function place(k:ExactKernel,solid:ExactSolid,x:Vec3,y:Vec3,z:Vec3,at:Vec3):ExactSolid{
 const trace=x[0]+y[1]+z[2],angle=Math.acos(Math.max(-1,Math.min(1,(trace-1)/2)));let axis:Vec3=[y[2]-z[1],z[0]-x[2],x[1]-y[0]],out=solid;
 if(angle>1e-12){
  if(size(axis)<1e-6){const columns:Vec3[]=[[x[0]+1,x[1],x[2]],[y[0],y[1]+1,y[2]],[z[0],z[1],z[2]+1]];axis=columns.reduce((m,c)=>size(c)>size(m)?c:m);}
  out=k.rotate(out,unit(axis),angle*180/Math.PI);
 }
 return k.translate(out,at);
}
/** The numbers of the chosen edges; those of a face given by its direction are the edges round it. */
function chosenEdges({edges,faces}:ExactTopology,choice:Exclude<NonNullable<EdgeChoice>,'all'>):readonly number[]|undefined{
 if('edgeIndices' in choice)return choice.edgeIndices;
 const way=unit(choice.faceNormal as Vec3),found=faces.flatMap((face,i)=>face.surface==='plane'&&size(sub(unit(face.normal as Vec3),way))<1e-6?[i]:[]);
 return found.length===1?edges.flatMap((e,i)=>e.faces.includes(found[0])?[i]:[]):undefined;
}
/** `k.fillet`, also on the end of a thread. */
export function filletEdges(k:ExactKernel,source:ExactSolid,radius:Parameters<ExactKernel['fillet']>[1],edges?:EdgeChoice):ExactSolid{
 try{return k.fillet(source,radius,edges);}
 catch(error){
  if(!(error instanceof ExactKernelError)||error.code!=='kernel-failure'||!edges||edges==='all'||typeof radius!=='number')throw error;
  const topology=k.topology(source),chosen=chosenEdges(topology,edges),turned=chosen&&threadEnd(k,topology,chosen,radius,true);if(!turned)throw error;
  const made=k.subtract(source,turned);if(k.solidCount(made)!==k.solidCount(source)||!(k.volume(made)<k.volume(source))||!k.isValid(made))throw error;
  return made;
 }
}
/** `k.chamfer`, also on straight edges whose end runs into the crease between two roundings, and on the end of a thread. */
export function chamferEdges(k:ExactKernel,source:ExactSolid,width:number,edges?:EdgeChoice,options?:ChamferOptions):ExactSolid{
 try{return k.chamfer(source,width,edges,options);}
 catch(error){
  if(!(error instanceof ExactKernelError)||error.code!=='kernel-failure'||!edges||edges==='all')throw error;
  const topology=k.topology(source),chosen=chosenEdges(topology,edges);if(!chosen)throw error;
  const reference=options&&('faceIndices' in options.reference?options.reference.faceIndices:undefined);if(options&&!reference)throw error;
  const turned=options?undefined:threadEnd(k,topology,chosen,width);
  if(turned){
   const made=k.subtract(source,turned);if(k.solidCount(made)!==k.solidCount(source)||!(k.volume(made)<k.volume(source))||!k.isValid(made))throw error;
   return made;
  }
  const beside=(index:number)=>{
   if(!options)return width;if(options.distance2!==undefined)return options.distance2;
   // The angle at the measured face: the bevel, the two faces and the edge make a triangle.
   const [one,two]=topology.edges[index].faces.map(face=>topology.faces[face].normal as Vec3),corner=Math.PI-Math.acos(Math.max(-1,Math.min(1,dot(one,two)))),angle=options.angle*Math.PI/180;return width*Math.sin(angle)/Math.sin(Math.PI-corner-angle);
  };
  const cuts:ExactSolid[]=[],rest:number[]=[];
  for(const index of chosen){const cut=runOut(k,topology,index,width,reference&&(face=>reference.includes(face)?[width,beside(index)]:undefined));if(cut)cuts.push(cut);else rest.push(index);}
  if(!cuts.length)throw error;
  const box=k.bbox(source),span=Math.min(...topology.edges.filter((_,i)=>chosen.includes(i)).flatMap(e=>e.faces.flatMap(f=>topology.edges.filter(o=>o.faces.includes(f)&&o.curve==='line').map(o=>o.length))),size(sub(box.max as Vec3,box.min as Vec3)));
  // The kernel measures whether a width has room; a cut would take whatever is there.
  if(Math.max(width,...chosen.map(beside))>=span||chosen.some(index=>!(beside(index)>0)))throw error;
  const base=rest.length?k.chamfer(source,width,{edgeIndices:rest},options):source,made=k.subtract(base,...cuts);
  if(k.solidCount(made)!==k.solidCount(base)||!(k.volume(made)<k.volume(base)))throw error;
  return made;
 }
}
