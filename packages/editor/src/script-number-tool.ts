// SPDX-License-Identifier: BSD-3-Clause
// Change a number inside a script body from the view (PLAN.md P13). A face of a script body offers, in the selection bar,
// the numbers that made it ("Height 20", "Hole Ø 5.1"); the arrow of the tool base changes one. It runs the same command as
// the terminal, MCP and the CLI (`script-number set`, packages/core/src/code-number-commands.ts), which changes the digits of
// one number in the script and nothing else, or the parameter that number is the value of. In a loop or a repeated shape
// the panel says how many copies change; what cannot be mapped is offered with the reason instead. A parameter that names
// a printer fit changes, while a printer profile is active, the fit in that profile (set by hand, with the date), and the
// panel says that every part using the fit changes; without a profile it changes the script's default.
import {changedInstances,compileCode,editScriptNumber,faceLeafPlacement,featureValue,runScriptNumberCommand,scriptFace,scriptNodeOfFace,scriptNumberEdit,scriptNumberMotion,scriptNumberMotions,scriptNumberReach,scriptNumbersOfFace,sourcePosition,t} from '@brickwright/cad-core';
import type {CadDocument,CodeShape,Placement,ScriptFace,ScriptNumber,Vec3} from '@brickwright/cad-core';
import {inWorld} from './body-parts.js';
import type {BodyParts} from './body-parts.js';
import type {PartToolEntry} from './part-selection.js';
import type {HandleSpot,ToolPreview} from './tool-preview.js';
import type {ToolModel} from './tool-session.js';

/** The script object that made face `face` of the listed body, or undefined. */
export const scriptOfFace=(doc:CadDocument,parts:BodyParts,face:number):string|undefined=>{const name=parts.faces[face]?.name;return name?scriptNodeOfFace(doc,name):undefined;};

/** Numbers of a face, read once per model and face. */
const known=new WeakMap<CadDocument,Map<string,{face:ScriptFace;numbers:readonly ScriptNumber[]}|{error:string}>>();
export function faceNumbers(doc:CadDocument,name:string):{face:ScriptFace;numbers:readonly ScriptNumber[]}|{error:string}{
 let byName=known.get(doc);if(!byName){byName=new Map();known.set(doc,byName);}
 let found=byName.get(name);
 if(!found){try{const face=scriptFace(doc,name);found={face,numbers:scriptNumbersOfFace(doc,name,face)};}catch(error){found={error:error instanceof Error?error.message:String(error)};}byName.set(name,found);}
 return found;
}
/** Numbers that can be pulled: lengths and angles, each place in the program once (the first, innermost, wins). */
export function pullable(numbers:readonly ScriptNumber[]):ScriptNumber[]{
 const seen=new Set<string>();
 return numbers.filter(number=>{
  if(number.whole||number.unit==='scalar')return false;
  const site=number.target?.site;if(site){if(seen.has(site))return false;seen.add(site);}
  return true;
 });
}
const shown=(value:number)=>String(Number(value.toPrecision(6))+0);
/** "Height 20", "Hole Ø 5.1", "Position Z: h 20" where the number is a parameter that is not the value itself. */
export function numberLabel(number:ScriptNumber):string{
 const target=number.target;
 if(!target)return number.value===undefined?number.label:`${number.label} ${shown(number.value)}`;
 const half=Math.abs(Math.abs(target.slope)-.5)<1e-12&&number.role.startsWith('radius');
 return target.name&&Math.abs(Math.abs(target.slope)-1)>1e-12&&!half?`${number.label}: ${target.name} ${shown(target.value)}`:`${number.label} ${shown(target.value)}`;
}
/** What a change of the number changes, in words. */
export function numberMeaning(number:ScriptNumber):string{
 const target=number.target;if(!target)return number.refused??'';
 if(target.kind==='fit')return t`Changes the fit ${t(target.fit!.name)} in the profile ${target.fit!.profileName}: all parts using it change.`;
 if(target.kind==='design-parameter')return t`Changes the design parameter ${target.name!}.`;
 return target.kind==='parameter'?target.via==='override'?t`Changes the parameter ${target.name!} of this body.`:t`Changes the parameter ${target.name!} of the script.`:target.kind==='constant'?t`Changes the constant ${target.name!} of the script.`:t('Changes the number in the script.');
}

