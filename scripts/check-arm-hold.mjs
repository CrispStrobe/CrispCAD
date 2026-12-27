// SPDX-License-Identifier: BSD-3-Clause
// Independent endpoint check for the six-axis benchmark. See docs/ENGINEERING.md.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Matrix4,Vector3} from 'three';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {jointWorldFrame} from '@brickwright/cad-core';
import {solidMassProperties} from '@brickwright/cad-physics';
const directory=process.argv[2];
assert(directory,'Usage: node scripts/check-arm-hold.mjs <review-directory>');
const read=name=>JSON.parse(readFileSync(join(directory,name),'utf8'));
const doc=read('arm.bcad'),r=read('review.json').results.find(row=>row.id==='arm').scenarios.rapid;
assert.equal(doc.id,'arm');
assert.equal(doc.joints.length,6);
assert.equal(r.solverHz,800);
assert.equal(r.convergence.solverHz,1600);
const kernel=await createGeometryKernel({wasmBinary:readFileSync(new URL(import.meta.resolve('manifold-3d/manifold.wasm')))});
const geometry=kernel.evaluate(doc);
const properties=Object.fromEntries(geometry.bodies.map(body=>[body.id,solidMassProperties(body,doc.nodes[body.id].physics.densityKgM3)]));
function predict(hold){
 assert.equal(hold.time,1.15);
 assert.equal(hold.gravityScale,1);
 assert.equal(hold.forces.length,2);
 assert.deepEqual(hold.appliedForcesN,[[0,0,-.15],[0,0,-.15]]);
 // Rebuild the ideal serial chain using only measured travel and CAD frames.
 const matrix=new Matrix4(),frames=[],loads=[];
 const gravity=new Vector3(...doc.simulation.gravity);
 for(const [i,joint] of doc.joints.entries()){
  if(joint.kind!=='hinge'||(i&&doc.joints[i-1].bodyB!==joint.bodyA))throw Error('Expected the arm chain in base-to-tool order');
  const {anchor,axis}=jointWorldFrame(doc,joint);
  const a=new Vector3(...anchor),u=new Vector3(...axis);
  frames.push({id:joint.id,at:a.clone().applyMatrix4(matrix),direction:u.clone().transformDirection(matrix)});
  matrix.multiply(new Matrix4().makeTranslation(a)).multiply(new Matrix4().makeRotationAxis(u,hold.values[joint.id]*Math.PI/180))
    .multiply(new Matrix4().makeTranslation(a.negate()));
  const m=properties[joint.bodyB];
  loads.push({point:new Vector3(...m.centerM).multiplyScalar(1000).applyMatrix4(matrix),force:gravity.clone().multiplyScalar(m.massKg)});
 }
 for(const [index,{body,point}] of hold.forces.entries()){
  if(body!=='tool')throw Error('Expected forces on the jaws');
  loads.push({point:new Vector3(...point).applyMatrix4(matrix),force:new Vector3(...hold.appliedForcesN[index])});
 }
 // Static equilibrium requires the motor to oppose the signed moment
 // of all loads downstream of its hinge. N mm and mN m are equivalent.
 return frames.map(({id,at,direction},i)=>{
  const predicted=-loads.slice(i).reduce((s,l)=>s+l.point.clone().sub(at).cross(l.force).dot(direction),0);
  const measured=1000*hold.efforts[id];
  return {id,predicted,measured,error:Math.abs(measured-predicted)};
 });
}
const t=properties.turret;
const limit=.1;
const runs=[{solverHz:r.solverHz,motors:predict(r.phases[1])},
 {solverHz:r.convergence.solverHz,motors:predict(r.convergence.reference.phases[1])}];
const passed=runs.every(run=>run.motors.every(m=>m.error<=limit));
console.log(JSON.stringify({passed,unit:'mN·m',limit,time:r.phases[1].time,turretGrams:1000*t.massKg,
 inertiaAboutYawKgM2:t.inertiaKgM2[2][2]+t.massKg*(t.centerM[0]**2+t.centerM[1]**2),runs},null,2));
if(!passed)process.exitCode=2;
