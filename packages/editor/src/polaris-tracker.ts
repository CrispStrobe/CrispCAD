import {splineGauge} from './robot-parts.js';
import {addRobotElectronics} from './robot-electronics.js';
// SPDX-License-Identifier: BSD-3-Clause
// Original printable mechanics. Adafruit micro-servo 1143 derivatives retain their MIT provenance.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createDocument,defaultPartPhysics,defaultSimulationSettings,identityTransform,jointAtWorldFrame,t} from '@brickwright/cad-core';
import type {CadDocument,CodeProgram,SolidNode,Vec3} from '@brickwright/cad-core';
import {createMotorDocument} from './motor-models.js';

export const POLARIS_TRACKER_ID='robot-polaris-tracker';
export const polarisTrackerCatalog=[
 {id:POLARIS_TRACKER_ID,name:'Polaris 3-axis pan-tilt tracker',category:'Robots',description:'A PLA-printable pan-tilt-slide camera tracker with a linear rail carriage slider (A), two Adafruit 1143 micro-servos (pan B, tilt C), sensor pod, and elevated beacon target.',keywords:'robot pan tilt tracker rail slider servo camera pod beacon pla printable adafruit 1143',color:'#0891b2'},
 {id:'robot-polaris-tracker-print',name:'Polaris tracker PLA print layout',category:'Robots',description:'All original PLA parts for the Polaris tracker (rail base, carriage, pan yoke, sensor head, beacon target), laid out in support-free print orientation.',keywords:'robot tracker pla rail carriage yoke sensor beacon print layout',color:'#0891b2'},
 {id:'robot-polaris-tracker-fit',name:'Polaris tracker spline & rail gauge',category:'Robots',description:'Micro-servo 1143 spline socket & carriage rail clearance coupon with 0.15–0.45 mm tolerance.',keywords:'robot tracker tolerance coupon servo spline rail fit gauge 1143',color:'#e8ab47'},
];
export const isPolarisTracker=(id:string)=>polarisTrackerCatalog.some(p=>p.id===id);
export const polarisTrackerDimensions=Object.freeze({
 railLimitsMm:[-35,35] as const,
 panLimitDeg:120,
 tiltLimitDeg:65,
});

const program=(source:string):CodeProgram=>({version:1,language:'brickwright-cad-script',parameters:{},source:'// Original Polaris 3-axis pan-tilt tracker part; BSD-3-Clause. Millimetres.\n'+source.trim()+'\n'});

export const polarisTrackerPartPrograms={
 railBase:program(`param gauge:mm=26;
let plinth=extrude(6,[[-64,-19],[-57,-26],[57,-26],[64,-19],[64,19],[57,26],[-57,26],[-64,19]]);
let tracks=forValues(s,[-1,1],move([0,s*gauge/2,8],box(112,5,4)));
let stops=forValues(x,[-58,58],move([x,0,11],box(6,36,10)));
let beacon=hull(move([54,19,14],box(14,12,4)),move([54,19,62],box(10,10,4)));
let slots=forRange(x,-40,40,16,move([x,0,3],box(6,10,10)));
return subtract(union(plinth,tracks,stops,beacon),slots);`),

 carriage:program(`let sled=move([0,0,4],box(34,44,8));
let channels=forValues(y,[-13,13],move([0,y,0],box(40,5.5,5)));
let ears=forValues(x,[-10,10],move([x,4,13],box(5,32,12)));
return subtract(union(sled,ears),channels);`),

 yoke:program(`let foot=move([0,-3,3],box(22,39,6));
let cheeks=forValues(x,[-9,9],hull(move([x,-6,5],box(4,32,3)),move([x,-10,28],box(4,14,4))));
let shelf=move([0,-5,9],box(18,26,6));
return subtract(union(foot,cheeks,shelf),cylinder(2.65,5,24));`),

 sensorHead:program(`param lens:mm=6;
let shell=move([5,0,8],box(24,16,16));
let objective=move([21,0,8],rotate([0,90,0],cylinder(lens,10,24)));
let recess=move([26,0,8],rotate([0,90,0],cylinder(lens-2 mm,5,24)));
let socket=move([0,-8,8],rotate([90,0,0],cylinder(2.65,6,20)));
return subtract(union(shell,objective),recess,socket);`),

 beaconTarget:program(`let foot=move([0,0,2],cylinder(7,4,20));
let lamp=move([0,0,8],frustum(6,4,10,20));
return union(foot,lamp);`),

 fit:program(splineGauge(5,4)),
} as const;

export type PolarisTrackerPart=keyof typeof polarisTrackerPartPrograms;

const names:Record<PolarisTrackerPart,string>={
 railBase:'Linear rail & target pedestal',
 carriage:'Sliding pan carriage',
 yoke:'Pan-tilt U-yoke',
 sensorHead:'Tilt sensor pod',
 beaconTarget:'Elevated beacon block',
 fit:'Polaris tracker spline & rail gauge',
};

const colors:Record<PolarisTrackerPart,string>={
 railBase:'#33536b',
 carriage:'#2b9994',
 yoke:'#50c9ba',
 sensorHead:'#ffbb45',
 beaconTarget:'#ff643e',
 fit:'#e8ab47',
};

