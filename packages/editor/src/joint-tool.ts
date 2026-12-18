// SPDX-License-Identifier: BSD-3-Clause
// Joints for printed parts on the tool base (PLAN.md P37): tap a flat face, the bar offers *Joint*. The kind is one
// segmented choice (Snap fit, Twist lock, Hinge, Dovetail); the second body is the one that lies against the face (a choice
// when there are others); the arrow pulls the main size (arm width, boss diameter, hinge length, neck width); the rest is
// under More. The panel lists the checks with their numbers as the parts would be printed (as they lie), and the play the
// printer profile gives, with *Test piece*. It runs the same command as the terminal, MCP and the CLI (`joint …`,
// packages/core/src/print-joints.ts), one Undo step. A tap on a face of a joint opens it again, with Remove.
import {JOINTS,JOINT_KINDS,activeProfile,centredJoint,bodyAgainst,checkJointValues,findFit,formatChecks,jointChecks,jointDefaults,jointFrame,jointsInModel,measureJoint,parseJointCommand,playOf,playText,printUpIn,scriptNodeOfFace,jointOfNode,t,toWorld} from '@brickwright/cad-core';
import type {CadDocument,CadSession,JointCheck,JointFrame,JointInModel,JointKind,JointMeasures,JointValues,PrintHost,PrintMesh,Vec3} from '@brickwright/cad-core';
import type {BodyParts} from './body-parts.js';
import type {HandleSpot,ToolPreview} from './tool-preview.js';
import type {ToolModel} from './tool-session.js';

/** The joint a face of the listed body belongs to, if any. */
export function jointOfFace(doc:CadDocument,parts:BodyParts,face:number):JointInModel|undefined{
 const name=parts.faces[face]?.name,node=name?scriptNodeOfFace(doc,name):undefined;return node?jointOfNode(doc,node):undefined;
}
/** A face a joint can go on: flat, of a top-level solid body. */
export const jointFace=(doc:CadDocument,parts:BodyParts,face:number)=>parts.faces[face]?.surface==='plane'&&doc.roots.includes(parts.body)&&!doc.nodes[parts.body]?.reference;

/** The middle of a face (area-weighted, from the body's mesh), else the point the kernel lists for it. */
export function faceMiddle(parts:BodyParts,face:number):Vec3{
 const mesh=parts.mesh,listed=parts.faces[face];
 if(!mesh)return listed.point as Vec3;
 let area=0;const sum=[0,0,0];
 for(let t=0;t<mesh.face.length;t++){
  if(mesh.face[t]!==face)continue;
  const p=[0,1,2].map(k=>[0,1,2].map(i=>mesh.positions[mesh.indices[3*t+k]*3+i]));
  const u=p[1].map((v,i)=>v-p[0][i]),w=p[2].map((v,i)=>v-p[0][i]),a=Math.hypot(u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0])/2;
  area+=a;for(let i=0;i<3;i++)sum[i]+=a*(p[0][i]+p[1][i]+p[2][i])/3;
 }
 return area>1e-9?sum.map(v=>v/area) as Vec3:listed.point as Vec3;
}
export interface JointToolOptions {
 readonly doc:CadDocument;readonly parts:BodyParts;readonly face:number;
 /** Where on the face the joint goes; the middle of the face when not given. */
 readonly at?:Vec3;
 /** The evaluated bodies of `doc` (world millimetres). */
 readonly meshes:readonly PrintMesh[];
 readonly host:PrintHost;
 readonly kind?:JointKind;readonly second?:string;readonly values?:JointValues;
 /** A joint already in the model: the tool changes it. */
 readonly joint?:JointInModel;readonly frame?:JointFrame;
 /** Measured where the joint is (an existing joint: on the bodies without it). */
 readonly measures?:JointMeasures;
 restart(model:ToolModel):void;
 /** Adds the joint's test piece (one Undo step) and selects it. */
 testPiece?(kind:JointKind,joint?:JointInModel):void;
}
const quoted=(value:string)=>JSON.stringify(value);
const mainSpot:Record<JointKind,{axis:'x'|'y';perMm:number}>={'snap-fit':{axis:'y',perMm:2},'twist-lock':{axis:'x',perMm:2},'hinge':{axis:'y',perMm:2},'dovetail':{axis:'y',perMm:2},'finger':{axis:'x',perMm:2},'half-lap':{axis:'x',perMm:2}};
const STATE_TEXT={ok:()=>t('ok'),warn:()=>t('check'),fail:()=>t('fails')};

