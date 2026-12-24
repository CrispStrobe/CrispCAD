// SPDX-License-Identifier: BSD-3-Clause
/**
 * Bill of materials: the model's parts with quantities, materials and masses. Linked instances count
 * as their part; standard parts and other generated shapes with the same recipe, material and colour
 * count as one row. Read-only; volumes come from the host (evaluated meshes, or the exact kernel).
 */
import {t} from './i18n.js';
import type {CadDocument} from './document.js';
import {activeRoots} from './assembly.js';
import {bodyMaterial} from './materials.js';

export interface BomRow {
 /** 1-based item number, in model order of each row's first body. */
 readonly item:number;
 readonly name:string;
 readonly quantity:number;
 /** The top-level bodies this row counts. */
 readonly bodies:readonly string[];
 /** For linked instances: the part they share. */
 readonly part?:string;
 readonly kind:string;
 readonly material:string;
 readonly materialName:string;
 readonly densityKgM3:number;
 readonly color:string;
 /** One piece. */
 readonly volumeMm3:number;
 readonly massG:number;
 readonly totalMassG:number;
 /** The assembly group of the first body, outermost first. */
 readonly group?:readonly string[];
 /** LDraw part number and colour (document version 66): equal parts share a row whatever their placement. */
 readonly ldraw?:{readonly part:string;readonly colour:string;readonly colourName?:string};
 /** Some of these pieces did not close on import (open surfaces): counted, their volume unknown unless a closed one gave it. */
 readonly open?:boolean;
}
export interface BomReport {readonly rows:readonly BomRow[];readonly totalQuantity:number;readonly totalMassG:number}

