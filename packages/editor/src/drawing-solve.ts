// SPDX-License-Identifier: BSD-3-Clause
// Solves drawn sketches in the constraint worker (dart_csp). One question at a time; while one is running, a newer drag
// replaces the one that waits, so that a slow sketch stays under the pointer instead of falling behind it.
import {drawingSolveRequest,drawnValueIn,readDrawingSolution,t} from '@brickwright/cad-core';
import type {CadDocument,DrawingSolution,SketchDrawingProfile,SketchPoint} from '@brickwright/cad-core';

export interface DrawingSolveOptions {readonly targets?:Readonly<Record<string,SketchPoint>>;readonly freedom?:boolean;/** Sketches with the same parts and rules share a key: only places and sizes differ. */readonly key?:string}
export interface DrawingSolver {solve(profile:SketchDrawingProfile,options?:DrawingSolveOptions):Promise<DrawingSolution|undefined>;dispose():void}

export function openDrawingSolver(doc:Pick<CadDocument,'parametric'>):DrawingSolver{
 type Job={profile:SketchDrawingProfile;options:DrawingSolveOptions;resolve:(s:DrawingSolution|undefined)=>void;reject:(e:unknown)=>void};
 const value=drawnValueIn(doc);let worker:Worker|undefined,running:Job|undefined,waiting:Job[]=[],timer:ReturnType<typeof setTimeout>|undefined,closed=false;
 const stop=()=>{worker?.terminate();worker=undefined;};
 const fail=(message:string)=>{stop();clearTimeout(timer);const job=running;running=undefined;job?.reject(new Error(message));next();};
 function start(){
  worker=new Worker(new URL('./outline-constraints.worker.js',import.meta.url),{type:'module'});
  worker.onerror=worker.onmessageerror=()=>fail(t('Could not load the outline constraint solver.'));
  worker.onmessage=({data}:MessageEvent<unknown>)=>{
   clearTimeout(timer);const job=running;running=undefined;if(!job)return;
   if((data as {status?:string}).status==='unavailable'){job.reject(new Error(t('Could not load the outline constraint solver.')));stop();}
   else try{job.resolve(readDrawingSolution(job.profile,data,value));}catch(error){job.reject(error);}
   next();
  };
 }
 function next(){
  if(running||closed)return;const job=waiting.shift();if(!job)return;running=job;
  try{if(!worker)start();timer=setTimeout(()=>fail(t('Solving the sketch took too long. Take away some rules or sizes.')),15000);worker!.postMessage({drawing:drawingSolveRequest(job.profile,value,{...job.options,limit:6000})});}
  catch(error){clearTimeout(timer);running=undefined;job.reject(error);next();}
 }
 return {
  solve(profile,options={}){
   if(!profile.rules?.length&&!options.freedom){
    // Nothing to solve: dragged points go where they are dragged.
    return Promise.resolve({ok:true,profile:options.targets?{...profile,points:{...profile.points,...Object.fromEntries(Object.entries(options.targets).map(([id,p])=>[id,[p[0],p[1]] as SketchPoint]))}}:profile});
   }
   return new Promise((resolve,reject)=>{
    if(options.targets){for(const job of waiting)if(job.options.targets)job.resolve(undefined);waiting=waiting.filter(job=>!job.options.targets);}
    waiting.push({profile,options,resolve,reject});next();
   });
  },
  dispose(){closed=true;clearTimeout(timer);stop();for(const job of [...(running?[running]:[]),...waiting])job.resolve(undefined);running=undefined;waiting=[];},
 };
}
/** One drawn sketch solved in a worker of its own, as parameter edits ask for it. */
export function solveDrawingRequest(request:unknown,signal:AbortSignal):Promise<unknown>{
 return new Promise((resolve,reject)=>{
  signal.throwIfAborted();const worker=new Worker(new URL('./outline-constraints.worker.js',import.meta.url),{type:'module'});
  const end=(run:()=>void)=>{clearTimeout(timer);signal.removeEventListener('abort',abort);worker.terminate();run();},abort=()=>end(()=>reject(signal.reason)),missing=()=>end(()=>reject(new Error(t('Could not load the outline constraint solver.'))));
  const timer=setTimeout(()=>end(()=>reject(new Error(t('Solving the sketch took too long. Take away some rules or sizes.')))),15000);signal.addEventListener('abort',abort,{once:true});
  worker.onerror=worker.onmessageerror=missing;worker.onmessage=({data}:MessageEvent<{status?:string}>)=>data?.status==='unavailable'?missing():end(()=>resolve(data));worker.postMessage({drawing:request});
 });
}
