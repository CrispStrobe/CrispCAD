// SPDX-License-Identifier: BSD-3-Clause
import {t} from '@brickwright/cad-core';
import type {Vec3} from '@brickwright/cad-core';
import type {DxfGroup} from './dxf-layer-tables.js';
import {dxfEntityFields} from './dxf-model-space.js';

export const dxfInvalid=()=>new Error(t('This file is not a supported text DXF drawing.'));

export function dxfNumberValue(value:string|undefined){
 if(!value||!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value))throw dxfInvalid();
 const result=Number(value);
 if(!Number.isFinite(result))throw dxfInvalid();
 return result;
}

/** One entity: its own fields (application data removed) and, for POLYLINE, its VERTEX fields. */
export type DxfEntityRecord={kind:string;fields:DxfGroup[];children?:DxfGroup[][]};

/** Group records into entities; VERTEX and ATTRIB sequences belong to their parent. */
export function groupDxfEntities(records:DxfGroup[][]):DxfEntityRecord[]{
 const entities:DxfEntityRecord[]=[];
 for(let i=0;i<records.length;i++){
  const [entity,...groups]=records[i],kind=entity.value,fields=dxfEntityFields(groups);
  const child=kind==='POLYLINE'?'VERTEX':kind==='INSERT'&&fields.some(group=>group.code===66&&group.value==='1')?'ATTRIB':undefined;
  let children:DxfGroup[][]|undefined;
  if(child){
   children=[];
   while(records[i+1]?.[0].value===child)children.push(dxfEntityFields(records[++i].slice(1)));
   if(records[i+1]?.[0].value!=='SEQEND')throw dxfInvalid();
   i++;
  }
  entities.push({kind,fields,...(kind==='POLYLINE'?{children}:{})});
 }
 return entities;
}

/** Typed access to the fields of one entity. A repeated scalar code is malformed. */
export function dxfFields(fields:DxfGroup[]){
 const one=(code:number,fallback?:number)=>{
  const matches=fields.filter(group=>group.code===code);
  if(matches.length>1)throw dxfInvalid();
  return !matches.length&&fallback!==undefined?fallback:dxfNumberValue(matches[0]?.value);
 };
 const all=(code:number)=>fields.filter(group=>group.code===code).map(group=>dxfNumberValue(group.value));
 const vector=(codes:[number,number,number],fallback:Vec3):Vec3=>[one(codes[0],fallback[0]),one(codes[1],fallback[1]),one(codes[2],fallback[2])];
 const text=(code:number)=>fields.find(group=>group.code===code)?.value;
 return {one,all,vector,text,has:(code:number)=>fields.some(group=>group.code===code)};
}
export type DxfFieldReader=ReturnType<typeof dxfFields>;
