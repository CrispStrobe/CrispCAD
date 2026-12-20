// SPDX-License-Identifier: BSD-3-Clause
// Agents ask by pointing (P21). A pick question ("which edge?") is a card over the view: the user taps bodies,
// edges or faces with the editor's own selection (a second tap on a body goes to its edges and faces), the card
// says what is chosen and sends it when the count fits. A choice between variants sits beside the model like an
// agent's change (agent-review-panel.ts): a picture of each, what it changes, Choose. Both can be declined with
// a reason. The agent's question and labels are shown as text only.
import {AGENT_REASON_MAX,pickFits,reviewAgentChange,t} from '@brickwright/cad-core';
import type {AgentAskAnswer,AgentPickKind,AgentPicked,AgentPickedPoint,AgentPickedSketch,AgentQuestion,CadSession} from '@brickwright/cad-core';
import type {GeometryResult} from '@brickwright/cad-geometry';
import {boxOf,draw} from './agent-review-panel.js';

export interface AgentAskHost {
 readonly main:HTMLElement;
 /** The view: the pick card sits over it. */
 readonly view:HTMLElement;
 readonly canvas:HTMLElement;
 readonly session:CadSession;
 /** The selection now, as stable names. */
 picked():AgentPicked;
 /** Picks 3D points on a body surface or the workplane; returns a cancel callback. */
 pickPoint?(onPoint:(hit:{point:readonly [number,number,number];objectId?:string})=>void,requireBody?:boolean):()=>void;
 current():Promise<GeometryResult>;
 evaluate(document:import('@brickwright/cad-core').CadDocument):Promise<GeometryResult>;
}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
const button=(text:string,click:()=>void,className='')=>{const b=el('button',className,text);b.type='button';b.onclick=click;return b;};
function reasonField(){
 const label=el('label','tool-setting agent-review-reason',t('Note for the agent (optional)')),input=el('input');
 input.type='text';input.maxLength=AGENT_REASON_MAX;input.autocomplete='off';label.append(input);return {label,input};
}
const what=(pick:AgentPickKind,n:number)=>pick==='bodies'?(n===1?t('body'):t('bodies')):pick==='edges'?(n===1?t('edge'):t('edges')):pick==='faces'?(n===1?t('face'):t('faces')):pick==='points'?(n===1?t('point'):t('points')):(n===1?t('sketch'):t('sketches'));
const round3=(n:number)=>Math.round(n*1000)/1000;
const planeLabel=(plane:import('@brickwright/cad-core').SketchPlacement)=>typeof plane==='string'?plane:'face' in plane?plane.face:plane.datum;

