// SPDX-License-Identifier: BSD-3-Clause
// An agent's change before it applies (P16), beside the model: a picture of the model now and after the change
// (what goes or changes marked in the first, what is new or changed in the second), parts, volume and size before
// and after and what changed, from the revision diff (agent-review.ts). Apply or Discard, with a reason for the
// agent. Nothing changes before Apply. A large model builds the preview only when asked. The switch "apply at
// once" is a view preference of this browser, never part of the model.
import {AGENT_REASON_MAX,previewOnRequest,reviewAgentChange,t} from '@brickwright/cad-core';
import type {AgentChangeReview,CadDocument} from '@brickwright/cad-core';
import {DEFAULT_VIEW,rasterize} from '@brickwright/cad-geometry';
import type {GeometryResult} from '@brickwright/cad-geometry';

export interface AgentReviewHost {
 readonly main:HTMLElement;
 /** The model as built now. */
 current():Promise<GeometryResult>;
 evaluate(document:CadDocument):Promise<GeometryResult>;
 /** Triangles of the model as built now (decides whether the preview waits for a request). */
 triangles():number;
 /** Where focus goes when the panel closes. */
 readonly canvas:HTMLElement;
}
export interface AgentReviewRequest {
 readonly label:string;
 readonly before:CadDocument;
 readonly after:CadDocument;
 /** Aborted when the change can no longer apply (the user changed the model, the agent stopped waiting). */
 readonly signal:AbortSignal;
}
export type AgentReviewDecision=
 |{readonly outcome:'applied';readonly built:GeometryResult;readonly reason?:string}
 |{readonly outcome:'discarded';readonly reason?:string}
 |{readonly outcome:'failed';readonly reason:string};

const AUTO_KEY='crispcad.agent.applyAtOnce';
/** The switch: apply an agent's changes at once instead of showing them first. Stored in this browser only. */
const autoListeners=new Set<(value:boolean)=>void>();
let autoFallback=false;
export const applyAtOnce={
 get():boolean{try{return globalThis.localStorage?.getItem(AUTO_KEY)==='1';}catch{return autoFallback;}},
 set(value:boolean){
  try{if(value)globalThis.localStorage?.setItem(AUTO_KEY,'1');else globalThis.localStorage?.removeItem(AUTO_KEY);}catch{autoFallback=value;/* private mode: this session only */}
  for(const listener of autoListeners)listener(value);
 },
 /** Called whenever the switch changes, here or in the Connect dialog. */
 listen(listener:(value:boolean)=>void){autoListeners.add(listener);return ()=>autoListeners.delete(listener);},
};
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
const BACKGROUND='#e4eff8';

export function draw(canvas:HTMLCanvasElement,result:GeometryResult,marked:readonly string[],fit:{min:number[];max:number[]},highlight:string){
 const mark=new Set(marked);
 const meshes=result.bodies.filter(b=>!b.hole&&b.indices.length).map(b=>({id:b.id,positions:b.positions,indices:b.indices,color:b.color,style:mark.has(b.id)?'new' as const:mark.size?'old' as const:'plain' as const}));
 const rgb=rasterize(meshes,DEFAULT_VIEW,{width:canvas.width,height:canvas.height,background:BACKGROUND,highlight,fit});
 const image=new ImageData(canvas.width,canvas.height);
 for(let i=0,j=0;i<rgb.length;i+=3,j+=4){image.data[j]=rgb[i];image.data[j+1]=rgb[i+1];image.data[j+2]=rgb[i+2];image.data[j+3]=255;}
 const context=canvas.getContext('2d');if(!context)return;
 context.putImageData(image,0,0);
 // An empty model says so instead of showing a blank picture.
 if(!meshes.length){context.fillStyle='#51606b';context.font='28px system-ui, sans-serif';context.textAlign='center';context.textBaseline='middle';context.fillText(t('No parts'),canvas.width/2,canvas.height/2);}
}
export function boxOf(results:readonly GeometryResult[]){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const r of results)for(const b of r.bodies)if(!b.hole&&b.indices.length)for(let i=0;i<3;i++){min[i]=Math.min(min[i],b.bounds.min[i]);max[i]=Math.max(max[i],b.bounds.max[i]);}
 return Number.isFinite(min[0])?{min,max}:undefined;
}

