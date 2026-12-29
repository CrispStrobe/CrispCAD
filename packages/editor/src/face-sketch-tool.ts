// SPDX-License-Identifier: BSD-3-Clause
// Extrude or cut a sketch on a face, as a modelling tool on the tool session (P14, document version 62). The arrow
// stands on the face where the sketch is and pulls along the face's normal: outward to extrude, inward to cut. The
// sketch's frame follows the fixed rule of faceSketchFrame (packages/core/src/face-sketch.ts); the tool runs the same
// command as the terminal, MCP and the CLI (runFaceSketchFeature, or editExactFeatureWithKernel on an existing one).
import {canRollOn,featureValue,frameAtSpot,nearestOnFace,planeAtSpot,rollOn,sketchSpot,EXACT_FEATURE_SETTING_KEYS,describeFaceName,editExactFeatureWithKernel,evaluateSketch,faceSketchFrame,facePoint,removeExactFeatureWithKernel,runFaceSketchFeature,t} from '@brickwright/cad-core';
import type {CadDocument,ExactFaceChoice,ExactFeatureSettings,FaceFrame,FaceSketchOperation,FeatureScalar,FaceOnBody,PlanarSketch,SketchFacePlane,SketchProfile,Vec3} from '@brickwright/cad-core';
import {operationScalar} from './body-operation-panel.js';
import {fromWorld,inWorld,nearestTriangle} from './body-parts.js';
import type {BodyParts} from './body-parts.js';
import {faceLabel} from './part-labels.js';
import {choiceField} from './sheet-metal-tools.js';
import type {ExactFeatureNode} from './exact-feature-tools.js';
import type {ToolPreview} from './tool-preview.js';
import type {ToolModel} from './tool-session.js';

/** A flat face with a name: one a sketch can lie on. */
export const sketchableFace=(parts:BodyParts,face:number):boolean=>parts.faces[face]?.surface==='plane'&&!!parts.faces[face]?.name;
/** A named face, flat or curved: a sketch can lie on it, on a curved one where it was tapped. */
export const anySketchFace=(parts:BodyParts,face:number):boolean=>!!parts.faces[face]?.name;
export const curvedFace=(parts:BodyParts,face:number):boolean=>anySketchFace(parts,face)&&parts.faces[face].surface!=='plane';
/** The point of a curved face nearest to `near` (both in the frame the body is placed in) and the normal there. */
function touchOn(doc:CadDocument,parts:BodyParts,face:number,near:Vec3):FaceOnBody{
 const listed=parts.faces[face],known=nearestOnFace(listed,near);if(known||!parts.mesh)return known??listed;
 const {positions,indices,face:of}=parts.mesh,own:number[]=[];for(let i=0;i<of.length;i++)if(of[i]===face)own.push(i);if(!own.length)return listed;
 const {triangle}=nearestTriangle(positions,indices,inWorld(doc,parts.body,near),own),[a,b,c]=[0,1,2].map(j=>fromWorld(doc,parts.body,[0,1,2].map(i=>positions[3*indices[3*triangle+j]+i]) as Vec3)),u=b.map((v,i)=>v-a[i]),w=c.map((v,i)=>v-a[i]);
 const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...n)||1,lift=n.reduce((sum,v,i)=>sum+v/l*(near[i]-a[i]),0);
 return {point:near.map((v,i)=>v-lift*n[i]/l),normal:n.map(v=>v/l)};
}
/** The frame of a sketch on face `face`: by the rule of flat faces, or at the spot on a curved one. */
export function sketchFrame(doc:CadDocument,parts:BodyParts,face:number,spot?:Vec3):FaceFrame{
 if(!curvedFace(parts,face))return listedFaceFrame(doc,parts,face);
 return frameAtSpot(doc,parts.body,parts.faces[face],touchOn(doc,parts,face,spot??parts.faces[face].point));
}
export const sketchPlaneOn=(doc:CadDocument,parts:BodyParts,face:number,spot?:Vec3):SketchFacePlane=>curvedFace(parts,face)?planeAtSpot(doc,parts.body,parts.faces[face].name,touchOn(doc,parts,face,spot??parts.faces[face].point).point):{face:parts.faces[face].name};
/** Where a stored sketch touches its curved face. */
export const storedSpot=(doc:CadDocument,parts:BodyParts,sketch:PlanarSketch):Vec3|undefined=>typeof sketch.plane==='object'&&'at' in sketch.plane?sketchSpot(doc,parts.body,sketch.plane):undefined;
/** The frame of face `face` of the listed body, in the frame the body is placed in. */
export const listedFaceFrame=(doc:CadDocument,parts:BodyParts,face:number):FaceFrame=>faceSketchFrame(doc,parts.body,parts.faces[face].name,parts.faces[face]);
/** The same frame in world millimetres, where the view shows it. */
export function worldFrame(doc:CadDocument,body:string,frame:FaceFrame):FaceFrame{
 const place=(p:readonly number[])=>doc.roots.includes(body)?p as Vec3:inWorld(doc,body,p),origin=place(frame.origin);
 const turn=(d:Vec3)=>{const q=place(frame.origin.map((v,i)=>v+d[i]));return q.map((v,i)=>v-origin[i]) as Vec3;};
 return {origin,u:turn(frame.u),v:turn(frame.v),n:turn(frame.n)};
}

