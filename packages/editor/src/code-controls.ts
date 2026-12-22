// SPDX-License-Identifier: BSD-3-Clause
// The parts CAD Script's dialog and the kernelCAD workspace share: the toolbar's icons, the export menu, the status line
// and the language reference.
import {cadScriptFunctions,t} from '@brickwright/cad-core';
import type {CadScriptFunctionKind} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import {codeNames} from './code-completions.js';
import type {CodeName} from './code-completions.js';
import {codeLanguages} from './code-languages.js';
import type {CodeLanguage} from './code-languages.js';
import type {CodeField} from './code-field.js';
export const codeElement=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
const el=codeElement;
export const toolbarGroup=(...items:HTMLElement[])=>{const group=el('div','code-tools');group.append(...items);return group;};

/** Undo, Redo, Find and Tidy for the source field. */
export function editorTools(field:()=>CodeField<unknown>):{group:HTMLElement;history(undo:boolean,redo:boolean):void}{
 const undo=iconButton('Undo',t('Undo text change'),()=>field().undo()),redo=iconButton('Redo',t('Redo text change'),()=>field().redo());undo.disabled=redo.disabled=true;
 return {group:toolbarGroup(undo,redo,iconButton('Find',t('Find and replace'),()=>field().find()),iconButton('Tidy indentation',t('Tidy indentation'),()=>field().format())),history(canUndo,canRedo){undo.disabled=!canUndo;redo.disabled=!canRedo;}};
}
export function languagePicker(current:CodeLanguage,change:(language:CodeLanguage)=>void):HTMLSelectElement{
 const picker=el('select','code-language');picker.setAttribute('aria-label',t('Language'));picker.title=t('Language');
 for(const {id,label} of codeLanguages){const option=el('option','',label);option.value=id;picker.append(option);}
 picker.value=current;picker.onchange=()=>change(picker.value as CodeLanguage);return picker;
}
/** An icon button with a menu below it. `items` is asked each time it opens. */
export function iconMenu(icon:string,label:string,items:()=>{label:string;action:()=>unknown}[]):{element:HTMLElement;button:HTMLButtonElement}{
 const element=el('div','code-menu'),menu=el('div','code-menu-items'),button=iconButton(icon,label,()=>show(menu.hidden));
 menu.hidden=true;menu.setAttribute('role','menu');menu.setAttribute('aria-label',label);button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded','false');element.append(button,menu);
 function show(open:boolean){
  menu.hidden=!open;button.setAttribute('aria-expanded',String(open));if(!open)return;
  menu.replaceChildren(...items().map(item=>{const row=el('button','',item.label);row.type='button';row.setAttribute('role','menuitem');row.onclick=()=>{show(false);button.focus();void item.action();};return row;}));
  menu.querySelector('button')?.focus();
 }
 element.addEventListener('focusout',event=>{if(!element.contains(event.relatedTarget as Node|null))show(false);});
 element.addEventListener('keydown',event=>{
  if(menu.hidden)return;const rows=[...menu.querySelectorAll('button')],at=rows.indexOf((menu.getRootNode() as Document|ShadowRoot).activeElement as HTMLButtonElement);
  if(event.key==='Escape'){show(false);button.focus();}else if(event.key==='ArrowDown')rows[(at+1)%rows.length].focus();else if(event.key==='ArrowUp')rows[(at-1+rows.length)%rows.length].focus();else return;
  event.preventDefault();event.stopPropagation();
 });
 return {element,button};
}
/** One line for everything the dialog has to say. `done` is only read out: the picture and the volume show it already. */
export function statusLine():{element:HTMLElement;say(text:string,kind?:'done'|'note'|'error',go?:()=>void):void}{
 const element=el('p','code-status');element.setAttribute('role','status');element.setAttribute('aria-label',t('Code status'));
 return {element,say(text,kind='note',go){element.textContent=text;element.dataset.kind=text?kind:'';element.classList.toggle('sr-only',!text||kind==='done');element.onclick=go??null;}};
}
/** Conversion notes, closed: only their number shows. */
export function conversionNotes():{element:HTMLDetailsElement;show(notes:readonly string[]):void}{
 const element=el('details','code-import-notices'),title=el('summary'),list=el('ul');element.setAttribute('aria-label',t('Conversion notes'));element.append(title,list);element.hidden=true;let shown='';
 return {element,show(notes){const key=notes.join('\n');if(key===shown)return;shown=key;element.hidden=!notes.length;title.textContent=t`Conversion notes (${notes.length})`;list.replaceChildren(...notes.map(note=>el('li','',note)));element.open=false;}};
}
const SYNTAX=`param width: mm = 40;
const half = width / 2;
let base = box(width, 30, 5);
return subtract(base, cylinder(half, 20));`;
/** The functions of a language with their arguments; a tap writes the call at the caret. */
export function languageReference(language:CodeLanguage,insert:(text:string,caret:number)=>void):HTMLElement{
 const element=el('div','code-reference');element.setAttribute('role','region');element.setAttribute('aria-label',t('Language reference'));
 if(language==='cadcode')element.append(el('pre','',SYNTAX));
 const script=(...kinds:CadScriptFunctionKind[])=>cadScriptFunctions.filter(f=>kinds.includes(f.kind)).map((f):CodeName=>({name:f.name,args:f.args,kind:'function'}));
 const groups:[string,readonly CodeName[]][]=language==='cadcode'
  ?[[t('Bodies'),script('solid')],[t('Outlines'),script('profile','points','part')],[t('Expressions'),script('value')]]
  :[[t('Functions'),codeNames(language).filter(n=>n.kind==='function')],[t('Methods'),codeNames(language).filter(n=>n.kind==='method')]];
 for(const [title,rows] of groups){if(!rows.length)continue;element.append(el('h3','',title));for(const row of rows){
  const line=el('button');line.type='button';line.append(el('b','',`${row.kind==='method'?'.':''}${row.name}`),`(${row.args})`);line.onclick=()=>insert(`${row.kind==='method'?'.':''}${row.name}()`,row.name.length+(row.kind==='method'?2:1));element.append(line);}}
 return element;
}
