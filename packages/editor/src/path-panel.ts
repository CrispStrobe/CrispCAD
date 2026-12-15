// SPDX-License-Identifier: BSD-3-Clause
import {closePathProfile,evaluateSketch,newId,resolveSketchPath,sketchDxfLayerFields,t,trimSketchProfile,FeatureEvaluationError} from '@brickwright/cad-core';
import type {CadSession,FeatureScalar,PlanarSketch,SketchPathProfile,SketchPathSegmentConstraint,SketchPlane} from '@brickwright/cad-core';
import {formatSketchPoints,parseSketchOutline,parseSketchPoint} from './sketch-point-entry.js';
import {operationField} from './body-operation-panel.js';
import {mountDxfImportControls} from './dxf-import-controls.js';
import {exportSketchPathDxf} from './sketch-dxf.js';
import {exportSketchPathDwg} from './sketch-dwg-client.js';
import {iconButton} from './icons.js';

const element=<K extends keyof HTMLElementTagNameMap>(tag:K,value?:string)=>{
 const node=document.createElement(tag);
 if(value!==undefined)node.textContent=value;
 return node;
};
const scalar=(value:string):FeatureScalar=>Number.isFinite(Number(value))?Number(value):value;
const svgNS='http://www.w3.org/2000/svg';

export function mountPathPanel(parent:HTMLElement,session:CadSession,showObjects:()=>void,onExport?:(file:ReturnType<typeof exportSketchPathDxf>)=>void|Promise<void>){
 const dialog=element('dialog');
 dialog.className='sketch-dialog';
 dialog.setAttribute('aria-label',t('Sketch path'));
 dialog.addEventListener('keydown',event=>event.stopPropagation());
 parent.append(dialog);

 function open(id?:string){
  const {document:doc,revision}=session.state,existing=id?doc.sketches?.[id]:undefined;
  if(id&&existing?.profile.kind!=='path')throw new Error(t('Select an open sketch path'));
  const profile=existing?.profile.kind==='path'?existing.profile:undefined;
  const profileId=profile?.id??newId();
  let dxfLayer=sketchDxfLayerFields(profile),draftRevision=0;
  let vertexIds=profile?.vertexIds,anchors=profile?.anchors,segmentConstraints=profile?.segmentConstraints;
  dialog.replaceChildren();

  const header=element('header'),close=iconButton('Close',t('Close path editor'),undefined,'dialog-close');
  close.onclick=()=>dialog.close();
  header.append(element('h2',t('Sketch path')),close);

  const preview=element('div');
  preview.className='sketch-preview path-preview';
  preview.setAttribute('aria-label',t('Open path preview'));
  const fields=element('div');
  fields.className='sketch-fields';
  const name=element('input'),plane=element('select'),points=element('textarea');
  name.value=existing?.name??t('Sketch path');
  for(const axis of ['XY','XZ','YZ'])plane.add(new Option(axis,axis));
  plane.value=typeof existing?.plane==='string'?existing.plane:'XY';
  points.rows=6;
  points.maxLength=65536;
  points.spellcheck=false;
  points.value=profile?formatSketchPoints(profile.points,profile.bulges,profile.dxfWidths).join('\n'):'0, 0\n30, 0\n30, 20';
  fields.append(operationField(t('Sketch name'),name).label,operationField(t('Sketch plane'),plane).label,
   operationField(t('Path points X, Y (mm)'),points).label);
  points.title=t('Enter one point per line. Use @dX, dY for a relative point. Add a third value for an arc bulge on the outgoing edge.');

  const widthHint=element('small',t('DXF widths use X, Y, bulge, start width, end width. The path preview follows the centerline.'));
  widthHint.hidden=true;
  fields.append(widthHint);

  const locks=element('details');
  locks.className='sketch-expressions';
  const vertex=element('select'),lockX=element('input'),lockY=element('input');
  const applyLock=element('button',t('Lock point')),removeLock=element('button',t('Unlock point'));
  locks.append(Object.assign(element('summary',t('Point locks')),{title:t('Fix a point with millimetres or a project parameter, such as width / 2. Unlock points before inserting, removing, or reordering rows.')}),
   operationField(t('Path point'),vertex).label,operationField(t('Locked X (mm)'),lockX).label,
   operationField(t('Locked Y (mm)'),lockY).label,applyLock,removeLock);
  const closureHint=element('small',t('Closing uses the current path geometry and clears its path constraints.'));
  fields.append(locks);

  const constraints=element('details');
  constraints.className='sketch-expressions';
  const segment=element('select'),distance=element('input'),direction=element('input');
  const applyConstraint=element('button',t('Constrain segment')),removeConstraint=iconButton('Delete',t('Remove segment constraint'));
  constraints.append(Object.assign(element('summary',t('Segment constraints')),{title:t('The first point drives the next. Set endpoint distance and direction from sketch +X, counterclockwise. Both fields accept parameters. Remove the constraints before inserting, removing, or reordering point rows.')}),
   operationField(t('Path segment'),segment).label,operationField(t('Endpoint distance (mm)'),distance).label,
   operationField(t('Direction (deg)'),direction).label,applyConstraint,removeConstraint);
  fields.append(constraints,closureHint);

  const trim=element('details');
  trim.className='sketch-expressions';
  const first=element('input'),second=element('input'),side=element('select');
  side.add(new Option(t('Left of line'),'left'));side.add(new Option(t('Right of line'),'right'));
  const trimButton=element('button',t('Trim path draft'));
  trim.append(Object.assign(element('summary',t('Trim by line')),{title:t('Choose two points and keep the left or right side looking from the first point to the second.')}),
   operationField(t('First trim point X, Y (mm)'),first).label,operationField(t('Second trim point X, Y (mm)'),second).label,
   operationField(t('Keep side'),side).label,trimButton);
  fields.append(trim);

  const dxf=element('details');
  dxf.className='sketch-expressions';
  const layer=element('small'),exportPath=element('button',t('Export path as DXF'));
  const exportDwg=element('button',t('Export path as DWG'));
  exportPath.type=exportDwg.type='button';
  let writingDwg=false,validPath=false;
  dxf.append(element('summary',t('DXF or DWG path')));
  fields.append(dxf);

  const body=element('div');
  body.className='sketch-body';
  body.append(preview,fields);
  const status=element('p');
  status.className='parameter-status';
  status.setAttribute('role','status');
  status.setAttribute('aria-label',t('Sketch status'));
  const save=element('button',t('Save path')),closePath=element('button',t('Close into outline'));
  save.className='primary';
  const footer=element('footer');
  footer.append(status,closePath,save);
  if(id){
   const remove=iconButton('Delete',t('Delete path'));
   remove.onclick=()=>change(()=>session.removeSketchPath(id));
   footer.insertBefore(remove,closePath);
  }
  dialog.append(header,body,footer);

  function read():PlanarSketch&{profile:SketchPathProfile}{
   return {version:1,id:id??'preview-path',name:name.value.trim(),plane:plane.value as SketchPlane,
    profile:{kind:'path',id:profileId,...parseSketchOutline(points.value.trim().split(/\r?\n/)),...dxfLayer,...(vertexIds?{vertexIds}:{}),...(anchors?{anchors}:{}),...(segmentConstraints?{segmentConstraints}:{})}};
  }
  function report(error:unknown){
   status.textContent=error instanceof FeatureEvaluationError?error.diagnostic.message:error instanceof Error?error.message:String(error);
  }
  function writePath(next:SketchPathProfile){
   points.value=formatSketchPoints(next.points,next.bulges,next.dxfWidths).join('\n');
   vertexIds=next.vertexIds;
   anchors=next.anchors;segmentConstraints=next.segmentConstraints;
  }
  function updateLockFields(){
   const index=vertex.selectedIndex,anchor=anchors?.find(item=>item.vertexId===vertexIds?.[index]);
   removeLock.disabled=!anchor;
   applyLock.textContent=t(anchor?'Update point lock':'Lock point');
   applyLock.disabled=true;
   lockX.value=anchor===undefined?'':String(anchor.x);
   lockY.value=anchor===undefined?'':String(anchor.y);
   try{
    const draft=read();
    if(index<0||vertexIds&&vertexIds.length!==draft.profile.points.length)return;
    const point=resolveSketchPath(draft.profile,doc)[index];
    if(!point||segmentConstraints?.some(constraint=>constraint.to===vertexIds?.[index]))return;
    applyLock.disabled=false;
    if(anchor)return;
    lockX.value=String(point[0]);
    lockY.value=String(point[1]);
   }catch{/* The preview reports invalid geometry. */}
  }
  const selectedConstraint=()=>segmentConstraints?.find(constraint=>constraint.to===vertexIds?.[segment.selectedIndex+1]);
  function updateConstraintFields(){
   const index=segment.selectedIndex,current=selectedConstraint();
   removeConstraint.disabled=!current;
   applyConstraint.textContent=t(current?'Update segment constraint':'Constrain segment');
   applyConstraint.disabled=true;
   distance.value=current===undefined?'':String(current.distance);
   direction.value=current===undefined?'':String(current.direction);
   if(index<0)return;
   try{
    const resolved=resolveSketchPath(read().profile,doc);
    const a=resolved[index],b=resolved[index+1];
    if(!a||!b||anchors?.some(anchor=>anchor.vertexId===vertexIds?.[index+1]))return;
    applyConstraint.disabled=false;
    if(current)return;
    const dx=b[0]-a[0],dy=b[1]-a[1];
    distance.value=String(Number(Math.hypot(dx,dy).toFixed(8)));
    direction.value=String(Number((Math.atan2(dy,dx)*180/Math.PI).toFixed(8)));
   }catch{/* The sketch status reports the geometry error. */}
  }

  function draw(){
   widthHint.hidden=true;
   closureHint.hidden=!anchors?.length&&!segmentConstraints?.length;
   preview.replaceChildren();
   status.textContent='';
   validPath=false;
   save.disabled=closePath.disabled=trimButton.disabled=exportPath.disabled=exportDwg.disabled=true;
   layer.textContent=dxfLayer.dxfLayer?t`DXF layer: ${dxfLayer.dxfLayer}`:'';
   const selected=vertex.selectedIndex;
   let count=vertexIds?.length??0;
   try{count=vertexIds?.length??read().profile.points.length;}catch{/* Locks can still be removed. */}
   vertex.replaceChildren(...Array.from({length:count},(_,index)=>{
    const number=index+1;
    return new Option(anchors?.some(anchor=>anchor.vertexId===vertexIds?.[index])?t`Point ${number} (locked)`:t`Point ${number}`,String(index));
   }));
   vertex.selectedIndex=Math.max(0,Math.min(selected,count-1));
   updateLockFields();
   const currentSegment=segment.selectedIndex;
   segment.replaceChildren(...Array.from({length:Math.max(0,count-1)},(_,i)=>{
    const constrained=segmentConstraints?.some(item=>item.to===vertexIds?.[i+1]);
    return new Option(constrained?t`Segment ${i+1}–${i+2} (constrained)`:t`Segment ${i+1}–${i+2}`,String(i));
   }));
   segment.selectedIndex=count>1?Math.max(0,Math.min(currentSegment,count-2)):-1;
   updateConstraintFields();
   try{
    const draft=read();
    widthHint.hidden=!draft.profile.dxfWidths;
    if(vertexIds&&vertexIds.length!==draft.profile.points.length)throw new Error(t('Restore the original point count or remove the point locks and segment constraints.'));
    const {contour}=evaluateSketch(draft,doc),x=contour.map(point=>point[0]),y=contour.map(point=>-point[1]);
    const left=Math.min(...x),top=Math.min(...y),width=Math.max(...x)-left,height=Math.max(...y)-top,margin=Math.max(width,height,1)*.15;
    const svg=document.createElementNS(svgNS,'svg');
    svg.setAttribute('viewBox',`${left-margin} ${top-margin} ${width+2*margin} ${height+2*margin}`);
    svg.setAttribute('aria-hidden','true');
    const line=document.createElementNS(svgNS,'polyline');
    line.setAttribute('points',contour.map(([x,y])=>`${x},${-y}`).join(' '));
    line.setAttribute('class','sketch-path-line');
    svg.append(line);
    const vertices=resolveSketchPath(draft.profile,doc);
    for(const [index,point] of vertices.entries()){
     const locked=anchors?.some(anchor=>anchor.vertexId===vertexIds?.[index]);
     const driven=segmentConstraints?.some(item=>item.to===vertexIds?.[index]);
     if(!locked&&!driven&&index!==0&&index!==vertices.length-1)continue;
     const endpoint=document.createElementNS(svgNS,'circle');
     endpoint.setAttribute('cx',String(point[0]));
     endpoint.setAttribute('cy',String(-point[1]));
     endpoint.setAttribute('r',String(margin*.15));
     endpoint.setAttribute('class',locked?'sketch-handle sketch-path-locked':'sketch-handle');
     if(driven)endpoint.setAttribute('data-driven','true');
     svg.append(endpoint);
    }
    preview.append(svg);
    validPath=true;
    save.disabled=closePath.disabled=trimButton.disabled=exportPath.disabled=false;
    exportDwg.disabled=writingDwg;
   }catch(error){report(error);}
  }
  function changed(event:Event){
   draftRevision++;
   if(event.target instanceof Node&&locks.contains(event.target)){
    if(event.target===vertex)updateLockFields();
    return;
   }
   if(event.target instanceof Node&&constraints.contains(event.target)){
    if(event.target===segment)updateConstraintFields();
    return;
   }
   draw();
  }
  fields.addEventListener('input',changed);
  fields.addEventListener('change',changed);

  applyLock.onclick=()=>{
   try{
    const draft=read(),index=vertex.selectedIndex;
    const ids=vertexIds??draft.profile.points.map(()=>newId());
    const vertexId=ids[index],x=lockX.value.trim(),y=lockY.value.trim();
    if(!x||!y||!vertexId)throw new Error(t('Enter both locked coordinates.'));
    const next=[...(anchors??[]).filter(anchor=>anchor.vertexId!==vertexId),{vertexId,x:scalar(x),y:scalar(y)}];
    evaluateSketch({...draft,profile:{...draft.profile,vertexIds:ids,anchors:next}},doc);
    vertexIds=ids;
    anchors=next;
    draftRevision++;
    draw();
   }catch(error){report(error);}
  };
  removeLock.onclick=()=>{
   const index=vertex.selectedIndex,vertexId=vertexIds?.[index];
   const remaining=anchors?.filter(anchor=>anchor.vertexId!==vertexId);
   try{
    const {profile:draft}=read();
    if(draft.points.length===vertexIds?.length){
     draft.points[index]=resolveSketchPath(draft,doc)[index];
     points.value=formatSketchPoints(draft.points,draft.bulges,draft.dxfWidths).join('\n');
    }
   }catch{/* Keep unfinished point entries editable when the lock is removed. */}
   anchors=remaining?.length?remaining:undefined;
   if(!anchors&&!segmentConstraints)vertexIds=undefined;
   draftRevision++;
   draw();
  };

  applyConstraint.onclick=()=>{
   try{
    const draft=read(),index=segment.selectedIndex;
    const ids=vertexIds??draft.profile.points.map(()=>newId());
    const from=ids[index],to=ids[index+1],length=distance.value.trim(),angle=direction.value.trim();
    if(!from||!to||!length||!angle)throw new Error(t('Enter both endpoint distance and direction.'));
    const next:SketchPathSegmentConstraint[]=[...(segmentConstraints??[]).filter(item=>item.to!==to),
     {from,to,distance:scalar(length),direction:scalar(angle)}];
    evaluateSketch({...draft,profile:{...draft.profile,vertexIds:ids,segmentConstraints:next}},doc);
    vertexIds=ids;segmentConstraints=next;
    draftRevision++;draw();
   }catch(error){report(error);}
  };
  removeConstraint.onclick=()=>{
   const current=selectedConstraint();
   if(!current)return;
   try{
    const {profile:draft}=read(),index=segment.selectedIndex+1;
    draft.points[index]=resolveSketchPath(draft,doc)[index];
    points.value=formatSketchPoints(draft.points,draft.bulges,draft.dxfWidths).join('\n');
   }catch{/* Removing a constraint can repair an unfinished draft. */}
   const next=segmentConstraints!.filter(item=>item!==current);
   segmentConstraints=next.length?next:undefined;
   if(!anchors&&!segmentConstraints)vertexIds=undefined;
   draftRevision++;draw();
  };

  const active=()=>dialog.open&&dialog.firstChild===header;
  mountDxfImportControls(dxf,{
   active,revision:()=>draftRevision,
   checkCurrent:()=>{
    if(session.state.revision!==revision)throw new Error(t('The model changed. Close and reopen this dialog before applying.'));
   },
   read:(drawing,assumeMm,layers)=>drawing.path(assumeMm,layers),
   imported:(imported,fileName)=>{
    writePath(imported);
    dxfLayer=sketchDxfLayerFields(imported);
    if(!existing)name.value=fileName||t('Sketch path');
    draftRevision++;draw();
   },
   error:report
  });
  dxf.append(layer);
  if(onExport)dxf.append(exportPath,exportDwg);
  exportPath.onclick=async()=>{
   try{await onExport?.(exportSketchPathDxf(doc,read()));}
   catch(error){if(active())report(error);}
  };
  exportDwg.onclick=async()=>{
   const controller=new AbortController();
   const close=()=>{if(!active())controller.abort();};
   dialog.addEventListener('close',close);
   writingDwg=exportDwg.disabled=true;
   try{
    const file=await exportSketchPathDwg(doc,read(),controller.signal);
    if(active()&&session.state.document.id===doc.id)await onExport?.(file);
   }catch(error){if(active())report(error);}
   finally{
    dialog.removeEventListener('close',close);
    writingDwg=false;
    exportDwg.disabled=!validPath;
   }
  };


  function change(commit:()=>void){
   try{
    if(session.state.revision!==revision)throw new Error(t('The model changed. Close and reopen this dialog before applying.'));
    commit();
    dialog.close();
    showObjects();
   }catch(error){report(error);}
  }
  save.onclick=()=>change(()=>{
   const {name,plane,profile}=read();
   if(id)session.updateSketch(id,{name,plane,profile});
   else session.addSketch(profile,{name,plane});
  });
  closePath.onclick=()=>change(()=>{
   const {name,plane,profile}=read();
   if(id)session.closeSketchPath(id,profile,{name,plane});
   else session.addSketch(closePathProfile(profile,doc),{name,plane});
  });
  trimButton.onclick=()=>{
   try{
    const path=trimSketchProfile(read(),doc,parseSketchPoint(first.value),parseSketchPoint(second.value),side.value==='left'?'left':'right');
    if(path.kind!=='path')return;
    writePath(path);
    draftRevision++;
    draw();
   }catch(error){report(error);}
  };
  draw();
  dialog.showModal();
 }
 return {open,dispose(){dialog.close();dialog.remove();}};
}
