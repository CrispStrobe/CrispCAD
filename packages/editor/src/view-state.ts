// SPDX-License-Identifier: BSD-3-Clause
// What a project looks like on this device: which bodies are hidden, how surfaces are drawn, and views saved by name.
// None of it belongs to the model: it is not in the project file, in history or in exports.
import type {CadDocument,Vec3} from '@brickwright/cad-core';

export const DISPLAY_STYLES=['edges','smooth','see-through','lines'] as const;
export type DisplayStyle=typeof DISPLAY_STYLES[number];
/** `height`: how much of the model is seen from top to bottom at the target, mm; `aspect`: of the view it was saved in. */
export interface CameraState {readonly position:Vec3;readonly target:Vec3;readonly orthographic:boolean;readonly height:number;readonly aspect:number}
export interface SectionPlaneState {readonly normal:Vec3;readonly offset:number;readonly showPlane:boolean}
export interface SavedView {readonly name:string;readonly camera:CameraState;readonly hidden:readonly string[];readonly style:DisplayStyle;readonly section?:SectionPlaneState}
export interface ViewState {readonly hidden:readonly string[];readonly style:DisplayStyle;readonly views:readonly SavedView[]}
export const MAX_SAVED_VIEWS=40,MAX_VIEW_NAME=60;

const NONE:ViewState={hidden:[],style:'edges',views:[]};
const key=(id:string)=>`crispcad.view.${id}`,memory=new Map<string,ViewState>();
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const number=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const point=(v:unknown):v is Vec3=>Array.isArray(v)&&v.length===3&&v.every(number);
const ids=(v:unknown):string[]=>Array.isArray(v)?[...new Set(v.filter((x):x is string=>typeof x==='string'))]:[];
const styleOf=(v:unknown):DisplayStyle=>DISPLAY_STYLES.find(s=>s===v)??'edges';
function cameraOf(v:unknown):CameraState|undefined{
 if(!record(v)||!point(v.position)||!point(v.target)||!number(v.height)||!number(v.aspect)||v.height<=0||v.aspect<=0)return;
 if(Math.hypot(...v.position.map((x,i)=>x-(v.target as Vec3)[i]))<1e-6)return;
 return {position:[...v.position],target:[...v.target],orthographic:v.orthographic===true,height:v.height,aspect:v.aspect};
}
function sectionOf(v:unknown):SectionPlaneState|undefined{
 if(!record(v)||!point(v.normal)||!number(v.offset))return;
 const len=Math.hypot(v.normal[0],v.normal[1],v.normal[2]);
 if(len<1e-6)return;
 return {normal:[v.normal[0]/len,v.normal[1]/len,v.normal[2]/len],offset:v.offset,showPlane:v.showPlane!==false};
}
/** What was kept, with everything left out that cannot be used. */
export function readViewState(value:unknown):ViewState{
 if(!record(value))return NONE;
 const names=new Set<string>(),views=(Array.isArray(value.views)?value.views:[]).flatMap((v):SavedView[]=>{
  const camera=record(v)?cameraOf(v.camera):undefined,name=record(v)&&typeof v.name==='string'?v.name.trim().slice(0,MAX_VIEW_NAME):'';
  if(!camera||!name||names.has(name))return [];names.add(name);
  const section=sectionOf((v as Record<string,unknown>).section);
  return [{name,camera,hidden:ids((v as Record<string,unknown>).hidden),style:styleOf((v as Record<string,unknown>).style),...(section?{section}:{})}];
 }).slice(0,MAX_SAVED_VIEWS);
 return {hidden:ids(value.hidden),style:styleOf(value.style),views};
}
export function viewState(doc:Pick<CadDocument,'id'>):ViewState{
 const known=memory.get(doc.id);if(known)return known;let state=NONE;
 try{state=readViewState(JSON.parse(globalThis.localStorage?.getItem(key(doc.id))??'null'));}catch{/* As if nothing was chosen. */}
 memory.set(doc.id,state);return state;
}
function keep(doc:Pick<CadDocument,'id'>,change:Partial<ViewState>):ViewState{
 const next={...viewState(doc),...change};memory.set(doc.id,next);
 try{if(next.hidden.length||next.views.length||next.style!=='edges')globalThis.localStorage?.setItem(key(doc.id),JSON.stringify(next));else globalThis.localStorage?.removeItem(key(doc.id));}catch{/* For this visit only. */}
 return next;
}

/** The bodies of the model that are hidden now. What became part of another body is not a body any more. */
export const hiddenBodies=(doc:CadDocument):string[]=>{const {hidden}=viewState(doc);return hidden.length?doc.roots.filter(id=>hidden.includes(id)):[];};
export const bodyHidden=(doc:CadDocument,id:string):boolean=>viewState(doc).hidden.includes(id);
export function hideBodies(doc:CadDocument,bodies:readonly string[],hide=true):void{
 const change=new Set(bodies),now=viewState(doc).hidden.filter(id=>doc.nodes[id]&&!change.has(id));
 keep(doc,{hidden:hide?[...now,...doc.roots.filter(id=>change.has(id))]:now});
}
export const showAllBodies=(doc:CadDocument):void=>{keep(doc,{hidden:[]});};
/** Only these stay to be seen. Bodies made later show. When they are alone already, all come back. */
export function isolateBodies(doc:CadDocument,bodies:readonly string[]):void{
 const others=doc.roots.filter(id=>!bodies.includes(id)),alone=others.length>0&&others.every(id=>bodyHidden(doc,id))&&!bodies.some(id=>bodyHidden(doc,id));
 keep(doc,{hidden:alone?[]:others});
}
export const setDisplayStyle=(doc:CadDocument,style:DisplayStyle):void=>{keep(doc,{style});};

/** A name that is not taken yet: "View 1", "View 2" … */
export function freeViewName(doc:CadDocument,word:string):string{const taken=new Set(viewState(doc).views.map(v=>v.name));let n=1;while(taken.has(`${word} ${n}`))n++;return `${word} ${n}`;}
/** Keeps the view under a name; one of the same name is replaced where it stands. False when there is no room for another. */
export function saveView(doc:CadDocument,name:string,camera:CameraState,section?:SectionPlaneState|null):boolean{
 const trimmed=name.trim().slice(0,MAX_VIEW_NAME),{views,style}=viewState(doc),at=views.findIndex(v=>v.name===trimmed);
 if(!trimmed||at<0&&views.length>=MAX_SAVED_VIEWS)return false;
 const keptSection=section?sectionOf(section):undefined;
 const view:SavedView={name:trimmed,camera,hidden:hiddenBodies(doc),style,...(keptSection?{section:keptSection}:{})};
 keep(doc,{views:at<0?[...views,view]:views.map((v,i)=>i===at?view:v)});return true;
}
export const removeView=(doc:CadDocument,name:string):void=>{keep(doc,{views:viewState(doc).views.filter(v=>v.name!==name)});};
/** Takes over what a saved view hides and how it draws; the caller moves the camera and restores any section plane. */
export function recallView(doc:CadDocument,name:string):SavedView|undefined{
 const view=viewState(doc).views.find(v=>v.name===name);if(view)keep(doc,{hidden:view.hidden,style:view.style});return view;
}
/** The height to show so that what was seen when it was saved is seen in a narrower view too. */
export const heightFor=(camera:CameraState,aspect:number):number=>camera.height*Math.max(1,camera.aspect/Math.max(.01,aspect));
