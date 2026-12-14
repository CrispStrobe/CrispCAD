// SPDX-License-Identifier: BSD-3-Clause
// Edges and faces in words, for lists and the side panel.
import {describeFaceName,t} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {outermostFace} from './body-parts.js';
import type {BodyParts} from './body-parts.js';

const curves:Record<string,()=>string>={line:()=>t('straight'),circle:()=>t('round')};
export const edgeLabel=(edge:BodyParts['edges'][number])=>t`Edge ${edge.number}: ${curves[edge.curve]?.()??t('curved')}, ${Number(edge.length.toPrecision(4))} mm`;
const sides:readonly [string,readonly number[]][]=[['Top',[0,0,1]],['Bottom',[0,0,-1]],['Front',[0,-1,0]],['Back',[0,1,0]],['Right',[1,0,0]],['Left',[-1,0,0]]];
export function faceLabel(doc:CadDocument,parts:BodyParts,index:number):string{
 const face=parts.faces[index],side=face.surface==='plane'&&outermostFace(parts,index)?sides.find(([,n])=>n.every((v,i)=>Math.abs(v-face.normal[i])<1e-6)):undefined;
 return side?t(side[0]):describeFaceName(doc,face.name);
}
