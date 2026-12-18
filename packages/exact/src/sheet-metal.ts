// SPDX-License-Identifier: BSD-3-Clause
// Sheet metal on the exact kernel (document version 61, packages/core/src/sheet-metal.ts).
//
// The kernel folds, adds flanges and unfolds. What it does not know is which part of a bent body is which, so
// every solid made here carries a `SheetPart`: the flat regions of the sheet (the plate, each flange, the far side
// of each fold) with the names of their two sides and their frames, and the bends between them. The regions are
// also laid out flat, by the same formula the kernel unfolds with; that gives places on the sheet which stay put
// when a bend changes, says when a cut-out would reach into a bend, and finds parts that overlap in the flat
// (the kernel joins those without a word).
//
// New faces get names (`<feature>:g…`): `fi`, `fo` the inside and outside of a flange or of the side a fold moved,
// `fe` a flange's free end, `fs`, `fz` its two ends along the edge, `fbi`, `fbo`, `fbs`, `fbz` the same of the bend, each
// with the number of the edge; `go(a)` and `g(a)` pieces a fold made of another face a, moved and in the bend; the walls of a
// cut-out are named as those of an extruded sketch.
import {DEFAULT_K_FACTOR,MIN_BEND_RADIUS,MAX_FEATURE_FACE_NAME,exactFeatureFaceName,exactMadeFaceName,isExactFaceName,t} from '@brickwright/cad-core';
import type {BendReport,CadDocument,EvaluatedSheetMetal,ExactFaceChoice,FlatPatternBend,FlatPatternOverlap,FlatPatternReport,FlatPatternRequest,PlanarSketch,SketchLoop,SketchPoint,Vec3} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactFaceInfo,ExactKernel,ExactSolid,ExactTopology} from '@crispcad/exact-kernel';
import {nameExtruded,sketchSource} from './face-names.js';
import {checkBendOrder} from './bend-order.js';
import {facewiseMesh} from './face-mesh.js';

