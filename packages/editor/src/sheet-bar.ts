// SPDX-License-Identifier: BSD-3-Clause
// The bar over selected sheets (document version 62): what a sheet is, and what can be done with it. A sheet is open: it is
// shown, never printed or exported as a solid. Thicken gives it a thickness, Join sews sheets together (a solid once closed
// all round), Close caps its flat openings, and Cut with it splits a body selected with it.
import {t} from '@brickwright/cad-core';
import type {CadSession} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import {sheetChoice} from './surface-tools.js';
import type {SheetToolKind} from './surface-tools.js';

export interface SheetBarOptions {
 readonly session:CadSession;
 /** Whether the bar may show now (no tool runs, the Select tool is on). */
 available():boolean;
 /** What the sheets are, for the status line. */
 say(text:string):void;
 start(kind:SheetToolKind,choice:{sheets:string[];body?:string}):void;
 editDistance?(id:string):void;
}
export function mountSheetBar(parent:HTMLElement,options:SheetBarOptions){
 const {session}=options;
 const bar=document.createElement('div');bar.className='view-bar sheet-bar';bar.hidden=true;bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',t('Sheets'));
 const text=document.createElement('p');text.setAttribute('aria-live','polite');
 bar.append(text);parent.append(bar);
 const entries:readonly {kind:SheetToolKind|'distance';label:string;hint:string;icon:string}[]=[
  {kind:'distance',label:t('Change distance'),hint:t('Pull the arrow or enter a new distance for this surface'),icon:'Surface'},
  {kind:'thicken',label:t('Thicken'),hint:t('Give the sheet a thickness: a solid that can be printed'),icon:'Thicken'},
  {kind:'extend',label:t('Extend sheet'),hint:t('Extend the sheet along its boundary tangents'),icon:'Surface'},
  {kind:'join',label:t('Join'),hint:t('Sew sheets along their common edges; closed all round, they are a solid'),icon:'Join'},
  {kind:'fillet',label:t('Fillet sheets'),hint:t('Round the corner between two sheets (sheet fillet)'),icon:'Round edges'},
  {kind:'close',label:t('Close'),hint:t('Cap the flat openings of the sheet and sew them on'),icon:'Join'},
  {kind:'cut',label:t('Cut with it'),hint:t('Cut a body with the sheet (split)'),icon:'Cut with sheet'},
  {kind:'trim',label:t('Trim sheet'),hint:t('Trim the sheet where it meets a solid'),icon:'Cut with sheet'},
 ];
 let shown:ReturnType<typeof sheetChoice>;
 const buttons=entries.map(entry=>{
  const button=iconButton(entry.icon,entry.label,()=>{if(!shown)return;const chosen=shown;bar.hidden=true;if(entry.kind==='distance'){options.editDistance?.(chosen.sheets[0]);return;}options.start(entry.kind,{sheets:chosen.sheets,...(chosen.bodies[0]?{body:chosen.bodies[0]}:{})});});
  button.dataset.kind=entry.kind;button.title=`${entry.label}: ${entry.hint}`;
  bar.append(button);return {entry,button};
 });
 bar.addEventListener('keydown',event=>{
  const step=event.key==='ArrowRight'||event.key==='ArrowDown'?1:event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:0;if(!step)return;
  const all=[...bar.querySelectorAll<HTMLButtonElement>('button')].filter(button=>!button.hidden),at=all.indexOf(event.target as HTMLButtonElement);
  if(at>=0){event.preventDefault();event.stopPropagation();all[(at+step+all.length)%all.length].focus();}
 });
 function update(){
  // A tool that runs has the view to itself (its panel marks the main grid before the session counts it as running).
  const doc=session.state.document;shown=options.available()&&!parent.closest('.main,[data-tool]')?.matches('[data-tool]')?sheetChoice(doc,session.state.selection):undefined;
  bar.hidden=!shown;if(!shown)return;
  const {sheets,bodies,open}=shown,one=sheets.length===1&&!bodies.length,first=doc.nodes[sheets[0]];
  const along=one&&first?.kind==='surface'&&first.from==='along';
  text.textContent=bodies.length?t('Cut the body with the sheet, or trim the sheet by it.')
   :sheets.length===2?t`2 sheets: join or fillet them.`
   :sheets.length>2?t`${sheets.length} sheets: join them into one body.`
   :t`Open sheet, ${open} open edges: never printed or exported as a solid.`;
  for(const {entry,button} of buttons)button.hidden=entry.kind==='distance'?!along:entry.kind==='thicken'||entry.kind==='extend'?!one:entry.kind==='join'?!(sheets.length>1&&!bodies.length):entry.kind==='fillet'?!(sheets.length===2&&!bodies.length):entry.kind==='close'?!one:!(sheets.length===1&&bodies.length===1);
  options.say(text.textContent!);
 }
 const unsubscribe=session.subscribe(()=>update());
 update();
 return {element:bar,update,dispose(){unsubscribe();bar.remove();}};
}
