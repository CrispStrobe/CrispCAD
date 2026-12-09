// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Modified for CrispCAD (BSD-3-Clause project) from kernelCAD
// src/kernel/import/dxfInsert.ts at 7c53fcde29f116e93ab542461d0da7845c328396
// (block references in 33bddb714): CrispCAD's group records and translated
// errors; the placement returns an affine map per copy and the INSERT's own
// object plane, so a block reference may sit on any plane the sketch plane
// accepts; stretched arcs are approximated by the caller (dxf-curves.ts).
//
// DXF block references. A BLOCK in the BLOCKS section holds entities in its
// own coordinates, measured from the block base point (group codes 10/20/30).
// An INSERT places one copy per MINSERT grid cell:
//
//   ocs = R(rotation) * S(41, 42) * (p - base) + insertion + R * grid
//
// where `grid` is the column/row offset (70/71 counts, 44/45 spacing) and ocs
// is the INSERT's object coordinate system (extrusion 210/220/230, elevation =
// insertion Z).
import {t} from '@brickwright/cad-core';
import type {Vec3} from '@brickwright/cad-core';
import type {DxfAffine} from './dxf-curves.js';
import type {DxfGroup} from './dxf-layer-tables.js';
import {dxfFields,dxfInvalid,groupDxfEntities} from './dxf-fields.js';
import type {DxfEntityRecord} from './dxf-fields.js';
import {dxfObjectPlane} from './dxf-sketch-plane.js';

export type DxfBlock={name:string;base:Vec3;flags:number;entities:DxfEntityRecord[]};

/** Nesting deeper than this is treated as a broken file, not a design. */
const maxBlockDepth=64;
/** Upper bound on MINSERT copies, so a corrupt count cannot exhaust memory. */
const maxInsertCopies=1024;

/** Group the BLOCKS section into named definitions. Names are case-insensitive. */
export function dxfBlockDefinitions(records:DxfGroup[][]){
 const definitions=new Map<string,DxfBlock>();
 let current:{block:DxfBlock;records:DxfGroup[][]}|undefined;
 for(const record of records){
  const kind=record[0].value;
  if(kind==='BLOCK'){
   const read=dxfFields(record.slice(1)),name=read.text(2)?.trim();
   if(!name)throw dxfInvalid();
   current={block:{name,base:read.vector([10,20,30],[0,0,0]),flags:read.one(70,0),entities:[]},records:[]};
   definitions.set(name.toUpperCase(),current.block);
  }else if(kind==='ENDBLK'){
   if(current)current.block.entities=groupDxfEntities(current.records);
   current=undefined;
  }else current?.records.push(record);
 }
 return definitions;
}

/** Find the definition an INSERT names; refuse missing, external and recursive blocks. */
export function resolveDxfBlock(fields:DxfGroup[],definitions:ReadonlyMap<string,DxfBlock>,stack:readonly string[]){
 const name=dxfFields(fields).text(2)?.trim()??'';
 const block=definitions.get(name.toUpperCase());
 if(!block)throw new Error(t('A DXF block reference names a block that is not defined in this file.'));
 if(block.flags&(4|8))throw new Error(t('DXF external references cannot be imported. Bind them in the source program first.'));
 if(stack.includes(block.name.toUpperCase())||stack.length>=maxBlockDepth)
  throw new Error(t('DXF blocks must not contain themselves or be nested more than 64 levels deep.'));
 return block;
}

/** cos/sin of a DXF angle in degrees; quarter turns are exact. */
function rotation(degrees:number):[number,number]{
 const quarter=degrees/90;
 if(Number.isInteger(quarter))return ([[1,0],[0,1],[-1,0],[0,-1]] as [number,number][])[((quarter%4)+4)%4];
 const radians=degrees*Math.PI/180;
 return [Math.cos(radians),Math.sin(radians)];
}

/** The INSERT's object plane and one block-to-OCS map (millimetres) per copy. */
export function dxfInsertCopies(fields:DxfGroup[],block:DxfBlock,scale:number){
 const read=dxfFields(fields);
 const sx=read.one(41,1),sy=read.one(42,1),cols=read.one(70,1),rows=read.one(71,1);
 if(!sx||!sy||!Number.isInteger(cols)||!Number.isInteger(rows)||cols<1||rows<1)throw dxfInvalid();
 if(cols*rows>maxInsertCopies)throw new Error(t('A DXF spline, ellipse or block needs more arcs than a sketch allows. Simplify it and import again.'));
 const [cos,sin]=rotation(read.one(50,0));
 const [ix,iy,iz]=read.vector([10,20,30],[0,0,0]).map(value=>value*scale);
 const colSpacing=read.one(44,0)*scale,rowSpacing=read.one(45,0)*scale;
 const plane=dxfObjectPlane(read.vector([210,220,230],[0,0,1]),iz);
 const m:[number,number,number,number]=[cos*sx,-sin*sy,sin*sx,cos*sy];
 const bx=block.base[0]*scale,by=block.base[1]*scale;
 const maps:DxfAffine[]=[];
 for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
  const gx=col*colSpacing,gy=row*rowSpacing;
  const ox=ix+cos*gx-sin*gy,oy=iy+sin*gx+cos*gy;
  maps.push({m,t:[ox-(m[0]*bx+m[1]*by),oy-(m[2]*bx+m[3]*by)]});
 }
 return {plane,maps,baseZ:block.base[2]*scale};
}