const ordered=new WeakMap<CadDocument,Map<string,string[]>>();
/** Where the listed face lies in the script object's own frame, and the way back to the world. */
function faceInScript(doc:CadDocument,parts:BodyParts,face:number){
 const listed=parts.faces[face],placement:Affine=faceLeafPlacement(doc,parts.body,listed.name),outer=(p:Vec3)=>doc.roots.includes(parts.body)?p:inWorld(doc,parts.body,p);
 const inverse=invert3(placement.m);
 return {point:applyMatrix(inverse,listed.point.map((v,i)=>v-placement.d[i])),normal:unit(applyMatrix(transpose(placement.m),listed.normal)),world:(p:Vec3)=>outer(applyAffine(placement,p))};
}
const unit=(v:Vec3):Vec3=>{const l=Math.hypot(...v)||1;return v.map(c=>c/l) as Vec3;};
/** The offers for the selection bar: at most two numbers that can be changed, those of the face's own call first, and
 * of those first the one that moves the face along its normal (the height for a top, the diameter for a bore). */
export function scriptNumberEntries(doc:CadDocument,parts:BodyParts,face:number,start:(key:string)=>void):PartToolEntry[]{
 const name=parts.faces[face]?.name;if(!name)return [];
 const found=faceNumbers(doc,name);if('error' in found)return [];
 const numbers=pullable(found.numbers),ready=numbers.filter(n=>n.target),around=ready.filter(n=>!n.own);
 let own=ready.filter(n=>n.own);
 // Worked out once per model and face: the bar renders on every change of the choice.
 let byFace=ordered.get(doc);if(!byFace){byFace=new Map();ordered.set(doc,byFace);}
 let order=byFace.get(name);
 if(!order){
  try{
   const local=faceInScript(doc,parts,face),along=(n:ScriptNumber)=>{const motion=scriptNumberMotion(doc,found.face,n,local.point,local.normal);return motion?Math.abs(motion.direction.reduce((sum,v,i)=>sum+v*local.normal[i],0)):0;};
   const score=new Map(own.map(n=>[n,along(n)]));order=[...own].sort((a,b)=>Number(score.get(b)!>.9)-Number(score.get(a)!>.9)).map(n=>n.key);
  }catch{order=own.map(n=>n.key);/* Without a frame the order of the source stays. */}
  byFace.set(name,order);
 }
 own=order.flatMap(key=>own.filter(n=>n.key===key));
 const chosen=[...own.slice(0,2),...around].slice(0,2);
 const entries:PartToolEntry[]=chosen.map(number=>({label:numberLabel(number),hint:`${numberMeaning(number)} ${t`Line ${number.call.line}`}: ${number.argument.text}`,start:()=>start(number.key)}));
 if(entries.length<2){const refused=numbers.find(n=>!n.target&&n.own);if(refused)entries.push({label:numberLabel(refused),hint:refused.refused!,refused:refused.refused!,start:()=>{}});}
 return entries;
}

