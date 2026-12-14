// SPDX-License-Identifier: BSD-3-Clause
// Meshes (mm, Z up) as an LDraw part file (LDU, −Y up): BFC-certified triangles, edge lines on
// creases and open edges, optional conditional lines on smooth edges.
//
// Adapted from ldraw-stl (https://github.com/CrispStrobe/ldraw-stl, src/core/dat.mjs at defa2e2) by
// its author, CrispStrobe, the sole copyright holder, who contributes this adaptation to CrispCAD
// under BSD-3-Clause (ldraw-stl itself is published under MPL-2.0). See THIRD-PARTY-NOTICES.md and
// docs/LDRAW.md. Changes: TypeScript, several coloured bodies, credit lines, one-line header fields.
import {t} from '@brickwright/cad-core';
import {LdrawError,MM_PER_LDU} from './parse.js';
import {bounds,meshReport,normal,weld} from './mesh.js';

export interface LdrawExportBody {readonly name:string;readonly color:string;readonly positions:ArrayLike<number>;readonly indices:ArrayLike<number>}
export interface LdrawExportOptions {
 readonly title?:string;
 /** File name without or with .dat. */
 readonly name?:string;
 readonly author?:string;
 /** The licence of the user's own mesh, as a `0 !LICENSE` line; never invented. */
 readonly license?:string;
 /** Edge lines where faces meet at more than this angle (degrees, default 30). */
 readonly edgeAngle?:number;
 /** Conditional lines on smooth edges (default false). */
 readonly conditionalLines?:boolean;
 /** bottom-center (default): the origin in the middle of the underside; keep: the model's origin. */
 readonly origin?:'bottom-center'|'keep';
 /** Credit lines written as comments (the sources of bodies made from library files). */
 readonly credits?:readonly string[];
}
export interface LdrawExportReport {triangles:number;edgeLines:number;conditionalLines:number;sizeMm:number[];sizeLdu:number[];watertight:boolean;boundaryEdges:number;nonManifoldEdges:number;inconsistentlyOrientedEdges:number}
export interface LdrawExportFile {readonly name:string;readonly mime:string;readonly text:string;readonly report:LdrawExportReport}
export const LDRAW_EXPORT_MAX_TRIANGLES=500000;
const oneLine=(text:string,max=240)=>text.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
function fmt(x:number){const s=(Math.round(x*10000)/10000).toFixed(4).replace(/\.?0+$/,'');return s==='-0'?'0':s;}
/** A file name LDraw tools accept: letters, digits, `-` and `_`, with .dat. */
export function ldrawFileName(name:string){
 const base=name.replace(/\.dat$/i,'').normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60).toLowerCase();
 return `${base||'part'}.dat`;
}

/** The bodies as one LDraw part. Bodies of one colour take the part's main colour (16); with
 * several colours each body keeps its own as a direct colour (0x2RRGGBB). */
