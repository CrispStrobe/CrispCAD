// SPDX-License-Identifier: BSD-3-Clause
// The bend table on a drawing sheet (document version 70, P12c): a page per run of rows, one table per sheet-metal body with
// each bend's angle, direction, inside radius, K-factor, allowance and length, and its step where the bend order was checked.
import {bendOrderLines,t} from '@brickwright/cad-core';
import type {DrawingBendTable,DrawingInputs} from '@brickwright/cad-core';
import {addDrawingFrame} from './drawing-page.js';
import type {DrawingLayout} from './drawing-page.js';

const lineHeight=5,shown=(value:number,digits=2)=>String(Number(value.toFixed(digits)));
/** Columns: their left edge in millimetres on the A4 landscape page. */
const columns=[17,30,80,100,120,142,160,186,212] as const;

export function layoutBendTables(sheet:DrawingInputs,tables:readonly DrawingBendTable[]):DrawingLayout[]{
 const pages:DrawingLayout[]=[];let page:DrawingLayout,y=0;
 const newPage=()=>{page={width:297,height:210,paths:[],texts:[],circles:[],anchors:[],annotationIssues:[],factor:1};pages.push(page);y=172;};
 const text=(x:number,value:string,size=3)=>page.texts.push({x,y,text:value,size});
 const room=(lines:number)=>{if(!pages.length||y-lines*lineHeight<32)newPage();};
 if(!tables.length){newPage();text(17,t('There is no sheet metal in this model.'),3.4);}
 for(const table of tables){
  room(4);
  text(17,table.flat?t`${table.name}: ${shown(table.flat.size[0],3)} × ${shown(table.flat.size[1],3)} mm flat, ${shown(table.flat.thickness)} mm thick`:table.name,3.4);y-=lineHeight*1.4;
  if(!table.flat){text(17,table.error??t('It cannot be laid flat.'));y-=lineHeight*1.5;continue;}
  const steps=table.flat.order?.steps;
  const head=[t('Step'),t('Bend'),t('Angle'),t('Direction'),t('Radius'),t('K'),t('Allowance'),t('Length')];
  head.forEach((name,i)=>{if(i||steps)text(columns[i],name,3);});
  page!.paths.push({points:[[14,y-1.5],[283,y-1.5]],stroke:'border'});y-=lineHeight;
  table.flat.bends.forEach((bend,i)=>{
   room(1);
   const step=steps?.indexOf(i)??-1;
   if(steps)text(columns[0],step>=0?String(step+1):'');
   text(columns[1],`${i+1} ${bend.name??t('bend')}`);text(columns[2],`${shown(bend.angle)}°`);text(columns[3],bend.direction==='up'?t('up'):t('down'));
   text(columns[4],shown(bend.radius));text(columns[5],shown(bend.kFactor,3)+(bend.kSource==='assumed'?' *':''));text(columns[6],shown(bend.allowance,3));text(columns[7],shown(bend.length));
   y-=lineHeight;
  });
  // Called an order only when it was checked; otherwise what blocks what.
  for(const line of bendOrderLines(table.flat)){room(1);text(17,line.trim(),2.6);y-=lineHeight;}
  if(table.flat.bends.some(bend=>bend.kSource==='assumed')){room(1);text(17,t('* K-factor assumed: STEP does not carry it.'),2.6);y-=lineHeight;}
  y-=lineHeight;
 }
 for(const [i,item] of pages.entries()){const label=t`Bend table ${i+1} of ${pages.length}`;item.sheetLabel=label;addDrawingFrame(item,sheet.title,t('Bend table'),{titleBlock:sheet.titleBlock,zones:sheet.zones,continuation:label});}
 return pages;
}
