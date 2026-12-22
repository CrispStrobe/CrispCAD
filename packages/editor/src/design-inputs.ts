// SPDX-License-Identifier: BSD-3-Clause
// The parameters a selected body is built from, two in a row: the value once, its unit as a list beside
// it. The value can be typed (a formula too), dragged sideways, or shown in another unit of the same size.
import {t} from '@brickwright/cad-core';
import type {ParameterUnit} from '@brickwright/cad-core';
import {dragNumber} from './number-drag.js';

const SIZES:Record<ParameterUnit,Record<string,number>>={mm:{mm:1,cm:10,m:1000,in:25.4},deg:{deg:1,rad:180/Math.PI},scalar:{}};
const NAMES:Record<string,string>={deg:'°'};
const number=(value:number)=>String(Number(value.toPrecision(10)));
/** A plain number with or without a unit; anything else is a formula. */
export function plainValue(expression:string,unit:ParameterUnit):{value:number;unit:string}|undefined{
 const found=/^\s*(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z]*)\s*$/i.exec(expression);if(!found)return;
 const written=found[2]||unit;return unit==='scalar'?found[2]?undefined:{value:Number(found[1]),unit}:written in SIZES[unit]?{value:Number(found[1]),unit:written}:undefined;
}
/** The expression for a value in a unit; the parameter's own unit is not written. */
export const valueExpression=(value:number,written:string,unit:ParameterUnit)=>written===unit?number(value):`${number(value)} ${written}`;
export const convertValue=(value:number,from:string,to:string,unit:ParameterUnit)=>value*(SIZES[unit][from]??1)/(SIZES[unit][to]??1);

export interface DesignInput{
 readonly id:string;readonly label:string;readonly unit:ParameterUnit;readonly expression:string;
 /** What the expression gives now, in `unit`. */
 readonly value:number;
}
export interface DesignInputsOptions{
 change(id:string,expression:string):Promise<void>;
 /** While a value is dragged; undefined: show the model as it is. */
 preview(id:string,expression:string|undefined):void;
 fail(error:unknown):void;
}
export function designInputs(inputs:readonly DesignInput[],options:DesignInputsOptions):HTMLElement{
 const grid=document.createElement('div');grid.className='design-grid';
 for(const given of inputs){
  const {id,label,unit}=given,cell=document.createElement('div'),name=document.createElement('span'),row=document.createElement('div'),input=document.createElement('input');
  cell.className='design-input';name.className='design-name';name.textContent=name.title=label;row.className='design-value';
  input.type='text';input.inputMode='decimal';input.autocomplete='off';
  input.setAttribute('aria-label',unit==='scalar'?t`Parameter ${label}`:t`Parameter ${label} (${unit})`);
  const plain=plainValue(given.expression,unit);input.value=plain?number(plain.value):given.expression;
  cell.append(name,row);row.append(input);grid.append(cell);
  let select:HTMLSelectElement|undefined;
  if(plain&&unit!=='scalar'){
   select=document.createElement('select');select.setAttribute('aria-label',t`Unit of ${label}`);
   for(const key of Object.keys(SIZES[unit])){const option=document.createElement('option');option.value=key;option.textContent=NAMES[key]??key;select.append(option);}
   select.value=plain.unit;row.append(select);
   // The same size, written in another unit.
   select.onchange=()=>{const now=plainValue(input.value,unit);if(now)void send(valueExpression(convertValue(now.value,plain.unit,select!.value,unit),select!.value,unit));};
  }else if(!plain){
   const result=document.createElement('output');result.textContent=`= ${number(Number(given.value.toFixed(5)))}${unit==='scalar'?'':` ${NAMES[unit]??unit}`}`;row.append(result);input.title=given.expression;
  }
  const written=(text:string)=>{const now=/^\s*-?[\d.]+(?:e[+-]?\d+)?\s*$/i.test(text)?Number(text):NaN;return Number.isFinite(now)&&select?valueExpression(now,select.value,unit):text.trim();};
  async function send(expression:string){
   if(expression===given.expression)return;
   input.disabled=true;if(select)select.disabled=true;
   try{await options.change(id,expression);}
   catch(error){input.value=plain?number(plain.value):given.expression;if(select&&plain)select.value=plain.unit;options.preview(id,undefined);options.fail(error);}
   finally{input.disabled=false;if(select)select.disabled=false;}
  }
  input.addEventListener('change',()=>{void send(written(input.value));});
  input.addEventListener('keydown',event=>{
   if(event.key==='Enter'){event.preventDefault();event.stopPropagation();input.blur();return;}
   const now=Number(input.value);if((event.key==='ArrowUp'||event.key==='ArrowDown')&&input.value.trim()&&Number.isFinite(now)){event.preventDefault();event.stopPropagation();input.value=number(now+(event.key==='ArrowUp'?1:-1)*(event.shiftKey?.1:1));void send(written(input.value));}
  });
  if(plain)for(const target of [input,name])dragNumber(target,{read:()=>plain.value,show:value=>{input.value=number(value);},...(plain.value>0?{min:.01}:{}),
   preview:value=>options.preview(id,value===undefined?undefined:valueExpression(value,plain.unit,unit)),commit:value=>{void send(valueExpression(value,plain.unit,unit));}});
 }
 return grid;
}
