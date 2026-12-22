// SPDX-License-Identifier: BSD-3-Clause
// CAD Script `thread` and `coil` as exact solids (cad-core: code-helix.ts). Each face is a NURBS surface: the profile's own
// lines and arcs across, and along the helix the cosine and sine of the angle as splines of degree 5 (within 3e-7 of
// the radius). Faces that meet share those splines, so their common edges are the same curves; the faces are then sewn.
//
// The kernel's own twisted sweep is not used: for many such profiles it returns a body that is not closed (0.1.22).
import {checkCoil,coilRadius,coilStretch,threadVolume,type CoilDefinition,type ThreadDefinition} from '@brickwright/cad-core';
import {ExactKernelError,type ExactKernel,type ExactProfile,type ExactSheet,type ExactSolid,type Vec2,type Vec3} from '@crispcad/exact-kernel';

const DEGREE=5,SPANS=16;
interface Curve {degree:number;knots:number[];points:Vec2[];weights?:number[]}
const polar=(r:number,a:number):Vec2=>[r*Math.cos(a),r*Math.sin(a)];

/** Splines through functions of the part of the way (0 to 1): one row of control values per function. */
function along(turns:number,functions:readonly ((part:number)=>number)[]):{knots:number[];values:number[][]}{
 const spans=Math.max(2,Math.ceil(turns*SPANS-1e-9)),last=spans+DEGREE-1,knots=[...Array<number>(DEGREE+1).fill(0),...Array.from({length:spans-1},(_,i)=>(i+1)/spans),...Array<number>(DEGREE+1).fill(1)];
 const at=Array.from({length:last+1},(_,i)=>knots.slice(i+1,i+1+DEGREE).reduce((a,b)=>a+b,0)/DEGREE);
 // One banded row per point: the basis functions there (de Boor), then elimination without pivoting (totally positive).
 const rows=at.map((u):Map<number,number>=>{
  let span=DEGREE;while(span<last&&u>=knots[span+1])span++;
  const basis=[1];
  for(let j=1;j<=DEGREE;j++){let saved=0;for(let q=0;q<j;q++){const right=knots[span+q+1]-u,left=u-knots[span+1-j+q],share=basis[q]/(right+left);basis[q]=saved+right*share;saved=left*share;}basis[j]=saved;}
  return new Map(basis.map((v,j)=>[span-DEGREE+j,v]));
 });
 const x=at.map(u=>functions.map(f=>f(u)));
 for(let i=0;i<=last;i++){const own=rows[i],pivot=own.get(i)!;for(let q=i+1;q<=Math.min(last,i+DEGREE);q++){const row=rows[q],f=(row.get(i)??0)/pivot;if(!f)continue;for(const [c,v] of own)if(c>=i)row.set(c,(row.get(c)??0)-f*v);x[i].forEach((v,k)=>{x[q][k]-=f*v;});}}
 for(let i=last;i>=0;i--){const own=rows[i],pivot=own.get(i)!;for(const [c,v] of own)if(c>i)x[c].forEach((w,k)=>{x[i][k]-=v*w;});x[i]=x[i].map(v=>v/pivot);}
 return {knots,values:functions.map((_,k)=>x.map(row=>row[k]))};
}
function arc(centre:Vec2,radius:number,from:number,to:number):Curve{
 const pieces=Math.max(1,Math.ceil(Math.abs(to-from)/(Math.PI/2)-1e-9)),half=(to-from)/pieces/2,w=Math.cos(half),place=(r:number,a:number):Vec2=>{const p=polar(r,a);return [centre[0]+p[0],centre[1]+p[1]];};
 const points=[place(radius,from)],weights=[1],knots=[0,0,0];
 for(let i=0;i<pieces;i++){const middle=from+half*(2*i+1);points.push(place(radius/w,middle),place(radius,middle+half));weights.push(w,1);knots.push(i+1,i+1);}
 knots.push(pieces);return {degree:2,knots,points,weights};
}
/** The radius changes evenly with the angle: quintic pieces that match place, direction and bend at both ends. */
function spiral(r0:number,a0:number,r1:number,a1:number):Curve{
 const slope=(r1-r0)/(a1-a0),pieces=Math.max(1,Math.ceil(Math.abs(a1-a0)/.6)),h=(a1-a0)/pieces,points:Vec2[]=[],knots=Array<number>(6).fill(0);
 const at=(a:number)=>{const r=r0+slope*(a-a0),c=Math.cos(a),s=Math.sin(a);return {p:[r*c,r*s],d:[slope*c-r*s,slope*s+r*c],e:[-2*slope*s-r*c,2*slope*c-r*s]};};
 for(let i=0;i<pieces;i++){
  const u=at(a0+h*i),v=at(a0+h*(i+1)),mix=(f:(k:number)=>number):Vec2=>[f(0),f(1)];
  points.push(...[...(i?[]:[mix(k=>u.p[k])]),mix(k=>u.p[k]+u.d[k]*h/5),mix(k=>u.p[k]+2*u.d[k]*h/5+u.e[k]*h*h/20),mix(k=>v.p[k]-2*v.d[k]*h/5+v.e[k]*h*h/20),mix(k=>v.p[k]-v.d[k]*h/5),mix(k=>v.p[k])]);
  knots.push(...Array<number>(5).fill(i+1));
 }
 knots.push(pieces);return {degree:5,knots,points};
}
function sewn(k:ExactKernel,faces:ExactSheet[],size:number,volume?:number):ExactSolid{
 const made=k.sheet.stitch(faces,{tolerance:1e-5*Math.max(1,size)});
 if(made.kind!=='solid')throw new ExactKernelError('kernel-failure','The faces of the helical body did not close to a solid.');
 const {solid}=made,actual=k.volume(solid);
 if(!k.isValid(solid)||!(actual>0)||volume!==undefined&&!(Math.abs(actual/volume-1)<=2e-5)){solid.dispose();throw new ExactKernelError('kernel-failure',`The helical body came out wrong (volume ${actual}${volume===undefined?'':`, expected ${volume}`}).`);}
 return solid;
}
/** The flat bottom of a profile as a sheet at z = 0. */
function flat(k:ExactKernel,profile:ExactProfile):ExactSheet{
 const block=k.extrude(profile,1),face=k.topology(block).faces.find(f=>f.surface==='plane'&&f.normal[2]<-.999);
 if(!face)throw new ExactKernelError('kernel-failure','The end face of the helical body could not be made.');
 return k.sheet.facesOf(block,[face.index]);
}
const degrees=(a:number)=>a*180/Math.PI;

