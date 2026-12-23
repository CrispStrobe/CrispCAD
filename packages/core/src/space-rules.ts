// SPDX-License-Identifier: BSD-3-Clause
/**
 * Sizes and rules between the points of a curve through space (document version 99, docs/SKETCHER.md#curves-in-space). A
 * line is named by the two points it joins, and so is a stretch the curve runs through smoothly: it counts as the straight
 * way between them. Solved by dart_csp (tools/sketch-constraints/space.dart); this checks its answer, and what a file or a
 * command brings. A coordinate given as a formula stays what the formula says.
 */
import {t} from './i18n.js';
import type {CadDocument,Vec3} from './document.js';
import type {FeatureScalar} from './features.js';
import {DRAWN_RULE_TOLERANCE,drawnValueIn} from './sketch-rules.js';
import type {DrawnValue,SketchSolver} from './sketch-rules.js';
import type {SpacePoint,SpaceProfile,SpaceSpot} from './space-curve.js';

export const SPACE_AXES=['x','y','z'] as const;
export type SpaceAxis=typeof SPACE_AXES[number];
/** `a`, `b`, `c` and `d` are names of points. */
export type SpaceRule={id:string}&(
 |{kind:'along';a:string;b:string;axis:SpaceAxis}
 |{kind:'distance'|'distance-x'|'distance-y'|'distance-z';a:string;b:string;value:FeatureScalar}
 /** Between the lines from `b` to `a` and from `b` to `c`, in degrees. */
 |{kind:'angle';a:string;b:string;c:string;value:FeatureScalar}
 /** The lines a–b and c–d. */
 |{kind:'equal'|'parallel'|'perpendicular';a:string;b:string;c:string;d:string}
 |{kind:'fix';point:string;at:Vec3});
export type SpaceRuleKind=SpaceRule['kind'];
const KEYS:Record<SpaceRuleKind,readonly string[]>={along:['a','b','axis'],distance:['a','b','value'],'distance-x':['a','b','value'],'distance-y':['a','b','value'],'distance-z':['a','b','value'],angle:['a','b','c','value'],equal:['a','b','c','d'],parallel:['a','b','c','d'],perpendicular:['a','b','c','d'],fix:['point','at']};
const NAME=/^[A-Za-z0-9][\w-]{0,79}$/;
export const MAX_SPACE_RULES=2000;
/** The points a rule speaks of. */
export const spaceRulePoints=(rule:SpaceRule):string[]=>rule.kind==='fix'?[rule.point]:[rule.a,rule.b,...('c' in rule?[rule.c]:[]),...('d' in rule?[rule.d]:[])];

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** Whether the names and rules of a profile read from a file are sound. */
export function spaceRulesSound(points:readonly {id?:unknown}[],rules:unknown):boolean{
 const names=new Set<string>();for(const {id} of points)if(id!==undefined){if(typeof id!=='string'||!NAME.test(id)||names.has(id))return false;names.add(id);}
 if(rules===undefined)return true;if(!Array.isArray(rules)||!rules.length||rules.length>MAX_SPACE_RULES)return false;
 const ids=new Set<string>(),number=(v:unknown,most=1e5)=>typeof v==='number'?v>=0&&v<=most:typeof v==='string'&&!!v.trim()&&v.length<=500;
 return rules.every(rule=>{
  if(!record(rule)||typeof rule.id!=='string'||!NAME.test(rule.id)||ids.has(rule.id)||typeof rule.kind!=='string'||!Object.hasOwn(KEYS,rule.kind))return false;ids.add(rule.id);
  const keys=KEYS[rule.kind as SpaceRuleKind];if(!Object.keys(rule).every(key=>key==='id'||key==='kind'||keys.includes(key))||keys.some(key=>rule[key]===undefined))return false;
  if('axis' in rule&&!SPACE_AXES.includes(rule.axis as SpaceAxis)||'value' in rule&&!number(rule.value,rule.kind==='angle'?180:1e5)||'at' in rule&&!(Array.isArray(rule.at)&&rule.at.length===3&&rule.at.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e5)))return false;
  const of=spaceRulePoints(rule as SpaceRule);if(!of.every(id=>typeof id==='string'&&names.has(id)))return false;
  // Two lines may share a point, but not both.
  return of.length<4?new Set(of).size===of.length:of[0]!==of[1]&&of[2]!==of[3]&&new Set(of).size>2;
 });
}

