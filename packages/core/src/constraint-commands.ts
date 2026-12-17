// SPDX-License-Identifier: BSD-3-Clause
// Sketch outline constraint commands (P18, document version 76): add, list, remove and clear
// constraints on an outline sketch by command (terminal, MCP, CLI).
import {t} from './i18n.js';
import {featureValue} from './features.js';
import type {FeatureScalar} from './features.js';
import {newId} from './document.js';
import {isOutlineCurveRule,outlineBulgesForCurves,outlineCurvesSatisfied,outlineRelationsForSolve,outlineSatisfiesRelations} from './outline-relations.js';
import type {OutlineRelation,OutlineSolveRequest} from './outline-relations.js';
import type {SketchPoint} from './sketch-outline.js';
import type {CadSession} from './session.js';
import {commandTokens} from './command-arguments.js';

export type OutlineSolverFn=(request:OutlineSolveRequest)=>Promise<SketchPoint[]>;

function findOutlineSketch(session:CadSession,ref:string){
 const sketches=Object.values(session.state.document.sketches??{});
 const match=sketches.find(s=>s.id===ref)||sketches.find(s=>s.name===ref);
 if(!match)throw new Error(t`Sketch not found: ${ref}`);
 if(match.profile.kind!=='outline')throw new Error(t('Constraints apply to closed outline sketches.'));
 return match;
}

function parsePositiveInt(token:string,max:number,label:string):number{
 const n=Number(token);
 if(!Number.isInteger(n)||n<1||n>max)throw new Error(t`${label} must be an integer from 1 to ${max}.`);
 return n-1;
}

function parseScalar(token:string):FeatureScalar{
 const n=Number(token);
 return Number.isFinite(n)?n:token;
}

function describeSaved(relation:OutlineRelation,vertexIds:readonly string[]):string{
 const count=vertexIds.length;
 const idx=(id:string)=>vertexIds.indexOf(id);
 const seg=(edge:[string,string])=>{const i=idx(edge[0]);return `${i+1}–${(i+1)%count+1}`;};
 switch(relation.kind){
  case 'horizontal':return `horizontal segment ${seg(relation.edge)}`;
  case 'vertical':return `vertical segment ${seg(relation.edge)}`;
  case 'length':return `length segment ${seg(relation.edge)} ${relation.length}`;
  case 'parallel':return `parallel segment ${seg(relation.edge)} segment ${seg(relation.other)}`;
  case 'perpendicular':return `perpendicular segment ${seg(relation.edge)} segment ${seg(relation.other)}`;
  case 'equal':return `equal segment ${seg(relation.edge)} segment ${seg(relation.other)}`;
  case 'angle':return `angle segment ${seg(relation.edge)} segment ${seg(relation.other)} ${relation.angle}°`;
  case 'concentric':return `concentric segment ${seg(relation.edge)} segment ${seg(relation.other)}`;
  case 'midpoint':return `midpoint point ${idx(relation.point)+1} segment ${seg(relation.edge)}`;
  case 'symmetric':return `symmetric point ${idx(relation.point)+1} point ${idx(relation.otherPoint)+1} axis ${seg(relation.axis)}`;
  case 'radius':return `radius segment ${seg(relation.edge)} ${relation.radius}`;
  case 'tangent':return `tangent segment ${seg(relation.edge)} segment ${seg(relation.other)}`;
  case 'arc-tangent':return `arc-tangent segment ${seg(relation.edge)} segment ${seg(relation.other)}`;
 }
}

