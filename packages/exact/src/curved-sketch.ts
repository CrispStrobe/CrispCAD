// SPDX-License-Identifier: BSD-3-Clause
// A sketch raised from a curved face or sunk into it (document version 95, packages/core/src/curved-sketch.ts).
//
// The layer that is added or taken away is the face itself, thickened by the kernel along its normals. Rolled on, it is cut
// along walls that stand square to the face over the rolled lines (one cut per outline); pushed straight on, it is cut by
// the sketch as a prism. So the raised top is the face's true offset, and the result can be rounded and cut like any other.
import {canRollOn,describeFaceName,drawingFromProfile,drawingRegions,featureValue,frameAtSpot,rollOn,sketchBulgeArc,sketchSpot,t} from '@brickwright/cad-core';
import type {CadDocument,DrawnLoop,EvaluatedExactFeature,FaceFrame,PlanarSketch,RolledFace,SketchFacePlane,SolidNode,Vec3} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactFaceInfo,ExactKernel,ExactProfile,ExactSheet,ExactSolid} from '@crispcad/exact-kernel';
import {nameExtruded,nameRaised,sketchSource} from './face-names.js';
import {putOn} from './sheet-metal.js';

type FeatureNode=Extract<SolidNode,{kind:'exact-feature'}>;
type P=readonly [number,number];
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const invalid=(message:string):never=>{throw new ExactKernelError('invalid-input',message);};

/** The face a sketch touches, as the source is now: its pieces, the piece nearest to the spot, and the frame there. */
export function curvedFaceOn(k:ExactKernel,doc:CadDocument,node:Pick<FeatureNode,'source'>,source:ExactSolid,plane:SketchFacePlane):{face:ExactFaceInfo;pieces:number[];frame:FaceFrame}{
 const pieces=k.topology(source).faces.filter(face=>face.name===plane.face);
 if(!pieces.length)invalid(t`The face ${describeFaceName(doc,plane.face)} no longer exists after a change. Choose another face; nothing was rebuilt.`);
 const spot=sketchSpot(doc,node.source,plane);let best:{d:number;face:ExactFaceInfo;at:{point:Vec3;normal:Vec3}}|undefined;
 for(const face of pieces){const at=k.sheet.curvatureAt(source,face.index,spot),d=Math.hypot(...at.point.map((v,i)=>v-spot[i]));if(!best||d<best.d)best={d,face,at:{point:[...at.point] as Vec3,normal:[...at.normal] as Vec3}};}
 return {face:best!.face,pieces:pieces.map(face=>face.index),frame:frameAtSpot(doc,node.source,{...best!.face,name:plane.face},best!.at)};
}

