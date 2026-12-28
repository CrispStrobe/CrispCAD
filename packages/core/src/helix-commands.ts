// SPDX-License-Identifier: BSD-3-Clause
// The commands `thread` and `coil` (PLAN.md P45f): modelled ISO metric screw threads and springs as CAD Script bodies whose
// sizes stay parameters. The Thread and Spring dialogs build the same requests (editor: fastening-panel.ts).
import {t} from './i18n.js';
import type {CadDocument,Vec3} from './document.js';
import type {CadSession} from './session.js';
import {commandNumber,commandTokens,parseCommandPoint} from './command-arguments.js';
import {FINE_PITCHES,METRIC_THREADS,THREADS} from './fastener-tables.js';
import type {MetricThread} from './fastener-tables.js';
import {frameFromAxis,placeInFrame} from './fasteners.js';
import type {CodeProgram} from './code.js';
import {compileCode} from './code.js';
import type {ThreadEnds,ThreadRequest} from './code-helix.js';

export interface HelixPlacement {at:Vec3;/** Where the thread or spring runs to from `at`. */axis:Vec3}
export interface CoilRequest {radius:number;endRadius?:number;/** Diameter of a round wire, or its width (outwards) and height. */wire:number|readonly [number,number];pitch:number;turns:number;left?:boolean}
const num=(v:number)=>String(Number(v.toFixed(6)));
const program=(parameters:readonly [string,'mm'|'scalar',number][],body:string):CodeProgram=>({version:2,language:'brickwright-cad-script',parameters:{},source:`${parameters.map(([name,unit,value])=>`param ${name}: ${unit} = ${num(value)};\n`).join('')}return ${body};`});
const options=(list:readonly (string|false|undefined)[])=>{const given=list.filter(Boolean);return given.length?`, {${given.join(', ')}}`:'';};

/** `M8`, `M8x1` or `8x1.25`: diameter and pitch, the coarse pitch when none is given. */
export function parseThreadSize(text:string):{diameter:number;pitch:number}{
 const match=/^(m)?(\d+(?:\.\d+)?)(?:[x×](\d+(?:\.\d+)?))?$/i.exec(text.trim());
 if(!match)throw new Error(t`Unknown thread ${text}. Write M8, M8x1 or diameter x pitch such as 8x1.25.`);
 const diameter=Number(match[2]),row=THREADS[`M${diameter}` as MetricThread];
 if(!match[3]&&(!match[1]||!row))throw new Error(t`Give a pitch too, such as ${text}x1. Without one: ${METRIC_THREADS.join(', ')}.`);
 return {diameter,pitch:match[3]?Number(match[3]):row.pitch};
}
/** Pitches of a stocked thread: the coarse one, then the fine ones. */
export const threadPitches=(thread:MetricThread):number[]=>[THREADS[thread].pitch,...FINE_PITCHES[thread]];
export const threadLabel=({diameter,pitch}:Pick<ThreadRequest,'diameter'|'pitch'>)=>`M${num(diameter)}${THREADS[`M${num(diameter)}` as MetricThread]?.pitch===pitch?'':`x${num(pitch)}`}`;
export function threadProgram({diameter,pitch,length,internal,left,clearance=0,ends='both',angle}:ThreadRequest):CodeProgram{
 const customAngle=angle!==undefined&&angle!==60;
 return program([['diameter','mm',diameter],['pitch','mm',pitch],['length','mm',length],...(clearance?[['gap','mm',clearance] as [string,'mm',number]]:[])],`thread(diameter, pitch, length${options([internal&&'type: "internal"',left&&'hand: "left"',!!clearance&&'clearance: gap',ends!=='both'&&`ends: "${ends}"`,customAngle&&`angle: ${num(angle)}`])})`);
}
export function coilProgram({radius,endRadius,wire,pitch,turns,left}:CoilRequest):CodeProgram{
 const round=typeof wire==='number';
 return program([['radius','mm',radius],...(endRadius!==undefined&&endRadius!==radius?[['endRadius','mm',endRadius] as [string,'mm',number]]:[]),...(round?[['wire','mm',wire] as [string,'mm',number]]:[['width','mm',wire[0]],['height','mm',wire[1]]] as [string,'mm',number][]),['pitch','mm',pitch],['turns','scalar',turns]],
  `coil(${round?'circle2d(wire / 2, 48)':'move2d(-width / 2, -height / 2, rectangle2d(width, height))'}, radius, pitch, turns${options([endRadius!==undefined&&endRadius!==radius&&'endRadius: endRadius',left&&'hand: "left"'])})`);
}
const placed=({at,axis}:HelixPlacement)=>placeInFrame(frameFromAxis(at,axis.map(v=>-v) as Vec3),0);
/** Adds a thread as one Undo step: an external one as a rod, an internal one as a cutter, in `target` when it is given. */
export function addThread(session:CadSession,request:ThreadRequest,place:HelixPlacement,target?:string,name?:string):string{
 const code=threadProgram(request);compileCode(code);
 return session.addCode(code,name??(request.internal?t`Thread ${threadLabel(request)} (internal)`:t`Thread ${threadLabel(request)}`),{transform:placed(place),...(request.internal?{cutter:{target}}:{})});
}
export function addCoil(session:CadSession,request:CoilRequest,place:HelixPlacement,name?:string):string{
 const code=coilProgram(request);compileCode(code);
 return session.addCode(code,name??t('Spring'),{transform:placed(place)});
}

