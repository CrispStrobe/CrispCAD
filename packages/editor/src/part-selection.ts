// SPDX-License-Identifier: BSD-3-Clause
// Selecting edges and faces of a body, and the bar with the tools that fit them.
//
// Whole bodies stay the default: the first tap selects a body, a drag moves it. A second tap on the
// body that is already selected goes one step deeper, to the edge or face under the tap. Inside a
// body each tap adds or removes an edge or a face and a drag turns the view; Escape or a tap beside
// the body leads back to the whole body. The rules, also for the keyboard, are in
// docs/UX-MODELLING-TOOLS.md ("Bodies, edges and faces").
import {meshSolidRefusal,t} from '@brickwright/cad-core';
import type {CadSession,Vec3} from '@brickwright/cad-core';
import {toolIcon} from './icons.js';
import {placeBar} from './bar-placement.js';
import {edgeLabel,faceLabel} from './part-labels.js';
import type {BarPlace,ScreenBox} from './bar-placement.js';
import {makerOf} from './body-parts.js';
import type {BodyParts,createPartsCache} from './body-parts.js';
import type {PickableEdge} from './viewport-edge-pick.js';
import type {PickableFaces} from './viewport-face-pick.js';

/** How near (CSS px) a tap on a face must be to an edge to mean the edge; `made`: on a round, bevel or inner wall. */
export const PART_EDGE_ON_FACE_PX={touch:14,mouse:7,made:4};
/** A tap in client coordinates. */
export interface PartTap {readonly x:number;readonly y:number;readonly pointer:string}
/** What a tap met: an edge, a face (-1: one without a name, such as a round), another body, or nothing. */
export interface PartHit {readonly edge?:number;readonly face?:number;readonly point?:Vec3;readonly other?:string}
export interface PartPickOptions {
 /** The number each edge carries in the view, in the order of `edges`; none are shown without it. */
 readonly numbers?:readonly number[];
 readonly body:string;
 /** Edges to offer; none when only faces are asked for. */
 readonly edges?:readonly PickableEdge[];
 /** The body's surface, which hides edges behind it; with `faces` its faces are offered too. */
 readonly surface?:PickableFaces;
 readonly faces?:boolean;
 /** Faces that tools made: a tap there means the face unless it is right on an edge. */
 readonly made?:ReadonlySet<number>;
 readonly faceColours?:readonly number[];
 tap(hit:PartHit):void;
 /** A long press; returns whether it was used. */
 hold?(at:PartTap):boolean;
 /** A key pressed in the view; returns whether it was used. */
 key?(event:KeyboardEvent):boolean;
 end():void;
}
export interface PartPickView {
 /** `failed` marks the chosen edges as the place of an error; `focus` is the one a list points at;
  * `quiet` shows the chosen edges only, thinly, over a finished result and `seeThrough` keeps a preview under a face visible. */
 setPicked(picked:{edges:readonly number[];faces:readonly number[];failed?:boolean;focus?:number;quiet?:boolean;seeThrough?:boolean;/** Further faces in another of `faceColours`. */marked?:readonly {face:number;tone:number}[]}):void;
 hit(tap:PartTap):PartHit;
 /** All edges and faces at a position, nearest first, also faces behind the front one. */
 under(tap:PartTap):readonly PartHit[];
 end():void;
}
export interface PartView {pickParts(options:PartPickOptions):PartPickView;readonly canvas:HTMLElement;screenBox(body:string):ScreenBox|undefined;onDraw(listener:()=>void):()=>void}

