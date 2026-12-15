// SPDX-License-Identifier: BSD-3-Clause
// Licences in the editor: the question before non-commercial parts are imported or exported, and
// the Source and licence dialog, which records where bodies come from (the `licence` command).
import {t,exportTerms,recordedSources,licenceTerms,assertLicenceForImport,DECLARED_CONTENT_LICENCES,NonCommercialUseError} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import type {CadSession} from '@brickwright/cad-core';
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};

export function mountLicencePanel(shell:HTMLElement,session:CadSession,after:()=>void=()=>{}){
 const ask=el('dialog','export-dialog manufacturing-dialog inspection-dialog'),askTitle=el('h2','',t('Non-commercial use only')),askText=el('div'),askFooter=el('footer');
 ask.setAttribute('aria-label',askTitle.textContent!);
 let answer:((confirmed:boolean)=>void)|undefined;
 const settle=(confirmed:boolean)=>{const done=answer;answer=undefined;if(ask.open)ask.close();done?.(confirmed);};
 const button=(text:string,action:()=>void,className='')=>{const b=el('button',className,text);b.type='button';b.onclick=action;return b;};
 askFooter.append(button(t('Cancel'),()=>settle(false)),button(t('My use is non-commercial'),()=>settle(true),'primary'));
 ask.append(askTitle,askText,askFooter);ask.addEventListener('cancel',event=>{event.preventDefault();settle(false);});ask.addEventListener('keydown',event=>event.stopPropagation());
 /** Asks whether the use is non-commercial. */
 function confirm(items:readonly string[]):Promise<boolean>{
  settle(false);
  const list=el('ul');list.append(...items.map(item=>el('li','',item)));
  askText.replaceChildren(el('p','',t('The licence of these parts allows non-commercial use only:')),list,
   el('p','',t('Selling the model or prints of it, or using it for a business, needs the author’s permission. Share it only with the credits that come with the export.')));
  return new Promise(resolve=>{answer=resolve;ask.showModal();});
 }
 /** Runs an action; when it needs the non-commercial confirmation, asks and runs it once more. Undefined: declined. */
 async function withConfirmation<T>(action:(confirmed:{nonCommercial?:boolean})=>Promise<T>|T):Promise<T|undefined>{
  try{return await action({});}
  catch(error){if(!(error instanceof NonCommercialUseError))throw error;return await confirm(error.items)?action({nonCommercial:true}):undefined;}
 }

 const dialog=el('dialog','export-dialog manufacturing-dialog inspection-dialog'),title=el('h2','',t('Source and licence')),body=el('div','manufacturing-results'),fields=el('div','manufacturing-settings'),status=el('p'),footer=el('footer');
 dialog.setAttribute('aria-label',title.textContent!);status.setAttribute('role','status');
 const field=(label:string,placeholder='')=>{const wrap=el('label','',label),input=el('input');input.type='text';input.placeholder=placeholder;wrap.append(input);fields.append(wrap);return input;};
 const targets=el('p');fields.append(targets);
 const name=field(t('Title of the original')),author=field(t('Author')),source=field(t('Web address of the source'),'https://');source.type='url';
 const licenceLabel=el('label','',t('Licence')),licence=el('select');licenceLabel.append(licence);fields.append(licenceLabel);
 for(const id of DECLARED_CONTENT_LICENCES){const option=el('option','',id.replace(/^CC-BY/,'CC BY').replace(/^CC0/,'CC0'));option.value=id;licence.append(option);}
 licence.value='CC-BY-4.0';
 const meaning=el('p','manufacturing-note');fields.append(meaning);
 const explain=()=>{const terms=licenceTerms(licence.value)!;meaning.textContent=[
  terms.attribution?t('Credit the author.'):t('No conditions.'),...(terms.nonCommercial?[t('Non-commercial use only.')]:[]),...(terms.shareAlike?[t('Share changed versions under the same licence.')]:[])].join(' ');};
 licence.onchange=explain;
 const selected=()=>session.state.selection.filter(id=>session.state.document.roots.includes(id));
 function refresh(){
  const doc=session.state.document,ids=selected(),records=recordedSources(doc,doc.roots),terms=exportTerms(doc,doc.roots);
  targets.textContent=ids.length?t`For ${ids.map(id=>doc.nodes[id].name).join(', ')}`:t('Select the bodies in the model first.');
  if(!name.value&&ids.length)name.value=doc.nodes[ids[0]].name;
  body.replaceChildren(el('h3','',t('Recorded in this project')));
  if(!records.length)body.append(el('p','',t('Nothing yet. Record the source of parts you did not make yourself.')));
  else{
   const list=el('ul');
   for(const record of records){
    const item=el('li'),link=/^https:/.test(record.asset.sourceUrl)?el('a','',record.asset.title):el('strong','',record.asset.title);
    if(link instanceof HTMLAnchorElement){link.href=record.asset.sourceUrl;link.target='_blank';link.rel='noreferrer noopener';}
    item.append(link,` · ${record.asset.author} · ${record.asset.licence.spdx}`);list.append(item);
   }
   body.append(list,...terms.obligations.map(text=>el('p','manufacturing-note',text)),...terms.conflicts.map(text=>el('p','manufacturing-error',text)));
  }
  record.disabled=remove.disabled=!ids.length;explain();
 }
 const attempt=(action:()=>void)=>{try{action();after();refresh();}catch(error){status.textContent=error instanceof Error?error.message:String(error);}};
 const record=button(t('Record for selection'),()=>attempt(()=>{
  const terms=assertLicenceForImport(licence.value,name.value||t('Untitled'),{nonCommercial:true});
  session.recordLicence(selected(),{title:name.value,author:author.value,sourceUrl:source.value.trim()||undefined,licence:terms});status.textContent=t('Recorded. Exports carry these credits.');
 }),'primary');
 const remove=iconButton('Delete',t('Remove my record'),()=>attempt(()=>{status.textContent=session.clearRecordedLicence(selected())?t('Removed. Undo brings it back.'):t('These bodies have no licence you recorded.');}));
 footer.append(remove,record);
 const head=el('header','dialog-head');head.append(title,iconButton('Close',t('Close'),()=>dialog.close(),'dialog-close'));dialog.append(head,body,fields,status,footer);dialog.addEventListener('keydown',event=>event.stopPropagation());
 shell.append(dialog,ask);
 return {
  open(){name.value=author.value=source.value='';status.textContent='';refresh();if(!dialog.open)dialog.showModal();},
  confirm,withConfirmation,
  dispose(){settle(false);dialog.remove();ask.remove();},
 };
}
