// SPDX-License-Identifier: BSD-3-Clause
/**
 * First steps inside the app (P20): three short guided builds (a box with a hole, a name tag, a holder that sits
 * on brick studs). They run on the real tools: each step says what to do with the editor's own buttons and fields,
 * points at them, and is done when the model shows it, checked here from the document alone. So a step can be
 * done in any order of clicks, by mouse, finger, keyboard or command, and a guide can be left and picked up
 * again. Everything is in the app: no network. The texts are English keys translated at the time they are shown.
 * Nothing here changes the model or adds saved data; progress is a view preference of the host.
 */
import type {CadDocument,SolidNode} from './document.js';
import {formatNumber,t} from './i18n.js';

export type FirstStepsGuideId='box-with-hole'|'name-tag'|'brick-holder';
/** What the model looked like when the guide started and when this step started, and what is selected. */
export interface FirstStepsContext {
 readonly doc:CadDocument;
 readonly selection:readonly string[];
 /** The model when the guide began: only bodies made since then count. */
 readonly begin:CadDocument;
 /** The model when this step began. */
 readonly start:CadDocument;
}
/** A control the step points at: a button, field or menu of the editor, by its English label. */
export interface FirstStepsTarget {
 readonly label:string;
 /** Where it is when it is not on screen ("Properties", "File menu"): opened or named first. */
 readonly within?:'properties'|'file'|'combine'|'edit'|'shapes';
}
export interface FirstStepsStep {
 readonly id:string;
 /** Short, says what to do; numbers from the model filled in. */
 text(context:FirstStepsContext):string;
 readonly target?:FirstStepsTarget;
 /** The step is done when this holds. */
 done(context:FirstStepsContext):boolean;
}
export interface FirstStepsGuide {
 readonly id:FirstStepsGuideId;
 readonly title:string;
 readonly summary:string;
 readonly minutes:number;
 readonly steps:readonly FirstStepsStep[];
 /** Said at the end, with Export. */
 readonly finished:string;
}

const mm=(value:number)=>formatNumber(Math.round(value*100)/100,{maximumFractionDigits:2});
const near=(a:number|undefined,b:number,tolerance=.05)=>a!==undefined&&Math.abs(a-b)<=tolerance;
/** Bodies made since the guide began, newest last. */
function made(c:FirstStepsContext,test:(node:SolidNode)=>boolean):SolidNode[]{
 return Object.keys(c.doc.nodes).filter(id=>!Object.hasOwn(c.begin.nodes,id)).map(id=>c.doc.nodes[id]).filter(test);
}
const unturned=(n:SolidNode)=>n.transform.rotation.every(v=>Math.abs(v)<1e-9)&&n.transform.scale.every(v=>Math.abs(v-1)<1e-9);
const isBox=(n:SolidNode):n is SolidNode&{kind:'box'}=>n.kind==='box'&&n.role!=='hole';
const isCylinder=(n:SolidNode):n is SolidNode&{kind:'cylinder'}=>n.kind==='cylinder';
const lastOf=<T>(list:readonly T[])=>list[list.length-1];
/** The guide's box (the newest one made since the guide began). */
const boxOf=(c:FirstStepsContext)=>lastOf(made(c,isBox));
interface Extent {min:[number,number,number];max:[number,number,number]}
function extent(n:SolidNode):Extent|undefined{
 if(!unturned(n))return undefined;const p=n.transform.position;
 if(n.kind==='box')return {min:[p[0]-n.size[0]/2,p[1]-n.size[1]/2,p[2]-n.size[2]/2],max:[p[0]+n.size[0]/2,p[1]+n.size[1]/2,p[2]+n.size[2]/2]};
 if(n.kind==='cylinder')return {min:[p[0]-n.radius,p[1]-n.radius,p[2]-n.height/2],max:[p[0]+n.radius,p[1]+n.radius,p[2]+n.height/2]};
 return undefined;
}
const sizeIs=(n:SolidNode|undefined,size:readonly number[])=>!!n&&n.kind==='box'&&size.every((v,i)=>near(n.size[i],v));
/** A union at the top that is built, directly or through patterns, from all of these. */
function unitedFrom(c:FirstStepsContext,ids:readonly string[]):boolean{
 const inputsOf=(id:string,seen=new Set<string>()):Set<string>=>{
  if(seen.has(id))return seen;seen.add(id);const n=c.doc.nodes[id];
  if(n?.kind==='boolean')for(const i of n.inputs)inputsOf(i,seen);
  if(n?.kind==='pattern')inputsOf(n.source,seen);
  return seen;
 };
 return c.doc.roots.some(id=>{const n=c.doc.nodes[id];if(n.kind!=='boolean'||n.operation!=='union')return false;const all=inputsOf(id);return ids.every(x=>all.has(x));});
}
const numberOf=(value:number|string)=>typeof value==='number'?value:Number(value);
const textOf=(n:SolidNode|undefined)=>n?.generator?.text;
const nameTagOf=(c:FirstStepsContext)=>lastOf(made(c,n=>n.generator?.preset==='name-tag'&&c.doc.roots.includes(n.id)));

