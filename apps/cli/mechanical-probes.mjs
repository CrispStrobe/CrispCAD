// SPDX-License-Identifier: BSD-3-Clause
import {
  createDocument,identityTransform,localToWorldPoint,rotatePoint,rotationForAxis,
  ISO_4762,ISO_7380,ISO_10642,ISO_4026,standardPart,
} from '@brickwright/cad-core';
import {TriangleBvh} from '@brickwright/cad-geometry';
import {frame} from './mechanical-constraints.mjs';
import {dot,offset,scanTravel,unit} from './mechanical-sweep.mjs';

export function requireCheck(valid,field) {
  if (!valid) throw Object.assign(new RangeError('INVALID_MECHANICAL_CHECK'),{code:'INVALID_MECHANICAL_CHECK',details:{field}});
}
export const vector=p=>Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6);
export const positive=n=>Number.isFinite(n)&&n>0&&n<=1e6;
const direction=v=>vector(v)&&Math.hypot(...v)>1e-8;

function projection(body,axis) {
  let lo=Infinity,hi=-Infinity;
  for (let i=0;i<body.positions.length;i+=3) {
    const t=dot(axis,body.positions.subarray(i,i+3));
    lo=Math.min(lo,t);hi=Math.max(hi,t);
  }
  return [lo,hi];
}

// A cylindrical, straight shaft in a closed sleeve. Check the actual surfaces,
// including bore steps and axial gaps, instead of only their bounding boxes.
export function fitProbes(specs,byId,issue) {
  const mesh=id=>{
    const body=byId.get(id);
    return new TriangleBvh({vertices:body.positions,triangles:body.indices});
  };
  return specs.map((spec,index)=>{
    const {shaft,bearing,axis,point,minEngagement=0,clearance=0,maxOffset=.05}=spec;
    requireCheck(byId.has(shaft)&&byId.has(bearing)&&shaft!==bearing&&direction(axis)&&vector(point)
      &&[minEngagement,clearance,maxOffset].every(v=>v===0||positive(v)),'fits['+index+']');
    const z=unit(axis),[x,y]=frame(z);
    const [a,b]=projection(byId.get(shaft),z),[c,d]=projection(byId.get(bearing),z);
    const lo=Math.max(a,c),span=Math.max(0,Math.min(b,d)-lo);
    const hub=mesh(bearing),pin=mesh(shaft);
    const directions=Array.from({length:24},(_,i)=>x.map((v,k)=>v*Math.cos(i*Math.PI/12)+y[k]*Math.sin(i*Math.PI/12)));
    const stations=32;
    let run=0,longest=0,offsetMm=0,minGapMm=Infinity;
    for (let i=0;i<stations&&span>0;i++) {
      const center=offset(point,z,lo+span*(i+.5)/stations-dot(point,z));
      if (hub.pointInside(center)||!pin.pointInside(center)) {run=0;continue;}
      const gaps=directions.map(dir=>(hub.raycast(center,dir)?.t??NaN)-(pin.raycast(center,dir)?.t??NaN));
      if (!gaps.every(Number.isFinite)) {run=0;continue;}
      longest=Math.max(longest,++run);
      minGapMm=Math.min(minGapMm,...gaps);
      // First angular harmonic of the radial gap for nearly circular fits.
      const harmonic=k=>gaps.reduce((s,v,j)=>s+v*dot(directions[j],k),0)/12;
      offsetMm=Math.max(offsetMm,Math.hypot(harmonic(x),harmonic(y)));
    }
    const engagementMm=span*longest/stations;
    const result={shaft,bearing,engagementMm,stationPitchMm:span/stations,
      minRadialGapMm:longest?minGapMm:null,estimatedOffsetMm:longest?offsetMm:null};
    if (!longest||engagementMm+1e-6<minEngagement) issue('ENGAGEMENT',{...result,minEngagement});
    if (longest&&minGapMm+1e-6<clearance) issue('RADIAL_CLEARANCE',{...result,clearance});
    if (longest&&offsetMm>maxOffset+1e-6) issue('SHAFT_ALIGNMENT',{...result,maxOffset});
    return result;
  });
}

