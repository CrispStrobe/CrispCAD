// SPDX-License-Identifier: BSD-3-Clause
// How bodies and single faces look in the view (core: face-looks.ts). A face with a look of its own is drawn once more, with the
// very triangles the body is drawn with, so that nothing flickers and picking and measuring still meet the body itself. Which
// triangles belong to which face the exact kernel says, once per shape; until then the face has the look of its body.
import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {bodyLocalShapeKey,faceLooks,facesOfTriangles} from '@brickwright/cad-core';
import type {CadDocument,Finish,TaggedMesh} from '@brickwright/cad-core';

export type BodyMeshObject=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
export interface FaceListing {readonly names:readonly string[];readonly mesh?:TaggedMesh}
export type FaceReader=(doc:CadDocument,body:string)=>Promise<FaceListing>;
const FINISH:Record<Finish,{metalness:number;roughness:number;studio?:number;opacity?:number}>={
 satin:{metalness:.08,roughness:.65},matt:{metalness:0,roughness:1},gloss:{metalness:0,roughness:.12,studio:.55},metal:{metalness:1,roughness:.3,studio:1},glass:{metalness:0,roughness:.04,studio:.8,opacity:.32},
};
/** The light of a studio, made the first time something shiny is shown. */
function createStudio(renderer:T.WebGLRenderer){
 let target:T.WebGLRenderTarget|undefined;
 return {get texture(){if(!target){const maker=new T.PMREMGenerator(renderer),room=new RoomEnvironment();target=maker.fromScene(room,.04);room.dispose();maker.dispose();}return target.texture;},dispose(){target?.dispose();target=undefined;}};
}
const KEPT=64;
export function createFaceLooksView(renderer:T.WebGLRenderer,document:()=>CadDocument,arrived:()=>void){
 const studio=createStudio(renderer),known=new Map<string,{names:readonly string[];of:Int32Array}|undefined>(),reading=new Set<string>();let reader:FaceReader|undefined,ended=false;
 const patches=(mesh:BodyMeshObject)=>(mesh.userData.faceLooks??[]) as BodyMeshObject[];
 function dress(material:T.MeshStandardMaterial,finish:Finish){
  const {metalness,roughness,studio:light,opacity}=FINISH[finish];material.metalness=metalness;material.roughness=roughness;
  if(light){material.envMap=studio.texture;material.envMapIntensity=light;material.envMapRotation.set(Math.PI/2,0,0);}
  // Faces with a look of their own lie in the glass: they are drawn first and stay in front.
  if(opacity){material.transparent=true;material.opacity=opacity;material.depthWrite=false;material.polygonOffset=true;material.polygonOffsetFactor=1;material.polygonOffsetUnits=1;}
 }
 /** Faces shine and are cut open together with their body. */
 function follow(mesh:BodyMeshObject){for(const {material} of patches(mesh)){material.emissive.copy(mesh.material.emissive);material.emissiveIntensity=mesh.material.emissiveIntensity;if(material.side!==mesh.material.side||material.clippingPlanes!==mesh.material.clippingPlanes){material.side=mesh.material.side;material.clippingPlanes=mesh.material.clippingPlanes;material.needsUpdate=true;}}}
 /** `see`: how much of the surface stays in a see-through view; without it as the faces are. */
 function fade(mesh:BodyMeshObject,see?:number){for(const patch of patches(mesh)){
  const m=patch.material,plain=patch.userData.plainLook??={transparent:m.transparent,opacity:m.opacity,depthWrite:m.depthWrite},look=see===undefined?plain:{transparent:true,opacity:Math.min(see,plain.opacity),depthWrite:false};
  if(m.transparent!==look.transparent)m.needsUpdate=true;m.transparent=look.transparent;m.opacity=look.opacity;m.depthWrite=look.depthWrite;
 }}
 function drop(mesh:BodyMeshObject){for(const patch of patches(mesh)){mesh.remove(patch);patch.geometry.dispose();patch.material.dispose();}delete mesh.userData.faceLooks;delete mesh.userData.faceLooksKey;}
 function read(key:string,body:string,shown:{positions:Float32Array;indices:Uint32Array}){
  if(!reader||reading.has(key))return;reading.add(key);
  void reader(document(),body).then(({names,mesh})=>{known.set(key,mesh&&{names,of:facesOfTriangles(shown,mesh)});},()=>{known.set(key,undefined);}).then(()=>{
   reading.delete(key);while(known.size>KEPT)known.delete(known.keys().next().value!);if(!ended)arrived();
  });
 }
 /** Bring the faces of one body up to date with the model. */
 function sync(id:string,mesh:BodyMeshObject,shown:{positions:Float32Array;indices:Uint32Array}){
  const doc=document(),looks=doc.nodes[id]?faceLooks(doc,id):new Map();
  if(!looks.size){drop(mesh);return;}
  const shape=`${bodyLocalShapeKey(doc,id)}:${shown.indices.length}`,own=doc.nodes[id].color,key=JSON.stringify([shape,own,[...looks]]);
  if(mesh.userData.faceLooksKey===key&&mesh.userData.faceLooksOf===shown.positions)return;
  if(!known.has(shape)){drop(mesh);read(shape,id,shown);return;}
  drop(mesh);const faces=known.get(shape);if(!faces)return;
  const groups=new Map<string,number[]>(),position=mesh.geometry.getAttribute('position'),normal=mesh.geometry.getAttribute('normal');
  if(mesh.geometry.index||position.count!==3*faces.of.length)return;
  faces.of.forEach((face,n)=>{const look=face<0?undefined:looks.get(faces.names[face]);if(!look)return;const kind=JSON.stringify([look.color??own,look.finish??mesh.userData.faceFinish]);const list=groups.get(kind);if(list)list.push(n);else groups.set(kind,[n]);});
  mesh.userData.faceLooks=[...groups].map(([kind,triangles])=>{
   const [color,finish]=JSON.parse(kind) as [string,Finish],geometry=new T.BufferGeometry(),points=new Float32Array(9*triangles.length),normals=new Float32Array(9*triangles.length);
   triangles.forEach((n,i)=>{points.set((position.array as Float32Array).subarray(9*n,9*n+9),9*i);normals.set((normal.array as Float32Array).subarray(9*n,9*n+9),9*i);});
   geometry.setAttribute('position',new T.BufferAttribute(points,3));geometry.setAttribute('normal',new T.BufferAttribute(normals,3));
   const material=new T.MeshStandardMaterial({color});dress(material,finish==='glass'?'satin':finish);
   const patch=new T.Mesh(geometry,material);patch.renderOrder=.5;patch.matrixAutoUpdate=false;patch.raycast=()=>{};mesh.add(patch);return patch;
  });
  mesh.userData.faceLooksKey=key;mesh.userData.faceLooksOf=shown.positions;follow(mesh);
 }
 return {
  fade,
  setReader(next:FaceReader){reader=next;},
  dressBody(mesh:BodyMeshObject,finish:Finish){dress(mesh.material,finish);mesh.userData.faceFinish=finish;},
  sync,follow,drop,
  /** How many triangles are drawn in a look of their own, for tests and assistive descriptions. */
  count:(meshes:Iterable<BodyMeshObject>)=>[...meshes].reduce((n,mesh)=>n+patches(mesh).reduce((m,patch)=>m+patch.geometry.getAttribute('position').count/3,0),0),
  dispose(){ended=true;studio.dispose();known.clear();},
 };
}