/** The chosen parts of one body: edges or faces, never both. */
export interface PartChoice {readonly parts:BodyParts;readonly edges:readonly number[];readonly faces:readonly number[]}
/** A tool the bar can offer for a choice. */
export interface PartTool {
 readonly label:string;readonly hint:string;readonly icon:string;
 fits(choice:PartChoice):boolean;
 start(choice:PartChoice):void;
 /** Offers that depend on the choice, in the place of the tool's own button (the numbers of a script that made a face).
  * One that is `refused` says why when it is tapped. */
 entries?(choice:PartChoice):readonly PartToolEntry[];
}
export interface PartToolEntry {readonly label:string;readonly hint:string;readonly refused?:string;start():void}
/** The faces of a body that exact features made. */
export const madeFaces=(parts:BodyParts):ReadonlySet<number>=>new Set(parts.faces.flatMap((_,i)=>makerOf(parts,i)?[i]:[]));
export const pickableEdges=(parts:BodyParts):PickableEdge[]=>parts.edges.map(edge=>({points:edge.points,pickable:!!edge.reference}));
/** "3 edges", "Edge, 30 mm", "Face". */
export function describeChoice({parts,edges,faces}:Pick<PartChoice,'parts'|'edges'|'faces'>):string{
 if(edges.length===1)return t`Edge, ${Number(parts.edges[edges[0]].length.toPrecision(4))} mm`;
 if(edges.length)return t`${edges.length} edges`;
 return faces.length===1?t('1 face'):faces.length?t`${faces.length} faces`:'';
}

export interface PartSelectionOptions {
 readonly session:CadSession;
 readonly view:PartView;
 readonly cache:ReturnType<typeof createPartsCache>;
 readonly tools:readonly PartTool[];
 /** Whether the editor can go into a body now (nothing else is being done in the view). */
 available():boolean;
 /** A face without a name was tapped (a round, an inner wall): open what made it. Returns whether it was found, or why it cannot be opened. */
 change(body:string,point:Vec3,made?:{readonly feature:string;readonly face:string}):boolean|string;
 /** Going into a body or back out of it. */
 changed?():void;
 /** The choice changed (also to nothing). */
 picked?(choice:PartChoice|undefined):void;
}

