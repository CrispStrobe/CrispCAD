// SPDX-License-Identifier: BSD-3-Clause
// A drawn sketch on a plane pulled up into a body with the arrow, or turned round an axis. What Extrude or cut is for a
// sketch on a face (face-sketch-tool.ts), for the first body of a design, and also for revolving a flat face sketch.
import {drawingRegions,evaluateSketch,facePoint,isFacePlane,revolveConstructionLines,sketchPlaneFrame,t} from '@brickwright/cad-core';
import type {CadDocument,ExactKernelReport,PlanarSketch,RevolveAxis2D,SketchFaceFrame,SketchProfile,Vec3} from '@brickwright/cad-core';
import type {BodyParts} from './body-parts.js';
import {facePrismPreview} from './face-sketch-tool.js';
import type {ToolModel} from './tool-session.js';
import type {ToolPreview} from './tool-preview.js';

export interface PlaneSketchToolOptions {
 readonly doc:CadDocument;
 /** A new sketch, or the id of one of the model. */
 readonly sketch:{readonly profile:SketchProfile;readonly name:string;readonly plane:PlanarSketch['plane']}|string;
 readonly turn?:boolean;
 /** Resolved flat face frames for face-attached sketches not yet committed on the document. */
 readonly faceFrames?:ReadonlyMap<string,SketchFaceFrame>;
 readonly faceKernel?:ExactKernelReport;
 /** Extrude instead of turning, or the other way round. */
 other():void;
}
const nothing:BodyParts={body:'',edges:[],faces:[]};
/** Where the axis of a turned body lies: an upright helper line with the shape on one side of it, else the shape's left side. */
export function turningAxis(profile:SketchProfile,doc:CadDocument):number{
 const {contour,islands=[]}=evaluateSketch({version:1,id:'axis',name:'Sketch',plane:'XY',profile},doc),xs=[contour,...islands.map(i=>i.contour)].flat().map(p=>p[0]),min=Math.min(...xs),max=Math.max(...xs);
 if(profile.kind==='drawing')for(const c of profile.curves)if(c.construction&&c.kind==='line'){const a=profile.points[c.from][0],b=profile.points[c.to][0];if(Math.abs(a-b)<1e-6&&(a<=min+1e-6||a>=max-1e-6))return Number(a.toFixed(9));}
 return min;
}
export function constructionLineLabel(index:number,dir:readonly [number,number]):string{
 if(Math.abs(dir[0])<1e-3)return t`Construction line ${index+1} (vertical)`;
 if(Math.abs(dir[1])<1e-3)return t`Construction line ${index+1} (horizontal)`;
 const deg=Math.round((Math.atan2(dir[1],dir[0])*180/Math.PI+180)%180);
 return t`Construction line ${index+1} (${deg}°)`;
}
function pointAroundAxis(frame:ReturnType<typeof sketchPlaneFrame>,axis:RevolveAxis2D,x:number,y:number,rad:number):Vec3{
 const dx=x-axis.origin[0],dy=y-axis.origin[1];
 const u=dx*axis.radial[0]+dy*axis.radial[1],v=dx*axis.dir[0]+dy*axis.dir[1];
 const rx=axis.origin[0]+u*Math.cos(rad)*axis.radial[0]+v*axis.dir[0];
 const ry=axis.origin[1]+u*Math.cos(rad)*axis.radial[1]+v*axis.dir[1];
 const rz=-u*Math.sin(rad);
 return facePoint(frame,rx,ry,rz);
}
export function planeSketchTool(options:PlaneSketchToolOptions):ToolModel{
 const {doc,turn=false}=options,sketch=typeof options.sketch==='string'?doc.sketches![options.sketch]:options.sketch,{profile,plane}=sketch,frame=sketchPlaneFrame(doc,plane);
 const onFace=isFacePlane(plane);
 const sketchObj:PlanarSketch=typeof options.sketch==='string'?doc.sketches![options.sketch]:{version:1,id:'turn-sketch',name:sketch.name,plane,profile};
 const constructionLines=turn?revolveConstructionLines(sketchObj,doc):[];
 let symmetric=false,changed=()=>{};
 let axisCurve:string|undefined=constructionLines[0]?.id;
 const wrap=document.createElement('label'),box=document.createElement('input'),text=document.createElement('span');box.type='checkbox';text.textContent=t('Both ways');wrap.className='tool-setting tool-setting-check';wrap.append(box,text);box.onchange=()=>{symmetric=box.checked;changed();};
 const {contour,islands=[]}=evaluateSketch({version:1,id:'middle',name:'Sketch',plane:'XY',profile},doc),points=[contour,...islands.map(i=>i.contour)].flat(),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const minX=Math.min(...xs);
 const fallbackAxis=turn?turningAxis(profile,doc):0;
 const axisSelect=document.createElement('select');
 const axisWrap=document.createElement('label');axisWrap.className='tool-setting';
 const axisSpan=document.createElement('span');axisSpan.textContent=t('Revolve axis');
 axisWrap.append(axisSpan,axisSelect);
 if(turn&&constructionLines.length){
  constructionLines.forEach((line,i)=>axisSelect.add(new Option(constructionLineLabel(i,line.axis.dir),line.id)));
  axisSelect.add(new Option(t`Profile edge (X = ${Number(minX.toFixed(2))} mm)`,''));
  axisSelect.value=axisCurve??'';
  axisSelect.onchange=()=>{axisCurve=axisSelect.value||undefined;changed();};
 }
 const fields=document.createElement('div');fields.className='tool-fields';
 if(!turn)fields.append(wrap);
 else if(constructionLines.length)fields.append(axisWrap);
 const middle:[number,number]=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2],size=Math.min(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
 const currentAxis=():RevolveAxis2D=>{
  const picked=axisCurve?constructionLines.find(l=>l.id===axisCurve)?.axis:undefined;
  return picked??{origin:[fallbackAxis,0],dir:[0,1],radial:[1,0],angleDeg:0};
 };
 const count=profile.kind==='drawing'?drawingRegions(profile).length:1;
 const round=(angle:number)=>{
  const ax=currentAxis(),rad=angle*Math.PI/180;
  let maxR=0;
  for(const [x,y] of points){const u=Math.abs((x-ax.origin[0])*ax.radial[0]+(y-ax.origin[1])*ax.radial[1]);if(u>maxR)maxR=u;}
  const midV=(middle[0]-ax.origin[0])*ax.dir[0]+(middle[1]-ax.origin[1])*ax.dir[1];
  const sampleX=ax.origin[0]+maxR*ax.radial[0]+midV*ax.dir[0],sampleY=ax.origin[1]+maxR*ax.radial[1]+midV*ax.dir[1];
  return pointAroundAxis(frame,ax,sampleX,sampleY,rad);
 };
 return {title:turn?t('Revolve'):t('Extrude'),hint:turn?t('Turn the sketch round its axis'):t('Pull the sketch up into a body'),icon:turn?'Revolve':'Extrude',parts:nothing,accepts:'faces',
  value:turn?{label:t('Angle'),unit:'°',min:.1,max:360,initial:360}:{label:t('Distance'),unit:'mm',min:.01,max:100_000,initial:Math.max(1,Math.round(size/3))},
  fields,connect(next){changed=next;},
  buttons:onFace?[]:[{label:turn?t('Extrude instead'):t('Revolve instead'),run:()=>setTimeout(options.other)}],
  chosen:()=>({edges:[],faces:[]}),state:()=>JSON.stringify([symmetric,axisCurve??'']),
  summary:()=>count>1?t`${count} separate shapes, one body`:'',missing:()=>undefined,tap:()=>undefined,picks:()=>[],
  // Turning, the arrow rides round the axis with the end of the turn; full circle is where it started.
  spots:()=>turn?[{at:round(360),direction:frame.n,on:round}]:[{at:facePoint(frame,middle[0],middle[1]),direction:frame.n}],
  preview:value=>turn?turned(frame,contour,currentAxis(),value):symmetric?facePrismPreview(doc,frame,profile,-value/2,value/2):facePrismPreview(doc,frame,profile,0,value),
  async run(target,_host,value){
   const revOpts=axisCurve?{angle:value,axisCurve}:{angle:value,axisOffset:constructionLines.length?minX:fallbackAxis};
   const chosenFrame=typeof options.sketch==='string'?options.faceFrames?.get(options.sketch):undefined;
   const frames=chosenFrame&&typeof options.sketch==='string'?new Map<string,SketchFaceFrame>([[options.sketch,chosenFrame]]):undefined;
   const commit=()=>{
    if(typeof options.sketch==='string')return turn?target.revolveSketch(options.sketch,revOpts,frames):target.extrudeSketch(options.sketch,{distance:value,symmetric});
    return turn?target.addSketchRevolution(profile,{name:sketch.name,plane,...revOpts},frames):target.addSketchExtrusion(profile,{name:sketch.name,plane,distance:value,symmetric});
   };
   if(frames&&options.faceKernel)return target.withKernel(options.faceKernel,commit);
   return commit();
  },
  failure:error=>({message:error instanceof Error?error.message:String(error),smaller:false}),
 };
}
function turned(frame:ReturnType<typeof sketchPlaneFrame>,contour:readonly (readonly number[])[],axis:RevolveAxis2D,degrees:number):ToolPreview{
 const positions:number[]=[],indices:number[]=[],lines:Vec3[][]=[],steps=Math.max(3,Math.ceil(degrees/10)),n=contour.length;
 for(let i=0;i<=steps;i++){
  const a=degrees*i/steps*Math.PI/180;
  const ring=contour.map(([x,y])=>pointAroundAxis(frame,axis,x,y,a));
  for(const p of ring)positions.push(...p);
  if(!i||i===steps&&degrees<360)lines.push([...ring,ring[0]]);
 }
 for(let i=0;i<steps;i++)for(let j=0;j<n;j++){const a=i*n+j,b=i*n+(j+1)%n;indices.push(a,b,a+n,b,b+n,a+n);}
 return {positions,indices,lines};
}
