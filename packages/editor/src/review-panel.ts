// SPDX-License-Identifier: BSD-3-Clause
// Model Review & Health Check dialog (PLAN.md P8): GUI counterpart to CLI `review` & MCP `cad_review_model`.
import {reviewDocument,t} from '@brickwright/cad-core';
import type {CadSession} from '@brickwright/cad-core';

export interface ReviewPanelHandle {
 readonly active:boolean;
 open():void;
 close():void;
 dispose():void;
}

export function mountReviewPanel(host:HTMLElement,options:{session:CadSession;say(text:string):void}):ReviewPanelHandle{
 const {session,say}=options;
 let panel:HTMLElement|undefined;
 const close=()=>{panel?.remove();panel=undefined;};
 function render(body:HTMLElement){
  body.replaceChildren();
  const report=reviewDocument(session.state.document);
  const s=report.summary;
  const summary=document.createElement('p');
  summary.className='hint';
  summary.textContent=t`Model review (v${s.version}): ${s.bodies} solid(s), ${s.referenceBodies} reference/sheet(s), ${s.sketches} sketch(es), ${s.datumPlanes} datum plane(s), ${s.joints} joint(s), ${s.parameters} parameter(s).`;
  body.append(summary);

  if(!report.findings.length){
   const ok=document.createElement('p');
   ok.textContent=t('No issues found.');
   body.append(ok);
   return;
  }
  const list=document.createElement('div');
  list.style.cssText='display:grid;gap:6px;margin-top:8px;';
  for(const f of report.findings){
   const card=document.createElement('div');
   card.style.cssText='padding:8px;border:1px solid var(--border);border-radius:6px;display:grid;gap:4px;';
   const badge=document.createElement('strong');
   badge.textContent=f.severity==='error'?t('Error'):f.severity==='warning'?t('Warning'):t('Note');
   const msg=document.createElement('div');msg.textContent=f.message;
   const sug=document.createElement('small');sug.className='hint';sug.textContent=f.suggestion;
   card.append(badge,msg,sug);
   if(f.nodeId&&session.state.document.roots.includes(f.nodeId)){
    const selectBtn=document.createElement('button');
    selectBtn.type='button';
    selectBtn.textContent=t('Select body');
    selectBtn.onclick=()=>{session.select([f.nodeId!]);say(t`Selected ${session.state.document.nodes[f.nodeId!]?.name??f.nodeId!}.`);};
    card.append(selectBtn);
   }
   list.append(card);
  }
  body.append(list);
 }
 function open(){
  close();
  panel=document.createElement('div');
  panel.className='panel modal review-panel';
  panel.setAttribute('role','dialog');
  panel.setAttribute('aria-label',t('Model review'));
  const head=document.createElement('div');head.className='panel-head';
  const title=document.createElement('h3');title.textContent=t('Model review');
  const refresh=document.createElement('button');refresh.type='button';refresh.textContent=t('Refresh');
  const closeBtn=document.createElement('button');closeBtn.type='button';closeBtn.textContent='×';closeBtn.setAttribute('aria-label',t('Close'));closeBtn.onclick=close;
  const actions=document.createElement('div');actions.style.cssText='display:flex;gap:6px;';
  actions.append(refresh,closeBtn);
  head.append(title,actions);

  const body=document.createElement('div');body.className='panel-body';
  refresh.onclick=()=>render(body);
  render(body);
  panel.append(head,body);
  host.append(panel);
 }
 return {get active(){return !!panel;},open,close,dispose:close};
}