export function mountAgentAskPanel(host:AgentAskHost){
 let close:(()=>void)|undefined;
 function ask(question:Exclude<AgentQuestion,{kind:'selection'}>,signal:AbortSignal):Promise<AgentAskAnswer>{
  close?.();
  return new Promise<AgentAskAnswer>((resolve,reject)=>{
   const reason=reasonField();
   let ended=false,timer:ReturnType<typeof setInterval>|undefined,stopPick:(()=>void)|undefined;
   const frame=question.kind==='pick'?el('section','agent-ask'):el('aside','tool-panel agent-ask-choose');
   frame.setAttribute('role','region');frame.setAttribute('aria-label',t('Question from the agent'));
   const head=el('div',question.kind==='pick'?'agent-ask-head':'tool-panel-header');head.append(el('h2','',t('The agent asks')));
   const text=el('p','agent-ask-question',question.text);
   const status=el('p','agent-ask-status');status.setAttribute('role','status');
   function end(answer?:AgentAskAnswer,error?:Error){
    if(ended)return;ended=true;close=undefined;if(timer)clearInterval(timer);stopPick?.();stopPick=undefined;signal.removeEventListener('abort',aborted);frame.remove();
    if(question.kind==='choose'&&!host.main.querySelector(':scope>.tool-panel'))delete host.main.dataset.tool;
    host.canvas.focus({preventScroll:true});
    if(answer)resolve(answer);else reject(error??new Error(t('The agent’s question was withdrawn.')));
   }
   const aborted=()=>end(undefined,signal.reason instanceof Error?signal.reason:undefined);
   signal.addEventListener('abort',aborted,{once:true});
   const note=()=>reason.input.value.trim();
   const decline=()=>end({outcome:'declined',...(note()?{reason:note()}:{})});
   frame.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();decline();}event.stopPropagation();});
   close=()=>end(undefined,new Error(t('The agent’s question was withdrawn.')));
   if(question.kind==='pick'){
    const bodyName=question.body?host.session.state.document.nodes[question.body]?.name:undefined;
    const count=question.min===question.max?t`Choose ${question.min} ${what(question.pick,question.min)}`:t`Choose ${question.min} to ${question.max} ${what(question.pick,question.max)}`;
    const how=question.pick==='bodies'?t('Tap them in the view.'):question.pick==='points'?(bodyName?t`Tap points on ${bodyName}.`:t('Tap points on the model or workplane.')):question.pick==='sketch'?t('Choose from the sketches below.'):bodyName?t`Tap ${bodyName}, then tap it again to reach its ${what(question.pick,2)}.`:t`Tap the body, then tap it again to reach its ${what(question.pick,2)}.`;
    const hint=el('p','agent-ask-hint',`${count}. ${how}`),chosen=el('p','agent-ask-chosen');chosen.setAttribute('aria-live','polite');
    const pickedPoints:AgentPickedPoint[]=[];
    const chosenSketches:AgentPickedSketch[]=[];
    const currentPick=():AgentPicked=>question.pick==='points'?{bodies:[],points:[...pickedPoints]}:question.pick==='sketch'?{bodies:[],sketches:[...chosenSketches]}:host.picked();
    const send=button(t('Send'),()=>{const picked=currentPick();if(pickFits(question,picked))return;end({outcome:'answered',picked,...(note()?{reason:note()}:{})});},'primary'),no=button(t('I won’t answer'),decline);
    const row=el('div','agent-ask-actions');row.append(no);
    const extra:HTMLElement[]=[];
    let clearBtn:HTMLButtonElement|undefined;
    if(question.pick==='points'){
     clearBtn=button(t('Clear'),()=>{pickedPoints.length=0;refresh();});
     row.append(clearBtn);
     stopPick=host.pickPoint?.(hit=>{
      if(ended)return;
      const pt:[number,number,number]=[round3(hit.point[0]),round3(hit.point[1]),round3(hit.point[2])];
      const node=hit.objectId?host.session.state.document.nodes[hit.objectId]:undefined;
      const entry:AgentPickedPoint={point:pt,...(node?{body:{id:node.id,name:node.name}}:{})};
      if(pickedPoints.length>=question.max)pickedPoints.shift();
      pickedPoints.push(entry);refresh();
     },Boolean(question.body));
    }else if(question.pick==='sketch'){
     const list=el('div','agent-ask-sketches');
     const sketches=Object.values(host.session.state.document.sketches??{});
     if(!sketches.length){list.append(el('p','agent-ask-hint',t('No sketches in the model yet.')));}
     else{
      for(const sk of sketches){
       const item:AgentPickedSketch={id:sk.id,name:sk.name,plane:planeLabel(sk.plane)};
       const btn=button(`${sk.name} (${item.plane})`,()=>{
        const idx=chosenSketches.findIndex(s=>s.id===sk.id);
        if(idx>=0)chosenSketches.splice(idx,1);
        else{if(chosenSketches.length>=question.max)chosenSketches.shift();chosenSketches.push(item);}
        for(const b of list.querySelectorAll<HTMLButtonElement>('button'))b.setAttribute('aria-pressed',String(chosenSketches.some(s=>s.id===b.dataset.sketchId)));
        refresh();
       });
       btn.dataset.sketchId=sk.id;btn.setAttribute('aria-pressed','false');
       list.append(btn);
      }
     }
     extra.push(list);
    }
    row.append(send);
    frame.append(head,text,hint,...extra,chosen,reason.label,row,status);host.view.append(frame);
    if(question.body&&question.pick!=='bodies'&&question.pick!=='sketch'&&question.pick!=='points')host.session.select([question.body]);
    const refresh=()=>{
     const picked=currentPick();
     const n=question.pick==='bodies'?picked.bodies.length:question.pick==='edges'?picked.edges?.length??0:question.pick==='faces'?picked.faces?.length??0:question.pick==='points'?picked.points?.length??0:picked.sketches?.length??0;
     if(question.pick==='points'){
      chosen.textContent=n?t`Chosen: ${picked.points!.map(p=>`(${p.point.join(', ')})`).join('; ')}`:t('Nothing chosen yet.');
      if(clearBtn)clearBtn.disabled=!n;
     }else if(question.pick==='sketch'){
      chosen.textContent=n?t`Chosen: ${picked.sketches!.map(s=>s.name).join(', ')}`:t('Nothing chosen yet.');
     }else{
      const names=question.pick==='bodies'?picked.bodies.map(b=>b.name).join(', '):picked.body?.name??'';
      chosen.textContent=n?(question.pick==='bodies'?t`Chosen: ${names}`:t`Chosen: ${n} ${what(question.pick,n)} of ${names}`):t('Nothing chosen yet.');
     }
     const problem=pickFits(question,picked);send.disabled=!!problem;send.title=problem??'';
    };
    refresh();timer=setInterval(()=>{if(!ended)refresh();},300);
    frame.tabIndex=-1;frame.focus({preventScroll:true});
    return;
   }
   // Variants: a picture of each, what it changes, Choose.
   const list=el('div','agent-ask-variants');
   const pictures:HTMLCanvasElement[]=[],lists:HTMLUListElement[]=[];
   question.variants.forEach((v,i)=>{
    const card=el('figure','agent-ask-variant'),canvas=el('canvas');canvas.width=440;canvas.height=250;canvas.setAttribute('role','img');canvas.setAttribute('aria-label',v.label);pictures.push(canvas);
    const lines=el('ul','agent-review-lines');lines.setAttribute('aria-label',t`What ${v.label} changes`);
    for(const line of reviewAgentChange(host.session.state.document,v.document,v.label).lines)lines.append(el('li','',line));lists.push(lines);
    const choose=button(t`Choose ${i+1}: ${v.label}`,()=>end({outcome:'answered',chosen:{index:i+1,label:v.label},...(note()?{reason:note()}:{})}),'primary');
    card.append(canvas,el('figcaption','',`${i+1}. ${v.label}`),lines,choose);list.append(card);
   });
   const footer=el('div','tool-panel-footer');footer.append(button(t('None of these'),decline));
   frame.append(head,text,list,status,reason.label,footer);host.main.append(frame);host.main.dataset.tool='true';
   status.textContent=t('Building the variants…');
   void Promise.all([host.current(),...question.variants.map(v=>host.evaluate(v.document))]).then(([now,...built])=>{
    if(ended)return;const fit=boxOf([now,...built])??{min:[-1,-1,-1],max:[1,1,1]};
    built.forEach((result,i)=>{const review=reviewAgentChange(host.session.state.document,question.variants[i].document,question.variants[i].label,{before:now.bodies,after:result.bodies});draw(pictures[i],result,review.marked.after,fit,'#ff7a00');lists[i].replaceChildren(...review.lines.map(line=>el('li','',line)));});
    status.textContent='';
   }).catch(error=>{if(!ended)status.textContent=error instanceof Error?error.message:String(error);});
   frame.tabIndex=-1;frame.focus({preventScroll:true});
  });
 }
 return {ask,get open(){return !!close;},dispose(){close?.();}};
}
