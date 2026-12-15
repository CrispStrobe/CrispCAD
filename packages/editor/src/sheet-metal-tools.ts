// SPDX-License-Identifier: BSD-3-Clause
// Flange and Bend as modelling tools on the tool session. The flat parts of the sheet, their frames and
// the sheet's own radius and K-factor come from the exact kernel (`readSheet`); the tools run the same
// commands as the terminal, MCP and the CLI.
import {editExactFeatureWithKernel,EXACT_FEATURE_SETTING_KEYS,featureValue,formatBendReport,formatEdgeReference,isEdgeReferences,isSheet,localToWorldPoint,removeExactFeatureWithKernel,runExactFeatureCommand,sheetFeatures,t} from '@brickwright/cad-core';
import type {BendReport,CadDocument,CadSession,ExactCommandHost,ExactFeatureSettings,FeatureScalar,ManufacturingMark,SheetKFactor,SheetRegionReport,Vec3} from '@brickwright/cad-core';
import {overlapText} from './flat-pattern-panel.js';
import {enclosingNodes,isolated} from './body-parts.js';
import type {BodyParts} from './body-parts.js';
import {edgeLabel,faceLabel} from './part-labels.js';
import type {ExactFeatureNode} from './exact-feature-tools.js';
import {describeChoice} from './part-selection.js';
import type {PartChoice} from './part-selection.js';
import {createEdgeFrames,mergePreviews} from './tool-preview.js';
import type {ToolPreview} from './tool-preview.js';
import {readToolValue} from './tool-session.js';
import type {ToolModel} from './tool-session.js';

/** A bent or flat sheet in world millimetres. */
export interface SheetInfo {readonly thickness:number;readonly radius:number;readonly kFactor:number|'din6935';readonly regions:readonly SheetRegionReport[]}
/** Whether Flange and Bend fit a body: it is sheet metal. */
export const isSheetBody=(doc:CadDocument,id:string)=>isSheet(doc,id);
export async function readSheet(host:ExactCommandHost,doc:CadDocument,id:string):Promise<SheetInfo>{
 const parents=enclosingNodes(doc,id),alone=doc.roots.includes(id)?doc:isolated(doc,id);
 const result=await host.run({operation:'flat-pattern',document:alone,bodies:[id],flat:{partsOnly:true}});
 const body=result.operation==='flat-pattern'?result.bodies[0]:undefined;
 if(!body?.regions||!body.defaults)throw new Error(t('This body is not sheet metal. Make a sheet of a flat plate first (sheetmetal plate).'));
 const place=(p:readonly number[])=>parents.reduce((q,node)=>localToWorldPoint(q,node.transform),[p[0],p[1],p[2]] as Vec3);
 const turn=(origin:readonly number[],d:readonly number[])=>unit(sub(place([0,1,2].map(i=>origin[i]+d[i])),place(origin)));
 return {thickness:body.thickness,...body.defaults,regions:body.regions.map(r=>({...r,origin:place(r.origin),u:turn(r.origin,r.u),v:turn(r.origin,r.v),n:turn(r.origin,r.n)}))};
}

const add=(a:readonly number[],b:readonly number[],s=1):Vec3=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]],sub=(a:readonly number[],b:readonly number[]):Vec3=>add(a,b,-1);
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],unit=(a:readonly number[]):Vec3=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];};
const RAD=Math.PI/180;

