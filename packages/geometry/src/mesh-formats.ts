// SPDX-License-Identifier: BSD-3-Clause AND MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors (the PLY and 3MF readers, MIT)
// Copyright (c) CrispCAD contributors (BSD-3-Clause)
//
// Mesh exchange beyond STL: OBJ, PLY and 3MF import (one mesh body per object, with its colour where
// the file gives one) and OBJ export with per-body colours.
//
// The PLY header and record reading and the 3MF package, component, unit and transform handling are
// adapted from kernelCAD (CrispStrobe/crispcad-kernel-lab src/kernel/backends/occt/importPly.ts,
// import3mf.ts and import3mfPackage.ts at f7451981b; MIT, see THIRD-PARTY-NOTICES.md), including
// its acceptance of per-face texture coordinate lists in PLY (upstream 85699216c).
// Modifications: they return triangle soups with names and colours for CrispCAD mesh bodies instead
// of OCCT faceted solids, read PLY and 3MF colours (vertex red/green/blue, 3MF base materials and
// colour groups), do not weld or validate solids (the mesh body's own checks and STL's shell
// orientation apply), and use CrispCAD's limits and translated messages. The OBJ reader and writer
// are original.
import {strToU8,unzipSync,zipSync} from 'fflate';
import {createDocument,identityTransform,newId,readAttributionManifest,sha256HexSync,t,ATTRIBUTION_MANIFEST_MAX_BYTES,DECLARED_LICENCE_DOCUMENT_VERSION} from '@brickwright/cad-core';
import type {CadDocument,ImportedAttribution} from '@brickwright/cad-core';
import {ATTRIBUTION_3MF_PARTS,importSTL,orientShells} from './files.js';
import type {BodyMesh} from './kernel.js';
import {checkMeshTopology,weldMesh} from './analysis/mesh-topology.js';

/** One imported body: a triangle soup in millimetres (indices 0…n−1), its name and colour if known. */
export interface ImportedMeshBody {name:string;color?:string;positions:number[];indices:number[];reoriented?:number;/** The 3MF object the body is. */objectId?:string}
export type MeshImportFormat='obj'|'ply'|'3mf';
export const MESH_IMPORT_FORMATS:readonly MeshImportFormat[]=['obj','ply','3mf'];
/** Same budgets as STL import: 16 MiB of file, 250 000 vertices (≈83 000 triangles) over all bodies. */
const MAX_BYTES=16*1024*1024,MAX_COORDINATES=750000,MAX_BODIES=256;

const hex=(r:number,g:number,b:number)=>'#'+[r,g,b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
function finish(bodies:ImportedMeshBody[],format:string):ImportedMeshBody[]{
 const kept=bodies.filter(body=>body.positions.length>=9);
 if(!kept.length)throw new Error(t`The ${format} file has no triangles.`);
 if(kept.length>MAX_BODIES)throw new Error(t`The ${format} file has more than ${MAX_BODIES} objects.`);
 const total=kept.reduce((sum,body)=>sum+body.positions.length,0);
 if(total>MAX_COORDINATES||kept.some(body=>body.positions.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6)))throw new Error(t`The ${format} file has invalid or excessive triangle data.`);
 return kept.map(body=>{const reoriented=orientShells(body.positions);return {...body,indices:Array.from({length:body.positions.length/3},(_,i)=>i),...(reoriented?{reoriented}:{})};});
}
const checkSize=(bytes:Uint8Array,format:string)=>{if(bytes.byteLength>MAX_BYTES)throw new Error(t`The ${format} file exceeds 16 MiB.`);};
/** Imports by file extension; undefined for other formats. */
export function importMeshFile(name:string,bytes:Uint8Array,options:{mtl?:string}={}):ImportedMeshBody[]|undefined{
 const extension=/\.(obj|ply|3mf)$/i.exec(name)?.[1].toLowerCase();
 return extension==='obj'?importOBJ(bytes,options.mtl):extension==='ply'?importPLY(bytes):extension==='3mf'?import3MF(bytes):undefined;
}

