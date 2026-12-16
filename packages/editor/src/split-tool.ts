// SPDX-License-Identifier: BSD-3-Clause
// Split body on the tool base (PLAN.md P39): cut a selected body at a plane into its two sides, with no
// modal window. Pull the arrow along the normal or type an offset (or formula), tap any flat face to align
// the plane to it, and see the cutting plane live while dragging and the real split on release. Uses the
// same `splitBody` / `editSplit` commands as the terminal, MCP and CLI, one Undo step.
import {describeFaceName,formatSplitNormal,parseSplitNormal,t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,FeatureScalar,SplitSide,Vec3} from '@brickwright/cad-core';
import type {BodyMesh} from '@brickwright/cad-geometry';
import {faceMiddle} from './joint-tool.js';
import type {BodyParts} from './body-parts.js';
import type {PartHit} from './part-selection.js';
import type {HandleSpot,ToolPreview} from './tool-preview.js';
import type {ToolModel,ToolPick} from './tool-session.js';

export interface SplitToolOptions {
 readonly doc:CadDocument;
 readonly parts:BodyParts;
 readonly id:string;
 readonly edit?:boolean;
 readonly mesh?:BodyMesh;
 readonly face?:number;
 readonly direction?:string;
 readonly custom?:string;
 readonly offset?:FeatureScalar;
 readonly keep?:'both'|SplitSide;
 restart(model:ToolModel):void;
}

const DIRECTIONS:Record<string,Vec3>={z:[0,0,1],'-z':[0,0,-1],x:[1,0,0],'-x':[-1,0,0],y:[0,1,0],'-y':[0,-1,0]};
const directionLabel=(key:string)=>({z:t('+Z (horizontal plane)'),'-z':t('−Z (horizontal plane)'),x:t('+X (plane across X)'),'-x':t('−X (plane across X)'),y:t('+Y (plane across Y)'),'-y':t('−Y (plane across Y)'),custom:t('Other direction (X,Y,Z)')} as Record<string,string>)[key];
const round=(v:number)=>Number(v.toFixed(6))+0;
const normalise=(v:Vec3):Vec3=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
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
 const cx=(x0+x1)/2,cy=(y0+y1)/2,cz=(z0+z1)/2;
 const radius=Math.max(15,Math.hypot(x1-x0,y1-y0,z1-z0)*0.6);
 return {center:[cx,cy,cz],radius};
}

/** Translucent cutting plane preview perpendicular to `normal` at `dot(p, normal) = offset`. */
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

