// SPDX-License-Identifier: BSD-3-Clause
// Connect to an agent: the editor's side of a live session (apps/mcp/live.mjs). The editor owns the
// model. Its changes go to the agent; the agent's edits arrive as single Undo steps, and only when
// the model is still the one the agent read and no edit is half done here. Unless the user switched it
// off, an edit is first shown beside the model and waits for Apply or Discard (P16, agent-review-panel.ts);
// the agent learns how it ended, with the reason the user typed.
import {t} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import type {AgentAnswer,AgentAskAnswer,AgentQuestion,CadDocument,CadSession} from '@brickwright/cad-core';
import type {GeometryResult} from '@brickwright/cad-geometry';
import {applyAtOnce} from './agent-review-panel.js';
import type {AgentReviewDecision,AgentReviewRequest} from './agent-review-panel.js';
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
export interface LivePanelHost {
 evaluate(document:CadDocument):Promise<GeometryResult>;
 /** Something the user is in the middle of (a dialog, a drag): the agent has to wait. */
 busy():boolean;
 say(text:string):void;
 /** Shows a change and waits for the user's decision; without it, edits apply at once. */
 review?(request:AgentReviewRequest):Promise<AgentReviewDecision>;
 /** P21: the user's selection as stable names (answered at once), and questions shown beside the model. */
 selection?():AgentAskAnswer['picked'];
 ask?(question:Exclude<AgentQuestion,{kind:'selection'}>,signal:AbortSignal):Promise<AgentAskAnswer>;
}
/** How often the editor tells the agent that the user is still looking at its change. */
const REVIEWING_MS=10_000;
/** Only a loopback address with a code: an agent's link never points this editor at another machine. */
export function parseLiveAddress(text:string):{base:string;token:string}{
 let url:URL;try{url=new URL(text.trim());}catch{throw new Error(t('Paste the whole address the agent gave you, such as http://127.0.0.1:49152/#…'));}
 if(url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname)||!/^#[0-9a-f]{48}$/.test(url.hash))throw new Error(t('This is not a CrispCAD connection address. It starts with http://127.0.0.1: and ends with a code.'));
 return {base:`http://${url.host}`,token:url.hash.slice(1)};
}
export function mountLivePanel(shell:HTMLElement,session:CadSession,host:LivePanelHost){
 const dialog=el('dialog','export-dialog manufacturing-dialog inspection-dialog live-dialog'),title=el('h2','',t('Connect to an agent'));dialog.setAttribute('aria-label',title.textContent!);
 const intro=el('p');intro.hidden=true;title.title=t('Lets an agent on this computer (over MCP) read this model and edit it while you watch. Each of its edits is one Undo step. Ask the agent for its connection address.');
 const label=el('label','',t('Connection address')),input=el('input');input.type='text';input.placeholder='http://127.0.0.1:…/#…';input.autocomplete='off';input.spellcheck=false;label.append(input);
 const autoLabel=el('label','manufacturing-toggle live-auto'),auto=el('input');auto.type='checkbox';autoLabel.append(auto,document.createTextNode(t('Apply the agent’s changes at once, without showing them first')));
 auto.onchange=()=>applyAtOnce.set(auto.checked);
 // The agent is told whether its edits wait for the user (cad_live_session's `review`).
 const unlisten=applyAtOnce.listen(value=>{auto.checked=value;if(link)void call(link,'/review',{review:!value}).catch(()=>{});});
 const status=el('p');status.setAttribute('role','status');const footer=el('footer');
 const button=(text:string,action:()=>void,className='')=>{const b=el('button',className,text);b.type='button';b.onclick=action;return b;};
 const connectButton=button(t('Connect'),()=>void connect(),'primary'),stopButton=button(t('Disconnect'),()=>stop(t('Disconnected. The model stays as it is.')));
 footer.append(stopButton,connectButton);const head=el('header','dialog-head');head.append(title,iconButton('Close',t('Close'),()=>dialog.close(),'dialog-close'));dialog.append(head,intro,label,autoLabel,status,footer);
 dialog.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Enter'&&event.target===input)void connect();});
 const badge=button(t('Agent connected'),()=>open(),'panel-toggle live-badge');badge.hidden=true;shell.append(dialog);(shell.querySelector('.status')??shell).append(badge);
 type Link={base:string;token:string;session:string;version:number;revision:number;applying:boolean;sending:Promise<unknown>;abort:AbortController;unsubscribe:()=>void;projectId:string};
 let link:Link|undefined;
 const call=async(target:Pick<Link,'base'|'token'>&{session?:string},path:string,body?:unknown,signal?:AbortSignal)=>{
  const response=await fetch(target.base+path,{method:body===undefined?'GET':'POST',headers:{authorization:`Bearer ${target.token}`,...(target.session?{'x-session':target.session}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),...(signal?{signal}:{})});
  const value=await response.json() as Record<string,unknown>;if(!response.ok)throw new Error(String(value.error??response.status));return value;
 };
 const refresh=()=>{const on=!!link;badge.hidden=!on;stopButton.hidden=!on;connectButton.hidden=label.hidden=on;};
 function stop(text:string){const old=link;link=undefined;if(old){old.unsubscribe();old.abort.abort();void call(old,'/disconnect',{}).catch(()=>{});host.say(text);}status.textContent=text;refresh();}
 async function connect(){
  if(link)return;connectButton.disabled=true;status.textContent=t('Connecting…');
  try{
   const address=parseLiveAddress(input.value),document=session.state.document,reply=await call(address,'/connect',{document,version:1,review:!applyAtOnce.get()}).catch(error=>{throw error instanceof TypeError?new Error(t('Could not reach the agent. Check that it is still running, and that this browser may open local connections.')):error;});
   const next:Link={...address,session:String(reply.session),version:1,revision:session.state.revision,applying:false,sending:Promise.resolve(),abort:new AbortController(),unsubscribe:()=>{},projectId:document.id};
   next.unsubscribe=session.subscribe(state=>{
    if(link!==next||next.applying||state.revision===next.revision)return;
    if(state.document.id!==next.projectId){stop(t('Disconnected, because another project was opened.'));return;}
    next.revision=state.revision;const change={document:state.document,label:state.label,version:++next.version};
    next.sending=next.sending.then(()=>link===next?call(next,'/change',change):undefined).catch(error=>{if(link===next)stop(t`The connection ended: ${error instanceof Error?error.message:String(error)}`);});
   });
   link=next;input.value='';refresh();status.textContent=t('Connected. The agent can read and edit this model.');host.say(status.textContent);void listen(next);
  }catch(error){status.textContent=error instanceof Error?error.message:String(error);}
  finally{connectButton.disabled=false;}
 }
 async function listen(current:Link){
  while(link===current){
   try{
    const {proposal,question}=await call(current,'/next',undefined,current.abort.signal) as {proposal?:{id:number;label:string;base:number;document:CadDocument;chosen?:true};question?:AgentQuestion&{id:number;base:number}};
    if(link!==current)return;
    if(question){const answer=await answerQuestion(current,question);if(link===current)await call(current,'/answer',{id:question.id,...answer});continue;}
    if(!proposal)continue;
    const answer=await apply(current,proposal);
    if(link===current)await call(current,'/answer',{id:proposal.id,...answer,applied:answer.outcome==='applied',version:current.version});
   }catch(error){if(link===current)stop(t`The connection ended: ${error instanceof Error?error.message:String(error)}`);return;}
  }
 }
 /** P21: the selection at once; a pick or a choice beside the model while the agent waits. */
 async function answerQuestion(current:Link,question:AgentQuestion&{id:number;base:number}):Promise<AgentAskAnswer>{
  if(question.kind==='selection')return {outcome:'answered',picked:host.selection?.()??{bodies:[]}};
  if(!host.ask)return {outcome:'declined',reason:t('This editor cannot show questions.')};
  if(question.base!==current.version||session.state.revision!==current.revision)return {outcome:'stale'};
  if(host.busy())return {outcome:'busy'};
  const stop=new AbortController();
  const beat=setInterval(()=>{void call(current,'/answer',{id:question.id,reviewing:true}).then(reply=>{if(reply.withdrawn)stop.abort(new Error(t('The agent stopped waiting for an answer.')));}).catch(()=>{});},REVIEWING_MS);
  void call(current,'/answer',{id:question.id,reviewing:true}).catch(()=>{});
  // A pick may select things; choosing a variant must find the model as it was asked about.
  const shown=session.state.document,unsubscribe=session.subscribe(state=>{if(question.kind==='choose'&&state.document!==shown)stop.abort(new Error(t('You changed the model, so the agent’s question was closed. The agent reads the model again.')));});
  const ended=()=>{if(link!==current)stop.abort(new Error(t('Disconnected. The model stays as it is.')));};
  current.abort.signal.addEventListener('abort',ended);
  try{return await host.ask(question,stop.signal);}
  catch(error){host.say(error instanceof Error?error.message:String(error));return {outcome:session.state.document===shown||question.kind==='pick'?'timeout':'stale'};}
  finally{clearInterval(beat);unsubscribe();current.abort.signal.removeEventListener('abort',ended);}
 }
 async function apply(current:Link,proposal:{id:number;label:string;base:number;document:CadDocument;chosen?:true}):Promise<AgentAnswer>{
  const fresh=()=>link===current&&proposal.base===current.version&&session.state.revision===current.revision;
  if(!fresh())return {outcome:'stale'};
  if(host.busy())return {outcome:'busy'};
  const take=(by:'user'|'automatic',reason?:string):AgentAnswer=>{
   current.applying=true;
   try{session.replaceDocument(proposal.document,proposal.label);}finally{current.applying=false;}
   current.revision=session.state.revision;current.version++;host.say(t`The agent made a change: ${t(proposal.label)}. Undo takes it back.`);
   return {outcome:'applied',by,...(reason?{reason}:{})};
  };
  // A variant the user has just chosen (P21) is not shown a second time.
  if(!host.review||applyAtOnce.get()||proposal.chosen){
   try{
    // The editor checks the geometry itself before the edit enters its history.
    await host.evaluate(proposal.document);if(!fresh())return {outcome:'stale'};
    return take(proposal.chosen?'user':'automatic');
   }catch(error){const reason=error instanceof Error?error.message:String(error);host.say(t`An edit by the agent was refused: ${reason}`);return {outcome:'failed',reason};}
  }
  // Shown first: the agent is told every few seconds that the user is looking; a change of the model here
  // or the agent giving up ends the review without a change.
  const stop=new AbortController();
  const beat=setInterval(()=>{void call(current,'/answer',{id:proposal.id,reviewing:true}).then(reply=>{if(reply.withdrawn)stop.abort(new Error(t('The agent stopped waiting. Nothing was changed.')));}).catch(()=>{});},REVIEWING_MS);
  void call(current,'/answer',{id:proposal.id,reviewing:true}).catch(()=>{});
  const shown=session.state.revision,unsubscribe=session.subscribe(state=>{if(state.revision!==shown)stop.abort(new Error(t('You changed the model, so the agent’s change was not applied. The agent reads the model again.')));});
  const ended=()=>{if(link!==current)stop.abort(new Error(t('Disconnected. The model stays as it is.')));};
  current.abort.signal.addEventListener('abort',ended);
  try{
   const decision=await host.review({label:t(proposal.label),before:session.state.document,after:proposal.document,signal:stop.signal});
   if(decision.outcome==='failed'){host.say(t`An edit by the agent was refused: ${decision.reason}`);return decision;}
   if(decision.outcome==='discarded'){host.say(t('The agent’s change was discarded. The agent is told.'));return decision;}
   if(!fresh())return {outcome:'stale'};
   return take('user',decision.reason);
  }catch(error){
   host.say(error instanceof Error?error.message:String(error));
   return {outcome:stop.signal.aborted&&link===current&&session.state.revision===shown?'timeout':'stale'};
  }finally{clearInterval(beat);unsubscribe();current.abort.signal.removeEventListener('abort',ended);}
 }
 function open(){auto.checked=applyAtOnce.get();status.textContent=link?t('Connected. The agent can read and edit this model.'):'';refresh();if(!dialog.open)dialog.showModal();if(!link)input.focus();}
 refresh();
 return {open,get connected(){return !!link;},disconnect:()=>stop(t('Disconnected. The model stays as it is.')),dispose(){unlisten();if(link)stop('');dialog.remove();badge.remove();}};
}
