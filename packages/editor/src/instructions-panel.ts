// SPDX-License-Identifier: BSD-3-Clause
// The Building instructions dialog (P35): the model's steps with what each adds, reordered, joined, filled and
// removed by hand (the same edits as the steps command, one Undo step each), a picture of the chosen step,
// and the booklet as a PDF, drawn in a worker of its own. Touch first: 44 px buttons and selects.
import {buildPartRows,formatSteps,getLocale,mergeSteps,moveStep,newId,planBooklet,putBodies,removeStep,stepsFromModel,t} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import type {BuildInstructions,CadDocument,CadSession} from '@brickwright/cad-core';
import {DEFAULT_VIEW,rasterize} from '@brickwright/cad-geometry';
import type {BookletWorkerOptions,BookletWorkerResult} from './geometry-client.js';

export interface InstructionsPanelHost {
 /** The booklet PDF, drawn in a worker; progress per page. */
 booklet(doc:CadDocument,options:BookletWorkerOptions,progress:(done:number,total:number)=>void,signal:AbortSignal):Promise<BookletWorkerResult>;
 /** The model's bodies as built now (world millimetres), for the step picture. */
 meshes():Promise<readonly {id:string;positions:ArrayLike<number>;indices:ArrayLike<number>;color:string}[]>;
 /** Hands a file to the host (download or share sheet). */
 save(file:{name:string;bytes:Uint8Array;mime:string}):Promise<void>;
 /** Runs an action; asks for non-commercial use when the sources need it. Undefined: declined. */
 withConfirmation<T>(action:(confirmed:{nonCommercial?:boolean})=>Promise<T>):Promise<T|undefined>;
 /** Shows bodies in the model (selects them, closes the dialog). */
 show(ids:readonly string[]):void;
}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
const button=(label:string,click:()=>void,className='')=>{const b=el('button',className,label);b.type='button';b.onclick=click;return b;};
const select=(label:string,options:readonly [string,string][],value:string)=>{const wrap=el('label','',label),s=el('select');for(const [v,text] of options){const o=el('option','',text);o.value=v;s.append(o);}s.value=value;wrap.append(s);return {wrap,select:s};};

