// SPDX-License-Identifier: BSD-3-Clause
// Small, deterministic kinematic sweeps. Coordinates stay in the document's
// world frame. Motion is relative to the authored pose, as in checkMechanism.
import {
  composeRigid, jointWorldFrame, mechanismPose, pairKey,
  planMechanism, rigidOf, sweepValues, transformOf,
} from '@brickwright/cad-core';

export function poseAt(doc,jointId,value) {
  if (!Number.isFinite(value)) throw new RangeError('INVALID_JOINT_POSITION');
  const plan=planMechanism(doc,jointId,[value,value]);
  if (limitViolations(plan).length) throw new RangeError('JOINT_LIMIT_EXCEEDED');
  const next=structuredClone(doc);
  for (const [id,m] of mechanismPose(doc,plan,value)) {
    const node=next.nodes[id];
    const delta={rotation:[m[0],m[1],m[2],m[4],m[5],m[6],m[8],m[9],m[10]],translation:[m[3],m[7],m[11]]};
    node.transform=transformOf(composeRigid(delta,rigidOf(node.transform)),node.transform.scale);
  }
  return next;
}

export function limitViolations(plan) {
  const violations=[];
  for (const {joint,ratio} of [{joint:plan.joint,ratio:1},...plan.coupled]) {
    const scale=joint.kind==='hinge'?180/Math.PI:1;
    if (!joint.limits) continue;
    const limits=joint.limits.map(v=>v*scale);
    const range=plan.range.map(v=>v*ratio).sort((a,b)=>a-b);
    if (range[0]<limits[0]-1e-7 || range[1]>limits[1]+1e-7) violations.push({joint:joint.id,range,limits});
  }
  return violations;
}

export const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const unit=a=>a.map(v=>v/Math.hypot(...a));
export const offset=(p,d,length)=>p.map((v,k)=>v+d[k]*length);

// Rates bound the motion of *every* vertex in mm per unit of joint travel.
// On a rotating carrier, use the distance to the inner pivot plus the distance
// between pivots. These radii remain upper bounds as the inner joints turn.
export function ratesFor(doc,plan,bodies) {
  const links=[...plan.coupled,{joint:plan.joint,ratio:1,moving:plan.moving}]
    .sort((a,b)=>a.moving.length-b.moving.length)
    .map(link=>({...link,anchor:jointWorldFrame(doc,link.joint).anchor}));
  return bodies.map(body=>{
    let radius=0,previous,rate=0;
    const chain=[];
    for (const {moving,joint,ratio,anchor} of links) {
      if (!moving.includes(body.id)) continue;
      chain.push(joint.id);
      if (joint.kind==='slider') {rate=1;continue;}
      if (previous) radius+=distance(previous,anchor);
      else {
        const {min,max}=body.bounds;
        radius=Math.hypot(...anchor.map((v,i)=>Math.max(Math.abs(min[i]-v),Math.abs(max[i]-v))));
      }
      previous=anchor;
      rate+=radius*Math.abs(ratio)*Math.PI/180;
    }
    return {rate,chain:chain.join('|')};
  });
}

export function moved(body,m) {
  if (!m) return body;
  const p=body.positions,out=new Float32Array(p.length),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for (let i=0;i<p.length;i+=3) {
    for (let k=0;k<3;k++) {
      const j=4*k;
      out[i+k]=m[j]*p[i]+m[j+1]*p[i+1]+m[j+2]*p[i+2]+m[j+3];
      min[k]=Math.min(min[k],out[i+k]);
      max[k]=Math.max(max[k],out[i+k]);
    }
  }
  return {...body,positions:out,bounds:{min,max}};
}

function gapLowerBound(a,b) {
  return Math.hypot(...a.min.map((v,i)=>Math.max(0,v-b.max[i],b.min[i]-a.max[i])));
}

