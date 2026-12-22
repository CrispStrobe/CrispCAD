// SPDX-License-Identifier: BSD-3-Clause
// Extrude or cut a sketch on a flat face, as a modelling tool on the tool session (P14, document version 62). The arrow
// stands on the face where the sketch is and pulls along the face's normal: outward to extrude, inward to cut. The
// sketch's frame follows the fixed rule of faceSketchFrame (packages/core/src/face-sketch.ts); the tool runs the same
// command as the terminal, MCP and the CLI (runFaceSketchFeature, or editExactFeatureWithKernel on an existing one).
import {EXACT_FEATURE_SETTING_KEYS,describeFaceName,editExactFeatureWithKernel,evaluateSketch,faceSketchFrame,facePoint,removeExactFeatureWithKernel,runFaceSketchFeature,t} from '@brickwright/cad-core';
import type {CadDocument,ExactFeatureSettings,FaceFrame,FaceSketchOperation,FeatureScalar,PlanarSketch,SketchProfile,Vec3} from '@brickwright/cad-core';
import {inWorld} from './body-parts.js';
import type {BodyParts} from './body-parts.js';
import {faceLabel} from './part-labels.js';
import {choiceField} from './sheet-metal-tools.js';
import type {ExactFeatureNode} from './exact-feature-tools.js';
import type {ToolPreview} from './tool-preview.js';
import type {ToolModel} from './tool-session.js';

/** A flat face with a name: one a sketch can lie on. */
export const sketchableFace=(parts:BodyParts,face:number):boolean=>parts.faces[face]?.surface==='plane'&&!!parts.faces[face]?.name;
/** The frame of face `face` of the listed body, in the frame the body is placed in. */
export const listedFaceFrame=(doc:CadDocument,parts:BodyParts,face:number):FaceFrame=>faceSketchFrame(doc,parts.body,parts.faces[face].name,parts.faces[face]);
/** The same frame in world millimetres, where the view shows it. */
export function worldFrame(doc:CadDocument,body:string,frame:FaceFrame):FaceFrame{
 const place=(p:readonly number[])=>doc.roots.includes(body)?p as Vec3:inWorld(doc,body,p),origin=place(frame.origin);
 const turn=(d:Vec3)=>{const q=place(frame.origin.map((v,i)=>v+d[i]));return q.map((v,i)=>v-origin[i]) as Vec3;};
 return {origin,u:turn(frame.u),v:turn(frame.v),n:turn(frame.n)};
}

