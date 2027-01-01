// SPDX-License-Identifier: BSD-3-Clause
// FreeCAD documents (.FCStd): the package (a ZIP with Document.xml, GuiDocument.xml and one file per
// stored shape) read and checked before anything is translated. Objects, their properties and the
// stored shapes are exposed as data; nothing here builds geometry.
//
// Clean-room provenance: original CrispCAD code under BSD-3-Clause, written on 2026-12-15 from the
// ZIP format (PKWARE APPNOTE), FreeCAD's public documentation of the file format (the FreeCAD wiki
// pages "File Format FCStd" and "Property", the scripting documentation of placements, spreadsheets and
// sketches) and .FCStd files saved by FreeCAD itself, read as data. No FreeCAD source code was read
// or used (FreeCAD is LGPL). See docs/FREECAD-IMPORT.md.
import {t} from '@brickwright/cad-core';
import {LylError,readZipDirectory,readZipEntry} from '../lyl/zip.js';
import type {ZipEntry,ZipLimits} from '../lyl/zip.js';
import {XmlError,child,childrenNamed,parseXml} from './xml.js';
import type {XmlElement} from './xml.js';

/** A refusal of the FreeCAD reader: the whole file is refused, nothing is imported. */
export class FreecadError extends Error{constructor(message:string){super(message);this.name='FreecadError';}}

export interface FreecadLimits extends ZipLimits {
 /** The .FCStd file itself (bytes). */
 readonly maxFileBytes:number;
 /** Document.xml and GuiDocument.xml, expanded (bytes). */
 readonly maxXmlBytes:number;
 /** XML elements in Document.xml. */
 readonly maxElements:number;
 /** Objects in the document. */
 readonly maxObjects:number;
}
const MiB=1048576;
export const FREECAD_LIMITS_TABLET:FreecadLimits=Object.freeze({maxFileBytes:16*MiB,maxXmlBytes:32*MiB,maxElements:2_000_000,maxObjects:5000,maxEntries:20000,maxExpandedBytes:128*MiB,maxEntryBytes:32*MiB,maxRatio:1000});
export const FREECAD_LIMITS_DESKTOP:FreecadLimits=Object.freeze({maxFileBytes:64*MiB,maxXmlBytes:128*MiB,maxElements:8_000_000,maxObjects:20000,maxEntries:50000,maxExpandedBytes:512*MiB,maxEntryBytes:128*MiB,maxRatio:1000});

export type Vec3=[number,number,number];
/** A FreeCAD placement: a position and a rotation as a unit quaternion (x, y, z, w). */
export interface FreecadPlacement {readonly position:Vec3;readonly rotation:[number,number,number,number]}
export const IDENTITY_PLACEMENT:FreecadPlacement=Object.freeze({position:[0,0,0] as Vec3,rotation:[0,0,0,1] as [number,number,number,number]});

export interface FreecadProperty {readonly name:string;readonly type:string;readonly element:XmlElement}
export interface FreecadObject {
 /** The internal name (unique in the document, e.g. "Pad001"). */
 readonly name:string;
 /** The type, e.g. "PartDesign::Pad". */
 readonly type:string;
 /** The label the user sees (Label property), or the name. */
 readonly label:string;
 readonly properties:ReadonlyMap<string,FreecadProperty>;
}
export interface FreecadView {
 readonly visible?:boolean;
 /** `#rrggbb` of ShapeColor or of the first appearance. */
 readonly color?:string;
 /** 0 (opaque) to 100. */
 readonly transparency?:number;
 /** Number of distinct per-face colours when the object has more than one (DiffuseColor / ShapeAppearance). */
 readonly faceColorCount?:number;
 /** Then the colour of every face, in the order of the shape's faces. */
 readonly faceColors?:readonly string[];
}
export interface FreecadDocument {
 readonly programVersion:string;
 readonly schemaVersion:number;
 readonly label:string;
 readonly objects:readonly FreecadObject[];
 readonly byName:ReadonlyMap<string,FreecadObject>;
 /** View settings from GuiDocument.xml by object name; empty when the file has none (saved
  * without the GUI). */
 readonly views:ReadonlyMap<string,FreecadView>;
 readonly hasGui:boolean;
 /** An entry of the package (a stored shape), or undefined when the file does not hold it. */
 file(name:string):Uint8Array|undefined;
}