// A box with a hole: shapes, sizes in Properties, a hole, Union.
const holeOf=(c:FirstStepsContext)=>lastOf(made(c,isCylinder));
const boxWithHole:FirstStepsGuide={
 id:'box-with-hole',title:'A box with a hole',summary:'A plate with a round hole through it: shapes, sizes, a hole and Union.',minutes:5,
 finished:'Your first part is ready: a plate with a hole through it. Export it as STL or 3MF for your slicer, or try the next guide.',
 steps:[
  {id:'box',text:()=>t('Add a box: open Shapes and choose Box.'),target:{label:'Shapes'},done:c=>!!boxOf(c)},
  {id:'size',text:()=>t('Make it a plate: with the box selected, set Width 40, Depth 30 and Height 10 in Properties.'),target:{label:'Width (mm)',within:'properties'},done:c=>sizeIs(boxOf(c),[40,30,10])},
  {id:'cylinder',text:()=>t('Add a cylinder: open Shapes and choose Cylinder.'),target:{label:'Shapes'},done:c=>!!holeOf(c)},
  {id:'role',text:()=>t('Turn the cylinder into a hole: with it selected, choose Hole in Properties.'),target:{label:'Hole',within:'properties'},done:c=>holeOf(c)?.role==='hole'},
  {id:'place',text:c=>{const b=boxOf(c),e=b&&extent(b);return e?t`Put the hole in the middle of the plate: Radius 4, Position X ${mm((e.min[0]+e.max[0])/2)} and Y ${mm((e.min[1]+e.max[1])/2)}.`:t('Put the hole in the middle of the plate: Radius 4.');},target:{label:'Radius (mm)',within:'properties'},
   done:c=>{const b=boxOf(c),h=holeOf(c),eb=b&&extent(b),eh=h&&extent(h);if(!eb||!eh||!h||h.kind!=='cylinder')return false;
    // Centred, and through the whole plate.
    return near(h.radius,4)&&near((eh.min[0]+eh.max[0])/2,(eb.min[0]+eb.max[0])/2,.5)&&near((eh.min[1]+eh.max[1])/2,(eb.min[1]+eb.max[1])/2,.5)&&eh.min[2]<=eb.min[2]+1e-6&&eh.max[2]>=eb.max[2]-1e-6;}},
  {id:'union',text:()=>t('Cut the hole: select the plate and the hole (Select all), then choose Combine › Union.'),target:{label:'Union',within:'combine'},done:c=>{const b=boxOf(c),h=holeOf(c);return !!b&&!!h&&unitedFrom(c,[b.id,h.id]);}},
 ],
};

// A name tag: a ready-made shape, its parameters, a colour.
const nameTag:FirstStepsGuide={
 id:'name-tag',title:'A name tag',summary:'Your name, raised on a tag with a hole to hang it: a shape with its own settings.',minutes:4,
 finished:'Your name tag is ready. Export it as STL or 3MF; print the letters in a second colour by changing filament at their first layer.',
 steps:[
  {id:'tag',text:()=>t('Add a name tag: open Shapes and choose Name tag.'),target:{label:'Shapes'},done:c=>!!nameTagOf(c)},
  {id:'text',text:()=>t('Write your name: in Properties type it into Text, then choose Apply shape parameters.'),target:{label:'Text',within:'properties'},
   done:c=>{const n=nameTagOf(c),now=textOf(n)?.trim(),before=nameTagOf({...c,doc:c.start});return !!now&&!!before&&textOf(before)!==textOf(n);}},
  {id:'depth',text:()=>t('Let the letters stand out more: Raised text depth 3, then Apply shape parameters.'),target:{label:'Raised text depth (mm)',within:'properties'},done:c=>{const v=nameTagOf(c)?.generator?.values?.textDepth;return typeof v==='number'&&v>=3-1e-9;}},
  {id:'colour',text:()=>t('Give it a colour of your own: choose Color in Properties.'),target:{label:'Color',within:'properties'},
   done:c=>{const n=nameTagOf(c);if(!n)return false;const before=c.start.nodes[n.id];return !!before&&before.color!==n.color;}},
 ],
};

