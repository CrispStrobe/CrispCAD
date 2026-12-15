// SPDX-License-Identifier: BSD-3-Clause
// Before a delete that takes more than the bodies along (a rounding, mates, connectors, a drawing sheet), the editor
// says so in one sentence and offers Delete or Cancel. The sentence is deletion-impact.ts's, the same the delete and
// dependents commands, MCP and the CLI give. A delete that takes nothing else along is not asked about.
import {t} from '@brickwright/cad-core';
import type {DeletionImpact} from '@brickwright/cad-core';

export function mountDeleteQuestion(shell:HTMLElement){
 const dialog=document.createElement('dialog');dialog.className='export-dialog delete-question';
 const title=document.createElement('h2'),sentence=document.createElement('p'),note=document.createElement('p'),footer=document.createElement('footer');
 sentence.className='delete-impact';note.className='manufacturing-note';note.textContent=t('Undo brings it all back.');
 const button=(text:string,className='')=>{const b=document.createElement('button');b.type='button';b.textContent=text;if(className)b.className=className;return b;};
 const cancel=button(t('Cancel')),remove=button(t('Delete'),'primary danger');
 footer.append(cancel,remove);dialog.append(title,sentence,note,footer);shell.append(dialog);
 let answer:((confirmed:boolean)=>void)|undefined;
 const settle=(confirmed:boolean)=>{const done=answer;answer=undefined;if(dialog.open)dialog.close();done?.(confirmed);};
 cancel.onclick=()=>settle(false);remove.onclick=()=>settle(true);
 dialog.addEventListener('cancel',event=>{event.preventDefault();settle(false);});
 // The editor's shortcuts rest while the question is open; Enter on a button presses it.
 dialog.addEventListener('keydown',event=>event.stopPropagation());
 dialog.addEventListener('close',()=>settle(false));
 return {
  /** Asks whether to delete; resolves false on Cancel or Escape. */
  ask(impact:DeletionImpact):Promise<boolean>{
   settle(false);
   const names=impact.bodies.map(b=>b.name).join(', ');
   title.textContent=t`Delete ${names}?`;dialog.setAttribute('aria-label',title.textContent);
   sentence.textContent=impact.sentence;
   return new Promise(resolve=>{answer=resolve;dialog.showModal();remove.focus();});
  },
  get open(){return dialog.open;},
  dispose(){settle(false);dialog.remove();},
 };
}
