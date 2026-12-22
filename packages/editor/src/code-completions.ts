// SPDX-License-Identifier: BSD-3-Clause
// What the code editor proposes at the caret. No editor code here, so it can be tested as plain data.
import {cadScriptFunctions,CAD_SCRIPT_KEYWORDS,CAD_SCRIPT_UNITS} from '@brickwright/cad-core';
import type {CodeLanguage} from './code-languages.js';
import {codeParameterCompletions} from './code-workspace-state.js';
export interface CodeName {readonly name:string;readonly kind:'function'|'method'|'name'|'keyword';/** The arguments of a function. */readonly args?:string}
const functions=(rows:Record<string,string>,kind:'function'|'method'='function'):CodeName[]=>Object.entries(rows).map(([name,args])=>({name,kind,args}));
const keywords=(names:readonly string[]):CodeName[]=>names.map(name=>({name,kind:'keyword'}));
/** What the OpenSCAD converter reads (docs/CODE-CONVERTERS.md). */
const scad=[...functions({
 cube:'[x, y, z], center',sphere:'r',cylinder:'h, r, center',polyhedron:'points, faces',square:'[x, y], center',circle:'r',polygon:'points, paths',text:'"text", size',
 translate:'[x, y, z]',rotate:'[x, y, z]',scale:'[x, y, z]',mirror:'[x, y, z]',resize:'[x, y, z], auto',multmatrix:'matrix',color:'"name"',offset:'r',
 union:'',difference:'',intersection:'',hull:'',minkowski:'',group:'',render:'',linear_extrude:'height, twist, scale',rotate_extrude:'angle',children:'',
 sin:'angle',cos:'angle',tan:'angle',asin:'x',acos:'x',atan:'x',atan2:'y, x',sqrt:'x',pow:'x, y',exp:'x',ln:'x',log:'x',abs:'x',floor:'x',ceil:'x',round:'x',min:'a, …',max:'a, …',len:'list',concat:'a, …',str:'a, …',rands:'min, max, count, seed',norm:'v',cross:'a, b',
 echo:'value',assert:'condition, "message"',
}),...keywords(['module','function','if','else','for','let','true','false','undef','$fn','$fa','$fs'])];
const jscad=functions({
 cuboid:'{size: [x, y, z]}',roundedCuboid:'{size: [x, y, z], roundRadius}',sphere:'{radius}',cylinder:'{radius, height}',cylinderElliptic:'{startRadius, endRadius, height}',roundedCylinder:'{radius, height}',torus:'{innerRadius, outerRadius}',ellipsoid:'{radius: [x, y, z]}',polyhedron:'{points, faces}',
 circle:'{radius}',ellipse:'{radius: [x, y]}',rectangle:'{size: [x, y]}',polygon:'{points}',
 union:'a, b, …',subtract:'base, cut, …',intersect:'a, b, …',hull:'a, …',hullChain:'a, b, …',colorize:'[r, g, b], shape',
 translate:'[x, y, z], shape',rotate:'[x, y, z], shape',scale:'[x, y, z], shape',mirror:'{normal: [x, y, z]}, shape',extrudeLinear:'{height}, outline',extrudeRotate:'{angle, segments}, outline',degToRad:'angle',radToDeg:'angle',
});
const kcad=functions({
 param:'"name", value',params:'{name: value}',meta:'{title, author, license}',box:'x, y, z',cylinder:'height, radius',sphere:'radius',torus:'radius, tube',helix:'{radius, pitch, turns}',path:'',loft:'[sections]',assembly:'"name"',union:'a, b, …',
 extrudeRect:'x, y, height',extrudeCircle:'radius, height',extrudePolygon:'[points], height',
});
const kcadMethods=functions({
 translate:'x, y, z',rotateX:'degrees',rotateY:'degrees',rotateZ:'degrees',scale:'factor',union:'a',subtract:'a',intersect:'a',color:'"#rrggbb"',fillet:'radius',chamfer:'size',shell:'wall, {face: "top"}',
 mirror:'"xz"',reflect:'"yz"',patternLinear:'{count, direction, spacing}',patternCircular:'{count, axis}',splitByPlane:'[x, y, z], offset',
 moveTo:'x, y',lineTo:'x, y',tangentArc:'x, y',close:'',circle:'x, y, r',slot:'x, y, {width, length}',ellipse:'x, y, rx, ry',text:'"text", {size}',offset:'distance',extrude:'height',revolve:'',
 add:'value',multiply:'value',divide:'value',part:'"name", shape',model:'',
},'method');
const script:CodeName[]=[...cadScriptFunctions.map(f=>({name:f.name,kind:'function' as const,args:f.args})),...keywords([...CAD_SCRIPT_KEYWORDS,...CAD_SCRIPT_UNITS])];
/** The names a language knows, for colours and the reference; kernelCAD's methods follow its functions. */
export const codeNames=(language:CodeLanguage):readonly CodeName[]=>language==='cadcode'?script:language==='scad'?scad:language==='jscad'?jscad:[...kcad,...kcadMethods];

/** The caret is in a comment or a text: nothing is proposed there. */
function ignored(text:string,caret:number):boolean{
 for(const match of text.matchAll(/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*(?:"|$)|'(?:\\.|[^'\\\n])*(?:'|$)/g)){if(match.index>=caret)return false;const end=match.index+match[0].length;if(caret<end||caret===end&&!/(?:\*\/|["'])$/.test(match[0]))return true;}
 return false;
}
export interface CodeCompletions {start:number;end:number;options:CodeName[]}
/** Names for the word at `caret`: the script's own first, then the language's. `asked`: the user pressed the completion key. */
export function codeCompletions(language:CodeLanguage,text:string,caret:number,asked=false):CodeCompletions|undefined{
 if(ignored(text,caret))return undefined;
 const start=caret-(text.slice(0,caret).match(/[$A-Za-z_][\w$]*$/)?.[0].length??0),end=caret+(text.slice(caret).match(/^\w*/)?.[0].length??0),typed=text.slice(start,caret);
 const method=/\.\s*$/.test(text.slice(0,start));
 if(!typed&&!asked&&!(method&&language==='kcad'))return undefined;
 if(/\d$/.test(text.slice(0,start))||method&&language!=='kcad'&&language!=='jscad')return undefined;
 const own=new Set<string>(language==='cadcode'?codeParameterCompletions(text,caret).matches:[]);
 if(!method)for(const match of text.matchAll(language==='cadcode'?/\b(?:param|const|let)\s+([A-Za-z]\w*)/g:language==='scad'?/(?:\b(?:module|function)\s+|^\s*)([A-Za-z_]\w*)\s*(?=[=(][^=])/gm:/\b(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/g))if(!ignored(text,match.index)&&match.index+match[0].length!==caret)own.add(match[1]);
 const known=method?language==='kcad'?kcadMethods:jscad:language==='kcad'?kcad:codeNames(language);
 const names=new Set(known.map(item=>item.name)),lower=typed.toLowerCase();
 const options=[...[...own].filter(name=>!names.has(name)).sort().map((name):CodeName=>({name,kind:'name'})),...known].filter(item=>item.name.toLowerCase().startsWith(lower)&&item.name!==text.slice(start,end));
 return options.length?{start,end,options}:undefined;
}
