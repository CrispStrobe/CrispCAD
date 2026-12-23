// SPDX-License-Identifier: BSD-3-Clause
// Structural Model Review & Health Check (PLAN.md P8):
// Read-only audit of a CadDocument shared identically by GUI, CLI/Terminal (`review`), and MCP (`cad_review_model`).
import {nodeSketchIds} from './loft-feature.js';
import {meshSolidRefusal} from './mesh-form.js';
import {t} from './i18n.js';
import type {CadDocument} from './document.js';
import {behindPlaneSketches,staleExactFeatures} from './exact-feature.js';
import {bodySteps} from './body-steps.js';
import {isDatumPlane} from './features.js';

export type ReviewSeverity='error'|'warning'|'info';
export interface ModelReviewFinding {
 readonly severity:ReviewSeverity;
 readonly code:'empty-model'|'stale-exact'|'open-sheet'|'imported-mesh'|'suppressed-step'|'unused-sketch'|'unused-datum'|'sketch-behind'|'duplicate-name';
 readonly nodeId?:string;
 readonly message:string;
 readonly suggestion:string;
}
export interface ModelReviewSummary {
 readonly version:number;
 readonly bodies:number;
 readonly referenceBodies:number;
 readonly sketches:number;
 readonly datumPlanes:number;
 readonly joints:number;
 readonly parameters:number;
 readonly suppressedSteps:number;
}
export interface ModelReviewReport {
 readonly summary:ModelReviewSummary;
 readonly findings:readonly ModelReviewFinding[];
 readonly status:'ok'|'warnings'|'errors';
}

export function reviewDocument(doc:CadDocument):ModelReviewReport{
 const findings:ModelReviewFinding[]=[];
 const roots=doc.roots.map(id=>doc.nodes[id]).filter(Boolean);
 const solids=roots.filter(n=>!n.reference);
 const refs=roots.filter(n=>!!n.reference);
 const sketches=Object.values(doc.sketches??{});
 const datums=Object.values(doc.datumPlanes??{});
 const joints=doc.joints??[];
 const paramCount=Object.keys(doc.parametric?.parameters??{}).length;

 if(!roots.length){
  findings.push({
   severity:'info',
   code:'empty-model',
   message:t('Model is empty.'),
   suggestion:t('Add a shape, sketch, or code object to begin.'),
  });
 }

 // 1. Stale exact features
 for(const id of staleExactFeatures(doc)){
  const name=doc.nodes[id]?.name??id;
  findings.push({
   severity:'error',
   code:'stale-exact',
   nodeId:id,
   message:t`Exact feature ${name} is out of date or not computed yet.`,
   suggestion:t('Run Recompute exact (or terminal command recompute exact).'),
  });
 }

 for(const id of behindPlaneSketches(doc))findings.push({
  severity:'warning',
  code:'sketch-behind',
  message:t`Sketch ${doc.sketches![id].name} uses edges of a body that has changed since.`,
  suggestion:t('Run Recompute exact (or terminal command recompute exact).'),
 });

 // 2. Duplicate root names
 const byName=new Map<string,string[]>();
 for(const r of roots){
  const list=byName.get(r.name)??[];
  list.push(r.id);
  byName.set(r.name,list);
 }
 for(const [name,ids] of byName){
  if(ids.length>1){
   findings.push({
    severity:'warning',
    code:'duplicate-name',
    nodeId:ids[0],
    message:t`${ids.length} top-level bodies share the name “${name}”.`,
    suggestion:t('Rename duplicate bodies for clear BOM tables and CLI commands.'),
   });
  }
 }

 // 3. Open sheets, imported meshes, and suppressed timeline steps
 let suppressedSteps=0;
 for(const r of roots){
  if(r.kind==='surface'||(r.kind==='exact-feature'&&r.display?.sheet)){
   findings.push({
    severity:'warning',
    code:'open-sheet',
    nodeId:r.id,
    message:t`${r.name} is an open surface sheet (not a closed solid).`,
    suggestion:t('Use Thicken or Join sheets before 3D printing or STEP solid export.'),
   });
  }else if(r.kind==='mesh'&&meshSolidRefusal(doc,r.id)){
   findings.push({
    severity:'info',
    code:'imported-mesh',
    nodeId:r.id,
    message:t`${r.name} has no exact edges: ${meshSolidRefusal(doc,r.id)!}`,
    suggestion:t('Use Convert to solid for flat Z-extrusions, or Repair mesh before printing.'),
   });
  }
  for(const st of bodySteps(doc,r.id)){
   if(st.suppressed){
    suppressedSteps++;
    findings.push({
     severity:'info',
     code:'suppressed-step',
     nodeId:r.id,
     message:t`Feature step ${st.name} on ${r.name} is currently suppressed.`,
     suggestion:t('Unsuppress it in Objects › Steps (or step unsuppress) to include it in exports.'),
    });
   }
  }
 }

 // 4. Unused sketches
 const usedSketches=new Set<string>();
 for(const n of Object.values(doc.nodes)){
  for(const id of nodeSketchIds(n))usedSketches.add(id);
 }
 for(const sk of sketches){
  if(!usedSketches.has(sk.id)){
   findings.push({
    severity:'info',
    code:'unused-sketch',
    message:t`Sketch ${sk.name} is not used by any solid yet.`,
    suggestion:t('Extrude, revolve, loft, or sweep this sketch, or delete it if no longer needed.'),
   });
  }
 }

 // 5. Unused datum planes
 const usedDatums=new Set<string>();
 for(const sk of sketches){
  if(isDatumPlane(sk.plane))usedDatums.add(sk.plane.datum);
 }
 for(const dp of datums){
  if(!usedDatums.has(dp.id)){
   findings.push({
    severity:'info',
    code:'unused-datum',
    message:t`Datum plane ${dp.name} has no sketches attached.`,
    suggestion:t('Attach a sketch to this datum plane or delete it in Objects › Datum plane….'),
   });
  }
 }

 const status=findings.some(f=>f.severity==='error')?'errors':findings.some(f=>f.severity==='warning')?'warnings':'ok';
 return {
  summary:{
   version:doc.version,
   bodies:solids.length,
   referenceBodies:refs.length,
   sketches:sketches.length,
   datumPlanes:datums.length,
   joints:joints.length,
   parameters:paramCount,
   suppressedSteps,
  },
  findings,
  status,
 };
}

export function formatModelReview(report:ModelReviewReport):string{
 const s=report.summary;
 const lines=[
  t`Model review (v${s.version}): ${s.bodies} solid(s), ${s.referenceBodies} reference/sheet(s), ${s.sketches} sketch(es), ${s.datumPlanes} datum plane(s), ${s.joints} joint(s), ${s.parameters} parameter(s).`,
 ];
 if(!report.findings.length){
  lines.push(t('No issues found.'));
  return lines.join('\n');
 }
 for(const f of report.findings){
  const tag=f.severity==='error'?'[ERROR]':f.severity==='warning'?'[WARN]':'[INFO]';
  lines.push(`${tag} ${f.message} — ${f.suggestion}`);
 }
 return lines.join('\n');
}
