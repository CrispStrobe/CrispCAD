// SPDX-License-Identifier: BSD-3-Clause
/**
 * What the rules of a drawn sketch (sketch-drawing.ts) are off by, measured on its points: 0 when they hold. The solving is
 * done by dart_csp (tools/sketch-constraints/drawing.dart); this checks its answer, and what a file or a command brings.
 */
import {t} from './i18n.js';
import type {DrawnCurve,DrawnRule,SketchDrawingProfile} from './sketch-drawing.js';
import type {SketchPoint} from './sketch-outline.js';
import {drawnCircleOf,drawnCurvePoints,drawnRuleParts} from './sketch-drawing.js';
import {madeHolds,makerOf,remakeDrawing} from './sketch-made.js';
import {featureValue} from './features.js';
import type {FeatureScalar} from './features.js';
import type {CadDocument} from './document.js';
import type {spaceSolveRequest} from './space-rules.js';
import type {OutlineSolveRequest} from './outline-relations.js';

export const DRAWN_RULE_TOLERANCE=1e-5;
/** Reads a size as a number: mm, or degrees for an angle. */
export type DrawnValue=(v:FeatureScalar,unit?:'mm'|'deg'|'scalar')=>number;
/** The sizes of a model, with its parameters. */
export const drawnValueIn=(doc:Pick<CadDocument,'parametric'>):DrawnValue=>(v,unit)=>featureValue(v,doc,unit);
type P=readonly [number,number];
const dist=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
/** How far a rule is from holding, in mm (directions are measured at the size of the lines they turn). */
export function drawnRuleError(profile:SketchDrawingProfile,rule:DrawnRule,value:DrawnValue):number{
 const curve=(id:string)=>profile.curves.find(c=>c.id===id)!,P=(id:string)=>profile.points[id];
 const line=(c:DrawnCurve)=>{if(c.kind!=='line')throw new Error(t('This rule needs a line.'));const a=P(c.from),b=P(c.to),l=dist(a,b)||1e-12;return {a,b,l,u:[(b[0]-a[0])/l,(b[1]-a[1])/l] as P};};
 const round=(c:DrawnCurve)=>{const r=drawnCircleOf(profile,c);if(!r)throw new Error(t('This rule needs an arc or a circle.'));return r;};
 const off=(p:P,l:{a:P;u:P})=>l.u[0]*(p[1]-l.a[1])-l.u[1]*(p[0]-l.a[0]);
 switch(rule.kind){
  case 'horizontal':return Math.abs(P(rule.a)[1]-P(rule.b)[1]);
  case 'vertical':return Math.abs(P(rule.a)[0]-P(rule.b)[0]);
  case 'parallel':{const a=line(curve(rule.a)),b=line(curve(rule.b));return Math.abs(a.u[0]*b.u[1]-a.u[1]*b.u[0])*Math.min(a.l,b.l);}
  case 'perpendicular':{const a=line(curve(rule.a)),b=line(curve(rule.b));return Math.abs(a.u[0]*b.u[0]+a.u[1]*b.u[1])*Math.min(a.l,b.l);}
  case 'collinear':{const a=line(curve(rule.a)),b=line(curve(rule.b));return Math.max(Math.abs(off(b.a,a)),Math.abs(off(b.b,a)));}
  case 'equal':{const a=curve(rule.a),b=curve(rule.b);return a.kind==='line'?Math.abs(line(a).l-line(b).l):Math.abs(round(a).radius-round(b).radius);}
  case 'tangent':{
   const a=curve(rule.a),b=curve(rule.b);
   // Curves that share an end: their directions there agree.
   if(a.kind!=='circle'&&b.kind!=='circle'){
    const shared=[a.from,a.to].find(id=>id===b.from||id===b.to);
    if(shared){
     const p=P(shared),from=(c:DrawnCurve):P=>{const r=round(c);return [(p[0]-r.center[0])/r.radius,(p[1]-r.center[1])/r.radius];},size=Math.min(dist(P(a.from),P(a.to)),dist(P(b.from),P(b.to)));
     if(a.kind==='line'||b.kind==='line'){const u=line(a.kind==='line'?a:b).u,o=from(a.kind==='line'?b:a);return Math.abs(u[0]*o[0]+u[1]*o[1])*size;}
     const o=from(a),q=from(b);return Math.abs(o[0]*q[1]-o[1]*q[0])*size;
    }
   }
   if(a.kind==='line'||b.kind==='line'){const r=round(a.kind==='line'?b:a);return Math.abs(Math.abs(off(r.center,line(a.kind==='line'?a:b)))-r.radius);}
   const p=round(a),q=round(b),d=dist(p.center,q.center);return Math.min(Math.abs(d-p.radius-q.radius),Math.abs(d-Math.abs(p.radius-q.radius)));
  }
  case 'concentric':return dist(round(curve(rule.a)).center,round(curve(rule.b)).center);
  case 'on':{const c=curve(rule.curve);if(c.kind==='line')return Math.abs(off(P(rule.point),line(c)));const r=round(c);return Math.abs(dist(P(rule.point),r.center)-r.radius);}
  case 'midpoint':{const c=curve(rule.curve);if(c.kind==='circle')throw new Error(t('A circle has no middle to lie on.'));const a=P(c.from),b=P(c.to),k=c.kind==='arc'?c.bulge:0;return dist(P(rule.point),[(a[0]+b[0]+(b[1]-a[1])*k)/2,(a[1]+b[1]-(b[0]-a[0])*k)/2]);}
  case 'symmetric':{const l=line(curve(rule.about)),a=P(rule.a),b=P(rule.b);return Math.max(Math.abs(off(a,l)+off(b,l)),Math.abs((b[0]-a[0])*l.u[0]+(b[1]-a[1])*l.u[1]));}
  case 'fix':return dist(P(rule.point),rule.at);
  case 'distance':return Math.abs(dist(P(rule.a),P(rule.b))-value(rule.value));
  case 'distance-x':return Math.abs(Math.abs(P(rule.a)[0]-P(rule.b)[0])-value(rule.value));
  case 'distance-y':return Math.abs(Math.abs(P(rule.a)[1]-P(rule.b)[1])-value(rule.value));
  case 'line-distance':return Math.abs(Math.abs(off(P(rule.point),line(curve(rule.curve))))-value(rule.value));
  case 'radius':return Math.abs(round(curve(rule.curve)).radius-value(rule.value));
  case 'diameter':return Math.abs(2*round(curve(rule.curve)).radius-value(rule.value));
  case 'angle':{const a=line(curve(rule.a)),b=line(curve(rule.b)),is=Math.abs(Math.atan2(a.u[0]*b.u[1]-a.u[1]*b.u[0],a.u[0]*b.u[0]+a.u[1]*b.u[1]));return Math.abs(is-value(rule.value,'deg')*Math.PI/180)*Math.min(a.l,b.l);}
 }
}
/** The rules that do not hold (ids). */
export const brokenDrawnRules=(profile:SketchDrawingProfile,value:DrawnValue):string[]=>(profile.rules??[]).filter(rule=>{try{return !(drawnRuleError(profile,rule,value)<=DRAWN_RULE_TOLERANCE);}catch{return true;}}).map(rule=>rule.id);

