import {splineGauge} from './robot-parts.js';
import {addRobotElectronics} from './robot-electronics.js';
// SPDX-License-Identifier: BSD-3-Clause
// Original printable mechanics. Adafruit micro-servo 1143 derivatives retain their MIT provenance.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createDocument,defaultPartPhysics,defaultSimulationSettings,identityTransform,jointAtWorldFrame,t} from '@brickwright/cad-core';
import type {CadDocument,CodeProgram,SolidNode,Vec3} from '@brickwright/cad-core';
import {createMotorDocument} from './motor-models.js';

export const HERMES_CRANE_ID='robot-hermes-crane';
export const hermesCraneCatalog=[
 {id:HERMES_CRANE_ID,name:'Hermes 3-axis bridge crane',category:'Robots',description:'A PLA-printable overhead bridge crane with a lateral trolley slider (A), vertical hoist slider (B), Adafruit 1143 swivel spreader servo (C), and cargo crate.',keywords:'robot crane gantry bridge trolley hoist spreader servo crate pla printable adafruit 1143',color:'#0d9488'},
 {id:'robot-hermes-crane-print',name:'Hermes crane PLA print layout',category:'Robots',description:'All original PLA parts for the Hermes bridge crane (gantry frame, trolley, hoist bar, swivel spreader, cargo crate), laid out in support-free print orientation.',keywords:'robot crane pla gantry trolley hoist spreader crate print layout',color:'#0d9488'},
 {id:'robot-hermes-crane-fit',name:'Hermes crane spline & rail gauge',category:'Robots',description:'Micro-servo 1143 spline socket & trolley rail clearance coupon with 0.15–0.45 mm tolerance.',keywords:'robot crane tolerance coupon servo spline rail fit gauge 1143',color:'#e8ab47'},
];
export const isHermesCrane=(id:string)=>hermesCraneCatalog.some(p=>p.id===id);
export const hermesCraneDimensions=Object.freeze({
 bridgeLimitsMm:[-32,32] as const,
 hoistLimitsMm:[-16,0] as const,
 swivelLimitDeg:120,
});

const program=(source:string):CodeProgram=>({version:1,language:'brickwright-cad-script',parameters:{},source:'// Original Hermes 3-axis bridge crane part; BSD-3-Clause. Millimetres.\n'+source.trim()+'\n'});

export const hermesCranePartPrograms={
 gantry:program(`param web:mm=5;
let apron=extrude(6,[[-68,-33],[-61,-40],[61,-40],[68,-33],[68,33],[61,40],[-61,40],[-68,33]]);
let legs=forValues(x,[-58,58],forValues(s,[-1,1],hull(move([x,s*32,7],box(12,12,4)),move([x,s*21,84],box(9,8,8)))));
let rails=forValues(y,[-21,21],union(move([0,y,84],box(122,web,12)),move([0,y,90],box(126,10,3))));
let ties=forValues(x,[-58,58],move([x,0,80],box(10,44,6)));
let anchors=forValues(x,[-45,45],forValues(y,[-31,31],move([x,y,3],cylinder(2,10,16))));
return subtract(union(apron,legs,rails,ties),anchors);`),

 trolley:program(`let crown=move([0,0,24],box(32,56,6));
let well=move([0,0,14],box(26,30,28));
let guides=forValues(x,[-9,9],move([x,0,15],box(4.5,10.5,36)));
return subtract(union(crown,well),guides,move([0,0,16],box(9,16,36)));`),

 hookBar:program(`let plate=move([0,0,3],box(24,28,6));
let bars=forValues(x,[-9,9],move([x,0,25],box(4,10,42)));
return union(plate,bars);`),

 spreader:program(`param reach:mm=14;
let crosshead=hull(forValues(x,[-1,1],move([x*reach,0,5],cylinder(5,6,16))));
let fingers=forValues(x,[-1,1],move([x*reach,0,4],box(5,21,8)));
return subtract(union(crosshead,fingers),move([0,0,8],cylinder(2.65,8,24)));`),

 crate:program(`param wall:mm=2;
let bin=move([0,0,8],box(17,18,16));
let lips=forValues(z,[2,14],move([0,0,z],box(19,20,3)));
return subtract(union(bin,lips),move([0,0,10],box(17 mm-wall*2,18 mm-wall*2,16)));`),

 fit:program(splineGauge(4,10)),
} as const;

export type HermesCranePart=keyof typeof hermesCranePartPrograms;

const names:Record<HermesCranePart,string>={
 gantry:'Overhead gantry frame',
 trolley:'Lateral bridge trolley',
 hookBar:'Vertical hoist carriage',
 spreader:'Swivel spreader paddle',
 crate:'Cargo crate',
 fit:'Hermes crane spline & rail gauge',
};

const colors:Record<HermesCranePart,string>={
 gantry:'#30617a',
 trolley:'#e7a434',
 hookBar:'#6ac2c2',
 spreader:'#ffd15e',
 crate:'#dd6040',
 fit:'#e8ab47',
};