const KIND='.FCStd';
const wrap=<T>(run:()=>T):T=>{
 try{return run();}
 catch(error){if(error instanceof LylError||error instanceof XmlError)throw new FreecadError(error.message);throw error;}
};

const num=(value:string|undefined):number|undefined=>{
 if(value===undefined)return undefined;
 const n=Number(value);
 return Number.isFinite(n)?n:undefined;
};

/** Packed 0xRRGGBBAA (FreeCAD's colour properties) as `#rrggbb` and a transparency. */
export function packedColor(value:number):{color:string;transparency:number}{
 const v=value>>>0,hex=(n:number)=>n.toString(16).padStart(2,'0');
 return {color:`#${hex(v>>>24)}${hex((v>>>16)&255)}${hex((v>>>8)&255)}`,transparency:Math.round(((v&255)/255)*100)};
}

// ---- property values -------------------------------------------------------------------------

const valueOf=(property:FreecadProperty|undefined)=>property?.element.children[0];
/** A number property (Float, Integer, Length, Angle, Distance, Percent, Quantity …). */
export function numberValue(property:FreecadProperty|undefined):number|undefined{
 const v=valueOf(property);
 if(!v)return undefined;
 if(v.name==='Float'||v.name==='Integer'||v.name==='Quantity'||v.name==='Percent'||v.name==='Uint'||v.name==='Length'||v.name==='Angle')return num(v.attributes.value);
 return undefined;
}
export function boolValue(property:FreecadProperty|undefined):boolean|undefined{
 const v=valueOf(property);
 if(v?.name!=='Bool')return undefined;
 return v.attributes.value==='true'||v.attributes.value==='1';
}
export function stringValue(property:FreecadProperty|undefined):string|undefined{
 const v=valueOf(property);
 if(!v)return undefined;
 if(v.name==='String'||v.name==='Uuid')return v.attributes.value;
 return undefined;
}
/** An enumeration's chosen value as text (FreeCAD writes the index and, since 0.17, the list). */
export function enumValue(property:FreecadProperty|undefined):string|undefined{
 const element=property?.element;if(!element)return undefined;
 const integer=child(element,'Integer'),index=num(integer?.attributes.value);
 const list=childrenNamed(child(element,'CustomEnumList')??child(element,'Enumeration'),'Enum');
 if(index!==undefined&&list[index])return list[index].attributes.value;
 return index!==undefined?String(index):undefined;
}
export function placementValue(property:FreecadProperty|undefined):FreecadPlacement|undefined{
 const v=valueOf(property);
 if(v?.name!=='PropertyPlacement')return undefined;
 const a=v.attributes,p=[num(a.Px),num(a.Py),num(a.Pz)],q=[num(a.Q0),num(a.Q1),num(a.Q2),num(a.Q3)];
 if(p.some(x=>x===undefined)||q.some(x=>x===undefined))return undefined;
 const length=Math.hypot(...(q as number[]));
 if(!(length>1e-9))return undefined;
 return {position:p as Vec3,rotation:(q as number[]).map(x=>x/length) as [number,number,number,number]};
}
export function vectorValue(property:FreecadProperty|undefined):Vec3|undefined{
 const v=valueOf(property);
 if(v?.name!=='PropertyVector')return undefined;
 const p=[num(v.attributes.valueX),num(v.attributes.valueY),num(v.attributes.valueZ)];
 return p.every(x=>x!==undefined)?p as Vec3:undefined;
}
/** A PropertyPlacementList: inline Placement elements in Document.xml. */
export function placementListValue(property:FreecadProperty|undefined):FreecadPlacement[]{
 const v=valueOf(property);
 if(v?.name!=='PlacementList')return [];
 const out:FreecadPlacement[]=[];
 for(const c of v.children){
  if(c.name!=='Placement'&&c.name!=='PropertyPlacement')continue;
  const a=c.attributes,p=[num(a.Px),num(a.Py),num(a.Pz)],q=[num(a.Q0),num(a.Q1),num(a.Q2),num(a.Q3)];
  if(p.some(x=>x===undefined)||q.some(x=>x===undefined))continue;
  const length=Math.hypot(...(q as number[]));
  if(!(length>1e-9))continue;
  out.push({position:p as Vec3,rotation:(q as number[]).map(x=>x/length) as [number,number,number,number]});
 }
 return out;
}
/** A PropertyBoolList: bitstring value="101..." or Bool child elements. */
export function boolListValue(property:FreecadProperty|undefined):boolean[]{
 const v=valueOf(property);
 if(v?.name!=='BoolList')return [];
 if(v.attributes.value!==undefined)return [...v.attributes.value].filter(c=>c==='0'||c==='1').map(c=>c==='1');
 return childrenNamed(v,'Bool').map(b=>b.attributes.value==='true'||b.attributes.value==='1');
}
/** A PropertyVectorList: inline Vector elements (returns 'binary' when stored in a separate binary file). */
export function vectorListValue(property:FreecadProperty|undefined):Vec3[]|'binary'{
 const v=valueOf(property);
 if(v?.name!=='VectorList')return [];
 if(v.attributes.file)return 'binary';
 const out:Vec3[]=[];
 for(const c of v.children){
  if(c.name!=='Vector'&&c.name!=='PropertyVector')continue;
  const a=c.attributes,p=[num(a.X??a.valueX),num(a.Y??a.valueY),num(a.Z??a.valueZ)];
  if(p.every(x=>x!==undefined))out.push(p as Vec3);
 }
 return out;
}
/** The object a link property names (Link, LinkChild, LinkGlobal, LinkSub…), or undefined. */
export function linkValue(property:FreecadProperty|undefined):string|undefined{
 const v=valueOf(property);
 if(!v)return undefined;
 if(v.name==='Link'||v.name==='LinkSub')return v.attributes.value||undefined;
 return undefined;
}
/** An App::PropertyXLink (or PropertyLink) value: target object name, optional external file and sub-element. */
export function xlinkValue(property:FreecadProperty|undefined):{object:string;file?:string;sub?:string}|undefined{
 const v=valueOf(property);
 if(!v)return undefined;
 if(v.name==='XLink'){
  const object=v.attributes.name||'',file=v.attributes.file||undefined,sub=v.attributes.sub||undefined;
  if(!object&&!file)return undefined;
  return {object,...(file?{file}:{}),...(sub?{sub}:{})};
 }
 if(v.name==='Link'||v.name==='LinkSub'){
  const object=v.attributes.value||'';
  if(!object)return undefined;
  const sub=v.name==='LinkSub'?childrenNamed(v,'Sub').map(s=>s.attributes.value).filter((s):s is string=>!!s)[0]:undefined;
  return {object,...(sub?{sub}:{})};
 }
 return undefined;
}
/** A LinkSub property: the object and its sub-elements ("Edge3", "Face1"). */
export function linkSubValue(property:FreecadProperty|undefined):{object:string;subs:string[]}|undefined{
 const v=valueOf(property);
 if(v?.name!=='LinkSub'||!v.attributes.value)return undefined;
 return {object:v.attributes.value,subs:childrenNamed(v,'Sub').map(s=>s.attributes.value).filter((s):s is string=>!!s)};
}
/** A LinkSubList property: object and sub-element pairs. */
export function linkSubListValue(property:FreecadProperty|undefined):{object:string;sub:string}[]{
 const v=valueOf(property);
 if(v?.name!=='LinkSubList')return [];
 return childrenNamed(v,'Link').map(l=>({object:l.attributes.obj??'',sub:l.attributes.sub??''})).filter(l=>l.object);
}
export function linkListValue(property:FreecadProperty|undefined):string[]{
 const v=valueOf(property);
 if(v?.name!=='LinkList')return [];
 return childrenNamed(v,'Link').map(l=>l.attributes.value).filter((s):s is string=>!!s);
}
/** The file a shape property is stored in ("PartShape.brp"), or undefined (no shape stored). */
export function shapeFile(property:FreecadProperty|undefined):string|undefined{
 const v=valueOf(property);
 if(v?.name!=='Part')return undefined;
 return v.attributes.file||undefined;
}
/** The expressions bound to an object's properties (ExpressionEngine), by property path. */
export function expressions(object:FreecadObject):Map<string,string>{
 const out=new Map<string,string>();
 const engine=valueOf(object.properties.get('ExpressionEngine'));
 for(const e of childrenNamed(engine,'Expression'))if(e.attributes.path&&e.attributes.expression!==undefined)out.set(e.attributes.path,e.attributes.expression);
 return out;
}

