// SPDX-License-Identifier: BSD-3-Clause
import {Matrix4,Vector3,Quaternion,Euler} from 'three';
import {stepsFromModel,estimatePrint,identityTransform,createDocument,billOfMaterials,bomCsv,attributedExport,attributionLines,formatSteps,getLocale} from '@brickwright/cad-core';
import {checkPrintability,exportSTL,bookletPdf,meshPieces} from '@brickwright/cad-geometry';
import profiles from '../../packages/editor/vendor/kiri-fdm-profiles.json' with {type:'json'};
import {cavities} from './shells.mjs';
import {requireThat} from './assembly-script.mjs';
import {strToU8,zipSync} from 'fflate';

const suggestions={
 'thin-wall':['Increase the local thickness or reduce the nozzle diameter.','Die Wand lokal verdicken oder den Düsendurchmesser verringern.'],
 'shells':['Inspect internal cavities and disconnected shells before slicing.','Innenräume und getrennte Schalen vor dem Slicen prüfen.'],
 'cavity':['Provide an opening or split the part to remove trapped material.','Eine Öffnung vorsehen oder das Teil trennen, um eingeschlossenes Material zu entfernen.'],
 'open':['Repair open or non-manifold edges.','Offene oder nicht mannigfaltige Kanten reparieren.'],
 'support':['Add supports or split along the marked overhang.','Stützen ergänzen oder am markierten Überhang teilen.'],
 'fit':['Adjust the bore or socket depth to the specified go/no-go diameters.','Bohrung oder Aufnahmetiefe an die angegebenen Grenzmaße anpassen.'],
 'bed':['Split the part or choose a larger bed.','Teil trennen oder ein größeres Druckbett wählen.'],
 'tip':['Increase contact area or use a brim.','Die Auflagefläche vergrößern oder einen Brim verwenden.'],
};

// Test actual access along the declared bore length. A go cylinder must
// enter without cutting material and a no-go cylinder must hit the wall.
function gauge(kernel,body,test){
 const {point,axis,depth,minDiameter,maxDiameter}=test;
 const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
 requireThat(vec(point)&&vec(axis)&&Math.hypot(...axis)>0&&[depth,minDiameter,maxDiameter].every(v=>Number.isFinite(v)&&v>0)&&minDiameter<maxDiameter,'bore-gauge',{test});
 const direction=new Vector3(...axis).normalize();
 const center=new Vector3(...point).addScaledVector(direction,depth/2).toArray();
 const rotation=new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0,0,1),direction),'ZYX').toArray().slice(0,3).map(v=>v*180/Math.PI);
 function hits(diameter){
  const doc=createDocument(),id=body.id==='probe'?'gauge':'probe';
  doc.version=4;doc.roots=[id];
  doc.nodes[id]={id,name:id,kind:'code',color:'#aaaaaa',transform:{...identityTransform(),rotation,position:center},
   program:{version:1,language:'brickwright-cad-script',parameters:{},source:'return cylinder('+diameter/2+','+depth+',96);'}};
  const probe=kernel.evaluate(doc).bodies[0];
  return kernel.interference([body,probe],{minVolumeMm3:1e-5}).interfering.length>0;
 }
 const blocked=hits(minDiameter),oversize=!hits(maxDiameter);
 return {...test,blocked,oversize,passed:!blocked&&!oversize};
}

function orient(body,{axis,deg},turn,at){
 const rot=new Matrix4().makeRotationAxis(new Vector3(...axis).normalize(),deg*Math.PI/180);
 if(turn)rot.premultiply(new Matrix4().makeRotationZ(Math.PI/2));
 const positions=body.positions.slice(),min=new Vector3(Infinity,Infinity,Infinity),max=new Vector3(-Infinity,-Infinity,-Infinity),v=new Vector3();
 for(let i=0;i<positions.length;i+=3){
  v.fromArray(positions,i).applyMatrix4(rot).toArray(positions,i);min.min(v);max.max(v);
 }
 const delta=new Vector3(...at).sub(min);
 for(let i=0;i<positions.length;i+=3)v.fromArray(positions,i).add(delta).toArray(positions,i);
 return {...body,positions,bounds:{min:at,max:max.add(delta).toArray()}};
}

