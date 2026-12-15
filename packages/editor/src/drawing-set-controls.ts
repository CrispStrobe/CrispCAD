// SPDX-License-Identifier: BSD-3-Clause
// Ordinate and baseline dimension sets in the drawing dialog (part sheets, document version 55):
// choose the set type and axis, the origin anchor and the anchors to measure (a checkbox each), then
// type or tap where the set goes. Touch first: every control is at least 44 px high.
import {dimensionSetRefusal,drawingDimensionSetAnchorLimit,drawingDimensionSetLimit,newId,t,validDrawingPosition} from '@brickwright/cad-core';
import type {DrawingDimensionSet,DrawingDimensionSetKind} from '@brickwright/cad-core';
import type {DrawingLayout} from './drawing-page.js';
import {placeDrawingDimensionSet} from './drawing-dimension-set.js';
import {iconButton,actionFace} from './icons.js';

export function mountDrawingSetControls(panel:HTMLDetailsElement,preview:HTMLElement,status:HTMLElement,sets:DrawingDimensionSet[],
 layout:()=>DrawingLayout|undefined,sketchId:()=>string|undefined,render:()=>void){
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
 const field=(text:string,control:HTMLSelectElement|HTMLInputElement)=>{const label=el('label',text);control.setAttribute('aria-label',text);label.append(control);return label;};
 const names:Record<DrawingDimensionSetKind,string>={ordinate:t('Ordinate set'),baseline:t('Baseline set')};
 const kind=el('select'),axis=el('select'),origin=el('select'),paperX=el('input'),paperY=el('input');
 for(const [value,name] of Object.entries(names))kind.add(new Option(name,value));
 axis.add(new Option(t('Along paper X'),'x'));axis.add(new Option(t('Along paper Y'),'y'));
 for(const input of [paperX,paperY]){input.type='number';input.step='.1';input.inputMode='decimal';}
 const anchorList=el('fieldset');anchorList.className='drawing-set-anchors';
 const legend=el('legend',t('Anchors to measure'));
 const pick=el('button',t('Pick set position')),add=el('button'),list=el('ul');
 list.className='drawing-dimension-list';
 panel.className='drawing-dimensions drawing-sets';
 panel.append(el('summary',t('Dimension sets')),field(t('Set type'),kind),field(t('Set axis'),axis),field(t('Set origin anchor'),origin),anchorList,
  field(t('Set position X (mm)'),paperX),field(t('Set position Y (mm)'),paperY),pick,add,list);
 let picking=false,editing:string|undefined,placed=false;
 const checked=new Set<string>();

 const points=()=>(layout()?.anchors??[]).filter(anchor=>!anchor.arc);
 /** A position clear of the face-on view: above its anchors for a set along X, right of them along Y. */
 function suggest(){
  const anchors=points();
  if(placed||!anchors.length)return;
  const xs=anchors.map(anchor=>anchor.point[0]),ys=anchors.map(anchor=>anchor.point[1]);
  const at:[number,number]=axis.value==='x'?[Math.min(...xs),Math.min(176,Math.max(...ys)+10)]:[Math.min(265,Math.max(...xs)+10),Math.min(...ys)];
  paperX.value=String(Number(at[0].toFixed(1)));paperY.value=String(Number(at[1].toFixed(1)));
 }
 function setPicking(active:boolean){
  picking=active;
  preview.classList.toggle('picking',active);
  pick.setAttribute('aria-pressed',String(active));
 }
 function markers(){
  const svg=preview.querySelector('svg'),page=layout();
  svg?.querySelectorAll('.drawing-set-marker').forEach(marker=>marker.remove());
  if(!panel.open||!svg||!page)return;
  for(const anchor of page.anchors){
   const isOrigin=anchor.id===origin.value;
   if(anchor.arc||(!isOrigin&&!checked.has(anchor.id)))continue;
   const [x,y]=anchor.point,row=page.height-y,size=isOrigin?2.2:1.7;
   const marker=document.createElementNS(svg.namespaceURI,'path');
   marker.setAttribute('class','drawing-set-marker'+(isOrigin?' drawing-set-origin':''));
   marker.setAttribute('d',isOrigin?`M ${x-size} ${row-size} H ${x+size} V ${row+size} H ${x-size} Z`:`M ${x-size} ${row} L ${x} ${row-size} L ${x+size} ${row} L ${x} ${row+size} Z`);
   svg.append(marker);
  }
 }
 function listAnchors(){
  const anchors=points(),previous=origin.value;
  origin.replaceChildren(...anchors.map(anchor=>new Option(anchor.label,anchor.id)));
  if(anchors.some(anchor=>anchor.id===previous))origin.value=previous;
  // Only anchors still on the sheet stay chosen; the origin is never measured from itself.
  for(const id of [...checked])if(!anchors.some(anchor=>anchor.id===id)||id===origin.value)checked.delete(id);
  anchorList.replaceChildren(legend);
  for(const anchor of anchors){
   if(anchor.id===origin.value)continue;
   const box=el('input');box.type='checkbox';box.checked=checked.has(anchor.id);
   box.disabled=!box.checked&&checked.size>=drawingDimensionSetAnchorLimit;
   const label=el('label');label.className='drawing-set-anchor';label.append(box,anchor.label);
   box.onchange=()=>{if(box.checked)checked.add(anchor.id);else checked.delete(anchor.id);listAnchors();};
   anchorList.append(label);
  }
  add.disabled=!layout()||!checked.size||(!editing&&sets.length>=drawingDimensionSetLimit);
  markers();
 }
 function refresh(){
  const page=layout();
  suggest();
  actionFace(add,editing?undefined:'Add',t(editing?'Apply dimension set':'Add dimension set'));
  pick.disabled=!page;
  listAnchors();
  list.replaceChildren();
  for(const [i,item] of sets.entries()){
   const row=el('li'),edit=iconButton('Edit',t`Edit dimension set ${i+1}`),remove=iconButton('Delete',t`Remove dimension set ${i+1}`);
   if(page?.annotationIssues.includes(item.id))row.append(el('small',t('Anchor unavailable')));
   edit.onclick=()=>{
    editing=item.id;placed=true;kind.value=item.kind;axis.value=item.axis;
    // The origin first, so the list of anchors to measure leaves it out.
    origin.value=item.origin;checked.clear();for(const id of item.anchors)checked.add(id);
    paperX.value=String(item.at[0]);paperY.value=String(item.at[1]);
    refresh();
   };
   remove.onclick=()=>{
    sets.splice(i,1);
    if(editing===item.id)editing=undefined;
    render();
   };
   row.append(el('span',names[item.kind]),edit,remove);list.append(row);
  }
 }
 origin.onchange=()=>listAnchors();
 axis.onchange=()=>{suggest();};
 panel.addEventListener('toggle',markers);
 paperX.oninput=paperY.oninput=()=>{placed=true;};
 add.onclick=()=>{
  const page=layout(),sketch=sketchId();
  if(!page||!sketch)return;
  const at:[number,number]=[Number(paperX.value),Number(paperY.value)];
  if(!validDrawingPosition(...at)){status.textContent=t('Pick a position inside the drawing area.');return;}
  // The command layer writes the same fields in the same order (drawing-sheet-commands.ts).
  const anchors=points().map(anchor=>anchor.id).filter(id=>checked.has(id));
  const next:DrawingDimensionSet={id:editing??newId(),sketchId:sketch,kind:kind.value as DrawingDimensionSetKind,axis:axis.value==='y'?'y':'x',
   origin:origin.value,anchors,at};
  if(!placeDrawingDimensionSet(next,sketch,page.anchors,page.factor)){status.textContent=dimensionSetRefusal();return;}
  if(editing)sets[sets.findIndex(item=>item.id===editing)]=next;
  else sets.push(next);
  editing=undefined;checked.clear();
  setPicking(false);render();
 };
 pick.onclick=()=>{
  setPicking(!picking);
  if(picking)status.textContent=t('Click or tap the sheet to choose where the dimension set goes.');
  else render();
 };
 return {
  refresh,
  get picking(){return picking;},
  /** A tap on the sheet while picking: the set's position. */
  pickAt(x:number,y:number){
   if(!validDrawingPosition(x,y)){status.textContent=t('Pick a position inside the drawing area.');return;}
   paperX.value=String(x);paperY.value=String(y);placed=true;setPicking(false);render();
  },
  stop(){if(picking)setPicking(false);}
 };
}
