// SPDX-License-Identifier: BSD-3-Clause
import {parentPort} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {setLocale,t} from '@brickwright/cad-core';
import {createGeometryKernel,repairMesh,checkPrintability,checkManufacturing,checkMechanism,inspectBodies,renderBodies,bookletPdf,materialMeasures,inspectSurfaceBlends,measureDesign} from '@brickwright/cad-geometry';
const kernel=await createGeometryKernel({wasmBinary:readFileSync(fileURLToPath(import.meta.resolve('manifold-3d/manifold.wasm')))});
// Analyses run beside the evaluation so meshes never cross the thread boundary.
const analyses={
 printability:(bodies,options)=>({report:checkPrintability(bodies,options)}),
 inspect:bodies=>({bodies:inspectBodies(bodies)}),
 manufacturing:(bodies,{settings,bodies:ids,exact,exactUnavailable,kernel})=>({report:checkManufacturing({meshes:bodies,bodies:ids,...(exact?{exact}:{}),...(exactUnavailable?{exactUnavailable}:{}),...(kernel?{kernel}:{})},settings)}),
 interference:(bodies,options)=>kernel.interference(bodies,options),
 slice:(bodies,{cut})=>({section:kernel.sliceAssembly({bodies},cut)}),
 section:(bodies,request)=>({report:kernel.probeSections(bodies,request)}),
 measure:(bodies,request)=>({measurement:measureDesign(bodies,request,(list,options)=>kernel.interference(list,options),(body,box)=>kernel.clipBody(body,box))}),
 materials:bodies=>materialMeasures(kernel,bodies),
 blends:(_bodies,{document,exact,bodies:ids,kernel:label,marks})=>({report:inspectSurfaceBlends({document,exact,bodies:ids,...(label?{kernel:label}:{}),marks:!!marks})}),
 mechanism:(bodies,settings,document,result)=>({report:checkMechanism((list,options)=>kernel.interference(list,options),document,result,settings)}),
 bevel:(bodies,{mm,objectIds})=>kernel.bevelFirstLayer(objectIds?.length?bodies.filter(b=>objectIds.includes(b.id)):bodies,mm),
 instructions:(bodies,options,document)=>{const r=bookletPdf(document,bodies,options);return {pdf:Buffer.from(r.pdf).toString('base64'),pages:r.pages};},
 render:(bodies,{objectIds,views,size})=>{
  const selected=objectIds?bodies.filter(b=>objectIds.includes(b.id)&&!b.hole&&b.indices.length):bodies;
  for(const id of objectIds??[])if(!selected.some(b=>b.id===id))throw new Error(t`Unknown body: ${id}`);
  return {views:views.map(view=>({view,png:Buffer.from(renderBodies(selected,view,size)).toString('base64')}))};
 },
};
parentPort.on('message',({id,document,locale,printability,analysis})=>{try{setLocale(locale??'en');
 // Mesh repair works on the mesh it is given, beside the kernel that merges overlapping shells; no model is built.
 if(analysis?.kind==='repair'){const {positions,indices,settings}=analysis.options;parentPort.postMessage({id,result:{repair:repairMesh(positions,indices,{...settings,union:shells=>kernel.unionShells(shells)})}});return;}
 const result=kernel.evaluate(document);
 if(printability)analysis={kind:'printability',options:printability};
 if(analysis){const run=analyses[analysis.kind];if(!run)throw new Error('Unknown analysis');parentPort.postMessage({id,result:run(result.bodies,analysis.options??{},document,result)});return;}
 parentPort.postMessage({id,result},result.bodies.flatMap(b=>[b.positions.buffer,b.indices.buffer]));}catch(error){parentPort.postMessage({id,error:error instanceof Error?error.message:String(error),diagnostic:error?.diagnostic});}});
