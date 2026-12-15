// SPDX-License-Identifier: BSD-3-Clause
// Filament and time estimate (P38): what a slicer would lay down, not the solid volume. Each body is cut into layers;
// per layer the walls follow the outline, the top and bottom skins are solid where the layer differs from the layers
// above and below, and the rest is infill at its density. Weight is the extruded volume times the filament density;
// time adds the paths at effective speeds, at least the cooling time per layer, and a start.
//
// Compared with Bambu Studio 2.09.01 (its command line, Bambu Lab A1, 0.20 mm Standard, PLA Basic, supports off) for
// ten parts (docs/PLAN.md, P38; tests/fixtures/print-estimate): weight from 6.2 % under to 7.0 % over the slicer's; time from 11 % under to 38 %
// over (each part left out of the fit of the speeds once). The range shown is that error. Time is far less certain than
// weight: acceleration, travel, cooling and the printer's own start are not modelled one by one. Original code.
import {t} from './i18n.js';
import type {CadDocument} from './document.js';
import type {CadSession} from './session.js';
import {commandNumber,commandTokens} from './command-arguments.js';
import {printableBodies} from './materials.js';
import type {PrintHost,PrintMesh} from './print-prep.js';

export const PRINT_ESTIMATE_VERSION=1;
export interface PrintEstimateSettings {
 readonly layerMm:number;readonly walls:number;readonly topLayers:number;readonly bottomLayers:number;
 /** Infill density, 0 to 1. */
 readonly infill:number;
 readonly lineMm:number;
 /** Filament density, g/cm³. */
 readonly densityGcm3:number;
 readonly filamentMm:number;
}
/** Bambu Lab A1, 0.20 mm Standard; PLA. */
export const DEFAULT_PRINT_ESTIMATE:Readonly<PrintEstimateSettings>=Object.freeze({layerMm:.2,walls:2,topLayers:5,bottomLayers:3,infill:.15,lineMm:.44,densityGcm3:1.24,filamentMm:1.75});
/** Measured error of the estimate against the slicer (estimate / slicer − 1), smallest and largest of ten parts. */
export const PRINT_ESTIMATE_ERROR=Object.freeze({weight:Object.freeze({under:-.062,over:.070}),time:Object.freeze({under:-.11,over:.38})});
/** Effective speeds (mm/s) of walls, solid skin and infill paths, start (s) and the shortest layer (s, cooling), fitted to the
 * slicer's times for the same ten parts. */
const TIME={startS:135.5,wallMmS:106.5,skinMmS:140.9,infillMmS:239.8,minLayerS:6};

export interface PrintEstimateBody {
 readonly id:string;readonly name:string;
 readonly layers:number;readonly heightMm:number;
 readonly solidMm3:number;readonly extrudedMm3:number;
 readonly wallMm3:number;readonly skinMm3:number;readonly infillMm3:number;
 readonly weightG:number;readonly weightRangeG:readonly [number,number];
 readonly filamentM:number;
 readonly timeS:number;readonly timeRangeS:readonly [number,number];
}
export interface PrintEstimateReport {
 readonly version:typeof PRINT_ESTIMATE_VERSION;readonly settings:PrintEstimateSettings;
 readonly bodies:readonly PrintEstimateBody[];
 readonly total:{readonly weightG:number;readonly weightRangeG:readonly [number,number];readonly filamentM:number;readonly timeS:number;readonly timeRangeS:readonly [number,number]};
 readonly calibration:string;
}