/** The sketch's outline pulled along the face's normal from `from` to `to` (mm): its walls and both outlines. */
export function facePrismPreview(doc:CadDocument,frame:FaceFrame,profile:SketchProfile,from:number,to:number):ToolPreview{
 const {contour,holes=[],islands=[]}=evaluateSketch({version:1,id:'face-preview',name:'Sketch',plane:'XY',profile},doc);
 const positions:number[]=[],indices:number[]=[],lines:Vec3[][]=[];
 for(const loop of [contour,...holes,...islands.flatMap(island=>[island.contour,...island.holes])]){
  const base=positions.length/3,n=loop.length;
  for(const [x,y] of loop)positions.push(...facePoint(frame,x,y,from),...facePoint(frame,x,y,to));
  for(let i=0;i<n;i++){const a=base+2*i,b=base+2*((i+1)%n);indices.push(a,b,a+1,b,b+1,a+1);}
  for(const height of [from,to])lines.push([...loop,loop[0]].map(([x,y])=>facePoint(frame,x,y,height)));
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
 /** A new sketch (its shape and name), or the id of one of the model that lies on the face. */
 readonly sketch:{readonly profile:SketchProfile;readonly name:string}|string;
 readonly operation?:FaceSketchOperation;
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
 const {doc,parts,edit}=options,source=parts.body,flat=parts.faces.flatMap((_,i)=>sketchableFace(parts,i)?[i]:[]);
 const stored=typeof options.sketch==='string'?doc.sketches?.[options.sketch]:undefined,profile=typeof options.sketch==='string'?stored!.profile:options.sketch.profile;
 const gone=edit&&stored&&typeof stored.plane==='object'&&'face' in stored.plane&&options.face<0?stored.plane.face:undefined;
 let pieces:number|undefined,face=options.face,operation:FaceSketchOperation=edit?.operation==='cut'||edit?.operation==='extrude'?edit.operation:options.operation??'cut',through=!!edit?.through,changed=()=>{};
 const frame=()=>face<0?undefined:worldFrame(doc,source,listedFaceFrame(doc,parts,face));
 const middle=middleOf(doc,profile);
 const mode=choiceField(t('Into the face or out of it'),[['cut',t('Cut into the body')],['extrude',t('Add outward')]],operation,value=>{operation=value as FaceSketchOperation;if(operation==='extrude')through=false;show();changed();});
 const all=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=through;all.className='tool-setting tool-setting-check';
 const allText=document.createElement('span');allText.textContent=t('Through the whole body');all.append(box,allText);
 box.onchange=()=>{through=box.checked;changed();};
 function show(){all.hidden=operation!=='cut';box.checked=through;mode.select.value=operation;}
 show();
 const fields=document.createElement('div');fields.className='tool-fields';fields.append(mode.wrap,all);
 const faceName=()=>parts.faces[face]?.name;
 const settings=(size:FeatureScalar):ExactFeatureSettings=>({...(edit?kept(edit):{}),operation,size,...(through?{through:true as const}:{}),...(!through?{through:undefined}:{})});
 const clean=(value:ExactFeatureSettings)=>Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined)) as unknown as ExactFeatureSettings;
 return {title:t('Extrude or cut'),hint:t('Pull the sketch out of the face, or push it in to cut a pocket (extrude, pocket)'),icon:'Extrude',parts,accepts:'faces',
  value:{label:t('Distance'),unit:'mm',min:.01,max:10_000,initial:edit?.size??firstDepth(parts)},
  fields,connect(next){changed=next;},
  buttons:options.editSketch?[{label:t('Change the sketch'),hint:t('Open the sketch on its face'),run:options.editSketch}]:[],
  chosen:()=>({edges:[],faces:face<0?[]:[face]}),
  state:()=>JSON.stringify([faceName(),operation,through]),
  summary:()=>face<0?'':`${faceLabel(doc,parts,face)} · ${operation==='cut'?through?t('cut through'):t('cut'):t('added outward')}`+(pieces&&operation==='cut'?` · ${t`cuts the body into ${pieces} pieces`}`:''),
  missing:()=>face>=0?undefined:gone?t`The face ${describeFaceName(doc,gone)} is gone. Choose another face: tap a flat face.`:t('Tap a flat face for the sketch.'),
  tap({face:tapped}){
   if(tapped===undefined||tapped<0||!sketchableFace(parts,tapped))return t('A sketch lies on a flat face. Choose another face.');
   face=tapped;return undefined;
  },
  picks:()=>flat.map(index=>({index,label:faceLabel(doc,parts,index)})),
  spots:()=>{const f=frame();if(!f)return [];return [{at:facePoint(f,middle[0],middle[1]),direction:(operation==='cut'?f.n.map(v=>-v):f.n) as Vec3}];},
  // The face is gone, so the body may not be built: its faces are shown to choose another.
  context:()=>face>=0?undefined:{positions:parts.mesh?Array.from(parts.mesh.positions):[],indices:parts.mesh?Array.from(parts.mesh.indices):[],lines:parts.edges.map(edge=>edge.points as Vec3[])},
  preview:value=>{const f=frame();if(!f)return undefined;const depth=through?Math.max(value,1e3):value;return operation==='cut'?facePrismPreview(doc,f,profile,-depth,0):facePrismPreview(doc,f,profile,0,value);},
  async run(target,host,size,signal){
   const name=faceName();if(!name)throw new Error(t('Tap a flat face for the sketch.'));
   if(edit){
    const moved=!stored||typeof stored.plane!=='object'||!('face' in stored.plane)||stored.plane.face!==name;
    const done=await editExactFeatureWithKernel(target,host,edit.id,clean(settings(size)),{signal,...(moved?{sketch:{plane:{face:name}}}:{})});
    pieces=done.pieces;return done;
   }
   // A sketch of the model is used as it is while it stays on its face; on another face its shape goes there.
   const sameFace=!!stored&&typeof stored.plane==='object'&&'face' in stored.plane&&stored.plane.face===name;
   const sketch=typeof options.sketch==='string'&&sameFace?options.sketch:{profile:{...profile,id:`${profile.id}`},name:stored?.name??(options.sketch as {name:string}).name,plane:{face:name}};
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
 return node?.kind==='exact-feature'&&(node.operation==='extrude'||node.operation==='cut')?id:undefined;
}
export type {PlanarSketch};