export function mountInstructionsPanel(shell:HTMLElement,session:CadSession,host:InstructionsPanelHost){
 const dialog=el('dialog','export-dialog assembly-dialog instructions-dialog');dialog.setAttribute('aria-label',t('Building instructions'));
 const heading=el('h2','',t('Building instructions'));
 const summary=el('p','assembly-hint');summary.dataset.testid='instructions-summary';
 const status=el('p','assembly-status');status.setAttribute('role','status');
 const list=el('ol','instructions-steps');list.setAttribute('aria-label',t('Building steps'));
 const picture=el('canvas','instructions-picture');picture.width=480;picture.height=300;picture.hidden=true;picture.setAttribute('role','img');
 // Making steps from the model's order.
 const per=select(t('One step per'),[['body',t('body')],['group',t('assembly group')],['all',t('all at once')]],'body');
 const make=button(t('Make steps from the model'),()=>edit(doc=>stepsFromModel(doc,per.select.value as 'body'|'group'|'all',newId),()=>t('Steps made from the model’s order. Order them by hand.')));
 const makeRow=el('div','assembly-form');makeRow.append(per.wrap,make);
 // Putting the selected bodies into a step.
 const chosen=el('p','assembly-hint'),target=select(t('Step'),[],'1'),put=button(t('Put the selected bodies into this step'),()=>{const n=Number(target.select.value),ids=selection();edit(doc=>putBodies(doc,ids,n,{newId}),()=>t`${ids.length} bodies are in step ${n} now.`);});
 const fresh=button(t('New step from the selected bodies'),()=>{const ids=selection(),n=(session.state.document.instructions?.steps.length??0)+1;edit(doc=>putBodies(doc,ids,n,{newStep:true,newId}),()=>t`New step ${n} with ${ids.length} bodies.`);});
 const putRow=el('div','assembly-form');putRow.append(chosen,target.wrap,put,fresh);
 // The booklet.
 const language=select(t('Language'),[['en','English'],['de','Deutsch']],getLocale());
 const paper=select(t('Paper'),[['a4','A4'],['a5','A5'],['letter','Letter']],'a4');
 const perPage=select(t('Steps per page'),[['1','1'],['auto',t('Auto (2 small)')],['2','2']],'1');
 const white=el('input');white.type='checkbox';const whiteLabel=el('label','manufacturing-toggle');whiteLabel.append(white,t('White pages (less ink)'));
 let running:AbortController|undefined;
 const exportPdf=button(t('Export PDF'),()=>void exportBooklet(),'primary'),cancel=button(t('Cancel'),()=>running?.abort());cancel.hidden=true;
 const exportRow=el('div','assembly-form');exportRow.append(language.wrap,paper.wrap,perPage.wrap,whiteLabel,exportPdf,cancel);
 const head=el('header','dialog-head');head.append(heading,iconButton('Close',t('Close'),()=>dialog.close(),'dialog-close'));
 dialog.append(head,summary,list,picture,putRow,makeRow,el('h3','',t('Booklet')),exportRow,status);
 dialog.addEventListener('keydown',event=>event.stopPropagation());
 shell.append(dialog);
 let shown:string|undefined;
 const report=(message:string,error=false)=>{status.textContent=message;status.dataset.error=String(error);};
 const selection=()=>session.state.selection.filter(id=>session.state.document.roots.includes(id));
 function edit(make:(doc:CadDocument)=>BuildInstructions|undefined,say:()=>string){
  try{session.setInstructions(make(session.state.document));report(say());}catch(error){report(error instanceof Error?error.message:String(error),true);}
  render();
 }
 function render(){
  const doc=session.state.document,b=doc.instructions,steps=b?.steps??[],booklet=planBooklet(doc);
  const parts=booklet.parts.reduce((n,r)=>n+r.quantity,0);
  summary.textContent=steps.length?t`${steps.length} steps · ${parts} parts in ${booklet.parts.length} kinds`+(booklet.unplaced.length?' · '+t`${booklet.unplaced.length} bodies are in no step and are not in the booklet.`:''):t('No building steps yet.');summary.title=steps.length?'':t('No building steps yet. steps new makes one step per body in the model’s order, to be ordered by hand.');
  const subs=new Map((b?.subassemblies??[]).map(s=>[s.id,s]));
  list.replaceChildren(...steps.map((step,i)=>{
   const item=el('li','assembly-row'),rows=buildPartRows(doc,step.bodies),sub=step.sub?subs.get(step.sub):undefined;
   item.dataset.step=String(i+1);
   const what=[...rows.map(r=>`${r.quantity} × ${r.name}`),...(step.add??[]).map(a=>t`the sub-assembly “${subs.get(a)?.name??a}”${(subs.get(a)?.count??1)>1?` × ${subs.get(a)!.count}`:''}`)].join(', ')||t('nothing');
   const name=button(`${i+1}`,()=>void preview(step.id),'assembly-name instructions-number');name.setAttribute('aria-label',t`Show the picture of step ${i+1}`);name.setAttribute('aria-pressed',String(shown===step.id));
   const text=el('span','',`${sub?`[${sub.name}${(sub.count??1)>1?` × ${sub.count}`:''}] `:''}${what}`);
   const up=button('↑',()=>edit(d=>moveStep(d.instructions!,i+1,i),()=>t`Step ${i+1} is step ${i} now.`)),down=button('↓',()=>edit(d=>moveStep(d.instructions!,i+1,i+2),()=>t`Step ${i+1} is step ${i+2} now.`));
   up.setAttribute('aria-label',t`Move step ${i+1} up`);down.setAttribute('aria-label',t`Move step ${i+1} down`);up.disabled=i===0;down.disabled=i===steps.length-1;
   const join=button(t('Join with next'),()=>edit(d=>mergeSteps(d,i+1),()=>t`Joined steps ${i+1} and ${i+2}.`));join.disabled=i===steps.length-1;
   const remove=iconButton('Delete',t`Remove step ${i+1}`,()=>edit(d=>removeStep(d,i+1),()=>t`Removed step ${i+1}; its bodies are in no step now.`));
   const show=button(t('Show in the model'),()=>{host.show(step.bodies);dialog.close();});
   item.append(name,text,up,down,join,remove,show);return item;
  }));
  const ids=selection();
  chosen.textContent=ids.length?t`${ids.length} bodies selected in the model`:t('No bodies selected.');chosen.title=ids.length?'':t('Select bodies in the model first, then open this again to put them into a step.');
  target.select.replaceChildren(...steps.map((_,i)=>{const o=el('option','',String(i+1));o.value=String(i+1);return o;}));
  put.disabled=!ids.length||!steps.length;fresh.disabled=!ids.length;target.select.disabled=!steps.length;
  exportPdf.disabled=!steps.length||!!running;
  if(shown&&!steps.some(s=>s.id===shown)){shown=undefined;picture.hidden=true;}
 }
 async function preview(stepId:string){
  shown=stepId;render();
  const step=planBooklet(session.state.document).steps.find(s=>s.id===stepId);
  if(!step){picture.hidden=true;report(t('This step adds nothing that is drawn.'));return;}
  try{
   const meshes=await host.meshes(),byId=new Map(meshes.map(m=>[m.id,m])),freshIds=new Set(step.fresh);
   const drawn=step.drawn.flatMap(id=>{const m=byId.get(id);return m?[{id,positions:m.positions,indices:m.indices,color:m.color,style:freshIds.has(id)?'new' as const:'old' as const}]:[];});
   const rgb=rasterize(drawn,step.view??DEFAULT_VIEW,{width:picture.width,height:picture.height,background:'#e4eff8',highlight:'#ff7a00'});
   const image=new ImageData(picture.width,picture.height);
   for(let i=0,j=0;i<rgb.length;i+=3,j+=4){image.data[j]=rgb[i];image.data[j+1]=rgb[i+1];image.data[j+2]=rgb[i+2];image.data[j+3]=255;}
   picture.getContext('2d')?.putImageData(image,0,0);picture.hidden=false;
   picture.setAttribute('aria-label',t`Step ${step.number}: ${step.fresh.length} new parts, highlighted`);
   report(t`Step ${step.number}: ${step.fresh.length} new parts, highlighted`);
  }catch(error){report(error instanceof Error?error.message:String(error),true);}
 }
 async function exportBooklet(){
  const doc=session.state.document,controller=new AbortController();running=controller;cancel.hidden=false;render();
  const spp=perPage.select.value==='auto'?'auto' as const:Number(perPage.select.value) as 1|2;
  const options:BookletWorkerOptions={locale:language.select.value as 'en'|'de',paper:paper.select.value as 'a4'|'a5'|'letter',stepsPerPage:spp,...(white.checked?{background:'white' as const}:{})};
  report(t('Drawing the booklet…'));
  try{
   const done=await host.withConfirmation(confirmed=>host.booklet(doc,{...options,...confirmed},(page,total)=>report(t`Drawing page ${page} of ${total}…`),controller.signal));
   if(!done){report(t('Not exported: the licence allows non-commercial use only.'));return;}
   const name=`${doc.title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g,' ').trim().slice(0,80)||'instructions'}.pdf`;
   await host.save({name,bytes:done.pdf,mime:'application/pdf'});
   report(t`Booklet saved: ${done.pages} pages.`);
  }catch(error){report(error instanceof Error?error.message:String(error),true);}
  finally{running=undefined;cancel.hidden=true;render();}
 }
 const unsubscribe=session.subscribe(()=>{if(dialog.open)render();});
 return {
  open(){report('');render();if(!dialog.open)dialog.showModal();},
  /** The steps in words (for the status line after an import). */
  describe:()=>formatSteps(session.state.document),
  dispose(){running?.abort();unsubscribe();dialog.remove();},
 };
}