function labelled(label:string,control:HTMLElement):HTMLLabelElement{const wrap=document.createElement('label'),name=document.createElement('span');wrap.className='tool-setting';name.textContent=label;wrap.append(name,control);return wrap;}
export function textField(label:string,value:string,change:(text:string)=>void,placeholder=''):{wrap:HTMLLabelElement;input:HTMLInputElement}{
 const input=document.createElement('input');input.type='text';input.autocomplete='off';input.spellcheck=false;input.value=value;input.placeholder=placeholder;
 input.onchange=()=>{try{change(input.value);input.removeAttribute('aria-invalid');input.title='';}catch(error){input.setAttribute('aria-invalid','true');input.title=error instanceof Error?error.message:String(error);}};
 return {wrap:labelled(label,input),input};
}
export function choiceField(label:string,entries:readonly (readonly [string,string])[],value:string,change:(value:string)=>void):{wrap:HTMLLabelElement;select:HTMLSelectElement}{
 const select=document.createElement('select');for(const [key,text] of entries){const option=document.createElement('option');option.value=key;option.textContent=text;select.append(option);}
 select.value=value;select.onchange=()=>change(select.value);return {wrap:labelled(label,select),select};
}
/** A K-factor as typed: a number, a formula, or DIN 6935. */
export function readKFactor(text:string,doc:CadDocument):SheetKFactor{
 if(/^din\s*6935$/i.test(text.trim()))return 'din6935';
 return readToolValue(text,doc,'mm',0,1);
}
/** Radius and K-factor of one bend: empty fields take the sheet's. Shows what the last result was built with. */
function bendSettings(doc:CadDocument,sheet:SheetInfo,node:ExactFeatureNode|undefined,changed:()=>void){
 let radius=node?.radius,kFactor=node?.kFactor;
 const element=document.createElement('div'),used=document.createElement('p');used.className='hint';
 const own=t('from the sheet'),r=textField(t('Inside radius (mm)'),radius===undefined?'':String(radius),text=>{radius=text.trim()?readToolValue(text,doc,'mm',.11,1000):undefined;changed();},`${sheet.radius} · ${own}`);
 const k=textField(t('K-factor (0 to 1, or DIN 6935)'),kFactor===undefined?'':kFactor==='din6935'?t('DIN 6935'):String(kFactor),text=>{kFactor=text.trim()?readKFactor(text,doc):undefined;changed();},`${sheet.kFactor==='din6935'?t('DIN 6935'):sheet.kFactor} · ${own}`);
 element.append(r.wrap,k.wrap,used);
 return {element,settings:()=>({radius,kFactor}),radius:()=>{try{return radius===undefined?sheet.radius:featureValue(radius,doc);}catch{return sheet.radius;}},
  show(bends?:readonly BendReport[]){
   const bend=bends?.[0];if(!bend)return;
   // One plain sentence; the values in the hint.
   const k=bend.kSource==='din6935'?t('DIN 6935'):String(Number(bend.kFactor.toFixed(4)));
   used.textContent=bend.bendPosition==='inward'?t`The sheet is cut ${Number((bend.cutBack??0).toFixed(3))} mm shorter, so the outside stays where its edge was.`:bend.bendPosition==='edge'?t('The bend starts at the edge, so the part grows by the bend and the flange.'):t`Inside radius ${bend.radius} mm, K-factor ${k}.`;
   used.title=formatBendReport(bend).trim();
  }};
}
/** Our own messages without the name of the feature in front, and whether a smaller value can help. */
export function sheetFailure(error:unknown):{message:string;smaller:boolean}{
 const text=(error instanceof Error?error.message:String(error)).replace(/^[^:]*\(exact-feature\): /,'');
 return {message:text,smaller:[t('This flange would run into another part of the sheet. Make it shorter or bend it less.'),t('Folded like this the sheet would run into itself. Bend it less, or move the line.')].includes(text)||intoBend(text)};
}
/** A cut-out that reaches into a bend: a smaller one may fit. The sentence names the bend, so it is matched by its start. */
const intoBend=(text:string)=>{const marker='\u0001',sentence=t`This cut-out reaches into the bend of ${marker}. Move it, or cut it into the flat sheet before that bend (a cut-out may run across the line of a later bend).`;return text.startsWith(sentence.slice(0,sentence.indexOf(marker)));};
/** The sheet's body in a model: the body itself, or the root built on it. */
function rootOf(doc:CadDocument,body:string):string|undefined{
 return doc.roots.find(root=>{for(let at:string|undefined=root,steps=0;at&&steps<10_000;steps++){if(at===body)return true;const node=doc.nodes[at] as {source?:string;inputs?:readonly string[]}|undefined;at=node?.source??node?.inputs?.[0];}return false;});
}
/** After a step: what lies on each other in the flat, in words and as triangles to mark red on the bent part. */
export async function overlapWarning(target:CadSession,host:ExactCommandHost,body:string,signal:AbortSignal):Promise<{text:string;mark:ManufacturingMark}|undefined>{
 const doc=target.state.document,root=rootOf(doc,body);if(!root)return undefined;
 try{
  const result=await host.run({operation:'flat-pattern',document:doc,bodies:[root],flat:{}},signal),overlaps=result.operation==='flat-pattern'?result.bodies[0]?.overlaps??[]:[];
  return overlaps.length?{text:overlaps.map(({names})=>overlapText(names)).join(' '),mark:{lines:[],triangles:overlaps.flatMap(o=>o.marks??[]),points:[]}}:undefined;
 }catch(error){if(signal.aborted)throw error;return undefined;}
}
const kept=(node:ExactFeatureNode):Partial<ExactFeatureSettings>=>Object.fromEntries(EXACT_FEATURE_SETTING_KEYS.filter(key=>node[key]!==undefined).map(key=>[key,node[key]]));
interface Options {readonly doc:CadDocument;readonly parts:BodyParts;readonly sheet:SheetInfo;readonly choice?:Pick<PartChoice,'edges'|'faces'>;readonly at?:readonly number[];readonly edit?:ExactFeatureNode}
function running({doc,parts,edit}:Options,show:(bends?:readonly BendReport[])=>void){
 void doc;let warning:Awaited<ReturnType<typeof overlapWarning>>;
 return (settings:(size:FeatureScalar)=>ExactFeatureSettings):Pick<ToolModel,'run'|'remove'|'failure'|'warning'>=>({
  async run(target,host,size,signal){
   warning=undefined;
   const given=settings(size),before=edit&&kept(edit);
   // A cut-out that changed its shape leaves the settings of the old one behind.
   if(before&&given.operation==='cutout')for(const key of ['height','loops','angle','on'] as const)if(given[key]===undefined)delete before[key];
   const done=edit?await editExactFeatureWithKernel(target,host,edit.id,{...before,...given},{signal}):await runExactFeatureCommand(target,host,{operation:settings(size).operation,settings:settings(size),bodies:[parts.body],invocation:''},{signal});
   show(done.bends);
   // The kernel builds parts that lie on each other in the flat; they are red on the bent part.
   warning=await overlapWarning(target,host,parts.body,signal);
  },
  warning:()=>warning,
  ...(edit?{remove:(target,host,signal)=>removeExactFeatureWithKernel(target,host,edit.id,{signal})}:{}),
  failure:sheetFailure,
 });
}

/** The edges a flange can stand on: straight, between a flat side of the sheet and its rim. */
export function flangeEdges(parts:BodyParts,sheet:Pick<SheetInfo,'regions'>):number[]{
 const sides=new Set(sheet.regions.flatMap(r=>[r.a,r.b])),flat=new Set(parts.faces.filter(f=>f.surface==='plane').map(f=>f.name));
 return parts.edges.flatMap((edge,i)=>{const faces=edge.reference?.faces;return edge.curve==='line'&&faces&&faces.filter(f=>sides.has(f)).length===1&&faces.every(f=>flat.has(f))?[i]:[];});
}
/** An edge of the sheet as people see it: the side of the part its rim faces, upper or lower, and its length. */
export function sheetEdgeLabel(parts:BodyParts,sheet:Pick<SheetInfo,'regions'>,index:number):string{
 const sides=new Set(sheet.regions.flatMap(r=>[r.a,r.b])),faces:readonly string[]=parts.edges[index].reference?.faces??[],region=sheet.regions.find(r=>faces.some(f=>f===r.a||f===r.b));
 const rim=parts.faces.find(f=>f.name===faces.find(name=>!sides.has(name))),word=rim&&worldSides.find(([,n])=>n.every((v,i)=>Math.abs(v-rim.normal[i])<1e-6))?.[0],size=Number(parts.edges[index].length.toPrecision(4));
 return word&&region?faces.includes(region.a)?t`${t(word)}, upper edge, ${size} mm`:t`${t(word)}, lower edge, ${size} mm`:edgeLabel(parts.edges[index]);
}
/** What a flange tool has been told, kept when it changes between pulling the length and the angle. */
export interface FlangeState {chosen:number[];side:'up'|'down';length?:FeatureScalar;angle:FeatureScalar;position:'inward'|'edge';radius?:FeatureScalar;kFactor?:SheetKFactor;
 /** Version 66: the edge left free at its start and end, and the reliefs beside the bend. */
 inset?:[FeatureScalar,FeatureScalar];relief?:ExactFeatureSettings['relief'];
 /** Version 70: the relief where its bend meets one already there. */
 cornerRelief?:ExactFeatureSettings['cornerRelief']}
