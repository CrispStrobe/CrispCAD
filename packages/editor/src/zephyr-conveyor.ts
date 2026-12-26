import {splineGauge} from './robot-parts.js';
import {addRobotElectronics} from './robot-electronics.js';
// SPDX-License-Identifier: BSD-3-Clause
// Original printable mechanics. Adafruit micro-servo 1143 derivatives retain their MIT provenance.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createDocument,defaultPartPhysics,defaultSimulationSettings,identityTransform,jointAtWorldFrame,t} from '@brickwright/cad-core';
import type {CadDocument,CodeProgram,SolidNode,Vec3} from '@brickwright/cad-core';
import {createMotorDocument} from './motor-models.js';

export const ZEPHYR_CONVEYOR_ID='robot-zephyr-conveyor';
export const zephyrConveyorCatalog=[
 {id:ZEPHYR_CONVEYOR_ID,name:'Zephyr 3-axis sorting conveyor',category:'Robots',description:'A PLA-printable parcel sorting conveyor with a linear feed pusher slider (A), continuous overhead paddle wheel (B), Adafruit 1143 diverter gate servo (C), and cargo parcel.',keywords:'robot conveyor belt paddle wheel diverter gate slider servo parcel pla printable adafruit 1143',color:'#0ea5e9'},
 {id:'robot-zephyr-conveyor-print',name:'Zephyr conveyor PLA print layout',category:'Robots',description:'All original PLA parts for the Zephyr sorting conveyor (conveyor bed, feed pusher, paddle wheel, diverter arm, parcel), laid out in support-free print orientation.',keywords:'robot conveyor pla bed pusher paddle diverter parcel print layout',color:'#0ea5e9'},
 {id:'robot-zephyr-conveyor-fit',name:'Zephyr conveyor spline & lane gauge',category:'Robots',description:'Micro-servo 1143 spline socket & conveyor lane clearance coupon with 0.15–0.45 mm tolerance.',keywords:'robot conveyor tolerance coupon servo spline lane fit gauge 1143',color:'#e8ab47'},
];
export const isZephyrConveyor=(id:string)=>zephyrConveyorCatalog.some(p=>p.id===id);
export const zephyrConveyorDimensions=Object.freeze({
 feedLimitsMm:[0,44] as const,
 gateLimitDeg:60,
});

const program=(source:string):CodeProgram=>({version:1,language:'brickwright-cad-script',parameters:{},source:'// Original Zephyr 3-axis sorting conveyor part; BSD-3-Clause. Millimetres.\n'+source.trim()+'\n'});

export const zephyrConveyorPartPrograms={
 frame:program(`param pitch:mm=10;
let apron=extrude(6,[[-73,-28],[33,-28],[39,-43],[65,-43],[73,-35],[73,27],[67,33],[-67,33],[-73,27]]);
let rails=forValues(y,[-24,24],move([-18,y,11],box(106,4,10)));
let bearings=forValues(y,[-23,23],hull(move([22,y,11],box(18,6,8)),move([22,y,28],rotate([90,0,0],cylinder(6,6,20)))));
let axle=move([22,0,28],rotate([90,0,0],cylinder(3.3,60,20)));
let slots=forRange(i,0,12,1,move([-60 mm+i*pitch,0,6],box(2,34,2)));
return subtract(union(apron,rails,bearings),axle,slots);`),

 pusher:program(`let shoe=move([0,0,2],box(17,36,4));
let blade=move([6,0,8],box(5,38,12));
let braces=forValues(y,[-14,14],hull(move([-7,y,3],box(2,4,2)),move([5,y,13],box(2,4,2))));
return union(shoe,blade,braces);`),

 paddleWheel:program(`let axle=rotate([90,0,0],cylinder(3,54,20));
let boss=rotate([90,0,0],cylinder(6,31,24));
let paddles=forRange(i,0,270,90,rotate([0,i,0],move([0,0,9],box(4,30,10))));
return move([0,0,14],union(axle,boss,paddles));`),

 diverter:program(`let arm=hull(move([0,0,27],cylinder(6,6,20)),move([0,32,27],cylinder(4,6,20)));
let blade=move([0,32,13],box(5,15,26));
return subtract(union(arm,blade),move([0,0,25],cylinder(2.65,5,24)));`),

 parcel:program(`let carton=move([0,0,6.5],box(15,18,13));
let band=move([0,0,7],box(4,19,14));
return union(carton,band);`),

 fit:program(splineGauge(5,12)),
} as const;

export type ZephyrConveyorPart=keyof typeof zephyrConveyorPartPrograms;

const names:Record<ZephyrConveyorPart,string>={
 frame:'Conveyor lane & guide rails',
 pusher:'Linear feed pusher',
 paddleWheel:'Continuous paddle wheel',
 diverter:'Exit diverter gate',
 parcel:'Cargo parcel',
 fit:'Zephyr conveyor spline & lane gauge',
};

const colors:Record<ZephyrConveyorPart,string>={
 frame:'#36576f',
 pusher:'#e86630',
 paddleWheel:'#1eb5b4',
 diverter:'#f7b342',
 parcel:'#db9863',
 fit:'#e8ab47',
};

