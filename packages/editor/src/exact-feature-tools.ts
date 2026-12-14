// SPDX-License-Identifier: BSD-3-Clause
// Round edges (fillet), Bevel edges (chamfer) and Hollow (shell) as modelling tools on the tool
// session. Each describes what can be chosen, where its arrow sits and its quick preview, and runs the
// command the terminal, MCP and scripts use. Opened on an existing feature it starts from that
// feature's settings and keeps every setting it does not show.
import {EXACT_FEATURE_SETTING_KEYS,describeFaceName,editExactFeatureWithKernel,featureValue,formatEdgeReference,isEdgeReferences,removeExactFeatureWithKernel,runExactFeatureCommand,t} from '@brickwright/cad-core';
import type {CadDocument,ExactEdgeReference,ExactFaceChoice,ExactFaceSelector,ExactFeatureOperation,ExactFeatureSettings,FeatureScalar,SolidNode} from '@brickwright/cad-core';
import {edgesOfFace,outermostFace} from './body-parts.js';
import type {BodyParts} from './body-parts.js';
import {describeChoice} from './part-selection.js';
import type {PartChoice} from './part-selection.js';
import {readToolValue} from './tool-session.js';
import type {ToolModel} from './tool-session.js';
import {createEdgeFrames,createHollowPreview,edgeSpot,edgeTreatmentPreview,firstSize,mergePreviews,rimSpots} from './tool-preview.js';
import type {ToolPreview} from './tool-preview.js';

/** The exact features that have a tool so far. */
export type ToolOperation=Extract<ExactFeatureOperation,'fillet'|'chamfer'|'shell'>;
export const isToolOperation=(operation:ExactFeatureOperation):operation is ToolOperation=>operation==='fillet'||operation==='chamfer'||operation==='shell';
export type ExactFeatureNode=Extract<SolidNode,{kind:'exact-feature'}>;
const words=():Record<string,{title:string;hint:string;icon:string;value:string}>=>({
 fillet:{title:t('Round edges'),hint:t('Round the edges (fillet)'),icon:'Round edges',value:t('Radius')},
 chamfer:{title:t('Bevel edges'),hint:t('Bevel the edges (chamfer)'),icon:'Bevel edges',value:t('Width')},
 shell:{title:t('Hollow'),hint:t('Hollow the body, open at this face (shell)'),icon:'Hollow body',value:t('Wall')},
});
const curves:Record<string,()=>string>={line:()=>t('straight'),circle:()=>t('round')};
export const edgeLabel=(edge:BodyParts['edges'][number])=>t`Edge ${edge.number}: ${curves[edge.curve]?.()??t('curved')}, ${Number(edge.length.toPrecision(4))} mm`;
const sides:readonly [string,readonly number[]][]=[['Top',[0,0,1]],['Bottom',[0,0,-1]],['Front',[0,-1,0]],['Back',[0,1,0]],['Right',[1,0,0]],['Left',[-1,0,0]]];
export function faceLabel(doc:CadDocument,parts:BodyParts,index:number):string{
 const face=parts.faces[index],side=face.surface==='plane'&&outermostFace(parts,index)?sides.find(([,n])=>n.every((v,i)=>Math.abs(v-face.normal[i])<1e-6)):undefined;
 return side?t(side[0]):describeFaceName(doc,face.name);
}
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
export function sizeFailure(error:unknown,value:number,operation:ExactFeatureOperation):{message:string;smaller:boolean;limit?:number}{
 const text=error instanceof Error?error.message:String(error),code=(error as {diagnostic?:{code?:string}})?.diagnostic?.code??(error as {code?:string})?.code;
 if(code!=='kernel-failure')return {message:text,smaller:false};
 const limit=Number(/largest possible setback here: ([\d.]+)/.exec(text)?.[1]);
 return {message:operation==='shell'?t`Walls of ${value} mm do not fit into this body.`:operation==='fillet'?t`A radius of ${value} mm does not fit at these edges.`:t`A width of ${value} mm does not fit at these edges.`,smaller:true,...(limit>0?{limit}:{})};
}