// The quick preview: the copies of shapes the number changes, as they would be ------------------------------------------
type Affine={readonly m:readonly number[];readonly d:Vec3};
function primitive(leaf:CodeShape):{positions:Vec3[];indices:number[];lines:Vec3[][]}|undefined{
 const positions:Vec3[]=[],indices:number[]=[],lines:Vec3[][]=[];
 const ring=(r:number,z:number,n:number)=>Array.from({length:n},(_,i)=>[r*Math.cos(2*Math.PI*i/n),r*Math.sin(2*Math.PI*i/n),z] as Vec3);
 const prism=(bottom:Vec3[],top:Vec3[],caps=true)=>{
  const n=bottom.length,base=positions.length;positions.push(...bottom,...top);
  for(let i=0;i<n;i++){const j=(i+1)%n;indices.push(base+i,base+j,base+n+j,base+i,base+n+j,base+n+i);}
  if(caps)for(let i=1;i+1<n;i++)indices.push(base,base+i+1,base+i,base+n,base+n+i,base+n+i+1);
  lines.push([...bottom,bottom[0]],[...top,top[0]]);
 };
 switch(leaf.kind){
  case 'box':{const [x,y,z]=leaf.size.map(v=>v/2),loop=(h:number):Vec3[]=>[[-x,-y,h],[x,-y,h],[x,y,h],[-x,y,h]];prism(loop(-z),loop(z));for(const [a,b] of [[-x,-y],[x,-y],[x,y],[-x,y]])lines.push([[a,b,-z],[a,b,z]]);return {positions,indices,lines};}
  case 'cylinder':{const n=Math.min(48,leaf.segments);prism(ring(leaf.radius,-leaf.height/2,n),ring(leaf.radius,leaf.height/2,n));return {positions,indices,lines};}
  case 'frustum':{const n=Math.min(48,leaf.segments);prism(ring(leaf.bottom,-leaf.height/2,n),ring(leaf.top,leaf.height/2,n));return {positions,indices,lines};}
  case 'extrude':{const loop=(z:number)=>leaf.points.map(([x,y])=>[x,y,z] as Vec3);prism(loop(0),loop(leaf.height),false);return {positions,indices,lines};}
  case 'sphere':{
   const rows=12,cols=24;
   for(let i=0;i<=rows;i++)for(let j=0;j<cols;j++){const a=Math.PI*i/rows,b=2*Math.PI*j/cols;positions.push([leaf.radius*Math.sin(a)*Math.cos(b),leaf.radius*Math.sin(a)*Math.sin(b),leaf.radius*Math.cos(a)]);}
   for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){const k=(j+1)%cols,p=i*cols;indices.push(p+j,p+cols+j,p+cols+k,p+j,p+cols+k,p+k);}
   lines.push(ring(leaf.radius,0,cols).concat([[leaf.radius,0,0]]));return {positions,indices,lines};
  }
  default:return undefined;
 }
}
const applyM34=(m:Placement,p:readonly number[]):Vec3=>[0,1,2].map(i=>m[4*i]*p[0]+m[4*i+1]*p[1]+m[4*i+2]*p[2]+m[4*i+3]) as Vec3;
const applyAffine=(a:Affine,p:readonly number[]):Vec3=>[0,1,2].map(i=>a.m[3*i]*p[0]+a.m[3*i+1]*p[1]+a.m[3*i+2]*p[2]+a.d[i]) as Vec3;
/** The copies `number` changes, at `value`, in world millimetres; undefined where none can be drawn. */
export function scriptNumberPreview(doc:CadDocument,face:ScriptFace,number:ScriptNumber,value:number,world:(p:Vec3)=>Vec3):ToolPreview|undefined{
 if(!number.target)return undefined;
 let after;try{after=compileCode(editScriptNumber(doc,face.node,scriptNumberEdit(number.target,value)).program);}catch{return undefined;}
 const positions:number[]=[],indices:number[]=[],lines:Vec3[][]=[];
 for(const instance of changedInstances(face.compiled.shape,after.shape).slice(0,400)){
  const mesh=instance.placement&&primitive(instance.leaf);if(!mesh)continue;
  const base=positions.length/3,place=(p:Vec3)=>world(applyM34(instance.placement!,p));
  for(const p of mesh.positions)positions.push(...place(p));
  for(const i of mesh.indices)indices.push(base+i);
  for(const line of mesh.lines)lines.push(line.map(place));
 }
 return positions.length?{positions,indices,lines}:undefined;
}

