// SPDX-License-Identifier: BSD-3-Clause
// Pre-solve mechanism diagnostics (PLAN.md P43a): Grübler–Kutzbach topological mobility,
// initial t=0 assembly gap/axis-alignment checks, and linearized constraint Jacobian rank
// analysis to detect redundant or over-constrained joints before physics simulation.
import {localToWorldPoint,rotatePoint} from './simulation.js';
import {t} from './i18n.js';
import type {CadDocument,Vec3} from './document.js';
import type {CadJoint} from './physics.js';
import {activeRoots} from './assembly.js';

export interface JointDiagnostic {
 readonly jointId:string;
 readonly kind:CadJoint['kind'];
 readonly bodyA:string;
 readonly bodyB:string;
 readonly bodyAName:string;
 readonly bodyBName:string;
 readonly constraintCount:number;
 /** Number of linearly dependent (redundant) scalar constraints introduced by this joint. */
 readonly redundantCount:number;
 /** Distance between anchorA and anchorB in world mm (for sliders: perpendicular distance to axis + limit excess). */
 readonly anchorGapMm:number;
 /** Angle between axisA and axisB in world degrees (0 for pivot/fixed). */
 readonly axisMisalignmentDeg:number;
 /** True when anchorGapMm > 0.05 mm or axisMisalignmentDeg > 0.5 deg. */
 readonly misaligned:boolean;
}

export interface MechanismDiagnosticsReport {
 readonly bodyCount:number;
 readonly groundedCount:number;
 readonly movingBodyCount:number;
 readonly implicitGround:boolean;
 readonly componentCount:number;
 readonly jointCount:number;
 readonly totalConstraints:number;
 /** Grübler–Kutzbach 3D mobility: 6 * movingBodies - totalConstraints. */
 readonly topologicalDof:number;
 /** Numerical rank of the linearized constraint Jacobian Φ_q. */
 readonly jacobianRank:number;
 /** Instantaneous mobility: 6 * movingBodies - jacobianRank. */
 readonly instantaneousDof:number;
 /** totalConstraints - jacobianRank. */
 readonly redundantConstraints:number;
 /** True when movingBodyCount > 0 and instantaneousDof === 0. */
 readonly locked:boolean;
 readonly misalignedJointCount:number;
 readonly joints:readonly JointDiagnostic[];
}

const JOINT_CONSTRAINTS:Record<CadJoint['kind'],number>={
 fixed:6,
 hinge:5,
 slider:5,
 pivot:3,
};

const ANCHOR_GAP_TOL_MM=0.05;
const AXIS_MISALIGN_TOL_DEG=0.5;

const norm3=(v:readonly number[]):Vec3=>{
 const l=Math.hypot(v[0],v[1],v[2]);
 return l>1e-12?[v[0]/l,v[1]/l,v[2]/l]:[0,0,1];
};

const cross3=(a:readonly number[],b:readonly number[]):Vec3=>[
 a[1]*b[2]-a[2]*b[1],
 a[2]*b[0]-a[0]*b[2],
 a[0]*b[1]-a[1]*b[0],
];

const dot3=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

/** Two unit vectors orthogonal to unit vector `u`. */
function orthoBasis(u:Vec3):[Vec3,Vec3]{
 const ref:Vec3=Math.abs(u[0])<0.9?[1,0,0]:[0,1,0];
 const n1=norm3(cross3(u,ref));
 const n2=norm3(cross3(u,n1));
 return [n1,n2];
}

/**
 * Computes pre-solve mechanism diagnostics over the active joints of `doc`:
 * connected components, Grübler–Kutzbach topological DOF, initial t=0 anchor/axis
 * misalignment, and linearized constraint Jacobian rank (redundant/over-constrained joints).
 */