function addPart(doc:CadDocument,part:ZephyrConveyorPart,id:string,position:Vec3,rotation:Vec3=[0,0,0],motion:'dynamic'|'static'='dynamic',friction=.15){
 const node:SolidNode={
  id,
  name:t(names[part]),
  kind:'code',
  program:structuredClone(zephyrConveyorPartPrograms[part]),
  transform:{...identityTransform(),position,rotation},
  color:colors[part],
  physics:{...defaultPartPhysics(),motion,densityKgM3:1240,material:'plastic',friction,restitution:.1,sourcePreset:ZEPHYR_CONVEYOR_ID},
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

export function createZephyrConveyorPart(part:ZephyrConveyorPart):CadDocument{
 const doc=createDocument(t(names[part]));
 doc.id=`robot-zephyr-conveyor-${part}`;
 doc.version=8;
 addPart(doc,part,part,[0,0,0]);
 return doc;
}

/** Assembled 3-axis sorting conveyor (feed A, paddle wheel B, diverter gate C) with parcel. */
export function createZephyrConveyorDocument(id=ZEPHYR_CONVEYOR_ID):CadDocument{
 if(id==='robot-zephyr-conveyor-fit')return createZephyrConveyorPart('fit');
 const doc=createDocument(t(id==='robot-zephyr-conveyor-print'?'Zephyr conveyor PLA print layout':'Zephyr 3-axis sorting conveyor'));
 doc.id=id;
 doc.version=8;
 if(id==='robot-zephyr-conveyor-print'){
  addPart(doc,'frame','frame',[0,-35,0]);
  addPart(doc,'pusher','pusher',[-60,37,0]);
  addPart(doc,'paddleWheel','paddle-wheel',[-30,44,0]);
  addPart(doc,'diverter','diverter',[3,20,0]);
  addPart(doc,'parcel','parcel',[34,35,0]);
  return doc;
 }

 doc.simulation={...defaultSimulationSettings(),fixBase:true,groundFriction:.6,groundRestitution:.05,selfCollisions:false};
 doc.joints=[];

 addPart(doc,'frame','frame',[0,0,0],[0,0,0],'static',.04);
 addPart(doc,'pusher','pusher',[-48,0,6.25]);
 addPart(doc,'paddleWheel','paddle-wheel',[22,0,14]);
 addPart(doc,'diverter','diverter',[50,-34,10]);
 addPart(doc,'parcel','parcel',[-26,0,6.2],[0,0,0],'dynamic',.04);

 const servoMotor=createMotorDocument('micro-servo-1143');
 doc.provenance={
  version:1,
  records:[...(servoMotor.provenance?.records??[])],
 };

 const feedSlider=jointAtWorldFrame(doc,'slider','frame','pusher',[-48,0,15],[1,0,0]);
 feedSlider.id='feed-a';
 feedSlider.limits=[...zephyrConveyorDimensions.feedLimitsMm];
 feedSlider.control={port:'A'};
 doc.joints!.push(feedSlider);

 const rollerJoint=jointAtWorldFrame(doc,'hinge','frame','paddle-wheel',[22,0,28],[0,1,0]);
 rollerJoint.id='roller-b';
 rollerJoint.control={port:'B'};
 doc.joints!.push(rollerJoint);

 for(const [key,original]of Object.entries(servoMotor.nodes)){
  const node=structuredClone(original);
  node.id=`gate-${key}`;
  if(node.kind==='boolean')node.inputs=node.inputs.map(input=>`gate-${input}`);
  if(servoMotor.roots.includes(key)){
   node.transform.position=[50,-34,6];
   node.transform.rotation=[0,0,0];
  }
  node.name=t('Exit diverter servo')+(key==='shaft'?' · '+t('Output spline'):'');
  doc.nodes[node.id]=node;
 }
 doc.roots.push('gate-casing','gate-shaft');
 fixed(doc,'frame','gate-casing');

 const deg=Math.PI/180;
 const gateLimit=zephyrConveyorDimensions.gateLimitDeg*deg;
 const gateJoint=jointAtWorldFrame(doc,'hinge','gate-casing','gate-shaft',[50,-34,33.18],[0,0,1]);
 gateJoint.id='gate-c';
 gateJoint.limits=[-gateLimit,gateLimit];
 gateJoint.control={port:'C'};
 doc.joints!.push(gateJoint);
 fixed(doc,'gate-shaft','diverter');

 addRobotElectronics(doc);
 doc.tracers=[{id:'parcel-path',bodyId:'parcel',point:[0,0,7],color:'#f59e0b'}];
 return doc;
}

/** Lightweight catalogue silhouette. The inserted assembly uses the real source model. */
export function zephyrConveyorPreview(id:string):THREE.BufferGeometry{
 const geometries:THREE.BufferGeometry[]=[];
 if(id==='robot-zephyr-conveyor-fit')geometries.push(new THREE.BoxGeometry(68,22,4).translate(0,0,2));
 else if(id==='robot-zephyr-conveyor-print'){
  geometries.push(
   new THREE.BoxGeometry(140,68,6).translate(0,-30,3),
   new THREE.BoxGeometry(12,22,14).translate(-45,35,7),
   new THREE.BoxGeometry(28,12,14).translate(-10,35,7),
   new THREE.BoxGeometry(8,34,8).translate(30,49,28),
   new THREE.BoxGeometry(14,14,14).translate(65,35,7),
  );
 }else{
  geometries.push(
   new THREE.BoxGeometry(140,68,6).translate(0,0,3),
   new THREE.BoxGeometry(12,22,14).translate(-48,0,15),
   new THREE.BoxGeometry(28,12,14).translate(22,0,28),
   new THREE.BoxGeometry(8,34,8).translate(50,-20,39),
   new THREE.BoxGeometry(14,14,14).translate(-26,0,13.2),
  );
 }
 const plain=geometries.map(g=>g.index?g.toNonIndexed():g);
 try{return mergeGeometries(plain)!;}finally{for(const g of new Set([...plain,...geometries]))g.dispose();}
}
