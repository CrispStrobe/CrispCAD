// SPDX-License-Identifier: BSD-3-Clause
import {
  applyMotion, defaultPartPhysics, jointWorldFrame, localToWorldPoint,
  diagnoseMechanism, simulationSettings,
} from '@brickwright/cad-core';
import {inspectBodies} from '@brickwright/cad-geometry';
import {offset,unit} from './mechanical-sweep.mjs';

const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const xyz=[[1,0,0],[0,1,0],[0,0,1]];
export function frame(axis) {
  const x=unit(cross(Math.abs(axis[2])>.9?xyz[1]:xyz[2],axis));
  return [x,cross(axis,x)];
}

// World-space rigid-body velocity at a joint is v + omega x (anchor - CoM).
// Each scalar constraint removes at most one independent instantaneous motion.
// Keep a small row-echelon basis. Rank includes closed loops and gear ratios.
export function constraints(doc,bodies,joints,masses,contacts,baseZ,issue) {
  const ids=bodies.map(b=>b.id),ground=new Set(doc.assembly?.grounded??[]);
  if (simulationSettings(doc).fixBase!==false) ground.add(ids[0]);
  for (const id of ids) if (doc.nodes[id].physics?.motion==='static') ground.add(id);
  const links=new Map(ids.map(id=>[id,new Set()]));
  const link=(a,b)=>{links.get(a).add(b);links.get(b).add(a);};
  const indices=new Map(ids.filter(id=>!ground.has(id)).map((id,i)=>[id,i*6]));
  const count=indices.size*6,basis=new Map(),drives=[],frames=[];
  function insert(row) {
    for (let i=0;i<count;i++) {
      const q=row[i];
      if (Math.abs(q)<1e-8) continue;
      const pivot=basis.get(i);
      if (!pivot) {
        for (let k=i;k<count;k++) row[k]/=q;
        basis.set(i,row);
        return;
      }
      for (let k=i;k<count;k++) row[k]-=q*pivot[k];
    }
  }
  function equation(joint,axis,angular) {
    const row=new Float64Array(count);
    for (const side of ['A','B']) {
      const id=joint['body'+side],at=indices.get(id);
      if (at===undefined) continue;
      const anchor=localToWorldPoint(joint['anchor'+side],doc.nodes[id].transform);
      const moment=angular?axis:cross(sub(anchor,masses.get(id).centerMm),axis);
      const sign=side==='A'?-1:1;
      for (let i=0;i<3;i++) {
        if (!angular) row[at+i]=sign*axis[i];
        row[at+3+i]=sign*moment[i];
      }
    }
    return row;
  }
  // Use the editor's frame tolerances and redundant-constraint diagnostics.
  // The mobility calculation above also includes unattached bodies, motor
  // ports, gear meshes and explicit grounding in this assembly.
  const diagnostics=diagnoseMechanism({...doc,joints});
  const byId=new Map(joints.map(j=>[j.id,j]));
  for (const joint of joints) {
    const {id,kind,bodyA,bodyB}=joint;
    link(bodyA,bodyB);
    const {anchor,axis}=jointWorldFrame(doc,joint);
    const {anchorGapMm:offsetMm,axisMisalignmentDeg:angleDeg,redundantCount}=diagnostics.joints[frames.length];
    const limits=joint.limits?.map(v=>kind==='hinge'?v*180/Math.PI:v);
    const record={joint:id,kind,anchorMm:anchor,axis,offsetMm,angleDeg,limits};
    frames.push(record);
    if (offsetMm>.05) issue('JOINT_OFFSET',record);
    if (angleDeg>.5) issue('JOINT_AXIS',record);
    if (redundantCount) issue('REDUNDANT_CONSTRAINTS',{joint:id,count:redundantCount},'warning');
    if (limits&&(limits[0]>0||limits[1]<0)) issue('REST_OUTSIDE_LIMITS',record);
    if (kind==='slider'&&!limits) issue('NO_LINEAR_STOPS',record,'warning');
    if (limits&&joint.drive?.mode==='position') {
      const p=joint.drive.profile;
      const values=p.kind==='constant'?[p.value]:p.kind==='ramp'?[p.start,p.end]:[(p.offset??0)-p.amplitude,(p.offset??0)+p.amplitude];
      if (values.some(v=>v<joint.limits[0]||v>joint.limits[1])) issue('DRIVE_EXCEEDS_STOPS',record);
    }
    const normal=frame(axis),locked=limits&&limits[0]===limits[1];
    for (const v of kind==='slider'&&!locked?normal:xyz) insert(equation(joint,v,false));
    if (kind!=='pivot') for (const v of kind==='hinge'&&!locked?normal:xyz) insert(equation(joint,v,true));
    if (joint.gearMesh) {
      const other=byId.get(joint.gearMesh.joint);
      if (!other) issue('MISSING_GEAR',{joint:id});
      else {
        const a=equation(joint,axis,true),b=equation(other,jointWorldFrame(doc,other).axis,true);
        insert(b.map((v,i)=>v-a[i]*joint.gearMesh.ratio));
      }
    }
    if (joint.drive||joint.control) drives.push(equation(joint,axis,kind==='hinge'));
  }
  const free=count-basis.size;
  for (const row of drives) insert(row);
  const undriven=count-basis.size;
  // Contacts can support weight, but are unilateral and cannot replace a joint.
  const reached=seeds=>{
    const seen=new Set(seeds);
    for (const id of seen) for (const next of links.get(id)??[]) seen.add(next);
    return seen;
  };
  const attached=reached(ground);
  const loose=ids.filter(id=>!attached.has(id)&&!links.get(id).size);
  if (loose.length) issue('UNATTACHED',{bodies:loose},'warning');
  if (doc.assembly?.mates?.length) issue('MATES_OUTSIDE_JOINT_RANK',{},'warning');
  const floating=ids.filter(id=>!attached.has(id));
  if (undriven) issue('UNDRIVEN_DOF',{count:undriven},'warning');
  for (const pair of contacts) link(pair.a,pair.b);
  const supported=reached([...ground,...bodies.filter(b=>b.bounds.min[2]<=baseZ+.001).map(b=>b.id)]);
  const unsupported=ids.filter(id=>!supported.has(id));
  if (unsupported.length) issue('UNSUPPORTED',{bodies:unsupported},'warning');
  return {frames,grounded:ids.filter(id=>ground.has(id)),degreesOfFreedom:free,
    undrivenDegreesOfFreedom:undriven,unanchored:floating,unsupported};
}

