// SPDX-License-Identifier: BSD-3-Clause
// Pre-solve mechanism diagnostics tests (PLAN.md P43a): Grübler–Kutzbach topological DOF,
// t=0 assembly gap/axis alignment checks, and linearized constraint Jacobian rank / redundancy.
import {describe,expect,it} from 'vitest';
import {createCadSession,diagnoseMechanism,formatMechanismDiagnostics,parseAssemblyCommand} from '@brickwright/cad-core';
import {createCodeHost} from '../apps/mcp/host.mjs';

function makeStaticBody(session:ReturnType<typeof createCadSession>,name:string,pos:[number,number,number]=[0,0,0]){
 const id=session.add({kind:'box',size:[20,10,4]},{name,transform:{position:pos,rotation:[0,0,0],scale:[1,1,1]}});
 session.update(id,{physics:{version:1,motion:'static',densityKgM3:1240,friction:0.4,restitution:0.1,intent:'rigid'}});
 return id;
}

function makeDynamicBody(session:ReturnType<typeof createCadSession>,name:string,pos:[number,number,number]=[0,0,0]){
 const id=session.add({kind:'box',size:[20,6,4]},{name,transform:{position:pos,rotation:[0,0,0],scale:[1,1,1]}});
 session.update(id,{physics:{version:1,motion:'dynamic',densityKgM3:1240,friction:0.4,restitution:0.1,intent:'rigid'}});
 return id;
}

describe('Pre-solve mechanism diagnostics (PLAN.md P43a)',()=>{
 it('computes exact instantaneous DOF (1) and 3 redundant out-of-plane constraints on a 4-bar linkage',()=>{
  const s=createCadSession();
  const ground=makeStaticBody(s,'Ground',[0,0,0]);
  const crank=makeDynamicBody(s,'Crank',[0,0,0]);
  const coupler=makeDynamicBody(s,'Coupler',[0,40,0]);
  const rocker=makeDynamicBody(s,'Rocker',[100,0,0]);
  s.addJoint('hinge',ground,crank,[0,0,0],[0,0,1]);
  s.addJoint('hinge',crank,coupler,[0,40,0],[0,0,1]);
  s.addJoint('hinge',coupler,rocker,[100,40,0],[0,0,1]);
  s.addJoint('hinge',ground,rocker,[100,0,0],[0,0,1]);

  const diag=diagnoseMechanism(s.state.document);
  expect(diag.bodyCount).toBe(4);
  expect(diag.groundedCount).toBe(1);
  expect(diag.movingBodyCount).toBe(3);
  expect(diag.implicitGround).toBe(false);
  expect(diag.componentCount).toBe(1);
  expect(diag.jointCount).toBe(4);
  expect(diag.totalConstraints).toBe(20);
  expect(diag.topologicalDof).toBe(-2); // 6*3 - 20 = -2 in 3D Grübler–Kutzbach
  expect(diag.jacobianRank).toBe(17);
  expect(diag.instantaneousDof).toBe(1); // planar 4-bar has 1 true DOF
  expect(diag.redundantConstraints).toBe(3);
  expect(diag.locked).toBe(false);
  expect(diag.misalignedJointCount).toBe(0);
 });

 it('distinguishes a coaxial double-hinged door (1 DOF, 5 redundant) from a skewed locked door (0 DOF)',()=>{
  // Coaxial double-hinged door
  const s1=createCadSession();
  const frame=makeStaticBody(s1,'Frame');
  const door=makeDynamicBody(s1,'Door');
  s1.addJoint('hinge',frame,door,[0,0,0],[0,1,0]);
  s1.addJoint('hinge',frame,door,[0,50,0],[0,1,0]);
  const d1=diagnoseMechanism(s1.state.document);
  expect(d1.instantaneousDof).toBe(1);
  expect(d1.redundantConstraints).toBe(5);
  expect(d1.locked).toBe(false);
  expect(d1.joints[1].redundantCount).toBe(5);

  // Skewed double-hinged door (orthogonal hinge axes -> locked!)
  const s2=createCadSession();
  const frame2=makeStaticBody(s2,'Frame');
  const door2=makeDynamicBody(s2,'Door');
  s2.addJoint('hinge',frame2,door2,[0,0,0],[0,1,0]);
  s2.addJoint('hinge',frame2,door2,[0,50,0],[1,0,0]);
  const d2=diagnoseMechanism(s2.state.document);
  expect(d2.jacobianRank).toBe(6);
  expect(d2.instantaneousDof).toBe(0);
  expect(d2.locked).toBe(true);
  expect(d2.redundantConstraints).toBe(4);
 });

 it('flags initial t=0 anchor gap and axis misalignment, and runs via terminal and MCP',async()=>{
  const s=createCadSession();
  const a=makeStaticBody(s,'Base',[0,0,0]);
  const b=makeDynamicBody(s,'Arm',[0,0,0]);
  s.addJoint('hinge',a,b,[0,0,0],[0,0,1]);
  // Move and tilt Arm after creating the joint so t=0 anchors and axes no longer match.
  s.update(b,{transform:{position:[2,0,0],rotation:[6,0,0],scale:[1,1,1]}});

  const diag=diagnoseMechanism(s.state.document);
  expect(diag.misalignedJointCount).toBe(1);
  expect(diag.joints[0].misaligned).toBe(true);
  expect(diag.joints[0].anchorGapMm).toBeCloseTo(2,3);
  expect(diag.joints[0].axisMisalignmentDeg).toBeGreaterThan(5);

  const cmd=parseAssemblyCommand(s,'mechanism','diagnostics');
  const text=await cmd.run(s);
  expect(text).toContain('1 DOF');
  expect(text).toContain('Misaligned hinge joint Base–Arm');

  const host=await createCodeHost({});
  try{
   const empty=await host.call('cad_mechanism_diagnostics',{});
   expect(empty.jointCount).toBe(0);
   expect(empty.text).toContain('No active joints');
   const rev=(await host.call('cad_get_model')).revision;
   await host.call('cad_run_commands',{commands:'planetary',expectedRevision:rev});
   const mcp=await host.call('cad_mechanism_diagnostics',{});
   expect(mcp.jointCount).toBeGreaterThan(0);
   expect(mcp.instantaneousDof).toBeGreaterThan(0);
   expect(mcp.text).toContain('Mechanism diagnostics:');
  }finally{await host.dispose();}
 });
});