/** Boxes of the parts, as the quick preview: where the joint's material goes and what it cuts. */
function preview(kind:JointKind,v:JointValues,play:number,frame:JointFrame):ToolPreview{
 const positions:number[]=[],indices:number[]=[],lines:Vec3[][]=[];
 const box=(min:Vec3,max:Vec3)=>{
  const corners=[0,1,2,3,4,5,6,7].map(i=>toWorld(frame,[i&1?max[0]:min[0],i&2?max[1]:min[1],i&4?max[2]:min[2]])),base=positions.length/3;
  for(const c of corners)positions.push(...c);
  for(const f of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]])indices.push(base+f[0],base+f[1],base+f[2],base+f[0],base+f[2],base+f[3]);
  for(const [a,b] of [[0,1],[1,3],[3,2],[2,0],[4,5],[5,7],[7,6],[6,4],[0,4],[1,5],[2,6],[3,7]])lines.push([corners[a],corners[b]]);
 };
 if(kind==='snap-fit'){
  box([0,-v.width/2,-v.sunk],[v.thickness,v.width/2,v.plate+play+v.lip]);box([v.thickness,-v.width/2,v.plate+play],[v.thickness+v.hook,v.width/2,v.plate+play+.4]);
 }else if(kind==='twist-lock'){
  const r=v.diameter/2;box([-r,-r,0],[r,r,v.height]);box([r-.3,-v.lug_width/2,v.height-.6-v.lug_height],[r+v.lug,v.lug_width/2,v.height-.6]);box([-r-v.lug,-v.lug_width/2,v.height-.6-v.lug_height],[-r+.3,v.lug_width/2,v.height-.6]);
 }else if(kind==='hinge'){
  const r=v.thick/2;box([-r,-v.length/2,-v.thick],[r,v.length/2,0]);
 }else{
  const top=v.width/2+v.depth*Math.tan(v.angle*Math.PI/180);box([-v.minus,-top,0],[v.plus,top,v.depth]);
 }
 return {positions,indices,lines};
}