// ---- the package -----------------------------------------------------------------------------

function readObjects(root:XmlElement,limits:FreecadLimits):FreecadObject[]{
 const declared=childrenNamed(child(root,'Objects'),'Object');
 if(declared.length>limits.maxObjects)throw new FreecadError(t`The FreeCAD file has more than ${limits.maxObjects} objects.`);
 const types=new Map<string,string>();
 for(const o of declared){
  const name=o.attributes.name,type=o.attributes.type;
  if(!name||!type)throw new FreecadError(t('The FreeCAD file is malformed: an object without a name or type.'));
  if(types.has(name))throw new FreecadError(t`The FreeCAD file is malformed: the object ${name.slice(0,80)} is declared twice.`);
  types.set(name,type);
 }
 const data=new Map<string,XmlElement>();
 for(const o of childrenNamed(child(root,'ObjectData'),'Object')){
  const name=o.attributes.name;
  if(!name||!types.has(name))throw new FreecadError(t`The FreeCAD file is malformed: data for an undeclared object ${String(name).slice(0,80)}.`);
  if(data.has(name))throw new FreecadError(t`The FreeCAD file is malformed: the object ${name.slice(0,80)} has data twice.`);
  data.set(name,o);
 }
 return declared.map(o=>{
  const name=o.attributes.name,properties=new Map<string,FreecadProperty>();
  for(const p of childrenNamed(child(data.get(name),'Properties'),'Property')){
   if(p.attributes.name&&p.attributes.type)properties.set(p.attributes.name,{name:p.attributes.name,type:p.attributes.type,element:p});
  }
  const label=stringValue(properties.get('Label'))?.trim()||name;
  return {name,type:types.get(name)!,label,properties};
 });
}

