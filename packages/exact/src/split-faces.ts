// SPDX-License-Identifier: BSD-3-Clause
// Cuts faces in two without changing the body (PLAN.md P49, document version 109): along a plane, or along the outline of a sketch.
// The face is taken out as a sheet, trimmed inside and outside a cutting body, and both pieces are sewn back in. A Boolean would join
// them again, since they lie on one surface.
import {MAX_EXACT_SEAMS,MAX_FEATURE_FACE_NAME,exactFeatureFaceName,isExactFaceName,modelInputs,splitExactFaceName,t} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSheet,ExactSolid,ExactTopology,Vec3} from '@crispcad/exact-kernel';

const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
/** `inside(name)`: what the pieces inside the cutting body are called; those outside keep the face's name. */
export function splitFaces(k:ExactKernel,solid:ExactSolid,indices:readonly number[],cutter:ExactSolid,inside:(name:string)=>string):ExactSolid{
 const {faces}=k.topology(solid),chosen=new Set(indices),rest=faces.map(face=>face.index).filter(index=>!chosen.has(index)),pieces:ExactSheet[]=rest.length?[k.sheet.facesOf(solid,rest)]:[];
 // The same body with the chosen faces called as their inner pieces will be: sheets keep the names of the body they are taken from.
 const renamed=k.nameFaces(solid,faces.map(face=>face.name&&chosen.has(face.index)?inside(face.name):face.name));let cut=0;
 for(const index of chosen){
  const from=(body:ExactSolid)=>k.sheet.facesOf(body,[index]),whole=faces.length===1,area=faces[index].area,least=1e-7*area;
  // A ball is one face around a volume, no sheet: its pieces are taken from the parts of the body.
  const part=(keep:'inside'|'outside')=>{
   const body=keep==='inside'?renamed:solid;
   try{
    const piece=whole?((half:ExactSolid)=>k.sheet.facesOf(half,k.topology(half).faces.filter(face=>face.name===k.topology(body).faces[index].name).map(face=>face.index)))(keep==='inside'?k.intersect(body,cutter):k.subtract(body,cutter)):k.sheet.trim(from(body),cutter,keep);
    return k.sheet.area(piece)>least?piece:undefined;
   }catch(error){if(error instanceof ExactKernelError)return undefined;throw error;}
  };
  const within=part('inside'),beyond=part('outside');
  if(!within||!beyond){if(!whole)pieces.push(from(solid));continue;}
  if(Math.abs(k.sheet.area(within)+k.sheet.area(beyond)-area)>1e-6*Math.max(1,area))throw new ExactKernelError('kernel-failure',t('The exact kernel could not split this face.'));
  pieces.push(within,beyond);cut++;
 }
 if(!cut)throw new ExactKernelError('invalid-input',t('The cut does not run across the chosen face.'));
 const sewn=k.sheet.stitch(pieces),before=k.volume(solid);
 if(sewn.kind!=='solid'||!k.isValid(sewn.solid)||k.solidCount(sewn.solid)!==k.solidCount(solid)||Math.abs(k.volume(sewn.solid)-before)>1e-6*Math.max(1,before))throw new ExactKernelError('kernel-failure',t('The exact kernel could not split this face.'));
 return sewn.solid;
}
/** Everything on the side the normal points to, as far as the body reaches. */
export function halfSpace(k:ExactKernel,solid:ExactSolid,origin:Vec3,normal:Vec3):ExactSolid{
 const {min,max}=k.bbox(solid),centre=min.map((v,i)=>(v+max[i])/2),length=Math.hypot(...normal),n=normal.map(v=>v/length) as unknown as Vec3,off=dot(n,origin)-dot(n,centre),reach=4*(Math.hypot(...max.map((v,i)=>v-min[i]))+Math.abs(off)+1);
 let block=k.box([reach,reach,reach]);const own=k.bbox(block);block=k.translate(block,[-(own.min[0]+own.max[0])/2,-(own.min[1]+own.max[1])/2,-own.min[2]]);
 const axis:Vec3=[-n[1],n[0],0],sine=Math.hypot(...axis);
 if(sine>1e-12)block=k.rotate(block,axis.map(v=>v/sine) as unknown as Vec3,Math.atan2(sine,n[2])*180/Math.PI);else if(n[2]<0)block=k.rotate(block,[1,0,0],180);
 return k.translate(block,centre.map((v,i)=>v+n[i]*off) as unknown as Vec3);
}

/** What the inner piece of a face is called: after the step that cut it. A name that would grow too long stays. */
export function splitFaceName(step:string,name:string):string{const made=exactFeatureFaceName(step,'along',[name]);return made.length<=MAX_FEATURE_FACE_NAME&&isExactFaceName(made)?made:name;}
const isSplit=(doc:Pick<CadDocument,'nodes'>,name:string|null)=>{if(!name)return false;try{const node=doc.nodes[splitExactFaceName(name).node];return node?.kind==='exact-feature'&&(node.operation==='split-faces'||node.operation==='mark');}catch{return false;}};
/** Whether a split is among the steps `id` is built from. */
export function hasSplitFaces(doc:Pick<CadDocument,'nodes'>,id:string):boolean{
 const seen=new Set<string>(),visit=(key:string):boolean=>{if(seen.has(key))return false;seen.add(key);const node=doc.nodes[key];return !!node&&(node.kind==='exact-feature'&&!node.suppressed&&(node.operation==='split-faces'||node.operation==='mark')||modelInputs(node).some(visit));};
 return visit(id);
}
/** Fillets, chamfers and Booleans join faces that lie in one plane, and with them the pieces of a split. Cuts `solid` again along
 * the pieces that `source` had and that are gone from it, as far as their plane is still there. */
