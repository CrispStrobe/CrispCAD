// SPDX-License-Identifier: BSD-3-Clause
import {FeatureEvaluationError,setLocale,t} from '@brickwright/cad-core';
import type {ExactCommandResult} from '@brickwright/cad-core';
import { createGeometryKernel } from '@brickwright/cad-geometry';
import type { GeometryKernel } from '@brickwright/cad-geometry';
import type {GeometryRequest} from './geometry-client.js';
let kernel: Promise<GeometryKernel> | null = null;
// The exact kernel is a separate, lazily imported chunk with its own 9.4 MB WebAssembly. Only a
// worker that receives an exact request loads it; Manifold-only sessions never fetch it.
/** The message for a kernel failure the kernel cannot recover from (see isFatalExactError). */
const exactFailure=(error:unknown)=>{
  const detail=error instanceof Error?error.message:String(error);
  return /out of memory|bad_alloc|SM_ERR_OUT_OF_MEMORY|Cannot enlarge memory/i.test(detail)
    ?t('The exact kernel ran out of memory for this job, so it was stopped. The model was not changed. Simplify the feature (fewer edges or holes) or run it on a computer.')
    :t`The exact kernel failed and was restarted. The model was not changed. (${detail.split('\n')[0].slice(0,200)})`;
};
let exact:Promise<{module:typeof import('@brickwright/cad-exact');backend:import('@brickwright/cad-exact').ExactBackend}>|null=null;
self.onmessage = async (event: MessageEvent<GeometryRequest>) => {
  const {request,wasmURL}=event.data;
  try {
    setLocale(event.data.locale??'en');
    if('exact' in event.data){
      const started=performance.now();
      // The kernel's memory ceiling (maxMemoryBytes) and its guard for shell-like steps
      // (guardSeconds, derived from the request budget) apply when it loads, once per worker (the
      // first exact request); the client starts a new worker when its limits change. The request
      // budget, ending this worker, stays the real stop for a job the guard does not reach.
      const limits=event.data.exactLimits;
      // Every exact result is checked against the mesh kernel (cad-exact, cross-check.ts), so both load here.
      kernel??=createGeometryKernel({wasmURL});const mesh=kernel;
      exact??=import('@brickwright/cad-exact').then(async module=>({module,backend:await module.createExactBackend({...(limits?module.exactKernelOptions(limits):{}),mesh})})).catch(error=>{exact=null;throw error;});
      const {module,backend}=await exact;
      try{
        // Progress of a long job (STEP import) reaches the client while the kernel keeps working.
        const result:ExactCommandResult=module.runExactRequest(backend,event.data.exact,performance.now()-started,{limits,progress:progress=>self.postMessage({request,progress})});
        self.postMessage({request,result});
      }catch(error){
        // A trap or memory exhaustion leaves the kernel unusable: say so, and the client ends this
        // worker (freeing its memory) and runs the next request in a new one.
        if(!module.isFatalExactError(error))throw error;
        const diagnostic=error&&typeof error==='object'&&'diagnostic' in error?(error as {diagnostic:{message:string}}).diagnostic:undefined;
        const message=exactFailure(error);
        self.postMessage({request,error:message,fatal:true,...(diagnostic?{exactDiagnostic:{...diagnostic,message}}:{})});
      }
      return;
    }
    kernel ??= createGeometryKernel({ wasmURL });
    const ready=await kernel;
    if('meshRepair' in event.data){
      const {repairMesh}=await import('@brickwright/cad-geometry/mesh-repair');
      const {positions,indices,settings}=event.data.meshRepair;
      self.postMessage({request,result:repairMesh(positions,indices,{...settings,union:shells=>ready.unionShells(shells)})});
      return;
    }
    if('offset' in event.data){
      const {sketch,context,distance}=event.data.offset;
      self.postMessage({request,result:ready.offsetSketch(sketch,context,distance)});
      return;
    }
    if('slice' in event.data){
      const {geometry,cut}=event.data.slice;
      self.postMessage({request,result:ready.sliceAssembly(geometry,cut)});
      return;
    }
    if('blends' in event.data){
      const {inspectSurfaceBlends}=await import('@brickwright/cad-geometry/blends');
      const {document,exact,bodies,kernel:label,marks}=event.data.blends;
      self.postMessage({request,result:inspectSurfaceBlends({document,exact,bodies,...(label?{kernel:label}:{}),marks:!!marks})});
      return;
    }
    const plainEvaluate=!event.data.instructions&&!event.data.materials&&!event.data.interference&&!event.data.inspect&&!event.data.measure&&!event.data.sectionProbe&&!event.data.mechanism&&!event.data.manufacturing&&!event.data.printability&&!event.data.slicePrint&&!event.data.firstLayerBevelMm;
    const skipBodies=plainEvaluate&&event.data.skipBodies?.length?new Set(event.data.skipBodies):undefined;
    const result=ready.evaluate(event.data.document,skipBodies?{skipBodies}:undefined);
    if(event.data.instructions){
      const {bookletPdf}=await import('@brickwright/cad-geometry/instructions');
      const booklet=bookletPdf(event.data.document,result.bodies,{...event.data.instructions,progress:(done,total)=>self.postMessage({request,progress:{phase:'body',done,total}})});
      self.postMessage({request,result:{pdf:booklet.pdf,pages:booklet.pages}},{transfer:[booklet.pdf.buffer]});
      return;
    }
    if(event.data.materials){
      const {materialMeasures}=await import('@brickwright/cad-geometry/materials');
      self.postMessage({request,result:materialMeasures(ready,result.bodies)});
      return;
    }
    if(event.data.interference?.motions){
      const {overlapsInPose}=await import('@brickwright/cad-geometry/mechanism');
      self.postMessage({request,result:overlapsInPose((bodies,options)=>ready.interference(bodies,options),event.data.document,result,event.data.interference.motions)});
      return;
    }
    if(event.data.interference){
      self.postMessage({request,result:ready.interference(result.bodies,event.data.interference)});
      return;
    }
    if(event.data.inspect){
      const {inspectBodies}=await import('@brickwright/cad-geometry/inspect');
      self.postMessage({request,result:inspectBodies(result.bodies)});
      return;
    }
    if(event.data.measure){
      const {measureDesign}=await import('@brickwright/cad-geometry/design-measure');
      self.postMessage({request,result:measureDesign(result.bodies,event.data.measure,(bodies,options)=>ready.interference(bodies,options),(body,box)=>ready.clipBody(body,box))});
      return;
    }
    if(event.data.sectionProbe){
      self.postMessage({request,result:ready.probeSections(result.bodies,event.data.sectionProbe)});
      return;
    }
    if(event.data.mechanism){
      const {checkMechanism}=await import('@brickwright/cad-geometry/mechanism');
      self.postMessage({request,result:checkMechanism((bodies,options)=>ready.interference(bodies,options),event.data.document,result,event.data.mechanism)});
      return;
    }
    if(event.data.manufacturing){
      const {checkManufacturing}=await import('@brickwright/cad-geometry/manufacturing');
      const {settings,bodies,exact,exactUnavailable,kernel}=event.data.manufacturing;
      self.postMessage({request,result:checkManufacturing({meshes:result.bodies,bodies,...(exact?{exact}:{}),...(exactUnavailable?{exactUnavailable}:{}),...(kernel?{kernel}:{})},settings)});
      return;
    }
    if(event.data.printability){
      const {checkPrintability}=await import('@brickwright/cad-geometry/printability');
      self.postMessage({request,result:checkPrintability(result.bodies,event.data.printability)});
      return;
    }
    if(event.data.slicePrint){
      const sliced=event.data.slicePrint.engine==='kiri'
        ? await (await import('./kiri-slicer.js')).sliceBodiesWithKiri(result.bodies,event.data.slicePrint)
        : ready.sliceForPrint(result.bodies,event.data.slicePrint);
      const transfer=sliced.layers.flatMap(l=>[l.segments.buffer,l.roles.buffer]);
      self.postMessage({request,result:sliced},{transfer});
      return;
    }
    // An export with a first-layer bevel (P29): the solids' lowest millimetres bevelled inward.
    if(event.data.firstLayerBevelMm){const {bodies}=ready.bevelFirstLayer(result.bodies,event.data.firstLayerBevelMm);const bevelled={...result,bodies};self.postMessage({request,result:bevelled});return;}
    self.postMessage({ request, result }, { transfer: result.bodies.flatMap(b => b.reused ? [] : [b.positions.buffer, b.indices.buffer]) });
  } catch (error) {
    const diagnostic=error instanceof FeatureEvaluationError?error.diagnostic:error&&typeof error==='object'&&'diagnostic' in error?(error as {diagnostic:unknown}).diagnostic:undefined;
    self.postMessage({ request, error: error instanceof Error ? error.message : String(error), ...(error instanceof FeatureEvaluationError?{diagnostic}:diagnostic?{exactDiagnostic:diagnostic}:{}) });
  }
};
