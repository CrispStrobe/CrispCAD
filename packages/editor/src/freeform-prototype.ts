// SPDX-License-Identifier: BSD-3-Clause
// Freeform modelling, prototype (PLAN.md P12d; shown to the owner before the full build). Menu: Exact › Freeform (Prototype).
//
// A coarse cage of control points over a smooth surface (packages/core/src/freeform-cage.ts). The cage starts as a box or a
// sheet beside the model. A tap on a point, an edge or a face of the cage chooses it; dragging it moves it in the plane of
// the screen, and the X, Y and Z arrows of the tool base (tool-handle.ts) move it along one axis, with the number to type.
// A face at the end of a tube (a ring) also has a Size arrow. The smooth surface follows live as a lit blue preview; the
// exact solid is built on release in the exact worker (`freeform` request) and shown as a body. Mirror moves the partner
// across the middle with it. A tapped edge can crease its whole line or make it smooth; a tapped face can get a new row or
// column of points (a loop). Add to model keeps the exact solid as an exact body (document version 45), one Undo step.
// Nothing of the cage is saved; with no menu entry chosen, nothing here runs.
import {boxCage,cageCentre,cageCurvatureColors,cageEdges,cageFaces,cageFromBounds,cageMesh,canCrease,insertCageLoop,isCreased,moveCagePoints,moveCagePointsWithReach,scaleCagePoints,setCrease,sheetCage,t} from '@brickwright/cad-core';
import type {CadSession,CageEdge,CagePoint,ExactCommandHost,ExactCommandResult,FreeformCage,Vec3} from '@brickwright/cad-core';
import {ARROW_PX,mountToolHandle} from './tool-handle.js';
import type {HandleView} from './tool-handle.js';
import type {ToolPreview} from './tool-preview.js';
import {toolIcon} from './icons.js';

export interface FreeformView extends HandleView {
 /** Where the ray through a view position meets a plane. */
 planePoint(x:number,y:number,origin:Vec3,normal:Vec3):Vec3|undefined;
 showPreview(preview:ToolPreview|undefined):void;
}
export interface FreeformOptions {
 readonly session:CadSession;readonly view:FreeformView;
 /** The editor's `.main` grid (the panel takes the side panel's place) and the 3D view. */
 readonly main:HTMLElement;readonly viewHost:HTMLElement;
 exact():ExactCommandHost;
 /** Turns the view to a box of world millimetres, with `radius` mm around its middle at least. */
 frame?(min:Vec3,max:Vec3,radius:number):void;
 /** World bounding box of the currently selected body, for starting a freeform cage from selection. */
 selectionBounds?():{min:Vec3;max:Vec3;name:string}|undefined;
 /** After the panel closed; `added` names the new body. */
 done(added?:string):void;
}
type Choice={readonly kind:'point'|'edge'|'face'|'ring';readonly points:readonly CagePoint[];readonly edge?:CageEdge;readonly face?:{readonly row:number;readonly column:number};readonly row?:number};
type FreeformResult=Extract<ExactCommandResult,{operation:'freeform'}>;
/** Quick-display steps per span of the cage: 8 × 8 quads per face of the cage. */
const SAMPLES=8;
const ns='http://www.w3.org/2000/svg';
const sub=(a:readonly number[],b:readonly number[]):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const key=([r,c]:CagePoint)=>`${r},${c}`;

/** The speed of the quick display, measured while the cage is dragged: one update is the smooth mesh worked out and handed to
 * the view; a frame is the time between two drawn frames during a drag. */
export interface FreeformSpeed {updates:number;lastMs:number;meanMs:number;maxMs:number;frames:number;meanFrameMs:number;triangles:number}

