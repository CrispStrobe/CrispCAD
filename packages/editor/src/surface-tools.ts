// SPDX-License-Identifier: BSD-3-Clause
// Surfaces in the editor (document version 62): Surface on chosen edges of a body (between two, along a direction, or
// filling a loop), and on whole sheets Thicken, Join, Close and Cut with it. The tools run the `surface` command, the same
// as the terminal, MCP and the CLI. A sheet is shown with its open edges; it is never printed or exported as a solid.
import {chainEdges,edgeCurve,editExactFeatureWithKernel,featureValue,isSheetNode,localToWorldPoint,removeExactFeatureWithKernel,runSurfaceCommand,surfaceKey,exactFeatureKey,t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,ExactFeatureSettings,FeatureScalar,SolidNode,SurfaceCommand,SurfaceCurve,SurfaceDefinition,Vec3} from '@brickwright/cad-core';
import {enclosingNodes} from './body-parts.js';
import type {BodyParts} from './body-parts.js';
import {describeChoice} from './part-selection.js';
import type {PartChoice} from './part-selection.js';
import {choiceField} from './sheet-metal-tools.js';
import type {ToolPreview} from './tool-preview.js';
import type {ToolModel} from './tool-session.js';

const add=(a:readonly number[],b:readonly number[],s=1):Vec3=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]],sub=(a:readonly number[],b:readonly number[]):Vec3=>add(a,b,-1);
const cross=(a:readonly number[],b:readonly number[]):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(a:readonly number[]):Vec3=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];};
const gap=(a:readonly number[],b:readonly number[])=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const quote=(value:string)=>'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';

/** A polyline resampled to `count` points evenly along its length. */
function resample(points:readonly Vec3[],count:number):Vec3[]{
 const lengths=[0];for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+gap(points[i-1],points[i]));
 const total=lengths[lengths.length-1]||1;
 return Array.from({length:count},(_,k)=>{const at=total*k/(count-1);let i=1;while(i<points.length-1&&lengths[i]<at)i++;const f=(at-lengths[i-1])/((lengths[i]-lengths[i-1])||1);return add(points[i-1],sub(points[i],points[i-1]),Math.min(1,Math.max(0,f)));});
}
/** A band of quads between two rows of points. */
function band(a:readonly Vec3[],b:readonly Vec3[]):ToolPreview{
 const positions=[...a,...b].flat(),indices:number[]=[],n=a.length;
 for(let i=0;i+1<n;i++)indices.push(i,i+1,n+i,i+1,n+i+1,n+i);
 return {positions,indices,lines:[[...a],[...b],[a[0],b[0]],[a[n-1],b[n-1]]]};
}
/** The points of a chain of edges, start to end. */
const chainPoints=(edges:readonly {points:readonly (readonly number[])[]}[])=>edges.flatMap((edge,i)=>i?edge.points.slice(1):edge.points) as Vec3[];

export type SurfaceMode='between'|'along'|'fill'|'coons';
export interface SurfaceToolState {chosen:number[];mode:SurfaceMode;distance:FeatureScalar;direction:string}
const DIRECTIONS:readonly (readonly [string,Vec3])[]=[['+Z',[0,0,1]],['-Z',[0,0,-1]],['+X',[1,0,0]],['-X',[-1,0,0]],['+Y',[0,1,0]],['-Y',[0,-1,0]]];
/** Whether chosen edges join into one closed loop. */
function closedLoop(parts:BodyParts,chosen:readonly number[]):boolean{
 if(!chosen.length)return false;
 try{const chain=chainEdges(chosen.map(i=>parts.edges[i]));const points=chainPoints(chain);return gap(points[0],points[points.length-1])<1e-6*Math.max(1,...points.flat().map(Math.abs));}catch{return false;}
}
/** The mode that fits the chosen edges: a loop is filled, two loose edges are spanned, others pulled along. */
export function surfaceModeFor(parts:BodyParts,chosen:readonly number[]):SurfaceMode{
 if(closedLoop(parts,chosen))return 'fill';
 if(chosen.length===2){try{chainEdges(chosen.map(i=>parts.edges[i]));}catch{return 'between';}}
 return 'along';
}
/** The direction a curve is pulled by default: across the plane it lies in, else up. */
function defaultDirection(points:readonly Vec3[]):string{
 let normal:Vec3=[0,0,0];
 for(let i=1;i+1<points.length;i++)normal=add(normal,cross(sub(points[i],points[0]),sub(points[i+1],points[0])));
 if(Math.hypot(...normal)<1e-9)return '+Z';
 const n=unit(normal),best=DIRECTIONS.reduce((a,b)=>Math.abs(b[1][0]*n[0]+b[1][1]*n[1]+b[1][2]*n[2])>Math.abs(a[1][0]*n[0]+a[1][1]*n[1]+a[1][2]*n[2])?b:a);
 return best[1].some(v=>v<0)?best[0].replace('-','+'):best[0];
}