const quote=(value:string)=>/^[A-Za-z0-9_.-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const vector=(v:readonly number[])=>v.map(num).join(',');
function direction(text:string):Vec3{const v=text.split(',').map(commandNumber) as Vec3;if(v.length!==3||!(Math.hypot(...v)>1e-9))throw new Error(t('Enter three values as X,Y,Z.'));return v;}
function topBody(doc:CadDocument,token:string):string{
 if(doc.roots.includes(token))return token;
 const matches=doc.roots.filter(id=>doc.nodes[id].name===token);
 if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${token}`);
 return matches[0];
}
export function parseHelixCommand(session:CadSession,name:'thread'|'coil',tail:string):{invocation:string;edits:true;run(session:CadSession):string}{
 const words=commandTokens(tail).map(token=>token.value),usage=name==='thread'?t('Usage: thread <M8|M8x1|8x1.25> <length|through <thickness>> [internal] [left] [gap <mm>] [angle <deg>|printable] [ends both|start|end|none] [at X,Y,Z] [axis X,Y,Z] [in body] [--name "name"].'):t('Usage: coil <radius> wire <mm|WxH> turns <n> pitch <mm>|height <mm> [end <radius>] [left] [at X,Y,Z] [axis X,Y,Z] [--name "name"].');
 let i=0;const next=()=>{if(i>=words.length)throw new Error(usage);return words[i++];},value=()=>commandNumber(next());
 let at:Vec3=[0,0,0],axis:Vec3|undefined,left=false,label:string|undefined;
 const shared=(word:string)=>{if(word==='left')left=true;else if(word==='at')at=parseCommandPoint(next());else if(word==='axis')axis=direction(next());else if(word==='--name')label=next();else throw new Error(usage);};
 const tailWords=()=>[...(left?['left']:[]),'at',vector(at),'axis',vector(axis!),...(label?['--name',quote(label)]:[])];
 if(name==='thread'){
  const size=parseThreadSize(next());let length:number|undefined,through=false,internal=false,clearance=0,angle:number|undefined,ends:ThreadEnds|undefined,target:string|undefined;
  while(i<words.length){
   const word=words[i++].toLowerCase();
   if(word==='internal')internal=true;else if(word==='external')internal=false;
   else if(word==='through'){through=true;length=value();}
   else if(word==='gap')clearance=value();
   else if(word==='angle')angle=value();
   else if(word==='printable')angle=90;
   else if(word==='ends'){const which=next().toLowerCase();if(!['both','start','end','none'].includes(which))throw new Error(usage);ends=which as ThreadEnds;}
   else if(word==='in')target=topBody(session.state.document,next());
   else if(length===undefined&&/^[\d.]/.test(word))length=commandNumber(word);
   else shared(word);
  }
  if(length===undefined)throw new Error(usage);
  if(target!==undefined)internal=true;
  // A blind thread opens at its start only.
  ends??=internal&&!through?'start':'both';axis??=internal?[0,0,-1]:[0,0,1];
  const request:ThreadRequest={...size,length,internal,left,clearance,ends,...(angle===undefined?{}:{angle})},place={at,axis};compileCode(threadProgram(request));
  const invocation=['thread',`${num(size.diameter)}x${num(size.pitch)}`,num(length),...(internal?['internal']:[]),...(clearance?['gap',num(clearance)]:[]),...(angle!==undefined&&angle!==60?['angle',num(angle)]:[]),'ends',ends,...(target?['in',quote(target)]:[]),...tailWords()].join(' ');
  return {invocation,edits:true,run(into){const id=addThread(into,request,place,target,label);return t`Added ${into.state.document.nodes[id].name}.`;}};
 }
 const radius=value();let wire:CoilRequest['wire']|undefined,turns:number|undefined,pitch:number|undefined,height:number|undefined,endRadius:number|undefined;
 while(i<words.length){
  const word=words[i++].toLowerCase();
  if(word==='wire'){const sizes=next().split(/[x×]/i).map(commandNumber);if(sizes.length>2)throw new Error(usage);wire=sizes.length===1?sizes[0]:[sizes[0],sizes[1]];}
  else if(word==='turns')turns=value();else if(word==='pitch')pitch=value();else if(word==='height')height=value();else if(word==='end')endRadius=value();
  else shared(word);
 }
 if(wire===undefined||!(turns!>0)||(pitch===undefined)===(height===undefined))throw new Error(usage);
 axis??=[0,0,1];
 const request:CoilRequest={radius,wire,turns:turns!,pitch:pitch??height!/turns!,left,...(endRadius===undefined?{}:{endRadius})},place={at,axis};compileCode(coilProgram(request));
 const invocation=['coil',num(radius),'wire',typeof wire==='number'?num(wire):wire.map(num).join('x'),'turns',num(turns!),'pitch',num(request.pitch),...(endRadius===undefined?[]:['end',num(endRadius)]),...tailWords()].join(' ');
 return {invocation,edits:true,run(into){const id=addCoil(into,request,place,label);return t`Added ${into.state.document.nodes[id].name}.`;}};
}
