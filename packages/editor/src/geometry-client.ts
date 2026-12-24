// SPDX-License-Identifier: BSD-3-Clause
import {bodyShapeKey,FeatureEvaluationError,getLocale,t} from '@brickwright/cad-core';
import type {MeshRepairOptions,MeshRepairResult,MechanismReport,MechanismSettings,FeatureDiagnostic,ExactCommandRequest,ExactCommandResult,ExactCommandHost,ExactProgress,ExactDrawingData,ManufacturingReport,ManufacturingSettings,MaterialOverlap,MaterialVolume,SurfaceBlendReport,SectionProbeReport,SectionProbeRequest,DesignMeasureRequest,DesignMeasurement} from '@brickwright/cad-core';
import type { CadDocument,PlanarSketch,SketchProfile } from '@brickwright/cad-core';
import type { AssemblyCut,AssemblySection,BodyInspection,BodyMesh,FdmSliceResult,FdmSliceSettings,GeometryResult,PrintabilityReport,PrintabilitySettings } from '@brickwright/cad-geometry';
import {EXACT_LIMITS_TABLET,resolveExactLimits} from '@brickwright/cad-exact/limits';
import type {ExactLimits} from '@brickwright/cad-exact/limits';
/** A timed-out/crashed kernel is discarded; the next edit starts a fresh worker. */
type OffsetRequest={offset:{sketch:PlanarSketch;context:Pick<CadDocument,'parametric'>;distance:number}};
type SliceRequest={slice:{geometry:GeometryResult;cut:AssemblyCut}};
/** Mesh repair (P27): the mesh itself, beside the kernel that merges overlapping shells; no model is built. */
type MeshRepairRequest={meshRepair:{positions:number[];indices:number[];settings:MeshRepairOptions}};
type ExactRequest={exact:{operation:ExactCommandRequest['operation'];document:CadDocument;bodies:string[];step?:ExactCommandRequest['step'];freeform?:ExactCommandRequest['freeform']}};
/** The manufacturing check: the meshes are evaluated in the worker, the exact data comes with the request. */
export type ManufacturingRequest={settings:ManufacturingSettings;bodies:string[];exact?:ExactDrawingData;exactUnavailable?:string;kernel?:string};
/** The surface-blend inspection: the analysis of exact data, in the worker (no meshes are evaluated). */
export type SurfaceBlendWorkerRequest={blends:{document:CadDocument;exact:ExactDrawingData;bodies:string[];kernel?:string;marks?:boolean}};
/** The multi-material inspection's measures: volumes and overlaps of the evaluated meshes. */
export type MaterialMeasures={volumes:MaterialVolume[];overlaps?:MaterialOverlap[]};
/** Static interference of the evaluated solids (Manifold), as cad_check_interference reports it. */
export type InterferenceOptions={minVolumeMm3?:number;clearanceMm?:number;includeReferences?:boolean};
export type InterferenceReport={interfering:{a:string;b:string;volumeMm3:number;boundsMm?:{min:number[];max:number[]};triangles?:number[];depthMm?:number}[];closerThanClearance:{a:string;b:string;gapMm:number}[]};
type GeometryPayload={document:CadDocument;skipBodies?:readonly string[];instructions?:BookletWorkerOptions;firstLayerBevelMm?:number;printability?:Partial<PrintabilitySettings>;slicePrint?:Partial<FdmSliceSettings>;manufacturing?:ManufacturingRequest;materials?:true;mechanism?:MechanismSettings;interference?:InterferenceOptions&{motions?:Readonly<Record<string,readonly number[]>>};inspect?:true;sectionProbe?:SectionProbeRequest;measure?:DesignMeasureRequest}|OffsetRequest|SliceRequest|MeshRepairRequest|ExactRequest|SurfaceBlendWorkerRequest;
/** The booklet's settings as the worker gets them (BookletOptions without its callbacks). */
export type BookletWorkerOptions={locale?:'en'|'de';paper?:'a4'|'a5'|'letter';background?:'blue'|'white';dpi?:number;stepsPerPage?:1|2|'auto';title?:string;nonCommercial?:boolean};
export interface BookletWorkerResult {pdf:Uint8Array;pages:number}
export type GeometryRequest=GeometryPayload&{request:number;wasmURL:string;locale:string;exactLimits?:ExactLimits};
type WorkerResult=BookletWorkerResult|MeshRepairResult|GeometryResult|SketchProfile|AssemblySection|PrintabilityReport|FdmSliceResult|ManufacturingReport|MechanismReport|ExactCommandResult|SurfaceBlendReport|MaterialMeasures|InterferenceReport|BodyInspection[]|SectionProbeReport|DesignMeasurement;
/** An exact-kernel failure with the body and feature it names (see @brickwright/cad-exact). */
export class ExactCommandError extends Error {
  constructor(message:string,readonly diagnostic?:{code:string;bodyId:string;nodeId:string;feature:string;message:string}){super(message);this.name='ExactCommandError';}
}
/** First exact request: load + compile 9.4 MB of WebAssembly, then the request itself. The
 * editor's default (EXACT_LIMITS_TABLET.requestTimeoutMs); hosts change it with `exactLimits`. */