export function jointTool(options:JointToolOptions):ToolModel{
 const {doc,parts,face,meshes,joint}=options,kind:JointKind=joint?.kind??options.kind??'snap-fit',def=JOINTS[kind];
 const listed=parts.faces[face];if(!listed)throw new Error(t('Tap a flat face of the body.'));
 const firstMesh=meshes.find(m=>m.id===parts.body);
 let frame=options.frame??jointFrame(options.at??faceMiddle(parts,face),listed.normal as Vec3);
 const others=doc.roots.filter(id=>id!==parts.body&&!doc.nodes[id].reference&&doc.nodes[id].role!=='hole');
 let second=def.bodies===2?joint?.second??options.second??bodyAgainst(meshes,parts.body,frame):undefined;
 const measured=():JointMeasures=>{
  if(!firstMesh||joint)return {};
  // A hinge goes to the middle of the body along its axis (centredJoint), as the command places it.
  const placed=centredJoint(kind,frame,measureJoint(kind,frame,firstMesh,second?meshes.find(m=>m.id===second):undefined));frame=placed.frame;return placed.measures;
 };
 const measures=options.measures??measured();
 const play=playOf(doc,kind).value,up=printUpIn(frame),upright=Math.abs(up[2])>.7;
 const values:JointValues={...(joint?.values??options.values??jointDefaults(kind,measures,play,upright))};
 let changed=()=>{};
 const main=def.parameters.find(p=>p.key===def.main)!;

 const fields=document.createElement('div');fields.className='tool-fields';
 if(!joint){
  const segments=document.createElement('div');segments.className='tool-segments';segments.setAttribute('role','group');segments.setAttribute('aria-label',t('Kind of joint'));segments.dataset.count='4';
  for(const k of JOINT_KINDS){
   const button=document.createElement('button');button.type='button';button.textContent=t(JOINTS[k].name);button.title=t(JOINTS[k].hint);button.setAttribute('aria-pressed',String(k===kind));
   button.onclick=()=>{if(k!==kind)options.restart(jointTool({...options,kind:k,values:undefined,second:undefined}));};
   segments.append(button);
  }
  fields.append(segments);
 }
 if(def.bodies===2&&!joint){
  const wrap=document.createElement('label'),name=document.createElement('span'),select=document.createElement('select');wrap.className='tool-setting';name.textContent=t('Second body');
  const none=document.createElement('option');none.value='';none.textContent=t('None against this face');select.append(none);
  for(const id of others){const o=document.createElement('option');o.value=id;o.textContent=doc.nodes[id].name;select.append(o);}
  select.value=second??'';select.onchange=()=>options.restart(jointTool({...options,kind,second:select.value||undefined,values:undefined}));
  wrap.append(name,select);fields.append(wrap);
 }
 // The play from the printer profile, and its test piece.
 const playRow=document.createElement('p');playRow.className='hint joint-play';
 playRow.textContent=`${t(findFit(def.fit)!.name)}: ${playText(doc,kind)}`;
 fields.append(playRow);
 const checksList=document.createElement('ul');checksList.className='joint-checks';checksList.setAttribute('aria-label',t('Checks'));fields.append(checksList);
 const renderChecks=(v:number)=>{
  const shown={...values,[main.key]:v};let list:JointCheck[];
  try{checkJointValues(kind,shown);list=jointChecks(kind,shown,play,measures,up,activeProfile(doc)?.nozzleMm);}catch(error){list=[{key:'values',label:t('Values'),value:0,unit:'mm',limit:'',state:'fail',note:error instanceof Error?error.message:String(error)}];}
  checksList.replaceChildren(...list.map(c=>{const li=document.createElement('li');li.dataset.state=c.state;li.textContent=`${STATE_TEXT[c.state]()} · ${c.label}: ${Number(c.value.toFixed(2))}${c.unit==='%'?' %':c.unit==='°'?'°':' mm'}`;li.title=`${c.limit} · ${c.note}`;return li;}));
  return list;
 };
 renderChecks(values[main.key]);
 // The other values, typed.
 const more=document.createElement('div');more.className='tool-fields';
 for(const p of def.parameters){
  if(p.key===main.key)continue;
  const wrap=document.createElement('label'),name=document.createElement('span'),input=document.createElement('input');wrap.className='tool-setting';
  name.textContent=`${t(p.label)}${p.unit==='scalar'?'':p.unit==='deg'?' (°)':' (mm)'}`;input.type='text';input.inputMode='decimal';input.value=String(values[p.key]);input.title=t(p.hint);input.setAttribute('aria-label',t(p.label));
  input.onchange=()=>{const n=Number(input.value.replace(',','.'));if(!Number.isFinite(n)||n<p.min||n>p.max||p.whole&&!Number.isInteger(n)){input.setAttribute('aria-invalid','true');input.title=t`${t(p.label)} takes ${String(p.min)} to ${String(p.max)}${p.unit==='scalar'?'':p.unit==='deg'?'°':' mm'}${p.whole?t(', whole numbers'):''}.`;return;}input.removeAttribute('aria-invalid');values[p.key]=n;renderChecks(values[main.key]);changed();};
  wrap.append(name,input);more.append(wrap);
 }
 const buttons:{label:string;hint?:string;run():void}[]=[];
 if(options.testPiece)buttons.push({label:t('Test piece'),hint:t`Print a test piece of this joint with five plays around ${String(play)} mm`,run:()=>options.testPiece!(kind,joint)});
 const command=(v:number)=>{
  const all={...values,[main.key]:v};
  if(joint)return `set ${quoted(joint.name)} ${def.parameters.map(p=>`${p.key} ${all[p.key]}`).join(' ')}`;
  return ['add',kind,quoted(doc.nodes[parts.body].name),...(second?[quoted(doc.nodes[second].name)]:[]),'at',frame.origin.map(x=>Number(x.toFixed(6))).join(','),'normal',frame.z.map(x=>Number(x.toFixed(9))).join(','),'along',frame.x.map(x=>Number(x.toFixed(9))).join(','),
   ...def.parameters.flatMap(p=>[p.key,String(all[p.key])])].join(' ');
 };
 const failing=()=>{const list=renderChecks(values[main.key]).filter(c=>c.state==='fail');return list.length?list.map(c=>`${c.label}: ${Number(c.value.toFixed(2))} (${c.limit})`).join('; '):undefined;};
 const spot=mainSpot[kind];
 return {title:joint?t`Change ${joint.name}`:t('Printed joint'),hint:t(def.hint),icon:'Joint',parts,accepts:'faces',
  value:{label:t(main.label),unit:'mm',min:main.min,max:main.max,initial:values[main.key]},
  fields,more,buttons,connect(next){changed=next;},
  chosen:()=>({edges:[],faces:[face]}),
  state:()=>JSON.stringify([kind,second,Object.entries(values).filter(([k])=>k!==main.key)]),
  summary:()=>`${t(def.name)} · ${[parts.body,second].filter(Boolean).map(id=>doc.nodes[id!].name).join(' + ')}`,
  missing:()=>def.bodies===2&&!second?t('No body lies against this face. Choose the second body, or place it against the face.'):undefined,
  tap({face:tapped,point}){
   if(joint||tapped===undefined)return undefined;
   // A tap on the face moves the joint there; on another flat face it starts there.
   if(tapped===face){if(point)options.restart(jointTool({...options,at:point,values:undefined,second:undefined}));return undefined;}
   if(!jointFace(doc,parts,tapped))return t('A joint goes on a flat face.');
   options.restart(jointTool({...options,face:tapped,kind,at:point,values:undefined,second:undefined}));return undefined;
  },
  picks:()=>[],
  spots:():HandleSpot[]=>[{at:frame.origin,direction:spot.axis==='x'?frame.x:frame.y,perMm:spot.perMm}],
  preview:v=>{renderChecks(v);return preview(kind,{...values,[main.key]:v},play,frame);},
  async run(target,_host,value,signal){
   const v=typeof value==='number'?value:Number(value);
   const parsed=parseJointCommand(target,command(v));
   await parsed.run(target,options.host,signal);
  },
  ...(joint?{async remove(target:CadSession){await parseJointCommand(target,`remove ${quoted(joint.name)}`).run(target);}}:{}),
  failure:error=>({message:(error instanceof Error?error.message:String(error)),smaller:false}),
  warning:()=>{const text=failing();return text?{text:t`Fails: ${text}`}:undefined;},
 };
}
/** Joints in the model, for the tool's list of what a face belongs to. */
export const modelJoints=(doc:CadDocument)=>jointsInModel(doc);
export {formatChecks};
