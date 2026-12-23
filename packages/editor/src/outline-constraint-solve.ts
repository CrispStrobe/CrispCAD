// SPDX-License-Identifier: BSD-3-Clause
import {isSketchPoint,outlineSatisfiesRelations,t} from '@brickwright/cad-core';
import {solveDrawingRequest} from './drawing-solve.js';
import type {OutlineDragTarget,OutlineRule,OutlineSolveRequest,SketchPoint} from '@brickwright/cad-core';
export type {OutlineDragTarget,OutlineSolveRequest} from '@brickwright/cad-core';

export type OutlineConstraint=OutlineRule<number,number>;
export type OutlineSolveResult={points:SketchPoint[];degrees:number|null};

/** A relation in words, as the constraint list names it: "Length, segment 2–3". */
function describeRelation(request:OutlineSolveRequest,index:number):string{
 const rule=request.constraints[index] as {kind?:string;edge?:number;other?:number;point?:number;otherPoint?:number;axis?:number}|undefined,count=request.points.length;
 const kinds:Record<string,string>={horizontal:t('Horizontal'),vertical:t('Vertical'),length:t('Length'),parallel:t('Parallel'),perpendicular:t('Perpendicular'),equal:t('Equal lengths'),angle:t('Angle'),concentric:t('Concentric'),midpoint:t('Midpoint'),symmetric:t('Symmetric')};
 if(!rule)return t`Constraint ${index+1}`;
 const segment=(edge:number)=>t`Segment ${edge+1}–${(edge+1)%count+1}`;
 const point=(pt:number)=>t`Point ${pt+1}`;
 if(rule.kind==='midpoint'&&typeof rule.point==='number'&&typeof rule.edge==='number')return [kinds.midpoint,point(rule.point),segment(rule.edge)].join(', ');
 if(rule.kind==='symmetric'&&typeof rule.point==='number'&&typeof rule.otherPoint==='number'&&typeof rule.axis==='number')return [kinds.symmetric,point(rule.point),point(rule.otherPoint),segment(rule.axis)].join(', ');
 if(typeof rule.edge!=='number')return t`Constraint ${index+1}`;
 return [kinds[rule.kind??'']??rule.kind,segment(rule.edge),...(typeof rule.other==='number'?[segment(rule.other)]:[])].join(', ');
}
/** Why the solver refused (P18): too large, a length/angle below its minimum, or the relations that do not hold together. */
export function solveRefusal(request:OutlineSolveRequest,result:{status?:string;relations?:unknown;relation?:unknown}):string{
 if(result.status==='too-large')return t`An outline can have up to 32 points and 48 constraints; this one has ${request.points.length} points and ${request.constraints.length} constraints. Use fewer constraints or split the outline.`;
 const index=(value:unknown)=>Number.isInteger(value)&&(value as number)>=0&&(value as number)<request.constraints.length;
 if(result.status==='below-minimum'&&index(result.relation)){
  const rule=request.constraints[result.relation as number];
  return rule.kind==='angle'?t`${describeRelation(request,result.relation as number)}: angles must lie between 0.01 and 179.99°.`:t`${describeRelation(request,result.relation as number)}: lengths start at 0.01 mm.`;
 }
 const relations=Array.isArray(result.relations)?result.relations.filter(index) as number[]:[];
 if(relations.length>1)return t`These constraints do not hold together: ${relations.map(i=>describeRelation(request,i)).join('; ')}. Change or remove one of them.`;
 if(relations.length===1)return t`This constraint cannot hold with the others: ${describeRelation(request,relations[0])}. Change or remove it.`;
 return t('Could not solve these outline constraints. Check dimensions and segment choices.');
}

export function verifyOutlineSolve(request:OutlineSolveRequest,response:unknown):OutlineSolveResult{
 const result=response as {status?:string;points?:SketchPoint[];degrees?:number|null;relations?:unknown;relation?:unknown};
 if(result?.status==='unavailable')throw new Error(t('Could not load the outline constraint solver.'));
 if(result?.status!=='solved')throw new Error(solveRefusal(request,result));
 const {points:raw,degrees}=result;
 const count=request.points.length;
 if(!Array.isArray(raw)||raw.length!==count||!raw.every(isSketchPoint)||
  degrees!==null&&(typeof degrees!=='number'||!Number.isInteger(degrees)||degrees<0||degrees>2*(count-1))||
  raw[0].some((value,axis)=>value!==request.points[0][axis])){
  throw new Error(t('The solver returned invalid outline points.'));
 }
 const points=raw.map(([x,y],index):SketchPoint=>index===0?[x,y]:[Number(x.toFixed(9))||0,Number(y.toFixed(9))||0]);
 if(!outlineSatisfiesRelations(request,points))throw new Error(t('The solved outline did not meet every constraint.'));
 return {points,degrees};
}

/** A gesture reuses one worker. Calls are sequential, including dependent region loops. */
export function openOutlineSolver(signal:AbortSignal){
 signal.throwIfAborted();
 const worker=new Worker(new URL('./outline-constraints.worker.js',import.meta.url),{type:'module'});
 let closed=false;
 let pending:{timer:ReturnType<typeof setTimeout>; request:OutlineSolveRequest;
  resolve:(result:OutlineSolveResult)=>void; reject:(reason:unknown)=>void}|undefined;
 const take=()=>{
  const result=pending;
  pending=undefined;
  if(result)clearTimeout(result.timer);
  return result;
 };
 const close=(reason:unknown=new DOMException('Solver closed','AbortError'))=>{
  if(closed)return;
  closed=true;
  signal.removeEventListener('abort',abort);
  worker.terminate();
  take()?.reject(reason);
 };
 const abort=()=>close(signal.reason);
 signal.addEventListener('abort',abort,{once:true});
 worker.onerror=worker.onmessageerror=()=>close(new Error(t('Could not load the outline constraint solver.')));
 worker.onmessage=({data}:MessageEvent<unknown>)=>{
  const call=take();
  if(!call)return;
  try{call.resolve(verifyOutlineSolve(call.request,data));}
  catch(error){call.reject(error);}
 };
 return {
  close,
  solve(request:OutlineSolveRequest,target?:OutlineDragTarget):Promise<OutlineSolveResult>{
   return new Promise((resolve,reject)=>{
    if(closed||pending){reject(new Error(t('Could not load the outline constraint solver.')));return;}
    const timer=setTimeout(()=>close(new Error(t('The outline solve took too long. Try fewer constraints.'))),10000);
    pending={timer,request,resolve,reject};
    try{worker.postMessage(target?{...request,target}:request);}
    catch(error){close(error);}
   });
  }
 };
}

export async function solveOutline(request:OutlineSolveRequest,signal:AbortSignal,target?:OutlineDragTarget):Promise<OutlineSolveResult>{
 const solver=openOutlineSolver(signal);
 try{return await solver.solve(request,target);}
 finally{solver.close();}
}

export async function solveOutlinePoints(request:OutlineSolveRequest,signal:AbortSignal,target?:OutlineDragTarget):Promise<SketchPoint[]>{
 return (await solveOutline(request,signal,target)).points;
}
// Parameter edits solve drawn sketches with the same function (SketchSolver).
solveOutlinePoints.drawing=solveDrawingRequest;
