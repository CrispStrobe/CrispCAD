// SPDX-License-Identifier: BSD-3-Clause
// Moving and turning a hole, a pocket or a boss of a finished body (PLAN.md P48). A tap on one of its faces takes all of it;
// the arrow moves it along X, Y or Z of the body, one after the other, and a turn is typed.
import {featureValue,t,wholeFeatureFaces} from '@brickwright/cad-core';
import type {CadDocument,ExactFeatureSettings,FeatureScalar,Vec3} from '@brickwright/cad-core';
import {AXIS_COLOURS} from './axis-colours.js';
import {fromWorld,inWorld} from './body-parts.js';
import type {BodyParts} from './body-parts.js';
import {faceLabel} from './part-labels.js';
import {readToolValue} from './tool-session.js';
import type {ToolModel} from './tool-session.js';
import type {ToolPreview} from './tool-preview.js';

const AXES=['x','y','z'] as const,MOST=64;
export interface MoveFacesToolOptions {
 readonly doc:CadDocument;readonly parts:BodyParts;
 /** The faces to start with; those of an existing feature are taken as they are. */
 readonly faces:readonly number[];
 readonly shift?:readonly FeatureScalar[];readonly turn?:ExactFeatureSettings['turn'];
 /** Title, hint, icon and failure, and the command with its removal, as every exact feature's tool has them. */
 readonly common:Pick<ToolModel,'title'|'hint'|'icon'|'parts'|'failure'>;
 readonly run:(settings:(size:FeatureScalar)=>ExactFeatureSettings)=>Pick<ToolModel,'run'|'remove'>;
 readonly choice:(face:number)=>NonNullable<ExactFeatureSettings['faces']>[number];
 /** Faces of an existing feature that are no longer there. */
 readonly gone:number;readonly existing:boolean;
}
export function moveFacesTool({doc,parts,faces:given,shift:before,turn:turned,common,run,choice,gone:lost,existing}:MoveFacesToolOptions):ToolModel{
 const selected=new Set<number>(),shift:FeatureScalar[]=[...(before??[0,0,0])];
 let gone=lost,changed=()=>{},value:{get():FeatureScalar;set(next:FeatureScalar):void}|undefined,last:{face:number;all:readonly number[]}|undefined;
 // The kernel lists faces in the body's own frame and `parts` has the edges in the world's.
 let own:Parameters<typeof wholeFeatureFaces>[1]|undefined;
 const whole=(face:number)=>wholeFeatureFaces(parts.faces,own??=parts.edges.map(edge=>({...edge,points:edge.points.map(point=>fromWorld(doc,parts.body,point))})),face);
 const add=(face:number)=>{const all=whole(face);for(const one of all)selected.add(one);last=all.length>1?{face,all}:undefined;};
 if(existing)for(const face of given)selected.add(face);else for(const face of given)if(!selected.has(face))add(face);
 const number=(scalar:FeatureScalar,unit:'mm'|'deg')=>{try{return featureValue(scalar,doc,unit);}catch{return 0;}};

 // The way it moves first: the one an existing feature uses most, else across a hole or a boss.
 const along=()=>{const face=parts.faces[[...selected].find(i=>parts.faces[i].axis)??-1];return face?.axis&&Math.abs(face.axis.direction[0])>.9?1:0;};
 const sizes=shift.map(v=>Math.abs(number(v,'mm')));let way=Math.max(...sizes)>0?sizes.indexOf(Math.max(...sizes)):along();
 let angle:FeatureScalar=turned?.angle??0,axis:Vec3=turned?.axis??[0,0,1];const through=turned?.through;

 const shown=(scalar:FeatureScalar)=>typeof scalar==='number'?String(Number(scalar.toFixed(2))):scalar;
 const segments=(label:string,pressed:(i:number)=>boolean,note:((i:number)=>string)|undefined,pick:(i:number)=>void)=>{
  const element=document.createElement('div');element.className='tool-segments';element.setAttribute('role','group');element.setAttribute('aria-label',label);
  const buttons=AXES.map((key,i)=>{const button=document.createElement('button'),small=document.createElement('small');button.type='button';button.className='tool-axis';button.style.setProperty('--axis',AXIS_COLOURS[key]);button.append(key.toUpperCase());if(note)button.append(small);button.onclick=()=>pick(i);element.append(button);return {button,small};});
  return {element,update(){buttons.forEach(({button,small},i)=>{button.setAttribute('aria-pressed',String(pressed(i)));if(note)small.textContent=note(i);});}};
 };
 const setting=(label:string,control:HTMLElement,tag:'div'|'label'='div')=>{const wrap=document.createElement(tag),name=document.createElement('span');wrap.className='tool-setting';name.textContent=label;wrap.append(name,control);return wrap;};
 const now=(i:number)=>i===way&&value?value.get():shift[i];
 const ways=segments(t('Direction'),i=>i===way,i=>`${shown(now(i))} mm`,i=>{if(i===way||!value)return;shift[way]=value.get();way=i;update();value.set(shift[i]);});
 const about=segments(t('Turn about'),i=>Math.abs(axis[i])>1-1e-9,undefined,i=>{axis=[0,1,2].map(j=>j===i?1:0) as Vec3;update();if(number(angle,'deg'))changed();});
 const input=document.createElement('input');input.type='text';input.autocomplete='off';input.inputMode='decimal';input.value=String(angle);
 input.onchange=()=>{try{angle=readToolValue(input.value,doc,'°',-360,360);input.removeAttribute('aria-invalid');input.title='';update();changed();}catch(error){input.setAttribute('aria-invalid','true');input.title=error instanceof Error?error.message:String(error);}};
 // Enter takes the number over; it does not apply the tool with the old one.
 input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();input.blur();}});
 const fields=document.createElement('div');fields.className='tool-fields';fields.append(ways.element,setting(t('Turn (°)'),input,'label'),about.element);
 function update(){ways.update();about.update();about.element.hidden=!number(angle,'deg');}
 update();

 // The chosen faces as triangles in the body's frame, moved while the value changes.
 let ghost:{key:string;points:Vec3[];indices:number[];middle:Vec3}|undefined;
 function shape(){
  const key=[...selected].sort((a,b)=>a-b).join();if(ghost?.key===key)return ghost;
  const points:Vec3[]=[],indices:number[]=[],ids=new Map<number,number>(),{mesh}=parts;
  if(mesh)for(let k=0;k<mesh.face.length;k++)if(selected.has(mesh.face[k]))for(let c=0;c<3;c++){
   const v=mesh.indices[3*k+c];let id=ids.get(v);
   if(id===undefined){id=points.length;ids.set(v,id);points.push(fromWorld(doc,parts.body,[mesh.positions[3*v],mesh.positions[3*v+1],mesh.positions[3*v+2]]));}
   indices.push(id);
  }
  const all=points.length?points:[...selected].map(i=>[...parts.faces[i].point] as Vec3);
  return ghost={key,points,indices,middle:[0,1,2].map(i=>{let low=Infinity,high=-Infinity;for(const p of all){low=Math.min(low,p[i]);high=Math.max(high,p[i]);}return (low+high)/2;}) as Vec3};
 }
 const moved=(current:number):Vec3=>[0,1,2].map(i=>i===way?current:number(shift[i],'mm')) as Vec3;
 function place(current:number):(p:Vec3)=>Vec3{
  const by=moved(current),degrees=number(angle,'deg'),length=Math.hypot(...axis)||1,[x,y,z]=axis.map(v=>v/length),c=Math.cos(degrees*Math.PI/180),s=Math.sin(degrees*Math.PI/180),o=through??shape().middle;
  return p=>{const [a,b,d]=[p[0]-o[0],p[1]-o[1],p[2]-o[2]],k=(x*a+y*b+z*d)*(1-c);
   return [a*c+(y*d-z*b)*s+x*k+o[0]+by[0],b*c+(z*a-x*d)*s+y*k+o[1]+by[1],d*c+(x*b-y*a)*s+z*k+o[2]+by[2]];};
 }
 const settings=(size:FeatureScalar):ExactFeatureSettings=>({operation:'move-faces',size:0,faces:[...selected].map(choice),shift:[0,1,2].map(i=>i===way?size:shift[i]) as [FeatureScalar,FeatureScalar,FeatureScalar],turn:angle===0?undefined:{axis,angle,...(through?{through}:{})}});
 const still=(size:FeatureScalar)=>!existing&&size===0&&angle===0&&shift.every((v,i)=>i===way||v===0);
 const command=run(settings);
 return {...common,accepts:'faces',fields,
  value:{label:t('Distance'),unit:'mm',min:-10_000,max:10_000,initial:shift[way]},
  connect(next,given){changed=next;value=given;update();},
  chosen:()=>({edges:[],faces:[...selected]}),
  state:()=>JSON.stringify([[...selected].sort((a,b)=>a-b),way,shift.map((v,i)=>i===way?0:v),angle,axis]),
  summary:()=>{update();return selected.size===1?faceLabel(doc,parts,[...selected][0]):t`${selected.size} faces chosen`;},
  missing:()=>selected.size?undefined:gone?t('The faces of this feature no longer exist. Tap the hole, pocket or boss to move.'):t('Tap a hole, a pocket or a boss.'),
  tap({face}){
   if(face===undefined||face<0)return t('This face cannot be moved.');
   gone=0;last=undefined;
   if(selected.has(face)){for(const one of whole(face))selected.delete(one);selected.delete(face);return undefined;}
   if(selected.size+whole(face).length>MOST)return t`At most ${MOST} faces can be moved at once.`;
   add(face);return undefined;
  },
  picks:()=>parts.faces.map((_,index)=>({index,label:faceLabel(doc,parts,index)})),
  buttons:[{label:t('Clear'),run(){selected.clear();gone=0;last=undefined;}}],
  // One step of a stepped hole, or the floor of a pocket.
  offers(){const from=last;return from&&from.all.every(face=>selected.has(face))?[{label:t('Only the tapped face'),hint:t('Leave the other faces of this hole, pocket or boss where they are'),edges:[],less:true,run(){for(const face of from.all)if(face!==from.face)selected.delete(face);last=undefined;}}]:[];},
  drop(indexes){for(const face of indexes)selected.delete(face);gone=0;last=undefined;},
  spots(){
   if(!selected.size)return [];
   const from=shape().middle,at=(current:number)=>inWorld(doc,parts.body,moved(current).map((v,i)=>from[i]+v)),a=at(0),b=at(1),d=b.map((v,i)=>v-a[i]),length=Math.hypot(...d)||1;
   return [{at:at(value?number(value.get(),'mm'):0),direction:d.map(v=>v/length) as Vec3,on:at}];
  },
  preview(current):ToolPreview|undefined{
   const {points,indices}=shape();if(!indices.length||still(current))return undefined;
   const to=place(current);return {positions:points.flatMap(p=>inWorld(doc,parts.body,to(p))),indices,lines:[]};
  },
  ...command,
  // Nothing moved yet: there is nothing to save.
  async run(target,host,size,signal){if(!still(size))return command.run(target,host,size,signal);},
 };
}