/** Surface on chosen edges: between two, along a direction (the arrow pulls the distance), or filling a closed loop. */
export function surfaceTool(options:{doc:CadDocument;parts:BodyParts;choice?:Pick<PartChoice,'edges'>;state?:SurfaceToolState;restart?(model:ToolModel):void}):ToolModel{
 const {doc,parts}=options,usable=new Set(parts.edges.flatMap((edge,i)=>edge.points.length>1?[i]:[]));
 const chosen=options.state?.chosen??(options.choice?.edges??[]).filter(i=>usable.has(i));
 const state:SurfaceToolState=options.state??{chosen,mode:surfaceModeFor(parts,chosen),distance:10,direction:defaultDirection(chosen.length?chainPoints(safeChain(parts,chosen)):[])};
 state.chosen=chosen;let changed=()=>{};
 const fields=document.createElement('div');fields.className='tool-fields';
 const segments=document.createElement('div');segments.className='tool-segments';segments.setAttribute('role','group');segments.setAttribute('aria-label',t('Surface'));
 for(const [mode,label,hint] of [['between',t('Between'),t('The surface between two edges (ruled)')],['along',t('Along'),t('The edges pulled along a direction')],['fill',t('Fill'),t('A surface filling a closed loop of edges')],['coons',t('Coons'),t('A smooth patch bounded by four closed edges (Coons)')]] as const){
  const button=document.createElement('button');button.type='button';button.textContent=label;button.title=hint;button.setAttribute('aria-pressed',String(state.mode===mode));
  button.onclick=()=>{if(state.mode===mode||!options.restart)return;options.restart(surfaceTool({...options,state:{...state,mode}}));};segments.append(button);
 }
 fields.append(segments);
 if(state.mode==='along')fields.append(choiceField(t('Direction'),DIRECTIONS.map(([key])=>[key,key] as const),state.direction,value=>{state.direction=value;changed();}).wrap);
 const direction=()=>DIRECTIONS.find(([key])=>key===state.direction)![1];
 const distance=(value:FeatureScalar)=>{try{return featureValue(value,doc);}catch{return 10;}};
 const edges=()=>state.chosen.map(i=>parts.edges[i]);
 /** The curves the command gets: lines and arcs exact, other edges as splines through their points. */
 function curves():SurfaceCurve[]{
  if(state.mode==='between')return edges().map(edgeCurve);
  const chain=chainEdges(edges());
  if(state.mode==='fill'||state.mode==='coons')return chain.map(edgeCurve);
  const parts=chain.map(edgeCurve);return [{start:parts[0].start,segments:parts.flatMap(c=>c.segments)}];
 }
 const missing=()=>{
  if(!state.chosen.length)return t('Tap the edges the surface starts from.');
  if(state.mode==='between'&&state.chosen.length!==2)return t('Choose two edges: the surface spans between them.');
  try{chainEdges(edges());}catch{if(state.mode!=='between')return t('The edges chosen do not join end to end into one chain.');}
  if(state.mode==='fill'&&!closedLoop(parts,state.chosen))return t('Choose edges that go all the way round: a fill needs a closed loop.');
  if(state.mode==='coons'&&(state.chosen.length!==4||!closedLoop(parts,state.chosen)))return t('Choose four edges forming a closed loop for a Coons patch.');
  return undefined;
 };
 const definition=(value:FeatureScalar):SurfaceDefinition=>({from:state.mode,curves:curves(),...(state.mode==='along'?{direction:direction(),distance:value}:{})});
 return {title:t('Surface'),hint:t('A sheet from edges: between two, along a direction, or filling a loop'),icon:'Surface',parts,accepts:'edges',
  value:{label:t('Distance'),unit:'mm',min:.1,max:10_000,initial:state.distance,...(state.mode==='along'?{}:{hidden:true})},
  fields,connect(next){changed=next;},
  chosen:()=>({edges:state.chosen,faces:[]}),state:()=>JSON.stringify([state.chosen,state.mode,state.direction]),
  summary:()=>`${describeChoice({parts,edges:state.chosen,faces:[]})} · ${state.mode==='between'?t('between them'):state.mode==='fill'?t('filled'):state.mode==='coons'?t('Coons patch'):t`along ${state.direction}`}`,
  missing,
  tap({edge}){
   if(edge===undefined||!usable.has(edge))return t('Choose an edge of the body.');
   state.chosen=state.chosen.includes(edge)?state.chosen.filter(i=>i!==edge):[...state.chosen,edge];return undefined;
  },
  picks:()=>[...usable].map(index=>({index,label:`${t('Edge')} ${index+1}, ${Number(parts.edges[index].length.toPrecision(4))} mm`})),
  spots:()=>{if(state.mode!=='along'||missing())return [];const points=chainPoints(safeChain(parts,state.chosen));return [{at:points[Math.floor(points.length/2)],direction:direction()}];},
  preview:value=>{
   if(missing())return undefined;
   if(state.mode==='between'){const [a,b]=edges().map(edge=>resample(edge.points as Vec3[],24));return band(a,gap(a[0],b[0])+gap(a[23],b[23])>gap(a[0],b[23])+gap(a[23],b[0])?[...b].reverse():b);}
   const points=chainPoints(chainEdges(edges())) as Vec3[];
   if(state.mode==='along'){const line=resample(points,Math.min(96,Math.max(2,points.length)));return band(line,line.map(p=>add(p,direction(),distance(value))));}
   const middle=points.reduce((m,p)=>add(m,p,1/points.length),[0,0,0] as Vec3),positions=[...middle,...points.flat()],indices:number[]=[];
   for(let i=1;i<points.length;i++)indices.push(0,i,i+1);
   return {positions,indices,lines:[points]};
  },
  async run(target,host,value,signal){
   const made=definition(value),{curves:given,...rest}=made;
   const command:SurfaceCommand={kind:'make',from:state.mode,definition:rest,input:{curves:given!},invocation:`surface ${state.mode} --json ${quote(JSON.stringify(made))}`};
   // The new sheet is selected: the bar offers what can be done with it next.
   const done=await runSurfaceCommand(target,host,command,{signal});if(done.ids?.length)target.select([...done.ids]);
  },
  failure:error=>({message:(error instanceof Error?error.message:String(error)).replace(/^[^:]*: /,''),smaller:false}),
 };
}
function safeChain(parts:BodyParts,chosen:readonly number[]){try{return chainEdges(chosen.map(i=>parts.edges[i]));}catch{return chosen.map(i=>parts.edges[i]);}}

