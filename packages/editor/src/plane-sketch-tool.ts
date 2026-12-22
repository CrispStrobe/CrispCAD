// SPDX-License-Identifier: BSD-3-Clause
// A drawn sketch on a plane pulled up into a body with the arrow, or turned round an axis. What Extrude or cut is for a
// sketch on a face (face-sketch-tool.ts), for the first body of a design.
import {drawingRegions,evaluateSketch,facePoint,sketchPlaneFrame,t} from '@brickwright/cad-core';
import type {CadDocument,FeatureScalar,PlanarSketch,SketchProfile,Vec3} from '@brickwright/cad-core';
import type {BodyParts} from './body-parts.js';
import {facePrismPreview} from './face-sketch-tool.js';
import type {ToolModel} from './tool-session.js';
import type {ToolPreview} from './tool-preview.js';

export interface PlaneSketchToolOptions {
 readonly doc:CadDocument;
 /** A new sketch, or the id of one of the model. */
 readonly sketch:{readonly profile:SketchProfile;readonly name:string;readonly plane:PlanarSketch['plane']}|string;
 readonly turn?:boolean;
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
export function planeSketchTool(options:PlaneSketchToolOptions):ToolModel{
 const {doc,turn=false}=options,sketch=typeof options.sketch==='string'?doc.sketches![options.sketch]:options.sketch,{profile,plane}=sketch,frame=sketchPlaneFrame(doc,plane);
 let symmetric=false,changed=()=>{};
 const wrap=document.createElement('label'),box=document.createElement('input'),text=document.createElement('span');box.type='checkbox';text.textContent=t('Both ways');wrap.className='tool-setting tool-setting-check';wrap.append(box,text);box.onchange=()=>{symmetric=box.checked;changed();};
 const fields=document.createElement('div');fields.className='tool-fields';if(!turn)fields.append(wrap);
 const {contour,islands=[]}=evaluateSketch({version:1,id:'middle',name:'Sketch',plane:'XY',profile},doc),points=[contour,...islands.map(i=>i.contour)].flat(),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const middle:[number,number]=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2],size=Math.min(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)),axis=turn?turningAxis(profile,doc):0;
 const count=profile.kind==='drawing'?drawingRegions(profile).length:1;
 const round=(angle:number)=>{const a=angle*Math.PI/180,r=Math.max(...xs.map(x=>Math.abs(x-axis)));return facePoint(frame,axis+r*Math.cos(a),middle[1],r*Math.sin(a));};
 return {title:turn?t('Revolve'):t('Extrude'),hint:turn?t('Turn the sketch round its axis'):t('Pull the sketch up into a body'),icon:turn?'Revolve':'Extrude',parts:nothing,accepts:'faces',
  value:turn?{label:t('Angle'),unit:'°',min:.1,max:360,initial:360}:{label:t('Distance'),unit:'mm',min:.01,max:100_000,initial:Math.max(1,Math.round(size/3))},
  fields,connect(next){changed=next;},
  buttons:[{label:turn?t('Extrude instead'):t('Revolve instead'),run:()=>setTimeout(options.other)}],
  chosen:()=>({edges:[],faces:[]}),state:()=>String(symmetric),
  summary:()=>count>1?t`${count} separate shapes, one body`:'',missing:()=>undefined,tap:()=>undefined,picks:()=>[],
  // Turning, the arrow rides round the axis with the end of the turn; full circle is where it started.
  spots:()=>turn?[{at:round(360),direction:frame.n,on:round}]:[{at:facePoint(frame,middle[0],middle[1]),direction:frame.n}],
  preview:value=>turn?turned(frame,contour,axis,value):symmetric?facePrismPreview(doc,frame,profile,-value/2,value/2):facePrismPreview(doc,frame,profile,0,value),
  async run(target,_host,value){
   if(typeof options.sketch==='string')return turn?target.revolveSketch(options.sketch,{angle:value,axisOffset:axis}):target.extrudeSketch(options.sketch,{distance:value,symmetric});
   return turn?target.addSketchRevolution(profile,{name:sketch.name,plane,angle:value,axisOffset:axis}):target.addSketchExtrusion(profile,{name:sketch.name,plane,distance:value,symmetric});
  },
  failure:error=>({message:error instanceof Error?error.message:String(error),smaller:false}),
 };
}
function turned(frame:ReturnType<typeof sketchPlaneFrame>,contour:readonly (readonly number[])[],axis:number,degrees:number):ToolPreview{
 const positions:number[]=[],indices:number[]=[],lines:Vec3[][]=[],steps=Math.max(3,Math.ceil(degrees/10)),n=contour.length;
 for(let i=0;i<=steps;i++){const a=degrees*i/steps*Math.PI/180;const ring=contour.map(([x,y])=>{const r=x-axis;return facePoint(frame,axis+r*Math.cos(a),y,r*Math.sin(a));});for(const p of ring)positions.push(...p);if(!i||i===steps&&degrees<360)lines.push([...ring,ring[0]]);}
 for(let i=0;i<steps;i++)for(let j=0;j<n;j++){const a=i*n+j,b=i*n+(j+1)%n;indices.push(a,b,a+n,b,b+n,a+n);}
 return {positions,indices,lines};
}
