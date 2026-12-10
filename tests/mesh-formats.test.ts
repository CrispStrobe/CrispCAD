// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {strToU8,unzipSync,zipSync} from 'fflate';
import {export3MF,exportOBJ,exportOBJArchive,import3MF,importMeshFile,importOBJ,importPLY,parseMTL} from '@brickwright/cad-geometry';
import {setLocale,t} from '@brickwright/cad-core';

const cubeObj=`# unit cube in two groups
mtllib cube.mtl
v 0 0 0
v 1 0 0
v 1 1 0
v 0 1 0
v 0 0 1
v 1 0 1
v 1 1 1
v 0 1 1
o Lower
usemtl red
f 1 4 3 2
f 1 2 6 5
f 2/1 3/2 7/3 6/4
o Upper
usemtl blue
f -5//1 -1//1 -2//1 -6//1
f 4 8 7 3
f 1 5 8 4
`;
const mtl='newmtl red\nKd 1 0 0\nnewmtl blue\nKd 0 0 1\n';
const volume=(p:number[])=>{let v=0;for(let i=0;i<p.length;i+=9){const [ax,ay,az,bx,by,bz,cx,cy,cz]=p.slice(i,i+9);v+=(ax*(by*cz-bz*cy)-ay*(bx*cz-bz*cx)+az*(bx*cy-by*cx))/6;}return v;};

describe('OBJ',()=>{
 it('reads objects, polygons, index forms and MTL colours',()=>{
  const bodies=importOBJ(strToU8(cubeObj),mtl);
  expect(bodies.map(b=>[b.name,b.color,b.positions.length/9])).toEqual([['Lower','#ff0000',6],['Upper','#0000ff',6]]);
  expect(bodies[0].indices).toEqual(Array.from({length:18},(_,i)=>i));
  expect(parseMTL(mtl).get('blue')).toBe('#0000ff');
 });
 it('averages vertex colours and rejects missing vertices',()=>{
  const [body]=importOBJ(strToU8('v 0 0 0 1 0 0\nv 1 0 0 1 0 0\nv 0 1 0 1 0 0\nv 0 0 1 1 0 0\nf 1 3 2\nf 1 2 4\nf 2 3 4\nf 1 4 3\n'));
  expect(body.color).toBe('#ff0000');expect(volume(body.positions)).toBeCloseTo(1/6,9);
  expect(()=>importOBJ(strToU8('v 0 0 0\nf 1 2 3\n'))).toThrow(/missing vertex/);
  expect(()=>importOBJ(strToU8('v 0 0 0\n'))).toThrow(/no triangles/);
 });
 it('writes one object and material per body and colour, and reads back',()=>{
  const tri={positions:[0,0,0,1,0,0,0,1,0,0,0,1],indices:[0,2,1,0,1,3,1,2,3,0,3,2]};
  const bodies=[{...tri,id:'a',name:'Red one',color:'#FF0000'},{...tri,id:'b',name:'Green',color:'#00ff00',positions:tri.positions.map((v,i)=>i%3===0?v+5:v)}] as never;
  const {obj,mtl:text}=exportOBJ(bodies,'m.mtl');
  expect(obj).toContain('mtllib m.mtl');expect(obj).toContain('o Red one');expect(obj).toContain('f 5 7 6');
  expect(text).toContain('newmtl color_ff0000');expect(text).toContain('Kd 0 1 0');
  const back=importOBJ(strToU8(obj),text);
  expect(back.map(b=>[b.name,b.color])).toEqual([['Red one','#ff0000'],['Green','#00ff00']]);
  const zip=unzipSync(exportOBJArchive(bodies,'design'));expect(Object.keys(zip).sort()).toEqual(['design.mtl','design.obj']);
 });
});