type V3=readonly number[];
type V2=readonly [number,number];
const dot=(a:V3,b:V3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],add=(a:V3,b:V3,s=1):Vec3=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s],sub=(a:V3,b:V3):Vec3=>add(a,b,-1),times=(a:V3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const cross=(a:V3,b:V3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],length=(a:V3)=>Math.hypot(a[0],a[1],a[2]),unit=(a:V3):Vec3=>times(a,1/(length(a)||1));
const RAD=Math.PI/180;
const invalid=(message:string):never=>{throw new ExactKernelError('invalid-input',message);};

/** Where the plane of a region's first side lies: `origin` is its place 0,0, `n` points out of the sheet. */
interface Frame {origin:Vec3;u:Vec3;v:Vec3;n:Vec3}
/** A place (x, y) of a region in the flat layout: o + x·u + y·v. */
interface Layout {o:V2;u:V2;v:V2}
interface SheetRegion {feature:string;a:string;b:string;frame:Frame;flat:Layout}
interface SheetBend {
 feature:string;inner:string;outer:string;
 angle:number;radius:number;kFactor:number;din:boolean;allowance:number;
 /** Flanges: whether the sheet was cut back for the bend, and by how much. */
 position?:'inward'|'edge';cutBack?:number;
 /** A point of the axis, the directions along it, from it to where the bend starts, and away from the fixed side. */
 axis:Vec3;along:Vec3;start:Vec3;out:Vec3;
 from:number;to:number;
 /** In the layout: the corner the strip starts at, the directions along and across it, and its extent along. */
 strip:{o:V2;u:V2;v:V2;from:number;to:number};
 /** Towards the side the first faces look to. */
 up:boolean;
}
/** What is known about a sheet-metal solid. Never changed in place. */
export interface SheetPart {readonly thickness:number;readonly radius:number;readonly kFactor:number|'din6935';readonly regions:readonly SheetRegion[];readonly bends:readonly SheetBend[]}
const parts=new WeakMap<ExactSolid,SheetPart>();
export const sheetPartOf=(solid:ExactSolid):SheetPart|undefined=>parts.get(solid);
/** Says that `solid` is the same sheet as `from` (a hole was drilled, a corner rounded). */
export function keepSheetPart(from:ExactSolid|undefined,solid:ExactSolid):ExactSolid{const part=from&&parts.get(from);if(part&&from!==solid)parts.set(solid,part);return solid;}
/** `solid` is `from` moved by `point` (directions by `turn`) and scaled by the same factor every way. */
export function moveSheetPart(from:ExactSolid,solid:ExactSolid,turn:(v:Vec3)=>Vec3,point:(p:Vec3)=>Vec3,scale=1):ExactSolid{
 const part=parts.get(from);if(!part)return solid;
 const place=(p:V2):V2=>[p[0]*scale,p[1]*scale],frame=(f:Frame):Frame=>({origin:point(f.origin),u:turn(f.u),v:turn(f.v),n:turn(f.n)});
 parts.set(solid,{...part,thickness:part.thickness*scale,regions:part.regions.map(region=>({...region,frame:frame(region.frame),flat:{...region.flat,o:place(region.flat.o)}})),
  bends:part.bends.map(bend=>({...bend,radius:bend.radius*scale,allowance:bend.allowance*scale,axis:point(bend.axis),along:turn(bend.along),start:turn(bend.start),out:turn(bend.out),strip:{...bend.strip,o:place(bend.strip.o),from:bend.strip.from*scale,to:bend.strip.to*scale}}))});
 return solid;
}

/** The values a flange or fold was built with. */
export function bendReport(solid:ExactSolid,feature:string):BendReport|undefined{
 const bend=parts.get(solid)?.bends.find(b=>b.feature===feature);
 return bend&&{radius:bend.radius,kFactor:bend.kFactor,kSource:bend.din?'din6935':'feature',allowance:bend.allowance,...(bend.position?{bendPosition:bend.position,cutBack:bend.cutBack??0}:{})};
}

const laid=(flat:Layout,x:number,y:number):V2=>[flat.o[0]+x*flat.u[0]+y*flat.v[0],flat.o[1]+x*flat.u[1]+y*flat.v[1]];
const laidAlong=(flat:Layout,x:number,y:number):V2=>[x*flat.u[0]+y*flat.v[0],x*flat.u[1]+y*flat.v[1]];
const inFrame=(frame:Frame,p:V3):V2=>{const q=sub(p,frame.origin);return [dot(q,frame.u),dot(q,frame.v)];};
const placed=(frame:Frame,x:number,y:number):Vec3=>add(add(frame.origin,frame.u,x),frame.v,y);
const needPart=(solid:ExactSolid):SheetPart=>parts.get(solid)??invalid(t('This body is not sheet metal. Make a sheet of a flat plate first (sheetmetal plate).'));
const near=(a:number,b:number,scale:number)=>Math.abs(a-b)<=1e-6*Math.max(1,scale);

/** A flat plate as a sheet: two equal faces a thickness apart and nothing else but a rim square to them. */
function makeSheet(k:ExactKernel,source:ExactSolid,settings:EvaluatedSheetMetal):ExactSolid{
 const flat=():never=>invalid(t('A sheet is a flat plate of one thickness: extrude a closed sketch, and round or bevel its edges after bending.'));
 if(k.solidCount(source)!==1)return invalid(t('A sheet is one piece; this body has several.'));
 const {faces}=k.topology(source),main=faces.filter(f=>f.surface==='plane').sort((p,q)=>q.area-p.area)[0];
 if(!main)return flat();
 const other=faces.filter(f=>f.surface==='plane'&&dot(f.normal,main.normal)<-1+1e-9&&near(f.area,main.area,main.area)).sort((p,q)=>dot(sub(main.point,q.point),main.normal)-dot(sub(main.point,p.point),main.normal))[0];
 const thickness=other?dot(sub(main.point,other.point),main.normal):0;
 if(!other||!(thickness>0)||!near(k.volume(source),thickness*main.area,thickness*main.area))return flat();
 const strongest=[0,1,2].reduce((best,i)=>Math.abs(main.normal[i])>Math.abs(main.normal[best])+1e-9?i:best,0),a=main.normal[strongest]>0?main:other,b=a===main?other:main,n=unit(a.normal);
 if(!a.name||!b.name)return flat();
 // The plate's own coordinates: those of the sketch it was drawn with.
 const right=strongest===0?[0,1,0]:[1,0,0],u=unit(add(right,n,-dot(right,n))),up=strongest===2?[0,1,0]:[0,0,1],v=unit(add(add(up,n,-dot(up,n)),u,-dot(up,u)));
 const solid=k.nameFaces(source,faces.map(()=>null));
 parts.set(solid,{thickness,radius:settings.size,kFactor:settings.kFactor??DEFAULT_K_FACTOR,regions:[{feature:'',a:a.name,b:b.name,frame:{origin:times(n,dot(n,a.point)),u,v,n},flat:{o:[0,0],u:[1,0],v:[0,1]}}],bends:[]});
 return solid;
}

/** The radius, K-factor and allowance of one bend. */
function bendValues(k:ExactKernel,part:SheetPart,settings:EvaluatedSheetMetal,angle:number):Pick<SheetBend,'angle'|'radius'|'kFactor'|'din'|'allowance'>{
 const radius=settings.radius??part.radius,given=settings.kFactor??part.kFactor,{thickness}=part;
 if(!(radius>=MIN_BEND_RADIUS))invalid(t`The inside radius of a bend must be at least ${MIN_BEND_RADIUS} mm.`);
 // DIN 6935 gives the factor from radius and thickness; the kernel folds with numbers.
 const kFactor=given==='din6935'?(k.sheetMetal.bendAllowance(90,{radius,thickness,kFactor:'din6935'})/(90*RAD)-radius)/thickness:given;
 return {angle,radius,kFactor,din:given==='din6935',allowance:angle*RAD*(radius+kFactor*thickness)};
}
const shown=(value:number)=>String(Number(value.toFixed(3)));
/** The kernel's refusals in our words, with what to do about them. */
function bendError(error:unknown,allowance:number):never{
 const message=error instanceof Error?error.message:String(error);
 if(/not cut free/i.test(message))return invalid(t`Beside this bend the sheet stands still, so it would tear. Cut a slot at both ends of the bend first, from the edge to at least ${shown(allowance/2)} mm past the bend line, or bend along a whole side.`);
 if(/does not cross the sheet/i.test(message))return invalid(t('The bend line does not cross the sheet.'));
 if(/does not cut the sheet in two/i.test(message))return invalid(t`The bend does not divide the sheet in two. Keep the line at least ${shown(allowance/2)} mm away from edges along it, and let it cross the whole sheet.`);
 if(/holds more than the sheet/i.test(message))return invalid(t('Another bend or flange stands where this bend would be. Move the bend line.'));
 throw error;
}
/** The common volume of two solids. */
const overlap=(k:ExactKernel,a:ExactSolid,b:ExactSolid):number=>{
 const p=k.bbox(a),q=k.bbox(b);if([0,1,2].some(i=>p.max[i]<=q.min[i]||q.max[i]<=p.min[i]))return 0;
 const common=k.intersect(a,b);return Math.abs(k.volume(common));
};
/** A solid drawn in the XY plane and up, put on a frame: X to u, Y to v, Z to u × v. */
export function putOn(k:ExactKernel,solid:ExactSolid,{u,v}:Pick<Frame,'u'|'v'>&Partial<Frame>,origin:V3):ExactSolid{
 const w=cross(u,v),m=[[u[0],v[0],w[0]],[u[1],v[1],w[1]],[u[2],v[2],w[2]]],trace=m[0][0]+m[1][1]+m[2][2],cos=Math.max(-1,Math.min(1,(trace-1)/2));
 const skew:Vec3=[m[2][1]-m[1][2],m[0][2]-m[2][0],m[1][0]-m[0][1]],sin=length(skew)/2;let out=solid;
 if(sin>1e-12)out=k.rotate(out,unit(skew) as [number,number,number],Math.atan2(sin,cos)/RAD);
 else if(cos<0){
  // Half a turn: the axis is the direction the matrix keeps.
  const i=[0,1,2].reduce((best,j)=>m[j][j]>m[best][best]?j:best,0),axis=[0,1,2].map(j=>(m[j][i]+(i===j?1:0))/2);
  out=k.rotate(out,unit(axis) as [number,number,number],180);
 }
 return k.translate(out,[origin[0],origin[1],origin[2]]);
}

/** Whether faces of group 0 and group 1 of a solid pass through each other, on its triangles. */
function piercing(k:ExactKernel,solid:ExactSolid,group:(face:number)=>0|1|undefined):boolean{
 const mesh=facewiseMesh(k,solid,{tolerance:.02,angleDeg:10,faces:true});if(!mesh?.faceOf)return false;
 type Triangle={p:Vec3[];min:number[];max:number[]};const sides:[Triangle[],Triangle[]]=[[],[]];
 for(let i=0;i<mesh.faceOf.length;i++){
  const side=group(mesh.faceOf[i]);if(side===undefined)continue;
  const p=[0,1,2].map(j=>{const v=3*mesh.indices[3*i+j];return [mesh.positions[v],mesh.positions[v+1],mesh.positions[v+2]] as Vec3;});
  sides[side].push({p,min:[0,1,2].map(a=>Math.min(p[0][a],p[1][a],p[2][a])),max:[0,1,2].map(a=>Math.max(p[0][a],p[1][a],p[2][a]))});
 }
 // An edge of one goes through the inside of the other.
 const through=(a:Triangle,b:Triangle)=>{
  const [p,q,r]=b.p,n=cross(sub(q,p),sub(r,p)),size=length(n);if(size<1e-12)return false;
  const heights=a.p.map(v=>dot(sub(v,p),n)/size);
  return [0,1,2].some(i=>{
   const j=(i+1)%3,h=heights[i],g=heights[j];if(!(h>1e-5&&g<-1e-5||h<-1e-5&&g>1e-5))return false;
   const at=add(a.p[i],sub(a.p[j],a.p[i]),h/(h-g));
   return [[p,q],[q,r],[r,p]].every(([from,to])=>dot(cross(sub(to,from),sub(at,from)),n)>=0);
  });
 };
 return sides[0].some(a=>sides[1].some(b=>[0,1,2].every(i=>a.min[i]<b.max[i]&&b.min[i]<a.max[i])&&(through(a,b)||through(b,a))));
}
const sameFace=(a:ExactFaceInfo,b:ExactFaceInfo,size:number)=>a.name===b.name&&a.surface===b.surface&&near(a.area,b.area,a.area)&&(a.surface!=='plane'?near(a.radius??0,b.radius??0,size):dot(a.normal,b.normal)>1-1e-9&&Math.abs(dot(sub(a.point,b.point),a.normal))<1e-6*Math.max(1,size));
const sizeOf=(topology:ExactTopology)=>topology.edges.reduce((m,e)=>e.points.reduce((n,p)=>Math.max(n,Math.abs(p[0]),Math.abs(p[1]),Math.abs(p[2])),m),1);
/** Names without an owner, by position, so that every face has one. */
function finish(k:ExactKernel,solid:ExactSolid,topology:ExactTopology,feature:string,names:(string|null)[]):ExactSolid{
 const rest=topology.faces.filter((face,i)=>!isExactFaceName(names[i]??face.name)).sort((p,q)=>p.point[0]-q.point[0]||p.point[1]-q.point[1]||p.point[2]-q.point[2]);
 rest.forEach((face,i)=>{names[face.index]=exactMadeFaceName(feature,`w${i}.${rest.length}`);});
 return k.nameFaces(solid,names);
}
/** One edge to bend at: its ends, and the region and side it belongs to. */
interface BendEdge {p:V3;q:V3;region:number;top:boolean}
function bendEdge(part:SheetPart,topology:ExactTopology,index:number):BendEdge{
 const edge=topology.edges[index],names=edge.faces.map(f=>topology.faces[f].name);
 const region=part.regions.findIndex(r=>names.includes(r.a)||names.includes(r.b)),found=part.regions[region];
 const main=found&&edge.faces.find(f=>[found.a,found.b].includes(topology.faces[f].name!)),rim=edge.faces.find(f=>f!==main);
 if(!found||main===undefined||rim===undefined||edge.curve!=='line'||Math.abs(dot(topology.faces[rim].normal,topology.faces[main].normal))>1e-6||topology.faces[rim].surface!=='plane')
  return invalid(t('A flange stands on a straight edge between a flat side of the sheet and its rim. Choose such an edge.'));
 return {p:edge.points[0],q:edge.points.at(-1)!,region,top:topology.faces[main].name===found.a};
}
/** What is left of an edge after other flanges cut the sheet back at its ends: the straight edge on the same line, on the same
 * flat side. `shift` moves the line. */
function edgeOn(topology:ExactTopology,part:SheetPart,edge:BendEdge,shift:V3=[0,0,0]):{index:number;p:V3;q:V3}[]{
 const way=unit(sub(edge.q,edge.p)),from=add(edge.p,shift),side=edge.top?part.regions[edge.region].a:part.regions[edge.region].b,on=(p:V3)=>length(cross(sub(p,from),way))<1e-5*Math.max(1,length(from));
 return topology.edges.flatMap(e=>e.curve==='line'&&e.faces.some(f=>topology.faces[f].name===side&&topology.faces[f].surface==='plane')&&on(e.points[0])&&on(e.points.at(-1)!)?[{index:e.index,p:e.points[0],q:e.points.at(-1)!}]:[]);
}
/** The closed loops a face's edges form. */
function loopsOf(topology:ExactTopology,face:number):number{
 const ends:V3[]=[],group:number[]=[],root=(i:number):number=>group[i]===i?i:group[i]=root(group[i]);
 const at=(p:V3)=>{const i=ends.findIndex(e=>length(sub(e,p))<1e-6*Math.max(1,length(p)));if(i>=0)return i;ends.push(p);group.push(ends.length-1);return ends.length-1;};
 for(const edge of topology.edges)if(edge.faces.includes(face))group[root(at(edge.points[0]))]=root(at(edge.points.at(-1)!));
 return new Set(group.map((_,i)=>root(i))).size;
}
/**
 * The sheet cut back by `by` at an edge, with everything that stands on that strip: flanges on the sides next to it get
 * shorter by the same amount, as if both edges had been moved first. What would be lost is refused by name.
 */
function cutBack(k:ExactKernel,doc:CadDocument,source:ExactSolid,feature:string,edge:BendEdge,out:Vec3,by:number):ExactSolid{
 const part=needPart(source),before=k.topology(source),size=4*sizeOf(before),along=unit(sub(edge.q,edge.p)),up=cross(out,along),offset=(p:V3)=>dot(sub(p,edge.p),out),middle=times(add(edge.p,edge.q),.5),main=edge.top?part.regions[edge.region].a:part.regions[edge.region].b;
 const block=(lo:Vec3,hi:Vec3)=>putOn(k,k.translate(k.extrude(k.profile.polygon([[[lo[0],lo[1]],[hi[0],lo[1]],[hi[0],hi[1]],[lo[0],hi[1]]]]),hi[2]-lo[2]),[0,0,lo[2]]),{u:out,v:along,n:up,origin:add(edge.p,[0,0,0])},edge.p);
 // The strip, with a little more outside: material there would go on beyond the edge.
 const strips=k.components(k.intersect(source,block([-by,-size,-size],[1,size,size]))),strip=strips.find(s=>edgeOn(k.topology(s),part,edge).some(e=>dot(sub(e.p,middle),along)*dot(sub(e.q,middle),along)<=0));
 if(!strip)throw new ExactKernelError('kernel-failure',t('The sheet could not be cut back for this bend. The model was not changed.'));
 const cut=k.topology(strip),points=cut.edges.flatMap(e=>e.points),named=new Set(cut.faces.map(f=>f.name));
 const tooFar=():never=>invalid(t`The outside size can only stay if the sheet is cut back by ${shown(by)} mm for this bend, and there is not that much sheet here. Bend it at the edge (position edge), or use a smaller radius or angle.`);
 for(const bend of part.bends)if((named.has(bend.inner)||named.has(bend.outer))&&Math.abs(dot(bend.along,out))<1-1e-7)
  return Math.abs(dot(bend.along,out))<1e-7?invalid(t`The outside size can only stay if the sheet is cut back by ${shown(by)} mm, and the bend of ${doc.nodes[bend.feature]?.name??bend.feature} lies there. Bend it at the edge (position edge), or use a smaller radius or angle.`)
   :invalid(t`This flange meets ${doc.nodes[bend.feature]?.name??bend.feature} at a corner that is not square. There the outside size cannot be kept yet. At corners under 90° both can bend at the edge (position edge); at wider ones flanges side by side are not possible yet.`);
 if(points.some(p=>offset(p)>1e-5))return invalid(t`Beside this bend the sheet stands still, so it would tear. Cut a slot at both ends of the bend first, from the edge to at least ${shown(by)} mm past where the bend starts, or bend along a whole side.`);
 // A hole in the strip, or one that the new edge would cut open.
 const lost=(faces:readonly ExactFaceInfo[]):never=>{const owner=faces.map(f=>f.name?.split('/').pop()!.split(':')[0]).map(id=>id&&doc.nodes[id]).find(node=>node&&node.kind==='exact-feature');return invalid(t`${owner?owner.name:t('A hole')} lies where this flange bends, because the outside size stays and the sheet is cut back by ${shown(by)} mm. Move it, or bend at the edge (position edge).`);};
 const walls=cut.faces.filter(f=>exactFeatureOf(doc,f.name)==='cutout');
 const tool=strips.length===1?block([-by,Math.min(...points.map(p=>dot(sub(p,edge.p),along)))-1,Math.min(...points.map(p=>dot(sub(p,edge.p),up)))-1],[1,Math.max(...points.map(p=>dot(sub(p,edge.p),along)))+1,Math.max(...points.map(p=>dot(sub(p,edge.p),up)))+1]):strip;
 if(edgeOn(cut,part,edge).length>1||cut.faces.some(f=>f.name===main&&f.surface==='plane'&&loopsOf(cut,f.index)>1))return lost(walls);
 let solid:ExactSolid;try{solid=k.subtract(source,tool);}catch{return tooFar();}
 if(!(k.volume(solid)>1e-6)||k.solidCount(solid)!==1)return tooFar();
 const after=k.topology(solid),edges=edgeOn(after,part,edge,times(out,-by));
 if(!edges.length)return tooFar();
 if(edges.length>1)return lost(walls);
 // The new ends of what was shortened are called what the old ones were, after the faces they lie against.
 const beside=(topology:ExactTopology,face:number)=>new Set(topology.edges.filter(e=>e.faces.includes(face)).flatMap(e=>e.faces).filter(f=>f!==face).map(f=>topology.faces[f].name));
 const facing=(topology:ExactTopology,at:number)=>topology.faces.filter(f=>f.surface==='plane'&&dot(f.normal,out)>1-1e-7&&Math.abs(offset(f.point)-at)<1e-5),ends=facing(before,0).map(f=>({name:f.name,next:beside(before,f.index)}));
 const names:(string|null)[]=after.faces.map(()=>null);
 for(const face of facing(after,-by)){const next=beside(after,face.index);let best:string|null=null,most=0;for(const end of ends){const same=[...end.next].filter(name=>name&&next.has(name)).length;if(same>most){most=same;best=end.name;}}if(best)names[face.index]=best;}
 return keepSheetPart(source,finish(k,solid,after,feature,names));
}
/** A sheet-metal step on a body that is no longer one sheet: names the step after the last sheet-metal one that broke it.
 * Roundings and holes drilled by a subtraction keep a sheet; of the other steps since, the last one is named. */
function brokenBy(doc:CadDocument,feature:string):void{
 const chain=sheetChain(doc,(doc.nodes[feature] as {source?:string}|undefined)?.source??''),nodes=chain.map(id=>doc.nodes[id]);
 let last=-1;nodes.forEach((node,i)=>{if(node?.kind==='exact-feature'&&isSheetStep(node.operation))last=i;});
 const keeps=(node:typeof nodes[number])=>node?.kind==='exact-feature'&&(node.operation==='fillet'||node.operation==='chamfer')||node?.kind==='boolean'&&node.operation==='subtract';
 const after=last<0?[]:nodes.slice(last+1),culprit=[...after].reverse().find(node=>node&&!keeps(node))??after[0];
 if(culprit)invalid(t`${culprit.name} broke the sheet: after it the body is no longer one sheet of one thickness. Cut sheet metal with Cut-out (sheetmetal cut), straight through a flat part of the sheet, then ${doc.nodes[feature]?.name??feature} can follow.`);
}
const isSheetStep=(operation:unknown)=>operation==='sheet'||operation==='flange'||operation==='bend'||operation==='cutout';
const exactFeatureOf=(doc:CadDocument,name:string|null):string|undefined=>{const node=name?doc.nodes[name.split('/').pop()!.split(':')[0]]:undefined;return node?.kind==='exact-feature'?node.operation:undefined;};

function addFlange(k:ExactKernel,doc:CadDocument,given:ExactSolid,feature:string,settings:EvaluatedSheetMetal,edge:BendEdge,number:number):ExactSolid{
 const part=needPart(given),{thickness:t0}=part,angle=settings.angle!,bend=bendValues(k,part,settings,angle),{radius,allowance}=bend,parent=part.regions[edge.region];
 const setback=(radius+t0)*Math.tan(angle*RAD/2),size=settings.size;
 if(size<=setback+1e-6)invalid(t`This flange must be longer than ${shown(setback)} mm: that much of its length is the bend itself (radius ${shown(radius)}, thickness ${shown(t0)}, ${shown(angle)}°).`);
 // Over part of the edge (version 66): built from its section, with a notch and reliefs where the outside size stays.
 if(settings.inset)return addSection(k,doc,given,feature,settings,edge,number,{steps:[{arc:angle,r:radius},{line:size-setback}],reach:settings.bendPosition==='inward'?setback:0,kind:'flange',inset:settings.inset,...(settings.relief?{relief:settings.relief}:{}),setback});
 const gone=():never=>invalid(t('An earlier flange of this feature took an edge away. Give the edges to separate flange features.'));
 const first=k.topology(given),[old,...others]=edgeOn(first,part,edge).filter(e=>[e.p,e.q].every(p=>dot(sub(p,edge.p),sub(p,edge.q))<1e-6));
 if(!old||others.length)return gone();
 const out=unit(first.edges[old.index].faces.map(f=>first.faces[f]).find(f=>f.name!==parent.a&&f.name!==parent.b)!.normal),inward=settings.bendPosition==='inward';
 const source=inward?cutBack(k,doc,given,feature,{...edge,p:old.p,q:old.q},out,setback):given,before=inward?k.topology(source):first,found=inward?edgeOn(before,part,{...edge,p:old.p,q:old.q},times(out,-setback))[0]:old;
 if(!found)return gone();
 const index=found.index;
 // Along the edge, the way the coordinates of the part it stands on grow.
 let [p,q]=[found.p,found.q];const way=unit(sub(q,p)),x=dot(way,parent.frame.u),y=dot(way,parent.frame.v);
 if(Math.abs(x)>1e-9?x<0:y<0)[p,q]=[q,p];
 const along=unit(sub(q,p)),width=length(sub(q,p)),normal=edge.top?parent.frame.n:times(parent.frame.n,-1);
 // X goes on from the part it stands on: 0 lies next to that part's 0, whatever is cut off at the ends.
 const start=dot(sub(p,parent.frame.origin),along);
 const cos=Math.cos(angle*RAD),sin=Math.sin(angle*RAD),v=add(times(out,cos),normal,sin),lean=add(times(normal,cos),out,-sin);
 const axis=add(p,normal,radius),tangent=add(axis,lean,-(edge.top?radius:radius+t0)),corner:Frame={origin:add(tangent,v,-setback),u:along,v,n:edge.top?lean:times(lean,-1)},frame:Frame={...corner,origin:add(corner.origin,along,-start)};
 // Does it run into the part? The kernel would let one pass through the other.
 const gap=Math.min(1e-3,t0/100),slab=k.translate(k.extrude(k.profile.polygon([[[gap,setback+gap],[width-gap,setback+gap],[width-gap,size-gap],[gap,size-gap]]]),t0-2*gap),[0,0,gap]);
 const depth=dot(cross(corner.u,corner.v),corner.n)>0?times(corner.n,-t0):[0,0,0] as Vec3;
 if(size-setback>2*gap&&width>2*gap&&overlap(k,putOn(k,slab,corner,add(corner.origin,depth)),source)>1e-6)invalid(t('This flange would run into another part of the sheet. Make it shorter or bend it less.'));
 let built:ExactSolid;
 try{built=k.sheetMetal.flange(source,[index],size,{radius,angle,kFactor:bend.kFactor});}catch(error){
  // The kernel looks along the whole line of the bend, also past its ends.
  if(/holds more than the sheet/i.test(error instanceof Error?error.message:''))return invalid(t('Another bend or flange reaches beside this edge. At a corner wider than 90° leave a gap between the two flanges: an inset of at least 0.05 mm at that end (--inset).'));
  return bendError(error,allowance);
 }
 const grown=k.volume(built)-k.volume(source),expected=width*t0*(size-setback+angle*RAD*(radius+t0/2));
 if(Math.abs(grown-expected)>1e-5*expected)throw new ExactKernelError('kernel-failure',t`The exact kernel built a flange of ${shown(grown)} mm³ instead of ${shown(expected)} mm³. The model was not changed.`);
 // Names for the new faces.
 const topology=k.topology(built),span=sizeOf(topology),inner=exactMadeFaceName(feature,`fbi${number}`),outer=exactMadeFaceName(feature,`fbo${number}`);
 const names=topology.faces.map((face):string|null=>{
  if(before.faces.some(old=>sameFace(old,face,span)))return null;
  const name=(token:string)=>exactMadeFaceName(feature,token+number),place=(n:Vec3,at:V3)=>face.surface==='plane'&&dot(face.normal,n)>1-1e-7&&Math.abs(dot(sub(face.point,at),n))<1e-5*span;
  if(face.surface==='cylinder')return near(face.radius??0,radius,span)?inner:near(face.radius??0,radius+t0,span)?outer:null;
  const inside=add(axis,lean,-radius);
  if(place(lean,inside))return name('fi');
  if(place(times(lean,-1),add(axis,lean,-(radius+t0))))return name('fo');
  if(place(v,add(frame.origin,v,size)))return name('fe');
  const end=place(times(along,-1),p)?'s':place(along,q)?'z':undefined;
  // The end of the bend touches both its round sides; the end of the flange does not.
  const around=topology.edges.filter(e=>e.faces.includes(face.index)).flatMap(e=>e.faces).map(f=>topology.faces[f]).filter(f=>f.surface==='cylinder');
  return end?name([radius,radius+t0].every(r=>around.some(f=>near(f.radius??0,r,span)))?`fb${end}`:`f${end}`):null;
 });
 const solid=finish(k,built,topology,feature,names),flat=parent.flat,at=inFrame(parent.frame,p),o=laid(flat,at[0],at[1]),u=laidAlong(flat,dot(along,parent.frame.u),dot(along,parent.frame.v)),across=laidAlong(flat,dot(out,parent.frame.u),dot(out,parent.frame.v)),shift=allowance-setback;
 const inside=exactMadeFaceName(feature,`fi${number}`),outside=exactMadeFaceName(feature,`fo${number}`);
 parts.set(solid,{...part,
  regions:[...part.regions,{feature,a:edge.top?inside:outside,b:edge.top?outside:inside,frame,flat:{o:[o[0]+across[0]*shift-u[0]*start,o[1]+across[1]*shift-u[1]*start],u,v:across}}],
  bends:[...part.bends,{feature,inner,outer,...bend,position:settings.bendPosition!,cutBack:settings.bendPosition==='inward'?setback:0,axis,along,start:times(normal,-1),out,from:edge.region,to:part.regions.length,strip:{o,u,v:across,from:0,to:width},up:edge.top}]});
 return solid;
}
/**
 * A hem's cross-section as a chain of pieces, drawn in the plane across its edge: x away from the sheet, y towards the side
 * it folds to. The chain starts at (0, 0) on the side the edge lies on (the reference side) heading +x, the sheet below it.
 * `arc` turns by degrees, positive towards the reference side (that side is then inside, its radius `r`), negative away from it.
 */
type HemStep={arc:number;r:number}|{line:number};
interface HemPiece {
 /** The reference side where it starts, the direction it heads, and to its left (away from the material). */
 start:V2;d:V2;left:V2;
 arc?:{center:V2;sweep:number;r:number;ref:number};line?:number;
}
const turn2=(v:V2,a:number):V2=>[v[0]*Math.cos(a)-v[1]*Math.sin(a),v[0]*Math.sin(a)+v[1]*Math.cos(a)];
function hemChain(steps:readonly HemStep[],t0:number):{pieces:HemPiece[];end:V2;d:V2}{
 let p:V2=[0,0],d:V2=[1,0];const pieces:HemPiece[]=[];
 for(const step of steps){
  const left:V2=[-d[1],d[0]];
  if('line' in step){pieces.push({start:p,d,left,line:step.line});p=[p[0]+d[0]*step.line,p[1]+d[1]*step.line];continue;}
  const towards=step.arc>0,ref=towards?step.r:step.r+t0,center:V2=towards?[p[0]+left[0]*ref,p[1]+left[1]*ref]:[p[0]-left[0]*ref,p[1]-left[1]*ref],sweep=step.arc*RAD;
  pieces.push({start:p,d,left,arc:{center,sweep,r:step.r,ref}});
  const v=turn2([p[0]-center[0],p[1]-center[1]],sweep);p=[center[0]+v[0],center[1]+v[1]];d=turn2(d,sweep);
 }
 return {pieces,end:p,d};
}
/** The closed outline of a chain: the reference side forward, the other side back. */
function hemOutline(k:ExactKernel,{pieces}:ReturnType<typeof hemChain>,t0:number){
 const forward:Parameters<ExactKernel['profile']['path']>[1][number][]=[],back:typeof forward=[];let other:V2=[0,-t0];const others:V2[]=[other];
 for(const piece of pieces){
  if(piece.line!==undefined){const to:V2=[piece.start[0]+piece.d[0]*piece.line,piece.start[1]+piece.d[1]*piece.line];forward.push({kind:'line',to:[to[0],to[1]]});other=[other[0]+piece.d[0]*piece.line,other[1]+piece.d[1]*piece.line];others.push(other);back.push({kind:'line',to:[0,0]});continue;}
  const {center,sweep,ref}=piece.arc!,at=(from:V2,f:number):[number,number]=>{const v=turn2([from[0]-center[0],from[1]-center[1]],sweep*f);return [center[0]+v[0],center[1]+v[1]];};
  forward.push({kind:'arc',via:at(piece.start,.5),to:at(piece.start,1)});
  const from=other;other=at(from,1);others.push(other);back.push({kind:'arc',via:at(from,.5),to:[0,0]});void ref;
 }
 // Back along the other side: each piece from its end to its start.
 const ring:typeof forward=[...forward,{kind:'line',to:[others.at(-1)![0],others.at(-1)![1]]}];
 for(let i=back.length-1;i>=0;i--){const to=others[i],piece=back[i];ring.push(piece.kind==='arc'?{kind:'arc',via:piece.via,to:[to[0],to[1]]}:{kind:'line',to:[to[0],to[1]]});}
 ring.push({kind:'line',to:[0,0]});
 return k.profile.path([0,0],ring);
}
/** The steps of a hem, and how far its fold reaches out past where the sheet ends. */
function hemSteps(settings:EvaluatedSheetMetal,t0:number):{steps:HemStep[];reach:number}{
 const {hem,size,gap=0,angle=180}=settings;
 if(hem==='single'||hem==='double'){
  const r=gap/2,reach=r+t0,legs=hem==='single'?size-reach:size-2*reach;
  if(!(legs>1e-6))invalid(hem==='single'?t`This hem must be longer than ${shown(reach)} mm: that much of its length is the fold (gap ${shown(gap)}, thickness ${shown(t0)}).`:t`This double hem must be longer than ${shown(2*reach)} mm: that much of its length are its two folds (gap ${shown(gap)}, thickness ${shown(t0)}).`);
  // A double hem folds back once more; its third layer ends where the first fold is outside.
  return {steps:hem==='single'?[{arc:180,r},{line:legs}]:[{arc:180,r},{line:legs},{arc:-180,r},{line:legs+reach}],reach};
 }
 const r=size,reach=r+t0;
 if(hem==='rolled')return {steps:[{arc:angle,r}],reach};
 // Teardrop: after the roll a straight leg goes back towards the sheet and stops `gap` above it.
 const a=angle*RAD,inner=r-r*Math.cos(a),outer=r-(r+t0)*Math.cos(a),lowest=Math.min(inner,outer),leg=(lowest-gap)/-Math.sin(a);
 if(gap<1e-3)invalid(t('A teardrop hem needs a gap between its end and the sheet, at least 0.001 mm: touching, it would not be one solid.'));
 if(!(leg>1e-6))invalid(t`At ${shown(angle)}° the end of this teardrop hem is closer than ${shown(gap)} mm to the sheet already. Turn it less or make the gap smaller.`);
 return {steps:[{arc:angle,r},{line:leg}],reach};
}
function addHem(k:ExactKernel,doc:CadDocument,given:ExactSolid,feature:string,settings:EvaluatedSheetMetal,edge:BendEdge,number:number):ExactSolid{
 const {steps,reach}=hemSteps(settings,needPart(given).thickness);
 return addSection(k,doc,given,feature,settings,edge,number,{steps,reach,kind:'hem'});
}
/**
 * Reliefs at the corners where a bend of `feature` meets another bend on the same flat part, measured from the point where the
 * lines the two bends start along meet: in the flat a square `size` along both lines on the flat part, and each bend over its
 * whole width for `size` along its line (tear: 0.1 mm). On the bent part the bends are cut as exact ring sectors, square to the
 * sheet. Only so does the kernel still lay the part flat: a cut that leaves a bend's round face L-shaped, or a circle wrapped
 * onto the bend (a round relief), it cannot unfold. Round corner reliefs are refused for that reason.
 */
function cornerReliefs(k:ExactKernel,doc:CadDocument,given:ExactSolid,feature:string,relief:{kind:'rectangular'|'round'|'tear';size:number}):ExactSolid{
 if(relief.kind==='round')invalid(t('A corner relief is rectangular or tear: a round one would have to be wrapped onto the bends, and the exact kernel cannot cut that so that the part still lays flat.'));
 const part=needPart(given),{thickness:t0}=part,ours=part.bends.filter(b=>b.feature===feature),size=relief.kind==='tear'?TEAR_WIDTH/2:relief.size<0?t0:relief.size;
 let solid=given,cuts=0;const seen=new Set<string>(),e=Math.min(.01,t0/50);
 for(const a of ours)for(const b of part.bends){
  if(a===b||a.from!==b.from)continue;
  const key=[part.bends.indexOf(a),part.bends.indexOf(b)].sort().join();if(seen.has(key))continue;seen.add(key);
  if(Math.abs(dot(a.along,b.along))>1-1e-6)continue;
  const {frame}=part.regions[a.from],start=(bend:SheetBend)=>add(bend.axis,bend.start,bend.radius);
  // Where the two start lines meet, in the flat part's plane (on the side the bends start from).
  const pa=inFrame(frame,start(a)),pb=inFrame(frame,start(b)),da:V2=[dot(a.along,frame.u),dot(a.along,frame.v)],db:V2=[dot(b.along,frame.u),dot(b.along,frame.v)];
  const det=da[0]*db[1]-da[1]*db[0];if(Math.abs(det)<1e-9)continue;
  const s=((pb[0]-pa[0])*db[1]-(pb[1]-pa[1])*db[0])/det,c:V2=[pa[0]+da[0]*s,pa[1]+da[1]*s];
  const along=(bend:SheetBend)=>dot(sub(placed(frame,c[0],c[1]),bend.axis),bend.along);
  // A later flange may have cut an earlier one back at the corner by up to (radius + thickness)·tan(angle / 2).
  const atEnd=(bend:SheetBend)=>Math.min(Math.abs(along(bend)-bend.strip.from),Math.abs(along(bend)-bend.strip.to))<=size+2*(Math.max(a.radius,b.radius)+t0)+1e-6;
if(!atEnd(a)||!atEnd(b))continue;
  const tools:ExactSolid[]=[];
  // On the flat part: the square's quarter on the side away from both bends (towards −out of each).
  const away=(bend:SheetBend):V2=>{const o:V2=[dot(bend.out,frame.u),dot(bend.out,frame.v)];return [-o[0],-o[1]];};
  const ua=away(b),ub=away(a);// along a's line towards the plate side of b, and along b's line towards the plate side of a
  const ca:V2=[da[0]*(dot(ua,da)>=0?1:-1),da[1]*(dot(ua,da)>=0?1:-1)],cb:V2=[db[0]*(dot(ub,db)>=0?1:-1),db[1]*(dot(ub,db)>=0?1:-1)];
  // Exactly the square's quarter on the flat part: anything beyond its lines would cut into a bend across it.
  const o0:V2=c,w=size;
  const quad=[o0,[o0[0]+ca[0]*w,o0[1]+ca[1]*w],[o0[0]+(ca[0]+cb[0])*w,o0[1]+(ca[1]+cb[1])*w],[o0[0]+cb[0]*w,o0[1]+cb[1]*w]] as V2[];
  const facing=dot(cross(frame.u,frame.v),frame.n)>0,height=t0+2*e;
  tools.push(putOn(k,k.translate(k.extrude(k.profile.polygon([quad.map(p=>[p[0],p[1]] as [number,number])]),height),[0,0,facing?-t0-e:-e]),frame,frame.origin));
  // In each bend: from where it starts over `size` of its width in the flat, along its line `size` either side of the corner.
  for(const [bend,inward] of [[a,ca],[b,cb]] as const){
   // Its material lies on the side of the corner the other bend's flat part is on; the ring takes `size` of it, the whole width.
   const sweep=bend.angle,y=times(bend.start,-1),x=bend.out,z=cross(x,y),at=along(bend);
   const sign=Math.sign(inward[0]*dot(bend.along,frame.u)+inward[1]*dot(bend.along,frame.v))||1,from=at,to=at+sign*size;
   // It starts a little before the bend, inside the square's quarter on the flat part, so that it shares no face with the part.
   const lead=Math.min(.5,sweep/10),ring=k.extrude(hemOutline(k,hemChain([{arc:sweep+lead,r:bend.radius-e}],t0+2*e),t0+2*e),size);
   const corner=add(add(bend.axis,bend.start,bend.radius-e),bend.along,dot(z,bend.along)>0?Math.min(from,to):Math.max(from,to));
   tools.push(k.rotate(putOn(k,ring,{u:x,v:y},corner),[bend.along[0],bend.along[1],bend.along[2]],-lead*(dot(cross(bend.start,bend.out),bend.along)>0?1:-1),[bend.axis[0],bend.axis[1],bend.axis[2]]));
  }
  const before=k.volume(solid),cut=k.subtract(solid,...tools);
  if(k.solidCount(cut)!==1)invalid(t('This corner relief would cut the sheet apart. Make it smaller.'));
  if(before-k.volume(cut)>1e-9){solid=keepSheetPart(given,cut);cuts++;}
 }
 if(!cuts)invalid(t('There is no corner here where this flange meets another: a corner relief needs two bends whose lines meet at their ends.'));
 return solid;
}
/** A tear relief: a slit about as wide as a laser cut, no deeper than the bend. The kernel cannot lay narrower ones flat (0.05 mm fails). */
const TEAR_WIDTH=.1;
/** Where the section goes: a hem along the whole edge, or a flange over part of it (`inset` from its two ends), with reliefs. */
interface SectionSpec {steps:HemStep[];reach:number;kind:'hem'|'flange';inset?:readonly [number,number];relief?:NonNullable<EvaluatedSheetMetal['relief']>;
 /** Flanges: Y on the flange is measured from where the outside planes meet, this far before the leg starts. */
 setback?:number}
/**
 * A section (hem or flange) built as its cross-section extruded along the edge and joined to the sheet. The sheet is cut back by
 * `reach` first: along the whole edge, or, for a part of it, in a notch with reliefs at the ends, so that the bend is free beside it.
 */
function addSection(k:ExactKernel,doc:CadDocument,given:ExactSolid,feature:string,settings:EvaluatedSheetMetal,edge:BendEdge,number:number,spec:SectionSpec):ExactSolid{
 const part=needPart(given),{thickness:t0}=part,parent=part.regions[edge.region],{steps,reach,kind}=spec,hem=kind==='hem';
 const gone=():never=>invalid(hem?t('An earlier hem of this feature took an edge away. Give the edges to separate hem features.'):t('An earlier flange of this feature took an edge away. Give the edges to separate flange features.'));
 const first=k.topology(given),[old,...others]=edgeOn(first,part,edge).filter(e=>[e.p,e.q].every(p=>dot(sub(p,edge.p),sub(p,edge.q))<1e-6));
 if(!old||others.length)return gone();
 const out=unit(first.edges[old.index].faces.map(f=>first.faces[f]).find(f=>f.name!==parent.a&&f.name!==parent.b)!.normal);
 let source:ExactSolid,p:V3,q:V3;
 const order=(a:V3,b:V3):[V3,V3]=>{const way=unit(sub(b,a)),wx=dot(way,parent.frame.u),wy=dot(way,parent.frame.v);return (Math.abs(wx)>1e-9?wx<0:wy<0)?[b,a]:[a,b];};
 const [s0,s1]=spec.inset??[0,0];
 if(!spec.inset){
  // The outside size stays: the sheet is cut back by as far as the fold reaches out.
  source=reach>0?cutBack(k,doc,given,feature,{...edge,p:old.p,q:old.q},out,reach):given;
  const found=reach>0?edgeOn(k.topology(source),part,{...edge,p:old.p,q:old.q},times(out,-reach))[0]:old;
  if(!found)return gone();
  [p,q]=order(found.p,found.q);
 }else{
  [p,q]=order(old.p,old.q);
  const full=length(sub(q,p));
  if(!(full-s0-s1>1e-3))invalid(t`This edge is ${shown(full)} mm long: there is nothing left of it between the two insets.`);
  source=given;
  if(reach>0){
   // A notch as deep as the bend, and the reliefs beside it, so that the sheet beside the bend is free.
   const relief=spec.relief??{kind:'rectangular' as const,width:-1,depth:-1},w=relief.kind==='tear'?TEAR_WIDTH:relief.width<0?t0:relief.width,d=relief.kind==='tear'?0:relief.depth<0?t0:relief.depth;
   const lo=s0>1e-9?s0-w:-1,hi=full-s1+(s1>1e-9?w:1);
   const shapes=[k.profile.polygon([[[-reach,lo],[1,lo],[1,hi],[-reach,hi]]])];
   for(const [end,from,to] of [[s0,s0-w,s0],[s1,full-s1,full-s1+w]] as const){
    if(end<=1e-9||d<=0)continue;
    if(relief.kind==='round'&&d>w/2){shapes.push(k.profile.polygon([[[-(reach+d-w/2),from],[-reach,from],[-reach,to],[-(reach+d-w/2),to]]]),k.profile.translate(k.profile.circle(w/2),[-(reach+d-w/2),(from+to)/2]));}
    else shapes.push(k.profile.polygon([[[-(reach+d),from],[-reach,from],[-reach,to],[-(reach+d),to]]]));
   }
   const size=4*sizeOf(first),notch=putOn(k,k.translate(k.extrude(k.profile.union(shapes[0],...shapes.slice(1)),2*size),[0,0,-size]),{u:out,v:unit(sub(q,p))},p);
   const cut=k.subtract(given,notch);
   if(k.solidCount(cut)!==1)invalid(t('The notch for this flange and its reliefs would cut the sheet apart. Make the reliefs smaller, or the insets larger.'));
   source=keepSheetPart(given,cut);
  }
  p=add(p,out,-reach);q=add(q,out,-reach);
 }
 const before=k.topology(source),along=unit(sub(q,p)),full=length(sub(q,p)),width=full-s0-s1,normal=edge.top?parent.frame.n:times(parent.frame.n,-1),start=dot(sub(p,parent.frame.origin),along);
 const chain=hemChain(steps,t0),at=(x:number,y:number,z=0):Vec3=>add(add(add(p,out,x),normal,y),along,z),dir=(v:V2):Vec3=>add(times(out,v[0]),normal,v[1]);
 // The section extruded along the edge: X out, Y to the fold side, Z along the edge.
 let body:ExactSolid;
 try{body=k.extrude(hemOutline(k,chain,t0),width);}catch{return invalid(hem?t('This hem turns so far that it runs into itself. Turn it less, or make it larger.'):t('This flange could not be built. Make it longer, or bend it less.'));}
 const z=cross(out,normal);body=putOn(k,body,{u:out,v:normal},dot(z,along)>0?add(p,along,s0):add(q,along,-s1));
 if(overlap(k,body,source)>1e-6)invalid(hem?t('This hem would run into another part of the sheet. Make it smaller, or turn it less.'):t('This flange would run into another part of the sheet. Make it shorter or bend it less.'));
 const built=k.union(source,body),mid=chain.pieces.reduce((sum,piece)=>sum+(piece.line??Math.abs(piece.arc!.sweep)*(piece.arc!.r+t0/2)),0),grown=k.volume(built)-k.volume(source),expected=width*t0*mid;
 if(k.solidCount(built)!==1||Math.abs(grown-expected)>1e-5*expected)throw new ExactKernelError('kernel-failure',hem?t`The exact kernel built a hem of ${shown(grown)} mm³ instead of ${shown(expected)} mm³. The model was not changed.`:t`The exact kernel built a flange of ${shown(grown)} mm³ instead of ${shown(expected)} mm³. The model was not changed.`);
 // Names, and the parts of the sheet it adds: a flat part per leg, a bend per fold. A flange is named as the kernel's flanges are.
 const topology=k.topology(built),span=sizeOf(topology),name=(token:string)=>exactMadeFaceName(feature,`${token}${number}`);
 const token=(role:'r'|'o'|'bi'|'bo',i:number)=>hem?exactMadeFaceName(feature,`h${role}${number}.${i}`):exactMadeFaceName(feature,`${role==='r'?'fi':role==='o'?'fo':role==='bi'?'fbi':'fbo'}${number}`);
 const across=laidAlong(parent.flat,dot(out,parent.frame.u),dot(out,parent.frame.v)),u=laidAlong(parent.flat,dot(along,parent.frame.u),dot(along,parent.frame.v));
 const at0=inFrame(parent.frame,p),o=laid(parent.flat,at0[0],at0[1]);
 const regions:SheetRegion[]=[],bends:SheetBend[]=[];let laidAt=0,previous=edge.region;
 const names=topology.faces.map((face):string|null=>{
  if(before.faces.some(old=>sameFace(old,face,span)))return null;
  for(const [i,piece] of chain.pieces.entries()){
   if(piece.arc&&face.surface==='cylinder'&&face.axis&&Math.abs(dot(unit(face.axis.direction),along))>1-1e-9&&length(cross(sub(face.axis.origin,at(...piece.arc.center)),along))<1e-5*span){
    if(near(face.radius??0,piece.arc.r,span))return token('bi',i);if(near(face.radius??0,piece.arc.r+t0,span))return token('bo',i);
   }
   if(piece.line!==undefined&&face.surface==='plane'){
    const left=dir(piece.left),from=at(...piece.start),along2=dot(sub(face.point,from),dir(piece.d));
    if(along2<-1e-6*span||along2>piece.line+1e-6*span)continue;
    if(dot(face.normal,left)>1-1e-7&&Math.abs(dot(sub(face.point,from),left))<1e-5*span)return token('r',i);
    if(dot(face.normal,left)<-1+1e-7&&Math.abs(dot(sub(face.point,add(from,left,-t0)),left))<1e-5*span)return token('o',i);
   }
  }
  const end=chain.d,tip=at(...chain.end);
  if(face.surface==='plane'&&dot(face.normal,dir(end))>1-1e-7&&Math.abs(dot(sub(face.point,tip),dir(end)))<1e-5*span)return name(hem?'he':'fe');
  return null;
 });
 const solid=finish(k,built,topology,feature,names);
 for(const [i,piece] of chain.pieces.entries()){
  if(piece.line!==undefined){
   // A flange's Y starts where the outside planes meet, `setback` before the leg; a hem's where the leg starts.
   const back=!hem&&!regions.length?spec.setback??0:0,left=dir(piece.left),ref=at(...piece.start),aSide=edge.top?ref:add(ref,left,-t0),v=dir(piece.d),n=edge.top?left:times(left,-1);
   const oLaid:V2=[o[0]+across[0]*(laidAt-back)-u[0]*start,o[1]+across[1]*(laidAt-back)-u[1]*start];
   regions.push({feature,a:edge.top?token('r',i):token('o',i),b:edge.top?token('o',i):token('r',i),frame:{origin:add(add(aSide,along,-start),v,-back),u:along,v,n},flat:{o:oLaid,u,v:across}});
   previous=part.regions.length+regions.length-1;laidAt+=piece.line;continue;
  }
  const {center,sweep,r}=piece.arc!,bend=bendValues(k,part,{...settings,radius:r},Math.abs(sweep)/RAD),c=at(...center),startPoint=at(...piece.start);
  const towards=sweep>0,inner=token('bi',i),outer=token('bo',i),next=chain.pieces[i+1]?.line!==undefined?part.regions.length+regions.length:previous;
  bends.push({feature,inner,outer,...bend,...(hem?{}:{position:settings.bendPosition!,cutBack:reach}),axis:c,along,start:unit(sub(startPoint,c)),out:dir(piece.d),from:previous,to:next,strip:{o:[o[0]+across[0]*laidAt,o[1]+across[1]*laidAt],u,v:across,from:s0,to:full-s1},up:towards===edge.top});
  laidAt+=bend.allowance;
 }
 parts.set(solid,{...part,regions:[...part.regions,...regions],bends:[...part.bends,...bends]});
 return solid;
}
/** The angle from `start` towards `out` (0 to 2π) of a direction across an axis. */
const angleAbout=(q:V3,start:V3,out:V3)=>{const a=Math.atan2(dot(q,out),dot(q,start));return a<-1e-9?a+2*Math.PI:a;};

/**
 * A fold of 180°, built: the sheet is cut at both sides of the bend's strip, the far part is turned over onto the near one
 * and the strip becomes a half ring of the same width. Needs the sheet whole across the strip.
 */
function foldFlat(k:ExactKernel,source:ExactSolid,{from,along,normal,out,allowance,radius,thickness:t0}:{from:Vec3;along:Vec3;normal:Vec3;out:Vec3;allowance:number;radius:number;thickness:number}):ExactSolid{
 const start=add(from,out,-allowance/2),size=4*sizeOf(k.topology(source)),up=normal;
 // A block between two distances along `out` from the start of the strip, through everything else.
 const block=(lo:number,hi:number)=>putOn(k,k.translate(k.extrude(k.profile.polygon([[[lo,-size],[hi,-size],[hi,size],[lo,size]]]),2*size),[0,0,-size]),{u:out,v:along},start);
 const near=k.intersect(source,block(-size,0)),strip=k.intersect(source,block(0,allowance)),far=k.intersect(source,block(allowance,size));
 const ends=k.topology(strip).edges.flatMap(e=>e.points).map(p=>dot(sub(p,start),along)),low=Math.min(...ends),high=Math.max(...ends),across=high-low;
 if(!(k.volume(near)>1e-9)||!(k.volume(far)>1e-9)||!(k.volume(strip)>1e-9))return bendError(new Error('does not cut the sheet in two'),allowance);
 if(k.solidCount(strip)!==1||Math.abs(k.volume(strip)-across*allowance*t0)>1e-6*across*allowance*t0)
  invalid(t('A fold of 180° needs the sheet whole across the bend: no hole or notch may reach into it. Move the line, or fold it less.'));
 const chain=hemChain([{arc:180,r:radius}],t0);let ring=putOn(k,k.extrude(hemOutline(k,chain,t0),across),{u:out,v:up},start);
 // putOn puts the ring's length along out × up; it has to cover the strip from `low` to `high` along the line.
 const z=cross(out,up),forwards=dot(z,along)>0;ring=k.translate(ring,times(along,forwards?low:high));
 const axis=add(start,up,radius),turned=k.rotate(k.translate(far,times(out,-allowance)),[along[0],along[1],along[2]],180,[axis[0],axis[1],axis[2]]);
 if(overlap(k,turned,near)>1e-6)invalid(t('Folded like this the sheet would run into itself. Bend it less, or move the line.'));
 const built=k.union(near,ring,turned);
 if(k.solidCount(built)!==1||!k.isValid(built))throw new ExactKernelError('kernel-failure',t('The fold of 180° could not be built as one valid solid. The model was not changed.'));
 return built;
}
function foldSheet(k:ExactKernel,source:ExactSolid,feature:string,settings:EvaluatedSheetMetal,chosen:{region:number;top:boolean}):ExactSolid{
 const part=needPart(source),{thickness:t0}=part,angle=settings.size,bend=bendValues(k,part,settings,angle),{radius,allowance}=bend,parent=part.regions[chosen.region],{frame}=parent,[x0,y0,x1,y1]=settings.line!;
 const normal=chosen.top?frame.n:times(frame.n,-1),side=chosen.top?0:-t0,lift=(p:Vec3)=>add(p,frame.n,side),from=lift(placed(frame,x0,y0)),to=lift(placed(frame,x1,y1)),along=unit(sub(to,from));
 // Seen from above `on`: right of the line is along × normal.
 const right=cross(along,normal),out=settings.moves==='left'?times(right,-1):right;
 const before=k.topology(source),fixed=add(from,out,-allowance);
 let built:ExactSolid;
 // At exactly 180° the kernel's fold is sometimes not a valid solid (it depends on radius and thickness): built here instead.
 if(angle>=180-1e-9)built=foldFlat(k,source,{from,along,normal,out,allowance,radius,thickness:t0});
 else try{built=k.sheetMetal.fold(source,[from as [number,number,number],to as [number,number,number]],angle,{radius,kFactor:bend.kFactor,fixed:fixed as [number,number,number]});}catch(error){return bendError(error,allowance);}
 const start=add(from,out,-allowance/2),axis=add(start,normal,radius),cos=Math.cos(angle*RAD),sin=Math.sin(angle*RAD);
 const turn=(v:V3):Vec3=>{const s=dot(v,out),h=dot(v,normal);return add(add(add(v,out,s*(cos-1)-h*sin),normal,h*(cos-1)+s*sin),along,0);};
 const move=(p:V3):Vec3=>add(axis,turn(sub(add(p,out,-allowance),axis)));
 const volume=k.volume(source),strip=angle*RAD*t0*t0*Math.abs(.5-bend.kFactor),topology=k.topology(built),span=sizeOf(topology);
 const own=before.edges.filter(e=>e.faces.some(f=>before.faces[f].name===parent.a)).flatMap(e=>e.points.map(p=>dot(sub(p,from),along))),low=Math.min(...own),high=Math.max(...own);
 if(Math.abs(k.volume(built)-volume)>3*strip*(high-low)+1e-5*volume)throw new ExactKernelError('kernel-failure',t`The exact kernel folded ${shown(volume)} mm³ into ${shown(k.volume(built))} mm³. The model was not changed.`);
 // Which faces are in the bend, and which hang together beyond it.
 const radial=(face:ExactFaceInfo,r:number)=>face.surface==='cylinder'&&near(face.radius??0,r,span)&&!!face.axis&&Math.abs(dot(unit(face.axis.direction),along))>1-1e-9&&length(cross(sub(face.axis.origin,axis),along))<1e-5*span;
 const role=topology.faces.map(face=>radial(face,radius)?'inner':radial(face,radius+t0)?'outer':'rest'),touching=topology.faces.map(()=>new Set<number>());
 for(const edge of topology.edges)for(const a of edge.faces)for(const b of edge.faces)if(a!==b)touching[a].add(b);
 const strips=new Set(topology.faces.flatMap((_,i)=>role[i]!=='rest'||[...touching[i]].some(j=>role[j]==='inner')&&[...touching[i]].some(j=>role[j]==='outer')?[i]:[]));
 const beyond=new Set<number>(),queue:number[]=[],movedNormal=turn(normal),movedPoint=move(add(from,out,allowance/2));
 topology.faces.forEach((face,i)=>{
  if(role[i]!=='rest'||face.surface!=='plane'||![...touching[i]].some(j=>role[j]!=='rest'))return;
  for(const [n,h] of [[movedNormal,0],[times(movedNormal,-1),-t0]] as const)if(dot(face.normal,n)>1-1e-7&&Math.abs(dot(sub(face.point,add(movedPoint,movedNormal,h)),n))<1e-5*span&&dot(sub(face.point,movedPoint),turn(out))>-1e-6*span)queue.push(i);
 });
 while(queue.length){const i=queue.pop()!;if(beyond.has(i)||strips.has(i))continue;beyond.add(i);queue.push(...touching[i]);}
 // The kernel folds one side into the other without a word.
 if(piercing(k,built,i=>beyond.has(i)?1:strips.has(i)?undefined:0))invalid(t('Folded like this the sheet would run into itself. Bend it less, or move the line.'));
 // A name that stays on the fixed side goes on there; its pieces elsewhere get names of this feature.
 const still=new Set(topology.faces.flatMap((face,i)=>!beyond.has(i)&&!strips.has(i)&&face.name?[face.name]:[])),name=(token:string)=>exactMadeFaceName(feature,token),on=chosen.top?parent.a:parent.b,under=chosen.top?parent.b:parent.a;
 const gone=new Set(topology.faces.flatMap((face,i)=>beyond.has(i)&&face.name?[face.name]:[])),inner=name('fbi0'),outer=name('fbo0');
 // Written out, not hashed: a copy's ids can follow. A name that gets too long is left to `finish`.
 const piece=(kind:'along'|'between',of:string)=>{const made=exactFeatureFaceName(feature,kind,[of]);return made.length<=MAX_FEATURE_FACE_NAME&&isExactFaceName(made)?made:'';};
 const names=topology.faces.map((face,i):string|null=>{
  if(role[i]==='inner')return inner;if(role[i]==='outer')return outer;
  if(beyond.has(i)){if(face.name===on)return name('fi0');if(face.name===under)return name('fo0');return face.name&&still.has(face.name)?piece('along',face.name):null;}
  if(strips.has(i)&&face.name&&(still.has(face.name)||gone.has(face.name)))return piece('between',face.name);
  return null;
 });
 const solid=finish(k,built,topology,feature,names),swing=(f:Frame):Frame=>({origin:move(f.origin),u:turn(f.u),v:turn(f.v),n:turn(f.n)});
 const regions=part.regions.map((region,i)=>i!==chosen.region&&gone.has(region.a)?{...region,frame:swing(region.frame)}:region),next=regions.length;
 const swungBends=part.bends.map((b):SheetBend=>gone.has(b.inner)?{...b,axis:move(b.axis),along:turn(b.along),start:turn(b.start),out:turn(b.out),from:b.from===chosen.region?next:b.from,to:b.to===chosen.region?next:b.to}:b);
 const at=inFrame(frame,start),u=laidAlong(parent.flat,dot(along,frame.u),dot(along,frame.v)),across=laidAlong(parent.flat,dot(out,frame.u),dot(out,frame.v));
 const inside=name('fi0'),outside=name('fo0');
 parts.set(solid,{...part,regions:[...regions,{feature,a:chosen.top?inside:outside,b:chosen.top?outside:inside,frame:swing(frame),flat:parent.flat}],
  bends:[...swungBends,{feature,inner,outer,...bend,axis,along,start:times(normal,-1),out,from:chosen.region,to:next,strip:{o:laid(parent.flat,at[0],at[1]),u,v:across,from:low,to:high},up:chosen.top}]});
 return solid;
}

/** The area two flat polygons share, the second one convex and counterclockwise or clockwise. */
function sharedArea(subject:readonly V2[],convex:readonly V2[]):number{
 const turn=convex.reduce((s,[x,y],i)=>{const [a,b]=convex[(i+1)%convex.length];return s+x*b-a*y;},0)<0?-1:1;
 let ring=[...subject];
 for(let i=0;i<convex.length&&ring.length;i++){
  const [ax,ay]=convex[i],[bx,by]=convex[(i+1)%convex.length],inside=([x,y]:V2)=>turn*((bx-ax)*(y-ay)-(by-ay)*(x-ax)),out:V2[]=[];
  ring.forEach((p,j)=>{const q=ring[(j+1)%ring.length],dp=inside(p),dq=inside(q);if(dp>=0)out.push(p);if(dp>0&&dq<0||dp<0&&dq>0){const s=dp/(dp-dq);out.push([p[0]+s*(q[0]-p[0]),p[1]+s*(q[1]-p[1])]);}});
  ring=out;
 }
 return Math.abs(ring.reduce((s,[x,y],i)=>{const [a,b]=ring[(i+1)%ring.length];return s+x*b-a*y;},0))/2;
}
/** The cut-out as a sketch profile about its own place, and its contours as polygons. */
function cutoutShape(settings:EvaluatedSheetMetal):PlanarSketch['profile']{
 const {size,height,loops}=settings;
 if(!loops)return height!==undefined?{kind:'rectangle',width:size,depth:height} as PlanarSketch['profile']:{kind:'circle',radius:size/2,segments:64} as PlanarSketch['profile'];
 const scaled=loops.map((loop,i):SketchLoop=>loop.kind==='circle'?{kind:'circle',id:`l${i}`,center:[loop.center[0]*size,loop.center[1]*size],radius:loop.radius*size,segments:64}:{kind:'outline',id:`l${i}`,points:loop.points.map(([x,y])=>[x*size,y*size] as SketchPoint),...(loop.bulges?{bulges:loop.bulges}:{})});
 if(scaled.length>1)return {kind:'region',loops:scaled} as PlanarSketch['profile'];
 const [only]=scaled;return only.kind==='circle'?{kind:'circle',center:only.center,radius:only.radius,segments:64} as PlanarSketch['profile']:{kind:'outline',points:only.points,...(only.bulges?{bulges:only.bulges}:{})} as PlanarSketch['profile'];
}
type Profiler=(sketch:PlanarSketch)=>ReturnType<ExactKernel['profile']['polygon']>;
function cutSheet(k:ExactKernel,doc:CadDocument,source:ExactSolid,feature:string,settings:EvaluatedSheetMetal,chosen:{region:number;top:boolean},profile:Profiler):ExactSolid{
 const part=needPart(source),{thickness:t0}=part,region=part.regions[chosen.region],[x,y]=settings.at!,sketch={version:1,id:'cut',name:'',plane:'XY',profile:cutoutShape(settings)} as PlanarSketch;
 const margin=Math.min(.05,MIN_BEND_RADIUS/4),drawn=k.profile.translate(settings.angle?k.profile.rotate(profile(sketch),settings.angle):profile(sketch),[x,y]);
 const prism=k.extrude(profile(sketch),t0+2*margin);let tool=nameExtruded(k,prism,sketchSource(sketch,v=>Number(v)),`${feature}:g`);
 if(settings.angle)tool=k.rotate(tool,[0,0,1],settings.angle);
 const {frame}=region,facing=dot(cross(frame.u,frame.v),frame.n)>0,placedTool=putOn(k,k.translate(tool,[x,y,0]),frame,add(frame.origin,frame.n,facing?-t0-margin:margin));
 // Into a bend it would cut a hole that is not the one drawn.
 const triangles=k.tessellate(k.extrude(drawn,1),{tolerance:.01,angleDeg:5}),flat:V2[][]=[];
 for(let i=0;i<triangles.indices.length;i+=3){const corner=[0,1,2].map(j=>{const v=3*triangles.indices[i+j];return [triangles.positions[v],triangles.positions[v+1],triangles.positions[v+2]];});if(corner.every(p=>Math.abs(p[2])<1e-9))flat.push(corner.map(p=>laid(region.flat,p[0],p[1])));}
 for(const bend of part.bends){
  if(bend.from!==chosen.region&&bend.to!==chosen.region)continue;
  const {o,u,v,from,to}=bend.strip,corner=(a:number,b:number):V2=>[o[0]+a*u[0]+b*v[0],o[1]+a*u[1]+b*v[1]],strip=[corner(from,0),corner(to,0),corner(to,bend.allowance),corner(from,bend.allowance)];
  if(flat.reduce((sum,triangle)=>sum+sharedArea(triangle,strip),0)>1e-6)invalid(t`This cut-out reaches into the bend of ${doc.nodes[bend.feature]?.name??bend.feature}. Move it, or cut it into the flat sheet before that bend (a cut-out may run across the line of a later bend).`);
 }
 const before=k.volume(source),solid=k.subtract(source,placedTool),removed=before-k.volume(solid),most=k.profile.area(drawn)*t0;
 if(!(removed>1e-6))invalid(t('This cut-out misses the sheet.'));
 if(removed>most*(1+1e-5)+1e-6)throw new ExactKernelError('kernel-failure',t`The exact kernel cut ${shown(removed)} mm³ out of the sheet instead of at most ${shown(most)} mm³. The model was not changed.`);
 if(k.solidCount(solid)!==1)invalid(t('This cut-out would cut the sheet into pieces.'));
 return keepSheetPart(source,solid);
}

/** Builds a sheet-metal feature on its source, whose faces carry names. */
export function applySheetMetal(k:ExactKernel,doc:CadDocument,source:ExactSolid,feature:string,settings:EvaluatedSheetMetal,resolve:{edges:()=>number[];faces:(choices:readonly ExactFaceChoice[])=>number[];profile:Profiler}):ExactSolid{
 if(settings.operation==='sheet'){const made=makeSheet(k,source,settings),part=parts.get(made)!;parts.set(made,{...part,regions:part.regions.map(region=>({...region,feature}))});return made;}
 if(!parts.has(source))brokenBy(doc,feature);
 const part=needPart(source);
 if(settings.operation==='flange'){
  const topology=k.topology(source),edges=resolve.edges().map(i=>bendEdge(part,topology,i));
  const built=edges.reduce((solid,edge,i)=>addFlange(k,doc,solid,feature,settings,edge,i),source);
  return settings.cornerRelief?cornerReliefs(k,doc,built,feature,settings.cornerRelief):built;
 }
 if(settings.operation==='hem'){
  const topology=k.topology(source),edges=resolve.edges().map(i=>bendEdge(part,topology,i));
  return edges.reduce((solid,edge,i)=>addHem(k,doc,solid,feature,settings,edge,i),source);
 }
 const side=():{region:number;top:boolean}=>{
  if(!settings.on)return {region:0,top:true};
  const {faces}=k.topology(source),names=new Set(resolve.faces([settings.on]).map(i=>faces[i].name)),region=part.regions.findIndex(r=>names.has(r.a)||names.has(r.b));
  if(region<0)return invalid(t('Choose a flat side of the sheet, not its rim or a bend.'));
  return {region,top:names.has(part.regions[region].a)};
 };
 return settings.operation==='bend'?foldSheet(k,source,feature,settings,side()):cutSheet(k,doc,source,feature,settings,side(),resolve.profile);
}

/** One piece of the sheet laid flat, as triangles, and the same triangles on the bent part. */
interface Piece {feature:string;triangles:V2[][];bent:V3[][];box:[number,number,number,number]}
function flatPieces(k:ExactKernel,solid:ExactSolid,part:SheetPart):Piece[]{
 const mesh=facewiseMesh(k,solid,{tolerance:.02,angleDeg:5,faces:true}),{faces}=k.topology(solid);
 if(!mesh?.faceOf)return [];
 const corners=new Map<number,V3[][]>();
 mesh.faceOf.forEach((face,i)=>{const triangle=[0,1,2].map(j=>{const v=3*mesh.indices[3*i+j];return [mesh.positions[v],mesh.positions[v+1],mesh.positions[v+2]];});const list=corners.get(face);if(list)list.push(triangle);else corners.set(face,[triangle]);});
 const piece=(feature:string,name:string,surface:string,map:(p:V3)=>V2):Piece=>{
  const bent=faces.filter(f=>f.name===name&&f.surface===surface).flatMap(f=>corners.get(f.index)??[]),triangles=bent.map(triangle=>triangle.map(map)),all=triangles.flat();
  return {feature,triangles,bent,box:all.reduce((b,[x,y])=>[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)],[Infinity,Infinity,-Infinity,-Infinity] as Piece['box'])};
 };
 return [...part.regions.map(r=>piece(r.feature,r.a,'plane',p=>{const [x,y]=inFrame(r.frame,p);return laid(r.flat,x,y);})),
  ...part.bends.map(b=>piece(b.feature,b.inner,'cylinder',p=>{const q=sub(p,b.axis),across=Math.min(1,angleAbout(q,b.start,b.out)/(b.angle*RAD))*b.allowance,along=dot(q,b.along),{o,u,v}=b.strip;return [o[0]+along*u[0]+across*v[0],o[1]+along*u[1]+across*v[1]];}))];
}
/** Parts of the sheet that lie on each other in the flat, by feature, with the triangles of the bent part that do. */
function findOverlaps(doc:CadDocument,pieces:readonly Piece[]):FlatPatternOverlap[]{
 const found=new Map<string,{a:string;b:string;area:number;marks:Set<V3[]>}>();
 pieces.forEach((a,i)=>pieces.slice(i+1).forEach(b=>{
  if(a.box[0]>=b.box[2]||b.box[0]>=a.box[2]||a.box[1]>=b.box[3]||b.box[1]>=a.box[3])return;
  let area=0;const marks=new Set<V3[]>();
  a.triangles.forEach((p,j)=>b.triangles.forEach((q,l)=>{const shared=sharedArea(p,q);if(shared>1e-6){area+=shared;marks.add(a.bent[j]);marks.add(b.bent[l]);}}));
  if(area<.01)return;
  const key=[a.feature,b.feature].sort().join('|'),entry=found.get(key);
  if(entry){entry.area+=area;for(const mark of marks)entry.marks.add(mark);}else found.set(key,{a:a.feature,b:b.feature,area,marks});
 }));
 return [...found.values()].map(({a,b,area,marks})=>({features:[a,b],names:[doc.nodes[a]?.name??a,doc.nodes[b]?.name??b],area,marks:[...marks].flatMap(triangle=>triangle.flatMap(p=>[p[0],p[1],p[2]]))}));
}

