// SPDX-License-Identifier: BSD-3-Clause
// Assembly connector placement and spanning-tree mate forward kinematics for kernelCAD scripts
// (PLAN.md P9). Matches kernelCAD's v0.5/v0.6 connector placement (`at = to.worldOrigin - local.origin`)
// and tree-FK mate solver (`T_child = T_parent * T_connA * T_joint(pose) * T_connB^-1`).
import type {Vec3} from './document.js';

export type KcadMateKind='fastened'|'planar'|'revolute'|'prismatic'|'cylindrical'|'pin_slot'|'ball';
export interface KcadConnectorFrame {readonly origin:Vec3;readonly axis:Vec3}
export interface KcadAssemblyPartData {
 readonly name:string;
 readonly at:Vec3;
 readonly connectors:ReadonlyMap<string,KcadConnectorFrame>;
 readonly connectParent?:string;
}
export interface KcadAssemblyMateData {
 readonly name:string;
 readonly partA:string;
 readonly connA:string;
 readonly partB:string;
 readonly connB:string;
 readonly kind:KcadMateKind;
 readonly pose?:number|Vec3;
 readonly limitsDeg?:readonly [number,number];
 readonly limitsMm?:readonly [number,number];
}
/** A solved assembly joint mapped onto CrispCAD's CadJoint model. */
export interface KernelCADJoint {
 readonly name:string;
 readonly kind:'hinge'|'fixed'|'slider'|'pivot';
 readonly partA:string;
 readonly partB:string;
 readonly anchor:Vec3;
 readonly axis:Vec3;
 /** Hinge: radians; slider: millimetres. */
 readonly limits?:[number,number];
}

type Mat3=[number,number,number,number,number,number,number,number,number];
export interface Se3 {readonly R:Mat3;readonly t:Vec3}

const I3:Mat3=[1,0,0,0,1,0,0,0,1];
export const se3Id=():Se3=>({R:I3,t:[0,0,0]});
export const se3Trans=(v:Vec3):Se3=>({R:I3,t:[v[0],v[1],v[2]]});
const norm=(v:Vec3):Vec3=>{const l=Math.hypot(v[0],v[1],v[2]);return l>1e-12?[v[0]/l,v[1]/l,v[2]/l]:[0,0,1];};
const mulMat3=(a:Mat3,b:Mat3):Mat3=>[
 a[0]*b[0]+a[1]*b[3]+a[2]*b[6],a[0]*b[1]+a[1]*b[4]+a[2]*b[7],a[0]*b[2]+a[1]*b[5]+a[2]*b[8],
 a[3]*b[0]+a[4]*b[3]+a[5]*b[6],a[3]*b[1]+a[4]*b[4]+a[5]*b[7],a[3]*b[2]+a[4]*b[5]+a[5]*b[8],
 a[6]*b[0]+a[7]*b[3]+a[8]*b[6],a[6]*b[1]+a[7]*b[4]+a[8]*b[7],a[6]*b[2]+a[7]*b[5]+a[8]*b[8],
];
const mulMat3Vec=(m:Mat3,v:Vec3):Vec3=>[
 m[0]*v[0]+m[1]*v[1]+m[2]*v[2],
 m[3]*v[0]+m[4]*v[1]+m[5]*v[2],
 m[6]*v[0]+m[7]*v[1]+m[8]*v[2],
];
export const se3Mul=(a:Se3,b:Se3):Se3=>{
 const bt=mulMat3Vec(a.R,b.t);
 return {R:mulMat3(a.R,b.R),t:[a.t[0]+bt[0],a.t[1]+bt[1],a.t[2]+bt[2]]};
};
export const se3ApplyPoint=(T:Se3,p:Vec3):Vec3=>{const r=mulMat3Vec(T.R,p);return [T.t[0]+r[0],T.t[1]+r[1],T.t[2]+r[2]];};
export const se3ApplyDir=(T:Se3,d:Vec3):Vec3=>norm(mulMat3Vec(T.R,d));

