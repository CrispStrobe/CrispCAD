import {splineGauge} from './robot-parts.js';
import {addRobotElectronics} from './robot-electronics.js';
// SPDX-License-Identifier: BSD-3-Clause
// Original printable mechanics. Adafruit micro-servo 1143 derivatives retain their MIT provenance.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createDocument,defaultPartPhysics,defaultSimulationSettings,identityTransform,jointAtWorldFrame,t} from '@brickwright/cad-core';
import type {CadDocument,CodeProgram,SolidNode,Vec3} from '@brickwright/cad-core';
import {createMotorDocument} from './motor-models.js';

export const NOVA_LOADER_ID='robot-nova-loader';
export const novaLoaderCatalog=[
 {id:NOVA_LOADER_ID,name:'Nova 3-axis wheeled loader',category:'Robots',description:'A PLA-printable differential-drive front loader with continuous left/right drive wheels (A, B), an Adafruit 1143 tilting dump bucket servo (C), and a payload block.',keywords:'robot loader rover differential wheels bucket servo payload pla printable adafruit 1143',color:'#d97706'},
 {id:'robot-nova-loader-print',name:'Nova loader PLA print layout',category:'Robots',description:'PLA parts for Nova wheeled loader (chassis, left & right drive wheels, front dump bucket, payload). Export individually and check orientation and supports.',keywords:'robot loader pla chassis wheels bucket payload print layout',color:'#d97706'},
 {id:'robot-nova-loader-fit',name:'Nova loader spline & axle gauge',category:'Robots',description:'Micro-servo 1143 spline socket & wheel axle clearance coupon with 0.15–0.45 mm tolerance.',keywords:'robot loader tolerance coupon servo spline axle fit gauge 1143',color:'#e8ab47'},
];
export const isNovaLoader=(id:string)=>novaLoaderCatalog.some(p=>p.id===id);
export const novaLoaderDimensions=Object.freeze({
 bucketLimitDeg:55,
 wheelRadiusMm:18,
});

const program=(source:string):CodeProgram=>({version:1,language:'brickwright-cad-script',parameters:{},source:'// Original Nova 3-axis wheeled loader part; BSD-3-Clause. Millimetres.\n'+source.trim()+'\n'});

export const novaLoaderPartPrograms={
 chassis:program(`let deck=move([-14,0,16.75],box(54,48,20.5));
let skid=hull(move([-36,0,2],box(10,22,4)),move([-28,0,9],box(18,30,6)));
let driveBay=move([0,0,15],box(15,51,36));
let tie=move([0,0,16],box(20,1.6,17));
let boom=move([22,-4,12],box(20,30,5));
let pocket=move([28,-4,20],box(13,31,43));
let vents=forRange(y,-12,12,8,move([-23,y,26],box(14,4,5)));
return subtract(union(subtract(deck,driveBay),skid,tie,boom),pocket,vents);`),

 wheel:program(`param tread:mm=4;
let rim=rotate([90,0,0],cylinder(16,12,32));
let hub=rotate([90,0,0],cylinder(6,13,20));
let lugs=forRange(i,0,330,30,rotate([0,i,0],move([0,0,16.5],box(tread,12,3))));
let bores=forRange(i,0,300,60,rotate([0,i,0],move([0,0,10],rotate([90,0,0],cylinder(3,16,12)))));
return move([0,0,18],subtract(union(rim,hub,lugs),bores));`),

 bucket:program(`param lip:mm=2;
let floor=move([2,0,lip/2],box(24,38,lip));
let back=move([-9,0,9],box(4,38,18));
let cheeks=forValues(y,[-17,17],hull(move([-9,y,10],box(4,4,14)),move([11,y,2],box(6,4,4))));
let ear=hull(move([-22,12,18],rotate([90,0,0],cylinder(6,4,20))),move([-9,12,12],box(4,4,10)));
let socket=move([-22,12,18],rotate([90,0,0],cylinder(2.65,8,24)));
let teeth=forRange(y,-12,12,6,move([15,y,1],box(5,3,2)));
return subtract(union(floor,back,cheeks,ear,teeth),socket);`),

 payload:program(`let block=move([0,0,9],box(14,16,18));
return subtract(block,move([0,0,9],rotate([90,0,0],cylinder(4,20,16))));`),

 fit:program(splineGauge(4,6)),
} as const;

export type NovaLoaderPart=keyof typeof novaLoaderPartPrograms;

const names:Record<NovaLoaderPart,string>={
 chassis:'Loader chassis & rear skid',
 wheel:'Differential drive wheel',
 bucket:'Front dump bucket',
 payload:'Payload block',
 fit:'Nova loader spline & axle gauge',
};

const colors:Record<NovaLoaderPart,string>={
 chassis:'#e6a233',
 wheel:'#34465c',
 bucket:'#f48b2d',
 payload:'#56b3b0',
 fit:'#e8ab47',
};

