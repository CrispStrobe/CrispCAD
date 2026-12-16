// SPDX-License-Identifier: BSD-3-Clause
// Standard holes on the tool base (PLAN.md P39): tap a flat face, pull the depth arrow, choose the screw
// by name. No modal window — the model stays visible, with a live cylinder preview while dragging and the
// real Boolean result on release. Uses the same `standardHole` / `addStandardHoles` / `update` commands as
// the terminal, MCP and CLI, one Undo step.
import {CLEARANCE_FITS,HOLE_TYPES,METRIC_THREADS,describeFaceName,describeHole,featureValue,frameFromAxis,placeInFrame,standardHole,t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,ClearanceFit,FeatureScalar,HoleFeature,HoleType,MetricThread,SolidNode,Vec3} from '@brickwright/cad-core';
import type {BodyMesh} from '@brickwright/cad-geometry';
import {wallThickness} from './fastening-panel.js';
import {faceMiddle,jointFace} from './joint-tool.js';
import type {BodyParts} from './body-parts.js';
import type {PartHit} from './part-selection.js';
import type {HandleSpot,ToolPreview} from './tool-preview.js';
import type {ToolModel,ToolPick} from './tool-session.js';

export interface HoleToolOptions {
 readonly doc:CadDocument;
 readonly parts:BodyParts;
 readonly meshes:readonly BodyMesh[];
 /** Face tapped to start the tool, or undefined when started from the menu without a face yet. */
 readonly face?:number;
 /** Entry point on the face in world mm; defaults to the tapped point or face middle. */
 readonly at?:Vec3;
 /** Drill direction (into the material, unit vector). */
 readonly axis?:Vec3;
 /** Wall thickness measured along `axis` from `at`, when available. */
 readonly wall?:number;
 readonly type?:HoleType;
 readonly thread?:MetricThread;
 readonly fit?:ClearanceFit;
 readonly through?:boolean;
 readonly depth?:FeatureScalar;
 /** Target body to cut (`''` for a free hole cutter). Defaults to `parts.body`. */
 readonly target?:string;
 /** Existing standard hole node id when editing in place. */
 readonly editId?:string;
 restart(model:ToolModel):void;
}

const round=(v:number)=>Number(v.toFixed(4));
const normalise=(v:Vec3):Vec3=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};
const add3=(a:Vec3,b:Vec3,s=1):Vec3=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
const ortho=(axis:Vec3):[Vec3,Vec3]=>{
 const ref:Vec3=Math.abs(axis[2])<.9?[0,0,1]:[1,0,0];
 const u=normalise([ref[1]*axis[2]-ref[2]*axis[1],ref[2]*axis[0]-ref[0]*axis[2],ref[0]*axis[1]-ref[1]*axis[0]]);
 const v=normalise([axis[1]*u[2]-axis[2]*u[1],axis[2]*u[0]-axis[0]*u[2],axis[0]*u[1]-axis[1]*u[0]]);
 return [u,v];
};

/** Quick cylinder + counterbore/countersink preview along `axis` from `at`. */
function holePreview(at:Vec3,axis:Vec3,depth:number,diameter:number,head?:{diameter:number;depth?:number}):ToolPreview{
 const [u,v]=ortho(axis),r=diameter/2,segs=24,positions:number[]=[],indices:number[]=[],lines:Vec3[][]=[];
 const ring=(z:number,rad:number):Vec3[]=>{
  const pts:Vec3[]=[];
  for(let i=0;i<segs;i++){const a=i/segs*Math.PI*2,c=Math.cos(a)*rad,s=Math.sin(a)*rad;pts.push([at[0]+axis[0]*z+u[0]*c+v[0]*s,at[1]+axis[1]*z+u[1]*c+v[1]*s,at[2]+axis[2]*z+u[2]*c+v[2]*s]);}
  return pts;
 };
 const top=ring(0,r),bot=ring(depth,r);
 for(const p of top)positions.push(...p);
 for(const p of bot)positions.push(...p);
 for(let i=0;i<segs;i++){
  const n=(i+1)%segs;
  indices.push(i,n,segs+n,i,segs+n,segs+i);
  lines.push([top[i],top[n]],[bot[i],bot[n]]);
 }
 if(head){
  const outer=ring(0,head.diameter/2);
  for(let i=0;i<segs;i++)lines.push([outer[i],outer[(i+1)%segs]]);
  if(head.depth&&head.depth>0&&head.depth<depth){
   const shelf=ring(head.depth,head.diameter/2);
   for(let i=0;i<segs;i++)lines.push([shelf[i],shelf[(i+1)%segs]]);
  }
 }
 return {positions,indices,lines};
}

/** Local +Z rotated by the node's XYZ Euler degrees (the drill axis of an existing HoleFeature). */
function axisFromTransform(rotation:Vec3):Vec3{
 const [rx,ry,rz]=rotation.map(d=>d*Math.PI/180);
 const cx=Math.cos(rx),sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry),cz=Math.cos(rz),sz=Math.sin(rz);
 // Three.js / CrispCAD XYZ intrinsic Euler applied to [0, 0, 1]
 return normalise([cz*sy*cx+sz*sx,sz*sy*cx-cz*sx,cy*cx]);
}

