// SPDX-License-Identifier: BSD-3-Clause
// Reuse the editor's appearance meshes and cable paths for the catalog only.
// Measurement, exported parts and collision tests use the unmodified solids.
import {Color,Object3D,Scene} from 'three';
import {componentAppearance} from '../../packages/editor/dist/component-appearance.js';
import {createRobotWiring,robotWires} from '../../packages/editor/dist/robot-wiring.js';

function surfaces(geometry){
 const positions=geometry.getAttribute('position').array;
 const colors=geometry.getAttribute('color').array;
 const index=geometry.index?.array;
 const count=Math.min(geometry.drawRange.count,index?.length??positions.length/3);
 const groups=new Map(),paint=new Color();
 for(let i=0;i<count;i+=3){
  const first=index?index[i]:i;
  const color=paint.fromArray(colors,first*3).getHex();
  if(!groups.has(color))groups.set(color,[]);
  groups.get(color).push(first,index?index[i+1]:i+1,index?index[i+2]:i+2);
 }
 return Array.from(groups,([color,indices])=>({positions,indices,color:'#'+color.toString(16).padStart(6,'0')}));
}

export function previewBodies(doc,result){
 const bodies=result.bodies.flatMap(body=>{
  const appearance=componentAppearance(doc.nodes[body.id],doc.nodes);
  if(!appearance)return [body];
  try{return surfaces(appearance);}finally{appearance.dispose();}
 });
 const scene=new Scene(),identity=new Object3D();
 const harness=createRobotWiring(scene,()=>doc,()=>identity);
 try{
  harness.reset(robotWires(doc,result));
  scene.traverseVisible(object=>{if(object.isMesh)bodies.push(...surfaces(object.geometry));});
 }finally{harness.dispose();}
 return bodies;
}