/** One line or arc of an outline: its points for s from 0 to 1, and how finely a curve through them is laid. */
interface Piece {at(s:number):P;pieces:number;/** How far an arc turns; 0 for a line. */turn:number}
/** One piece of a wall's curve turns at most this far: then it leaves an arc by a few millionths of its radius. */
const TURN=Math.PI/16;
/** Outlines counter-clockwise, so that their inside is on the left. */
function piecesOf(loop:DrawnLoop):Piece[]{
 const arc=(c:P,r:number,from:number,sweep:number):Piece=>({at:s=>[c[0]+r*Math.cos(from+sweep*s),c[1]+r*Math.sin(from+sweep*s)],turn:Math.abs(sweep),pieces:Math.max(1,Math.ceil(Math.abs(sweep)/TURN))});
 if(loop.kind==='circle')return [0,1].map(i=>arc(loop.center as P,loop.radius,i*Math.PI,Math.PI));
 const n=loop.points.length,out=loop.points.map((a,i):Piece=>{const b=loop.points[(i+1)%n],bulge=loop.bulges[i]??0,bent=bulge?sketchBulgeArc(a,b,bulge):undefined;return bent?arc(bent.center as P,bent.radius,bent.start,bent.sweep):{at:s=>[a[0]+(b[0]-a[0])*s,a[1]+(b[1]-a[1])*s],pieces:1,turn:0};});
 let area=0;for(const p of out)for(let i=0;i<16;i++){const a=p.at(i/16),b=p.at((i+1)/16);area+=a[0]*b[1]-a[1]*b[0];}
 return area>=0?out:out.reverse().map(p=>({...p,at:s=>p.at(1-s)}));
}
const direction=(p:Piece,s:number):P=>{const a=p.at(Math.max(0,s-1e-4)),b=p.at(Math.min(1,s+1e-4)),l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return [(b[0]-a[0])/l,(b[1]-a[1])/l];};
/** Lines and arcs that run on smoothly are one wall: fewer faces, and a round edge can run through. */
function smoothRuns(loop:readonly Piece[]):Piece[][]{
 const corner=(i:number)=>{const a=direction(loop[(i+loop.length-1)%loop.length],1),b=direction(loop[i],0);return a[0]*b[0]+a[1]*b[1]<Math.cos(Math.PI/180);};
 const first=Math.max(0,loop.findIndex((_,i)=>corner(i))),runs:Piece[][]=[];
 for(let j=0;j<loop.length;j++){const i=(first+j)%loop.length;if(!j||corner(i))runs.push([]);runs[runs.length-1].push(loop[i]);}
 // Closed without a corner: two walls, since one cannot meet itself.
 if(runs.length===1){const [run]=runs,half=run.length>>1;return half?[run.slice(0,half),run.slice(half)]:[[{...run[0],at:s=>run[0].at(s/2)}],[{...run[0],at:s=>run[0].at(.5+s/2)}]];}
 return runs;
}
/** The wall over a run of lines, from `lo` to `hi` above the face: a cubic through points of it, smooth along the run, straight up. */
function wall(k:ExactKernel,run:readonly Piece[],rolled:RolledFace,lo:number,hi:number):ExactSheet{
 const flat:P[]=[run[0].at(0)];let held=Infinity;
 for(const piece of run){
  const a=piece.at(0),b=piece.at(1),turn=Math.hypot(b[0]-a[0],b[1]-a[1])*Math.max(Math.abs(rolled.bend(a[1])),Math.abs(rolled.bend(b[1]))),n=Math.min(64,Math.max(piece.pieces,Math.ceil(turn/.15)));
  // Lettering is made of many short arcs: several of them share one piece.
  if(n===1&&piece.turn&&held+piece.turn+turn<=TURN){flat[flat.length-1]=b;held+=piece.turn+turn;continue;}
  for(let i=1;i<=n;i++)flat.push(piece.at(i/n));held=n===1&&piece.turn?piece.turn+turn:Infinity;
 }
 const m=flat.length-1,u=[0];for(let i=1;i<=m;i++)u.push(u[i-1]+Math.hypot(flat[i][0]-flat[i-1][0],flat[i][1]-flat[i-1][1]));
 const length=u[m],s=u.map(v=>v/length),ends=[direction(run[0],0),direction(run[run.length-1],1)];
 const poles=(h:number):Vec3[]=>{
  const p=flat.map(([x,y])=>rolled.at(x,y,h)),d:Vec3[]=new Array(m+1);
  [0,m].forEach((i,e)=>{const [x,y]=flat[i],[dx,dy]=ends[e],step=1e-4*length,a=rolled.at(x-dx*step,y-dy*step,h),b=rolled.at(x+dx*step,y+dy*step,h);d[i]=b.map((v,j)=>(v-a[j])/2e-4) as Vec3;});
  // The slopes between, so that the curve bends evenly through its points.
  const upper:number[]=[],right:Vec3[]=[];
  for(let i=1;i<m;i++){
   const h0=s[i]-s[i-1],h1=s[i+1]-s[i],value=[0,1,2].map(j=>3*(h1*(p[i][j]-p[i-1][j])/h0+h0*(p[i+1][j]-p[i][j])/h1)-(i===1?h1*d[0][j]:0)-(i===m-1?h0*d[m][j]:0)) as Vec3;
   const pivot=2*(h0+h1)-(i>1?h1*upper[i-1]:0);upper[i]=h0/pivot;right[i]=value.map((v,j)=>(v-(i>1?h1*right[i-1][j]:0))/pivot) as Vec3;
  }
  for(let i=m-1;i>0;i--)d[i]=i===m-1?right[i]:right[i].map((v,j)=>v-upper[i]*d[i+1][j]) as Vec3;
  const out:Vec3[]=[p[0],p[0].map((v,j)=>v+d[0][j]*s[1]/3) as Vec3];
  for(let i=1;i<m;i++){
   // The pole between two pieces: the polar form of the piece before it at its two ends and the next joint.
   const a=s[i-1],w=s[i]-a;let q=[p[i-1],p[i-1].map((v,j)=>v+d[i-1][j]*w/3),p[i].map((v,j)=>v-d[i][j]*w/3),p[i]] as number[][];
   for(const x of [a,s[i],s[i+1]]){const f=(x-a)/w;q=q.slice(1).map((v,c)=>v.map((z,j)=>q[c][j]*(1-f)+z*f));}
   out.push(q[0] as unknown as Vec3);
  }
  out.push(p[m].map((v,j)=>v-d[m][j]*(s[m]-s[m-1])/3) as Vec3,p[m]);return out;
 };
 return k.sheet.nurbs({degrees:[1,3],knots:[[0,0,1,1],[0,0,0,0,...s.slice(1,-1),1,1,1,1]],points:[poles(lo),poles(hi)]});
}

