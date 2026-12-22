// SPDX-License-Identifier: BSD-3-Clause
// What a change to the model takes away. An agent that rewrites a script or the whole model can drop a part without
// noticing: the script still builds, only shorter. So a change is compared with the model before it, body by body:
// - a body that is gone (and not kept as an input of another one) is lost;
// - a script body whose parts (boxes, cylinders, extrusions, ...) became fewer, and whose volume or number of separate
//   pieces fell with them, has lost a part. Fewer calls alone are no loss (four cylinders written as a repeat), nor is less
//   volume alone (a hole drilled, a size changed);
// - any other body that fell apart into fewer pieces with less volume has lost one.
// Separate pieces are normal in a model (a kit of parts), so more of them are reported, never refused.
import {compileCode,modelInputs,t} from '@brickwright/cad-core';
import type {CadDocument,CodeProfile,CodeShape} from '@brickwright/cad-core';
import type {BodyMesh} from '../kernel.js';

export interface ModelSide {document:CadDocument;bodies:readonly Pick<BodyMesh,'id'|'volume'|'positions'|'indices'>[]}
export interface BodyLoss {id:string;name:string;kind:'body'|'part';
 /** For a lost part: the kinds of parts that became fewer, as "cylinder 3 → 2". */
 parts?:string[];volumeBefore:number;volumeAfter?:number;piecesBefore:number;piecesAfter?:number}
export interface PieceWarning {id:string;name:string;piecesBefore?:number;piecesAfter:number}
export interface ModelChange {losses:BodyLoss[];pieces:PieceWarning[]}

/** A part counts as lost only with at least this share of the volume gone (or a piece fewer). */
export const LOST_VOLUME_SHARE=.005;

/** Connected pieces of a closed mesh: triangles that share a corner belong together. */
export function meshPieces({positions,indices}:Pick<BodyMesh,'positions'|'indices'>):number{
 const at=new Map<string,number>(),vertex=new Int32Array(positions.length/3);
 for(let i=0;i<vertex.length;i++){const key=`${positions[3*i]},${positions[3*i+1]},${positions[3*i+2]}`;let k=at.get(key);if(k===undefined){k=at.size;at.set(key,k);}vertex[i]=k;}
 const parent=Int32Array.from({length:at.size},(_,i)=>i),root=(i:number):number=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
 for(let k=0;k<indices.length;k+=3){const a=root(vertex[indices[k]]);for(const j of [1,2]){const b=root(vertex[indices[k+j]]);if(a!==b)parent[b]=a;}}
 const used=new Set<number>();for(let k=0;k<indices.length;k++)used.add(root(vertex[indices[k]]));return used.size;
}

const PROFILE_PARTS:Partial<Record<CodeProfile['kind'],string>>={polygon:'polygon2d',circle:'circle2d',rectangle:'rectangle2d',text:'text2d'};
function profileParts(p:CodeProfile,count:Map<string,number>,times:number):void{
 const kind=PROFILE_PARTS[p.kind];if(kind)count.set(kind,(count.get(kind)??0)+times);
 if('profiles' in p)for(const q of p.profiles)profileParts(q,count,times);else if('profile' in p)profileParts(p.profile,count,times);
}
/** The parts a script builds its body from, by kind; a repeat counts its part as often as it repeats it. */
export function scriptParts(shape:CodeShape,count=new Map<string,number>(),times=1):Map<string,number>{
 const leaf=(kind:string)=>count.set(kind,(count.get(kind)??0)+times);
 switch(shape.kind){
  case 'box':case 'cylinder':case 'frustum':case 'sphere':case 'polyhedron':case 'extrude':case 'thread':leaf(shape.kind);break;
  case 'profile-extrude':case 'revolve':case 'sweep':case 'coil':profileParts(shape.profile,count,times);break;
  case 'repeat':scriptParts(shape.shape,count,times*shape.count);break;
  default:
   if('shapes' in shape)for(const s of shape.shapes)scriptParts(s,count,times);
   else if('shape' in shape)scriptParts(shape.shape,count,times);
 }
 return count;
}
const partsOf=(document:CadDocument,id:string)=>{const node=document.nodes[id];if(node?.kind!=='code')return undefined;try{return scriptParts(compileCode(node.program).shape);}catch{return undefined;}};