const worldSides:readonly [string,readonly number[]][]=[['Top',[0,0,1]],['Bottom',[0,0,-1]],['Front',[0,-1,0]],['Back',[0,1,0]],['Right',[1,0,0]],['Left',[-1,0,0]]];
/** A number with − and + as the tool's main value has, for the value the arrow does not pull. */
function numberRow(label:string,unit:string,value:FeatureScalar,step:number,read:(text:string)=>FeatureScalar,change:(value:FeatureScalar)=>void,shown:()=>number){
 const row=document.createElement('div'),name=document.createElement('label'),input=document.createElement('input'),less=document.createElement('button'),more=document.createElement('button'),unitText=document.createElement('span');
 row.className='tool-panel-value';input.type='text';input.autocomplete='off';input.spellcheck=false;input.value=String(value);input.id=`tool-value-${label}`;name.htmlFor=input.id;name.textContent=label;
 unitText.className='tool-panel-unit';unitText.textContent=unit;less.type=more.type='button';less.textContent='−';more.textContent='+';less.setAttribute('aria-label',t`Less ${label}`);more.setAttribute('aria-label',t`More ${label}`);
 const set=(next:FeatureScalar)=>{try{const checked=read(String(next));input.value=String(checked);input.removeAttribute('aria-invalid');change(checked);}catch(error){input.setAttribute('aria-invalid','true');input.title=error instanceof Error?error.message:String(error);}};
 input.onchange=()=>set(input.value);less.onclick=()=>set(Number((shown()-step).toFixed(4)));more.onclick=()=>set(Number((shown()+step).toFixed(4)));
 row.append(name,less,input,unitText,more);return row;
}
/** A flange on whole edges. The arrow pulls its length or, with `pull: 'angle'`, turns it about the bend; turned past 0 it
 * goes to the other side of the sheet. `restart` opens the tool again with the other one. */
