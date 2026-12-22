// SPDX-License-Identifier: BSD-3-Clause
// A script's parameters as one-line rows: name, field, unit. The field holds the value in effect; an arrow appears only
// where it is not the script's own default and puts that back.
import {t} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
export interface CodeParameterRow {
 readonly name:string;readonly value:number|string|boolean;readonly unit?:string;readonly changed:boolean;
 /** Shown on the row: the formula behind the value. */readonly hint?:string;
 /** `expression`: a number or a formula. */readonly kind:'expression'|'number'|'text'|'boolean';
}
export interface CodeParameterFields {readonly element:HTMLElement;show(rows:readonly CodeParameterRow[]):void}
/** `change` gets undefined when the script's own value is to be used again. */
export function mountCodeParameters(change:(name:string,value:number|string|boolean|undefined)=>void):CodeParameterFields{
 const element=document.createElement('div');element.className='code-parameters';element.setAttribute('role','group');element.setAttribute('aria-label',t('Parameters'));
 let shape='';const shown=new Map<string,{input:HTMLInputElement;reset:HTMLButtonElement;row:HTMLElement;value:CodeParameterRow['value'];/** Reset was pressed: the field follows although it has the focus. */follow:boolean}>();
 return {
  element,
  show(rows){
   const next=JSON.stringify(rows.map(row=>[row.name,row.kind,row.unit]));element.hidden=!rows.length;
   if(next!==shape){
    shape=next;shown.clear();element.replaceChildren();
    for(const {name,kind,unit} of rows){
     const row=document.createElement('div'),label=document.createElement('label'),title=document.createElement('span'),input=document.createElement('input'),suffix=document.createElement('small');
     row.className='code-parameter';title.textContent=name;input.dataset.parameter=name;input.setAttribute('aria-label',t`Code parameter ${name}`);input.autocomplete='off';
     input.type=kind==='boolean'?'checkbox':kind==='number'?'number':'text';if(kind==='number')input.step='any';if(kind==='expression')input.spellcheck=false;
     suffix.textContent=unit??'';label.append(title,input,suffix);
     const reset=iconButton('Reset value',t`Use the script’s value for ${name}`,()=>{entry.follow=true;input.focus();change(name,undefined);});row.append(label,reset);element.append(row);
     const entry={input,reset,row,value:'' as CodeParameterRow['value'],follow:false};shown.set(name,entry);
     if(kind==='boolean')input.onchange=()=>change(name,input.checked);
     else{
      input.oninput=()=>{entry.follow=false;const text=input.value.trim();if(kind!=='number')change(name,text||undefined);else if(text&&Number.isFinite(Number(text)))change(name,Number(text));else if(!text&&!input.validity.badInput)change(name,undefined);};
      // An emptied field means the script's value: show it when the field is left.
      input.onblur=()=>{if(!input.value.trim())input.value=String(entry.value);};
     }
    }
   }
   for(const row of rows){
    const entry=shown.get(row.name)!,{input,reset}=entry;entry.value=row.value;reset.hidden=!row.changed;entry.row.title=row.hint??'';
    const focused=(element.getRootNode() as Document|ShadowRoot).activeElement===input;
    if(row.kind==='boolean')input.checked=row.value===true;else if(!focused||entry.follow)input.value=String(row.value);
   }
  },
 };
}
