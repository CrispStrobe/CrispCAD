// SPDX-License-Identifier: BSD-3-Clause
// IGES file reader: the fixed 80-column ASCII form (Start, Global, Directory Entry, Parameter Data
// and Terminate sections), Hollerith strings, the global unit and scale, directory entries and the
// parameters of each entity.
//
// Clean-room provenance: written for CrispCAD from the public IGES 5.3 specification (US Product
// Data Association, 1996; distributed by NIST) and general knowledge of the format only. No
// existing IGES implementation (OpenCASCADE, occt-import-js, FreeCAD or any other GPL/LGPL code)
// was read or copied. See docs/IGES-IMPORT.md.
import {t} from '@brickwright/cad-core';
import {IgesError} from './errors.js';

/** IGES files above this size are refused before they are read (the STEP import's limit). */
export const MAX_IGES_IMPORT_BYTES=16*1024*1024;
/** Directory entries one file may hold (each entity takes two 80-column records). */
export const MAX_IGES_ENTITIES=200_000;
/** Parameters one entity may hold (a B-spline surface of 300 × 300 control points has 450,000). */
export const MAX_IGES_ENTITY_PARAMETERS=1_000_000;

/** One parameter: its text as written (numbers) or the decoded Hollerith string. */
export interface IgesParameter {readonly text:string;readonly string:boolean}

export interface IgesGlobal {
 readonly parameterDelimiter:string;
 readonly recordDelimiter:string;
 readonly senderProductId:string;
 readonly fileName:string;
 readonly system:string;
 readonly preprocessor:string;
 /** Field 13: model space units per real-world unit (1 for full scale). */
 readonly modelScale:number;
 /** Field 14 (1 inch, 2 mm, 3 named in field 15, 4 foot, 5 mile, 6 metre, 7 km, 8 mil, 9 micron,
  * 10 cm, 11 microinch) and field 15. */
 readonly unitsFlag:number;
 readonly unitsName:string;
 /** Millimetres per model unit after the units flag (not the model scale). */
 readonly unitMm:number;
 /** Field 19, model units: the smallest distance the sender distinguishes (0 when absent). */
 readonly resolution:number;
 /** Field 20, model units (0 when absent). */
 readonly maxCoordinate:number;
 readonly version:number;
}

export interface IgesEntity {
 /** The directory entry's sequence number (odd), as other entities point to it. */
 readonly de:number;
 readonly type:number;
 readonly form:number;
 /** Pointer to the transformation matrix (124) entity, or 0. */
 readonly transform:number;
 /** Colour number (1–8) or a negative pointer to a colour definition (314). */
 readonly color:number;
 readonly blank:number;
 readonly subordinate:number;
 readonly use:number;
 readonly label:string;
 readonly subscript:number;
 readonly parameterStart:number;
 readonly parameterLines:number;
}

export interface IgesFile {
 readonly start:string;
 readonly global:IgesGlobal;
 readonly entities:readonly IgesEntity[];
 /** The entity a directory pointer names, or undefined. */
 entity(pointer:number):IgesEntity|undefined;
 /** The entity's parameters after its type number (read on first use and kept). */
 parameters(entity:IgesEntity):readonly IgesParameter[];
}

const UNIT_MM:Record<number,number>={1:25.4,2:1,4:304.8,5:1609344,6:1000,7:1e6,8:0.0254,9:1e-3,10:10,11:2.54e-5};
const UNIT_NAMES:Record<string,number>={IN:25.4,INCH:25.4,MM:1,FT:304.8,MI:1609344,M:1000,KM:1e6,MIL:0.0254,UM:1e-3,MICRON:1e-3,CM:10,UIN:2.54e-5};

/** A number as IGES writes it (Fortran style: `1.5D2`, `.5`, `-3.`), or NaN. */
export function igesNumber(text:string):number{
 const s=text.replace(/\s+/g,'').replace(/[dD]/,'E');
 if(!s)return NaN;
 if(!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s))return NaN;
 return Number(s);
}

/**
 * Split parameter text into parameters up to the record delimiter. Hollerith strings (`nH…`) are
 * read by their count, so they may hold either delimiter. Returns the parameters and the position
 * after the record delimiter (or the end of the text).
 */