export function keepPieces(k:ExactKernel,doc:Pick<CadDocument,'nodes'>,source:ExactSolid,solid:ExactSolid):ExactSolid{
 const before=k.topology(source).faces;let kept=solid;
 for(const piece of before){
  if(piece.surface!=='plane'||!isSplit(doc,piece.name))continue;
  const {faces}=k.topology(kept);if(faces.some(face=>face.name===piece.name))continue;
  const level=faces.filter(face=>face.surface==='plane'&&dot(face.normal,piece.normal)>1-1e-9&&Math.abs(dot(piece.normal,face.point)-dot(piece.normal,piece.point))<1e-6).map(face=>face.index);
  if(!level.length)continue;
  try{const sheet=()=>k.sheet.facesOf(source,[piece.index]);kept=splitFaces(k,kept,level,k.union(k.sheet.thicken(sheet(),1),k.sheet.thicken(sheet(),-1)),()=>piece.name!);}
  catch(error){if(!(error instanceof ExactKernelError))throw error;/* Nothing of the piece is left there. */}
 }
 return kept;
}
/** The flat face that looks along `way` and lies furthest out: every piece of it, and the edges round them all without the seams between. */
export function wholeFace({faces,edges}:ExactTopology,way:readonly number[]):{faceIndices:number[];edgeIndices:number[]}{
 const size=Math.hypot(...way),n=way.map(v=>v/size),facing=faces.filter(face=>face.surface==='plane'&&dot(face.normal,n)>1-1e-9),far=Math.max(...facing.map(face=>dot(face.point,n)));
 const own=new Set(facing.filter(face=>dot(face.point,n)>far-1e-6).map(face=>face.index));
 return {faceIndices:[...own],edgeIndices:edges.filter(edge=>edge.faces.some(face=>own.has(face))&&!edge.faces.every(face=>own.has(face))).map(edge=>edge.index)};
}
/** The edges of the pieces that splits made, as polylines: the view cannot find them in the mesh, which is smooth there. */
export function splitSeams(k:ExactKernel,doc:Pick<CadDocument,'nodes'>,solid:ExactSolid):number[][]{
 const {faces,edges}=k.topology(solid),round=(v:number)=>Number(v.toFixed(6))+0;
 return edges.filter(edge=>edge.faces.length===2&&edge.faces[0]!==edge.faces[1]&&edge.faces.some(face=>isSplit(doc,faces[face].name))).slice(0,MAX_EXACT_SEAMS).map(edge=>edge.points.slice(0,1000).flatMap(p=>[...p].map(round))).filter(line=>line.length>=6);
}
/** The chosen flat faces beside another piece of the same plane that is not chosen: the kernel would move the whole plane. Only where a
 * split made them; other faces in one plane move as they always did. */
export function pieceFaces(doc:Pick<CadDocument,'nodes'>,{faces,edges}:ExactTopology,chosen:readonly number[]):number[]{
 const mine=new Set(chosen),level=(a:number,b:number)=>faces[a].surface==='plane'&&faces[b].surface==='plane'&&dot(faces[a].normal,faces[b].normal)>1-1e-9&&Math.abs(dot(faces[a].normal,faces[a].point)-dot(faces[a].normal,faces[b].point))<1e-6;
 return chosen.filter(index=>edges.some(edge=>{if(edge.faces.length!==2||!edge.faces.includes(index))return false;const other=edge.faces[0]===index?edge.faces[1]:edge.faces[0];return other!==index&&!mine.has(other)&&level(index,other)&&(isSplit(doc,faces[index].name)||isSplit(doc,faces[other].name));}));
}
/** Pushes or pulls pieces of a split face straight out of the body or into it. */
export function offsetPieces(k:ExactKernel,solid:ExactSolid,pieces:readonly number[],distance:number):ExactSolid{
 const ends:[string|null,Vec3,number][]=[],{faces}=k.topology(solid),blocks=pieces.map(index=>{
  const {name,normal,point}=faces[index],block=k.sheet.thicken(k.sheet.facesOf(solid,[index]),distance),level=dot(normal,point)+distance;
  // The end of the block is the piece where it lies now, and keeps its name.
  ends.push([name,normal,level]);
  return k.nameFaces(block,k.topology(block).faces.map(face=>face.surface==='plane'&&Math.abs(Math.abs(dot(face.normal,normal))-1)<1e-9&&Math.abs(dot(face.point,normal)-level)<1e-6?name:null));
 });
 const result=distance>0?k.union(solid,...blocks):k.subtract(solid,...blocks);
 if(!k.isValid(result)||k.solidCount(result)!==k.solidCount(solid)||!((k.volume(result)-k.volume(solid))*distance>0)||!ends.every(([name,normal,level])=>k.topology(result).faces.some(face=>face.name===name&&Math.abs(dot(face.point,normal)-level)<1e-6)))throw new ExactKernelError('kernel-failure',distance>0?t('The face cannot grow that far: a neighbouring face ends before it.'):t('The face cannot go in that far: it would go through the body.'));
 return result;
}