// Standard socket screws use a +Z driver approach from the top of the head.
// The driver shank clears a circle around the hex key's six corners.
const standards={
  4762:['socket-head',ISO_4762],7380:['button-head',ISO_7380],
  10642:['countersunk',ISO_10642],4026:['set-screw',ISO_4026],
};
function isoDriver(node) {
  const match=/^ISO (4762|7380-1|10642|4026) (M[\d.]+)×([\d.]+)$/.exec(node.name);
  if (!match||node.transform.scale.some(v=>v!==1)) return;
  const [family,table]=standards[parseInt(match[1],10)];
  const thread=match[2];
  if (!table[thread]) return;
  let part;
  try {part=standardPart(family,thread,Number(match[3]));} catch {return;}
  return {body:node.id,point:localToWorldPoint([0,0,part.height],node.transform),
    axis:rotatePoint([0,0,1],node.transform.rotation),radius:table[thread].s/Math.sqrt(3),length:30,automatic:true};
}

export function driverProbes(kernel,doc,specs,byId,issue) {
  const probes=[...specs];
  for (const id of byId.keys()) {
    if (specs.some(s=>s.body===id)) continue;
    const auto=isoDriver(doc.nodes[id]);
    if (auto) probes.push(auto);
  }
  return probes.map(({body,point,axis,radius,length,automatic=false},index)=>{
    requireCheck(byId.has(body)&&vector(point)&&direction(axis)&&positive(radius)&&positive(length),'access['+index+']');
    const tool=createDocument('Driver'),z=unit(axis);
    let id='tool';
    while (byId.has(id)) id+='_';
    tool.nodes[id]={id,kind:'cylinder',name:id,color:'#348288',segments:48,
      radius:radius/Math.cos(Math.PI/48),height:length,
      transform:{...identityTransform(),rotation:rotationForAxis(z),position:offset(point,z,length/2)}};
    tool.roots.push(id);
    const driver=kernel.evaluate(tool).bodies[0],blocked=[];
    for (const [other,target] of byId) {
      if (other===body) continue;
      const hit=kernel.interference([driver,target],{minVolumeMm3:1e-6}).interfering[0];
      if (hit) blocked.push({body:other,volumeMm3:hit.volumeMm3,boundsMm:hit.boundsMm});
    }
    const result={body,point,axis:z,radius,length,automatic,blocked};
    if (blocked.length) issue('DRIVER_BLOCKED',result);
    return result;
  });
}

// Removing the next part outward is the reverse of inserting it. Only earlier
// parts and unlisted (fixed) fixtures obstruct the current insertion.
export function insertionProbes(kernel,specs,byId,settings,issue) {
  const pending=new Set(specs.map(s=>s.body));
  requireCheck(pending.size===specs.length,'sequence');
  const installed=[...byId.values()].filter(b=>!pending.has(b.id));
  return specs.map(({body,axis,distance},index)=>{
    requireCheck(byId.has(body)&&direction(axis)&&positive(distance),'sequence['+index+']');
    const part=byId.get(body),z=unit(axis);
    const motion=v=>new Map([[body,[1,0,0,z[0]*v,0,1,0,z[1]*v,0,0,1,z[2]*v]]]);
    const rates=[{rate:1,chain:body},...installed.map(()=>({rate:0,chain:''}))];
    const travel=scanTravel(kernel,[part,...installed],rates,motion,[0,distance],{...settings,ignored:new Set()});
    const result={body,axis:z,...travel};
    if (travel.collisions.length||travel.near.length) issue('INSERTION_BLOCKED',{body,index});
    if (travel.unresolved.length) issue('INSERTION_UNRESOLVED',{body,index},'warning');
    if (travel.exhausted) issue('PROBE_BUDGET',{body,index},'warning');
    installed.push(part);
    return result;
  });
}
