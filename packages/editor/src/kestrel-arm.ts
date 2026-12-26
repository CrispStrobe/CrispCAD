import {splineGauge} from './robot-parts.js';
import {addRobotElectronics} from './robot-electronics.js';
// SPDX-License-Identifier: BSD-3-Clause
// Original printable mechanics. Adafruit micro-servo 1143 derivatives retain their MIT provenance.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createDocument,defaultPartPhysics,defaultSimulationSettings,identityTransform,jointAtWorldFrame,t} from '@brickwright/cad-core';
import type {CadDocument,CodeProgram,SolidNode,Vec3} from '@brickwright/cad-core';
import {createMotorDocument} from './motor-models.js';

export const KESTREL_ARM_ID='robot-kestrel-arm';
export const kestrelArmCatalog=[
 {id:KESTREL_ARM_ID,name:'Kestrel 3-servo arm',category:'Robots',description:'A PLA-printable 3-DOF articulated desktop robotic arm and gripper driven by three Adafruit 1143 micro-servos (yaw A, lift B, gripper C) with a test cargo cube.',keywords:'robot arm gripper manipulator servo pla printable adafruit 1143 kestrel',color:'#d97736'},
 {id:'robot-kestrel-arm-print',name:'Kestrel arm PLA print layout',category:'Robots',description:'All original PLA parts for the Kestrel arm (pedestal, turret, boom, jaw, cargo cube), laid flat in support-free print orientation.',keywords:'robot arm gripper pla pedestal turret boom jaw cube print layout',color:'#d97736'},
 {id:'robot-kestrel-arm-fit',name:'Kestrel servo spline gauge',category:'Robots',description:'Micro-servo 1143 spline socket & M2/M3 mounting hole fit coupon with 0.15–0.45 mm clearance.',keywords:'robot arm tolerance coupon servo spline fit gauge 1143',color:'#e8ab47'},
];
export const isKestrelArm=(id:string)=>kestrelArmCatalog.some(p=>p.id===id);
export const kestrelArmDimensions=Object.freeze({
 pedestalRadius:42,
 pedestalHeight:28,
 turretZ:33.5,
 liftAxisZ:62,
 gripAxisX:110,
 gripAxisZ:74,
 yawLimitDeg:90,
 liftLimitDeg:45,
 gripLimitDeg:40,
});

const program=(source:string):CodeProgram=>({version:1,language:'brickwright-cad-script',parameters:{},source:'// Original Kestrel 3-servo arm part; BSD-3-Clause. Millimetres.\n'+source.trim()+'\n'});

export const kestrelArmPartPrograms={
 pedestal:program(`let foot=move([0,0,2.4],cylinder(42,4.8,40));
let turret=move([0,0,16],frustum(31,20,24,32));
let pocket=move([0,5,19],box(13,33,28.4));
let bolts=forRange(i,0,300,60,rotate([0,0,i],move([36,0,2],cylinder(2,9,16))));
return subtract(union(foot,turret),pocket,bolts);`),

 turret:program(`let disk=move([0,0,3],cylinder(23,6,32));
let plates=forValues(x,[-10,10],hull(move([x,6,5],box(5,29,4)),move([x,9,28],box(5,18,6))));
let shelf=move([0,7,14],box(20,21,6));
return subtract(union(disk,plates,shelf),cylinder(2.65,5,24));`),

 boom:program(`param port:mm=4;
let beam=hull(move([0,0,3],cylinder(11,6,24)),move([96,0,3],cylinder(8,6,20)));
let ribs=forRange(i,0,5,1,move([16+i*14,0,3],cylinder(port,10,16)));
let wrist=move([110,-4,2],box(32,7,4));
let bracket=move([100,7,7],box(6,22,14));
let claw=move([135,-5,2],box(22,5,4));
let socket=move([0,0,1],cylinder(2.65,5,24));
return subtract(union(beam,wrist,claw,bracket),ribs,socket);`),

 jaw:program(`let finger=hull(move([0,0,3],cylinder(7,6,20)),move([32,0,3],cylinder(4,6,16)));
let hook=move([32,-4,3],box(7,12,6));
return subtract(union(finger,hook),cylinder(2.65,7,24),move([16,0,3],box(12,4,10)));`),

 cargoCube:program(`let stock=move([0,0,9],box(18,18,18));
return subtract(stock,move([0,0,10],box(13,13,16)));`),

 fit:program(splineGauge(6,8)),
} as const;