/** Combine the world-space edges of two or more bodies so `surfaceTool` can span between edges of different bodies. */
export function combineBodyParts(list:readonly BodyParts[]):BodyParts{
 return {body:list[0]?.body??'',edges:list.flatMap(parts=>parts.edges),faces:[]};
}

/** Points sampled along a stored `SurfaceCurve`, in the node's own frame. */
function curvePoints(curve:SurfaceCurve):Vec3[]{
 const out:Vec3[]=[curve.start];
 for(const seg of curve.segments){
  if(seg.kind==='line')out.push(seg.to);
  else if(seg.kind==='arc')out.push(seg.via,seg.to);
  else out.push(...seg.through);
 }
 return out;
}

/** Change the distance of an existing `along` surface by its arrow (or typed value) afterwards. */
export function editSurfaceTool(options:{doc:CadDocument;node:Extract<SolidNode,{kind:'surface'}>}):ToolModel{
 const {doc,node}=options;
 const parents=[node,...enclosingNodes(doc,node.id)],place=(p:readonly number[])=>parents.reduce((q,n)=>localToWorldPoint(q,n.transform),[p[0],p[1],p[2]] as Vec3);
 const origin=place([0,0,0]),dirLocal=unit(node.direction??[0,0,1]),dir=unit(sub(place(dirLocal),origin));
 const startCurve=(node.curves?.[0]?curvePoints(node.curves[0]):[[0,0,0],[10,0,0]] as Vec3[]).map(place);
 const distance=(value:FeatureScalar)=>{try{return featureValue(value,doc);}catch{return 10;}};
 return {title:t('Change distance'),hint:t('Pull the arrow or enter a new distance for this surface'),icon:'Surface',parts:wholeParts(node.id),accepts:'faces',
  value:{label:t('Distance'),unit:'mm',min:.1,max:10_000,initial:node.distance??10},
  chosen:()=>({edges:[],faces:[]}),state:()=>JSON.stringify(['edit-surface',node.id]),
  summary:()=>node.name,
  missing:()=>node.from!=='along'?t('Only an Along surface has a distance to change.'):undefined,
  tap:()=>t('Pull the arrow or enter a new distance, then Apply.'),
  picks:()=>[],
  spots:()=>[{at:startCurve[Math.floor(startCurve.length/2)],direction:dir}],
  preview:value=>{
   const line=resample(startCurve,Math.min(96,Math.max(2,startCurve.length)));
   return band(line,line.map(p=>add(p,dir,distance(value))));
  },
  async run(target,host,value,signal){
   const definition:SurfaceDefinition={from:node.from,curves:node.curves,direction:node.direction,distance:value};
   await runSurfaceCommand(target,host,{kind:'edit',id:node.id,definition,invocation:`surface edit ${quote(node.id)} --distance ${quote(String(value))}`},{signal});
  },
  failure:error=>({message:(error instanceof Error?error.message:String(error)).replace(/^[^:]*: /,''),smaller:false}),
 };
}

