// SPDX-License-Identifier: BSD-3-Clause
/**
 * Section probe (read-only): the model cut at a plane, with the area, perimeter and loops (outer
 * boundaries and holes) of each body's section, and a stack scan that cuts at evenly spaced planes
 * along the normal to find the thinnest section (the smallest cross-section area that still has
 * material, where a part is weakest under tension or bending).
 *
 *   section <x|y|z|-x|-y|-z|X,Y,Z> [at <mm>] [scan [<planes>]] [all|"name"|id ...]
 *
 * Core holds the plain data, the command parser and the text formatter; a host slices the evaluated
 * meshes (Manifold, packages/geometry/src/analysis/section-probe.ts). Nothing here touches the
 * model: no history entry, no document version.
 */
import type {CadDocument,Vec3} from './document.js';
import type {CadSession} from './session.js';
import {commandNumber,commandTokens} from './command-arguments.js';
import {t} from './i18n.js';

export const SECTION_PROBE_VERSION=1;
export const SECTION_SCAN_DEFAULT_PLANES=20;
export const SECTION_SCAN_MAX_PLANES=200;
export interface SectionProbeRequest {
 /** Plane normal (need not be unit length). */
 readonly normal:Vec3;
 /** Signed distance of the plane from the origin along the unit normal (mm); default: the middle of the bodies. */
 readonly offset?:number;
 /** Also cut at `planes` evenly spaced planes across the bodies (a stack scan). */
 readonly scan?:{readonly planes:number};
 /** Top-level body ids; empty: every solid body. */
 readonly bodies:readonly string[];
}
export interface SectionMeasure {
 readonly areaMm2:number;
 readonly perimeterMm:number;
 /** Closed boundary loops: outer boundaries plus holes. */
 readonly loops:number;
 readonly holes:number;
 /** Separate pieces of material (outer boundaries). */
 readonly regions:number;
}
export interface SectionBody extends SectionMeasure {readonly id:string;readonly name:string}
export interface SectionSample extends SectionMeasure {readonly offset:number}
export interface SectionProbeReport {
 readonly version:typeof SECTION_PROBE_VERSION;
 /** Unit normal. */
 readonly normal:Vec3;
 readonly offset:number;
 /** Extent of the probed bodies along the normal. */
 readonly range:{readonly min:number;readonly max:number};
 /** Bodies the plane cuts. */
 readonly bodies:readonly SectionBody[];
 /** Probed bodies the plane does not cut. */
 readonly missed:readonly {readonly id:string;readonly name:string}[];
 readonly total:SectionMeasure;
 readonly scan?:{
  readonly samples:readonly SectionSample[];
  /** The smallest section that has material, or null when no plane cuts any. */
  readonly thinnest:SectionSample|null;
  readonly largest:SectionSample|null;
 };
}
export interface SectionProbeHost {
 probe(document:CadDocument,request:SectionProbeRequest,signal?:AbortSignal):Promise<SectionProbeReport>;
}