const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],size=(a:Vec3)=>Math.hypot(...a),cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
/** The angle at `b`, in degrees. */
export const spaceAngle=(a:Vec3,b:Vec3,c:Vec3):number=>{const p=sub(a,b),q=sub(c,b);return Math.atan2(size(cross(p,q)),dot(p,q))*180/Math.PI;};
const placesOf=(profile:SpaceProfile,value:DrawnValue)=>{const at=new Map<string,Vec3>();for(const p of profile.points)if(p.id!==undefined)at.set(p.id,p.at.map(v=>value(v)) as Vec3);return at;};
/** What a size measures now, in mm or degrees. */
export function spaceSizeNow(profile:SpaceProfile,rule:SpaceRule,value:DrawnValue):number{
 const at=placesOf(profile,value),P=(id:string)=>at.get(id)!;
 if(rule.kind==='angle')return spaceAngle(P(rule.a),P(rule.b),P(rule.c));if(!('value' in rule))return 0;
 const d=sub(P(rule.b),P(rule.a));return rule.kind==='distance'?size(d):Math.abs(d[SPACE_AXES.indexOf(rule.kind.slice(9) as SpaceAxis)]);
}
/** How far a rule is from holding, in mm (directions are measured at the size of the lines they turn). */
export function spaceRuleError(profile:SpaceProfile,rule:SpaceRule,value:DrawnValue,at=placesOf(profile,value)):number{
 const P=(id:string)=>at.get(id)!;if(rule.kind==='fix')return size(sub(P(rule.point),rule.at));
 const u=sub(P(rule.b),P(rule.a));
 switch(rule.kind){
  case 'along':{const i=SPACE_AXES.indexOf(rule.axis);return Math.hypot(...u.filter((_,j)=>j!==i));}
  case 'distance':return Math.abs(size(u)-value(rule.value));
  case 'distance-x':case 'distance-y':case 'distance-z':return Math.abs(Math.abs(u[SPACE_AXES.indexOf(rule.kind.slice(9) as SpaceAxis)])-value(rule.value));
  case 'angle':{const c=P(rule.c),b=P(rule.b);return Math.abs(spaceAngle(P(rule.a),b,c)-value(rule.value,'deg'))*Math.PI/180*Math.min(size(u),size(sub(c,b)));}
 }
 const w=sub(P(rule.d),P(rule.c)),l=size(u)||1e-12,m=size(w)||1e-12;
 return rule.kind==='equal'?Math.abs(l-m):(rule.kind==='parallel'?size(cross(u,w)):Math.abs(dot(u,w)))/Math.max(l,m);
}
/** The rules that do not hold (ids). */
export const brokenSpaceRules=(profile:SpaceProfile,value:DrawnValue):string[]=>{if(!profile.rules?.length)return [];const at=placesOf(profile,value);return profile.rules.filter(rule=>!(spaceRuleError(profile,rule,value,at)<=DRAWN_RULE_TOLERANCE)).map(rule=>rule.id);};
/** Whether the rules hold with the parameters of this model. */
export const spaceHolds=(profile:SpaceProfile,doc:Pick<CadDocument,'parametric'>):boolean=>!profile.rules?.length||!brokenSpaceRules(profile,drawnValueIn(doc)).length;