export type KestrelArmPart=keyof typeof kestrelArmPartPrograms;

const names:Record<KestrelArmPart,string>={
 pedestal:'Kestrel base pedestal',
 turret:'Yaw turret cradle',
 boom:'Shoulder boom & lower jaw',
 jaw:'Articulated gripper jaw',
 cargoCube:'Printable cargo cube',
 fit:'Kestrel servo spline gauge',
};

const colors:Record<KestrelArmPart,string>={
 pedestal:'#324f67',
 turret:'#249d9e',
 boom:'#ef9842',
 jaw:'#ffc453',
 cargoCube:'#52adbd',
 fit:'#e8ab47',
};

function addPart(doc:CadDocument,part:KestrelArmPart,id:string,position:Vec3,rotation:Vec3=[0,0,0],motion:'dynamic'|'static'='dynamic'){
 const node:SolidNode={
  id,
  name:t(names[part]),
  kind:'code',
  program:structuredClone(kestrelArmPartPrograms[part]),
  transform:{...identityTransform(),position,rotation},
  color:colors[part],
  physics:{...defaultPartPhysics(),motion,densityKgM3:1240,material:'plastic',friction:.6,restitution:.02,sourcePreset:KESTREL_ARM_ID},
 };
 doc.nodes[id]=node;
 doc.roots.push(id);
 return id;
}

function fixed(doc:CadDocument,bodyA:string,bodyB:string){
 const joint=jointAtWorldFrame(doc,'fixed',bodyA,bodyB,[0,0,0],[0,0,1]);
 joint.id=`fix-${bodyA}-${bodyB}`;
 doc.joints!.push(joint);
}

export function createKestrelArmPart(part:KestrelArmPart):CadDocument{
 const doc=createDocument(t(names[part]));
 doc.id=`robot-kestrel-arm-${part}`;
 doc.version=8;
 addPart(doc,part,part,[0,0,0]);
 return doc;
}