function addPart(doc:CadDocument,part:HermesCranePart,id:string,position:Vec3,rotation:Vec3=[0,0,0],motion:'dynamic'|'static'='dynamic',friction=.15){
 const node:SolidNode={
  id,
  name:t(names[part]),
  kind:'code',
  program:structuredClone(hermesCranePartPrograms[part]),
  transform:{...identityTransform(),position,rotation},
  color:colors[part],
  physics:{...defaultPartPhysics(),motion,densityKgM3:1240,material:'plastic',friction,restitution:.1,sourcePreset:HERMES_CRANE_ID},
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

export function createHermesCranePart(part:HermesCranePart):CadDocument{
 const doc=createDocument(t(names[part]));
 doc.id=`robot-hermes-crane-${part}`;
 doc.version=8;
 addPart(doc,part,part,[0,0,0]);
 return doc;
}

/** Assembled 3-axis overhead bridge crane (bridge A, hoist B, swivel C) with cargo crate. */
export function createHermesCraneDocument(id=HERMES_CRANE_ID):CadDocument{
 if(id==='robot-hermes-crane-fit')return createHermesCranePart('fit');
 const doc=createDocument(t(id==='robot-hermes-crane-print'?'Hermes crane PLA print layout':'Hermes 3-axis bridge crane'));
 doc.id=id;
 doc.version=8;
 if(id==='robot-hermes-crane-print'){
  addPart(doc,'gantry','gantry',[0,-40,0]);
  addPart(doc,'trolley','trolley',[-48,36,0]);
  addPart(doc,'hookBar','hook-bar',[-12,32,0]);
  addPart(doc,'spreader','spreader',[24,32,0]);
  addPart(doc,'crate','crate',[61,32,0]);
  return doc;
 }

 doc.simulation={...defaultSimulationSettings(),fixBase:true,groundFriction:.6,groundRestitution:.05,selfCollisions:false};
 doc.joints=[];

 addPart(doc,'gantry','gantry',[0,0,0],[0,0,0],'static',.08);
 addPart(doc,'trolley','trolley',[0,0,71]);
 addPart(doc,'hookBar','hook-bar',[0,0,60]);
 addPart(doc,'spreader','spreader',[0,0,24.5]);
 addPart(doc,'crate','crate',[25,0,6.2],[0,0,0],'dynamic',.08);

 const servoMotor=createMotorDocument('micro-servo-1143');
 doc.provenance={
  version:1,
  records:[...(servoMotor.provenance?.records??[])],
 };

 const bridgeSlider=jointAtWorldFrame(doc,'slider','gantry','trolley',[0,0,74],[1,0,0]);
 bridgeSlider.id='bridge-a';
 bridgeSlider.limits=[...hermesCraneDimensions.bridgeLimitsMm];
 bridgeSlider.control={port:'A'};
 doc.joints!.push(bridgeSlider);

 const hoistSlider=jointAtWorldFrame(doc,'slider','trolley','hook-bar',[0,0,64],[0,0,1]);
 hoistSlider.id='hoist-b';
 hoistSlider.limits=[...hermesCraneDimensions.hoistLimitsMm];
 hoistSlider.control={port:'B'};
 doc.joints!.push(hoistSlider);

 for(const [key,original]of Object.entries(servoMotor.nodes)){
  const node=structuredClone(original);
  node.id=`swivel-${key}`;
  if(node.kind==='boolean')node.inputs=node.inputs.map(input=>`swivel-${input}`);
  if(servoMotor.roots.includes(key)){
   node.transform.position=[0,0,60];
   node.transform.rotation=[180,0,0];
  }
  node.name=t('Swivel spreader servo')+(key==='shaft'?' · '+t('Output spline'):'');
  doc.nodes[node.id]=node;
 }
 doc.roots.push('swivel-casing','swivel-shaft');
 fixed(doc,'hook-bar','swivel-casing');

 const deg=Math.PI/180;
 const swivelLimit=hermesCraneDimensions.swivelLimitDeg*deg;
 const swivelJoint=jointAtWorldFrame(doc,'hinge','swivel-casing','swivel-shaft',[0,0,32.82],[0,0,-1]);
 swivelJoint.id='swivel-c';
 swivelJoint.limits=[-swivelLimit,swivelLimit];
 swivelJoint.control={port:'C'};
 doc.joints!.push(swivelJoint);
 fixed(doc,'swivel-shaft','spreader');

 addRobotElectronics(doc);
 doc.tracers=[{id:'crate-path',bodyId:'crate',point:[0,0,8],color:'#f59e0b'}];
 return doc;
}

/** Lightweight catalogue silhouette. The inserted assembly uses the real source model. */
export function hermesCranePreview(id:string):THREE.BufferGeometry{
 const geometries:THREE.BufferGeometry[]=[];
 if(id==='robot-hermes-crane-fit')geometries.push(new THREE.BoxGeometry(68,22,4).translate(0,0,2));
 else if(id==='robot-hermes-crane-print'){
  geometries.push(
   new THREE.BoxGeometry(124,80,6).translate(-10,-20,3),
   new THREE.BoxGeometry(28,28,8).translate(75,35,4),
   new THREE.BoxGeometry(20,28,8).translate(75,0,4),
   new THREE.BoxGeometry(36,10,8).translate(75,-35,4),
   new THREE.BoxGeometry(16,16,16).translate(75,-70,8),
  );
 }else{
  geometries.push(
   new THREE.BoxGeometry(124,80,6).translate(0,0,3),
   new THREE.BoxGeometry(12,80,82).translate(-56,0,47),
   new THREE.BoxGeometry(12,80,82).translate(56,0,47),
   new THREE.BoxGeometry(100,24,8).translate(0,0,84),
   new THREE.BoxGeometry(28,28,8).translate(0,0,74),
   new THREE.BoxGeometry(36,10,8).translate(0,0,27),
   new THREE.BoxGeometry(16,16,16).translate(24,0,14.2),
  );
 }
 const plain=geometries.map(g=>g.index?g.toNonIndexed():g);
 try{return mergeGeometries(plain)!;}finally{for(const g of new Set([...plain,...geometries]))g.dispose();}
}
