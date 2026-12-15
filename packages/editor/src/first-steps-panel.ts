// SPDX-License-Identifier: BSD-3-Clause
// First steps (P20): a small card over the view that walks through one of three guided builds on the real tools.
// Each step says what to do, "Show me" points at the button or field (opening Properties or a menu first), and
// the step is done when the model shows it (first-steps.ts), however it was done. The card never blocks the
// view and can be closed at any time; where a guide stands is kept in this browser and offered again. Nothing
// here is fetched from the network, and nothing is saved in the model.
import {FIRST_STEPS,firstOpenStep,firstStepsGuide,t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,FirstStepsContext,FirstStepsGuide,FirstStepsGuideId,FirstStepsTarget} from '@brickwright/cad-core';

export interface FirstStepsHost {
 /** The view: the card sits over it. */
 readonly view:HTMLElement;
 readonly session:CadSession;
 /** Opens what holds a target (Properties, a toolbar menu) so that it can be pointed at. */
 reveal(within:NonNullable<FirstStepsTarget['within']>):void;
 /** File › Export… */
 exportModel():void;
}
const KEY='crispcad.firstSteps';
interface Saved {guide:FirstStepsGuideId;before:string[];step:number}
const storage={
 read():Saved|undefined{try{const v=JSON.parse(globalThis.localStorage?.getItem(KEY)??'null') as Saved|null;return v&&firstStepsGuide(v.guide)&&Array.isArray(v.before)?v:undefined;}catch{return undefined;}},
 write(value:Saved|undefined){try{if(value)globalThis.localStorage?.setItem(KEY,JSON.stringify(value));else globalThis.localStorage?.removeItem(KEY);}catch{/* private mode: this visit only */}},
};
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
const button=(text:string,click:()=>void,className='')=>{const b=el('button',className,text);b.type='button';b.onclick=click;return b;};
/** Only the ids of the bodies there were when a guide began: what is new is what counts. */
const beginOf=(ids:readonly string[])=>({nodes:Object.fromEntries(ids.map(id=>[id,{}]))}) as unknown as CadDocument;
const visible=(e:Element)=>(e as HTMLElement).getClientRects().length>0&&!(e as HTMLElement).closest('[hidden]');

