import {splineGauge} from './robot-parts.js';
import {addRobotElectronics} from './robot-electronics.js';
// SPDX-License-Identifier: BSD-3-Clause
// Original printable mechanics. Adafruit micro-servo 1143 derivatives retain their MIT provenance.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createDocument,defaultPartPhysics,defaultSimulationSettings,identityTransform,jointAtWorldFrame,t} from '@brickwright/cad-core';
import type {CadDocument,CodeProgram,SolidNode,Vec3} from '@brickwright/cad-core';
import {createMotorDocument} from './motor-models.js';

export const STRATOS_GIMBAL_ID='robot-stratos-gimbal';
export const stratosGimbalCatalog=[
 {id:STRATOS_GIMBAL_ID,name:'Stratos 3-axis gimbal stage',category:'Robots',description:'A PLA-printable 3-axis stabilized gimbal with an Adafruit 1143 yaw turret servo (A), pitch yoke servo (B), roll cradle servo (C), and sensor pod.',keywords:'robot gimbal stabilizer yaw pitch roll servo sensor pod pla printable adafruit 1143',color:'#0284c7'},
 {id:'robot-stratos-gimbal-print',name:'Stratos gimbal PLA print layout',category:'Robots',description:'All original PLA parts for the Stratos gimbal stage (pedestal base, yaw yoke, pitch cradle, sensor pod), laid out in support-free print orientation.',keywords:'robot gimbal pla base yoke cradle pod print layout',color:'#0284c7'},
 {id:'robot-stratos-gimbal-fit',name:'Stratos gimbal spline & bearing gauge',category:'Robots',description:'Micro-servo 1143 spline socket & gimbal clearance coupon with 0.15–0.45 mm tolerance.',keywords:'robot gimbal tolerance coupon servo spline fit gauge 1143',color:'#e8ab47'},
];
export const isStratosGimbal=(id:string)=>stratosGimbalCatalog.some(p=>p.id===id);
export const stratosGimbalDimensions=Object.freeze({
 yawLimitDeg:120,
 pitchLimitDeg:75,
 rollLimitDeg:90,
});

const program=(source:string):CodeProgram=>({version:1,language:'brickwright-cad-script',parameters:{},source:'// Original Stratos 3-axis gimbal stage part; BSD-3-Clause. Millimetres.\n'+source.trim()+'\n'});

export const stratosGimbalPartPrograms={
 base:program(`param fixing:mm=1.8;
let shoe=extrude(5,[[-44,-23],[-23,-39],[23,-39],[44,-23],[44,23],[23,39],[-23,39],[-44,23]]);
let shoulder=move([0,0,11],frustum(33,22,14,32));
let guard=move([0,0,27],frustum(22,16,20,32));
let pocket=move([0,5,30],box(13,33,24));
let bolts=forValues(x,[-32,32],forValues(y,[-21,21],move([x,y,3],cylinder(fixing,8,16))));
return subtract(union(shoe,shoulder,guard),pocket,bolts);`),

 yawYoke:program(`let bridge=hull(move([-39,1,3],cylinder(14,6,24)),move([28,1,3],cylinder(10,6,24)));
let supports=forValues(y,[-13,13],hull(move([-39,y,4],box(24,7,5)),move([-39,y,33],box(19,4,5))));
let cradle=move([-39,0,18],box(23,28,5));
let cheek=hull(move([28,0,4],box(6,16,5)),move([28,0,36],rotate([0,90,0],cylinder(7,6,20))));
let bearing=move([28,0,36],rotate([0,90,0],cylinder(3.2,12,20)));
return subtract(union(bridge,supports,cradle,cheek),bearing,cylinder(2.65,7,24),move([-39,5,36],box(29,33,13)));`),

 pitchFrame:program(`let cross=move([0,-11,2.5],box(48,38,5));
let sides=forValues(x,[-21,21],hull(move([x,-10,5],box(6,32,4)),move([x,0,26],rotate([0,90,0],cylinder(8,6,20)))));
let pin=move([26,0,26],rotate([0,90,0],cylinder(3,8,20)));
let relief=move([-24,0,26],rotate([0,90,0],cylinder(2.65,6,24)));
let window=move([0,0,3],box(26,12,10));
return subtract(union(cross,sides,pin),relief,window);`),

 sensorPod:program(`param aperture:mm=6;
let shell=extrude(20,[[-13,-10],[13,-10],[13,7],[10,10],[-10,10],[-13,7]]);
let optic=move([0,13,10],rotate([90,0,0],cylinder(9,8,28)));
let glass=move([0,17,10],rotate([90,0,0],cylinder(aperture,6,28)));
let socket=move([0,-10,10],rotate([90,0,0],cylinder(2.65,7,24)));
let slots=forRange(x,-6,6,3,move([x,0,20],box(1.4,8,3)));
return subtract(union(shell,optic),glass,socket,slots);`),

 fit:program(splineGauge(6,6)),
} as const;

export type StratosGimbalPart=keyof typeof stratosGimbalPartPrograms;

const names:Record<StratosGimbalPart,string>={
 base:'Gimbal pedestal & turret',
 yawYoke:'Yaw outer yoke',
 pitchFrame:'Pitch inner cradle',
 sensorPod:'Stabilized sensor pod',
 fit:'Stratos gimbal spline & bearing gauge',
};