export function flangeTool(options:Options&{readonly state?:FlangeState;readonly pull?:'length'|'angle';restart?(model:ToolModel):void}):ToolModel{
 const {doc,parts,sheet,choice,edit,pull='length'}=options,frames=createEdgeFrames(parts),sides=new Set(sheet.regions.flatMap(r=>[r.a,r.b])),usable=flangeEdges(parts,sheet),can=new Set(usable);
 const regionOf=(edge:number)=>sheet.regions.find(r=>parts.edges[edge].reference!.faces.some(f=>f===r.a||f===r.b))!;
 const rimOf=(edge:number)=>parts.edges[edge].reference!.faces.find(f=>!sides.has(f))!,sideOf=(edge:number):'up'|'down'=>parts.edges[edge].reference!.faces.includes(regionOf(edge).a)?'up':'down';
 /** The same edge of the rim on the other side of the sheet. */
 const partner=(edge:number)=>{const region=regionOf(edge),rim=rimOf(edge),other=sideOf(edge)==='up'?region.b:region.a;return usable.find(i=>{const faces=parts.edges[i].reference!.faces;return faces.includes(rim)&&faces.includes(other);})??edge;};
 const onSide=(edge:number,side:'up'|'down')=>sideOf(edge)===side?edge:partner(edge);
 let gone=0,changed=()=>{};
 const state:FlangeState=options.state??{chosen:[],side:'up',angle:edit?.angle??90,position:edit?.bendPosition??'inward',...(edit?.size!==undefined?{length:edit.size}:{}),...(edit?.radius!==undefined?{radius:edit.radius}:{}),...(edit?.kFactor!==undefined?{kFactor:edit.kFactor}:{}),...(edit?.inset?{inset:edit.inset}:{}),...(edit?.relief?{relief:edit.relief}:{}),...(edit?.cornerRelief?{cornerRelief:edit.cornerRelief}:{})};
 if(!options.state){
  if(edit&&isEdgeReferences(edit.edges)){
   const index=new Map(usable.map(i=>[formatEdgeReference(parts.edges[i].reference!),i]));
   for(const reference of edit.edges.references){const i=index.get(formatEdgeReference(reference));if(i===undefined)gone++;else state.chosen.push(i);}
   if(state.chosen.length)state.side=sideOf(state.chosen[0]);
  }else state.chosen=[...new Set((choice?.edges??[]).filter(i=>can.has(i)).map(i=>onSide(i,'up')))];
 }
 const degrees=(value:FeatureScalar=state.angle)=>{try{return featureValue(value,doc,'deg');}catch{return 90;}};
 const bend=bendSettings(doc,sheet,{...(edit??{}),radius:state.radius,kFactor:state.kFactor} as ExactFeatureNode,()=>changed()),fields=document.createElement('div');fields.className='tool-fields';
 const settingsNow=()=>{const own=bend.settings();state.radius=own.radius;state.kFactor=own.kFactor;return own;};
 const shape=(angle=degrees())=>{const turn=Math.abs(angle)*RAD,r=bend.radius(),setback=(r+sheet.thickness)*Math.tan(turn/2);return {turn,r,setback,back:state.position==='inward'?setback:0};};
 const initialLength=state.length??Math.max(Math.ceil(shape().setback*1.5),Math.round(sheet.thickness*10));
 const length=()=>{try{return featureValue(state.length??initialLength,doc);}catch{return 10;}};
 // The arrow pulls one value; the other is a number with − and +.
 const toggle=document.createElement('div'),pulling=(kind:'length'|'angle',label:string)=>{const button=document.createElement('button');button.type='button';button.textContent=label;button.setAttribute('aria-pressed',String(pull===kind));
  button.onclick=()=>{if(pull===kind||!options.restart)return;settingsNow();options.restart(flangeTool({...options,state:{...state},pull:kind}));};return button;};
 toggle.className='tool-segments';toggle.setAttribute('role','group');toggle.setAttribute('aria-label',t('The arrow changes'));toggle.append(pulling('length',t('Length')),pulling('angle',t('Angle')));
 const sideField=choiceField(t('Bends'),[['up',t('Up')],['down',t('Down')]],state.side,value=>{state.side=value as 'up'|'down';state.chosen=state.chosen.map(i=>onSide(i,state.side));changed();});
 if(options.restart)fields.append(toggle);
 fields.append(pull==='length'?numberRow(t('Angle'),'°',state.angle,15,text=>readToolValue(text,doc,'°',1,179),value=>{state.angle=value;changed();},()=>degrees())
  :numberRow(t('Length'),'mm',state.length??initialLength,5,text=>readToolValue(text,doc,'mm',.1,10_000),value=>{state.length=value;changed();},length),
  sideField.wrap,choiceField(t('Where it bends'),[['inward',t('Outside size stays')],['edge',t('At the edge: the part grows')]],state.position,value=>{state.position=value as typeof state.position;changed();}).wrap);
 /** The edge in the world: its ends, away from the sheet, and the side it is bent to. */
 const frame=(edge:number)=>{
  const found=frames(edge),given=parts.edges[edge];if(!found||!given?.reference)return undefined;
  const {a,b,point}=found.middle,first=sides.has(given.reference.faces[0]),out=(first?a:b).map(v=>-v) as Vec3,up=(first?b:a).map(v=>-v) as Vec3;
  // The inset counts the way the coordinates of the sheet grow: from the end with the smaller ones.
  let from=given.points[0] as Vec3,to=given.points[given.points.length-1] as Vec3;const region=regionOf(edge),way=sub(to,from);
  if(Math.abs(dot(way,region.u))>1e-9?dot(way,region.u)<0:dot(way,region.v)<0)[from,to]=[to,from];
  const along=unit(sub(to,from));if(state.inset){from=add(from,along,insetOf(0));to=add(to,along,-insetOf(1));}
  return {from,to,middle:point,out,up};
 };
 /** The angle the arrow gives: below 0 the flange goes to the other side of the sheet. */
 const valueOf=(value:FeatureScalar):{angle:number;side:'up'|'down';size:FeatureScalar}=>pull==='angle'?{angle:Math.abs(degrees(value)),side:(degrees(value)<0?state.side==='up'?'down':'up':state.side) as 'up'|'down',size:state.length??initialLength}:{angle:degrees(),side:state.side,size:value};
 const edgesOn=(side:'up'|'down')=>[...new Set(state.chosen.map(i=>onSide(i,side)))].sort((a,b)=>a-b);
 const label=(index:number)=>{
  const rim=parts.faces.find(f=>f.name===rimOf(index)),word=rim&&worldSides.find(([,n])=>n.every((v,i)=>Math.abs(v-rim.normal[i])<1e-6))?.[0],length=Number(parts.edges[index].length.toPrecision(4));
  return word?sideOf(index)==='up'?t`${t(word)}, upper edge, ${length} mm`:t`${t(word)}, lower edge, ${length} mm`:edgeLabel(parts.edges[index]);
 };
 // Under More: the edge left free at its ends (a flange over part of it) and the reliefs beside the bend.
 const insetOf=(i:0|1)=>{try{return featureValue(state.inset?.[i]??0,doc);}catch{return 0;}};
 const partEnds=document.createElement('div');partEnds.className='tool-fields';
 for(const i of [0,1] as const)partEnds.append(textField(i?t('Free at the end (mm)'):t('Free at the start (mm)'),String(state.inset?.[i]??0),text=>{const value=readToolValue(text,doc,'mm',0,1e5),next:[FeatureScalar,FeatureScalar]=[state.inset?.[0]??0,state.inset?.[1]??0];next[i]=value;state.inset=next.every(v=>v===0)?undefined:next;changed();}).wrap);
 partEnds.append(choiceField(t('Relief beside the bend'),[['rectangular',t('Rectangular')],['round',t('Round')],['tear',t('Tear')]],state.relief?.kind??'rectangular',value=>{state.relief={...state.relief,kind:value as 'rectangular'|'round'|'tear'};changed();}).wrap);
 const cornerSize=textField(t('Corner relief size (mm)'),String(state.cornerRelief?.size??''),text=>{const value=Number(text.trim().replace(',','.'));if(text.trim()&&!(value>=.05&&value<=1000))throw new Error(t('A corner relief is rectangular or tear, with a size from 0.05 to 1000 mm, measured from where the two bend lines meet.'));if(state.cornerRelief)state.cornerRelief={kind:state.cornerRelief.kind,...(text.trim()?{size:value}:{})};changed();},`${sheet.thickness} · ${t('from the sheet')}`);
 partEnds.append(choiceField(t('Corner relief'),[['none',t('None')],['rectangular',t('Rectangular')],['tear',t('Tear')]],state.cornerRelief?.kind??'none',value=>{state.cornerRelief=value==='none'?undefined:{kind:value as 'rectangular'|'tear',...(state.cornerRelief?.size!==undefined?{size:state.cornerRelief.size}:{})};changed();}).wrap,cornerSize.wrap);
 bend.element.append(partEnds);
 const settings=(value:FeatureScalar,only?:number):ExactFeatureSettings=>{const {angle,side,size}=valueOf(value);return {operation:'flange',size,angle:pull==='angle'?Number(angle.toFixed(4)):state.angle,bendPosition:state.position,edges:{references:(only===undefined?edgesOn(side):[onSide(only,side)]).map(i=>parts.edges[i].reference!)},...settingsNow(),...(state.inset?{inset:state.inset,...(state.relief?{relief:state.relief}:{})}:{}),...(state.cornerRelief?{cornerRelief:state.cornerRelief}:{})};};
 return {title:t('Flange'),hint:t('Bend a flange up from an edge of the sheet'),icon:'Flange',parts,accepts:'edges',
  value:pull==='angle'?{label:t('Angle'),unit:'°',min:-179,max:179,initial:state.angle}:{label:t('Length'),unit:'mm',min:.1,max:10_000,initial:state.length??initialLength},
  fields,more:bend.element,connect(next){changed=()=>{settingsNow();next();};},
  chosen:()=>({edges:edgesOn(state.side),faces:[]}),state:()=>JSON.stringify([edgesOn(state.side),pull==='angle'?state.length:state.angle,state.side,state.position,settingsNow(),state.inset,state.relief,state.cornerRelief]),
  summary:()=>`${describeChoice({parts,edges:edgesOn(state.side),faces:[]})} · ${state.position==='inward'?t('outside size stays'):t('the part grows')}`,
  missing:()=>state.chosen.length?undefined:gone?t('The edges of this feature no longer exist. Tap the edges again.'):t('Tap the edges of the sheet that get a flange.'),
  tap({edge}){
   if(edge===undefined||!can.has(edge))return t('A flange stands on a straight edge between a flat side of the sheet and its rim. Choose such an edge.');
   const same=onSide(edge,state.side);state.chosen=state.chosen.some(i=>onSide(i,state.side)===same)?state.chosen.filter(i=>onSide(i,state.side)!==same):[...state.chosen,same];gone=0;return undefined;
  },
  picks:()=>usable.filter(i=>sideOf(i)===state.side).map(index=>({index,label:label(index)})),
  spots:()=>edgesOn(state.side).reverse().flatMap(i=>{
   const edge=frame(i);if(!edge)return [];const {turn,back}=shape();
   if(pull==='length')return [{at:edge.middle,direction:unit(add(edge.out.map(v=>v*Math.cos(turn)),edge.up,Math.sin(turn)))}];
   // At the free end, turning about the bend: degrees per millimetre pulled there.
   const reach=Math.max(length(),1),tip=add(add(edge.middle,edge.out,-back+Math.cos(turn)*reach),edge.up,Math.sin(turn)*reach);
   return [{at:tip,direction:unit(add(edge.out.map(v=>-v*Math.sin(turn)),edge.up,Math.cos(turn))),perMm:180/Math.PI/reach}];
  }),
  preview:value=>{const {angle,side,size}=valueOf(value),sized=(()=>{try{return featureValue(size,doc);}catch{return 10;}})();return mergePreviews(edgesOn(side).flatMap(i=>{const edge=frame(i);return edge?[flangePreview(edge,sheet.thickness,sized,shape(angle))]:[];}));},
  ...running(options,bend.show)(value=>settings(value)),
  ...(edit?{}:{single:async(index,target,host,value,signal)=>{await runExactFeatureCommand(target,host,{operation:'flange',settings:settings(value,index),bodies:[parts.body],invocation:''},{signal});}}),
  drop(indexes){const out=new Set(indexes.map(i=>onSide(i,state.side)));state.chosen=state.chosen.filter(i=>!out.has(onSide(i,state.side)));gone=0;},
 };
}
/** A flange as a band along its edge: the bend and the flat part behind it, inside and outside. */
export function flangePreview({from,to,out,up}:{from:Vec3;to:Vec3;out:Vec3;up:Vec3},thickness:number,length:number,{turn,r,setback,back}:{turn:number;r:number;setback:number;back:number}):ToolPreview{
 const steps=8,section=(radius:number)=>{
  const arc=Array.from({length:steps+1},(_,i)=>{const a=turn*i/steps;return [-back+radius*Math.sin(a),r-radius*Math.cos(a)];}),end=arc[steps],far=Math.max(0,length-setback);
  return [...arc,[end[0]+Math.cos(turn)*far,end[1]+Math.sin(turn)*far]];
 },inner=section(r),outer=section(r+thickness),ring=[...inner,...[...outer].reverse()];
 const at=(end:Vec3,[x,y]:number[])=>add(add(end,out,x),up,y),positions:number[]=[],indices:number[]=[];
 ring.forEach(p=>positions.push(...at(from,p),...at(to,p)));
 for(let i=0;i<ring.length;i++){const a=2*i,b=2*((i+1)%ring.length);indices.push(a,a+1,b,a+1,b+1,b);}
 const loop=(end:Vec3)=>[...ring,ring[0]].map(p=>at(end,p));
 return {positions,indices,lines:[loop(from),loop(to),[at(from,inner[steps+1]),at(to,inner[steps+1])],[at(from,outer[steps+1]),at(to,outer[steps+1])]]};
}

