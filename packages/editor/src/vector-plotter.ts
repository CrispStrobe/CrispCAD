import {splineGauge} from './robot-parts.js';
import {addRobotElectronics} from './robot-electronics.js';
// SPDX-License-Identifier: BSD-3-Clause
// Original printable mechanics. Adafruit micro-servo 1143 derivatives retain their MIT provenance.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createDocument,defaultPartPhysics,defaultSimulationSettings,identityTransform,jointAtWorldFrame,t} from '@brickwright/cad-core';
import type {CadDocument,CodeProgram,SolidNode,Vec3} from '@brickwright/cad-core';
import {createMotorDocument} from './motor-models.js';

export const VECTOR_PLOTTER_ID='robot-vector-plotter';
export const vectorPlotterCatalog=[
 {id:VECTOR_PLOTTER_ID,name:'Vector 3-axis XY plotter',category:'Robots',description:'A PLA-printable XY-Z CNC plotter with Y-gantry slider (A), X-carriage slider (B), Adafruit 1143 rotary stylus arm servo (C), and movable token.',keywords:'robot plotter cnc xy gantry carriage stylus pen servo token pla printable adafruit 1143',color:'#6366f1'},
 {id:'robot-vector-plotter-print',name:'Vector plotter PLA print layout',category:'Robots',description:'All original PLA parts for the Vector XY plotter (bed frame, Y-gantry bridge, X-carriage, stylus arm, token), laid out in support-free print orientation.',keywords:'robot plotter pla frame gantry carriage stylus token print layout',color:'#6366f1'},
 {id:'robot-vector-plotter-fit',name:'Vector plotter spline & rail gauge',category:'Robots',description:'Micro-servo 1143 spline socket & XY gantry rail clearance coupon with 0.15–0.45 mm tolerance.',keywords:'robot plotter tolerance coupon servo spline rail fit gauge 1143',color:'#e8ab47'},
];
export const isVectorPlotter=(id:string)=>vectorPlotterCatalog.some(p=>p.id===id);
export const vectorPlotterDimensions=Object.freeze({
 yLimitsMm:[-35,35] as const,
 xLimitsMm:[-30,30] as const,
 penLimitDeg:55,
});

const program=(source:string):CodeProgram=>({version:1,language:'brickwright-cad-script',parameters:{},source:'// Original Vector 3-axis XY plotter part; BSD-3-Clause. Millimetres.\n'+source.trim()+'\n'});

export const vectorPlotterPartPrograms={
 frame:program(`param web:mm=5;
let platen=extrude(6,[[-66,-54],[-60,-60],[60,-60],[66,-54],[66,54],[60,60],[-60,60],[-66,54]]);
let rails=forValues(x,[-56,56],union(move([x,0,18],box(web,116,24)),move([x,0,31],box(10,116,3))));
let windows=forRange(i,-2,2,1,move([0,i*21,18],rotate([0,90,0],cylinder(7,130,16))));
let rule=forRange(i,-4,4,1,move([i*10,-54,6],box(1.5,7,2)));
return subtract(union(platen,rails),windows,rule);`),

 bridge:program(`let rail=move([0,-15,5],box(126,12,10));
let shoes=forValues(x,[-56,56],move([x,-15,3],box(16,24,6)));
let ways=forValues(x,[-56,56],move([x,-15,0],box(10.5,26,2)));
return subtract(union(rail,shoes),ways);`),

 carriage:program(`let bed=move([0,-1,4],box(26,46,8));
let guards=forValues(x,[-10,10],move([x,4,14],box(4,30,14)));
let way=move([0,-15,0],box(28,12.5,2));
return subtract(union(bed,guards),way);`),

 penArm:program(`param nib:mm=2;
let link=hull(move([0,0,72],cylinder(6,6,20)),move([33,0,72],cylinder(5,6,20)));
let pen=move([33,0,40],cylinder(4,66,16));
let point=move([33,0,4],frustum(nib,4,8,16));
let socket=move([0,0,69],cylinder(2.65,6,24));
return subtract(union(link,pen,point),socket);`),

 token:program(`let puck=move([0,0,5],cylinder(8,10,24));
return subtract(puck,move([0,0,9],cylinder(5,4,24)));`),

 fit:program(splineGauge(12,10)),
} as const;

export type VectorPlotterPart=keyof typeof vectorPlotterPartPrograms;

const names:Record<VectorPlotterPart,string>={
 frame:'Plotter bed & Y-rail frame',
 bridge:'Y-axis gantry bridge',
 carriage:'X-axis sliding carriage',
 penArm:'Rotary stylus arm',
 token:'Plotter target token',
 fit:'Vector plotter spline & rail gauge',
};

const colors:Record<VectorPlotterPart,string>={
 frame:'#435778',
 bridge:'#7161c6',
 carriage:'#53c0c6',
 penArm:'#ffb142',
 token:'#ed6143',
 fit:'#e8ab47',
};