export function exportLdrawPart(bodies:readonly LdrawExportBody[],options:LdrawExportOptions={}):LdrawExportFile{
 const solid=bodies.filter(b=>b.indices.length);
 if(!solid.length)throw new LdrawError(t('There is no solid body to export as an LDraw part.'));
 if(solid.reduce((n,b)=>n+b.indices.length/3,0)>LDRAW_EXPORT_MAX_TRIANGLES)throw new LdrawError(t`The bodies have more than ${LDRAW_EXPORT_MAX_TRIANGLES} triangles, the limit for an LDraw part.`);
 const angle=options.edgeAngle??30;
 if(!Number.isFinite(angle)||angle<0||angle>180)throw new LdrawError(t('The edge angle must be between 0 and 180 degrees.'));
 const several=new Set(solid.map(b=>b.color.toLowerCase())).size>1,k=1/MM_PER_LDU;
 // (X, Y, Z) mm → (X, −Z, Y) LDU: the inverse of the import's rotation.
 const groups=solid.map(body=>{
  const c=several&&/^#[0-9a-f]{6}$/i.test(body.color)?`0x2${body.color.slice(1).toUpperCase()}`:'16',P=body.positions,tris:{c:string;v:number[]}[]=[];
  for(let i=0;i<body.indices.length;i+=3){const v:number[]=[];for(let j=0;j<3;j++){const a=body.indices[i+j]*3;v.push(P[a]*k,-P[a+2]*k,P[a+1]*k);}tris.push({c,v});}
  return tris;
 });
 const all=groups.flat();
 if((options.origin??'bottom-center')==='bottom-center'){
  const {min,max}=bounds(all),shift=[-(min[0]+max[0])/2,-max[1],-(min[2]+max[2])/2];// bottom (max y) at y = 0
  for(const {v} of all)for(let i=0;i<9;i++)v[i]+=shift[i%3];
 }
 const {size}=bounds(all),name=ldrawFileName(options.name??options.title??solid[0].name);
 const lines=[`0 ${oneLine(options.title??solid[0].name)||'Part'}`,`0 Name: ${name}`,`0 Author: ${oneLine(options.author??'')||'CrispCAD user'}`,'0 !LDRAW_ORG Unofficial_Part'];
 // The licence of a user's own mesh is theirs to state; never invent one.
 if(options.license&&oneLine(options.license))lines.push(`0 !LICENSE ${oneLine(options.license)}`);
 lines.push('','0 BFC CERTIFY CCW','','0 // Exported by CrispCAD');
 for(const credit of options.credits??[])for(const part of credit.split(/\r?\n/))if(oneLine(part,4100))lines.push(`0 // ${oneLine(part,4100)}`);
 const report:LdrawExportReport={triangles:0,edgeLines:0,conditionalLines:0,sizeLdu:size.map(x=>+x.toFixed(2)),sizeMm:[size[0],size[2],size[1]].map(x=>+(x*MM_PER_LDU).toFixed(2)),watertight:true,boundaryEdges:0,nonManifoldEdges:0,inconsistentlyOrientedEdges:0};
 const edgeLines:string[]=[],cosLimit=Math.cos(angle*Math.PI/180);
 for(const tris of groups){
  // Each body is welded on its own: bodies that touch stay separate.
  const mesh=weld(tris,1e-3),{verts,faces}=mesh,P=(i:number)=>verts[i].map(fmt).join(' '),check=meshReport(mesh);
  report.triangles+=faces.length;report.boundaryEdges+=check.boundaryEdges;report.nonManifoldEdges+=check.nonManifoldEdges;report.inconsistentlyOrientedEdges+=check.inconsistentlyOrientedEdges;
  if(!check.watertight)report.watertight=false;
  for(const [a,b,c,col] of faces)lines.push(`3 ${col} ${P(a)} ${P(b)} ${P(c)}`);
  const normals=faces.map(([a,b,c])=>normal([...verts[a],...verts[b],...verts[c]]));
  const edges=new Map<string,{p:number;q:number;faces:{f:number;opposite:number}[]}>();
  faces.forEach(([a,b,c],f)=>{for(const [p,q,r] of [[a,b,c],[b,c,a],[c,a,b]]){const key=p<q?`${p},${q}`:`${q},${p}`;let e=edges.get(key);if(!e)edges.set(key,e={p,q,faces:[]});e.faces.push({f,opposite:r});}});
  for(const e of edges.values()){
   const n1=normals[e.faces[0].f],n2=e.faces[1]&&normals[e.faces[1].f],dot=n1&&n2?n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2]:1;
   if(e.faces.length!==2||dot<cosLimit){edgeLines.push(`2 24 ${P(e.p)} ${P(e.q)}`);report.edgeLines++;}
   else if(options.conditionalLines&&dot<0.99999){edgeLines.push(`5 24 ${P(e.p)} ${P(e.q)} ${P(e.faces[0].opposite)} ${P(e.faces[1].opposite)}`);report.conditionalLines++;}
  }
 }
 if(edgeLines.length)lines.push('');
 return {name,mime:'application/x-ldraw',text:[...lines,...edgeLines].join('\r\n')+'\r\n',report};
}
export function formatLdrawExport(file:LdrawExportFile):string{
 const r=file.report;
 return [t`${file.name}: ${r.triangles} triangles, ${r.edgeLines} edge lines, ${r.conditionalLines} conditional lines, ${r.sizeMm.join(' × ')} mm (${r.sizeLdu.join(' × ')} LDU).`,
  ...(r.watertight?[]:[t`Not a closed solid: ${r.boundaryEdges} open, ${r.nonManifoldEdges} non-manifold edges.`])].join('\n');
}