export function mountAgentReviewPanel(host:AgentReviewHost){
 let close:(()=>void)|undefined;
 function review(request:AgentReviewRequest):Promise<AgentReviewDecision>{
  close?.();
  return new Promise<AgentReviewDecision>((resolve,reject)=>{
   const panel=el('aside','tool-panel agent-review');panel.setAttribute('role','region');panel.setAttribute('aria-label',t('Change by the agent'));
   const header=el('div','tool-panel-header');header.append(el('h2','',t('Change by the agent')));
   // The label is the agent's text: shown as text, never as markup.
   const label=el('p','agent-review-label',request.label);
   const pictures=el('div','agent-review-pictures');
   const figure=(caption:string)=>{const f=el('figure'),c=el('canvas');c.width=440;c.height=250;c.setAttribute('role','img');c.setAttribute('aria-label',caption);f.append(c,el('figcaption','',caption));pictures.append(f);return c;};
   const beforePicture=figure(t('Now')),afterPicture=figure(t('After the change'));
   const lines=el('ul','agent-review-lines');lines.setAttribute('aria-label',t('What changes'));
   const build=el('button','',t('Build the preview'));build.type='button';build.hidden=true;
   const state=el('p','tool-panel-state');state.setAttribute('role','status');const stateText=el('span');state.append(stateText);
   const problem=el('div','tool-panel-problem');problem.setAttribute('role','alert');problem.hidden=true;
   const reasonLabel=el('label','tool-setting agent-review-reason',t('Reason for the agent (optional)')),reason=el('input');reason.type='text';reason.maxLength=AGENT_REASON_MAX;reason.autocomplete='off';reason.placeholder=t('For example: 5 mm thinner');reasonLabel.append(reason);
   const autoLabel=el('label','tool-setting tool-setting-check'),auto=el('input');auto.type='checkbox';auto.checked=applyAtOnce.get();autoLabel.append(auto,document.createTextNode(t('Apply the agent’s changes at once, without showing them first')));
   const footer=el('div','tool-panel-footer'),discard=el('button','',t('Discard')),apply=el('button','primary',t('Apply'));discard.type=apply.type='button';apply.disabled=true;footer.append(discard,apply);
   panel.append(header,label,pictures,lines,build,state,problem,reasonLabel,autoLabel,footer);
   host.main.append(panel);host.main.dataset.tool='true';
   let ended=false,built:GeometryResult|undefined,building=false;
   const say=(text:string)=>{stateText.textContent=text;state.hidden=!text;};
   const show=(review:AgentChangeReview)=>lines.replaceChildren(...review.lines.map(line=>el('li','',line)));
   function end(decision?:AgentReviewDecision,error?:Error){
    if(ended)return;ended=true;close=undefined;request.signal.removeEventListener('abort',aborted);panel.remove();
    if(!host.main.querySelector(':scope>.tool-panel'))delete host.main.dataset.tool;
    host.canvas.focus({preventScroll:true});
    if(decision)resolve(decision);else reject(error??new Error(t('The agent’s change was withdrawn.')));
   }
   const aborted=()=>end(undefined,request.signal.reason instanceof Error?request.signal.reason:undefined);
   request.signal.addEventListener('abort',aborted,{once:true});
   // Without the pictures, the structural change is already known.
   show(reviewAgentChange(request.before,request.after,request.label));
   async function preview(){
    if(building||built||ended)return;building=true;build.hidden=true;apply.disabled=true;say(t('Building the change…'));
    try{
     const [now,next]=await Promise.all([host.current(),host.evaluate(request.after)]);
     if(ended)return;built=next;
     const review=reviewAgentChange(request.before,request.after,request.label,{before:now.bodies,after:next.bodies});show(review);
     const fit=boxOf([now,next])??{min:[-1,-1,-1],max:[1,1,1]};
     draw(beforePicture,now,review.marked.before,fit,'#e0483f');draw(afterPicture,next,review.marked.after,fit,'#ff7a00');
     pictures.hidden=false;
     beforePicture.setAttribute('aria-label',t`Now: ${review.before?.parts??0} parts`);afterPicture.setAttribute('aria-label',t`After the change: ${review.after?.parts??0} parts`);
     say(t('Built. Look at it, then apply or discard.'));apply.disabled=false;
    }catch(error){
     if(ended)return;
     // A change that does not build is refused at once: there is nothing to look at.
     end({outcome:'failed',reason:error instanceof Error?error.message:String(error)});
    }finally{building=false;}
   }
   async function commit(){
    if(ended)return;
    if(!built){await preview();if(ended||!built)return;}
    end({outcome:'applied',built,...(reason.value.trim()?{reason:reason.value.trim()}:{})});
   }
   const decline=()=>end({outcome:'discarded',...(reason.value.trim()?{reason:reason.value.trim()}:{})});
   apply.onclick=()=>void commit();discard.onclick=decline;build.onclick=()=>void preview();
   auto.onchange=()=>applyAtOnce.set(auto.checked);
   panel.onkeydown=event=>{
    const target=event.target as HTMLElement;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();decline();}
    else if(event.key==='Enter'&&target!==reason&&!(target instanceof HTMLButtonElement)&&!(target instanceof HTMLInputElement&&target.type==='checkbox')){event.preventDefault();event.stopPropagation();void commit();}
    else if(!event.ctrlKey&&!event.metaKey)event.stopPropagation();
   };
   close=()=>end(undefined,new Error(t('The agent’s change was withdrawn.')));
   if(previewOnRequest(host.triangles())){
    pictures.hidden=true;build.hidden=false;apply.disabled=false;
    say(t('A large model: the preview is built only when you ask. Apply builds the change first.'));
   }else void preview();
   panel.tabIndex=-1;panel.focus({preventScroll:true});
  });
 }
 return {review,get open(){return !!close;},close(){close?.();},dispose(){close?.();}};
}