export function mountFreeformPrototype(options:FreeformOptions){
 const {session,view,main,viewHost}=options;let close:(()=>void)|undefined;
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text='')=>{const e=document.createElement(tag);e.className=className;e.textContent=text;return e;};
 const MANIPULATOR_KEY='crispcad.freeform.manipulator';
 const readManipulatorPref=():boolean=>{try{return localStorage.getItem(MANIPULATOR_KEY)==='combined';}catch{return false;}};
 const writeManipulatorPref=(combined:boolean)=>{try{localStorage.setItem(MANIPULATOR_KEY,combined?'combined':'separate');}catch{/* ignore storage failures */}};
 function open(start:'box'|'sheet'='box',editId?:string){
  close?.();
  const revision=session.state.revision;
  const existingNode=editId?session.state.document.nodes[editId]:undefined;
  const savedFreeform=existingNode?.kind==='exact-body'?existingNode.freeform:undefined;
  let cage:FreeformCage=savedFreeform?structuredClone(savedFreeform.cage):start==='box'?boxCage([40,40,30],[0,0,0],{crisp:true}):sheetCage(60,40,4,4,[0,0,0]);
  let choice:Choice|undefined,mirror=false,combinedManipulator=readManipulatorPref(),reach=0,showCurvature=false,showCage=true,thickness=savedFreeform?.thickness??2,ended=false,result:FreeformResult|undefined,resultFor:FreeformCage|undefined,working:AbortController|undefined;
  const history:FreeformCage[]=[];
  const speed:FreeformSpeed={updates:0,lastMs:0,meanMs:0,maxMs:0,frames:0,meanFrameMs:0,triangles:0};
  // The panel.
  const panel=el('aside','tool-panel freeform-panel');panel.setAttribute('role','region');panel.setAttribute('aria-label',t('Freeform (prototype)'));panel.dataset.phase='preview';
  const header=el('div','tool-panel-header'),icon=toolIcon('Surface');if(icon)header.append(icon);
  const title=el('h2','',t('Freeform'));title.title=t('Control cage over a smooth surface (B-spline, as subdivision)');const badge=el('span','freeform-badge',t('Prototype'));header.append(title,badge);
  const intro=el('p','freeform-intro',t('Drag a point, an edge or a face of the cage.'));intro.title=t('Tap a point, an edge or a face of the cage, then drag it or one of its arrows. The smooth surface follows; the exact solid is built when you let go.');
  const starts=el('div','tool-segments');starts.setAttribute('role','group');starts.setAttribute('aria-label',t('Start from'));
  const startButtons=(['box','sheet'] as const).map(kind=>{const b=el('button','',kind==='box'?t('Box'):t('Flat surface'));b.type='button';b.title=kind==='box'?t('A tube of 8 × 3 points with flat ends: a closed solid'):t('A flat sheet of 4 × 4 points, thickened into a solid');b.onclick=()=>{if(kind===(cage.closed?'box':'sheet'))return;remember();cage=kind==='box'?boxCage([40,40,30],[0,0,0],{crisp:true}):sheetCage(60,40,4,4);choose(undefined);changed(true);paintStarts();frameCage();};starts.append(b);return b;});
  const fromSelectionBtn=el('button','',t('From selection'));fromSelectionBtn.type='button';fromSelectionBtn.title=t('Fit a freeform cage around the selected body or surface');
  const selBounds=options.selectionBounds?.();
  fromSelectionBtn.disabled=!selBounds;
  fromSelectionBtn.onclick=()=>{const bounds=options.selectionBounds?.();if(!bounds)return;remember();cage=cageFromBounds(bounds.min,bounds.max,{crisp:true});choose(undefined);changed(true);paintStarts();frameCage();};
  starts.append(fromSelectionBtn);
  /** The view frames the cage with room around it for the arrows, which stand a finger's width beside the points. */
  const frameCage=()=>{
   if(!options.frame)return;const all=cage.points.flat(),min=[0,1,2].map(i=>Math.min(...all.map(p=>p[i]))) as unknown as Vec3,max=[0,1,2].map(i=>Math.max(...all.map(p=>p[i]))) as unknown as Vec3;
   options.frame(min,max,Math.hypot(...sub(max,min))*.65);
  };
  const paintStarts=()=>startButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String((i===0)===cage.closed)));
  const chosenText=el('p','freeform-choice');chosenText.setAttribute('aria-live','polite');
  const actions=el('div','tool-panel-offers freeform-actions');
  const mirrorLabel=el('label','freeform-switch'),mirrorBox=document.createElement('input');mirrorBox.type='checkbox';mirrorLabel.append(mirrorBox,document.createTextNode(' '+t('Mirror (across the middle, X)')));
  mirrorBox.onchange=()=>{mirror=mirrorBox.checked;draw();};
  const manipLabel=el('label','freeform-switch'),manipBox=document.createElement('input');manipBox.type='checkbox';manipBox.checked=combinedManipulator;manipBox.setAttribute('aria-label',t('Combined manipulator'));manipLabel.append(manipBox,document.createTextNode(' '+t('Combined manipulator')));
  manipBox.onchange=()=>{combinedManipulator=manipBox.checked;writeManipulatorPref(combinedManipulator);panel.dataset.manipulator=combinedManipulator?'combined':'separate';if(choice){for(const h of handles)combinedManipulator?h.hide():h.show();}draw();};
  panel.dataset.manipulator=combinedManipulator?'combined':'separate';
  const reachLabel=el('label','freeform-switch'),reachInput=document.createElement('input'),reachOut=el('span','',String(reach));
  reachInput.type='range';reachInput.min='0';reachInput.max='3';reachInput.step='1';reachInput.value=String(reach);reachInput.setAttribute('aria-label',t('Reach'));
  reachLabel.append(document.createTextNode(t('Reach')+' '),reachInput,document.createTextNode(' '),reachOut);
  reachInput.oninput=()=>{reach=Number(reachInput.value);reachOut.textContent=String(reach);panel.dataset.reach=String(reach);};
  panel.dataset.reach=String(reach);
  const curvLabel=el('label','freeform-switch'),curvBox=document.createElement('input');curvBox.type='checkbox';curvBox.checked=showCurvature;curvBox.setAttribute('aria-label',t('Curvature'));curvLabel.append(curvBox,document.createTextNode(' '+t('Curvature')));
  const cageLabel=el('label','freeform-switch'),cageBox=document.createElement('input');cageBox.type='checkbox';cageBox.checked=showCage;cageBox.setAttribute('aria-label',t('Show cage'));cageLabel.append(cageBox,document.createTextNode(' '+t('Show cage')));
  panel.dataset.curvature=String(showCurvature);
  const thickLabel=el('label','freeform-thickness'),thickInput=document.createElement('input');thickInput.type='text';thickInput.inputMode='decimal';thickInput.value=String(thickness);thickInput.setAttribute('aria-label',t('Thickness (mm)'));
  thickLabel.append(document.createTextNode(t('Thickness')+' '),thickInput,document.createTextNode(' mm'));
  thickInput.onchange=()=>{const v=Number(thickInput.value.replace(',','.'));if(!(Math.abs(v)>=.2&&Math.abs(v)<=100)){thickInput.setAttribute('aria-invalid','true');return;}thickInput.removeAttribute('aria-invalid');thickness=v;exactSoon();};
  const state=el('p','tool-panel-state');state.setAttribute('role','status');state.append(el('span'));
  const checks=el('details','tool-panel-more freeform-checks'),checksSummary=el('summary','',t('What was checked')),checkList=el('ul','repair-changes');checks.append(checksSummary,checkList);checks.hidden=true;
  const problem=el('div','tool-panel-problem');problem.setAttribute('role','alert');problem.hidden=true;
  const speedText=el('p','freeform-speed');
  const footer=el('div','tool-panel-footer'),undo=el('button','',t('Undo')),cancel=el('button','',t('Cancel')),apply=el('button','primary',editId?t('Update body'):t('Add to model'));
  undo.type=cancel.type=apply.type='button';undo.title=t('Take back the last change of the cage');apply.title=t('Keep the exact solid as a body of the model; export it as STL or STEP from File');
  footer.append(undo,cancel,apply);
  panel.append(header,intro,starts,chosenText,actions,mirrorLabel,manipLabel,reachLabel,curvLabel,cageLabel,thickLabel,state,problem,checks,speedText,footer);
  main.append(panel);main.dataset.tool='true';

  // The cage in the view: lines, and targets for points, edges and faces (44 px).
  const layer=el('div','freeform-layer'),svg=document.createElementNS(ns,'svg');layer.append(svg);viewHost.append(layer);
  curvBox.onchange=()=>{showCurvature=curvBox.checked;panel.dataset.curvature=String(showCurvature);if(showCurvature||!result||resultFor!==cage)preview(false);else view.showPreview({positions:result.body.display.positions,indices:result.body.display.indices,lines:[],look:'exact'});};
  cageBox.onchange=()=>{showCage=cageBox.checked;layer.hidden=!showCage;};
  const say=(text:string,phase:string)=>{panel.dataset.phase=phase;state.firstElementChild!.textContent=text;state.hidden=!text;};
  const remember=()=>{history.push(cage);if(history.length>50)history.shift();undo.disabled=false;};
  undo.disabled=true;
  undo.onclick=()=>{const last=history.pop();if(!last)return;cage=last;undo.disabled=!history.length;choose(undefined);changed(true);paintStarts();};

  /** The quick display; `measure` counts it into the speed shown. */
  function preview(measure=false){
   const started=performance.now(),mesh=cageMesh(cage,SAMPLES);
   const colors=showCurvature?cageCurvatureColors(mesh):undefined;
   view.showPreview({positions:mesh.positions,indices:mesh.indices,lines:[],look:'shaded',...(colors?{colors}:{})});
   const took=performance.now()-started;speed.triangles=mesh.indices.length/3;
   if(measure){speed.updates++;speed.lastMs=took;speed.meanMs+=(took-speed.meanMs)/speed.updates;speed.maxMs=Math.max(speed.maxMs,took);showSpeed();}
  }
  function showSpeed(){
   const round=(v:number)=>v<10?v.toFixed(2):v.toFixed(0);
   speedText.textContent=speed.updates?t`Live preview: ${speed.triangles} triangles, ${round(speed.meanMs)} ms per update on average (at most ${round(speed.maxMs)} ms, ${speed.updates} updates); ${speed.frames?`${round(speed.meanFrameMs)} ms`:'–'} per frame while dragging.`:'';
   panel.dataset.previewMs=String(speed.meanMs);panel.dataset.previewMaxMs=String(speed.maxMs);panel.dataset.frameMs=String(speed.meanFrameMs);panel.dataset.updates=String(speed.updates);
  }
  // Frames while a drag runs.
  let frameLoop:number|undefined,lastFrame=0;
  const frameTick=(now:number)=>{if(lastFrame){const d=now-lastFrame;speed.frames++;speed.meanFrameMs+=(d-speed.meanFrameMs)/speed.frames;}lastFrame=now;frameLoop=requestAnimationFrame(frameTick);};
  const framesOn=()=>{if(frameLoop===undefined){lastFrame=0;frameLoop=requestAnimationFrame(frameTick);}};
  const framesOff=()=>{if(frameLoop!==undefined)cancelAnimationFrame(frameLoop);frameLoop=undefined;showSpeed();};

  /** After a change of the cage: the quick display, and (when `settled`) the exact solid. */
  function changed(settled:boolean,measure=false){
   preview(measure);draw();for(const h of handles)h.update();
   if(settled)exactSoon();else{working?.abort();working=undefined;say(t('Preview: the smooth surface. Let go for the exact solid.'),'preview');apply.disabled=true;}
  }
  let timer:ReturnType<typeof setTimeout>|undefined;
  function exactSoon(){clearTimeout(timer);timer=setTimeout(()=>void buildExact(),60);}
  async function buildExact(){
   working?.abort();const controller=new AbortController();working=controller;const asked=cage,at=performance.now();
   say(t('Building the exact solid…'),'working');apply.disabled=true;problem.hidden=true;
   try{
    const found=await options.exact().run({operation:'freeform',document:session.state.document,bodies:[],freeform:{cage:asked,...(asked.closed?{}:{thickness}),name:t('Freeform')}},controller.signal);
    if(ended||controller.signal.aborted||asked!==cage||found.operation!=='freeform')return;
    result=found;resultFor=asked;
    if(showCurvature)preview(false);
    else view.showPreview({positions:found.body.display.positions,indices:found.body.display.indices,lines:[],look:'exact'});
    const seconds=((performance.now()-at)/1000).toFixed(1);
    say(t`Exact result: ${asked.closed?t('a closed solid'):t('the sheet thickened')} of ${found.body.measures.volume.toFixed(1)} mm³, ${found.pieces} exact faces, all checks passed (${seconds} s).`,'exact');
    panel.dataset.exactMs=String(performance.now()-at);panel.dataset.buildMs=String(found.buildMs);panel.dataset.checkMs=String(found.checkMs);panel.dataset.volume=String(found.body.measures.volume);
    checkList.replaceChildren(...found.checks.map(line=>el('li','',line)));checks.hidden=false;apply.disabled=false;
   }catch(error){
    if(ended||controller.signal.aborted||asked!==cage)return;
    result=undefined;resultFor=undefined;checks.hidden=true;
    problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)),el('p','',t('The preview stays; change the cage, or Undo.')));problem.hidden=false;
    say(t('No exact solid for this cage.'),'failed');
   }finally{if(working===controller)working=undefined;}
  }

  // What the chosen part is, and what can be done with it.
  function choose(next:Choice|undefined){
   choice=next;draw();
   actions.replaceChildren();
   const rows=cage.points.length,columns=cage.points[0].length;
   if(!choice){chosenText.textContent=t('Nothing chosen.');for(const h of handles)h.hide();return;}
   const c=choice;
   const button=(label:string,hint:string,run:()=>void)=>{const b=el('button','',label);b.type='button';b.title=hint;b.onclick=run;actions.append(b);return b;};
   if(c.kind==='point')chosenText.textContent=t`Point: row ${c.points[0][0]+1} of ${rows}, column ${c.points[0][1]+1} of ${columns}.`;
   else if(c.kind==='edge'&&c.edge){
    const line=c.edge.line,creased=isCreased(cage,line,c.edge.index);
    chosenText.textContent=line==='row'?t`Edge on row line ${c.edge.index+1}${creased?t(' (creased)'):''}.`:t`Edge on column line ${c.edge.index+1}${creased?t(' (creased)'):''}.`;
    if(canCrease(cage,line,c.edge.index))button(creased?t('Make smooth'):t('Crease'),creased?t('The surface runs smoothly across this line again'):t('A sharp edge along the whole line (it runs across the whole cage)'),()=>{remember();cage=setCrease(cage,line,c.edge!.index,!creased);choose(c);changed(true);});
    else{const note=el('p','freeform-note',cage.closed&&line==='row'?t('The ends of a tube are always sharp: they meet the flat caps.'):t('The surface ends at this line; there is nothing to crease.'));actions.append(note);}
   }else if(c.kind==='face'&&c.face){
    chosenText.textContent=t`Face between rows ${c.face.row+1} and ${c.face.row+2}, columns ${c.face.column+1} and ${(c.face.column+1)%columns+1}.`;
    const face=c.face;
    button(cage.closed?t('Add a ring'):t('Add a row'),t('A new row of points through this face, halfway between its two rows; the surface draws a little closer to the cage there'),()=>{remember();cage=insertCageLoop(cage,'row',face.row);choose(undefined);changed(true);});
    button(t('Add a column'),t('A new column of points through this face, halfway between its two columns'),()=>{remember();cage=insertCageLoop(cage,'column',face.column);choose(undefined);changed(true);});
   }else if(c.kind==='ring')chosenText.textContent=c.row===0?t('The bottom face: the whole bottom ring of points.'):t('The top face: the whole top ring of points.');
   for(const h of handles)combinedManipulator?h.hide():h.show();
  }

  // Moving the chosen points, with their mirror partners.
  function partners(base:FreeformCage):Map<string,CagePoint>{
   const out=new Map<string,CagePoint>(),all=base.points.flatMap((row,r)=>row.map((p,c)=>({p,at:[r,c] as CagePoint}))),size=Math.max(1,...all.map(({p})=>Math.abs(p[0])));
   for(const {p,at} of all){const m=all.find(({p:q})=>Math.abs(q[0]+p[0])<=1e-6*size&&Math.abs(q[1]-p[1])<=1e-6*size&&Math.abs(q[2]-p[2])<=1e-6*size);if(m)out.set(key(at),m.at);}
   return out;
  }
  function moved(base:FreeformCage,points:readonly CagePoint[],by:Vec3):FreeformCage{
   let next=moveCagePointsWithReach(base,points,by,reach);
   if(mirror){
    const pairs=partners(base),chosen=new Set(points.map(key)),others:CagePoint[]=[],onPlane:CagePoint[]=[];
    for(const p of points){const q=pairs.get(key(p));if(!q)continue;if(key(q)===key(p))onPlane.push(p);else if(!chosen.has(key(q)))others.push(q);}
    if(others.length)next=moveCagePointsWithReach(next,others,[-by[0],by[1],by[2]],reach);
    if(onPlane.length)next=moveCagePoints(next,onPlane,[-by[0],0,0]);
   }
   return next;
  }

  // The arrows of the tool base: X, Y and Z at the middle of the choice, and Size for a ring. Each arrow's number is how far
  // this drag moves the choice (and Size how much it scales it), so at rest it is 0 mm (100 %) and every arrow stands a
  // finger's width from the middle on its own side: X, Y and Z point three ways and do not crowd one another.
  interface AxisHandle {show():void;hide():void;update():void;dispose():void}
  const centre=()=>choice?cageCentre(cage,choice.points):[0,0,0] as Vec3;
  let dragBase:FreeformCage|undefined,sizeBase:{cage:FreeformCage;value:number}|undefined;
  /** How far each of the X, Y and Z arrows stands from the middle. All three hang back from the middle along their axis on
   * the screen; where two axes look alike from this side (less than a target and a gap apart), the later one stands
   * further out, so no arrow covers another. Kept while an arrow is dragged, so it does not jump. */
  let reaches:number[]=[ARROW_PX,ARROW_PX,ARROW_PX];
  function spread(){
   if(dragBase||sizeBase||!choice)return reaches;
   const at=centre(),from=view.project(at);if(!from)return reaches;
   const knobs:[number,number][]=[],out:number[]=[];
   for(const axis of [0,1,2]){
    const tip=[...at] as unknown as number[];tip[axis]+=60*view.scaleAt(at);const to=view.project(tip as unknown as Vec3);
    let dx=to?to[0]-from[0]:0,dy=to?to[1]-from[1]:0;const length=Math.hypot(dx,dy);if(length<9){dx=0;dy=1;}else{dx/=length;dy/=length;}
    let reach=ARROW_PX;
    while(reach<ARROW_PX*4&&knobs.some(([x,y])=>Math.hypot(x+dx*reach,y+dy*reach)<52))reach+=50;
    knobs.push([-dx*reach,-dy*reach]);out.push(reach);
   }
   reaches=out;return reaches;
  }
  const handles:AxisHandle[]=([0,1,2] as const).map(axis=>{
   const direction=[0,0,0] as unknown as Vec3;(direction as number[])[axis]=1;
   const label=['X','Y','Z'][axis];let mounted:ReturnType<typeof mountToolHandle>|undefined,moving=0;
   const moveBy=(value:number,base:FreeformCage)=>{const by=[0,0,0] as unknown as Vec3;(by as number[])[axis]=value;return moved(base,choice!.points,by);};
   return {
    show(){
     if(mounted)return;
     mounted=mountToolHandle(viewHost,{view,label,unit:'mm',min:-10000,max:10000,
      value:()=>moving,reach:()=>spread()[axis],
      spots:()=>choice?[{at:centre(),direction}]:[],
      drag(value,done){if(!choice)return;if(!dragBase){dragBase=cage;remember();framesOn();}moving=done?0:value;cage=moveBy(value,dragBase);if(done){dragBase=undefined;framesOff();}changed(done,!done);},
      cancelled(){moving=0;if(dragBase){cage=dragBase;dragBase=undefined;history.pop();framesOff();changed(true);}},
      type(text){const v=Number(text.replace(',','.'));if(!Number.isFinite(v))throw new Error(t('Enter a number.'));if(!v)return;remember();cage=moveBy(v,cage);changed(true);},
     });
     mounted.state='preview';
     (viewHost.lastElementChild as HTMLElement).dataset.axis=label;
    },
    hide(){mounted?.dispose();mounted=undefined;},
    update(){mounted?.update();},
    dispose(){mounted?.dispose();mounted=undefined;},
   };
  });
  // Size of a ring (a face at the end of a tube), in % of what it was when chosen.
  // Pick the ring corner whose screen projection stands furthest from the X, Y and Z arrow knobs so Size never overlaps them.
  const bestSizeCorner=(row:number):Vec3=>{
   const pts=cage.points[row],at=centre(),from=view.project(at);
   if(!from)return pts[0];
   const r=spread(),knobs:[number,number][]=[];
   for(const axis of [0,1,2]){
    const tip=[...at] as number[];tip[axis]+=60*view.scaleAt(at);const to=view.project(tip as Vec3);
    let dx=to?to[0]-from[0]:0,dy=to?to[1]-from[1]:0;const len=Math.hypot(dx,dy);if(len<9){dx=0;dy=1;}else{dx/=len;dy/=len;}
    knobs.push([from[0]-dx*r[axis],from[1]-dy*r[axis]]);
   }
   let best=pts[0],bestMin=-1;
   for(const p of pts){
    const s=view.project(p);if(!s)continue;
    const minDist=Math.min(...knobs.map(([kx,ky])=>Math.hypot(s[0]-kx,s[1]-ky)));
    if(minDist>bestMin){bestMin=minDist;best=p;}
   }
   return best;
  };
  {
   let mounted:ReturnType<typeof mountToolHandle>|undefined,sizeValue=100;
   handles.push({
    show(){
     if(mounted||choice?.kind!=='ring')return;sizeValue=100;
     const anchor=()=>bestSizeCorner(choice!.row!);
     const outward=():Vec3=>{const m=centre(),p=anchor(),d=sub(p,m),l=Math.hypot(...d)||1;return [d[0]/l,d[1]/l,d[2]/l];};
     mounted=mountToolHandle(viewHost,{view,label:t('Size'),unit:'%',min:5,max:500,
      value:()=>sizeValue,
      spots:()=>choice?.kind==='ring'?[{at:anchor(),direction:outward(),perMm:100/Math.max(1,Math.hypot(...sub(anchor(),centre())))}]:[],
      drag(value,done){if(choice?.kind!=='ring')return;if(!sizeBase){sizeBase={cage,value:100};remember();framesOn();}sizeValue=done?100:value;cage=scaleCagePoints(sizeBase.cage,choice.points,value/100);if(done){sizeBase=undefined;framesOff();}changed(done,!done);},
      cancelled(){sizeValue=100;if(sizeBase){cage=sizeBase.cage;sizeBase=undefined;history.pop();framesOff();changed(true);}},
      type(text){const v=Number(text.replace(',','.'));if(!(v>=5&&v<=500))throw new Error(t('Enter 5 to 500 %.'));if(choice?.kind!=='ring'||v===100)return;remember();cage=scaleCagePoints(cage,choice.points,v/100);changed(true);},
     });
     (viewHost.lastElementChild as HTMLElement).dataset.axis='size';
    },
    hide(){mounted?.dispose();mounted=undefined;},
    update(){mounted?.update();},
    dispose(){mounted?.dispose();mounted=undefined;},
   });
  }

  // Drawing the cage over the view, and its targets.
  function projected(){
   const rows=cage.points.length,columns=cage.points[0].length;
   const screen=cage.points.map(row=>row.map(p=>view.project(p)));
   const faces=cageFaces(cage).map(face=>{
    const corners=face.corners.map(([r,c])=>screen[r][c]);
    let area=0;if(corners.every(Boolean))for(let i=0;i<4;i++){const a=corners[i]!,b=corners[(i+1)%4]!;area+=a[0]*b[1]-b[0]*a[1];}
    return {...face,front:!cage.closed||area<0,screen:corners};
   });
   const ringFront=(row:number)=>{const ring=cage.points[row].map(p=>view.project(p));if(!ring.every(Boolean))return false;let area=0;for(let i=0;i<ring.length;i++){const a=ring[i]!,b=ring[(i+1)%ring.length]!;area+=a[0]*b[1]-b[0]*a[1];}return row===0?area>0:area<0;};
   const rings=cage.closed?[0,rows-1].map(row=>({row,front:ringFront(row)})):[];
   const seenPoint=Array.from({length:rows},()=>Array.from({length:columns},()=>!cage.closed));
   for(const f of faces)if(f.front)for(const [r,c] of f.corners)seenPoint[r][c]=true;
   for(const ring of rings)if(ring.front)for(let c=0;c<columns;c++)seenPoint[ring.row][c]=true;
   return {screen,faces,rings,seenPoint};
  }
  const drawFrame=view.onDraw(()=>draw());
  function draw(){
   if(ended)return;
   const {screen,faces,rings,seenPoint}=projected(),chosen=new Set(choice?.points.map(key)??[]),parts:SVGElement[]=[];
   const make=<K extends keyof SVGElementTagNameMap>(tag:K,attributes:Record<string,string|number>)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attributes))e.setAttribute(k,String(v));return e;};
   // Mirror line: where the middle plane cuts the cage's box, drawn as a dashed outline.
   if(mirror){
    const all=cage.points.flat(),lo=[1,2].map(i=>Math.min(...all.map(p=>p[i]))),hi=[1,2].map(i=>Math.max(...all.map(p=>p[i])));
    const corners=[[lo[0],lo[1]],[hi[0],lo[1]],[hi[0],hi[1]],[lo[0],hi[1]]].map(([y,z])=>view.project([0,y,z]));
    if(corners.every(Boolean))parts.push(make('polygon',{class:'freeform-mirror',points:corners.map(p=>p!.join(',')).join(' ')}));
   }
   const front=new Set(faces.filter(f=>f.front).map(f=>`${f.row},${f.column}`));
   for(const edge of cageEdges(cage)){
    const a=screen[edge.from[0]][edge.from[1]],b=screen[edge.to[0]][edge.to[1]];if(!a||!b)continue;
    // An edge is seen when a face beside it faces the eye (a sheet: always).
    const rows=cage.points.length,columns=cage.points[0].length;
    const beside=edge.line==='row'?[[edge.from[0]-1,edge.from[1]],[edge.from[0],edge.from[1]]]:[[edge.from[0],(edge.from[1]-1+columns)%columns],[edge.from[0],edge.from[1]]];
    const seen=!cage.closed||beside.some(([r,c])=>r>=0&&r<rows-1&&front.has(`${r},${c}`))||edge.line==='row'&&rings.some(ring=>ring.row===edge.from[0]&&ring.front);
    const creased=isCreased(cage,edge.line,edge.index),picked=choice?.kind==='edge'&&choice.edge&&key(choice.edge.from)===key(edge.from)&&key(choice.edge.to)===key(edge.to);
    const line=make('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],class:`freeform-edge${creased?' creased':''}${picked?' chosen':''}${seen?'':' behind'}`});parts.push(line);
    if(seen){const hit=make('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],class:'freeform-hit edge-hit','data-edge':`${edge.line}:${edge.index}:${key(edge.from)}:${key(edge.to)}`});target(hit,{kind:'edge',points:[edge.from,edge.to],edge});parts.push(hit);}
   }
   for(const f of faces){
    if(!f.front||!f.screen.every(Boolean))continue;
    const m=[0,1].map(i=>f.screen.reduce((s,p)=>s+p![i],0)/4),picked=choice?.kind==='face'&&choice.face?.row===f.row&&choice.face.column===f.column;
    parts.push(make('rect',{x:m[0]-5,y:m[1]-5,width:10,height:10,class:`freeform-face${picked?' chosen':''}`}));
    const hit=make('circle',{cx:m[0],cy:m[1],r:16,class:'freeform-hit face-hit','data-face':`${f.row},${f.column}`});target(hit,{kind:'face',points:f.corners,face:{row:f.row,column:f.column}});parts.push(hit);
   }
   for(const ring of rings){
    if(!ring.front)continue;
    const points=cage.points[ring.row].map((_,c)=>[ring.row,c] as CagePoint),m=view.project(cageCentre(cage,points));if(!m)continue;
    const picked=choice?.kind==='ring'&&choice.row===ring.row;
    parts.push(make('rect',{x:m[0]-6,y:m[1]-6,width:12,height:12,class:`freeform-face ring${picked?' chosen':''}`}));
    const hit=make('circle',{cx:m[0],cy:m[1],r:22,class:'freeform-hit face-hit','data-ring':String(ring.row)});target(hit,{kind:'ring',points,row:ring.row});parts.push(hit);
   }
   cage.points.forEach((row,r)=>row.forEach((_,c)=>{
    const at=screen[r][c];if(!at||!seenPoint[r][c])return;
    parts.push(make('circle',{cx:at[0],cy:at[1],r:chosen.has(`${r},${c}`)?8:6,class:`freeform-point${chosen.has(`${r},${c}`)?' chosen':''}`}));
    const hit=make('circle',{cx:at[0],cy:at[1],r:22,class:'freeform-hit point-hit','data-point':`${r},${c}`});target(hit,{kind:'point',points:[[r,c]]});parts.push(hit);
   }));
   // Optional combined 3D manipulator (user setting): compact X/Y/Z axis stems + center move + ring scale circle.
   if(combinedManipulator&&choice){
    const origin3=centre(),o=view.project(origin3);
    if(o){
     const g=make('g',{class:'freeform-gizmo','data-gizmo':'combined'});
     const colors=['#e05858','#46b868','#4b8fe8'],axisNames=['X','Y','Z'],axisHints=[t('Drag along X'),t('Drag along Y'),t('Drag along Z')];
     for(const axis of [0,1,2] as const){
      const tip3=[...origin3] as number[];tip3[axis]+=56*view.scaleAt(origin3);
      const t2=view.project(tip3 as Vec3);if(!t2)continue;
      const dx=t2[0]-o[0],dy=t2[1]-o[1],len=Math.hypot(dx,dy);if(len<8)continue;
      const ux=dx/len,uy=dy/len,ex=o[0]+ux*52,ey=o[1]+uy*52;
      g.append(make('line',{x1:o[0],y1:o[1],x2:ex,y2:ey,stroke:colors[axis],'stroke-width':3,'stroke-linecap':'round'}));
      const knob=make('circle',{cx:ex,cy:ey,r:7,fill:colors[axis],stroke:'#16212c','stroke-width':1.5});
      const hit=make('circle',{cx:ex,cy:ey,r:22,class:'freeform-hit','data-gizmo-axis':axisNames[axis]});
      hit.append(Object.assign(document.createElementNS(ns,'title'),{textContent:axisHints[axis]}));
      hit.addEventListener('pointerdown',event=>{
       if(event.button!==0||!choice)return;event.preventDefault();event.stopPropagation();
       const startX=event.clientX,startY=event.clientY,base=cage,pxPerMm=1/Math.max(1e-4,view.scaleAt(origin3));
       const id=event.pointerId;try{layer.setPointerCapture(id);}catch{}
       let movedFlag=false;
       const onMove=(e:PointerEvent)=>{
        if(e.pointerId!==id||!choice)return;
        const proj=(e.clientX-startX)*ux+(e.clientY-startY)*uy;
        if(!movedFlag&&Math.abs(proj)<3)return;
        if(!movedFlag){movedFlag=true;remember();framesOn();layer.dataset.dragging='true';}
        const by=[0,0,0] as unknown as Vec3;(by as number[])[axis]=proj/pxPerMm;
        cage=moved(base,choice.points,by);changed(false,true);
       };
       const onUp=(e:PointerEvent)=>{
        if(e.pointerId!==id)return;
        window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',onUp);window.removeEventListener('pointercancel',onUp);
        if(layer.hasPointerCapture(id))layer.releasePointerCapture(id);
        if(movedFlag){delete layer.dataset.dragging;framesOff();changed(true);}
       };
       window.addEventListener('pointermove',onMove);window.addEventListener('pointerup',onUp);window.addEventListener('pointercancel',onUp);
      });
      g.append(knob,hit);
     }
     if(choice.kind==='ring'){
      const ringHit=make('circle',{cx:o[0],cy:o[1],r:34,fill:'none',stroke:'#b07ef0','stroke-width':3,'stroke-dasharray':'6 4',class:'freeform-hit','data-gizmo-axis':'size'});
      ringHit.append(Object.assign(document.createElementNS(ns,'title'),{textContent:t('Scale ring')}));
      ringHit.addEventListener('pointerdown',event=>{
       if(event.button!==0||choice?.kind!=='ring')return;event.preventDefault();event.stopPropagation();
       const box=viewHost.getBoundingClientRect(),cx=o[0]+box.left,cy=o[1]+box.top,r0=Math.max(10,Math.hypot(event.clientX-cx,event.clientY-cy)),base=cage;
       const id=event.pointerId;try{layer.setPointerCapture(id);}catch{}
       let movedFlag=false;
       const onMove=(e:PointerEvent)=>{
        if(e.pointerId!==id||choice?.kind!=='ring')return;
        const factor=Math.min(5,Math.max(.05,Math.hypot(e.clientX-cx,e.clientY-cy)/r0));
        if(!movedFlag&&Math.abs(factor-1)<.02)return;
        if(!movedFlag){movedFlag=true;remember();framesOn();layer.dataset.dragging='true';}
        cage=scaleCagePoints(base,choice.points,factor);changed(false,true);
       };
       const onUp=(e:PointerEvent)=>{
        if(e.pointerId!==id)return;
        window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',onUp);window.removeEventListener('pointercancel',onUp);
        if(layer.hasPointerCapture(id))layer.releasePointerCapture(id);
        if(movedFlag){delete layer.dataset.dragging;framesOff();changed(true);}
       };
       window.addEventListener('pointermove',onMove);window.addEventListener('pointerup',onUp);window.addEventListener('pointercancel',onUp);
      });
      g.append(ringHit);
     }
     parts.push(g);
    }
   }
   svg.replaceChildren(...parts);
  }
  /** A tap chooses; a drag moves the choice in the plane of the screen through its middle. */
  function target(element:SVGElement,what:Choice){
   element.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;event.preventDefault();event.stopPropagation();
    const box=viewHost.getBoundingClientRect(),startX=event.clientX,startY=event.clientY;
    const same=choice&&choice.kind===what.kind&&choice.points.map(key).join()===what.points.map(key).join();
    if(!same)choose(what);
    const base=cage,middle=cageCentre(base,what.points),normal=viewDirection(startX-box.left,startY-box.top,middle);
    const from=normal&&view.planePoint(startX-box.left,startY-box.top,middle,normal);
    // The targets are drawn again on every change, so the drag listens on the window, not on the element it started on. A finger's
    // pointer is held by the element it touched (implicit capture), and a removed element sends nothing on: the layer, which
    // stays, takes the pointer over.
    let dragging=false;const id=event.pointerId;
    try{layer.setPointerCapture(id);}catch{/* the pointer is already gone */}
    const move=(e:PointerEvent)=>{
     if(e.pointerId!==id||!from||!normal)return;
     if(!dragging&&Math.hypot(e.clientX-startX,e.clientY-startY)<5)return;
     if(!dragging){dragging=true;remember();framesOn();layer.dataset.dragging='true';}
     const to=view.planePoint(e.clientX-box.left,e.clientY-box.top,middle,normal);if(!to)return;
     cage=moved(base,what.points,sub(to,from));changed(false,true);
    };
    const up=(e:PointerEvent)=>{
     if(e.pointerId!==id)return;
     window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);
     if(layer.hasPointerCapture(id))layer.releasePointerCapture(id);
     if(dragging){delete layer.dataset.dragging;framesOff();changed(true);}
    };
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
   });
  }
  /** The direction the eye looks along at a view position: two points of its ray, on planes 50 mm apart. */
  function viewDirection(x:number,y:number,at:Vec3):Vec3|undefined{
   let best:Vec3|undefined,bestLength=Infinity;
   for(const axis of [0,1,2]){
    const n=[0,0,0] as unknown as Vec3;(n as number[])[axis]=1;
    const o1=[...at] as Vec3,o2=[...at] as Vec3;(o1 as number[])[axis]-=25;(o2 as number[])[axis]+=25;
    const a=view.planePoint(x,y,o1,n),b=view.planePoint(x,y,o2,n);if(!a||!b)continue;
    const d=sub(b,a),l=Math.hypot(...d);if(l>1e-9&&l<bestLength){bestLength=l;best=[d[0]/l,d[1]/l,d[2]/l];}
   }
   return best;
  }

  function end(added?:string){
   if(ended)return;ended=true;close=undefined;clearTimeout(timer);working?.abort();framesOff();
   for(const h of handles)h.dispose();drawFrame();unsubscribe();layer.remove();panel.remove();delete main.dataset.tool;view.showPreview(undefined);options.done(added);
  }
  function commit(){
   if(!result||resultFor!==cage)return;
   if(session.state.revision!==revision){problem.replaceChildren(el('p','',t('The model changed. Start the tool again.')));problem.hidden=false;return;}
   const found=result;
   const bodyWithCage={...found.body,freeform:{cage, ...(cage.closed?{}:{thickness})}};
   if(editId){
    session.withKernel(found.kernel,()=>session.updateExactBody(editId,bodyWithCage,t('Edit freeform')));
    session.select([editId]);end(editId);
    return;
   }
   const ids=session.withKernel(found.kernel,()=>session.addExactBodies([{name:t('Freeform'),body:bodyWithCage}],t('Freeform (prototype)')));
   session.select(ids);end(ids[0]);
  }
  cancel.onclick=()=>end();apply.onclick=()=>commit();
  panel.onkeydown=event=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();end();}
   else if(event.key==='Enter'&&!(event.target instanceof HTMLButtonElement)&&!(event.target instanceof HTMLInputElement)){event.preventDefault();event.stopPropagation();commit();}
   else if(!event.ctrlKey&&!event.metaKey)event.stopPropagation();
  };
  const unsubscribe=session.subscribe(s=>{if(s.revision!==revision)end();});
  paintStarts();choose(undefined);changed(true);frameCage();
  close=()=>end();
 }
 return {open,close(){close?.();},get active(){return !!close;},dispose(){close?.();}};
}
