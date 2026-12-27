// SPDX-License-Identifier: BSD-3-Clause
// Check accelerating and braking loads independently of the solver's
// reported inertia. Run on a rollCalibration review of the engineering arm.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Vector3} from 'three';
import {jointWorldFrame} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {solidMassProperties} from '@brickwright/cad-physics';

const directory=process.argv[2];
assert(directory,'Usage: node scripts/check-arm-roll.mjs <review-directory>');
const read=name=>JSON.parse(readFileSync(join(directory,name),'utf8'));
const doc=read('arm.bcad'),review=read('review.json').results.find(row=>row.id==='arm');
const test=review.scenarios.rollCalibration;
assert.equal(doc.id,'arm');
assert.equal(test.solverHz,800);
assert.equal(test.convergence.solverHz,1600);
const joint=doc.joints.find(j=>j.id==='rollAxis');
const {anchor,axis}=jointWorldFrame(doc,joint);
const u=new Vector3(...axis),pivot=new Vector3(...anchor).multiplyScalar(.001);
const kernel=await createGeometryKernel({wasmBinary:readFileSync(new URL(import.meta.resolve('manifold-3d/manifold.wasm')))});
const geometry=kernel.evaluate(doc);
const parts=['roll','tool'].map(id=>{
 const physics=doc.nodes[id].physics;
 assert(!physics.massOverride);
 const m=solidMassProperties(geometry.bodies.find(b=>b.id===id),physics.densityKgM3);
 const radius=new Vector3(...m.centerM).sub(pivot).cross(u).length();
 // With both centres on the axis, gravity contributes no roll moment.
 assert(radius<1e-8,'Roll calibration requires a balanced gripper');
 const axial=m.inertiaKgM2.reduce((sum,row,i)=>sum+axis[i]*row.reduce((s,v,j)=>s+v*axis[j],0),0);
 return {id,inertiaKgM2:axial+m.massKg*radius**2};
});
const inertiaKgM2=parts.reduce((s,p)=>s+p.inertiaKgM2,0);
const limit=.02;
function check(solverHz,phases){
 assert.equal(phases.length,7);
 for(const [i,p] of phases.entries()){
  assert.equal(p.forces.length,0);
  assert.equal(p.commandedSpeeds.rollAxis,[0,120,120,0,-120,-120,0][i]);
  for(const id of ['yaw','shoulder','elbow','wristPitch','toolYaw'])assert.equal(p.commandedSpeeds[id],0);
 }
 const readings=[1,3,4,6].map(index=>{
  const prior=phases[index-1],phase=phases[index];
  assert(Math.abs(phase.time-prior.time-.1)<1e-10);
  // Sample the final, full acceleration step inside each ramp. The first
  // step at a speed breakpoint straddles two slopes in the velocity loop.
  const acceleration=(phase.commandedSpeeds.rollAxis-prior.commandedSpeeds.rollAxis)*Math.PI/180/.1;
  const predicted=inertiaKgM2*acceleration,measured=phase.efforts.rollAxis;
  return {time:phase.time,predicted,measured,relativeError:Math.abs(measured/predicted-1)};
 });
 return {solverHz,readings};
}
const runs=[check(test.solverHz,test.phases),check(test.convergence.solverHz,test.convergence.reference.phases)];
const passed=test.passed&&runs.every(run=>run.readings.every(r=>r.relativeError<=limit));
console.log(JSON.stringify({passed,unit:'N·m',parts,inertiaKgM2,relativeErrorLimit:limit,runs},null,2));
if(!passed)process.exitCode=2;
