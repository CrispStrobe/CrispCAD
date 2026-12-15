// SPDX-License-Identifier: BSD-3-Clause
// Printer and fits in the side panel (P28, document version 69). The model is built for one printer profile: choose it,
// add one (from assumed values or the measured A1 values), and see each fit's value, measured or assumed. "Test piece"
// adds the coupon for a fit, made like the real part; after printing it the user taps the size that fits best, and the
// profile keeps it as measured. Every script parameter that names the fit follows, in one Undo step.
import {PRINTER_FITS,activeProfile,couponSource,couponValues,fitExpression,fitValue,starterProfiles,t} from '@brickwright/cad-core';
import type {CadSession,FitDefinition} from '@brickwright/cad-core';

const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
const today=()=>new Date().toISOString().slice(0,10);

export function mountPrinterPanel(session:CadSession,after:{placed?:(id:string)=>void}={}){
 const section=el('section','printer-panel');section.setAttribute('aria-label',t('Printer and fits'));
 const head=el('div','requirements-head'),title=el('h3','',t('Printer and fits'));head.append(title);
 const choose=el('select');choose.setAttribute('aria-label',t('Printer profile'));
 const add=el('button','',t('Add printer'));add.type='button';
 const row=el('div','printer-choose');row.append(choose,add);
 const list=el('ul','requirements-list printer-fits'),form=el('div','requirements-form'),ask=el('div','printer-ask'),status=el('p','requirements-error');
 status.setAttribute('role','alert');form.hidden=true;ask.hidden=true;ask.setAttribute('role','group');
 section.append(head,row,ask,form,status,list);
 let pending:{fit:FitDefinition;values:number[]}|undefined;
 const safely=(action:()=>void)=>{status.textContent='';try{action();}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 const button=(text:string,className='',label?:string)=>{const b=el('button',className,text);b.type='button';if(label)b.setAttribute('aria-label',label);return b;};

 function render(){
  const doc=session.state.document,profiles=doc.printers?.profiles??[],active=activeProfile(doc);
  choose.replaceChildren(...[['',t('None: scripts keep their defaults')] as const,...profiles.map(p=>[p.id,`${p.name} · ${p.material} · ${p.nozzleMm} mm`] as const)].map(([v,text])=>{const o=el('option','',text);o.value=v;return o;}));
  choose.value=active?.id??'';choose.disabled=!profiles.length;
  list.replaceChildren(...PRINTER_FITS.map(fit=>{
   const v=fitValue(active,fit),li=el('li','requirement printer-fit');li.dataset.fit=fit.id;li.dataset.state=v.source==='measured'?'holds':'open';
   const body=el('div','requirement-body');
   body.append(el('span','requirement-text',`${t(fit.name)}: ${fitExpression(v.value)}`),el('span','requirement-detail',`${fit.kind==='hole'?t('hole'):t('peg')} · ${v.source==='measured'?t`measured ${v.date??''}`.trim():t('assumed')}`));
   const piece=button(t('Test piece'),'',t`Print a test piece for ${t(fit.name)}`);
   piece.onclick=()=>safely(()=>printPiece(fit));
   li.append(el('span','requirement-mark',v.source==='measured'?'✓':'·'),body,piece);return li;
  }));
  renderAsk();
 }
 /** Adds the coupon (one Undo step) and asks which size fits best. */
 function printPiece(fit:FitDefinition){
  const values=couponValues(fit,fitValue(activeProfile(session.state.document),fit).value);
  const id=session.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:couponSource(fit,values)},t`Test piece · ${t(fit.name)}`,{position:[0,-80,0]});
  pending={fit,values};renderAsk();after.placed?.(id);
 }
 function renderAsk(){
  ask.hidden=!pending;if(!pending)return ask.replaceChildren();
  const {fit,values}=pending,active=activeProfile(session.state.document);
  ask.setAttribute('aria-label',t`Which one fits best: ${t(fit.name)}`);
  const sizes=el('div','printer-sizes');
  for(const v of values){const b=button(fitExpression(v),'primary',t`${fitExpression(v)} fits best`);b.disabled=!active;b.onclick=()=>safely(()=>{
   session.editPrinters('Set fit from test piece',s=>{const p=s.profiles.find(x=>x.id===active!.id)!;p.fits[fit.id]={value:v,source:'measured',date:today()};p.date=today();});
   pending=undefined;render();status.textContent=t`${active!.name}: ${t(fit.name)} is ${fitExpression(v)} (measured ${today()}). Every script that names it follows.`;});sizes.append(b);}
  const cancel=button(t('Not now'));cancel.onclick=()=>{pending=undefined;renderAsk();};
  ask.replaceChildren(el('p','requirement-fixed',active?t`Print the test piece as it lies and try the real part in each. Which one fits best? (${t(fit.name)}, left to right)`:t('Add a printer first: the size that fits best is kept in its profile.')),sizes,cancel);
 }
 choose.onchange=()=>safely(()=>session.editPrinters('Use printer profile',s=>{if(choose.value)s.active=choose.value;else delete s.active;}));
 add.onclick=()=>{
  form.hidden=false;add.disabled=true;form.replaceChildren(el('h4','',t('New printer')));
  const field=(label:string,value:string)=>{const wrap=el('label','field'),i=el('input');i.value=value;i.setAttribute('aria-label',label);wrap.append(el('span','field-name',label),i);form.append(wrap);return i;};
  const name=field(t('Name'),''),material=field(t('Material'),'PLA'),nozzle=field(t('Nozzle (mm)'),'0.4');nozzle.inputMode='decimal';
  const startWrap=el('label','field'),start=el('select');start.setAttribute('aria-label',t('Start from'));
  for(const p of starterProfiles(today())){const o=el('option','',p.id==='generic-pla'?t('Assumed values'):t`${p.name} (measured ${p.date})`);o.value=p.id;start.append(o);}
  startWrap.append(el('span','field-name',t('Start from')),start);form.append(startWrap);
  const save=button(t('Add'),'primary'),cancel=button(t('Cancel')),actions=el('div','requirement-actions');actions.append(cancel,save);form.append(actions);
  const close=()=>{form.hidden=true;form.replaceChildren();add.disabled=false;};
  cancel.onclick=close;form.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape')close();});
  save.onclick=()=>safely(()=>{
   const n=Number(nozzle.value);if(!name.value.trim())throw new Error(t('Give the printer a name'));if(!(n>=.1&&n<=2))throw new Error(t('The nozzle is between 0.1 and 2 mm'));
   const from=starterProfiles(today()).find(p=>p.id===start.value)!;
   session.addPrinterProfile({name:name.value.trim(),material:material.value.trim()||'PLA',nozzleMm:n,date:today(),fits:structuredClone(from.fits),...(from.note?{note:from.note}:{})});
   close();
  });
  name.focus();
 };
 const unsubscribe=session.subscribe(()=>render());render();
 return {element:section,dispose(){unsubscribe();section.remove();}};
}
