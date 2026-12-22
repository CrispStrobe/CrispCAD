import {describe,expect,it} from 'vitest';
import {createDocument,isClosedMesh,isPrismaticMesh,meshFaces,meshSolidRefusal} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {createSmlibKernel} from '@crispcad/exact-kernel';
import {lowerDocumentBody} from '@brickwright/cad-exact';
import {convertValue,plainValue,valueExpression} from '../packages/editor/src/design-inputs.js';
import {nearestSide} from '../packages/editor/src/bar-dock.js';
import {dragStep} from '../packages/editor/src/number-drag.js';
import {createPresetDocument} from '../packages/editor/src/shapes.js';

const body=(preset:string)=>{const document=createPresetDocument(preset,'',{}),id=document.roots[0],node=document.nodes[id];if(node.kind!=='mesh')throw Error(node.kind);return {document,id,node};};
describe('a closed mesh as flat faces',()=>{
 it('finds the faces and edges a person sees',()=>{
  const {node}=body('dovetail'),{points,faces}=meshFaces(node.positions,node.indices);
  expect(points).toHaveLength(8);expect(faces).toHaveLength(6);expect(faces.every(face=>face.outer.length===4&&!face.holes.length)).toBe(true);
 });
 it('gives a face with a bore one hole',()=>{
  const {node}=body('washer'),flat=meshFaces(node.positions,node.indices).faces.filter(face=>face.holes.length);
  expect(flat).toHaveLength(2);expect(flat.every(face=>face.holes.length===1&&face.holes[0].length>=16)).toBe(true);
 });
 it('drops the corners that only the triangles had, and forgives 32-bit coordinates',()=>{
  const {node}=body('star'),plain=meshFaces(node.positions,node.indices),noisy=meshFaces(new Float32Array(node.positions),node.indices);
  expect(noisy.faces.length).toBe(plain.faces.length);expect(noisy.points.length).toBe(plain.points.length);
 });
 it('rounds an edge of the Dovetail in the exact kernel',async()=>{
  const {document,id}=body('dovetail'),k=await createSmlibKernel({}),solid=lowerDocumentBody(k,document,id,{named:true}),edges=k.topology(solid).edges;
  expect(edges).toHaveLength(12);
  const round=k.fillet(solid,.3,{edgeIndices:[0]});expect(k.volume(round)).toBeLessThan(k.volume(solid));expect(k.topology(round).faces).toHaveLength(7);
 },120_000);
 it('says why where it cannot',()=>{
  const {document,id,node}=body('dovetail'),open={...document,nodes:{[id]:{...node,indices:node.indices.slice(3)}}} as CadDocument;
  expect(meshSolidRefusal(document,id)).toBeUndefined();expect(isClosedMesh(node.positions,node.indices)).toBe(true);
  // A new array: what is known of a mesh is kept by its positions.
  const cut={...open,nodes:{[id]:{...node,positions:[...node.positions],indices:node.indices.slice(3)}}} as CadDocument;
  expect(meshSolidRefusal(cut,id)).toMatch(/not closed/);
  const spring=createPresetDocument('spring','',{});expect(meshSolidRefusal(spring,spring.roots[0])).toMatch(/too many/);
  expect(meshSolidRefusal(createDocument(),'none')).toBeUndefined();
 });
 it('offers Convert to solid only for straight extrusions',()=>{
  const star=body('polygon').node,pyramid=body('pyramid').node;
  expect(isPrismaticMesh(star.positions,star.indices)).toBe(true);expect(isPrismaticMesh(pyramid.positions,pyramid.indices)).toBe(false);
 });
});
describe('design inputs',()=>{
 it('tells a plain value from a formula and keeps the unit it is written in',()=>{
  expect(plainValue('60','mm')).toEqual({value:60,unit:'mm'});expect(plainValue('6 cm','mm')).toEqual({value:6,unit:'cm'});
  expect(plainValue('width / 2','mm')).toBeUndefined();expect(plainValue('6 deg','mm')).toBeUndefined();expect(plainValue('4','scalar')).toEqual({value:4,unit:'scalar'});
  expect(valueExpression(convertValue(60,'mm','cm','mm'),'cm','mm')).toBe('6 cm');expect(valueExpression(convertValue(1,'in','mm','mm'),'mm','mm')).toBe('25.4');
 });
 it('drags in steps that suit the value, and docks a bar at the nearest side',()=>{
  expect([0,5,30,60,500].map(dragStep)).toEqual([.1,.05,.2,.5,5]);
  const box={left:0,top:0,width:1000,height:500};expect([nearestSide(box,20,250),nearestSide(box,500,10),nearestSide(box,980,200),nearestSide(box,500,490)]).toEqual(['left','top','right','bottom']);
 });
});