export function mountPartSelection(parent:HTMLElement,options:PartSelectionOptions){
 const {session,view}=options;
 const bar=document.createElement('div');bar.className='selection-bar';bar.hidden=true;bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',t('Edges and faces'));
 const text=document.createElement('p');text.setAttribute('aria-live','polite');
 const tools=document.createElement('div');tools.className='selection-bar-tools';
 const close=document.createElement('button');close.type='button';close.className='selection-bar-close';close.textContent='×';close.title=t('Back to the whole body (Escape)');close.setAttribute('aria-label',t('Back to the whole body'));
 close.onclick=()=>leave(true,true);
 bar.append(text,tools,close);parent.append(bar);
 const buttons=options.tools.map(tool=>{
  const button=document.createElement('button'),icon=toolIcon(tool.icon),label=document.createElement('span');button.type='button';button.title=tool.hint;
  label.textContent=tool.label;if(icon)button.append(icon);button.append(label);
  button.onclick=()=>{if(inside?.parts&&tool.fits(choice()!)){const chosen=choice()!;leave(false);tool.start(chosen);}};
  // A tool with entries offers them in its place.
  const holder=tool.entries?document.createElement('span'):undefined;if(holder){holder.className='selection-bar-entries';tools.append(holder);}
  tools.append(button);return {tool,button,holder};
 });
 function entryButtons(tool:PartTool,chosen:PartChoice):HTMLButtonElement[]{
  return tool.entries!(chosen).map(entry=>{
   const button=document.createElement('button'),icon=toolIcon(tool.icon),label=document.createElement('span');button.type='button';button.title=entry.refused??entry.hint;
   label.textContent=entry.label;if(icon)button.append(icon);button.append(label);if(entry.refused)button.dataset.refused='true';
   button.onclick=()=>{
    if(!inside?.parts)return;
    if(entry.refused){inside.note=entry.refused;render();return;}
    leave(false);entry.start();
   };
   return button;
  });
 }
 bar.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();leave(true,true);return;}
  if(event.key==='Enter'||event.key===' '){event.stopPropagation();return;}
  if(event.key!=='ArrowRight'&&event.key!=='ArrowLeft')return;
  const all=[...bar.querySelectorAll<HTMLButtonElement>('button')].filter(button=>!button.hidden),at=all.indexOf(event.target as HTMLButtonElement);
  if(at>=0){event.preventDefault();event.stopPropagation();all[(at+(event.key==='ArrowRight'?1:all.length-1))%all.length].focus();}
 });
 let inside:{body:string;parts?:BodyParts;pick?:PartPickView;edges:number[];faces:number[];note:string;noteTitle?:string;silentReading?:boolean;revision:number;controller?:AbortController}|undefined;
 /** Bodies whose exact B-rep could not be read at the given revision; skip re-running on repeated clicks. */
 const nonExact=new Map<string,{revision:number;reason:string}>();
 const choice=():PartChoice|undefined=>inside?.parts&&{parts:inside.parts,edges:[...inside.edges],faces:[...inside.faces]};

 function render(){
  const hidden=!inside||!!inside.silentReading;
  bar.hidden=hidden;options.changed?.();if(!inside){options.picked?.(undefined);place();return;}
  if(hidden){options.picked?.(undefined);return;}
  const chosen=choice(),some=!!chosen&&!!(chosen.edges.length+chosen.faces.length);
  bar.dataset.state=inside.parts?some?'chosen':'empty':inside.controller?'reading':'failed';
  text.textContent=inside.note||(some?describeChoice(chosen):t('Tap an edge or a face.'));
  text.title=inside.noteTitle??'';
  for(const {tool,button,holder} of buttons){
   const fits=some&&tool.fits(chosen);button.hidden=!fits||!!holder;
   if(holder)holder.replaceChildren(...fits?entryButtons(tool,chosen):[]);
  }
  options.picked?.(some?chosen:undefined);
  inside.pick?.setPicked({edges:inside.edges,faces:inside.faces});
  place();
 }
 // Beside the body, clear of it and of the view's controls; docked at the bottom, in the place of the
 // workplane controls, when the body fills the view. It settles when the view comes to rest.
 let side:BarPlace['side']|undefined,settling:ReturnType<typeof setTimeout>|undefined;
 function place(){
  if(!inside){side=undefined;delete parent.dataset.selectionBar;return;}
  const view=parent.getBoundingClientRect(),obstacles=[...parent.querySelectorAll<HTMLElement>(':scope>.bar-dock>*,:scope>.view-cube,:scope>.plane-bar')].map(element=>element.getBoundingClientRect()).filter(box=>box.width&&box.height).map(box=>({left:box.left-view.left,top:box.top-view.top,right:box.right-view.left,bottom:box.bottom-view.top}));
  // In a narrow view the tools get a row of their own under the text and ×.
  bar.dataset.rows='1';if(bar.offsetWidth>view.width-16)bar.dataset.rows='2';
  const at=placeBar({width:view.width,height:view.height},{width:bar.offsetWidth,height:bar.offsetHeight},options.view.screenBox(inside.body),obstacles,side);
  side=at.side;bar.dataset.side=side;parent.dataset.selectionBar=side;
  bar.style.left=at.side==='docked'?'':`${Math.round(at.left)}px`;bar.style.top=at.side==='docked'?'':`${Math.round(at.top)}px`;
 }
 const stopFollowing=options.view.onDraw(()=>{if(!inside)return;clearTimeout(settling);settling=setTimeout(place,140);});
 /** `stop` also ends a reading that still runs; otherwise it finishes and is kept for the next tap. */
 function leave(focus:boolean,stop=false){
  const was=inside;if(!was)return;inside=undefined;cycle=undefined;closeList();
  if(stop)was.controller?.abort();was.pick?.end();render();
  if(focus)view.canvas.focus({preventScroll:true});
 }
 // What lies under the pointer: Tab steps through it, a long press lists it.
 let pointer:PartTap|undefined,cycle:{hits:readonly PartHit[];at:number;edges:number[];faces:number[]}|undefined;
 const followed=(event:PointerEvent)=>{if(event.type==='pointerleave'||event.pointerType==='touch')pointer=undefined;else{if(pointer&&Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y)>2)cycle=undefined;pointer={x:event.clientX,y:event.clientY,pointer:event.pointerType};}};
 for(const name of ['pointermove','pointerdown','pointerleave'] as const)view.canvas.addEventListener(name,followed);
 function cycleParts(back:boolean):boolean{
  const at=inside;if(!at?.pick||!pointer)return false;
  if(!cycle){
   const hits=at.pick.under(pointer);if(hits.length<2)return false;
   // A tap just chose the nearest one: go on from there, in its place.
   const hit=at.pick.hit(pointer),here=hits.findIndex(other=>hit.edge!==undefined?other.edge===hit.edge:other.face===hit.face),chosen=hit.edge!==undefined?at.edges.includes(hit.edge):hit.face!==undefined&&at.faces.includes(hit.face);
   cycle={hits,at:chosen?here:-1,edges:at.edges.filter(edge=>!chosen||edge!==hit.edge),faces:at.faces.filter(face=>!chosen||face!==hit.face)};
  }
  const count=cycle.hits.length;cycle.at=cycle.at<0?back?count-1:0:(cycle.at+(back?count-1:1))%count;
  const {edge,face}=cycle.hits[cycle.at];
  at.edges=edge!==undefined?[...cycle.edges.filter(i=>i!==edge),edge]:[];at.faces=face!==undefined?[...cycle.faces.filter(i=>i!==face),face]:[];
  at.note=t`${label(cycle.hits[cycle.at])} · ${cycle.at+1} of ${count} here, Tab: next`;render();return true;
 }
 const label=(hit:PartHit)=>hit.edge!==undefined?edgeLabel(inside!.parts!.edges[hit.edge]):t`Face: ${faceLabel(session.state.document,inside!.parts!,hit.face!)}`;
 const list=document.createElement('div');list.className='part-list';list.hidden=true;list.setAttribute('role','menu');list.setAttribute('aria-label',t('What lies here'));parent.append(list);
 const closeList=(event?:Event)=>{if(!list.hidden&&!(event&&event.composedPath().includes(list))){list.hidden=true;list.replaceChildren();}};
 view.canvas.addEventListener('pointerdown',closeList);
 function hold(at:PartTap):boolean{
  const here=inside;if(!here?.pick||!here.parts)return false;
  const hits=here.pick.under(at);if(hits.length<2)return false;
  list.replaceChildren(...hits.map(hit=>{
   const button=document.createElement('button');button.type='button';button.setAttribute('role','menuitemcheckbox');button.setAttribute('aria-checked',String(hit.edge!==undefined?here.edges.includes(hit.edge):here.faces.includes(hit.face!)));button.textContent=label(hit);
   button.onclick=()=>{closeList();if(inside!==here)return;here.note='';if(hit.edge!==undefined){here.faces=[];toggle(here.edges,hit.edge);}else{here.edges=[];toggle(here.faces,hit.face!);}render();view.canvas.focus({preventScroll:true});};
   return button;
  }));
  list.hidden=false;
  // Above the finger, inside the view.
  const box=parent.getBoundingClientRect(),x=at.x-box.left,y=at.y-box.top;
  list.style.left=`${Math.max(8,Math.min(box.width-list.offsetWidth-8,x-list.offsetWidth/2))}px`;list.style.top=`${Math.max(8,y-list.offsetHeight-28)}px`;
  return true;
 }
 list.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeList();view.canvas.focus({preventScroll:true});}});
 function toggle(list:number[],value:number){const at=list.indexOf(value);if(at<0)list.push(value);else list.splice(at,1);}
 function tapped(hit:PartHit){
  const at=inside;if(!at?.parts)return;
  at.note='';cycle=undefined;
  const maker=hit.face!==undefined&&hit.point?makerOf(at.parts,hit.face):undefined;
  if(maker&&hit.point&&options.change(at.body,hit.point,{feature:maker,face:at.parts.faces[hit.face!].name})===true){leave(false);return;}
  if(hit.edge!==undefined){at.faces=[];toggle(at.edges,hit.edge);}
  else if(hit.face!==undefined&&hit.face>=0){at.edges=[];toggle(at.faces,hit.face);}
  else if(hit.face!==undefined){
   const {body}=at;
   const opened=hit.point?options.change(body,hit.point):false;
   if(opened===true){leave(false);return;}
   at.note=opened||t('This face cannot be chosen. Tap another face or an edge.');
  }else{leave(true);if(hit.other)session.select([hit.other]);return;}
  render();
 }
 /** Arrow keys walk through the edges (left, right) and faces (up, down); Shift keeps what is chosen. */
 function key(event:KeyboardEvent):boolean{
  const at=inside;if(!at?.parts||event.ctrlKey||event.metaKey||event.altKey)return false;
  if(event.key==='Tab')return cycleParts(event.shiftKey);
  if(event.key==='Enter'){const first=[...tools.querySelectorAll<HTMLButtonElement>('button')].find(button=>!button.hidden);if(first)first.focus();return true;}
  const step=event.key==='ArrowRight'||event.key==='ArrowDown'?1:event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:0;
  if(!step)return false;
  const onEdges=event.key==='ArrowRight'||event.key==='ArrowLeft',all=onEdges?at.parts.edges.flatMap((edge,i)=>edge.reference?[i]:[]):at.parts.faces.map((_,i)=>i);
  if(!all.length)return true;
  const now=onEdges?at.edges:at.faces,last=now.length?all.indexOf(now[now.length-1]):step>0?-1:0,next=all[(last+step+all.length)%all.length];
  const kept=event.shiftKey?now.filter(value=>value!==next):[];
  at.edges=onEdges?[...kept,next]:[];at.faces=onEdges?[]:[...kept,next];at.note='';render();
  return true;
 }
 async function enter(body:string,tap?:PartTap){
  leave(false);
  // Viewport taps never flash a "Reading..." or error bar on bodies without exact B-rep.
  const controller=new AbortController(),mine=inside={body,edges:[] as number[],faces:[] as number[],note:t('Reading edges and faces…'),silentReading:!!tap,revision:session.state.revision,controller} as NonNullable<typeof inside>;
  render();
  try{
   const parts=await options.cache.read(session.state.document,body,controller.signal);
   if(inside!==mine)return;
   mine.controller=undefined;mine.silentReading=false;mine.parts=parts;mine.note='';mine.noteTitle=undefined;
   mine.pick=view.pickParts({body,edges:pickableEdges(parts),...(parts.mesh?{surface:{body,mesh:parts.mesh},faces:true}:{}),made:madeFaces(parts),faceColours:[0x4fb3ff],tap:tapped,hold,key,end:()=>leave(true)});
   if(tap){const hit=mine.pick.hit(tap);if(hit.edge!==undefined||hit.face!==undefined){tapped(hit);return;}}
   else{const first=parts.edges.findIndex(edge=>edge.reference);if(first>=0)mine.edges=[first];else if(parts.faces.length)mine.faces=[0];}
  }catch(error){
   if(inside!==mine)return;
   const detail=error instanceof Error?error.message:String(error);
   nonExact.set(body,{revision:mine.revision,reason:detail});
   if(tap){leave(false);return;}
   mine.controller=undefined;mine.silentReading=false;mine.note=t('No edges to choose here');mine.noteTitle=t`Edges and faces cannot be read: ${detail}`;
  }
  render();
 }
 const unsubscribe=session.subscribe(state=>{if(inside&&(state.revision!==inside.revision||state.selection.length!==1||state.selection[0]!==inside.body))leave(false);});
 /** Why this body's edges and faces cannot be chosen, or undefined when they can (or nobody has tried yet). */
 const refusal=(id:string):string|undefined=>{const failed=nonExact.get(id);return failed?.revision===session.state.revision?failed.reason:meshSolidRefusal(session.state.document,id);};
 const enterable=(id:string|undefined)=>{const node=id?session.state.document.nodes[id]:undefined;return !!node&&!node.reference&&node.role!=='hole'&&session.state.document.roots.includes(id!)&&options.available()&&!refusal(id!);};
 return {
  /** A tap on the body that was already selected alone. */
  tap(body:string,tap:PartTap):boolean{if(!enterable(body))return false;if(inside?.body===body)return true;void enter(body,tap);return true;},
  /** Go into the selected body without a tap (Enter in the view). */
  enter():boolean{const [id]=session.state.selection;if(session.state.selection.length!==1||!enterable(id))return false;void enter(id);return true;},
  refusal,
  /** Reading this body failed somewhere else: do not offer it again until the model changes. */
  failed(body:string,revision:number,error:unknown){nonExact.set(body,{revision,reason:error instanceof Error?error.message:String(error)});},
  /** Whether a tap on the selected body `id` would go into it. */
  enterable,
  get active(){return !!inside;},
  /** The chosen edges or faces, for a tool started from the menu. */
  get choice(){return choice();},
  leave:()=>leave(false),
  dispose(){leave(false);unsubscribe();stopFollowing();clearTimeout(settling);list.remove();view.canvas.removeEventListener('pointerdown',closeList);for(const name of ['pointermove','pointerdown','pointerleave'] as const)view.canvas.removeEventListener(name,followed);bar.remove();},
 };
}
