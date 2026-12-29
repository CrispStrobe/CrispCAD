// SPDX-License-Identifier: BSD-3-Clause
// Pattern body on the tool base: repeat a selected body in a row, in a grid, in a circle, along a curve or at sketch points.
// Pull the arrow for primary spacing (linear) or sweep angle (circular), or type a number or formula, with
// wireframe instance boxes live while dragging and the real pattern on release. Uses the same
// `patternBody` / `editPattern` commands as the terminal, MCP and CLI, one Undo step.
import {bodyUsesSketch,evaluatePattern,faceSketchBehind,featureValue,isFacePlane,moveMatrix,nearestOnPath,nodeSketchIds,pathIsClosed,pathLength,pathPoints,pointPatternSettings,sketchCurve,t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,ExactKernelReport,FeatureScalar,LinearPatternSettings,PathPatternSettings,PatternSettings,PlanarSketch,PointPatternSettings,SketchFaceFrame,Vec3} from '@brickwright/cad-core';
import type {BodyMesh} from '@brickwright/cad-geometry';
import {operationScalar} from './body-operation-panel.js';
import type {BodyParts} from './body-parts.js';
import type {HandleSpot,ToolPreview} from './tool-preview.js';
import type {ToolModel} from './tool-session.js';

type PatternMode=PatternSettings['mode'];
type Axis='X'|'Y'|'Z';
type GridFields={enabled:boolean;axis:Axis;count:FeatureScalar;spacing:FeatureScalar};
/** The settings of a pattern along a line, as far as they are chosen. */
type AlongLine=Partial<Omit<PathPatternSettings,'mode'|'count'>>&{/** Chosen, not proposed for a line that was just picked. */settled?:true};

export interface PatternToolOptions {
 readonly doc:CadDocument;
 readonly parts:BodyParts;
 readonly id:string;
 readonly edit?:boolean;
 readonly mesh?:BodyMesh;
 /** `mesh` is the first copy alone, also when a pattern is edited. */
 readonly first?:boolean;
 readonly mode?:PatternMode;
 readonly linearAxis?:'X'|'Y'|'Z';
 readonly circularAxis?:'X'|'Y'|'Z';
 readonly count?:FeatureScalar;
 readonly spacing?:FeatureScalar;
 readonly grid?:GridFields;
 readonly sweep?:FeatureScalar;
 readonly along?:AlongLine;
 readonly atPoints?:PointPatternSettings;
 readonly center?:Record<'X'|'Y'|'Z',FeatureScalar>;
 /** Resolved flat face frames for face-attached sketches not yet committed on the document. */
 readonly faceFrames?:ReadonlyMap<string,SketchFaceFrame>;
 readonly faceKernel?:ExactKernelReport;
 restart(model:ToolModel):void;
}

const AXES=['X','Y','Z'] as const;
const AXIS_VEC:Record<'X'|'Y'|'Z',Vec3>={X:[1,0,0],Y:[0,1,0],Z:[0,0,1]};

function meshBox(mesh?:BodyMesh):{min:Vec3;max:Vec3;center:Vec3}{
 if(!mesh||!mesh.positions.length)return {min:[-5,-5,-5],max:[5,5,5],center:[0,0,0]};
 let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
 const P=mesh.positions;
 for(let i=0;i<P.length;i+=3){
  const x=P[i],y=P[i+1],z=P[i+2];
  if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;if(z<z0)z0=z;if(z>z1)z1=z;
 }
 return {min:[x0,y0,z0],max:[x1,y1,z1],center:[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2]};
}

/** The free space a new row leaves between neighbouring copies. */
export const PATTERN_GAP_MM=5;
const tidy=(value:number)=>Number(value.toFixed(3));

/** The box of the first copy of a row, from the box of the whole row; undefined when it cannot be told. */
export function firstCopyBox(box:{min:Vec3;max:Vec3},axis:0|1|2,spacing:number,count:number):{min:Vec3;max:Vec3;center:Vec3}|undefined{
 const size=box.max[axis]-box.min[axis]-Math.abs(spacing)*(count-1);
 if(!(size>0))return undefined;
 const min=[...box.min] as Vec3,max=[...box.max] as Vec3;
 if(spacing<0)min[axis]=max[axis]-size;else max[axis]=min[axis]+size;
 return {min,max,center:min.map((v,i)=>(v+max[i])/2) as Vec3};
}

