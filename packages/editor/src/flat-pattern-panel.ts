// SPDX-License-Identifier: BSD-3-Clause
// The flat pattern beside the model: contour and bend lines, the bend table, what overlaps. It follows the
// model; a bend chosen in the drawing or the table is marked on the bent part, and one chosen there is marked here.
// For cutting it writes the DXF: the contour only, or with the bend lines on layers of their own.
import {bendOrderLines,parseSheetCommand,runSheetCommand,sheetFeatures,t} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import type {CadSession,ExactCommandFile,ExactCommandHost,FlatPatternReport,ManufacturingMark} from '@brickwright/cad-core';

export interface FlatPatternPanelOptions {
 readonly session:CadSession;
 exact():ExactCommandHost;
 saveFile(file:ExactCommandFile):Promise<void>;
 /** Mark lines on the bent part, in red where it is wrong; null takes the mark away. */
 mark(mark:ManufacturingMark|null,problem?:boolean):void;
 /** Open the tool of a flange or bend. */
 change(feature:string):void;
 say(text:string):void;
 /** The user's word that a non-commercial source is used that way. */
 withConfirmation<T>(run:(confirmed:{nonCommercial?:boolean})=>Promise<T>):Promise<T|undefined>;
}
const shown=(value:number,digits=2)=>String(Number(value.toFixed(digits)));
/** What lies on each other in the flat, in one sentence. */
export const overlapText=(names:readonly [string,string])=>names[0]===names[1]?t`Parts of ${names[0]} lie on each other in the flat. They cannot be cut from one sheet.`:t`${names[0]} and ${names[1]} lie on each other in the flat. They cannot be cut from one sheet.`;
export function mountFlatPatternPanel(parent:HTMLElement,options:FlatPatternPanelOptions){
 const {session}=options,ns='http://www.w3.org/2000/svg';
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text='')=>{const e=document.createElement(tag);if(className)e.className=className;if(text)e.textContent=text;return e;};
 const panel=el('section','flat-pattern');panel.hidden=true;panel.setAttribute('role','region');panel.setAttribute('aria-label',t('Flat pattern'));
 const head=el('div','flat-pattern-head'),title=el('h2','',t('Flat pattern')),size=el('p','flat-pattern-size'),shut=iconButton('Close',t('Close flat pattern'),undefined,'dialog-close');head.append(title,size,shut);
 const drawing=document.createElementNS(ns,'svg');drawing.setAttribute('class','flat-pattern-drawing');drawing.setAttribute('role','img');
 const state=el('p','hint'),problem=el('p','flat-pattern-problem');state.setAttribute('role','status');problem.setAttribute('role','alert');
 const table=el('table'),body=el('tbody'),cutting=el('div','flat-pattern-cutting'),cut=el('button','primary',t('For cutting (DXF)')),lines=el('button','',t('DXF with bend lines'));cut.type=lines.type='button';
 const kerfWrap=el('label','flat-pattern-kerf'),kerfLabel=el('span','',t('Kerf (mm)')),kerfInput=el('input');kerfInput.type='text';kerfInput.inputMode='decimal';kerfInput.placeholder='0';kerfInput.setAttribute('aria-label',t('Laser kerf width (mm)'));kerfWrap.title=t('Width of the laser cut: expands outer contours and shrinks holes by half the kerf in the DXF');kerfWrap.append(kerfLabel,kerfInput);
 let kerfMm=0;
 kerfInput.onchange=()=>{const text=kerfInput.value.trim().replace(',','.');const v=text?Number(text):0;if(!Number.isFinite(v)||v<0||v>5){kerfInput.setAttribute('aria-invalid','true');return;}kerfInput.removeAttribute('aria-invalid');kerfMm=v;};
 cut.title=t('The contour only');lines.title=t('Bend lines on the layers BEND_UP and BEND_DOWN. Do not cut along those.');cutting.append(kerfWrap,cut,lines);
 const header=el('tr'),stepHead=el('th','',t('Step'));stepHead.title=t('Checked: each bend from the flat without the part running into itself');for(const name of [t('Bend'),t('Angle'),t('Radius'),t('K'),t('Allowance')])header.append(el('th','',name));header.append(stepHead);
 const orderNote=el('p','flat-pattern-order');const thead=el('thead');thead.append(header);table.append(thead,body);
 // For cutting stays in view at the bottom of the panel, also when the table is long.
 // An imported part carries no K-factor (STEP has none): it is asked for here, and used for the flat and the DXF.
 const kRow=el('label','flat-pattern-k'),kName=el('span','',t('K-factor of the imported bends (STEP does not carry it)')),kInput=el('input');kInput.type='text';kInput.inputMode='decimal';kInput.placeholder='0.44';kRow.append(kName,kInput);kRow.hidden=true;
 let kFactor:number|'din6935'|undefined;
 kInput.onchange=()=>{const text=kInput.value.trim().replace(',','.');const value=/^din\s*6935$/i.test(text)?'din6935' as const:text?Number(text):undefined;
  if(value!==undefined&&value!=='din6935'&&!(value>=0&&value<=1)){kInput.setAttribute('aria-invalid','true');return;}kInput.removeAttribute('aria-invalid');kFactor=value;key=undefined;void read();};
 panel.append(head,drawing,state,problem,kRow,table,orderNote,cutting);parent.append(panel);
 let root:string|undefined,report:FlatPatternReport|undefined,chosen:number|undefined,ticket=0,reading:AbortController|undefined,key:unknown;
 const bendsAt=(index:number)=>[...panel.querySelectorAll<Element>(`[data-bend="${index}"]`)];
 function choose(index:number|undefined,inView=true){
  for(const item of panel.querySelectorAll('[data-bend]'))item.toggleAttribute('data-chosen',false);
  chosen=index;if(index!==undefined)for(const item of bendsAt(index)){item.toggleAttribute('data-chosen',true);}
  if(inView)showMarks();
 }
 /** On the bent part: the chosen bend, and in red what lies on each other in the flat. */
 function showMarks(){
  const lines=chosen===undefined?[]:report?.bends[chosen]?.marks??[],triangles=report?.overlaps.flatMap(o=>o.marks??[])??[];
  options.mark(lines.length||triangles.length?{lines,triangles,points:[]}:null,triangles.length>0);
 }
 function draw(flat:FlatPatternReport){
  const [w,h]=flat.size,edge=Math.max(w,h)*.04;drawing.replaceChildren();drawing.setAttribute('viewBox',`${-edge} ${-h-edge} ${w+2*edge} ${h+2*edge}`);
  drawing.setAttribute('aria-label',t`Contour ${shown(w)} × ${shown(h)} mm with ${flat.bends.length} bend lines`);
  const path=document.createElementNS(ns,'path');path.setAttribute('class','flat-pattern-outline');
  path.setAttribute('d',flat.outline.map(line=>{let d='';for(let i=0;i<line.length;i+=2)d+=`${i?'L':'M'}${line[i].toFixed(4)} ${(-line[i+1]).toFixed(4)}`;return d;}).join(''));drawing.append(path);
  flat.bends.forEach((bend,i)=>{
   const [[x1,y1],[x2,y2]]=bend.line,group=document.createElementNS(ns,'g');group.dataset.bend=String(i);group.setAttribute('class',`flat-pattern-bend ${bend.direction}`);
   for(const name of ['flat-pattern-target','flat-pattern-line']){const line=document.createElementNS(ns,'line');line.setAttribute('class',name);for(const [k,v] of [['x1',x1],['y1',-y1],['x2',x2],['y2',-y2]] as const)line.setAttribute(k,String(v));group.append(line);}
   group.onclick=()=>choose(chosen===i?undefined:i);drawing.append(group);
  });
  body.replaceChildren(...flat.bends.map((bend,i)=>{
   const row=el('tr');row.dataset.bend=String(i);const name=el('td'),pick=el('button','',`${bend.name??t`Bend ${i+1}`} ${bend.direction==='up'?'↑':'↓'}`);pick.type='button';pick.title=bend.direction==='up'?t('Bend up'):t('Bend down');
   pick.onclick=()=>choose(chosen===i?undefined:i);pick.ondblclick=()=>{if(bend.feature)options.change(bend.feature);};name.append(pick);
   const k=el('td','',shown(bend.kFactor,3));k.title=bend.kSource==='din6935'?t('DIN 6935'):bend.kSource==='assumed'?t('assumed, the body carries none'):'';if(bend.kSource==='assumed')k.textContent+=' *';
   const step=flat.order?.steps?.indexOf(i)??-1,stepCell=el('td','',step>=0?String(step+1):'');stepCell.hidden=!flat.order?.steps;
   row.append(name,el('td','',`${shown(bend.angle)}°`),el('td','',shown(bend.radius)),k,el('td','',shown(bend.allowance,3)),stepCell);return row;
  }));
  size.textContent=t`${shown(w,3)} × ${shown(h,3)} mm, ${shown(flat.thickness)} mm thick`;
  const clashes=new Set(flat.overlaps.flatMap(o=>o.features));flat.bends.forEach((bend,i)=>{for(const item of bendsAt(i))item.toggleAttribute('data-clash',clashes.has(bend.feature));});
  problem.textContent=flat.overlaps.map(({names})=>overlapText(names)).join(' ');problem.hidden=!problem.textContent;
  table.hidden=!flat.bends.length;stepHead.hidden=!flat.order?.steps;orderNote.textContent=bendOrderLines(flat).map(line=>line.trim()).join(' ');orderNote.hidden=!orderNote.textContent;orderNote.toggleAttribute('data-blocked',!!flat.order&&!flat.order.steps);kRow.hidden=!flat.bends.some(bend=>bend.kSource==="assumed")&&kFactor===undefined;cut.disabled=lines.disabled=flat.overlaps.length>0;
 }
 const target=()=>{const {document:doc,selection}=session.state,picked=selection.filter(id=>doc.roots.includes(id)&&sheetFeatures(doc,id).length),sheets=doc.roots.filter(id=>sheetFeatures(doc,id).length);return picked[0]??(root&&sheets.includes(root)?root:sheets[0]);};
 async function read(){
  if(panel.hidden)return;
  const id=target(),node=id&&session.state.document.nodes[id];if(node===key&&id===root)return;
  root=id;key=node;reading?.abort();const mine=++ticket;
  if(!id){report=undefined;drawing.replaceChildren();body.replaceChildren();size.textContent='';problem.hidden=true;state.textContent=t('There is no sheet metal in this model.');cut.disabled=lines.disabled=true;choose(undefined);return;}
  state.textContent=t('Unfolding…');panel.dataset.state='reading';const controller=reading=new AbortController();
  try{
   const result=await options.exact().run({operation:'flat-pattern',document:session.state.document,bodies:[id],flat:{order:true,...(kFactor===undefined?{}:{kFactor})}},controller.signal);
   if(mine!==ticket)return;if(result.operation!=='flat-pattern')throw new Error(t('The exact kernel returned an unexpected result.'));
   const before=chosen===undefined?undefined:report?.bends[chosen]?.feature;report=result.bodies[0];draw(report);state.textContent='';panel.dataset.state='ready';
   const again=before===undefined?-1:report.bends.findIndex(bend=>bend.feature===before);choose(again<0?undefined:again);
  }catch(error){
   // The last drawing stays, marked as old, until a flat pattern is there again.
   if(mine!==ticket)return;state.textContent='';problem.textContent=error instanceof Error?error.message:String(error);problem.hidden=false;panel.dataset.state='failed';cut.disabled=lines.disabled=true;key=undefined;
  }
 }
 async function save(bendLines:boolean){
  if(!root)return;
  try{await options.withConfirmation(async({nonCommercial})=>{
   const done=await runSheetCommand(session,options.exact(),parseSheetCommand(session,`flat ${JSON.stringify(root)} --dxf${bendLines?' --bend-lines':''}${kerfMm>0?` --kerf ${kerfMm}`:''}${nonCommercial?' --non-commercial':''}${kFactor!==undefined?` --k ${kFactor}`:''}`));
   if(done.file){await options.saveFile(done.file);options.say(t`Saved ${done.file.name}.`);}
  });}catch(error){problem.textContent=error instanceof Error?error.message:String(error);problem.hidden=false;}
 }
 cut.onclick=()=>void save(false);lines.onclick=()=>void save(true);
 const unsubscribe=session.subscribe(()=>void read());
 function hide(){if(panel.hidden)return;choose(undefined);panel.hidden=true;reading?.abort();ticket++;key=undefined;}
 shut.onclick=hide;panel.onkeydown=event=>{if(event.key==='Escape'){event.stopPropagation();hide();}};
 return {
  open(){panel.hidden=false;key=undefined;void read();},toggle(){if(panel.hidden)this.open();else hide();},
  get visible(){return !panel.hidden;},
  /** A feature chosen on the bent part. */
  select(feature:string|undefined){if(panel.hidden||!report)return;const index=feature===undefined?-1:report.bends.findIndex(bend=>bend.feature===feature);if((index<0?undefined:index)!==chosen)choose(index<0?undefined:index,false);},
  dispose(){unsubscribe();reading?.abort();panel.remove();},
 };
}