export const EXACT_TIMEOUT_MS=EXACT_LIMITS_TABLET.requestTimeoutMs;
/** What the exact worker is doing, for a busy indicator with a Cancel button. */
export interface ExactActivity {readonly busy:boolean;readonly operation?:ExactCommandRequest['operation'];readonly since?:number;
  /** How far the running job has got, when it reports it (STEP import). */
  readonly progress?:ExactProgress}
export interface GeometryClientOptions {
  /**
   * Runs exact requests when the exact worker cannot start (no `Worker`, a constructor that throws,
   * or a worker script that fails before answering). It runs the kernel on the calling thread, so
   * a slow fillet blocks the UI for its duration; it is the last resort, not a second path. Hosts
   * pass e.g. `{run:(r,s)=>import('@brickwright/cad-exact').then(m=>m.createInThreadExactHost({limits}).run(r,s))}`.
   * Without it, those requests fail with the worker's error, as before.
   */
  exactFallback?: ExactCommandHost;
  /**
   * How much one exact job may take (see `@brickwright/cad-exact/limits`): pre-flight refusal of
   * fillets/chamfers/shells that touch too many edges or faces, a ceiling for the kernel's memory,
   * recycling the worker after a job that grew it, and the request timeout. Missing fields come
   * from EXACT_LIMITS_TABLET (iPad-safe); desktop hosts may pass EXACT_LIMITS_DESKTOP.
   */
  exactLimits?: Partial<ExactLimits>;
}
export function createGeometryClient(wasmURL: string, createWorker?: () => Worker, options: GeometryClientOptions = {}) {
  let disposed = false,sequence=0;
  const exactLimits=resolveExactLimits(options.exactLimits);
  // Manifold and the exact kernel run in separate instances of the same worker script, so a
  // cancelled or timed-out exact request never discards the Manifold evaluator, and the exact
  // kernel's memory (64 MiB at rest, never shrinking) is released by terminating its worker.
  interface ChannelOptions {
    timeoutMs:number;timeoutMessage:()=>string;fallback?:ExactCommandHost;extra?:Record<string,unknown>;
    /** After a result: whether the worker should be discarded once idle (memory grew too much). */
    recycleAfter?:(result:WorkerResult)=>boolean;
    /** A running request reported progress (the request stays pending). */
    onProgress?:(payload:GeometryPayload,progress:ExactProgress)=>void;
    onActivity?:(pending:readonly GeometryPayload[])=>void;
  }
  function channel({timeoutMs,timeoutMessage,fallback,extra={},recycleAfter,onActivity,onProgress}:ChannelOptions){
    let worker: Worker | null = null, answered = false, inThread = false, recycle = false;
    type Pending = { resolve: (r: WorkerResult) => void; reject: (e: Error) => void; timer?: ReturnType<typeof setTimeout>; payload: GeometryPayload; signal?: AbortSignal };
    const pending = new Map<number, Pending>();
    const activity=()=>onActivity?.([...pending.values()].map(p=>p.payload));
    const discard=()=>{worker?.terminate(); worker = null; recycle = false;};
    const fail = (error: Error) => {
      discard();
      for (const p of pending.values()) { clearTimeout(p.timer); p.reject(error); } pending.clear();
      activity();
    };
    // The worker could not start: run what is waiting, and every later request, through the
    // fallback. Only for the exact channel, and only before the worker ever answered.
    const useFallback = () => {
      if (!fallback || answered) return false;
      inThread = true; discard();
      const waiting = [...pending.values()]; pending.clear();
      for (const p of waiting) { clearTimeout(p.timer); runFallback(p.payload, p.signal).then(p.resolve, p.reject); }
      activity();
      return true;
    };
    const runFallback = (payload: GeometryPayload, signal?: AbortSignal): Promise<WorkerResult> => {
      if (!('exact' in payload)) return Promise.reject(new Error(t('Geometry worker failed')));
      return fallback!.run(payload.exact, signal);
    };
    const post=(request:number,payload:GeometryPayload)=>ensure().postMessage({ ...payload, ...extra, request, wasmURL,locale:getLocale() });
    const ensure = () => {
      if (worker) return worker;
      if (!createWorker && typeof Worker === 'undefined') throw new Error(t('Geometry worker failed'));
      const created = createWorker ? createWorker() : new Worker(new URL('./geometry.worker.js', import.meta.url), { type: 'module' });
      worker = created;
      created.onmessage = e => {
        if (worker !== created) return;
        answered = true;
        const data = e.data as { request: number; result?: WorkerResult; error?: string; fatal?: boolean; diagnostic?:FeatureDiagnostic; exactDiagnostic?:ExactCommandError['diagnostic']; progress?:ExactProgress }; const request = pending.get(data.request);
        if (!request) return;
        if (data.progress) { onProgress?.(request.payload, data.progress); return; }
        pending.delete(data.request); clearTimeout(request.timer);
        if (data.fatal) {
          // The kernel in this worker is unusable (a trap or memory exhaustion): end the worker,
          // which frees its memory, and run whatever was queued behind this request in a new one.
          discard();
          for (const [id, p] of pending) { try { post(id, p.payload); } catch (error) { p.reject(error instanceof Error ? error : new Error(String(error))); pending.delete(id); } }
        } else if (!data.error && recycleAfter?.(data.result!)) recycle = true;
        if (data.error) request.reject(data.diagnostic?new FeatureEvaluationError(data.diagnostic):data.exactDiagnostic?new ExactCommandError(data.error,data.exactDiagnostic):new Error(data.error)); else request.resolve(data.result!);
        // A job left the kernel's memory high: once nothing else waits on it, end the worker so the
        // memory returns to the page; the next request starts a fresh one (lazily, as the first).
        if (recycle && !pending.size) discard();
        activity();
      };
      created.onerror = event => { if (worker === created && !useFallback()) fail(new Error(event.message || t('Geometry worker failed'))); };
      return created;
    };
    function send<R extends WorkerResult>(payload:GeometryPayload,signal?:AbortSignal):Promise<R>{
      if (disposed) return Promise.reject(new Error(t('Editor was disposed')));
      if(signal?.aborted)return Promise.reject(new Error(t('Request cancelled')));
      if (inThread) return runFallback(payload, signal) as Promise<R>;
      const request = ++sequence;
      return new Promise((resolve, reject) => {
        const abort=()=>fail(new Error(t('Request cancelled')));
        const done=()=>signal?.removeEventListener('abort',abort);
        // A non-finite budget (EXACT_LIMITS_NONE) means no timer: setTimeout would fire at once.
        const timer = Number.isFinite(timeoutMs) ? setTimeout(() => fail(new Error(timeoutMessage())), timeoutMs) : undefined;
        pending.set(request, { resolve:result=>{done();resolve(result as R);}, reject:error=>{done();reject(error);}, timer, payload, signal });
        signal?.addEventListener('abort',abort,{once:true});
        activity();
        try { post(request, payload); } catch (e) { if (!useFallback()) fail(e instanceof Error ? e : new Error(String(e))); }
      });
    }
    return {send,fail};
  }
  const geometry=channel({timeoutMs:30000,timeoutMessage:()=>t('Geometry exceeded 30 seconds. Simplify the edit or Undo.')});
  // Building instruction booklets draw every page in a worker of their own, so the model stays editable meanwhile.
  let bookletProgress:((done:number,total:number)=>void)|undefined;
  const booklets=channel({timeoutMs:600000,timeoutMessage:()=>t('The booklet took more than 10 minutes, so it was stopped.'),onProgress:(_payload,progress)=>bookletProgress?.(progress.done,progress.total)});
  const activityListeners=new Set<(activity:ExactActivity)=>void>();
  let activityState:ExactActivity={busy:false};
  const exact=channel({
    timeoutMs:exactLimits.requestTimeoutMs,
    timeoutMessage:()=>t`The exact kernel did not finish within ${Math.round(exactLimits.requestTimeoutMs/1000)} seconds, so it was stopped. The model was not changed.`,
    fallback:options.exactFallback,
    extra:{exactLimits},
    recycleAfter:result=>'timing' in result&&!!result.timing&&result.timing.memoryBytes>exactLimits.recycleAboveBytes,
    onActivity:waiting=>{
      const first=waiting[0];
      const next:ExactActivity=first&&'exact' in first?{busy:true,operation:first.exact.operation,since:activityState.busy?activityState.since:Date.now()}:{busy:false};
      if(next.busy===activityState.busy&&next.operation===activityState.operation)return;
      activityState=next;for(const listener of activityListeners)listener(next);
    },
    onProgress:(payload,progress)=>{
      if(!activityState.busy||!('exact' in payload)||payload.exact.operation!==activityState.operation)return;
      activityState={...activityState,progress};for(const listener of activityListeners)listener(activityState);
    },
  });
  const exactHost:ExactCommandHost={
    run(request,signal){
      return exact.send<ExactCommandResult>({exact:{operation:request.operation,document:request.document,bodies:[...request.bodies],...(request.step?{step:{name:request.step.name,bytes:request.step.bytes}}:{}),...(request.faceMesh?{faceMesh:true}:{}),...(request.flat?{flat:{...request.flat}}:{}),...(request.freeform?{freeform:request.freeform}:{}),...(request.curve?{curve:request.curve}:{})}},signal);
    },
  };
  const LAST_BODIES_MAX=128;
  const lastBodies=new Map<string,{key:string;body:BodyMesh}>();
  const bodyEvalKey=(doc:CadDocument,id:string):string|undefined=>{
    const node=doc.nodes[id];
    if(!node||(node.kind==='mesh'&&node.surface))return undefined;
    const tr=node.transform;
    return `${bodyShapeKey(doc,id)}\0${node.name}\0${node.color}\0${node.role??''}\0${node.reference?1:0}\0${tr.position[0]},${tr.position[1]},${tr.position[2]}\0${tr.rotation[0]},${tr.rotation[1]},${tr.rotation[2]}`;
  };
  const rememberBodies=(doc:CadDocument,bodies:readonly BodyMesh[],keys?:ReadonlyMap<string,string>)=>{
    for(const body of bodies){
      if(body.reused||body.sheet||body.openEdges?.length)continue;
      const key=keys?.get(body.id)??bodyEvalKey(doc,body.id);
      if(!key)continue;
      lastBodies.delete(body.id);
      lastBodies.set(body.id,{key,body});
      if(lastBodies.size>LAST_BODIES_MAX)lastBodies.delete(lastBodies.keys().next().value!);
    }
  };
  return {
    primeBodies(document:CadDocument,result:GeometryResult){rememberBodies(document,result.bodies);},
    async evaluate(document:CadDocument){
      const keys=new Map<string,string>();
      const skipBodies:string[]=[];
      const reusable=new Map<string,BodyMesh>();
      for(const id of document.roots){
        const key=bodyEvalKey(document,id);
        if(!key)continue;
        keys.set(id,key);
        const cached=lastBodies.get(id);
        if(cached&&cached.key===key){skipBodies.push(id);reusable.set(id,cached.body);}
      }
      const raw=await geometry.send<GeometryResult>(skipBodies.length?{document,skipBodies}:{document});
      let bodies=raw.bodies;
      if(skipBodies.length&&raw.bodies.some(b=>b.reused)){
        bodies=raw.bodies.map(b=>b.reused?reusable.get(b.id)!:b);
        const solids=bodies.filter(b=>!b.reference&&!b.hole);
        const merged:GeometryResult={...raw,bodies,volume:solids.reduce((s,b)=>s+b.volume,0),triangles:solids.reduce((s,b)=>s+b.indices.length/3,0)};
        rememberBodies(document,bodies,keys);
        return merged;
      }
      rememberBodies(document,bodies,keys);
      return raw;
    },
    /** The model for a print export: each solid's lowest `mm` bevelled inward at 45° (P29). */
    evaluateBevelled(document:CadDocument,mm:number){return geometry.send<GeometryResult>({document,firstLayerBevelMm:mm});},
    sliceAssembly(geometry_:GeometryResult,cut:AssemblyCut){return geometry.send<AssemblySection>({slice:{geometry:geometry_,cut}});},
    /** Repair of one mesh (P27), in the worker beside Manifold. */
    repairMesh(mesh:{readonly positions:readonly number[];readonly indices:readonly number[]},settings:MeshRepairOptions={},signal?:AbortSignal){
      return geometry.send<MeshRepairResult>({meshRepair:{positions:[...mesh.positions],indices:[...mesh.indices],settings:{...settings}}},signal);
    },
    offsetSketch(sketch:PlanarSketch,context:Pick<CadDocument,'parametric'>,distance:number){
      return geometry.send<SketchProfile>({offset:{sketch,context,distance}});
    },
    /** Evaluate and screen in the worker without transferring meshes to the UI. */
    checkPrintability(document:CadDocument,settings:Partial<PrintabilitySettings>={}){
      return geometry.send<PrintabilityReport>({document,printability:settings});
    },
    /** Clean-room FDM G-code slicer (PLAN.md P42), in the worker with Manifold CrossSection. */
    sliceForPrint(document:CadDocument,settings:Partial<FdmSliceSettings>={},signal?:AbortSignal){
      return geometry.send<FdmSliceResult>({document,slicePrint:settings},signal);
    },
    /** The manufacturing check, in the worker (meshes stay there); exact data, if any, is passed in. */
    checkManufacturing(document:CadDocument,request:ManufacturingRequest,signal?:AbortSignal){
      return geometry.send<ManufacturingReport>({document,manufacturing:request},signal);
    },
    /** Volumes and overlaps of the evaluated bodies, for the materials report (meshes stay in the worker). */
    materialMeasures(document:CadDocument,signal?:AbortSignal){
      return geometry.send<MaterialMeasures>({document,materials:true},signal);
    },
    /** The surface-blend analysis of exact data, in the worker. */
    inspectBlends(request:SurfaceBlendWorkerRequest['blends'],signal?:AbortSignal){
      return geometry.send<SurfaceBlendReport>({blends:request},signal);
    },
    /** Static interference of the solids, in the worker (meshes stay there): overlaps and, with a clearance, near pairs. */
    checkInterference(document:CadDocument,options:InterferenceOptions,signal?:AbortSignal){
      return geometry.send<InterferenceReport>({document,interference:options},signal);
    },
    /** What pairs of bodies share with the bodies moved as shown (a joint on its slider). */
    overlapsInPose(document:CadDocument,motions:ReadonlyMap<string,readonly number[]>){
      return geometry.send<InterferenceReport>({document,interference:{motions:Object.fromEntries(motions)}});
    },
    /** The building instructions booklet as a PDF (geometry package's bookletPdf), drawn in its own worker. */
    async instructions(document:CadDocument,options:BookletWorkerOptions,progress?:(done:number,total:number)=>void,signal?:AbortSignal){
      bookletProgress=progress;
      try{return await booklets.send<BookletWorkerResult>({document,instructions:options},signal);}finally{bookletProgress=undefined;}
    },
    /** Mesh measures of the evaluated bodies (volume, area, bounds, topology), without the exact kernel. */
    inspectMeshes(document:CadDocument,signal?:AbortSignal){
      return geometry.send<BodyInspection[]>({document,inspect:true},signal);
    },
    /** The section probe: the bodies cut at a plane (and a stack scan), in the worker. */
    /** Volume, area and bounds per body, and the asked checks (parameter sweep, revision diff). */
    measureDesign(document:CadDocument,request:DesignMeasureRequest,signal?:AbortSignal){
      return geometry.send<DesignMeasurement>({document,measure:request},signal);
    },
    probeSections(document:CadDocument,request:SectionProbeRequest,signal?:AbortSignal){
      return geometry.send<SectionProbeReport>({document,sectionProbe:request},signal);
    },
    /** The mechanism check (Phase 6.4): sweeps a joint in the worker with Manifold. */
    checkMechanism(document:CadDocument,settings:MechanismSettings,signal?:AbortSignal){
      return geometry.send<MechanismReport>({document,mechanism:settings},signal);
    },
    /** Exact-kernel requests (`export step`, `measure exact`); the kernel loads on first use. */
    exact:exactHost,
    /** Stop a running exact request and release the exact kernel's memory. */
    cancelExact(){exact.fail(new Error(t('Request cancelled')));},
    /** The limits exact jobs run under (resolved from GeometryClientOptions.exactLimits). */
    exactLimits,
    /** Whether an exact request is running or waiting. */
    get exactActivity(){return activityState;},
    /** Called whenever exact requests start or all finish; returns an unsubscribe function. */
    onExactActivity(listener:(activity:ExactActivity)=>void){activityListeners.add(listener);return()=>{activityListeners.delete(listener);};},
    dispose() { disposed = true; lastBodies.clear(); geometry.fail(new Error(t('Editor was disposed')));booklets.fail(new Error(t('Editor was disposed'))); exact.fail(new Error(t('Editor was disposed'))); activityListeners.clear(); },
  };
}
