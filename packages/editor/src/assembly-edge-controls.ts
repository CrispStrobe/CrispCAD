// SPDX-License-Identifier: BSD-3-Clause
// Dimensions on the edges and circles of an assembly sheet, in the drawing dialog: choose a type, tap
// what to measure (a distance takes two), then tap where the dimension goes. When several lines lie
// under one tap (a bore inside its recess), "Selected feature" lists them all, nearest first. Touch
// first: no keyboard is needed, and every control is at least 44 px high.
import {confirmDimension,drawingAnnotationLimit,newId,t,validDrawingPosition} from '@brickwright/cad-core';
import type {AssemblyCurveDimension,AssemblyDistanceDimension,AssemblyEdgeDimension,CadDocument,EdgeIdentity,SketchPoint} from '@brickwright/cad-core';
import {drawingAssemblyAnchors} from './assembly-distance-dimension.js';
import type {PickableAnchor} from './assembly-distance-dimension.js';
import type {DrawingLayout} from './drawing-page.js';
import {iconButton,toolIcon} from './icons.js';

type DimensionKind='aligned'|'linear-x'|'linear-y'|AssemblyCurveDimension['kind'];
const axisOf=(kind:DimensionKind)=>kind==='linear-x'?'x' as const:kind==='linear-y'?'y' as const:undefined;

/** The anchors a kind of dimension takes whose drawn line passes within `tolerance` (paper mm), nearest first. */
export function pickDrawingAnchors(anchors:readonly PickableAnchor[],point:SketchPoint,tolerance:number):PickableAnchor[]{
 const distance=(anchor:PickableAnchor)=>Math.min(...anchor.visible.map(([a,b])=>{
  const dx=b[0]-a[0],dy=b[1]-a[1],span=dx*dx+dy*dy;
  const along=span?Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/span)):0;
  return Math.hypot(point[0]-a[0]-along*dx,point[1]-a[1]-along*dy);
 }));
 return anchors.map(anchor=>({anchor,distance:distance(anchor)})).filter(item=>item.distance<tolerance)
  .sort((a,b)=>a.distance-b.distance).map(item=>item.anchor);
}