/** Area and outline length of the mesh's section at each layer's middle height. */
export function layerSections(mesh:PrintMesh,layerMm:number):{zMin:number;sections:{area:number;perimeter:number}[]}{
 const P=mesh.positions,I=mesh.indices;let zMin=Infinity,zMax=-Infinity;
 for(let i=2;i<P.length;i+=3){if(P[i]<zMin)zMin=P[i];if(P[i]>zMax)zMax=P[i];}
 const count=Math.max(1,Math.round((zMax-zMin)/layerMm)),step=(zMax-zMin)/count,sections=Array.from({length:count},()=>({area:0,perimeter:0}));
 for(let i=0;i<I.length;i+=3){
  const a=I[i]*3,b=I[i+1]*3,c=I[i+2]*3,pts=[a,b,c],zs=pts.map(p=>P[p+2]);
  const from=Math.max(0,Math.ceil((Math.min(...zs)-zMin)/step-.5)),to=Math.min(count-1,Math.floor((Math.max(...zs)-zMin)/step-.5));
  // The face normal's direction in the plane decides which way the segment runs (outer outlines count, holes subtract).
  const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],wx=P[c]-P[a],wy=P[c+1]-P[a+1],wz=P[c+2]-P[a+2],nx=uy*wz-uz*wy,ny=uz*wx-ux*wz;
  for(let layer=from;layer<=to;layer++){
   const z=zMin+(layer+.5)*step,hits:number[][]=[];
   for(let k=0;k<3;k++){const p=pts[k],q=pts[(k+1)%3],dp=P[p+2]-z,dq=P[q+2]-z;if((dp<0)!==(dq<0)){const s=dp/(dp-dq);hits.push([P[p]+(P[q]-P[p])*s,P[p+1]+(P[q+1]-P[p+1])*s]);}}
   if(hits.length!==2)continue;
   let [p,q]=hits;const dx=q[0]-p[0],dy=q[1]-p[1];if(dx*ny-dy*nx>0)[p,q]=[q,p];
   sections[layer].area+=(p[0]*q[1]-q[0]*p[1])/2;sections[layer].perimeter+=Math.hypot(dx,dy);
  }
 }
 for(const s of sections)s.area=Math.max(0,s.area);
 return {zMin,sections};
}
/** One body's estimate from its evaluated mesh (world millimetres). */
export function estimateBody(mesh:PrintMesh,name:string,settings:PrintEstimateSettings=DEFAULT_PRINT_ESTIMATE):PrintEstimateBody{
 const {sections}=layerSections(mesh,settings.layerMm),h=settings.layerMm,lw=settings.lineMm;
 let wall=0,skin=0,infill=0,time=TIME.startS,solid=0;
 sections.forEach((layer,i)=>{
  // Solid skin: what is not under or over this layer's outline within the top and bottom layers.
  let core=Infinity;for(let k=i-settings.bottomLayers;k<=i+settings.topLayers;k++)core=Math.min(core,k<0||k>=sections.length?0:sections[k].area);
  const wallArea=Math.min(layer.area,layer.perimeter*settings.walls*lw),skinArea=Math.max(0,layer.area-wallArea-Math.max(0,core-wallArea)),infillArea=Math.max(0,layer.area-wallArea-skinArea);
  wall+=wallArea*h;skin+=skinArea*h;infill+=infillArea*settings.infill*h;solid+=layer.area*h;
  // Paths: walls along the outline, skin as lines one width apart; a grid lays its density in two directions.
  const wallPath=layer.perimeter*settings.walls,skinPath=skinArea/lw,infillPath=infillArea*settings.infill*2/lw;
  time+=Math.max(TIME.minLayerS,wallPath/TIME.wallMmS+skinPath/TIME.skinMmS+infillPath/TIME.infillMmS);
 });
 const extruded=wall+skin+infill,weight=extruded*settings.densityGcm3/1000,e=PRINT_ESTIMATE_ERROR;
 return {id:mesh.id,name,layers:sections.length,heightMm:sections.length*h,solidMm3:solid,extrudedMm3:extruded,wallMm3:wall,skinMm3:skin,infillMm3:infill,
  weightG:weight,weightRangeG:[weight/(1+e.weight.over),weight/(1+e.weight.under)],
  filamentM:extruded/(Math.PI*(settings.filamentMm/2)**2)/1000,
  timeS:time,timeRangeS:[time/(1+e.time.over),time/(1+e.time.under)]};
}
export function estimatePrint(doc:CadDocument,meshes:readonly PrintMesh[],bodies:readonly string[],settings:PrintEstimateSettings=DEFAULT_PRINT_ESTIMATE):PrintEstimateReport{
 const wanted=bodies.length?bodies:printableBodies(doc),list=wanted.map(id=>{const mesh=meshes.find(m=>m.id===id);if(!mesh||!mesh.indices.length)throw new Error(t`${doc.nodes[id].name} has no evaluated geometry.`);return estimateBody(mesh,doc.nodes[id].name,settings);});
 const sum=(f:(b:PrintEstimateBody)=>number)=>list.reduce((s,b)=>s+f(b),0);
 // Printed together, the start is paid once.
 const together=Math.max(0,list.length-1)*TIME.startS,time=sum(b=>b.timeS)-together;
 return {version:PRINT_ESTIMATE_VERSION,settings,bodies:list,
  total:{weightG:sum(b=>b.weightG),weightRangeG:[sum(b=>b.weightRangeG[0]),sum(b=>b.weightRangeG[1])],filamentM:sum(b=>b.filamentM),timeS:time,timeRangeS:[time/(1+PRINT_ESTIMATE_ERROR.time.over),time/(1+PRINT_ESTIMATE_ERROR.time.under)]},
  calibration:t('Compared with Bambu Studio 2.09 (Bambu Lab A1, 0.20 mm Standard, 2 walls, 15 % grid infill, PLA) for ten parts: weight 6 % under to 7 % over the slicer, time 11 % under to 38 % over. Time is far less certain than weight: acceleration, travel and cooling are only averaged. Not weighed or timed on a real print; other settings and printers are not calibrated.')};
}