export function manufacture(kernel,doc,geometry,options={}){
 const {printer='prusa-mini',minWall=.8,spacing=3,checks=[],objectIds,nozzle=.4,maxBridge=10,maxOverhang=45}=options;
 const device=Object.hasOwn(profiles,printer)&&profiles[printer].device;
 requireThat(device&&Number.isFinite(minWall)&&minWall>0&&Number.isFinite(spacing)&&spacing>=0,'printer-settings');
 const bed=[device.bedWidth,device.bedDepth,device.maxHeight];
 const bodies=geometry.bodies.filter(b=>!b.hole&&!b.reference&&(!objectIds||objectIds.includes(b.id)));
 requireThat(bodies.length&&(!objectIds||objectIds.every(id=>bodies.some(b=>b.id===id))),'manufacturing-bodies');
 const report=checkPrintability(bodies,{minWallMm:minWall,nozzleMm:nozzle,maxBridgeMm:maxBridge,maxOverhangDeg:maxOverhang,bedSizeMm:{x:bed[0],y:bed[1],z:bed[2]}});
 const byId=new Map(bodies.map(b=>[b.id,b])),plates=[],issues=[],jobs=[],gauges=[];
 function flag(code,body,info={},severity='error'){
  issues.push({code,body,severity,...info,suggestion:suggestions[code][getLocale()==='de'?1:0]});
 }
 for(const test of checks){
  if(objectIds&&!byId.has(test.body)&&geometry.bodies.some(b=>b.id===test.body))continue;
  requireThat(byId.has(test.body),'bore-body',{id:test.body});
  const result=gauge(kernel,byId.get(test.body),test);gauges.push(result);
  if(!result.passed)flag('fit',test.body,result);
 }
 for(const r of report.bodies){
  const body=byId.get(r.id);
  if(!r.topology.watertight){flag('open',r.id);continue;}
  for(const sample of r.minWall.violations)flag('thin-wall',r.id,sample);
  const voids=cavities(body);
  for(const hole of voids)flag('cavity',r.id,hole,'warning');
  if(meshPieces(body)>1+voids.length)flag('shells',r.id);
  const fits=r.orientations?.filter(({sizeMm:{x,y,z}})=>z<=bed[2]&&((x<=bed[0]&&y<=bed[1])||(x<=bed[1]&&y<=bed[0])));
  // The least unsupported area can put a broad thin cover on its edge.
  const fit=fits?.find(o=>!o.tipRisk&&!o.bedContactLow)??fits?.find(o=>!o.tipRisk)??fits?.[0];
  if(!fit){flag('bed',r.id);continue;}
  if(fit.unsupportedRegions)flag('support',r.id,{regions:fit.overhangs,areaMm2:fit.unsupportedAreaMm2},'warning');
  if(fit.tipRisk||fit.bedContactLow)flag('tip',r.id,{},'warning');
  jobs.push({body,fit,area:fit.sizeMm.x*fit.sizeMm.y});
 }
 // Bottom-left packing, testing both quarter turns against every free
 // rectangle corner. Clearances are measured between projected envelopes.
 jobs.sort((a,b)=>b.area-a.area);
 for(const {body,fit} of jobs){
  let choice;
  for(let i=0;i<=plates.length&&!choice;i++){
   const layout=plates[i]?.layout??[];
   const yList=[0,...layout.map(r=>r.y+r.h+spacing)].sort((a,b)=>a-b);
   for(const y of yList){
    for(const turn of [false,true]){
     const {x:dx,y:dy}=fit.sizeMm,w=turn?dy:dx,h=turn?dx:dy;
     if(y+h>bed[1])continue;
     let x=0;
     for(const r of layout.filter(r=>y<r.y+r.h+spacing&&y+h+spacing>r.y).sort((a,b)=>a.x-b.x)){
      if(x+w+spacing<=r.x)break;
      x=Math.max(x,r.x+r.w+spacing);
     }
     if(x+w<=bed[0]&&(!choice||y+h<choice.y+choice.h))choice={plate:i,id:body.id,x,y,w,h,turn,rotation:fit.rotation,buildDirection:fit.buildDirection};
    }
    if(choice)break;
   }
  }
  requireThat(choice,'packing',{id:body.id});
  const {plate,x,y,turn,rotation}=choice;
  plates[plate]??={layout:[],meshes:[]};plates[plate].layout.push(choice);
  plates[plate].meshes.push(orient(body,rotation,turn,[x,y,0]));
 }
 const layouts=plates.map(({layout,meshes})=>({layout,estimate:estimatePrint(doc,meshes,meshes.map(m=>m.id))}));
 const total=Object.fromEntries(['weightG','filamentM','timeS'].map(key=>[key,layouts.reduce((sum,p)=>sum+p.estimate.total[key],0)]));
 return {plates,report:{passed:!issues.some(i=>i.severity==='error'),printer,bed,spacing,issues,gauges,printability:report,layouts,total}};
}

export function kit(doc,geometry,review,options){
 const {report,plates}=review;
 // Keep authored steps intact and never write generated steps into the project.
 if(!doc.instructions?.steps.length){
  let next=0;
  doc={...doc,instructions:stepsFromModel(doc,'body',()=>'kit-'+(++next))};
 }
 requireThat(plates.length&&report.layouts.flatMap(p=>p.layout).length===report.printability.bodies.length,'unprintable-parts',{issues:report.issues});
 const policy=attributedExport(doc,'stl',{rootIds:plates.flatMap(p=>p.meshes.map(m=>m.id)),modificationNotes:options.notes,nonCommercial:options.nonCommercial});
 const bom=billOfMaterials(doc,new Map(geometry.bodies.map(b=>[b.id,b.volume])));
 const entries={'report.json':strToU8(JSON.stringify(report,null,2)),'assembly.txt':strToU8(formatSteps(doc)),'bom.csv':strToU8(bomCsv(bom)),
  'credits.txt':strToU8(attributionLines(policy,options.notes).join('\n'))};
 entries['assembly.pdf']=bookletPdf(doc,geometry.bodies,{locale:getLocale(),dpi:72,nonCommercial:options.nonCommercial}).pdf;
 for(const [i,p] of plates.entries()){
  entries['plate-'+(i+1)+'.stl']=new Uint8Array(exportSTL(p.meshes));
  for(const body of p.meshes){
   const id=body.id.replace(/[^\w-]/g,'_');
   const name='parts/'+(doc.roots.indexOf(body.id)+1)+'-'+id;
   entries[name+'.stl']=new Uint8Array(exportSTL([body]));
   if(doc.nodes[body.id].kind==='code')entries[name+'.cadcode']=strToU8(doc.nodes[body.id].program.source);
  }
 }
 return zipSync(entries,{level:5,mtime:new Date(2020,0,1)});
}