export function mountAssemblyEdgeControls(
 panel:HTMLDetailsElement,preview:HTMLElement,status:HTMLElement,dimensions:AssemblyEdgeDimension[],
 curves:AssemblyCurveDimension[],distances:AssemblyDistanceDimension[],current:()=>CadDocument,layout:()=>DrawingLayout|undefined,showDrawing:()=>void,render:()=>void
){
 const title=document.createElement('summary'),add=document.createElement('button'),list=document.createElement('ul');
 const field=document.createElement('label'),type=document.createElement('select');
 const featureField=document.createElement('label'),feature=document.createElement('select');
 panel.classList.add('drawing-features');
 title.textContent=t('Model edge dimensions');
 add.classList.add('icon-button');add.append(toolIcon('Add')!);add.title=t('Add edge dimension');add.setAttribute('aria-label',add.title);
 field.textContent=t('Model edge dimension type');
 type.setAttribute('aria-label',t('Model edge dimension type'));
 featureField.textContent=t('Selected feature');
 feature.setAttribute('aria-label',t('Selected feature'));
 const names:Record<DimensionKind,string>={aligned:t('Projected edge length'),'linear-x':t('Horizontal distance'),'linear-y':t('Vertical distance'),
  radius:t('Radius dimension'),diameter:t('Diameter dimension'),'arc-length':t('Arc length dimension')};
 for(const [kind,name] of Object.entries(names))type.add(new Option(name,kind));
 field.append(type);featureField.append(feature);
 list.className='drawing-dimension-list';
 panel.append(title,field,featureField,add,list);
 /** `picked`: what is measured so far; `candidates`: everything under the last tap. */
 let picking=false,picked:PickableAnchor[]=[],candidates:PickableAnchor[]=[],editing:string|undefined;
 const mode=()=>type.value as DimensionKind,wanted=()=>axisOf(mode())?2:1;

 function eligible(kind:DimensionKind):PickableAnchor[]{
  const page=layout();
  if(!page)return [];
  const axis=axisOf(kind),anchors=drawingAssemblyAnchors(page,current());
  return axis?anchors.filter(anchor=>anchor.axes.includes(axis)):kind==='aligned'?anchors.filter(anchor=>anchor.endpoints)
   :anchors.filter(anchor=>anchor.curveKinds?.includes(kind as AssemblyCurveDimension['kind']));
 }
 function mark(){
  preview.querySelectorAll('.drawing-model-edge-marker').forEach(marker=>marker.remove());
  const page=layout(),svg=preview.querySelector('svg');
  if(!page||!svg)return;
  for(const anchor of picked){
   const marker=document.createElementNS(svg.namespaceURI,'path');
   marker.setAttribute('class','drawing-model-edge-marker');
   marker.setAttribute('d',anchor.visible.map(segment=>
    segment.map(([x,y],i)=>(i?'L ':'M ')+x+' '+(page.height-y)).join(' ')).join(' '));
   svg.append(marker);
  }
 }
 function showChoice(){
  feature.replaceChildren(...candidates.slice(0,24).map(anchor=>new Option(anchor.label,anchor.id)));
  if(candidates.length)feature.value=picked.at(-1)!.id;
  featureField.hidden=!candidates.length;
 }
 function reset(){
  picking=false;picked=[];candidates=[];editing=undefined;
  add.setAttribute('aria-pressed','false');
  preview.classList.remove('picking');
  mark();showChoice();
 }
 const prompt=(kind:DimensionKind)=>kind==='aligned'?t('Select a visible model edge in the drawing views.'):
  axisOf(kind)?(picked.length?t('Now select the second edge or circle in the same view.'):t('Select the first edge or circle to measure from.')):
  t('Select a visible circle or arc in a face-on drawing view.');
 function announce(){
  const anchor=picked.at(-1)!,kind=mode(),name=current().nodes[anchor.bodyId].name;
  status.textContent=picked.length<wanted()?t`Selected ${anchor.label}. Now select the second edge or circle in the same view.`:
   axisOf(kind)?t`Selected ${anchor.label}. Pick where to place the distance.`:
   kind==='aligned'?t`Selected edge on ${name}. Pick where to place its projected length.`:
   t`Selected curve on ${name}. Pick where to place its dimension.`;
 }
 function start(kind:DimensionKind,id?:string){
  if(!layout())return;
  reset();editing=id;picking=true;type.value=kind;
  add.setAttribute('aria-pressed','true');
  showDrawing();
  preview.classList.add('picking');
  preview.scrollIntoView({block:'nearest'});
  status.textContent=prompt(kind);
 }
 add.onclick=()=>{if(picking){reset();refresh();}else start(mode());};
 type.onchange=()=>{reset();refresh();};
 feature.onchange=()=>{
  const anchor=candidates.find(item=>item.id===feature.value);
  if(!anchor||!picked.length)return;
  picked[picked.length-1]=anchor;mark();announce();
 };
 preview.addEventListener('pointerup',event=>{
  const page=layout(),svg=preview.querySelector('svg');
  if(!picking||!page||!svg||event.button!==0)return;
  const inverse=svg.getScreenCTM()?.inverse();
  if(!inverse)return;
  const tapped=new DOMPoint(event.clientX,event.clientY).matrixTransform(inverse);
  const point:SketchPoint=[tapped.x,page.height-tapped.y],kind=mode(),axis=axisOf(kind);
  if(picked.length<wanted()){
   const first=picked[0],found=pickDrawingAnchors(eligible(kind),point,3).filter(anchor=>!first||anchor.view===first.view&&anchor.id!==first.id);
   if(!found.length){status.textContent=prompt(kind);return;}
   candidates=found;picked.push(found[0]);
   mark();showChoice();announce();
   return;
  }
  const at=point.map(value=>Number(value.toFixed(2))) as SketchPoint;
  if(!validDrawingPosition(...at)){status.textContent=t('Pick a position inside the drawing area.');return;}
  const id=editing??newId(),[from,to]=picked;
  if(axis){
   const along=page.factor*Math.abs(midpoint(from,axis)-midpoint(to,axis));
   if(along<1e-6){status.textContent=t('Choose anchors that have a measurable distance along the selected axis.');return;}
   store(distances,{id,view:from.view,axis,from:from.distance,to:to.distance,at});
  }else if(kind==='aligned')store(dimensions,{id,bodyId:from.bodyId,view:from.view,at,endpoints:from.endpoints!,...from.identity});
  else store(curves,{id,bodyId:from.bodyId,view:from.view,source:from.source!,at,kind:kind as AssemblyCurveDimension['kind']});
  reset();
  render();
 });
 /** The model coordinate of an anchor along a sheet direction. */
 const midpoint=(anchor:PickableAnchor,axis:'x'|'y')=>anchor.world[0][axis==='x'?(anchor.view===2?1:0):(anchor.view===0?1:2)];
 function store<T extends {id:string}>(items:T[],dimension:T){
  if(editing)items[items.findIndex(item=>item.id===editing)]=dimension;
  else items.push(dimension);
 }
 function refresh(){
  const page=layout(),allowed=new Map((Object.keys(names) as DimensionKind[]).map(kind=>[kind,eligible(kind).length>=(axisOf(kind)?2:1)]));
  for(const option of type.options)option.disabled=!allowed.get(option.value as DimensionKind);
  if(!allowed.get(mode())&&allowed.get('aligned'))type.value='aligned';
  const total=dimensions.length+curves.length+distances.length;
  add.disabled=!allowed.get(mode())||total>=drawingAnnotationLimit;
  list.replaceChildren();
  const show=(id:string,kind:DimensionKind,i:number,removeItem:()=>void)=>{
   const row=document.createElement('li'),remove=iconButton('Delete',t`Remove edge dimension ${i+1}`);
   const replace=iconButton('Edit',kind==='aligned'?t`Edit edge dimension ${i+1}`:axisOf(kind)?t`Edit distance ${i+1} · ${names[kind]}`:t`Edit curve dimension ${i+1} · ${names[kind]}`);
   replace.disabled=!allowed.get(kind);
   replace.onclick=()=>start(kind,id);
   remove.textContent='×';
   remove.setAttribute('aria-label',t`Remove edge dimension ${i+1}`);
   remove.onclick=()=>{removeItem();render();};
   if(page?.annotationIssues.includes(id)){
    const warning=document.createElement('small');
    warning.textContent=t('Anchor unavailable');
    row.append(warning);
   }
   if(page?.annotationWarnings?.includes(id)){
    const warning=document.createElement('small'),keep=document.createElement('button');
    warning.textContent=page.annotationNames?.[id]?t('Saved in an older version with face numbers that can change; check that this is the edge you chose.'):t('The body has changed; check that this is still the edge you chose.');
    keep.textContent=t`Keep dimension ${i+1}`;
    keep.onclick=()=>{
     confirmDimension(current(),{edges:dimensions,curves,distances},id,page?.annotationNames?.[id]);
     render();
    };
    row.append(warning,keep);
   }
   row.append(replace,remove);
   list.append(row);
  };
  dimensions.forEach((item,i)=>show(item.id,'aligned',i,()=>dimensions.splice(i,1)));
  curves.forEach((item,i)=>show(item.id,item.kind,dimensions.length+i,()=>curves.splice(i,1)));
  distances.forEach((item,i)=>show(item.id,item.axis==='x'?'linear-x':'linear-y',dimensions.length+curves.length+i,()=>distances.splice(i,1)));
  status.textContent=page?.annotationIssues.length?t('Repair or remove unavailable drawing dimensions before exporting.'):
   page?.annotationNames?t('Check the marked entries: they were saved in an older version with face numbers that can change.'):page?.annotationWarnings?.length?t('Check the marked dimensions: the body has changed, and their edges are known only by their end points.'):'';
 }
 reset();
 return {reset,refresh};
}