/** Names of the rules the solver is given to hold still what a maker made; no saved rule has such a name. */
const STILL=/^_/;
/** What the solver is asked (JSON), with every value as a number. `key` names the structure while only places change. What
 * makers made is left out, or held still where a line or a rule needs it. */
export function drawingSolveRequest(profile:SketchDrawingProfile,value:DrawnValue,options:{key?:string;targets?:Readonly<Record<string,P>>;freedom?:boolean;limit?:number}={}){
 const plain=(curve:DrawnCurve)=>{const {construction:_,...rest}=curve;return rest;},rules:unknown[]=(profile.rules??[]).map(rule=>'value' in rule?{...rule,value:value(rule.value,rule.kind==='angle'?'deg':'mm')}:rule);
 if(!profile.made?.length)return {...options,points:profile.points,curves:profile.curves.map(plain),rules};
 const made=(id:string)=>!!makerOf(profile,id),parts=(profile.rules??[]).map(drawnRuleParts),about=new Set(parts.flatMap(p=>p.curves)),curves=profile.curves.filter(c=>!made(c.id)||about.has(c.id));
 const ids=new Set([...parts.flatMap(p=>p.points),...curves.flatMap(drawnCurvePoints)]),still=[...ids].filter(made);
 still.forEach((point,i)=>rules.push({id:`_${i}`,kind:'fix',point,at:profile.points[point]}));
 curves.filter(c=>made(c.id)&&c.kind!=='line').forEach((c,i)=>rules.push({id:`_c${i}`,kind:'radius',curve:c.id,value:drawnCircleOf(profile,c)!.radius}));
 return {...options,points:Object.fromEntries(Object.entries(profile.points).filter(([id])=>ids.has(id)||!made(id))),curves:curves.map(plain),rules};
}
export interface DrawingFreedom {degrees:number;/** Rules that say nothing new. */spare:string[];settledPoints:string[];settledCurves:string[]}
export type DrawingSolution={ok:true;profile:SketchDrawingProfile;freedom?:DrawingFreedom}|{ok:false;/** Rules furthest from holding. */rules:string[]};
/** The solver's answer, checked against every rule. */
export function readDrawingSolution(profile:SketchDrawingProfile,answer:unknown,value:DrawnValue):DrawingSolution{
 const a=answer as {status?:string;rules?:string[];points?:Record<string,[number,number]>;curves?:Record<string,number>}&Partial<DrawingFreedom>;
 if(a?.status!=='solved'||!a.points||!a.curves)return {ok:false,rules:(a?.rules??[]).filter(id=>!STILL.test(id))};
 const tidy=(v:number)=>Number(v.toFixed(9))+0,made=(id:string)=>!!makerOf(profile,id);
 const solved:SketchDrawingProfile={...profile,
  points:Object.fromEntries(Object.entries(profile.points).map(([id,p])=>{const q=made(id)?p:a.points![id]??p;return [id,[tidy(q[0]),tidy(q[1])] as [number,number]];})),
  curves:profile.curves.map(c=>made(c.id)?c:c.kind==='arc'?{...c,bulge:a.curves![c.id]??c.bulge}:c.kind==='circle'?{...c,radius:tidy(a.curves![c.id]??c.radius)}:c)};
 const broken=brokenDrawnRules(solved,value);
 if(broken.length)return {ok:false,rules:broken};
 return {ok:true,profile:solved,...(a.degrees===undefined?{}:{freedom:{degrees:a.degrees,spare:(a.spare??[]).filter(id=>!STILL.test(id)),settledPoints:a.settledPoints??[],settledCurves:a.settledCurves??[]}})};
}
/**
 * Solves a sketch and works out again what its makers make, in turn until both hold: what is made may carry lines and rules
 * of its own. `ask` hands the request to dart_csp and returns its answer.
 */