/** A place on a flat part as X and Y, and back. */
export const onRegion=(region:SheetRegionReport,p:readonly number[]):[number,number]=>{const d=sub(p,region.origin);return [dot(d,region.u),dot(d,region.v)];};
export function bendTool(options:Options):ToolModel{
 const {doc,parts,sheet,choice,at,edit}=options,regionOf=(face:number)=>sheet.regions.findIndex(r=>r.a===parts.faces[face]?.name||r.b===parts.faces[face]?.name),faceOf=(region:number,top:boolean)=>parts.faces.findIndex(f=>f.name===(top?sheet.regions[region].a:sheet.regions[region].b));
 /** How far a flat part reaches in X and Y. */
 const extent=(region:number)=>{const {a,b}=sheet.regions[region],points=parts.edges.filter(e=>e.reference?.faces.some(f=>f===a||f===b)).flatMap(e=>e.points).map(p=>onRegion(sheet.regions[region],p)),of=(i:0|1)=>points.map(p=>p[i]);return {min:[Math.min(...of(0)),Math.min(...of(1))],max:[Math.max(...of(0)),Math.max(...of(1))]};};
 let region=-1,top=true,axis:0|1=0,where=0,far=true,drawn:ExactFeatureSettings['line'],changed=()=>{};
 const place=(face:number,point?:readonly number[])=>{
  region=regionOf(face);if(region<0)return false;
  top=parts.faces[face].name===sheet.regions[region].a;drawn=undefined;
  const {min,max}=extent(region),size=[max[0]-min[0],max[1]-min[1]];axis=size[0]>=size[1]?0:1;
  const spot=point?onRegion(sheet.regions[region],point)[axis]:(min[axis]+max[axis])/2;where=Math.round(spot);far=max[axis]-where<=where-min[axis];show();return true;
 };
 const run=choiceField(t('The line runs'),[['0',t('along Y')],['1',t('along X')]],'0',value=>{axis=Number(value) as 0|1;drawn=undefined;const {min,max}=extent(region);where=Math.round((min[axis]+max[axis])/2);far=true;show();changed();});
 const position=textField(t('At (mm)'),'0',text=>{where=featureValue(readToolValue(text,doc,'mm',-1e5,1e5),doc);drawn=undefined;changed();});
 function show(){run.select.value=String(axis);position.input.value=String(where);position.wrap.querySelector('span')!.textContent=axis===0?t('At X (mm)'):t('At Y (mm)');}
 const fields=document.createElement('div');fields.className='tool-fields';fields.append(run.wrap,position.wrap);
 const bend=bendSettings(doc,sheet,edit,()=>changed());
 // Seen from above the side it is on, along +Y (a line at X) the larger X lies right; along +X the larger Y lies left.
 const right=()=>(axis===0)===top,ends=()=>{const {min,max}=extent(region),o=1-axis;return [min[o],max[o]].map(v=>axis===0?[where,v]:[v,where]);};
 if(edit){
  const face=edit.on&&'face' in edit.on?parts.faces.findIndex(f=>f.name===(edit.on as {face:string}).face):edit.on?-1:faceOf(0,true);
  if(face>=0&&place(face)){
   const line=edit.line!,plain=line.every(v=>typeof v==='number')?line as number[]:undefined,straight=plain&&(plain[0]===plain[2]?0:plain[1]===plain[3]?1:undefined);
   if(plain&&straight!==undefined){axis=straight;where=plain[axis];const forwards=plain[3-axis]>plain[1-axis];far=(edit.moves!=='left')===(right()===forwards);}
   else drawn=edit.line;
   show();
  }
 }else if(choice?.faces.length)place(choice.faces[0],at);
 const world=([x,y]:number[])=>{const r=sheet.regions[region];return add(add(add(r.origin,r.u,x),r.v,y),r.n,top?0:-sheet.thickness);};
 return {title:t('Bend'),hint:t('Fold the sheet at a line across it'),icon:'Bend',parts,accepts:'faces',
  value:{label:t('Angle'),unit:'°',min:1,max:179,initial:edit?.size??90},
  fields,more:bend.element,connect(next){changed=next;},
  buttons:[{label:t('Other side moves'),hint:t('The part on the other side of the line is folded'),run(){far=!far;}}],
  chosen:()=>({edges:[],faces:region<0?[]:[faceOf(region,top)].filter(i=>i>=0)}),
  state:()=>JSON.stringify([region,top,axis,where,far,drawn,bend.settings()]),
  summary:()=>drawn?t('Along the line as it is'):axis===0?t`Line at X ${where}`:t`Line at Y ${where}`,
  missing:()=>region<0?t('Tap the flat side of the sheet where it bends.'):undefined,
  tap({face,point}){if(face===undefined||face<0||regionOf(face)<0)return t('Choose a flat side of the sheet, not its rim or a bend.');place(face,point);return undefined;},
  picks:()=>parts.faces.flatMap((_,index)=>regionOf(index)>=0?[{index,label:faceLabel(doc,parts,index)}]:[]),
  spots:()=>{if(region<0)return [];const [p,q]=ends().map(world),n=sheet.regions[region].n;return [{at:p.map((v,i)=>(v+q[i])/2) as unknown as Vec3,direction:(top?n:n.map(v=>-v)) as Vec3}];},
  preview(){if(region<0||drawn)return undefined;const [p,q]=ends().map(world),n=sheet.regions[region].n,lift=(v:Vec3)=>add(v,n,top?.2:-.2);return {positions:[],indices:[],lines:[[lift(p),lift(q)]]};},
  ...running(options,bend.show)(size=>({operation:'bend',size,line:drawn??ends().flat() as [number,number,number,number],moves:drawn?edit?.moves??'right':right()===far?'right':'left',
   on:region===0&&top&&!edit?.on?undefined:{face:top?sheet.regions[region].a:sheet.regions[region].b},...bend.settings()})),
 };
}
/** The sheet-metal feature that made a face, by the face's name. */
export const sheetFeatureOf=(doc:CadDocument,root:string,face:string):string|undefined=>{const id=face.split('/').pop()!.split(':')[0];return sheetFeatures(doc,root).find(feature=>feature===id);};