export interface SurfacePointsState {mode:SurfaceMode;curves:[Vec3[],Vec3[]];active:0|1;distance:FeatureScalar;direction:string}
/** Build a `SurfaceCurve` from picked 3D points (polyline for 2 points, spline through 3+ points). */
function pointsCurve(points:readonly Vec3[],close=false):SurfaceCurve{
 const pts=close&&gap(points[0],points[points.length-1])>1e-6?[...points,points[0]]:[...points];
 if(pts.length<=2)return {start:pts[0],segments:[{kind:'line',to:pts[pts.length-1]}]};
 return {start:pts[0],segments:pts.slice(1).map(to=>({kind:'line' as const,to}))};
}
/** Surface from points picked directly in the 3D view (workplane or body surfaces): between two curves, along a direction, or filling a closed loop. */
export function surfacePointsTool(options:{doc:CadDocument;pickPoint:(done:(point:Vec3|null)=>void,plane?:'XY')=>()=>void;state?:SurfacePointsState;restart?(model:ToolModel):void}):ToolModel{
 const {doc,pickPoint}=options;
 const state:SurfacePointsState=options.state??{mode:'along',curves:[[],[]],active:0,distance:10,direction:'+Z'};
 let changed=()=>{},cancelPick:(()=>void)|undefined,picking=false,disposed=false;
 const fields=document.createElement('div');fields.className='tool-fields';
 const segments=document.createElement('div');segments.className='tool-segments';segments.setAttribute('role','group');segments.setAttribute('aria-label',t('Surface'));
 for(const [mode,label,hint] of [['between',t('Between'),t('The surface between two curves (ruled)')],['along',t('Along'),t('A curve pulled along a direction')],['fill',t('Fill'),t('A surface filling a closed loop of points')]] as const){
  const button=document.createElement('button');button.type='button';button.textContent=label;button.title=hint;button.setAttribute('aria-pressed',String(state.mode===mode));
  button.onclick=()=>{if(state.mode===mode||!options.restart)return;stopPicking();options.restart(surfacePointsTool({...options,state:{...state,mode,active:0}}));};
  segments.append(button);
 }
 fields.append(segments);
 if(state.mode==='between'){
  const curveTabs=document.createElement('div');curveTabs.className='tool-segments';curveTabs.setAttribute('role','group');curveTabs.setAttribute('aria-label',t('Curve'));
  for(const index of [0,1] as const){
   const button=document.createElement('button');button.type='button';button.textContent=index===0?t('First curve'):t('Second curve');button.setAttribute('aria-pressed',String(state.active===index));
   button.onclick=()=>{if(state.active===index||!options.restart)return;stopPicking();options.restart(surfacePointsTool({...options,state:{...state,active:index}}));};
   curveTabs.append(button);
  }
  fields.append(curveTabs);
 }
 if(state.mode==='along')fields.append(choiceField(t('Direction'),DIRECTIONS.map(([key])=>[key,key] as const),state.direction,value=>{state.direction=value;changed();}).wrap);
 const status=document.createElement('p');status.className='hint';status.setAttribute('aria-live','polite');fields.append(status);
 function stopPicking(){picking=false;const c=cancelPick;cancelPick=undefined;c?.();}
 function armPick(){
  if(disposed)return;
  stopPicking();picking=true;
  cancelPick=pickPoint(point=>{
   cancelPick=undefined;
   if(!point||disposed){picking=false;updateStatus();return;}
   const list=state.curves[state.active];
   list.push([Number(point[0].toFixed(3)),Number(point[1].toFixed(3)),Number(point[2].toFixed(3))]);
   updateStatus();changed();
   if(picking&&!disposed)armPick();
  });
  updateStatus();
 }
 function updateStatus(){
  const a=state.curves[0].length,b=state.curves[1].length;
  status.textContent=state.mode==='between'
   ?t`Curve 1: ${a} points · Curve 2: ${b} points${picking?` · ${t('Tap in the view to add a point')}`:''}`
   :t`${a} points${picking?` · ${t('Tap in the view to add a point')}`:''}`;
 }
 const direction=()=>DIRECTIONS.find(([key])=>key===state.direction)![1];
 const distance=(value:FeatureScalar)=>{try{return featureValue(value,doc);}catch{return 10;}};
 const missing=()=>{
  if(state.mode==='between'){
   if(state.curves[0].length<2)return t('Pick at least two points for the first curve in the view.');
   if(state.curves[1].length<2)return t('Switch to the second curve and pick at least two points.');
   return undefined;
  }
  if(state.mode==='fill')return state.curves[0].length<3?t('Pick at least three points in the view for a closed loop.'):undefined;
  return state.curves[0].length<2?t('Pick at least two points in the view to pull along.'):undefined;
 };
 function curves():SurfaceCurve[]{
  if(state.mode==='between')return [pointsCurve(state.curves[0]),pointsCurve(state.curves[1])];
  if(state.mode==='fill'){
   const pts=state.curves[0],closed=gap(pts[0],pts[pts.length-1])>1e-6?[...pts,pts[0]]:pts;
   return closed.slice(0,-1).map((p,i)=>({start:p,segments:[{kind:'line',to:closed[i+1]}]}));
  }
  return [pointsCurve(state.curves[0])];
 }
 const definition=(value:FeatureScalar):SurfaceDefinition=>({from:state.mode,curves:curves(),...(state.mode==='along'?{direction:direction(),distance:value}:{})});
 return {title:t('Surface from points'),hint:t('Tap points in the 3D view to build a surface'),icon:'Surface',parts:wholeParts(''),accepts:'faces',
  value:{label:t('Distance'),unit:'mm',min:.1,max:10_000,initial:state.distance,...(state.mode==='along'?{}:{hidden:true})},
  fields,
  buttons:[
   {label:t('Pick points'),hint:t('Tap points in the 3D view'),run(){armPick();}},
   {label:t('Undo point'),hint:t('Remove the last picked point'),run(){state.curves[state.active].pop();updateStatus();changed();}},
   {label:t('Clear'),hint:t('Clear picked points on this curve'),run(){state.curves[state.active]=[];updateStatus();changed();}},
  ],
  connect(next){changed=next;armPick();},
  dispose(){disposed=true;stopPicking();},
  chosen:()=>({edges:[],faces:[]}),state:()=>JSON.stringify([state.mode,state.active,state.curves,state.direction]),
  summary:()=>state.mode==='between'?t`Curve 1 (${state.curves[0].length}) & Curve 2 (${state.curves[1].length})`:t`${state.curves[0].length} points · ${state.mode==='fill'?t('filled'):t`along ${state.direction}`}`,
  missing,
  tap:()=>undefined,
  picks:()=>[],
  spots:()=>{if(state.mode!=='along'||missing())return [];const pts=state.curves[0];return [{at:pts[Math.floor(pts.length/2)],direction:direction()}];},
  context:()=>{
   const lines=state.curves.filter(c=>c.length>=2);
   return lines.length?{positions:[],indices:[],lines}:undefined;
  },
  preview:value=>{
   if(missing())return undefined;
   if(state.mode==='between'){const a=resample(state.curves[0],24),b=resample(state.curves[1],24);return band(a,gap(a[0],b[0])+gap(a[23],b[23])>gap(a[0],b[23])+gap(a[23],b[0])?[...b].reverse():b);}
   const pts=state.curves[0];
   if(state.mode==='along'){const line=resample(pts,Math.min(96,Math.max(2,pts.length)));return band(line,line.map(p=>add(p,direction(),distance(value))));}
   const closed=gap(pts[0],pts[pts.length-1])>1e-6?[...pts,pts[0]]:pts;
   const middle=pts.reduce((m,p)=>add(m,p,1/pts.length),[0,0,0] as Vec3),positions=[...middle,...closed.flat()],indices:number[]=[];
   for(let i=1;i<closed.length;i++)indices.push(0,i,i+1);
   return {positions,indices,lines:[closed]};
  },
  async run(target,host,value,signal){
   stopPicking();
   const made=definition(value),{curves:given,...rest}=made;
   const command:SurfaceCommand={kind:'make',from:state.mode,definition:rest,input:{curves:given!},invocation:`surface ${state.mode} --json ${quote(JSON.stringify(made))}`};
   const done=await runSurfaceCommand(target,host,command,{signal});if(done.ids?.length)target.select([...done.ids]);
  },
  failure:error=>({message:(error instanceof Error?error.message:String(error)).replace(/^[^:]*: /,''),smaller:false}),
 };
}

