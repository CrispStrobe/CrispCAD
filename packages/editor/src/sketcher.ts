// SPDX-License-Identifier: BSD-3-Clause
// The sketcher (docs/SKETCHER.md): draws in the 3D view, on a face or a plane, as lines that share points. A bar of icons in
// the view's dock has the tools; sizes are typed at the pointer; what the pointer meets (sketch-infer.ts) becomes a rule that
// dart_csp keeps while parts are dragged. Areas that lines close off fill by themselves and are chosen with a click. What the
// tools do to the sketch is sketch-edit.ts; nothing here changes the model before Save or Extrude.
import {SketchDraft,arrangeDrawing,bulgeAlong,bulgeThrough,chosenDrawnAreas,curvesOfPolylines,drawingFromProfile,drawnCircleOf,drawnCurvePoints,drawnPolyline,drawnRuleGroup,drawnRuleParts,drawnWayOut,drawnContour,emptyDrawing,facePoint,featureValue,inferPlace,insideDrawnRegion,formatEdgeReference,madeCurves,makerOf,measuredRule,nearestOnDrawn,textRunsBack,patternSources,offeredRules,placePoint,snapsOfOther,t} from '@brickwright/cad-core';
import type {OtherBody,CadDocument,DrawingFreedom,DrawnAreaChoice,DrawnArrangement,DrawnCurve,DrawnLoop,DrawnMaker,DrawnPlace,DrawnRule,ExactEdgeReference,SketchFont,FaceFrame,FeatureScalar,NewDrawnRule,SketchCrossing,SketchDrawingProfile,SketchPoint,SketchProfile,SnapTarget,Vec3} from '@brickwright/cad-core';
import {sketchLetters} from '@brickwright/cad-geometry';
import {openDrawingSolver} from './drawing-solve.js';
import {iconButton} from './icons.js';
import type {PartView} from './part-selection.js';
import {readToolValue} from './tool-session.js';

export interface SketcherView extends PartView {
 project(point:Vec3):readonly [number,number]|undefined;
 /** The same for many points of one plane; `key` stays the same while nothing moved. */
 planeProjector(origin:Vec3,u:Vec3,v:Vec3):{readonly key:string;at(x:number,y:number):readonly [number,number]|undefined};
 scaleAt(point:Vec3):number;
 planePoint(x:number,y:number,origin:Vec3,normal:Vec3):Vec3|undefined;
 holdTurning():()=>void;
 bodiesAt(clientX:number,clientY:number):readonly string[];
}
/** An edge a sketch can use, in world millimetres. */
export interface SketcherEdge {readonly points:readonly Vec3[];/** With it, lines taken from the edge follow the body. */readonly name?:ExactEdgeReference;/** For an edge that is not on the face: its lines on the sketch. Only the tool for edges shows these; they come last. */lines?(line:readonly SketchPoint[]):Pick<SketchDrawingProfile,'points'|'curves'>;/** It belongs to another body than the one the sketch lies on. */readonly of?:OtherBody}
export interface SketcherOptions {
 readonly doc:CadDocument;
 /** Where the sketch lies: 0, 0 and the directions of X and Y, in world millimetres. */
 readonly frame:FaceFrame;
 /** Planes to choose from while nothing is drawn yet. */
 readonly planes?:readonly {readonly name:string;readonly frame:FaceFrame;chosen():void}[];
 /** Edges of the face it lies on (world millimetres): shown, met by the pointer, and they close areas with its lines. */
 readonly edges?:readonly SketcherEdge[];
 /** Other bodies whose edges can be used; they are read when the pointer comes to a body. */
 readonly others?:{readonly bodies:ReadonlySet<string>;edges(body:string):Promise<readonly SketcherEdge[]>};
 readonly body?:string;
 /** Where lines of other sketches run through the plane as it is now: points to draw to. */
 readonly crossings?:()=>readonly SketchCrossing[];
 /** Visible 3D construction guide lines lying in the active sketch plane, for snapping while sketching. */
 readonly guideLines?:()=>readonly [SketchPoint,SketchPoint][];
 readonly view:SketcherView;readonly viewHost:HTMLElement;
 readonly dock:{add(bar:HTMLElement,name:string):void;remove(bar:HTMLElement):void};
 readonly profile?:SketchProfile;readonly name:string;
 /** What the main button does with the closed areas (undefined: the sketch is only saved). */
 readonly solid?:{readonly icon:string;readonly label:string};
 say(message:string):void;
 /** `solid`: go on to a solid with it. */
 done(sketch:{name:string;profile:SketchDrawingProfile},solid:boolean):void;
 cancelled():void;
 /** Reads a DXF or SVG as a sketch. */
 read?(file:File):Promise<SketchProfile>;
}
export type SketcherTool='select'|'point'|'line'|'arc'|'curve'|'rectangle'|'middle-rectangle'|'rounded-rectangle'|'circle'|'ellipse'|'polygon'|'star'|'slot'|'center-slot'|'text'|'fillet'|'chamfer'|'trim'|'offset'|'mirror'|'pattern'|'transform'|'size'|'use';
type P=readonly [number,number];
interface Field {key:string;sign:string;label:string;unit:'mm'|'°'|''|'text';min?:number}
interface Made {next?:string;after?:string;closed?:boolean;/** The maker that was made. */made?:string;values:Record<string,number>}
const dist=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const shown=(v:number)=>String(Number(v.toFixed(2))+0);
const NS='http://www.w3.org/2000/svg';

