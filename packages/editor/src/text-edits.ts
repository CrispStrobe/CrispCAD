// SPDX-License-Identifier: BSD-3-Clause
// Whether Undo belongs to the text being typed or to the model. A number field keeps the focus after
// its value was applied; Undo there must take back the model step, not do nothing in the field.
const MARK='data-text-edited';
const NOT_TEXT=['checkbox','color','file','button','range','radio','submit','reset'];

/** Mark fields while they hold typed text that was not applied yet; returns a function that stops it. */
export function trackTextEdits(root:HTMLElement):()=>void{
 const field=(event:Event)=>{const at=event.composedPath()[0];return at instanceof HTMLInputElement?at:undefined;};
 const typed=(event:Event)=>field(event)?.setAttribute(MARK,'');
 const applied=(event:Event)=>field(event)?.removeAttribute(MARK);
 const enter=(event:KeyboardEvent)=>{if(event.key==='Enter')applied(event);};
 root.addEventListener('input',typed,true);
 for(const name of ['change','focusout'] as const)root.addEventListener(name,applied,true);
 root.addEventListener('keydown',enter,true);
 return()=>{root.removeEventListener('input',typed,true);for(const name of ['change','focusout'] as const)root.removeEventListener(name,applied,true);root.removeEventListener('keydown',enter,true);};
}

/** Undo and Redo act on the text of the focused control: code and notes always, a field while it is being typed in or in a dialog. */
export function undoesText(active:Element|null|undefined):boolean{
 if(!active)return false;
 if(active instanceof HTMLTextAreaElement||active instanceof HTMLElement&&active.isContentEditable)return true;
 return active instanceof HTMLInputElement&&!NOT_TEXT.includes(active.type)&&(active.hasAttribute(MARK)||!!active.closest('dialog[open]'));
}