/**
 * A document fragment of mesh bodies from an STL, OBJ, PLY or 3MF file, as the editor's Import adds it:
 * one body per object of the file with its name and colour where the file gives them, else the file
 * name and the import colour. `reoriented` counts shells that were turned to face outward.
 * A 3MF that CrispCAD wrote with recorded sources brings its provenance records back
 * (attribution-import.ts). Undefined for other file types.
 */
export function meshFileFragment(name:string,bytes:Uint8Array,options:{mtl?:string;/** The user confirmed non-commercial use (a 3MF whose credits name -NC sources). */nonCommercial?:boolean}={}):{fragment:CadDocument;reoriented:number;/** Credits a CrispCAD 3MF brought along. */attribution?:{records:number;changed:boolean};/** Bodies that are not closed solids: imported as references, to be repaired. */open?:string[]}|undefined{
 const title=name.replace(/^.*[\\/]/,'').replace(/\.(stl|obj|ply|3mf)$/i,'');
 let meshes:ImportedMeshBody[]|undefined;
 if(/\.stl$/i.test(name)){if(bytes.byteLength>MAX_BYTES)throw new Error(t`The ${'STL'} file exceeds 16 MiB.`);const {positions,indices,reoriented}=importSTL(bytes);meshes=[{name:title,positions,indices,...(reoriented?{reoriented}:{})}];}
 else meshes=importMeshFile(name,bytes,options);
 if(!meshes)return undefined;
 const attribution=/\.3mf$/i.test(name)?packageAttribution(bytes,options):undefined,used=new Set<string>();
 const fragment=createDocument(title),names=new Set<string>(),open:string[]=[];let reoriented=0;
 for(const mesh of meshes){
  const id=newId(),base=(mesh.name.trim()||title).slice(0,150);let unique=base;for(let n=2;names.has(unique);n++)unique=`${base} ${n}`;names.add(unique);
  fragment.nodes[id]={positions:mesh.positions,indices:mesh.indices,id,kind:'mesh',name:unique,color:mesh.color??'#eea52b',transform:identityTransform()};
  // A mesh that is not a closed solid comes in as a reference (shown, not printed) until `repair` closes it (P27).
  if(!closedSolid(mesh)){Object.assign(fragment.nodes[id],{reference:true,surface:true});open.push(unique);fragment.version=Math.max(fragment.version,30) as CadDocument['version'];}
  const sources=attribution?.recordsOf(mesh.objectId??'')??[];if(sources.length){fragment.nodes[id].provenance=[...sources];sources.forEach(ref=>used.add(ref));}
  fragment.roots.push(id);reoriented+=mesh.reoriented??0;
 }
 if(used.size){fragment.version=DECLARED_LICENCE_DOCUMENT_VERSION;fragment.provenance={version:1,records:attribution!.records.filter(r=>used.has(r.id))};}
 return {fragment,reoriented,...(open.length?{open}:{}),...(used.size?{attribution:{records:used.size,changed:attribution!.changed}}:{})};
}
/** The attribution manifest of a 3MF package, if it is one of ours; only its two parts are unpacked. */
function packageAttribution(bytes:Uint8Array,confirmed:{nonCommercial?:boolean}):ImportedAttribution|undefined{
 const manifest=ATTRIBUTION_3MF_PARTS.manifest.toLowerCase(),model='3d/3dmodel.model',path=(name:string)=>name.replace(/^\/+/,'').toLowerCase();
 const checked=(size:number)=>{if(size>ATTRIBUTION_MANIFEST_MAX_BYTES)throw new Error(t('The credits in this 3MF (Metadata/attribution.json) are too large to read. Nothing was imported, so that no credit is lost.'));return true;};
 const files=unzipSync(bytes,{filter:file=>path(file.name)===model||path(file.name)===manifest&&checked(file.originalSize)}),part=(wanted:string)=>Object.entries(files).find(([name])=>path(name)===wanted)?.[1];
 const found=part(manifest);return found&&readAttributionManifest(found,sha256HexSync(part(model)??new Uint8Array()),confirmed);
}

// --- OBJ --------------------------------------------------------------------------------------------

