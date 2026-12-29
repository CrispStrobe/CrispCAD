// SPDX-License-Identifier: BSD-3-Clause
// Round edges (fillet), Bevel edges (chamfer) and Hollow (shell) as modelling tools on the tool
// session. Each describes what can be chosen, where its arrow sits and its quick preview, and runs the
// command the terminal, MCP and scripts use. Opened on an existing feature it starts from that
// feature's settings and keeps every setting it does not show.
import {EXACT_FEATURE_SETTING_KEYS,drawnContour,editExactFeatureWithKernel,faceBoundaryRegion,facePoint,featureFaceSources,featureValue,formatEdgeReference,isEdgeReferences,offsetClosedPolygon2D,regionProfile,removeExactFeatureWithKernel,runExactFeatureCommand,t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,ExactCommandHost,ExactEdgeReference,ExactFaceChoice,ExactFaceSelector,ExactFeatureOperation,ExactFeatureSettings,FeatureScalar,SolidNode,Vec3} from '@brickwright/cad-core';
import {edgesOfFace,fromWorld,inWorld,outermostFace} from './body-parts.js';
import {edgeLabel,faceLabel} from './part-labels.js';
import type {BodyParts} from './body-parts.js';
import {edgeGroups,keptGroup,ruleOf,sameEdges} from './edge-groups.js';
import type {EdgeGroup} from './edge-groups.js';
import {facePrismPreview,listedFaceFrame,worldFrame} from './face-sketch-tool.js';
import {moveFacesTool} from './move-faces-tool.js';
import {describeChoice} from './part-selection.js';
import type {PartChoice} from './part-selection.js';
import {readToolValue} from './tool-session.js';
import type {ToolModel} from './tool-session.js';
import {createDraftPreview,createEdgeFrames,createHollowPreview,edgeSpot,edgeTreatmentPreview,firstSize,longestSide,mergePreviews,rimSpots,stickingFaces} from './tool-preview.js';
import type {PullPlane,ToolPreview} from './tool-preview.js';

/** The exact features that have a tool so far. */
export type ToolOperation=Extract<ExactFeatureOperation,'fillet'|'chamfer'|'shell'|'draft'|'remove-faces'|'offset-faces'|'offset-pull'|'move-faces'|'replace-faces'|'dome-faces'|'split-faces'>;
export const isToolOperation=(operation:ExactFeatureOperation):operation is ToolOperation=>operation==='fillet'||operation==='chamfer'||operation==='shell'||operation==='draft'||operation==='remove-faces'||operation==='offset-faces'||operation==='offset-pull'||operation==='move-faces'||operation==='replace-faces'||operation==='dome-faces'||operation==='split-faces';
export type ExactFeatureNode=Extract<SolidNode,{kind:'exact-feature'}>;
const words=():Record<string,{title:string;hint:string;icon:string;value:string}>=>({
 fillet:{title:t('Round edges'),hint:t('Round the edges (fillet)'),icon:'Round edges',value:t('Radius')},
 chamfer:{title:t('Bevel edges'),hint:t('Bevel the edges (chamfer)'),icon:'Bevel edges',value:t('Width')},
 draft:{title:t('Tilt faces'),hint:t('Tilt faces so that the body comes out of a mould (draft)'),icon:'Tilt faces',value:t('Angle')},
 shell:{title:t('Hollow'),hint:t('Hollow the body, open at this face (shell)'),icon:'Hollow body',value:t('Wall')},
 'remove-faces':{title:t('Defeature faces'),hint:t('Remove selected faces (holes, pockets, bosses) or fillets and heal the solid'),icon:'Hollow body',value:t('Faces')},
 'offset-faces':{title:t('Push-Pull face'),hint:t('Push or pull selected faces along their normals (positive outward, negative inward)'),icon:'Tilt faces',value:t('Distance')},
 'offset-pull':{title:t('Offset and pull'),hint:t('Offset the boundary of a flat face and pull it into a boss or recess'),icon:'Extrude',value:t('Pull distance')},
 'move-faces':{title:t('Move faces'),hint:t('Move and turn a hole, a pocket or a boss of a finished body'),icon:'Move',value:t('Distance')},
 'replace-faces':{title:t('Replace face'),hint:t('Let a flat face end at the plane of another face'),icon:'Replace face',value:t('Beyond it')},
 'dome-faces':{title:t('Dome'),hint:t('Raise a flat face to a dome, or hollow it'),icon:'Dome',value:t('Height')},
 'split-faces':{title:t('Split face'),hint:t('Split a face in two, so that each piece can be pulled or coloured on its own'),icon:'Split face',value:t('Distance from it')},
});
/** What a step is called where it is listed, or undefined where it has no tool here. */
export const toolTitle=(operation:ExactFeatureOperation):string|undefined=>words()[operation]?.title;
/** The face a feature's choice means in this listing, or -1. */
export function selectedFaceIndex(parts:BodyParts,choice:ExactFaceChoice):number{
 if('face' in choice)return parts.faces.findIndex(face=>face.name===choice.face);
 const length=Math.hypot(...choice.faceNormal);
 return parts.faces.findIndex((_,i)=>{const own=outermostFace(parts,i);return !!own&&own.faceNormal.every((v,j)=>Math.abs(v-choice.faceNormal[j]/length)<1e-6);});
}
/** How a feature names a face: by its direction while that finds it, else by its stable name. */
export const faceChoiceOf=(parts:BodyParts,face:number):ExactFaceChoice=>outermostFace(parts,face)??{face:parts.faces[face].name};

// Small form parts for the settings under More.
function field(label:string,control:HTMLElement):HTMLLabelElement{const wrap=document.createElement('label'),name=document.createElement('span');wrap.className='tool-setting';name.textContent=label;wrap.append(name,control);return wrap;}
function choose(entries:readonly (readonly [string,string])[],value:string,change:(value:string)=>void):HTMLSelectElement{
 const select=document.createElement('select');
 for(const [key,label] of entries){const option=document.createElement('option');option.value=key;option.textContent=label;select.append(option);}
 select.value=value;select.onchange=()=>change(select.value);return select;
}
function check(label:string,checked:boolean,change:(checked:boolean)=>void){const box=document.createElement('input');box.type='checkbox';box.checked=checked;box.onchange=()=>change(box.checked);const wrap=field(label,box);wrap.classList.add('tool-setting-check');wrap.prepend(box);return {wrap,box};}

