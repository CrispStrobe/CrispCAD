// SPDX-License-Identifier: BSD-3-Clause
// A tool's quick preview in the 3D view: a see-through blue surface with its outlines, drawn over the
// body. It is never shaded like a body, so it cannot be taken for the exact result. The freeform prototype asks for a lit blue
// preview (`look: 'shaded'`, still blue and see-through) and shows its exact result as a body (`look: 'exact'`).
import * as THREE from 'three';
import {LineSegments2} from 'three/addons/lines/LineSegments2.js';
import {LineSegmentsGeometry} from 'three/addons/lines/LineSegmentsGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import type {ToolPreview} from './tool-preview.js';

export function createPreviewOverlay(scene:THREE.Scene,preview:ToolPreview,/** The place of its accents among what is drawn over the bodies. */order=66){
 const group=new THREE.Group();group.name='tool-preview';group.matrixAutoUpdate=false;scene.add(group);
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(preview.positions,3));geometry.setIndex([...preview.indices]);
 const hasColors=!!preview.colors&&preview.colors.length===preview.positions.length;
 if(hasColors)geometry.setAttribute('color',new THREE.Float32BufferAttribute(preview.colors!,3));
 if(preview.look&&preview.look!=='faceted'&&preview.look!=='deviation')geometry.computeVertexNormals();
 const surface=hasColors&&preview.look==='deviation'?new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false})
  :hasColors?new THREE.MeshStandardMaterial({color:'#ffffff',vertexColors:true,metalness:.04,roughness:.55,transparent:preview.look==='shaded',opacity:preview.look==='shaded'?.88:1,side:THREE.DoubleSide})
  :preview.look==='exact'?new THREE.MeshStandardMaterial({color:'#9aa7b4',metalness:.08,roughness:.65,side:THREE.DoubleSide})
  :preview.look==='faceted'?new THREE.MeshStandardMaterial({color:'#598fd3',flatShading:true,metalness:0,roughness:.65,side:THREE.DoubleSide})
  :preview.look==='shaded'?new THREE.MeshStandardMaterial({color:'#4f93ee',metalness:0,roughness:.5,transparent:true,opacity:.8,side:THREE.DoubleSide})
  :new THREE.MeshBasicMaterial({color:preview.tint??'#2f7fe8',transparent:true,opacity:.38,depthTest:!!preview.depth,depthWrite:false,side:THREE.DoubleSide});
 const mesh=new THREE.Mesh(geometry,surface);mesh.renderOrder=64;group.add(mesh);
 const segments=preview.lines.flatMap(line=>line.slice(1).flatMap((point,i)=>[...line[i],...point])),lines=new LineSegmentsGeometry(),stroke=new LineMaterial({color:new THREE.Color('#0a3f9e'),linewidth:1.75,transparent:true,depthTest:false,depthWrite:false});
 if(segments.length){lines.setPositions(segments);const outline=new LineSegments2(lines,stroke);outline.renderOrder=65;group.add(outline);}
 const warned=(preview.warn??[]).flatMap(line=>line.slice(1).flatMap((point,i)=>[...line[i],...point])),warnLines=new LineSegmentsGeometry(),warnStroke=new LineMaterial({color:new THREE.Color('#e8741a'),linewidth:1.75,transparent:true,depthTest:false,depthWrite:false});
 if(warned.length){warnLines.setPositions(warned);const marks=new LineSegments2(warnLines,warnStroke);marks.renderOrder=66;group.add(marks);}
 const accents=(preview.accents??[]).flatMap(({colour,width,lines:own},index)=>{
  const points=own.flatMap(line=>line.slice(1).flatMap((point,i)=>[...line[i],...point]));if(!points.length)return [];
  const shape=new LineSegmentsGeometry(),ink=new LineMaterial({color:new THREE.Color(colour),linewidth:width,transparent:true,depthTest:false,depthWrite:false});shape.setPositions(points);
  const drawn=new LineSegments2(shape,ink);drawn.renderOrder=order+index/100;group.add(drawn);return [{shape,ink}];
 });
 // The outline remains visible against both a selected gold body and the
 // dark background, even when the actual edge covers a fraction of a pixel.
 let releaseLocators:(()=>void)|undefined;
 if(preview.locators?.length){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d')!;
  ctx.beginPath();ctx.arc(48,48,35,0,Math.PI*2);
  ctx.strokeStyle='#122031';ctx.lineWidth=15;ctx.stroke();
  ctx.strokeStyle='#ff882a';ctx.lineWidth=8;ctx.stroke();
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  const dots=new THREE.BufferGeometry();
  dots.setAttribute('position',new THREE.Float32BufferAttribute(preview.locators.flat(),3));
  const ink=new THREE.PointsMaterial({map,size:32,sizeAttenuation:false,transparent:true,depthTest:false,depthWrite:false});
  const rings=new THREE.Points(dots,ink);rings.renderOrder=order+1;group.add(rings);
  releaseLocators=()=>{dots.dispose();ink.dispose();map.dispose();};
 }
 return {dispose(){scene.remove(group);releaseLocators?.();for(const {shape,ink} of accents){shape.dispose();ink.dispose();}geometry.dispose();lines.dispose();surface.dispose();stroke.dispose();warnLines.dispose();warnStroke.dispose();}};
}
