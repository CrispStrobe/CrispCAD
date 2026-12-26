// SPDX-License-Identifier: BSD-3-Clause
// Read-only engineering checks. Report codes are stable identifiers for scripts.
import {
  activeRoots,documentGeometryKey,jointedPairs,mechanismPose,MECHANISM_LIMITS,
  pairKey,planMechanism,
} from '@brickwright/cad-core';
import {balanceFor,constraints,massTable} from './mechanical-constraints.mjs';
import {driverProbes,fitProbes,insertionProbes,positive,requireCheck,vector} from './mechanical-probes.mjs';
import {limitViolations,ratesFor,scanTravel,stopChecks} from './mechanical-sweep.mjs';
export {poseAt} from './mechanical-sweep.mjs';

const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const list=v=>Array.isArray(v)&&v.length<=64;
const measurable=v=>v===0||positive(v);
const fields=['supports','floor','loads','ranges','access','fits','sequence','ignorePairs','stops','checkConnected','budget','tolerance','minVolume','minMargin'];

export async function mechanical(kernel,doc,geometry,options={}) {
  const {sweepAll=false,steps=MECHANISM_LIMITS.defaultSteps,clearance=0,checks={}}=options;
  requireCheck(record(checks)&&Object.keys(checks).every(k=>fields.includes(k)),'checks');
  requireCheck(Number.isInteger(steps)&&steps>0&&steps<=MECHANISM_LIMITS.maxSteps,'steps');
  requireCheck(measurable(clearance),'clearance');
  const {budget=1024,tolerance=.05,minVolume=.001,minMargin=0,ranges={},ignorePairs=[]}=checks;
  requireCheck(Number.isInteger(budget)&&budget>=0&&budget<=10000,'budget');
  requireCheck(positive(tolerance)&&measurable(minVolume)&&measurable(minMargin),'tolerance');
  if (geometry.sourceKey!==undefined) requireCheck(documentGeometryKey(doc)===geometry.sourceKey,'stale-geometry');
  const active=new Set(activeRoots(doc));
  const bodies=geometry.bodies.filter(b=>active.has(b.id)&&!b.reference&&!b.hole&&b.indices.length);
  requireCheck(bodies.length>0&&bodies.length<=MECHANISM_LIMITS.maxBodies,'bodies');
  const byId=new Map(bodies.map(b=>[b.id,b]));
  const joints=(doc.joints??[]).filter(j=>byId.has(j.bodyA)&&byId.has(j.bodyB));
  requireCheck(record(ranges)&&Object.entries(ranges).every(([id,r])=>joints.some(j=>j.id===id)
    &&list(r)&&r.length===2&&r.every(Number.isFinite)&&r[0]<=r[1]),'ranges');
  requireCheck(list(ignorePairs)&&ignorePairs.every(p=>list(p)&&p.length===2&&p[0]!==p[1]&&p.every(id=>byId.has(id))),'ignorePairs');
  const specifications={
    loads:['body','point','massKg'],access:['body','axis','point','radius','length'],
    fits:['shaft','bearing','point','axis','minEngagement','clearance','maxOffset'],
    sequence:['body','axis','distance'],stops:['joint','at','a','b','maxGap'],
  };
  for (const [field,keys] of Object.entries(specifications)) {
    if (checks[field]!==undefined) requireCheck(list(checks[field])&&checks[field]
      .every(item=>record(item)&&Object.keys(item).every(k=>keys.includes(k))),field);
  }
  for (const {body,point,massKg} of checks.loads??[]) requireCheck(byId.has(body)&&vector(point)&&positive(massKg),'loads');
  if (checks.supports!==undefined) requireCheck(list(checks.supports)&&checks.supports.length&&checks.supports.every(id=>byId.has(id)),'supports');
  if (checks.floor!==undefined) requireCheck(Number.isFinite(checks.floor),'floor');

  const issues=[],sweeps=[];
  const issue=(code,fields,severity='error')=>issues.push({code,severity,...fields});
  const skipped=new Set(ignorePairs.map(([a,b])=>pairKey(a,b)));
  requireCheck(checks.checkConnected===undefined||typeof checks.checkConnected==='boolean','checkConnected');
  const ignored=new Set([...(checks.checkConnected?[]:jointedPairs(doc)),...skipped]);
  const settings={steps,clearance,budget,tolerance,minVolume,ignored};
  const rest=kernel.interference(bodies,{minVolumeMm3:minVolume,clearanceMm:Math.max(clearance,.001)});
  const restIssues=(list,code)=>{
    for (const hit of list) {
      const key=pairKey(hit.a,hit.b);
      if (skipped.has(key)) continue;
      if (!ignored.has(key)) issue(code,hit);
      else if (hit.volumeMm3>0) issue('JOINT_CONTACT_VOLUME',hit,'warning');
    }
  };
  restIssues(rest.interfering,'INTERFERENCE');
  restIssues(rest.closerThanClearance.filter(p=>p.gapMm<clearance),'CLEARANCE');

  const masses=massTable(doc,bodies,issue);
  requireCheck([...masses.values()].every(m=>Number.isFinite(m.massKg)&&m.massKg>0),'mass');
  const balance=balanceFor(doc,masses,checks);
  const stability=balance(bodies,new Map(),true);
  const analyseBalance=(poses,joint)=>{
    const worst=poses.reduce((a,b)=>(b.marginMm??-Infinity)<(a.marginMm??-Infinity)?b:a);
    const where={joint,at:worst.at,marginMm:worst.marginMm,minMargin};
    const deepest=poses.reduce((a,b)=>a.floorPenetrationMm>b.floorPenetrationMm?a:b);
    if (deepest.floorPenetrationMm>.001) issue('BELOW_FLOOR',{joint,at:deepest.at,depthMm:deepest.floorPenetrationMm});
    if (worst.marginMm===null) issue('NO_SUPPORT_POLYGON',where,checks.minMargin===undefined?'warning':'error');
    else if (worst.marginMm<=minMargin) issue('TIPPING_MARGIN',where,checks.minMargin===undefined?'warning':'error');
  };
  analyseBalance([stability]);
  const contacts=[...rest.interfering,...rest.closerThanClearance.filter(p=>p.gapMm<=.001)];
  const jointChecks=constraints(doc,bodies,joints,masses,contacts,stability.floorMm,issue);
  for (const {joint,at,a,b,maxGap=.05} of checks.stops??[]) {
    requireCheck(joints.some(j=>j.id===joint&&j.limits)&&['min','max'].includes(at)
      &&byId.has(a)&&byId.has(b)&&a!==b&&measurable(maxGap),'stops');
  }
  const measurements={
    massKg:stability.massKg,centerOfMassMm:stability.centerMm,bodies:[...masses.values()],
    stability,constraints:jointChecks,
    access:driverProbes(kernel,doc,checks.access??[],byId,issue),
    fits:fitProbes(checks.fits??[],byId,issue),
    stops:stopChecks(kernel,doc,byId,checks.stops??[],minVolume,issue),
    sequence:insertionProbes(kernel,checks.sequence??[],byId,settings,issue),
  };

  const selected=options.joint?joints.filter(j=>j.id===options.joint):sweepAll?joints:[];
  requireCheck(!options.joint||selected.length,'joint');
  for (const joint of selected) {
    const id=joint.id;
    if (joint.kind==='fixed'&&!options.joint) continue;
    if (joint.kind==='pivot') {issue('PIVOT_NO_SINGLE_AXIS',{joint:id},'warning');continue;}
    let plan;
    try {
      plan=planMechanism(doc,id,Object.hasOwn(ranges,id)?ranges[id]:undefined);
    } catch (error) {
      issue('SWEEP_UNAVAILABLE',{joint:id,reason:error.message});
      continue;
    }
    for (const violation of limitViolations(plan)) issue('JOINT_LIMIT_EXCEEDED',violation);
    const rates=ratesFor(doc,plan,bodies);
    for (const [i,{rate}] of rates.entries()) {
      if (!Number.isFinite(rate)) throw new RangeError('INVALID_GEAR_RATIO');
      if (rate&&jointChecks.grounded.includes(bodies[i].id)) {
        issue('GROUND_MOVES',{joint:id,body:bodies[i].id});
      }
    }
    const report=scanTravel(kernel,bodies,rates,v=>mechanismPose(doc,plan,v),plan.range,settings,balance);
    const key={joint:id,unit:plan.unit};
    for (const collision of report.collisions) issue('TRAVEL_INTERFERENCE',{...key,...collision});
    for (const pair of report.near) issue('TRAVEL_CLEARANCE',{...key,...pair});
    if (report.unresolved.length) issue('TRAVEL_UNRESOLVED',{...key,pairs:report.unresolved.length},'warning');
    if (report.exhausted) issue('PROBE_BUDGET',key,'warning');
    analyseBalance(report.stability,id);
    sweeps.push({...key,moving:plan.moving,coupled:plan.coupled.map(c=>({joint:c.joint.id,ratio:c.ratio})),...report});
  }
  const conclusive=!issues.some(i=>['TRAVEL_UNRESOLVED','INSERTION_UNRESOLVED','PROBE_BUDGET','PIVOT_NO_SINGLE_AXIS','SWEEP_UNAVAILABLE'].includes(i.code));
  return {passed:!issues.some(i=>i.severity==='error'),conclusive,issues,measurements,sweeps,ignorePairs};
}