/** Assembled 3-servo articulated Kestrel robotic arm with A (yaw), B (lift), and C (gripper). */
export function createKestrelArmDocument(id=KESTREL_ARM_ID):CadDocument{
 if(id==='robot-kestrel-arm-fit')return createKestrelArmPart('fit');
 const doc=createDocument(t(id==='robot-kestrel-arm-print'?'Kestrel arm PLA print layout':'Kestrel 3-servo arm'));
 doc.id=id;
 doc.version=8;
 if(id==='robot-kestrel-arm-print'){
  addPart(doc,'pedestal','pedestal',[-42,-34,0]);
  addPart(doc,'turret','turret',[32,-34,0]);
  addPart(doc,'boom','boom',[-69,33,0]);
  addPart(doc,'jaw','jaw',[-20,65,0]);
  addPart(doc,'cargoCube','cargo-cube',[-62,66,0]);
  return doc;
 }

 doc.simulation={...defaultSimulationSettings(),fixBase:true,groundFriction:.8,groundRestitution:.02,selfCollisions:false};
 doc.joints=[];

 // Static grounded pedestal holding yaw servo A.
 addPart(doc,'pedestal','pedestal',[0,0,0],[0,0,0],'static');
 addPart(doc,'turret','turret',[0,0,33.5],[0,0,0]);
 addPart(doc,'boom','boom',[0,-8.5,62],[90,0,0]);
 addPart(doc,'jaw','jaw',[110,-15.5,74],[90,0,0]);
 addPart(doc,'cargoCube','cargo-cube',[144,-15,0],[0,0,0]);

 const servoMotor=createMotorDocument('micro-servo-1143');
 doc.provenance={
  version:1,
  records:[...(servoMotor.provenance?.records??[])],
 };

 const addServo=(prefix:string,label:string,port:'A'|'B'|'C',position:Vec3,rotation:Vec3,anchor:Vec3,axis:Vec3,limits:[number,number],host:string,driven:string)=>{
  for(const [key,original]of Object.entries(servoMotor.nodes)){
   const node=structuredClone(original);
   node.id=`${prefix}-${key}`;
   if(node.kind==='boolean')node.inputs=node.inputs.map(input=>`${prefix}-${input}`);
   if(servoMotor.roots.includes(key)){
    node.transform.position=[...position];
    node.transform.rotation=[...rotation];
   }
   node.name=t(label)+(key==='shaft'?' · '+t('Output spline'):'');
   doc.nodes[node.id]=node;
  }
  doc.roots.push(`${prefix}-casing`,`${prefix}-shaft`);
  fixed(doc,host,`${prefix}-casing`);
  const joint=jointAtWorldFrame(doc,'hinge',`${prefix}-casing`,`${prefix}-shaft`,anchor,axis);
  joint.id=`${prefix}-${port.toLowerCase()}`;
  joint.limits=limits;
  joint.control={port};
  doc.joints!.push(joint);
  fixed(doc,`${prefix}-shaft`,driven);
 };

 const deg=Math.PI/180;
 addServo('yaw','Base yaw servo','A',[0,0,4.8],[0,0,0],[0,0,31.98],[0,0,1],[-90*deg,90*deg],'pedestal','turret');
 addServo('lift','Shoulder lift servo','B',[0,19,62],[90,0,0],[0,-8.18,62],[0,1,0],[-45*deg,45*deg],'turret','boom');
 addServo('grip','Gripper jaw servo','C',[110,12.18,74],[90,0,0],[110,-15,74],[0,1,0],[-15*deg,45*deg],'boom','jaw');

 addRobotElectronics(doc);
 doc.tracers=[{id:'gripper-tip-path',bodyId:'boom',point:[150,-10,50],color:'#d97736'}];
 return doc;
}

/** Lightweight catalogue silhouette. The inserted assembly uses the real source model. */
export function kestrelArmPreview(id:string):THREE.BufferGeometry{
 const geometries:THREE.BufferGeometry[]=[];
 if(id==='robot-kestrel-arm-fit')geometries.push(new THREE.BoxGeometry(68,22,4).translate(0,0,2));
 else if(id==='robot-kestrel-arm-print'){
  geometries.push(
   new THREE.CylinderGeometry(44,44,6,24).rotateX(Math.PI/2).translate(-55,-30,3),
   new THREE.CylinderGeometry(20,20,6,24).rotateX(Math.PI/2).translate(40,-30,3),
   new THREE.BoxGeometry(158,14,10).translate(39,42,5),
   new THREE.BoxGeometry(50,8,10).translate(54,85,5),
   new THREE.BoxGeometry(18,18,18).translate(-60,85,9),
  );
 }else{
  geometries.push(
   new THREE.CylinderGeometry(44,44,6,24).rotateX(Math.PI/2).translate(0,0,3),
   new THREE.BoxGeometry(28,36,28).translate(0,5,20),
   new THREE.BoxGeometry(28,28,38).translate(0,6,52),
   new THREE.BoxGeometry(158,10,14).translate(69,-10,59),
   new THREE.BoxGeometry(50,10,8).translate(129,-20,74),
   new THREE.BoxGeometry(18,18,18).translate(144,-15,9),
  );
 }
 const plain=geometries.map(g=>g.index?g.toNonIndexed():g);
 try{return mergeGeometries(plain)!;}finally{for(const g of new Set([...plain,...geometries]))g.dispose();}
}