/** Pieces of a turn that one helical face covers. A face that winds round many times meets a plane along the axis in many
 * curves, and the kernel then loses some of them. */
const PIECES=2;
/** The strips between the four helical edges, in pieces of half a turn; those at the ends are cut there. Seen from the end,
 * a thread is an outline of two arcs (crest and root) and two spirals (the flanks), the same at every height, turned. */
export function exactThread(k:ExactKernel,thread:ThreadDefinition):ExactSolid{
 return k.scope(()=>{
  const {crestRadius:R,rootRadius:r,crest,root,pitch,from,to,left}=thread,sense=left?-1:1,per=2*Math.PI/pitch,c=crest/2,b=(pitch-root)/2,slab=k.translate(k.box([4*R,4*R,to-from]),[0,0,(from+to)/2]);
  const bands:[number,number,number,number][]=[[R,-c,R,c],[R,c,r,b],[r,b,r,b+root],[r,-b,R,-c]],part=pitch/PIECES;
  // Angles are counted in millimetres of climb. The pieces begin where no corner of either end is near.
  const wrap=(v:number)=>((v%part)+part)%part,corners=[from,to].flatMap(z=>[c,-c,b,-b].map(v=>wrap(z+v))).sort((p,q)=>p-q);
  let begin=0,widest=-1;corners.forEach((v,i)=>{const next=i+1<corners.length?corners[i+1]:corners[0]+part;if(next-v>widest){widest=next-v;begin=wrap((v+next)/2);}});
  const turn=sense*2*Math.PI/PIECES,{knots,values:[cos,sin,rise]}=along(1/PIECES,[u=>Math.cos(turn*u),u=>Math.sin(turn*u),u=>part*u]),faces:ExactSheet[]=[];
  for(const [r0,z0,r1,z1] of bands){
   const low=Math.min(z0,z1),high=Math.max(z0,z1);
   for(let n=Math.floor((from-high-begin)/part)-1;begin+n*part+low<to;n++){
    const start=begin+n*part;if(start+part+high<=from)continue;
    const a=sense*start*per,x=Math.cos(a),y=Math.sin(a),piece=k.sheet.nurbs({degrees:[1,DEGREE],knots:[[0,0,1,1],knots],points:[[r0,z0],[r1,z1]].map(([radius,up])=>cos.map((v,j):Vec3=>[radius*(x*v-y*sin[j]),radius*(y*v+x*sin[j]),start+up+rise[j]]))});
    faces.push(start+low>from&&start+part+high<to?piece:k.sheet.trim(piece,slab,'inside'));
   }
  }
  const end=(z:number)=>{
   // The outline at this height, its corners where the pieces of the faces end.
   const curves:Curve[]=[];
   for(const [r0,z0,r1,z1] of bands){
    const cuts=[z0,...Array.from({length:PIECES+2},(_,i)=>z-(begin+part*(Math.ceil((z-z0-begin)/part)-i))).filter(v=>v>z0&&v<z1),z1];
    for(let i=0;i+1<cuts.length;i++){const [p,q]=[cuts[i],cuts[i+1]],at=(v:number)=>r0+(r1-r0)*(v-z0)/(z1-z0);curves.push(r0===r1?arc([0,0],r0,p*per,q*per):spiral(at(p),p*per,at(q),q*per));}
   }
   curves.forEach((curve,i)=>{curves[(i+1)%curves.length].points[0]=curve.points[curve.points.length-1];});
   // Heights along the ridge and angles run against each other: the outline is turned over for a right-handed thread.
   const face=flat(k,k.profile.path(curves[0].points[0],curves.map(q=>({kind:'nurbs' as const,...q}))));
   return k.sheet.translate(k.sheet.rotate(sense>0?k.sheet.mirror(face,[0,1,0]):face,[0,0,1],degrees(sense*z*per)),[0,0,z]);
  };
  return sewn(k,[...faces,end(from),end(to)],R,threadVolume(thread));
 });
}