function boxLines(corners:Vec3[]):Vec3[][]{
 return [[0,1],[1,3],[3,2],[2,0],[4,5],[5,7],[7,6],[6,4],[0,4],[1,5],[2,6],[3,7]].map(([a,b])=>[corners[a],corners[b]]);
}

function rotatePoint(p:Vec3,axis:'X'|'Y'|'Z',center2:[number,number],deg:number):Vec3{
 const rad=deg*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
 if(axis==='Z'){const dx=p[0]-center2[0],dy=p[1]-center2[1];return [center2[0]+dx*c-dy*s,center2[1]+dx*s+dy*c,p[2]];}
 if(axis==='Y'){const dx=p[0]-center2[0],dz=p[2]-center2[1];return [center2[0]+dx*c+dz*s,p[1],center2[1]-dx*s+dz*c];}
 const dy=p[1]-center2[0],dz=p[2]-center2[1];return [p[0],center2[0]+dy*c-dz*s,center2[1]+dy*s+dz*c];
}

function setting(label:string,control:HTMLElement){
 const wrap=document.createElement('label');wrap.className='tool-setting';
 const span=document.createElement('span');span.textContent=label;
 wrap.append(span,control);return wrap;
}

function checkbox(label:string,checked:boolean){
 const box=document.createElement('input');box.type='checkbox';box.checked=checked;
 const row=setting(label,box);row.classList.add('tool-setting-check');row.prepend(box);return {box,row};
}
const tried=<T>(make:()=>T):T|undefined=>{try{return make();}catch{return undefined;}};
/** The choice of a line for the copies; undefined when the model has none. */
function lineSettings(doc:CadDocument,id:string,center:Vec3,count:()=>number,was?:AlongLine){
 const body=doc.nodes[id].kind==='pattern'?(doc.nodes[id] as {source:string}).source:id;
 // Not the outlines the body is made of, unless it was chosen before.
 const lines=Object.values(doc.sketches??{}).flatMap((sketch:PlanarSketch)=>{
  if(sketch.id!==was?.path&&bodyUsesSketch(doc,body,sketch.id))return [];
  const path=tried(()=>sketchCurve(doc,sketch).path);return path&&pathLength(path)>1e-6?[{sketch,path,near:nearestOnPath(path,center)}]:[];
 });
 const users=(key:string)=>Object.values(doc.nodes).filter(n=>nodeSketchIds(n).includes(key)).length;
 const best=was?.path?lines.find(l=>l.sketch.id===was.path):[...lines].sort((a,b)=>a.near.distance-b.near.distance||users(a.sketch.id)-users(b.sketch.id))[0];
 if(!best)return undefined;
 const {path,near}=best,length=pathLength(path),closed=pathIsClosed(path);
 // A new pattern starts where the body is: at the nearer end, or at the nearest place of a closed line.
 const begin=Math.round(near.along*1000)/1000;
 const settings:AlongLine=was?.settled?was:{path:best.sketch.id,...(closed?begin>0&&begin<length?{start:begin}:{}:near.along>length/2?{reverse:true as const}:{})};
 const choose=document.createElement('select');for(const l of lines)choose.add(new Option(l.sketch.name,l.sketch.id));choose.value=best.sketch.id;
 const even=document.createElement('select');even.add(new Option(t('Evenly over the whole line'),'even'));even.add(new Option(t('At a distance'),'distance'));even.value=settings.spacing===undefined?'even':'distance';
 const turn=checkbox(t('Turn with the line'),!settings.fixed),back=checkbox(t('From the other end'),!!settings.reverse);
 const now=(value?:FeatureScalar):AlongLine&{path:string}=>({path:best.sketch.id,...(settings.spacing===undefined?{}:{spacing:value??settings.spacing}),...(settings.start===undefined?{}:{start:settings.start}),...(back.box.checked?{reverse:true as const}:{}),...(turn.box.checked?{}:{fixed:true as const})});
 let restart:AlongLine|undefined;
 return {path,settings,now:(value?:FeatureScalar)=>restart as (AlongLine&{path:string})|undefined??{...now(value)},
  top:[setting(t('Line'),choose),setting(t('Copies'),even)],below:[turn.row,back.row],
  /** Along the line where the first copy is. */
  way():Vec3|undefined{const [a,b]=back.box.checked?(pathPoints(path) as Vec3[]).reverse():pathPoints(path) as Vec3[];const v=b.map((x,i)=>x-a[i]) as Vec3,l=Math.hypot(...v);return l>1e-9?v.map(x=>x/l) as Vec3:undefined;},
  connect(changed:(again:boolean)=>void){
   turn.box.onchange=back.box.onchange=()=>changed(false);
   choose.onchange=()=>{restart={path:choose.value};changed(true);};
   even.onchange=()=>{
    // The copies stay where they are; only what they keep when the line changes is another.
    const {spacing:_spacing,...rest}=now(),n=count(),at=typeof rest.start==='number'?rest.start:0;
    restart={...rest,settled:true,...(even.value==='even'?{}:{spacing:Math.max(.01,Math.floor((closed?length/n:(length-at)/(n-1))*100)/100)})};
    changed(true);
   };
  }};
}

