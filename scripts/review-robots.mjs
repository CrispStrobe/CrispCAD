// SPDX-License-Identifier: BSD-3-Clause
// Build the packages first. Use the same documents, CSG and renderer as the editor and CLI.
import {previewBodies} from './lib/robot-preview.mjs';
import {reviewRobotCycle,robotCycleParts} from './lib/robot-cycle-review.mjs';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {basename,join} from 'node:path';
import {createHash} from 'node:crypto';
import {parseArgs} from 'node:util';
import {localToWorldPoint,serializeDocument} from '@brickwright/cad-core';
import {extractCadProject} from '@brickwright/cad-brickwright';
import {createGeometryKernel,exportMeshIssues,meshPieces,renderBodies} from '@brickwright/cad-geometry';
import {shapeCatalog,createPresetDocument} from '../packages/editor/dist/shapes.js';

const {values,positionals}=parseArgs({allowPositionals:true,options:{
 out:{type:'string'},cycles:{type:'boolean'},archives:{type:'string'},'write-previews':{type:'boolean'},
}});
const robots=shapeCatalog.filter(p=>p.category==='Robots');
for(const id of positionals)if(!robots.some(p=>p.id===id))throw new Error('Unknown robot preset '+id);
if(values.cycles)for(const id of positionals.length?positionals:robotCycleParts.keys()){
 if(!robots.some(p=>p.id===id)||!robotCycleParts.has(id))throw new Error('No motion scenario for '+id);
}
if(values.archives&&!values.cycles)throw new Error('--archives requires --cycles');
if(values['write-previews']&&(positionals.length||values.cycles))throw new Error('Regenerate the entire preview set together');
const archives=values.archives&&JSON.parse(readFileSync(join(values.archives,'manifest.json'),'utf8')).examples;
if(values.archives&&!Array.isArray(archives))throw new Error('Invalid robot archive manifest');
function robotDocument(id){
 if(!archives)return {doc:createPresetDocument(id)};
 const matches=archives.filter(row=>row.id===id);
 const file=matches[0]?.file;
 if(matches.length!==1||typeof file!=='string'||basename(file)!==file||!file.endsWith('.sb3')){
  throw new Error('Invalid archive manifest entry for '+id);
 }
 const bytes=readFileSync(join(values.archives,file));
 if(bytes.length!==matches[0].bytes||createHash('sha256').update(bytes).digest('hex')!==matches[0].sha256){
  throw new Error('Archive does not match manifest for '+id);
 }
 const doc=extractCadProject(bytes);
 if(doc?.id!==id)throw new Error('Invalid archived CAD document for '+id);
 return {doc,archive:{file,sha256:matches[0].sha256}};
}

if(values.out)mkdirSync(values.out);
const kernel=await createGeometryKernel({wasmBinary:readFileSync(new URL('../node_modules/manifold-3d/manifold.wasm',import.meta.url))});
const previews={},reports=[];
for(const {id} of robots){
 if(positionals.length&&!positionals.includes(id))continue;
 if(values.cycles&&!robotCycleParts.has(id))continue;
 const {doc,archive}=robotDocument(id);
 const geometry=kernel.evaluate(doc),{bodies}=geometry;
 const parts=bodies.filter(b=>doc.nodes[b.id].kind==='code');
 const issues=[],hardware=[];
 if(!parts.length)issues.push('missing CAD Script parts');
 for(const b of parts){
  if(!(b.volume>0))issues.push(b.id+' has no positive volume');
  if(meshPieces(b)!==1)issues.push(b.id+' has multiple shells');
  if(/-(print|fit|carrier)$/.test(id)&&Math.abs(b.bounds.min[2])>1e-4)issues.push(b.id+' off bed at '+b.bounds.min[2]);
 }
 for(const tracer of doc.tracers??[]){
  const {bounds}=bodies.find(b=>b.id===tracer.bodyId);
  const position=localToWorldPoint(tracer.point,doc.nodes[tracer.bodyId].transform);
  if(position.some((v,i)=>v<bounds.min[i]-1e-4||v>bounds.max[i]+1e-4))issues.push(tracer.id+' outside body bounds');
 }
 for(const issue of exportMeshIssues(parts))issues.push(issue);
 for(const pair of kernel.interference(bodies).interfering){
  // The purchased TT meshes have a small shaft/casing intersection on each side.
  const motor=['robot-tt-rover','robot-atlas-forklift','robot-steerable-rover'].includes(id)
   &&['left','right'].some(side=>[pair.a,pair.b].sort().join('/')===side+'-casing/'+side+'-shaft');
  (motor&&pair.volumeMm3<.1?hardware:issues).push(pair);
 }
 const report={id,parts:parts.length,hardware,issues,...(archive&&{archive})};
 const base=values.out&&join(values.out,id);
 if(values.cycles){
  const cycle=await reviewRobotCycle(id,kernel,doc,geometry,base);
  const {report:motion,...summary}=cycle;
  report.cycle=summary;
  if(base)writeFileSync(base+'.motion.json',JSON.stringify(motion,null,2)+'\n');
 }
 reports.push(report);
 console.log(JSON.stringify(report));
 if(issues.length||report.cycle?.passed===false)process.exitCode=1;
 const display=values.out||values['write-previews']?previewBodies(doc,geometry):[];
 if(base){
  writeFileSync(base+'.bcad',serializeDocument(doc));
  writeFileSync(base+'.png',renderBodies(display,'iso',440));
  // A tall frame can hide loose parts behind it in the isometric view.
  if(id.endsWith('-print'))writeFileSync(base+'.top.png',renderBodies(display,'top',440));
  for(const part of parts)writeFileSync(base+'.'+part.id+'.cadcode',doc.nodes[part.id].program.source);
 }
 if(values['write-previews'])previews[id]=Buffer.from(renderBodies(display,'iso',128)).toString('base64');
}
if(values.out)writeFileSync(join(values.out,'review.json'),JSON.stringify(reports,null,2)+'\n');
if(values['write-previews']&&!process.exitCode){
 writeFileSync(new URL('../packages/editor/src/robot-assets/previews.json',import.meta.url),JSON.stringify(previews,null,1)+'\n');
}
