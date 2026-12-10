// SPDX-License-Identifier: BSD-3-Clause
import {expect,it} from 'vitest';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {strFromU8,unzipSync} from 'fflate';
import {export3MF} from '@brickwright/cad-geometry';

const triangle=(id:string,color:string)=>({id,name:id,color,positions:new Float32Array([0,0,0,1,0,0,0,1,0,0,0,1]),indices:new Uint32Array([0,2,1,0,1,3,0,3,2,1,2,3]),volume:1/6,bounds:{min:[0,0,0],max:[1,1,1]}});

it('writes each body’s colour as a 3MF base material',()=>{
 const xml=strFromU8(unzipSync(export3MF([triangle('a','#ff0000'),triangle('b','#00ff00'),triangle('c','#FF0000')]))['3D/3dmodel.model']);
 expect(xml).toContain('<basematerials id="1"><base name="#FF0000" displaycolor="#FF0000"/><base name="#00FF00" displaycolor="#00FF00"/></basematerials>');
 expect([...xml.matchAll(/<object id="(\d+)"[^>]*pid="1" pindex="(\d)"/g)].map(m=>[m[1],m[2]])).toEqual([['2','0'],['3','1'],['4','0']]);
 expect(xml.match(/<item objectid="\d+"\/>/g)).toEqual(['<item objectid="2"/>','<item objectid="3"/>','<item objectid="4"/>']);
});

it('exports STL per body, coloured 3MF and the BOM over MCP and the CLI',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'cad-export-')),path=join(folder,'p.bcad');
 const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args],{maxBuffer:64*1024*1024});
 try{
  const made=JSON.parse((await cli('run',path,'box 10,10,10','sphere 4 30,0,4','color "Sphere" #ff8800')).stdout);
  const [box,sphere]=made.objects.map((o:any)=>o.id);
  const three=JSON.parse((await cli('3mf',path,join(folder,'p.3mf'),'--objects',sphere)).stdout);
  expect(three.bodies).toEqual([{id:sphere,name:'Sphere',color:'#ff8800'}]);
  const xml=strFromU8(unzipSync(new Uint8Array(await readFile(join(folder,'p.3mf'))))['3D/3dmodel.model']);
  expect(xml).toContain('displaycolor="#FF8800"');expect(xml.match(/<object /g)).toHaveLength(1);
  const all=JSON.parse((await cli('stl',path,join(folder,'all.stl'))).stdout),one=JSON.parse((await cli('stl',path,join(folder,'box.stl'),'--objects',box)).stdout);
  expect((one.files[0].bytes-84)/50).toBe(12);expect(all.files[0].bytes).toBeGreaterThan(one.files[0].bytes);
  await expect(cli('3mf',path,join(folder,'x.3mf'),'--objects','nope')).rejects.toMatchObject({stderr:expect.stringMatching(/Unknown object id/)});
  const bom=JSON.parse((await cli('bom',path,'--csv',join(folder,'bom.csv'))).stdout);
  expect(bom.rows.map((r:any)=>r.name)).toEqual(['Box','Sphere']);expect(bom.rows[0].volumeMm3).toBeCloseTo(1000,6);
  expect((await readFile(join(folder,'bom.csv'),'utf8')).split('\r\n')[0]).toMatch(/^item,quantity,name/);
 }finally{await rm(folder,{recursive:true,force:true});}
},300000);