/** The sketch's outline pulled along the face's normal from `from` to `to` (mm): its walls and both outlines. */
export function facePrismPreview(doc:CadDocument,frame:FaceFrame,profile:SketchProfile,from:number,to:number,rolled?:(x:number,y:number,h:number)=>Vec3):ToolPreview{
 const lay=rolled??((x:number,y:number,h:number)=>facePoint(frame,x,y,h)),fine=(loop:readonly (readonly [number,number]|readonly number[])[])=>rolled?loop.flatMap((a,i)=>{const b=loop[(i+1)%loop.length],n=Math.max(1,Math.ceil(Math.abs(b[0]-a[0])/1.5));return Array.from({length:n},(_,j)=>[a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n]);}):loop;
 const {contour,holes=[],islands=[]}=evaluateSketch({version:1,id:'face-preview',name:'Sketch',plane:'XY',profile},doc);
 const positions:number[]=[],indices:number[]=[],lines:Vec3[][]=[];
 for(const outline of [contour,...holes,...islands.flatMap(island=>[island.contour,...island.holes])]){
  const loop=fine(outline);
  const base=positions.length/3,n=loop.length;
  for(const [x,y] of loop)positions.push(...lay(x,y,from),...lay(x,y,to));
  for(let i=0;i<n;i++){const a=base+2*i,b=base+2*((i+1)%n);indices.push(a,b,a+1,b,b+1,a+1);}
  for(const height of [from,to])lines.push([...loop,loop[0]].map(([x,y])=>lay(x,y,height)));
 }
 return {positions,indices,lines};
}
/** Where the arrow stands: on the outline's right-hand edge, half way up, so that a finger on it leaves the pocket in view. */
function middleOf(doc:CadDocument,profile:SketchProfile):[number,number]{
 const {contour}=evaluateSketch({version:1,id:'face-middle',name:'Sketch',plane:'XY',profile},doc),xs=contour.map(p=>p[0]),ys=contour.map(p=>p[1]);
 return [Math.max(...xs),(Math.min(...ys)+Math.max(...ys))/2];
}

export interface FaceSketchToolOptions {
 readonly doc:CadDocument;
 /** The body the sketch's face belongs to (the source of the feature), as it is now. */
 readonly parts:BodyParts;
 /** The face (an index into `parts.faces`), or -1 when the face of an existing feature is gone. */
 readonly face:number;
 /** Where on a curved face the sketch lies (in the frame the body is placed in). */
 readonly spot?:Vec3;
 /** A new sketch (its shape and name), or the id of one of the model that lies on the face. */
 readonly sketch:{readonly profile:SketchProfile;readonly name:string}|string;
 readonly operation?:FaceSketchOperation;
 /** Revolve this draft from the selected flat face. */
 readonly revolve?:(face:number)=>void;
 /** An existing extrusion or cut to change. */
 readonly edit?:ExactFeatureNode;
 /** "Change the sketch": opens the sketch on its face (existing features only). */
 readonly editSketch?:()=>void;
}
/** The size of a face, from its edges: a first value that fits it. */
function firstDepth(parts:BodyParts):number{
 const xs=parts.edges.flatMap(e=>e.points.map(p=>p[0])),ys=parts.edges.flatMap(e=>e.points.map(p=>p[1])),zs=parts.edges.flatMap(e=>e.points.map(p=>p[2]));
 const size=Math.min(...[xs,ys,zs].map(v=>v.length?Math.max(...v)-Math.min(...v):10).filter(v=>v>0));
 return Math.max(1,Math.round((Number.isFinite(size)?size:10)/4));
}
const kept=(node:ExactFeatureNode)=>Object.fromEntries(EXACT_FEATURE_SETTING_KEYS.filter(key=>node[key]!==undefined).map(key=>[key,node[key]])) as unknown as ExactFeatureSettings;

