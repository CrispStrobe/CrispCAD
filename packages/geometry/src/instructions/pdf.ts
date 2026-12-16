// SPDX-License-Identifier: BSD-3-Clause
// A small PDF writer for building instructions: pages in millimetres from the top left, Helvetica and
// Helvetica-Bold (WinAnsi), filled shapes and RGB pictures compressed with Flate. Original code.
import {zlibSync} from 'fflate';

const PT=72/25.4;
const num=(v:number)=>String(Number(v.toFixed(3))+0);
// Advance widths (per 1000 em) of Helvetica and Helvetica-Bold for ASCII 32 to 126, from the fonts' published metrics.
const REGULAR=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const BOLD=[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
/** Characters outside Latin-1 that WinAnsi has. */
const WIN_ANSI:Record<string,number>={'€':0x80,'‚':0x82,'„':0x84,'…':0x85,'†':0x86,'‡':0x87,'‰':0x89,'‘':0x91,'’':0x92,'“':0x93,'”':0x94,'•':0x95,'–':0x96,'—':0x97,'™':0x99,'›':0x9b,'‹':0x8b};
const codeOf=(ch:string)=>{const c=ch.charCodeAt(0);return WIN_ANSI[ch]??(c>=32&&c<127||c>=160&&c<=255?c:63);};
/** Width of a text in millimetres. */
export function textWidth(text:string,size:number,bold=false):number{
 const table=bold?BOLD:REGULAR;let w=0;
 for(const ch of text){const c=codeOf(ch);w+=c>=32&&c<127?table[c-32]:c>=0xc0?(bold?650:600):556;}
 return w/1000*size/PT;
}
/** Lines of at most `width` millimetres, broken at spaces (very long words are cut). */
export function wrapText(text:string,size:number,width:number,bold=false):string[]{
 const lines:string[]=[];
 for(const paragraph of text.split('\n')){
  let line='';
  for(const word of paragraph.split(/\s+/).filter(Boolean)){
   const next=line?`${line} ${word}`:word;
   if(textWidth(next,size,bold)<=width||!line){line=next;
    while(textWidth(line,size,bold)>width&&line.length>1){let cut=line.length-1;while(cut>1&&textWidth(line.slice(0,cut),size,bold)>width)cut--;lines.push(line.slice(0,cut));line=line.slice(cut);}
   }else{lines.push(line);line=word;}
  }
  lines.push(line);
 }
 return lines;
}
const hex=(text:string)=>'<'+[...text].map(ch=>codeOf(ch).toString(16).padStart(2,'0')).join('')+'>';
const rgb=(hexColour:string)=>{const n=parseInt(hexColour.replace('#',''),16);return [(n>>16&255)/255,(n>>8&255)/255,(n&255)/255].map(num).join(' ');};

export interface PdfImage {readonly width:number;readonly height:number;readonly rgb:Uint8Array}
/** One page: drawing calls in millimetres, origin at the top left. */
export class PdfPage {
 readonly ops:string[]=[];readonly images=new Map<number,string>();
 constructor(readonly width:number,readonly height:number){}
 private y(v:number){return (this.height-v)*PT;}
 rect(x:number,y:number,w:number,h:number,fill:string,stroke?:string,radius=0,lineWidth=0.3){
  this.ops.push(`${rgb(fill)} rg`);if(stroke)this.ops.push(`${rgb(stroke)} RG ${num(lineWidth*PT)} w`);
  if(radius>0){
   const r=Math.min(radius,w/2,h/2),k=0.5523*r,X=(v:number)=>num(v*PT),Y=(v:number)=>num(this.y(v));
   this.ops.push(`${X(x+r)} ${Y(y)} m ${X(x+w-r)} ${Y(y)} l ${X(x+w-r+k)} ${Y(y)} ${X(x+w)} ${Y(y+r-k)} ${X(x+w)} ${Y(y+r)} c ${X(x+w)} ${Y(y+h-r)} l ${X(x+w)} ${Y(y+h-r+k)} ${X(x+w-r+k)} ${Y(y+h)} ${X(x+w-r)} ${Y(y+h)} c ${X(x+r)} ${Y(y+h)} l ${X(x+r-k)} ${Y(y+h)} ${X(x)} ${Y(y+h-r+k)} ${X(x)} ${Y(y+h-r)} c ${X(x)} ${Y(y+r)} l ${X(x)} ${Y(y+r-k)} ${X(x+r-k)} ${Y(y)} ${X(x+r)} ${Y(y)} c h ${stroke?'B':'f'}`);
  }else this.ops.push(`${num(x*PT)} ${num(this.y(y+h))} ${num(w*PT)} ${num(h*PT)} re ${stroke?'B':'f'}`);
 }
 /** Text with its baseline at y. `align` right puts its end at x. */
 text(x:number,y:number,text:string,size:number,options:{bold?:boolean;color?:string;align?:'left'|'right'|'centre'}={}){
  if(!text)return;
  const w=textWidth(text,size,options.bold),at=options.align==='right'?x-w:options.align==='centre'?x-w/2:x;
  this.ops.push(`BT ${rgb(options.color??'#1b1b1b')} rg /${options.bold?'F2':'F1'} ${num(size)} Tf ${num(at*PT)} ${num(this.y(y))} Td ${hex(text)} Tj ET`);
 }
 image(id:number,x:number,y:number,w:number,h:number){
  const name=this.images.get(id)??`Im${id}`;this.images.set(id,name);
  this.ops.push(`q ${num(w*PT)} 0 0 ${num(h*PT)} ${num(x*PT)} ${num(this.y(y+h))} cm /${name} Do Q`);
 }
 line(x1:number,y1:number,x2:number,y2:number,color:string,lineWidth=0.35){
  this.ops.push(`${rgb(color)} RG ${num(lineWidth*PT)} w 1 J ${num(x1*PT)} ${num(this.y(y1))} m ${num(x2*PT)} ${num(this.y(y2))} l S`);
 }
 /** Vector arrow from `(x1, y1)` to `(x2, y2)` in page millimetres (origin at top left). */
 arrow(x1:number,y1:number,x2:number,y2:number,color:string,lineWidth=0.7,head=2.8){
  const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy);if(len<1e-3)return;
  const ux=dx/len,uy=dy/len,px=-uy,py=ux,bx=x2-ux*head,by=y2-uy*head,w=head*0.52;
  this.ops.push(`${rgb(color)} RG ${num(lineWidth*PT)} w 1 J ${num(x1*PT)} ${num(this.y(y1))} m ${num(bx*PT)} ${num(this.y(by))} l S`);
  this.ops.push(`${rgb(color)} rg ${num(x2*PT)} ${num(this.y(y2))} m ${num((bx+px*w)*PT)} ${num(this.y(by+py*w))} l ${num((bx-px*w)*PT)} ${num(this.y(by-py*w))} l h f`);
 }
}
/** Pages and pictures, written as one PDF file. */
export class PdfDocument {
 private readonly images:{width:number;height:number;data:Uint8Array}[]=[];
 readonly pages:PdfPage[]=[];
 constructor(readonly info:{title:string;producer:string}){}
 addImage(image:PdfImage):number{this.images.push({width:image.width,height:image.height,data:zlibSync(image.rgb,{level:6})});return this.images.length-1;}
 page(width:number,height:number){const page=new PdfPage(width,height);this.pages.push(page);return page;}
 bytes():Uint8Array{
  const encoder=new TextEncoder(),chunks:Uint8Array[]=[],offsets:number[]=[];let length=0;
  const push=(part:string|Uint8Array)=>{const bytes=typeof part==='string'?encoder.encode(part):part;chunks.push(bytes);length+=bytes.length;};
  // Objects: 1 catalog, 2 pages, 3 and 4 fonts, 5 info, then images, then a page and its contents each.
  const imageBase=6,pageBase=imageBase+this.images.length,count=pageBase+this.pages.length*2-1;
  const object=(id:number,body:string|Uint8Array[])=>{offsets[id]=length;push(`${id} 0 obj\n`);if(typeof body==='string')push(body);else body.forEach(push);push('\nendobj\n');};
  push('%PDF-1.4\n%âãÏÓ\n');
  object(1,'<< /Type /Catalog /Pages 2 0 R >>');
  object(2,`<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((_,i)=>`${pageBase+i*2} 0 R`).join(' ')}] >>`);
  object(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  object(4,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  object(5,`<< /Title ${hex(this.info.title)} /Producer ${hex(this.info.producer)} >>`);
  this.images.forEach((image,i)=>object(imageBase+i,[encoder.encode(`<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${image.data.length} >>\nstream\n`),image.data,encoder.encode('\nendstream')]));
  this.pages.forEach((page,i)=>{
   const id=pageBase+i*2,content=page.ops.join('\n'),xobjects=[...page.images].map(([image,name])=>`/${name} ${imageBase+image} 0 R`).join(' ');
   object(id,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(page.width*PT)} ${num(page.height*PT)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobjects?` /XObject << ${xobjects} >>`:''} >> /Contents ${id+1} 0 R >>`);
   const bytes=encoder.encode(content);object(id+1,[encoder.encode(`<< /Length ${bytes.length} >>\nstream\n`),bytes,encoder.encode('\nendstream')]);
  });
  const xref=length;
  push(`xref\n0 ${count+1}\n0000000000 65535 f \n${Array.from({length:count},(_,i)=>`${String(offsets[i+1]).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${count+1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out=new Uint8Array(length);let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}
  return out;
 }
}
