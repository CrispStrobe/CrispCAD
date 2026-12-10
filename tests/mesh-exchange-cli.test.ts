// SPDX-License-Identifier: BSD-3-Clause
import {expect,it} from 'vitest';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

it('exports OBJ with MTL, imports OBJ, STL and 3MF, and writes DWG drawings from the CLI',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'cad-mesh-')),source=join(folder,'source.bcad'),target=join(folder,'target.bcad');
 const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args],{maxBuffer:64*1024*1024});
 const json=async(...args:string[])=>JSON.parse((await cli(...args)).stdout);
 try{
  await json('run',source,'box 10,10,10','sphere 4 30,0,4','color "Sphere" #ff8800');
  const exported=await json('obj',source,join(folder,'parts.obj'));
  expect(exported.files.map((f:any)=>f.name)).toEqual(['parts.obj','parts.mtl']);
  expect(await readFile(join(folder,'parts.obj'),'utf8')).toMatch(/^mtllib parts\.mtl$/m);
  expect(await readFile(join(folder,'parts.mtl'),'utf8')).toContain('newmtl color_ff8800');
  // The MTL beside the OBJ colours the bodies; they land side by side on the workplane.
  const imported=await json('import',target,join(folder,'parts.obj'));
  expect(imported.committed).toBe(true);
  expect(imported.bodies.map((b:any)=>b.name)).toEqual(['Box','Sphere']);expect(imported.bodies[1].color).toBe('#ff8800');
  await json('stl',source,join(folder,'all.stl'));
  const stl=await json('import',target,join(folder,'all.stl'),'--dry-run');
  expect(stl).toMatchObject({committed:false,reoriented:0});expect(stl.objectIds).toHaveLength(1);
  await json('3mf',source,join(folder,'parts.3mf'));
  const three=await json('import',target,join(folder,'parts.3mf'));
  // Names stay unique in the project, as for any insert.
  expect(three.bodies.map((b:any)=>b.name)).toEqual(['Box 2','Sphere 2']);expect(three.bodies[1].color).toBe('#ff8800');
  const model=await json('inspect',target);expect(model.bodies.length).toBe(4);
  for(const body of model.bodies)expect(body.boundsMm.min[2]).toBeCloseTo(0,4);
  await expect(cli('import',target,join(folder,'source.bcad'))).rejects.toBeTruthy();
  const drawing=await json('drawing',source,join(folder,'sheet.dwg'),'--mesh');
  expect(drawing.mime).toBe('image/vnd.dwg');
  expect(new TextDecoder().decode((await readFile(join(folder,'sheet.dwg'))).subarray(0,6))).toBe('AC1032');
 }finally{await rm(folder,{recursive:true,force:true});}
},400000);

it('refuses other files and stale revisions over MCP',async()=>{
 const {createCodeHost}=await import('../apps/mcp/host.mjs');
 const mcp=await createCodeHost();
 try{
  const {revision}=await mcp.call('cad_get_model');
  const obj=Buffer.from('v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 2 3 4\nf 1 4 3\n').toString('base64');
  await expect(mcp.call('cad_import_mesh',{name:'a.step',base64:obj,expectedRevision:revision})).rejects.toThrow(/STL, OBJ, PLY and 3MF/);
  await expect(mcp.call('cad_import_mesh',{name:'a.obj',base64:obj,expectedRevision:revision+1})).rejects.toThrow(/Stale/);
  const done=await mcp.call('cad_import_mesh',{name:'tetra.obj',base64:obj,expectedRevision:revision});
  expect(done.bodies).toEqual([{id:done.objectIds[0],name:'tetra',color:'#eea52b'}]);
  const exported=await mcp.call('cad_export_obj',{name:'t'});
  expect(exported.files.map((f:any)=>f.name)).toEqual(['t.obj','t.mtl']);
  expect(Buffer.from(exported.files[0].base64,'base64').toString()).toContain('o tetra');
 }finally{await mcp.dispose();}
},240000);
