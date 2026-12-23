// SPDX-License-Identifier: BSD-3-Clause
// Lay a line onto a body: the line of a sketch goes straight on until it meets the body and follows its faces. The exact
// kernel finds the curve; it shows while choosing and follows the sketch and the body from then on. The same panel, as `meet`,
// finds the curves where two bodies cut through each other.
import {layCurveWithKernel,layableSketches,bodiesToFollow,pathPoints,readLaidCurves,sketchCurve,t} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,Vec3} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import type {ToolPreview} from './tool-preview.js';

export interface LayPanelOptions {
 readonly kind?:'lay'|'meet';
 readonly session:CadSession;readonly exact:()=>ExactCommandHost;readonly preview:(shape:ToolPreview|undefined)=>void;readonly say:(message:string)=>void;
 /** Go on with a pipe along the curve. */
 readonly pipe:(curves:readonly string[])=>void;
}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text='')=>{const e=document.createElement(tag);if(className)e.className=className;if(text)e.textContent=text;return e;};
export function mountLayPanel(parent:HTMLElement,options:LayPanelOptions){
 const {session}=options,meet=options.kind==='meet',panel=el('section','align-panel loft-panel'),head=el('div','align-panel-head'),body=el('div','align-panel-grid'),err=el('p','hint'),name=meet?t('Curve where two bodies meet'):t('Lay a line onto a body');
 panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-label',name);err.setAttribute('role','status');head.append(el('strong','',name),iconButton('Close',t('Close'),()=>hide(),'align-panel-close'));panel.append(head,body,err);parent.append(panel);
 panel.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape')hide();});
 let ticket=0,revision=0,busy=false,running:AbortController|undefined;const wrong=(error:unknown)=>{err.textContent=error instanceof Error?error.message:String(error);};
 /** A new one on `on`, or the curve `id` to change. */
 function open(on?:string,id?:string,with_?:string){
  const doc=session.state.document,was=id?doc.sketches?.[id]?.profile:undefined,laid=was?.kind==='space'?was.on:undefined,met=was?.kind==='space'?was.meets?.bodies.map(b=>b.body):undefined,sketches=meet?[]:layableSketches(doc),bodies=bodiesToFollow(doc,id).filter(key=>!doc.nodes[key].reference);
  body.replaceChildren();err.textContent='';busy=false;revision=session.state.revision;panel.hidden=false;
  if(meet&&bodies.length<2){err.textContent=t('It takes two bodies that cut through each other.');return;}
  if(!meet&&!sketches.length){err.textContent=t('Draw the line as a sketch first, on a plane over the body.');return;}if(!bodies.length){err.textContent=t('There is no body to lay it onto.');return;}
  const labelled=(text:string,control:HTMLElement)=>{const label=el('label');label.append(el('span','',text),control);return label;},line=el('select'),target=el('select');
  for(const s of sketches)line.append(new Option(s.name,s.id));if(meet)for(const key of bodies)line.append(new Option(doc.nodes[key].name,key));for(const key of bodies)target.append(new Option(doc.nodes[key].name,key));
  if(meet){line.value=[met?.[0],on].find(k=>k&&bodies.includes(k))??bodies[0];target.value=[met?.[1],with_].find(k=>k&&bodies.includes(k)&&k!==line.value)??bodies.find(k=>k!==line.value)!;}else{line.value=laid&&sketches.some(s=>s.id===laid.sketch)?laid.sketch:(sketches.find(s=>s.profile.kind==='path')??sketches[sketches.length-1]).id;target.value=laid&&bodies.includes(laid.body)?laid.body:on&&bodies.includes(on)?on:bodies[0];}
  let flip=!!laid?.flip;const side=iconButton('Other side',t('From the other side'),()=>{flip=!flip;side.setAttribute('aria-pressed',String(flip));preview();});side.setAttribute('aria-pressed',String(flip));
  const given=()=>meet?{bodies:[line.value,target.value] as [string,string]}:({sketch:line.value,body:target.value,...(flip?{flip}:{})}),save=el('button','primary',id?t('Apply'):t('Create curve')),pipe=el('button','',t('Pipe along it'));save.type=pipe.type='button';
  function preview(){
   const mine=++ticket;running?.abort();const abort=running=new AbortController();err.textContent='';delete panel.dataset.preview;options.preview(undefined);save.disabled=pipe.disabled=true;
   void readLaidCurves(doc,options.exact(),given(),abort.signal).then(({profiles,cut})=>{
    if(mine!==ticket||panel.hidden)return;const lines=profiles.map(profile=>pathPoints(sketchCurve(doc,{...(meet?{version:1 as const,id:'meet',name:'',plane:'XY' as const}:doc.sketches![line.value]),profile}).path) as Vec3[]);
    options.preview({positions:[],indices:[],lines,accents:[{colour:'#ffffff',width:7,lines},{colour:'#1668e3',width:4,lines}]});panel.dataset.preview='shown';panel.dataset.parts=String(lines.length);save.disabled=pipe.disabled=false;if(cut)err.textContent=t('The part beside the body was left out.');
   }).catch(error=>{if(mine===ticket&&!panel.hidden)wrong(error);});
  }
  const create=async(then:boolean)=>{
   if(busy)return;busy=true;save.disabled=pipe.disabled=true;
   try{const done=await layCurveWithKernel(session,options.exact(),given(),id?{id}:{});options.say(done.output);busy=false;hide();if(then)options.pipe(done.ids);}catch(error){busy=false;save.disabled=pipe.disabled=false;wrong(error);}
  };
  line.onchange=target.onchange=preview;save.onclick=()=>void create(false);pipe.onclick=()=>void create(true);
  body.append(labelled(meet?t('First body'):t('Line'),line),labelled(meet?t('Second body'):t('Body'),target),...(meet?[]:[side]),save,pipe);preview();
 }
 function hide(){if(panel.hidden)return;ticket++;running?.abort();panel.hidden=true;options.preview(undefined);}
 const unsubscribe=session.subscribe(state=>{if(!panel.hidden&&!busy&&state.revision!==revision)hide();});
 return {get active(){return !panel.hidden;},open,close:hide,dispose(){hide();unsubscribe();panel.remove();}};
}
