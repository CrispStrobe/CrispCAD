import candidates from './robot-assets/titan-vise-collisions.json' with {type:'json'};
import {splineGauge} from './robot-parts.js';
import {addRobotElectronics} from './robot-electronics.js';
// SPDX-License-Identifier: BSD-3-Clause
// Original printable mechanics. Adafruit micro-servo 1143 derivatives retain their MIT provenance.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createDocument,defaultPartPhysics,defaultSimulationSettings,identityTransform,jointAtWorldFrame,t} from '@brickwright/cad-core';
import type {CadDocument,CodeProgram,SolidNode,Vec3} from '@brickwright/cad-core';
import {createMotorDocument} from './motor-models.js';

export const TITAN_VISE_ID='robot-titan-vise';
export const titanViseCatalog=[
 {id:TITAN_VISE_ID,name:'Titan 3-axis rotary vise',category:'Robots',description:'A PLA-printable rotary indexing vise with an Adafruit 1143 turntable servo (A), opposing left (B) and right (C) clamping jaw sliders, and a removable workpiece block.',keywords:'robot vise clamp rotary indexer jaws slider servo workpiece pla printable adafruit 1143',color:'#ea580c'},
 {id:'robot-titan-vise-print',name:'Titan vise PLA print layout',category:'Robots',description:'PLA parts for Titan rotary vise (deck base, rotary bed, left & right clamping jaws, workpiece). Export individually and check orientation and supports.',keywords:'robot vise pla base bed jaws workpiece print layout',color:'#ea580c'},
 {id:'robot-titan-vise-fit',name:'Titan vise spline & jaw gauge',category:'Robots',description:'Micro-servo 1143 spline socket & jaw rail clearance coupon with 0.15–0.45 mm tolerance.',keywords:'robot vise tolerance coupon servo spline jaw fit gauge 1143',color:'#e8ab47'},
];
export const isTitanVise=(id:string)=>titanViseCatalog.some(p=>p.id===id);
export const titanViseDimensions=Object.freeze({
 indexerLimitDeg:120,
 jawLimitsMm:[0,17] as const,
});

const program=(source:string):CodeProgram=>({version:1,language:'brickwright-cad-script',parameters:{},source:'// Original Titan 3-axis rotary vise part; BSD-3-Clause. Millimetres.\n'+source.trim()+'\n'});

export const titanVisePartPrograms={
 base:program(`param bolt:mm=1.8;
let shoe=extrude(6,[[-60,-30],[-48,-42],[48,-42],[60,-30],[60,30],[48,42],[-48,42],[-60,30]]);
let skirt=move([0,0,17],frustum(35,25,22,32));
let race=move([0,0,31],cylinder(27,6,40));
let pocket=move([0,5,21],box(13,33,31));
let bolts=forValues(x,[-47,47],forValues(y,[-29,29],move([x,y,3],cylinder(bolt,10,16))));
let keys=forRange(i,0,330,30,rotate([0,0,i],move([26,0,32],box(4,2,5))));
return subtract(union(shoe,skirt,race),pocket,bolts,keys);`),

 rotaryBed:program(`param rail:mm=4;
let slide=extrude(6,[[-43,-16],[-39,-20],[39,-20],[43,-16],[43,16],[39,20],[-39,20],[-43,16]]);
let boss=move([0,0,3],cylinder(26,6,40));
let rails=forValues(y,[-12,12],move([0,y,7],box(82,rail,2)));
let socket=move([0,0,0],cylinder(2.65,5,24));
let pilot=move([0,0,8],cylinder(2.6,6,20));
return subtract(union(slide,boss,rails,pilot),socket,cylinder(1.1,26,16));`),

 jawLeft:program(`param tooth:mm=1.2;
let shoe=move([0,0,2],box(16,35,4));
let cheek=move([-2,0,10],box(12,27,14));
let pad=move([5,0,11],box(6,27,12));
let grooves=forRange(i,-3,3,1,move([8,i*3.5,11],rotate([0,0,45],box(tooth,tooth,16))));
let ways=forValues(y,[-12,12],move([0,y,1],box(20,4.5,3)));
return subtract(union(shoe,cheek,pad),grooves,ways);`),

 jawRight:program(`param tooth:mm=1.2;
let shoe=move([0,0,2],box(16,35,4));
let cheek=move([-2,0,10],box(12,27,14));
let pad=move([5,0,11],box(6,27,12));
let grooves=forRange(i,-3,3,1,move([8,i*3.5,11],rotate([0,0,45],box(tooth,tooth,16))));
let ways=forValues(y,[-12,12],move([0,y,1],box(20,4.5,3)));
return subtract(union(shoe,cheek,pad),grooves,ways);`),

 workpiece:program(`param bore:mm=3;
let stock=extrude(18,[[-8,-5],[-5,-8],[5,-8],[8,-5],[8,5],[5,8],[-5,8],[-8,5]]);
return subtract(stock,move([0,0,9],cylinder(bore,24,24)));`),

 fit:program(splineGauge(4,2)),
} as const;