/** The middle of a flat part's box, in its own coordinates. */
function middleOf(region:SheetRegionReport,parts?:BodyParts):[number,number]{
 if(!parts)return [0,0];
 const points=parts.edges.filter(e=>e.reference?.faces.some(f=>f===region.a||f===region.b)).flatMap(e=>e.points).map(p=>onRegion(region,p));
 if(!points.length)return [0,0];
 const of=(i:0|1)=>points.map(p=>p[i]);return [(Math.min(...of(0))+Math.max(...of(0)))/2,(Math.min(...of(1))+Math.max(...of(1)))/2];
}
/** What a cut-out tool has been told: the flat part and side it is on, its shape and place. */
type CutoutShape='circle'|'rectangle'|'drawn';
/**
 * Cut-out: a hole straight through the sheet, on a flat part. A tap places its middle there; the arrow pulls the
 * diameter or the width; the place, the height and the turn are typed. The place is in the coordinates of that part of the
 * sheet, so it stays when a bend changes. A drawn shape (by command) keeps its contours; its scale is the value.
 */
/** What a cut-out tool keeps when it opens again with another shape. */
interface CutoutState {region:number;top:boolean;shape:CutoutShape;x:FeatureScalar;y:FeatureScalar;height:FeatureScalar;turn:FeatureScalar;size?:FeatureScalar}
export function cutoutTool(options:Options&{restart?(model:ToolModel):void;readonly state?:CutoutState}):ToolModel{
 const {doc,parts,sheet,choice,at:tapped,edit,state:kept0}=options,regionOf=(face:number)=>sheet.regions.findIndex(r=>r.a===parts.faces[face]?.name||r.b===parts.faces[face]?.name),faceOf=(region:number,top:boolean)=>parts.faces.findIndex(f=>f.name===(top?sheet.regions[region].a:sheet.regions[region].b));
 let region=-1,top=true,shape:CutoutShape=edit?.loops?'drawn':edit&&edit.height===undefined?'circle':edit?'rectangle':'circle',changed=()=>{};
 let x:FeatureScalar=edit?.at?.[0]??0,y:FeatureScalar=edit?.at?.[1]??0,height:FeatureScalar=edit?.height??10,turn:FeatureScalar=edit?.angle??0;
 if(kept0)({region,top,shape,x,y,height,turn}=kept0);
 const mm=(value:FeatureScalar,fallback=0)=>{try{return featureValue(value,doc);}catch{return fallback;}},deg=(value:FeatureScalar)=>{try{return featureValue(value,doc,'deg');}catch{return 0;}};
 const xField=textField(t('X on the sheet (mm)'),String(x),text=>{x=readToolValue(text,doc,'mm',-1e5,1e5);changed();}),yField=textField(t('Y on the sheet (mm)'),String(y),text=>{y=readToolValue(text,doc,'mm',-1e5,1e5);changed();});
 const heightRow=numberRow(t('Height'),'mm',height,1,text=>readToolValue(text,doc,'mm',.01,1e5),value=>{height=value;changed();},()=>mm(height,10));
 const shapeField=choiceField(t('Shape'),[['circle',t('Circle')],['rectangle',t('Rectangle')],...(edit?.loops?[['drawn',t('As drawn')] as const]:[])],shape,value=>{
  // The arrow's value changes its meaning (diameter, width, scale): the tool opens again with the new shape.
  const next={region,top,shape:value as CutoutShape,x,y,height,turn};
  if(options.restart){options.restart(cutoutTool({...options,state:next}));return;}
  shape=value as CutoutShape;heightRow.hidden=shape!=='rectangle';changed();});
 heightRow.hidden=shape!=='rectangle';
 const turnField=textField(t('Turn (°)'),String(turn),text=>{turn=readToolValue(text,doc,'°',-360,360);changed();});
 const fields=document.createElement('div'),more=document.createElement('div');fields.className='tool-fields';fields.append(shapeField.wrap,heightRow,xField.wrap,yField.wrap);more.append(turnField.wrap);
 const showPlace=()=>{xField.input.value=String(x);yField.input.value=String(y);};
 const place=(face:number,point?:readonly number[])=>{
  const found=regionOf(face);if(found<0)return false;
  const again=found===region;region=found;top=parts.faces[face].name===sheet.regions[region].a;
  if(again&&!point)return true;
  // Where it was tapped, else in the middle of that flat part.
  const r=sheet.regions[region],[u,v]=point?onRegion(r,point):middleOf(r,parts);x=Number(u.toFixed(1));y=Number(v.toFixed(1));showPlace();
  return true;
 };
 if(kept0){/* Opened again with another shape: the place stays. */}
 else if(edit){const face=edit.on&&'face' in edit.on?parts.faces.findIndex(f=>f.name===(edit.on as {face:string}).face):edit.on?-1:faceOf(0,true),r=face>=0?regionOf(face):-1;if(r>=0){region=r;top=parts.faces[face].name===sheet.regions[r].a;}}
 else if(choice?.faces.length)place(choice.faces[0],tapped);
 const world=(u:number,v:number,lift=0)=>{const r=sheet.regions[region];return add(add(add(r.origin,r.u,u),r.v,v),r.n,(top?0:-sheet.thickness)+(top?lift:-lift));};
 /** The outline on the face, about its middle, turned: for the preview. */
 const outline=(size:number):[number,number][]=>{
  const a=deg(turn)*RAD,c=Math.cos(a),s=Math.sin(a),cx=mm(x),cy=mm(y),turned=([u,v]:[number,number]):[number,number]=>[cx+u*c-v*s,cy+u*s+v*c];
  if(shape==='circle')return Array.from({length:49},(_,i)=>turned([size/2*Math.cos(i/48*2*Math.PI),size/2*Math.sin(i/48*2*Math.PI)]));
  if(shape==='rectangle'){const w=size/2,h=mm(height,10)/2;return [[-w,-h],[w,-h],[w,h],[-w,h],[-w,-h]].map(p=>turned(p as [number,number]));}
  return [];
 };
 let current=0;
 const valueLabel=shape==='drawn'?t('Scale'):shape==='rectangle'?t('Width'):t('Diameter');
 return {title:t('Cut-out'),hint:t('Cut a hole straight through the sheet (cut-out)'),icon:'Cut-out',parts,accepts:'faces',
  value:shape==='drawn'?{label:valueLabel,unit:'mm',min:.001,max:1000,initial:edit?.loops?edit.size:1}:{label:valueLabel,unit:'mm',min:.01,max:1e5,initial:edit&&!edit.loops?edit.size:Math.max(2,Math.round(sheet.thickness*5))},
  fields,more,connect(next){changed=next;},
  chosen:()=>({edges:[],faces:region<0?[]:[faceOf(region,top)].filter(i=>i>=0)}),
  state:()=>JSON.stringify([region,top,shape,x,y,height,turn]),
  summary:()=>`${shape==='circle'?t('Circle'):shape==='rectangle'?t('Rectangle'):t('As drawn')} · X ${mm(x)} · Y ${mm(y)}`,
  missing:()=>region<0?t('Tap the flat side of the sheet where the hole goes.'):undefined,
  tap({face,point}){if(face===undefined||face<0||regionOf(face)<0)return t('Choose a flat side of the sheet, not its rim or a bend.');place(face,point);return undefined;},
  picks:()=>parts.faces.flatMap((_,index)=>regionOf(index)>=0?[{index,label:faceLabel(doc,parts,index)}]:[]),
  spots:()=>{
   if(region<0||shape==='drawn')return [];
   // At its rim, along its width: the hole grows on both sides, so the rim follows the arrow.
   const r=sheet.regions[region],a=deg(turn)*RAD,along=unit(add(r.u.map(v=>v*Math.cos(a)) as Vec3,r.v,Math.sin(a)));
   return [{at:add(world(mm(x),mm(y),.2),along,current/2),direction:along,perMm:2}];
  },
  preview(value){current=value;if(region<0)return undefined;const lines=outline(value);return lines.length?{positions:[],indices:[],lines:[lines.map(([u,v])=>world(u,v,.2))]}:undefined;},
  ...running(options,()=>{})(size=>({operation:'cutout',size,at:[x,y],...(deg(turn)?{angle:turn}:{}),
   ...(shape==='rectangle'?{height}:{}),...(shape==='drawn'&&edit?.loops?{loops:edit.loops}:{}),
   ...(region===0&&top&&!edit?.on?{}:{on:{face:top?sheet.regions[region].a:sheet.regions[region].b}})})),
 };
}

