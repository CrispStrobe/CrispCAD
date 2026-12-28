// SPDX-License-Identifier: BSD-3-Clause
// Lines of saved sketches in the view: curves through space, open paths and drawings that nothing is made of yet show by
// themselves; each can be shown or hidden. That is a matter of this view and not of the model.
import {drawnPolyline,nodeSketchIds,pathPoints,sketchCurve,sketchPlaneFrame} from '@brickwright/cad-core';
import type {CadDocument,PlanarSketch,Vec3} from '@brickwright/cad-core';

const key=(doc:CadDocument)=>`crispcad.curves.${doc.id}`,memory=new Map<string,Record<string,boolean>>();
function choices(doc:CadDocument):Record<string,boolean>{
 const known=memory.get(doc.id);if(known)return known;let read:Record<string,boolean>={};
 try{const v=JSON.parse(globalThis.localStorage?.getItem(key(doc))??'null') as unknown;if(v&&typeof v==='object'&&!Array.isArray(v))read=Object.fromEntries(Object.entries(v).filter((e):e is [string,boolean]=>typeof e[1]==='boolean'));}catch{/* As if nothing was chosen. */}
 memory.set(doc.id,read);return read;
}
/** Whether something of the model is made of it. */
const used=(doc:CadDocument,id:string)=>Object.values(doc.nodes).some(n=>nodeSketchIds(n).includes(id))||Object.values(doc.sketches??{}).some(s=>s.profile.kind==='space'&&s.profile.on?.sketch===id);
export const curveShown=(doc:CadDocument,id:string):boolean=>choices(doc)[id]??!used(doc,id);
export function showCurve(doc:CadDocument,id:string,shown:boolean):void{
 // Only what differs from what would be shown anyway is kept, and nothing of sketches that are gone.
 const next=Object.fromEntries(Object.entries({...choices(doc),[id]:shown}).filter(([k])=>doc.sketches?.[k]&&(k!==id||shown===used(doc,id))));memory.set(doc.id,next);
 try{if(Object.keys(next).length)globalThis.localStorage?.setItem(key(doc),JSON.stringify(next));else globalThis.localStorage?.removeItem(key(doc));}catch{/* For this visit only. */}
}
/** The kinds of sketch that show as lines. */
export const showsAsLine=(sketch:PlanarSketch):boolean=>['space','path','drawing'].includes(sketch.profile.kind)&&(!(typeof sketch.plane==='object'&&'face' in sketch.plane)||!!sketch.plane.frame);
/** The lines of a sketch in the model. A sketch that cannot be read has none. */
export function sketchLines(doc:CadDocument,sketch:PlanarSketch):Vec3[][]{
 try{
  const {profile}=sketch;if(profile.kind!=='drawing')return [pathPoints(sketchCurve(doc,sketch).path) as Vec3[]];
  const {origin,u,v}=sketchPlaneFrame(doc,sketch.plane);return profile.curves.filter(c=>!c.construction).map(c=>drawnPolyline(profile,c).map(([x,y])=>origin.map((o,i)=>o+x*u[i]+y*v[i]) as Vec3));
 }catch{return [];}
}
/** Everything that is to be seen now; `without`: the sketch that is being drawn. */
export const shownLines=(doc:CadDocument,without?:string):Vec3[][]=>Object.values(doc.sketches??{}).flatMap(s=>s.id===without||!showsAsLine(s)||!curveShown(doc,s.id)?[]:sketchLines(doc,s));
