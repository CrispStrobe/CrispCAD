// SPDX-License-Identifier: BSD-3-Clause
// Connect to an agent: the editor's side of a live session (apps/mcp/live.mjs). The editor owns the
// model. Its changes go to the agent; the agent's edits arrive as single Undo steps, and only when
// the model is still the one the agent read and no edit is half done here.
import {t} from '@brickwright/cad-core';
import type {CadDocument,CadSession} from '@brickwright/cad-core';
import type {GeometryResult} from '@brickwright/cad-geometry';
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
export interface LivePanelHost {
 evaluate(document:CadDocument):Promise<GeometryResult>;
 /** Something the user is in the middle of (a dialog, a drag): the agent has to wait. */
 busy():boolean;
 say(text:string):void;
}
/** Only a loopback address with a code: an agent's link never points this editor at another machine. */
export function parseLiveAddress(text:string):{base:string;token:string}{
 let url:URL;try{url=new URL(text.trim());}catch{throw new Error(t('Paste the whole address the agent gave you, such as http://127.0.0.1:49152/#…'));}
 if(url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname)||!/^#[0-9a-f]{48}$/.test(url.hash))throw new Error(t('This is not a CrispCAD connection address. It starts with http://127.0.0.1: and ends with a code.'));
 return {base:`http://${url.host}`,token:url.hash.slice(1)};
}
export function mountLivePanel(shell:HTMLElement,session:CadSession,host:LivePanelHost){
 const dialog=el('dialog','export-dialog manufacturing-dialog inspection-dialog live-dialog'),title=el('h2','',t('Connect to an agent'));dialog.setAttribute('aria-label',title.textContent!);
 const intro=el('p','',t('Lets an agent on this computer (over MCP) read this model and edit it while you watch. Each of its edits is one Undo step. Ask the agent for its connection address.'));
 const label=el('label','',t('Connection address')),input=el('input');input.type='text';input.placeholder='http://127.0.0.1:…/#…';input.autocomplete='off';input.spellcheck=false;label.append(input);
 const status=el('p');status.setAttribute('role','status');const footer=el('footer');
 const button=(text:string,action:()=>void,className='')=>{const b=el('button',className,text);b.type='button';b.onclick=action;return b;};
 const connectButton=button(t('Connect'),()=>void connect(),'primary'),stopButton=button(t('Disconnect'),()=>stop(t('Disconnected. The model stays as it is.')));
 footer.append(button(t('Close'),()=>dialog.close()),stopButton,connectButton);dialog.append(title,intro,label,status,footer);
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
   const address=parseLiveAddress(input.value),document=session.state.document,reply=await call(address,'/connect',{document,version:1}).catch(error=>{throw error instanceof TypeError?new Error(t('Could not reach the agent. Check that it is still running, and that this browser may open local connections.')):error;});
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
    const {proposal}=await call(current,'/next',undefined,current.abort.signal) as {proposal?:{id:number;label:string;base:number;document:CadDocument}};
    if(link!==current)return;if(!proposal)continue;
    const applied=await apply(current,proposal);
    if(link===current)await call(current,'/answer',{id:proposal.id,applied,version:current.version});
   }catch(error){if(link===current)stop(t`The connection ended: ${error instanceof Error?error.message:String(error)}`);return;}
  }
 }
 async function apply(current:Link,proposal:{label:string;base:number;document:CadDocument}):Promise<boolean>{
  const fresh=()=>link===current&&proposal.base===current.version&&session.state.revision===current.revision&&!host.busy();
  if(!fresh())return false;
  try{
   // The editor checks the geometry itself before the edit enters its history.
   await host.evaluate(proposal.document);if(!fresh())return false;
   current.applying=true;
   try{session.replaceDocument(proposal.document,proposal.label);}finally{current.applying=false;}
   current.revision=session.state.revision;current.version++;host.say(t`The agent made a change: ${t(proposal.label)}. Undo takes it back.`);return true;
  }catch(error){host.say(t`An edit by the agent was refused: ${error instanceof Error?error.message:String(error)}`);return false;}
 }
 function open(){status.textContent=link?t('Connected. The agent can read and edit this model.'):'';refresh();if(!dialog.open)dialog.showModal();if(!link)input.focus();}
 refresh();
 return {open,get connected(){return !!link;},disconnect:()=>stop(t('Disconnected. The model stays as it is.')),dispose(){if(link)stop('');dialog.remove();badge.remove();}};
}
