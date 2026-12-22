// SPDX-License-Identifier: BSD-3-Clause
// The languages the code editor writes, reads and saves. Reading and writing is done by the converters of
// @brickwright/cad-core; this file only says which one belongs to which language, file and pasted text.
import {CAD_SCRIPT_REVISION,CadCodeError,compileCode,defaultCodeProgram,exportCodeSource,exportJSCAD,exportOpenSCAD,getOpenSCADImportWarnings,importJSCAD,importKernelCAD,importOpenSCAD,stripKcadTypes,t} from '@brickwright/cad-core';
import type {CodeProgram} from '@brickwright/cad-core';
export type CodeLanguage='cadcode'|'scad'|'jscad'|'kcad';
export type CodeOverrides=Record<string,number|string|boolean>;
export interface CodeLanguageInfo {readonly id:CodeLanguage;readonly label:string;readonly extension:string}
export const codeLanguages:readonly CodeLanguageInfo[]=[
 {id:'cadcode',label:'CAD Script',extension:'cadcode'},
 {id:'scad',label:'OpenSCAD',extension:'scad'},
 {id:'jscad',label:'JSCAD',extension:'jscad'},
 {id:'kcad',label:'kernelCAD',extension:'kcad.ts'},
];
export const codeLanguageLabel=(language:CodeLanguage)=>codeLanguages.find(item=>item.id===language)!.label;
export const CODE_FILE_ACCEPT='.cadcode,.scad,.jscad,.js,.ts';
/** The largest source of a language in bytes (the converters' own limits). */
export const codeByteLimit=(language:CodeLanguage)=>language==='kcad'?65536:32768;
export const KCAD_STARTER=`// kernelCAD script. Millimetres; box() starts at the origin, cylinder(height, radius) stands on Z = 0.
const width = param('width', 60);
const bore = param('bore', 6);

const plate = box(width, 30, 5);
// Parameters are combined with methods: width.divide(2), width.add(5).
const hole = cylinder(20, bore.divide(2)).translate(width.divide(2), 15, -5);
const post = cylinder(12, 4).translate(8, 15, 5);

return assembly('bracket')
  .part('plate', plate.subtract(hole).color('#e4a42c'))
  .part('post', post.color('#348faa'))
  .model();
`;
const SCAD_STARTER=`// A plate with a bore. Millimetres.
width = 60;
depth = 30;
bore = 6;

difference() {
  cube([width, depth, 5], center = true);
  cylinder(h = 20, d = bore, center = true, $fn = 64);
}
`;
const JSCAD_STARTER=`// A plate with a bore. Millimetres.
const { primitives, booleans } = require('@jscad/modeling');

const getParameterDefinitions = () => [
  { name: 'width', type: 'float', initial: 60, caption: 'Width' },
  { name: 'bore', type: 'float', initial: 6, caption: 'Bore' },
];

const main = ({ width, bore }) => booleans.subtract(
  primitives.cuboid({ size: [width, 30, 5] }),
  primitives.cylinder({ radius: bore / 2, height: 20, segments: 64 }),
);

module.exports = { main, getParameterDefinitions };
`;
export const codeStarter=(language:CodeLanguage):string=>language==='cadcode'?defaultCodeProgram().source:language==='scad'?SCAD_STARTER:language==='jscad'?JSCAD_STARTER:KCAD_STARTER;