export interface ExactFeatureToolOptions {
 readonly doc:CadDocument;
 readonly parts:BodyParts;
 readonly operation:ToolOperation;
 /** What was chosen before the tool was started. */
 readonly choice?:Pick<PartChoice,'edges'|'faces'>;
 /** An existing feature to change; `references` are its edges as they are named now. */
 readonly edit?:{readonly node:ExactFeatureNode;readonly references?:readonly ExactEdgeReference[]};
}
export function exactFeatureTool({doc,parts,operation,choice,edit}:ExactFeatureToolOptions):ToolModel{
 const word=words()[operation],node=edit?.node,frames=createEdgeFrames(parts);
 const common={title:word.title,hint:word.hint,icon:word.icon,parts,
  value:{label:word.value,unit:'mm' as const,min:.01,max:10_000,initial:node?.size??firstSize(parts,operation==='shell'?.08:.1)},
  failure:(error:unknown,value:number)=>sizeFailure(error,value,operation)};
 const run=(settings:(size:FeatureScalar)=>ExactFeatureSettings):Pick<ToolModel,'run'|'remove'>=>({
  run:(target,host,size,signal)=>node?editExactFeatureWithKernel(target,host,node.id,{...kept(node),...settings(size)},{signal})
   :runExactFeatureCommand(target,host,{operation,settings:settings(size),bodies:[parts.body],invocation:''},{signal}),
  ...(node?{remove:(target,host,signal)=>removeExactFeatureWithKernel(target,host,node.id,{signal})}:{}),
 });
 return operation==='shell'?hollow():treatment(operation);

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
  }else if(given){const face=selectedFaceIndex(parts,given);if(face>=0)chosen=byFace(face,given);else gone=1;}
  else if(choice?.edges.length)chosen={edges:[...choice.edges]};
  else if(choice?.faces.length){
   const selector=choice.faces.length===1?outermostFace(parts,choice.faces[0]):undefined;
   chosen=selector?byFace(choice.faces[0],selector):{edges:[...new Set(choice.faces.flatMap(face=>edgesOfFace(parts,face)))]};
  }
  // A bevel's second leg: the other width, or the angle it makes with the faces the first is measured on.
  let leg:'same'|'width'|'angle'=node?.distance2!==undefined?'width':node?.angle!==undefined?'angle':'same',second:FeatureScalar=node?.distance2??node?.angle??1,swapped=false;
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
  }
  const legs=(value:number,edge:number)=>{
   if(leg==='same')return undefined;
   const on=new Set(measuredFaces().map(face=>parts.faces[face].name)),first=on.has(parts.edges[edge].reference!.faces[0]),by=other();
   return (between:number):[number,number]=>{const turn=by*Math.PI/180,far=leg==='width'?by:value*Math.sin(turn)/Math.max(1e-6,Math.sin(Math.PI-between-turn));return first?[value,far]:[far,value];};
  };
  // The edge tapped last carries the arrow.
  let last=chosen.edges[chosen.edges.length-1];
  const previews=new Map<string,ToolPreview|undefined>();
  return {...common,accepts:'edges',
   chosen:()=>({edges:chosen.edges,faces:[]}),
   state:()=>JSON.stringify([chosen.rule??chosen.edges,leg,leg==='same'?0:[second,measuredFaces()]]),
   ...(settings?{more:settings}:{}),connect(next){changed=next;},
   summary:()=>chosen.rule==='all'?t('All edges'):chosen.label??describeChoice({parts,edges:chosen.edges,faces:[]}),
   missing:()=>chosen.edges.length?undefined:gone?t('The edges of this feature no longer exist. Tap the edges again.'):kind==='fillet'?t('Tap the edges to round.'):t('Tap the edges to bevel.'),
   tap({edge}){
    if(edge===undefined||!parts.edges[edge]?.reference)return t('This edge cannot be chosen: it belongs to a rounding.');
    const edges=chosen.edges.filter(i=>parts.edges[i].reference),at=edges.indexOf(edge);
    if(at<0){edges.push(edge);last=edge;}else edges.splice(at,1);
    chosen={edges};gone=0;return undefined;
   },
   picks:()=>usable.map(index=>({index,label:edgeLabel(parts.edges[index])})),
   buttons:[{label:t('All edges'),hint:t('Every edge, also after later changes of the body'),run(){chosen=all();gone=0;}},{label:t('Clear'),run(){chosen={edges:[]};gone=0;}}],
   spots:()=>[...(last!==undefined&&chosen.edges.includes(last)?[last]:[]),...chosen.edges.filter(i=>i!==last)].flatMap(i=>{const edge=frames(i);return edge?[edgeSpot(edge)]:[];}),
   preview(value){
    const key=`${value}|${this.state()}`;
    if(!previews.has(key)){previews.clear();previews.set(key,mergePreviews(chosen.edges.flatMap(i=>{const edge=frames(i),strip=edge&&edgeTreatmentPreview(edge,kind==='fillet'?'round':'bevel',value,parts.edges[i].reference?legs(value,i):undefined);return strip?[strip]:[];})));}
    return previews.get(key);
   },
   ...run(size=>({operation:kind,size,edges:chosen.rule??{references:[...chosen.edges].sort((a,b)=>a-b).map(i=>parts.edges[i].reference!)},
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
  return {...common,accepts:'faces',hidesFailedPreview:true,more:settings,connect(next){changed=next;},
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
   spots:()=>{const spots=closed?parts.edges.flatMap((_,i)=>{const frame=frames(i);return frame?[{at:frame.middle.point,direction:frame.middle.a}]:[];}):rimSpots(parts,open,frames);return outward?spots.map(({at,direction})=>({at,direction:direction.map(v=>-v) as [number,number,number]})):spots;},
   preview(value){const faces=opened(),key=[...faces].join();if(!walls.has(key)){walls.clear();walls.set(key,createHollowPreview(parts,faces));}return walls.get(key)?.(outward?-value:value);},
   ...run(size=>({operation:'shell',size,openFaces:[...opened()].map(face=>faceChoiceOf(parts,face)),direction:outward?'outward':undefined,corners})),
  };
 }
}
/** A feature's settings as they are: what a tool does not set itself stays. */
const kept=(node:ExactFeatureNode)=>Object.fromEntries(EXACT_FEATURE_SETTING_KEYS.filter(key=>node[key]!==undefined).map(key=>[key,node[key]]));
