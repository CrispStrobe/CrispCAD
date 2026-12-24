// SPDX-License-Identifier: BSD-3-Clause
// Colour and finish of a body or of the faces chosen on it: each tap shows at once in the view and is one Undo step.
import {FINISHES,bodyFinish,faceLooks,isFaceFinish,t} from '@brickwright/cad-core';
import type {CadSession,FacePaint,Finish} from '@brickwright/cad-core';
import {iconButton} from './icons.js';

const COLOURS=['#eea52b','#e0483f','#f4d03f','#3fae6a','#4f93ee','#f2f4f5','#9aa7b4','#22282e'] as const;
const NAMES=['Orange','Red','Yellow','Green','Blue','White','Grey','Black'] as const;
export const lookPanelStyle=`.align-panel.look-panel{left:auto;right:10px;top:118px;bottom:auto;transform:none;width:auto;max-height:calc(100% - 128px);overflow:auto;padding:6px 8px 10px;gap:10px}.look-panel .align-panel-head{gap:0}.look-panel strong{max-width:62px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}.look-panel .hint{margin:0;max-width:100px}.look-panel .hint:empty{display:none}.look-row{display:grid;grid-template-columns:repeat(2,auto);gap:7px;justify-content:center}.look-row+.look-row{border-top:1px solid #67757b80;padding-top:10px}.look-row button,.look-row label{width:36px;height:36px;min-width:36px;min-height:36px;padding:0;border-radius:50%;border:2px solid #67757b;overflow:hidden;position:relative;display:grid;place-items:center}.look-row [aria-pressed=true]{outline:2px solid #4fb3ff;outline-offset:2px}.look-row input[type=color]{position:absolute;inset:-8px;width:60px;height:60px;padding:0;border:0;opacity:0;cursor:pointer}.look-row label{background:conic-gradient(#e0483f,#f4d03f,#3fae6a,#4f93ee,#a45de0,#e0483f)}
.look-row .look-finish{--c:#8fa3b5}.look-row button.look-finish[data-finish=satin]{background:radial-gradient(circle at 35% 30%,#c9d4de,var(--c) 55%,#4b5a68)}.look-row button.look-finish[data-finish=matt]{background:radial-gradient(circle at 40% 35%,#9fb0bf,#72838f)}.look-row button.look-finish[data-finish=gloss]{background:radial-gradient(circle at 35% 28%,#fff 0 9%,var(--c) 22%,#3c4a57)}.look-row button.look-finish[data-finish=metal]{background:linear-gradient(160deg,#f4f7fa 8%,#7c8a96 32%,#e4eaef 50%,#4c5963 72%,#aab6c0)}.look-row button.look-finish[data-finish=glass]{background:radial-gradient(circle at 35% 28%,#fff 0 8%,#cfe6f733 30%,#cfe6f799)}
@media(pointer:coarse){.look-row button,.look-row label{width:44px;height:44px}}`;
export function mountLookPanel(parent:HTMLElement,options:{readonly session:CadSession;readonly say:(text:string)=>void}){
 const {session}=options,panel=document.createElement('section'),head=document.createElement('div'),title=document.createElement('strong'),colours=document.createElement('div'),finishes=document.createElement('div'),wrong=document.createElement('p');
 panel.className='align-panel look-panel';panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-label',t('Colour and finish'));head.className='align-panel-head';wrong.className='hint';wrong.setAttribute('role','status');
 for(const [row,name] of [[colours,t('Color')],[finishes,t('Finish')]] as const){row.className='look-row';row.setAttribute('role','group');row.setAttribute('aria-label',name);}
 let on:{bodies:readonly string[];faces?:readonly string[]}|undefined;
 const hide=()=>{on=undefined;panel.hidden=true;};
 function paint(look:{color?:string|null;finish?:Finish|null}){
  if(!on)return;wrong.textContent='';
  try{
   if(on.faces)session.paintFaces(on.bodies[0],on.faces,look as FacePaint);
   else session.dressBodies({...(look.color?{color:look.color}:{}),...(look.finish!==undefined?{finish:look.finish}:{}),...(look.color===null?{faces:null}:{})},on.bodies);
  }catch(error){wrong.textContent=error instanceof Error?error.message:String(error);}
  show();
 }
 const swatches=COLOURS.map((color,i)=>{const b=document.createElement('button');b.type='button';b.style.background=color;b.title=t(NAMES[i]);b.setAttribute('aria-label',t(NAMES[i]));b.onclick=()=>{if(b.getAttribute('aria-pressed')!=='true')paint({color});};colours.append(b);return {color,b};});
 const other=document.createElement('label'),picker=document.createElement('input');picker.type='color';picker.setAttribute('aria-label',t('Another colour'));other.title=t('Another colour');other.append(picker);picker.onchange=()=>paint({color:picker.value});colours.append(other);
 const looks=FINISHES.map(finish=>{const b=document.createElement('button');b.type='button';b.className='look-finish';b.dataset.finish=finish;const name=t(finish[0].toUpperCase()+finish.slice(1));b.title=name;b.setAttribute('aria-label',name);b.onclick=()=>{if(b.getAttribute('aria-pressed')!=='true')paint({finish});};finishes.append(b);return {finish,b};});
 const back=iconButton('Reset value',t('Take away colours and finish'),()=>paint({color:null,finish:null}));finishes.append(back);
 head.append(title,iconButton('Close',t('Close'),hide,'align-panel-close'));panel.append(head,colours,finishes,wrong);parent.append(panel);
 panel.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape')hide();});
 function show(){
  if(!on)return;const doc=session.state.document;if(!on.bodies.every(id=>doc.roots.includes(id))){hide();return;}
  const [id]=on.bodies,known=on.faces&&faceLooks(doc,id),each=<T,>(values:readonly T[])=>values.every(v=>v===values[0])?values[0]:undefined;
  const color=on.faces?each(on.faces.map(face=>known!.get(face)?.color??doc.nodes[id].color)):each(on.bodies.map(body=>doc.nodes[body].color)),finish=on.faces?each(on.faces.map(face=>known!.get(face)?.finish??bodyFinish(doc,id))):each(on.bodies.map(body=>bodyFinish(doc,body)));
  title.textContent=on.faces?on.faces.length===1?t('1 face'):t`${on.faces.length} faces`:on.bodies.length===1?doc.nodes[id].name:t`${on.bodies.length} bodies`;
  for(const s of swatches)s.b.setAttribute('aria-pressed',String(s.color===color?.toLowerCase()));if(color)picker.value=color;
  for(const l of looks){l.b.hidden=!!on.faces&&!isFaceFinish(l.finish);l.b.setAttribute('aria-pressed',String(l.finish===finish));}
  back.disabled=on.faces?!on.faces.some(face=>known!.has(face)):!on.bodies.some(body=>doc.nodes[body].finish||faceLooks(doc,body).size);
 }
 const unsubscribe=session.subscribe(()=>{if(on)show();});
 return {get active(){return !panel.hidden;},open(bodies:readonly string[],faces?:readonly string[]){if(!bodies.length)return;on={bodies:[...bodies],...(faces?.length?{faces:[...new Set(faces)]}:{})};wrong.textContent='';panel.hidden=false;show();},close:hide,dispose(){unsubscribe();hide();panel.remove();}};
}