// Along a segment the gap cannot shrink faster than the sum of the two
// speeds. If the cones from the endpoints don't prove separation, subdivide.
// Keep only two whole-assembly poses. Midpoint probes move one pair at a time.
export function scanTravel(kernel,bodies,rates,motion,range,settings,balance) {
  const {steps,clearance,tolerance,budget,ignored}=settings;
  const samples=sweepValues(range,steps);
  const pairs=[],collisions=[],near=[],unresolved=[];
  let probes=0,exhausted=false;
  for (let a=0;a<bodies.length;a++) for (let b=a+1;b<bodies.length;b++) {
    if (rates[a].chain===rates[b].chain||ignored.has(pairKey(bodies[a].id,bodies[b].id))) continue;
    const speed=rates[a].rate+rates[b].rate;
    const reach=clearance+speed*Math.max(...range.map(Math.abs))+1e-5;
    if (gapLowerBound(bodies[a].bounds,bodies[b].bounds)>reach) continue;
    pairs.push({a,b,speed});
  }
  const measure=(pair,a,b,value,radius)=>{
    const lower=gapLowerBound(a.bounds,b.bounds);
    if (lower>=radius) return {distance:lower,value};
    const result=kernel.interference([a,b],{minVolumeMm3:settings.minVolume,clearanceMm:radius});
    const hit=result.interfering[0],gap=result.closerThanClearance[0]?.gapMm??radius;
    const kind=hit?'overlap':gap<clearance?'near':undefined;
    if (kind) {
      if (!pair[kind]) pair[kind]={a:a.id,b:b.id,firstAt:value,lastAt:value};
      const issue=pair[kind];
      issue.firstAt=Math.min(issue.firstAt,value);
      issue.lastAt=Math.max(issue.lastAt,value);
      if (hit && hit.volumeMm3>(issue.maxVolumeMm3??0)) {
        issue.at=value;issue.maxVolumeMm3=hit.volumeMm3;issue.boundsMm=hit.boundsMm;
      } else if (!hit && gap<(issue.gapMm??Infinity)) {
        issue.at=value;issue.gapMm=gap;
      }
    }
    return {distance:hit?0:gap,value,kind};
  };
  const refine=(pair,left,right,depth)=>{
    if (left.kind==='overlap'&&right.kind==='overlap') return;
    const travel=pair.speed*(right.value-left.value);
    if (left.distance+right.distance>travel+2*clearance+1e-6) return;
    if (travel<=tolerance||probes>=budget||depth>=24) {
      if (probes>=budget&&travel>tolerance) exhausted=true;
      if (!left.kind&&!right.kind) {
        const residual=pair.residual??={a:bodies[pair.a].id,b:bodies[pair.b].id,intervals:0,maxTravelMm:0};
        residual.intervals++;
        if (travel>=residual.maxTravelMm) {
          residual.maxTravelMm=travel;
          residual.range=[left.value,right.value];
        }
      }
      return;
    }
    const value=(left.value+right.value)/2,pose=motion(value);
    const at=i=>moved(bodies[i],pose.get(bodies[i].id));
    probes++;
    const mid=measure(pair,at(pair.a),at(pair.b),value,clearance+travel/2+1e-5);
    refine(pair,left,mid,depth+1);
    refine(pair,mid,right,depth+1);
  };
  const stability=[];
  const interval=(range[1]-range[0])/steps;
  for (const value of samples) {
    const pose=motion(value),placed=bodies.map(b=>moved(b,pose.get(b.id)));
    if (balance) stability.push({at:value,...balance(placed,pose)});
    for (const pair of pairs) {
      const result=measure(pair,placed[pair.a],placed[pair.b],value,clearance+interval*pair.speed+1e-5);
      if (pair.last) refine(pair,pair.last,result,0);
      pair.last=result;
    }
  }
  for (const pair of pairs) {
    if (pair.overlap) collisions.push(pair.overlap);
    if (pair.near) near.push(pair.near);
    if (pair.residual) unresolved.push(pair.residual);
  }
  return {range,samples:samples.length,probes,exhausted,collisions,near,unresolved,...(balance?{stability}:{})};
}

// A limit in the solver does not imply a physical stop. Check that the named
// contact surfaces actually come together without interpenetration there.
export function stopChecks(kernel,doc,byId,specs,minVolume,issue) {
  return specs.map(({joint,at,a,b,maxGap=.05})=>{
    const plan=planMechanism(doc,joint);
    const value=plan.range[at==='min'?0:1];
    const pose=mechanismPose(doc,plan,value);
    const pair=[a,b].map(id=>moved(byId.get(id),pose.get(id)));
    const {interfering,closerThanClearance}=kernel.interference(pair,{minVolumeMm3:minVolume,clearanceMm:maxGap+1e-6});
    const result={joint,at,value,unit:plan.unit,a,b,maxGap,gapMm:closerThanClearance[0]?.gapMm??null,
      volumeMm3:interfering[0]?.volumeMm3??0};
    if (result.volumeMm3) issue('STOP_INTERFERENCE',result);
    else if (result.gapMm===null) issue('STOP_MISSING',result);
    return result;
  });
}
