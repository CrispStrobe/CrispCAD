// SPDX-License-Identifier: BSD-3-Clause
import {afterEach,expect,it} from 'vitest';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const cleanups:(()=>Promise<unknown>)[]=[];
afterEach(async()=>{while(cleanups.length)await cleanups.pop()!();});
const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args],{maxBuffer:64*1024*1024});
const json=async(...args:string[])=>JSON.parse((await cli(...args)).stdout);

it('runs any MCP tool by name, and writes renders, STL and the design source',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'cad-cli-verbs-')),path=join(folder,'p.bcad');cleanups.push(()=>rm(folder,{recursive:true,force:true}));
 // call fills in expectedRevision; the typed edit commands run through it too.
 const made=await json('call',path,'cad_run_commands',JSON.stringify({commands:'box 10,10,10\nbox 4,4,4 3,0,2\ncolor "Box" #224466'}));
 expect(made.committed).toBe(true);expect(made.objects).toHaveLength(2);
 expect((await json('call','cad_code_help')).language).toBe('brickwright-cad-script');
 await expect(cli('call',path,'cad_nope','{}')).rejects.toMatchObject({stderr:expect.stringMatching(/Unknown tool: cad_nope/)});
 await expect(cli('call',path,'cad_get_model','{oops')).rejects.toMatchObject({stderr:expect.stringMatching(/not valid JSON/)});
 // Review verbs take their tools' options.
 const overlap=await json('interference',path,'--min-volume','0.5');expect(overlap).toHaveProperty('revision');
 const printable=await json('printability',path,'--nozzle','0.6','--bed','100,100,100');expect(printable).toHaveProperty('revision');
 const rendered=await json('render',path,join(folder,'view.png'),'--views','iso,top','--size','64');
 expect(rendered.images.map((i:any)=>i.view)).toEqual(['iso','top']);
 expect((await readFile(join(folder,'view-top.png'))).subarray(1,4).toString()).toBe('PNG');
 const stl=await json('stl',path,join(folder,'out.stl'));expect(stl.files[0].bytes).toBeGreaterThan(84);
 expect((await readFile(join(folder,'out.stl'))).length).toBe(stl.files[0].bytes);
 const source=await json('source','get',path,join(folder,'design.txt'));expect(source.characters).toBeGreaterThan(0);
 const text=(await readFile(join(folder,'design.txt'),'utf8')).replace('#224466','#884422');
 await writeFile(join(folder,'design.txt'),text);
 const preview=await json('source','apply',path,join(folder,'design.txt'),'--dry-run');expect(preview.committed).toBe(false);
 const applied=await json('source','apply',path,join(folder,'design.txt'));expect(applied.committed).toBe(true);
 expect(applied.source).toContain('#884422');
},600000);

it('has a German description for the machine-control and exchange tools, and for every MCP tool',async()=>{
 const {toolDefinitions}=await import('../apps/mcp/host.mjs');
 const {setLocale,t}=await import('@brickwright/cad-core');
 const names=['cad_faces','cad_inspect','cad_bom','cad_export_stl','cad_export_3mf','cad_export_obj','cad_import_mesh','cad_drawing','cad_check_manufacturing','cad_check_mechanism','cad_fastener_table','cad_add_hole','cad_fasten','cad_insert_part','cad_drawing_gdt','cad_run_commands'];
 expect(names.filter(name=>!toolDefinitions.some((d:any)=>d.name===name))).toEqual([]);
 setLocale('de');
 try{expect(toolDefinitions.filter((d:any)=>names.includes(d.name)&&t(d.description)===d.description).map((d:any)=>d.name)).toEqual([]);
  expect(toolDefinitions.filter((d:any)=>t(d.description)===d.description).map((d:any)=>d.name)).toEqual([]);}
 finally{setLocale('en');}
},120000);

it('refuses a change that removes a body unless --accept-loss names it (P24)',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'cad-cli-loss-')),path=join(folder,'p.bcad');cleanups.push(()=>rm(folder,{recursive:true,force:true}));
 await json('call',path,'cad_run_commands',JSON.stringify({commands:'box 10,10,10\nbox 4,4,4 30,0,2'}));
 const before=await readFile(path);
 await expect(cli('run',path,'delete "Box 2"')).rejects.toMatchObject({stderr:expect.stringMatching(/Box 2 \(.+\) is gone\. Nothing was changed\./)});
 expect(await readFile(path)).toEqual(before);
 const removed=await json('run',path,'delete "Box 2"','--accept-loss','Box 2','a spare block');
 expect(removed.acceptedLoss).toMatchObject({bodies:[{name:'Box 2',kind:'body'}],reason:'a spare block'});
},60_000);