const AXES:Record<string,Vec3>={x:[1,0,0],y:[0,1,0],z:[0,0,1],'-x':[-1,0,0],'-y':[0,-1,0],'-z':[0,0,-1]};
const quote=(value:string)=>/^[A-Za-z0-9_-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const fmt=(value:number,digits=3)=>String(Number(value.toFixed(digits))+0);
const usage=()=>t('Usage: section <x|y|z|-x|-y|-z|X,Y,Z> [at <mm>] [scan [<planes>]] [all|"name"|id ...]');

/** A normal from x, -z or X,Y,Z. */
export function sectionNormal(text:string):Vec3{
 const axis=AXES[text.toLowerCase()];
 if(axis)return [...axis];
 const parts=text.split(',');
 if(parts.length!==3)throw new Error(usage());
 const normal=parts.map(commandNumber) as Vec3;
 if(!(Math.hypot(...normal)>1e-9))throw new Error(t('The section normal must not be zero.'));
 return normal;
}
/** The axis name of an axis-aligned unit normal (for "z = 5 mm"), or undefined. */
function axisName(normal:Vec3){
 return Object.entries(AXES).find(([,axis])=>axis.every((v,i)=>Math.abs(v-normal[i])<1e-12))?.[0];
}

export function parseSectionProbeCommand(session:CadSession,tail:string):{request:SectionProbeRequest;invocation:string}{
 const tokens=commandTokens(tail),doc=session.state.document;
 if(!tokens.length)throw new Error(usage());
 const normalText=tokens[0].value,normal=sectionNormal(normalText);
 let offset:number|undefined,planes:number|undefined;const targets:{value:string;quoted:boolean}[]=[];
 for(let i=1;i<tokens.length;i++){
  const token=tokens[i],word=token.quoted?'':token.value.toLowerCase();
  if(word==='at'){
   if(!tokens[i+1])throw new Error(usage());
   offset=commandNumber(tokens[++i].value);
   if(Math.abs(offset)>1e6)throw new Error(t('Enter a value between -1000000 and 1000000 mm.'));
  }else if(word==='scan'){
   planes=SECTION_SCAN_DEFAULT_PLANES;
   const next=tokens[i+1];
   if(next&&!next.quoted&&/^\d+$/.test(next.value)){
    planes=Number(next.value);i++;
    if(planes<2||planes>SECTION_SCAN_MAX_PLANES)throw new Error(t`Scan between 2 and ${SECTION_SCAN_MAX_PLANES} planes.`);
   }
  }else targets.push(token);
 }
 let bodies:string[]=[];
 if(targets.length&&!(targets.length===1&&!targets[0].quoted&&targets[0].value.toLowerCase()==='all')){
  bodies=[...new Set(targets.map(({value})=>{
   if(doc.roots.includes(value))return value;
   const matches=doc.roots.filter(id=>doc.nodes[id].name===value);
   if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${value}`);
   return matches[0];
  }))];
 }
 if(bodies.some(id=>doc.nodes[id].reference||doc.nodes[id].role==='hole'))throw new Error(t('Reference helpers and hole cutters have no material to section.'));
 if(!doc.roots.some(id=>!doc.nodes[id].reference&&doc.nodes[id].role!=='hole'))throw new Error(t('The design has no solid bodies to section.'));
 const normalWord=axisName(normal)??normal.map(v=>fmt(v,6)).join(',');
 const request:SectionProbeRequest={normal,...(offset!==undefined?{offset}:{}),...(planes!==undefined?{scan:{planes}}:{}),bodies};
 return {request,invocation:`section ${normalWord}${offset!==undefined?' at '+fmt(offset,6):''}${planes!==undefined?' scan '+planes:''} ${bodies.length?bodies.map(quote).join(' '):'all'}`};
}

/** "z = 5 mm", or "5 mm along 0.6, 0.8, 0". */
export function sectionPlaneLabel(normal:Vec3,offset:number):string{
 const axis=axisName(normal);
 if(axis)return axis.startsWith('-')?`${axis.slice(1)} = ${fmt(-offset)} mm`:`${axis} = ${fmt(offset)} mm`;
 return t`${fmt(offset)} mm along ${normal.map(v=>fmt(v,4)).join(', ')}`;
}
export function formatSectionMeasure(measure:SectionMeasure):string{
 return t`area ${fmt(measure.areaMm2)} mm² · perimeter ${fmt(measure.perimeterMm)} mm · ${measure.loops} loops (${measure.holes} holes) · ${measure.regions} regions`;
}
/** The report as text for the terminal and the CLI. */
export function formatSectionProbeReport(report:SectionProbeReport):string{
 const lines=[t`Section at ${sectionPlaneLabel(report.normal,report.offset)}: ${report.bodies.length} bodies cut`];
 for(const body of report.bodies)lines.push(`  ${body.name}: ${formatSectionMeasure(body)}`);
 if(report.bodies.length>1)lines.push(`  ${t('Total')}: ${formatSectionMeasure(report.total)}`);
 if(report.missed.length)lines.push('  '+t`Not cut: ${report.missed.map(body=>body.name).join(', ')}`);
 if(report.scan){
  const {samples,thinnest,largest}=report.scan;
  lines.push(t`Stack scan: ${samples.length} planes from ${sectionPlaneLabel(report.normal,samples[0]?.offset??report.range.min)} to ${sectionPlaneLabel(report.normal,samples.at(-1)?.offset??report.range.max)}`);
  if(thinnest&&largest){
   lines.push('  '+t`Thinnest section: ${fmt(thinnest.areaMm2)} mm² at ${sectionPlaneLabel(report.normal,thinnest.offset)}`);
   lines.push('  '+t`Largest section: ${fmt(largest.areaMm2)} mm² at ${sectionPlaneLabel(report.normal,largest.offset)}`);
  }else lines.push('  '+t('No plane of the scan cuts material.'));
  for(const sample of samples)lines.push(`  ${sectionPlaneLabel(report.normal,sample.offset)}: ${t`${fmt(sample.areaMm2)} mm² · ${sample.loops} loops`}`);
 }
 return lines.join('\n');
}
