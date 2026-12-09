// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Modified for CrispCAD (BSD-3-Clause project) from kernelCAD
// src/kernel/import/dxfBinary.ts at 7c53fcde29f116e93ab542461d0da7845c328396
// (binary DXF in 0ed1cc9d7, 16-bit 280-series codes in a71d7ae3c): returns
// CrispCAD's group records, strings are read as UTF-8 when they are valid UTF-8
// (Latin-1 otherwise), and failures use CrispCAD's translated message.
//
// Binary DXF group/value decoder. Geometry interpretation stays in
// import-sketch-dxf.ts, so ASCII and binary input share one path.
import {t} from '@brickwright/cad-core';
import type {DxfGroup} from './dxf-layer-tables.js';

const sentinel=new TextEncoder().encode('AutoCAD Binary DXF\r\n\x1a\0');
const utf8=new TextDecoder('utf-8',{fatal:true}),latin1=new TextDecoder('latin1');
const damaged=()=>new Error(t('This binary DXF file is damaged or incomplete.'));

export function isBinaryDxf(bytes:Uint8Array):boolean{
 return bytes.length>=sentinel.length&&sentinel.every((value,index)=>bytes[index]===value);
}

type ValueType='string'|'double'|'short'|'long'|'int64'|'boolean'|'binary';
type CodeRange=readonly [number,number];

const valueTypes:readonly {type:ValueType;ranges:readonly CodeRange[];codes?:readonly number[]}[]=[
 {type:'string',ranges:[[0,9],[100,102],[300,309],[320,369],[390,399],[410,419],[430,439],[470,481],[1000,1003],[1005,1009]],codes:[105,999]},
 {type:'binary',ranges:[[310,319]],codes:[1004]},
 {type:'double',ranges:[[10,59],[110,149],[210,239],[460,469],[1010,1059]]},
 {type:'short',ranges:[[60,79],[170,179],[270,289],[370,389],[400,409],[1060,1070]]},
 {type:'long',ranges:[[90,99],[420,429],[440,459]],codes:[1071]},
 {type:'int64',ranges:[[160,169]]},
 {type:'boolean',ranges:[[290,299]]},
];

function valueType(code:number):ValueType{
 for(const group of valueTypes){
  if(group.codes?.includes(code)||group.ranges.some(([min,max])=>code>=min&&code<=max))return group.type;
 }
 throw damaged();
}

const widths={boolean:1,short:2,long:4,double:8,int64:8} as const;

/** Decode the typed group/value records that follow the binary sentinel. */
export function parseBinaryDxf(bytes:Uint8Array):DxfGroup[]{
 if(!isBinaryDxf(bytes))throw damaged();
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 // R13 and later write two-byte group codes: the first code (0) is then followed by a zero byte.
 const twoByte=bytes[sentinel.length+1]===0;
 const groups:DxfGroup[]=[];
 let offset=sentinel.length;
 const need=(size:number)=>{if(offset+size>bytes.length)throw damaged();};
 while(offset<bytes.length){
  let code:number;
  if(twoByte){need(2);code=view.getUint16(offset,true);offset+=2;}
  else{
   need(1);code=view.getUint8(offset++);
   if(code===255){need(2);code=view.getUint16(offset,true);offset+=2;}
  }
  const type=valueType(code);
  let value:string;
  if(type==='string'){
   let end=offset;
   while(end<bytes.length&&bytes[end]!==0)end++;
   if(end===bytes.length)throw damaged();
   const raw=bytes.subarray(offset,end);
   try{value=utf8.decode(raw);}catch{value=latin1.decode(raw);}
   offset=end+1;
  }else if(type==='binary'){
   need(1);
   const size=bytes[offset++];
   need(size);
   value=latin1.decode(bytes.subarray(offset,offset+size));
   offset+=size;
  }else{
   need(widths[type]);
   switch(type){
    case 'boolean':{
     const flag=view.getUint8(offset);
     if(flag>1)throw damaged();
     value=String(flag);break;
    }
    case 'short':value=String(view.getInt16(offset,true));break;
    case 'long':value=String(view.getInt32(offset,true));break;
    case 'int64':value=view.getBigInt64(offset,true).toString();break;
    case 'double':value=String(view.getFloat64(offset,true));break;
   }
   offset+=widths[type];
  }
  groups.push({code,value});
 }
 if(!groups.length)throw damaged();
 return groups;
}