function addPart(doc:CadDocument,part:VectorPlotterPart,id:string,position:Vec3,rotation:Vec3=[0,0,0],motion:'dynamic'|'static'='dynamic',friction=.08){
 const node:SolidNode={
  id,
  name:t(names[part]),
  kind:'code',
  program:structuredClone(vectorPlotterPartPrograms[part]),
  transform:{...identityTransform(),position,rotation},
  color:colors[part],
  physics:{...defaultPartPhysics(),motion,densityKgM3:1240,material:'plastic',friction,restitution:.1,sourcePreset:VECTOR_PLOTTER_ID},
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

export function createVectorPlotterPart(part:VectorPlotterPart):CadDocument{
 const doc=createDocument(t(names[part]));
 doc.id=`robot-vector-plotter-${part}`;
 doc.version=8;
 addPart(doc,part,part,[0,0,0]);
 return doc;
}

/** Assembled 3-axis XY-Z plotter (Y-axis A, X-axis B, stylus servo C) with token. */
export function createVectorPlotterDocument(id=VECTOR_PLOTTER_ID):CadDocument{
 if(id==='robot-vector-plotter-fit')return createVectorPlotterPart('fit');
 const doc=createDocument(t(id==='robot-vector-plotter-print'?'Vector plotter PLA print layout':'Vector 3-axis XY plotter'));
 doc.id=id;
 doc.version=8;
 if(id==='robot-vector-plotter-print'){
  addPart(doc,'frame','frame',[0,-29,0]);
  addPart(doc,'bridge','bridge',[0,65,0]);
  addPart(doc,'carriage','carriage',[-54,89,0]);
  addPart(doc,'penArm','pen-arm',[0,85,0]);
  addPart(doc,'token','token',[62,87,0]);
  return doc;
 }

 doc.simulation={...defaultSimulationSettings(),fixBase:true,groundFriction:.6,groundRestitution:.05,selfCollisions:false};
 doc.joints=[];

 addPart(doc,'frame','frame',[0,0,0],[0,0,0],'static',.06);
 addPart(doc,'bridge','bridge',[0,0,32]);
 addPart(doc,'carriage','carriage',[0,0,41.5]);
 addPart(doc,'penArm','pen-arm',[0,0,9]);
 addPart(doc,'token','token',[33,18,6.2],[0,0,0],'dynamic',.06);

 const servoMotor=createMotorDocument('micro-servo-1143');
 doc.provenance={
  version:1,
  records:[...(servoMotor.provenance?.records??[])],
 };

 const ySlider=jointAtWorldFrame(doc,'slider','frame','bridge',[0,0,36],[0,1,0]);
 ySlider.id='y-axis-a';
 ySlider.limits=[...vectorPlotterDimensions.yLimitsMm];
 ySlider.control={port:'A'};
 doc.joints!.push(ySlider);

 const xSlider=jointAtWorldFrame(doc,'slider','bridge','carriage',[0,0,46],[1,0,0]);
 xSlider.id='x-axis-b';
 xSlider.limits=[...vectorPlotterDimensions.xLimitsMm];
 xSlider.control={port:'B'};
 doc.joints!.push(xSlider);

 for(const [key,original]of Object.entries(servoMotor.nodes)){
  const node=structuredClone(original);
  node.id=`pen-${key}`;
  if(node.kind==='boolean')node.inputs=node.inputs.map(input=>`pen-${input}`);
  if(servoMotor.roots.includes(key)){
   node.transform.position=[0,0,50];
   node.transform.rotation=[0,0,0];
  }
  node.name=t('Stylus arm servo')+(key==='shaft'?' · '+t('Output spline'):'');
  doc.nodes[node.id]=node;
 }
 doc.roots.push('pen-casing','pen-shaft');
 fixed(doc,'carriage','pen-casing');

 const deg=Math.PI/180;
 const penLimit=vectorPlotterDimensions.penLimitDeg*deg;
 const penJoint=jointAtWorldFrame(doc,'hinge','pen-casing','pen-shaft',[0,0,77.18],[0,0,1]);
 penJoint.id='pen-c';
 penJoint.limits=[-penLimit,penLimit];
 penJoint.control={port:'C'};
 doc.joints!.push(penJoint);
 fixed(doc,'pen-shaft','pen-arm');

 addRobotElectronics(doc);
 doc.tracers=[{id:'stylus-path',bodyId:'pen-arm',point:[33,0,0],color:'#e8ab47'}];
 return doc;
}

/** Lightweight catalogue silhouette. The inserted assembly uses the real source model. */
export function vectorPlotterPreview(id:string):THREE.BufferGeometry{
 const geometries:THREE.BufferGeometry[]=[];
 if(id==='robot-vector-plotter-fit')geometries.push(new THREE.BoxGeometry(68,22,4).translate(0,0,2));
 else if(id==='robot-vector-plotter-print'){
  geometries.push(
   new THREE.BoxGeometry(120,120,6).translate(-15,-20,3),
   new THREE.BoxGeometry(88,16,8).translate(65,30,4),
   new THREE.BoxGeometry(24,24,8).translate(65,0,4),
   new THREE.BoxGeometry(42,10,8).translate(71,-35,73),
   new THREE.BoxGeometry(12,12,12).translate(65,-65,6),
  );
 }else{
  geometries.push(
   new THREE.BoxGeometry(120,120,6).translate(0,0,3),
   new THREE.BoxGeometry(12,112,32).translate(-52,0,22),
   new THREE.BoxGeometry(12,112,32).translate(52,0,22),
   new THREE.BoxGeometry(88,16,8).translate(0,0,36),
   new THREE.BoxGeometry(24,24,8).translate(0,0,46),
   new THREE.BoxGeometry(42,10,8).translate(16,0,83),
   new THREE.BoxGeometry(12,12,12).translate(33,18,12.2),
  );
 }
 const plain=geometries.map(g=>g.index?g.toNonIndexed():g);
 try{return mergeGeometries(plain)!;}finally{for(const g of new Set([...plain,...geometries]))g.dispose();}
}