export function massTable(doc,bodies,issue) {
  const masses=new Map();
  for (const body of inspectBodies(bodies)) {
    const node=doc.nodes[body.id],physics=node.physics??defaultPartPhysics(),override=physics.massOverride;
    const massKg=override?.massKg??body.volumeMm3*physics.densityKgM3*1e-9;
    const centerMm=override?.centerOfMassMm?localToWorldPoint(override.centerOfMassMm,node.transform):body.centroidMm;
    if (!body.topology.watertight||!(massKg>0)) issue('INVALID_MASS_SOLID',{body:body.id});
    masses.set(body.id,{body:body.id,massKg,centerMm});
  }
  return masses;
}

const area=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function supportPolygon(points) {
  const side=list=>{
    const out=[];
    for (const point of list) {
      while (out.length>1&&area(out.at(-2),out.at(-1),point)<=0) out.pop();
      out.push(point);
    }
    return out.slice(0,-1);
  };
  points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  return points.length<=1?points:[...side(points),...side(points.reverse())];
}

// The signed margin is positive inside the convex hull of ground contacts.
// All points and density overrides are evaluated once and moved rigidly.
export function balanceFor(doc,masses,checks) {
  const weights=[...masses.values(),...(checks.loads??[]).map(l=>({...l,centerMm:l.point}))];
  const massKg=weights.reduce((s,b)=>s+b.massKg,0);
  const gravity=simulationSettings(doc).gravity;
  return (bodies,pose=new Map(),includePolygon=false)=>{
    const centerMm=[0,0,0];
    for (const item of weights) {
      const motion=pose.get(item.body);
      const p=motion?applyMotion(motion,item.centerMm):item.centerMm;
      for (let i=0;i<3;i++) centerMm[i]+=item.massKg*p[i]/massKg;
    }
    const supports=checks.supports?bodies.filter(b=>checks.supports.includes(b.id)):bodies;
    const floorMm=checks.floor??Math.min(...supports.map(b=>b.bounds.min[2]));
    const floorPenetrationMm=checks.floor===undefined?0:Math.max(0,floorMm-Math.min(...bodies.map(b=>b.bounds.min[2])));
    const points=[];
    for (const b of supports) {
      if (b.bounds.min[2]>floorMm+.001) continue;
      for (let k=0;k<b.positions.length;k+=3) if (Math.abs(b.positions[k+2]-floorMm)<=.001) {
        points.push([b.positions[k],b.positions[k+1]]);
      }
    }
    const polygon=supportPolygon(points);
    const projectedMm=gravity[2]<0?offset(centerMm,gravity,(floorMm-centerMm[2])/gravity[2]):null;
    let marginMm=null;
    if (projectedMm&&polygon.length>=3) {
      marginMm=Infinity;
      for (let i=0;i<polygon.length;i++) {
        const a=polygon[i],b=polygon[(i+1)%polygon.length];
        marginMm=Math.min(marginMm,area(a,b,projectedMm)/Math.hypot(b[0]-a[0],b[1]-a[1]));
      }
    }
    return {massKg,centerMm,floorMm,floorPenetrationMm,projectedMm,marginMm,...(includePolygon?{polygonMm:polygon}:{})};
  };
}