describe('PLY',()=>{
 const header=(format:string,extra='')=>`ply\nformat ${format} 1.0\ncomment test\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face 4\nproperty list uchar int vertex_indices\n${extra}end_header\n`;
 it('reads ASCII with vertex colours',()=>{
  const text=header('ascii')+'0 0 0 0 0 255\n1 0 0 0 0 255\n0 1 0 0 0 255\n0 0 1 0 0 255\n3 0 2 1\n3 0 1 3\n3 1 2 3\n3 0 3 2\n';
  const [body]=importPLY(strToU8(text));
  expect(body.color).toBe('#0000ff');expect(body.positions.length).toBe(36);expect(volume(body.positions)).toBeCloseTo(1/6,6);
 });
 it('reads binary little-endian and skips texcoord lists (per-face texture coordinates)',()=>{
  const head=strToU8(header('binary_little_endian','property list uchar float texcoord\n'));
  const parts:number[][]=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]],faces=[[0,2,1],[0,1,3],[1,2,3],[0,3,2]];
  const size=4*(12+3)+4*(1+12+1+24),buffer=new ArrayBuffer(size),view=new DataView(buffer);let o=0;
  for(const p of parts){for(const v of p){view.setFloat32(o,v,true);o+=4;}for(let k=0;k<3;k++)view.setUint8(o++,200);}
  for(const f of faces){view.setUint8(o++,3);for(const v of f){view.setInt32(o,v,true);o+=4;}view.setUint8(o++,6);for(let k=0;k<6;k++){view.setFloat32(o,.5,true);o+=4;}}
  const bytes=new Uint8Array(head.length+size);bytes.set(head);bytes.set(new Uint8Array(buffer),head.length);
  const [body]=importMeshFile('part.ply',bytes)!;
  expect(body.color).toBe('#c8c8c8');expect(volume(body.positions)).toBeCloseTo(1/6,6);
 });
 it('names malformed files',()=>{
  expect(()=>importPLY(strToU8('ply\nformat ascii 1.0\nend_header\n'))).toThrow(/PLY/);
  expect(()=>importPLY(strToU8(header('ascii')+'0 0 0 0 0 255\n'))).toThrow(/ends early/);
 });
});

describe('3MF',()=>{
 it('reads what export3MF writes, with names and colours',()=>{
  const tri={positions:[0,0,0,10,0,0,0,10,0,0,0,10],indices:[0,2,1,0,1,3,1,2,3,0,3,2]};
  const bytes=export3MF([{...tri,id:'a',name:'Alpha',color:'#ff8800'},{...tri,id:'b',name:'Beta',color:'#0088ff'}] as never);
  const bodies=import3MF(bytes);
  expect(bodies.map(b=>[b.name,b.color])).toEqual([['Alpha','#ff8800'],['Beta','#0088ff']]);
  expect(volume(bodies[0].positions)).toBeCloseTo(1000/6,6);
 });
 it('places components by their transforms in the model unit and reads colour groups',()=>{
  const model=`<?xml version="1.0"?><model unit="centimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02">
<resources><m:colorgroup id="9"><m:color color="#11223344"/></m:colorgroup>
<object id="1" type="model" pid="9" pindex="0"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/><vertex x="0" y="0" z="1"/></vertices>
<triangles><triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3"/><triangle v1="1" v2="2" v3="3"/><triangle v1="0" v2="3" v3="2"/></triangles></mesh></object>
<object id="2" name="Pair &amp; more"><components><component objectid="1"/><component objectid="1" transform="1 0 0 0 1 0 0 0 1 5 0 0"/></components></object></resources>
<build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 0 0 2"/></build></model>`;
  const bytes=zipSync({'_rels/.rels':strToU8('<Relationships><Relationship Target="/3D/3dmodel.model" Id="r" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),'3D/3dmodel.model':strToU8(model)});
  const [body]=import3MF(bytes);
  expect(body.name).toBe('Pair & more');expect(body.color).toBe('#112233');
  expect(body.positions.length).toBe(72);expect(volume(body.positions)).toBeCloseTo(2*1000/6,6);
  const xs=body.positions.filter((_,i)=>i%3===0),zs=body.positions.filter((_,i)=>i%3===2);
  expect(Math.max(...xs)).toBeCloseTo(60,9);expect(Math.min(...zs)).toBeCloseTo(20,9);
 });
 it('rejects files that are not 3MF packages, in German too',()=>{
  expect(()=>import3MF(strToU8('nope'))).toThrow(/ZIP/);
  setLocale('de');try{expect(t('The 3MF file has no 3D model part.')).not.toBe('The 3MF file has no 3D model part.');}finally{setLocale('en');}
 });
});