/** The first material of a stored material list (FreeCAD 1.0 appearances, a file of the package):
 * a count, then per material four packed colours (ambient, diffuse, specular, emissive),
 * shininess and transparency as 32-bit floats, little-endian. Undefined when the bytes do not
 * hold one. */
export function firstMaterial(bytes:Uint8Array|undefined):{color:string;transparency:number}|undefined{
 const info=materialListInfo(bytes);
 return info?{color:info.color,transparency:info.transparency}:undefined;
}
function materialListInfo(bytes:Uint8Array|undefined):{color:string;transparency:number;faceColorCount:number;faceColors:string[]}|undefined{
 if(!bytes||bytes.byteLength<28)return undefined;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),count=view.getUint32(0,true);
 if(count<1||count>1_000_000)return undefined;
 const diffuse=view.getUint32(8,true),transparency=view.getFloat32(24,true);
 const first=packedColor(diffuse).color;
 const limit=Math.min(count,100_000,Math.floor((bytes.byteLength-4)/24));
 const faceColors=Array.from({length:limit},(_,i)=>packedColor(view.getUint32(4+i*24+4,true)).color);
 return {color:first,transparency:Number.isFinite(transparency)?Math.round(Math.max(0,Math.min(1,transparency))*100):0,faceColorCount:new Set(faceColors).size,faceColors};
}
/** A stored DiffuseColor list (FreeCAD 0.21 and earlier): uint32 LE count followed by count packed
 * 0xRRGGBBAA colours. Returns the first colour and the count of distinct colours. */
function colorListInfo(bytes:Uint8Array|undefined):{color:string;faceColorCount:number;faceColors:string[]}|undefined{
 if(!bytes||bytes.byteLength<8)return undefined;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),count=view.getUint32(0,true);
 if(count<1||count>1_000_000)return undefined;
 const limit=Math.min(count,100_000,Math.floor((bytes.byteLength-4)/4));
 if(limit<1)return undefined;
 const faceColors=Array.from({length:limit},(_,i)=>packedColor(view.getUint32(4+i*4,true)).color);
 return {color:faceColors[0],faceColorCount:new Set(faceColors).size,faceColors};
}