/** A sheet's display mesh in world millimetres, with a normal per vertex (from the triangles' winding). */
export interface SheetMesh {readonly positions:readonly number[];readonly indices:readonly number[];readonly normals:readonly number[]}
export function sheetMeshOf(doc:CadDocument,id:string):SheetMesh|undefined{
 const node=doc.nodes[id];
 if(node?.kind!=='surface'&&node?.kind!=='exact-feature'||!node.display?.sheet)return undefined;
 const key=node.kind==='surface'?surfaceKey(doc,id):exactFeatureKey(doc,id);if(node.display.sourceKey!==key)return undefined;
 const parents=[node,...enclosingNodes(doc,id)],place=(p:readonly number[])=>parents.reduce((q,n)=>localToWorldPoint(q,n.transform),[p[0],p[1],p[2]] as Vec3);
 const {indices}=node.display,positions:number[]=[];
 for(let i=0;i<node.display.positions.length;i+=3)positions.push(...place(node.display.positions.slice(i,i+3)));
 const normals=new Array<number>(positions.length).fill(0);
 for(let i=0;i<indices.length;i+=3){
  const [a,b,c]=[indices[i],indices[i+1],indices[i+2]],p=(k:number)=>positions.slice(3*k,3*k+3),n=cross(sub(p(b),p(a)),sub(p(c),p(a)));
  for(const k of [a,b,c])for(let j=0;j<3;j++)normals[3*k+j]+=n[j];
 }
 for(let k=0;k<normals.length;k+=3){const n=unit(normals.slice(k,k+3));normals[k]=n[0];normals[k+1]=n[1];normals[k+2]=n[2];}
 return {positions,indices,normals};
}
/** The middle of the sheet's triangle nearest the middle of its box, and the normal there: where its arrow sits. */
function middleOf(mesh:SheetMesh):{at:Vec3;normal:Vec3}{
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<mesh.positions.length;i++){min[i%3]=Math.min(min[i%3],mesh.positions[i]);max[i%3]=Math.max(max[i%3],mesh.positions[i]);}
 const centre=min.map((v,i)=>(v+max[i])/2),p=(k:number)=>mesh.positions.slice(3*k,3*k+3);let best:Vec3=p(0) as Vec3,far=Infinity,normal:Vec3=[0,0,1];
 for(let i=0;i<mesh.indices.length;i+=3){
  const [a,b,c]=[mesh.indices[i],mesh.indices[i+1],mesh.indices[i+2]],middle=[0,1,2].map(j=>(p(a)[j]+p(b)[j]+p(c)[j])/3) as Vec3,d=gap(middle,centre);
  if(d<far){far=d;best=middle;normal=unit(cross(sub(p(b),p(a)),sub(p(c),p(a))));}
 }
 return {at:best,normal};
}
export type SheetToolKind='thicken'|'join'|'close'|'cut'|'fillet'|'trim'|'extend';
/** Tools on whole sheets: nothing inside them is chosen, the whole sheet is. */
const wholeParts=(body:string):BodyParts=>({body,edges:[],faces:[]});
/** Thicken (the arrow pulls the thickness; past 0 it goes to the other side), Join and Close (no value: the result shows
 * which edges stay open), Cut with it (keep above, below or both), Fillet between two sheets, and Trim a sheet by a solid. */
