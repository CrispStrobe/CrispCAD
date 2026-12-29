// SPDX-License-Identifier: BSD-3-Clause
import {assemblySectionJogLimit,drawingAssemblyAvailable,isAssemblyDrawingSource,drawingAnnotationLimit,drawingScales,drawingTitleBlockLimits,drawingSourceFor,evaluateExtrusion,isDrawingVertex,newId,resolveDrawingSource,t,validDrawingPosition} from '@brickwright/cad-core';
import type {CadSession,DrawingAnnotation,DrawingDimensionKind,DrawingInputs,DrawingScale,DrawingSectionJog,DrawingTitleBlock,SketchPoint} from '@brickwright/cad-core';
import type {AssemblyProjection} from './assembly-drawing.js';
import type {CadFile} from './index.js';
import {mountAssemblyEdgeControls} from './assembly-edge-controls.js';
import {mountDrawingDetailControls} from './drawing-detail-controls.js';
import {mountDrawingGdtControls} from './drawing-gdt-controls.js';
import {mountDrawingSetControls} from './drawing-set-controls.js';
import {layoutDrawingPages} from './drawing-layout.js';
import type {DrawingLayout} from './drawing-layout.js';
import {drawingArcPoints,placeDrawingAnnotation} from './drawing-annotation.js';
import {operationScalar} from './body-operation-panel.js';
import {exportDrawingPdf} from './drawing-pdf.js';
import {svgEllipseArc} from './drawing-conic.js';
import {exportDrawingSvg} from './drawing-svg.js';
import {exportDrawingDxf} from './drawing-dxf.js';
import {exportDrawingDwg} from './drawing-dwg-client.js';
import type {DxfVersion} from './drawing-dxf.js';
import {iconButton,actionFace} from './icons.js';

const element=<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string)=>{
 const el=document.createElement(tag);
 if(text!==undefined)el.textContent=text;
 return el;
};

function previewDrawing(layout:DrawingLayout,assembly:boolean) {
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox',`0 0 ${layout.width} ${layout.height}`);
 svg.setAttribute('aria-label',t('Drawing preview'));
 svg.setAttribute('role','img');
 const addPath=(stroke:string,d:string)=>{
  const path=document.createElementNS(ns,'path');
  path.setAttribute('d',d);
  path.setAttribute('class','drawing-'+stroke);
  svg.append(path);
 };
 const projected=new Map<string,string[]>();
 for(const {points,stroke,closed} of layout.paths){
  const d=points.map(([x,y],i)=>(i?'L ':'M ')+x+' '+(layout.height-y)).join(' ')+(closed?' Z':'');
  if(assembly&&(stroke==='visible'||stroke==='hidden')){
   const group=projected.get(stroke);
   if(group)group.push(d);
   else projected.set(stroke,[d]);
  }else addPath(stroke,d);
 }
 for(const [stroke,paths] of projected)addPath(stroke,paths.join(' '));
 for(const {center:[x,y],radius,arc,hidden,thin,centerline} of layout.circles){
  if(arc){
   // An arc of an exact edge: counter-clockwise on paper, so clockwise in the flipped SVG.
   const at=(a:number)=>(x+radius*Math.cos(a))+' '+(layout.height-y-radius*Math.sin(a));
   const end=arc.start+arc.sweep,large=Math.abs(arc.sweep)>Math.PI?1:0,sweepFlag=arc.sweep>0?0:1;
   addPath(centerline?'centerline':hidden?'hidden':thin?'thread':'visible','M '+at(arc.start)+' A '+radius+' '+radius+' 0 '+large+' '+sweepFlag+' '+at(end));
   continue;
  }
  const circle=document.createElementNS(ns,'circle');
  circle.setAttribute('cx',String(x));circle.setAttribute('cy',String(layout.height-y));circle.setAttribute('r',String(radius));
  circle.setAttribute('class',centerline?'drawing-centerline':hidden?'drawing-hidden':thin?'drawing-thread':'drawing-visible');svg.append(circle);
 }
 for(const ellipse of layout.ellipses??[]){
  const {rx,ry,rotation,point}=svgEllipseArc(ellipse,layout.height);
  const full=ellipse.sweep>=2*Math.PI-1e-9,half=ellipse.start+Math.PI,end=ellipse.start+ellipse.sweep;
  const arc=(t:number,large:number)=>' A '+rx+' '+ry+' '+rotation+' '+large+' 0 '+point(t).join(' ');
  // Counter-clockwise on paper is clockwise in the flipped SVG (sweep flag 0); a full ellipse is two halves.
  addPath(ellipse.hidden?'hidden':'visible','M '+point(ellipse.start).join(' ')+(full?arc(half,0)+arc(ellipse.start,0):arc(end,ellipse.sweep>Math.PI?1:0)));
 }
 for(const {x,y,size,text,angle} of layout.texts){
  const label=document.createElementNS(ns,'text');
  label.setAttribute('x',String(x));label.setAttribute('y',String(layout.height-y));
  if(angle)label.setAttribute('transform',`rotate(${-angle} ${x} ${layout.height-y})`);
  label.setAttribute('font-size',String(size));label.textContent=text;svg.append(label);
 }
 return svg;
}