export type TitanVisePart=keyof typeof titanVisePartPrograms;

const names:Record<TitanVisePart,string>={
 base:'Vise deck & guide base',
 rotaryBed:'Rotary indexing bed',
 jawLeft:'Left clamping jaw',
 jawRight:'Right clamping jaw',
 workpiece:'Workpiece block',
 fit:'Titan vise spline & jaw gauge',
};

const colors:Record<TitanVisePart,string>={
 base:'#374f66',
 rotaryBed:'#bd5229',
 jawLeft:'#ffa348',
 jawRight:'#ffa348',
 workpiece:'#8cc5cc',
 fit:'#e8ab47',
};

function addPart(doc:CadDocument,part:TitanVisePart,id:string,position:Vec3,rotation:Vec3=[0,0,0],motion:'dynamic'|'static'='dynamic',friction=.35){
 const contact=part==='rotaryBed'||part==='workpiece'?candidates.records[part]:undefined;
 const node:SolidNode={
  id,
  name:t(names[part]),
  kind:'code',
  program:structuredClone(titanVisePartPrograms[part]),
  transform:{...identityTransform(),position,rotation},
  color:colors[part],
  physics:{...defaultPartPhysics(),motion,densityKgM3:1240,material:'plastic',friction,restitution:.1,sourcePreset:TITAN_VISE_ID,...(contact?{collisionAssembly:structuredClone(contact.hulls)}:{})},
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

export function createTitanVisePart(part:TitanVisePart):CadDocument{
 const doc=createDocument(t(names[part]));
 doc.id=`robot-titan-vise-${part}`;
 doc.version=8;
 addPart(doc,part,part,[0,0,0]);
 return doc;
}

/** Assembled 3-axis rotary vise (indexer A, left jaw B, right jaw C) with workpiece. */
export function createTitanViseDocument(id=TITAN_VISE_ID):CadDocument{
 if(id==='robot-titan-vise-fit')return createTitanVisePart('fit');
 const doc=createDocument(t(id==='robot-titan-vise-print'?'Titan vise PLA print layout':'Titan 3-axis rotary vise'));
 doc.id=id;
 doc.version=8;
 if(id==='robot-titan-vise-print'){
  addPart(doc,'base','base',[0,-40,0]);
  addPart(doc,'rotaryBed','rotary-bed',[-24,36,0]);
  addPart(doc,'jawLeft','jaw-left',[34,35,0]);
  addPart(doc,'jawRight','jaw-right',[56,35,0]);
  addPart(doc,'workpiece','workpiece',[78,35,0]);
  return doc;
 }

 doc.simulation={...defaultSimulationSettings(),fixBase:true,groundFriction:.6,groundRestitution:.05,selfCollisions:false};
 doc.joints=[];

 addPart(doc,'base','base',[0,0,0],[0,0,0],'static',.2);
 addPart(doc,'rotaryBed','rotary-bed',[0,0,35],[0,0,0],'dynamic',.4);
 addPart(doc,'jawLeft','jaw-left',[-33,0,41.2],[0,0,0],'dynamic',.45);
 addPart(doc,'jawRight','jaw-right',[33,0,41.2],[0,0,180],'dynamic',.45);
 addPart(doc,'workpiece','workpiece',[0,0,41.2],[0,0,0],'dynamic',.4);

 const servoMotor=createMotorDocument('micro-servo-1143');
 doc.provenance={
  version:1,
  records:[...(servoMotor.provenance?.records??[])],
 };

 for(const [key,original]of Object.entries(servoMotor.nodes)){
  const node=structuredClone(original);
  node.id=`indexer-${key}`;
  if(node.kind==='boolean')node.inputs=node.inputs.map(input=>`indexer-${input}`);
  if(servoMotor.roots.includes(key)){
   node.transform.position=[0,0,6];
   node.transform.rotation=[0,0,0];
  }
  node.name=t('Rotary indexer servo')+(key==='shaft'?' · '+t('Output spline'):'');
  doc.nodes[node.id]=node;
 }
 doc.roots.push('indexer-casing','indexer-shaft');
 fixed(doc,'base','indexer-casing');

 const deg=Math.PI/180;
 const indexerLimit=titanViseDimensions.indexerLimitDeg*deg;
 const indexerJoint=jointAtWorldFrame(doc,'hinge','indexer-casing','indexer-shaft',[0,0,33.18],[0,0,1]);
 indexerJoint.id='indexer-a';
 indexerJoint.limits=[-indexerLimit,indexerLimit];
 indexerJoint.control={port:'A'};
 doc.joints!.push(indexerJoint);
 fixed(doc,'indexer-shaft','rotary-bed');

 const leftSlider=jointAtWorldFrame(doc,'slider','rotary-bed','jaw-left',[-33,0,48],[1,0,0]);
 leftSlider.id='jaw-left-b';
 leftSlider.limits=[...titanViseDimensions.jawLimitsMm];
 leftSlider.control={port:'B'};
 doc.joints!.push(leftSlider);

 const rightSlider=jointAtWorldFrame(doc,'slider','rotary-bed','jaw-right',[33,0,48],[-1,0,0]);
 rightSlider.id='jaw-right-c';
 rightSlider.limits=[...titanViseDimensions.jawLimitsMm];
 rightSlider.control={port:'C'};
 doc.joints!.push(rightSlider);

 addRobotElectronics(doc);
 doc.tracers=[{id:'workpiece-spin',bodyId:'workpiece',point:[8,0,7],color:'#f59e0b'}];
 return doc;
}

/** Lightweight catalogue silhouette. The inserted assembly uses the real source model. */
export function titanVisePreview(id:string):THREE.BufferGeometry{
 const geometries:THREE.BufferGeometry[]=[];
 if(id==='robot-titan-vise-fit')geometries.push(new THREE.BoxGeometry(68,22,4).translate(0,0,2));
 else if(id==='robot-titan-vise-print'){
  geometries.push(
   new THREE.BoxGeometry(120,84,6).translate(0,-40,3),
   new THREE.CylinderGeometry(22,22,6,20).rotateX(Math.PI/2).translate(-40,35,3),
   new THREE.BoxGeometry(16,22,12).translate(10,35,6),
   new THREE.BoxGeometry(16,22,12).translate(40,35,6),
   new THREE.BoxGeometry(16,16,14).translate(70,35,7),
  );
 }else{
  geometries.push(
   new THREE.BoxGeometry(120,84,6).translate(0,0,3),
   new THREE.CylinderGeometry(22,22,6,20).rotateX(Math.PI/2).translate(0,0,38),
   new THREE.BoxGeometry(16,22,12).translate(-33,0,48),
   new THREE.BoxGeometry(16,22,12).translate(33,0,48),
   new THREE.BoxGeometry(16,16,14).translate(0,0,48.2),
  );
 }
 const plain=geometries.map(g=>g.index?g.toNonIndexed():g);
 try{return mergeGeometries(plain)!;}finally{for(const g of new Set([...plain,...geometries]))g.dispose();}
}
