// SPDX-License-Identifier: BSD-3-Clause
// The colours of single faces for exports that can hold them (3MF: a material per triangle). Which triangle belongs to which
// face the exact kernel says (core: face-looks.ts).
import {bodyAlone,faceLooks,facesOfTriangles} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost} from '@brickwright/cad-core';
import type {BodyMesh} from './kernel.js';

/** `plain`: names of bodies whose faces could not be read; they keep the colour of the body. */
export async function withFaceColours(doc:CadDocument,bodies:readonly BodyMesh[],host:ExactCommandHost|undefined,signal?:AbortSignal):Promise<{bodies:BodyMesh[];plain:string[]}>{
 const out:BodyMesh[]=[],plain:string[]=[];
 for(const body of bodies){
  const looks=doc.nodes[body.id]&&!body.reference&&!body.hole&&body.indices.length?faceLooks(doc,body.id):undefined;
  if(!looks||![...looks.values()].some(look=>look.color)){out.push(body);continue;}
  try{
   const listed=await host?.run({operation:'faces',document:bodyAlone(doc,body.id),bodies:[body.id],faceMesh:true},signal),one=listed?.operation==='faces'?listed.bodies[0]:undefined;
   if(!one?.mesh)throw new Error('no faces');
   const of=facesOfTriangles(body,one.mesh);out.push({...body,faceColors:Array.from(of,face=>face<0?undefined:looks.get(one.faces[face].name)?.color)});
  }catch(error){if(signal?.aborted)throw error;plain.push(body.name);out.push(body);}
 }
 return {bodies:out,plain};
}
