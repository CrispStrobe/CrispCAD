// SPDX-License-Identifier: BSD-3-Clause
// Writes the IGES reader's closed shells as AP214 STEP text (ADVANCED_BREP_SHAPE_REPRESENTATION),
// which the exact kernel's strict STEP reader turns into exact solids.
//
// Clean-room provenance: original CrispCAD code written from the public STEP (ISO 10303-42/-214)
// entity definitions; no existing IGES or STEP implementation was read or copied. See
// docs/IGES-IMPORT.md.
import type {Curve,Surface,V3} from './geometry.js';
import {len,unit} from './geometry.js';

export interface StepVertex {readonly point:V3}
/** An edge runs along its curve from `start` (the curve's first parameter) to `end`. */
export interface StepEdge {readonly curve:Curve;readonly start:number;readonly end:number}
export interface StepBound {
 /** Edges in loop order; `sense` false: the edge is walked from its end to its start. */
 readonly edges:readonly {edge:number;sense:boolean}[];
 /** False reverses the whole loop (FACE_BOUND orientation). */
 readonly orientation:boolean;
 readonly outer:boolean;
}
export interface StepFace {readonly surface:Surface;readonly sameSense:boolean;readonly bounds:readonly StepBound[]}
export interface StepShell {readonly faces:readonly StepFace[]}
export interface StepBody {readonly name:string;readonly shell:StepShell;readonly voids:readonly StepShell[]}
export interface StepModel {readonly vertices:readonly StepVertex[];readonly edges:readonly StepEdge[];readonly bodies:readonly StepBody[]}

/** A real as STEP writes it: always with a decimal point. */
export function stepReal(x:number):string{
 if(!Number.isFinite(x))throw new Error('non-finite number in STEP output');
 if(Object.is(x,-0)||x===0)return '0.';
 let s=String(x).toUpperCase();
 if(!s.includes('.')){const e=s.indexOf('E');s=e<0?s+'.':s.slice(0,e)+'.'+s.slice(e);}
 return s;
}
const stepString=(s:string)=>`'${s.replace(/[^\x20-\x7e]/g,'_').replace(/\\/g,'\\\\').replace(/'/g,"''")}'`;
const logical=(b:boolean)=>b?'.T.':'.F.';

/** Distinct knots and their multiplicities. */
function knotRuns(knots:readonly number[]):{values:number[];mults:number[]}{
 const values:number[]=[],mults:number[]=[];
 for(const k of knots){
  if(values.length&&k===values[values.length-1])mults[mults.length-1]++;
  else{values.push(k);mults.push(1);}
 }
 return {values,mults};
}