export function splitTool(options:SplitToolOptions):ToolModel{
 const {doc,parts,id,edit,mesh}=options;
 const node=doc.nodes[id];
 if(!node||(edit?node.kind!=='split':node.reference||node.role==='hole'||!doc.roots.includes(id)))
  throw new Error(edit?t('Select a split body'):t('Select one top-level body to split'));
 const previous=edit&&node.kind==='split'?node:undefined;
 const bounds=meshBounds(mesh);

 const direction=document.createElement('select');
 for(const key of [...Object.keys(DIRECTIONS),'custom']){
  const option=document.createElement('option');option.value=key;option.textContent=directionLabel(key);direction.append(option);
 }
 const custom=document.createElement('input');custom.type='text';custom.inputMode='decimal';custom.placeholder='0,0,1';
 const keep=document.createElement('select');
 for(const [value,label] of [['both',t('Both sides, as two bodies')],['positive',t('Only the + side')],['negative',t('Only the − side')]]){
  const option=document.createElement('option');option.value=value;option.textContent=label;keep.append(option);
 }

 const initialAxis=previous?formatSplitNormal(previous.normal):'z';
 if(options.direction){direction.value=options.direction;custom.value=options.custom??'';}
 else if(Object.hasOwn(DIRECTIONS,initialAxis)){direction.value=initialAxis;}
 else{direction.value='custom';custom.value=previous!.normal.join(',');}
 if(options.keep)keep.value=options.keep;

 const currentNormal=():Vec3|undefined=>{
  if(direction.value!=='custom')return DIRECTIONS[direction.value]??[0,0,1];
  try{return parseSplitNormal(custom.value);}catch{return undefined;}
 };

 const initNormal=currentNormal()??[0,0,1];
 const initialOffset:FeatureScalar=options.offset??previous?.offset??round(dot(bounds.center,initNormal));

 const customRow=setting(t('Normal X,Y,Z'),custom);
 const syncCustom=()=>{customRow.hidden=direction.value!=='custom';};
 syncCustom();

 const fields=document.createElement('div');fields.className='tool-fields';
 fields.append(setting(t('Plane normal'),direction),customRow,...(previous?[]:[setting(t('Keep'),keep)]));

 let changed=()=>{};
 let lastOffset:FeatureScalar=initialOffset;

 const restartWith=(patch:Partial<SplitToolOptions>)=>options.restart(splitTool({
  ...options,
  direction:direction.value,custom:custom.value,offset:lastOffset,keep:keep.value as 'both'|SplitSide,
  ...patch,
 }));

 direction.addEventListener('change',()=>{
  syncCustom();
  const n=currentNormal();
  if(n&&!previous){restartWith({direction:direction.value,offset:round(dot(bounds.center,n))});return;}
  changed();
 });
 custom.addEventListener('change',()=>changed());
 keep.addEventListener('change',()=>changed());

 const picks=():readonly ToolPick[]=>parts.faces.flatMap((f,index)=>f.surface==='plane'?[{index,label:describeFaceName(doc,f.name)}]:[]);

 return {
  title:previous?t('Edit split'):t('Split body'),
  hint:t('Cut a selected body into two at a plane'),
  icon:'Split to fit',
  parts,
  value:{label:t('Offset along the normal (mm)'),unit:'mm',min:-10000,max:10000,initial:initialOffset},
  accepts:'faces',
  chosen:()=>({edges:[],faces:options.face!==undefined?[options.face]:[]}),
  state:()=>JSON.stringify({id,edit,direction:direction.value,custom:custom.value,keep:keep.value}),
  summary:()=>node.name,
  missing:()=>currentNormal()?undefined:t('Enter a non-zero normal vector X,Y,Z.'),
  tap(hit:PartHit){
   if(hit.face===undefined)return t('Choose a flat face.');
   const pickedFace=parts.faces[hit.face];
   if(!pickedFace||pickedFace.surface!=='plane')return t('Choose a flat face.');
   const unit=normalise(pickedFace.normal as Vec3),axis=formatSplitNormal(unit);
   const pt=hit.point??faceMiddle(parts,hit.face);
   const nextOffset=round(dot(unit,pt));
   restartWith({
    face:hit.face,
    direction:Object.hasOwn(DIRECTIONS,axis)?axis:'custom',
    custom:Object.hasOwn(DIRECTIONS,axis)?'':unit.map(round).join(','),
    offset:nextOffset,
   });
   return undefined;
  },
  picks,
  fields,
  connect(onChange){changed=onChange;},
  spots():readonly HandleSpot[]{
   const n=currentNormal();
   if(!n)return [];
   // Origin on the plane dot(p, n) = 0 nearest to body center, so value = offset along n.
   const d=dot(bounds.center,n);
   const at:Vec3=[bounds.center[0]-n[0]*d,bounds.center[1]-n[1]*d,bounds.center[2]-n[2]*d];
   return [{at,direction:n,perMm:1}];
  },
  preview(value:number):ToolPreview|undefined{
   lastOffset=value;
   const n=currentNormal();
   if(!n)return undefined;
   return planePreview(bounds.center,bounds.radius,n,value);
  },
  async run(target:CadSession,_host,value:FeatureScalar){
   lastOffset=value;
   const normal=direction.value==='custom'?parseSplitNormal(custom.value):DIRECTIONS[direction.value];
   const inputs={normal,offset:value};
   if(previous)target.editSplit(id,inputs);
   else target.splitBody(id,{...inputs,keep:keep.value as 'both'|SplitSide});
  },
 };
}