export function splitParameters(text:string,parameterDelimiter:string,recordDelimiter:string,limit=MAX_IGES_ENTITY_PARAMETERS):{parameters:IgesParameter[];end:number}{
 const out:IgesParameter[]=[];let i=0;
 const n=text.length;
 for(;;){
  if(out.length>limit)throw new IgesError(t`An IGES entity has more than ${limit} parameters.`);
  while(i<n&&text[i]===' ')i++;
  // Hollerith: digits, H, then exactly that many characters.
  const holl=/^(\d+)[Hh]/.exec(text.slice(i,i+12));
  let value:IgesParameter;
  if(holl){
   const count=Number(holl[1]),from=i+holl[0].length;
   if(from+count>n)throw new IgesError(t('The IGES file is malformed: a Hollerith string runs past the end of its section.'));
   value={text:text.slice(from,from+count),string:true};
   i=from+count;
   while(i<n&&text[i]===' ')i++;
  }else{
   let j=i;
   while(j<n&&text[j]!==parameterDelimiter&&text[j]!==recordDelimiter)j++;
   value={text:text.slice(i,j).trim(),string:false};
   i=j;
  }
  out.push(value);
  if(i>=n)return {parameters:out,end:n};
  const c=text[i++];
  if(c===recordDelimiter)return {parameters:out,end:i};
  if(c!==parameterDelimiter)throw new IgesError(t('The IGES file is malformed: a parameter is followed by text that is not a delimiter.'));
 }
}

const field=(line:string,k:number)=>line.slice(k*8,k*8+8);
const int=(s:string)=>{const v=s.trim();if(!v)return 0;const n=Number(v);return Number.isInteger(n)?n:NaN;};

/** The 80-column records of the file, refusing what is not the ASCII fixed form. */
function records(bytes:Uint8Array):string[]{
 // IGES is 7-bit ASCII; Latin-1 keeps every byte one character, so Hollerith counts hold.
 let text='';
 for(let i=0;i<bytes.length;i+=65536)text+=String.fromCharCode(...bytes.subarray(i,Math.min(bytes.length,i+65536)));
 let lines=text.split(/\r\n|\n|\r/);
 if(lines.length&&lines[lines.length-1]==='')lines.pop();
 // Some writers omit line ends: one long run of 80-column records.
 if(lines.length===1&&lines[0].length>80&&lines[0].length%80===0)lines=lines[0].match(/[\s\S]{80}/g)!;
 return lines.map(line=>line.length<80?line.padEnd(80,' '):line);
}

/** Read an IGES file's sections and directory. Parameters are read per entity when asked for. */
export function readIges(bytes:Uint8Array):IgesFile{
 if(!bytes.byteLength)throw new IgesError(t('The IGES file is empty.'));
 if(bytes.byteLength>MAX_IGES_IMPORT_BYTES)throw new IgesError(t`The IGES file is larger than ${MAX_IGES_IMPORT_BYTES/1048576} MiB.`);
 const lines=records(bytes);
 const first=lines[0]??'';
 if(first[72]==='B'||first[72]==='C')throw new IgesError(t('This IGES file uses the binary or compressed form; only the fixed 80-column ASCII form can be read.'));
 const sections:Record<string,string[]>={S:[],G:[],D:[],P:[],T:[]};
 let order='';
 for(const line of lines){
  if(line.length>80&&line.slice(80).trim())throw new IgesError(t('This is not an IGES file: its records are longer than 80 columns.'));
  const letter=line[72];
  if(!(letter in sections))throw new IgesError(t('This is not an IGES file: a record has no section letter (S, G, D, P or T) in column 73.'));
  if(order[order.length-1]!==letter){
   if(order.includes(letter))throw new IgesError(t('This is not an IGES file: its sections are not in the order Start, Global, Directory, Parameter, Terminate.'));
   order+=letter;
  }
  sections[letter].push(line);
 }
 if(!/^S?GDPT$/.test(order)&&!/^S?GT$/.test(order))
  throw new IgesError(order.includes('T')?t('This is not an IGES file: its sections are not in the order Start, Global, Directory, Parameter, Terminate.'):t('The IGES file is incomplete: it has no Terminate section (was it cut short?).'));
 // The Terminate record counts the records of each section.
 const term=sections.T[0];
 const counts=[0,1,2,3].map(k=>{const f=term.slice(k*8,k*8+8);return {letter:f[0],count:int(f.slice(1))};});
 for(const {letter,count} of counts)if(letter in sections&&sections[letter].length!==count)
  throw new IgesError(t`The IGES file is incomplete: its Terminate section counts ${count} ${letter} records but the file has ${sections[letter].length} (was it cut short?).`);
 if(sections.D.length%2)throw new IgesError(t('The IGES file is malformed: its Directory Entry section has an odd number of records.'));
 const entityCount=sections.D.length/2;
 if(entityCount>MAX_IGES_ENTITIES)throw new IgesError(t`The IGES file has ${entityCount} entities; at most ${MAX_IGES_ENTITIES} can be read.`);

 const global=readGlobal(sections.G.map(line=>line.slice(0,72)).join(''));
 const entities:IgesEntity[]=[];
 for(let k=0;k<entityCount;k++){
  const a=sections.D[2*k],b=sections.D[2*k+1];
  const status=field(a,8).trim().padStart(8,'0');
  const e:IgesEntity={de:2*k+1,type:int(field(a,0)),form:int(field(b,4)),transform:int(field(a,6)),color:int(field(b,2)),
   blank:int(status.slice(0,2)),subordinate:int(status.slice(2,4)),use:int(status.slice(4,6)),
   label:field(b,7).trim(),subscript:int(field(b,8)),parameterStart:int(field(a,1)),parameterLines:int(field(b,3))};
  if(![e.type,e.form,e.transform,e.color,e.parameterStart,e.parameterLines].every(Number.isFinite)||e.type<0)
   throw new IgesError(t`The IGES file is malformed: directory entry ${e.de} is not a valid entry.`);
  entities.push({...e,subscript:Number.isFinite(e.subscript)?e.subscript:0});
 }
 const pLines=sections.P;
 const cache=new Map<number,readonly IgesParameter[]>();
 return {
  start:sections.S.map(line=>line.slice(0,72).trimEnd()).join('\n').trim(),
  global,entities,
  entity(pointer){
   if(!Number.isInteger(pointer)||pointer<1||pointer%2!==1)return undefined;
   return entities[(pointer-1)/2];
  },
  parameters(e){
   const cached=cache.get(e.de);if(cached)return cached;
   if(e.parameterStart<1||e.parameterLines<1||e.parameterStart-1+e.parameterLines>pLines.length)
    throw new IgesError(t`The IGES file is malformed: the parameters of entity ${e.type} (directory entry ${e.de}) lie outside the Parameter Data section.`);
   let text='';
   for(let i=e.parameterStart-1;i<e.parameterStart-1+e.parameterLines;i++)text+=pLines[i].slice(0,64);
   const {parameters}=splitParameters(text,global.parameterDelimiter,global.recordDelimiter);
   const type=igesNumber(parameters[0]?.text??'');
   if(type!==e.type)throw new IgesError(t`The IGES file is malformed: directory entry ${e.de} names entity ${e.type} but its parameters start with ${parameters[0]?.text??''}.`);
   const out=parameters.slice(1);
   cache.set(e.de,out);
   return out;
  },
 };
}