/** The kinds of hem, in the order the tool offers them. */
const HEM_CHOICES=[['single','Single'],['double','Double'],['rolled','Rolled'],['teardrop','Teardrop']] as const;
type HemChoice=typeof HEM_CHOICES[number][0];
/** A hem's section as one closed outline across its edge (x away from the sheet, y to the fold side; the sheet ends at x = 0):
 * the side the edge lies on forward, the other side back. As the exact kernel builds it (packages/exact/src/sheet-metal.ts). */
export function hemSection(kind:HemChoice,size:number,gap:number,angle:number,thickness:number):{outline:[number,number][];reach:number}|undefined{
 const t0=thickness,folded=kind==='single'||kind==='double',r=folded?gap/2:size,reach=r+t0;
 let steps:({arc:number;r:number}|{line:number})[];
 if(kind==='single'){if(size<=reach)return undefined;steps=[{arc:180,r},{line:size-reach}];}
 else if(kind==='double'){if(size<=2*reach)return undefined;steps=[{arc:180,r},{line:size-2*reach},{arc:-180,r},{line:size-reach}];}
 else if(kind==='rolled')steps=[{arc:angle,r}];
 else{const a=angle*RAD,lowest=Math.min(r-r*Math.cos(a),r-(r+t0)*Math.cos(a)),leg=(lowest-gap)/-Math.sin(a);if(!(leg>0))return undefined;steps=[{arc:angle,r},{line:leg}];}
 let p:[number,number]=[0,0],q:[number,number]=[0,-t0],d:[number,number]=[1,0];const ref=[p],other=[q];
 for(const step of steps){
  const left:[number,number]=[-d[1],d[0]];
  if('line' in step){p=[p[0]+d[0]*step.line,p[1]+d[1]*step.line];q=[q[0]+d[0]*step.line,q[1]+d[1]*step.line];ref.push(p);other.push(q);continue;}
  const towards=step.arc>0,radius=towards?step.r:step.r+t0,c:[number,number]=towards?[p[0]+left[0]*radius,p[1]+left[1]*radius]:[p[0]-left[0]*radius,p[1]-left[1]*radius],sweep=step.arc*RAD,count=Math.max(4,Math.ceil(Math.abs(step.arc)/12));
  const spin=(v:[number,number],a:number):[number,number]=>[v[0]*Math.cos(a)-v[1]*Math.sin(a),v[0]*Math.sin(a)+v[1]*Math.cos(a)],vp:[number,number]=[p[0]-c[0],p[1]-c[1]],vq:[number,number]=[q[0]-c[0],q[1]-c[1]];
  for(let i=1;i<=count;i++){const a=sweep*i/count,u=spin(vp,a),w=spin(vq,a);ref.push([c[0]+u[0],c[1]+u[1]]);other.push([c[0]+w[0],c[1]+w[1]]);}
  p=ref.at(-1)!;q=other.at(-1)!;d=spin(d,sweep);
 }
 return {outline:[...ref,...other.reverse()],reach};
}
/** A closed section swept along an edge, for the quick preview. */
function sectionPreview({from,to,out,up}:{from:Vec3;to:Vec3;out:Vec3;up:Vec3},ring:readonly [number,number][],shift:number):ToolPreview{
 const at=(end:Vec3,[x,y]:readonly number[])=>add(add(end,out,x+shift),up,y),positions:number[]=[],indices:number[]=[];
 ring.forEach(p=>positions.push(...at(from,p),...at(to,p)));
 for(let i=0;i<ring.length;i++){const a=2*i,b=2*((i+1)%ring.length);indices.push(a,a+1,b,a+1,b+1,b);}
 return {positions,indices,lines:[[...ring,ring[0]].map(p=>at(from,p)),[...ring,ring[0]].map(p=>at(to,p))]};
}
/**
 * Hem: the edge of the sheet folded back onto it (single, double), rolled round, or rolled past 180° with a leg back
 * (teardrop). The outside size stays. The arrow pulls the length (single, double) or the inside radius (rolled, teardrop).
 */