export interface ScriptNumberToolOptions {
 readonly doc:CadDocument;
 /** The body as listed (a top-level body); the face is an index into its faces. */
 readonly parts:BodyParts;
 readonly face:number;
 /** The number (its key) to change; else the first one that can be changed. */
 readonly number?:string;
 /** Start another tool in this one's place: another number, or a face tapped meanwhile. */
 restart(model:ToolModel):void;
 /** Show the call in the code workspace. */
 showInScript?(node:string,at:number,end:number):void;
}
export function scriptNumberTool(options:ScriptNumberToolOptions):ToolModel{
 const {doc,parts,face}=options,name=parts.faces[face]?.name??'',found=faceNumbers(doc,name);
 if('error' in found)throw new Error(found.error);
 const numbers=pullable(found.numbers),number=numbers.find(n=>n.key===options.number&&n.target)??numbers.find(n=>n.target);
 if(!number)throw new Error(numbers.find(n=>n.refused)?.refused??t('No number of the script that made this face can be changed here.'));
 const target=number.target!,script=found.face,node=script.node;
 // The script object's frame → the frame the listed body is placed in → world.
 const local=faceInScript(doc,parts,face),{world}=local,motions=scriptNumberMotions(doc,script,number,local.point,local.normal);
 const spots:HandleSpot[]=[];
 for(const motion of motions){
  // The arrow's point is where the value would be 0 (tool-handle.ts draws the arrow that far from it).
  const at=world(motion.at),ahead=world(motion.at.map((v,i)=>v+motion.direction[i]) as Vec3),d=ahead.map((v,i)=>v-at[i]),length=Math.hypot(...d);
  if(length>1e-12){const direction=d.map(v=>v/length) as Vec3,perMm=motion.perMm/length,zero=at.map((v,i)=>v-direction[i]*target.value/perMm) as Vec3;spots.push({at:zero,direction,perMm});}
 }
 const reach=scriptNumberReach(doc,node,target,script.compiled);
 const sized=/^(size|radius|height)/.test(number.role)&&number.own;
 const choose=document.createElement('label'),select=document.createElement('select');choose.className='tool-setting';
 const chooseText=document.createElement('span');chooseText.textContent=t('Number');choose.append(chooseText,select);
 for(const other of numbers){
  const option=document.createElement('option');option.value=other.key;option.textContent=numberLabel(other)+(other.target?'':` · ${t('cannot be changed here')}`);
  option.disabled=!other.target;option.title=other.target?numberMeaning(other):other.refused!;select.append(option);
 }
 select.value=number.key;
 select.onchange=()=>{if(select.value!==number.key)options.restart(scriptNumberTool({...options,number:select.value}));};
 const why=document.createElement('p');why.className='hint';
 const refusals=numbers.filter(n=>!n.target);why.textContent=refusals.length?t`${refusals.length} cannot be changed here; the list says why.`:'';why.hidden=!refusals.length;
 const fields=document.createElement('div');fields.className='tool-fields';fields.append(choose,why);
 const {line}=sourcePosition(script.program.source,number.argument.at);
 const where=`${number.call.name}(…) · ${t`Line ${line}`}: ${number.argument.text}`;
 return {title:t('Number in the script'),hint:t('Change a number of the script that made this face (CAD Script)'),icon:'Code',parts,accepts:'faces',
  value:{label:number.label,unit:number.unit==='deg'?'°':'mm',min:sized&&target.slope>0?Math.max(.001,(.01-target.offset)/target.slope):-100_000,max:100_000,initial:target.value},
  fields,
  buttons:options.showInScript?[{label:t('Show in the script'),hint:t('Open the code workspace at this call'),run:()=>options.showInScript!(node,number.call.at,number.call.end)}]:[],
  chosen:()=>({edges:[],faces:[face]}),
  state:()=>number.key,
  summary:()=>`${where} · ${numberMeaning(number)}${reach>1?' '+t`It changes all ${reach}.`:''}`,
  missing:()=>undefined,
  tap({face:tapped}){
   if(tapped===undefined||tapped<0||tapped===face)return undefined;
   if(scriptOfFace(doc,parts,tapped)!==node)return t('Tap a face of this script body.');
   try{options.restart(scriptNumberTool({...options,face:tapped,number:undefined}));return undefined;}catch(error){return error instanceof Error?error.message:String(error);}
  },
  picks:()=>[],
  spots:()=>spots,
  preview:value=>scriptNumberPreview(doc,script,number,value,world),
  async run(session,host,value,signal){
   const amount=typeof value==='number'?value:featureValue(value,session.state.document,number.unit==='deg'?'deg':'mm');
   const edit=scriptNumberEdit(target,amount);
   return runScriptNumberCommand(session,host,{kind:'set',node,site:edit.site,expected:edit.expected,value:edit.value,invocation:`script-number set ${JSON.stringify(doc.nodes[node].name)} ${edit.site} ${edit.expected} ${edit.value}`},{signal});
  },
  failure:error=>({message:(error instanceof Error?error.message:String(error)).replace(/ Nothing was changed\.$/,''),smaller:false}),
 };
}
function invert3(m:readonly number[]):number[]{
 const [a,b,c,d,e,f,g,h,i]=m,det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);
 return [(e*i-f*h)/det,(c*h-b*i)/det,(b*f-c*e)/det,(f*g-d*i)/det,(a*i-c*g)/det,(c*d-a*f)/det,(d*h-e*g)/det,(b*g-a*h)/det,(a*e-b*d)/det];
}
const transpose=(m:readonly number[])=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]];
const applyMatrix=(m:readonly number[],p:readonly number[]):Vec3=>[0,1,2].map(i=>m[3*i]*p[0]+m[3*i+1]*p[1]+m[3*i+2]*p[2]) as Vec3;