function readGlobal(text:string):IgesGlobal{
 // Fields 1 and 2 name the delimiters (`1H,` and `1H;` by default, or empty for the default).
 let i=0,parameterDelimiter=',',recordDelimiter=';';
 const delimiter=(fallback:string)=>{
  if(text.startsWith('1H',i)||text.startsWith('1h',i)){const d=text[i+2];i+=3;return d;}
  return fallback;
 };
 parameterDelimiter=delimiter(',');
 if(text[i]!==parameterDelimiter)throw new IgesError(t('The IGES file is malformed: its Global section does not start with the parameter delimiter.'));
 i++;
 recordDelimiter=delimiter(';');
 if(parameterDelimiter===recordDelimiter)throw new IgesError(t('The IGES file is malformed: its parameter and record delimiters are the same character.'));
 if(text[i]!==parameterDelimiter&&text[i]!==recordDelimiter)throw new IgesError(t('The IGES file is malformed: its Global section does not start with the parameter delimiter.'));
 const rest=text[i]===recordDelimiter?[]:splitParameters(text.slice(i+1),parameterDelimiter,recordDelimiter,64).parameters;
 // rest[0] is field 3.
 const f=(n:number)=>rest[n-3];
 const str=(n:number)=>f(n)?.text??'';
 const num=(n:number,fallback:number)=>{const p=f(n);if(!p||!p.text)return fallback;const v=igesNumber(p.text);return Number.isFinite(v)?v:fallback;};
 const unitsFlag=num(14,1),unitsName=str(15).trim().toUpperCase();
 let unitMm=unitsFlag===3?UNIT_NAMES[unitsName.replace(/[^A-Z]/g,'')]:UNIT_MM[unitsFlag];
 // A name the flag disagrees with: field 15 is informative; the flag decides (spec), unless it is 3.
 if(unitMm===undefined)throw new IgesError(unitsFlag===3?t`The IGES file's units (${unitsName||'?'}) are not known.`:t`The IGES file's units flag ${unitsFlag} is not defined.`);
 const modelScale=num(13,1);
 if(!(modelScale>0))throw new IgesError(t('The IGES file is malformed: its model space scale is not positive.'));
 return {parameterDelimiter,recordDelimiter,senderProductId:str(3),fileName:str(4),system:str(5),preprocessor:str(6),modelScale,unitsFlag,unitsName,unitMm,
  resolution:Math.abs(num(19,0)),maxCoordinate:Math.abs(num(20,0)),version:num(23,0)};
}