export interface SpaceFreedom {/** Numbers that can still change. */degrees:number;/** Rules that say nothing new. */spare:string[];/** Places in the list of points. */settled:number[]}
export type SpaceSolution={ok:true;profile:SpaceProfile;freedom?:SpaceFreedom}|{ok:false;/** Rules furthest from holding. */rules:string[]};
export interface SpaceSolveOptions {/** Points (places in the list) that are being pulled, and where to. */targets?:Readonly<Record<number,Vec3>>;freedom?:boolean;key?:string;limit?:number}
/** Only points that rules name, or that are asked about, take part; `p3` is the fourth point of the list. */
export function spaceSolveRequest(profile:SpaceProfile,value:DrawnValue,options:SpaceSolveOptions={}){
 const names=new Map(profile.points.flatMap((p,i)=>p.id===undefined?[]:[[p.id,`p${i}`]])),used=new Set((profile.rules??[]).flatMap(spaceRulePoints).map(id=>names.get(id)!));
 const {targets,...rest}=options,wanted=targets&&Object.fromEntries(Object.entries(targets).map(([i,at])=>[`p${i}`,at]));
 for(const id of Object.keys(wanted??{}))used.add(id);if(options.freedom)profile.points.forEach((_,i)=>used.add(`p${i}`));
 const points=Object.fromEntries(profile.points.flatMap((p,i)=>used.has(`p${i}`)?[[`p${i}`,p.at.map(v=>value(v)) as Vec3]]:[]));
 const rules:Record<string,unknown>[]=(profile.rules??[]).map(rule=>({...rule,...Object.fromEntries((['a','b','c','d','point'] as const).flatMap(key=>key in rule?[[key,names.get((rule as unknown as Record<string,string>)[key])]]:[])),...('value' in rule?{value:value(rule.value,rule.kind==='angle'?'deg':'mm')}:{})}));
 // What a formula gives is held.
 profile.points.forEach((p,i)=>{if(used.has(`p${i}`))p.at.forEach((v,j)=>{if(typeof v==='string')rules.push({id:`_${i}${SPACE_AXES[j]}`,kind:'hold',point:`p${i}`,axis:SPACE_AXES[j],to:value(v)});});});
 return {...rest,...(wanted?{targets:wanted}:{}),space:true as const,points,rules};
}
/** The solver's answer, checked against every rule. */
export function readSpaceSolution(profile:SpaceProfile,answer:unknown,value:DrawnValue):SpaceSolution{
 const a=answer as {status?:string;rules?:string[];points?:Record<string,number[]>;degrees?:number;spare?:string[];settledPoints?:string[]},own=(ids:string[]|undefined)=>(ids??[]).filter(id=>!id.startsWith('_'));
 if(a?.status!=='solved'||!a.points)return {ok:false,rules:own(a?.rules)};
 const tidy=(v:number)=>Number(v.toFixed(9))+0,solved:SpaceProfile={...profile,points:profile.points.map((p,i):SpacePoint=>{const at=a.points![`p${i}`];return at?{...p,at:p.at.map((v,j)=>typeof v==='string'?v:tidy(at[j])) as SpaceSpot}:p;})},broken=brokenSpaceRules(solved,value);
 if(broken.length)return {ok:false,rules:broken};
 return {ok:true,profile:solved,...(a.degrees===undefined?{}:{freedom:{degrees:a.degrees,spare:own(a.spare),settled:(a.settledPoints??[]).map(id=>Number(id.slice(1)))}})};
}
export async function solveSpace(profile:SpaceProfile,value:DrawnValue,ask:(request:ReturnType<typeof spaceSolveRequest>)=>Promise<unknown>,options:SpaceSolveOptions={}):Promise<SpaceSolution>{
 if(!options.targets&&!options.freedom&&!brokenSpaceRules(profile,value).length)return {ok:true,profile};
 return readSpaceSolution(profile,await ask(spaceSolveRequest(profile,value,options)),value);
}
/** What a rule says, with the points counted from 1. */
export function describeSpaceRule(profile:SpaceProfile,rule:SpaceRule):string{
 const n=(id:string)=>profile.points.findIndex(p=>p.id===id)+1;
 switch(rule.kind){
  case 'along':return t`${n(rule.a)}–${n(rule.b)} along ${rule.axis.toUpperCase()}`;
  case 'distance':return t`length ${n(rule.a)}–${n(rule.b)} = ${rule.value}`;
  case 'distance-x':case 'distance-y':case 'distance-z':return t`${rule.kind.slice(9).toUpperCase()} from ${n(rule.a)} to ${n(rule.b)} = ${rule.value}`;
  case 'angle':return t`angle at ${n(rule.b)} = ${rule.value}°`;
  case 'equal':return t`${n(rule.a)}–${n(rule.b)} as long as ${n(rule.c)}–${n(rule.d)}`;
  case 'parallel':return t`${n(rule.a)}–${n(rule.b)} parallel to ${n(rule.c)}–${n(rule.d)}`;
  case 'perpendicular':return t`${n(rule.a)}–${n(rule.b)} square to ${n(rule.c)}–${n(rule.d)}`;
  case 'fix':return t`point ${n(rule.point)} stays`;
 }
}
/** What to say when rules contradict each other. */
export const contradiction=(profile:SpaceProfile,rules:readonly string[]):string=>{const names=(profile.rules??[]).filter(rule=>rules.includes(rule.id)).map(rule=>describeSpaceRule(profile,rule));return names.length?t`These do not go together: ${names.join(', ')}.`:t('Its sizes and rules do not go together with these values.');};
/** A curve with its rules solved for the parameters of this model. */
export async function solveSpaceFor(profile:SpaceProfile,doc:Pick<CadDocument,'parametric'>,solve:SketchSolver|undefined,signal:AbortSignal):Promise<SpaceProfile>{
 const solution=await solveSpace(profile,drawnValueIn(doc),async request=>{if(!solve?.drawing)throw new Error(t('No sketch solver is available here.'));return solve.drawing(request,signal);},{limit:6000});
 if(!solution.ok)throw new Error(contradiction(profile,solution.rules));return solution.profile;
}

/** Points named, so that rules can speak of them: those that have no name yet get the next free one. */
export function nameSpacePoints(points:SpacePoint[],which:readonly number[]):string[]{
 const taken=new Set(points.map(p=>p.id));let n=0;return which.map(i=>points[i].id??=(()=>{while(taken.has(`p${++n}`));taken.add(`p${n}`);return `p${n}`;})());
}
export const nextSpaceRule=(rules:readonly SpaceRule[]):string=>{let n=rules.length+1;while(rules.some(r=>r.id===`r${n}`))n++;return `r${n}`;};
/** The rules that are left when points are gone, and points without names that no rule needs. */
export function tidySpaceRules(profile:SpaceProfile):SpaceProfile{
 const there=new Set(profile.points.flatMap(p=>p.id===undefined?[]:[p.id])),rules=(profile.rules??[]).filter(rule=>spaceRulePoints(rule).every(id=>there.has(id))),named=new Set(rules.flatMap(spaceRulePoints)),{rules:_,...rest}=profile;
 return {...rest,points:profile.points.map(({id,...p})=>id!==undefined&&named.has(id)?{id,...p}:p),...(rules.length?{rules}:{})};
}