/** Plain words for the kernel's refusal of a size, and the limit it names. */
export function sizeFailure(error:unknown,value:number,operation:ExactFeatureOperation):{message:string;smaller:boolean;limit?:number;detail?:string}{
 const text=error instanceof Error?error.message:String(error),code=(error as {diagnostic?:{code?:string}})?.diagnostic?.code??(error as {code?:string})?.code;
 if(code!=='kernel-failure')return {message:text,smaller:false};
 const limit=Number(/largest possible setback here: ([\d.]+)/.exec(text)?.[1]);
 const reason=text.replace(/^.*?\(exact-feature\): (?:SMLib \w+ failed: )?/,'');
 // These say themselves what stands in the way.
 if(operation==='offset-pull'||operation==='move-faces'||operation==='replace-faces'||operation==='dome-faces'||operation==='split-faces')return {message:reason,smaller:value!==0&&operation==='move-faces'};
 return {message:operation==='draft'?t`An angle of ${value}° does not fit at these faces.`:operation==='offset-faces'?t`An offset of ${value} mm does not fit at these faces.`:operation==='shell'?t`Walls of ${value} mm do not fit into this body.`:operation==='fillet'?t`A radius of ${value} mm does not fit at these edges.`:t`A width of ${value} mm does not fit at these edges.`,smaller:value!==0,detail:reason,...(limit>0?{limit}:{})};
}