export function writeStep(model:StepModel,fileName:string):string{
 const lines:string[]=[];let next=1;
 const put=(text:string)=>{const id=next++;lines.push(`#${id}=${text};`);return id;};
 const ref=(id:number)=>`#${id}`;
 const point=(p:V3)=>put(`CARTESIAN_POINT('',(${p.map(stepReal).join(',')}))`);
 const direction=(d:V3)=>{const u=unit(d);return put(`DIRECTION('',(${u.map(stepReal).join(',')}))`);};
 const placement=(o:V3,z:V3,x:V3)=>put(`AXIS2_PLACEMENT_3D('',${ref(point(o))},${ref(direction(z))},${ref(direction(x))})`);

 // Context, as the kernel itself writes it.
 const app=put(`APPLICATION_CONTEXT('core data for automotive mechanical design processes')`);
 put(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${ref(app)})`);
 const pctx=put(`PRODUCT_CONTEXT('',${ref(app)},'mechanical')`);
 const product=put(`PRODUCT('iges','iges','',(${ref(pctx)}))`);
 put(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${ref(product)}))`);
 const formation=put(`PRODUCT_DEFINITION_FORMATION('','',${ref(product)})`);
 const pdctx=put(`PRODUCT_DEFINITION_CONTEXT('part definition',${ref(app)},'design')`);
 const pd=put(`PRODUCT_DEFINITION('design','',${ref(formation)},${ref(pdctx)})`);
 const pds=put(`PRODUCT_DEFINITION_SHAPE('','',${ref(pd)})`);
 const lengthUnit=put(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
 const angleUnit=put(`(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))`);
 const solidAngle=put(`(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())`);
 const uncertainty=put(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-7),${ref(lengthUnit)},'distance_accuracy_value','confusion accuracy')`);
 const context=put(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${ref(uncertainty)})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${ref(lengthUnit)},${ref(angleUnit)},${ref(solidAngle)})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY'))`);
 const origin=placement([0,0,0],[0,0,1],[1,0,0]);

 const curve=(c:Curve):number=>{
  if(c.kind==='line'){
   const d=[c.q[0]-c.p[0],c.q[1]-c.p[1],c.q[2]-c.p[2]] as V3,l=len(d);
   return put(`LINE('',${ref(point(c.p))},${ref(put(`VECTOR('',${ref(direction(d))},${stepReal(l)})`))})`);
  }
  if(c.kind==='circle')return put(`CIRCLE('',${ref(placement(c.c,c.n,c.x))},${stepReal(c.r)})`);
  const poles=c.poles.map(p=>ref(point(p))).join(','),{values,mults}=knotRuns(c.knots);
  if(!c.weights)return put(`B_SPLINE_CURVE_WITH_KNOTS('',${c.degree},(${poles}),.UNSPECIFIED.,.F.,.F.,(${mults.join(',')}),(${values.map(stepReal).join(',')}),.UNSPECIFIED.)`);
  return put(`(BOUNDED_CURVE() B_SPLINE_CURVE(${c.degree},(${poles}),.UNSPECIFIED.,.F.,.F.) B_SPLINE_CURVE_WITH_KNOTS((${mults.join(',')}),(${values.map(stepReal).join(',')}),.UNSPECIFIED.) CURVE() GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_CURVE((${c.weights.map(stepReal).join(',')})) REPRESENTATION_ITEM(''))`);
 };
 const surface=(s:Surface):number=>{
  switch(s.kind){
   case 'plane':return put(`PLANE('',${ref(placement(s.o,s.n,s.x))})`);
   case 'cylinder':return put(`CYLINDRICAL_SURFACE('',${ref(placement(s.o,s.z,s.x))},${stepReal(s.r)})`);
   case 'cone':return put(`CONICAL_SURFACE('',${ref(placement(s.o,s.z,s.x))},${stepReal(s.r)},${stepReal(s.semiAngle)})`);
   case 'sphere':return put(`SPHERICAL_SURFACE('',${ref(placement(s.o,s.z,s.x))},${stepReal(s.r)})`);
   case 'torus':return put(`TOROIDAL_SURFACE('',${ref(placement(s.o,s.z,s.x))},${stepReal(s.major)},${stepReal(s.minor)})`);
   case 'revolution':return put(`SURFACE_OF_REVOLUTION('',${ref(curve(s.curve))},${ref(put(`AXIS1_PLACEMENT('',${ref(point(s.p))},${ref(direction(s.d))})`))})`);
   case 'extrusion':return put(`SURFACE_OF_LINEAR_EXTRUSION('',${ref(curve(s.curve))},${ref(put(`VECTOR('',${ref(direction(s.d))},${stepReal(len(s.d))})`))})`);
   case 'nurbs':{
    const net=`(${s.poles.map(row=>`(${row.map(p=>ref(point(p))).join(',')})`).join(',')})`;
    const ku=knotRuns(s.knotsU),kv=knotRuns(s.knotsV);
    const knots=`(${ku.mults.join(',')}),(${kv.mults.join(',')}),(${ku.values.map(stepReal).join(',')}),(${kv.values.map(stepReal).join(',')})`;
    if(!s.weights)return put(`B_SPLINE_SURFACE_WITH_KNOTS('',${s.degreeU},${s.degreeV},${net},.UNSPECIFIED.,.F.,.F.,.F.,${knots},.UNSPECIFIED.)`);
    return put(`(BOUNDED_SURFACE() B_SPLINE_SURFACE(${s.degreeU},${s.degreeV},${net},.UNSPECIFIED.,.F.,.F.,.F.) B_SPLINE_SURFACE_WITH_KNOTS(${knots},.UNSPECIFIED.) GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_SURFACE((${s.weights.map(row=>`(${row.map(stepReal).join(',')})`).join(',')})) REPRESENTATION_ITEM('') SURFACE())`);
   }
  }
 };
 // Topology: vertices and edges once each, shared by the faces that use them.
 const vertexIds=new Map<number,number>(),edgeIds=new Map<number,number>();
 const vertex=(i:number)=>{let id=vertexIds.get(i);if(id===undefined){id=put(`VERTEX_POINT('',${ref(point(model.vertices[i].point))})`);vertexIds.set(i,id);}return id;};
 const edge=(i:number)=>{
  let id=edgeIds.get(i);
  if(id===undefined){const e=model.edges[i];id=put(`EDGE_CURVE('',${ref(vertex(e.start))},${ref(vertex(e.end))},${ref(curve(e.curve))},.T.)`);edgeIds.set(i,id);}
  return id;
 };
 const shell=(sh:StepShell)=>{
  const faces=sh.faces.map(f=>{
   const s=surface(f.surface);
   const bounds=f.bounds.map(b=>{
    const oriented=b.edges.map(e=>put(`ORIENTED_EDGE('',*,*,${ref(edge(e.edge))},${logical(e.sense)})`));
    const loop=put(`EDGE_LOOP('',(${oriented.map(ref).join(',')}))`);
    return put(`${b.outer?'FACE_OUTER_BOUND':'FACE_BOUND'}('',${ref(loop)},${logical(b.orientation)})`);
   });
   return put(`ADVANCED_FACE('',(${bounds.map(ref).join(',')}),${ref(s)},${logical(f.sameSense)})`);
  });
  return put(`CLOSED_SHELL('',(${faces.map(ref).join(',')}))`);
 };
 const solids=model.bodies.map(b=>{
  const outer=shell(b.shell);
  if(!b.voids.length)return put(`MANIFOLD_SOLID_BREP(${stepString(b.name)},${ref(outer)})`);
  const voids=b.voids.map(v=>put(`ORIENTED_CLOSED_SHELL('',*,${ref(shell(v))},.F.)`));
  return put(`BREP_WITH_VOIDS(${stepString(b.name)},${ref(outer)},(${voids.map(ref).join(',')}))`);
 });
 const rep=put(`ADVANCED_BREP_SHAPE_REPRESENTATION('iges',(${[origin,...solids].map(ref).join(',')}),${ref(context)})`);
 put(`SHAPE_DEFINITION_REPRESENTATION(${ref(pds)},${ref(rep)})`);
 return ['ISO-10303-21;','HEADER;',`FILE_DESCRIPTION(('CrispCAD IGES import'),'2;1');`,`FILE_NAME(${stepString(fileName)},'',(''),(''),'CrispCAD IGES reader','','');`,
  `FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));`,'ENDSEC;','DATA;',...lines,'ENDSEC;','END-ISO-10303-21;',''].join('\n');
}