/** Every edge has two triangles running it opposite ways, and the volume is positive: Manifold builds it. */
function closedSolid(mesh:{positions:number[];indices:number[]}):boolean{
 const welded=weldMesh({positions:new Float32Array(mesh.positions),indices:new Uint32Array(mesh.indices)});if(!checkMeshTopology(welded).watertight)return false;
 const P=welded.vertices,T=welded.triangles;let volume=0;
 for(let i=0;i<T.length;i+=3){const a=T[i]*3,b=T[i+1]*3,c=T[i+2]*3;volume+=P[a]*(P[b+1]*P[c+2]-P[b+2]*P[c+1])-P[a+1]*(P[b]*P[c+2]-P[b+2]*P[c])+P[a+2]*(P[b]*P[c+1]-P[b+1]*P[c]);}
 return volume>0;
}
/** Diffuse colours (Kd) of an MTL file by material name. */
export function parseMTL(text:string):Map<string,string>{
 const colors=new Map<string,string>();let current:string|undefined;
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim(),[key,...rest]=line.split(/\s+/);
  if(key==='newmtl')current=rest.join(' ');
  else if(key==='Kd'&&current!==undefined){const [r,g,b]=rest.map(Number);if([r,g,b].every(Number.isFinite))colors.set(current,hex(r*255,g*255,b*255));}
 }
 return colors;
}
/**
 * Wavefront OBJ: `v` (with optional vertex colour r g b in 0…1), `f` polygons (fan-triangulated;
 * `v`, `v/vt`, `v//vn`, `v/vt/vn`, negative indices), `o` and `g` start a new body, `usemtl`
 * colours with the companion MTL text when given. Lines, points, curves and textures are ignored.
 */