export function mountSketcher(options:SketcherOptions){
 const {doc,view,viewHost}=options,value=(v:FeatureScalar,unit?:'mm'|'deg'|'scalar')=>featureValue(v,doc,unit);let frame=options.frame;
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
 const world=(p:P):Vec3=>facePoint(frame,p[0],p[1]);
 const local=(p:readonly number[]):SketchPoint=>{const d=[0,1,2].map(i=>p[i]-frame.origin[i]);return [d[0]*frame.u[0]+d[1]*frame.u[1]+d[2]*frame.u[2],d[0]*frame.v[0]+d[1]*frame.v[1]+d[2]*frame.v[2]];};
 const edges:SketcherEdge[]=[...(options.edges??[])],ownEdges=edges.length;
 const outlines=edges.map(edge=>edge.points.map(local)),polylines=outlines.filter((_,i)=>!edges[i].lines),beside=curvesOfPolylines(polylines);
 // Every edge that can become a line, also those that are not on the face.
 const usable={points:{...beside.points},curves:[...beside.curves],edge:{...beside.edge}};
 const linesOf=(i:number)=>edges[i].lines?.(outlines[i])??curvesOfPolylines([outlines[i]]);
 const offer=(edge:SketcherEdge,i:number)=>{if(!edge.lines)return;const {points,curves}=linesOf(i),as=(id:string)=>`b${i}-${id}`;for(const [id,p] of Object.entries(points))usable.points[as(id)]=p;for(const c of curves){usable.curves.push(c.kind==='circle'?{...c,id:as(c.id),center:as(c.center)}:{...c,id:as(c.id),from:as(c.from),to:as(c.to)});usable.edge[as(c.id)]=i;}};
 edges.forEach(offer);
 /** Other bodies the pointer came to: their edges join the usable ones as soon as the kernel has read them. */
 const readBodies=new Map<string,Promise<void>>();
 function readOthers(event:{clientX:number;clientY:number}):Promise<void>|undefined{
  const others=options.others;if(!others||tool!=='use')return undefined;const at=view.bodiesAt(event.clientX,event.clientY);return readBodiesOf(at.filter(id=>others.bodies.has(id)));
 }
 /** `quiet`: only to snap to, while something else is drawn; what cannot be read then is told when it is asked for. */
 function readBodiesOf(bodies:readonly string[],quiet=false):Promise<void>|undefined{
  const others=options.others!,fresh=bodies.filter(id=>!readBodies.has(id));if(!fresh.length)return undefined;
  const on=frame;if(!quiet)options.say(t('Reading edges and faces…'));
  const all=Promise.all(fresh.map(body=>{const reading=others.edges(body).then(list=>{if(ended||frame!==on)return;const from=edges.length;for(const edge of list){outlines.push(edge.points.map(local));edges.push(edge);offer(edge,edges.length-1);}readRange.set(body,[from,edges.length]);});readBodies.set(body,reading);return reading.catch(error=>{if(quiet){if(readBodies.get(body)===reading)readBodies.delete(body);unread.add(body);}else say(error);});})).then(()=>{if(ended)return;if(!quiet)options.say('');draw();});
  return all;
 }
 /** Where the edges of a body lie in the list, and bodies that could not be read while drawing. */
 const readRange=new Map<string,readonly [number,number]>(),unread=new Set<string>();
 /** The bodies the pointer rested on last while something is drawn: their edges are shown and met by it, but close no areas and tie nothing to the body. */
 let near:readonly string[]=[],resting:ReturnType<typeof setTimeout>|undefined,met:{key:string;targets:readonly SnapTarget[];beside:Pick<SketchDrawingProfile,'points'|'curves'>}|undefined;
 const SNAP_EDGES=1500,drawing=()=>tool!=='use'&&tool!=='trim'&&(tool!=='select'||!!grab);
 const nearEdges=()=>drawing()?near.flatMap(id=>{const range=readRange.get(id);return range&&range[1]-range[0]<=SNAP_EDGES?[{id,range}]:[];}):[];
 function snapsNear(){
  const list=nearEdges();if(!list.length)return undefined;const key=list.map(({id,range})=>`${id}:${range[0]}`).join();if(met?.key===key)return met;
  const all=list.map(({id,range:[from,to]},n)=>{const name=doc.nodes[id]?.name??id,found=snapsOfOther(Array.from({length:to-from},(_,i)=>linesOf(from+i)),{corner:t`corner of ${name}`,middle:t`middle of an edge of ${name}`,centre:t`centre of an edge of ${name}`}),as=(k:string)=>`${n}${k}`;
   return {targets:found.targets,points:Object.fromEntries(Object.entries(found.points).map(([k,p])=>[as(k),p])),curves:found.curves.map((c):DrawnCurve=>c.kind==='circle'?{...c,id:as(c.id),center:as(c.center)}:{...c,id:as(c.id),from:as(c.from),to:as(c.to)})};});
  return met={key,targets:all.flatMap(e=>e.targets),beside:{points:Object.assign({},...all.map(e=>e.points),beside.points) as Record<string,SketchPoint>,curves:[...beside.curves,...all.flatMap(e=>e.curves)]}};
 }
 /** Reading takes the exact kernel a moment, and a body on the way of the pointer is not meant: only where it rests. */
 function restOn(event:{clientX:number;clientY:number}){
  clearTimeout(resting);const others=options.others;if(!others?.bodies.size||!drawing())return;const {clientX,clientY}=event;
  resting=setTimeout(()=>{
   if(ended||!drawing())return;const under=(x:number,y:number)=>view.bodiesAt(clientX+x,clientY+y).filter(id=>others.bodies.has(id)&&!unread.has(id));
   // A corner is mostly come to from beside the body.
   let found=under(0,0);for(const [x,y] of [[-8,-8],[8,-8],[8,8],[-8,8]])if(!found.length)found=under(x,y);
   if(!found.length||found.join()===near.join())return;
   near=found;if(!readBodiesOf(found,true))draw();
  },180);
 }
 /** On another plane they fall elsewhere. */
 function forgetOthers(){readBodies.clear();readRange.clear();unread.clear();near=[];met=undefined;edges.length=outlines.length=ownEdges;for(const id of Object.keys(usable.points))if(!Object.hasOwn(beside.points,id))delete usable.points[id];usable.curves=[...beside.curves];usable.edge={...beside.edge};edges.forEach(offer);}
 const flat=polylines.flat(),span=flat.length?Math.max(Math.max(...flat.map(p=>p[0]))-Math.min(...flat.map(p=>p[0])),Math.max(...flat.map(p=>p[1]))-Math.min(...flat.map(p=>p[1]))):50;
 const targets:SnapTarget[]=[{at:[0,0],kind:'origin',label:t('0, 0 of the sketch')},...Object.entries(beside.points).map(([id,at])=>({at,kind:id.endsWith('m')?'middle' as const:'corner' as const,label:id.endsWith('m')?t('middle'):t('corner of the face')})),
  ...beside.curves.flatMap(c=>{const line=drawnPolyline(beside,c);return c.kind==='circle'||line.length<2?[]:[{at:c.kind==='line'?[(line[0][0]+line[1][0])/2,(line[0][1]+line[1][1])/2] as SketchPoint:line[Math.floor(line.length/2)],kind:'edge-middle' as const,label:t('middle of the edge')}];})];

 let crossings=options.crossings?.()??[];const crossed=():SnapTarget[]=>crossings.map(({at,sketch})=>({at,kind:'corner',label:t`on ${sketch}`}));

 // ---- State ----
 let base=options.profile?drawingFromProfile(options.profile,doc):emptyDrawing(`sketch-${Math.random().toString(36).slice(2,10)}`),good=base,freedom:DrawingFreedom|undefined;
 let areaChoice:DrawnAreaChoice[]|undefined=base.areas,past:SketchDrawingProfile[]=[],future:SketchDrawingProfile[]=[],goodPast=0,epoch=0,ended=false;
 let tool:SketcherTool='select',placed:DrawnPlace[]=[],after:string|undefined,chainStart:string|undefined,typed=new Map<string,string>(),cursor:{raw:SketchPoint;place:DrawnPlace}|undefined,hover:string|undefined,hoverArea=-1,helper=false,wrong=new Set<string>();
 let selected=new Set<string>(),picked:{points:string[];curves:string[]}={points:[],curves:[]},along:'x'|'y'|undefined,editing:string|undefined,remaking:string|undefined,font:SketchFont='sans',sides=6,tips=5,corner:FeatureScalar|undefined,roundCorner:FeatureScalar=3,acrossFlats=false,offsetChain:string[]=[],row=true;
 const solver=openDrawingSolver(doc);
 const mm=()=>view.scaleAt(world(cursor?.raw??[0,0])),tolerance=()=>9*mm();
 /** Round lengths that fit the zoom: 0.1, 0.5, 1, 5 … */
 const step=()=>{const px=mm()*4;return [.05,.1,.5,1,5,10,50].find(s=>s>=px)??100;};

 // ---- The layer over the view ----
 const layer=el('div','sketcher'),svg=document.createElementNS(NS,'svg'),top=el('div','sketcher sketch-top');layer.append(svg);viewHost.append(layer,top);
 const paths=Object.fromEntries((['area','area-on','area-hover','edge','axis','guide','dim','halo','helper','free','settled','selected','hover','wrong','new','cut','point','point-settled','point-on','box'] as const).map(name=>{const p=document.createElementNS(NS,'path');p.setAttribute('class',`sketch-${name}`);svg.append(p);return [name,p];})) as Record<string,SVGPathElement>;
 const live=el('div','sketch-live');live.hidden=true;const note=el('span','sketch-note');note.hidden=true;const labels=el('div','sketch-labels');layer.append(labels,note);top.append(live);
 const release=view.holdTurning(),guard=view.pickParts({body:options.body??'',tap(){},end(){}} as never);

 // ---- The bar ----
 const bar=el('div','view-bar sketch-bar');bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',t('Sketch'));
 const buttons=new Map<string,HTMLButtonElement>(),flyout=el('div','sketch-flyout');flyout.hidden=true;top.append(flyout);
 const act=(key:string,icon:string,label:string,run:()=>void)=>{const b=iconButton(icon,label,run);b.dataset.sketchTool=key;buttons.set(key,b);bar.append(b);return b;};
 if(options.solid)act('solid',options.solid.icon,options.solid.label,()=>finish(true));
 act('save','Save sketch',t('Save the sketch'),()=>finish(false));act('close','Close',t('Leave without a change'),()=>leave());
 const variants:[string,[SketcherTool,string,string][]][]=[
  ['select',[['select','Select',t('Select and drag')]]],['point',[['point','Draw point',t('Draw point')]]],['line',[['line','Draw line',t('Line (L); A: arc')]]],['arc',[['arc','Draw arc',t('Arc (A)')]]],['curve',[['curve','Draw curve',t('Curve through points')]]],
  ['rectangle',[['rectangle','Draw rectangle',t('Rectangle (R)')],['middle-rectangle','Draw rectangle from middle',t('Rectangle from its middle')],['rounded-rectangle','Draw rounded rectangle',t('Rounded rectangle')]]],
  ['circle',[['circle','Draw circle',t('Circle (C)')],['ellipse','Draw ellipse',t('Ellipse')]]],['polygon',[['polygon','Draw polygon',t('Polygon')],['star','Draw star',t('Star')]]],['slot',[['slot','Draw slot',t('Slot')],['center-slot','Draw slot from middle',t('Slot from its middle')]]],['text',[['text','Draw text',t('Text')]]],
  ['fillet',[['fillet','Round edges',t('Round corners')],['chamfer','Bevel edges',t('Bevel corners')]]],['trim',[['trim','Trim lines',t('Trim (T)')]]],['offset',[['offset','Offset lines',t('Offset (O)')]]],
  ['mirror',[['mirror','Mirror',t('Mirror')]]],['pattern',[['pattern','Pattern',t('Pattern')]]],['transform',[['transform','Turn and size',t('Turn and size')]]],['size',[['size','Set size',t('Set a size (D)')]]]];
 const groupOf=new Map<SketcherTool,string>();
 for(const [group,list] of variants){
  let last=0;for(const [name] of list)groupOf.set(name,group);
  const kinds=()=>openFlyout(b,list.map(([name,icon,label],i)=>iconButton(icon,label,()=>{last=i;flyout.hidden=true;const next=iconButton(icon,label);b.replaceChildren(...next.childNodes);b.title=label;b.setAttribute('aria-label',label);setTool(name);})));
  // A second press on the tool, or a long one, offers its other kinds; the first only takes it, so nothing opens under a finger.
  const b=act(group,list[0][1],list[0][2],()=>{if(list.length>1&&tool===list[last][0]&&flyout.hidden&&!placed.length)kinds();else setTool(list[last][0]);});
  if(list.length>1)b.addEventListener('contextmenu',event=>{event.preventDefault();kinds();});
  if(list.length>1)b.classList.add('has-more');
 }
 if(options.planes?.length){const b=act('plane','Show workplane',t('Choose the plane'),()=>openFlyout(b,options.planes!.map(plane=>{const e=el('button','',plane.name);e.type='button';e.onclick=()=>{flyout.hidden=true;frame=plane.frame;plane.chosen();forgetOthers();crossings=options.crossings?.()??[];changed();};return e;})));}
 act('helper','Helper line',t('Helper lines (X)'),()=>toggleHelper());
 if(usable.curves.length||options.others?.bodies.size)act('use','Use face edges',options.others?.bodies.size?t('Use edges of bodies'):t('Use edges of the body'),()=>setTool('use'));
 if(options.read){const file=el('input');file.type='file';file.accept='.dxf,.svg';file.hidden=true;file.setAttribute('aria-label',t('Import DXF or SVG'));layer.append(file);act('import','Import source',t('Import DXF or SVG'),()=>file.click());file.onchange=async()=>{const f=file.files?.[0];file.value='';if(!f)return;try{const got=drawingFromProfile(await options.read!(f),doc);selected.clear();apply(d=>{const names=new Map(Object.entries(got.points).map(([id,p])=>[id,d.point(p)]));for(const c of got.curves){const ids=c.kind==='circle'?d.circle(names.get(c.center)!,c.radius):c.kind==='arc'?d.arc(names.get(c.from)!,names.get(c.to)!,c.bulge):d.line(names.get(c.from)!,names.get(c.to)!);selected.add(ids);}});}catch(error){say(error);}};}
 const rulesBar=el('div','view-bar sketch-rules-bar');rulesBar.setAttribute('role','toolbar');rulesBar.setAttribute('aria-label',t('For what is chosen'));rulesBar.hidden=true;
 options.dock.add(bar,'body');options.dock.add(rulesBar,'body');
 function openFlyout(at:HTMLElement,items:HTMLElement[]){
  flyout.replaceChildren(...items);flyout.hidden=false;const a=at.getBoundingClientRect(),h=viewHost.getBoundingClientRect(),side=bar.dataset.dock,size=flyout.getBoundingClientRect();
  const x=side==='left'?a.right-h.left+8:side==='right'?a.left-h.left-size.width-8:a.left-h.left,y=side==='top'?a.bottom-h.top+8:side==='bottom'?a.top-h.top-size.height-8:a.top-h.top;
  flyout.style.left=`${Math.max(4,Math.min(h.width-size.width-4,x))}px`;flyout.style.top=`${Math.max(4,Math.min(h.height-size.height-4,y))}px`;
 }
 const say=(given:unknown)=>options.say(given instanceof Error?given.message:String(given));

 // ---- Changing the sketch ----
 let arranged:{own:DrawnArrangement;all:DrawnArrangement;for:SketchDrawingProfile}|undefined;
 const everything=(p:SketchDrawingProfile)=>beside.curves.length?{points:{...p.points,...beside.points},curves:[...p.curves,...beside.curves]}:p;
 /** What the last look for areas took (ms), and whether what is shown of them is from before a drag. */
 let arrangeTook=0;const dragging=()=>!!grab?.moved&&['move','radius','bend','handle','grip'].includes(grab.what);
 const areas=()=>{
  if(arranged?.for===base)return arranged;const began=performance.now(),own=arrangeDrawing(base);
  arranged={own,all:beside.curves.length&&base.curves.some(c=>!c.construction)?arrangeDrawing(everything(base)):own,for:base};arrangeTook=performance.now()-began;return arranged;
 };
 /** The chosen areas: by nesting until one is clicked. */
 function chosen():number[]{
  const {own,all}=areas();if(areaChoice)return chosenDrawnAreas(all.areas,areaChoice);
  if(own===all)return chosenDrawnAreas(all.areas);const on=chosenDrawnAreas(own.areas).map(i=>own.areas[i]);
  return all.areas.flatMap((area,i)=>on.some(o=>insideDrawnRegion(area.at,o))?[i]:[]);
 }
 function keep(next:SketchDrawingProfile,undo=true){if(undo){past.push({...base,areas:areaChoice});future=[];}base=next;}
 const settle=(p:SketchDrawingProfile,f?:DrawingFreedom)=>{base=good=p;goodPast=past.length;if(f)freedom=f;wrong.clear();};
 async function resolve(before:ReadonlySet<string>,asked=false){
  const mine=++epoch,given=base;
  try{
   let s=await solver.solve(given,{freedom:true});if(ended||mine!==epoch||!s)return;
   if(!s.ok){wrong=new Set(s.rules);base=good;past.length=goodPast;changed();wrong=new Set(s.rules);draw();say(t('These rules do not go together. The last change was taken back.'));return;}
   // A new rule that says nothing new is left out.
   const spare=new Set(s.freedom?.spare.filter(id=>!before.has(id)&&(asked||!('value' in (s as {profile:SketchDrawingProfile}).profile.rules!.find(r=>r.id===id)!)))??[]);
   if(spare.size){const p=s.profile,rules=p.rules!.filter(r=>!spare.has(r.id));s={...s,profile:{...p,rules:rules.length?rules:undefined} as SketchDrawingProfile,freedom:{...s.freedom!,spare:s.freedom!.spare.filter(id=>!spare.has(id))}};if(!rules.length)delete s.profile.rules;if(asked)say(t('This already follows from the other rules.'));}
   settle(s.profile,s.freedom);changed();
  }catch(error){if(!ended&&mine===epoch){base=good;past.length=goodPast;changed();say(error);}}
 }
 /** Runs a tool on a copy; the sketch shows it at once and is solved right after. */
 function apply<T>(change:(d:SketchDraft)=>T,asked=false):T|undefined{
  const draft=new SketchDraft(base);let result:T;try{result=change(draft);}catch(error){say(error);return undefined;}
  const before=new Set((base.rules??[]).map(r=>r.id));keep(draft.profile);const ids=new Set([...Object.keys(base.points),...base.curves.map(c=>c.id),...(base.rules??[]).map(r=>r.id)]);selected=new Set([...selected].filter(id=>ids.has(id)));
  options.say('');changed();void resolve(before,asked);return result;
 }
 function step1(from:SketchDrawingProfile[],to:SketchDrawingProfile[]){if(placed.length){reset();changed();return;}const p=from.pop();if(!p)return;to.push({...base,areas:areaChoice});base=p;areaChoice=p.areas;selected.clear();goodPast=Math.min(goodPast,past.length);good=p;changed();void resolve(new Set((p.rules??[]).map(r=>r.id)));}

 // ---- Tools ----
 const fieldsOf:Partial<Record<SketcherTool,()=>Field[]>>={
  line:()=>placed.length?[{key:'l',sign:'↔',label:t('Length'),unit:'mm'},{key:'a',sign:'∠',label:t('Angle'),unit:'°',min:-360}]:[],
  arc:()=>placed.length===2||placed.length===1&&after?[{key:'r',sign:'R',label:t('Radius'),unit:'mm'}]:placed.length?[{key:'l',sign:'↔',label:t('Length'),unit:'mm'}]:[],
  rectangle:()=>placed.length?[{key:'w',sign:'↔',label:t('Width'),unit:'mm'},{key:'h',sign:'↕',label:t('Height'),unit:'mm'},{key:'r',sign:'◜',label:t('Corner radius'),unit:'mm',min:0}]:[],
  'rounded-rectangle':()=>[...(placed.length?[{key:'w',sign:'↔',label:t('Width'),unit:'mm' as const},{key:'h',sign:'↕',label:t('Height'),unit:'mm' as const}]:[]),{key:'r',sign:'◜',label:t('Corner radius'),unit:'mm',min:0}],
  circle:()=>placed.length?[{key:'d',sign:'⌀',label:t('Diameter'),unit:'mm'}]:[],
  ellipse:()=>placed.length===1?[{key:'d',sign:'↔',label:t('Width'),unit:'mm'}]:placed.length?[{key:'e',sign:'↕',label:t('Height'),unit:'mm'}]:[],
  polygon:()=>[...(placed.length?[{key:'d',sign:acrossFlats?'↔':'⌀',label:acrossFlats?t('Across flats'):t('Diameter'),unit:'mm' as const}]:[]),{key:'n',sign:'#',label:t('Sides'),unit:'',min:3}],
  star:()=>[...(placed.length?[{key:'d',sign:'⌀',label:t('Diameter'),unit:'mm' as const}]:[]),{key:'n',sign:'#',label:t('Tips'),unit:'',min:3}],
  slot:()=>placed.length===1?[{key:'l',sign:'↔',label:t('Length'),unit:'mm'}]:placed.length?[{key:'w',sign:'↕',label:t('Width'),unit:'mm'}]:[],
  fillet:()=>[{key:'r',sign:'R',label:t('Radius'),unit:'mm'}],chamfer:()=>[{key:'r',sign:'◺',label:t('Bevel'),unit:'mm'}],
  offset:()=>offsetChain.length?[{key:'d',sign:'⇥',label:t('Distance'),unit:'mm'}]:[],
  pattern:()=>curvesSelected().length?row?[{key:'n',sign:'#',label:t('Count'),unit:'',min:1},{key:'x',sign:'↔',label:t('Spacing across'),unit:'mm',min:-1e5},{key:'m',sign:'#',label:t('Rows'),unit:'',min:1},{key:'y',sign:'↕',label:t('Spacing up'),unit:'mm',min:-1e5}]:[{key:'n',sign:'#',label:t('Count'),unit:'',min:2},{key:'a',sign:'∠',label:t('Angle'),unit:'°',min:-360}]:[],
  transform:()=>curvesSelected().length?[{key:'a',sign:'∠',label:t('Angle'),unit:'°',min:-360},{key:'f',sign:'×',label:t('Factor'),unit:'',min:.01}]:[],
  size:()=>measured()?[{key:'v',sign:'',label:t('Size'),unit:'mm',min:0}]:[],
 };
 fieldsOf['middle-rectangle']=fieldsOf.rectangle;fieldsOf['center-slot']=fieldsOf.slot;
 const rowFields=():Field[]=>[{key:'n',sign:'#',label:t('Count'),unit:'',min:1},{key:'x',sign:'↔',label:t('Spacing across'),unit:'mm',min:-1e5},{key:'m',sign:'#',label:t('Rows'),unit:'',min:1},{key:'y',sign:'↕',label:t('Spacing up'),unit:'mm',min:-1e5}],roundFields=():Field[]=>[{key:'n',sign:'#',label:t('Count'),unit:'',min:1},{key:'a',sign:'∠',label:t('Angle'),unit:'°',min:-360}];
 const textFields=():Field[]=>[{key:'t',sign:'',label:t('Text'),unit:'text'},{key:'s',sign:'↕',label:t('Letter height'),unit:'mm',min:.1},{key:'a',sign:'∠',label:t('Angle'),unit:'°',min:-360}];
 fieldsOf.text=textFields;
 const maker=()=>remaking?base.made?.find(m=>m.id===remaking):undefined;
 const makerFields=(m:DrawnMaker):Field[]=>m.kind==='rows'?rowFields():m.kind==='round'?roundFields():m.kind==='text'?textFields().filter(f=>f.key!=='a'||!(m.along&&follow)):[];
 const fields=():Field[]=>maker()?makerFields(maker()!):editing?[{key:'v',sign:'',label:t('Size'),unit:'mm',min:0}]:fieldsOf[tool]?.()??[];
 /** What was typed in a field, as written (a formula stays one) and as a number. */
 function given(key:string):{raw:FeatureScalar;v:number}|undefined{
  const text=typed.get(key)?.trim();if(!text)return undefined;const f=fields().find(f=>f.key===key);if(f?.unit==='text')return {raw:text,v:0};
  try{const raw=readToolValue(text,doc,f?.unit==='°'?'°':'mm',f?.min??.01,1e5);return {raw,v:featureValue(raw,doc,f?.unit==='°'?'deg':'mm')};}catch{return undefined;}
 }
 const curvesSelected=()=>base.curves.filter(c=>selected.has(c.id)).map(c=>c.id),pointsSelected=()=>Object.keys(base.points).filter(id=>selected.has(id));
 /** All that belongs to a line: everything its maker made, but edges of the face one by one. */
 const whole=(id:string):string[]=>{const m=makerOf(base,id);return m&&m.kind!=='face'&&base.curves.some(c=>c.id===id)?madeCurves(base,m.id).map(c=>c.id):[id];};
 /** The drawn points that move when these curves are moved. */
 function movable(ids:readonly string[]):Set<string>{
  const found=new Set<string>(),seen=new Set<string>();
  const visit=(id:string)=>{const m=makerOf(base,id);if(!m){const c=base.curves.find(c=>c.id===id);if(c)for(const p of drawnCurvePoints(c))if(!makerOf(base,p))found.add(p);return;}if(seen.has(m.id))return;seen.add(m.id);if(m.kind==='curve')m.through.forEach(p=>found.add(p));else if(m.kind==='text')found.add(m.at);else if(m.kind==='rows'||m.kind==='round')patternSources(base,m.of).forEach(c=>visit(c.id));};
  ids.forEach(visit);return found;
 }
 /** The one maker of all that is chosen. */
 const chosenMaker=():DrawnMaker|undefined=>{const ids=curvesSelected(),m=ids.length?makerOf(base,ids[0]):undefined;return m&&ids.every(id=>makerOf(base,id)===m)?m:undefined;};
 let lettering:{key:string;made:ReturnType<typeof sketchLetters>}|undefined;
 /** Whether text follows the line it is put on, and on the other side of it. */
 let follow=true,otherSide=false;
 const outlinesOf=(text:string)=>{const key=`${font}|${text}`;if(lettering?.key!==key)lettering={key,made:sketchLetters(text,font)};return lettering.made;};
 /** What is typed for a maker, put into a copy of the sketch. */
 function remakeIn(d:SketchDraft):void{
  const m=d.maker(remaking!);if(!m)return;const raw=(key:string)=>given(key)?.raw;
  if(m.kind==='rows'){const rows=raw('m')??m.rows,up=raw('y')??m.up;d.setRepeat(m.id,{count:raw('n')??m.count,across:raw('x')??m.across,...(rows!==undefined||up!==undefined?{rows:rows??1,up:up??m.across}:{})},value);}
  else if(m.kind==='round')d.setRepeat(m.id,{count:raw('n')??m.count,angle:raw('a')??m.angle},value);
  else if(m.kind==='text'){const text=String(raw('t')??m.text);const along=follow?m.along??d.lineAt({point:m.at,on:(d.rules.filter(r=>r.kind==='on'&&r.point===m.at) as {curve:string}[]).map(r=>r.curve)}):undefined;d.text(m.at,{text,font,size:raw('s')??m.size,angle:raw('a')??m.angle,...(along?{along,flip:(m.along?!!m.flip:textRunsBack(d,along,d.points[m.at]))!==otherSide}:{})},outlinesOf(text),value,m.id);}
 }
 function openMaker(id:string){const m=base.made?.find(m=>m.id===id);if(!m||!makerFields(m).length)return;setTool('select');remaking=id;if(m.kind==='text'){font=m.font;follow=!!m.along;otherSide=false;}selected=new Set(madeCurves(base,id).map(c=>c.id));changed();focusLive();}
 function setMaker(){const id=remaking!,bad=fields().find(f=>typed.get(f.key)?.trim()&&!given(f.key));if(bad){say(t`${bad.label}: enter a number that fits.`);return;}apply(d=>remakeIn(d));reset();selected=new Set(madeCurves(base,id).map(c=>c.id));changed();}
 const helped=(d:SketchDraft,known:ReadonlySet<string>)=>{if(helper)d.setConstruction(d.curves.filter(c=>!known.has(c.id)).map(c=>c.id),true);};
 const unit=(a:P,b:P):SketchPoint=>{const l=dist(a,b)||1;return [(b[0]-a[0])/l,(b[1]-a[1])/l];};
 const centreOfSelection=():SketchPoint=>{const pts=base.curves.filter(c=>selected.has(c.id)).flatMap(c=>lineOf(base,c).line);if(!pts.length)return [0,0];const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);return [(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2];};
 /** Draws what the tool makes with the pointer where it is; undefined while it needs another click first. */
 function make(d:SketchDraft,place:DrawnPlace,raw:P):Made|undefined{
  const known=new Set(d.curves.map(c=>c.id)),[a,b]=placed,values:Record<string,number>={},result=(made:Partial<Made>={}):Made=>{helped(d,known);return {values,...made};};
  const turnedWays=(line:string,from:string,to:string,way=place.way)=>{if(!way)return;if('to' in way){if(d.curves.some(c=>c.id===way.to))d.rule({kind:way.kind,a:way.to,b:line});}else d.rule({kind:way.kind,a:from,b:to});};
  if(tool==='point'){placePoint(d,place);return result();}
  if(tool==='line'&&a){
   const l=given('l'),angle=given('a');let at=place.at,at1=place;
   if(l||angle){const dir=angle?[Math.cos(angle.v*Math.PI/180),Math.sin(angle.v*Math.PI/180)] as SketchPoint:unit(a.at,place.at),long=l?l.v:Math.max(.01,dist(a.at,place.at));at=[a.at[0]+dir[0]*long,a.at[1]+dir[1]*long];at1={at,label:'',guides:place.guides,...(angle?angle.v%180===0?{way:{kind:'horizontal'}}:angle.v%90===0?{way:{kind:'vertical'}}:{}:place.way?{way:place.way}:{})};}
   if(dist(a.at,at)<.005)return undefined;const p=placePoint(d,a),q=placePoint(d,at1),id=d.line(p,q);turnedWays(id,p,q,at1.way);if(l)d.rule({kind:'distance',a:p,b:q,value:l.raw});
   values.l=dist(a.at,at);values.a=Math.atan2(at[1]-a.at[1],at[0]-a.at[0])*180/Math.PI;return result({next:q,after:id,closed:q===chainStart||!!place.point&&!!at1.point&&d.at(q).length>1});
  }
  if(tool==='arc'&&a){
   const out=after&&a.point&&d.curves.some(c=>c.id===after)?drawnWayOut(d,d.curve(after),a.point):undefined,radius=given('r');
   if(out||b){
    const end=out?place:b;if(dist(a.at,end.at)<.005)return undefined;
    const p=placePoint(d,a),q=placePoint(d,end);let k=out?bulgeAlong(a.at,end.at,out):bulgeThrough(a.at,b.at,raw);
    if(radius&&!out){const half=Math.min(1,dist(a.at,b.at)/2/radius.v);k=Math.tan(Math.asin(half)/2)*(k<0?-1:1);}
    const id=d.arc(p,q,k),c=drawnCircleOf(d,d.curve(id));if(out&&d.curve(id).kind==='arc')d.rule({kind:'tangent',a:after!,b:id});if(radius&&d.curve(id).kind==='arc')d.rule({kind:'radius',curve:id,value:radius.raw});
    if(c)values.r=c.radius;return result({next:q,after:id,closed:q===chainStart||!!end.point&&d.at(q).length>1});
   }
   const p=placePoint(d,a),l=given('l'),u=unit(a.at,place.at),at=l?[a.at[0]+u[0]*l.v,a.at[1]+u[1]*l.v] as SketchPoint:place.at;if(dist(a.at,at)<.005)return undefined;values.l=dist(a.at,at);d.line(p,d.point(at),true);return {values};
  }
  if(tool==='curve'&&a){const points=[...placed,place].filter((p,i,all)=>!i||dist(p.at,all[i-1].at)>.005),closed=points.length>3&&dist(points[0].at,points[points.length-1].at)<.005;if(points.length<2)return undefined;return result({made:d.curveThrough((closed?points.slice(0,-1):points).map(p=>placePoint(d,p)),value,closed)});}
  if((tool==='rectangle'||tool==='middle-rectangle'||tool==='rounded-rectangle')&&a){
   const middle=tool==='middle-rectangle',rounded=tool==='rounded-rectangle',w=given('w'),h=given('h'),r=given('r'),k=middle?.5:1,sx=place.at[0]<a.at[0]?-1:1,sy=place.at[1]<a.at[1]?-1:1,at:SketchPoint=[w?a.at[0]+sx*w.v*k:place.at[0],h?a.at[1]+sy*h.v*k:place.at[1]];
   if(Math.abs(at[0]-a.at[0])<.005||Math.abs(at[1]-a.at[1])<.005)return undefined;placePoint(d,a);if(!w&&!h)placePoint(d,place);
   const {corners:c}=middle?d.centredRectangle(a.at,at):d.rectangle(a.at,at);if(w)d.rule({kind:'distance',a:c[0],b:c[1],value:w.raw});if(h)d.rule({kind:'distance',a:c[1],b:c[2],value:h.raw});
   const width=Math.abs(at[0]-a.at[0])/k,height=Math.abs(at[1]-a.at[1])/k;
   const rRaw=r?.raw??(rounded?roundCorner:undefined),rDesired=r?r.v:rounded?value(roundCorner):0,maxR=Math.min(width,height)/2-.01;
   const rApplied=rDesired>0&&maxR>.01?Math.min(rDesired,maxR):0;
   if(rApplied>0)d.fillets(c,rApplied,rRaw!==undefined&&rApplied===rDesired?rRaw:rApplied);
   values.w=width;values.h=height;values.r=rApplied;return result();
  }
  if(tool==='circle'&&a){
   const size=given('d'),free=!place.label,r=size?size.v/2:free?Math.max(step(),Math.round(2*dist(a.at,raw)/step())*step())/2:dist(a.at,place.at);if(r<.005)return undefined;
   const id=d.circle(placePoint(d,a),r);if(size)d.rule({kind:'diameter',curve:id,value:size.raw});else if(place.point&&d.points[place.point])d.rule({kind:'on',point:place.point,curve:id});values.d=2*r;return result();
  }
  if(tool==='ellipse'&&a){
   const u=unit(a.at,(b??place).at),size=given('d'),half=b?dist(a.at,b.at):size?size.v/2:dist(a.at,place.at);if(half<.005)return undefined;
   const tip:SketchPoint=[a.at[0]+u[0]*half,a.at[1]+u[1]*half],e=given('e'),other=!b?half/2:e?e.v/2:Math.abs(-(raw[0]-a.at[0])*u[1]+(raw[1]-a.at[1])*u[0]);if(!b)values.d=2*half;else values.e=2*other;if(other<.005)return undefined;d.ellipse(a.at,tip,other);return result();
  }
  if((tool==='polygon'||tool==='star')&&a){
   const n=Math.round(given('n')?.v??(tool==='star'?tips:sides)),cosHalf=Math.cos(Math.PI/Math.max(3,n));
   const size=given('d'),u=unit(a.at,place.at),r=size?(tool==='polygon'&&acrossFlats?(size.v/2)/cosHalf:size.v/2):dist(a.at,place.at);if(r<.005)return undefined;placePoint(d,a);const tip:SketchPoint=[a.at[0]+u[0]*r,a.at[1]+u[1]*r];
   if(tool==='polygon'){
    const {circle}=d.polygon(a.at,tip,n);
    if(size){
     const diaRule:FeatureScalar=acrossFlats?(typeof size.raw==='number'?Number((size.raw/cosHalf).toPrecision(12)):`(${size.raw})/cos(${180/n})`):size.raw;
     d.rule({kind:'diameter',curve:circle,value:diaRule});
    }
   }else{const before=new Set(d.curves.map(c=>c.id));d.star(a.at,tip,n);const outer=d.curves.find(c=>!before.has(c.id)&&c.kind==='circle')!;if(size)d.rule({kind:'diameter',curve:outer.id,value:size.raw});}
   values.d=tool==='polygon'&&acrossFlats?2*r*cosHalf:2*r;values.n=n;return result();
  }
  if((tool==='slot'||tool==='center-slot')&&a){
   const centered=tool==='center-slot';
   if(!b){const l=given('l'),u=unit(a.at,place.at),long=l?l.v:dist(a.at,place.at)*(centered?2:1);if(long<.005)return undefined;values.l=long;if(centered){const half=long/2;d.line(d.point([a.at[0]-u[0]*half,a.at[1]-u[1]*half]),d.point([a.at[0]+u[0]*half,a.at[1]+u[1]*half]),true);d.point(a.at);}else d.line(d.point(a.at),d.point([a.at[0]+u[0]*long,a.at[1]+u[1]*long]),true);return {values};}
   const u=unit(a.at,b.at),w=given('w'),wide=w?w.v:2*Math.abs(-(raw[0]-a.at[0])*u[1]+(raw[1]-a.at[1])*u[0]);if(wide<.01)return undefined;placePoint(d,a);placePoint(d,b);const {curves}=centered?d.centredSlot(a.at,b.at,wide/2):d.slot(a.at,b.at,wide/2),other=d.curve(curves[2]);
   if(w&&other.kind==='line')d.rule({kind:'line-distance',point:other.from,curve:curves[0],value:w.raw});values.w=wide;return result();
  }
  if(tool==='offset'&&offsetChain.length){
   const near=offsetChain.map(id=>({id,n:nearestOnDrawn(d,d.curve(id),raw)})).filter(e=>e.n).sort((p,q)=>p.n!.d-q.n!.d)[0];if(!near)return undefined;const size=given('d'),way=size?size.v:Math.max(step(),Math.round(near.n!.d/step())*step());
   // The side the pointer is on, seen along the chain; the draft tells which way that is.
   const reach=(sign:number)=>{const probe=new SketchDraft(d.profile);try{return Math.min(...probe.offset(offsetChain,sign*way).map(id=>nearestOnDrawn(probe,probe.curve(id),raw)?.d??Infinity));}catch{return Infinity;}},left=reach(1),right=reach(-1);
   d.offset(offsetChain,left<=right?way:-way,size?.raw??way);values.d=way;return result();
  }
  if(tool==='pattern'){
   const ids=curvesSelected();if(!ids.length)return undefined;const n=Math.round(given('n')?.v??(row?3:6));values.n=n;
   if(row){const pts=ids.flatMap(id=>drawnPolyline(d,d.curve(id))),wide=(i:0|1)=>Math.max(...pts.map(p=>p[i]))-Math.min(...pts.map(p=>p[i])),gap=(v:number)=>Math.ceil(v*1.5/step())*step()||10,x=given('x')?.v??gap(wide(0)),y=given('y')?.v??gap(wide(1)),m=Math.round(given('m')?.v??1);values.x=x;values.y=y;values.m=m;if(n*m<2)return undefined;return result({made:d.repeat(ids,{kind:'rows',count:given('n')?.raw??n,across:given('x')?.raw??x,...(m>1||typeof given('m')?.raw==='string'?{rows:given('m')!.raw,up:given('y')?.raw??y}:{})},value)});}
   values.a=given('a')?.v??360;const middle=a?placePoint(d,a):placePoint(d,{at:[0,0],origin:true,label:'',guides:[]});return result({made:d.repeat(ids,{kind:'round',middle,count:given('n')?.raw??n,angle:given('a')?.raw??360},value)});
  }
  if(tool==='text'){
   const text=String(given('t')?.raw??t('Text')),size=given('s'),angle=given('a');values.s=size?.v??Math.max(5,step()*10);values.a=angle?.v??0;
   const spot=placePoint(d,place),along=follow?d.lineAt(place):undefined;
   return result({made:d.text(spot,{text,font,size:size?.raw??values.s,angle:angle?.raw??0,...(along?{along,flip:textRunsBack(d,along,d.points[spot])!==otherSide}:{})},outlinesOf(text),value)});
  }
  if(tool==='transform'){
   const ids=curvesSelected(),angle=given('a')?.v??0,f=given('f')?.v??1;values.a=angle;values.f=f;if(!ids.length||!angle&&f===1)return {values};const m=centreOfSelection(),c=Math.cos(angle*Math.PI/180)*f,s=Math.sin(angle*Math.PI/180)*f;
   d.transform(ids,p=>[m[0]+(p[0]-m[0])*c-(p[1]-m[1])*s,m[1]+(p[0]-m[0])*s+(p[1]-m[1])*c],{scale:f,value});return {values};
  }
  return undefined;
 }
 /** How many clicks a tool takes before its last one. */
 const clicks:Partial<Record<SketcherTool,number>>={point:0,line:1,rectangle:1,'middle-rectangle':1,'rounded-rectangle':1,circle:1,ellipse:2,polygon:1,star:1,slot:2,'center-slot':2};
 function reset(){placed=[];after=undefined;chainStart=undefined;typed.clear();offsetChain=[];picked={points:[],curves:[]};along=undefined;editing=undefined;remaking=undefined;}
 function setTool(next:SketcherTool){
  // An arc goes on from the line that was just drawn, and the other way round.
  const chain=(tool==='line'||tool==='arc')&&(next==='line'||next==='arc')&&placed.length===1;if(!chain)reset();else typed.clear();
  tool=next;if(next!=='select')hover=undefined;if(!['select','pattern','transform','mirror','size','fillet','chamfer'].includes(next))selected.clear();
  if(next==='pattern')openFlyout(buttons.get('pattern')!,[iconButton('Pattern',t('In rows'),()=>{row=true;typed.clear();changed();}),iconButton('Round pattern',t('Round a middle'),()=>{row=false;typed.clear();changed();})]);else flyout.hidden=true;
  if((next==='fillet'||next==='chamfer')&&pointsSelected().length){roundCorners(pointsSelected());}
  if(['pattern','transform','mirror'].includes(next)&&!curvesSelected().length)say(t('Choose lines first.'));else options.say(next==='mirror'?t('Click the line to mirror about.'):'');
  if(next==='size'&&selected.size){picked={points:pointsSelected(),curves:curvesSelected()};if(!measured())picked={points:[],curves:[]};}
  if(next==='text'){follow=true;otherSide=false;}viewHost.dataset.sketchTool=next;changed();if(next==='text')focusLive();
 }
 function toggleHelper(){const ids=tool==='select'?curvesSelected():[];if(ids.length){const on=!base.curves.filter(c=>ids.includes(c.id)).every(c=>c.construction);apply(d=>d.setConstruction(ids,on));}else{helper=!helper;changed();}}
 const cornerSize=():FeatureScalar=>corner??Math.max(step(),Math.round(span/20/step())*step());
 function roundCorners(points:readonly string[]){const size=given('r')?.raw??cornerSize(),v=value(size);corner=size;const list=points.filter(id=>new SketchDraft(base).at(id).length===2);if(!list.length)return;apply(d=>{if(tool==='fillet')d.fillets(list,v,size);else for(const p of list)d.chamfer(p,v,size);});selected.clear();}
 const measured=()=>{try{return picked.points.length||picked.curves.length?measuredRule(new SketchDraft(base),picked.points,picked.curves,along):undefined;}catch{return undefined;}};
 /** Takes the place under the pointer as the tool's next click. */
 function advance(place:DrawnPlace,raw:P){
  flyout.hidden=true;
  if(tool==='point'&&place.point)return;
  if(tool==='curve'){const first=placed[0];placed.push(place);if(first&&placed.length>3&&dist(first.at,place.at)<.005)commit(place,raw);else changed();return;}
  if(tool==='arc'){if(!placed.length){placed=[place];after=place.point?base.curves.find(c=>!c.construction&&c.kind!=='circle'&&drawnCurvePoints(c).includes(place.point!))?.id:undefined;if(after&&new SketchDraft(base).at(place.point!).length!==1)after=undefined;chainStart=place.point;changed();return;}
   if(!after&&placed.length===1){const l=given('l'),u=unit(placed[0].at,place.at);if(l)place={at:[placed[0].at[0]+u[0]*l.v,placed[0].at[1]+u[1]*l.v],label:'',guides:[]};if(dist(placed[0].at,place.at)<.005)return;placed.push(place);typed.clear();changed();return;}commit(place,raw);return;}
  const need=clicks[tool]??0;if(placed.length<need){
   const [a]=placed;if(a&&(tool==='slot'||tool==='center-slot'||tool==='ellipse')){const l=given(tool==='ellipse'?'d':'l'),u=unit(a.at,place.at),long=l?tool==='slot'?l.v:l.v/2:0;if(l)place={at:[a.at[0]+u[0]*long,a.at[1]+u[1]*long],label:'',guides:[]};if(dist(a.at,place.at)<.005)return;}
   placed.push(place);for(const f of ['l','d'])typed.delete(f);if(placed.length===1&&(tool==='line'))chainStart=place.point;changed();return;}
  commit(place,raw);
 }
 function commit(place:DrawnPlace,raw:P){
  if(tool==='polygon'||tool==='star'){const n=given('n');if(n){if(tool==='star')tips=Math.round(n.v);else sides=Math.round(n.v);}}
  if(tool==='rounded-rectangle'){const r=given('r');if(r)roundCorner=r.raw;}
  const first=placed[0],made=apply(d=>{const m=make(d,place,raw);if(!m)throw new Error(t('Give it a size first.'));return m;});if(!made)return;
  if((tool==='line'||tool==='arc')&&made.next&&!made.closed){
   const id=made.next;if(!chainStart)chainStart=Object.keys(base.points).find(p=>dist(base.points[p],first.at)<1e-6);
   placed=[{at:[...base.points[id]],point:id,label:'',guides:[]}];after=made.after;typed.clear();
  }else if(tool==='pattern'||tool==='transform'||tool==='text'){reset();setTool('select');if(made.made)selected=new Set(madeCurves(base,made.made).map(c=>c.id));}
  else{const n=typed.get('n');reset();if(n&&(tool==='polygon'||tool==='star'))typed.set('n',n);}
  changed();
 }

 // ---- What is under the pointer ----
 /** The sketch as a draft that is only read, so that one copy does until it changes. */
 let read:{draft:SketchDraft;of:SketchDrawingProfile}|undefined;const reader=()=>{if(read?.of!==base)read={draft:new SketchDraft(base),of:base};return read.draft;};
 const rawAt=(event:{clientX:number;clientY:number}):SketchPoint|undefined=>{const box=viewHost.getBoundingClientRect(),hit=view.planePoint(event.clientX-box.left,event.clientY-box.top,frame.origin,frame.n);return hit&&local(hit);};
 /** A point inside a curve or a letter: not drawn, so not met either. */
 const within=(id:string)=>{const kind=makerOf(base,id)?.kind;return kind==='curve'||kind==='text';};
 function under(p:P,touch=false):{point?:string;curve?:string;edge?:DrawnCurve;area:number}{
  const reach=tolerance()*(touch?1.8:1),met=Object.entries(base.points).map(([id,q])=>({id,d:dist(p,q)})).filter(e=>e.d<=reach&&!within(e.id)).sort((a,b)=>a.d-b.d)[0]?.id;
  const nearest=(from:Pick<SketchDrawingProfile,'points'|'curves'>)=>from.curves.map(c=>({c,d:nearestOnDrawn(from,c,p)?.d??Infinity})).filter(e=>e.d<=reach*.8).sort((a,b)=>a.d-b.d)[0]?.c;
  // Of a small circle, whichever is nearer: its middle or its rim.
  const own=nearest(base),point=met&&own?.kind==='circle'&&own.center===met&&(nearestOnDrawn(base,own,p)?.d??Infinity)<dist(p,base.points[met])?undefined:met;
  const edge=nearest(beside)??(tool==='use'?nearest(usable):undefined);
  return {...(point?{point}:{}),...(own?{curve:own.id}:{}),...(edge?{edge}:{}),area:areas().all.areas.findIndex(a=>insideDrawnRegion(p,a))};
 }
 function place(raw:SketchPoint,off:boolean,without?:ReadonlySet<string>):DrawnPlace{
  const last=placed[placed.length-1],from=last?.point,fresh=!!last&&!from&&(tool==='line'||tool==='arc'||tool==='slot'||tool==='center-slot'||tool==='ellipse'),draft=fresh?new SketchDraft(base):reader();let probe=from;
  // The first point of a line is not in the sketch yet: put it into the copy, so that ways can start there.
  if(fresh)probe=draft.point(last.at);
  const others=snapsNear(),gLines=options.guideLines?.()??[];
  const baseBeside=others?.beside??beside;
  const withGuides=gLines.length?(()=>{
   const points:Record<string,SketchPoint>={...baseBeside.points};
   const curves:DrawnCurve[]=[...baseBeside.curves];
   gLines.forEach(([a,b],i)=>{
    const fa=`cg${i}a`,fb=`cg${i}b`;
    points[fa]=a;points[fb]=b;
    curves.push({id:`cg${i}`,kind:'line',from:fa,to:fb,construction:true});
   });
   return {points,curves};
  })():baseBeside;
  const found=inferPlace(draft,raw,{tolerance:tolerance(),step:step(),targets:crossings.length||others?[...targets,...crossed(),...(others?.targets??[])]:targets,beside:withGuides,off,...(probe&&tool!=='curve'?{from:probe}:{}),...(after?{after}:{}),...(without?{without}:{})});
  return tool==='arc'&&after&&found.way?{at:found.at,label:'',guides:[],...(found.on?{on:found.on}:{})}:found;
 }

 // ---- Pointer ----
 interface Grip {maker:string;index:number;end:0|1;at:SketchPoint;from:SketchPoint}
 /** The handles of the curves that are chosen. */
 function grips():Grip[]{
  if(tool!=='select'||remaking||!base.made?.some(m=>m.kind==='curve'))return [];const draft=reader();
  return (base.made??[]).flatMap(m=>m.kind==='curve'&&(madeCurves(base,m.id).some(c=>selected.has(c.id))||m.through.some(id=>selected.has(id)))?draft.handles(m.id).flatMap((h,index)=>{const from=base.points[m.through[index]];return ([0,1] as const).flatMap(end=>Math.hypot(h[2*end],h[2*end+1])>1e-9?[{maker:m.id,index,end,from,at:[from[0]+h[2*end],from[1]+h[2*end+1]] as SketchPoint}]:[]);}):[]);
 }
 function pull(raw:SketchPoint,off:boolean,alone:boolean){
  const g=grab!,{maker:id,index,end,from}=g.grip!,d=new SketchDraft(g.start),near=tolerance()*.6,to:[number,number]=[raw[0]-from[0],raw[1]-from[1]];if(!off)for(const i of [0,1])if(Math.abs(to[i])<near)to[i]=0;
  if(Math.hypot(...to)<1e-6)return;d.setHandle(id,index,end,to,value,alone);base=d.profile;cursor={raw,place:{at:raw,label:'',guides:[]}};draw();
 }
 interface Grab {id:number;touch:boolean;x:number;y:number;from:SketchPoint;moved:boolean;what:'draw'|'move'|'radius'|'bend'|'box'|'trim'|'handle'|'grip'|'tap';point?:string;curve?:string;edge?:DrawnCurve;area:number;start:SketchDrawingProfile;key:string;moving:Set<string>;/** A handle of a curve: of which point, and which end. */grip?:Grip;handle?:{kind:'turn'|'size';about:SketchPoint;grip:SketchPoint};to?:SketchPoint}
 let grab:Grab|undefined;const fingers=new Set<number>();
 const target=(event:Event)=>event.composedPath()[0] as HTMLElement|undefined,inside=(event:Event)=>target(event)===view.canvas,focused=()=>(viewHost.getRootNode() as Document|ShadowRoot).activeElement;
 function down(event:PointerEvent){
  flush();  if(!inside(event))return;const touch=event.pointerType==='touch';
  if(touch){fingers.add(event.pointerId);if(fingers.size>1){clearTimeout(resting);dropGrab();return;}restOn(event);}
  else if(event.button!==0||event.altKey)return;else{event.preventDefault();event.stopImmediatePropagation();try{view.canvas.setPointerCapture(event.pointerId);}catch{/* The pointer is gone already. */}view.canvas.focus({preventScroll:true});}
  const raw=rawAt(event);if(!raw)return;if(editing||remaking||live.contains(focused())&&tool==='select')endEditing(true);
  flyout.hidden=flyout.hidden||tool!=='pattern';const hit=under(raw,touch),base1:Omit<Grab,'what'>={id:event.pointerId,touch,x:event.clientX,y:event.clientY,from:raw,moved:false,...hit,start:base,key:Math.random().toString(36),moving:new Set()};
  cursor={raw,place:place(raw,event.ctrlKey||event.metaKey)};
  const handle=tool==='transform'?handles().find(h=>dist(h.grip,raw)<=tolerance()*1.8):undefined;
  if(handle)grab={...base1,what:'handle',handle};
  else if(tool==='select'){
   const c=hit.curve?base.curves.find(c=>c.id===hit.curve):undefined;
   const grip=grips().find(h=>dist(h.at,raw)<=tolerance()*(touch?1.8:1.1)),of=makerOf(base,hit.point??hit.curve??'');
   if(grip&&!(hit.point&&dist(base.points[hit.point],raw)<dist(grip.at,raw)))grab={...base1,what:'grip',grip};
   else if(of)grab={...base1,what:of.kind==='face'?'tap':'move',moving:movable(c&&selected.has(c.id)?curvesSelected():hit.curve?[hit.curve]:madeCurves(base,of.id).map(c=>c.id))};
   else if(hit.point)grab={...base1,what:'move',moving:new Set([hit.point])};
   else if(c&&selected.has(c.id)&&curvesSelected().length>1)grab={...base1,what:'move',moving:movable(curvesSelected())};
   else if(c)grab={...base1,what:c.kind==='circle'?'radius':c.kind==='arc'?'bend':'move',moving:new Set(drawnCurvePoints(c))};
   else grab={...base1,what:'box'};
  }else grab={...base1,what:tool==='trim'?'trim':clicks[tool]!==undefined||tool==='arc'?'draw':'tap'};
  draw();
 }
 /** The pointer may move several times between two pictures: only the last place counts, except for the trail that Trim cuts along. */
 let waiting:{event:PointerEvent;over:boolean}|undefined,waitingFrame=0;
 function flush(){cancelAnimationFrame(waitingFrame);waitingFrame=0;const last=waiting;waiting=undefined;if(last&&!ended)moved(last.event,last.over);}
 function move(event:PointerEvent){
  if(grab&&!grab.touch&&event.pointerId===grab.id)event.stopImmediatePropagation();
  if(grab?.what==='trim'||waiting&&waiting.event.pointerId!==event.pointerId)flush();
  // Where it came from can only be asked while it is on its way.
  waiting={event,over:inside(event)};if(grab?.what==='trim')flush();else waitingFrame||=requestAnimationFrame(flush);
 }
 function moved(event:PointerEvent,over:boolean){
  if(event.pointerType==='touch'&&fingers.size>1)return;
  if(!grab&&!over){if(cursor&&!placed.length){cursor=undefined;hover=undefined;hoverArea=-1;draw();}return;}
  const raw=rawAt(event);if(!raw)return;const off=event.ctrlKey||event.metaKey;
  if(grab){
   if(event.pointerId!==grab.id)return;
   if(!grab.moved&&Math.hypot(event.clientX-grab.x,event.clientY-grab.y)<(grab.touch?9:4))return;grab.moved=true;grab.to=raw;
   if(grab.what==='move'||grab.what==='radius'||grab.what==='bend'){drag(raw,off);return;}
   if(grab.what==='handle'){turnBy(raw,off);return;}
   if(grab.what==='grip'){pull(raw,off,event.shiftKey);return;}
   if(grab.what==='trim'){cursor={raw,place:{at:raw,label:'',guides:[]}};const at=under(raw).curve;if(at)apply(d=>d.trim(at,raw,beside.curves.length?faceCutters(d):[]));return;}
   // Press, pull, let go draws like two clicks.
   if(grab.what==='draw'&&!placed.length&&clicks[tool]){advance(place(grab.from,off),grab.from);}
  }
  if(tool==='use'&&!grab)void readOthers(event);else restOn(event);
  const hit=under(raw);hover=tool==='use'?hit.edge?.id:hit.point??hit.curve;hoverArea=!hover&&(tool==='select')?hit.area:-1;cursor={raw,place:place(raw,off)};draw();
 }
 function faceCutters(d:SketchDraft):DrawnCurve[]{Object.assign(d.points,beside.points);return beside.curves;}
 function up(event:PointerEvent){
  flush();  const two=fingers.size>1;fingers.delete(event.pointerId);if(!grab||event.pointerId!==grab.id||two)return;const g=grab;grab=undefined;if(!g.touch)event.stopImmediatePropagation();if(view.canvas.hasPointerCapture(event.pointerId))view.canvas.releasePointerCapture(event.pointerId);
  if(event.type==='pointercancel'){cancelDrag(g);return;}
  const raw=rawAt(event)??g.from,off=event.ctrlKey||event.metaKey,more=event.shiftKey;cursor={raw,place:place(raw,off)};
  if(g.what==='box'){if(g.moved)boxed(g.from,raw,more);else tapped(g,more);return;}
  if(g.moved&&(g.what==='move'||g.what==='radius'||g.what==='bend'||g.what==='handle'||g.what==='grip')){dropped(g);return;}
  if(g.what==='draw'){if(g.moved&&placed.length&&dist(placed[placed.length-1].at,cursor.place.at)<tolerance())return;advance(cursor.place,raw);return;}
  if(g.what==='trim'){if(!g.moved&&g.curve)apply(d=>d.trim(g.curve!,raw,beside.curves.length?faceCutters(d):[]));return;}
  if(!g.moved||g.what==='tap')tapped(g,more);
 }
 function dropGrab(){const g=grab;grab=undefined;if(g)cancelDrag(g);}
 function cancelDrag(g:Grab){if(base!==g.start&&['move','radius','bend','handle','grip'].includes(g.what)){epoch++;base=g.start;}changed();}
 let last=0,lastAt=[0,0];
 function tapped(g:Grab,more:boolean){
  const now=performance.now(),twice=now-last<350&&Math.hypot(g.x-lastAt[0],g.y-lastAt[1])<8;last=now;lastAt=[g.x,g.y];const raw=g.from;
  if(g.grip){if(twice)apply(d=>d.setHandle(g.grip!.maker,g.grip!.index,g.grip!.end,undefined,value));return;}
  if(tool==='text'){commit(cursor!.place,raw);return;}
  if(tool==='curve'){if(twice&&placed.length>1){const end=placed.pop()!;commit(end,end.at);}else advance(cursor!.place,raw);return;}
  if(tool==='fillet'||tool==='chamfer'){if(g.point)roundCorners([g.point]);return;}
  if(tool==='offset'){if(!offsetChain.length){if(g.curve){offsetChain=new SketchDraft(base).chain(g.curve);selected=new Set(offsetChain);changed();}}else commit(cursor!.place,raw);return;}
  if(tool==='mirror'&&curvesSelected().length&&!more){
   const c=base.curves.find(c=>c.id===g.curve);if(c?.kind==='line'){const ids=curvesSelected();if(apply(d=>d.mirror(ids,c.id)))setTool('select');return;}
   const axis=Math.abs(raw[0])<tolerance()?0:Math.abs(raw[1])<tolerance()?1:undefined;if(axis===undefined)return;const ids=curvesSelected(),far=Math.max(10,span/2);
   if(apply(d=>{const ends=[-far,far].map(v=>{const at:SketchPoint=axis?[v,0]:[0,v],p=d.point(at);d.rule({kind:'fix',point:p,at});return p;});return d.mirror(ids,d.line(ends[0],ends[1],true));}))setTool('select');return;
  }
  if(tool==='pattern'&&!row&&curvesSelected().length){placed=[cursor!.place];changed();return;}
  if(tool==='use'){
   const use=(list:readonly DrawnCurve[])=>{if(list.length)apply(d=>copyEdges(d,list.map(c=>c.id)));},reading=g.edge?undefined:readOthers({clientX:g.x,clientY:g.y});
   // A finger comes to a body only with its tap: read it, then take the edge under it.
   if(reading){const at=view.planeProjector(frame.origin,frame.u,frame.v).key;void reading.then(()=>{if(ended||tool!=='use'||view.planeProjector(frame.origin,frame.u,frame.v).key!==at)return;const edge=under(raw,g.touch).edge;if(edge)use([edge]);});return;}
   use(g.edge?[g.edge]:g.area>=0?beside.curves:[]);return;
  }
  if(tool==='size'){pickForSize(g);return;}
  // Choosing: points and lines, else an area.
  const id=g.point&&!(twice&&g.curve)?g.point:g.curve;
  if(id){
   const of=makerOf(base,id),all=whole(id);
   if(twice&&of?.kind==='curve'){const at=apply(d=>d.addThrough(of.id,raw,value));selected=new Set([...madeCurves(base,of.id).map(c=>c.id),...(at?[at]:[])]);}
   else if(twice&&of&&makerFields(of).length){openMaker(of.id);return;}
   else if(twice&&g.curve){selected=new Set(new SketchDraft(base).chain(g.curve));}
   else if(more||g.touch&&selected.size){const on=selected.has(id);for(const k of all)if(on)selected.delete(k);else selected.add(k);}else selected=new Set(all);
  }else if(selected.size&&!more)selected.clear();
  else if(g.area>=0){const on=new Set(chosen());if(on.has(g.area))on.delete(g.area);else on.add(g.area);past.push({...base,areas:areaChoice});future=[];goodPast=past.length;areaChoice=[...on].map(i=>{const a=areas().all.areas[i];return {at:a.at,curves:a.curves};});}
  changed();
 }
 function pickForSize(g:Grab){
  const now=measured(),id=g.point??g.curve;if(!id){if(now)setSize();return;}
  const next={points:[...picked.points],curves:[...picked.curves]};(g.point?next.points:next.curves).push(id);const before=picked;picked=next;if(before.points.concat(before.curves).includes(id)||next.points.length+next.curves.length>2||next.points.length+next.curves.length===2&&!measured())picked=g.point?{points:[id],curves:[]}:{points:[],curves:[id]};
  typed.clear();along=undefined;selected=new Set([...picked.points,...picked.curves]);changed();focusLive();
 }
 function setSize(){
  const text=given('v');if(editing){const id=editing;if(text)apply(d=>d.setValue(id,text.raw));reset();changed();return;}
  const rule=measured();if(!rule)return;const {value:now,...rest}=rule;reset();apply(d=>d.rule({...rest,value:text?.raw??now} as NewDrawnRule),true);selected.clear();changed();
 }
 function boxed(a:P,b:P,more:boolean){
  const x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]),within=(p:P)=>p[0]>=x0&&p[0]<=x1&&p[1]>=y0&&p[1]<=y1;if(!more)selected.clear();
  // Pulled to the right: what lies in it. To the left: also what it touches.
  for(const c of base.curves){const line=drawnPolyline(base,c),touches=b[0]<a[0]&&line.some((p,i)=>within(p)||!!i&&Array.from({length:9},(_,k)=>k/8).some(u=>within([line[i-1][0]+u*(p[0]-line[i-1][0]),line[i-1][1]+u*(p[1]-line[i-1][1])])));if(line.length&&line.every(within)||touches)selected.add(c.id);}
  for(const id of [...selected])whole(id).forEach(k=>selected.add(k));
  changed();
 }
 /** Lines on edges of the face: they follow the body where the edge has a name, else they are fixed copies. */
 function copyEdges(d:SketchDraft,ids:readonly string[]):Map<string,string>{
  const made=new Map<string,string>(),named=[...new Set(ids.map(id=>usable.edge[id]))].filter(i=>edges[i].name),rest=ids.filter(id=>!named.includes(usable.edge[id]));
  // Copies of one part name their edges alike: body by body.
  for(const body of new Set(named.map(i=>edges[i].of?.body))){
   const own=named.filter(i=>edges[i].of?.body===body),lines=new Map(edges.flatMap((e,i)=>e.name&&e.of?.body===body?[[formatEdgeReference(e.name),i] as const]:[]));
   d.useFaceEdges(own.map(i=>edges[i].name!),edge=>{const i=lines.get(formatEdgeReference(edge));return i===undefined?undefined:linesOf(i);},edges[own[0]].of).forEach((curves,k)=>usable.curves.filter(c=>usable.edge[c.id]===own[k]).forEach((c,n)=>{if(curves[n])made.set(c.id,curves[n]);}));
  }
  const fixed=(id:string)=>{const p=d.point(beside.points[id]);d.rule({kind:'fix',point:p,at:beside.points[id]});return p;};
  for(const c of beside.curves)if(rest.includes(c.id)){const id=c.kind==='circle'?d.circle(fixed(c.center),c.radius):c.kind==='arc'?d.arc(fixed(c.from),fixed(c.to),c.bulge):d.line(fixed(c.from),fixed(c.to));if(c.kind!=='line')d.rule({kind:'radius',curve:id,value:drawnCircleOf(beside,c)!.radius});made.set(c.id,id);}
  return made;
 }

 // ---- Dragging ----
 async function solveDrag(profile:SketchDrawingProfile,targets:Record<string,SketchPoint>|undefined,g:Grab){
  const mine=++epoch;try{const s=await solver.solve(profile,{key:`${g.key}`,...(targets?{targets}:{targets:{}})});if(ended||!s||grab!==g&&mine!==epoch)return;if(s.ok&&(grab===g||mine===epoch)){base=s.profile;draw();}}catch(error){say(error);}
 }
 function drag(raw:SketchPoint,off:boolean){
  const g=grab!;if(g.what==='move'){
   const only=g.point&&g.moving.size===1&&g.moving.has(g.point)?g.point:undefined,at=only?place(raw,off,new Set([only,...base.curves.filter(c=>drawnCurvePoints(c).includes(only)).map(c=>c.id)])):undefined;cursor={raw,place:at??{at:raw,label:'',guides:[]}};
   const s=step(),by:SketchPoint=off?[raw[0]-g.from[0],raw[1]-g.from[1]]:[Math.round((raw[0]-g.from[0])/s)*s,Math.round((raw[1]-g.from[1])/s)*s];
   void solveDrag(base,at?{[only!]:at.at}:Object.fromEntries([...g.moving].map(id=>[id,[g.start.points[id][0]+by[0],g.start.points[id][1]+by[1]] as SketchPoint])),g);
  }else{
   const d=new SketchDraft(g.start),c=d.curve(g.curve!);cursor={raw,place:{at:raw,label:'',guides:[]}};
   if(c.kind==='circle'){const s=step();c.radius=Math.max(s/2,Math.round(2*dist(raw,d.points[c.center])/s)*s/2);}else d.bend(c.id,raw);
   // Its own size would only pull it back: a circle or arc with a size is moved by its middle or ends.
   if(d.rules.some(r=>(r.kind==='radius'||r.kind==='diameter')&&r.curve===g.curve)){say(t('Its size is set. Click the size to change it.'));return;}
   void solveDrag(d.profile,undefined,g);
  }
  draw();
 }
 async function dropped(g:Grab){
  const only=g.what==='move'&&g.moving.size===1&&g.moving.has(g.point??'')?g.point:undefined,at=cursor?.place;await solver.solve(base).catch(()=>undefined);if(ended)return;
  const next=base;if(next===g.start){changed();return;}base=g.start;
  const draft=new SketchDraft(next);if(only&&at&&draft.points[only]&&dist(draft.points[only],at.at)<1e-4){if(at.point&&at.point!==only)draft.merge(at.point,only);else{if(at.origin)draft.rule({kind:'fix',point:only,at:[0,0]});if(at.middle)draft.rule({kind:'midpoint',point:only,curve:at.middle});for(const curve of at.on??[])draft.rule({kind:'on',point:only,curve});}}
  const before=new Set((next.rules??[]).map(r=>r.id));keep(draft.profile);changed();void resolve(before);
 }
 /** The box round what is chosen: a corner to size it by, and a knob above it to turn it. */
 function handles():{kind:'turn'|'size';about:SketchPoint;grip:SketchPoint}[]{
  const pts=base.curves.filter(c=>selected.has(c.id)).flatMap(c=>lineOf(base,c).line);if(!pts.length)return [];const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  return [{kind:'turn',about:[(x0+x1)/2,(y0+y1)/2],grip:[(x0+x1)/2,y1+28*mm()]},{kind:'size',about:[x0,y0],grip:[x1,y1]},{kind:'size',about:[x1,y1],grip:[x0,y0]},{kind:'size',about:[x1,y0],grip:[x0,y1]},{kind:'size',about:[x0,y1],grip:[x1,y0]}];
 }
 function turnBy(raw:SketchPoint,off:boolean){
  const g=grab!,h=g.handle!,ids=curvesSelected(),d=new SketchDraft(g.start),[x,y]=h.about;let c=1,s=0,scale=1;
  if(h.kind==='turn'){let angle=Math.atan2(raw[1]-y,raw[0]-x)-Math.atan2(h.grip[1]-y,h.grip[0]-x);const five=Math.PI/36;if(!off)angle=Math.round(angle/five)*five;c=Math.cos(angle);s=Math.sin(angle);typed.set('a',shown(angle*180/Math.PI));}
  else{scale=Math.max(.02,((raw[0]-x)*(h.grip[0]-x)+(raw[1]-y)*(h.grip[1]-y))/(dist(h.grip,h.about)**2||1));if(!off)scale=Math.max(.05,Math.round(scale*20)/20);c=scale;typed.set('f',shown(scale));}
  d.transform(ids,p=>[x+(p[0]-x)*c-(p[1]-y)*s,y+(p[0]-x)*s+(p[1]-y)*c],{scale,value});typed.clear();base=d.profile;note.textContent=h.kind==='turn'?`${shown(Math.atan2(s,c)*180/Math.PI)}°`:`× ${shown(scale)}`;cursor={raw,place:{at:raw,label:note.textContent,guides:[]}};draw();
 }

 // ---- Keys and typed sizes ----
 function focusLive(text?:string){const input=live.querySelector('input');if(!input)return false;input.focus();if(text!==undefined){input.value=text;input.dispatchEvent(new Event('input'));}else input.select();return true;}
 function endEditing(keepValue:boolean){if(remaking){if(keepValue&&[...typed.values()].some(v=>v.trim()))setMaker();else{remaking=undefined;typed.clear();changed();}return;}if(editing&&keepValue&&given('v')){setSize();return;}if(editing){editing=undefined;typed.clear();changed();}}
 function enter(){
  if(remaking){setMaker();return;}
  if(editing||tool==='size'&&measured()){setSize();return;}
  if(tool==='curve'&&placed.length>1){const end=placed.pop()!;commit(end,end.at);return;}
  if(tool==='pattern'||tool==='transform'||tool==='text'){commit(cursor?.place??{at:[0,0],label:'',guides:[]},cursor?.raw??[0,0]);return;}
  if((tool==='fillet'||tool==='chamfer')&&pointsSelected().length){roundCorners(pointsSelected());return;}
  if([...typed.values()].some(v=>v.trim())&&cursor&&(placed.length||offsetChain.length)){const bad=fields().find(f=>typed.get(f.key)?.trim()&&!given(f.key));if(bad){say(t`${bad.label}: enter a number that fits.`);return;}advanceTyped();return;}
  if(placed.length){reset();changed();return;}
  if(tool!=='select'){setTool('select');return;}
  finish(!!options.solid&&chosen().length>0);
 }
 const advanceTyped=()=>{if(offsetChain.length)commit(cursor!.place,cursor!.raw);else advance(cursor!.place,cursor!.raw);view.canvas.focus({preventScroll:true});};
 function escape(){if(!flyout.hidden){flyout.hidden=true;}if(editing||remaking){endEditing(false);return;}if(grab){dropGrab();return;}if(placed.length||offsetChain.length||picked.points.length||picked.curves.length){reset();changed();return;}if(tool!=='select'){setTool('select');return;}if(selected.size){selected.clear();changed();}}
 function copySelection(){const ids=curvesSelected();if(!ids.length)return;const by=2*step()*4,made=apply(d=>d.copy(ids,p=>[p[0]+by,p[1]-by],{rules:true}));if(made){selected=new Set(made.curves.values());changed();}}
 const letters:Record<string,()=>void>={l:()=>setTool('line'),a:()=>setTool(tool==='arc'&&placed.length?'line':'arc'),r:()=>setTool('rectangle'),c:()=>setTool('circle'),t:()=>setTool('trim'),o:()=>setTool('offset'),d:()=>setTool('size'),x:()=>toggleHelper(),v:()=>setTool('select')};
 function keys(event:KeyboardEvent){
  flush();  const from=target(event);if(from instanceof HTMLElement&&from!==document.body&&!viewHost.contains(from))return;
  const input=from instanceof HTMLInputElement&&live.contains(from),take=()=>{event.preventDefault();event.stopImmediatePropagation();},command=event.metaKey||event.ctrlKey;
  if(command&&event.key.toLowerCase()==='z'){take();if(event.shiftKey)step1(future,past);else step1(past,future);return;}
  if(command&&event.key.toLowerCase()==='y'){take();step1(future,past);return;}
  if(command&&event.key.toLowerCase()==='a'&&!input){take();selected=new Set(base.curves.map(c=>c.id));changed();return;}
  if(command&&event.key.toLowerCase()==='d'&&!input){take();copySelection();return;}
  if(command)return;
  if(event.key==='Escape'){take();escape();view.canvas.focus({preventScroll:true});return;}
  if(event.key==='Enter'){if(from instanceof HTMLButtonElement&&from.closest('dialog'))return;take();enter();return;}
  if(event.key==='Tab'&&!live.hidden&&(input||from===view.canvas)){const all=[...live.querySelectorAll('input')],i=all.indexOf(from as HTMLInputElement);if(!all.length)return;take();const next=all[(i+(event.shiftKey?-1:1)+all.length)%all.length];next.focus();next.select();return;}
  if(input){event.stopPropagation();return;}
  if(event.key==='Delete'||event.key==='Backspace'){take();remove();return;}
  if(/^[0-9.,\-(]$/.test(event.key)){
   if(!fields().length&&tool==='select'&&selected.size){picked={points:pointsSelected(),curves:curvesSelected()};if(measured()){const rule=measured()!,same=(base.rules??[]).find(r=>r.kind===rule.kind&&JSON.stringify(Object.values(drawnRuleParts(r)).flat().sort())===JSON.stringify(Object.values(drawnRuleParts({id:'x',...rule} as DrawnRule)).flat().sort()));if(same){picked={points:[],curves:[]};editing=same.id;}else tool='size';changed();}else picked={points:[],curves:[]};}
   if(fields().length){take();focusLive(event.key===','?'.':event.key);}return;
  }
  // Without a pointer: arrow keys move the point that Space places.
  if(event.key.startsWith('Arrow')&&tool!=='select'&&!(from instanceof HTMLButtonElement)){take();const s=event.shiftKey?step()/5:step(),by=({ArrowLeft:[-s,0],ArrowRight:[s,0],ArrowUp:[0,s],ArrowDown:[0,-s]} as Record<string,[number,number]>)[event.key],at=cursor?.place.at??[0,0],raw:SketchPoint=cursor?[at[0]+by[0],at[1]+by[1]]:[0,0];cursor={raw,place:place(raw,true)};hover=under(raw).point??under(raw).curve;draw();return;}
  if(event.key===' '&&tool!=='select'&&cursor&&!(from instanceof HTMLButtonElement)){take();if(clicks[tool]!==undefined||tool==='arc')advance(cursor.place,cursor.raw);else if(tool==='trim'){const at=under(cursor.raw).curve;if(at)apply(d=>d.trim(at,cursor!.raw,beside.curves.length?faceCutters(d):[]));}else tapped({id:-1,touch:false,x:0,y:0,from:cursor.raw,moved:false,...under(cursor.raw),start:base,key:'',moving:new Set(),what:'tap'},event.shiftKey);return;}
  if(event.key.startsWith('Arrow')&&selected.size&&tool==='select'){take();const s=event.shiftKey?step()/5:step(),by=({ArrowLeft:[-s,0],ArrowRight:[s,0],ArrowUp:[0,s],ArrowDown:[0,-s]} as Record<string,[number,number]>)[event.key],ids=new Set([...pointsSelected().filter(id=>!makerOf(base,id)),...movable(curvesSelected())]);void nudge(ids,by);return;}
  const run=letters[event.key.toLowerCase()];if(run&&!event.altKey){take();run();}
 }
 async function nudge(ids:ReadonlySet<string>,by:SketchPoint){const start=base,s=await solver.solve(start,{targets:Object.fromEntries([...ids].map(id=>[id,[start.points[id][0]+by[0],start.points[id][1]+by[1]] as SketchPoint]))}).catch(say);if(!ended&&s&&s.ok&&base===start){keep(s.profile);settle(s.profile);changed();}}
 function remove(){if(!selected.size)return;const ids=[...selected];apply(d=>{const rules=ids.filter(id=>d.rules.some(r=>r.id===id));for(const id of rules)d.removeRule(id);d.remove(ids.filter(id=>!rules.includes(id)));});}

 // ---- Drawing it ----
 let plane=view.planeProjector(frame.origin,frame.u,frame.v);const project=(p:P)=>plane.at(p[0],p[1]);
 // Lines, areas and their pictures are kept while neither they nor the view change: most movements change one line of hundreds.
 const lines=new WeakMap<DrawnCurve,{points:object;line:SketchPoint[];key:string;d:string}>(),fills=new WeakMap<DrawnLoop,{line:SketchPoint[];key:string;d:string}>();
 function lineOf(p:Pick<SketchDrawingProfile,'points'>,c:DrawnCurve){let known=lines.get(c);if(known?.points!==p.points)lines.set(c,known={points:p.points,line:drawnPolyline(p,c),key:'',d:''});return known;}
 const pathOf=(p:Pick<SketchDrawingProfile,'points'>,c:DrawnCurve)=>{const known=lineOf(p,c);if(known.key!==plane.key){known.d=path(known.line);known.key=plane.key;}return known.d;};
 const fillOf=(loop:DrawnLoop)=>{let known=fills.get(loop);if(!known)fills.set(loop,known={line:drawnContour(loop),key:'',d:''});if(known.key!==plane.key){known.d=path(known.line,true);known.key=plane.key;}return known.d;};
 const samePlace=(a:P|undefined,b:P|undefined)=>!!a&&!!b&&a[0]===b[0]&&a[1]===b[1];
 /** The same line in the sketch as it was: what a tool would make is a copy of the sketch with a few lines more. */
 function known(p:Pick<SketchDrawingProfile,'points'>,c:DrawnCurve,was:DrawnCurve|undefined):boolean{
  if(!was||was.kind!==c.kind)return false;if(c.kind==='circle')return was.kind==='circle'&&was.radius===c.radius&&samePlace(p.points[c.center],base.points[was.center]);
  return was.kind!=='circle'&&(c.kind!=='arc'||was.kind==='arc'&&was.bulge===c.bulge)&&samePlace(p.points[c.from],base.points[was.from])&&samePlace(p.points[c.to],base.points[was.to]);
 }
 const drawn=new Map<string,string>(),round=(v:number)=>Math.round(v*10)/10;
 const path=(points:readonly P[],closed=false)=>{let d='';for(const p of points){const s=project(p);if(!s)return '';d+=(d?'L':'M')+round(s[0])+' '+round(s[1]);}return d&&closed?`${d}Z`:d;};
 const dot=(p:P,r:number)=>{const s=project(p);return s?`M${round(s[0]-r)} ${round(s[1])}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`:'';};
 /** The lines of a size and where its number stands. */
 function sizeLines(rule:DrawnRule,p:Pick<SketchDrawingProfile,'points'|'curves'>):{at:SketchPoint;lines:SketchPoint[][];text:string}|undefined{
  if(!('value' in rule))return undefined;const u=mm(),P=(id:string)=>p.points[id],C=(id:string)=>p.curves.find(c=>c.id===id)!;let text='';try{text=shown(featureValue(rule.value,doc,rule.kind==='angle'?'deg':'mm'));}catch{text=String(rule.value);}
  const middle=centre(),ticks=(a:P,b:P):SketchPoint[][]=>{const l=dist(a,b)||1,x=(b[0]-a[0])/l,y=(b[1]-a[1])/l,k=Math.min(5*u,l/4);return [[[...a],[...b]],[[a[0]+k*(x+y*.4),a[1]+k*(y-x*.4)],[...a],[a[0]+k*(x-y*.4),a[1]+k*(y+x*.4)]],[[b[0]-k*(x+y*.4),b[1]-k*(y-x*.4)],[...b],[b[0]-k*(x-y*.4),b[1]-k*(y+x*.4)]]];};
  const beside1=(a:P,b:P,n:P)=>{const m:P=[(a[0]+b[0])/2,(a[1]+b[1])/2],side=(m[0]-middle[0])*n[0]+(m[1]-middle[1])*n[1]<0?-1:1,o=24*u*side,c:SketchPoint=[a[0]+n[0]*o,a[1]+n[1]*o],k=(b[0]-a[0])*n[0]+(b[1]-a[1])*n[1],e:SketchPoint=[b[0]+n[0]*(o-k),b[1]+n[1]*(o-k)];return {at:[(c[0]+e[0])/2,(c[1]+e[1])/2] as SketchPoint,lines:[...ticks(c,e),[[...a],c] as SketchPoint[],[[...b],e] as SketchPoint[]],text};};
  if(rule.kind==='distance'){const a=P(rule.a),b=P(rule.b),d=unit(a,b);return beside1(a,b,[-d[1],d[0]]);}
  if(rule.kind==='distance-x')return beside1(P(rule.a),P(rule.b),[0,1]);if(rule.kind==='distance-y')return beside1(P(rule.a),P(rule.b),[1,0]);
  if(rule.kind==='line-distance'){const c=C(rule.curve);if(c.kind!=='line')return undefined;const a=P(c.from),b=P(c.to),q=P(rule.point),d=unit(a,b),s=(q[0]-a[0])*d[0]+(q[1]-a[1])*d[1],f:SketchPoint=[a[0]+s*d[0],a[1]+s*d[1]],l=dist(a,b);return {at:[(f[0]+q[0])/2,(f[1]+q[1])/2],lines:[...ticks(f,q),...(s<0||s>l?[[s<0?[...a]:[...b],f] as SketchPoint[]]:[])],text};}
  if(rule.kind==='radius'||rule.kind==='diameter'){
   const c=C(rule.curve),round=drawnCircleOf(p,c);if(!round)return undefined;const m=c.kind==='arc'?nearestOnDrawn(p,c,arcMiddle(p,c))!.point:[round.center[0]+round.radius*Math.SQRT1_2,round.center[1]+round.radius*Math.SQRT1_2] as SketchPoint,d=unit(round.center,m),out:SketchPoint=[m[0]+d[0]*26*u,m[1]+d[1]*26*u];
   return {at:out,lines:[rule.kind==='diameter'?[[2*round.center[0]-m[0],2*round.center[1]-m[1]],out]:[[...round.center],out]],text:(rule.kind==='diameter'?'⌀ ':'R ')+text};
  }
  const {a:first,b:second}=rule as {a:string;b:string},a=C(first),b=C(second);if(a.kind!=='line'||b.kind!=='line')return undefined;
  const da=unit(P(a.from),P(a.to)),db=unit(P(b.from),P(b.to)),det=da[0]*db[1]-da[1]*db[0];if(Math.abs(det)<1e-9)return undefined;const q=P(a.from),r=P(b.from),k=((r[0]-q[0])*db[1]-(r[1]-q[1])*db[0])/det,x:SketchPoint=[q[0]+k*da[0],q[1]+k*da[1]],from=Math.atan2(da[1],da[0]);let sweep=Math.atan2(det,da[0]*db[0]+da[1]*db[1]);
  const reach=34*u,arc=Array.from({length:13},(_,i)=>[x[0]+reach*Math.cos(from+sweep*i/12),x[1]+reach*Math.sin(from+sweep*i/12)] as SketchPoint);return {at:[x[0]+reach*1.4*Math.cos(from+sweep/2),x[1]+reach*1.4*Math.sin(from+sweep/2)],lines:[arc],text:`${text}°`};
 }
 const arcMiddle=(p:Pick<SketchDrawingProfile,'points'>,c:DrawnCurve):SketchPoint=>{const line=drawnPolyline(p,c);return line[Math.floor(line.length/2)]??[0,0];};
 let centreFor:SketchDrawingProfile|undefined,centreAt:SketchPoint=[0,0];
 const centre=()=>{if(centreFor!==base){centreFor=base;const pts=Object.values(base.points);centreAt=pts.length?[(Math.min(...pts.map(p=>p[0]))+Math.max(...pts.map(p=>p[0])))/2,(Math.min(...pts.map(p=>p[1]))+Math.max(...pts.map(p=>p[1])))/2]:[0,0];}return centreAt;};
 const GLYPH:Partial<Record<DrawnRule['kind'],[string,()=>string]>>={horizontal:['Level',()=>t('Horizontal')],vertical:['Upright',()=>t('Vertical')],parallel:['Side by side',()=>t('Parallel')],perpendicular:['Square to',()=>t('Perpendicular')],equal:['Same size',()=>t('Equal')],collinear:['One line',()=>t('On one line')],tangent:['Running on',()=>t('Tangent')],concentric:['One middle',()=>t('Concentric')],on:['On the line',()=>t('On the line')],midpoint:['In the middle',()=>t('In the middle')],symmetric:['Same on both sides',()=>t('Symmetric')],fix:['Pin',()=>t('Fixed')]};
 /** Where a pattern's count stands: over its last copy. */
 const makerSpot=(p:SketchDrawingProfile,m:DrawnMaker):SketchPoint|undefined=>{const own=madeCurves(p,m.id),n=m.kind==='rows'||m.kind==='round'?patternSources(p,m.of).length:own.length,pts=own.slice(-n).flatMap(c=>drawnPolyline(p,c));if(!pts.length)return undefined;const xs=pts.map(q=>q[0]);return [(Math.min(...xs)+Math.max(...xs))/2,Math.max(...pts.map(q=>q[1]))+18*mm()];};
 let made:Made|undefined;const labelOf=new Map<string,HTMLButtonElement>();
 function draw(){
  if(ended)return;const box=viewHost.getBoundingClientRect(),viewBox=`0 0 ${box.width} ${box.height}`;if(svg.getAttribute('viewBox')!==viewBox)svg.setAttribute('viewBox',viewBox);
  plane=view.planeProjector(frame.origin,frame.u,frame.v);
  // What the tool would make now is drawn from a copy.
  let shownProfile=base,fresh:string[]=[];made=undefined;
  if(cursor&&!editing&&(placed.length||offsetChain.length||tool==='pattern'||tool==='transform'||tool==='text')&&(!grab||grab.what==='draw'||grab.what==='tap')){const d=new SketchDraft(base);try{made=make(d,cursor.place,cursor.raw);if(made){const known=new Set(base.curves.map(c=>c.id));shownProfile=d as unknown as SketchDrawingProfile;fresh=tool==='transform'?curvesSelected():d.curves.filter(c=>!known.has(c.id)).map(c=>c.id);}}catch{/* It does not fit there: nothing to show. */}}
  if(remaking){const d=new SketchDraft(base);try{remakeIn(d);shownProfile=d as unknown as SketchDrawingProfile;fresh=madeCurves(d,remaking).map(c=>c.id);}catch{/* Not yet a number that fits. */}}
  const p=shownProfile,parts:Record<string,string>={},add=(name:string,d:string)=>{parts[name]=(parts[name]??'')+d;},isNew=new Set(fresh),settled=new Set(freedom?.settledCurves),still=new Set(freedom?.settledPoints);
  // What is made is settled with what it is made of.
  for(const m of base.made??[])if(m.kind==='face'||freedom?.degrees===0)for(const c of madeCurves(base,m.id)){settled.add(c.id);for(const id of drawnCurvePoints(c))still.add(id);}
  for(const edge of tool==='use'?outlines:polylines)add('edge',path(edge));
  for(const {range:[from,to]} of nearEdges())for(let i=from;i<to;i++)add('edge',path(outlines[i]));
  for(const {at} of crossings){const r=5*mm();add('edge',path([[at[0]-r,at[1]-r],[at[0]+r,at[1]+r]])+path([[at[0]-r,at[1]+r],[at[0]+r,at[1]-r]]));}
  const axis=Math.max(5,span/4);add('axis',path([[0,0],[axis,0]]));add('axis',path([[0,0],[0,axis]]));if(tool==='mirror'){add('axis',path([[-span,0],[span,0]]));add('axis',path([[0,-span],[0,span]]));}
  // While a large sketch is dragged its areas are left out: finding them again takes longer than a picture may.
  const late=dragging()&&(grab!.what==='handle'||arranged?.for!==base&&arrangeTook>4),list=late?[]:areas().all.areas,on=new Set(late?[]:chosen()),fill=(i:number)=>{const a=list[i];return [a.outer,...a.holes].map(fillOf).join('');};
  if(!late)list.forEach((_,i)=>{if(on.has(i))add('area-on',fill(i));});if(hoverArea>=0&&hoverArea<list.length)add('area-hover',fill(hoverArea));
  const were=p===base?undefined:new Map(base.curves.map(c=>[c.id,c]));
  for(const c of p.curves){
   const was=were?.get(c.id),d=was&&known(p,c,was)?pathOf(base,was):pathOf(p,c);if(!d)continue;if(c.construction){add(isNew.has(c.id)?'new':selected.has(c.id)?'selected':'helper',d);if(hover===c.id)add('hover',d);continue;}
   add('halo',d);add(isNew.has(c.id)?'new':selected.has(c.id)?'selected':settled.has(c.id)?'settled':'free',d);if(hover===c.id)add('hover',d);
  }
  for(const rule of base.rules??[])if(wrong.has(rule.id))for(const id of drawnRuleParts(rule).curves){const c=base.curves.find(c=>c.id===id);if(c)add('wrong',path(drawnPolyline(base,c)));}
  if(tool==='use'&&hover){const edge=usable.edge[hover];for(const c of usable.curves)if(usable.edge[c.id]===edge)add('hover',path(drawnPolyline(usable,c)));}
  if(tool==='trim'&&hover&&cursor&&!grab){const d=new SketchDraft(base);if(d.curves.some(c=>c.id===hover)){const cutters=beside.curves.length?faceCutters(d):[],s=d.trimSpan(hover,cursor.raw,cutters);if(s){const full=base.curves.find(c=>c.id===hover)!,line=drawnPolyline(base,full),at=(u:number):SketchPoint=>{const k=(u%1)*(line.length-1),i=Math.min(line.length-2,Math.floor(k));return [line[i][0]+(k-i)*(line[i+1][0]-line[i][0]),line[i][1]+(k-i)*(line[i+1][1]-line[i][1])];};add('cut',path(Array.from({length:49},(_,i)=>at(s.to>=1&&i===48&&s.to===1?.999999:s.from+(s.to-s.from)*i/48))));}}}
  if((tool==='fillet'||tool==='chamfer')&&hover&&base.points[hover])add('point-on',dot(base.points[hover],7));
  for(const g of grips()){add('box',path([g.from,g.at]));add('point-on',dot(g.at,4));}
  const inner=(id:string)=>{const kind=makerOf(p,id)?.kind;return kind==='text'||kind==='curve';};
  for(const [id,q] of Object.entries(p.points)){if(inner(id)&&hover!==id&&!selected.has(id))continue;add(selected.has(id)||hover===id?'point-on':still.has(id)?'point-settled':'point',dot(q,selected.has(id)||hover===id?5:3.5));}
  if(tool==='curve')for(const q of placed)add('point-on',dot(q.at,4));
  if(tool==='transform'&&curvesSelected().length){const h=handles(),[turn,a,b,c,e]=h;if(a){add('box',path([a.about,e.grip,b.about,c.grip],true)+path([[turn.about[0],a.grip[1]],turn.grip]));for(const k of h)add('point-on',dot(k.grip,k.kind==='turn'?6:5));}}
  if(grab?.what==='box'&&grab.moved&&grab.to){const a=grab.from,b=grab.to;add('box',path([a,[b[0],a[1]],b,[a[0],b[1]]],true));}
  const place1=cursor?.place;for(const g of place1&&(placed.length||grab?.what==='move'||clicks[tool]!==undefined||tool==='arc'||tool==='curve')?place1.guides:[])add('guide',path(g));
  if(place1&&(tool!=='select')&&(clicks[tool]!==undefined||tool==='arc'||tool==='curve')&&!grab)add('new',dot(place1.at,3));
  // Sizes.
  const groups=new Map<string,DrawnRule>();for(const rule of base.rules??[])if('value' in rule&&!groups.has(drawnRuleGroup(rule.id)))groups.set(drawnRuleGroup(rule.id),rule);
  const put=(e:HTMLElement,at:P)=>{const s=project(at);e.hidden=!s;if(s){e.style.left=`${s[0].toFixed(1)}px`;e.style.top=`${s[1].toFixed(1)}px`;}};
  for(const [id,b] of labelOf)if(!groups.has(id)&&!id.startsWith('glyph:')&&!base.made?.some(m=>`made:${m.id}`===id)){b.remove();labelOf.delete(id);}
  for(const [id,rule] of groups){
   const lines=sizeLines(rule,base);let b=labelOf.get(id);if(!lines){b?.remove();labelOf.delete(id);continue;}for(const l of lines.lines)add('dim',path(l));
   if(!b){b=el('button','sketch-size');b.type='button';b.onclick=()=>{setTool('select');editing=(base.rules??[]).find(r=>drawnRuleGroup(r.id)===id)?.id;typed.clear();changed();focusLive();};labels.append(b);labelOf.set(id,b);}
   if(b.textContent!==lines.text)b.textContent=lines.text;const formula=typeof (rule as {value:FeatureScalar}).value==='string';b.title=formula?String((rule as {value:FeatureScalar}).value):t('Click to change this size');b.dataset.formula=String(formula);b.dataset.wrong=String(wrong.has(rule.id));b.style.visibility=editing&&drawnRuleGroup(editing)===id?'hidden':'';put(b,lines.at);
  }
  // How often a pattern repeats, over its last copy.
  for(const m of base.made??[]){
   if(m.kind!=='rows'&&m.kind!=='round')continue;const key=`made:${m.id}`,at=makerSpot(p,m);let b=labelOf.get(key);if(!at){b?.remove();labelOf.delete(key);continue;}
   if(!b){b=el('button','sketch-size sketch-count');b.type='button';b.title=t('Click to change this pattern');b.onclick=()=>openMaker(m.id);labels.append(b);labelOf.set(key,b);}
   let text='';try{const n=value(m.count,'scalar'),rows=m.kind==='rows'&&m.rows!==undefined?value(m.rows,'scalar'):1;text=rows>1?`${n} × ${rows}`:`× ${n}`;}catch{text='×';}
   if(b.textContent!==text)b.textContent=text;b.style.visibility=remaking===m.id?'hidden':'';b.dataset.formula=String(typeof m.count==='string');put(b,at);
  }
  // Rules of what is chosen, as small signs beside it.
  const signs=new Set<string>();let row1=new Map<string,number>();
  for(const rule of base.rules??[]){
   const glyph=GLYPH[rule.kind],{points,curves}=drawnRuleParts(rule);if(!glyph)continue;const about=[...curves,...points].find(id=>selected.has(id)||selected.has(rule.id))??((rule.kind==='horizontal'||rule.kind==='vertical')?base.curves.find(c=>c.kind==='line'&&selected.has(c.id)&&points.includes(c.from)&&points.includes(c.to))?.id:undefined);if(!about)continue;
   const c=base.curves.find(c=>c.id===about),at=c?arcMiddle(base,c.kind==='line'?{...c}:c):base.points[about],key=`glyph:${rule.id}`;signs.add(key);let b=labelOf.get(key);if(!b){b=iconButton(glyph[0],glyph[1](),()=>{if(selected.has(rule.id))selected.delete(rule.id);else selected.add(rule.id);changed();},'sketch-sign');labels.append(b);labelOf.set(key,b);}
   b.setAttribute('aria-pressed',String(selected.has(rule.id)));const place2=c?.kind==='line'?[base.points[c.from][0]*.78+base.points[c.to][0]*.22,base.points[c.from][1]*.78+base.points[c.to][1]*.22] as SketchPoint:at,n=row1.get(about)??0;row1.set(about,n+1);const s=project(place2);b.hidden=!s;if(s){b.style.left=`${s[0]+18+n*24}px`;b.style.top=`${s[1]+18}px`;}
  }
  for(const [id,b] of labelOf)if(id.startsWith('glyph:')&&!signs.has(id)){b.remove();labelOf.delete(id);}
  const candidate=tool==='size'&&!editing?measured():undefined;if(candidate){const lines=sizeLines({id:'new',...candidate} as DrawnRule,base);for(const l of lines?.lines??[])add('new',path(l));}
  for(const [name,e] of Object.entries(paths)){const d=parts[name]??'';if((drawn.get(name)??'')!==d){e.setAttribute('d',d);drawn.set(name,d);}}
  // The word for what the pointer met.
  const word=place1?.label&&(placed.length||grab?.what==='move'||grab?.what==='handle'||clicks[tool]!==undefined||tool==='arc')?place1.label:'';note.textContent=word;note.hidden=!word;if(word&&place1){const s=project(place1.at);if(s){note.style.left=`${s[0]+14}px`;note.style.top=`${s[1]-30}px`;}}
  drawLive(candidate);
 }
 const makerNow=():Record<string,number|string>=>{const m=maker();return !m?{}:m.kind==='rows'?{n:m.count,x:m.across,m:m.rows??1,y:m.up??m.across}:m.kind==='round'?{n:m.count,a:m.angle}:m.kind==='text'?{t:m.text,s:m.size,a:m.angle}:{};};
 let liveFor='';
 function drawLive(candidate:ReturnType<typeof measured>){
  const list=fields(),key=`${tool}|${editing??''}|${remaking??''}|${list.map(f=>f.key).join()}|${candidate&&picked.points.length===2}|${tool==='polygon'&&acrossFlats}`;if(!list.length&&!(tool==='curve'&&placed.length>1)){live.hidden=true;liveFor='';return;}
  if(liveFor!==key){
   liveFor=key;live.replaceChildren(...list.map(f=>{const wrap=el('label',''),input=el('input');input.type='text';input.inputMode=f.unit==='text'?'text':'decimal';if(f.unit==='text')input.classList.add('sketch-words');input.autocomplete='off';input.spellcheck=false;input.dataset.key=f.key;input.setAttribute('aria-label',f.unit&&f.unit!=='text'?`${f.label} (${f.unit})`:f.label);wrap.title=f.label;wrap.append(el('span','',f.sign),input);input.value=typed.get(f.key)??'';input.oninput=()=>{typed.set(f.key,input.value);input.toggleAttribute('aria-invalid',!!input.value.trim()&&!given(f.key));if(f.key==='r'&&(tool==='fillet'||tool==='chamfer')&&given('r'))corner=given('r')!.raw;if(f.key==='r'&&tool==='rounded-rectangle'&&given('r'))roundCorner=given('r')!.raw;draw();};return wrap;}));
   if(candidate&&picked.points.length===2)live.append(...([['Straight',t('Straight distance'),undefined],['Across',t('Distance across'),'x'],['Up',t('Distance up'),'y']] as const).map(([icon,label,way])=>{const b=iconButton(icon,label,()=>{along=way;typed.clear();liveFor='';draw();focusLive();});b.setAttribute('aria-pressed',String(along===way));return b;}));
   if(tool==='polygon'){const b=iconButton('Across flats',t('Measure across flats'),()=>{acrossFlats=!acrossFlats;liveFor='';draw();});b.setAttribute('aria-pressed',String(acrossFlats));live.append(b);}
   if(editing)live.append(iconButton('Delete',t('Remove this size'),()=>{const id=editing!;reset();apply(d=>d.removeRule(id));}));
   if(tool==='text'||maker()?.kind==='text'){
    const pick=el('select');pick.setAttribute('aria-label',t('Font'));pick.title=t('Font');for(const [v,name] of [['sans',t('Plain')],['serif',t('With serifs')],['mono',t('Typewriter')]] as const){const o=el('option','',name);o.value=v;pick.append(o);}
    pick.value=font;pick.onchange=()=>{font=pick.value as SketchFont;if(remaking&&!typed.get('t')){const m=maker();if(m?.kind==='text')typed.set('t',m.text);}draw();};live.append(pick);
    const toggle=(icon:string,label:string,on:()=>boolean,turn:()=>void)=>{const b=iconButton(icon,label,()=>{turn();b.setAttribute('aria-pressed',String(on()));draw();});b.setAttribute('aria-pressed',String(on()));live.append(b);};
    toggle('Follow line',t('Follow the line it is put on'),()=>follow,()=>{follow=!follow;});toggle('Other side',t('On the other side of the line'),()=>otherSide,()=>{otherSide=!otherSide;});
   }
   if(tool==='curve'||tool==='pattern'||tool==='transform'||tool==='text'||tool==='size'||editing||remaking)live.append(iconButton('Save sketch',t('Apply'),()=>enter()));
  }
  const rule=editing?(base.rules??[]).find(r=>r.id===editing):undefined,now:Record<string,number|string>={...(tool==='rounded-rectangle'?{r:roundCorner}:{}),...made?.values,...(tool==='fillet'||tool==='chamfer'?{r:cornerSize()}:{}),...(tool==='polygon'?{n:sides}:tool==='star'?{n:tips}:{}),...(candidate?{v:candidate.value}:{}),...makerNow(),...(rule&&'value' in rule?{v:rule.value}:{})};
  for(const input of live.querySelectorAll('input')){const k=input.dataset.key!;if(typed.has(k)&&(typed.get(k)!.trim()||focused()===input))continue;const text=typeof now[k]==='string'?now[k] as string:now[k]===undefined?'':shown(now[k] as number);if(input.value!==text){input.value=text;if(focused()===input)input.select();}}
  live.hidden=false;const box=viewHost.getBoundingClientRect(),size=live.getBoundingClientRect();
  const lines=rule?sizeLines(rule,base):candidate?sizeLines({id:'new',...candidate} as DrawnRule,base):undefined,pinned=tool==='pattern'||tool==='transform',spot=maker()&&makerSpot(base,maker()!),s=lines?project(lines.at):spot?project(spot):pinned?project(centreOfSelection()):cursor?project(cursor.place.at):undefined;
  // Beside the pointer, not under it; a finger would cover it below.
  const x=(s?.[0]??box.width/2)+(lines?-size.width/2:pinned?-size.width/2:22),y=(s?.[1]??60)+(lines?-size.height/2:pinned?50:18);
  // While a field is being typed in it stays where it is.
  if(!live.contains(focused())||live.dataset.at!==key){const bars=['left','right'].map(side=>bar.dataset.dock===side&&!lines?bar.getBoundingClientRect():undefined),from=bars[0]?bars[0].right-box.left+6:4,to=(bars[1]?bars[1].left-box.left-6:box.width-4)-size.width;live.style.left=`${from<=to?Math.max(from,Math.min(to,x)):Math.max(4,box.width-size.width-4)}px`;live.style.top=`${Math.max(4,Math.min(box.height-size.height-4,y))}px`;live.dataset.at=key;}
 }
 const RULE_ICONS=GLYPH;
 function changed(){
  if(ended)return;const group=groupOf.get(tool);for(const [key,b] of buttons)if(groupOf.has(key as SketcherTool)||key==='use')b.setAttribute('aria-pressed',String(key===(group??tool)));
  buttons.get('helper')!.setAttribute('aria-pressed',String(tool!=='select'&&helper||tool==='select'&&curvesSelected().length>0&&base.curves.filter(c=>selected.has(c.id)).every(c=>c.construction)));
  const hasDrawing=Object.keys(base.points).length>0;
  buttons.get('plane')?.toggleAttribute('hidden',hasDrawing);
  const closed=chosen().length>0;buttons.get('solid')?.setAttribute('aria-disabled',String(!closed));buttons.get('save')!.setAttribute('aria-disabled',String(!hasDrawing));
  // What can be done with what is chosen.
  const points=pointsSelected(),curves=curvesSelected(),items:HTMLElement[]=[],draft=new SketchDraft(base);
  if(tool==='select'&&selected.size){
   for(const rule of offeredRules(draft,points,curves)){const icon=RULE_ICONS[rule.kind];if(icon)items.push(iconButton(icon[0],icon[1](),()=>{apply(d=>d.rule(rule),true);}));}
   if(points.length===1&&!curves.length&&draft.at(points[0]).length===2){const [a,b]=draft.at(points[0]),smooth=draft.rules.some(r=>r.kind==='tangent'&&[r.a,r.b].includes(a.id)&&[r.a,r.b].includes(b.id));items.push(iconButton(smooth?'Sharp corner':'Smooth corner',smooth?t('Corner'):t('Smooth'),()=>{apply(d=>d.smoothAt(points[0],!smooth));}));}
   if(curves.length){const m=centreOfSelection();items.push(iconButton('Flip across',t('Flip left to right'),()=>{apply(d=>d.transform(curves,p=>[2*m[0]-p[0],p[1]],{turned:true,value}));}),iconButton('Flip over',t('Flip top to bottom'),()=>{apply(d=>d.transform(curves,p=>[p[0],2*m[1]-p[1]],{turned:true,value}));}),iconButton('Duplicate',t('Duplicate'),copySelection));}
   const own=points.length?undefined:chosenMaker();
   if(own){if(makerFields(own).length)items.push(iconButton('Edit',own.kind==='text'?t('Change the text'):t('Change the pattern'),()=>openMaker(own.id)));items.push(iconButton('Take apart',own.kind==='face'?t('No longer follow the body'):t('Take apart into lines'),()=>{apply(d=>d.release(own.id));}));}
   items.push(iconButton('Delete',t('Delete'),remove));
  }
  for(const e of [...rulesBar.children])if(!e.classList.contains('bar-grip'))e.remove();rulesBar.append(...items);rulesBar.hidden=!items.length;
  viewHost.dataset.sketch=JSON.stringify({tool,curves:base.curves.length,points:Object.keys(base.points).length,rules:base.rules?.length??0,made:base.made?.length??0,areas:chosen().length,of:areas().all.areas.length,degrees:freedom?.degrees,open:areas().own.ends.length});
  liveFor=editing||remaking||placed.length||typed.size?liveFor:'';draw();
 }
 /** The sketch as it is saved: face edges round a chosen area become its own fixed lines. */
 function result():SketchDrawingProfile{
  const d=new SketchDraft(base);if(!areaChoice){d.areas=undefined;return d.profile;}
  const all=areas().all.areas,on=chosen().map(i=>all[i]),need=[...new Set(on.flatMap(a=>[a.outer,...a.holes]).flatMap(l=>l.curves))].filter(id=>beside.curves.some(c=>c.id===id)),names=copyEdges(d,need);
  const now=arrangeDrawing(d);d.areas=on.map(a=>{const i=now.areas.findIndex(b=>insideDrawnRegion(a.at,b)),b=now.areas[i];return b?{at:b.at,curves:b.curves}:{at:a.at,curves:a.curves.map(id=>names.get(id)??id).sort()};});return d.profile;
 }
 function finish(solid:boolean){
  if(ended)return;if(placed.length)reset();if(!Object.keys(base.points).length){say(t('Draw something first.'));return;}
  if(solid&&!chosen().length){const {own}=areas();say(own.areas.length||areas().all.areas.length?t('Click the area to use.'):t('Nothing is closed yet: join the lines so that they go round an area.'));return;}
  // Wait for the solver, so that what is saved holds.
  void (async()=>{const mine=epoch;await solver.solve(base).catch(()=>undefined);if(ended||mine!==epoch&&grab)return;const profile=result();end();options.done({name:options.name,profile},solid);})();
 }
 function leave(){if(ended)return;end();options.cancelled();}
 function end(){
  ended=true;clearTimeout(resting);cancelAnimationFrame(waitingFrame);stopDraw();view.canvas.removeEventListener('touchend',noGhost);solver.dispose();guard.end();release();options.dock.remove(bar);options.dock.remove(rulesBar);layer.remove();top.remove();delete viewHost.dataset.sketch;delete viewHost.dataset.sketchTool;options.say('');
  viewHost.removeEventListener('pointerdown',down,true);window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',up,true);window.removeEventListener('pointercancel',up,true);window.removeEventListener('keydown',keys,true);
 }
 viewHost.addEventListener('pointerdown',down,true);window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',up,true);window.addEventListener('pointercancel',up,true);window.addEventListener('keydown',keys,true);
 // After a tap the browser sends a click to whatever is under the finger by then, such as the field that just opened.
 const noGhost=(event:TouchEvent)=>{if(event.cancelable)event.preventDefault();};view.canvas.addEventListener('touchend',noGhost,{passive:false});
 const stopDraw=view.onDraw(draw);
 setTool(options.profile?'select':'line');void resolve(new Set((base.rules??[]).map(r=>r.id)));view.canvas.focus({preventScroll:true});
 return {get active(){return !ended;},cancel:leave,finish,setTool,undo(){step1(past,future);},redo(){step1(future,past);},get profile(){return base;}};
}
