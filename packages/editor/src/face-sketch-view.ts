// SPDX-License-Identifier: BSD-3-Clause
// Sketching in the 3D view, on the face (P40). The face's outline and frame (0, 0 with X and Y) are drawn over the model,
// the shape lies on the face with handles to drag, and the panel beside the view takes the sizes as numbers. Handles snap
// to the face's corners, the middles of its edges, its middle and its edges (face-snap.ts), and say what they met.
// Rectangle, circle and outline; Next hands the sketch to Extrude or cut. No window covers the model.
import {edgeMiddle,evaluateSketch,faceMiddle,hatch,outsideParts,pastFace,segmentsOf,snapPoint,facePoint,featureValue,t} from '@brickwright/cad-core';
import type {CadDocument,FaceFrame,FaceSnap,SketchProfile,SnapEdge,SnapTarget,Vec3} from '@brickwright/cad-core';
import * as THREE from 'three';
import type {BodyParts} from './body-parts.js';
import type {PartPickView,PartView} from './part-selection.js';
import type {ToolPreview} from './tool-preview.js';
import {readToolValue} from './tool-session.js';
import {readSketchDxf} from './import-sketch-dxf.js';

export interface FaceSketchViewHost extends PartView {
 project(point:Vec3):readonly [number,number]|undefined;
 scaleAt(point:Vec3):number;
 planePoint(x:number,y:number,origin:Vec3,normal:Vec3):Vec3|undefined;
 showPreview(preview:ToolPreview|undefined):void;
}
export type FaceShape=
 |{kind:'rectangle';x:number;y:number;width:number;height:number}
 |{kind:'circle';x:number;y:number;diameter:number}
 |{kind:'outline';points:[number,number][]}
 /** A shape the view shows but does not change (a region, arcs, a DXF): it keeps its own place. */
 |{kind:'fixed';profile:SketchProfile};
export interface FaceSketchViewOptions {
 readonly doc:CadDocument;
 readonly parts:BodyParts;
 readonly face:number;
 /** The face's frame in world millimetres (face-sketch-tool.ts, worldFrame). */
 readonly frame:FaceFrame;
 readonly label:string;
 readonly view:FaceSketchViewHost;
 /** The editor's `.main` grid and the 3D view in it (the panel takes the side panel's place). */
 readonly main:HTMLElement;readonly viewHost:HTMLElement;
 /** A sketch that is there, to change. */
 readonly profile?:SketchProfile;readonly name?:string;
 done(sketch:{name:string;profile:SketchProfile}):void;
 cancelled():void;
}

const round=(value:number,step=.01)=>Number((Math.round(value/step)*step).toFixed(6))+0;
const shown=(value:number)=>String(round(value));
/** The shape a sketch profile is, as far as the view can change it. */
export function shapeOf(profile:SketchProfile|undefined,doc:CadDocument):FaceShape|undefined{
 if(!profile)return undefined;
 try{
  if(profile.kind==='rectangle')return {kind:'rectangle',x:0,y:0,width:featureValue(profile.width,doc),height:featureValue(profile.depth,doc)};
  if(profile.kind==='circle'){const [x,y]=profile.center??[0,0];return {kind:'circle',x,y,diameter:2*featureValue(profile.radius,doc)};}
  if(profile.kind==='outline'&&!profile.bulges?.some(Boolean)&&!profile.relations?.length&&!profile.dxfWidths){
   const p=profile.points,xs=p.map(q=>q[0]),ys=p.map(q=>q[1]);
   // Four corners along X and Y: a rectangle.
   if(p.length===4&&p.every((q,i)=>{const r=p[(i+1)%4];return q[0]===r[0]||q[1]===r[1];})&&new Set(xs).size===2&&new Set(ys).size===2)
    return {kind:'rectangle',x:(Math.min(...xs)+Math.max(...xs))/2,y:(Math.min(...ys)+Math.max(...ys))/2,width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};
   return {kind:'outline',points:p.map(q=>[q[0],q[1]])};
  }
 }catch{/* A formula that does not resolve: shown as it is. */}
 return {kind:'fixed',profile};
}
/** The sketch profile of a shape (a rectangle is an outline, so that it can lie anywhere on the face). */
export function profileOf(shape:FaceShape,id:string):SketchProfile{
 if(shape.kind==='fixed')return shape.profile;
 if(shape.kind==='circle')return {kind:'circle',id,radius:round(shape.diameter/2,1e-6),segments:64,...(shape.x||shape.y?{center:[shape.x,shape.y]}:{})};
 if(shape.kind==='rectangle'){const w=shape.width/2,h=shape.height/2,{x,y}=shape;return {kind:'outline',id,points:[[round(x-w,1e-6),round(y-h,1e-6)],[round(x+w,1e-6),round(y-h,1e-6)],[round(x+w,1e-6),round(y+h,1e-6)],[round(x-w,1e-6),round(y+h,1e-6)]]};}
 return {kind:'outline',id,points:shape.points.map(p=>[p[0],p[1]])};
}