export function faceSketchTool(options:FaceSketchToolOptions):ToolModel{
 const {doc,parts,edit}=options,source=parts.body,flat=parts.faces.flatMap((_,i)=>anySketchFace(parts,i)?[i]:[]);
 const stored=typeof options.sketch==='string'?doc.sketches?.[options.sketch]:undefined,profile=typeof options.sketch==='string'?stored!.profile:options.sketch.profile;
 const gone=edit&&stored&&typeof stored.plane==='object'&&'face' in stored.plane&&options.face<0?stored.plane.face:undefined;
 let pieces:number|undefined,face=options.face,operation:FaceSketchOperation=edit?.operation==='cut'||edit?.operation==='extrude'||edit?.operation==='mark'?edit.operation:options.operation??'cut',through=!!edit?.through,straight=!!edit?.projected,spot=options.spot,changed=()=>{};
 let upToChoice:ExactFaceChoice|undefined=edit?.upTo;
 const upToName=()=>upToChoice&&'face' in upToChoice?upToChoice.face:'';
 const frame=()=>face<0?undefined:worldFrame(doc,source,sketchFrame(doc,parts,face,spot));
 const rolls=()=>face>=0&&!straight&&!through&&!upToChoice&&canRollOn(parts.faces[face]);
 const rolled=()=>{if(!rolls())return undefined;const on=rollOn(parts.faces[face],sketchFrame(doc,parts,face,spot));return (x:number,y:number,h:number)=>inWorld(doc,source,on.at(x,y,h));};
 const middle=middleOf(doc,profile);
 const mode=choiceField(t('Into the face or out of it'),[['cut',t('Cut into the body')],['extrude',t('Add outward')],['mark',t('Split the face')]],operation,value=>{operation=value as FaceSketchOperation;if(operation!=='cut')through=false;if(operation==='mark')upToChoice=undefined;show();changed();});
 const all=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=through;all.className='tool-setting tool-setting-check';
 const allText=document.createElement('span');allText.textContent=t('Through the whole body');all.append(box,allText);
 box.onchange=()=>{through=box.checked;if(through)upToChoice=undefined;show();changed();};
 // End at face (up-to-face, version 114): pick another flat face of this body, plus optional signed offset.
 const upToWrap=document.createElement('label');upToWrap.className='tool-setting';
 const upToSpan=document.createElement('span');upToSpan.textContent=t('End at face');
 const upToSelect=document.createElement('select');upToWrap.append(upToSpan,upToSelect);
 const rebuildUpToOptions=()=>{
  const cur=upToName();upToSelect.replaceChildren();
  upToSelect.add(new Option(t('Fixed distance'),''));
  const seen=new Set<string>();
  for(let i=0;i<parts.faces.length;i++){
   if(i===face||!sketchableFace(parts,i))continue;
   const name=parts.faces[i].name;if(!name||seen.has(name))continue;seen.add(name);
   upToSelect.add(new Option(faceLabel(doc,parts,i),name));
  }
  if(cur&&!seen.has(cur))upToSelect.add(new Option(describeFaceName(doc,cur),cur));
  upToSelect.value=cur;
 };
 upToSelect.onchange=()=>{upToChoice=upToSelect.value?{face:upToSelect.value}:undefined;if(upToChoice){through=false;straight=false;}show();changed();};
 const offsetWrap=document.createElement('label');offsetWrap.className='tool-setting';
 const offsetSpan=document.createElement('span');offsetSpan.textContent=t('Offset from face (mm)');
 const offsetInput=document.createElement('input');offsetInput.type='text';offsetInput.inputMode='decimal';offsetInput.value=edit?.upTo?String(edit.size):'0';
 offsetWrap.append(offsetSpan,offsetInput);
 offsetInput.onchange=()=>changed();
 const push=document.createElement('label'),pushBox=document.createElement('input'),pushText=document.createElement('span');pushBox.type='checkbox';push.className='tool-setting tool-setting-check';pushText.textContent=t('Straight on, not rolled round');push.append(pushBox,pushText);pushBox.onchange=()=>{straight=pushBox.checked;changed();};
 function show(){
  const onFlat=face>=0&&!curvedFace(parts,face);
  if(!onFlat||operation==='mark')upToChoice=undefined;
  rebuildUpToOptions();
  all.hidden=operation!=='cut';box.checked=through;
  upToWrap.hidden=operation==='mark'||!onFlat||through||upToSelect.options.length<2;
  offsetWrap.hidden=!upToChoice||upToWrap.hidden;
  push.hidden=face<0||through||!!upToChoice||operation==='mark'||!canRollOn(parts.faces[face]);pushBox.checked=straight;
  mode.select.value=operation;
 }
 show();
 const fields=document.createElement('div');fields.className='tool-fields';fields.append(mode.wrap,all,upToWrap,offsetWrap,push);
 const faceName=()=>parts.faces[face]?.name;
 const readOffset=():FeatureScalar=>{const text=offsetInput.value.trim();return text?operationScalar(offsetInput):0;};
 const settings=(size:FeatureScalar):ExactFeatureSettings=>({...(edit?kept(edit):{}),operation,size:operation==='mark'?0:upToChoice?readOffset():size,through:through?true:undefined,upTo:upToChoice,projected:straight&&operation!=='mark'&&!through&&!upToChoice&&face>=0&&canRollOn(parts.faces[face])?true:undefined});
 const clean=(value:ExactFeatureSettings)=>Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined)) as unknown as ExactFeatureSettings;
 const upToPreviewDepth=(f:FaceFrame):number|undefined=>{
  const targetFace=upToName();if(!targetFace)return undefined;
  const target=parts.faces.find(p=>p.name===targetFace);if(!target)return undefined;
  const dir=operation==='extrude'?f.n:f.n.map(v=>-v),pt=inWorld(doc,source,target.point);
  const d=dir[0]*(pt[0]-f.origin[0])+dir[1]*(pt[1]-f.origin[1])+dir[2]*(pt[2]-f.origin[2]);
  let off=0;try{off=featureValue(readOffset(),doc);}catch{off=0;}
  return Math.max(0.1,d+off);
 };
 return {title:t('Extrude or cut'),hint:t('Pull the sketch out of the face, or push it in to cut a pocket (extrude, pocket)'),icon:'Extrude',parts,accepts:'faces',
  value:{label:t('Distance'),unit:'mm',min:.01,max:10_000,initial:edit&&!edit.upTo&&edit.size?edit.size:firstDepth(parts),get hidden(){return operation==='mark'||through||!!upToChoice;}},
  // A split face has no depth: only its outline shows, over the result too, where the surface has no crease.
  get stays(){return operation==='mark';},
  fields,connect(next){changed=next;},
  buttons:options.editSketch?[{label:t('Change the sketch'),hint:t('Open the sketch on its face'),run:options.editSketch}]:[],
  offers:()=>options.revolve&&sketchableFace(parts,face)?[{label:t('Revolve instead'),hint:t('Turn the sketch round its axis'),edges:[],less:true,run:()=>{const selected=face;setTimeout(()=>options.revolve!(selected));}}]:[],
  chosen:()=>({edges:[],faces:face<0?[]:[face]}),
  state:()=>JSON.stringify([faceName(),spot,operation,through,straight,upToChoice,upToChoice?offsetInput.value.trim():'']),
  summary:()=>{
   if(face<0)return '';
   const targetFace=upToName(),targetIdx=targetFace?parts.faces.findIndex(p=>p.name===targetFace):-1;
   const targetLabel=targetFace?(targetIdx>=0?faceLabel(doc,parts,targetIdx):describeFaceName(doc,targetFace)):undefined;
   const how=operation==='mark'?t('face split'):targetLabel?(operation==='cut'?t`cut up to ${targetLabel}`:t`up to ${targetLabel}`):operation==='cut'?through?t('cut through'):t('cut'):t('added outward');
   return `${faceLabel(doc,parts,face)} · ${how}`+(pieces&&operation==='cut'?` · ${t`cuts the body into ${pieces} pieces`}`:'');
  },
  missing:()=>face>=0?undefined:gone?t`The face ${describeFaceName(doc,gone)} is gone. Choose another face: tap a face.`:t('Tap a face for the sketch.'),
  tap({face:tapped,point}){
   if(tapped===undefined||tapped<0||!anySketchFace(parts,tapped))return t('A sketch cannot lie on this face. Choose another face.');
   face=tapped;spot=point&&curvedFace(parts,tapped)?fromWorld(doc,source,point):undefined;
   if(upToChoice&&'face' in upToChoice&&upToChoice.face===parts.faces[tapped]?.name)upToChoice=undefined;
   show();return undefined;
  },
  picks:()=>flat.map(index=>({index,label:faceLabel(doc,parts,index)})),
  spots:()=>{const f=frame();if(!f||operation==='mark'||through||upToChoice)return [];const lay=rolled(),at=lay?lay(middle[0],middle[1],0):facePoint(f,middle[0],middle[1]),n=lay?lay(middle[0],middle[1],1).map((v,i)=>v-at[i]):f.n;return [{at,direction:(operation==='cut'?n.map(v=>-v):n) as Vec3}];},
  // The face is gone, so the body may not be built: its faces are shown to choose another.
  context:()=>face>=0?undefined:{positions:parts.mesh?Array.from(parts.mesh.positions):[],indices:parts.mesh?Array.from(parts.mesh.indices):[],lines:parts.edges.map(edge=>edge.points as Vec3[])},
  preview:value=>{const f=frame();if(!f)return undefined;if(operation==='mark'){const {lines}=facePrismPreview(doc,f,profile,0,0,rolled());return {positions:[],indices:[],lines:[],accents:[{colour:'#ffffff',width:7,lines},{colour:'#1668e3',width:4,lines}]};}const depth=upToChoice?upToPreviewDepth(f)??value:through?Math.max(value,1e3):value;return operation==='cut'?facePrismPreview(doc,f,profile,-depth,0,rolled()):facePrismPreview(doc,f,profile,0,depth,rolled());},
  async run(target,host,size,signal){
   const name=faceName();if(!name)throw new Error(t('Tap a face for the sketch.'));
   const plane=sketchPlaneOn(doc,parts,face,spot),same=!!stored&&typeof stored.plane==='object'&&'face' in stored.plane&&stored.plane.face===name&&(!plane.at&&!stored.plane.at||!!plane.at&&!!stored.plane.at&&Math.hypot(...plane.at.map((v,i)=>v-(stored.plane as SketchFacePlane).at![i]))<1e-4);
   if(edit){
    const done=await editExactFeatureWithKernel(target,host,edit.id,clean(settings(size)),{signal,...(same?{}:{sketch:{plane}})});
    pieces=done.pieces;return done;
   }
   // A sketch of the model is used as it is while it stays on its face; on another face its shape goes there.
   const sketch=typeof options.sketch==='string'&&same?options.sketch:{profile:{...profile,id:`${profile.id}`},name:stored?.name??(options.sketch as {name:string}).name,plane};
   const done=await runFaceSketchFeature(target,host,{source,sketch,settings:clean(settings(size))},{signal});pieces=done.pieces;return done;
  },
  ...(edit?{remove:(target,host,signal)=>removeExactFeatureWithKernel(target,host,edit.id,{signal})}:{}),
  failure:error=>({message:(error instanceof Error?error.message:String(error)).replace(/^[^:]*\(exact-feature\): /,''),smaller:false}),
 };
}
/** The extrusion or cut on a face that made face `name` (its walls, floor or top), or undefined. */
export function faceSketchFeatureOf(doc:CadDocument,name:string|undefined):string|undefined{
 if(!name||name.includes('/'))return undefined;
 const id=name.slice(0,name.indexOf(':')),node=doc.nodes[id];
 return node?.kind==='exact-feature'&&(node.operation==='extrude'||node.operation==='cut'||node.operation==='mark')?id:undefined;
}
export type {PlanarSketch};
