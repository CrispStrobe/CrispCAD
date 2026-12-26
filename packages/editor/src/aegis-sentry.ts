import {splineGauge} from './robot-parts.js';
import {addRobotElectronics} from './robot-electronics.js';
// SPDX-License-Identifier: BSD-3-Clause
// Original printable mechanics. Adafruit micro-servo 1143 derivatives retain their MIT provenance.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createDocument,defaultPartPhysics,defaultSimulationSettings,identityTransform,jointAtWorldFrame,t} from '@brickwright/cad-core';
import type {CadDocument,CodeProgram,SolidNode,Vec3} from '@brickwright/cad-core';
import {createMotorDocument} from './motor-models.js';

export const AEGIS_SENTRY_ID='robot-aegis-sentry';
export const aegisSentryCatalog=[
 {id:AEGIS_SENTRY_ID,name:'Aegis 3-axis sentry gate',category:'Robots',description:'A PLA-printable courtyard sentry station with an Adafruit 1143 sweep boom servo (A), linear sliding gate bar (B), east latch gate servo (C), and target pod.',keywords:'robot sentry gate barrier boom latch slider servo pod pla printable adafruit 1143',color:'#be123c'},
 {id:'robot-aegis-sentry-print',name:'Aegis sentry PLA print layout',category:'Robots',description:'All original PLA parts for the Aegis sentry gate (courtyard & tower, sweep boom, sliding gate bar, latch arm, target pod), laid out in support-free print orientation.',keywords:'robot sentry pla outpost boom gate latch pod print layout',color:'#be123c'},
 {id:'robot-aegis-sentry-fit',name:'Aegis sentry spline & gate gauge',category:'Robots',description:'Micro-servo 1143 spline socket & gate rail clearance coupon with 0.15–0.45 mm tolerance.',keywords:'robot sentry tolerance coupon servo spline gate fit gauge 1143',color:'#e8ab47'},
];
export const isAegisSentry=(id:string)=>aegisSentryCatalog.some(p=>p.id===id);
export const aegisSentryDimensions=Object.freeze({
 sweepLimitDeg:120,
 gateLimitsMm:[-26,26] as const,
 latchLimitDeg:65,
});

const program=(source:string):CodeProgram=>({version:1,language:'brickwright-cad-script',parameters:{},source:'// Original Aegis 3-axis sentry gate part; BSD-3-Clause. Millimetres.\n'+source.trim()+'\n'});

export const aegisSentryPartPrograms={
 outpost:program(`param bolt:mm=2;
let bed=extrude(6,[[-60,-36],[-48,-48],[48,-48],[60,-36],[60,47],[-48,47],[-60,35]]);
let tower=move([-34,0,22],frustum(23,15,32,8));
let cap=move([-34,0,36],box(28,33,4));
let runner=forValues(x,[29,43],move([x,-20,7],box(3,52,2)));
let anchors=forValues(x,[-46,46],forValues(y,[-37,37],move([x,y,3],cylinder(bolt,10,16))));
let hatch=move([-34,0,20],rotate([90,0,0],cylinder(8,50,12)));
return subtract(union(bed,tower,cap,runner),anchors,hatch);`),

 sweepBoom:program(`param reach:mm=48;
let arm=hull(move([0,0,63],cylinder(8,8,20)),move([reach,0,63],cylinder(5,8,20)));
let blade=hull(move([reach,0,4],box(7,12,8)),move([reach,0,62],box(7,8,5)));
let cuts=forRange(i,0,2,1,move([13+i*11,0,63],cylinder(3,12,16)));
return subtract(union(arm,blade),cuts,move([0,0,60],cylinder(2.65,5,24)));`),

 gateBar:program(`let sill=move([0,0,2],box(10,36,4));
let fence=move([0,0,9],box(5,36,12));
let ports=forValues(y,[-10,0,10],move([0,y,9],rotate([0,90,0],cylinder(3,12,12))));
return subtract(union(sill,fence),ports);`),

 latch:program(`let arm=hull(move([0,0,27],cylinder(6,7,16)),move([-22,0,27],cylinder(4,7,16)));
let pawl=move([-22,0,13],box(6,9,26));
return subtract(union(arm,pawl),move([0,0,24],cylinder(2.65,6,20)));`),

 pod:program(`let puck=move([0,0,6],cylinder(7,12,8));
let collar=move([0,0,12],cylinder(8,3,8));
return subtract(union(puck,collar),move([0,0,13],cylinder(4,5,8)));`),

 fit:program(splineGauge(10,12)),
} as const;

export type AegisSentryPart=keyof typeof aegisSentryPartPrograms;

const names:Record<AegisSentryPart,string>={
 outpost:'Sentry courtyard & tower',
 sweepBoom:'Rotating sweep boom',
 gateBar:'Sliding security gate',
 latch:'East latch arm',
 pod:'Courtyard target pod',
 fit:'Aegis sentry spline & gate gauge',
};

const colors:Record<AegisSentryPart,string>={
 outpost:'#374c67',
 sweepBoom:'#ec5a40',
 gateBar:'#f9c555',
 latch:'#4bc2b9',
 pod:'#80c8de',
 fit:'#e8ab47',
};

