// SPDX-License-Identifier: BSD-3-Clause
/** Binary DXF (R13+ two-byte group codes) for a text DXF of the group codes the DXF tests use. */
export function binaryDxf(text:string){
 const lines=text.split('\n'),parts:Uint8Array[]=[new TextEncoder().encode('AutoCAD Binary DXF\r\n\x1a\0')];
 const value=(size:number,write:(view:DataView)=>void)=>{
  const bytes=new Uint8Array(size);
  write(new DataView(bytes.buffer));
  parts.push(bytes);
 };
 for(let i=0;i<lines.length;i+=2){
  const code=Number(lines[i]),text=lines[i+1];
  value(2,view=>view.setUint16(0,code,true));
  if(code<10||code>=100&&code<110||code>=1000)parts.push(new TextEncoder().encode(text+'\0'));
  else if(code<60||code>=210&&code<240)value(8,view=>view.setFloat64(0,Number(text),true));
  else if(code<90)value(2,view=>view.setInt16(0,Number(text),true));
  else value(4,view=>view.setInt32(0,Number(text),true));
 }
 const out=new Uint8Array(parts.reduce((size,part)=>size+part.length,0));
 let at=0;
 for(const part of parts){out.set(part,at);at+=part.length;}
 return out;
}