function addPart(doc:CadDocument,part:PolarisTrackerPart,id:string,position:Vec3,rotation:Vec3=[0,0,0],motion:'dynamic'|'static'='dynamic',friction=.15){
 const node:SolidNode={
  id,
  name:t(names[part]),
  kind:'code',
  program:structuredClone(polarisTrackerPartPrograms[part]),
  transform:{...identityTransform(),position,rotation},
  color:colors[part],
  physics:{...defaultPartPhysics(),motion,densityKgM3:1240,material:'plastic',friction,restitution:.1,sourcePreset:POLARIS_TRACKER_ID},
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

export function createPolarisTrackerPart(part:PolarisTrackerPart):CadDocument{
 const doc=createDocument(t(names[part]));
 doc.id=`robot-polaris-tracker-${part}`;
 doc.version=8;
 addPart(doc,part,part,[0,0,0]);
 return doc;
}

/** Assembled 3-axis pan-tilt-slide tracker (rail A, pan B, tilt C) with beacon target. */
export function createPolarisTrackerDocument(id=POLARIS_TRACKER_ID):CadDocument{
 if(id==='robot-polaris-tracker-fit')return createPolarisTrackerPart('fit');
 const doc=createDocument(t(id==='robot-polaris-tracker-print'?'Polaris tracker PLA print layout':'Polaris 3-axis pan-tilt tracker'));
 doc.id=id;
 doc.version=8;
 if(id==='robot-polaris-tracker-print'){
  addPart(doc,'railBase','rail-base',[0,-25,0]);
  addPart(doc,'carriage','carriage',[-58,38,0]);
  addPart(doc,'yoke','yoke',[-22,38,0]);
  addPart(doc,'sensorHead','sensor-head',[7,38,0]);
  addPart(doc,'beaconTarget','beacon-target',[55,38,0]);
  return doc;
 }

 doc.simulation={...defaultSimulationSettings(),fixBase:true,groundFriction:.6,groundRestitution:.05,selfCollisions:false};
 doc.joints=[];

 addPart(doc,'railBase','rail-base',[0,0,0],[0,0,0],'static',.1);
 addPart(doc,'carriage','carriage',[0,0,8]);
 addPart(doc,'yoke','yoke',[0,0,45]);
 addPart(doc,'sensorHead','sensor-head',[0,18,70]);
 addPart(doc,'beaconTarget','beacon-target',[54,19,64.2],[0,0,0],'dynamic',.08);

 const servoMotor=createMotorDocument('micro-servo-1143');
 doc.provenance={
  version:1,
  records:[...(servoMotor.provenance?.records??[])],
 };

 const railSlider=jointAtWorldFrame(doc,'slider','rail-base','carriage',[0,0,12],[1,0,0]);
 railSlider.id='rail-a';
 railSlider.limits=[...polarisTrackerDimensions.railLimitsMm];
 railSlider.control={port:'A'};
 doc.joints!.push(railSlider);

 const addServo=(prefix:string,label:string,port:'B'|'C',position:Vec3,rotation:Vec3,anchor:Vec3,axis:Vec3,limits:[number,number],host:string,driven:string)=>{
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
 const panLimit=polarisTrackerDimensions.panLimitDeg*deg;
 const tiltLimit=polarisTrackerDimensions.tiltLimitDeg*deg;

 addServo('pan','Pan yaw servo','B',[0,0,16],[0,0,0],[0,0,43.18],[0,0,1],[-panLimit,panLimit],'carriage','yoke');
 addServo('tilt','Tilt pitch servo','C',[0,-18,78],[-90,0,0],[0,9.18,78],[0,1,0],[-tiltLimit,tiltLimit],'yoke','sensor-head');

 addRobotElectronics(doc);
 doc.tracers=[{id:'beacon-path',bodyId:'beacon-target',point:[0,0,6],color:'#f59e0b'}];
 return doc;
}

/** Lightweight catalogue silhouette. The inserted assembly uses the real source model. */
export function polarisTrackerPreview(id:string):THREE.BufferGeometry{
 const geometries:THREE.BufferGeometry[]=[];
 if(id==='robot-polaris-tracker-fit')geometries.push(new THREE.BoxGeometry(68,22,4).translate(0,0,2));
 else if(id==='robot-polaris-tracker-print'){
  geometries.push(
   new THREE.BoxGeometry(124,52,6).translate(0,-25,3),
   new THREE.BoxGeometry(32,36,8).translate(-45,35,4),
   new THREE.BoxGeometry(24,32,6).translate(0,35,3),
   new THREE.BoxGeometry(32,12,12).translate(40,35,6),
   new THREE.BoxGeometry(12,12,12).translate(70,35,6),
  );
 }else{
  geometries.push(
   new THREE.BoxGeometry(124,52,6).translate(0,0,3),
   new THREE.BoxGeometry(16,16,58).translate(38,18,35),
   new THREE.BoxGeometry(32,36,8).translate(0,0,12),
   new THREE.BoxGeometry(24,32,6).translate(0,0,48),
   new THREE.BoxGeometry(32,12,12).translate(10,18,72),
   new THREE.BoxGeometry(12,12,12).translate(38,18,70.2),
  );
 }
 const plain=geometries.map(g=>g.index?g.toNonIndexed():g);
 try{return mergeGeometries(plain)!;}finally{for(const g of new Set([...plain,...geometries]))g.dispose();}
}