const fmt=(value:number,digits=0)=>String(Number(value.toFixed(digits))+0);
export const formatDuration=(seconds:number)=>{const m=Math.round(seconds/60);return m<60?t`${m} min`:t`${Math.floor(m/60)} h ${m%60} min`;};
export function formatPrintEstimate(report:PrintEstimateReport):string{
 const s=report.settings,lines=[t`Filament and time: ${s.walls} walls, ${fmt(s.infill*100)} % infill, ${fmt(s.layerMm,2)} mm layers, ${s.topLayers} top and ${s.bottomLayers} bottom layers, ${fmt(s.densityGcm3,2)} g/cm³`];
 for(const b of report.bodies)lines.push('  '+t`${b.name}: ${fmt(b.weightG,1)} g (${fmt(b.weightRangeG[0],1)} to ${fmt(b.weightRangeG[1],1)} g), ${fmt(b.filamentM,2)} m, about ${formatDuration(b.timeS)} (${formatDuration(b.timeRangeS[0])} to ${formatDuration(b.timeRangeS[1])}); solid it would be ${fmt(b.solidMm3*s.densityGcm3/1000,1)} g`);
 if(report.bodies.length>1)lines.push(t`Together: ${fmt(report.total.weightG,1)} g (${fmt(report.total.weightRangeG[0],1)} to ${fmt(report.total.weightRangeG[1],1)} g), ${fmt(report.total.filamentM,2)} m, about ${formatDuration(report.total.timeS)} (${formatDuration(report.total.timeRangeS[0])} to ${formatDuration(report.total.timeRangeS[1])}).`);
 lines.push(report.calibration);
 return lines.join('\n');
}
const quote=(value:string)=>/^[A-Za-z0-9_-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
export const ESTIMATE_USAGE='estimate [all|"name"|id ...] [walls <n>] [infill <%>] [layer <mm>] [top <n>] [bottom <n>] [density <g/cm³>]';
export function parseEstimateCommand(session:CadSession,tail:string):{bodies:string[];settings:PrintEstimateSettings;invocation:string}{
 const tokens=commandTokens(tail),doc=session.state.document,keys:Record<string,[keyof PrintEstimateSettings,number,number,boolean]>={walls:['walls',1,10,true],infill:['infill',0,100,false],layer:['layerMm',.04,1,false],top:['topLayers',0,30,true],bottom:['bottomLayers',0,30,true],density:['densityGcm3',.5,10,false]};
 const settings:Record<string,number>={...DEFAULT_PRINT_ESTIMATE},names:string[]=[];
 for(let i=0;i<tokens.length;i++){
  const key=tokens[i].value.toLowerCase(),spec=!tokens[i].quoted?keys[key]:undefined;
  if(spec){
   const token=tokens[++i];if(!token)throw new Error(t`Usage: ${ESTIMATE_USAGE}.`);
   const value=commandNumber(token.value.replace(/%$/,''));
   if(value<spec[1]||value>spec[2]||spec[3]&&!Number.isInteger(value))throw new Error(t`${key} must be ${spec[3]?'a whole number ':''}between ${spec[1]} and ${spec[2]}.`);
   settings[spec[0]]=key==='infill'?value/100:value;
  }else names.push(tokens[i].value);
 }
 const bodies=names.length===1&&names[0].toLowerCase()==='all'?[]:[...new Set(names.map(word=>{
  const matches=doc.roots.includes(word)?[word]:doc.roots.filter(id=>doc.nodes[id].name===word);
  if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${word}`);return matches[0];
 }))];
 if(bodies.some(id=>doc.nodes[id].reference||doc.nodes[id].role==='hole'))throw new Error(t('Reference helpers and hole cutters are not printed.'));
 if(!printableBodies(doc).length)throw new Error(t('The design has no solid bodies to export'));
 const s=settings as unknown as PrintEstimateSettings,changed=Object.entries(keys).filter(([,[k]])=>s[k]!==DEFAULT_PRINT_ESTIMATE[k]).map(([word,[k]])=>`${word} ${word==='infill'?fmt(s[k]*100,2):fmt(s[k],3)}`);
 return {bodies,settings:s,invocation:['estimate',...(bodies.length?bodies.map(id=>quote(doc.nodes[id].name)):['all']),...changed].join(' ')};
}
export async function runEstimateCommand(session:CadSession,host:PrintHost|undefined,parsed:{bodies:readonly string[];settings:PrintEstimateSettings},signal?:AbortSignal):Promise<PrintEstimateReport>{
 if(!host)throw new Error(t('estimate needs evaluated geometry; run it in a host that provides it.'));
 const doc=session.state.document,result=await host.evaluate(doc,signal);
 return estimatePrint(doc,result.bodies,parsed.bodies,parsed.settings);
}