const colors:Record<StratosGimbalPart,string>={
 base:'#354864',
 yawYoke:'#21868c',
 pitchFrame:'#6dd2c8',
 sensorPod:'#f2a344',
 fit:'#e8ab47',
};

function addPart(doc:CadDocument,part:StratosGimbalPart,id:string,position:Vec3,rotation:Vec3=[0,0,0],motion:'dynamic'|'static'='dynamic',friction=.08){
 const node:SolidNode={
  id,
  name:t(names[part]),
  kind:'code',
  program:structuredClone(stratosGimbalPartPrograms[part]),
  transform:{...identityTransform(),position,rotation},
  color:colors[part],
  physics:{...defaultPartPhysics(),motion,densityKgM3:1240,material:'plastic',friction,restitution:.1,sourcePreset:STRATOS_GIMBAL_ID},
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

export function createStratosGimbalPart(part:StratosGimbalPart):CadDocument{
 const doc=createDocument(t(names[part]));
 doc.id=`robot-stratos-gimbal-${part}`;
 doc.version=8;
 addPart(doc,part,part,[0,0,0]);
 return doc;
}

/** Assembled 3-axis gimbal stage (yaw A, pitch B, roll C) with stabilized sensor pod. */
export function createStratosGimbalDocument(id=STRATOS_GIMBAL_ID):CadDocument{
 if(id==='robot-stratos-gimbal-fit')return createStratosGimbalPart('fit');
 const doc=createDocument(t(id==='robot-stratos-gimbal-print'?'Stratos gimbal PLA print layout':'Stratos 3-axis gimbal stage'));
 doc.id=id;
 doc.version=8;
 if(id==='robot-stratos-gimbal-print'){
  addPart(doc,'base','base',[-30,-35,0]);
  addPart(doc,'yawYoke','yaw-yoke',[0,41,0]);
  addPart(doc,'pitchFrame','pitch-frame',[46,-20,0]);
  addPart(doc,'sensorPod','sensor-pod',[48,-67,0]);
  return doc;
 }

 doc.simulation={...defaultSimulationSettings(),fixBase:true,groundFriction:.6,groundRestitution:.05,selfCollisions:false};
 doc.joints=[];

 addPart(doc,'base','base',[0,0,0],[0,0,0],'static',.06);
 addPart(doc,'yawYoke','yaw-yoke',[0,0,46]);
 addPart(doc,'pitchFrame','pitch-frame',[0,0,56]);
 addPart(doc,'sensorPod','sensor-pod',[0,4,72],[0,0,0],'dynamic',.06);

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
 const yawLimit=stratosGimbalDimensions.yawLimitDeg*deg;
 const pitchLimit=stratosGimbalDimensions.pitchLimitDeg*deg;
 const rollLimit=stratosGimbalDimensions.rollLimitDeg*deg;

 addServo('yaw','Yaw turret servo','A',[0,0,18],[0,0,0],[0,0,45.18],[0,0,1],[-yawLimit,yawLimit],'base','yaw-yoke');
 addServo('pitch','Pitch cradle servo','B',[-52,0,82],[0,90,0],[-24.82,0,82],[1,0,0],[-pitchLimit,pitchLimit],'yaw-yoke','pitch-frame');
 addServo('roll','Roll sensor servo','C',[0,-34,82],[-90,0,0],[0,-6.82,82],[0,1,0],[-rollLimit,rollLimit],'pitch-frame','sensor-pod');

 addRobotElectronics(doc);
 doc.tracers=[{id:'pod-path',bodyId:'sensor-pod',point:[0,13,8],color:'#0284c7'}];
 return doc;
}

/** Lightweight catalogue silhouette. The inserted assembly uses the real source model. */
export function stratosGimbalPreview(id:string):THREE.BufferGeometry{
 const geometries:THREE.BufferGeometry[]=[];
 if(id==='robot-stratos-gimbal-fit')geometries.push(new THREE.BoxGeometry(68,22,4).translate(0,0,2));
 else if(id==='robot-stratos-gimbal-print'){
  geometries.push(
   new THREE.BoxGeometry(84,84,6).translate(-20,-20,3),
   new THREE.BoxGeometry(66,14,8).translate(55,35,4),
   new THREE.BoxGeometry(44,12,8).translate(55,-15,4),
   new THREE.BoxGeometry(16,16,16).translate(55,-55,8),
  );
 }else{
  geometries.push(
   new THREE.BoxGeometry(84,84,6).translate(0,0,3),
   new THREE.CylinderGeometry(16,16,12,24).rotateX(Math.PI/2).translate(0,0,12),
   new THREE.BoxGeometry(66,14,8).translate(0,0,50),
   new THREE.BoxGeometry(8,14,44).translate(-29,0,72),
   new THREE.BoxGeometry(8,14,44).translate(29,0,72),
   new THREE.BoxGeometry(44,12,8).translate(0,0,68),
   new THREE.BoxGeometry(8,12,28).translate(-18,0,82),
   new THREE.BoxGeometry(8,12,28).translate(18,0,82),
   new THREE.BoxGeometry(16,16,16).translate(0,6,82),
  );
 }
 const plain=geometries.map(g=>g.index?g.toNonIndexed():g);
 try{return mergeGeometries(plain)!;}finally{for(const g of new Set([...plain,...geometries]))g.dispose();}
}
