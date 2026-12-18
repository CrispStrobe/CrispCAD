// SPDX-License-Identifier: BSD-3-Clause
// The Printer panel (P28, document version 69; its own place since 2026-12-15, no longer under Properties: a printer is not
// a property of the selection). Opened from the Printer button beside Parameters, or the menu. The model is built for one
// printer profile: choose it, add one (from start values or the measured A1 values) and see each fit's value in a compact
// table; a hollow dot marks a value not measured yet. Test pieces are in the shape library (test-pieces.ts); after printing
// one, the user picks the size that fits best in the fit's row, and the profile keeps it as measured. Every script
// parameter that names the fit follows, in one Undo step.
import {PRINTER_FITS,activeProfile,storeFitValue,couponValues,fitExpression,fitSourceText,fitValue,starterProfiles,serializePrinterProfile,parsePrinterProfileJson,t} from '@brickwright/cad-core';
import type {CadSession,FitDefinition} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import {testPiecesInModel} from './test-pieces.js';

const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
const today=()=>new Date().toISOString().slice(0,10);
const size=(value:number)=>String(Number(value.toFixed(4)));

export function mountPrinterPanel(parent:HTMLElement,session:CadSession){
 const dialog=el('dialog','printer-panel');dialog.setAttribute('aria-label',t('Printer'));
 const head=el('header','printer-head'),title=el('h2','',t('Printer'));
 const close=iconButton('Close',t('Close printer'),()=>dialog.close(),'dialog-close');head.append(title,close);
 const choose=el('select');choose.setAttribute('aria-label',t('Printer profile'));
 const add=iconButton('Add',t('Add printer')),remove=iconButton('Delete',t('Remove printer profile'));
 const row=el('div','printer-choose');row.append(choose,add,remove);
 const table=el('table','printer-fits'),body=el('tbody'),form=el('div','requirements-form'),status=el('p','requirements-error');
 const columns=el('tr');for(const name of [t('Fits'),t('Value'),t('Best size')])columns.append(el('th','',name));
 const thead=el('thead');thead.append(columns);table.append(thead,body);
 const share=el('div','requirement-actions'),exportBtn=el('button','',t('Export profile…')),importBtn=el('button','',t('Import profile…')),picker=el('input');
 exportBtn.type=importBtn.type='button';exportBtn.style.minHeight=importBtn.style.minHeight='44px';
 picker.type='file';picker.accept='.json,application/json';picker.hidden=true;picker.setAttribute('aria-label',t('Import printer profile'));
 share.append(exportBtn,importBtn,picker);
 status.setAttribute('role','status');form.hidden=true;
 dialog.append(head,row,form,table,share,status);parent.append(dialog);
 const safely=(action:()=>void)=>{status.textContent='';try{action();}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 const button=(text:string,className='')=>{const b=el('button',className,text);b.type='button';return b;};

 function render(){
  if(!dialog.open)return;
  const doc=session.state.document,profiles=doc.printers?.profiles??[],active=activeProfile(doc),pieces=testPiecesInModel(doc);
  choose.replaceChildren(...[['',t('None: scripts keep their defaults')] as const,...profiles.map(p=>[p.id,`${p.name} · ${p.material} · ${p.nozzleMm} mm`] as const)].map(([v,text])=>{const o=el('option','',text);o.value=v;return o;}));
  choose.value=active?.id??'';choose.disabled=!profiles.length;remove.disabled=!active;exportBtn.disabled=!active;
  body.replaceChildren(...PRINTER_FITS.map(fit=>{
   const v=fitValue(active,fit),tr=el('tr','printer-fit');tr.dataset.fit=fit.id;tr.dataset.state=v.source==='measured'?'measured':'open';
   const name=el('th','',t(fit.name));name.scope='row';name.title=t(fit.description);
   const value=el('td','printer-value',fitExpression(v.value));value.title=fitSourceText(v);
   if(v.source!=='measured'){const mark=el('span','fit-unmeasured');mark.setAttribute('role','img');mark.setAttribute('aria-label',t('Not measured yet'));mark.title=t('Not measured yet');value.append(mark);}
   const cell=el('td');cell.append(bestSize(fit,pieces.get(fit.id)??couponValues(fit,v.value),!!active));
   tr.append(name,value,cell);return tr;
  }));
 }
 /** The sizes of the fit's test piece (the one in the model, else the one the library would insert now). */
 function bestSize(fit:FitDefinition,values:readonly number[],enabled:boolean){
  const pick=el('select','printer-best');pick.setAttribute('aria-label',t`Best size: ${t(fit.name)}`);pick.disabled=!enabled;
  pick.title=enabled?t('After printing the test piece: the size that fits best'):t('Add a printer first: the size that fits best is kept in its profile.');
  const none=el('option','','–');none.value='';pick.append(none);
  for(const v of values){const o=el('option','',size(v));o.value=String(v);pick.append(o);}
  pick.onchange=()=>safely(()=>{
   const active=activeProfile(session.state.document),v=Number(pick.value);if(!active||!pick.value)return;
   session.editPrinters('Set fit from test piece',s=>{const p=s.profiles.find(x=>x.id===active.id)!;storeFitValue(p,fit,{value:v,source:'measured',date:today()});p.date=today();});
   status.textContent=t`${active.name}: ${t(fit.name)} is ${fitExpression(v)} (measured ${today()}). Every script that names it follows.`;
  });
  return pick;
 }
 choose.onchange=()=>safely(()=>session.editPrinters('Use printer profile',s=>{if(choose.value)s.active=choose.value;else delete s.active;}));
 remove.onclick=()=>safely(()=>{const active=activeProfile(session.state.document);if(active)session.editPrinters('Remove printer profile',s=>{s.profiles=s.profiles.filter(p=>p.id!==active.id);delete s.active;});});
 exportBtn.onclick=()=>safely(()=>{
  const active=activeProfile(session.state.document);if(!active)return;
  const slug=active.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'printer';
  const blob=new Blob([serializePrinterProfile(active)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`${slug}.crispcad-printer.json`;a.click();URL.revokeObjectURL(url);
  status.textContent=t`Exported printer profile ${active.name}.`;
 });
 importBtn.onclick=()=>picker.click();
 picker.onchange=async()=>{
  const file=picker.files?.[0];picker.value='';if(!file)return;
  try{
   const profile=parsePrinterProfileJson(await file.text());
   session.addPrinterProfile(profile);
   status.textContent=t`Imported printer profile ${profile.name}.`;
  }catch(e){status.textContent=e instanceof Error?e.message:String(e);}
 };
 add.onclick=()=>{
  form.hidden=false;add.disabled=true;form.replaceChildren(el('h4','',t('New printer')));
  const field=(label:string,value:string)=>{const wrap=el('label','field'),i=el('input');i.value=value;i.setAttribute('aria-label',label);wrap.append(el('span','field-name',label),i);form.append(wrap);return i;};
  const name=field(t('Name'),''),material=field(t('Material'),'PLA'),nozzle=field(t('Nozzle (mm)'),'0.4');nozzle.inputMode='decimal';
  const startWrap=el('label','field'),start=el('select');start.setAttribute('aria-label',t('Start from'));
  for(const p of starterProfiles(today())){const o=el('option','',p.id==='generic-pla'?t('Assumed values'):t`${p.name} (measured ${p.date})`);o.value=p.id;start.append(o);}
  startWrap.append(el('span','field-name',t('Start from')),start);form.append(startWrap);
  const save=button(t('Add'),'primary'),cancel=button(t('Cancel')),actions=el('div','requirement-actions');actions.append(cancel,save);form.append(actions);
  const done=()=>{form.hidden=true;form.replaceChildren();add.disabled=false;};
  cancel.onclick=done;form.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();done();}});
  save.onclick=()=>safely(()=>{
   const n=Number(nozzle.value);if(!name.value.trim())throw new Error(t('Give the printer a name'));if(!(n>=.1&&n<=2))throw new Error(t('The nozzle is between 0.1 and 2 mm'));
   const from=starterProfiles(today()).find(p=>p.id===start.value)!;
   session.addPrinterProfile({name:name.value.trim(),material:material.value.trim()||'PLA',nozzleMm:n,date:today(),fits:structuredClone(from.fits),...(from.note?{note:from.note}:{})});
   done();
  });
  name.focus();
 };
 // Not modal: the model and the shape library stay usable beside it. Keys typed here do not reach the editor's shortcuts.
 dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();dialog.close();}});
 const unsubscribe=session.subscribe(()=>render());
 function open(){if(!dialog.open){status.textContent='';dialog.show();}render();choose.focus({preventScroll:true});}
 return {element:dialog,open,toggle(){if(dialog.open)dialog.close();else open();},get isOpen(){return dialog.open;},dispose(){unsubscribe();dialog.close();dialog.remove();}};
}