/** The faces of a body that go on smoothly from the chosen ones, over edges without a corner. */
function smoothNeighbours(k:ExactKernel,source:ExactSolid,from:readonly number[]):number[]{
 const {faces,edges}=k.topology(source),found=new Set(from);
 for(let grew=true;grew;){
  grew=false;
  for(const edge of edges){
   const [a,b]=edge.faces;if(edge.faces.length!==2||found.has(a)===found.has(b)||faces[a].surface==='plane'||faces[b].surface==='plane')continue;
   const middle=edge.points[edge.points.length>>1],na=k.sheet.curvatureAt(source,a,middle).normal,nb=k.sheet.curvatureAt(source,b,middle).normal;
   if(dot(na,nb)>Math.cos(Math.PI/180)){found.add(a);found.add(b);grew=true;}
  }
 }
 return [...found].sort((a,b)=>a-b);
}
const tooDeep=()=>t('The face cannot be moved that far here. Choose a smaller distance.');
/** The face as a layer `by` thick (negative: into the body). */
function layerOf(k:ExactKernel,source:ExactSolid,faces:readonly number[],by:number):ExactSolid{
 let layer:ExactSolid;
 // Taken off the body, the wall of a bore may forget that it looks inwards: ask the sheet which way it thickens.
 const sheet=k.sheet.facesOf(source,faces),first=k.topology(source).faces.find(face=>face.index===faces[0])!,turned=dot(k.sheet.curvatureAt(sheet,0,first.point).normal,k.sheet.curvatureAt(source,first.index,first.point).normal)<0;
 try{layer=k.sheet.thicken(sheet,turned?-by:by);}
 catch(error){if(error instanceof ExactKernelError&&!/close around a volume/.test(error.message))throw new ExactKernelError(error.code,tooDeep(),{cause:error});throw error;}
 if(!k.isValid(layer))invalid(tooDeep());
 return layer;
}