function readViews(root:XmlElement,file:(name:string)=>Uint8Array|undefined):Map<string,FreecadView>{
 const out=new Map<string,FreecadView>();
 for(const v of childrenNamed(child(root,'ViewProviderData'),'ViewProvider')){
  const name=v.attributes.name;if(!name)continue;
  const properties=new Map<string,FreecadProperty>();
  for(const p of childrenNamed(child(v,'Properties'),'Property'))if(p.attributes.name&&p.attributes.type)properties.set(p.attributes.name,{name:p.attributes.name,type:p.attributes.type,element:p});
  const visible=boolValue(properties.get('Visibility'));
  let color:string|undefined,transparency:number|undefined,faceColorCount:number|undefined,faceColors:string[]|undefined;
  // FreeCAD 1.0 keeps the colour in the appearance, a material list stored as a file; older
  // versions in ShapeColor (packed 0xRRGGBBAA) and per-face colours in DiffuseColor.
  const appearance=valueOf(properties.get('ShapeAppearance'));
  const material=appearance?.name==='MaterialList'&&appearance.attributes.file?materialListInfo(file(appearance.attributes.file)):undefined;
  if(material){color=material.color;transparency=material.transparency;if(material.faceColorCount>1){faceColorCount=material.faceColorCount;faceColors=material.faceColors;}}
  const diffuseList=valueOf(properties.get('DiffuseColor'));
  const colors=diffuseList?.name==='ColorList'&&diffuseList.attributes.file?colorListInfo(file(diffuseList.attributes.file)):undefined;
  if(colors){if(color===undefined)color=colors.color;if(colors.faceColorCount>(faceColorCount??1)){faceColorCount=colors.faceColorCount;faceColors=colors.faceColors;}}
  const packed=num(valueOf(properties.get('ShapeColor'))?.attributes.value);
  if(color===undefined&&packed!==undefined)color=packedColor(packed).color;
  const transparencyValue=numberValue(properties.get('Transparency'));
  if(transparency===undefined&&transparencyValue!==undefined)transparency=Math.max(0,Math.min(100,transparencyValue));
  out.set(name,{...(visible!==undefined?{visible}:{}),...(color?{color}:{}),...(transparency!==undefined?{transparency}:{}),...(faceColorCount?{faceColorCount,faceColors}:{})});
 }
 return out;
}

const decoder=new TextDecoder('utf-8',{fatal:false});

/** Read and check a .FCStd package. Refuses (FreecadError) what is not a FreeCAD document, a damaged
 * or oversized archive, malformed XML and the limits. */
export function readFreecadDocument(bytes:Uint8Array,limits:FreecadLimits=FREECAD_LIMITS_DESKTOP):FreecadDocument{
 if(!(bytes instanceof Uint8Array)||!bytes.byteLength)throw new FreecadError(t('The FreeCAD file is empty.'));
 if(bytes.byteLength>limits.maxFileBytes)throw new FreecadError(t`The FreeCAD file is larger than ${Math.floor(limits.maxFileBytes/MiB)} MiB.`);
 const entries=wrap(()=>readZipDirectory(bytes,limits,KIND));
 const documentEntry=entries.get('Document.xml');
 if(!documentEntry)throw new FreecadError(t('This is not a FreeCAD document: the archive has no Document.xml.'));
 const xml=(entry:ZipEntry,name:string)=>{
  if(entry.size>limits.maxXmlBytes)throw new FreecadError(t`${name} in the FreeCAD file is larger than ${Math.floor(limits.maxXmlBytes/MiB)} MiB.`);
  const text=decoder.decode(wrap(()=>readZipEntry(bytes,entry,KIND)));
  return wrap(()=>parseXml(text,name,{maxElements:limits.maxElements,maxDepth:256}));
 };
 const root=xml(documentEntry,'Document.xml');
 if(root.name!=='Document')throw new FreecadError(t('This is not a FreeCAD document: Document.xml does not hold a Document.'));
 const schemaVersion=num(root.attributes.SchemaVersion)??0;
 const programVersion=root.attributes.ProgramVersion??'';
 const objects=readObjects(root,limits);
 const byName=new Map(objects.map(o=>[o.name,o]));
 const docProperties=new Map<string,FreecadProperty>();
 for(const p of childrenNamed(child(root,'Properties'),'Property'))if(p.attributes.name&&p.attributes.type)docProperties.set(p.attributes.name,{name:p.attributes.name,type:p.attributes.type,element:p});
 const label=stringValue(docProperties.get('Label'))??'';
 const cache=new Map<string,Uint8Array>();
 const file=(name:string)=>{
  const cached=cache.get(name);if(cached)return cached;
  const entry=entries.get(name);if(!entry)return undefined;
  const data=wrap(()=>readZipEntry(bytes,entry,KIND));cache.set(name,data);return data;
 };
 const guiEntry=entries.get('GuiDocument.xml');
 let views=new Map<string,FreecadView>();
 if(guiEntry){
  const gui=xml(guiEntry,'GuiDocument.xml');
  if(gui.name==='Document')views=readViews(gui,file);
 }
 return {programVersion,schemaVersion,label,objects,byName,views,hasGui:!!guiEntry,file};
}

/** A .FCStd file name. */
export const isFreecadFileName=(name:string)=>/\.fcstd$/i.test(name);
