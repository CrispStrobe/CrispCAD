// SPDX-License-Identifier: BSD-3-Clause
// Building instructions as a PDF: a cover, the parts, one page per step (the step's new parts highlighted
// and its parts in a box), and the credits of every file the model is made of. The plan (which bodies a
// step adds) is core's planBooklet; the pictures are raster.ts. Original layout: a step number, a parts
// box and a large picture are what printed building instructions have in common, nothing here is taken
// from any publisher's booklets or another program.
import {NonCommercialUseError,bookletTrademarkNote,getLocale,planBooklet,setLocale,t} from '@brickwright/cad-core';
import type {Booklet,BookletStep,BuildPartRow,CadDocument} from '@brickwright/cad-core';
import {PdfDocument,textWidth,wrapText} from './pdf.js';
import type {PdfPage} from './pdf.js';
import {DEFAULT_VIEW,boxCorners,meshBox,rasterize,screenExtent} from './raster.js';
import type {RasterMesh,RasterView} from './raster.js';

/** A body as the kernel built it: world millimetres. */
export interface BookletMesh {readonly id:string;readonly positions:ArrayLike<number>;readonly indices:ArrayLike<number>;readonly color:string}
export type BookletPaper='a4'|'a5'|'letter';
export interface BookletOptions {
 /** Language of the booklet's words (default: the current one). */
 readonly locale?:'en'|'de';
 /** Paper, landscape (default A4). */
 readonly paper?:BookletPaper;
 /** Light blue pages (default) or white ones, which take less ink. */
 readonly background?:'blue'|'white';
 /** Picture resolution in dots per inch (default 150; 72 to 300). */
 readonly dpi?:number;
 readonly view?:RasterView;
 /** Title on the cover and every page (default: the project's). */
 readonly title?:string;
 /** The user confirmed non-commercial use (needed when a source allows nothing else). */
 readonly nonCommercial?:boolean;
 /** Called after each page. */
 readonly progress?:(done:number,total:number)=>void;
}
export interface BookletResult {readonly pdf:Uint8Array;readonly pages:number;readonly booklet:Booklet}
const PAPER:Record<BookletPaper,[number,number]>={a4:[297,210],a5:[210,148],letter:[279.4,215.9]};
const INK='#1b1b1b',MUTED='#5b6670',FRAME='#6f9bc2',BOX='#ffffff',SUB='#fff4d6',SUB_FRAME='#d9a520',HIGHLIGHT='#ff7a00';