function makeSelect<T extends string>(values:readonly T[],label:(v:T)=>string,value:T){
 const s=document.createElement('select');
 for(const v of values){const o=document.createElement('option');o.value=v;o.textContent=label(v);s.append(o);}
 s.value=value;return s;
}
function setting(label:string,control:HTMLElement){
 const wrap=document.createElement('label');wrap.className='tool-setting';
 const span=document.createElement('span');span.textContent=label;
 wrap.append(span,control);return wrap;
}
function numInput(value:number,step='0.1'){
 const i=document.createElement('input');i.type='number';i.step=step;i.inputMode='decimal';i.value=String(round(value));return i;
}

const TYPE_LABELS:Record<HoleType,string>={
 clearance:'Clearance (ISO 273)',
 tapped:'Tapped (tap drill)',
 counterbore:'Counterbore (ISO 4762 head)',
 countersink:'Countersink (ISO 10642 head)',
 'heat-set':'Heat-set insert pocket',
};

/** Whether a face of `parts` can receive a standard hole (flat face on a top-level solid). */
export const holeFace=(doc:CadDocument,parts:BodyParts,face:number)=>jointFace(doc,parts,face);

export function holeTool(options:HoleToolOptions):ToolModel{
 const {doc,parts,meshes,editId}=options;
 const editing=editId?doc.nodes[editId] as SolidNode&HoleFeature:undefined;
 const roots=doc.roots.filter(id=>{const n=doc.nodes[id];return !n.reference&&n.role!=='hole';});

 let face=options.face;
 const listed=face!==undefined?parts.faces[face]:undefined;
 let at:Vec3|undefined=options.at??(editing?[...editing.transform.position] as Vec3:listed?faceMiddle(parts,face!):undefined);
 let axis:Vec3|undefined=options.axis??(editing?axisFromTransform(editing.transform.rotation):listed?normalise(listed.normal.map(v=>-v) as Vec3):undefined);
 const bodyMesh=meshes.find(m=>m.id===parts.body);
 const wall=options.wall??(at&&axis&&bodyMesh&&!editing?wallThickness(bodyMesh,at,axis):undefined);

 const type=makeSelect(HOLE_TYPES,v=>t(TYPE_LABELS[v]),options.type??editing?.standard.type??'clearance');
 const thread=makeSelect(METRIC_THREADS,v=>v,options.thread??editing?.standard.thread??'M3');
 const fit=makeSelect(CLEARANCE_FITS,v=>v==='close'?t('Close (fine series)'):v==='loose'?t('Loose (coarse series)'):t('Normal (medium series)'),options.fit??editing?.standard.fit??'normal');
 const through=document.createElement('input');through.type='checkbox';
 through.checked=options.through??(editing?!!editing.through:true);
 if(type.value==='heat-set')through.checked=false;

 const initialDepth:FeatureScalar=options.depth??editing?.depth??(through.checked&&wall?wall:10);
 let targetBody=options.target!==undefined?options.target:(editing?'':parts.body);

 const xyz=[0,1,2].map(i=>numInput(at?.[i]??0));
 const cutBody=makeSelect(['',...roots],id=>id?doc.nodes[id].name:t('No body (a free hole cutter)'),targetBody);

 const summaryEl=document.createElement('p');summaryEl.className='hint fastening-summary';summaryEl.setAttribute('aria-live','polite');
 const fitRow=setting(t('Fit class'),fit);
 const throughWrap=document.createElement('label');throughWrap.className='tool-setting tool-check';
 const throughText=document.createElement('span');throughText.textContent=t('Through (depth is the wall thickness)');
 throughWrap.append(through,throughText);

 const fields=document.createElement('div');fields.className='tool-fields';
 fields.append(setting(t('Hole type'),type),setting(t('Thread'),thread),throughWrap,summaryEl);

 const more=document.createElement('div');more.className='tool-fields';
 const posGrid=document.createElement('div');posGrid.className='fastening-xyz';
 ['X','Y','Z'].forEach((name,i)=>posGrid.append(setting(name,xyz[i])));
 more.append(fitRow);
 if(!editing)more.append(posGrid,setting(t('Cut body'),cutBody));

 let changed=()=>{};
 let lastDepth=typeof initialDepth==='number'?initialDepth:featureValue(initialDepth,doc,'mm');

 const request=(depthMm:number)=>({
  type:type.value as HoleType,
  thread:thread.value as MetricThread,
  fit:['clearance','counterbore','countersink'].includes(type.value)?fit.value as ClearanceFit:undefined,
  depth:depthMm,
  through:through.checked&&type.value!=='heat-set'&&(wall===undefined||Math.abs(depthMm-wall)<=0.01),
 });

 function refreshSummary(depthMm=lastDepth){
  fitRow.hidden=!['clearance','counterbore','countersink'].includes(type.value);
  if(type.value==='heat-set'&&through.checked)through.checked=false;
  try{
   const h=standardHole(request(depthMm));
   summaryEl.textContent=describeHole(h)+(h.counterbore?t`; counterbore Ø${h.counterbore.diameter} × ${h.counterbore.depth}`:h.countersink?t`; countersink Ø${h.countersink.diameter} at ${h.countersink.angle}°`:'');
   summaryEl.classList.remove('error');
  }catch(error){
   summaryEl.textContent=error instanceof Error?error.message:String(error);
   summaryEl.classList.add('error');
  }
 }
 refreshSummary();

 const currentAt=():Vec3|undefined=>{
  if(!at)return undefined;
  if(editing)return at;
  const vals=xyz.map(i=>Number(i.value));
  return vals.every(Number.isFinite)?vals as Vec3:at;
 };

 const restartWith=(patch:Partial<HoleToolOptions>)=>options.restart(holeTool({
  ...options,face,at:currentAt(),axis,wall,
  type:type.value as HoleType,thread:thread.value as MetricThread,fit:fit.value as ClearanceFit,
  through:through.checked,depth:lastDepth,target:targetBody,
  ...patch,
 }));

 type.addEventListener('change',()=>{refreshSummary();changed();});
 thread.addEventListener('change',()=>{refreshSummary();changed();});
 fit.addEventListener('change',()=>{refreshSummary();changed();});
 through.addEventListener('change',()=>{
  if(through.checked&&wall&&Math.abs(lastDepth-wall)>0.01){restartWith({through:true,depth:wall});return;}
  refreshSummary();changed();
 });
 cutBody.addEventListener('change',()=>{targetBody=cutBody.value;changed();});
 for(const input of xyz)input.addEventListener('change',()=>{
  const next=currentAt();if(next){at=next;changed();}
 });

 const picks=():readonly ToolPick[]=>parts.faces.flatMap((f,index)=>f.surface==='plane'?[{index,label:describeFaceName(doc,f.name)}]:[]);

 return {
  title:t(editing?'Edit standard hole':'Standard hole'),
  hint:t('Drill a standard screw hole into a flat face'),
  icon:'Hole',
  parts,
  value:{label:t('Depth (mm)'),unit:'mm',min:0.5,max:Math.max(200,(wall??0)*2),initial:initialDepth},
  accepts:'faces',
  chosen:()=>({edges:[],faces:face!==undefined?[face]:[]}),
  state:()=>JSON.stringify({editId,face,at:currentAt(),axis,type:type.value,thread:thread.value,fit:fit.value,through:through.checked,target:targetBody}),
  summary:()=>{
   if(editing)return editing.name;
   if(face!==undefined&&parts.faces[face])return describeFaceName(doc,parts.faces[face].name);
   return t('No face chosen');
  },
  missing:()=>editing||at&&axis?undefined:t('Tap a flat face to place the hole.'),
  tap(hit:PartHit){
   if(editing)return undefined;
   if(hit.face===undefined)return t('Choose a flat face.');
   const pickedFace=parts.faces[hit.face];
   if(!pickedFace||pickedFace.surface!=='plane')return t('Choose a flat face.');
   const nextAt=hit.point?([round(hit.point[0]),round(hit.point[1]),round(hit.point[2])] as Vec3):faceMiddle(parts,hit.face);
   const nextAxis=normalise(pickedFace.normal.map(v=>-v) as Vec3);
   const nextWall=bodyMesh?wallThickness(bodyMesh,nextAt,nextAxis):undefined;
   const nextThrough=type.value!=='heat-set'&&(nextWall!==undefined?true:through.checked);
   const nextDepth=nextThrough&&nextWall?nextWall:lastDepth;
   restartWith({face:hit.face,at:nextAt,axis:nextAxis,wall:nextWall,through:nextThrough,depth:nextDepth});
   return undefined;
  },
  picks,
  fields,
  more,
  connect(onChange){changed=onChange;},
  spots():readonly HandleSpot[]{
   const origin=currentAt();
   if(!origin||!axis)return [];
   return [{at:origin,direction:axis,perMm:1}];
  },
  preview(value:number):ToolPreview|undefined{
   lastDepth=value;
   refreshSummary(value);
   const origin=currentAt();
   if(!origin||!axis||!(value>0))return undefined;
   try{
    const h=standardHole(request(value));
    const head=h.counterbore?{diameter:h.counterbore.diameter,depth:h.counterbore.depth}:h.countersink?{diameter:h.countersink.diameter}:undefined;
    return holePreview(origin,axis,value,h.diameter,head);
   }catch{return undefined;}
  },
  async run(target:CadSession,_host,value:FeatureScalar){
   const depthMm=featureValue(value,target.state.document,'mm');
   lastDepth=depthMm;
   const hole=standardHole(request(depthMm));
   if(editing){
    const {kind:_kind,...rest}=hole;void _kind;
    target.update(editId!,{...rest,through:rest.through,counterbore:rest.counterbore,countersink:rest.countersink,segments:editing.segments} as Partial<SolidNode>);
    return;
   }
   const origin=currentAt();
   if(!origin||!axis)throw new Error(t('Tap a flat face to place the hole.'));
   target.addStandardHoles([{hole,transform:placeInFrame(frameFromAxis(origin,axis),0)}],targetBody||undefined);
  },
 };
}
