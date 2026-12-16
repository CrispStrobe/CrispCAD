// SPDX-License-Identifier: BSD-3-Clause
// Mirror body on the tool base (PLAN.md P39): mirror a selected body across XY, XZ or YZ with no modal
// window. Pull the arrow along the plane's normal or type an offset (or formula), see the mirror plane
// live while dragging and the real mirrored body on release. Uses the same `mirrorBody` / `editMirror`
// commands as the terminal, MCP and CLI, one Undo step.
import {t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,FeatureScalar,SketchPlane,Vec3} from '@brickwright/cad-core';
import type {BodyMesh} from '@brickwright/cad-geometry';
import type {BodyParts} from './body-parts.js';
import type {HandleSpot,ToolPreview} from './tool-preview.js';
import type {ToolModel} from './tool-session.js';

export interface MirrorToolOptions {
 readonly doc:CadDocument;
 readonly parts:BodyParts;
 readonly id:string;
 readonly edit?:boolean;
 readonly mesh?:BodyMesh;
 readonly plane?:SketchPlane;
 readonly offset?:FeatureScalar;
 restart(model:ToolModel):void;
}

const NORMALS:Record<SketchPlane,Vec3>={YZ:[1,0,0],XZ:[0,1,0],XY:[0,0,1]};
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const normalise=(v:Vec3):Vec3=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};
const ortho=(axis:Vec3):[Vec3,Vec3]=>{
 const ref:Vec3=Math.abs(axis[2])<.9?[0,0,1]:[1,0,0];
 const u=normalise([ref[1]*axis[2]-ref[2]*axis[1],ref[2]*axis[0]-ref[0]*axis[2],ref[0]*axis[1]-ref[1]*axis[0]]);
 const v=normalise([axis[1]*u[2]-axis[2]*u[1],axis[2]*u[0]-axis[0]*u[2],axis[0]*u[1]-axis[1]*u[0]]);
 return [u,v];
};

function meshBounds(mesh?:BodyMesh):{center:Vec3;radius:number}{
 if(!mesh||!mesh.positions.length)return {center:[0,0,0],radius:30};
 let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
 const P=mesh.positions;
 for(let i=0;i<P.length;i+=3){
  const x=P[i],y=P[i+1],z=P[i+2];
  if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;if(z<z0)z0=z;if(z>z1)z1=z;
 }
 return {center:[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2],radius:Math.max(15,Math.hypot(x1-x0,y1-y0,z1-z0)*0.6)};
}

function planePreview(center:Vec3,radius:number,normal:Vec3,offset:number):ToolPreview{
 const [u,v]=ortho(normal);
 const shift=offset-dot(center,normal);
 const o:Vec3=[center[0]+normal[0]*shift,center[1]+normal[1]*shift,center[2]+normal[2]*shift];
 const corner=(su:number,sv:number):Vec3=>[o[0]+u[0]*su*radius+v[0]*sv*radius,o[1]+u[1]*su*radius+v[1]*sv*radius,o[2]+u[2]*su*radius+v[2]*sv*radius];
 const c=[corner(-1,-1),corner(1,-1),corner(1,1),corner(-1,1)];
 return {
  positions:[...c[0],...c[1],...c[2],...c[3]],
  indices:[0,1,2,0,2,3,0,2,1,0,3,2],
  lines:[[c[0],c[1]],[c[1],c[2]],[c[2],c[3]],[c[3],c[0]]],
 };
}

function setting(label:string,control:HTMLElement){
 const wrap=document.createElement('label');wrap.className='tool-setting';
 const span=document.createElement('span');span.textContent=label;
 wrap.append(span,control);return wrap;
}

export function mirrorTool(options:MirrorToolOptions):ToolModel{
 const {doc,parts,id,edit,mesh}=options;
 const node=doc.nodes[id];
 if(!node||(edit?node.kind!=='mirror':node.reference||!doc.roots.includes(id)))
  throw new Error(t('Select one top-level body to mirror'));
 const previous=edit&&node.kind==='mirror'?node:undefined;
 const bounds=meshBounds(mesh);

 const plane=document.createElement('select');
 for(const [value,label] of [['YZ',t('YZ (X offset)')],['XZ',t('XZ (Y offset)')],['XY',t('XY (Z offset)')]] as const){
  const option=document.createElement('option');option.value=value;option.textContent=label;plane.append(option);
 }
 plane.value=options.plane??previous?.plane??'YZ';
 const initialOffset:FeatureScalar=options.offset??previous?.offset??0;

 const fields=document.createElement('div');fields.className='tool-fields';
 fields.append(setting(t('Mirror plane'),plane));

 let changed=()=>{};
 plane.addEventListener('change',()=>changed());

 return {
  title:t(previous?'Edit mirror':'Mirror body'),
  hint:t('Mirror a selected body across a plane'),
  icon:'Mirror',
  parts,
  value:{label:t('Plane offset (mm)'),unit:'mm',min:-10000,max:10000,initial:initialOffset},
  accepts:'faces',
  chosen:()=>({edges:[],faces:[]}),
  state:()=>JSON.stringify({id,edit,plane:plane.value}),
  summary:()=>node.name,
  missing:()=>undefined,
  tap:()=>undefined,
  picks:()=>[],
  fields,
  connect(onChange){changed=onChange;},
  spots():readonly HandleSpot[]{
   const n=NORMALS[plane.value as SketchPlane],d=dot(bounds.center,n);
   const at:Vec3=[bounds.center[0]-n[0]*d,bounds.center[1]-n[1]*d,bounds.center[2]-n[2]*d];
   return [{at,direction:n,perMm:1}];
  },
  preview(value:number):ToolPreview|undefined{
   return planePreview(bounds.center,bounds.radius,NORMALS[plane.value as SketchPlane],value);
  },
  async run(target:CadSession,_host,value:FeatureScalar){
   const inputs={plane:plane.value as SketchPlane,offset:value};
   if(previous)target.editMirror(id,inputs);
   else target.mirrorBody(id,inputs);
  },
 };
}