const colourWords=(row:BuildPartRow)=>row.colourName?row.colourName.replace(/_/g,' '):'';
/** The booklet of a document's building steps. `meshes` are its bodies as built (world millimetres). */
export function bookletPdf(doc:CadDocument,meshes:readonly BookletMesh[],options:BookletOptions={}):BookletResult{
 const before=getLocale();
 if(options.locale)setLocale(options.locale);
 try{return makeBooklet(doc,meshes,options);}finally{setLocale(before);}
}
function makeBooklet(doc:CadDocument,meshes:readonly BookletMesh[],options:BookletOptions):BookletResult{
 const booklet=planBooklet(doc);
 if(booklet.nonCommercial.length&&!options.nonCommercial)throw new NonCommercialUseError([...booklet.nonCommercial],'export');
 if(!booklet.steps.length)throw new Error(t('There are no building steps yet: steps new makes one step per body, then order them by hand.'));
 const byId=new Map(meshes.map(m=>[m.id,m])),view=options.view??DEFAULT_VIEW;
 const [W,H]=PAPER[options.paper??'a4'],dpi=Math.min(300,Math.max(72,options.dpi??150)),px=(mm:number)=>Math.max(8,Math.round(mm/25.4*dpi));
 const page=options.background==='white'?'#ffffff':'#e4eff8',small=W<250;
 const title=(options.title??doc.title).trim().slice(0,120)||t('Building instructions');
 const pdf=new PdfDocument({title,producer:'CrispCAD'});
 const meshOf=(ids:readonly string[],style:(id:string)=>RasterMesh['style']):RasterMesh[]=>ids.flatMap(id=>{const m=byId.get(id);return m&&m.indices.length?[{id,positions:m.positions,indices:m.indices,color:m.color,style:style(id)}]:[];});
 const picture=(ids:readonly string[],style:(id:string)=>RasterMesh['style'],w:number,h:number,background:string,fit?:{min:number[];max:number[]},mmPerPixel?:number)=>{
  const width=px(w),height=px(h);
  return pdf.addImage({width,height,rgb:rasterize(meshOf(ids,style),view,{width,height,background,highlight:HIGHLIGHT,...(fit?{fit}:{}),...(mmPerPixel?{mmPerPixel}:{}),line:dpi>=200?2:1.4})});
 };
 const steps=booklet.steps,total=1+Math.max(1,Math.ceil(booklet.parts.length/24))+steps.length+1;let done=0;
 const tick=()=>options.progress?.(++done,total);
 const footer=(p:PdfPage,n:number)=>{p.text(10,H-6,title.slice(0,90),7,{color:MUTED});p.text(W-10,H-6,String(n),9,{bold:true,color:MUTED,align:'right'});};

 // Parts at one scale: the largest fits its cell; small parts are drawn larger, up to four times.
 const thumbW=small?16:20,thumbH=small?12:15,pixelsW=px(thumbW),pixelsH=px(thumbH);
 const rowBox=(row:BuildPartRow)=>meshBox(meshOf([row.bodies[0]],()=>'plain'));
 const fitScale=(box:{min:number[];max:number[]})=>{const e=screenExtent(boxCorners(box),view);return Math.max((e.maxU-e.minU)/(pixelsW*0.86),(e.maxV-e.minV)/(pixelsH*0.86),1e-6);};
 const scales=booklet.parts.map(r=>fitScale(rowBox(r))),largest=Math.max(...scales,1e-6);
 const thumbs=new Map<string,number>();
 booklet.parts.forEach((row,i)=>{const box=rowBox(row);if(!Number.isFinite(box.min[0]))return;thumbs.set(row.key,picture([row.bodies[0]],()=>'plain',thumbW,thumbH,BOX,box,Math.max(scales[i],largest/4)));});

 // Cover.
 let n=1;
 {
  const p=pdf.page(W,H);p.rect(0,0,W,H,page);
  p.text(12,small?20:26,fit(title,small?16:24,W-24),small?16:24,{bold:true});
  p.text(12,small?28:36,t('Building instructions'),small?10:13,{color:MUTED});
  const all=booklet.parts.flatMap(r=>r.bodies),count=booklet.parts.reduce((s,r)=>s+r.quantity,0);
  p.image(picture(all,()=>'plain',W-24,H-(small?62:78),page),12,small?34:44,W-24,H-(small?62:78));
  p.text(12,H-(small?20:24),t`${steps.length} steps · ${count} parts in ${booklet.parts.length} kinds`,small?9:11,{bold:true});
  const who=booklet.credits.filter(c=>c.kind==='model').flatMap(c=>c.authors);
  p.text(12,H-(small?14:17),[...(who.length?[t`Model by ${[...new Set(who)].slice(0,4).join(', ')}`]:[]),...(booklet.credits.some(c=>c.kind==='library')?[t('parts from the LDraw.org Parts Library')]:[]),t('credits on the last page')].join(' · ').slice(0,200),small?6.5:8,{color:MUTED});
  footer(p,n++);tick();
 }

 // Parts list.
 {
  const cellW=small?24:30,cellH=small?27:33,cols=Math.floor((W-20)/cellW),rows=Math.floor((H-34)/cellH),per=cols*rows;
  for(let start=0;start<Math.max(1,booklet.parts.length);start+=per){
   const p=pdf.page(W,H);p.rect(0,0,W,H,page);
   p.text(12,small?14:18,t('Parts'),small?13:18,{bold:true});
   p.text(W-12,small?14:18,t`${booklet.parts.reduce((s,r)=>s+r.quantity,0)} parts`,small?8:10,{color:MUTED,align:'right'});
   booklet.parts.slice(start,start+per).forEach((row,i)=>{
    const x=10+(i%cols)*cellW,y=(small?20:26)+Math.floor(i/cols)*cellH;
    p.rect(x+0.6,y,cellW-1.2,cellH-1.6,BOX,FRAME,1.6,0.2);
    const id=thumbs.get(row.key);if(id!==undefined)p.image(id,x+(cellW-thumbW)/2,y+1,thumbW,thumbH);
    p.text(x+2,y+thumbH+(small?4.2:5),`${row.quantity}×`,small?7:9,{bold:true});
    const label=[row.part??'',colourWords(row)].filter(Boolean).join(' ')||row.name;
    p.text(x+2,y+thumbH+(small?7.6:9.4),fit(label,small?4.5:5.5,cellW-3),small?4.5:5.5,{color:MUTED});
    if(row.part)p.text(x+2,y+thumbH+(small?10.4:13),fit(row.name,small?4.2:5,cellW-3),small?4.2:5,{color:MUTED});
   });
   footer(p,n++);tick();
  }
 }

 // Steps. The picture of a step is fitted to everything its model or sub-assembly will be, so it does not jump.
 const finalOf=new Map<string,string[]>();
 for(const s of steps)finalOf.set(s.sub?.id??'',[...s.drawn]);
 const fits=new Map([...finalOf].map(([k,ids])=>[k,meshBox(meshOf(ids,()=>'plain'))]));
 // Each step is fitted to what is built so far, zoomed in at most 2.2 times the finished model's picture,
 // and never zoomed in again once it zoomed out (the model only grows).
 const mmPer=(box:{min:number[];max:number[]},w:number,h:number)=>{const e=screenExtent(boxCorners(box),view);return Math.max((e.maxU-e.minU)/(px(w)*0.88),(e.maxV-e.minV)/(px(h)*0.88),1e-6);};
 const zoomed=new Map<string,number>();
 const subPictures=new Map<string,number>();
 for(const step of steps){
  const p=pdf.page(W,H);p.rect(0,0,W,H,page);
  const fresh=new Set(step.fresh),context=step.sub?.id??'';
  // Step number, then the parts box beside it.
  const numberSize=small?24:34;p.text(10,small?20:26,String(step.number),numberSize,{bold:true});
  let x0=10+textWidth(String(step.number),numberSize,true)+5,top=small?6:8;
  if(step.sub){const label=step.sub.count>1?`${step.sub.name}  ${step.sub.count}×`:step.sub.name;p.text(x0,small?10:12,t`Sub-assembly: ${label}`.slice(0,90),small?7:9,{bold:true,color:'#8a6400'});top+=small?6:7;}
  const cells=[...step.parts.map(row=>({kind:'part' as const,row})),...step.adds.map(a=>({kind:'sub' as const,a}))];
  const cellW=thumbW+4,cellH=thumbH+(small?6:8),cols=Math.max(1,Math.floor((W-x0-12)/cellW)),rows=Math.ceil(cells.length/cols);
  let pictureTop=small?26:34;
  if(cells.length){
   const boxW=Math.min(cells.length,cols)*cellW+3,boxH=rows*cellH+3;
   p.rect(x0,top,boxW,boxH,BOX,FRAME,2.4,0.35);
   cells.forEach((cell,i)=>{
    const x=x0+1.5+(i%cols)*cellW,y=top+1.5+Math.floor(i/cols)*cellH;
    if(cell.kind==='part'){const id=thumbs.get(cell.row.key);if(id!==undefined)p.image(id,x+2,y,thumbW,thumbH);p.text(x+2,y+thumbH+(small?4:5),`${cell.row.quantity}×`,small?7:9,{bold:true});}
    else{
     let id=subPictures.get(cell.a.id);
     if(id===undefined){const ids=steps.filter(s=>s.sub?.id===cell.a.id).at(-1)?.drawn??[];id=picture(ids,()=>'plain',thumbW,thumbH,BOX);subPictures.set(cell.a.id,id);}
     p.image(id,x+2,y,thumbW,thumbH);p.text(x+2,y+thumbH+(small?4:5),`${cell.a.count}×`,small?7:9,{bold:true});
    }
   });
   pictureTop=Math.max(pictureTop,top+boxH+3);
  }
  const pictureH=H-pictureTop-10,pictureW=W-20;
  const fresh3=(id:string)=>fresh.has(id)?'new' as const:'old' as const;
  const [w,h]=step.sub?[pictureW-4,pictureH-4]:[pictureW,pictureH],box=meshBox(meshOf(step.drawn,()=>'plain')),whole=fits.get(context);
  const scale=Number.isFinite(box.min[0])&&whole&&Number.isFinite(whole.min[0])?Math.max(mmPer(box,w,h),mmPer(whole,w,h)/2.2,zoomed.get(context)??0):undefined;
  if(scale)zoomed.set(context,scale);
  if(step.sub){
   p.rect(10,pictureTop,pictureW,pictureH,SUB,SUB_FRAME,3,0.5);
   p.image(picture(step.drawn,fresh3,w,h,SUB,box,scale),12,pictureTop+2,w,h);
  }else p.image(picture(step.drawn,fresh3,w,h,page,box,scale),10,pictureTop,w,h);
  footer(p,n++);tick();
 }

 // Credits: everything the model is made of, by whom, under which licence.
 {
  let p=pdf.page(W,H);p.rect(0,0,W,H,page);
  const size=small?6.5:8,lead=size*0.42,width=W-24;let y=small?16:20;
  p.text(12,y,t('Credits'),small?13:18,{bold:true});y+=small?7:10;
  const write=(text:string,bold=false,extra=0)=>{for(const line of wrapText(text,size,width,bold)){if(y>H-14){footer(p,n++);p=pdf.page(W,H);p.rect(0,0,W,H,page);y=small?14:18;}p.text(12,y,line,size,{bold});y+=lead;}y+=extra;};
  for(const c of booklet.credits){
   if(c.kind==='model')write(t`Model: ${c.title}`,true);
   else write(t`Parts: ${c.title}`,true);
   if(c.authors.length)write(t`Authors: ${c.authors.join(', ')}`);
   write(t`Licence: ${c.licence}${c.source?` · ${c.source}`:''}`,false,lead*0.8);
  }
  if(!booklet.credits.length)write(t('No credits are recorded for these bodies: they are your own, or their licence was not recorded (File › Source and licence…).'),false,lead);
  if(booklet.credits.some(c=>c.kind==='library'))write(t('The parts were converted from LDraw files to meshes by CrispCAD (welded, closed where open); the pictures are drawn from those meshes.'),false,lead*0.8);
  for(const line of booklet.obligations)write(line);
  if(booklet.nonCommercial.length)write(t`For non-commercial use only: ${booklet.nonCommercial.join(', ')}.`,true);
  // The trademark notice where LEGO®-compatible library parts are in the booklet.
  if(booklet.credits.some(c=>c.kind==='library')){y+=lead;write(bookletTrademarkNote());}
  write(t('Made with CrispCAD.'));
  footer(p,n++);tick();
 }
 return {pdf:pdf.bytes(),pages:pdf.pages.length,booklet};
}
function fit(text:string,size:number,width:number){
 if(textWidth(text,size)<=width)return text;
 let cut=text.length;while(cut>1&&textWidth(text.slice(0,cut)+'…',size)>width)cut--;
 return text.slice(0,cut)+'…';
}
export type {BookletStep};
