// SPDX-License-Identifier: BSD-3-Clause
// Measure the actual poses returned by the solver, including closed chains.
// Clearance uses the original meshes, independently of collision filters.
import {evaluateExpression,jointWorldFrame,localToWorldPoint,pairKey} from '@brickwright/cad-core';
import {Matrix4,Quaternion,Vector3} from 'three';
import {requireThat} from './assembly-script.mjs';
import {moved} from './mechanical-sweep.mjs';

export const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const nonnegative=x=>Number.isFinite(x)&&x>=0;
const point=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);

export function motionMatrix(world,id){
 const {positionMm,quaternion}=world.pose(id);
 requireThat(point(positionMm)&&quaternion.length===4&&quaternion.every(Number.isFinite),'simulation-pose',{id});
 return new Matrix4().makeRotationFromQuaternion(new Quaternion(...quaternion)).setPosition(...positionMm);
}

function clearanceCheck(kernel,bodies,config,steps){
 if(config===undefined)return;
 requireThat(record(config)&&Object.keys(config).every(k=>['every','gapMm','minVolumeMm3','ignorePairs'].includes(k)),'scenario-clearance');
 const {every=1,gapMm,minVolumeMm3,ignorePairs}=config;
 requireThat(Number.isInteger(every)&&every>=1&&every<=12000,'scenario-clearance');
 const samples=1+steps.reduce((n,count)=>n+Math.ceil(count/every),0);
 const check=sampledClearance(kernel,bodies,{samples,gapMm,minVolumeMm3,ignorePairs},'scenario');
 function observe(phase,time,matrix){
  check.observe({time,phase},id=>matrix(id).clone().transpose().elements);
 }
 return {observe,every,findings:check.findings,report:{every,...check.report}};
}

// Both prescribed motion and solver playback use the authored meshes. Keep
// their coordinates distinct: a path fraction has no physical timestamp.
export function sampledClearance(kernel,bodies,{samples,gapMm=0,minVolumeMm3=.001,ignorePairs=[]},kind){
 const solids=bodies.filter(b=>!b.hole&&!b.reference&&b.indices.length);
 const ids=new Set(solids.map(b=>b.id));
 requireThat(ids.size>=2&&ids.size<=64&&nonnegative(gapMm)&&nonnegative(minVolumeMm3),kind+'-clearance');
 requireThat(Array.isArray(ignorePairs)&&ignorePairs.every(p=>Array.isArray(p)&&p.length===2&&p[0]!==p[1]&&p.every(id=>ids.has(id))),kind+'-ignore-pairs');
 const ignored=new Set(ignorePairs.map(([a,b])=>pairKey(a,b)));
 const pairs=solids.length*(solids.length-1)/2-ignored.size;
 requireThat(pairs>0&&samples<=12001&&samples*solids.length*(solids.length-1)/2<=150000,kind+'-clearance-budget',{samples,pairs});
 const findings=new Map();
 const [first,last,keyAt]=kind==='scenario'?['firstTime','lastTime','time']:['firstSample','lastSample','sample'];
 function observe(at,matrix){
  const placed=solids.map(b=>moved(b,matrix(b.id)));
  const result=kernel.interference(placed,{minVolumeMm3,clearanceMm:gapMm});
  function add(hit,code,metric,sign){
   const {a,b}=hit,key=pairKey(a,b);
   if(ignored.has(key))return;
   const name=code+':'+key;
   let issue=findings.get(name);
   if(!issue){
    issue={code,a,b,[first]:at[keyAt],samples:0};
    findings.set(name,issue);
   }
   issue.samples++;issue[last]=at[keyAt];
   if(issue[metric]===undefined||sign*hit[metric]>sign*issue[metric])Object.assign(issue,hit,at);
  }
  for(const hit of result.interfering)add(hit,'motion-interference','volumeMm3',1);
  for(const hit of result.closerThanClearance)add(hit,'motion-clearance','gapMm',-1);
 }
 return {observe,findings,report:{samples,pairs,gapMm,minVolumeMm3,ignorePairs,continuous:false}};
}