/** The lines and arcs of a profile's outlines, each arc at most half a circle. */
function outline(k:ExactKernel,profile:ExactProfile):Curve[]{
 const block=k.extrude(profile,1),out:Curve[]=[];
 for(const edge of k.topology(block).edges){
  if(edge.points.some(p=>Math.abs(p[2])>1e-9))continue;
  const flatPoints=edge.points.map((p):Vec2=>[p[0],p[1]]),first=flatPoints[0],end=flatPoints[flatPoints.length-1];
  if(edge.curve==='line'){out.push({degree:1,knots:[0,0,1,1],points:[first,end]});continue;}
  if(edge.curve!=='circle'||!edge.center||edge.radius===undefined)throw new ExactKernelError('unsupported','A coil can be wound exactly from profiles of straight lines and circular arcs only.');
  const centre:Vec2=[edge.center[0],edge.center[1]],angle=(p:Vec2)=>Math.atan2(p[1]-centre[1],p[0]-centre[0]);
  // How far the arc goes round, followed from point to point.
  let sweep=0;for(let i=1;i<flatPoints.length;i++){let step=angle(flatPoints[i])-angle(flatPoints[i-1]);if(step>Math.PI)step-=2*Math.PI;if(step<-Math.PI)step+=2*Math.PI;sweep+=step;}
  if(edge.closed)sweep=Math.sign(sweep||1)*2*Math.PI;
  const pieces=Math.max(1,Math.ceil(Math.abs(sweep)/Math.PI-1e-9)),begin=angle(first);
  for(let i=0;i<pieces;i++){const q=arc(centre,edge.radius,begin+sweep*i/pieces,begin+sweep*(i+1)/pieces);if(!edge.closed){if(!i)q.points[0]=first;if(i===pieces-1)q.points[q.points.length-1]=end;}out.push(q);}
 }
 return out;
}
/** The profile stands upright on a half plane through the axis (x outwards, y up) and goes round and up with it. */
export function exactCoil(k:ExactKernel,profile:ExactProfile,coil:CoilDefinition):ExactSolid{
 const box=k.profile.bounds(profile);checkCoil(coil,box.min,box.max);
 return k.scope(()=>{
  const {turns,pitch}=coil,sense=coil.left?-1:1,angle=(u:number)=>sense*2*Math.PI*turns*u,radius=(u:number)=>coilRadius(coil,u),stretch=(u:number)=>coilStretch(coil,radius(u));
  const curves=outline(k,profile),count=Math.max(1,Math.ceil(turns*PIECES-1e-9)),faces:ExactSheet[]=[];
  for(let n=0;n<count;n++){
   const at=(v:number)=>(n+v)/count,{knots,values:[sin,wideCos,wideSin,high,z,cos]}=along(turns/count,[v=>Math.sin(angle(at(v))),v=>radius(at(v))*Math.cos(angle(at(v))),v=>radius(at(v))*Math.sin(angle(at(v))),v=>stretch(at(v)),v=>pitch*turns*at(v),v=>Math.cos(angle(at(v)))]);
   for(const q of curves)faces.push(k.sheet.nurbs({degrees:[q.degree,DEGREE],knots:[q.knots,knots],points:q.points.map(([x,y])=>cos.map((v,j):Vec3=>[wideCos[j]+x*v,wideSin[j]+x*sin[j],z[j]+y*high[j]])),weights:q.weights?q.weights.map(w=>cos.map(()=>w)):null}));
  }
  const end=(u:number)=>{const upright=k.sheet.rotate(flat(k,k.profile.translate(stretch(u)===1?profile:k.profile.scale(profile,[1,stretch(u)]),[radius(u),0])),[1,0,0],90);return k.sheet.translate(k.sheet.rotate(upright,[0,0,1],degrees(angle(u))),[0,0,pitch*turns*u]);};
  // No closed form for every profile: the mesh kernel is the check on the volume (cross-check.ts).
  return sewn(k,[...faces,end(0),end(1)],Math.max(coil.radius,coil.endRadius));
 });
}
