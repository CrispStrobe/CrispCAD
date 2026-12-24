// SPDX-License-Identifier: BSD-3-Clause
// The colours of single faces in STEP files. The exact kernel reads and writes the colour of a body only; those of its faces
// (STYLED_ITEM on an ADVANCED_FACE) are read from the file's text and added to it here. The kernel keeps the faces of a solid in
// the order of the shell they stand in; that is checked on the number and kinds of the faces, and where it does not hold the
// colours are left out rather than put on other faces.
import {MAX_FACE_LOOKS,facesOfTriangles} from '@brickwright/cad-core';
import type {ExactKernel,ExactSolid} from '@crispcad/exact-kernel';
import {drawingMeshTolerance} from './drawing.js';
import {facewiseMesh} from './face-mesh.js';

/** A colour (`#rrggbb`) per face, in the kernel's order. */
export type FaceColours=readonly (string|undefined)[];
/** The faces of a solid as a file lists them. */
export interface StepFaces {readonly ids:readonly number[];readonly kinds:readonly (string|undefined)[]}

const RECORD=/#(\d+)\s*=\s*([^';]*(?:'[^']*'[^';]*)*);/g;
const KINDS:Record<string,string>={PLANE:'plane',CYLINDRICAL_SURFACE:'cylinder',CONICAL_SURFACE:'cone',SPHERICAL_SURFACE:'sphere',TOROIDAL_SURFACE:'torus'};
/** The colours ISO 10303-46 names (DRAUGHTING_PRE_DEFINED_COLOUR). */
const NAMED:Record<string,string>={red:'#ff0000',green:'#00ff00',blue:'#0000ff',yellow:'#ffff00',magenta:'#ff00ff',cyan:'#00ffff',black:'#000000',white:'#ffffff'};
const typeOf=(record:string|undefined)=>record===undefined?'':/^[A-Za-z0-9_]*/.exec(record)![0].toUpperCase();
/** The entities a record refers to, without what stands in its texts. */
const refs=(record:string|undefined)=>record===undefined?[]:Array.from(record.replace(/'[^']*'/g,"''").matchAll(/#(\d+)/g),m=>Number(m[1]));
const channel=(v:number)=>Math.round(Math.min(1,Math.max(0,v))*255).toString(16).padStart(2,'0');

function records(text:string){
 const source=text.includes('/*')?text.replace(/\/\*[\s\S]*?\*\//g,''):text,out=new Map<number,string>();
 for(const m of source.matchAll(RECORD))out.set(Number(m[1]),m[2].trim());
 return out;
}
/** The faces of a solid: those of its outer shell, then those of its cavities. */
function facesOfSolid(all:ReadonlyMap<number,string>,solid:number):StepFaces&{shells:number[]}{
 const ids:number[]=[],shells:number[]=[];
 for(const id of refs(all.get(solid))){
  const shell=typeOf(all.get(id))==='ORIENTED_CLOSED_SHELL'?refs(all.get(id))[0]:id,faces=refs(all.get(shell));
  ids.push(...faces);shells.push(...faces.map(()=>shell));
 }
 return {ids,shells,kinds:ids.map(id=>KINDS[typeOf(all.get(refs(all.get(id)).at(-1)??-1))])};
}
const isSolid=(record:string)=>/^(MANIFOLD_SOLID_BREP|BREP_WITH_VOIDS|FACETED_BREP)$/.test(typeOf(record));

/**
 * The colours of the faces of `solids` (entity numbers), each in the order of the file; undefined for a solid without any.
 */
export function readStepFaceColours(text:string,solids:readonly number[]):(StepFaces&{colours:FaceColours}|undefined)[]{
 if(!/STYLED_ITEM/i.test(text))return solids.map(()=>undefined);
 const all=records(text),known=new Map<number,string|undefined>();
 // From a style to its colour; the colours of lines and points are not those of the surface.
 const colourOf=(id:number,depth=0):string|undefined=>{
  if(known.has(id))return known.get(id);
  const record=all.get(id),type=typeOf(record);let colour:string|undefined;
  if(type==='COLOUR_RGB'){const rgb=record!.replace(/'[^']*'/g,'').match(/[-+\d.][-+\d.eE]*/g)?.map(Number)??[];if(rgb.length===3&&rgb.every(Number.isFinite))colour='#'+rgb.map(channel).join('');}
  else if(type==='DRAUGHTING_PRE_DEFINED_COLOUR')colour=NAMED[/'([^']*)'/.exec(record!)?.[1].trim().toLowerCase()??''];
  else if(record&&depth<12&&!/^(CURVE|POINT|TEXT|SYMBOL)_/.test(type))for(const next of refs(record))if((colour=colourOf(next,depth+1)))break;
  known.set(id,colour);return colour;
 };
 const styled=new Map<number,string>(),over=new Map<number,string>();
 for(const record of all.values()){
  const type=typeOf(record);if(type!=='STYLED_ITEM'&&type!=='OVER_RIDING_STYLED_ITEM')continue;
  const m=/^\w+\s*\(\s*'[^']*'(?:'[^']*')*\s*,\s*\(([^)]*)\)\s*,\s*#(\d+)/.exec(record);if(!m)continue;
  for(const style of refs(m[1])){const colour=colourOf(style);if(colour){(type==='STYLED_ITEM'?styled:over).set(Number(m[2]),colour);break;}}
 }
 const done=new Map<number,StepFaces&{colours:FaceColours}|undefined>(),of=(id:number)=>over.get(id)??styled.get(id);
 return solids.map(solid=>{
  if(!done.has(solid)){
   const {ids,shells,kinds}=facesOfSolid(all,solid),colours=ids.map((id,i)=>of(id)??of(shells[i]));
   done.set(solid,colours.some(Boolean)?{ids,kinds,colours}:undefined);
  }
  return done.get(solid);
 });
}

type Faces=ReturnType<ExactKernel['topology']>['faces'];
/** Whether the kernel's faces are those of the file, one for one. */
export const sameFaces=(faces:Faces,listed:StepFaces)=>faces.length===listed.ids.length&&listed.kinds.every((kind,i)=>kind===undefined||kind===faces[i].surface);

/**
 * The colour of a body and those of the faces that differ from it. A body without a colour of its own takes the one most of its
 * surface has; so does one with more faces of another colour than a body can name.
 */
export function bodyAndFaceColours(faces:Faces,colours:FaceColours,body:string|null):{color:string|null;looks:[number,string][]}{
 const area=new Map<string,number>();
 faces.forEach((face,i)=>{const colour=colours[i]??body;if(colour)area.set(colour,(area.get(colour)??0)+face.area);});
 const most=[...area].sort((a,b)=>b[1]-a[1])[0]?.[0]??body;
 // A face without a colour keeps showing the body's, whatever that becomes.
 const against=(color:string|null)=>faces.flatMap((_,i):[number,string][]=>{const colour=colours[i]??body;return colour&&colour!==color?[[i,colour]]:[];});
 let color=body??most,looks=against(color);
 if(looks.length>MAX_FACE_LOOKS&&most!==color){color=most;looks=against(most);}
 if(looks.length>MAX_FACE_LOOKS){const kept=new Set([...looks].sort((a,b)=>faces[b[0]].area-faces[a[0]].area).slice(0,MAX_FACE_LOOKS));looks=looks.filter(look=>kept.has(look));}
 return {color,looks};
}

/**
 * The colours of `from`'s faces on `made`, the same shape built another way with named faces: each name takes the colour most of
 * its surface lies on. `place` moves the points of `from` to where `made` is.
 */
export function coloursByPlace(k:ExactKernel,made:ExactSolid,from:ExactSolid,colours:FaceColours,place?:(point:[number,number,number])=>readonly number[]):Map<string,string>|undefined{
 const box=k.bbox(from),options={tolerance:drawingMeshTolerance({min:[...box.min],max:[...box.max]}),angleDeg:15,faces:true};
 const a=facewiseMesh(k,made,options),b=facewiseMesh(k,from,options);
 if(!a?.faceOf||!b?.faceOf)return undefined;
 const there=Array.from(b.positions);
 if(place)for(let i=0;i<there.length;i+=3){const p=place([there[i],there[i+1],there[i+2]]);for(let j=0;j<3;j++)there[i+j]=p[j];}
 const of=facesOfTriangles(a,{positions:there,indices:b.indices,face:b.faceOf}),names=k.topology(made).faces.map(face=>face.name),areas=new Map<string,Map<string,number>>(),p=a.positions;
 of.forEach((face,n)=>{
  const name=names[a.faceOf![n]],colour=face<0?undefined:colours[face];if(!name)return;
  const [i,j,l]=[0,1,2].map(c=>3*a.indices[3*n+c]),u=[0,1,2].map(c=>p[j+c]-p[i+c]),v=[0,1,2].map(c=>p[l+c]-p[i+c]);
  const size=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]),sum=areas.get(name)??new Map<string,number>();
  areas.set(name,sum);sum.set(colour??'',(sum.get(colour??'')??0)+size);
 });
 return new Map([...areas].flatMap(([name,sum]):[string,string][]=>{const [colour]=[...sum].sort((x,y)=>y[1]-x[1])[0];return colour?[[name,colour]]:[];}));
}