export async function solveDrawing(given:SketchDrawingProfile,value:DrawnValue,ask:(request:ReturnType<typeof drawingSolveRequest>)=>Promise<unknown>,options:Parameters<typeof drawingSolveRequest>[2]={}):Promise<DrawingSolution>{
 let profile=remakeDrawing(given,value);if(!options.freedom&&!options.targets&&!brokenDrawnRules(profile,value).length)return {ok:true,profile};
 for(let round=0;round<6;round++){
  const solution=readDrawingSolution(profile,await ask(drawingSolveRequest(profile,value,options)),value);if(!solution.ok)return solution;
  profile=remakeDrawing(solution.profile,value);if(!brokenDrawnRules(profile,value).length)return {...solution,profile};
 }
 return {ok:false,rules:brokenDrawnRules(profile,value)};
}
/** Solves the constraints of outlines, and with `drawing` the rules of drawn sketches: it is given a drawingSolveRequest and
 * returns the solver's answer as it is. */
export interface SketchSolver {
 (request:OutlineSolveRequest,signal:AbortSignal):Promise<SketchPoint[]>;
 drawing?(request:ReturnType<typeof drawingSolveRequest>|ReturnType<typeof spaceSolveRequest>,signal:AbortSignal):Promise<unknown>;
}
/** Whether a drawn sketch holds with the parameters of this model. */
export const drawingHolds=(profile:SketchDrawingProfile,doc:Pick<CadDocument,'parametric'>):boolean=>madeHolds(profile,drawnValueIn(doc))&&!brokenDrawnRules(profile,drawnValueIn(doc)).length;
/** A drawn sketch with its rules solved for the parameters of this model. */
export async function solveDrawingFor(profile:SketchDrawingProfile,doc:Pick<CadDocument,'parametric'>,solve:SketchSolver|undefined,signal:AbortSignal):Promise<SketchDrawingProfile>{
 if(drawingHolds(profile,doc))return profile;
 const ask=solve?.drawing;
 const solution=await solveDrawing(profile,drawnValueIn(doc),async request=>{if(!ask)throw new Error(t('No sketch solver is available here.'));return ask(request,signal);},{limit:6000});
 if(!solution.ok)throw new Error(t('Its sizes and rules do not go together with these values.'));
 return solution.profile;
}