/** The language of `text` when it is recognisable; undefined when it could be more than one (`return box(1, 2, 3);`). */
export function detectCodeLanguage(text:string):CodeLanguage|undefined{
 const code=text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,' ');
 if(/@jscad\/|\bmodule\.exports\b|\bgetParameterDefinitions\b|\bfunction\s+main\s*\(|\b(?:const|let|var)\s+main\s*=/.test(code))return 'jscad';
 if(/['"]kernelcad|\bparams?\(\s*['"{]|\bassembly\(\s*['"]|\.part\(\s*['"]|\bpath\(\)\s*\.|\bmeta\(\s*\{|\)\s*\.(?:translate|rotate[XYZ]|subtract|union|intersect|fillet|chamfer|shell|extrude|color)\(/.test(code))return 'kcad';
 if(/\bparam\s+\w+\s*:\s*(?:mm|deg|scalar)\b/.test(code))return 'cadcode';
 if(/\$f[ans]\b|\bmodule\s+\w+\s*\(|\bfunction\s+\w+\s*\([^)]*\)\s*=|\b(?:linear_extrude|rotate_extrude|difference|intersection|multmatrix)\s*\(|\b(?:cube|square)\s*\(|^\s*(?:use|include)\s*</m.test(code)||/\b(?:translate|rotate|scale|union|hull|color)\s*\([^;{}]*\)\s*(?:\{|\w+\s*\()/.test(code))return 'scad';
 if(/\b(?:move|extrudeProfile|circle2d|rectangle2d|frustum|smoothLoft)\s*\(/.test(code)&&/\breturn\b/.test(code)&&!/=>|\bfunction\b/.test(code))return 'cadcode';
 return undefined;
}
/** The language of a file: by its name, or by its text for the endings several languages share. */
export function codeLanguageOfFile(name:string,text:string):CodeLanguage{
 if(/\.scad$/i.test(name))return 'scad';if(/\.jscad$/i.test(name))return 'jscad';if(/\.ts$|\.kcad\.js$/i.test(name))return 'kcad';
 if(/\.js$/i.test(name))return detectCodeLanguage(text)==='kcad'?'kcad':'jscad';
 return 'cadcode';
}

export interface ReadParameter {readonly unit:string;readonly expression:string;readonly value:number}
export interface ReadProgram {program:CodeProgram;notes:string[];/** The script's parameters: values in effect and, where known, its own ones. */values:CodeOverrides;defaults:CodeOverrides;/** CAD Script and OpenSCAD: units and formulas. */formulas?:Record<string,ReadParameter>}
let lastScad:{text:string;program:CodeProgram}|undefined;
const rounded=(value:number)=>Number(value.toFixed(5));
function readScript(program:CodeProgram,overrides:CodeOverrides,notes:string[]):ReadProgram{
 // A value set for a parameter that is no longer in the text is left out, not an error.
 const code=program.source.replace(/\/\/[^\n]*/g,''),declared=new Set([...code.matchAll(/\bparam\s+([A-Za-z]\w*)\s*:/g)].map(match=>match[1]));
 const parameters=Object.fromEntries(Object.entries(overrides).filter(([key])=>declared.has(key)).map(([key,value])=>[key,String(value)])),used={...program,parameters},compiled=compileCode(used);
 // The script's own values can fail an assertion that the set ones pass.
 let own=compiled;if(Object.keys(parameters).length)try{own=compileCode({...program,parameters:{}});}catch{/* Only the comparison with them is missing. */}
 const formulas:Record<string,ReadParameter>={},values:CodeOverrides={},defaults:CodeOverrides={};
 for(const [key,parameter] of Object.entries(compiled.parameters)){
  const value=rounded(compiled.values[key].value);values[key]=parameters[key]??value;
  if(own!==compiled||!(key in parameters))defaults[key]=rounded(own.values[key].value);
  formulas[key]={unit:parameter.unit,expression:parameters[key]??parameter.expression,value};
 }
 return {program:used,notes,values,defaults,formulas};
}
/** The CAD Script program `text` stands for; errors carry the place in `text`. kernelCAD scripts, which can
 * make several bodies, are read by importKernelCADFile instead. */
export function readProgram(language:Exclude<CodeLanguage,'kcad'>,text:string,overrides:CodeOverrides,version:CodeProgram['version']=CAD_SCRIPT_REVISION):ReadProgram{
 if(language==='jscad'){
  let defaults:CodeOverrides={};if(Object.keys(overrides).length)try{defaults=importJSCAD(text).parameters;}catch{/* Its own values fail; the set ones may not. */}
  const known=Object.keys(defaults).length?Object.fromEntries(Object.entries(overrides).filter(([key])=>key in defaults)):overrides,read=importJSCAD(text,known);
  return {program:read.program,notes:read.warnings,values:read.parameters,defaults:Object.keys(defaults).length?defaults:Object.keys(overrides).length?{}:read.parameters};
 }
 if(language==='cadcode'){const program:CodeProgram={version,language:'brickwright-cad-script',source:text,parameters:{}};return readScript(program,overrides,getOpenSCADImportWarnings(program));}
 if(lastScad?.text!==text)lastScad={text,program:importOpenSCAD(text)};
 // The converted program can still be refused; its line numbers are not those of the text on screen.
 try{return readScript(lastScad.program,overrides,getOpenSCADImportWarnings(lastScad.program));}catch(error){throw error instanceof CadCodeError?new Error(t`Converted script: ${error.detail}`):error;}
}
export interface ConvertedText {text:string;overrides:CodeOverrides;version:CodeProgram['version']}
/** `text` in another language, or undefined when no converter leads there. Throws when `text` has an error. */
export function convertCode(from:CodeLanguage,to:CodeLanguage,text:string,overrides:CodeOverrides,version?:CodeProgram['version']):ConvertedText|undefined{
 if(to==='kcad')return undefined;
 let program:CodeProgram;
 if(from==='kcad'){const parts=importKernelCAD(stripKcadTypes(text),overrides,{ownWork:true,nonCommercial:true}).parts;if(parts.length!==1)return undefined;program=parts[0].program;}
 else program=readProgram(from,text,overrides,version).program;
 if(to==='cadcode')return {text:exportCodeSource(program),overrides:{},version:program.version};
 return {text:to==='scad'?exportOpenSCAD(program):exportJSCAD(program),overrides:{},version:CAD_SCRIPT_REVISION};
}