export function mountFirstStepsPanel(host:FirstStepsHost){
 const {session}=host;
 const card=el('section','first-steps');card.setAttribute('aria-label',t('First steps'));card.hidden=true;
 card.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();close();}event.stopPropagation();});
 host.view.append(card);
 let guide:FirstStepsGuide|undefined,step=0,before:string[]=[],starts:CadDocument[]=[],pointed:HTMLElement|undefined,pointTimer:ReturnType<typeof setTimeout>|undefined,justDone=false;
 const context=(i:number):FirstStepsContext=>({doc:session.state.document,selection:session.state.selection,begin:beginOf(before),start:starts[i]??session.state.document});
 function unpoint(){if(pointTimer)clearTimeout(pointTimer);pointTimer=undefined;pointed?.removeAttribute('data-guide-target');pointed=undefined;}
 function find(target:FirstStepsTarget):HTMLElement|undefined{
  const root=card.getRootNode() as ParentNode,names=target.label.split('|').map(label=>t(label));
  const candidates=[...root.querySelectorAll<HTMLElement>('button,input,select,summary,textarea,[role=button]')].filter(e=>!card.contains(e));
  const named=(e:HTMLElement)=>names.includes(e.getAttribute('aria-label')??'')||names.includes((e.textContent??'').trim())||names.includes(e.title);
  return candidates.find(e=>named(e)&&visible(e));
 }
 /** Points at the step's control: a ring that pulses for a few seconds. */
 function point(){
  unpoint();const target=guide?.steps[step]?.target;if(!target)return;
  let found=find(target);
  if(!found&&target.within){host.reveal(target.within);found=find(target);}
  if(!found){status.textContent=t('That control is not on screen now. Open the menu or panel the step names.');return;}
  pointed=found;found.setAttribute('data-guide-target','');found.scrollIntoView({block:'nearest',inline:'nearest'});
  pointTimer=setTimeout(unpoint,6000);
 }
 const status=el('p','first-steps-status');status.setAttribute('role','status');
 function save(){storage.write(guide?{guide:guide.id,before,step}:undefined);}
 function render(){
  unpoint();card.replaceChildren();card.hidden=false;status.textContent='';
  const head=el('div','first-steps-head'),title=el('h2','',guide?t(guide.title):t('First steps'));
  head.append(title,button('×',()=>close(),'first-steps-close'));head.lastElementChild!.setAttribute('aria-label',t('Leave the guide'));
  card.append(head);
  if(!guide){
   card.append(el('p','first-steps-intro',t('Three short guided builds on the real tools. You can leave at any time; the guide waits where you left it.')));
   const saved=storage.read();
   if(saved){const g=firstStepsGuide(saved.guide)!;card.append(button(t`Continue: ${t(g.title)}, step ${Math.min(saved.step+1,g.steps.length)} of ${g.steps.length}`,()=>resume(saved),'primary first-steps-continue'));}
   const list=el('div','first-steps-list');list.setAttribute('role','list');
   for(const g of FIRST_STEPS){const b=button('',()=>start(g.id),'first-steps-choice');b.setAttribute('role','listitem');b.append(el('strong','',t(g.title)),el('span','',t(g.summary)),el('small','',t`About ${g.minutes} minutes`));list.append(b);}
   card.append(list);return;
  }
  if(step>=guide.steps.length){
   card.append(el('p','first-steps-done',t('Done!')),el('p','first-steps-text',t(guide.finished)));
   const next=FIRST_STEPS[FIRST_STEPS.indexOf(guide)+1],row=el('div','first-steps-actions');
   row.append(button(t('Export…'),()=>host.exportModel(),'primary'));
   if(next)row.append(button(t`Next: ${t(next.title)}`,()=>start(next.id)));
   row.append(button(t('All guides'),()=>{guide=undefined;storage.write(undefined);render();}));
   card.append(row);return;
  }
  const progress=el('p','first-steps-progress',t`Step ${step+1} of ${guide.steps.length}`);
  const dots=el('div','first-steps-dots');dots.setAttribute('aria-hidden','true');guide.steps.forEach((_,i)=>{const d=el('span');if(i<step)d.dataset.done='';if(i===step)d.dataset.current='';dots.append(d);});
  const text=el('p','first-steps-text',(justDone?t('Done.')+' ':'')+guide.steps[step].text(context(step)));text.setAttribute('aria-live','polite');
  const row=el('div','first-steps-actions');
  if(guide.steps[step].target)row.append(button(t('Show me'),()=>point(),'primary'));
  row.append(button(t('All guides'),()=>{guide=undefined;render();}));
  card.append(progress,dots,text,row,status);
 }
 /** Moves past every step that is done now. */
 function advance(){
  if(!guide)return;let moved=false;
  while(step<guide.steps.length&&guide.steps[step].done(context(step))){step++;starts[step]=session.state.document;moved=true;}
  if(moved){justDone=true;save();render();justDone=false;}
 }
 function start(id:FirstStepsGuideId){
  guide=firstStepsGuide(id)!;step=0;before=Object.keys(session.state.document.nodes);starts=[session.state.document];save();render();
 }
 function resume(saved:Saved){
  guide=firstStepsGuide(saved.guide)!;before=saved.before;starts=[];
  // Steps already done in the model count; the step started now begins with the model as it is.
  step=firstOpenStep(guide,{doc:session.state.document,selection:session.state.selection,begin:beginOf(before)});
  starts[step]=session.state.document;save();render();
 }
 const unsubscribe=session.subscribe(()=>{if(guide&&!card.hidden)advance();});
 function open(id?:FirstStepsGuideId){if(id)start(id);else{guide=undefined;render();}card.querySelector<HTMLElement>('button')?.focus({preventScroll:true});}
 function close(){unpoint();card.hidden=true;save();}
 return {open,close,get visible(){return !card.hidden;},get guide(){return guide?.id;},get step(){return step;},dispose(){unpoint();unsubscribe();card.remove();}};
}