/**
 * Adds the colours of faces to a STEP file the kernel wrote. `bodies` are the solids in the order they were given to it, each once,
 * with the number of separate pieces each has. `lost` lists those whose faces the file does not hold as expected.
 */
export function writeStepFaceColours(step:string,bodies:readonly {faces:Faces;pieces:number;colours?:FaceColours}[]):{step:string;lost:number[]}{
 const wanted=bodies.flatMap((body,i)=>body.colours?.some(Boolean)?[i]:[]);if(!wanted.length)return {step,lost:[]};
 const all=records(step),solids=[...all].flatMap(([id,record])=>isSolid(record)?[id]:[]),lost:number[]=[],styles=new Map<string,number>(),lines:string[]=[],items:number[]=[];
 let next=0;for(const id of all.keys())next=Math.max(next,id);
 const add=(record:string)=>{lines.push(`#${++next}=${record};`);return next;};
 const style=(colour:string)=>{
  let id=styles.get(colour);
  if(id===undefined){
   const rgb=add(`COLOUR_RGB('',${[1,3,5].map(i=>(parseInt(colour.slice(i,i+2),16)/255).toFixed(6)).join(',')})`),fill=add(`FILL_AREA_STYLE('',(#${add(`FILL_AREA_STYLE_COLOUR('',#${rgb})`)}))`);
   styles.set(colour,id=add(`PRESENTATION_STYLE_ASSIGNMENT((#${add(`SURFACE_STYLE_USAGE(.BOTH.,#${add(`SURFACE_SIDE_STYLE('',(#${add(`SURFACE_STYLE_FILL_AREA(#${fill})`)}))`)})`)}))`));
  }
  return id;
 };
 const list=/(MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION\s*\(\s*'[^']*'\s*,\s*\([^)]*)\)/.exec(step),matched=solids.length===bodies.reduce((sum,body)=>sum+body.pieces,0);
 let at=0;
 bodies.forEach((body,i)=>{
  const own=solids.slice(at,at+=body.pieces);if(!wanted.includes(i))return;
  const parts=own.map(id=>facesOfSolid(all,id)),listed={ids:parts.flatMap(part=>part.ids),kinds:parts.flatMap(part=>part.kinds)};
  if(!list||!matched||!sameFaces(body.faces,listed)){lost.push(i);return;}
  listed.ids.forEach((face,n)=>{const colour=body.colours![n];if(colour)items.push(add(`STYLED_ITEM('color',(#${style(colour)}),#${face})`));});
 });
 if(!items.length)return {step,lost};
 const withItems=step.replace(list![0],()=>`${list![1]},${items.map(id=>`#${id}`).join(',')})`),end=withItems.lastIndexOf('ENDSEC;');
 return {step:`${withItems.slice(0,end)}${lines.join('\n')}\n${withItems.slice(end)}`,lost};
}
