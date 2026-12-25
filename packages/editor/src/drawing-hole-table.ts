// SPDX-License-Identifier: BSD-3-Clause
// The hole table on a drawing sheet (document version 108, P49): a page per run of rows with where each hole opens, its size and
// depth, and the same labels beside the holes in the views that look along them.
import {formatNumber,holeSize,t} from '@brickwright/cad-core';
import type {DrawingHoleTable,DrawingInputs,Vec3} from '@brickwright/cad-core';
import {addDrawingFrame} from './drawing-page.js';
import type {DrawingLayout} from './drawing-page.js';

const lineHeight=5,shown=(value:number)=>formatNumber(Number(value.toFixed(3)));
/** Left edges of the columns in millimetres on the A4 landscape page. */
const columns=[17,34,60,86,112,140] as const;
/** The axis letter, or the direction itself for a hole that leans. */
function along(into:Vec3):string{const i=into.findIndex(v=>Math.abs(v)>1-1e-6);return i<0?into.map(v=>shown(Number(v.toFixed(2)))).join('; '):'XYZ'[i];}

export function layoutHoleTables(sheet:DrawingInputs,tables:readonly DrawingHoleTable[]):DrawingLayout[]{
 const pages:DrawingLayout[]=[];let page:DrawingLayout,y=0;
 const newPage=()=>{page={width:297,height:210,paths:[],texts:[],circles:[],anchors:[],annotationIssues:[],factor:1};pages.push(page);y=172;};
 const text=(x:number,value:string,size=3)=>page.texts.push({x,y,text:value,size});
 const room=(lines:number)=>{if(!pages.length||y-lines*lineHeight<32)newPage();};
 const head=()=>{[t('Hole'),'X','Y','Z',t('Along'),t('Size')].forEach((name,i)=>text(columns[i],name));page.paths.push({points:[[14,y-1.5],[283,y-1.5]],stroke:'border'});y-=lineHeight;};
 if(!tables.length){newPage();text(17,t('There are no round holes in this model.'),3.4);}
 for(const table of tables){
  room(4);text(17,table.name,3.4);y-=lineHeight*1.4;
  if(table.error){text(17,table.error);y-=lineHeight*1.5;continue;}
  head();
  for(const hole of table.holes){
   const before=pages.length;room(1);if(pages.length>before)head();
   [hole.label,...hole.at.map(shown),along(hole.into),holeSize(hole)].forEach((value,i)=>text(columns[i],value));y-=lineHeight;
  }
  y-=lineHeight;
 }
 for(const [i,item] of pages.entries()){const label=t`Hole table ${i+1} of ${pages.length}`;item.sheetLabel=label;addDrawingFrame(item,sheet.title,t('Hole table'),{titleBlock:sheet.titleBlock,zones:sheet.zones,continuation:label});}
 return pages;
}
