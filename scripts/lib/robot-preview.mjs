// SPDX-License-Identifier: BSD-3-Clause
// Reuse the editor's appearance meshes and cable paths for the catalog and CLI studio.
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

// The optional transforms are world-space deltas from the authored pose.
// Keep IDs on every material group so selection, explosion and translucent
// housings can use the same IDs as the measured bodies.
export function previewBodies(doc,result,{motion,selected}={}){
 const bodies=result.bodies.flatMap(body=>{
  if(selected&&!selected.has(body.id))return [];
  const node=doc.nodes[body.id];
  const appearance=node&&componentAppearance(node,doc.nodes);
  if(!appearance)return [body];
  try{return surfaces(appearance).map(surface=>({...surface,id:body.id,reference:body.reference,appearance:true}));}finally{appearance.dispose();}
 });
 const scene=new Scene(),identity=new Object3D(),moved=new Map();
 for(const [id,matrix] of motion??[]){
  const anchor=new Object3D();
  anchor.matrixAutoUpdate=false;
  anchor.matrix.copy(matrix);
  anchor.matrixWorldNeedsUpdate=true;
  moved.set(id,anchor);
 }
 const harness=createRobotWiring(scene,()=>doc,id=>moved.get(id)??identity);
 try{
  // Exclude incomplete routes before allocating the tube buffers. Hidden
  // anchors would leave unused vertices at the origin and distort framing.
  const cables=robotWires(doc,result);
  harness.reset(selected?cables.filter(wire=>[wire.from,...wire.via,wire.to].every(a=>selected.has(a.bodyId))):cables);
  scene.traverseVisible(object=>{if(object.isMesh)bodies.push(...surfaces(object.geometry));});
 }finally{harness.dispose();}
 return bodies;
}