function addPart(doc:CadDocument,part:NovaLoaderPart,id:string,position:Vec3,rotation:Vec3=[0,0,0],motion:'dynamic'|'static'='dynamic',friction=.6){
 const node:SolidNode={
  id,
  name:t(names[part]),
  kind:'code',
  program:structuredClone(novaLoaderPartPrograms[part]),
  transform:{...identityTransform(),position,rotation},
  color:colors[part],
  physics:{...defaultPartPhysics(),motion,densityKgM3:1240,material:'plastic',friction,restitution:.08,sourcePreset:NOVA_LOADER_ID},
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

export function createNovaLoaderPart(part:NovaLoaderPart):CadDocument{
 const doc=createDocument(t(names[part]));
 doc.id=`robot-nova-loader-${part}`;
 doc.version=8;
 addPart(doc,part,part,[0,0,0]);
 return doc;
}

/** Assembled 3-axis differential wheeled loader (left A, right B, bucket servo C) with payload. */
export function createNovaLoaderDocument(id=NOVA_LOADER_ID):CadDocument{
 if(id==='robot-nova-loader-fit')return createNovaLoaderPart('fit');
 const doc=createDocument(t(id==='robot-nova-loader-print'?'Nova loader PLA print layout':'Nova 3-axis wheeled loader'));
 doc.id=id;
 doc.version=8;
 if(id==='robot-nova-loader-print'){
  addPart(doc,'chassis','chassis',[0,-30,0]);
  addPart(doc,'wheel','left-wheel',[56,35,0]);
  addPart(doc,'wheel','right-wheel',[56,-12,0]);
  addPart(doc,'bucket','bucket',[-10,36,0]);
  addPart(doc,'payload','payload',[53,-45,0]);
  return doc;
 }

 doc.simulation={...defaultSimulationSettings(),fixBase:false,groundFriction:.8,groundRestitution:.05,selfCollisions:false};
 doc.joints=[];

 addPart(doc,'chassis','chassis',[0,0,2],[0,0,0],'dynamic',.15);
 addPart(doc,'wheel','left-wheel',[0,32,0],[0,0,0],'dynamic',.85);
 addPart(doc,'wheel','right-wheel',[0,-32,0],[0,0,0],'dynamic',.85);
 addPart(doc,'bucket','bucket',[50,0,4],[0,0,0],'dynamic',.25);
 addPart(doc,'payload','payload',[53,0,6.2],[0,0,0],'dynamic',.1);

 const servoMotor=createMotorDocument('micro-servo-1143');
 doc.provenance={
  version:1,
  records:[...(servoMotor.provenance?.records??[])],
 };

 const leftDrive=jointAtWorldFrame(doc,'hinge','chassis','left-wheel',[0,32,18],[0,1,0]);
 leftDrive.id='drive-left-a';
 leftDrive.control={port:'A'};
 doc.joints!.push(leftDrive);

 const rightDrive=jointAtWorldFrame(doc,'hinge','chassis','right-wheel',[0,-32,18],[0,1,0]);
 rightDrive.id='drive-right-b';
 rightDrive.control={port:'B'};
 doc.joints!.push(rightDrive);

 for(const [key,original]of Object.entries(servoMotor.nodes)){
  const node=structuredClone(original);
  node.id=`bucket-${key}`;
  if(node.kind==='boolean')node.inputs=node.inputs.map(input=>`bucket-${input}`);
  if(servoMotor.roots.includes(key)){
   node.transform.position=[28,-18,22];
   node.transform.rotation=[-90,0,0];
  }
  node.name=t('Bucket tilt servo')+(key==='shaft'?' · '+t('Output spline'):'');
  doc.nodes[node.id]=node;
 }
 doc.roots.push('bucket-casing','bucket-shaft');
 fixed(doc,'chassis','bucket-casing');

 const deg=Math.PI/180;
 const bucketLimit=novaLoaderDimensions.bucketLimitDeg*deg;
 const bucketJoint=jointAtWorldFrame(doc,'hinge','bucket-casing','bucket-shaft',[28,9.18,22],[0,1,0]);
 bucketJoint.id='bucket-c';
 bucketJoint.limits=[-bucketLimit,bucketLimit];
 bucketJoint.control={port:'C'};
 doc.joints!.push(bucketJoint);
 fixed(doc,'bucket-shaft','bucket');

 addRobotElectronics(doc);
 doc.tracers=[{id:'loader-path',bodyId:'chassis',point:[0,0,10],color:'#d97706'}];
 return doc;
}

/** Lightweight catalogue silhouette. The inserted assembly uses the real source model. */
export function novaLoaderPreview(id:string):THREE.BufferGeometry{
 const geometries:THREE.BufferGeometry[]=[];
 if(id==='robot-nova-loader-fit')geometries.push(new THREE.BoxGeometry(68,22,4).translate(0,0,2));
 else if(id==='robot-nova-loader-print'){
  geometries.push(
   new THREE.BoxGeometry(66,48,18).translate(-25,-20,9),
   new THREE.CylinderGeometry(18,18,12,20).translate(50,35,18),
   new THREE.CylinderGeometry(18,18,12,20).translate(50,-10,18),
   new THREE.BoxGeometry(22,36,12).translate(-20,45,6),
   new THREE.BoxGeometry(12,12,12).translate(50,-45,6),
  );
 }else{
  geometries.push(
   new THREE.BoxGeometry(66,48,18).translate(-5,0,20),
   new THREE.CylinderGeometry(18,18,12,20).translate(0,32,18),
   new THREE.CylinderGeometry(18,18,12,20).translate(0,-32,18),
   new THREE.BoxGeometry(22,36,12).translate(50,0,18),
   new THREE.BoxGeometry(14,14,18).translate(69,0,9),
  );
 }
 const plain=geometries.map(g=>g.index?g.toNonIndexed():g);
 try{return mergeGeometries(plain)!;}finally{for(const g of new Set([...plain,...geometries]))g.dispose();}
}