function se3RotAxisDeg(axis:Vec3,deg:number):Se3{
 if(Math.abs(deg)<1e-12)return se3Id();
 const [x,y,z]=norm(axis),rad=deg*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad),k=1-c;
 return {R:[
  c+x*x*k,x*y*k-z*s,x*z*k+y*s,
  y*x*k+z*s,c+y*y*k,y*z*k-x*s,
  z*x*k-y*s,z*y*k+x*s,c+z*z*k,
 ],t:[0,0,0]};
}
function se3EulerXYZDeg(rx:number,ry:number,rz:number):Se3{
 return se3Mul(se3Mul(se3RotAxisDeg([1,0,0],rx),se3RotAxisDeg([0,1,0],ry)),se3RotAxisDeg([0,0,1],rz));
}
/** Extracts an axis-angle rotation from a 3x3 rotation matrix, or `undefined` when it is identity. */
export function rotationAxisAngle(R:Mat3):{axis:Vec3;deg:number}|undefined{
 let err=0;for(let i=0;i<9;i++)err=Math.max(err,Math.abs(R[i]-I3[i]));
 if(err<1e-11)return undefined;
 const cos=Math.max(-1,Math.min(1,(R[0]+R[4]+R[8]-1)/2)),rad=Math.acos(cos),deg=rad*180/Math.PI;
 const sin=Math.sin(rad);
 if(Math.abs(sin)>1e-8){
  return {axis:norm([(R[7]-R[5])/(2*sin),(R[2]-R[6])/(2*sin),(R[3]-R[1])/(2*sin)]),deg};
 }
 // 180-degree rotation: extract axis from the largest diagonal entry of (R + I) / 2.
 const xx=Math.max(0,(R[0]+1)/2),yy=Math.max(0,(R[4]+1)/2),zz=Math.max(0,(R[8]+1)/2);
 if(xx>=yy&&xx>=zz){const x=Math.sqrt(xx);return {axis:norm([x,(R[1]+R[3])/(4*x),(R[2]+R[6])/(4*x)]),deg:180};}
 if(yy>=zz){const y=Math.sqrt(yy);return {axis:norm([(R[1]+R[3])/(4*y),y,(R[5]+R[7])/(4*y)]),deg:180};}
 const z=Math.sqrt(zz);return {axis:norm([(R[2]+R[6])/(4*z),(R[5]+R[7])/(4*z),z]),deg:180};
}

function jointTransform(kind:KcadMateKind,pose:number|Vec3|undefined,axis:Vec3,reverse:boolean):Se3{
 const sign=reverse?-1:1;
 switch(kind){
  case 'fastened':case 'planar':return se3Id();
  case 'revolute':case 'cylindrical':case 'pin_slot':return se3RotAxisDeg(axis,sign*(typeof pose==='number'?pose:0));
  case 'prismatic':{const a=norm(axis),d=sign*(typeof pose==='number'?pose:0);return se3Trans([a[0]*d,a[1]*d,a[2]*d]);}
  case 'ball':{const e=Array.isArray(pose)?pose:[0,0,0];return reverse?se3EulerXYZDeg(-e[0],-e[1],-e[2]):se3EulerXYZDeg(e[0],e[1],e[2]);}
 }
}

/** Solves an n×n linear system A·x = b via Gaussian elimination with partial pivoting. */
function solveLinear(A:number[][],b:number[]):number[]|undefined{
 const n=b.length,M=A.map((row,i)=>[...row,b[i]]);
 for(let col=0;col<n;col++){
  let pivot=col;
  for(let r=col+1;r<n;r++)if(Math.abs(M[r][col])>Math.abs(M[pivot][col]))pivot=r;
  if(Math.abs(M[pivot][col])<1e-14)return undefined;
  if(pivot!==col)[M[col],M[pivot]]=[M[pivot],M[col]];
  const div=M[col][col];
  for(let j=col;j<=n;j++)M[col][j]/=div;
  for(let r=0;r<n;r++){
   if(r===col)continue;
   const f=M[r][col];
   if(Math.abs(f)<1e-16)continue;
   for(let j=col;j<=n;j++)M[r][j]-=f*M[col][j];
  }
 }
 return M.map(row=>row[n]);
}