export function hemTool(options:Options&{restart?(model:ToolModel):void;readonly kind?:HemChoice}):ToolModel{
 const {doc,parts,sheet,choice,edit}=options,frames=createEdgeFrames(parts),sides=new Set(sheet.regions.flatMap(r=>[r.a,r.b])),usable=flangeEdges(parts,sheet),can=new Set(usable);
 const kind:HemChoice=options.kind??(edit?.hem as HemChoice|undefined)??'single',folded=kind==='single'||kind==='double';
 let chosen:number[]=[],gone=0,changed=()=>{};
 if(edit&&isEdgeReferences(edit.edges)){const index=new Map(usable.map(i=>[formatEdgeReference(parts.edges[i].reference!),i]));for(const reference of edit.edges.references){const i=index.get(formatEdgeReference(reference));if(i===undefined)gone++;else chosen.push(i);}}
 else chosen=(choice?.edges??[]).filter(i=>can.has(i));
 let gap:FeatureScalar=edit?.gap??(kind==='teardrop'?Number((sheet.thickness/4).toFixed(3)):sheet.thickness/2),angle:FeatureScalar=edit?.angle??(kind==='teardrop'?250:kind==='rolled'?270:180),kFactor=edit?.kFactor;
 const mm=(value:FeatureScalar,fallback:number)=>{try{return featureValue(value,doc);}catch{return fallback;}},deg=(value:FeatureScalar)=>{try{return featureValue(value,doc,'deg');}catch{return 180;}};
 const fields=document.createElement('div');fields.className='tool-fields';
 const segments=document.createElement('div');segments.className='tool-segments';segments.setAttribute('role','group');segments.setAttribute('aria-label',t('Kind of hem'));segments.dataset.count=String(HEM_CHOICES.length);
 for(const [key,label] of HEM_CHOICES){
  const button=document.createElement('button');button.type='button';button.textContent=t(label);button.setAttribute('aria-pressed',String(key===kind));
  button.onclick=()=>{if(key===kind||!options.restart)return;options.restart(hemTool({...options,choice:{edges:chosen,faces:[]},kind:key,...(edit?{edit:{...edit,hem:key,...(key==='single'||key==='double'?{angle:undefined}:{})} as ExactFeatureNode}:{})}));};
  segments.append(button);
 }
 if(options.restart)fields.append(segments);
 if(kind!=='rolled')fields.append(numberRow(t('Gap'),'mm',gap,.5,text=>readToolValue(text,doc,'mm',folded?.22:.001,1000),value=>{gap=value;changed();},()=>mm(gap,1)));
 if(!folded)fields.append(numberRow(t('Angle'),'°',angle,15,text=>readToolValue(text,doc,'°',kind==='teardrop'?181:90,359),value=>{angle=value;changed();},()=>deg(angle)));
 const more=document.createElement('div'),k=textField(t('K-factor (0 to 1, or DIN 6935)'),kFactor===undefined?'':kFactor==='din6935'?t('DIN 6935'):String(kFactor),text=>{kFactor=text.trim()?readKFactor(text,doc):undefined;changed();},`${sheet.kFactor==='din6935'?t('DIN 6935'):sheet.kFactor} · ${t('from the sheet')}`);more.append(k.wrap);
 const frame=(edge:number)=>{
  const found=frames(edge),given=parts.edges[edge];if(!found||!given?.reference)return undefined;
  const {a,b}=found.middle,first=sides.has(given.reference.faces[0]),out=(first?a:b).map(v=>-v) as Vec3,up=(first?b:a).map(v=>-v) as Vec3;
  return {from:given.points[0] as Vec3,to:given.points[given.points.length-1] as Vec3,middle:found.middle.point,out,up};
 };
 const initial=edit?.size??(folded?Math.max(Math.round(sheet.thickness*5),Math.ceil(3*sheet.thickness+1)):sheet.thickness*1.5);
 const settings=(size:FeatureScalar,only?:number):ExactFeatureSettings=>({operation:'hem',hem:kind,size,...(kind!=='rolled'?{gap}:{}),...(!folded?{angle}:{}),...(kFactor!==undefined?{kFactor}:{}),
  edges:{references:(only===undefined?chosen:[only]).map(i=>parts.edges[i].reference!)}});
 return {title:t('Hem'),hint:t('Fold the edge of the sheet back onto it, or roll it (hem)'),icon:'Hem',parts,accepts:'edges',
  value:folded?{label:t('Length'),unit:'mm',min:.1,max:10_000,initial}:{label:t('Inside radius'),unit:'mm',min:.11,max:1000,initial},
  fields,more,connect(next){changed=next;},
  chosen:()=>({edges:chosen,faces:[]}),state:()=>JSON.stringify([chosen,kind,gap,angle,kFactor]),
  summary:()=>`${describeChoice({parts,edges:chosen,faces:[]})} · ${t(HEM_CHOICES.find(([key])=>key===kind)![1])}`,
  missing:()=>chosen.length?undefined:gone?t('The edges of this feature no longer exist. Tap the edges again.'):t('Tap the edges of the sheet that get a hem.'),
  tap({edge}){if(edge===undefined||!can.has(edge))return t('A hem goes on a straight edge between a flat side of the sheet and its rim. Choose such an edge.');chosen=chosen.includes(edge)?chosen.filter(i=>i!==edge):[...chosen,edge];gone=0;return undefined;},
  picks:()=>usable.map(index=>({index,label:sheetEdgeLabel(parts,sheet,index)})),
  spots:()=>chosen.flatMap(i=>{const edge=frame(i);return edge?[{at:edge.middle,direction:folded?unit(edge.out.map(v=>-v)):edge.up}]:[];}),
  preview:value=>{const section=hemSection(kind,value,mm(gap,1),deg(angle),sheet.thickness);if(!section)return undefined;return mergePreviews(chosen.flatMap(i=>{const edge=frame(i);return edge?[sectionPreview(edge,section.outline,-section.reach)]:[];}));},
  ...running(options,()=>{})(size=>settings(size)),
  ...(edit?{}:{single:async(index,target,host,value,signal)=>{await runExactFeatureCommand(target,host,{operation:'hem',settings:settings(value,index),bodies:[parts.body],invocation:''},{signal});}}),
  drop(indexes){const out=new Set(indexes);chosen=chosen.filter(i=>!out.has(i));gone=0;},
 };
}
