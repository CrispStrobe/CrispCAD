// SPDX-License-Identifier: BSD-3-Clause
// Prescribed poses, independent of motor speeds, constraints and solver time.
// The same interpolation drives mesh checks and studio frames.
import {composeMotion,IDENTITY_MOTION,jointWorldFrame,mechanismPose,planMechanism,rotationAbout} from '@brickwright/cad-core';
import {requireThat} from './assembly-script.mjs';
import {limitViolations,unit} from './mechanical-sweep.mjs';
import {reviewIntervals,refinementSettings} from './path-review.mjs';
import {record,sampledClearance} from './motion-review.mjs';

const only=(obj,keys)=>record(obj)&&Object.keys(obj).every(k=>keys.includes(k));
const bounded=x=>Number.isFinite(x)&&Math.abs(x)<=100000;
const vector=p=>Array.isArray(p)&&p.length===3&&p.every(bounded);
const intersects=(a,b)=>a.some(id=>b.includes(id));
const inside=(a,b)=>a.length<b.length&&a.every(id=>b.includes(id));

export function planPath(doc,geometry,spec){
 requireThat(only(spec,['tracks','steps','gapMm'])&&Array.isArray(spec.tracks)&&spec.tracks.length&&spec.tracks.length<=32,'path-format');
 const {tracks,steps=12,gapMm=0}=spec;
 const count=tracks[0]?.values?.length;
 requireThat(Number.isInteger(count)&&count>=2&&count<=101&&Number.isInteger(steps)&&steps>=1&&steps<=12000&&
  Number.isFinite(gapMm)&&gapMm>=0,'path-settings');
 const bodies=new Set(geometry.bodies.filter(b=>!b.hole&&!b.reference&&b.indices.length).map(b=>b.id));
 const links=[],units=[];
 for(const [index,track] of tracks.entries()){
  requireThat(record(track)&&Array.isArray(track.values)&&track.values.length===count&&track.values.every(bounded),'path-values',{index});
  const {joint,body,axis,point,pitch=0,values}=track;
  if(joint!==undefined){
   requireThat(only(track,['joint','values'])&&doc.joints?.some(j=>j.id===joint),'path-joint',{index,joint});
   const plan=planMechanism(doc,joint,[Math.min(...values),Math.max(...values)]);
   const violations=limitViolations(plan);
   requireThat(!violations.length,'joint-limits',{index,violations});
   units.push(plan.unit);
   // Split the plan into individual joint actions so another track can
   // turn a carrier while its pinions turn about their own rest axes.
   for(const link of [{joint:plan.joint,moving:plan.moving,ratio:1},...plan.coupled]){
    const {moving,ratio}=link;
    const single={...plan,joint:link.joint,moving,coupled:[]};
    requireThat(moving.every(id=>bodies.has(id))&&Number.isFinite(ratio),'path-link',{index});
    const turn=link.joint.kind==='hinge';
    const pivot=turn?jointWorldFrame(doc,link.joint).anchor:undefined;
    links.push({index,moving,pivot,radians:turn?Math.abs(ratio)*Math.PI/180:0,advance:turn?0:1,
     pose:v=>mechanismPose(doc,single,v*ratio).get(moving[0])});
   }
  }else{
   requireThat(only(track,['body','axis','point','pitch','values'])&&bodies.has(body)&&vector(axis)&&Math.hypot(...axis)>1e-8,'path-body',{index});
   const turn=point!==undefined;
   if(turn)requireThat(vector(point)&&bounded(pitch)&&values.every(v=>bounded(v*pitch/360)),'path-pitch',{index});
   else requireThat(track.pitch===undefined,'path-pitch',{index});
   const dir=unit(axis);
   units.push(turn?'deg':'mm');
   links.push({index,moving:[body],explicit:true,pivot:point,radians:turn?Math.PI/180:0,advance:turn?Math.abs(pitch)/360:1,pose(v){
    const m=turn?rotationAbout(point,dir,v*Math.PI/180):[...IDENTITY_MOTION];
    const travel=turn?v*pitch/360:v;
    for(let i=0;i<3;i++)m[4*i+3]+=dir[i]*travel;
    return m;
   }});
  }
 }
 links.sort((a,b)=>a.moving.length-b.moving.length);
 for(const [i,a] of links.entries())for(const b of links.slice(i+1)){
  if(!intersects(a.moving,b.moving))continue;
  requireThat(!a.explicit&&!b.explicit&&inside(a.moving,b.moving),'path-overlap',{tracks:[a.index,b.index]});
 }
 function valuesAt(fraction){
  requireThat(Number.isFinite(fraction)&&fraction>=0&&fraction<=1,'path-fraction');
  const raw=fraction*(count-1);
  const t=Math.abs(raw-Math.round(raw))<1e-12?Math.round(raw):raw;
  const k=Math.min(count-2,Math.floor(t)),u=t-k;
  return tracks.map(({values:v})=>v[k]*(1-u)+v[k+1]*u);
 }
 function pose(fraction){
  const values=valuesAt(fraction);
  const motion=new Map();
  for(const {index,moving,pose} of links){
   const delta=pose(values[index]);
   for(const id of moving)motion.set(id,composeMotion(delta,motion.get(id)??IDENTITY_MOTION));
  }
  return {motion,values};
 }
 return {pose,valuesAt,links,tracks,units,segments:count-1,steps,gapMm};
}

export function reviewPath(kernel,doc,geometry,spec,options={}){
 const {adaptive=false,budget,tolerance,...overrides}=options;
 requireThat(typeof adaptive==='boolean'&&(adaptive||budget===undefined&&tolerance===undefined),'path-refinement');
 const plan=planPath(doc,geometry,{...spec,...overrides});
 const {pose,tracks,units,segments,steps,gapMm}=plan;
 const settings=adaptive&&refinementSettings(geometry,{budget,tolerance});
 const intervals=segments*steps;
 const check=sampledClearance(kernel,geometry.bodies,{samples:intervals+1,gapMm},'path');
 for(let sample=0;sample<=intervals;sample++){
  const fraction=sample/intervals;
  const {motion,values}=pose(fraction);
  check.observe({sample,fraction,values},id=>motion.get(id));
 }
 const issues=[...check.findings.values()];
 const report={passed:!issues.length,issues,tracks,units,segments,steps,...check.report};
 return adaptive?reviewIntervals(kernel,plan,report,settings):report;
}
