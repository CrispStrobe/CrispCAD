// SPDX-License-Identifier: BSD-3-Clause
// Sheet metal over MCP and the CLI, and the manufacturing check on the result.
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {afterEach,expect,it} from 'vitest';
import {createCodeHost} from '../apps/mcp/host.mjs';

const cleanups:(()=>unknown)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});

it('makes, changes, checks and unfolds a sheet-metal part over MCP, and writes the DXF from the CLI',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 let {revision}=await host.call('cad_get_model');
 const act=async(args:object)=>{const done=await host.call('cad_sheet_metal',{...args,expectedRevision:revision});revision=(await host.call('cad_get_model')).revision;return done;};
 await act({action:'plate',size:[100,60,2],radius:3});
 const edges=(await host.call('cad_run_commands',{commands:'edges Sheet',expectedRevision:revision})).results[0].output as string;
 const number=(x:number)=>Number(new RegExp(`^ +(\\d+): line · 60 mm · \\[${x}, -?30, 2\\]`,'m').exec(edges)![1]);
 const flange=await act({action:'flange',length:25,position:'edge',edges:[number(50),number(-50)]});
 expect(flange.results[0].invocation).toMatch(/^sheetmetal flange 25 .* edges \S+\+\S+ \S+\+\S+$/);
 const id=/Flange \(([\w-]+)\)/.exec(flange.results[0].output)![1];
 await act({action:'cut',diameter:6,at:[0,15],on:`${id}:gfo0`});
 const flat=await host.call('cad_flat_pattern',{dxf:true});
 expect(Math.abs(flat.size[0]-152.1893794959284)).toBeLessThan(1e-6);expect(flat.bends).toHaveLength(2);expect(flat.bends[0]).toMatchObject({feature:id,kFactor:.44,kSource:'feature'});expect(flat.overlaps).toEqual([]);
 const dxf=Buffer.from(flat.file.base64,'base64').toString();expect(dxf).toContain('OUTLINE');expect(dxf.slice(dxf.indexOf('ENTITIES'))).not.toContain('BEND_UP');
 expect(Buffer.from((await host.call('cad_flat_pattern',{bendLines:true})).file.base64,'base64').toString()).toContain('BEND_UP');
 await act({action:'edit',feature:id,angle:60});
 expect((await host.call('cad_flat_pattern',{})).size[0]).toBeCloseTo(100+2*(25-5*Math.tan(Math.PI/6))+2*Math.PI/3*3.88,6);
 await expect(act({action:'edit',feature:id,radius:20})).rejects.toThrow('reaches into the bend');
 await expect(act({action:'bend',angle:90})).rejects.toThrow('its line');
 await expect(host.call('cad_flat_pattern',{kFactor:true})).rejects.toThrow('Invalid kFactor');
 // The manufacturing check on the bent part.
 const report=await host.call('cad_check_manufacturing',{process:'sheet-metal'}),checks=Object.fromEntries(report.bodies[0].checks.map((c:any)=>[c.id,c]));
 expect(checks['sheet.sheet']).toMatchObject({status:'pass',value:2});expect(checks['sheet.bend-radius']).toMatchObject({status:'pass',value:3});
 expect(checks['sheet.flange'].status).toBe('pass');expect(checks['sheet.relief'].status).toBe('pass');expect(checks['sheet.hole-bend'].status).toBe('pass');
 const directory=await mkdtemp(join(tmpdir(),'crispcad-sheet-'));cleanups.push(()=>rm(directory,{recursive:true,force:true}));
 const project=join(directory,'part.bcad');await writeFile(project,Buffer.from((await host.call('cad_export_project')).base64,'base64'));await host.dispose();
 const run=promisify(execFile),out=JSON.parse((await run(process.execPath,[resolve('apps/cli/crispcad.mjs'),'run',project,'sheetmetal list','sheetmetal flat --dxf --bend-lines','--dry-run','--out',directory,'--locale','de'])).stdout);
 expect(out.results[0].output).toContain('flange --length 25 --angle 60 --position edge');expect(out.results[1].output).toContain('Biegungen');
 expect(await readFile(out.results[1].file.path,'utf8')).toContain('BEND_UP');
},180000);

it('puts a hem on an edge over MCP and changes its kind (document version 67)',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 let {revision}=await host.call('cad_get_model');
 const act=async(args:object)=>{const done=await host.call('cad_sheet_metal',{...args,expectedRevision:revision});revision=(await host.call('cad_get_model')).revision;return done;};
 await act({action:'plate',size:[100,60,2],radius:2});
 const edges=(await host.call('cad_run_commands',{commands:'edges Sheet',expectedRevision:revision})).results[0].output as string;
 const top=Number(/^ +(\d+): line · 100 mm · \[-?50, 30, 2\]/m.exec(edges)![1]);
 await expect(act({action:'hem',kind:'single',length:10,edges:[top]})).rejects.toThrow('its gap');
 const hem=await act({action:'hem',kind:'single',length:10,gap:1,edges:[top]});
 const id=/Hem \(([\w-]+)\)/.exec(hem.results[0].output)![1];
 expect((await host.call('cad_flat_pattern',{})).size[1]).toBeCloseTo(69.335,3);
 await act({action:'edit',feature:id,kind:'teardrop',radius:2,angle:250,gap:.5});
 expect((await host.call('cad_flat_pattern',{})).size[1]).toBeCloseTo(70.891,3);
},180000);

it('puts a flange over part of an edge, with round reliefs, over MCP (document version 68)',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 let {revision}=await host.call('cad_get_model');
 const act=async(args:object)=>{const done=await host.call('cad_sheet_metal',{...args,expectedRevision:revision});revision=(await host.call('cad_get_model')).revision;return done;};
 await act({action:'plate',size:[100,60,2],radius:2});
 const edges=(await host.call('cad_run_commands',{commands:'edges Sheet',expectedRevision:revision})).results[0].output as string;
 const top=Number(/^ +(\d+): line · 100 mm · \[-?50, 30, 2\]/m.exec(edges)![1]);
 await act({action:'flange',length:20,inset:[30,30],relief:'round',edges:[top]});
 const flat=await host.call('cad_flat_pattern',{});
 expect(flat.area).toBeCloseTo(6000-(44*4+2*(2+Math.PI/2))+40*(16+Math.PI/2*2.88),3);
},180000);