// Compare measured motion against an independently authored equation.
// Use the CAD parameter evaluator, including its dimension and domain checks.
// A relation never feeds another signal or applies a force to the model.
function motionRelations(config={},units){
 requireThat(record(config)&&Object.keys(config).length<=16,'scenario-relations');
 const results=Object.entries(config).map(([id,r])=>{
  requireThat(Object.hasOwn(units,id)&&record(r)&&Object.keys(r).every(k=>k==='expression'||k==='tolerance')&&
   nonnegative(r.tolerance)&&typeof r.expression==='string'&&r.expression.trim()&&r.expression.length<=512&&
   !/\b(?:sumRange|minRange|maxRange|filterAt)\s*\(/.test(r.expression),'scenario-relation',{id});
  return {id,unit:units[id],expression:r.expression,tolerance:r.tolerance,peak:-1};
 });
 const dimension=id=>units[id]==='deg'?{length:0,angle:1}:{length:1,angle:0};
 function observe(values,phase,time){
  if(!results.length)return;
  const residuals=[];
  for(const entry of results){
   const {id,expression}=entry;
   const references=time===0?new Set():undefined;
   const valid=name=>Object.hasOwn(units,name)&&name!==id;
   let q;
   try{
    q=evaluateExpression(expression,name=>{
     requireThat(valid(name),'scenario-relation-input',{id,name});
     return {value:values[name],...dimension(name)};
    },{references});
   }catch(error){
    if(error.code==='scenario-relation-input')throw error;
    requireThat(false,'scenario-relation-expression',{id,phase,time,reason:error.message});
   }
   if(references)for(const name of references)requireThat(valid(name),'scenario-relation-input',{id,name});
   const {length,angle}=dimension(id);
   requireThat(!q.boolean&&q.length===length&&q.angle===angle,'scenario-relation-unit',{id,phase,time,unit:entry.unit});
   const actual=values[id],expected=q.value,delta=actual-expected,peak=Math.abs(delta);
   if(peak>entry.peak)Object.assign(entry,{peak,time,phase,actual,expected});
   residuals.push([id,delta]);
  }
  return Object.fromEntries(residuals);
 }
 return {observe,results};
}

export function reviewMotion(kernel,doc,geometry,scenario,steps,joints,solverHz=200){
 const phases=scenario.phases;
 const {maxAnchorErrorMm,maxGearErrorDeg,probes={}}=scenario;
 const solids=new Set(geometry.bodies.filter(b=>!b.hole&&!b.reference).map(b=>b.id));
 requireThat(record(probes)&&Object.keys(probes).length<=64,'scenario-probes');
 const readings=Object.entries(probes).map(([id,probe])=>{
  requireThat(!joints.has(id)&&record(probe)&&solids.has(probe.body)&&['x','y','z'].includes(probe.axis)&&
   !(probe.point!==undefined&&probe.localPoint!==undefined)&&
   (probe.point===undefined||point(probe.point))&&(probe.localPoint===undefined||point(probe.localPoint)),'scenario-probe',{id});
  const transform=doc.nodes[probe.body].transform;
  return {id,body:probe.body,axis:probe.axis,point:probe.point??localToWorldPoint(probe.localPoint??[0,0,0],transform)};
 });
 const units=Object.fromEntries([...joints].map(([id,j])=>[id,j.kind==='hinge'?'deg':'mm']).concat(readings.map(p=>[p.id,'mm'])));
 const relations=motionRelations(scenario.relations,units);
 const settling=phases.map((p,phase)=>{
  const {settle={}}=p;
  requireThat(record(settle),'scenario-settle',{phase});
  return Object.entries(settle).map(([id,s])=>{
   requireThat(Object.hasOwn(units,id)&&record(s)&&Object.keys(s).every(k=>k==='by'||k==='range')&&
    Array.isArray(s.range)&&s.range.length===2&&s.range.every(Number.isFinite)&&s.range[0]<=s.range[1]&&
    nonnegative(s.by)&&s.by<=p.seconds,'scenario-settle',{phase,id});
   return {id,range:s.range,by:s.by,settledAfter:0};
  });
 });
 const ranges=phases.map((p,phase)=>{
  for(const kind of ['expect','during']){
   if(p[kind]===undefined)continue;
   requireThat(record(p[kind]),'scenario-'+kind,{phase});
   for(const [id,r] of Object.entries(p[kind])){
    requireThat(Object.hasOwn(units,id)&&Array.isArray(r)&&r.length===2&&r.every(Number.isFinite)&&r[0]<=r[1],'scenario-'+kind,{phase,id});
   }
  }
  return Object.fromEntries(Object.keys(units).map(id=>[id,{min:Infinity,max:-Infinity}]));
 });
 const gears=[...joints.values()].filter(j=>j.gearMesh);
 const anchors=[...joints.values()].map(j=>{
  const {anchor,axis}=jointWorldFrame(doc,j);
  const end=localToWorldPoint(j.anchorB,doc.nodes[j.bodyB].transform);
  return {j,anchor,axis,end};
 });
 requireThat(maxAnchorErrorMm===undefined||anchors.length&&nonnegative(maxAnchorErrorMm),'scenario-anchor-limit');
 requireThat(maxGearErrorDeg===undefined||gears.length&&nonnegative(maxGearErrorDeg),'scenario-gear-limit');
 const clearance=clearanceCheck(kernel,geometry.bodies,scenario.clearance,steps);
 const peakAnchor=new Map(),peakGear=new Map();
 function observe(world,phase,step,within,values){
  const matrices=new Map(),time=step/solverHz;
  function matrix(id){
   if(!matrices.has(id))matrices.set(id,motionMatrix(world,id));
   return matrices.get(id);
  }
  const pos=(xyz,id)=>new Vector3(...xyz).applyMatrix4(matrix(id));
  for(const p of readings){
   Object.defineProperty(values,p.id,{value:pos(p.point,p.body)[p.axis],enumerable:true});
  }
  for(const [id,value] of Object.entries(values)){
   requireThat(Number.isFinite(value),'simulation-nonfinite',{id,time});
   const r=ranges[phase][id];
   if(value<r.min){r.min=value;r.minTime=time;}
   if(value>r.max){r.max=value;r.maxTime=time;}
  }
  // Track the start of the final uninterrupted stay inside the band.
  // Time is relative to this phase, including its initial reading.
  for(const entry of settling[phase]){
   const value=values[entry.id];
   if(value<entry.range[0]||value>entry.range[1]){
    entry.settledAfter=null;entry.lastOutside=within/solverHz;entry.actual=value;
   }else if(entry.settledAfter===null)entry.settledAfter=within/solverHz;
  }
  // Phase boundaries belong to both adjacent ranges. Run CSG once.
  if(!within&&phase)return {time,values};
  for(const {j,anchor,axis,end} of anchors){
   const delta=pos(end,j.bodyB).sub(pos(anchor,j.bodyA));
   if(j.kind==='slider'){
    const direction=new Vector3(...axis).transformDirection(matrix(j.bodyA));
    delta.addScaledVector(direction,-delta.dot(direction));
   }
   const errorMm=delta.length();
   if(errorMm>(peakAnchor.get(j.id)?.errorMm??-1))peakAnchor.set(j.id,{id:j.id,phase,time,errorMm});
  }
  for(const {id,gearMesh:{joint,ratio}} of gears){
   const errorDeg=Math.abs(values[joint]-ratio*values[id]);
   requireThat(Number.isFinite(errorDeg),'scenario-gear',{id,joint});
   if(errorDeg>(peakGear.get(id)?.errorDeg??-1))peakGear.set(id,{id,joint,phase,time,errorDeg});
  }
  if(clearance&&(within%clearance.every===0||within===steps[phase]))clearance.observe(phase,time,matrix);
  const residuals=relations.observe(values,phase,time);
  return residuals?{time,values,residuals}:{time,values};
 }
 function finish(results,issues){
  for(const [phase,p] of phases.entries()){
   const end=results[phase];
   if(settling[phase].length)end.settling=settling[phase];
   for(const s of settling[phase]){
    if(s.settledAfter===null||s.settledAfter>s.by)issues.push({code:'late-settling',phase,...s});
   }
   for(const [id,range] of Object.entries(p.expect??{})){
    const actual=end.values[id];
    if(actual<range[0]||actual>range[1])issues.push({code:'outside-range',phase,time:end.time,id,range,actual});
   }
   for(const [id,range] of Object.entries(p.during??{})){
    const r=ranges[phase][id];
    for(const [bound,i] of [['min',0],['max',1]]){
     if(i?r.max>range[1]:r.min<range[0])issues.push({code:'motion-range',phase,id,range,actual:r[bound],time:r[bound+'Time']});
    }
   }
  }
  for(const entry of peakAnchor.values())if(entry.errorMm>maxAnchorErrorMm)issues.push({code:'anchor-drift',...entry,maxAnchorErrorMm});
  for(const entry of peakGear.values())if(entry.errorDeg>maxGearErrorDeg)issues.push({code:'gear-drift',...entry,maxGearErrorDeg});
  if(clearance)issues.push(...clearance.findings.values());
  for(const result of relations.results)if(result.peak>result.tolerance)issues.push({code:'motion-relation',...result});
  return {units,ranges,relations:relations.results,samples:1+steps.reduce((a,b)=>a+b,0),peakAnchor:[...peakAnchor.values()],peakGear:[...peakGear.values()],clearance:clearance?.report};
 }
 return {units,observe,finish};
}