/** The part of the layer that the sketch covers, rolled onto a cylinder or cone. */
function rolledTool(k:ExactKernel,source:ExactSolid,faces:readonly number[],rolled:RolledFace,sketch:PlanarSketch,doc:CadDocument,by:number):{tools:ExactSolid[];most:number}{
 const regions=drawingRegions(drawingFromProfile(sketch.profile,doc)).map(({outer,holes})=>({outer:piecesOf(outer),holes:holes.map(piecesOf)}));
 const points=regions.flatMap(r=>r.outer.flatMap(p=>Array.from({length:9},(_,i)=>p.at(i/8)))),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),low=Math.min(...ys),high=Math.max(...ys);
 if(rolled.tip!==undefined&&(rolled.tip>low)===(rolled.tip<high))invalid(t('The sketch reaches over the tip of the cone. Move it away from the tip or make it smaller.'));
 if(Math.max(...xs)-Math.min(...xs)>.995*Math.min(rolled.round(low),rolled.round(high)))invalid(t('The sketch is longer than the way round the face. Make it smaller.'));
 const bend=Math.max(Math.abs(rolled.bend(low)),Math.abs(rolled.bend(high))),sharp=rolled.bend(low)>0?-1:1;
 // Towards the axis there is only so much room.
 const room=.98/bend;if(Math.sign(by)===sharp&&Math.abs(by)>=.95/bend)invalid(tooDeep());
 const margin=Math.max(.5,.2*Math.abs(by)),reach=(v:number)=>Math.sign(v)===sharp?Math.sign(v)*Math.min(Math.abs(v),room):v,lo=reach(Math.min(0,by)-margin),hi=reach(Math.max(0,by)+margin);
 const layer=layerOf(k,source,faces,by);
 const cut=(solid:ExactSolid,loop:readonly Piece[]):[inside:ExactSolid,outside:ExactSolid]=>{
  const sewn=k.sheet.stitch(smoothRuns(loop).map(run=>wall(k,run,rolled,lo,hi)));if(sewn.kind!=='sheet')throw new ExactKernelError('kernel-failure',t('The outline could not be rolled onto the face.'));
  try{return k.sheet.split(solid,sewn.sheet);}
  catch(error){throw error instanceof ExactKernelError&&/does not cut through/.test(error.message)?new ExactKernelError('invalid-input',t('The sketch does not lie on the face. Move it, or choose another spot.'),{cause:error}):error;}
 };
 const tools=regions.map(({outer,holes})=>holes.reduce((solid,hole)=>cut(solid,hole)[1],cut(layer,outer)[0]));
 // No more can come of it than the area times the distance, stretched as the outermost layer is.
 const area=regions.reduce((sum,r)=>sum+[r.outer,...r.holes].reduce((a,loop,i)=>a+(i?-1:1)*loop.reduce((z,p)=>{for(let j=0;j<32;j++){const q=p.at(j/32),w=p.at((j+1)/32);z+=(q[0]*w[1]-q[1]*w[0])/2;}return z;},0),0),0);
 return {tools,most:area*Math.abs(by)*(1+(Math.sign(by)===sharp?0:Math.abs(by)*bend/2))};
}

/** The part of the layer under the sketch pushed straight on along the normal at the spot. */
function pushedTool(k:ExactKernel,source:ExactSolid,named:readonly number[],prism:ExactSolid,box:ExactSolid,frame:FaceFrame,by:number):ExactSolid[]{
 const under=(solid:ExactSolid,faces:readonly number[])=>{
  const tool=k.intersect(layerOf(k,solid,faces,by),prism);
  // A closed face is met twice, on the near and on the far side: the side that looks at the sketch counts.
  return k.components(tool).filter(part=>facesSketch(k,part,solid,faces,frame));
 };
 const all=smoothNeighbours(k,source,named),near=()=>{const piece=k.intersect(source,box),names=new Set(k.topology(source).faces.filter(f=>all.includes(f.index)).map(f=>f.name)),faces=k.topology(piece).faces.filter(f=>names.has(f.name)&&f.surface!=='plane').map(f=>f.index);return under(piece,faces);};
 let last:unknown;
 for(const attempt of [()=>under(source,all),near,...(all.length>named.length?[()=>under(source,named)]:[])])try{const parts=attempt();if(parts.length)return parts;}catch(error){last=error;}
 if(last)throw last;
 return invalid(t('The sketch does not lie on the face. Move it, or choose another spot.'));
}
/** Whether the original face looks towards the sketch where `part` lies. */
function facesSketch(k:ExactKernel,part:ExactSolid,solid:ExactSolid,faces:readonly number[],frame:FaceFrame):boolean{
 const centre=k.massProperties(part).centroid;let best:{d:number;normal:readonly number[]}|undefined;
 for(const face of faces){const at=k.sheet.curvatureAt(solid,face,centre),d=Math.hypot(...at.point.map((v,i)=>v-centre[i]));if(!best||d<best.d)best={d,normal:at.normal};}
 return !!best&&dot(best.normal,frame.n)>0;
}

