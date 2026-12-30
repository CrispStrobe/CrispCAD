// SPDX-License-Identifier: BSD-3-Clause
import {setBodyMass,restoreBodyMass} from './native-inertia.js';
import {analyticContact} from './analytic.js';
import {t,simulationSettings} from '@brickwright/cad-core';
import type initJolt from 'jolt-physics/wasm-compat';
import { validateDocument, defaultPartPhysics, documentGeometryKey, evaluateJointProfile } from '@brickwright/cad-core';
import type { CadDocument, CadJoint, Vec3 } from '@brickwright/cad-core';
import type { GeometryResult } from '@brickwright/cad-geometry';
import { solidMassProperties, combineMassProperties, applyMassOverride } from './mass.js';
import type { MassProperties } from './mass.js';
import { geometryHash, isQualifiedCollision } from './collision.js';
import type { PreparedCollision } from './collision.js';
import {hingeMembersSeparated,hingeFrameSeparationMargin,hingeFrameDriftBound} from './hinge-clearance.js';
// Jolt treats scales smaller than 1e-6 metres as zero. Use the same
// bounded span to divide local points and to scale them back to metres.
// Keep the original extents for tolerances and the convex radius.
function conditionedSpans(spans:number[]){
 if(spans.some(v=>!Number.isFinite(v)||v<=0))throw new Error(t('Collision hull has no finite extent'));
 return spans.map(v=>Math.max(.002,v));
}
let modulePromise:ReturnType<typeof initJolt>|undefined;
let simdPromise:ReturnType<typeof initJolt>|undefined;
const loadScalarJolt=()=>(modulePromise??=import('jolt-physics/wasm-compat').then(module=>module.default()));
/** Resolve the shared engine independently of world and collision construction. */
export function loadPhysicsEngine(preferSimd:boolean){
 if(!preferSimd)return loadScalarJolt();
 if(simdPromise)return simdPromise;
 // Empty function containing i32.const, i8x16.splat and drop.
 const simdProbe=new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,10,9,1,7,0,65,0,253,15,26,11]);
 return simdPromise=(WebAssembly.validate(simdProbe)
  ?import('jolt-physics/wasm-simd-compat').then(module=>module.default()).catch(loadScalarJolt)
  :loadScalarJolt());
}
type NativeShape=InstanceType<Awaited<ReturnType<typeof initJolt>>['Shape']>;
type NativeBody=InstanceType<Awaited<ReturnType<typeof initJolt>>['Body']>;
type NativeHinge=InstanceType<Awaited<ReturnType<typeof initJolt>>['HingeConstraint']>;
type NativeSlider=InstanceType<Awaited<ReturnType<typeof initJolt>>['SliderConstraint']>;
type HingeBinding={kind:'hinge';joint:CadJoint;motor:NativeHinge;angleRevision:number;angleRad:number;torqueNm?:number;velocityMode?:boolean};
type MotorBinding=HingeBinding|{kind:'slider';joint:CadJoint;motor:NativeSlider;velocityMode?:boolean};
type RetainedCompound={engine:unknown;tokens:string;inputs:PreparedCollision[];shape:NativeShape};
type PhysicsShapeCache={clear():void};
const retainedCompounds=new WeakMap<PhysicsShapeCache,Map<string,RetainedCompound>>();
declare const physicsDocumentBrand:unique symbol;
type PhysicsDocument={readonly [physicsDocumentBrand]:true};
type SeparatedHingeFrame={bodyA:string;bodyB:string;anchorA:Vec3;anchorB:Vec3;axisA:Vec3;axisB:Vec3;radiusB:number};
type HingeClearance={inputs:[string,PreparedCollision][];frames:ReadonlyMap<string,SeparatedHingeFrame>};
type MassInput={id:string;sourceSHA256:string;positionsLength:number;indicesLength:number;bounds:number[]};
type PreparedMass={
 inputs:MassInput[];
 massById:ReadonlyMap<string,MassProperties>;
 assemblyMass:ReadonlyMap<string,MassProperties>;
};
const physicsDocuments=new WeakMap<object,{
 document:CadDocument;geometryKey:string;hingeClearance?:HingeClearance;mass?:PreparedMass;
}>();
/** Retain a validated, private copy of the authored physics document. */
export function preparePhysicsDocument(input:CadDocument):PhysicsDocument{
 const document=validateDocument(input);
 const prepared=Object.freeze({}) as PhysicsDocument;
 physicsDocuments.set(prepared,{document,geometryKey:documentGeometryKey(document)});
 return prepared;
}
/** Owns one native reference per retained compound for a parked simulation. */
export function createPhysicsShapeCache():PhysicsShapeCache{
 const entries=new Map<string,RetainedCompound>();
 const cache={
  clear(){
   for(const {shape} of entries.values())shape.Release();
   entries.clear();
  },
 };
 retainedCompounds.set(cache,entries);
 return cache;
}
const rotate=(point:number[],rotation:Vec3)=>{let [x,y,z]=point;for(let i=0;i<3;i++){const a=rotation[i]*Math.PI/180,c=Math.cos(a),s=Math.sin(a);if(i===0)[y,z]=[c*y-s*z,s*y+c*z];if(i===1)[x,z]=[c*x+s*z,-s*x+c*z];if(i===2)[x,y]=[c*x-s*y,s*x+c*y];}return [x,y,z];};
export const solverRates=Object.freeze([200,400,800,1600]);

/** Evaluated geometry is baked in world-space mm; body poses are deltas to that
 * geometry. SI conversion happens once, at this boundary. Fixed steps, 200 Hz by default. */