// A holder that sits on brick studs: exact sizes, sockets by Pattern, a pocket, Union.
const holderBox=boxOf;
const cylinders=(c:FirstStepsContext)=>made(c,isCylinder);
function socketOf(c:FirstStepsContext){const b=holderBox(c),eb=b&&extent(b);return cylinders(c).find(n=>n.kind==='cylinder'&&near(n.radius,2.45)&&!!eb&&(()=>{const e=extent(n);return !!e&&e.min[2]<=eb.min[2]+1e-6&&near(e.max[2],eb.min[2]+2.2,.1);})());}
const patternsOf=(c:FirstStepsContext,source:string|undefined)=>source?made(c,n=>n.kind==='pattern'&&n.source===source):[];
const linear=(n:SolidNode|undefined,axis:'X'|'Y',count:number,spacing:number)=>n?.kind==='pattern'&&n.pattern.mode==='linear'&&n.pattern.axis===axis&&numberOf(n.pattern.count)===count&&near(numberOf(n.pattern.spacing),spacing,1e-6);
const rowOf=(c:FirstStepsContext)=>patternsOf(c,socketOf(c)?.id).find(n=>linear(n,'X',4,8));
const gridOf=(c:FirstStepsContext)=>{const row=rowOf(c);return patternsOf(c,row?.id).find(n=>linear(n,'Y',2,8));};
function pocketOf(c:FirstStepsContext){const b=holderBox(c),eb=b&&extent(b);if(!eb)return undefined;return cylinders(c).find(n=>{const e=extent(n);return n.kind==='cylinder'&&n.role==='hole'&&near(n.radius,5)&&!!e&&near((e.min[0]+e.max[0])/2,(eb.min[0]+eb.max[0])/2,.5)&&near((e.min[1]+e.max[1])/2,(eb.min[1]+eb.max[1])/2,.5)&&e.max[2]>=eb.max[2]-1e-6&&e.min[2]>=eb.min[2]+3-1e-6;});}
const brickHolder:FirstStepsGuide={
 id:'brick-holder',title:'A holder for brick plates',summary:'A pen holder that sits on 4 × 2 brick studs: exact sizes, Pattern and holes.',minutes:10,
 finished:'Your holder is ready. The sockets are 4.9 mm: on most printers they grip brick studs. If yours are loose or tight, measure your printer under Printer and fits in Properties (fit "Brick socket") and change the radius.',
 steps:[
  {id:'box',text:()=>t('Add a box: open Shapes and choose Box.'),target:{label:'Shapes'},done:c=>!!holderBox(c)},
  {id:'size',text:()=>t('Give it the size of a 4 × 2 brick, but tall: Width 31.8, Depth 15.8, Height 30 in Properties.'),target:{label:'Width (mm)',within:'properties'},done:c=>sizeIs(holderBox(c),[31.8,15.8,30])},
  {id:'socket',text:c=>{const b=holderBox(c),e=b&&extent(b);return e?t`Add a cylinder, choose Hole, and make it the first socket for a stud: Radius 2.45, Height 4.4, Position X ${mm(e.min[0]+3.9)}, Y ${mm(e.min[1]+3.9)}, Z ${mm(e.min[2])}.`:t('Add a cylinder and choose Hole.');},target:{label:'Shapes'},
   done:c=>{const s=socketOf(c),b=holderBox(c),eb=b&&extent(b),e=s&&extent(s);return !!s&&s.role==='hole'&&!!eb&&!!e&&near(e.min[0]+2.45,eb.min[0]+3.9,.1)&&near(e.min[1]+2.45,eb.min[1]+3.9,.1);}},
  {id:'row',text:()=>t('Make a row of four: with the socket selected, choose Pattern, Linear along X, 4 in total, spacing 8 mm.'),target:{label:'Pattern',within:'edit'},done:c=>!!rowOf(c)},
  {id:'grid',text:()=>t('And a second row: select the row, choose Pattern again, Linear along Y, 2 in total, spacing 8 mm.'),target:{label:'Pattern',within:'edit'},done:c=>!!gridOf(c)},
  {id:'pocket',text:c=>{const b=holderBox(c),e=b&&extent(b);return e?t`Now the pocket for pens: another cylinder as Hole, Radius 5, Height 50, Position X ${mm((e.min[0]+e.max[0])/2)}, Y ${mm((e.min[1]+e.max[1])/2)}, Z ${mm(e.max[2])}.`:t('Now the pocket for pens: another cylinder as Hole, Radius 5.');},target:{label:'Shapes'},done:c=>!!pocketOf(c)},
  {id:'union',text:()=>t('Cut sockets and pocket: Select all, then Combine › Union.'),target:{label:'Union',within:'combine'},done:c=>{const b=holderBox(c),g=gridOf(c),p=pocketOf(c);return !!b&&!!g&&!!p&&unitedFrom(c,[b.id,g.id,p.id]);}},
 ],
};

export const FIRST_STEPS:readonly FirstStepsGuide[]=Object.freeze([boxWithHole,nameTag,brickHolder]);
/** Guide ids kept by an earlier version (progress lives in the browser's storage): still read. */
const FORMER_GUIDE_IDS:Readonly<Record<string,FirstStepsGuideId>>={'lego-holder':'brick-holder'};
export const firstStepsGuide=(id:string)=>FIRST_STEPS.find(g=>g.id===(Object.hasOwn(FORMER_GUIDE_IDS,id)?FORMER_GUIDE_IDS[id]:id));
/** The first step of a guide that is not done yet (steps.length when all are). */
export function firstOpenStep(guide:FirstStepsGuide,context:Omit<FirstStepsContext,'start'>,starts:readonly CadDocument[]=[]):number{
 for(let i=0;i<guide.steps.length;i++)if(!guide.steps[i].done({...context,start:starts[i]??context.begin}))return i;
 return guide.steps.length;
}