/** Solves tree-topology and closed-loop mates and connector placements into per-part world Se3 transforms and CrispCAD joints. */
export function solveKernelCADAssembly(
 parts:readonly KcadAssemblyPartData[],
 mates:readonly KcadAssemblyMateData[],
 connections:readonly {name:string;partA:string;partB:string;anchor:Vec3;axis:Vec3}[],
 failLoop:(mateName:string)=>never,
):{transforms:Map<string,Se3>;joints:KernelCADJoint[]}{
 const byName=new Map(parts.map(p=>[p.name,p]));
 const adj=new Map<string,{mate:KcadAssemblyMateData;neighbor:string;partIsA:boolean}[]>();
 for(const p of parts)adj.set(p.name,[]);
 for(const m of mates){
  adj.get(m.partA)?.push({mate:m,neighbor:m.partB,partIsA:true});
  adj.get(m.partB)?.push({mate:m,neighbor:m.partA,partIsA:false});
 }
 interface SolvedEdge {
  readonly parent:string;readonly child:string;readonly mate:KcadAssemblyMateData;readonly partIsA:boolean;
  readonly parentConn:KcadConnectorFrame;readonly childConn:KcadConnectorFrame;
 }
 const seeds:KcadAssemblyPartData[]=[],treeEdges:SolvedEdge[]=[],loopEdges:SolvedEdge[]=[];
 const visited=new Set<string>(),seenMate=new Set<KcadAssemblyMateData>();
 for(const seed of parts){
  if(visited.has(seed.name))continue;
  seeds.push(seed);
  visited.add(seed.name);
  const queue=[seed.name];
  for(let q=0;q<queue.length;q++){
   const cur=queue[q],parentPart=byName.get(cur)!;
   for(const edge of adj.get(cur)??[]){
    if(seenMate.has(edge.mate))continue;
    seenMate.add(edge.mate);
    const parentConnName=edge.partIsA?edge.mate.connA:edge.mate.connB;
    const childConnName=edge.partIsA?edge.mate.connB:edge.mate.connA;
    const childPart=byName.get(edge.neighbor)!;
    const rec:SolvedEdge={
     parent:cur,child:edge.neighbor,mate:edge.mate,partIsA:edge.partIsA,
     parentConn:parentPart.connectors.get(parentConnName)!,
     childConn:childPart.connectors.get(childConnName)!,
    };
    if(visited.has(edge.neighbor)){loopEdges.push(rec);continue;}
    visited.add(edge.neighbor);
    treeEdges.push(rec);
    queue.push(edge.neighbor);
   }
  }
 }
 const evalTree=(poseOverrides:ReadonlyMap<KcadAssemblyMateData,number>):Map<string,Se3>=>{
  const tf=new Map<string,Se3>();
  for(const s of seeds)tf.set(s.name,se3Trans(s.at));
  for(const e of treeEdges){
   const parentT=tf.get(e.parent)!;
   const pose=poseOverrides.has(e.mate)?poseOverrides.get(e.mate):e.mate.pose;
   const jt=jointTransform(e.mate.kind,pose,e.parentConn.axis,!e.partIsA);
   const childT=se3Mul(se3Mul(se3Mul(parentT,se3Trans(e.parentConn.origin)),jt),se3Trans([-e.childConn.origin[0],-e.childConn.origin[1],-e.childConn.origin[2]]));
   tf.set(e.child,childT);
  }
  return tf;
 };
 const loopResidual=(tf:Map<string,Se3>):{vec:number[];maxGap:number;worst?:SolvedEdge}=>{
  const vec:number[]=[];let maxGap=0;let worst:SolvedEdge|undefined;
  for(const e of loopEdges){
   const pA=se3ApplyPoint(tf.get(e.parent)!,e.parentConn.origin);
   const pB=se3ApplyPoint(tf.get(e.child)!,e.childConn.origin);
   let dx=pB[0]-pA[0],dy=pB[1]-pA[1],dz=pB[2]-pA[2];
   if(e.mate.kind==='prismatic'||e.mate.kind==='pin_slot'){
    const ax=se3ApplyDir(tf.get(e.parent)!,e.parentConn.axis);
    const along=dx*ax[0]+dy*ax[1]+dz*ax[2];
    let excess=0;
    if(e.mate.limitsMm){
     if(along<e.mate.limitsMm[0])excess=along-e.mate.limitsMm[0];
     else if(along>e.mate.limitsMm[1])excess=along-e.mate.limitsMm[1];
    }
    const free=along-excess;
    dx-=free*ax[0];dy-=free*ax[1];dz-=free*ax[2];
   }
   const gap=Math.hypot(dx,dy,dz);
   if(gap>maxGap){maxGap=gap;worst=e;}
   vec.push(dx,dy,dz);
  }
  return {vec,maxGap,worst};
 };
 const overrides=new Map<KcadAssemblyMateData,number>();
 let transforms=evalTree(overrides);
 if(loopEdges.length){
  let state=loopResidual(transforms);
  if(state.maxGap>1e-4){
   const passive=treeEdges.filter(e=>e.mate.pose===undefined&&(e.mate.kind==='revolute'||e.mate.kind==='cylindrical'||e.mate.kind==='pin_slot'||e.mate.kind==='prismatic'));
   const clamp=(e:SolvedEdge,v:number)=>{
    if(e.mate.kind==='prismatic'&&e.mate.limitsMm)return Math.max(e.mate.limitsMm[0],Math.min(e.mate.limitsMm[1],v));
    if(e.mate.kind!=='prismatic'&&e.mate.limitsDeg)return Math.max(e.mate.limitsDeg[0],Math.min(e.mate.limitsDeg[1],v));
    return v;
   };
   const trySolve=(initVal:number):{vals:number[];maxGap:number}|undefined=>{
    if(!passive.length)return undefined;
    const k=passive.length,vals=passive.map(e=>clamp(e,initVal));
    const apply=(v:number[])=>{const m=new Map<KcadAssemblyMateData,number>();for(let i=0;i<k;i++)m.set(passive[i].mate,v[i]);return loopResidual(evalTree(m));};
    let cur=apply(vals),cost=cur.vec.reduce((s,x)=>s+x*x,0),lambda=1e-2;
    for(let iter=0;iter<80&&cur.maxGap>1e-6;iter++){
     const m=cur.vec.length,eps=1e-4;
     const J:number[][]=Array.from({length:m},()=>new Array(k).fill(0));
     for(let j=0;j<k;j++){
      const next=vals.slice();next[j]+=eps;
      const r2=apply(next).vec;
      for(let i=0;i<m;i++)J[i][j]=(r2[i]-cur.vec[i])/eps;
     }
     const JTJ:number[][]=Array.from({length:k},(_,r)=>Array.from({length:k},(__,c)=>{let s=0;for(let i=0;i<m;i++)s+=J[i][r]*J[i][c];return r===c?s+lambda:s;}));
     const JTr=Array.from({length:k},(_,r)=>{let s=0;for(let i=0;i<m;i++)s-=J[i][r]*cur.vec[i];return s;});
     const step=solveLinear(JTJ,JTr);
     if(!step){lambda*=10;continue;}
     const cand=vals.map((v,j)=>clamp(passive[j],v+Math.max(-30,Math.min(30,step[j]))));
     const next=apply(cand),nextCost=next.vec.reduce((s,x)=>s+x*x,0);
     if(nextCost<cost){
      for(let j=0;j<k;j++)vals[j]=cand[j];
      cur=next;cost=nextCost;lambda=Math.max(1e-6,lambda*0.3);
     }else{
      lambda=Math.min(1e6,lambda*5);
     }
    }
    return {vals,maxGap:cur.maxGap};
   };
   let best:{vals:number[];maxGap:number}|undefined;
   for(const seedVal of [0,15,-15]){
    const res=trySolve(seedVal);
    if(res&&(!best||res.maxGap<best.maxGap))best=res;
    if(best&&best.maxGap<=1e-5)break;
   }
   if(best&&best.maxGap<=1e-3){
    passive.forEach((e,i)=>overrides.set(e.mate,best!.vals[i]));
    transforms=evalTree(overrides);
    state=loopResidual(transforms);
   }
   if(state.maxGap>1e-3)failLoop(state.worst!.mate.name);
  }
 }
 // Propagate any `opts.connect` child whose parent was moved by a mate.
 for(const p of parts){
  if(!p.connectParent||adj.get(p.name)?.length)continue;
  const parent=byName.get(p.connectParent),parentT=parent?transforms.get(parent.name):undefined;
  if(parent&&parentT){
   const delta:Vec3=[p.at[0]-parent.at[0],p.at[1]-parent.at[1],p.at[2]-parent.at[2]];
   transforms.set(p.name,se3Mul(parentT,se3Trans(delta)));
  }
 }
 // Map mates and connections to CrispCAD joints in world coordinates.
 const joints:KernelCADJoint[]=[],seenPair=new Set<string>();
 const pairKey=(a:string,b:string,name:string)=>`${a<b?`${a}|${b}`:`${b}|${a}`}|${name}`;
 for(const m of mates){
  const partA=byName.get(m.partA),connA=partA?.connectors.get(m.connA),TA=transforms.get(m.partA);
  if(!partA||!connA||!TA)continue;
  const kind:KernelCADJoint['kind']=m.kind==='revolute'||m.kind==='cylindrical'||m.kind==='pin_slot'?'hinge':m.kind==='prismatic'?'slider':m.kind==='ball'?'pivot':'fixed';
  const limits:[number,number]|undefined=kind==='hinge'&&m.limitsDeg?[m.limitsDeg[0]*Math.PI/180,m.limitsDeg[1]*Math.PI/180]:kind==='slider'&&m.limitsMm?[m.limitsMm[0],m.limitsMm[1]]:undefined;
  joints.push({name:m.name,kind,partA:m.partA,partB:m.partB,anchor:se3ApplyPoint(TA,connA.origin),axis:se3ApplyDir(TA,connA.axis),...(limits?{limits}:{})});
  seenPair.add(pairKey(m.partA,m.partB,m.name));
 }
 for(const c of connections){
  const key=pairKey(c.partA,c.partB,c.name);
  if(seenPair.has(key))continue;
  const TA=transforms.get(c.partA),parent=byName.get(c.partA);
  const anchor=TA&&parent?se3ApplyPoint(TA,[c.anchor[0]-parent.at[0],c.anchor[1]-parent.at[1],c.anchor[2]-parent.at[2]]):c.anchor;
  const axis=TA?se3ApplyDir(TA,c.axis):norm(c.axis);
  joints.push({name:c.name,kind:'fixed',partA:c.partA,partB:c.partB,anchor,axis});
  seenPair.add(key);
 }
 return {transforms,joints};
}