function groupPath(doc:CadDocument,id:string):string[]|undefined{
 const groups=doc.assembly?.groups??[];let group=groups.find(g=>g.members.includes(id));
 const path:string[]=[];
 while(group&&path.length<64){path.unshift(group.name);const parent=group.parent;group=parent?groups.find(g=>g.id===parent):undefined;}
 return path.length?path:undefined;
}
/** Rows of the bill of materials. `volumes` holds each body's volume (mm³); bodies without one are left out. */
export function billOfMaterials(doc:CadDocument,volumes:ReadonlyMap<string,number>):BomReport{
 const rows=new Map<string,{name:string;bodies:string[];part?:string;kind:string;volume:number;color:string;material:ReturnType<typeof bodyMaterial>;ldraw?:BomRow['ldraw'];open:boolean}>();
 const instanced=new Set(Object.values(doc.nodes).flatMap(node=>node.kind==='instance'?[node.source]:[]));
 for(const id of activeRoots(doc)){
  const node=doc.nodes[id],tag=doc.instructions?.parts?.[id],open=!!tag&&(node as {surface?:boolean}).surface===true;
  // An LDraw part that stayed open is still a piece of the kit: it is counted, without a volume of its own.
  if(node.role==='hole'||node.reference&&!open||!open&&!volumes.has(id))continue;
  // A linked instance is its source part: the part's own body counts in the same row, and an instance
  // without a material of its own takes the part's.
  const part=node.kind==='instance'?node.source:instanced.has(id)?id:undefined,source=part?doc.nodes[part]:undefined;
  const material=bodyMaterial(node.kind==='instance'&&!node.physics&&source?source as typeof node:node);
  const key=tag?`ldraw:${tag.part.toLowerCase()}|${tag.colour.toLowerCase()}|${material.material}|${material.densityKgM3}`:part?`part:${part}|${material.material}|${material.densityKgM3}|${node.color.toLowerCase()}`:node.generator?`recipe:${JSON.stringify(node.generator)}|${node.kind}|${material.material}|${material.densityKgM3}|${node.color.toLowerCase()}`:node.kind==='code'?`code:${JSON.stringify(node.program)}|${material.material}|${material.densityKgM3}|${node.color.toLowerCase()}`:`body:${id}`;
  const row=rows.get(key),volume=volumes.get(id);
  if(row){row.bodies.push(id);if(row.open&&!open&&volume!==undefined){row.volume=volume;}row.open&&=open;continue;}
  rows.set(key,{name:tag?.title??(tag?node.name.replace(/\s+\d+$/,''):source?.name??node.name),bodies:[id],...(part?{part}:{}),kind:source?.kind??node.kind,volume:volume??0,color:node.color.toLowerCase(),material,
   ...(tag?{ldraw:{part:tag.part,colour:tag.colour,...(tag.colourName?{colourName:tag.colourName}:{})}}:{}),open});
 }
 const list=[...rows.values()].map((row,index):BomRow=>{
  const massG=row.material.densityKgM3*row.volume*1e-6,group=groupPath(doc,row.bodies[0]);
  return {item:index+1,name:row.name,quantity:row.bodies.length,bodies:row.bodies,...(row.part?{part:row.part}:{}),kind:row.kind,material:row.material.material,materialName:row.material.materialName,densityKgM3:row.material.densityKgM3,color:row.color,volumeMm3:row.volume,massG,totalMassG:massG*row.bodies.length,...(group?{group}:{}),...(row.ldraw?{ldraw:row.ldraw}:{}),...(row.open?{open:true}:{})};
 });
 return {rows:list,totalQuantity:list.reduce((sum,row)=>sum+row.quantity,0),totalMassG:list.reduce((sum,row)=>sum+row.totalMassG,0)};
}
const fmt=(value:number,digits=3)=>String(+value.toFixed(digits));
export function formatBom(report:BomReport):string{
 if(!report.rows.length)return t('The bill of materials is empty: there are no solid bodies.');
 return [t('Bill of materials:'),...report.rows.map(row=>`  ${row.item}. ${row.quantity} × ${row.name}${row.ldraw?` · ${row.ldraw.part} ${(row.ldraw.colourName??row.ldraw.colour).replace(/_/g,' ')}`:''}${row.open?` · ${t('open surface, volume unknown')}`:''} · ${row.materialName} · ${fmt(row.volumeMm3)} mm³ · ${fmt(row.massG,2)} g${row.quantity>1?` (${fmt(row.totalMassG,2)} g)`:''}${row.group?` · ${row.group.join(' › ')}`:''}`),
  t`Total: ${report.totalQuantity} parts, ${fmt(report.totalMassG,2)} g.`].join('\n');
}
/** CSV (RFC 4180) with a header row, for spreadsheets. */
export function bomCsv(report:BomReport):string{
 const cell=(value:string|number)=>{const text=String(value);return /[",\n\r]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;};
 const header=['item','quantity','name','kind','material','density_kg_m3','color','volume_mm3','mass_g','total_mass_g','group','bodies'];
 return [header,...report.rows.map(row=>[row.item,row.quantity,row.name,row.kind,row.materialName,row.densityKgM3,row.color,+row.volumeMm3.toFixed(6),+row.massG.toFixed(6),+row.totalMassG.toFixed(6),row.group?.join(' / ')??'',row.bodies.join(' ')])].map(line=>line.map(cell).join(',')).join('\r\n')+'\r\n';
}
/** A Markdown table with the totals below, for notes and pages. */
export function bomMarkdown(report:BomReport):string{
 if(!report.rows.length)return formatBom(report)+'\n';
 const cell=(value:string|number)=>String(value).replace(/\\/g,'\\\\').replace(/\|/g,'\\|').replace(/[\r\n]+/g,' ');
 const row=(cells:readonly (string|number)[])=>`| ${cells.map(cell).join(' | ')} |`;
 return [row([t('No.'),t('Quantity'),t('Name'),t('Material'),t('Mass (g)'),t('Total mass (g)'),t('Group')]),'| ---: | ---: | --- | --- | ---: | ---: | --- |',
  ...report.rows.map(r=>row([r.item,r.quantity,r.name,r.materialName,fmt(r.massG,2),fmt(r.totalMassG,2),r.group?.join(' / ')??''])),'',t`Total: ${report.totalQuantity} parts, ${fmt(report.totalMassG,2)} g.`,''].join('\n');
}