export function diagnoseMechanism(doc:CadDocument):MechanismDiagnosticsReport{
 const roots=new Set(activeRoots(doc));
 const activeJoints=(doc.joints??[]).filter(j=>roots.has(j.bodyA)&&roots.has(j.bodyB)&&doc.nodes[j.bodyA]&&doc.nodes[j.bodyB]);
 if(!activeJoints.length){
  return {
   bodyCount:0,groundedCount:0,movingBodyCount:0,implicitGround:false,
   componentCount:0,jointCount:0,totalConstraints:0,topologicalDof:0,
   jacobianRank:0,instantaneousDof:0,redundantConstraints:0,locked:false,
   misalignedJointCount:0,joints:[],
  };
 }

 // Collect participating bodies and connected components.
 const bodyIds:string[]=[];
 const bodySet=new Set<string>();
 const adj=new Map<string,string[]>();
 const addBody=(id:string)=>{if(!bodySet.has(id)){bodySet.add(id);bodyIds.push(id);adj.set(id,[]);}};
 for(const j of activeJoints){
  addBody(j.bodyA);addBody(j.bodyB);
  adj.get(j.bodyA)!.push(j.bodyB);
  adj.get(j.bodyB)!.push(j.bodyA);
 }

 const visited=new Set<string>();
 const components:string[][]=[];
 for(const id of bodyIds){
  if(visited.has(id))continue;
  const comp:string[]=[],queue=[id];
  visited.add(id);
  for(let q=0;q<queue.length;q++){
   const cur=queue[q];comp.push(cur);
   for(const nxt of adj.get(cur)??[])if(!visited.has(nxt)){visited.add(nxt);queue.push(nxt);}
  }
  components.push(comp);
 }

 // Grounded bodies: any body marked static; if a component has no static body, ground its first body as reference.
 const grounded=new Set<string>();
 let implicitGround=false;
 for(const comp of components){
  const statics=comp.filter(id=>doc.nodes[id]?.physics?.motion==='static');
  if(statics.length){for(const id of statics)grounded.add(id);}
  else{grounded.add(comp[0]);implicitGround=true;}
 }

 const movingIds=bodyIds.filter(id=>!grounded.has(id));
 const colOf=new Map<string,number>();
 movingIds.forEach((id,i)=>colOf.set(id,i*6));
 const numCols=movingIds.length*6;

 // Compute world anchor/axis for each joint and center/scale anchors for a well-conditioned Jacobian.
 const worldJoints=activeJoints.map(j=>{
  const nodeA=doc.nodes[j.bodyA],nodeB=doc.nodes[j.bodyB];
  const pA=localToWorldPoint(j.anchorA,nodeA.transform);
  const pB=localToWorldPoint(j.anchorB,nodeB.transform);
  const aA=norm3(rotatePoint(j.axisA,nodeA.transform.rotation));
  const aB=norm3(rotatePoint(j.axisB,nodeB.transform.rotation));
  const diff:Vec3=[pB[0]-pA[0],pB[1]-pA[1],pB[2]-pA[2]];
  let anchorGapMm:number;
  if(j.kind==='slider'){
   const along=dot3(diff,aA);
   let excess=0;
   if(j.limits){
    if(along<j.limits[0])excess=along-j.limits[0];
    else if(along>j.limits[1])excess=along-j.limits[1];
   }
   const perp:Vec3=[diff[0]-along*aA[0],diff[1]-along*aA[1],diff[2]-along*aA[2]];
   anchorGapMm=Math.hypot(perp[0],perp[1],perp[2],excess);
  }else{
   anchorGapMm=Math.hypot(diff[0],diff[1],diff[2]);
  }
  const axisMisalignmentDeg=j.kind==='hinge'||j.kind==='slider'
   ?Math.acos(Math.min(1,Math.abs(dot3(aA,aB))))*(180/Math.PI)
   :0;
  return {joint:j,pA,pB,aA,aB,anchorGapMm,axisMisalignmentDeg};
 });

 const centroid:Vec3=[0,0,0];
 for(const w of worldJoints){centroid[0]+=w.pA[0];centroid[1]+=w.pA[1];centroid[2]+=w.pA[2];}
 centroid[0]/=worldJoints.length;centroid[1]/=worldJoints.length;centroid[2]/=worldJoints.length;
 let scale=1;
 for(const w of worldJoints){
  const d=Math.hypot(w.pA[0]-centroid[0],w.pA[1]-centroid[1],w.pA[2]-centroid[2]);
  if(d>scale)scale=d;
 }

 // Incremental modified Gram-Schmidt with re-orthogonalization to compute exact Jacobian rank
 // and attribute each redundant scalar constraint to the joint that introduces it.
 const basis:Float64Array[]=[];
 const addConstraintRow=(row:Float64Array):boolean=>{
  let n0=0;for(let i=0;i<row.length;i++)n0+=row[i]*row[i];
  n0=Math.sqrt(n0);
  if(n0<1e-12)return false; // zero row (e.g. joint between two grounded bodies) -> redundant
  for(let i=0;i<row.length;i++)row[i]/=n0;
  // Two passes of Gram-Schmidt for full double-precision orthogonality.
  for(let pass=0;pass<2;pass++){
   for(const b of basis){
    let proj=0;for(let i=0;i<row.length;i++)proj+=row[i]*b[i];
    if(Math.abs(proj)>0)for(let i=0;i<row.length;i++)row[i]-=proj*b[i];
   }
  }
  let n1=0;for(let i=0;i<row.length;i++)n1+=row[i]*row[i];
  n1=Math.sqrt(n1);
  if(n1<1e-6)return false;
  for(let i=0;i<row.length;i++)row[i]/=n1;
  basis.push(row);
  return true;
 };

 const makeRow=()=>new Float64Array(numCols);
 const setPointConstraint=(row:Float64Array,bodyA:string,bodyB:string,pScaled:Vec3,dir:Vec3)=>{
  // dir · (v_B + ω_B × p - v_A - ω_A × p) = dir · (v_B - v_A) + (p × dir) · (ω_B - ω_A)
  const pxDir=cross3(pScaled,dir);
  const cA=colOf.get(bodyA),cB=colOf.get(bodyB);
  if(cA!==undefined){
   row[cA]-=dir[0];row[cA+1]-=dir[1];row[cA+2]-=dir[2];
   row[cA+3]-=pxDir[0];row[cA+4]-=pxDir[1];row[cA+5]-=pxDir[2];
  }
  if(cB!==undefined){
   row[cB]+=dir[0];row[cB+1]+=dir[1];row[cB+2]+=dir[2];
   row[cB+3]+=pxDir[0];row[cB+4]+=pxDir[1];row[cB+5]+=pxDir[2];
  }
 };
 const setRotConstraint=(row:Float64Array,bodyA:string,bodyB:string,dir:Vec3)=>{
  const cA=colOf.get(bodyA),cB=colOf.get(bodyB);
  if(cA!==undefined){row[cA+3]-=dir[0];row[cA+4]-=dir[1];row[cA+5]-=dir[2];}
  if(cB!==undefined){row[cB+3]+=dir[0];row[cB+4]+=dir[1];row[cB+5]+=dir[2];}
 };

 const jointDiagnostics:JointDiagnostic[]=[];
 let totalConstraints=0;
 let misalignedJointCount=0;

 for(const w of worldJoints){
  const j=w.joint;
  const pScaled:Vec3=[(w.pA[0]-centroid[0])/scale,(w.pA[1]-centroid[1])/scale,(w.pA[2]-centroid[2])/scale];
  const rows:Float64Array[]=[];
  if(j.kind==='fixed'){
   for(const axis of [[1,0,0],[0,1,0],[0,0,1]] as Vec3[]){const r=makeRow();setPointConstraint(r,j.bodyA,j.bodyB,pScaled,axis);rows.push(r);}
   for(const axis of [[1,0,0],[0,1,0],[0,0,1]] as Vec3[]){const r=makeRow();setRotConstraint(r,j.bodyA,j.bodyB,axis);rows.push(r);}
  }else if(j.kind==='pivot'){
   for(const axis of [[1,0,0],[0,1,0],[0,0,1]] as Vec3[]){const r=makeRow();setPointConstraint(r,j.bodyA,j.bodyB,pScaled,axis);rows.push(r);}
  }else if(j.kind==='hinge'){
   const [n1,n2]=orthoBasis(w.aA);
   for(const axis of [[1,0,0],[0,1,0],[0,0,1]] as Vec3[]){const r=makeRow();setPointConstraint(r,j.bodyA,j.bodyB,pScaled,axis);rows.push(r);}
   for(const axis of [n1,n2]){const r=makeRow();setRotConstraint(r,j.bodyA,j.bodyB,axis);rows.push(r);}
  }else if(j.kind==='slider'){
   const [n1,n2]=orthoBasis(w.aA);
   for(const axis of [n1,n2]){const r=makeRow();setPointConstraint(r,j.bodyA,j.bodyB,pScaled,axis);rows.push(r);}
   for(const axis of [[1,0,0],[0,1,0],[0,0,1]] as Vec3[]){const r=makeRow();setRotConstraint(r,j.bodyA,j.bodyB,axis);rows.push(r);}
  }
  let redundantCount=0;
  for(const r of rows)if(!addConstraintRow(r))redundantCount++;
  const constraintCount=JOINT_CONSTRAINTS[j.kind];
  totalConstraints+=constraintCount;
  const misaligned=w.anchorGapMm>ANCHOR_GAP_TOL_MM||w.axisMisalignmentDeg>AXIS_MISALIGN_TOL_DEG;
  if(misaligned)misalignedJointCount++;
  jointDiagnostics.push({
   jointId:j.id,
   kind:j.kind,
   bodyA:j.bodyA,
   bodyB:j.bodyB,
   bodyAName:doc.nodes[j.bodyA].name,
   bodyBName:doc.nodes[j.bodyB].name,
   constraintCount,
   redundantCount,
   anchorGapMm:w.anchorGapMm,
   axisMisalignmentDeg:w.axisMisalignmentDeg,
   misaligned,
  });
 }

 const jacobianRank=basis.length;
 const topologicalDof=numCols-totalConstraints;
 const instantaneousDof=numCols-jacobianRank;
 const redundantConstraints=totalConstraints-jacobianRank;
 return {
  bodyCount:bodyIds.length,
  groundedCount:grounded.size,
  movingBodyCount:movingIds.length,
  implicitGround,
  componentCount:components.length,
  jointCount:activeJoints.length,
  totalConstraints,
  topologicalDof,
  jacobianRank,
  instantaneousDof,
  redundantConstraints,
  locked:movingIds.length>0&&instantaneousDof===0,
  misalignedJointCount,
  joints:jointDiagnostics,
 };
}