export function importOBJ(bytes:Uint8Array,mtl?:string):ImportedMeshBody[]{
 checkSize(bytes,'OBJ');
 const text=new TextDecoder().decode(bytes),materials=mtl?parseMTL(mtl):new Map<string,string>();
 const vertices:number[]=[],vertexColors:(number[]|undefined)[]=[],bodies:(ImportedMeshBody&{colorSum?:number[];colorCount?:number})[]=[];
 let body:(typeof bodies)[number]|undefined,pendingName='',material:string|undefined,sawFace=false;
 const current=()=>{if(!body){body={name:pendingName,positions:[],indices:[]};if(material&&materials.has(material))body.color=materials.get(material);bodies.push(body);}return body;};
 const vertex=(token:string)=>{
  const index=Number(token.split('/')[0]);
  const resolved=index<0?vertices.length/3+index:index-1;
  if(!Number.isInteger(index)||index===0||resolved<0||resolved>=vertices.length/3)throw new Error(t('The OBJ file has a face that references a missing vertex.'));
  return resolved;
 };
 for(const raw of text.split(/\r?\n/)){
  const line=raw.replace(/#.*/,'').trim();if(!line)continue;
  const [key,...rest]=line.split(/\s+/);
  if(key==='v'){
   const values=rest.map(Number);
   if(values.length<3||values.slice(0,3).some(v=>!Number.isFinite(v)))throw new Error(t('The OBJ file has an invalid vertex.'));
   vertices.push(values[0],values[1],values[2]);vertexColors.push(values.length>=6&&values.slice(3,6).every(Number.isFinite)?values.slice(3,6):undefined);
   if(vertices.length>MAX_COORDINATES*4)throw new Error(t`The ${'OBJ'} file has invalid or excessive triangle data.`);
  }else if(key==='o'||key==='g'){
   const name=rest.join(' ').trim();
   // A new group starts a new body only once the current one has faces.
   if(body&&body.positions.length){body=undefined;}
   pendingName=name;if(body)body.name=name;
  }else if(key==='usemtl'){
   material=rest.join(' ');
   if(body&&body.positions.length&&materials.has(material)&&body.color!==materials.get(material)){body=undefined;}
   else if(body&&!body.positions.length&&materials.has(material))body.color=materials.get(material);
  }else if(key==='f'){
   const corners=rest.map(vertex);if(corners.length<3)continue;
   const target=current();sawFace=true;
   for(let i=1;i+1<corners.length;i++)for(const corner of [corners[0],corners[i],corners[i+1]]){
    target.positions.push(vertices[3*corner],vertices[3*corner+1],vertices[3*corner+2]);
    const color=vertexColors[corner];if(color){target.colorSum??=[0,0,0];target.colorCount=(target.colorCount??0)+1;color.forEach((v,k)=>target.colorSum![k]+=v);}
   }
   if(target.positions.length>MAX_COORDINATES)throw new Error(t`The ${'OBJ'} file has invalid or excessive triangle data.`);
  }
 }
 if(!sawFace)throw new Error(t`The ${'OBJ'} file has no triangles.`);
 return finish(bodies.map(({colorSum,colorCount,...b})=>({...b,...(!b.color&&colorSum&&colorCount?{color:hex(...colorSum.map(v=>v/colorCount*255) as [number,number,number])}:{})})),'OBJ');
}
/** OBJ text with one `o` per body and a material per colour, plus the MTL text it names. */
export function exportOBJ(bodies:readonly BodyMesh[],mtlName='model.mtl'):{obj:string;mtl:string}{
 bodies=bodies.filter(body=>!body.reference&&!body.hole&&body.indices.length>0);
 if(!bodies.length)throw new Error(t('The design has no solid triangles to export'));
 const colors=[...new Set(bodies.map(body=>(/^#[0-9a-f]{6}$/i.test(body.color)?body.color:'#cccccc').toLowerCase()))];
 const materialName=(color:string)=>'color_'+color.slice(1);
 const objLines=['# CrispCAD OBJ, millimetres',`mtllib ${mtlName}`];let base=1;
 const number=(v:number)=>String(+v.toPrecision(9));
 for(const body of bodies){
  const color=(/^#[0-9a-f]{6}$/i.test(body.color)?body.color:'#cccccc').toLowerCase();
  objLines.push(`o ${body.name.replace(/[\r\n]+/g,' ')||'Body'}`,`usemtl ${materialName(color)}`);
  for(let i=0;i<body.positions.length;i+=3)objLines.push(`v ${number(body.positions[i])} ${number(body.positions[i+1])} ${number(body.positions[i+2])}`);
  for(let i=0;i<body.indices.length;i+=3)objLines.push(`f ${body.indices[i]+base} ${body.indices[i+1]+base} ${body.indices[i+2]+base}`);
  base+=body.positions.length/3;
 }
 const mtl=['# CrispCAD materials',...colors.flatMap(color=>{const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255);return [`newmtl ${materialName(color)}`,`Kd ${+r.toFixed(6)} ${+g.toFixed(6)} ${+b.toFixed(6)}`,'Ka 0 0 0','Ks 0 0 0','d 1','illum 1',''];})];
 return {obj:objLines.join('\n')+'\n',mtl:mtl.join('\n')};
}

/** `<title>.obj` and `<title>.mtl` in one ZIP, so the colours travel with the mesh. */
/** `credits`: lines for recorded sources (core attributionLines), written as comments at the top. */
export function exportOBJArchive(bodies:readonly BodyMesh[],title:string,credits:readonly string[]=[]):Uint8Array{
 const {obj,mtl}=exportOBJ(bodies,`${title}.mtl`);
 return zipSync({[`${title}.obj`]:strToU8(credits.map(line=>`# ${line}\n`).join('')+obj),[`${title}.mtl`]:strToU8(mtl)});
}

// --- PLY (adapted from kernelCAD importPly.ts) --------------------------------------------------

type Scalar='char'|'int8'|'uchar'|'uint8'|'short'|'int16'|'ushort'|'uint16'|'int'|'int32'|'uint'|'uint32'|'float'|'float32'|'double'|'float64';
type PlyProperty={kind:'scalar';type:Scalar;name:string}|{kind:'list';countType:Scalar;itemType:Scalar;name:string};
const WIDTH:Record<Scalar,number>={char:1,int8:1,uchar:1,uint8:1,short:2,int16:2,ushort:2,uint16:2,int:4,int32:4,uint:4,uint32:4,float:4,float32:4,double:8,float64:8};
const READ:Record<Scalar,(view:DataView,offset:number,little:boolean)=>number>={
 char:(v,o)=>v.getInt8(o),int8:(v,o)=>v.getInt8(o),uchar:(v,o)=>v.getUint8(o),uint8:(v,o)=>v.getUint8(o),
 short:(v,o,l)=>v.getInt16(o,l),int16:(v,o,l)=>v.getInt16(o,l),ushort:(v,o,l)=>v.getUint16(o,l),uint16:(v,o,l)=>v.getUint16(o,l),
 int:(v,o,l)=>v.getInt32(o,l),int32:(v,o,l)=>v.getInt32(o,l),uint:(v,o,l)=>v.getUint32(o,l),uint32:(v,o,l)=>v.getUint32(o,l),
 float:(v,o,l)=>v.getFloat32(o,l),float32:(v,o,l)=>v.getFloat32(o,l),double:(v,o,l)=>v.getFloat64(o,l),float64:(v,o,l)=>v.getFloat64(o,l)};
const isScalar=(type:string):type is Scalar=>Object.hasOwn(WIDTH,type);
const plyError=(detail:string)=>new Error(t`The PLY file cannot be read: ${detail}`);
/** Stanford PLY, ASCII or binary (either byte order): `vertex` x, y, z (red, green, blue colour it),
 * `face` vertex_indices (fan-triangulated); other elements and properties are read and skipped. */
export function importPLY(bytes:Uint8Array):ImportedMeshBody[]{
 checkSize(bytes,'PLY');
 const prefix=new TextDecoder('latin1').decode(bytes.subarray(0,Math.min(bytes.length,1048576))),end=prefix.search(/^end_header[ \t]*\r?$/m);
 if(!/^﻿?ply\r?\n/.test(prefix)||end<0)throw plyError('no ply header');
 const headerBytes=prefix.indexOf('\n',end)+1;
 let format:'ascii'|'binary_little_endian'|'binary_big_endian'|undefined;
 const elements:{name:string;count:number;properties:PlyProperty[]}[]=[];
 for(const line of prefix.slice(0,headerBytes).split(/\r?\n/).map(l=>l.trim()).slice(1)){
  if(!line||line==='end_header'||/^(comment|obj_info)\b/.test(line))continue;
  const parts=line.split(/\s+/);
  if(parts[0]==='format'){if(!['ascii','binary_little_endian','binary_big_endian'].includes(parts[1])||parts[2]!=='1.0')throw plyError(line);format=parts[1] as typeof format;}
  else if(parts[0]==='element'){const count=Number(parts[2]);if(parts.length!==3||!Number.isSafeInteger(count)||count<0)throw plyError(line);elements.push({name:parts[1],count,properties:[]});}
  else if(parts[0]==='property'){
   const element=elements.at(-1);if(!element)throw plyError(line);
   if(parts[1]==='list'){if(parts.length!==5||!isScalar(parts[2])||!isScalar(parts[3]))throw plyError(line);element.properties.push({kind:'list',countType:parts[2],itemType:parts[3],name:parts[4]});}
   else{if(parts.length!==3||!isScalar(parts[1]))throw plyError(line);element.properties.push({kind:'scalar',type:parts[1],name:parts[2]});}
  }else throw plyError(line);
 }
 if(!format)throw plyError('no format');
 const vertex=elements.find(e=>e.name==='vertex'),face=elements.find(e=>e.name==='face');
 if(!vertex?.count||!face?.count)throw plyError(t('it needs vertex and face elements'));
 if(vertex.count*3>MAX_COORDINATES*4)throw new Error(t`The ${'PLY'} file has invalid or excessive triangle data.`);
 const axis=(name:string)=>vertex.properties.findIndex(p=>p.kind==='scalar'&&p.name===name);
 const [ix,iy,iz,ir,ig,ib]=['x','y','z','red','green','blue'].map(axis);
 if(ix<0||iy<0||iz<0)throw plyError(t('vertices need x, y and z'));
 const indexProperty=face.properties.findIndex(p=>p.kind==='list'&&(p.name==='vertex_indices'||p.name==='vertex_index'));
 if(indexProperty<0)throw plyError(t('faces need vertex_indices'));
 // One reader over ASCII tokens or binary values.
 const ascii=format==='ascii'?new TextDecoder().decode(bytes.subarray(headerBytes)).split(/\s+/).filter(Boolean):undefined;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),little=format==='binary_little_endian';
 let token=0,offset=headerBytes;
 const read=(type:Scalar)=>{
  let value:number;
  if(ascii){if(token>=ascii.length)throw plyError(t('the data ends early'));value=Number(ascii[token++]);}
  else{if(offset+WIDTH[type]>view.byteLength)throw plyError(t('the data ends early'));value=READ[type](view,offset,little);offset+=WIDTH[type];}
  if(!Number.isFinite(value))throw plyError(t('a value is not a number'));
  return value;
 };
 const positions:number[]=[],vertices=new Float64Array(vertex.count*3),colorSum=[0,0,0];let colored=0;
 const colorScale=ir>=0&&(vertex.properties[ir] as {type:Scalar}).type.startsWith('float')?255:1;
 for(const element of elements){
  for(let n=0;n<element.count;n++){
   const values:number[]=[];let corners:number[]|undefined;
   for(const [k,property] of element.properties.entries()){
    if(property.kind==='scalar'){values[k]=read(property.type);continue;}
    const count=read(property.countType);
    if(!Number.isSafeInteger(count)||count<0||count>1000000)throw plyError(t('a list has an invalid length'));
    const items:number[]=[];for(let i=0;i<count;i++)items.push(read(property.itemType));
    if(element===face&&k===indexProperty)corners=items;
   }
   if(element===vertex){
    vertices.set([values[ix],values[iy],values[iz]],3*n);
    if(ir>=0&&ig>=0&&ib>=0){colorSum[0]+=values[ir]*colorScale;colorSum[1]+=values[ig]*colorScale;colorSum[2]+=values[ib]*colorScale;colored++;}
   }else if(element===face&&corners){
    if(corners.some(c=>!Number.isInteger(c)||c<0||c>=vertex.count))throw new Error(t('The PLY file has a face that references a missing vertex.'));
    for(let i=1;i+1<corners.length;i++)for(const c of [corners[0],corners[i],corners[i+1]])positions.push(vertices[3*c],vertices[3*c+1],vertices[3*c+2]);
    if(positions.length>MAX_COORDINATES)throw new Error(t`The ${'PLY'} file has invalid or excessive triangle data.`);
   }
  }
 }
 return finish([{name:'',positions,indices:[],...(colored?{color:hex(colorSum[0]/colored,colorSum[1]/colored,colorSum[2]/colored)}:{})}],'PLY');
}

// --- 3MF (adapted from kernelCAD import3mf.ts and import3mfPackage.ts) ----------------------------

const UNIT_TO_MM:Record<string,number>={micron:.001,millimeter:1,centimeter:10,inch:25.4,foot:304.8,meter:1000};
const TAG=`(?:[^<>"']|"[^"<]*"|'[^'<]*')*`;
function attribute(tag:string,name:string):string|undefined{
 for(const match of tag.matchAll(/(?:^|\s)([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))if(match[1]===name)return match[2]??match[3];
 return undefined;
}
const xmlText=(value:string)=>value.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
/** 3MF serializes a row-vector 4×3 matrix; as 3×4 column-vector form. */
function transformOf(value:string|undefined):number[]{
 if(value===undefined)return [1,0,0,0,0,1,0,0,0,0,1,0];
 const v=value.trim().split(/\s+/).map(Number);
 if(v.length!==12||v.some(n=>!Number.isFinite(n)))throw new Error(t('The 3MF file has an invalid transform.'));
 return [v[0],v[3],v[6],v[9],v[1],v[4],v[7],v[10],v[2],v[5],v[8],v[11]];
}
function compose(p:number[],c:number[]):number[]{
 const r=new Array<number>(12).fill(0);
 for(let row=0;row<3;row++){for(let col=0;col<3;col++)r[row*4+col]=p[row*4]*c[col]+p[row*4+1]*c[4+col]+p[row*4+2]*c[8+col];r[row*4+3]=p[row*4]*c[3]+p[row*4+1]*c[7]+p[row*4+2]*c[11]+p[row*4+3];}
 return r;
}
const determinant=(m:number[])=>m[0]*(m[5]*m[10]-m[6]*m[9])-m[1]*(m[4]*m[10]-m[6]*m[8])+m[2]*(m[4]*m[9]-m[5]*m[8]);
/** sRGB #RRGGBB or #RRGGBBAA as #rrggbb. */
const colorAttribute=(value:string|undefined)=>value&&/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)?value.slice(0,7).toLowerCase():undefined;
/**
 * 3MF core (and Production-extension packages, as Bambu Studio and OrcaSlicer write them): one body
 * per build item with its object's name, every component placed by its transform, in millimetres.
 * The colour is the object's base material or colour-group entry (pid/pindex), else that of its first
 * coloured triangle.
 */
export function import3MF(bytes:Uint8Array):ImportedMeshBody[]{
 checkSize(bytes,'3MF');
 let files:Record<string,Uint8Array>;
 try{files=unzipSync(bytes);}catch{throw new Error(t('The 3MF file is not a readable ZIP archive.'));}
 const key=(path:string)=>`/${path.replace(/^\/+/,'')}`.toLowerCase(),byKey=new Map(Object.keys(files).map(name=>[key(name),name]));
 const text=(path:string)=>{const name=byKey.get(key(path));return name===undefined?undefined:new TextDecoder().decode(files[name]);};
 let rootPath:string|undefined;
 const rels=text('_rels/.rels');
 if(rels)for(const match of rels.matchAll(/<Relationship\b([^>]*)\/?>/gi)){const target=attribute(match[1],'Target');if(target&&/3dmodel$/.test(attribute(match[1],'Type')??'')&&byKey.has(key(target))){rootPath=target;break;}}
 rootPath??=byKey.has(key('3D/3dmodel.model'))?'3D/3dmodel.model':undefined;
 if(!rootPath||text(rootPath)===undefined)throw new Error(t('The 3MF file has no 3D model part.'));
 type Resource={name?:string;color?:string;mesh?:{vertices:number[];triangles:number[][];colors:(string|undefined)[]};components?:{objectId:string;path?:string;transform:number[]}[]};
 const parts=new Map<string,{unit:number;objects:Map<string,Resource>;build?:string;pathAttribute?:string}>();
 const part=(path:string)=>{
  const cached=parts.get(key(path));if(cached)return cached;
  const xml=text(path);if(xml===undefined)throw new Error(t`The 3MF file is missing the model part ${path}.`);
  const modelTag=new RegExp(`<model\\b(${TAG})>`,'i').exec(xml)?.[1]??'';
  const unit=UNIT_TO_MM[attribute(modelTag,'unit')??'millimeter'];
  if(unit===undefined)throw new Error(t('The 3MF file uses an unsupported unit.'));
  const production=[...modelTag.matchAll(/(?:^|\s)xmlns:([A-Za-z_][\w.-]*)\s*=\s*"([^"]*)"/g)].find(m=>m[2]==='http://schemas.microsoft.com/3dmanufacturing/production/2015/06')?.[1];
  // Colours: base materials and colour groups, by resource id.
  const palettes=new Map<string,string[]>();
  for(const match of xml.matchAll(new RegExp(`<(?:[\\w]+:)?(basematerials|colorgroup)\\b(${TAG})>([\\s\\S]*?)</(?:[\\w]+:)?\\1\\s*>`,'gi'))){
   const id=attribute(match[2],'id');if(!id)continue;
   palettes.set(id,[...match[3].matchAll(new RegExp(`<(?:[\\w]+:)?(?:base|color)\\b(${TAG})/?>`,'gi'))].map(m=>colorAttribute(attribute(m[1],'displaycolor')??attribute(m[1],'color'))??''));
  }
  const pick=(pid:string|undefined,index:string|undefined)=>pid===undefined?undefined:palettes.get(pid)?.[Number(index??0)]||undefined;
  const objects=new Map<string,Resource>();
  for(const match of xml.matchAll(new RegExp(`<object\\b(${TAG})>([\\s\\S]*?)</object\\s*>`,'gi'))){
   const id=attribute(match[1],'id');if(!id)continue;
   const resource:Resource={name:attribute(match[1],'name')!==undefined?xmlText(attribute(match[1],'name')!):undefined,color:pick(attribute(match[1],'pid'),attribute(match[1],'pindex'))};
   const mesh=/<mesh\b[^>]*>([\s\S]*?)<\/mesh\s*>/i.exec(match[2])?.[1];
   if(mesh!==undefined){
    const vertices:number[]=[];
    for(const v of mesh.matchAll(/<vertex\b([^>]*)\/?\s*>/gi))vertices.push(...['x','y','z'].map(a=>Number(attribute(v[1],a))));
    if(vertices.some(v=>!Number.isFinite(v)))throw new Error(t('The 3MF file has invalid vertex coordinates.'));
    const triangles:number[][]=[],colors:(string|undefined)[]=[];
    for(const tri of mesh.matchAll(/<triangle\b([^>]*)\/?\s*>/gi)){
     const corners=['v1','v2','v3'].map(a=>Number(attribute(tri[1],a)));
     if(corners.some(c=>!Number.isInteger(c)||c<0||c>=vertices.length/3))throw new Error(t('The 3MF file has a triangle that references a missing vertex.'));
     triangles.push(corners);colors.push(pick(attribute(tri[1],'pid')??attribute(match[1],'pid'),attribute(tri[1],'p1')));
     if(triangles.length*9>MAX_COORDINATES)throw new Error(t`The ${'3MF'} file has invalid or excessive triangle data.`);
    }
    resource.mesh={vertices,triangles,colors};
   }else{
    const components=/<components\b[^>]*>([\s\S]*?)<\/components\s*>/i.exec(match[2])?.[1]??'';
    resource.components=[...components.matchAll(new RegExp(`<component\\b(${TAG})>`,'gi'))].map(c=>({objectId:attribute(c[1],'objectid')??'',...(production&&attribute(c[1],`${production}:path`)?{path:attribute(c[1],`${production}:path`)}:{}),transform:transformOf(attribute(c[1],'transform'))}));
   }
   objects.set(id,resource);
  }
  const build=new RegExp(`<build\\b${TAG}(?:/\\s*>|>([\\s\\S]*?)</build\\s*>)`,'i').exec(xml);
  const entry={unit,objects,...(build?{build:build[1]??''}:{}),...(production?{pathAttribute:`${production}:path`}:{})};
  parts.set(key(path),entry);
  return entry;
 };
 const root=part(rootPath),bodies:ImportedMeshBody[]=[];
 let triangles=0;
 // Places an object (and its components, recursively) into one body.
 const place=(objectId:string,path:string|undefined,transform:number[],body:ImportedMeshBody,depth:number)=>{
  if(depth>64)throw new Error(t('The 3MF file nests components too deeply.'));
  const owner=path?part(path):root,resource=owner.objects.get(objectId);
  if(!resource)throw new Error(t`The 3MF file references a missing object ${objectId}.`);
  body.color??=resource.color;
  if(resource.components){for(const c of resource.components)place(c.objectId,c.path??path,compose(transform,c.transform),body,depth+1);return;}
  const mesh=resource.mesh!,flip=determinant(transform)<0,scale=root.unit;
  if(determinant(transform)===0)throw new Error(t('The 3MF file has an invalid transform.'));
  body.color??=mesh.colors.find(Boolean);
  triangles+=mesh.triangles.length;if(triangles*9>MAX_COORDINATES)throw new Error(t`The ${'3MF'} file has invalid or excessive triangle data.`);
  for(const [a,b,c] of mesh.triangles)for(const i of flip?[a,c,b]:[a,b,c]){
   const x=mesh.vertices[3*i],y=mesh.vertices[3*i+1],z=mesh.vertices[3*i+2];
   body.positions.push((transform[0]*x+transform[1]*y+transform[2]*z+transform[3])*scale,(transform[4]*x+transform[5]*y+transform[6]*z+transform[7])*scale,(transform[8]*x+transform[9]*y+transform[10]*z+transform[11])*scale);
  }
 };
 const items=root.build!==undefined?[...root.build.matchAll(new RegExp(`<item\\b(${TAG})>`,'gi'))].map(m=>({objectId:attribute(m[1],'objectid')??'',path:root.pathAttribute?attribute(m[1],root.pathAttribute):undefined,transform:transformOf(attribute(m[1],'transform'))})):[...root.objects.keys()].map(objectId=>({objectId,path:undefined,transform:transformOf(undefined)}));
 for(const item of items){
  const resource=(item.path?part(item.path):root).objects.get(item.objectId);
  const body:ImportedMeshBody={name:resource?.name?.trim()||t`Object ${item.objectId}`,positions:[],indices:[],...(item.path?{}:{objectId:item.objectId})};
  place(item.objectId,item.path,item.transform,body,0);bodies.push(body);
 }
 return finish(bodies,'3MF');
}