function pointSettings(doc:CadDocument,frames:PatternToolOptions['faceFrames'],saved?:PointPatternSettings,draft=saved){
 const drawings=Object.values(doc.sketches??{}).flatMap(sketch=>{
  const {plane,profile}=sketch;
  if(profile.kind!=='drawing')return [];
  if(isFacePlane(plane)&&(plane.at||!frames?.has(sketch.id)&&(!plane.frame||faceSketchBehind(doc,sketch.id))))return [];
  if(!Object.keys(profile.points).length&&sketch.id!==draft?.sketch&&sketch.id!==saved?.sketch)return [];
  return [{sketch,points:profile.points}];
 });
 if(!drawings.length)return undefined;
 const choose=document.createElement('select');
 for(const {sketch} of drawings)choose.add(new Option(sketch.name,sketch.id));
 if(draft&&drawings.some(({sketch})=>sketch.id===draft.sketch))choose.value=draft.sketch;
 const list=document.createElement('div');list.className='pattern-point-list';list.setAttribute('role','group');list.setAttribute('aria-label',t('Sketch points (mm)'));
 let current=draft?.sketch===choose.value?draft:pointPatternSettings(choose.value,[],saved);
 let changed=()=>{};
 const refresh=()=>{
  const drawing=drawings.find(({sketch})=>sketch.id===choose.value)!;
  const selected=new Set<string>();
  for(const id of current.points)if(id!==null)selected.add(id);
  const rows:HTMLLabelElement[]=[];
  const pointIds=new Set([...Object.keys(drawing.points),...selected]);
  for(const id of pointIds){
   const point=Object.hasOwn(drawing.points,id)?drawing.points[id]:undefined;
   const label=point?`${id} (${tidy(point[0])}, ${tidy(point[1])})`:t`Point ${id} is missing`;
   const {box,row}=checkbox(label,selected.has(id));rows.push(row);
   box.onchange=()=>{
    if(box.checked)selected.add(id);else selected.delete(id);
    current=pointPatternSettings(choose.value,[...selected],saved);changed();
   };
  }
  list.replaceChildren(...rows);
 };
 refresh();
 choose.onchange=()=>{
  current=saved?.sketch===choose.value?saved:pointPatternSettings(choose.value,[],saved);
  refresh();changed();
 };
 return {fields:[setting(t('Sketch'),choose),list],now:()=>current,connect:(onChange:()=>void)=>{changed=onChange;}};
}