export function formatMechanismDiagnostics(r:MechanismDiagnosticsReport):string{
 if(!r.jointCount)return t('No active joints to diagnose.');
 const lines:string[]=[
  t`Mechanism diagnostics: ${r.bodyCount} bodies (${r.movingBodyCount} moving, ${r.groundedCount} grounded), ${r.jointCount} joints, ${r.instantaneousDof} DOF (Grübler–Kutzbach ${r.topologicalDof}, rank ${r.jacobianRank}/${r.totalConstraints}).`,
 ];
 if(r.implicitGround)lines.push(t('No body is marked static; the first body per component is treated as ground.'));
 if(r.locked)lines.push(t('Warning: mechanism is locked (0 instantaneous DOF).'));
 if(r.redundantConstraints>0){
  const names=r.joints.filter(j=>j.redundantCount>0).map(j=>`${j.bodyAName}–${j.bodyBName} (${j.redundantCount})`).join(', ');
  lines.push(t`Redundant constraints: ${r.redundantConstraints} (at ${names}).`);
 }
 for(const j of r.joints){
  if(!j.misaligned)continue;
  lines.push(t`Misaligned ${j.kind} joint ${j.bodyAName}–${j.bodyBName}: anchor gap ${j.anchorGapMm.toFixed(2)} mm, axis off ${j.axisMisalignmentDeg.toFixed(1)}°.`);
 }
 if(!r.locked&&r.redundantConstraints===0&&r.misalignedJointCount===0){
  lines.push(t('All joints are aligned and independent.'));
 }
 return lines.join('\n');
}