/** Unfolds a body: one made here, or any sheet of constant thickness with bends the kernel finds. */
export function flatPatternOf(k:ExactKernel,doc:CadDocument,id:string,solid:ExactSolid,request:FlatPatternRequest):FlatPatternReport{
 const part=parts.get(solid),topology=k.topology(solid),name=doc.nodes[id].name;
 const told=part?{regions:part.regions.map(({feature,a,b,frame})=>({feature,a,b,...frame})),defaults:{radius:part.radius,kFactor:part.kFactor}}:{};
 if(request.partsOnly)return {id,name,thickness:part?.thickness??0,size:[0,0],area:0,outline:[],bends:[],overlaps:[],...told};
 const pieces=part?flatPieces(k,solid,part):[],overlaps=part?findOverlaps(doc,pieces):[];
 // Seen from the side the plate's first face looks to.
 const base=part&&topology.faces.filter(f=>f.name===part.regions[0].b&&f.surface==='plane').sort((a,b)=>b.area-a.area)[0];
 const flat=k.sheetMetal.flatPattern(solid,{...(base?{fixedFace:base.index}:{}),...(part?{}:{kFactor:request.kFactor??DEFAULT_K_FACTOR})}),folded=k.sheetMetal.bends(solid);
 // Was every part of the sheet laid flat? Each flat side keeps its area; volumes alone can hide a missing flange.
 if(part&&!overlaps.length){
  const areas=(list:readonly ExactFaceInfo[])=>{const sum=new Map<string,number>();for(const f of list)if(f.name&&f.surface==='plane')sum.set(f.name,(sum.get(f.name)??0)+f.area);return sum;},bent=areas(topology.faces),laidDown=areas(k.topology(flat.solid).faces);
  for(const region of part.regions)for(const side of [region.a,region.b]){const area=bent.get(side);if(area!==undefined&&!near(area,laidDown.get(side)??0,area))throw new ExactKernelError('kernel-failure',t`The flat pattern is not complete: ${doc.nodes[region.feature]?.name??region.feature} has ${shown(area)} mm² on the bent part and ${shown(laidDown.get(side)??0)} mm² in the flat.`);}
 }
 const owners:(SheetBend|undefined)[]=[];
 const bends=flat.bends.map((bend,i):FlatPatternBend=>{
  const axis=folded.length===flat.bends.length?folded[i]?.axis:undefined,own=axis&&part?.bends.find(b=>near(b.radius,bend.radius,1)&&Math.abs(dot(unit(axis.direction),b.along))>1-1e-7&&length(cross(sub(axis.origin,b.axis),b.along))<1e-4);
  owners.push(own||undefined);
  return {...(own?{feature:own.feature,name:doc.nodes[own.feature]?.name??own.feature}:{}),angle:bend.angle,radius:bend.radius,kFactor:bend.kFactor,kSource:own?own.din?'din6935':'feature':request.kFactor==='din6935'?'din6935':'assumed',
   allowance:bend.allowance,length:bend.length,direction:bend.direction,line:[[bend.line[0][0],bend.line[0][1]],[bend.line[1][0],bend.line[1][1]]],
   ...(own?{marks:topology.edges.filter(e=>e.faces.some(f=>topology.faces[f].name===own.inner||topology.faces[f].name===own.outer)).map(e=>e.points.flat())}:{})};
 });
 const laidFlat=k.topology(flat.solid),bottom=laidFlat.faces.map(f=>f.surface==='plane'&&f.normal[2]<-1+1e-9);
 const outline=laidFlat.edges.filter(e=>e.faces.filter(f=>bottom[f]).length===1).map(e=>e.points.flatMap(p=>[p[0],p[1]]));
 // The bend order, checked from the flat on (bend-order.ts); every bend of ours must be in the table to be named.
 let order:FlatPatternReport['order'];
 if(request.order&&part&&part.bends.length&&part.bends.every(b=>owners.includes(b))){
  const found=checkBendOrder(part.regions.map((region,i)=>({frame:region.frame,flat:region.flat,triangles:pieces[i]?.triangles??[]})),part.bends,part.thickness);
  const index=(b:number)=>owners.indexOf(part.bends[b]),by=(region:number)=>doc.nodes[part.regions[region].feature]?.name??part.regions[region].feature;
  order={...(found.steps?{steps:found.steps.map(index)}:{}),blocked:found.blocked.map(({bend,region})=>({bend:index(bend),by:by(region)}))};
 }
 let dxf:string|undefined;
 if(request.dxf&&!overlaps.length){
  const kerf=request.kerfMm&&request.kerfMm>0?request.kerfMm:0;
  if(kerf>0){
   const cutOutline=k.profile.offset(flat.outline,kerf/2,false);
   try{dxf=k.sheetMetal.flatPatternDxf({...flat,outline:cutOutline},{bendLines:!!request.bendLines});}
   finally{cutOutline.dispose();}
  }else dxf=k.sheetMetal.flatPatternDxf(flat,{bendLines:!!request.bendLines});
 }
 return {id,name,thickness:flat.thickness,size:[flat.size[0],flat.size[1]],area:k.profile.area(flat.outline),outline,bends,overlaps,...told,...(order?{order}:{}),...(dxf!==undefined?{dxf}:{})};
}
/** The features of a body below and including `id`, first to last, along its sheet. */
export function sheetChain(doc:CadDocument,id:string):string[]{
 const chain:string[]=[];
 for(let at:string|undefined=id;at&&doc.nodes[at]&&!chain.includes(at);){chain.unshift(at);const node=doc.nodes[at] as {source?:string;inputs?:readonly string[]};at=node.source??node.inputs?.[0];}
 return chain;
}