/** The losses and new loose pieces from `before` to `after`. */
export function compareModelChange(before:ModelSide,after:ModelSide):ModelChange{
 const meshes=(side:ModelSide)=>new Map(side.bodies.map(body=>[body.id,{volume:body.volume,pieces:meshPieces(body)}]));
 const was=meshes(before),now=meshes(after),losses:BodyLoss[]=[],pieces:PieceWarning[]=[];
 // Everything the bodies after the change are made of: a body that became an input of another is not lost.
 const kept=new Set<string>(),visit=(id:string)=>{if(kept.has(id)||!after.document.nodes[id])return;kept.add(id);modelInputs(after.document.nodes[id]).forEach(visit);};
 after.document.roots.forEach(visit);
 for(const id of before.document.roots){
  const node=before.document.nodes[id],old=was.get(id);if(!node)continue;
  const volumeBefore=old?.volume??0,piecesBefore=old?.pieces??0;
  if(!after.document.roots.includes(id)){if(!kept.has(id))losses.push({id,name:node.name,kind:'body',volumeBefore,piecesBefore});continue;}
  const next=now.get(id);if(!old||!next)continue;
  const smaller=next.volume<old.volume*(1-LOST_VOLUME_SHARE),fewerPieces=next.pieces<old.pieces;
  if(next.pieces>old.pieces)pieces.push({id,name:after.document.nodes[id].name,piecesBefore:old.pieces,piecesAfter:next.pieces});
  if(!smaller&&!fewerPieces)continue;
  const a=partsOf(before.document,id),b=partsOf(after.document,id);
  if(a&&b){
   const fewer=[...a].filter(([kind,n])=>(b.get(kind)??0)<n).map(([kind,n])=>`${kind} ${n} → ${b.get(kind)??0}`);
   if(fewer.length)losses.push({id,name:node.name,kind:'part',parts:fewer,volumeBefore,volumeAfter:next.volume,piecesBefore,piecesAfter:next.pieces});
  }else if(fewerPieces&&smaller)losses.push({id,name:node.name,kind:'part',volumeBefore,volumeAfter:next.volume,piecesBefore,piecesAfter:next.pieces});
 }
 for(const id of after.document.roots)if(!before.document.roots.includes(id)){const next=now.get(id);if(next&&next.pieces>1)pieces.push({id,name:after.document.nodes[id].name,piecesAfter:next.pieces});}
 return {losses,pieces};
}

/** One sentence per loss, for an answer that refuses the change. */
export function describeLoss(loss:BodyLoss):string{
 if(loss.kind==='body')return t`${loss.name} (${loss.id}) is gone.`;
 const volume=loss.volumeAfter===undefined?'':t` Volume ${loss.volumeBefore.toFixed(1)} → ${loss.volumeAfter.toFixed(1)} mm³.`;
 const pieces=loss.piecesAfter!==undefined&&loss.piecesAfter!==loss.piecesBefore?t` Separate pieces ${loss.piecesBefore} → ${loss.piecesAfter}.`:'';
 return (loss.parts?.length?t`${loss.name} (${loss.id}) has fewer parts: ${loss.parts.join(', ')}.`:t`${loss.name} (${loss.id}) has lost a piece.`)+volume+pieces;
}
export function describePieces(warning:PieceWarning):string{
 return warning.piecesBefore===undefined?t`${warning.name} (${warning.id}) consists of ${warning.piecesAfter} separate pieces.`
  :t`${warning.name} (${warning.id}) now consists of ${warning.piecesAfter} separate pieces (before: ${warning.piecesBefore}).`;
}