export function sheetTool(options:{doc:CadDocument;kind:SheetToolKind;sheets:readonly string[];body?:string;edit?:Extract<SolidNode,{kind:'exact-feature'}>;say?(text:string):void}):ToolModel{
 const {doc,kind,sheets,body,edit}=options,mesh=sheetMeshOf(doc,sheets[0]),names=sheets.map(id=>doc.nodes[id].name);
 let both=edit?.both??false,close=edit?.close??kind==='close',keep:'above'|'below'|'both'|'outside'|'inside'|'all'|'u0'|'u1'|'v0'|'v1'=kind==='trim'?(edit?.keep==='inside'?'inside':'outside'):kind==='extend'?((edit?.keep&&['all','u0','u1','v0','v1'].includes(edit.keep)?edit.keep:'all') as 'all'|'u0'|'u1'|'v0'|'v1'):(edit?.keep==='below'?'below':'above'),changed=()=>{};
 const fields=document.createElement('div');fields.className='tool-fields';const told=document.createElement('p');told.className='hint';told.setAttribute('aria-live','polite');
 if(kind==='thicken')fields.append(choiceField(t('Sides'),[['one',t('One side: the arrow shows which')],['both',t('Both sides, half each')]],both?'both':'one',value=>{both=value==='both';changed();}).wrap);
 if(kind==='join')fields.append(choiceField(t('Flat openings'),[['open',t('Leave open')],['close',t('Close them')]],close?'close':'open',value=>{close=value==='close';changed();}).wrap);
 if(kind==='cut')fields.append(choiceField(t('Keep'),[['above',t('Above the sheet (its front)')],['below',t('Below the sheet')],...(edit?[]:[['both',t('Both sides, as two bodies')] as const])],keep,value=>{keep=value as typeof keep;changed();}).wrap);
 if(kind==='trim')fields.append(choiceField(t('Keep'),[['outside',t('Outside the solid')],['inside',t('Inside the solid')]],keep,value=>{keep=value as typeof keep;changed();}).wrap);
 if(kind==='extend')fields.append(choiceField(t('Sides'),[['all',t('All sides')],['u0',t('Start U (u0)')],['u1',t('End U (u1)')],['v0',t('Start V (v0)')],['v1',t('End V (v1)')]],keep,value=>{keep=value as typeof keep;changed();}).wrap);
 fields.append(told);
 const thickness=(value:FeatureScalar)=>{try{return featureValue(value,doc);}catch{return 1;}};
 const title=kind==='thicken'?t('Thicken'):kind==='join'?t('Join'):kind==='close'?t('Close'):kind==='fillet'?t('Fillet sheets'):kind==='trim'?t('Trim sheet'):kind==='extend'?t('Extend sheet'):t('Cut with it');
 const hint=kind==='thicken'?t('Give the sheet a thickness: a solid that can be printed'):kind==='join'?t('Sew sheets along their common edges; closed all round, they are a solid'):kind==='close'?t('Cap the flat openings of the sheet and sew them on'):kind==='fillet'?t('Round the corner between two sheets (sheet fillet)'):kind==='trim'?t('Trim the sheet where it meets a solid'):kind==='extend'?t('Extend the sheet along its boundary tangents'):t('Cut a body with the sheet (split)');
 const settings=(value:FeatureScalar):ExactFeatureSettings=>kind==='thicken'?{operation:'thicken',size:value,...(both?{both:true}:{})}:kind==='cut'?{operation:'split',size:0,keep:'above'}:kind==='fillet'?{operation:'sheet-fillet',size:value}:kind==='trim'?{operation:'trim',size:0,keep:keep==='inside'?'inside':'outside'}:kind==='extend'?{operation:'extend',size:value,keep:(['all','u0','u1','v0','v1'].includes(keep)?keep:'all') as 'all'|'u0'|'u1'|'v0'|'v1'}:{operation:'join',size:edit?.size??.01,...(close?{close:true}:{})};
 const entries=(value:FeatureScalar)=>{
  if(kind==='cut')return (keep==='both'?(['above','below'] as const):([keep==='below'?'below':'above'] as const)).map(side=>({source:body!,others:[sheets[0]],settings:{...settings(value),keep:side}}));
  if(kind==='trim')return [{source:sheets[0],others:[body!],settings:settings(value)}];
  if(kind==='fillet')return [{source:sheets[0],others:[sheets[1]],settings:settings(value)}];
  return [{source:sheets[0],...(sheets.length>1?{others:sheets.slice(1)}:{}),settings:settings(value)}];
 };
 const invocation=(value:FeatureScalar)=>kind==='thicken'?`surface thicken ${quote(String(value))} ${quote(sheets[0])}${both?' --both':''}`:kind==='cut'?`surface cut ${quote(body!)} --with ${quote(sheets[0])} --keep ${keep}`
  :kind==='fillet'?`surface fillet ${quote(String(value))} ${quote(sheets[0])} ${quote(sheets[1])}`
  :kind==='trim'?`surface trim ${quote(sheets[0])} --with ${quote(body!)} --keep ${keep==='inside'?'inside':'outside'}`
  :kind==='extend'?`surface extend ${quote(String(value))} ${quote(sheets[0])}${keep!=='all'?` --side ${keep}`:''}`
  :kind==='close'?`surface close ${quote(sheets[0])}`:`surface join ${sheets.map(quote).join(' ')}${close?' --close':''}`;
 /** After a join: say what stays open. */
 const report=(target:CadSession,ids:readonly string[])=>{
  const now=target.state.document,open=ids.map(id=>now.nodes[id]).flatMap(node=>node?.kind==='exact-feature'&&node.display?.sheet?[node.display.openEdges?.length??0]:[]);
  told.textContent=kind==='join'||kind==='close'?open.length?t`${open[0]} edges are still open (red): it stays a sheet. Join the missing pieces, or close flat openings.`:t('Closed all round: a solid, ready to print.'):'';
 };
 return {title,hint,icon:kind==='thicken'?'Thicken':kind==='cut'||kind==='trim'?'Cut with sheet':kind==='fillet'?'Round edges':'Join',parts:wholeParts(kind==='cut'?body!:sheets[0]),accepts:'faces',
  value:kind==='thicken'?{label:t('Thickness'),unit:'mm',min:-1000,max:1000,initial:edit?.size??2}:kind==='fillet'?{label:t('Radius'),unit:'mm',min:.1,max:1000,initial:edit?.size??2}:kind==='extend'?{label:t('Distance'),unit:'mm',min:.01,max:1000,initial:edit?.size??10}:{label:t('Thickness'),unit:'mm',min:0,max:1,initial:0,hidden:true},
  fields,connect(next){changed=next;},
  chosen:()=>({edges:[],faces:[]}),state:()=>JSON.stringify([kind,sheets,body,both,close,keep]),
  summary:()=>kind==='cut'?t`${doc.nodes[body!].name} with ${names[0]}`:kind==='trim'?t`${names[0]} by ${doc.nodes[body!].name}`:names.length>1?t`${names.length} sheets: ${names.join(', ')}`:names[0],
  missing:()=>kind==='join'&&sheets.length<2?t('Select two or more sheets to join.'):kind==='fillet'&&sheets.length!==2?t('Select two sheets to fillet.'):kind==='cut'&&!body?t('Select the body to cut as well.'):kind==='trim'&&!body?t('Select the solid to trim with as well.'):undefined,
  tap:()=>t('This tool works on whole sheets. Leave it (Escape) to choose others.'),
  picks:()=>[],
  spots:()=>{
   if((kind!=='thicken'&&kind!=='fillet')||!mesh)return [];
   const {at,normal}=middleOf(mesh);return [{at,direction:normal}];
  },
  preview:value=>{
   if(kind!=='thicken'||!mesh)return undefined;
   const t0=thickness(value),[low,high]=both?[-Math.abs(t0)/2,Math.abs(t0)/2]:t0<0?[t0,0]:[0,t0];
   const layer=(d:number)=>mesh.positions.map((v,i)=>v+mesh.normals[i]*d),n=mesh.positions.length/3;
   return {positions:[...layer(low),...layer(high)],indices:[...mesh.indices,...mesh.indices.map(i=>i+n)],lines:[]};
  },
  async run(target,host,value,signal){
   if(edit){
    const side=keep==='below'?'below':'above',given=settings(value);
    await editExactFeatureWithKernel(target,host,edit.id,kind==='cut'?{...given,keep:side}:given,{signal,invocation:`surface edit ${quote(edit.id)}`});report(target,[edit.id]);return;
   }
   const done=await runSurfaceCommand(target,host,{kind:'feature',entries:entries(value),invocation:invocation(value)},{signal});
   report(target,done.ids??[]);if(done.ids?.length)target.select([...done.ids]);
  },
  ...(edit?{remove:(target,host,signal)=>removeExactFeatureWithKernel(target,host,edit.id,{signal})}:{}),
  failure:error=>({message:(error instanceof Error?error.message:String(error)).replace(/^[^:]*\(exact-feature\): /,'').replace(/^[^:]*: /,''),smaller:false}),
 };
}

/** What the bar offers for the bodies selected, when they are sheets (and for Cut, one body besides). */
export function sheetChoice(doc:CadDocument,selection:readonly string[]):{sheets:string[];bodies:string[];open:number}|undefined{
 const roots=selection.filter(id=>doc.roots.includes(id)),sheets=roots.filter(id=>isSheetNode(doc,id)),bodies=roots.filter(id=>isSheetNode(doc,id)===false&&!doc.nodes[id].reference&&doc.nodes[id].role!=='hole');
 if(!sheets.length||sheets.length+bodies.length!==roots.length)return undefined;
 const open=sheets.reduce((sum,id)=>{const node=doc.nodes[id];return sum+((node.kind==='surface'||node.kind==='exact-feature')&&node.display?.openEdges?.length||0);},0);
 return {sheets,bodies,open};
}