/** The exact command for a new feature on `body`, for trying one edge or face alone. */
const alone=(body:string,settings:ExactFeatureSettings,...[target,host,signal]:[CadSession,ExactCommandHost,AbortSignal])=>runExactFeatureCommand(target,host,{operation:settings.operation,settings,bodies:[body],invocation:''},{signal});
export interface ExactFeatureToolOptions {
 readonly doc:CadDocument;
 readonly parts:BodyParts;
 readonly operation:ToolOperation;
 /** What was chosen before the tool was started. */
 readonly choice?:Pick<PartChoice,'edges'|'faces'>;
 /** An existing feature to change; `references` are its edges as they are named now. */
 readonly edit?:{readonly node:ExactFeatureNode;readonly references?:readonly ExactEdgeReference[];
  /** The name of the tapped round or bevel: the arrow sits at its edge, which can be taken off alone. */
  readonly touched?:string};
}
export function exactFeatureTool({doc,parts,operation,choice,edit}:ExactFeatureToolOptions):ToolModel{
 const word=words()[operation],node=edit?.node,frames=createEdgeFrames(parts);
 const common={title:word.title,hint:word.hint,icon:word.icon,parts,
  value:operation==='draft'?{label:word.value,unit:'°' as const,min:-89,max:89,initial:node?.size??3}
   :operation==='dome-faces'?{label:word.value,unit:'mm' as const,min:-10_000,max:10_000,initial:node?.size??firstSize(parts,.1)}
   :operation==='split-faces'?{label:word.value,unit:'mm' as const,min:-10_000,max:10_000,initial:node?.size??halfway(chosenCut())}
   :operation==='replace-faces'?{label:word.value,unit:'mm' as const,min:-10_000,max:10_000,initial:node?.size??0}
   :operation==='offset-faces'||operation==='offset-pull'?{label:word.value,unit:'mm' as const,min:-10_000,max:10_000,initial:node?.size??2}
   :{label:word.value,unit:'mm' as const,min:.01,max:10_000,initial:node?.size??firstSize(parts,operation==='shell'?.08:.1)},
  failure:(error:unknown,value:number)=>sizeFailure(error,value,operation)};
 const run=(settings:(size:FeatureScalar)=>ExactFeatureSettings):Pick<ToolModel,'run'|'remove'>=>({
  run:(target,host,size,signal)=>{const s=settings(size);return node?editExactFeatureWithKernel(target,host,node.id,{...kept(node),...s},{signal})
   :runExactFeatureCommand(target,host,{operation:s.operation,settings:s,bodies:[parts.body],invocation:''},{signal});},
  ...(node?{remove:(target,host,signal)=>removeExactFeatureWithKernel(target,host,node.id,{signal})}:{}),
 });
 return operation==='shell'?hollow():operation==='draft'?draft():operation==='remove-faces'?defeature():operation==='offset-faces'?pushPull():operation==='offset-pull'?offsetPull():operation==='move-faces'?move():operation==='replace-faces'?replace():operation==='dome-faces'?pushPull():operation==='split-faces'?split():treatment(operation);

 function treatment(kind:'fillet'|'chamfer'):ToolModel{
  const usable=parts.edges.flatMap((edge,i)=>edge.reference?[i]:[]);
  // Every edge, the edges of one face (both follow later changes of the body), or single edges.
  let chosen:{edges:number[];rule?:'all'|ExactFaceSelector;label?:string}={edges:[]},gone=0;
  const byFace=(face:number,selector:ExactFaceSelector)=>({edges:edgesOfFace(parts,face),rule:selector,label:t`Edges of: ${faceLabel(doc,parts,face)}`});
  const all=()=>({edges:parts.edges.map((_,i)=>i),rule:'all' as const});
  const given=node?.edges;
  if(given==='all')chosen=all();
  else if(given&&isEdgeReferences(given)){
   const index=new Map(usable.map(i=>[formatEdgeReference(parts.edges[i].reference!),i]));
   for(const reference of edit?.references??given.references){const i=index.get(formatEdgeReference(reference));if(i===undefined)gone++;else chosen.edges.push(i);}
  }
  else if(given){const face=selectedFaceIndex(parts,given);if(face>=0)chosen=byFace(face,given);else gone=1;}
  else if(choice?.edges.length)chosen={edges:[...choice.edges]};
  else if(choice?.faces.length){
   const selector=choice.faces.length===1?outermostFace(parts,choice.faces[0]):undefined;
   chosen=selector?byFace(choice.faces[0],selector):{edges:[...new Set(choice.faces.flatMap(face=>edgesOfFace(parts,face)))]};
  }
  // The rule the edges were chosen by (P15 part two), kept while the edges are exactly its edges. `was`: how many it held.
  let rule:EdgeGroup|undefined=given&&isEdgeReferences(given)&&given.group?keptGroup(parts,given.group):undefined;
  const was=given&&isEdgeReferences(given)?given.group?.count:undefined;
  const ruled=()=>rule&&sameEdges(chosen.edges,rule)?rule:undefined;
  // A bevel's second leg: the other width, or the angle it makes with the faces the first is measured on.
  let leg:'same'|'width'|'angle'=node?.distance2!==undefined?'width':node?.angle!==undefined?'angle':'same',second:FeatureScalar=node?.distance2??node?.angle??1,swapped=false;
  // A fillet's optional end radius (version 85): constant or variable radius tapering from start to end.
  let radiusMode:'constant'|'variable'=node?.endSize!==undefined?'variable':'constant',endRadius:FeatureScalar=node?.endSize??node?.size??common.value.initial;
  let measured:number[]|undefined=node?.measuredOn?.map(choice=>selectedFaceIndex(parts,choice)).filter(face=>face>=0);
  /** Of every edge one face: those that most chosen edges share, or with `swapped` each edge's other face. */
  function measuredFaces():number[]{
   const sidesOf=chosen.edges.map(i=>parts.edges[i].reference?.faces.map(name=>parts.faces.findIndex(face=>face.name===name))??[]);
   if(measured?.length&&sidesOf.every(pair=>pair.some(face=>measured!.includes(face))))return measured;
   const on=new Set<number>(),count=(face:number)=>sidesOf.filter(pair=>pair.includes(face)).length;
   for(const pair of [...sidesOf].sort((p,q)=>Math.max(...q.map(count))-Math.max(...p.map(count)))){if(pair.length<2||pair.some(face=>on.has(face)))continue;on.add(count(pair[0])>=count(pair[1])?pair[0]:pair[1]);}
   return swapped?[...new Set(sidesOf.flatMap(pair=>pair.filter(face=>!on.has(face))))]:[...on];
  }
  const other=()=>{try{return featureValue(second,doc,leg==='angle'?'deg':'mm');}catch{return 1;}};
  let settings:HTMLElement|undefined,changed=()=>{};
  if(kind==='chamfer'){
   settings=document.createElement('div');
   const input=document.createElement('input');input.type='text';input.autocomplete='off';input.value=String(second);
   const value=field('',input),swap=document.createElement('button');swap.type='button';swap.textContent=t('Swap the sides');
   const show=()=>{value.hidden=swap.hidden=leg==='same';value.querySelector('span')!.textContent=leg==='angle'?t('Angle (°)'):t('Second width (mm)');};
   input.onchange=()=>{try{second=readToolValue(input.value,doc,leg==='angle'?'°':'mm',leg==='angle'?1:.01,leg==='angle'?89:10_000);input.removeAttribute('aria-invalid');changed();}catch(error){input.setAttribute('aria-invalid','true');input.title=error instanceof Error?error.message:String(error);}};
   swap.onclick=()=>{measured=undefined;swapped=!swapped;changed();};
   settings.append(field(t('Shape'),choose([['same',t('Same width on both sides')],['width',t('Two widths')],['angle',t('Width and angle')]],leg,next=>{leg=next as typeof leg;second=leg==='angle'?45:node?.size??common.value.initial;input.value=String(second);show();changed();})),value,swap);show();
  }else if(kind==='fillet'){
   settings=document.createElement('div');
   const input=document.createElement('input');input.type='text';input.autocomplete='off';input.value=String(endRadius);
   const value=field(t('End radius (mm)'),input);
   const show=()=>{value.hidden=radiusMode==='constant';};
   input.onchange=()=>{try{endRadius=readToolValue(input.value,doc,'mm',.01,10_000);input.removeAttribute('aria-invalid');changed();}catch(error){input.setAttribute('aria-invalid','true');input.title=error instanceof Error?error.message:String(error);}};
   settings.append(field(t('Radius'),choose([['constant',t('Constant radius')],['variable',t('Variable radius')]],radiusMode,next=>{radiusMode=next as typeof radiusMode;input.value=String(endRadius);show();changed();})),value);show();
  }
  const legs=(value:number,edge:number)=>{
   if(leg==='same')return undefined;
   const on=new Set(measuredFaces().map(face=>parts.faces[face].name)),first=on.has(parts.edges[edge].reference!.faces[0]),by=other();
   return (between:number):[number,number]=>{const turn=by*Math.PI/180,far=leg==='width'?by:value*Math.sin(turn)/Math.max(1e-6,Math.sin(Math.PI-between-turn));return first?[value,far]:[far,value];};
  };
  // The edge tapped last carries the arrow.
  const sides=edit?.touched?featureFaceSources(edit.touched)?.faces:undefined;
  let touched=sides?.length===2?chosen.edges.find(i=>parts.edges[i].reference?.faces.every(name=>sides.includes(name))):undefined;
  let last=touched??chosen.edges[chosen.edges.length-1];
  const longest=longestSide(parts),previews=new Map<string,ToolPreview|undefined>(),groups=new Map<number,EdgeGroup[]>();
  const groupsOf=(edge:number)=>{let found=groups.get(edge);if(!found)groups.set(edge,found=edgeGroups(parts,edge));return found;};
  return {...common,accepts:'edges',
   chosen:()=>({edges:chosen.edges,faces:[]}),
   state:()=>JSON.stringify([chosen.rule??chosen.edges,leg,leg==='same'?0:[second,measuredFaces()],radiusMode,radiusMode==='variable'?endRadius:0]),
   ...(settings?{more:settings}:{}),connect(next){changed=next;},
   summary:()=>{
    if(chosen.rule==='all')return t('All edges');
    const kept=ruled();if(!kept)return chosen.label??describeChoice({parts,edges:chosen.edges,faces:[]});
    const what=kept.kind==='line'?t`Along the line · ${kept.edges.length}`:kept.kind==='size'?t`Same size · ${kept.edges.length}`:t`Around ${faceLabel(doc,parts,kept.face!)} · ${kept.edges.length}`;
    return was!==undefined&&was!==kept.edges.length?t`${what}: ${was} were chosen, now ${kept.edges.length}. Apply takes all ${kept.edges.length}.`:t`${what}, kept as a rule`;
   },
   missing:()=>chosen.edges.length?undefined:gone?t('The edges of this feature no longer exist. Tap the edges again.'):kind==='fillet'?t('Tap the edges to round.'):t('Tap the edges to bevel.'),
   tap({edge}){
    if(edge===undefined||!parts.edges[edge]?.reference)return t('This edge cannot be chosen: it belongs to a rounding.');
    const edges=chosen.edges.filter(i=>parts.edges[i].reference),at=edges.indexOf(edge);
    if(at<0){edges.push(edge);last=edge;}else edges.splice(at,1);
    chosen={edges};gone=0;return undefined;
   },
   picks:()=>usable.map(index=>({index,label:edgeLabel(parts.edges[index])})),
   buttons:[{label:t('All edges'),hint:t('Every edge, also after later changes of the body'),run(){chosen=all();gone=0;}},{label:t('Clear'),run(){chosen={edges:[]};gone=0;}}],
   offers(){
    const here=touched;
    if(here!==undefined&&chosen.edges.includes(here)&&chosen.edges.length>1)return [{edges:[],label:t`Take off this edge · ${chosen.edges.length-1} stay`,hint:t('Take the tapped edge off and keep the others'),
     run(){chosen={edges:chosen.edges.filter(i=>i!==here&&parts.edges[i].reference)};touched=undefined;last=chosen.edges[chosen.edges.length-1];}}];
    if(last===undefined||chosen.rule||!chosen.edges.includes(last))return [];
    const start=last,have=new Set(chosen.edges);
    return groupsOf(start).filter(group=>group.edges.some(i=>!have.has(i))).map(group=>({edges:group.edges,
     label:group.kind==='line'?t`Along the line · ${group.edges.length}`:group.kind==='size'?t`Same size · ${group.edges.length}`:t`Around ${faceLabel(doc,parts,group.face!)} · ${group.edges.length}`,
     hint:group.kind==='line'?t('Every edge this one runs on into without a corner'):group.kind==='size'?t('Every edge of the same kind and length'):t('All edges of this face'),
     run(){chosen={edges:[...new Set([...chosen.edges,...group.edges])]};last=start;rule=group;}}));
   },
   single:(index,target,host,size,signal)=>run(s=>({operation:kind,size:s,edges:{references:[parts.edges[index].reference!]}})).run(target,host,size,signal),
   drop(indexes){chosen={edges:chosen.edges.filter(i=>!indexes.includes(i)&&parts.edges[i].reference)};gone=0;touched=undefined;last=chosen.edges[chosen.edges.length-1];},
   spots:()=>[...(last!==undefined&&chosen.edges.includes(last)?[last]:[]),...chosen.edges.filter(i=>i!==last)].flatMap(i=>{const edge=frames(i);return edge?[edgeSpot(edge)]:[];}),
   preview(value){
    // A strip wider than the whole body cannot lie on it.
    if(value>longest)return undefined;
    const key=`${value}|${this.state()}`;
    if(!previews.has(key)){previews.clear();previews.set(key,mergePreviews(chosen.edges.flatMap(i=>{const edge=frames(i),strip=edge&&edgeTreatmentPreview(edge,kind==='fillet'?'round':'bevel',value,parts.edges[i].reference?legs(value,i):undefined);return strip?[strip]:[];})));}
    return previews.get(key);
   },
   ...run(size=>({operation:kind,size,...(kind==='fillet'&&radiusMode==='variable'?{endSize:endRadius}:{}),edges:chosen.rule??(()=>{const kept=ruled(),references=[...chosen.edges].sort((a,b)=>a-b).map(i=>parts.edges[i].reference!);return kept?{references,group:ruleOf(parts,kept)}:{references};})(),
    distance2:leg==='width'?second:undefined,angle:leg==='angle'?second:undefined,measuredOn:leg==='same'?undefined:measuredFaces().map(face=>faceChoiceOf(parts,face))})),
  };
 }

 function hollow():ToolModel{
  const open=new Set<number>();let gone=0,changed=()=>{};
  for(const face of node?.openFaces??[]){const index=selectedFaceIndex(parts,face);if(index<0)gone++;else open.add(index);}
  if(!node)for(const face of choice?.faces??[])open.add(face);
  let closed=!!node&&!node.openFaces?.length,outward=node?.direction==='outward',corners:ExactFeatureSettings['corners']=node?.corners;
  const settings=document.createElement('div'),cornerField=field(t('Corners of the new side'),choose([['',t('Automatic')],['round',t('Round corners')],['sharp',t('Sharp corners')]],corners??'',value=>{corners=(value||undefined) as typeof corners;changed();}));
  const closing=check(t('Closed on all sides'),closed,value=>{closed=value;changed();});
  settings.append(check(t('Walls grow outwards'),outward,value=>{outward=value;changed();}).wrap,closing.wrap,cornerField);
  const opened=()=>new Set(closed?[]:open),walls=new Map<string,((thickness:number)=>ToolPreview)|undefined>();
  return {...common,accepts:'faces',more:settings,connect(next){changed=next;},
   chosen:()=>({edges:[],faces:[...opened()]}),
   state:()=>JSON.stringify([[...opened()].sort((a,b)=>a-b),closed,outward,corners??'']),
   summary:()=>closed?t('Closed on all sides'):t`Open: ${[...open].map(face=>faceLabel(doc,parts,face)).join(', ')}`,
   missing:()=>closed||open.size?undefined:gone?t('The open face no longer exists. Tap the face that stays open.'):t('Tap the face that stays open.'),
   tap({face}){
    if(face===undefined||face<0)return t('This face cannot be open.');
    gone=0;closed=closing.box.checked=false;
    if(open.delete(face))return undefined;
    if(open.size>=6)return t('At most 6 faces can be open.');
    open.add(face);return undefined;
   },
   picks:()=>parts.faces.map((_,index)=>({index,label:faceLabel(doc,parts,index)})),
   drop(indexes){for(const face of indexes)open.delete(face);gone=0;},
   spots:()=>{const spots=closed?parts.edges.flatMap((_,i)=>{const frame=frames(i);return frame?[{at:frame.middle.point,direction:frame.middle.a}]:[];}):rimSpots(parts,open,frames);return outward?spots.map(({at,direction})=>({at,direction:direction.map(v=>-v) as [number,number,number]})):spots;},
   preview(value){const faces=opened(),key=[...faces].join();if(!walls.has(key)){walls.clear();walls.set(key,createHollowPreview(parts,faces));}return walls.get(key)?.(outward?-value:value);},
   ...run(size=>({operation:'shell',size,openFaces:[...opened()].map(face=>faceChoiceOf(parts,face)),direction:outward?'outward':undefined,corners})),
  };
 }

 function draft():ToolModel{
  const tilted=new Set<number>();let gone=0,changed=()=>{},choosing=false;
  // Kept: a face of the body, or a free plane an existing feature or a script gave.
  const bottom=parts.faces.findIndex((face,i)=>face.surface==='plane'&&face.normal[2]<-1+1e-9&&!!outermostFace(parts,i)),given=node?.neutral;
  let kept=given&&!('origin' in given)?selectedFaceIndex(parts,given):given?-1:bottom;
  let free=given&&'origin' in given?given:undefined;
  // In the frame the faces are listed in. A flat face level with the kept one has no line to turn about.
  const own=():PullPlane|undefined=>free?{origin:free.origin,along:free.normal}:kept>=0?{origin:parts.faces[kept].point,along:parts.faces[kept].normal.map(v=>-v) as Vec3}:undefined;
  const level=(face:number)=>{const at=own(),{surface,normal}=parts.faces[face];return surface==='plane'&&!!at&&Math.abs(normal.reduce((sum,v,i)=>sum+v*at.along[i],0))/(Math.hypot(...normal)*Math.hypot(...at.along)||1)>1-1e-6;};
  let notice='';
  for(const face of node?.faces??[]){const index=selectedFaceIndex(parts,face);if(index<0)gone++;else tilted.add(index);}
  if(!node&&choice?.faces.length){
   // Started from the top or the bottom alone: that face is meant to keep its size.
   if(choice.faces.length===1&&level(choice.faces[0]))kept=choice.faces[0];
   const left=choice.faces.filter(face=>face!==kept&&level(face));for(const face of choice.faces)if(face!==kept&&!level(face))tilted.add(face);
   if(left.length)notice=t`Left out: ${left.map(face=>faceLabel(doc,parts,face)).join(', ')}. It lies level with the face that keeps its size.`;
  }
  const worldPoint=(point:Vec3)=>inWorld(doc,parts.body,point),worldWay=(way:Vec3)=>{const a=worldPoint([0,0,0]),b=worldPoint(way),d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],n=Math.hypot(...d)||1;return d.map(v=>v/n) as Vec3;};
  const plane=():PullPlane|undefined=>free?{origin:worldPoint(free.origin),along:worldWay(free.normal)}:kept>=0?{origin:worldPoint(parts.faces[kept].point),along:worldWay(parts.faces[kept].normal.map(v=>-v) as Vec3)}:undefined;
  let made:{key:string;draft?:ReturnType<typeof createDraftPreview>}|undefined;
  const current=()=>{const at=plane(),key=JSON.stringify([[...tilted],at]);if(made?.key!==key)made={key,draft:at&&createDraftPreview(parts,tilted,at)};return made.draft;};
  const settings=document.createElement('div'),name=document.createElement('p'),pick=document.createElement('button');settings.className='tool-setting-row';pick.type='button';
  const show=()=>{name.textContent=t`Keeps its size: ${free?t('a free plane'):kept>=0?faceLabel(doc,parts,kept):t('nothing yet')}`;pick.textContent=choosing?t('Tap the face'):t('Other face');pick.setAttribute('aria-pressed',String(choosing));};
  pick.onclick=()=>{choosing=!choosing;show();changed();};settings.append(name,pick);show();
  const sticking=()=>{const at=own();return at?stickingFaces(parts,at).filter(face=>!tilted.has(face)&&face!==kept):[];},tiltable=()=>sticking().filter(face=>!level(face));
  const flat=(face:number)=>parts.faces[face].surface==='plane';
  return {...common,accepts:'faces',fields:settings,connect(next){changed=next;},
   chosen(){
    return {edges:[],faces:[...tilted],kept:kept>=0?[kept]:[],wrong:sticking()};
   },
   state:()=>JSON.stringify([[...tilted].sort((a,b)=>a-b),free??kept]),
   summary(){const stuck=sticking().length-tiltable().length,own=tilted.size===1?t`Tilted: ${faceLabel(doc,parts,[...tilted][0])}`:t`${tilted.size} faces tilted`;return notice||(stuck?own+' · '+t`${stuck} red ones stick at any angle`:own);},
   missing:()=>choosing||!plane()?t('Tap the flat face that keeps its size.'):tilted.size?undefined:gone?t('The faces of this feature no longer exist. Tap the faces to tilt.'):t('Tap the faces to tilt. Red ones still stick in a mould.'),
   tap({face}){
    if(face===undefined||face<0)return t('This face cannot be tilted.');
    if(choosing||!plane()){if(!flat(face))return t('Only a flat face can keep its size.');kept=face;free=undefined;choosing=false;notice='';for(const other of [...tilted])if(other===face||level(other))tilted.delete(other);show();return undefined;}
    if(face===kept)return t('This face keeps its size. Choose another one for that first.');
    if(level(face)&&!tilted.has(face))return t`${faceLabel(doc,parts,face)} lies level with the face that keeps its size. Tilt the sides, or choose another face to keep.`;
    gone=0;notice='';if(!tilted.delete(face)){if(tilted.size>=64)return t('At most 64 faces can be tilted.');tilted.add(face);}
    return undefined;
   },
   picks:()=>parts.faces.map((_,index)=>({index,label:faceLabel(doc,parts,index)})),
   buttons:[{label:t('Clear'),run(){tilted.clear();gone=0;notice='';}}],
   single:(index,target,host,size,signal)=>run(s=>({operation:'draft',size:s,faces:[faceChoiceOf(parts,index)],neutral:free??faceChoiceOf(parts,kept)})).run(target,host,size,signal),
   drop(indexes){for(const face of indexes)tilted.delete(face);gone=0;notice='';},
   offers(){const red=choosing?[]:tiltable();return red.length?[{label:t`All red faces · ${red.length}`,hint:t('Tilt every face that still sticks in a mould'),edges:[],run(){for(const face of red)tilted.add(face);gone=0;notice='';}}]:[];},
   spots:()=>current()?.spots??[],
   preview:value=>current()?.at(value),
   ...run(size=>({operation:'draft',size,faces:[...tilted].map(face=>faceChoiceOf(parts,face)),neutral:free??faceChoiceOf(parts,kept)})),
  };
 }

 function defeature():ToolModel{
  const selected=new Set<number>();let gone=0,changed=()=>{};
  for(const face of node?.faces??[]){const index=selectedFaceIndex(parts,face);if(index<0)gone++;else selected.add(index);}
  if(!node)for(const face of choice?.faces??[])selected.add(face);
  let allFillets=node?.operation==='remove-fillets';
  const settings=document.createElement('div');
  settings.append(check(t('Remove all fillets on this body'),allFillets,value=>{allFillets=value;changed();}).wrap);
  return {...common,value:{label:word.value,unit:'mm',min:0,max:0,initial:0,hidden:true},accepts:'faces',fields:settings,connect(next){changed=next;},
   chosen:()=>({edges:[],faces:[...selected]}),
   state:()=>JSON.stringify([[...selected].sort((a,b)=>a-b),allFillets]),
   summary:()=>allFillets?(selected.size?t`Remove fillets (${selected.size} faces)`:t('Remove all fillets')):t`Remove ${selected.size} face(s)`,
   missing:()=>allFillets||selected.size?undefined:gone?t('The faces of this feature no longer exist. Tap the faces to remove.'):t('Tap the faces to remove (hole, pocket, boss or fillet), or check Remove all fillets.'),
   tap({face}){
    if(face===undefined||face<0)return t('This face cannot be removed.');
    gone=0;if(!selected.delete(face)){if(selected.size>=64)return t('At most 64 faces can be removed at once.');selected.add(face);}
    return undefined;
   },
   picks:()=>parts.faces.map((_,index)=>({index,label:faceLabel(doc,parts,index)})),
   buttons:[{label:t('Clear'),run(){selected.clear();gone=0;}}],
   single:(index,target,host,_size,signal)=>run(()=>({operation:'remove-faces',size:0,faces:[faceChoiceOf(parts,index)]})).run(target,host,0,signal),
   drop(indexes){for(const face of indexes)selected.delete(face);gone=0;},
   spots:()=>[],
   preview:()=>undefined,
   ...run(()=>allFillets?{operation:'remove-fillets',size:0,...(selected.size?{faces:[...selected].map(face=>faceChoiceOf(parts,face))}:{})}:{operation:'remove-faces',size:0,faces:[...selected].map(face=>faceChoiceOf(parts,face))}),
  };
 }

 function move():ToolModel{
  const found=(node?.faces??[]).map(face=>selectedFaceIndex(parts,face)),faces=node?found.filter(face=>face>=0):[...(choice?.faces??[])];
  return moveFacesTool({doc,parts,faces,gone:found.filter(face=>face<0).length,existing:!!node,shift:node?.shift,turn:node?.turn,common,run,choice:face=>faceChoiceOf(parts,face)});
 }

 function replace():ToolModel{
  const flat=(face:number)=>parts.faces[face]?.surface==='plane',given=node?.neutral;
  let from=node?.faces?.length?selectedFaceIndex(parts,node.faces[0]):choice?.faces[0]??-1,to=given&&!('origin' in given)?selectedFaceIndex(parts,given):choice?.faces[1]??-1;
  let free=given&&'origin' in given?given:undefined;
  if(!flat(from))from=-1;if(!flat(to))to=-1;
  const worldPoint=(point:Vec3)=>inWorld(doc,parts.body,point);
  return {...common,accepts:'faces',
   chosen:()=>({edges:[],faces:from<0?[]:[from],kept:to<0?[]:[to]}),
   state:()=>JSON.stringify([from,free??to]),
   summary:()=>t`${faceLabel(doc,parts,from)} → ${free?t('a free plane'):faceLabel(doc,parts,to)}`,
   missing:()=>from<0?t('Tap the flat face to replace.'):to<0&&!free?t('Tap the face where it shall end.'):undefined,
   tap({face}){
    if(face===undefined||face<0||!flat(face))return t('Only a flat face can be laid on another one.');
    if(from<0)from=face;else if(face===from){from=-1;to=-1;free=undefined;}else{to=face;free=undefined;}
    return undefined;
   },
   picks:()=>parts.faces.flatMap((_,index)=>flat(index)?[{index,label:faceLabel(doc,parts,index)}]:[]),
   buttons:[{label:t('Clear'),run(){from=-1;to=-1;free=undefined;}}],
   // The arrow sits on the face where it ends: on the other plane, or as far beyond it as the value says (across that plane).
   spots(){
    const {point,normal}=parts.faces[from],goal=free?{point:free.origin,normal:free.normal}:parts.faces[to],dot=(a:readonly number[],b:readonly number[])=>a.reduce((sum,v,i)=>sum+v*b[i],0);
    const length=Math.hypot(...goal.normal)||1,slope=dot(goal.normal,normal)/length,steep=Math.abs(slope)<.05,gap=steep?0:dot(goal.normal,goal.point.map((v,i)=>v-point[i]))/length/slope;
    const at=(value:number)=>worldPoint(point.map((v,i)=>v+normal[i]*(gap+value/(steep?1:Math.abs(slope)))) as Vec3),a=at(0),d=at(1).map((v,i)=>v-a[i]),n=Math.hypot(...d)||1;
    return [{at:a,direction:d.map(v=>v/n) as Vec3,on:at}];
   },
   preview:()=>undefined,
   ...run(size=>({operation:'replace-faces',size,faces:[faceChoiceOf(parts,from)],neutral:free??faceChoiceOf(parts,to)})),
  };
 }

 /** Two faces chosen before: the first is split, measured from the second. */
 function chosenCut():{targets:number[];from:number}{const faces=choice?.faces??[],last=faces.at(-1)??-1;return faces.length>1&&parts.faces[last]?.surface==='plane'?{targets:faces.slice(0,-1),from:last}:{targets:[...faces],from:-1};}
 /** Half of what the faces to split reach away from the plane the cut is measured from. */
 function halfway({targets,from}:{targets:readonly number[];from:number}):number{
  if(from<0)return 10;const {point,normal}=parts.faces[from],names=new Set(targets.map(face=>parts.faces[face]?.name)),inward=parts.edges.filter(edge=>edge.reference?.faces.some(name=>names.has(name))).flatMap(edge=>edge.points).map(p=>-fromWorld(doc,parts.body,p).reduce((sum,v,i)=>sum+(v-point[i])*normal[i],0));
  return inward.length?Number(((Math.min(...inward)+Math.max(...inward))/2).toFixed(2)):10;
 }
 function split():ToolModel{
  const given=node?.neutral,start=chosenCut(),targets=new Set<number>(node?(node.faces??[]).map(face=>selectedFaceIndex(parts,face)).filter(face=>face>=0):start.targets);
  let from=given?'origin' in given?-1:selectedFaceIndex(parts,given):start.from,free=given&&'origin' in given?given:undefined,set=(_:number)=>{};
  const worldPoint=(point:Vec3)=>inWorld(doc,parts.body,point);
  return {...common,accepts:'faces',
   connect(_changed,value){set=next=>value.set(next);},
   chosen:()=>({edges:[],faces:[...targets],kept:from<0?[]:[from]}),
   state:()=>JSON.stringify([[...targets].sort((a,b)=>a-b),free??from]),
   summary:()=>t`${targets.size===1?faceLabel(doc,parts,[...targets][0]):t`${targets.size} faces`}, measured from ${free?t('a free plane'):faceLabel(doc,parts,from)}`,
   missing:()=>!targets.size?t('Tap the face to split.'):from<0&&!free?t('Tap a flat face beside it: the cut is measured from there.'):undefined,
   tap({face}){
    if(face===undefined||face<0)return t('This face cannot be split.');
    if(targets.delete(face))return undefined;
    if(!targets.size){targets.add(face);if(from===face)from=-1;return undefined;}
    if(parts.faces[face]?.surface!=='plane')return t('The cut is measured from a flat face.');
    from=face;free=undefined;set(halfway({targets:[...targets],from}));return undefined;
   },
   picks:()=>parts.faces.map((_,index)=>({index,label:faceLabel(doc,parts,index)})),
   buttons:[{label:t('Clear'),run(){targets.clear();from=-1;free=undefined;}}],
   // The arrow runs from the plane into the body, over the first face to split.
   spots(){
    const goal=free?{point:free.origin,normal:free.normal}:{point:parts.faces[from].point,normal:parts.faces[from].normal.map(v=>-v) as Vec3},over=parts.faces[[...targets][0]].point,length=Math.hypot(...goal.normal)||1,n=goal.normal.map(v=>v/length),gap=n.reduce((sum,v,i)=>sum+v*(over[i]-goal.point[i]),0);
    const at=(value:number)=>worldPoint(over.map((v,i)=>v+n[i]*(value-gap)) as Vec3),a=at(0),d=at(1).map((v,i)=>v-a[i]),size=Math.hypot(...d)||1;
    return [{at:a,direction:d.map(v=>v/size) as Vec3,on:at}];
   },
   // The cut as a line on the faces it splits; the body itself does not change, so the line stays.
   stays:true,
   preview(value){
    const {mesh}=parts;if(!mesh)return undefined;
    const goal=free?{point:free.origin,normal:free.normal}:{point:parts.faces[from].point,normal:parts.faces[from].normal.map(v=>-v)},length=Math.hypot(...goal.normal)||1,lines:Vec3[][]=[];
    for(let i=0;i<mesh.face.length;i++){
     if(!targets.has(mesh.face[i]))continue;
     const corners=[0,1,2].map(j=>{const at=3*mesh.indices[3*i+j];return [mesh.positions[at],mesh.positions[at+1],mesh.positions[at+2]] as Vec3;}),off=corners.map(p=>fromWorld(doc,parts.body,p).reduce((sum,v,k)=>sum+(v-goal.point[k])*goal.normal[k]/length,0)-value),line:Vec3[]=[];
     for(let j=0;j<3;j++){const a=off[j],b=off[(j+1)%3];if(a<0!==b<0){const u=a/(a-b),p=corners[j],q=corners[(j+1)%3];line.push(p.map((v,k)=>v+(q[k]-v)*u) as Vec3);}}
     if(line.length===2)lines.push(line);
    }
    return {positions:[],indices:[],lines:[],accents:[{colour:'#ffffff',width:7,lines},{colour:'#1668e3',width:4,lines}]};
   },
   ...run(size=>({operation:'split-faces',size,faces:[...targets].map(face=>faceChoiceOf(parts,face)),neutral:free??faceChoiceOf(parts,from)})),
  };
 }

 function offsetPull():ToolModel{
  const flat=(index:number)=>parts.faces[index]?.surface==='plane';
  let face=node?.faces?.length?selectedFaceIndex(parts,node.faces[0]):choice?.faces.length===1?choice.faces[0]:-1;
  if(!flat(face))face=-1;
  let offset:FeatureScalar=node?.distance2??-2,invalid='',changed=()=>{};
  const fields=document.createElement('div'),input=document.createElement('input'),hint=document.createElement('p');
  fields.className='tool-offset-fields';
  input.type='text';input.autocomplete='off';input.spellcheck=false;input.value=String(offset);
  hint.className='hint';hint.textContent=t('Negative offset insets the boundary. Negative pull cuts into the body.');
  fields.append(field(t('Boundary offset (mm)'),input),hint);
  function takeOffset(){
   const before=offset,wasInvalid=invalid;
   try{
    offset=readToolValue(input.value,doc,'mm',-10_000,10_000);invalid='';
    input.removeAttribute('aria-invalid');input.removeAttribute('title');
   }catch(error){
    invalid=error instanceof Error?error.message:String(error);
    input.setAttribute('aria-invalid','true');input.title=invalid;
   }
   if(before!==offset||wasInvalid!==invalid)changed();
  }
  input.onchange=takeOffset;
  input.onkeydown=event=>{
   if(event.key!=='Enter')return;
   event.preventDefault();event.stopPropagation();takeOffset();
  };
  const makeOutline=()=>{
   if(face<0)return undefined;
   const frame=worldFrame(doc,parts.body,listedFaceFrame(doc,parts,face));
   const edges=edgesOfFace(parts,face).map(index=>parts.edges[index]);
   // If the approximate outline cannot be drawn, the exact tool still diagnoses the real profile.
   try{return {frame,region:faceBoundaryRegion(edges,frame)};}catch{return undefined;}
  };
  let outlined=-1,outline:ReturnType<typeof makeOutline>;
  const current=()=>{
   if(outlined!==face){outlined=face;outline=makeOutline();}
   return outline;
  };
  return {...common,accepts:'faces',fields,connect(next){changed=next;},
   chosen:()=>({edges:[],faces:face<0?[]:[face]}),
   state:()=>JSON.stringify([face,offset]),
   summary:()=>face<0?'':faceLabel(doc,parts,face),
   missing:()=>invalid||(face<0?t('Tap a flat face to offset and pull.'):undefined),
   tap(hit){
    if(hit.face===undefined||!flat(hit.face))return t('Only a flat face can be offset and pulled.');
    face=face===hit.face?-1:hit.face;
    return undefined;
   },
   picks:()=>parts.faces.flatMap((_,index)=>flat(index)?[{index,label:faceLabel(doc,parts,index)}]:[]),
   spots(){
    if(face<0)return [];
    const {frame,region}=current()??{frame:worldFrame(doc,parts.body,listedFaceFrame(doc,parts,face)),region:undefined};
    const extent=region&&drawnContour(region.outer);
    const middle=(axis:0|1)=>extent?.length?(Math.min(...extent.map(p=>p[axis]))+Math.max(...extent.map(p=>p[axis])))/2:0;
    const x=middle(0),y=middle(1),on=(value:number)=>facePoint(frame,x,y,value);
    return [{at:on(0),direction:frame.n,on}];
   },
   preview(value){
    const original=current();if(!original)return undefined;
    const {frame,region}=original;
    try{
     const distance=featureValue(offset,doc,'mm');
     const outer=region.outer.kind==='circle'?{...region.outer,radius:region.outer.radius+distance}
      :{...region.outer,points:offsetClosedPolygon2D(drawnContour(region.outer),distance),bulges:[]};
     const profile=regionProfile('offset-pull-preview',{outer,holes:region.holes});
     return facePrismPreview(doc,frame,profile,Math.min(0,value),Math.max(0,value));
    }catch{return undefined;}
   },
   ...run(size=>({operation:'offset-pull',size,distance2:offset,faces:[{face:parts.faces[face].name}]})),
  };
 }

 function pushPull():ToolModel{
  const dome=operation==='dome-faces',kind=dome?'dome-faces' as const:'offset-faces' as const;
  const selected=new Set<number>();let gone=0;
  for(const face of node?.faces??[]){const index=selectedFaceIndex(parts,face);if(index<0)gone++;else selected.add(index);}
  if(!node)for(const face of choice?.faces??[])selected.add(face);
  const worldPoint=(point:Vec3)=>inWorld(doc,parts.body,point),worldWay=(way:Vec3)=>{const a=worldPoint([0,0,0]),b=worldPoint(way),d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],n=Math.hypot(...d)||1;return d.map(v=>v/n) as Vec3;};
  return {...common,accepts:'faces',
   chosen:()=>({edges:[],faces:[...selected]}),
   state:()=>JSON.stringify([...selected].sort((a,b)=>a-b)),
   summary:()=>dome?selected.size===1?faceLabel(doc,parts,[...selected][0]):t`${selected.size} faces`:selected.size===1?t`Push-pull: ${faceLabel(doc,parts,[...selected][0])}`:t`Push-pull: ${selected.size} faces`,
   missing:()=>selected.size?undefined:dome?t('Tap the flat faces for a dome.'):gone?t('The faces of this feature no longer exist. Tap the faces to push or pull.'):t('Tap the faces to push or pull along their normals.'),
   tap({face}){
    if(face===undefined||face<0)return t('This face cannot be pushed or pulled.');
    if(dome&&parts.faces[face]?.surface!=='plane')return t('Only a flat face can be raised to a dome.');
    gone=0;if(!selected.delete(face)){if(selected.size>=64)return t('At most 64 faces can be pushed or pulled at once.');selected.add(face);}
    return undefined;
   },
   picks:()=>parts.faces.flatMap((face,index)=>dome&&face.surface!=='plane'?[]:[{index,label:faceLabel(doc,parts,index)}]),
   buttons:[{label:t('Clear'),run(){selected.clear();gone=0;}}],
   single:(index,target,host,size,signal)=>run(s=>({operation:kind,size:s,faces:[faceChoiceOf(parts,index)]})).run(target,host,size,signal),
   drop(indexes){for(const face of indexes)selected.delete(face);gone=0;},
   spots:()=>[...selected].map(face=>{
    const {point,normal,name}=parts.faces[face],direction=worldWay(normal);if(!dome)return {at:worldPoint(point),direction};
    // On the summit: over the middle of the face, as high as the value says.
    const around=parts.edges.filter(edge=>edge.reference?.faces.includes(name)).flatMap(edge=>edge.points).map(p=>fromWorld(doc,parts.body,p));if(!around.length)return {at:worldPoint(point),direction};
    const middle=[0,1,2].map(i=>(Math.min(...around.map(p=>p[i]))+Math.max(...around.map(p=>p[i])))/2),off=normal.reduce((sum,v,i)=>sum+v*(point[i]-middle[i]),0),at=(value:number)=>worldPoint(middle.map((v,i)=>v+normal[i]*(off+value)) as Vec3);
    return {at:at(0),direction,on:at};
   }),
   preview:()=>undefined,
   ...run(size=>({operation:kind,size,faces:[...selected].map(face=>faceChoiceOf(parts,face))})),
  };
 }
}
/** A feature's settings as they are: what a tool does not set itself stays. */
const kept=(node:ExactFeatureNode)=>Object.fromEntries(EXACT_FEATURE_SETTING_KEYS.filter(key=>node[key]!==undefined).map(key=>[key,node[key]]));