export async function runConstraintCommand(session:CadSession,tail:string,solveOutline?:OutlineSolverFn):Promise<string>{
 const tokens=commandTokens(tail).map(tok=>tok.value);
 const action=tokens[0]?.toLowerCase();
 if(!action||!['add','list','remove','clear'].includes(action)){
  throw new Error(t('Usage: constraint list|clear <sketch> | constraint remove <sketch> <n> | constraint add <sketch> horizontal|vertical|length|parallel|perpendicular|equal|angle|concentric|midpoint|symmetric …'));
 }
 if(!tokens[1])throw new Error(t('Name or ID of an outline sketch is required.'));
 const sketch=findOutlineSketch(session,tokens[1]);
 const profile=sketch.profile;
 if(profile.kind!=='outline')throw new Error(t('Constraints apply to closed outline sketches.'));
 const count=profile.points.length;

 if(action==='list'){
  const rels=profile.relations??[],ids=profile.vertexIds??[];
  if(!rels.length)return t`Sketch ${sketch.name} has no constraints.`;
  return rels.map((r,i)=>`${i+1}. ${describeSaved(r,ids)}`).join('\n');
 }

 if(action==='clear'){
  const next={...profile};
  delete next.relations;
  session.updateSketch(sketch.id,{profile:next});
  return t`Cleared constraints on ${sketch.name}.`;
 }

 if(action==='remove'){
  const rels=profile.relations??[];
  if(!rels.length)throw new Error(t`Sketch ${sketch.name} has no constraints.`);
  const index=parsePositiveInt(tokens[2]??'',rels.length,t('Constraint number'));
  const kept=rels.filter((_,i)=>i!==index);
  const next={...profile,...(kept.length?{relations:kept}:{})};
  if(!kept.length)delete next.relations;
  session.updateSketch(sketch.id,{profile:next});
  return t`Removed constraint ${index+1} from ${sketch.name}.`;
 }

 // action === 'add'
 const kind=tokens[2]?.toLowerCase();
 const vertexIds=profile.vertexIds?.length===count?profile.vertexIds.slice():Array.from({length:count},newId);
 const seg=(index:number):[string,string]=>[vertexIds[index],vertexIds[(index+1)%count]];
 let added:OutlineRelation;
 switch(kind){
  case 'horizontal':
  case 'vertical':{
   const edge=parsePositiveInt(tokens[3]??'',count,t('Segment'));
   added={kind,edge:seg(edge)};
   break;
  }
  case 'length':{
   const edge=parsePositiveInt(tokens[3]??'',count,t('Segment'));
   if(!tokens[4])throw new Error(t('Usage: constraint add <sketch> length <segment> <mm>'));
   added={kind:'length',edge:seg(edge),length:parseScalar(tokens[4])};
   break;
  }
  case 'parallel':
  case 'perpendicular':
  case 'equal':
  case 'concentric':{
   const edge=parsePositiveInt(tokens[3]??'',count,t('Segment'));
   const other=parsePositiveInt(tokens[4]??'',count,t('Second segment'));
   added={kind,edge:seg(edge),other:seg(other)};
   break;
  }
  case 'angle':{
   const edge=parsePositiveInt(tokens[3]??'',count,t('Segment'));
   const other=parsePositiveInt(tokens[4]??'',count,t('Second segment'));
   if(!tokens[5])throw new Error(t('Usage: constraint add <sketch> angle <segment> <other> <degrees>'));
   added={kind:'angle',edge:seg(edge),other:seg(other),angle:parseScalar(tokens[5])};
   break;
  }
  case 'midpoint':{
   const pt=parsePositiveInt(tokens[3]??'',count,t('Point'));
   const edge=parsePositiveInt(tokens[4]??'',count,t('Segment'));
   added={kind:'midpoint',point:vertexIds[pt],edge:seg(edge)};
   break;
  }
  case 'symmetric':{
   const p1=parsePositiveInt(tokens[3]??'',count,t('Point'));
   const p2=parsePositiveInt(tokens[4]??'',count,t('Second point'));
   const axis=parsePositiveInt(tokens[5]??'',count,t('Mirror axis'));
   added={kind:'symmetric',point:vertexIds[p1],otherPoint:vertexIds[p2],axis:seg(axis)};
   break;
  }
  default:
   throw new Error(t('Choose horizontal, vertical, length, parallel, perpendicular, equal, angle, concentric, midpoint or symmetric.'));
 }

 const relations=[...(profile.relations??[]),added];
 const doc=session.state.document;
 const rules=outlineRelationsForSolve(
  {points:profile.points,bulges:profile.bulges,vertexIds,relations},
  value=>featureValue(value,doc),
  value=>featureValue(value,doc,'deg')
 );
 const request:OutlineSolveRequest={points:profile.points,constraints:rules.filter(r=>!isOutlineCurveRule(r))};
 const curves=rules.filter(isOutlineCurveRule);
 let solvedPoints=profile.points;
 if(request.constraints.length&&!outlineSatisfiesRelations(request,solvedPoints)){
  if(!solveOutline)throw new Error(t('No outline constraint solver is available in this host.'));
  solvedPoints=await solveOutline(request);
 }
 if(!outlineSatisfiesRelations(request,solvedPoints))throw new Error(t('The solved outline did not meet every constraint.'));
 const solvedBulges=outlineBulgesForCurves(solvedPoints,profile.bulges,curves);
 if(!outlineCurvesSatisfied(solvedPoints,solvedBulges,curves))throw new Error(t('The solved outline did not meet every constraint.'));
 session.updateSketch(sketch.id,{profile:{...profile,points:solvedPoints,...(solvedBulges?{bulges:solvedBulges}:{}),vertexIds,relations}});
 return t`Added ${describeSaved(added,vertexIds)} on ${sketch.name} (${relations.length} constraints).`;
}