function addPart(doc:CadDocument,part:AegisSentryPart,id:string,position:Vec3,rotation:Vec3=[0,0,0],motion:'dynamic'|'static'='dynamic',friction=.08){
 const node:SolidNode={
  id,
  name:t(names[part]),
  kind:'code',
  program:structuredClone(aegisSentryPartPrograms[part]),
  transform:{...identityTransform(),position,rotation},
  color:colors[part],
  physics:{...defaultPartPhysics(),motion,densityKgM3:1240,material:'plastic',friction,restitution:.1,sourcePreset:AEGIS_SENTRY_ID},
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

export function createAegisSentryPart(part:AegisSentryPart):CadDocument{
 const doc=createDocument(t(names[part]));
 doc.id=`robot-aegis-sentry-${part}`;
 doc.version=8;
 addPart(doc,part,part,[0,0,0]);
 return doc;
}

/** Assembled 3-axis sentry gate (sweep boom A, sliding gate B, latch C) with pod. */
export function createAegisSentryDocument(id=AEGIS_SENTRY_ID):CadDocument{
 if(id==='robot-aegis-sentry-fit')return createAegisSentryPart('fit');
 const doc=createDocument(t(id==='robot-aegis-sentry-print'?'Aegis sentry PLA print layout':'Aegis 3-axis sentry gate'));
 doc.id=id;
 doc.version=8;
 if(id==='robot-aegis-sentry-print'){
  addPart(doc,'outpost','outpost',[0,-32,0]);
  addPart(doc,'sweepBoom','sweep-boom',[-62,40,0]);
  addPart(doc,'gateBar','gate-bar',[10,48,0]);
  addPart(doc,'latch','latch',[58,40,0]);
  addPart(doc,'pod','pod',[64,67,0]);
  return doc;
 }

 doc.simulation={...defaultSimulationSettings(),fixBase:true,groundFriction:.6,groundRestitution:.05,selfCollisions:false};
 doc.joints=[];

 addPart(doc,'outpost','outpost',[0,0,0],[0,0,0],'static',.06);
 addPart(doc,'sweepBoom','sweep-boom',[-34,0,8]);
 addPart(doc,'gateBar','gate-bar',[36,-24,8]);
 addPart(doc,'latch','latch',[42,32,10]);
 addPart(doc,'pod','pod',[14,14,6.2],[0,0,0],'dynamic',.06);

 const servoMotor=createMotorDocument('micro-servo-1143');
 doc.provenance={
  version:1,
  records:[...(servoMotor.provenance?.records??[])],
 };

 const addServo=(prefix:string,label:string,port:'A'|'C',position:Vec3,rotation:Vec3,anchor:Vec3,axis:Vec3,limits:[number,number],host:string,driven:string)=>{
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
 const sweepLimit=aegisSentryDimensions.sweepLimitDeg*deg;
 const latchLimit=aegisSentryDimensions.latchLimitDeg*deg;

 addServo('sweep','Sweep boom servo','A',[-34,0,38],[0,0,0],[-34,0,65.18],[0,0,1],[-sweepLimit,sweepLimit],'outpost','sweep-boom');

 const gateSlider=jointAtWorldFrame(doc,'slider','outpost','gate-bar',[36,-24,14],[0,1,0]);
 gateSlider.id='gate-b';
 gateSlider.limits=[...aegisSentryDimensions.gateLimitsMm];
 gateSlider.control={port:'B'};
 doc.joints!.push(gateSlider);

 addServo('latch','East latch servo','C',[42,32,6],[0,0,0],[42,32,33.18],[0,0,1],[-latchLimit,latchLimit],'outpost','latch');

 addRobotElectronics(doc);
 doc.tracers=[{id:'pod-path',bodyId:'pod',point:[0,0,7],color:'#f59e0b'}];
 return doc;
}

/** Lightweight catalogue silhouette. The inserted assembly uses the real source model. */
export function aegisSentryPreview(id:string):THREE.BufferGeometry{
 const geometries:THREE.BufferGeometry[]=[];
 if(id==='robot-aegis-sentry-fit')geometries.push(new THREE.BoxGeometry(68,22,4).translate(0,0,2));
 else if(id==='robot-aegis-sentry-print'){
  geometries.push(
   new THREE.BoxGeometry(120,96,6).translate(-15,-20,3),
   new THREE.BoxGeometry(60,10,8).translate(77,35,63),
   new THREE.BoxGeometry(10,36,12).translate(55,0,6),
   new THREE.BoxGeometry(30,8,8).translate(43,-35,28),
   new THREE.BoxGeometry(14,14,14).translate(55,-65,7),
  );
 }else{
  geometries.push(
   new THREE.BoxGeometry(120,96,6).translate(0,0,3),
   new THREE.BoxGeometry(24,24,32).translate(-34,0,22),
   new THREE.BoxGeometry(60,10,8).translate(-12,0,71),
   new THREE.BoxGeometry(10,36,12).translate(36,-24,14),
   new THREE.BoxGeometry(30,8,8).translate(30,32,39),
   new THREE.BoxGeometry(14,14,14).translate(14,14,13.2),
  );
 }
 const plain=geometries.map(g=>g.index?g.toNonIndexed():g);
 try{return mergeGeometries(plain)!;}finally{for(const g of new Set([...plain,...geometries]))g.dispose();}
}
