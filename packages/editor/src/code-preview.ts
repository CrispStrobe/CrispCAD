// SPDX-License-Identifier: BSD-3-Clause
// The solid a script makes, turned by dragging: a small view of its own beside the code, drawn only when something
// changes. Without WebGL it is the still picture the shape tiles use.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {BodyMesh} from '@brickwright/cad-geometry';
import {evaluatedPreview} from './shapes.js';
/** More triangles than this are not drawn beside the code; the model view shows them. */
const MAX_TRIANGLES=400_000,MAX_PICTURE_TRIANGLES=30_000;
export interface SolidPreview {readonly element:HTMLElement;show(bodies:readonly BodyMesh[]):void;/** The picture belongs to an older text. */stale():void;clear():void;dispose():void}
export function mountSolidPreview(label:string):SolidPreview{
 const element=document.createElement('div');element.className='code-solid';element.hidden=true;
 let view:ReturnType<typeof open>|undefined,picture:HTMLImageElement|undefined;
 function open(canvas:HTMLCanvasElement,context:WebGL2RenderingContext){
  const renderer=new THREE.WebGLRenderer({canvas,context,antialias:true,alpha:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(32,1,.1,1e6),light=new THREE.DirectionalLight(0xffffff,2.2);
  camera.up.set(0,0,1);camera.position.set(1,-1.5,1.15);light.position.set(-.6,.8,1);camera.add(light);scene.add(camera,new THREE.HemisphereLight(0xffffff,0x8899aa,1.5));
  const orbit=new OrbitControls(camera,canvas),group=new THREE.Group();orbit.enablePan=false;scene.add(group);
  let radius=0,fitted=0;const draw=()=>renderer.render(scene,camera);
  const resize=()=>{const width=element.clientWidth,height=element.clientHeight;if(!width||!height)return;renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();draw();};
  const observer=new ResizeObserver(resize);observer.observe(element);orbit.addEventListener('change',draw);
  const empty=()=>{for(const mesh of group.children as THREE.Mesh[]){mesh.geometry.dispose();(mesh.material as THREE.Material).dispose();}group.clear();};
  /** The whole solid from the chosen direction. */
  const fit=()=>{const direction=camera.position.clone().sub(orbit.target).normalize();camera.position.copy(orbit.target).addScaledVector(direction,fitted=radius/Math.sin(Math.atan(Math.tan(THREE.MathUtils.degToRad(16))*Math.min(1,camera.aspect)))*1.05);camera.near=radius/50;camera.far=radius*50;camera.updateProjectionMatrix();orbit.update();draw();};
  canvas.addEventListener('dblclick',fit);
  return {
   show(bodies:readonly BodyMesh[]){
    empty();const box=new THREE.Box3();
    for(const body of bodies){
     const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(body.positions),3));geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(body.indices),1));
     group.add(new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:body.color,flatShading:true,roughness:.65,metalness:.05})));
     box.expandByPoint(new THREE.Vector3(...body.bounds.min as [number,number,number])).expandByPoint(new THREE.Vector3(...body.bounds.max as [number,number,number]));
    }
    const center=box.getCenter(new THREE.Vector3()),next=Math.max(.01,box.getSize(new THREE.Vector3()).length()/2),moved=center.clone().sub(orbit.target);
    // The direction stays while numbers change, and so does a zoom the user chose, unless the solid is of quite another size.
    const zoomed=Math.abs(camera.position.distanceTo(orbit.target)-fitted)>fitted*.01;
    orbit.target.copy(center);camera.position.add(moved);const refit=!radius||!zoomed||next/radius>1.5||next/radius<.67;radius=next;resize();if(refit)fit();else{orbit.update();draw();}
   },
   dispose(){observer.disconnect();orbit.dispose();empty();renderer.dispose();renderer.forceContextLoss();},
  };
 }
 const named=<E extends HTMLElement>(node:E)=>{node.setAttribute('role','img');node.setAttribute('aria-label',label);element.append(node);return node;};
 return {
  element,
  show(bodies){
   const triangles=bodies.reduce((sum,body)=>sum+body.indices.length/3,0);element.classList.remove('stale');element.hidden=!triangles||triangles>MAX_TRIANGLES;if(element.hidden)return;
   if(!view&&!picture){const canvas=document.createElement('canvas');let context:WebGL2RenderingContext|null=null;try{context=canvas.getContext('webgl2',{antialias:true,alpha:true});}catch{/* The picture below. */}
    if(context){named(canvas);view=open(canvas,context);}else picture=named(document.createElement('img'));}
   if(view)view.show(bodies);else if(triangles<=MAX_PICTURE_TRIANGLES)picture!.src=evaluatedPreview(bodies);else element.hidden=true;
  },
  stale(){element.classList.add('stale');},clear(){element.hidden=true;},
  dispose(){view?.dispose();view=undefined;element.remove();},
 };
}