/** How the assembly is projected: from the display meshes, or (`exact`) from the exact B-rep. */
export type AssemblyProjectionOptions={exact?:boolean};
export function mountDrawingPanel(parent:HTMLElement,session:CadSession,projectAssembly:(sheets:readonly DrawingInputs[],options?:AssemblyProjectionOptions)=>Promise<AssemblyProjection|undefined>,onExport?: (file:CadFile)=>void|Promise<void>){
 // A view preference of this editor (not saved with the model): assembly sheets use exact edges.
 let exactEdges=false,lastDxfVersion:DxfVersion='R2000',exportFocus=false;
 const dialog=element('dialog');dialog.className='sketch-dialog drawing-dialog';
 dialog.setAttribute('aria-label',t('Drawing sheet'));parent.append(dialog);
 dialog.addEventListener('keydown',event=>event.stopPropagation());
 let refresh:(()=>void)|undefined;
 const unsubscribe=session.subscribe(()=>{if(dialog.open)refresh?.();});
 return {
  /** `exact` (assembly sheets): switch "Exact edges (B-rep)" on or off before the sheet opens. */
  /** `gdt` (exact assembly sheets): start placing a datum or a tolerance frame once the sheet is laid out. */
  open(options:({featureId:string}|{sheetId:string}|{assembly:true;exact?:boolean})&{export?:boolean;gdt?:'datum'|'tolerance'}){
   if('assembly' in options&&options.exact!==undefined)exactEdges=options.exact;
   exportFocus=!!options.export;
   const doc=session.state.document;
   const saved='sheetId' in options?doc.drawings?.find(sheet=>sheet.id===options.sheetId):undefined;
   const initial='featureId' in options?drawingSourceFor(doc,options.featureId):saved?.source;
   const assembly='assembly' in options||isAssemblyDrawingSource(initial);
   const part=isAssemblyDrawingSource(initial)?undefined:initial;
   if(!assembly&&!part)throw new Error(t('Choose an available drawing source.'));
   dialog.replaceChildren();
   const name=assembly?doc.title:doc.sketches?.[part!.sketchId]?.name??t('Drawing sheet');
   const title=element('input');title.maxLength=80;title.value=saved?.title??name.trim().slice(0,80);
   const source=element('select');
   const scale=element('select');
   for(const ratio of drawingScales)scale.add(new Option(ratio,ratio));
   scale.value=saved?.scale??(assembly?'1:2':'1:1');
   const hidden=element('input');hidden.type='checkbox';hidden.checked=saved?.hiddenLines??true;
   const zones=element('input');zones.type='checkbox';zones.checked=!!saved?.zones;
   const form=element('div');form.className='drawing-form';
   const label=(text:string,control:HTMLInputElement|HTMLSelectElement,parent:HTMLElement=form)=>{
    control.setAttribute('aria-label',t(text));
    const field=element('label',t(text));field.append(control);parent.append(field);
   };
   label('Sheet title',title);if(!assembly)label('Drawing source',source);label('Drawing scale',scale);label('Show hidden lines',hidden);label('Zone grid (ISO 5457)',zones);
   const titleBlockForm=element('details');
   titleBlockForm.className='drawing-dimensions';
   titleBlockForm.append(element('summary',t('Title block')));
   const titleBlockInputs={
    number:element('input'),revision:element('input'),drawnBy:element('input')
   };
   const titleBlockLabels={number:'Drawing number',revision:'Revision',drawnBy:'Drawn by'};
   const titleBlockKeys=Object.keys(titleBlockInputs) as (keyof DrawingTitleBlock)[];
   for(const key of titleBlockKeys){
    const input=titleBlockInputs[key];
    input.maxLength=drawingTitleBlockLimits[key];
    input.value=saved?.titleBlock?.[key]??'';
    label(titleBlockLabels[key],input,titleBlockForm);
   }
   form.append(titleBlockForm);
   const partsList=element('input'),previewPage=element('select');
   partsList.type='checkbox';partsList.checked=saved?.partsList??false;
   const holeTable=element('input');holeTable.type='checkbox';holeTable.checked=!!saved?.holeTable;
   const bendTable=element('input');bendTable.type='checkbox';bendTable.checked=!!saved?.bendTable;
   // A saved sheet keeps its own choice (document version 48); a new one starts from this editor's.
   const exactInput=element('input');exactInput.type='checkbox';exactInput.checked=saved?!!saved.exactEdges:exactEdges;
   const autoInput=element('input');autoInput.type='checkbox';autoInput.checked=saved?!!saved.autoDimensions:true;
   const explodeSelect=element('select');
   if(assembly){
    label('Exact edges (B-rep)',exactInput);
    exactInput.title=t('Draw edges, silhouettes and circles from the exact B-rep. Loads the exact kernel; bodies it cannot build are drawn from their mesh and named on the sheet.');
    label('Automatic dimensions',autoInput);
    autoInput.title=t('Overall size, hole positions, hole callouts, diameters and radii from the exact B-rep, placed where they do not overlap.');
    label('Include parts list',partsList);
    label('Hole table',holeTable);holeTable.title=t('A page with the place, size and depth of every round hole, and its label in the views. Loads the exact kernel.');
    label('Bend table',bendTable);bendTable.title=t('A page with the bends of each sheet-metal body, and their order where it was checked. Loads the exact kernel.');
    explodeSelect.add(new Option(t('Assembled'),''));
    for(const view of session.state.document.assembly?.views??[])explodeSelect.add(new Option(view.name,view.id));
    explodeSelect.value=saved?.explode?.view??'';
    if(session.state.document.assembly?.views?.length)label('Exploded view',explodeSelect);
    label('Preview page',previewPage);
    previewPage.parentElement!.hidden=true;
   }
   const section=element('input');section.type='checkbox';section.checked=!!saved?.section;section.disabled=assembly&&!saved?.section;
   const axis=element('select');
   axis.add(new Option(assembly?t('World X'):t('Sketch X'),'u'));
   axis.add(new Option(assembly?t('World Y'):t('Sketch Y'),'v'));
   axis.value=saved?.section?.axis??'v';
   const position=element('input');position.type='text';position.maxLength=160;
   position.value=String(saved?.section?.position??'0');
   label('Show section A-A',section);
   label('Section axis',axis);label('Section position (mm)',position);
   const offset=element('input');offset.type='checkbox';offset.checked=!!saved?.section?.jog;
   const secondPosition=element('input'),jogAt=element('input');
   secondPosition.maxLength=jogAt.maxLength=160;
   secondPosition.value=String(saved?.section?.jog?.position??'');
   jogAt.value=String(saved?.section?.jog?.at??'');
   label('Offset section',offset);
   label('Second section position (mm)',secondPosition);
   label('Jog at (mm)',jogAt);
   const jogHint=element('small');
   form.append(jogHint);
   const extraJogs=element('div'),addJog=iconButton('Add',t('Add jog'));
   extraJogs.className='drawing-jog-list';
   const jogRows:{at:HTMLInputElement;position:HTMLInputElement;remove:HTMLButtonElement}[]=[];
   const updateJogRows=()=>{
    for(const [i,row] of jogRows.entries()){
     const number=i+2;
     const relabel=(input:HTMLInputElement,label:string)=>{
      input.setAttribute('aria-label',label);
      input.parentElement!.firstChild!.textContent=label;
     };
     relabel(row.at,t`Jog ${number} at (mm)`);
     relabel(row.position,t`Position after jog ${number} (mm)`);
     row.remove.title=t`Remove jog ${number}`;row.remove.setAttribute('aria-label',row.remove.title);
    }
    addJog.disabled=jogRows.length>=assemblySectionJogLimit-1;
   };
   const appendJog=(jog?:DrawingSectionJog)=>{
    const row=element('div'),at=element('input'),position=element('input'),remove=iconButton('Delete','');
    at.maxLength=position.maxLength=160;
    at.value=String(jog?.at??'');
    position.value=String(jog?.position??'');
    label('Jog at (mm)',at,row);label('Section position (mm)',position,row);
    row.append(remove);extraJogs.append(row);
    const controls={at,position,remove};
    jogRows.push(controls);
    at.oninput=position.oninput=()=>render();
    remove.onclick=()=>{
     jogRows.splice(jogRows.indexOf(controls),1);
     row.remove();updateJogRows();render();
     addJog.focus();
    };
    updateJogRows();
    return at;
   };
   if(assembly){
    form.append(extraJogs,addJog);
    for(const jog of saved?.section?.additionalJogs??[])appendJog(jog);
    addJog.onclick=()=>{
     const at=appendJog();
     render();at.focus();
    };
   }
   const detailControls=assembly?mountDrawingDetailControls(form,saved,exactInput,section,label):undefined;
   const annotations=structuredClone(saved?.annotations??[]),edgeDimensions=structuredClone(saved?.edgeDimensions??[]);
   const dimensionSets=structuredClone(saved?.dimensionSets??[]);
   const curveDimensions=structuredClone(saved?.curveDimensions??[]),distanceDimensions=structuredClone(saved?.distanceDimensions??[]);
   const datums=structuredClone(saved?.datums??[]),tolerances=structuredClone(saved?.tolerances??[]);
   const edgePanel=element('details');edgePanel.className='drawing-dimensions';
   const gdtPanel=element('details');gdtPanel.className='drawing-dimensions drawing-gdt';
   const dimensions=element('details');dimensions.className='drawing-dimensions';
   const setPanel=element('details');
   dimensions.append(element('summary',t('Drawing dimensions')));
   const labels:Record<DrawingDimensionKind,string>={
    'linear-x':t('Horizontal dimension'),'linear-y':t('Vertical dimension'),
    aligned:t('Aligned dimension'),diameter:t('Diameter dimension'),
    radius:t('Radius dimension'),'arc-length':t('Arc length dimension')
   };
   const kind=element('select');
   for(const [value,name] of Object.entries(labels))kind.add(new Option(name,value));
   const from=element('select'),to=element('select');
   const paperX=element('input'),paperY=element('input');
   for(const input of [paperX,paperY]){input.type='number';input.step='.1';}
   paperX.value='70';paperY.value='120';
   label('Dimension type',kind,dimensions);
   label('First dimension anchor',from,dimensions);label('Second dimension anchor',to,dimensions);
   label('Paper X (mm)',paperX,dimensions);label('Paper Y (mm)',paperY,dimensions);
   const pick=element('button',t('Pick dimension position'));
   const add=element('button');actionFace(add,'Add',t('Add dimension'));
   const list=element('ul');list.className='drawing-dimension-list';
   dimensions.append(pick,add,list);form.append(assembly?edgePanel:dimensions);
   if(!assembly)form.append(setPanel);
   if(assembly)form.append(gdtPanel);
   const heading=element('header');
   const close=iconButton('Close',t('Close drawing'),undefined,'dialog-close');
   close.onclick=()=>dialog.close();heading.append(element('h2',t('Drawing sheet')),close);
   const preview=element('div');preview.className='drawing-preview';
   const status=element('p');status.setAttribute('role','status');status.setAttribute('aria-label',t('Drawing status'));
   const footer=element('footer');
   const save=element('button',t('Save drawing sheet'));save.className='primary';
   const pdf=element('button',t('Export drawing PDF'));
   const svgButton=element('button',t('Export drawing SVG')),dxfButton=element('button',t('Export drawing DXF'));
   svgButton.title=t('The drawing views as an SVG file in millimetres, at actual size.');
   dxfButton.title=t('The drawing views as a DXF file in paper millimetres: arcs, circles and ellipses as DXF entities, one layer per line type.');
   const dwgButton=element('button',t('Export drawing DWG'));
   dwgButton.title=t('The drawing views as a DWG file (AutoCAD 2018) in paper millimetres, with the DXF export\'s layers, entities and dimensions.');
   const dxfVersion=element('select');
   dxfVersion.add(new Option(t('DXF R2000 (ellipses as ELLIPSE)'),'R2000'));
   dxfVersion.add(new Option(t('DXF R12 (ellipses as polylines)'),'R12'));
   dxfVersion.value=lastDxfVersion;
   if(onExport)label('DXF version',dxfVersion);
   const remove=iconButton('Delete',t('Remove drawing sheet'));
   footer.append(status);
   if(saved)footer.append(remove);
   if(onExport)footer.append(pdf,svgButton,dxfButton,dwgButton);
   footer.append(save);
   const body=element('div');body.className='drawing-body';body.append(preview,form);
   dialog.append(heading,body,footer);
   let choice=part?.featureId??'',lastRevision=-1,renderTicket=0;
   const listSources=()=>{
    if(!part)return;
    const current=session.state.document;
    const valid=Object.values(current.nodes).flatMap(node=>{
     const ref=drawingSourceFor(current,node.id);
     return ref?[{ref,name:current.sketches![ref.sketchId].name+' · '+node.name}]:[];
    });
    source.replaceChildren(...valid.map(({ref,name})=>new Option(name,ref.featureId)));
    const initialMissing=choice===part.featureId&&!resolveDrawingSource(current,part);
    if(initialMissing||!valid.some(item=>item.ref.featureId===choice)){
     source.add(new Option(t('Unavailable drawing source'),''),0);source.value='';
    }else source.value=choice;
   };
   let centerAutomatically=!saved?.section;
   let assemblyBounds:AssemblyProjection|undefined;
   const centerCut=()=>{
    if(assembly){
     if(!assemblyBounds)return;
     const coordinate=axis.value==='u'?0:1;
     const top=assemblyBounds.views[0];
     const span=coordinate===0?top.width:top.height;
     position.value=String(Number((assemblyBounds.origin[coordinate]+span/2).toFixed(6)));
     return;
    }
    const current=session.state.document,ref=drawingSourceFor(current,source.value);
    if(!ref)return;
    const resolved=resolveDrawingSource(current,ref)!;
    const coordinate=axis.value==='u'?0:1;
    const values=evaluateExtrusion(resolved.node,current).contour.map(point=>point[coordinate]);
    position.value=String(Number(((Math.min(...values)+Math.max(...values))/2).toFixed(6)));
   };
   const read=():DrawingInputs=>{
    const current=session.state.document;
    if(!title.value.trim())throw new Error(t('Enter a drawing sheet title.'));
    const titleBlock:DrawingTitleBlock={};
    for(const key of titleBlockKeys){
     const value=titleBlockInputs[key].value.trim();
     if(value)titleBlock[key]=value;
    }
    const settings={title:title.value.trim(),scale:scale.value as DrawingScale,hiddenLines:hidden.checked,
     ...(Object.keys(titleBlock).length?{titleBlock}:{}),...(zones.checked?{zones:true as const}:{})};
    const cut=operationScalar(position),second=operationScalar(secondPosition),at=operationScalar(jogAt);
    if(section.checked&&cut==='')throw new Error(t('Enter a section position in millimetres.'));
    const useJog=section.checked&&offset.checked;
    if(useJog&&(second===''||at===''))throw new Error(t('Enter the second section position and the jog coordinate.'));
    const additionalJogs=useJog?jogRows.map((row,i)=>{
     const at=operationScalar(row.at),position=operationScalar(row.position);
     if(at===''||position==='')throw new Error(t`Enter the coordinate and cut position for jog ${i+2}.`);
     return {at,position};
    }):[];
    const cuttingPlane=section.checked?{section:{
     axis:axis.value==='u'?'u' as const:'v' as const,position:cut,
     ...(useJog?{jog:{at,position:second}}:{}),...(additionalJogs.length?{additionalJogs}:{})
    }}:{};
    if(assembly){
     if(!drawingAssemblyAvailable(current))throw new Error(t('Add a solid body to draw the assembly.'));
     const exactChoice=exactInput.checked?{exactEdges:true as const,...(autoInput.checked?{autoDimensions:true as const}:{})}:{};
     if((datums.length||tolerances.length)&&!exactInput.checked)throw new Error(t('Datums and tolerances attach to exact faces and edges. Turn on Exact edges (B-rep), or remove them.'));
     const gdt={...(datums.length?{datums}:{}),...(tolerances.length?{tolerances}:{})};
     return {...settings,source:{kind:'assembly'},...cuttingPlane,...(partsList.checked?{partsList:true}:{}),...(bendTable.checked?{bendTable:true as const}:{}),...(holeTable.checked?{holeTable:true as const}:{}),...exactChoice,...detailControls?.read(),...(explodeSelect.value?{explode:{view:explodeSelect.value,factor:1}}:{}),
      ...(edgeDimensions.length?{edgeDimensions}:{}),...(curveDimensions.length?{curveDimensions}:{}),...(distanceDimensions.length?{distanceDimensions}:{}),...gdt};
    }
    const ref=drawingSourceFor(current,source.value);
    if(!ref)throw new Error(t('Drawing source unavailable. Choose another sketch extrusion.'));
    return {...settings,source:ref,...cuttingPlane,
     ...(annotations.length?{annotations}:{}),...(dimensionSets.length?{dimensionSets}:{})};
   };
   let layout:DrawingLayout|undefined,pages:DrawingLayout[]=[];
   const showPreview=()=>{
    const index=Number(previewPage.value),page=pages[index];
    preview.replaceChildren();
    if(page)preview.append(previewDrawing(page,assembly&&index===0));
   };
   previewPage.onchange=()=>{stopDetailPick();edgeControls?.reset();gdtControls?.reset();showPreview();edgeControls?.refresh();gdtControls?.refresh();};
   let picking=false,editing:string|undefined;
   const setPicking=(active:boolean)=>{
    picking=active;
    preview.classList.toggle('picking',active);
    pick.setAttribute('aria-pressed',String(active));
   };
   const stopDetailPick=()=>{
    detailControls?.pick.setAttribute('aria-pressed','false');
    preview.classList.remove('picking-detail');
   };
   const singleAnchor=()=>['diameter','radius','arc-length'].includes(kind.value);
   const highlightAnchors=()=>{
    const svg=preview.querySelector('svg');
    svg?.querySelectorAll('.drawing-vertex-marker,.drawing-arc-marker').forEach(marker=>marker.remove());
    if(!dimensions.open||!svg||!layout)return;
    const selected=new Set([from.value,singleAnchor()?'':to.value]);
    for(const anchor of layout.anchors){
     if(!selected.has(anchor.id))continue;
     if(anchor.arc&&anchor.radius!==undefined){
      const arc=drawingArcPoints(anchor.point,anchor.radius*layout.factor,anchor.arc.start,anchor.arc.sweep);
      const marker=document.createElementNS(svg.namespaceURI,'path');
      marker.setAttribute('class','drawing-arc-marker');
      marker.setAttribute('d',arc.map(([x,y],i)=>(i?'L ':'M ')+x+' '+(layout!.height-y)).join(' '));
      svg.append(marker);
      continue;
     }
     if(!isDrawingVertex(anchor.id))continue;
     const [x,y]=anchor.point,row=layout.height-y;
     const marker=document.createElementNS(svg.namespaceURI,'path');
     marker.setAttribute('class','drawing-vertex-marker');
     marker.setAttribute('d',`M ${x-1.7} ${row} L ${x} ${row-1.7} L ${x+1.7} ${row} L ${x} ${row+1.7} Z`);
     svg.append(marker);
    }
   };
   const refreshDimensions=()=>{
    const curved=singleAnchor();
    const anchors=layout?.anchors??[];
    const previousFrom=from.value,previousTo=to.value;
    const points=anchors.filter(anchor=>!anchor.arc);
    const eligible=kind.value==='arc-length'?anchors.filter(anchor=>anchor.arc)
     :kind.value==='radius'?anchors.filter(anchor=>anchor.radius!==undefined)
     :kind.value==='diameter'?points.filter(anchor=>anchor.radius!==undefined):points;
    from.replaceChildren(...eligible.map(anchor=>new Option(anchor.label,anchor.id)));
    to.replaceChildren(...points.map(anchor=>new Option(anchor.label,anchor.id)));
    if([...from.options].some(option=>option.value===previousFrom))from.value=previousFrom;
    if([...to.options].some(option=>option.value===previousTo))to.value=previousTo;
    else if(to.options.length>1)to.selectedIndex=1;
    to.parentElement!.hidden=curved;
    add.disabled=!layout||!from.options.length||(!editing&&annotations.length>=drawingAnnotationLimit);
    actionFace(add,editing?undefined:'Add',t(editing?'Apply dimension':'Add dimension'));
    pick.disabled=!layout;
    list.replaceChildren();
    for(const [i,item] of annotations.entries()){
     const row=element('li');
     const invalid=layout?.annotationIssues.includes(item.id);
     const edit=iconButton('Edit',t`Edit dimension ${i+1}`);
     const remove=iconButton('Delete',t`Remove dimension ${i+1}`);
     if(invalid)row.append(element('small',t('Anchor unavailable')));
     edit.onclick=()=>{
      editing=item.id;kind.value=item.kind;refreshDimensions();
      from.value=item.from;to.value=item.to??'';
      paperX.value=String(item.at[0]);paperY.value=String(item.at[1]);
      highlightAnchors();
     };
     remove.onclick=()=>{
      annotations.splice(i,1);
      if(editing===item.id)editing=undefined;
      render();
     };
     row.append(element('span',labels[item.kind]),edit,remove);list.append(row);
    }
    highlightAnchors();
   };
   const render=()=>{
    edgeControls?.reset();gdtControls?.reset();stopDetailPick();
    detailControls?.sync();
    if(detailControls)detailControls.pick.disabled=true;
    axis.parentElement!.hidden=position.parentElement!.hidden=!section.checked;
    offset.parentElement!.hidden=!section.checked;
    secondPosition.parentElement!.hidden=jogAt.parentElement!.hidden=jogHint.hidden=!section.checked||!offset.checked;
    const across=assembly?(axis.value==='u'?t('World Y'):t('World X')):(axis.value==='u'?t('Sketch Y'):t('Sketch X'));
    extraJogs.hidden=addJog.hidden=!section.checked||!offset.checked;
    jogHint.textContent=jogRows.length?t`Enter jog coordinates along ${across} in increasing order.`:
     t`The jog switches to the second cut at this coordinate along ${across}.`;
    preview.replaceChildren();layout=undefined;pages=[];status.textContent='';
    edgeControls?.refresh();gdtControls?.refresh();
    previewPage.disabled=true;
    save.disabled=pdf.disabled=svgButton.disabled=dxfButton.disabled=dwgButton.disabled=true;
    const ticket=++renderTicket,current=session.state.document;
    const show=(draft:DrawingInputs,projection?:AssemblyProjection)=>{
     if(projection){
      assemblyBounds=projection;
      section.disabled=false;
      if(centerAutomatically&&!draft.section)centerCut();
     }
     let detailError:string|undefined;
     try{pages=layoutDrawingPages(current,draft,projection);}
     catch(error){
      if(!draft.detail)throw error;
      // Keep the parent views available for picking a replacement crop while Save is disabled.
      const {detail,...parent}=draft;
      pages=layoutDrawingPages(current,parent,projection);
      detailError=error instanceof Error?error.message:String(error);
     }
     layout=pages[0];
     if(assembly){
      const selection=Number(previewPage.value);
      previewPage.replaceChildren(new Option(t('Drawing views'),'0'),
       ...pages.slice(1).map((page,index)=>new Option(page.sheetLabel??t`Parts list ${index+1} of ${pages.length-1}`,String(index+1))));
      previewPage.value=String(selection<pages.length?selection:0);
      previewPage.parentElement!.hidden=pages.length<2;
      previewPage.disabled=false;
     }
     showPreview();
     if(detailControls)detailControls.pick.disabled=!detailControls.canPick(layout);
     edgeControls?.refresh();gdtControls?.refresh();
     save.disabled=detailError!==undefined;
     pdf.disabled=svgButton.disabled=dxfButton.disabled=dwgButton.disabled=save.disabled||!!layout.annotationIssues.length;
     status.textContent=detailError??(layout.annotationIssues.length?t('Repair or remove unavailable drawing dimensions before exporting.'):
      layout.annotationNames?t('Check the marked entries: they were saved in an older version with face numbers that can change.'):layout.annotationWarnings?.length?t('Check the marked dimensions: the body has changed, and their edges are known only by their end points.'):'');
     gdtControls?.refresh();gdtControls?.startPending();
    };
    const report=(error:unknown)=>{status.textContent=error instanceof Error?error.message:String(error);};
    try{
     const draft=read();
     if(assembly){
      status.textContent=exactInput.checked?t('Projecting assembly from exact edges…'):t('Projecting assembly…');
      const active=()=>dialog.open&&dialog.firstChild===heading&&ticket===renderTicket&&session.state.document===current;
      void projectAssembly([draft],{exact:exactInput.checked}).then(projection=>{if(active()&&projection)show(draft,projection);}).catch(error=>{if(active())report(error);});
     }else show(draft);
    }catch(error){report(error);}
    if(!assembly){refreshDimensions();setControls?.refresh();}
    if(!layout&&picking)setPicking(false);
    if(!layout)setControls?.stop();
   };
   kind.onchange=refreshDimensions;
   from.onchange=to.onchange=dimensions.ontoggle=highlightAnchors;
   add.onclick=()=>{
    if(!layout)return;
    const at:SketchPoint=[Number(paperX.value),Number(paperY.value)];
    if(!validDrawingPosition(...at)){
     status.textContent=t('Pick a position inside the drawing area.');
     return;
    }
    const source=read().source;
    if(isAssemblyDrawingSource(source))return;
    const next:DrawingAnnotation={id:editing??newId(),sketchId:source.sketchId,
     kind:kind.value as DrawingDimensionKind,from:from.value,at,
     ...(singleAnchor()?{}:{to:to.value})};
    if(!placeDrawingAnnotation(next,source.sketchId,layout.anchors,layout.factor)){
     status.textContent=singleAnchor()?t('Choose an available curve.')
      :next.kind==='aligned'?t('Choose two anchors at different positions.')
      :t('Choose anchors that have a measurable distance along the selected axis.');
     return;
    }
    if(editing)annotations[annotations.findIndex(item=>item.id===editing)]=next;
    else annotations.push(next);
    editing=undefined;
    setPicking(false);render();
   };
   pick.onclick=()=>{
    setPicking(!picking);
    if(picking)status.textContent=t('Click or tap the sheet to choose the dimension position.');
    else render();
   };
   if(detailControls){
    detailControls.bind(()=>layout,render);
    const prompt=t('Click or tap inside the selected view to choose the detail center.');
    detailControls.pick.onclick=()=>{
     if(preview.classList.contains('picking-detail')){stopDetailPick();status.textContent='';return;}
     edgeControls?.reset();gdtControls?.reset();
     previewPage.value='0';showPreview();
     preview.classList.add('picking-detail');
     detailControls.pick.setAttribute('aria-pressed','true');
     status.textContent=prompt;
     preview.scrollIntoView({block:'nearest'});
    };
    form.addEventListener('focusin',event=>{
     if(event.target!==detailControls.pick&&preview.classList.contains('picking-detail')){
      stopDetailPick();status.textContent='';
     }
    });
    preview.addEventListener('pointerup',event=>{
     if(!preview.classList.contains('picking-detail')||!layout||event.button!==0)return;
     const matrix=preview.querySelector('svg')?.getScreenCTM();
     if(!matrix)return;
     event.stopImmediatePropagation();
     const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
     if(detailControls.pickAt(point.x,layout.height-point.y,layout))render();
     else status.textContent=prompt;
    },true);
   }
   preview.onpointerup=event=>{
    if(!(picking||setControls?.picking)||!layout||event.button!==0)return;
    const matrix=preview.querySelector('svg')?.getScreenCTM();
    if(!matrix)return;
    const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    const x=Number(point.x.toFixed(2)),y=Number((layout.height-point.y).toFixed(2));
    if(setControls?.picking){setControls.pickAt(x,y);return;}
    if(!validDrawingPosition(x,y)){
     status.textContent=t('Pick a position inside the drawing area.');
     return;
    }
    paperX.value=String(x);paperY.value=String(y);setPicking(false);render();
   };
   refresh=()=>{
    const current=session.state;
    if(current.document.id!==doc.id||(saved&&!current.document.drawings?.some(sheet=>sheet.id===saved.id))){
     dialog.close();return;
    }
    if(current.revision===lastRevision)return;
    lastRevision=current.revision;
    listSources();if(centerAutomatically)centerCut();render();
   };
   source.onchange=()=>{choice=source.value;if(centerAutomatically)centerCut();render();};
   axis.onchange=()=>{if(centerAutomatically)centerCut();render();};
   position.oninput=()=>{centerAutomatically=false;render();};
   section.onchange=offset.onchange=render;
   secondPosition.oninput=jogAt.oninput=render;
   title.oninput=scale.onchange=hidden.onchange=zones.onchange=partsList.onchange=bendTable.onchange=holeTable.onchange=explodeSelect.onchange=render;
   const updateAuto=()=>{autoInput.disabled=!exactInput.checked;};updateAuto();
   exactInput.onchange=()=>{exactEdges=exactInput.checked;updateAuto();render();};
   autoInput.onchange=render;
   dxfVersion.onchange=()=>{lastDxfVersion=dxfVersion.value as DxfVersion;};
   for(const input of Object.values(titleBlockInputs))input.oninput=render;
   save.onclick=()=>{
    try{session.saveDrawingSheet(read(),saved?.id);dialog.close();}
    catch(error){status.textContent=error instanceof Error?error.message:String(error);}
   };
   remove.onclick=()=>{if(saved){session.removeDrawingSheet(saved.id);if(dialog.open)dialog.close();}};
   pdf.onclick=async()=>{
    if(!layout||layout.annotationIssues.length||!onExport)return;
    pdf.disabled=true;
    try{await onExport(exportDrawingPdf(layout,read().title,pages.slice(1)));}
    catch(error){if(dialog.open)status.textContent=error instanceof Error?error.message:String(error);}
    finally{pdf.disabled=!layout||!!layout.annotationIssues.length;}
   };
   const exportFile=async(button:HTMLButtonElement,make:(page:DrawingLayout,title:string)=>CadFile|Promise<CadFile>)=>{
    if(!layout||layout.annotationIssues.length||!onExport)return;
    button.disabled=true;
    try{await onExport(await make(layout,read().title));}
    catch(error){if(dialog.open)status.textContent=error instanceof Error?error.message:String(error);}
    finally{button.disabled=!layout||!!layout.annotationIssues.length;}
   };
   svgButton.onclick=()=>exportFile(svgButton,exportDrawingSvg);
   dxfButton.onclick=()=>exportFile(dxfButton,(page,title)=>exportDrawingDxf(page,title,dxfVersion.value as DxfVersion));
   // DWG is written in a worker; closing the dialog abandons it.
   dwgButton.onclick=()=>{const writing=new AbortController();dialog.addEventListener('close',()=>writing.abort(new Error(t('DWG export was cancelled.'))),{once:true});return exportFile(dwgButton,(page,title)=>exportDrawingDwg(page,title,writing.signal));};
   const edgeControls=assembly?mountAssemblyEdgeControls(edgePanel,preview,status,edgeDimensions,curveDimensions,distanceDimensions,
    ()=>session.state.document,()=>layout,()=>{previewPage.value='0';showPreview();},render):undefined;
   const gdtControls=assembly?mountDrawingGdtControls(gdtPanel,preview,status,datums,tolerances,
    ()=>session.state.document,()=>layout,()=>{previewPage.value='0';showPreview();},render):undefined;
   if(options.gdt)gdtControls?.begin(options.gdt);
   const setControls=assembly?undefined:mountDrawingSetControls(setPanel,preview,status,dimensionSets,()=>layout,
    ()=>{const ref=drawingSourceFor(session.state.document,source.value);return ref?.sketchId;},render);
   setPicking(false);refresh();dialog.showModal();
   // Opened to export: the export controls in view.
   if(exportFocus&&onExport){dxfVersion.scrollIntoView({block:'nearest'});pdf.focus({preventScroll:true});}
  },
  /** Whether assembly sheets are projected from exact edges (this editor's choice in the dialog). */
  get exactEdges(){return exactEdges;},
  dispose(){unsubscribe();dialog.close();dialog.remove();}
 };
}