export function patternTool(options:PatternToolOptions):ToolModel{
 const {doc,parts,id,edit,mesh}=options;
 const node=doc.nodes[id];
 if(!node||(edit?node.kind!=='pattern':node.reference||!doc.roots.includes(id)))
  throw new Error(t('Select one top-level body to pattern'));
 const previous=edit&&node.kind==='pattern'?node.pattern:undefined;
 const whole=meshBox(mesh);
 // Editing shows the whole pattern; its copies are measured from the first one.
 let source:ReturnType<typeof meshBox>|undefined=edit&&!options.first?undefined:whole;
 if(!source&&mesh&&previous?.mode==='linear'&&node.transform.rotation.every(v=>v===0)&&node.transform.scale.every(v=>v===1)){
  source=tried(()=>{
   const row=firstCopyBox(whole,AXES.indexOf(previous.axis) as 0|1|2,featureValue(previous.spacing,doc,'mm'),featureValue(previous.count,doc,'scalar'));
   return row&&previous.axis2!==undefined
    ?firstCopyBox(row,AXES.indexOf(previous.axis2) as 0|1|2,featureValue(previous.spacing2!,doc,'mm'),featureValue(previous.count2!,doc,'scalar'))
    :row;
  });
 }
 const uncertainGrid=previous?.mode==='linear'&&previous.axis2!==undefined&&!source;
 const box=source??whole;
 const extent=(axis:'X'|'Y'|'Z')=>{const i=AXES.indexOf(axis);return mesh&&source?tidy(source.max[i]-source.min[i]):undefined;};
 const corners:Vec3[]=[0,1,2,3,4,5,6,7].map(i=>[i&1?box.max[0]:box.min[0],i&2?box.max[1]:box.min[1],i&4?box.max[2]:box.min[2]]);

 const mode:PatternMode=options.mode??previous?.mode??'linear';
 const linearAxisValue:'X'|'Y'|'Z'=options.linearAxis??(previous?.mode==='linear'?previous.axis:'X');
 const circularAxisValue:'X'|'Y'|'Z'=options.circularAxis??(previous?.mode==='circular'?previous.axis:'Z');
 const ownSize=extent(linearAxisValue);
 // Spacing is stored from centre to centre: a new row starts with its copies apart, not inside each other.
 const freeSpacing=ownSize===undefined?20:tidy(ownSize+PATTERN_GAP_MM);
 const savedSpacing:FeatureScalar=options.spacing??(previous?.mode==='linear'?previous.spacing:freeSpacing);
 const savedSweep:FeatureScalar=options.sweep??(previous?.mode==='circular'?previous.sweep:360);
 const savedCount:FeatureScalar=options.count??(previous?.mode==='points'?undefined:previous?.count)??4;
 const savedAxis2=options.grid?.axis??(previous?.mode==='linear'?previous.axis2:undefined)??AXES.find(a=>a!==linearAxisValue)!;
 const savedSize2=extent(savedAxis2);
 const savedCount2=options.grid?.count??(previous?.mode==='linear'?previous.count2:undefined)??2;
 const savedSpacing2=options.grid?.spacing??(previous?.mode==='linear'?previous.spacing2:undefined)??(savedSize2===undefined?20:tidy(savedSize2+PATTERN_GAP_MM));

 const prevCenterAxes=AXES.filter(name=>name!==circularAxisValue);
 const savedCenter:Record<'X'|'Y'|'Z',FeatureScalar>=options.center??{
  X:previous?.mode==='circular'&&prevCenterAxes.indexOf('X')>=0?previous.center[prevCenterAxes.indexOf('X')]:0,
  Y:previous?.mode==='circular'&&prevCenterAxes.indexOf('Y')>=0?previous.center[prevCenterAxes.indexOf('Y')]:0,
  Z:previous?.mode==='circular'&&prevCenterAxes.indexOf('Z')>=0?previous.center[prevCenterAxes.indexOf('Z')]:0,
 };

 const countInput=document.createElement('input');countInput.type='text';countInput.inputMode='decimal';countInput.value=String(savedCount);
 const line=mode==='path'?lineSettings(doc,id,box.center,()=>{try{return Math.max(2,Math.round(featureValue(operationScalar(countInput),doc,'scalar')));}catch{return 2;}},options.along??(previous?.mode==='path'?{...previous,settled:true}:undefined)):undefined;
 const points=mode==='points'?pointSettings(doc,options.faceFrames,previous?.mode==='points'?previous:undefined,options.atPoints):undefined;
 const modeSelect=document.createElement('select');
 for(const [v,label] of [['linear',t('Linear')],['circular',t('Circular')],['path',t('Along a line')],['points',t('At sketch points')]] as const)modeSelect.add(new Option(label,v));
 modeSelect.value=mode;

 const axisSelect=document.createElement('select');
 for(const a of AXES)axisSelect.add(new Option(a,a));
 axisSelect.value=mode==='linear'?linearAxisValue:circularAxisValue;


 const grid=checkbox(t('Second direction'),options.grid?.enabled??(previous?.mode==='linear'&&previous.axis2!==undefined));
 const axis2Select=document.createElement('select');
 for(const a of AXES)if(a!==linearAxisValue)axis2Select.add(new Option(a,a));
 axis2Select.value=savedAxis2;
 const count2Input=document.createElement('input');count2Input.type='text';count2Input.inputMode='decimal';count2Input.value=String(savedCount2);
 const spacing2Input=document.createElement('input');spacing2Input.type='text';spacing2Input.inputMode='decimal';spacing2Input.value=String(savedSpacing2);
 const countRow=setting(t('Total instances'),countInput);
 const secondRows=[setting(t('Second axis'),axis2Select),setting(t('Second-axis instances'),count2Input),setting(t('Second-axis spacing (mm)'),spacing2Input)];
 const syncGridVisibility=()=>{
  const enabled=mode==='linear'&&grid.box.checked;
  countRow.firstElementChild!.textContent=enabled?t('First-axis instances'):t('Total instances');
  for(const row of secondRows)row.hidden=!enabled;
 };
 syncGridVisibility();

 const gapInput=document.createElement('input');gapInput.type='text';gapInput.inputMode='decimal';

 const centerInputs=new Map<'X'|'Y'|'Z',{input:HTMLInputElement;row:HTMLLabelElement}>();
 for(const a of AXES){
  const input=document.createElement('input');input.type='text';input.inputMode='decimal';input.value=String(savedCenter[a]);
  centerInputs.set(a,{input,row:setting(t`Center ${a} (mm)`,input)});
 }

 const syncCenterVisibility=()=>{
  for(const [a,entry] of centerInputs)entry.row.hidden=mode!=='circular'||a===axisSelect.value;
 };
 syncCenterVisibility();

 const fields=document.createElement('div');fields.className='tool-fields';
 fields.append(
  setting(t('Pattern type'),modeSelect),
  ...(mode==='points'?points?.fields??[]:mode==='path'?line?.top??[]:[setting(t('Pattern axis'),axisSelect)]),
  ...(mode==='points'?[]:[countRow]),
  ...(mode==='linear'&&ownSize!==undefined?[setting(t('Gap between copies (mm)'),gapInput)]:[]),
  ...(mode==='linear'?[grid.row,...secondRows]:[]),
  ...(mode==='circular'?AXES.map(a=>centerInputs.get(a)!.row):[]),
  ...(line?.below??[]),
 );

 let changed=()=>{};
 let readValue=():FeatureScalar=>mode==='path'?line?.settings.spacing??20:mode==='linear'?savedSpacing:savedSweep;
 const readGrid=():GridFields|undefined=>mode==='linear'?{
  enabled:grid.box.checked,axis:axis2Select.value as Axis,count:operationScalar(count2Input),spacing:operationScalar(spacing2Input),
 }:options.grid;

 /** The spacing is still the proposed one, in a new row. */
 const untouched=()=>options.spacing===undefined&&previous?.mode!=='linear'&&(mode!=='linear'||readValue()===savedSpacing);

 const readCenter=():Record<'X'|'Y'|'Z',FeatureScalar>=>({
  X:centerInputs.get('X')!.input.value.trim()||0,
  Y:centerInputs.get('Y')!.input.value.trim()||0,
  Z:centerInputs.get('Z')!.input.value.trim()||0,
 });

 modeSelect.addEventListener('change',()=>{
  const nextMode=modeSelect.value as PatternMode;
  options.restart(patternTool({
   ...options,
   mode:nextMode,
   linearAxis:mode==='linear'?axisSelect.value as 'X'|'Y'|'Z':linearAxisValue,
   circularAxis:mode==='circular'?axisSelect.value as 'X'|'Y'|'Z':circularAxisValue,
   count:countInput.value.trim()||savedCount,
   grid:readGrid(),
   spacing:untouched()?undefined:mode==='linear'?readValue():savedSpacing,
   sweep:mode==='circular'?readValue():savedSweep,
   center:readCenter(),
   ...(line?{along:{...line.now(readValue()),settled:true as const}}:{}),
   ...(points?{atPoints:points.now()}:{}),
  }));
 });
 points?.connect(()=>changed());
 if(line)line.connect(again=>{if(again)options.restart(patternTool({...options,mode:'path',count:countInput.value.trim()||savedCount,along:line.now(readValue())}));else changed();});
 // Along another axis the body has another size, so an untouched spacing and the gap are worked out again.
 const restartRow=(spacing:FeatureScalar|undefined)=>{
  const axis=axisSelect.value as Axis,second=readGrid()!;
  options.restart(patternTool({...options,mode:'linear',linearAxis:axis,count:countInput.value.trim()||savedCount,spacing,
   grid:{...second,axis:second.axis===axis?linearAxisValue:second.axis},center:readCenter()}));
 };
 axisSelect.addEventListener('change',()=>{
  if(mode==='linear'){restartRow(untouched()?undefined:readValue());return;}
  syncCenterVisibility();changed();
 });
 const showGap=(spacing:number)=>{if(ownSize!==undefined)gapInput.value=String(tidy(Math.abs(spacing)-ownSize));};
 gapInput.addEventListener('change',()=>{
  if(ownSize===undefined)return;
  const text=gapInput.value.trim(),gap=Number(text);
  // A formula stays a formula: the size of the body plus what was typed.
  try{const next:FeatureScalar=text&&Number.isFinite(gap)?tidy(ownSize+gap):`${ownSize} mm + (${text})`;featureValue(next,doc,'mm');restartRow(next);}
  catch{gapInput.setCustomValidity(t('Enter a length or a formula.'));gapInput.reportValidity();}
 });
 gapInput.addEventListener('input',()=>gapInput.setCustomValidity(''));
 grid.box.addEventListener('change',()=>{syncGridVisibility();changed();});
 for(const input of [countInput,axis2Select,count2Input,spacing2Input])input.addEventListener('change',()=>changed());
 for(const entry of centerInputs.values())entry.input.addEventListener('change',()=>changed());

 const gridWithoutSource=()=>uncertainGrid||(mode==='linear'&&grid.box.checked&&!source);
 const linearSettings=(spacing:FeatureScalar):LinearPatternSettings=>({
  mode:'linear',axis:axisSelect.value as Axis,count:operationScalar(countInput),spacing,
  ...(grid.box.checked?{axis2:axis2Select.value as Axis,count2:operationScalar(count2Input),spacing2:operationScalar(spacing2Input)}:{}),
 });
 const centerAxes=()=>AXES.filter(name=>name!==axisSelect.value);

 return {
  title:t(previous?'Edit pattern':'Pattern body'),
  hint:t('Repeat a selected body in a line, in a circle, along a curve or at sketch points'),
  icon:'Pattern',
  fitResult:true,
  parts,
  value:mode==='points'?{label:t('Sketch points (mm)'),unit:'mm',min:0,max:1,initial:0,hidden:true}
   :mode==='path'
   ?{label:t('Spacing (mm)'),unit:'mm',min:.01,max:100000,initial:line?.settings.spacing??20,...(line?.settings.spacing===undefined?{hidden:true}:{})}
   :mode==='linear'
   ?{label:t('Spacing (mm)'),unit:'mm',min:-10000,max:10000,initial:savedSpacing}
   :{label:t('Sweep angle (deg)'),unit:'°',min:-360,max:360,initial:savedSweep},
  accepts:'faces',
  chosen:()=>({edges:[],faces:[]}),
  state:()=>JSON.stringify({id,edit,mode,axis:axisSelect.value,count:countInput.value,center:readCenter(),
   ...(mode==='linear'&&grid.box.checked?{grid:readGrid()}:{}),...(line?{line:line.now()}:{}),...(points?{points:points.now()}:{})}),
  summary:()=>node.name,
  missing:()=>{
   if(mode==='points'){
    if(!points)return t('Draw a sketch with points first.');
    if(!points.now().points.some(point=>point!==null))return t('Choose sketch points for the copies.');
   }
   if(mode==='path'&&!line)return t('Draw a line first: a sketch or a curve through space.');
   return undefined;
  },
  tap:()=>undefined,
  picks:()=>[],
  fields,
  connect(onChange,value){changed=onChange;readValue=value.get;},
  spots():readonly HandleSpot[]{
   if(mode==='points')return [];
   if(mode==='path'){const way=line?.way();return way?[{at:box.center,direction:way,perMm:1}]:[];}
   if(gridWithoutSource())return [];
   if(mode==='linear'){
    const dir=AXIS_VEC[axisSelect.value as 'X'|'Y'|'Z'];
    return [{at:box.center,direction:dir,perMm:1}];
   }
   const dir=axisSelect.value==='Z'?[0,1,0] as Vec3:axisSelect.value==='Y'?[0,0,1] as Vec3:[0,1,0] as Vec3;
   return [{at:box.center,direction:dir,perMm:3}];
  },
  preview(value:number):ToolPreview|undefined{
   if(mode==='points'){
    if(!source||!points)return undefined;
    const sourceId=edit&&node.kind==='pattern'?node.source:id;
    const made=tried(()=>evaluatePattern({kind:'pattern',id,source:sourceId,pattern:points.now()},doc));
    if(made?.mode!=='points')return undefined;
    const lines=made.copies.flatMap(({offset})=>boxLines(corners.map(c=>[c[0]+offset[0],c[1]+offset[1],c[2]+offset[2]] as Vec3)));
    return {positions:[],indices:[],lines};
   }
   if(mode==='linear')showGap(value);
   let n=0;
   try{n=Math.round(featureValue(operationScalar(countInput),doc,'scalar'));}catch{return undefined;}
   if(!Number.isFinite(n)||n<2||n>64)return undefined;
   const lines:Vec3[][]=[];
   if(mode==='path'){
    if(!line)return undefined;
    const points=pathPoints(line.path) as Vec3[];
    // What is wrong is told when it is built.
    let moves;try{const made=evaluatePattern({kind:'pattern',id,source:id,pattern:{mode:'path',count:n,...line.now(value)}},doc);moves=made.mode==='path'?made.moves:[];}catch{return {positions:[],indices:[],lines:[points]};}
    lines.push(points);
    if(source)for(const move of moves){const {m,d}=moveMatrix(move);lines.push(...boxLines(corners.map(c=>[0,1,2].map(i=>m[3*i]*c[0]+m[3*i+1]*c[1]+m[3*i+2]*c[2]+d[i]) as Vec3)));}
   }else if(mode==='linear'){
    if(gridWithoutSource())return undefined;
    const made=tried(()=>evaluatePattern({kind:'pattern',id,source:id,pattern:linearSettings(value)},doc));
    if(made?.mode!=='linear')return undefined;
    for(const {offset} of made.copies.slice(1)){
     const shifted=corners.map(c=>[c[0]+offset[0],c[1]+offset[1],c[2]+offset[2]] as Vec3);
     lines.push(...boxLines(shifted));
    }
   }else{
    if(uncertainGrid)return undefined;
    const [a,b]=centerAxes();
    let c0=0,c1=0;
    try{c0=featureValue(operationScalar(centerInputs.get(a)!.input),doc,'mm');c1=featureValue(operationScalar(centerInputs.get(b)!.input),doc,'mm');}catch{return undefined;}
    const step=Math.abs(Math.abs(value)-360)<1e-6?value/n:value/(n-1);
    for(let i=1;i<n;i++){
     const rotated=corners.map(c=>rotatePoint(c,axisSelect.value as 'X'|'Y'|'Z',[c0,c1],step*i));
     lines.push(...boxLines(rotated));
    }
   }
   return {positions:[],indices:[],lines};
  },
  async run(target:CadSession,_host,value:FeatureScalar){
   const countVal=operationScalar(countInput);
   const [first,second]=centerAxes();
   const settings:PatternSettings=mode==='points'?points!.now():mode==='path'?{mode:'path',count:countVal,...line!.now(value)}:mode==='linear'
    ?linearSettings(value)
    :{axis:axisSelect.value as 'X'|'Y'|'Z',count:countVal,mode:'circular',sweep:value,
      center:[operationScalar(centerInputs.get(first)!.input),operationScalar(centerInputs.get(second)!.input)]};
   const sketchId=settings.mode==='points'?settings.sketch:settings.mode==='path'?settings.path:undefined;
   const chosenFrame=sketchId?options.faceFrames?.get(sketchId):undefined;
   const frames=chosenFrame&&sketchId?new Map<string,SketchFaceFrame>([[sketchId,chosenFrame]]):undefined;
   const commit=()=>{if(previous)target.editPattern(id,settings,frames);else target.patternBody(id,settings,frames);};
   if(frames&&options.faceKernel)target.withKernel(options.faceKernel,commit);else commit();
  },
 };
}