export function mountFaceSketchView(options:FaceSketchViewOptions){
 const {doc,parts,face,frame,view}=options,name=parts.faces[face].name;
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
 const button=(label:string,run:()=>void,className='')=>{const b=el('button',className,label);b.type='button';b.onclick=run;return b;};
 // The face in its own coordinates: its edges as polylines, its middle, and its size.
 const local=(p:readonly number[]):[number,number]=>{const d=[0,1,2].map(i=>p[i]-frame.origin[i]);return [d[0]*frame.u[0]+d[1]*frame.u[1]+d[2]*frame.u[2],d[0]*frame.v[0]+d[1]*frame.v[1]+d[2]*frame.v[2]];};
 const edges:SnapEdge[]=parts.edges.filter(edge=>edge.reference?.faces.includes(name)).map(edge=>edge.points.map(local));
 const middle=faceMiddle(edges)??[0,0],xs=edges.flat().map(p=>p[0]),ys=edges.flat().map(p=>p[1]);
 const size=[xs.length?Math.max(...xs)-Math.min(...xs):40,ys.length?Math.max(...ys)-Math.min(...ys):40];
 const step=size[0]>200||size[1]>200?1:.5;
 const world=(x:number,y:number):Vec3=>facePoint(frame,x,y);
 let shape:FaceShape=shapeOf(options.profile,doc)??{kind:'rectangle',x:round(middle[0],step),y:round(middle[1],step),width:Math.max(step,round(size[0]/3,step)),height:Math.max(step,round(size[1]/3,step))};
 let snapping=true,lastSnap:FaceSnap|undefined,ended=false,problem='';

 // Panel -----------------------------------------------------------------------------------------
 const panel=el('aside','tool-panel face-sketch-panel');panel.setAttribute('role','region');panel.setAttribute('aria-label',t('Sketch on the face'));
 const header=el('div','tool-panel-header');header.append(el('h2','',t('Sketch on the face')));
 const where=el('p','face-sketch-where',t`On the face: ${options.label}`);
 const kind=el('select');kind.setAttribute('aria-label',t('Shape'));
 for(const [value,label] of [['rectangle',t('Rectangle')],['circle',t('Circle')],['outline',t('Outline')],...(shape.kind==='fixed'?[['fixed',t('As drawn')]]:[])] as const){const o=el('option','',label);o.value=value;kind.append(o);}
 const kindWrap=el('label','tool-setting');kindWrap.append(el('span','',t('Shape')),kind);
 const field=(label:string)=>{const wrap=el('label','tool-setting'),input=el('input');input.type='text';input.autocomplete='off';input.spellcheck=false;input.inputMode='decimal';wrap.append(el('span','',label),input);return {wrap,input};};
 const width=field(t('Width (mm)')),height=field(t('Height (mm)')),diameter=field(t('Diameter (mm)')),atX=field(t('Middle X (mm)')),atY=field(t('Middle Y (mm)'));
 // How far the shape stands from the face's edges at −X and −Y (its left and lower side, seen as the sketch is).
 const gapX=field(t('From the left edge (mm)')),gapY=field(t('From the lower edge (mm)')),gapRight=field(t('From the right edge (mm)')),gapUp=field(t('From the upper edge (mm)'));
 const faceMin=[xs.length?Math.min(...xs):0,ys.length?Math.min(...ys):0],faceMax=[xs.length?Math.max(...xs):0,ys.length?Math.max(...ys):0];
 const faceBox={min:[faceMin[0],faceMin[1]] as const,max:[faceMax[0],faceMax[1]] as const};
 const halfOf=(axis:0|1)=>shape.kind==='rectangle'?(axis?shape.height:shape.width)/2:shape.kind==='circle'?shape.diameter/2:0;
 const pointsWrap=el('label','tool-setting'),points=el('textarea');points.rows=4;points.spellcheck=false;points.setAttribute('aria-label',t('Points X, Y (mm), one per line'));pointsWrap.append(el('span','',t('Points X, Y (mm), one per line')),points);
 const tapHint=el('p','hint',t('Tap the face to add a point; drag a point to move it.'));
 const back=button(t('Take back the last point'),()=>{if(shape.kind==='outline'&&shape.points.length){shape.points.pop();update();}});
 const snapWrap=el('label','tool-setting tool-setting-check'),snapBox=el('input');snapBox.type='checkbox';snapBox.checked=true;snapWrap.append(snapBox,el('span','',t('Snap to the face: corners, middles, edges')));
 snapBox.onchange=()=>{snapping=snapBox.checked;};
 const fields=el('div','tool-fields');fields.append(kindWrap,width.wrap,height.wrap,diameter.wrap,atX.wrap,atY.wrap,gapX.wrap,gapY.wrap,gapRight.wrap,gapUp.wrap,pointsWrap,tapHint,back,snapWrap);
 const status=el('p','tool-panel-state');status.setAttribute('role','status');
 // Reaching past the face is allowed: said here, and the part outside is drawn in the warning colour.
 const past=el('p','face-sketch-past');past.setAttribute('aria-live','polite');
 const alert=el('p','tool-panel-problem');alert.setAttribute('role','alert');
 const more=el('details','tool-panel-more');more.append(el('summary','',t('More')));
 const dxf=el('input');dxf.type='file';dxf.accept='.dxf';dxf.setAttribute('aria-label',t('Import DXF outline'));const dxfWrap=el('label','tool-setting');dxfWrap.append(el('span','',t('Import DXF outline')),dxf);
 const sketchName=field(t('Sketch name'));sketchName.input.value=options.name??t('Sketch on face');sketchName.input.inputMode='text';
 more.append(sketchName.wrap,dxfWrap);
 dxf.onchange=async()=>{const file=dxf.files?.[0];if(!file)return;try{shape={kind:'fixed',profile:readSketchDxf(new Uint8Array(await file.arrayBuffer()))};if(![...kind.options].some(o=>o.value==='fixed')){const o=el('option','',t('As drawn'));o.value='fixed';kind.append(o);}problem='';update();}catch(error){problem=error instanceof Error?error.message:String(error);render();}};
 const footer=el('div','tool-panel-footer'),cancel=button(t('Cancel'),()=>finish(false)),next=button(options.profile?t('Apply sketch changes'):t('Next: extrude or cut'),()=>finish(true),'primary');
 cancel.title=t('Leave without a change (Escape)');next.title=t('Go on (Enter)');footer.append(cancel,next);
 panel.append(header,where,fields,status,past,alert,more,footer);
 options.main.append(panel);options.main.dataset.tool='true';

 // Typed sizes -----------------------------------------------------------------------------------
 const read=(input:HTMLInputElement,min:number)=>featureValue(readToolValue(input.value,doc,'mm',min,1e5),doc);
 const typed=(apply:()=>void)=>(event:Event)=>{const input=event.target as HTMLInputElement;try{apply();input.removeAttribute('aria-invalid');problem='';update(false);}catch(error){input.setAttribute('aria-invalid','true');problem=error instanceof Error?error.message:String(error);render();}};
 width.input.onchange=typed(()=>{if(shape.kind==='rectangle')shape.width=read(width.input,.01);});
 height.input.onchange=typed(()=>{if(shape.kind==='rectangle')shape.height=read(height.input,.01);});
 diameter.input.onchange=typed(()=>{if(shape.kind==='circle')shape.diameter=read(diameter.input,.02);});
 const position=(input:HTMLInputElement)=>featureValue(readToolValue(input.value,doc,'mm',-1e5,1e5),doc);
 atX.input.onchange=typed(()=>{if(shape.kind==='rectangle'||shape.kind==='circle')shape.x=position(atX.input);});
 atY.input.onchange=typed(()=>{if(shape.kind==='rectangle'||shape.kind==='circle')shape.y=position(atY.input);});
 gapX.input.onchange=typed(()=>{if(shape.kind==='rectangle'||shape.kind==='circle')shape.x=round(faceMin[0]+position(gapX.input)+halfOf(0),1e-6);});
 gapY.input.onchange=typed(()=>{if(shape.kind==='rectangle'||shape.kind==='circle')shape.y=round(faceMin[1]+position(gapY.input)+halfOf(1),1e-6);});
 gapRight.input.onchange=typed(()=>{if(shape.kind==='rectangle'||shape.kind==='circle')shape.x=round(faceMax[0]-position(gapRight.input)-halfOf(0),1e-6);});
 gapUp.input.onchange=typed(()=>{if(shape.kind==='rectangle'||shape.kind==='circle')shape.y=round(faceMax[1]-position(gapUp.input)-halfOf(1),1e-6);});
 points.onchange=typed(()=>{
  if(shape.kind!=='outline')return;
  const list=points.value.split('\n').map(line=>line.trim()).filter(Boolean).map(line=>{const parts=line.split(/[,;\s]+/).map(Number);if(parts.length!==2||!parts.every(Number.isFinite))throw new Error(t('Give each point as X, Y on a line of its own.'));return [parts[0],parts[1]] as [number,number];});
  shape.points=list;
 });
 kind.onchange=()=>{
  const c=shape.kind==='rectangle'||shape.kind==='circle'?[shape.x,shape.y]:middle,span=shape.kind==='rectangle'?Math.min(shape.width,shape.height):shape.kind==='circle'?shape.diameter:Math.max(step,round(Math.min(...size)/3,step));
  shape=kind.value==='circle'?{kind:'circle',x:c[0],y:c[1],diameter:span}:kind.value==='outline'?{kind:'outline',points:shape.kind==='outline'?shape.points:[]}:kind.value==='fixed'&&options.profile?shapeOf(options.profile,doc)!:{kind:'rectangle',x:c[0],y:c[1],width:span,height:span};
  problem='';update();
 };

 // The view --------------------------------------------------------------------------------------
 const surface=parts.mesh?{body:parts.body,mesh:parts.mesh}:undefined;
 const pick:PartPickView=view.pickParts({body:parts.body,...(surface?{surface,faces:true}:{}),tap(hit){
  if(shape.kind!=='outline'||hit.face!==face||!hit.point){if(shape.kind==='outline'&&hit.face!==face){problem=t('Tap the face the sketch is on.');render();}return;}
  const placed=snap(local(hit.point),shape.points.at(-1));shape.points.push(placed);problem='';update();
 },end:()=>finish(false)});
 pick.setPicked({edges:[],faces:[face],seeThrough:true});
 const layer=el('div','face-sketch-layer');options.viewHost.append(layer);
 const axisX=el('span','face-sketch-axis','X'),axisY=el('span','face-sketch-axis','Y'),snapLabel=el('span','face-sketch-snap');snapLabel.hidden=true;layer.append(axisX,axisY,snapLabel);
 /** A point in the face's coordinates, snapped by the rules of face-snap.ts at the current zoom. */
 // What there is to meet on the face (point-snap.ts, P25): corners, middles of edges, the middle, 0, 0 and the edges, with
 // what the handle rested on remembered, so that it can land where lines through two of them cross.
 const targets:SnapTarget[]=[
  ...edges.flatMap(edge=>edge.length>1?[{at:edge[0],kind:'corner' as const,label:t('corner of the face')},{at:edge[edge.length-1],kind:'corner' as const,label:t('corner of the face')},{at:edgeMiddle(edge),kind:'edge-middle' as const,label:t('middle of the edge')}]:[]),
  {at:middle,kind:'middle',label:t('middle of the face')},{at:[0,0],kind:'origin',label:t('0, 0 of the sketch')}];
 const segments=segmentsOf(edges);let memory:readonly SnapTarget[]=[];
 function snap(p:[number,number],anchor?:[number,number]):[number,number]{
  const tolerance=12*view.scaleAt(world(p[0],p[1])),found=snapPoint(p,{points:targets,edges:segments},memory,{tolerance,step,off:!snapping,...(anchor?{anchor}:{})});
  memory=found.memory;lastSnap={point:found.point,reason:found.reason as FaceSnap['reason'],label:found.label,guides:found.guides};return found.point;
 }
 interface Handle {readonly element:HTMLButtonElement;at():[number,number];move(p:[number,number]):void}
 let handles:Handle[]=[];
 function makeHandle(label:string,at:()=>[number,number],move:(p:[number,number])=>void,square=false,anchor?:()=>[number,number]|undefined):Handle{
  const element=button('',()=>{},`face-sketch-handle${square?' face-sketch-handle-size':''}`);element.setAttribute('aria-label',label);element.title=t('Drag, or use the arrow keys. Shift: fine');
  let held:number|undefined;
  element.onpointerdown=event=>{held=event.pointerId;element.setPointerCapture(event.pointerId);event.preventDefault();event.stopPropagation();};
  element.onpointermove=event=>{
   if(held!==event.pointerId)return;
   const box=options.viewHost.getBoundingClientRect(),hit=view.planePoint(event.clientX-box.left,event.clientY-box.top,frame.origin,frame.n);if(!hit)return;
   move(snap(local(hit),anchor?.()));problem='';update();showSnap(element);
  };
  const release=(event:PointerEvent)=>{if(held!==event.pointerId)return;held=undefined;lastSnap=undefined;snapLabel.hidden=true;update();};
  element.onpointerup=release;element.onpointercancel=release;
  element.onkeydown=event=>{
   const by=event.shiftKey?step/5:step,delta:Record<string,[number,number]>={ArrowLeft:[-by,0],ArrowRight:[by,0],ArrowUp:[0,by],ArrowDown:[0,-by]},d=delta[event.key];
   if(!d)return;event.preventDefault();event.stopPropagation();const [x,y]=at();move([round(x+d[0],1e-6),round(y+d[1],1e-6)]);update();
  };
  layer.append(element);return {element,at,move};
 }
 function showSnap(near:HTMLElement){
  if(!lastSnap?.label){snapLabel.hidden=true;return;}
  snapLabel.hidden=false;snapLabel.textContent=lastSnap.label;snapLabel.style.left=`${near.offsetLeft+40}px`;snapLabel.style.top=`${near.offsetTop-30}px`;
  layer.dataset.snap=lastSnap.reason;
 }
 function buildHandles(){
  for(const handle of handles)handle.element.remove();handles=[];
  if(shape.kind==='rectangle'){
   const s=shape;
   handles.push(makeHandle(t('Middle of the sketch'),()=>[s.x,s.y],p=>{s.x=p[0];s.y=p[1];}));
   handles.push(makeHandle(t('Corner of the rectangle'),()=>[s.x+s.width/2,s.y+s.height/2],p=>{s.width=Math.max(step,round(2*Math.abs(p[0]-s.x),1e-6));s.height=Math.max(step,round(2*Math.abs(p[1]-s.y),1e-6));},true));
  }else if(shape.kind==='circle'){
   const s=shape;
   handles.push(makeHandle(t('Middle of the sketch'),()=>[s.x,s.y],p=>{s.x=p[0];s.y=p[1];}));
   handles.push(makeHandle(t('Size of the circle'),()=>[s.x+s.diameter/2,s.y],p=>{s.diameter=Math.max(.02,round(2*Math.hypot(p[0]-s.x,p[1]-s.y),1e-6));},true));
  }else if(shape.kind==='outline'){
   const s=shape;
   s.points.forEach((_,i)=>handles.push(makeHandle(t`Point ${i+1}`,()=>s.points[i],p=>{s.points[i]=p;},false,()=>i?s.points[i-1]:undefined)));
   // The whole outline moves by its middle (the middle of the box around it).
   if(s.points.length>=3){
    const centre=():[number,number]=>{const px=s.points.map(p=>p[0]),py=s.points.map(p=>p[1]);return [(Math.min(...px)+Math.max(...px))/2,(Math.min(...py)+Math.max(...py))/2];};
    const mover=makeHandle(t('Move the outline'),centre,p=>{const [cx,cy]=centre(),dx=p[0]-cx,dy=p[1]-cy;s.points=s.points.map(q=>[round(q[0]+dx,1e-6),round(q[1]+dy,1e-6)]);});
    mover.element.classList.add('face-sketch-handle-move');handles.push(mover);
   }
  }
  place();
 }
 /** The shape's outline in the face's coordinates, or why it is not a shape yet. */
 function outline():{loops:[number,number][][]}|{why:string}{
  if(shape.kind==='outline'&&shape.points.length<3)return {why:t`Tap the face where the outline goes: ${shape.points.length} of at least 3 points.`};
  try{const {contour,holes=[]}=evaluateSketch({version:1,id:'face-view',name:'Sketch',plane:'XY',profile:profileOf(shape,'face-view')},doc);return {loops:[contour,...holes].map(loop=>loop.map(p=>[p[0],p[1]] as [number,number]))};}
  catch(error){return {why:(error as {diagnostic?:{message?:string}}).diagnostic?.message??(error instanceof Error?error.message:String(error))};}
 }
 function draw(){
  const lines:Vec3[][]=edges.map(edge=>edge.map(p=>world(p[0],p[1])));
  const axis=Math.max(5,Math.min(...size)/4);
  lines.push([world(0,0),world(axis,0)],[world(0,0),world(0,axis)]);
  for(const guide of lastSnap?.guides??[])lines.push(guide.map(p=>world(p[0],p[1])));
  const drawn=outline(),positions:number[]=[],indices:number[]=[];
  if('loops' in drawn){
   for(const loop of drawn.loops)lines.push([...loop,loop[0]].map(p=>world(p[0],p[1])));
   const [contour,...holes]=drawn.loops,flat=[...contour,...holes.flat()];
   for(const p of flat)positions.push(...world(p[0],p[1]));
   try{for(const tri of THREE.ShapeUtils.triangulateShape(contour.map(p=>new THREE.Vector2(...p)),holes.map(h=>h.map(p=>new THREE.Vector2(...p)))))indices.push(...tri);}catch{/* Lines only. */}
  }else if(shape.kind==='outline'&&shape.points.length>1)lines.push(shape.points.map(p=>world(p[0],p[1])));
  const warn:Vec3[][]=[];
  if('loops' in drawn&&edges.length){
   const spacing=Math.max(.5,Math.min(...size)/25);
   for(const part of outsideParts(drawn.loops[0],faceBox)){warn.push([...part,part[0]].map(p=>world(p[0],p[1])));for(const [a,b] of hatch(part,spacing))warn.push([world(a[0],a[1]),world(b[0],b[1])]);}
  }
  view.showPreview({positions,indices,lines,warn});
  layer.dataset.axis=String(axis);
 }
 function place(){
  const put=(element:HTMLElement,p:[number,number],dx=0,dy=0)=>{const s=view.project(world(p[0],p[1]));element.hidden=!s;if(s){element.style.left=`${s[0]+dx}px`;element.style.top=`${s[1]+dy}px`;}};
  for(const handle of handles)put(handle.element,handle.at());
  const axis=Number(layer.dataset.axis)||10;put(axisX,[axis*1.15,0],-6,-8);put(axisY,[0,axis*1.15],-6,-8);
  // Where the face's corners, the middles of its edges and its middle are on the screen (for tests and assistive tools).
  const targets=[...edges.flatMap(edge=>edge.length>1?[{reason:'corner',p:edge[0]},{reason:'edge-middle',p:edgeMiddle(edge)}]:[]),{reason:'face-middle',p:middle}]
   .flatMap(({reason,p})=>{const s=view.project(world(p[0],p[1]));return s?[{reason,x:Math.round(s[0]),y:Math.round(s[1])}]:[];});
  layer.dataset.targets=JSON.stringify(targets);
 }
 const stopDraw=view.onDraw(place);
 function render(){
  const s=shape,rect=s.kind==='rectangle',circle=s.kind==='circle',points2=s.kind==='outline';
  kind.value=s.kind;
  width.wrap.hidden=height.wrap.hidden=!rect;diameter.wrap.hidden=!circle;atX.wrap.hidden=atY.wrap.hidden=gapX.wrap.hidden=gapY.wrap.hidden=gapRight.wrap.hidden=gapUp.wrap.hidden=!(rect||circle);pointsWrap.hidden=tapHint.hidden=back.hidden=!points2;
  const set=(input:HTMLInputElement,value:number)=>{if(document.activeElement!==input)input.value=shown(value);};
  if(rect){set(width.input,s.width);set(height.input,s.height);}
  if(circle)set(diameter.input,s.diameter);
  if(rect||circle){set(atX.input,s.x);set(atY.input,s.y);set(gapX.input,s.x-halfOf(0)-faceMin[0]);set(gapY.input,s.y-halfOf(1)-faceMin[1]);set(gapRight.input,faceMax[0]-s.x-halfOf(0));set(gapUp.input,faceMax[1]-s.y-halfOf(1));}
  if(points2&&document.activeElement!==points)points.value=s.points.map(p=>`${shown(p[0])}, ${shown(p[1])}`).join('\n');
  back.disabled=!points2||!s.points.length;
  const drawn=outline();
  next.disabled='why' in drawn;
  status.textContent='why' in drawn?drawn.why:rect?t`Rectangle ${shown(s.width)} × ${shown(s.height)} mm, middle at ${shown(s.x)}, ${shown(s.y)}`:circle?t`Circle ⌀ ${shown(s.diameter)} mm, middle at ${shown(s.x)}, ${shown(s.y)}`:points2?t`Outline with ${s.points.length} points`:t('The shape as it was drawn');
  const beyond='loops' in drawn&&edges.length?pastFace(drawn.loops,faceBox):[],word={left:t('left'),right:t('right'),lower:t('lower'),upper:t('upper')};
  past.textContent=beyond.map(({side,by})=>t`${shown(by)} mm past the ${word[side]} edge: this makes a notch.`).join(' ');past.hidden=!beyond.length;panel.dataset.past=beyond.map(b=>b.side).join(' ');
  alert.textContent=problem;alert.hidden=!problem;
  panel.dataset.shape=s.kind;
 }
 /** Handles are made again only when the shape gets other handles, so that a dragged or focused one stays. */
 let made='',madeFor:FaceShape|undefined;
 function update(rebuild=true){
  if(ended)return;
  const want=`${shape.kind}:${shape.kind==='outline'?shape.points.length:0}`;
  if(rebuild&&(want!==made||madeFor!==shape)){made=want;madeFor=shape;buildHandles();}
  draw();render();place();
 }
 function finish(keep:boolean){
  if(ended)return;
  if(keep){const drawn=outline();if('why' in drawn){problem=drawn.why;render();return;}}
  const profile=profileOf(shape,options.profile&&shape.kind!=='fixed'?options.profile.id:shape.kind==='fixed'?shape.profile.id:`face-${Math.random().toString(36).slice(2,10)}`);
  ended=true;stopDraw();pick.end();view.showPreview(undefined);layer.remove();panel.remove();delete options.main.dataset.tool;
  options.viewHost.removeEventListener('keydown',keys,true);panel.removeEventListener('keydown',keys);
  if(keep)options.done({name:sketchName.input.value.trim()||t('Sketch on face'),profile});else options.cancelled();
 }
 const keys=(event:KeyboardEvent)=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();finish(false);}
  else if(event.key==='Enter'&&!(event.target instanceof HTMLTextAreaElement)&&!(event.target instanceof HTMLButtonElement)){event.preventDefault();event.stopPropagation();(event.target as HTMLElement)?.blur?.();setTimeout(()=>finish(true));}
 };
 options.viewHost.addEventListener('keydown',keys,true);panel.addEventListener('keydown',keys);
 update();
 return {get active(){return !ended;},cancel(){finish(false);},get shape(){return shape;}};
}