/** `extrude` raises the sketch from its curved face, `cut` sinks it in or, `through`, takes it straight through the body. */
export function applyCurvedSketch(k:ExactKernel,doc:CadDocument,node:FeatureNode,source:ExactSolid,feature:EvaluatedExactFeature,sketch:PlanarSketch,profileOf:(sketch:PlanarSketch)=>ExactProfile):ExactSolid{
 const {face,pieces,frame}=curvedFaceOn(k,doc,node,source,sketch.plane as SketchFacePlane),raise=feature.operation==='extrude',before=k.volume(source),by=raise?feature.size:-feature.size,prefix=`${node.id}:g`;
 const {min,max}=k.bbox(source),heights=[0,1,2,3,4,5,6,7].map(i=>dot([i&1?max[0]:min[0],i&2?max[1]:min[1],i&4?max[2]:min[2]].map((v,j)=>v-frame.origin[j]),frame.n)),low=Math.min(...heights,0)-Math.abs(by)-1,high=Math.max(...heights,0)+Math.abs(by)+1;
 const source2d=sketchSource(sketch,v=>featureValue(v,doc)),upright=(profile:ExactProfile)=>k.translate(k.extrude(profile,high-low),[0,0,low]),prism=()=>putOn(k,k.translate(nameExtruded(k,k.extrude(profileOf(sketch),high-low),source2d,prefix),[0,0,low]),frame,frame.origin);
 let tools:ExactSolid[],most:number|undefined;
 if(feature.through)tools=[prism()];
 else if(canRollOn(face)&&!feature.projected){
  const rolled=rollOn(face,frame),made=rolledTool(k,source,pieces,rolled,sketch,doc,by);
  tools=made.tools.map(tool=>nameRaised(k,tool,p=>rolled.back(p),source2d,prefix));most=made.most;
 }else{
  const {min:a,max:b}=k.profile.bounds(profileOf(sketch)),margin=3*Math.abs(by)+.3*Math.max(b[0]-a[0],b[1]-a[1]);
  const box=putOn(k,upright(k.profile.translate(k.profile.rectangle(b[0]-a[0]+2*margin,b[1]-a[1]+2*margin,true),[(a[0]+b[0])/2,(a[1]+b[1])/2])),frame,frame.origin);
  tools=pushedTool(k,source,pieces,prism(),box,frame,by);
 }
 const count=k.solidCount(source),solid=raise?k.union(source,...tools):k.subtract(source,...tools),changed=Math.abs(k.volume(solid)-before);
 if(!(changed>1e-9))invalid(raise?t('This extrusion adds nothing to the body: it lies inside it.'):t('This cut misses the body: draw the sketch where the face is.'));
 if(raise&&k.solidCount(solid)>count)invalid(t('This extrusion does not touch the body: draw the sketch where the face is.'));
 if(!(k.volume(solid)>1e-9))invalid(t('This cut takes away the whole body.'));
 const shown=(value:number)=>String(Number(value.toPrecision(6)));
 if(most!==undefined&&changed>most*(1+1e-3)+1e-6)throw new ExactKernelError('kernel-failure',raise?t`The exact kernel added ${shown(changed)} mm³ instead of at most ${shown(most)} mm³. The model was not changed.`:t`The exact kernel cut ${shown(changed)} mm³ out of the body instead of at most ${shown(most)} mm³. The model was not changed.`);
 return solid;
}