export async function createPhysicsWorld(document:CadDocument|PhysicsDocument,result:GeometryResult,prepared:ReadonlyMap<string,PreparedCollision>,options:{J?:any;ground?:boolean;preferSimd?:boolean;mode?:'mechanism'|'rigid-preview';shapeCache?:PhysicsShapeCache;fixBase?:boolean;analytic?:boolean;gearIterations?:number;jointIterations?:number;solverHz?:number;smallRotations?:boolean}={}){
 // Jolt accepts a wide integer on ConstraintSettings, then stores the
 // override in eight bits on the live constraint (320 becomes 64).
 const {gearIterations,jointIterations,solverHz=200}=options;
 if(!solverRates.includes(solverHz))throw new RangeError(t`Invalid ${'solverHz'}`);
 if(options.smallRotations!==undefined&&typeof options.smallRotations!=='boolean')throw new RangeError(t`Invalid ${'smallRotations'}`);
 const dt=1/solverHz;
 if(jointIterations!==undefined&&(!Number.isInteger(jointIterations)||jointIterations<1||jointIterations>255))throw new RangeError(t`Invalid ${'jointIterations'}`);
 if(gearIterations!==undefined&&(!Number.isInteger(gearIterations)||gearIterations<1||gearIterations>255))throw new RangeError(t`Invalid ${'gearIterations'}`);
 const snapshot=physicsDocuments.get(document);
 const doc=snapshot?.document??validateDocument(document),sceneSettings=simulationSettings(doc);
 if(result.sourceKey!==(snapshot?.geometryKey??documentGeometryKey(doc)))throw new Error(t('Geometry is stale for this document'));
 const meshes=result.bodies.filter(b=>!b.reference&&!b.hole);if(!meshes.length)throw new Error(t('There are no physical solids to simulate'));if(meshes.length>256)throw new Error(t('Simulation budget is 256 bodies'));
 const fixedBase=options.fixBase?doc.roots.find(id=>!doc.nodes[id].reference&&doc.nodes[id].role!=='hole'):undefined;
 const qualifiedSources:string[]=[];
 for(const mesh of meshes){
  const p=prepared.get(mesh.id);
  if(!p||!await isQualifiedCollision(p)||p.certificate.sourceSHA256!==await geometryHash(mesh)
   ||p.certificate.relativeError>p.certificate.tolerance.volumeFraction
   ||p.certificate.boundsErrorMm>p.certificate.tolerance.boundsMm||!p.hulls.length||p.hulls.length>2048){
   throw new Error(t`${mesh.name}: qualified collision geometry is missing or stale`);
  }
  if(snapshot)qualifiedSources.push(p.certificate.sourceSHA256);
 }
 const gearBody=(j:CadJoint,partner:CadJoint)=>{const shared=[partner.bodyA,partner.bodyB];return shared.includes(j.bodyB)&&!shared.includes(j.bodyA)?j.bodyA:j.bodyB;};
 // A mesh between the hinge that turns a carrier and a hinge on that carrier (a planetary set's
 // turning carrier, `joint.gearMesh` pointing at `other`): ω(inner) = k · ω(carrier), each hinge
 // rate relative to its own body A.
 const carrierPair=(joint:CadJoint,other:CadJoint)=>other.bodyA===joint.bodyB?{carrier:joint,inner:other,k:joint.gearMesh!.ratio}:joint.bodyA===other.bodyB?{carrier:other,inner:joint,k:1/joint.gearMesh!.ratio}:undefined;
 // Gears coupled by a gear mesh are a qualified mechanical model.
 const meshedGears=new Set<string>();for(const joint of doc.joints??[]){const other=joint.gearMesh&&doc.joints!.find(j=>j.id===joint.gearMesh!.joint);if(!other)continue;const pair=carrierPair(joint,other);if(pair){meshedGears.add(pair.inner.bodyB);continue;}meshedGears.add(gearBody(joint,other));meshedGears.add(gearBody(other,joint));}
 if(options.mode!=='rigid-preview')for(const mesh of meshes){const intent=doc.nodes[mesh.id]?.physics?.intent??'rigid';if(intent!=='rigid'&&!(intent==='hinge'&&doc.joints?.some(j=>j.bodyA===mesh.id||j.bodyB===mesh.id))&&!(intent==='gear'&&meshedGears.has(mesh.id)))throw new Error(t`${mesh.name}: ${intent} needs a qualified mechanical model and mates. Choose rigid-preview explicitly to simulate only its rigid geometry.`);}
 if([...prepared.values()].reduce((sum,p)=>sum+p.hulls.length,0)>4096)throw new Error(t('Simulation scene exceeds the 4096-convex-piece budget'));
 const J=options.J??await loadPhysicsEngine(options.preferSimd??false);
 const settings=new J.JoltSettings();settings.mMaxBodies=512;settings.mMaxBodyPairs=Math.max(1024,meshes.length*meshes.length);settings.mMaxContactConstraints=8192;
 const pairs=new J.ObjectLayerPairFilterTable(2);pairs.EnableCollision(0,1);pairs.EnableCollision(1,1);
 const broad=new J.BroadPhaseLayerInterfaceTable(2,2);const staticLayer=new J.BroadPhaseLayer(0),dynamicLayer=new J.BroadPhaseLayer(1);broad.MapObjectToBroadPhaseLayer(0,staticLayer);broad.MapObjectToBroadPhaseLayer(1,dynamicLayer);J.destroy(staticLayer);J.destroy(dynamicLayer);
 settings.mObjectLayerPairFilter=pairs;settings.mBroadPhaseLayerInterface=broad;settings.mObjectVsBroadPhaseLayerFilter=new J.ObjectVsBroadPhaseLayerFilterTable(broad,2,pairs,2);
 const world=new J.JoltInterface(settings);J.destroy(settings);const system=world.GetPhysicsSystem(),bodies=system.GetBodyInterface();
 let gravityScale=1;
 function setGravity(scale:number){
  const g=new J.Vec3(...sceneSettings.gravity.map(v=>v*scale));
  system.SetGravity(g);J.destroy(g);
  gravityScale=scale;
 }
 setGravity(1);
 const bodyMass=new Map<string,number>();let grab:{id:string;local:number[];target:Vec3}|undefined;
 const quaternionPoint=(p:number[],q:number[])=>{const [x,y,z,w]=q,[a,b,c]=p,u=2*(y*c-z*b),v=2*(z*a-x*c),t=2*(x*b-y*a);return [a+w*u+y*t-z*v,b+w*v+z*u-x*t,c+w*t+x*v-y*u];};
 const ownedBodies:any[]=[],byId=new Map<string,any>(),constraints=new Map<string,any>();let disposed=false,elapsed=0,contactListener:any,partFilter:any;
 const motorBindings=new Map<string,MotorBinding>();
 const manualDriveOverride=new Set<string>();
 let rayQuery:ReturnType<typeof createRayQuery>|undefined;
 type BodyPoseSample={
  positionRevision:number;rotationRevision:number;positionM:Vec3;rotation:[number,number,number,number];
  preciseRotation?:number[];
 };
 const bodyPoseSamples=new Map<NativeBody,BodyPoseSample>();
 type SensorRay={bodyId:string;body:NativeBody;originMm:Vec3;direction:Vec3;rangeMm:number;source:number[];axis:number[];projected?:{revision:number;origin:Vec3;to:Vec3}};
 const sensorRays=new Map<string,SensorRay>();
 let poseRevision=0;
 // Body transforms stay fixed between native steps. Fetch each field only
 // when a consumer needs it, and keep samples private to the simulation.
 function bodyPoseSample(body:NativeBody){
  let sample=bodyPoseSamples.get(body);
  if(!sample){
   sample={positionRevision:-1,rotationRevision:-1,positionM:[0,0,0],rotation:[0,0,0,1]};
   bodyPoseSamples.set(body,sample);
  }
  return sample;
 }
 function currentPositionM(body:NativeBody,sample:BodyPoseSample){
  const {positionM}=sample;
  if(sample.positionRevision!==poseRevision){
   const p=body.GetPosition();
   positionM[0]=p.GetX();
   positionM[1]=p.GetY();
   positionM[2]=p.GetZ();
   sample.positionRevision=poseRevision;
  }
  return positionM;
 }
 function currentRotation(body:NativeBody,sample:BodyPoseSample){
  const {rotation}=sample;
  if(sample.rotationRevision!==poseRevision){
   const q=body.GetRotation();
   rotation[0]=q.GetX();
   rotation[1]=q.GetY();
   rotation[2]=q.GetZ();
   rotation[3]=q.GetW();
   sample.rotationRevision=poseRevision;
  }
  return rotation;
 }
 // The bundled solver can leave a body at exactly the old orientation
 // below a microradian per step, despite a nonzero solved angular velocity.
 // Opt in for slow drives. Sample each dynamic rigid assembly once per step.
 const tracked=options.smallRotations?new Map<NativeBody,BodyPoseSample>():undefined;
 let smallRotationSteps=0;
 function integrateSmallRotation(body:NativeBody,sample:BodyPoseSample){
  const precise=sample.preciseRotation;
  sample.preciseRotation=undefined;
  if(!body.IsActive())return;
  const v=body.GetAngularVelocity(),x=v.GetX()*dt,y=v.GetY()*dt,z=v.GetZ()*dt;
  const lengthSq=x*x+y*y+z*z;
  if(lengthSq<=1e-24||lengthSq>1e-12)return;
  // Leave native integration and position corrections untouched whenever
  // the solver changed even one quaternion component.
  const before=sample.rotation,q=body.GetRotation();
  if(q.GetX()!==before[0]||q.GetY()!==before[1]||q.GetZ()!==before[2]||q.GetW()!==before[3])return;
  // After a large turn, float rounding can bury each slow increment.
  // Reuse the unrounded orientation only while it describes this pose.
  const [a,b,c,d]=precise&&precise.every((n,index)=>Math.fround(n)===before[index])?precise:before;
  // World angular velocity multiplies on the left. The normalized first
  // order update has cubic angular error at most 1e-18 rad in this range.
  const i=a+(x*d+y*c-z*b)/2,j=b+(y*d+z*a-x*c)/2,k=c+(z*d+x*b-y*a)/2,w=d-(x*a+y*b+z*c)/2;
  const norm=Math.hypot(i,j,k,w);
  sample.preciseRotation=[i,j,k,w].map(value=>value/norm);
  const next=sample.preciseRotation.map(Math.fround);
  if(next.every((value,index)=>value===sample.rotation[index]))return;
  // The body interface expects the shape origin. Preserve the solved
  // centre of mass even for an offset shaft or a compound assembly.
  const local=body.GetShape().GetCenterOfMass();
  const offset=quaternionPoint([local.GetX(),local.GetY(),local.GetZ()],next);
  const center=body.GetCenterOfMassPosition();
  const position=new J.RVec3(center.GetX()-offset[0],center.GetY()-offset[1],center.GetZ()-offset[2]);
  const rotation=new J.Quat(...next);
  try{
   bodies.SetPositionAndRotation(body.GetID(),position,rotation,J.EActivation_DontActivate);
   smallRotationSteps++;
  }finally{J.destroy(position);J.destroy(rotation);}
 }
 function readHingeAngle(binding:HingeBinding){
  if(binding.angleRevision!==poseRevision){
   binding.angleRad=binding.motor.GetCurrentAngle();
   binding.angleRevision=poseRevision;
  }
  return binding.angleRad;
 }
 const actuatorFrames=new Map<string,{
  binding:MotorBinding;source:NativeBody;reactions:readonly (readonly [NativeBody,number])[];
  axis:number[];anchorM?:number[];impulseConfigured:boolean;
 }>();
 let impulseVector:any,impulsePoint:any;
 function actuatorFrame(id:string){
  const known=actuatorFrames.get(id);if(known)return known;
  const binding=motorBindings.get(id);if(!binding)throw new Error(t('Choose a hinge or slider actuator'));
  const {joint}=binding;
  const a=bodyForPose(joint.bodyA),b=bodyForPose(joint.bodyB);
  if(a===b)throw new Error(t('Actuator bodies belong to the same rigid assembly'));
  const authored=doc.nodes[joint.bodyA].transform,axis=rotate(joint.axisA,authored.rotation);
  const anchorM=rotate(joint.anchorA.map((v,i)=>v*authored.scale[i]),authored.rotation).map((v,i)=>(v+authored.position[i])*.001);
  const reactions=([[a,-1],[b,1]] as const).filter(([body])=>!body.IsStatic());
  const result={binding,source:a,reactions,axis,anchorM,impulseConfigured:false};
  actuatorFrames.set(id,result);
  return result;
 }

 const enableVelocityMotor=(binding:MotorBinding)=>{
  if(binding.velocityMode)return;
  binding.motor.SetMotorState(J.EMotorState_Velocity);
  binding.velocityMode=true;
  const actuator=actuatorFrames.get(binding.joint.id);
  if(actuator)actuator.impulseConfigured=false;
 };
 const passiveSprings=new Map<string,()=>void>();
 const disableMotor=(binding:MotorBinding)=>{
  const id=binding.joint.id,restore=passiveSprings.get(id);
  if(restore&&manualDriveOverride.has(id))restore();
  else binding.motor.SetMotorState(J.EMotorState_Off);
  binding.velocityMode=false;
 };
 function setHingeTorque(binding:HingeBinding,torqueNm:number){
  if(binding.torqueNm===torqueNm)return;
  const settings=binding.motor.GetMotorSettings();
  settings.mMinTorqueLimit=-torqueNm;
  settings.mMaxTorqueLimit=torqueNm;
  binding.torqueNm=torqueNm;
 }

 // Fixed mates describe one rigid body, not a stiff chain of tiny solver
 // bodies. Keep every source ID as an alias of the common world-space pose.
 const fixedParent=new Map(meshes.map(m=>[m.id,m.id]));const fixedRoot=(id:string):string=>{const parent=fixedParent.get(id)!;if(parent===id)return id;const root=fixedRoot(parent);fixedParent.set(id,root);return root;};
 for(const joint of doc.joints??[])if(joint.kind==='fixed')fixedParent.set(fixedRoot(joint.bodyB),fixedRoot(joint.bodyA));
 const assemblies=new Map<string,typeof meshes>();for(const mesh of meshes){const root=fixedRoot(mesh.id);if(!assemblies.has(root))assemblies.set(root,[]);assemblies.get(root)!.push(mesh);}
 const hasNoneCollision=[...assemblies.values()].some(members=>members.every(m=>doc.nodes[m.id].physics?.collisionMode==='none'));
 const group=new J.GroupFilterTable(Math.max(1,assemblies.size+(hasNoneCollision?1:0))),bodyIndex=new Map<string,number>(),meshIndex=new Map(meshes.map((m,i)=>[m.id,i]));[...assemblies.values()].forEach((members,index)=>members.forEach(m=>bodyIndex.set(m.id,index)));const groundIndex=assemblies.size;if(hasNoneCollision)bodyIndex.set('ground',groundIndex);
 // The document owns the densities and fixed mates. The current source bytes
 // were checked above. Bounds also affect the numerical integration origin.
 const massInputs=snapshot?meshes.map((mesh,i)=>({
  id:mesh.id,sourceSHA256:qualifiedSources[i],
  positionsLength:mesh.positions.length,indicesLength:mesh.indices.length,
  bounds:[...mesh.bounds.min,...mesh.bounds.max],
 })):undefined;
 const priorMass=snapshot?.mass;
 const sameMassInputs=priorMass&&massInputs&&priorMass.inputs.length===massInputs.length
  &&massInputs.every(({id,sourceSHA256,positionsLength,indicesLength,bounds},i)=>{
   const prior=priorMass.inputs[i];
   return prior.id===id&&prior.sourceSHA256===sourceSHA256
    &&prior.positionsLength===positionsLength&&prior.indicesLength===indicesLength
    &&prior.bounds.length===bounds.length&&bounds.every((value,axis)=>Object.is(value,prior.bounds[axis]));
  });
 const massById=sameMassInputs?priorMass.massById:new Map(meshes.map(mesh=>{
  const node=doc.nodes[mesh.id],physics=node.physics??defaultPartPhysics();
  return [mesh.id,applyMassOverride(solidMassProperties(mesh,physics.densityKgM3),physics.massOverride,node.transform)];
 }));
 const assemblyMass=sameMassInputs?priorMass.assemblyMass:new Map([...assemblies].map(([id,members])=>[
  id,combineMassProperties(members.map(mesh=>massById.get(mesh.id)!)),
 ]));
 if(snapshot&&massInputs&&!sameMassInputs)snapshot.mass={inputs:massInputs,massById,assemblyMass};
 const pairKey=(a:string,b:string)=>a<b?a+'\0'+b:b+'\0'+a;
 // A gear mesh constraint replaces tooth contact between the two gears.
 for(const joint of doc.joints??[]){const other=joint.gearMesh&&doc.joints!.find(j=>j.id===joint.gearMesh!.joint);if(other&&!carrierPair(joint,other))group.DisableCollision(bodyIndex.get(gearBody(joint,other))!,bodyIndex.get(gearBody(other,joint))!);}
 for(const joint of doc.joints??[]){
  const disableJointed=sceneSettings.ignoreJointedCollisions===true
   ?joint.collideConnected!==true
   :sceneSettings.ignoreJointedCollisions===false
    ?joint.collideConnected===false
    :(joint.collideConnected===false||(assemblies.get(fixedRoot(joint.bodyA))!.length===1&&assemblies.get(fixedRoot(joint.bodyB))!.length===1));
  if(disableJointed)group.DisableCollision(bodyIndex.get(joint.bodyA)!,bodyIndex.get(joint.bodyB)!);
 }
 // Explicit user-authored collision pair exclusions (document version 80).
 for(const [a,b]of sceneSettings.collisionExclusions??[]){
  const ia=bodyIndex.get(a),ib=bodyIndex.get(b);
  if(ia!==undefined&&ib!==undefined&&ia!==ib)group.DisableCollision(ia,ib);
 }
 // Assemblies whose members all have collisionMode === 'none' never collide with anything, including ground.
 for(const members of assemblies.values()){
  if(members.every(m=>doc.nodes[m.id].physics?.collisionMode==='none')){
   const idx=bodyIndex.get(members[0].id)!;
   // Jolt GroupFilterTable uses a strict upper-triangular bit table (inSubGroup1 !== inSubGroup2).
   for(let other=0;other<=groundIndex;other++)if(other!==idx)group.DisableCollision(idx,other);
  }
 }
 // Authored robot mode: connector limits control internal travel. Loose objects
 // and ground remain independent collision participants.
 if(sceneSettings.selfCollisions===false){const parent=new Map(meshes.map(mesh=>[mesh.id,mesh.id]));const root=(id:string):string=>{const p=parent.get(id)!;if(p===id)return id;const r=root(p);parent.set(id,r);return r;};for(const joint of doc.joints??[])parent.set(root(joint.bodyB),root(joint.bodyA));const links=[...assemblies.keys()];for(let i=0;i<links.length;i++)for(let j=i+1;j<links.length;j++)if(root(links[i])===root(links[j]))group.DisableCollision(bodyIndex.get(links[i])!,bodyIndex.get(links[j])!);}
 // Serial position axes can have very different inertias. Give
 // their joint rows enough iterations to converge instead of injecting a
 // new velocity correction into an under-solved chain on every 5 ms tick.
 // Independent motors and contact iterations keep their existing settings.
 const servoParents=new Map([...assemblies.keys()].map(id=>[id,id]));
 const servoRoot=(id:string):string=>{const p=servoParents.get(id)!;if(p===id)return id;const r=servoRoot(p);servoParents.set(id,r);return r;};
 const servoComponent=(id:string)=>servoRoot(fixedRoot(id));
 for(const joint of doc.joints??[])servoParents.set(servoComponent(joint.bodyB),servoComponent(joint.bodyA));
 // The wider search helps two fast sliders handle loose stock. Count
 // sliders in each mechanism, so independent single-axis rigs cannot
 // turn it on for one another.
 const normalPredictionM=.0001;
 const wideComponents=new Set<string>(),looseStock=new Set<string>();
 if(sceneSettings.selfCollisions===false&&doc.joints){
  const oneSlider=new Set<string>();
  for(const joint of doc.joints){
   if(joint.kind!=='slider')continue;
   const component=servoComponent(joint.bodyA);
   if(oneSlider.has(component))wideComponents.add(component);
   else oneSlider.add(component);
  }
  if(wideComponents.size){
   const linked=new Set(doc.joints.flatMap(j=>[j.bodyA,j.bodyB]));
   for(const {id} of meshes){
    const physics=doc.nodes[id].physics;
    if(!linked.has(id)&&id!==fixedBase&&physics?.motion!=='static'&&physics?.collisionMode!=='none')looseStock.add(id);
   }
  }
 }
 const widePrediction=looseStock.size>0;
 const predictionRoles=new Map<number,'mechanism'|'stock'>();
 const tuning=new J.PhysicsSettings();
 tuning.mDeterministicSimulation=true;tuning.mUseBodyPairContactCache=false;tuning.mAllowSleeping=false;
 tuning.mManifoldTolerance=.00001;tuning.mContactPointPreserveLambdaMaxDistSq=.00000001;
 tuning.mPenetrationSlop=.00002;tuning.mSpeculativeContactDistance=widePrediction ? .002 : normalPredictionM;
 tuning.mMinVelocityForRestitution=.1;tuning.mNumVelocitySteps=20;tuning.mNumPositionSteps=8;
 system.SetPhysicsSettings(tuning);J.destroy(tuning);
 const positionAxes=(doc.joints??[]).filter(j=>j.kind==='hinge'&&j.limits);
 const serialComponents=new Set(positionAxes.filter(a=>positionAxes.some(b=>a.id!==b.id&&fixedRoot(a.bodyB)===fixedRoot(b.bodyA))).map(j=>servoComponent(j.bodyA)));
 const tunedComponents=new Set<string>();
 const tuneSerialServo=(bodyId:string)=>{const component=servoComponent(bodyId);if(!serialComponents.has(component)||tunedComponents.has(component))return;tunedComponents.add(component);
  const axes=positionAxes.filter(j=>servoComponent(j.bodyA)===component).length,iterations=jointIterations??Math.min(255,80*axes);
  for(const joint of doc.joints??[])if(servoComponent(joint.bodyA)===component){
   constraints.get(joint.id)?.SetNumVelocityStepsOverride(iterations);
   // Serial tuning can override a neighbor that was already driven by impulses.
   const actuator=actuatorFrames.get(joint.id);
   if(actuator)actuator.impulseConfigured=false;
  }
 };
 function computeHingeClearance(){
  const originalExcluded=new Set((doc.joints??[]).map(j=>pairKey(j.bodyA,j.bodyB)));
  const frames=new Map<string,SeparatedHingeFrame>();
  const members=(root:string)=>assemblies.get(root)!.map(mesh=>({id:mesh.id,hulls:prepared.get(mesh.id)!.hulls}));
  for(const joint of doc.joints??[]){
   if(joint.kind!=='hinge'||joint.collideConnected===false)continue;
   const a=fixedRoot(joint.bodyA),b=fixedRoot(joint.bodyB),key=pairKey(a,b);
   if(a===b||frames.has(key))continue;
   const left=members(a),right=members(b);
   if(left.length===1&&right.length===1)continue;
   const tr=doc.nodes[joint.bodyA].transform,tb=doc.nodes[joint.bodyB].transform;
   const anchor=rotate(joint.anchorA.map((v,i)=>v*tr.scale[i]),tr.rotation).map((v,i)=>v+tr.position[i]) as Vec3;
   const axis=rotate(joint.axisA,tr.rotation) as Vec3;
   const otherAnchor=rotate(joint.anchorB.map((v,i)=>v*tb.scale[i]),tb.rotation).map((v,i)=>v+tb.position[i]) as Vec3;
   const otherAxis=rotate(joint.axisB,tb.rotation) as Vec3;
   // Even a small axis skew can move distant features beyond their clearance.
   const margin=hingeFrameSeparationMargin([...left,...right].flatMap(m=>m.hulls),anchor,axis,otherAnchor,otherAxis);
   if(margin===undefined||!hingeMembersSeparated(left,right,anchor,axis,(x,y)=>originalExcluded.has(pairKey(x,y)),margin))continue;
   let radiusB=0;
   for(const member of right)for(const hull of member.hulls)for(let i=0;i<hull.positions.length;i+=3){
    radiusB=Math.max(radiusB,Math.hypot(otherAnchor[0]-hull.positions[i],otherAnchor[1]-hull.positions[i+1],otherAnchor[2]-hull.positions[i+2]));
   }
   frames.set(key,{bodyA:a,bodyB:b,anchorA:anchor,anchorB:otherAnchor,axisA:axis,axisB:otherAxis,radiusB});
  }
  return frames;
 }
 // The validated document is private. Reuse its authored clearance only
 // with the same qualified hulls, after the fresh hash checks above.
 const priorClearance=snapshot?.hingeClearance;
 const reuseClearance=priorClearance&&priorClearance.inputs.length===meshes.length
  &&meshes.every((mesh,i)=>priorClearance.inputs[i][0]===mesh.id&&priorClearance.inputs[i][1]===prepared.get(mesh.id));
 const separatedFrames=reuseClearance?priorClearance.frames:computeHingeClearance();
 if(snapshot&&!reuseClearance)snapshot.hingeClearance={inputs:meshes.map(mesh=>[mesh.id,prepared.get(mesh.id)!]),frames:separatedFrames};
 const separatedHingePairs=new Set(separatedFrames.keys());
 for(const frame of separatedFrames.values())group.DisableCollision(bodyIndex.get(frame.bodyA)!,bodyIndex.get(frame.bodyB)!);
 const restoreSeparatedPair=(key:string)=>{if(!separatedHingePairs.delete(key))return;const frame=separatedFrames.get(key)!;if(sceneSettings.selfCollisions!==false)group.EnableCollision(bodyIndex.get(frame.bodyA)!,bodyIndex.get(frame.bodyB)!);};
 const invalidateSeparatedPairs=(id:string)=>{const body=byId.get(id);for(const[key,frame]of separatedFrames)if(byId.get(frame.bodyA)===body||byId.get(frame.bodyB)===body)restoreSeparatedPair(key);};
 const currentHingeFrame=(id:string,anchor:Vec3,axis:Vec3)=>{
  const body=bodyForPose(id),sample=bodyPoseSample(body);
  const position=currentPositionM(body,sample),rotation=currentRotation(body,sample);
  const point=quaternionPoint(anchor,rotation);
  return {
   anchor:[
    point[0]+1000*position[0],
    point[1]+1000*position[1],
    point[2]+1000*position[2],
   ] as Vec3,
   axis:quaternionPoint(axis,rotation) as Vec3,
  };
 };
 const checkSeparatedFrames=()=>{
  if(!separatedHingePairs.size)return;
  for(const key of separatedHingePairs){
   const frame=separatedFrames.get(key)!;
   const a=currentHingeFrame(frame.bodyA,frame.anchorA,frame.axisA);
   const b=currentHingeFrame(frame.bodyB,frame.anchorB,frame.axisB);
   // This is sampled drift protection, not an arbitrary-force CCD guarantee.
   // External impulse/velocity/drag APIs invalidate before mutating the body.
   if(hingeFrameDriftBound(a.anchor,a.axis,b.anchor,b.axis,frame.radiusB)>=.249)restoreSeparatedPair(key);
  }
 };
 const usePartMaterials=assemblies.size<meshes.length;
 const materialByToken=usePartMaterials?meshes.map(mesh=>doc.nodes[mesh.id].physics??defaultPartPhysics()):[];
 // A body keeps its shape and material for the lifetime of this world.
 // Cache the native float defaults and keep the authored leaf values for mixing.
 const contactBodies=new Map<number,{compound?:any;friction:number;restitution:number}>();
 const inertia:ReturnType<typeof restoreBodyMass>[]=[];
 const add=(shape:any,id:string,motion:'dynamic'|'static',properties:any,mass?:ReturnType<typeof solidMassProperties>)=>{
  const pos=new J.RVec3(0,0,0),q=new J.Quat(0,0,0,1);const bc=new J.BodyCreationSettings(shape,pos,q,motion==='static'?J.EMotionType_Static:J.EMotionType_Dynamic,motion==='static'?0:1);J.destroy(pos);J.destroy(q);
  bc.mFriction=properties.friction;bc.mRestitution=properties.restitution;bc.mLinearDamping=0;bc.mAngularDamping=0;
  if(bodyIndex.has(id)){const cg=new J.CollisionGroup(group,0,bodyIndex.get(id));bc.mCollisionGroup=cg;J.destroy(cg);}
  try{
   const dynamic=motion==='dynamic';
   if(dynamic)bc.mMotionQuality=J.EMotionQuality_LinearCast;
   const scale=mass&&dynamic?setBodyMass(J,bc,mass):1;
   const body=bodies.CreateBody(bc);
   if(!body)throw new Error(t('Jolt body allocation failed'));
   // Restore mass before activation or joint construction. A rejected
   // body has not entered the world's owned list yet.
   try{
    if(mass&&dynamic)inertia.push(restoreBodyMass(body.GetMotionProperties(),mass,scale,id));
   }catch(error){bodies.DestroyBody(body.GetID());throw error;}
   bodies.AddBody(body.GetID(),dynamic?J.EActivation_Activate:J.EActivation_DontActivate);
   ownedBodies.push(body);byId.set(id,body);
   if(tracked&&!body.IsStatic())tracked.set(body,bodyPoseSample(body));
   if(mass)bodyMass.set(id,mass.massKg);
   if(widePrediction&&dynamic){
    if(looseStock.has(id))predictionRoles.set(J.getPointer(body),'stock');
    else if(assemblies.has(id)&&wideComponents.has(servoComponent(id)))predictionRoles.set(J.getPointer(body),'mechanism');
   }
   if(usePartMaterials)contactBodies.set(J.getPointer(body),{
    compound:meshIndex.has(id)?body.GetShape():undefined,
    friction:body.GetFriction(),restitution:body.GetRestitution(),
   });
  }finally{J.destroy(bc);}
 };
 function dispose(){if(disposed)return;disposed=true;rayQuery?.dispose();rayQuery=undefined;bodyPoseSamples.clear();tracked?.clear();sensorRays.clear();motorBindings.clear();for(const c of constraints.values()){system.RemoveConstraint(c);c.Release();}for(const body of ownedBodies){bodies.RemoveBody(body.GetID());bodies.DestroyBody(body.GetID());}J.destroy(world);if(impulseVector)J.destroy(impulseVector);if(impulsePoint)J.destroy(impulsePoint);if(contactListener)J.destroy(contactListener);if(partFilter)J.destroy(partFilter);}
 let scratchVertex:any,scratchPosition:any,scratchRotation:any;
 function createCompound(members:typeof meshes):NativeShape{
  const compound=new J.StaticCompoundShapeSettings();
  try{
   let addedAny=false;
   for(const mesh of members){
    const mode=doc.nodes[mesh.id].physics?.collisionMode??'compound';
    if(mode==='none')continue;
    const token=meshIndex.get(mesh.id)!+1;
    scratchVertex??=new J.Vec3(0,0,0);
    scratchPosition??=new J.Vec3(0,0,0);
    scratchRotation??=new J.Quat(0,0,0,1);
    if(options.analytic&&mode==='compound'){
     const shape=analyticContact(mesh,prepared.get(mesh.id)!);
     if(shape){
      const {axis,h,radius,center,kind}=shape;
      const native=kind==='cylinder'?new J.CylinderShapeSettings(h*.001,radius*.001,0):new J.CapsuleShapeSettings(h*.001,radius*.001);
      native.mUserData=token;
      const s=Math.SQRT1_2,q=axis===1?undefined:axis===0?new J.Quat(0,0,-s,s):new J.Quat(s,0,0,s);
      scratchPosition.Set(center[0]*.001,center[1]*.001,center[2]*.001);
      try{compound.AddShape(scratchPosition,q??scratchRotation,native,token);}finally{if(q)J.destroy(q);}
      addedAny=true;continue;
     }
    }
    if(mode==='box'){
     const min=mesh.bounds.min,max=mesh.bounds.max;
     const center=min.map((v,k)=>(v+max[k])/2),half=max.map((v,k)=>Math.max(1e-4,(v-min[k])*.0005));
     scratchVertex.Set(half[0],half[1],half[2]);
     const box=new J.BoxShapeSettings(scratchVertex,Math.min(.0005,Math.min(...half)*.1));
     box.mUserData=token;
     scratchPosition.Set(center[0]*.001,center[1]*.001,center[2]*.001);
     compound.AddShape(scratchPosition,scratchRotation,box,token);
     addedAny=true;
     continue;
    }
    if(mode==='convex-hull'){
     const hulls=prepared.get(mesh.id)!.hulls;
     const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
     const rawPoints:number[]=[];
     for(const hull of hulls)for(let k=0;k<hull.positions.length;k++){
      const value=hull.positions[k],axis=k%3;
      min[axis]=Math.min(min[axis],value);max[axis]=Math.max(max[axis],value);
      rawPoints.push(value);
     }
     const center=min.map((v,k)=>(v+max[k])/2),sizes=max.map((v,k)=>v-min[k]),extent=Math.max(...sizes);
     const spans=conditionedSpans(sizes);
     const leaf=new J.ConvexHullShapeSettings();
     leaf.mUserData=token;
     leaf.mMaxConvexRadius=Math.min(.02,.1*Math.min(...sizes))/extent;
     leaf.mHullTolerance=Math.min(.005,prepared.get(mesh.id)!.certificate.tolerance.boundsMm/extent/4);
     const points=leaf.mPoints;
     const totalVerts=rawPoints.length/3,stride=Math.max(1,Math.ceil(totalVerts/64));
     for(let v=0;v<totalVerts;v+=stride){
      const k=v*3;
      scratchVertex.Set((rawPoints[k]-center[0])/spans[0],(rawPoints[k+1]-center[1])/spans[1],(rawPoints[k+2]-center[2])/spans[2]);
      points.push_back(scratchVertex);
     }
     scratchVertex.Set(spans[0]*.001,spans[1]*.001,spans[2]*.001);
     const scaled=new J.ScaledShapeSettings(leaf,scratchVertex);
     scratchPosition.Set(center[0]*.001,center[1]*.001,center[2]*.001);
     compound.AddShape(scratchPosition,scratchRotation,scaled,token);
     addedAny=true;
     continue;
    }
    for(const hull of prepared.get(mesh.id)!.hulls){
     const positions=hull.positions;
     if(positions.length<12||positions.length>192)throw new Error(t('Collision hull violates the solver budget'));
     const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
     for(let k=0;k<positions.length;k++){
      const value=positions[k],axis=k%3;
      if(!Number.isFinite(value))throw new Error(t('Collision hull violates the solver budget'));
      min[axis]=Math.min(min[axis],value);
      max[axis]=Math.max(max[axis],value);
     }
     const center=min.map((v,k)=>(v+max[k])/2),sizes=max.map((v,k)=>v-min[k]),extent=Math.max(...sizes);
     const spans=conditionedSpans(sizes);
     const leaf=new J.ConvexHullShapeSettings();
     leaf.mUserData=token;
     leaf.mMaxConvexRadius=Math.min(.02,.1*Math.min(...sizes))/extent;
     leaf.mHullTolerance=Math.min(.005,prepared.get(mesh.id)!.certificate.tolerance.boundsMm/extent/4);
     const points=leaf.mPoints;
     for(let k=0;k<positions.length;k+=3){
      scratchVertex.Set((positions[k]-center[0])/spans[0],(positions[k+1]-center[1])/spans[1],(positions[k+2]-center[2])/spans[2]);
      points.push_back(scratchVertex);
     }
     scratchVertex.Set(spans[0]*.001,spans[1]*.001,spans[2]*.001);
     const scaled=new J.ScaledShapeSettings(leaf,scratchVertex);
     scratchPosition.Set(center[0]*.001,center[1]*.001,center[2]*.001);
     compound.AddShape(scratchPosition,scratchRotation,scaled,token);
     addedAny=true;
    }
   }
   if(!addedAny){
    // All members are collisionMode === 'none'; attach a minimal non-colliding placeholder (filtered out via GroupFilterTable).
    scratchVertex??=new J.Vec3(0,0,0);scratchPosition??=new J.Vec3(0,0,0);scratchRotation??=new J.Quat(0,0,0,1);
    scratchVertex.Set(.001,.001,.001);
    const placeholder=new J.BoxShapeSettings(scratchVertex,.0001);
    scratchPosition.Set(0,0,0);
    compound.AddShape(scratchPosition,scratchRotation,placeholder,0);
   }
   const created=compound.Create();
   try{
    if(created.HasError())throw new Error(created.GetError().c_str());
    const shape=created.Get() as NativeShape;
    shape.AddRef();
    return shape;
   }finally{created.Clear();}
  }finally{J.destroy(compound);}
 }
 const cache=options.shapeCache&&retainedCompounds.get(options.shapeCache);
 try {
  if(options.ground??sceneSettings.ground){const ext=new J.Vec3(2,2,.005),shape=new J.BoxShape(ext,.0001);J.destroy(ext);add(shape,'ground','static',{friction:sceneSettings.groundFriction,restitution:sceneSettings.groundRestitution});const p=new J.RVec3(0,0,-.005);bodies.SetPosition(byId.get('ground').GetID(),p,J.EActivation_DontActivate);J.destroy(p);}
  for(const [id,members]of assemblies){
   const properties=doc.nodes[members[0].id].physics??defaultPartPhysics(),motion=members.some(m=>m.id===fixedBase||doc.nodes[m.id].physics?.motion==='static')?'static':'dynamic',mass=assemblyMass.get(id)!;
   const tokens=(options.analytic?'analytic:':'')+members.map(mesh=>`${meshIndex.get(mesh.id)!+1}:${doc.nodes[mesh.id].physics?.collisionMode??'compound'}`).join(',');
   const inputs=members.map(mesh=>prepared.get(mesh.id)!);
   const prior=cache?.get(id);
   const matches=prior&&prior.engine===J&&prior.tokens===tokens&&prior.inputs.length===inputs.length
    &&prior.inputs.every((input,i)=>input===inputs[i]);
   const shape=matches?prior.shape:createCompound(members);
   if(cache&&!matches){
    prior?.shape.Release();
    cache.set(id,{engine:J,tokens,inputs,shape});
   }
   try{
    const center=shape.GetCenterOfMass(),shift=new J.Vec3(mass.centerM[0]-center.GetX(),mass.centerM[1]-center.GetY(),mass.centerM[2]-center.GetZ());
    const corrected=new J.OffsetCenterOfMassShape(shape,shift);
    J.destroy(shift);
    add(corrected,id,motion,properties,mass);
   }finally{if(!cache)shape.Release();}
   const body=byId.get(id);
   if(new Set(members.map(m=>{const p=doc.nodes[m.id].physics??defaultPartPhysics();return p.friction+':'+p.restitution;})).size>1)body.SetUseManifoldReduction(false);
   for(const mesh of members){byId.set(mesh.id,body);bodyMass.set(mesh.id,mass.massKg);}
  }
  if(usePartMaterials){
   // Filter original mate pairs before narrow-phase and CCD work. A late
   // contact rejection still performs expensive shaft/bore collision queries.
   partFilter=new J.PartPairSimShapeFilter();for(const mesh of meshes){const token=meshIndex.get(mesh.id)!+1;partFilter.SetColliderPart(byId.get(mesh.id).GetID(),token,token);}const paired=new Set<string>();
   for(const joint of doc.joints??[]){const a=fixedRoot(joint.bodyA),b=fixedRoot(joint.bodyB);if(a===b)continue;const key=pairKey(a,b),bodyA=byId.get(a).GetID(),bodyB=byId.get(b).GetID();if(!paired.has(key)){partFilter.AddBodyPair(bodyA,bodyB,false);paired.add(key);}partFilter.AddPartPair(bodyA,bodyB,meshIndex.get(joint.bodyA)!+1,meshIndex.get(joint.bodyB)!+1);}system.SetSimShapeFilter(partFilter);
  }
  if(usePartMaterials||widePrediction){
   contactListener=new J.ContactListenerJS();
   contactListener.OnContactValidate=(a:number,b:number,_base:number,result:number)=>{
    if(!widePrediction)return J.ValidateResult_AcceptAllContactsForThisBodyPair;
    const left=predictionRoles.get(a),right=predictionRoles.get(b);
    if((left==='mechanism'&&right==='stock')||(left==='stock'&&right==='mechanism')){
     return J.ValidateResult_AcceptAllContactsForThisBodyPair;
    }
    // Discrete results report negative penetration for separated shapes.
    // CCD hit depths are nonnegative. Check every narrow-pair candidate
    // because one compound can have both touching and separated leaves.
    const {mPenetrationDepth}=J.wrapPointer(result,J.CollideShapeResult);
    return mPenetrationDepth<-normalPredictionM?J.ValidateResult_RejectContact:J.ValidateResult_AcceptContact;
   };
   const material=(pointer:number,subShape:any)=>{
    const body=contactBodies.get(pointer)!;
    if(!body.compound)return body;
    const token=body.compound.GetSubShapeUserData(subShape);
    return materialByToken[token-1]??body;
   };
   const contact=(a:number,b:number,manifold:number,settings:number)=>{
    if(!usePartMaterials)return;
    const m=J.wrapPointer(manifold,J.ContactManifold);
    const p=material(a,m.mSubShapeID1),q=material(b,m.mSubShapeID2);
    const s=J.wrapPointer(settings,J.ContactSettings);
    s.mCombinedFriction=Math.sqrt(p.friction*q.friction);
    s.mCombinedRestitution=Math.max(p.restitution,q.restitution);
   };
   contactListener.OnContactAdded=contact;contactListener.OnContactPersisted=contact;contactListener.OnContactRemoved=()=>{};system.SetContactListener(contactListener);
  }
  for(const joint of doc.joints??[]){
   const a=byId.get(joint.bodyA),b=byId.get(joint.bodyB);if(!a||!b)throw new Error(t('Joint references a missing body'));
   const frame=(id:string,anchor:Vec3,axis:Vec3)=>{const t=doc.nodes[id].transform;const p=rotate(anchor.map((v,i)=>v*t.scale[i]),t.rotation).map((v,i)=>(v+t.position[i])*.001);const z=rotate(axis,t.rotation),seed=Math.abs(z[0])<.9?[1,0,0]:[0,1,0],dot=z.reduce((s,v,i)=>s+v*seed[i],0),n=seed.map((v,i)=>v-dot*z[i]),len=Math.hypot(...n);return {p,z,n:n.map(v=>v/len)};};
   const fa=frame(joint.bodyA,joint.anchorA,joint.axisA),fb=frame(joint.bodyB,joint.anchorB,joint.axisB);if(Math.hypot(...fa.p.map((v,i)=>v-fb.p[i]))>.0001||Math.abs(fa.z.reduce((s,v,i)=>s+v*fb.z[i],0)-1)>.0001)throw new Error(t('Joint frames are misaligned after editing. Repair the assembly before simulating.'));
   if(joint.kind==='fixed')continue;
   if(a===b)throw new Error(t('A moving joint cannot connect parts in the same rigid assembly'));
   const cs=joint.kind==='hinge'?new J.HingeConstraintSettings():joint.kind==='slider'?new J.SliderConstraintSettings():joint.kind==='pivot'?new J.SwingTwistConstraintSettings():new J.FixedConstraintSettings();cs.mSpace=J.EConstraintSpace_WorldSpace;const temporaries:any[]=[];const point=(p:number[])=>{const v=new J.RVec3(...p);temporaries.push(v);return v;};const vector=(p:number[])=>{const v=new J.Vec3(...p);temporaries.push(v);return v;};if(joint.kind==='pivot'){cs.mPosition1=point(fa.p);cs.mPosition2=point(fb.p);}else{cs.mPoint1=point(fa.p);cs.mPoint2=point(fb.p);}
   if(joint.kind==='hinge'){cs.mHingeAxis1=vector(fa.z);cs.mHingeAxis2=vector(fb.z);cs.mNormalAxis1=vector(fa.n);cs.mNormalAxis2=vector(fb.n);if(joint.limits){cs.mLimitsMin=joint.limits[0];cs.mLimitsMax=joint.limits[1];}}else if(joint.kind==='slider'){cs.mAutoDetectPoint=false;cs.mSliderAxis1=vector(fa.z);cs.mSliderAxis2=vector(fb.z);cs.mNormalAxis1=vector(fa.n);cs.mNormalAxis2=vector(fb.n);if(joint.limits){cs.mLimitsMin=joint.limits[0]*.001;cs.mLimitsMax=joint.limits[1]*.001;}}
   else if(joint.kind==='pivot'){cs.mTwistAxis1=vector(fa.z);cs.mTwistAxis2=vector(fb.z);cs.mPlaneAxis1=vector(fa.n);cs.mPlaneAxis2=vector(fb.n);cs.mSwingType=J.ESwingType_Cone;cs.mNormalHalfConeAngle=joint.coneAngle??Math.PI;cs.mPlaneHalfConeAngle=joint.coneAngle??Math.PI;cs.mTwistMinAngle=-Math.PI;cs.mTwistMaxAngle=Math.PI;}
   else{cs.mAutoDetectPoint=false;cs.mAxisX1=vector(fa.z);cs.mAxisX2=vector(fb.z);cs.mAxisY1=vector(fa.n);cs.mAxisY2=vector(fb.n);}
   // Proven separated pairs reserve 0.25 mm for positional constraint drift.
   // Extra iterations improve loaded-hinge accuracy within that reserve.
   if(joint.kind==='hinge'&&separatedHingePairs.has(pairKey(fixedRoot(joint.bodyA),fixedRoot(joint.bodyB))))cs.mNumPositionStepsOverride=40;
   // Long driven chains can move faster than the default solve converges.
   // Preserve the interactive defaults and any stricter clearance override.
   if(jointIterations!==undefined){
    cs.mNumVelocityStepsOverride=jointIterations;
    cs.mNumPositionStepsOverride=Math.max(cs.mNumPositionStepsOverride,Math.min(jointIterations,80));
   }
   const constraint=cs.Create(a,b);constraint.AddRef();system.AddConstraint(constraint);constraints.set(joint.id,constraint);temporaries.forEach(v=>J.destroy(v));J.destroy(cs);
   if(joint.kind==='hinge')motorBindings.set(joint.id,{kind:'hinge',joint,motor:J.castObject(constraint,J.HingeConstraint),angleRevision:-1,angleRad:0});
   else if(joint.kind==='slider')motorBindings.set(joint.id,{kind:'slider',joint,motor:J.castObject(constraint,J.SliderConstraint)});
  }
  // Angular coupling about axes on a fixed frame. Jolt imposes
  // omega1 + ratio * omega2 = 0 in the respective axis directions.
  function coupleAxes(id:string,first:NativeBody,second:NativeBody,a:number[],b:number[],ratio:number){
   const gs=new J.GearConstraintSettings(),a1=new J.Vec3(...a),a2=new J.Vec3(...b);
   try{
    gs.mSpace=J.EConstraintSpace_WorldSpace;gs.mHingeAxis1=a1;gs.mHingeAxis2=a2;gs.mRatio=ratio;
    if(gearIterations!==undefined)gs.mNumVelocityStepsOverride=gearIterations;
    const coupling=gs.Create(first,second);
    coupling.AddRef();system.AddConstraint(coupling);constraints.set(`gear-mesh:${id}`,coupling);
   }finally{J.destroy(a1);J.destroy(a2);J.destroy(gs);}
  }
  // Ideal tooth contact at the pitch point between two hinged gears (fork's
  // GearMeshConstraint): the reaction loads both axles, and the ratio holds
  // relative to each hinge frame. The gear is the hinge body not shared with
  // the partner hinge (bodyB when both or neither are shared).
  for(const joint of doc.joints??[]){
   if(joint.kind!=='hinge'||!joint.gearMesh)continue;const other=doc.joints!.find(j=>j.id===joint.gearMesh!.joint);if(other?.kind!=='hinge')throw new Error(t('Invalid gear mesh'));
   // A turning carrier on a fixed body: with the carrier P, its hinge axis c, the inner hinge's
   // gear X and axis a, (ω_X − ω_P)·a = k · ω_P·c. Over parallel axes (a·c = s = ±1) that is
   // ω_X·a − (s + k) · ω_P·c = 0, Jolt's gear constraint ω1·a1 + r · ω2·a2 = 0 with r = −(s + k).
   const pair=carrierPair(joint,other);
   if(pair){
    const {carrier,inner,k}=pair,base=byId.get(fixedRoot(carrier.bodyA)),plate=byId.get(fixedRoot(carrier.bodyB)),gear=byId.get(fixedRoot(inner.bodyB));
    if(!base.IsStatic())throw new Error(t('A gear mesh on a turning carrier can be simulated only when the carrier turns on a fixed body'));
    const worldAxis=(j:CadJoint)=>{const v=rotate(j.axisA,doc.nodes[j.bodyA].transform.rotation),n=Math.hypot(...v);return v.map(x=>x/n);};
    const c=worldAxis(carrier),a=worldAxis(inner),dot=a.reduce((sum,v,i)=>sum+v*c[i],0);
    if(Math.abs(Math.abs(dot)-1)>1e-6)throw new Error(t('A gear mesh on a turning carrier needs hinge axes parallel to the carrier\'s'));
    if(gear===plate)throw new Error(t('Meshing gears must be separate moving bodies'));
    coupleAxes(joint.id,gear,plate,a,c,-(Math.sign(dot)+k));
    continue;
   }
   const side=(j:CadJoint,partner:CadJoint)=>{const id=gearBody(j,partner),gearIsA=id===j.bodyA&&id!==j.bodyB,tr=doc.nodes[id].transform,anchor=gearIsA?j.anchorA:j.anchorB,axis=gearIsA?j.axisA:j.axisB;
    return {body:byId.get(fixedRoot(id)),frame:byId.get(gearIsA?j.bodyB:j.bodyA),point:rotate(anchor.map((v,i)=>v*tr.scale[i]),tr.rotation).map((v,i)=>(v+tr.position[i])*.001),axis:rotate(axis,tr.rotation).map(v=>gearIsA?-v:v)};};
   const g1=side(joint,other),g2=side(other,joint);if(g1.body===g2.body)throw new Error(t('Meshing gears must be separate moving bodies'));
   const dot=(a:number[],b:number[])=>a.reduce((sum,v,i)=>sum+v*b[i],0);
   const d=dot(g1.axis,g2.axis),denom=1-d*d;
   const delta=g2.point.map((v,i)=>v-g1.point[i]);
   // Coaxial reduction (e.g. sun to carrier) has no finite tooth
   // contact between the two hinge centres. Use the specified speed
   // ratio on grounded axes, including axially separated bearings.
   const along=dot(delta,g1.axis);
   if(denom<1e-12&&Math.hypot(...delta.map((v,i)=>v-along*g1.axis[i]))<1e-8
      &&g1.frame.IsStatic()&&g2.frame.IsStatic()){
    coupleAxes(joint.id,g2.body,g1.body,g2.axis,g1.axis,-joint.gearMesh.ratio);
    continue;
   }
   const ms=new J.GearMeshConstraintSettings(),p1=new J.RVec3(...g1.point),a1=new J.Vec3(...g1.axis),p2=new J.RVec3(...g2.point),a2=new J.Vec3(...g2.axis);
   ms.mSpace=J.EConstraintSpace_WorldSpace;ms.mPoint1=p1;ms.mHingeAxis1=a1;ms.mPoint2=p2;ms.mHingeAxis2=a2;ms.mRatio=joint.gearMesh.ratio;ms.mNumVelocityStepsOverride=gearIterations??30;ms.mNumPositionStepsOverride=10;
   // The fork computes the contact for parallel shafts only. For bevel
   // gears the intersection of both pitch planes in the plane of the
   // shafts gives the working point. Hinge anchors locate the pitch planes.
   if(denom>1e-8){
    const scale=dot(delta,g2.axis)/denom;
    const contact=g1.point.map((v,i)=>v+scale*(g2.axis[i]-d*g1.axis[i]));
    // On skew shafts, split the common normal in proportion to pitch radii.
    const [x,y,z]=g1.axis,[u,v,w]=g2.axis,normal=[y*w-z*v,z*u-x*w,x*v-y*u];
    const ratio=Math.abs(joint.gearMesh.ratio),offset=dot(delta,normal)*ratio/(denom*(1+ratio));
    const point=new J.RVec3(...contact.map((v,i)=>v+normal[i]*offset));
    ms.mContactPoint=point;J.destroy(point);
   }
   const mesh=J.castObject(ms.Create(g1.body,g2.body),J.GearMeshConstraint);[p1,a1,p2,a2].forEach(v=>J.destroy(v));J.destroy(ms);mesh.AddRef();system.AddConstraint(mesh);mesh.SetConstraints(constraints.get(joint.id),constraints.get(other.id));constraints.set(`gear-mesh:${joint.id}`,mesh);
  }
  // Project authored per-part velocities onto the rigid component, preserving
  // linear and angular momentum instead of letting the last alias win.
  for(const [id,members]of assemblies){const body=byId.get(id);if(body.IsStatic())continue;if(members.some(m=>[...(doc.nodes[m.id].physics?.initialVelocityMmS??[]),...(doc.nodes[m.id].physics?.initialAngularVelocityDps??[])].some(v=>v!==0)))invalidateSeparatedPairs(id);const mass=assemblyMass.get(id)!,momentum=[0,0,0],angular=[0,0,0];
   for(const mesh of members){const p=doc.nodes[mesh.id].physics,part=massById.get(mesh.id)!,v=(p?.initialVelocityMmS??[0,0,0]).map(x=>x*.001),w=(p?.initialAngularVelocityDps??[0,0,0]).map(x=>x*Math.PI/180),r=part.centerM.map((x,i)=>x-mass.centerM[i]),linear=v.map(x=>x*part.massKg);for(let i=0;i<3;i++){momentum[i]+=linear[i];angular[i]+=part.inertiaKgM2[i].reduce((sum,value,j)=>sum+value*w[j],0)+r[(i+1)%3]*linear[(i+2)%3]-r[(i+2)%3]*linear[(i+1)%3];}}
   const [[a,b,c],[d,e,f],[g,h,i]]=mass.inertiaKgM2,det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g),inverse=[[e*i-f*h,c*h-b*i,b*f-c*e],[f*g-d*i,a*i-c*g,c*d-a*f],[d*h-e*g,b*g-a*h,a*e-b*d]],linear=new J.Vec3(...momentum.map(v=>v/mass.massKg)),angularVelocity=new J.Vec3(...inverse.map(row=>row.reduce((sum,v,j)=>sum+v*angular[j],0)/det));bodies.SetLinearVelocity(body.GetID(),linear);bodies.SetAngularVelocity(body.GetID(),angularVelocity);J.destroy(linear);J.destroy(angularVelocity);
  }
  system.OptimizeBroadPhase();
 }catch(e){dispose();throw e;}
 finally{
  if(scratchVertex)J.destroy(scratchVertex);
  if(scratchPosition)J.destroy(scratchPosition);
  if(scratchRotation)J.destroy(scratchRotation);
 }
 const sourceCenterM=(id:string)=>{const body=byId.get(id),part=massById.get(id);if(!part){const p=body.GetCenterOfMassPosition();return [p.GetX(),p.GetY(),p.GetZ()];}const p=body.GetPosition(),q=body.GetRotation();return quaternionPoint(part.centerM,[q.GetX(),q.GetY(),q.GetZ(),q.GetW()]).map((v,i)=>v+[p.GetX(),p.GetY(),p.GetZ()][i]);};
 let previewCount=0;
 function spawnPreview(id:string,positionMm:Vec3,velocityMmS:Vec3,sizeMm:number,kind:'sphere'|'box'){
  if(disposed||byId.has(id)||!/^preview-[a-zA-Z0-9_-]+$/.test(id)||previewCount>=32||!Number.isFinite(sizeMm)||sizeMm<1||sizeMm>50||[...positionMm,...velocityMmS].length!==6||positionMm.some(v=>!Number.isFinite(v)||Math.abs(v)>10000)||velocityMmS.some(v=>!Number.isFinite(v)||Math.abs(v)>10000))throw new Error(t('Invalid preview ball or preview budget exceeded'));
  const radius=sizeMm*.001,volumeM3=kind==='sphere'?4*Math.PI*radius**3/3:(2*radius)**3,massKg=volumeM3*1050,inertia=kind==='sphere'?.4*massKg*radius**2:massKg*(2*radius)**2/6;
  const extent=kind==='box'?new J.Vec3(radius,radius,radius):undefined,shape=extent?new J.BoxShape(extent,Math.min(.0001,radius/10)):new J.SphereShape(radius);if(extent)J.destroy(extent);
  add(shape,id,'dynamic',{friction:.4,restitution:.45},{massKg,volumeM3,centerM:[0,0,0],inertiaKgM2:[[inertia,0,0],[0,inertia,0],[0,0,inertia]]});previewCount++;
  const body=byId.get(id),p=new J.RVec3(...positionMm.map(v=>v*.001)),v=new J.Vec3(...velocityMmS.map(v=>v*.001));bodies.SetPosition(body.GetID(),p,J.EActivation_Activate);bodies.SetLinearVelocity(body.GetID(),v);J.destroy(p);J.destroy(v);
 }
 function createRayQuery(){
   const owned:object[]=[];
   const keep=<T extends object>(value:T)=>{owned.push(value);return value;};
   const dispose=()=>{for(let i=owned.length-1;i>=0;i--)J.destroy(owned[i]);};
   try{
    const ray=keep(new J.RRayCast()),origin=ray.mOrigin,direction=ray.mDirection;
    const settings=keep(new J.RayCastSettings()),collector=keep(new J.CastRayClosestHitCollisionCollector());
    const permissive=keep(new J.ObjectVsBroadPhaseLayerFilterJS());permissive.ShouldCollide=()=>true;
    const broadFilter=keep(new J.DefaultBroadPhaseLayerFilter(permissive,0));
    const objectFilter=keep(new J.ObjectLayerFilterJS());objectFilter.ShouldCollide=()=>true;
    const bodyFilter=keep(new J.BodyFilter()),ignoredBodies=keep(new J.IgnoreMultipleBodiesFilter());
    const shapeFilter=keep(new J.ShapeFilter()),query=system.GetNarrowPhaseQuery();
    let lastIgnored:NativeBody|undefined;
    return {collector,dispose,cast(from:Vec3,to:Vec3,ignored?:NativeBody){
     origin.Set(from[0]*.001,from[1]*.001,from[2]*.001);
     direction.Set((to[0]-from[0])*.001,(to[1]-from[1])*.001,(to[2]-from[2])*.001);
     if(ignored&&ignored!==lastIgnored){
      ignoredBodies.Clear();ignoredBodies.IgnoreBody(ignored.GetID());lastIgnored=ignored;
     }
     collector.Reset();
     query.CastRay(ray,settings,collector,broadFilter,objectFilter,ignored?ignoredBodies:bodyFilter,shapeFilter);
    }};
   }catch(error){dispose();throw error;}
 }

 function castRay(fromMm:Vec3,toMm:Vec3,ignoreBodyId?:string,includeBody=true){
   if(disposed||![...fromMm,...toMm].every(Number.isFinite))throw new Error(t('Invalid physics state or ray'));
   // Queries are synchronous. Reset the collector and reuse its native storage.
   const query=rayQuery??=createRayQuery();
   query.cast(fromMm,toMm,ignoreBodyId===undefined?undefined:byId.get(ignoreBodyId));
   if(!query.collector.HadHit())return null;
   const hit=query.collector.mHit,fraction=hit.mFraction;
   if(!includeBody)return {bodyId:undefined,fraction};
   const index=hit.mBodyID.GetIndexAndSequenceNumber(),entry=[...byId].find(([,body])=>body.GetID().GetIndexAndSequenceNumber()===index),member=entry?meshes[entry[1].GetShape().GetSubShapeUserData(hit.mSubShapeID2)-1]:undefined;
   return {bodyId:member?.id??entry?.[0],fraction};
 }

 function sameRayVector(a:Vec3,b:Vec3){
   return a.length===b.length&&Object.is(a[0],b[0])&&Object.is(a[1],b[1])&&Object.is(a[2],b[2]);
 }

 function prepareSensorRay(id:string,originMm:Vec3,direction:Vec3,rangeMm:number,sensorId?:string):SensorRay{
   const node=doc.nodes[id],body=byId.get(id);
   if(disposed||!node||!body)throw new Error(t('Invalid body sensor ray'));
   const previous=sensorId===undefined?undefined:sensorRays.get(sensorId);
   if(previous&&previous.bodyId===id&&previous.body===body&&previous.rangeMm===rangeMm
    &&sameRayVector(previous.originMm,originMm)&&sameRayVector(previous.direction,direction))return previous;
   if(![...originMm,...direction,rangeMm].every(Number.isFinite)||rangeMm<=0||rangeMm>100000||Math.hypot(...direction)<1e-9){
    throw new Error(t('Invalid body sensor ray'));
   }
   const local=originMm.map((value,i)=>value*node.transform.scale[i]);
   const source=rotate(local,node.transform.rotation).map((value,i)=>value+node.transform.position[i]);
   const ray:SensorRay={bodyId:id,body,originMm,direction,rangeMm,source,axis:rotate(direction,node.transform.rotation)};
   if(sensorId!==undefined&&originMm.length===3&&direction.length===3){
    // The worker accepts at most 32 rays per command. Bound retention even
    // if a caller replaces its sensor IDs between commands.
    if(!previous&&sensorRays.size===32)sensorRays.delete(sensorRays.keys().next().value!);
    ray.originMm=[...originMm];ray.direction=[...direction];
    sensorRays.set(sensorId,ray);
   }
   return ray;
 }

 function bodyRayEndpoints(id:string,originMm:Vec3,direction:Vec3,rangeMm:number,sensorId?:string){
   const ray=prepareSensorRay(id,originMm,direction,rangeMm,sensorId);
   if(ray.projected?.revision===poseRevision)return ray.projected;
   const {body}=ray,sample=bodyPoseSample(body);
   const position=currentPositionM(body,sample),quaternion=currentRotation(body,sample);
   const origin=quaternionPoint(ray.source,quaternion).map((value,i)=>value+position[i]*1000) as Vec3;
   const axis=quaternionPoint(ray.axis,quaternion),length=Math.hypot(...axis);
   const to=origin.map((value,i)=>value+axis[i]/length*rangeMm) as Vec3;
   return ray.projected={revision:poseRevision,origin,to};
 }

 function bodyForPose(id:string):NativeBody{
  const body=byId.get(id);
  if(!body)throw new Error(t('Unknown physics body'));
  return body;
 }
 function readPose(body:NativeBody){
  const sample=bodyPoseSample(body);
  return {
   positionMm:currentPositionM(body,sample).map(value=>value*1000),
   quaternion:currentRotation(body,sample).slice(),
  };
 }

 const activeSpringJoints=(doc.joints??[]).filter(j=>(j.kind==='hinge'||j.kind==='slider')&&j.spring);
 // A passive spring can share the native position constraint with
 // contacts and loads, so its stiffness survives the implicit solve.
 // A commanded motor needs that slot itself and keeps the separate
 // spring impulse below.
 for(const joint of activeSpringJoints){
  const binding=motorBindings.get(joint.id),spring=joint.spring!;
  if(!binding||!spring.stiffness)continue;
  const ms=binding.motor.GetMotorSettings(),settings=ms.mSpringSettings;
  const {mMinForceLimit,mMaxForceLimit,mMinTorqueLimit,mMaxTorqueLimit}=ms;
  settings.mMode=J.ESpringMode_StiffnessAndDamping;
  settings.mStiffness=spring.stiffness;
  settings.mDamping=spring.damping;
  const rest=spring.rest??0;
  if(binding.kind==='hinge')binding.motor.SetTargetAngle(rest);
  else binding.motor.SetTargetPosition(rest*.001);
  // A released motor must not leave its last effort limit on the spring.
  const restore=()=>{
   const limits=binding.motor.GetMotorSettings();
   if(binding.kind==='hinge'){
    limits.mMinTorqueLimit=mMinTorqueLimit;
    limits.mMaxTorqueLimit=mMaxTorqueLimit;
    binding.torqueNm=undefined;
   }else{
    limits.mMinForceLimit=mMinForceLimit;
    limits.mMaxForceLimit=mMaxForceLimit;
   }
   binding.motor.SetMotorState(J.EMotorState_Position);
  };
  passiveSprings.set(joint.id,restore);
  if(!joint.drive)restore();
 }
 const activeDriveJoints=(doc.joints??[]).filter(j=>(j.kind==='hinge'||j.kind==='slider')&&j.drive);
 function applyEffortImpulse(id:string,impulse:number){
  if(!impulse)return;
  const actuator=actuatorFrame(id);
  const {binding,source,reactions,axis:authoredAxis,anchorM}=actuator;
  const {joint}=binding;
  const sample=bodyPoseSample(source),q=currentRotation(source,sample);
  const [x,y,z]=quaternionPoint(authoredAxis,q).map(v=>v*impulse);
  impulseVector??=new J.Vec3(0,0,0);
  if(joint.kind==='slider'){
   const origin=currentPositionM(source,sample),offset=quaternionPoint(anchorM!,q);
   impulsePoint??=new J.RVec3(0,0,0);
   impulsePoint.Set(offset[0]+origin[0],offset[1]+origin[1],offset[2]+origin[2]);
  }
  for(const [body,sign]of reactions){
   impulseVector.Set(x*sign,y*sign,z*sign);
   if(joint.kind==='hinge')body.AddAngularImpulse(impulseVector);else body.AddImpulse(impulseVector,impulsePoint);
   bodies.ActivateBody(body.GetID());
  }
 }
 function effectiveJointInertia(joint:CadJoint,axis:number[],anchorM:number[]|undefined){
  let invEff=0;
  for(const id of [joint.bodyA,joint.bodyB]){
   const body=bodyForPose(id);
   if(body.IsStatic())continue;
   const mp=body.GetMotionProperties();
   const invM=mp.GetInverseMass();
   if(!(invM>0))continue;
   if(joint.kind==='slider'){
    invEff+=invM;
   }else{
    // Query Jolt's actual world-space inverse inertia (which includes Jolt's internal minimum-inertia clamp).
    const invI=body.GetInverseInertia();
    let invAxis=0;
    for(let col=0;col<3;col++){
     const c=invI.GetColumn3(col);
     invAxis+=axis[col]*(c.GetX()*axis[0]+c.GetY()*axis[1]+c.GetZ()*axis[2]);
    }
    let iAxis=invAxis>1e-12?1/invAxis:1;
    if(anchorM){
     const com=body.GetCenterOfMassPosition();
     const rx=com.GetX()-anchorM[0],ry=com.GetY()-anchorM[1],rz=com.GetZ()-anchorM[2];
     const cx=ry*axis[2]-rz*axis[1],cy=rz*axis[0]-rx*axis[2],cz=rx*axis[1]-ry*axis[0];
     iAxis+=(1/invM)*(cx*cx+cy*cy+cz*cz);
    }
    invEff+=1/Math.max(1e-9,iAxis);
   }
  }
  return invEff>0?1/invEff:1;
 }
 function applyJointSpringsAndDrives(dt:number){
  for(const joint of activeSpringJoints){
   const binding=motorBindings.get(joint.id),spring=joint.spring;if(!binding||!spring)continue;
   if(spring.stiffness&&!binding.velocityMode&&(!joint.drive||manualDriveOverride.has(joint.id)))continue;
   const actuator=actuatorFrame(joint.id),sample=bodyPoseSample(actuator.source),qRot=currentRotation(actuator.source,sample);
   const axis=quaternionPoint(actuator.axis,qRot);
   const a=bodyForPose(joint.bodyA),b=bodyForPose(joint.bodyB);
   const srcOrigin=currentPositionM(actuator.source,sample);
   const worldAnchor=actuator.anchorM?quaternionPoint(actuator.anchorM,qRot).map((v,i)=>v+srcOrigin[i]):undefined;
   const mEff=effectiveJointInertia(joint,axis,worldAnchor);
   const denom=1+(spring.damping*dt+spring.stiffness*dt*dt)/mEff;
   if(binding.kind==='hinge'){
    const pos=readHingeAngle(binding),rest=spring.rest??0;
    // Copy components before the second Jolt getter, which reuses a shared WASM Vec3 buffer.
    const wa=a.GetAngularVelocity(),wax=wa.GetX(),way=wa.GetY(),waz=wa.GetZ();
    const wb=b.GetAngularVelocity(),wbx=wb.GetX(),wby=wb.GetY(),wbz=wb.GetZ();
    const vel=(wbx-wax)*axis[0]+(wby-way)*axis[1]+(wbz-waz)*axis[2];
    const torque=-spring.stiffness*(pos-rest)-spring.damping*vel;
    applyEffortImpulse(joint.id,Math.max(-10,Math.min(10,(torque*dt)/denom)));
   }else{
    const posM=binding.motor.GetCurrentPosition(),restM=(spring.rest??0)*.001;
    const va=a.GetLinearVelocity(),vax=va.GetX(),vay=va.GetY(),vaz=va.GetZ();
    const vb=b.GetLinearVelocity(),vbx=vb.GetX(),vby=vb.GetY(),vbz=vb.GetZ();
    const vel=(vbx-vax)*axis[0]+(vby-vay)*axis[1]+(vbz-vaz)*axis[2];
    const force=-spring.stiffness*(posM-restM)-spring.damping*vel;
    applyEffortImpulse(joint.id,Math.max(-50,Math.min(50,(force*dt)/denom)));
   }
  }
  for(const joint of activeDriveJoints){
   if(manualDriveOverride.has(joint.id))continue;
   const binding=motorBindings.get(joint.id),drive=joint.drive;if(!binding||!drive)continue;
   const target=evaluateJointProfile(drive.profile,elapsed);
   if(binding.kind==='hinge'){
    if(drive.mode==='velocity'){
     setHingeTorque(binding,drive.maxEffort);
     binding.motor.SetTargetAngularVelocity(Math.max(-20,Math.min(20,target)));
     enableVelocityMotor(binding);
    }else if(drive.mode==='position'){
     const error=target-readHingeAngle(binding);
     setHingeTorque(binding,drive.maxEffort);
     binding.motor.SetTargetAngularVelocity(Math.max(-Math.PI*5/3,Math.min(Math.PI*5/3,error*12)));
     enableVelocityMotor(binding);
    }else{
     disableMotor(binding);
     applyEffortImpulse(joint.id,Math.max(-drive.maxEffort,Math.min(drive.maxEffort,target))*dt);
    }
   }else{
    if(drive.mode==='velocity'){
     const ms=binding.motor.GetMotorSettings();ms.mMinForceLimit=-drive.maxEffort;ms.mMaxForceLimit=drive.maxEffort;
     binding.motor.SetTargetVelocity(Math.max(-1,Math.min(1,target*.001)));
     enableVelocityMotor(binding);
    }else if(drive.mode==='position'){
     const errorM=target*.001-binding.motor.GetCurrentPosition();
     const ms=binding.motor.GetMotorSettings();ms.mMinForceLimit=-drive.maxEffort;ms.mMaxForceLimit=drive.maxEffort;
     binding.motor.SetTargetVelocity(Math.max(-1,Math.min(1,errorM*12)));
     enableVelocityMotor(binding);
    }else{
     disableMotor(binding);
     applyEffortImpulse(joint.id,Math.max(-drive.maxEffort,Math.min(drive.maxEffort,target))*dt);
    }
   }
  }
 }

 return {
  grabBody(id:string,pointMm:Vec3,targetMm:Vec3){const body=byId.get(id);if(disposed||!body||body.IsStatic())throw new Error(t('Choose a dynamic body to drag'));if([...pointMm,...targetMm].length!==6||[...pointMm,...targetMm].some(v=>!Number.isFinite(v)||Math.abs(v)>10000))throw new Error(t('Invalid drag point'));invalidateSeparatedPairs(id);if(grab?.id===id){grab.target=[...targetMm];return;}const p=body.GetPosition(),q=body.GetRotation();grab={id,local:quaternionPoint(pointMm.map((v,i)=>v*.001-[p.GetX(),p.GetY(),p.GetZ()][i]),[-q.GetX(),-q.GetY(),-q.GetZ(),q.GetW()]),target:[...targetMm]};},
  releaseGrab(){grab=undefined;},
  spawnSphere(id:string,positionMm:Vec3,velocityMmS:Vec3,radiusMm=6){spawnPreview(id,positionMm,velocityMmS,radiusMm,'sphere');},
  spawnBox(id:string,positionMm:Vec3,velocityMmS:Vec3,halfSizeMm=6){spawnPreview(id,positionMm,velocityMmS,halfSizeMm,'box');},
  solverHz,
  step(seconds=dt){
   if(disposed)throw new Error(t('Physics world was disposed'));
   const substeps=Math.round(seconds*solverHz);
   if(!Number.isFinite(seconds)||substeps<1||seconds>.1||Math.abs(seconds*solverHz-substeps)>1e-8){
    throw new Error(t`Step must be a positive multiple of 1/${solverHz} s, at most 0.1 s`);
   }
   // The last substep already checked the current poses. External edits
   // that may break clearance restore collision filtering for affected pairs.
   if(substeps>0&&elapsed===0)checkSeparatedFrames();
   for(let i=0;i<substeps;i++){
    if(grab){const body=byId.get(grab.id),p=body.GetPosition(),q=body.GetRotation(),point=quaternionPoint(grab.local,[q.GetX(),q.GetY(),q.GetZ(),q.GetW()]).map((v,i)=>v+[p.GetX(),p.GetY(),p.GetZ()][i]),at=new J.RVec3(...point),velocity=bodies.GetPointVelocity(body.GetID(),at),speed=[velocity.GetX(),velocity.GetY(),velocity.GetZ()],acceleration=point.map((v,i)=>400*(grab!.target[i]*.001-v)-40*speed[i]),length=Math.hypot(...acceleration),force=new J.Vec3(...acceleration.map(v=>v*Math.min(1,100/Math.max(1e-9,length))*bodyMass.get(grab!.id)!));body.AddForce(force,at);bodies.ActivateBody(body.GetID());J.destroy(force);J.destroy(at);}
    if(activeSpringJoints.length||activeDriveJoints.length)applyJointSpringsAndDrives(dt);
    // Clearance must sample the new pose after every substep, even in a batch.
    if(tracked)for(const [body,sample] of tracked)currentRotation(body,sample);
    poseRevision++;
    world.Step(dt,1);
    if(tracked)for(const [body,sample] of tracked)integrateSmallRotation(body,sample);
    elapsed+=dt;checkSeparatedFrames();
   }
  },
  get time(){return elapsed;},
  get smallRotationSteps(){return smallRotationSteps;},
  inertiaReport(){return inertia.map(row=>({...row,principalKgM2:[...row.principalKgM2]}));},
  get rigidBodyCount(){return assemblies.size+previewCount;},
  get separatedHingePairCount(){return separatedHingePairs.size;},
  pose(id:string){if(disposed)throw new Error(t('Physics world was disposed'));return readPose(bodyForPose(id));},
  /** Preserve input order and give every part its own writable pose arrays. */
  poses(ids:readonly string[]){
   if(disposed)throw new Error(t('Physics world was disposed'));
   return ids.map(id=>({id,...readPose(bodyForPose(id))}));
  },
  angularVelocity(id:string){if(disposed)throw new Error(t('Physics world was disposed'));const body=byId.get(id);if(!body)throw new Error(t('Unknown physics body'));const v=body.GetAngularVelocity();return [v.GetX(),v.GetY(),v.GetZ()];},
  setAngularVelocity(id:string,velocityRadS:Vec3){if(disposed||!velocityRadS.every(Number.isFinite))throw new Error(t('Invalid physics state or velocity'));const body=byId.get(id);if(!body)throw new Error(t('Unknown physics body'));if(body.IsStatic())throw new Error(t('A fixed body cannot be thrown'));invalidateSeparatedPairs(id);const point=new J.RVec3(...sourceCenterM(id)),previous=bodies.GetPointVelocity(body.GetID(),point),center=body.GetCenterOfMassPosition(),r=sourceCenterM(id).map((v,i)=>v-[center.GetX(),center.GetY(),center.GetZ()][i]),prior=[previous.GetX(),previous.GetY(),previous.GetZ()],linear=new J.Vec3(...prior.map((v,i)=>v-velocityRadS[(i+1)%3]*r[(i+2)%3]+velocityRadS[(i+2)%3]*r[(i+1)%3])),angular=new J.Vec3(...velocityRadS);bodies.SetLinearVelocity(body.GetID(),linear);bodies.SetAngularVelocity(body.GetID(),angular);bodies.ActivateBody(body.GetID());J.destroy(point);J.destroy(linear);J.destroy(angular);},
  geometryBoundsMm(id:string){if(disposed)throw new Error(t('Physics world was disposed'));const body=byId.get(id),mesh=meshes.find(m=>m.id===id);if(!body||!mesh)throw new Error(t('Unknown physics body'));const p=body.GetPosition(),q=body.GetRotation(),x=q.GetX(),y=q.GetY(),z=q.GetZ(),w=q.GetW(),translation=[p.GetX()*1000,p.GetY()*1000,p.GetZ()*1000],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<mesh.positions.length;i+=3){const a=mesh.positions[i],b=mesh.positions[i+1],c=mesh.positions[i+2],u=2*(y*c-z*b),v=2*(z*a-x*c),t=2*(x*b-y*a),rotated=[a+w*u+y*t-z*v,b+w*v+z*u-x*t,c+w*t+x*v-y*u];for(let j=0;j<3;j++){const value=rotated[j]+translation[j];min[j]=Math.min(min[j],value);max[j]=Math.max(max[j],value);}}return {min,max};},
  boundsMm(id:string){if(disposed)throw new Error(t('Physics world was disposed'));const body=byId.get(id);if(!body)throw new Error(t('Unknown physics body'));const original=prepared.get(id);if(original&&assemblies.get(fixedRoot(id))!.length>1){const p=body.GetPosition(),q=body.GetRotation(),rotation=[q.GetX(),q.GetY(),q.GetZ(),q.GetW()],position=[p.GetX()*1000,p.GetY()*1000,p.GetZ()*1000],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(const hull of original.hulls)for(let i=0;i<hull.positions.length;i+=3){const point=quaternionPoint(Array.from(hull.positions.subarray(i,i+3)),rotation);for(let axis=0;axis<3;axis++){const v=point[axis]+position[axis];min[axis]=Math.min(min[axis],v);max[axis]=Math.max(max[axis],v);}}return {min,max};}const box=body.GetWorldSpaceBounds();return {min:[box.mMin.GetX()*1000,box.mMin.GetY()*1000,box.mMin.GetZ()*1000],max:[box.mMax.GetX()*1000,box.mMax.GetY()*1000,box.mMax.GetZ()*1000]};},
  raycast(fromMm:Vec3,toMm:Vec3){return castRay(fromMm,toMm);},
  /** Reject invalid sensor input before a coupled command changes the world. */
  validateBodyRay(id:string,originMm:Vec3,direction:Vec3,rangeMm:number,sensorId?:string){
   const {origin,to}=bodyRayEndpoints(id,originMm,direction,rangeMm,sensorId);
   if(![...origin,...to].every(Number.isFinite))throw new Error(t('Invalid physics state or ray'));
  },
  /** Sample an ideal single ray carried by a body, ignoring its complete rigid assembly. */
  bodyRay(id:string,originMm:Vec3,direction:Vec3,rangeMm:number,sensorId?:string){
   const {origin,to}=bodyRayEndpoints(id,originMm,direction,rangeMm,sensorId);
   const hit=castRay(origin,to,id,false);return hit?hit.fraction*rangeMm:null;
  },
  linearVelocityMmS(id:string){if(disposed)throw new Error(t('Physics world was disposed'));const body=byId.get(id);if(!body)throw new Error(t('Unknown physics body'));const point=new J.RVec3(...sourceCenterM(id)),v=bodies.GetPointVelocity(body.GetID(),point);const velocity=[v.GetX()*1000,v.GetY()*1000,v.GetZ()*1000];J.destroy(point);return velocity;},
  setLinearVelocity(id:string,velocityMmS:Vec3){if(disposed||velocityMmS.length!==3||velocityMmS.some(v=>!Number.isFinite(v)||Math.abs(v)>10000))throw new Error(t('Invalid initial body velocity'));const body=byId.get(id);if(!body)throw new Error(t('Unknown physics body'));if(body.IsStatic())throw new Error(t('A fixed body cannot be thrown'));invalidateSeparatedPairs(id);const center=body.GetCenterOfMassPosition(),r=sourceCenterM(id).map((v,i)=>v-[center.GetX(),center.GetY(),center.GetZ()][i]),angular=body.GetAngularVelocity(),w=[angular.GetX(),angular.GetY(),angular.GetZ()],v=new J.Vec3(...velocityMmS.map((v,i)=>v*.001-w[(i+1)%3]*r[(i+2)%3]+w[(i+2)%3]*r[(i+1)%3]));bodies.SetLinearVelocity(body.GetID(),v);bodies.ActivateBody(body.GetID());J.destroy(v);},
  /** Scale the authored gravity for a staged load transfer in this world only. */
  setGravityScale(scale:number){
   if(disposed||!Number.isFinite(scale)||scale<0||scale>1)throw new Error(t`Invalid ${'gravityScale'}`);
   if(scale!==gravityScale)setGravity(scale);
  },
  /** World force at a world point for the next solver step only. */
  applyForce(id:string,forceN:Vec3,pointMm:Vec3){
   if(disposed||forceN.length!==3||forceN.some(v=>!Number.isFinite(v)||Math.abs(v)>20000)||
      pointMm.length!==3||pointMm.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6))throw new Error(t`Invalid ${'force'}`);
   const body=bodyForPose(id);
   if(body.IsStatic())throw new Error(t`Invalid ${'force.body'}`);
   impulseVector??=new J.Vec3(0,0,0);
   impulsePoint??=new J.RVec3(0,0,0);
   impulseVector.Set(forceN[0],forceN[1],forceN[2]);
   impulsePoint.Set(pointMm[0]*.001,pointMm[1]*.001,pointMm[2]*.001);
   body.AddForce(impulseVector,impulsePoint);
   bodies.ActivateBody(body.GetID());
  },
  /** Free velocity after the accumulated world forces, before constraint
   * reactions. A ratio above one risks Jolt clipping the applied load. */
  forceStepRatios(id:string){
   if(disposed)throw new Error(t('Physics world was disposed'));
   const body=bodyForPose(id);
   if(body.IsStatic())throw new Error(t`Invalid ${'force.body'}`);
   // Native getters can share temporary WASM buffers. Copy immediately.
   const copy=(v:{GetX():number;GetY():number;GetZ():number})=>[v.GetX(),v.GetY(),v.GetZ()];
   const mp=body.GetMotionProperties(),invMass=mp.GetInverseMass();
   const force=copy(body.GetAccumulatedForce()),torque=copy(body.GetAccumulatedTorque());
   const linear=copy(body.GetLinearVelocity()),angular=copy(body.GetAngularVelocity());
   const invI=body.GetInverseInertia();
   for(let i=0;i<3;i++){
    linear[i]+=(force[i]*invMass+gravityScale*sceneSettings.gravity[i])/solverHz;
    const column=copy(invI.GetColumn3(i));
    for(let k=0;k<3;k++)angular[k]+=column[k]*torque[i]/solverHz;
   }
   return {linear:Math.hypot(...linear)/mp.GetMaxLinearVelocity(),angular:Math.hypot(...angular)/mp.GetMaxAngularVelocity()};
  },
  applyImpulse(id:string,impulseNs:Vec3,pointMm?:Vec3){if(disposed||impulseNs.length!==3||impulseNs.some(v=>!Number.isFinite(v)||Math.abs(v)>100)||pointMm&&(pointMm.length!==3||pointMm.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6)))throw new Error(t('Invalid impulse'));const body=byId.get(id);if(!body)throw new Error(t('Unknown physics body'));if(body.IsStatic())throw new Error(t('A fixed body cannot be thrown'));invalidateSeparatedPairs(id);const impulse=new J.Vec3(...impulseNs),point=new J.RVec3(...(pointMm?pointMm.map(v=>v*.001):sourceCenterM(id)));body.AddImpulse(impulse,point);J.destroy(point);bodies.ActivateBody(body.GetID());J.destroy(impulse);},
  sliderPosition(id:string){if(disposed)throw new Error(t('Physics world was disposed'));const binding=motorBindings.get(id);if(binding?.kind!=='slider')throw new Error(t('Unknown slider connector'));return binding.motor.GetCurrentPosition()*1000;},
  setSliderMotor(id:string,speedMmS:number,maxForceN:number){if(disposed||!Number.isFinite(speedMmS)||Math.abs(speedMmS)>1000||!Number.isFinite(maxForceN)||maxForceN<=0||maxForceN>10000)throw new Error(t('Invalid slider motor command'));const binding=motorBindings.get(id);if(binding?.kind!=='slider')throw new Error(t('Unknown slider connector'));manualDriveOverride.add(id);const {joint,motor}=binding,settings=motor.GetMotorSettings();settings.mMinForceLimit=-maxForceN;settings.mMaxForceLimit=maxForceN;motor.SetTargetVelocity(speedMmS*.001);enableVelocityMotor(binding);for(const id of [joint.bodyA,joint.bodyB])bodies.ActivateBody(byId.get(id).GetID());},
  stopSliderMotor(id:string,action:'brake'|'coast'='brake'){if(disposed)throw new Error(t('Physics world was disposed'));const binding=motorBindings.get(id);if(binding?.kind!=='slider'||!['brake','coast'].includes(action))throw new Error(t('Unknown slider connector'));manualDriveOverride.add(id);const {motor}=binding;if(action==='coast')disableMotor(binding);else{const settings=motor.GetMotorSettings();if(settings.mMaxForceLimit>10000){settings.mMaxForceLimit=10;settings.mMinForceLimit=-10;}motor.SetTargetVelocity(0);enableVelocityMotor(binding);}},
  /** Internal actuator impulse: equal and opposite reactions, with the axis carried by body A. */
  applyJointImpulse(id:string,impulse:number){
   if(disposed||!Number.isFinite(impulse)||Math.abs(impulse)>1)throw new Error(t('Invalid actuator impulse'));
   manualDriveOverride.add(id);
   const actuator=actuatorFrame(id);
   const {binding,source,reactions,axis:authoredAxis,anchorM}=actuator;
   const {joint,motor}=binding;
   // Multiple motors can act on the same chassis before the next step.
   // Impulses change velocity immediately but leave its orientation intact.
   const sample=bodyPoseSample(source),q=currentRotation(source,sample);
   const [x,y,z]=quaternionPoint(authoredAxis,q).map(v=>v*impulse);
   impulseVector??=new J.Vec3(0,0,0);
   // These native settings persist across physics steps in this world.
   if(!actuator.impulseConfigured){
    disableMotor(binding);
    if(joint.kind==='hinge'){
     motor.SetNumVelocityStepsOverride(40);
     motor.SetNumPositionStepsOverride(80);
    }
    actuator.impulseConfigured=true;
   }
   if(joint.kind==='slider'){
    const origin=currentPositionM(source,sample),offset=quaternionPoint(anchorM!,q);
    impulsePoint??=new J.RVec3(0,0,0);
    impulsePoint.Set(offset[0]+origin[0],offset[1]+origin[1],offset[2]+origin[2]);
   }
   // Dynamic bodies are activated when added. This world disables sleeping.
   for(const [body,sign]of reactions){
    impulseVector.Set(x*sign,y*sign,z*sign);
    if(joint.kind==='hinge')body.AddAngularImpulse(impulseVector);else body.AddImpulse(impulseVector,impulsePoint);
   }
  },
  motorLimit(id:string){
   if(disposed)throw new Error(t('Physics world was disposed'));
   const binding=motorBindings.get(id);
   if(!binding)throw new Error(t('Choose a hinge or slider actuator'));
   const settings=binding.motor.GetMotorSettings();
   return binding.kind==='hinge'?settings.mMaxTorqueLimit:settings.mMaxForceLimit;
  },
  /** Signed mean motor torque (N m) or force (N) for the latest
   * solver step. Constraint reactions and passive springs are separate. */
  motorEffort(id:string){
   if(disposed)throw new Error(t('Physics world was disposed'));
   const binding=motorBindings.get(id);
   if(!binding)throw new Error(t('Choose a hinge or slider actuator'));
   return elapsed&&binding.velocityMode?binding.motor.GetTotalLambdaMotor()*solverHz:0;
  },
  /** One feedback update. Call once per substep, optionally supplying an
   * unwrapped measurement in the same angular frame as the target. */
  setHingeServo(id:string,angleRad:number,maxTorqueNm:number,measuredAngleRad?:number,gainPerSecond=12){
   const binding=motorBindings.get(id);
   if(disposed||!Number.isFinite(gainPerSecond)||gainPerSecond<=0||(measuredAngleRad!==undefined&&!Number.isFinite(measuredAngleRad))||!Number.isFinite(angleRad)||Math.abs(angleRad)>Math.PI*2||!Number.isFinite(maxTorqueNm)||maxTorqueNm<=0||maxTorqueNm>100||binding?.kind!=='hinge')throw new Error(t('Invalid position servo target'));
   manualDriveOverride.add(id);
   const {joint,motor:hinge}=binding;
   tuneSerialServo(joint.bodyA);
   setHingeTorque(binding,maxTorqueNm);
   // Ideal internal position loop. Native velocity constraints enforce the
   // torque bound implicitly. Use the same angle as telemetry at this boundary.
   const error=angleRad-(measuredAngleRad??readHingeAngle(binding)),speed=Math.max(-Math.PI*5/3,Math.min(Math.PI*5/3,error*gainPerSecond));
   hinge.SetTargetAngularVelocity(speed);enableVelocityMotor(binding);
  },
  setHingeMotor(id:string,speedRadS:number,maxTorqueNm:number){
   if(disposed||!Number.isFinite(speedRadS)||Math.abs(speedRadS)>20||!Number.isFinite(maxTorqueNm)||maxTorqueNm<=0||maxTorqueNm>100)throw new Error(t('Invalid hinge motor command'));
   const binding=motorBindings.get(id);if(binding?.kind!=='hinge')throw new Error(t('Unknown hinge joint'));
   manualDriveOverride.add(id);
   const {joint,motor:hinge}=binding;
   setHingeTorque(binding,maxTorqueNm);
   hinge.SetTargetAngularVelocity(speedRadS);enableVelocityMotor(binding);
   for(const body of [joint.bodyA,joint.bodyB])bodies.ActivateBody(byId.get(body).GetID());
  },
  coastHingeMotor(id:string){
   if(disposed)throw new Error(t('Physics world was disposed'));
   const binding=motorBindings.get(id);if(binding?.kind!=='hinge')throw new Error(t('Unknown hinge joint'));
   manualDriveOverride.add(id);
   disableMotor(binding);
  },
  stopHingeMotor(id:string){
   if(disposed)throw new Error(t('Physics world was disposed'));
   const binding=motorBindings.get(id);if(binding?.kind!=='hinge')throw new Error(t('Unknown hinge joint'));
   manualDriveOverride.add(id);
   // Brake through the finite motor torque; never overwrite the body's pose/velocity.
   const {joint,motor:hinge}=binding;
   if(binding.torqueNm===undefined&&hinge.GetMotorSettings().mMaxTorqueLimit>100)setHingeTorque(binding,.02);
   hinge.SetTargetAngularVelocity(0);enableVelocityMotor(binding);
   for(const body of [joint.bodyA,joint.bodyB])bodies.ActivateBody(byId.get(body).GetID());
  },
  hingeAngle(id:string){if(disposed)throw new Error(t('Physics world was disposed'));const binding=motorBindings.get(id);if(binding?.kind!=='hinge')throw new Error(t('Unknown hinge joint'));return readHingeAngle(binding);},
  dispose,
 };
}
