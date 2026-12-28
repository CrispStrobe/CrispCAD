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

it('imports .cadcode with --name/--param, runs --file scripts, and exports --per-object STL/3MF',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'cad-cli-script-')),path=join(folder,'kit.bcad');cleanups.push(()=>rm(folder,{recursive:true,force:true}));
 const part=join(folder,'rod.cadcode');
 await writeFile(part,'param length: mm = 40;\nreturn move([0, 0, 5], box(length, 10, 10));\n');
 const impA=await json('import',path,part,'--name','Short Rod','--param','length=30');
 expect(impA.committed).toBe(true);
 const impB=await json('import',path,part,'--name','Long Rod','--param','length=80');
 expect(impB.committed).toBe(true);
 const script=join(folder,'setup.cmd');
 await writeFile(script,'# Position and colour rods\n// Comments and blank lines are skipped\n\nselect "Long Rod"\nmove 0,25,0\ncolor "Short Rod" #2266aa\n');
 const ran=await json('run',path,'--file',script);
 expect(ran.committed).toBe(true);
 const info=await json('inspect',path);
 const byName=Object.fromEntries(info.bodies.map((b:any)=>[b.name,b]));
 expect(byName['Short Rod'].sizeMm[0]).toBeCloseTo(30,2);
 expect(byName['Long Rod'].sizeMm[0]).toBeCloseTo(80,2);
 expect(byName['Long Rod'].boundsMm.min[1]).toBeCloseTo(20,2);
 const stls=await json('stl',path,join(folder,'stls'),'--per-object','--first-layer-bevel','0.25');
 expect(stls.exported.map((e:any)=>e.name)).toEqual(['Short Rod','Long Rod']);
 for(const item of stls.exported){expect((await readFile(item.path)).length).toBeGreaterThan(84);expect(item.meshIssues).toBeUndefined();}
 const threemfs=await json('3mf',path,join(folder,'3mfs'),'--per-object','--first-layer-bevel','0.25');
 expect(threemfs.exported).toHaveLength(2);
 for(const item of threemfs.exported){expect((await readFile(item.path)).subarray(0,2).toString()).toBe('PK');expect(item.meshIssues).toBeUndefined();}
 // Batch --manifest import in one validation pass + named interference report (aName / bName).
 const batchPath=join(folder,'batch.bcad'),manifest=join(folder,'parts.json');
 await writeFile(manifest,JSON.stringify([{file:'rod.cadcode',name:'Rod A',params:{length:'40'}},{file:'rod.cadcode',name:'Rod B',params:{length:'40'}}]));
 const batched=await json('import',batchPath,'--manifest',manifest);
 expect(batched.committed).toBe(true);
 expect(batched.objectIds).toHaveLength(2);
 const clash=await json('interference',batchPath);
 expect(clash.interfering).toHaveLength(1);
 expect([clash.interfering[0].aName,clash.interfering[0].bName].sort()).toEqual(['Rod A','Rod B']);
},120_000);

it('supports idempotent place, build-plate arrange --export-3mf, and --strict quality gates',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'cad-cli-arrange-')),path=join(folder,'kit.bcad');cleanups.push(()=>rm(folder,{recursive:true,force:true}));
 await json('run',path,'box 40,20,10','box 40,20,10','box 50,30,12');
 // Idempotent place: running twice lands at identical world bounds and colour.
 await json('run',path,'place "Box" at 0,0,5 rotate 0,0,90 color #225588','place "Box 2" at 0,0,5 color #336699');
 const first=await json('inspect',path);
 await json('run',path,'place "Box" at 0,0,5 rotate 0,0,90 color #225588');
 const second=await json('inspect',path);
 expect(second.bodies[0].boundsMm).toEqual(first.bodies[0].boundsMm);
 // Overlapping bodies fail `interference --strict` with exit code 2 and readable names on stderr.
 await expect(cli('interference',path,'--strict')).rejects.toMatchObject({code:2,stderr:expect.stringMatching(/Box.*<->.*Box/)});
 // Oversized bed fails `printability --strict` with exit code 2.
 await expect(cli('printability',path,'--bed','30,30,30','--strict')).rejects.toMatchObject({code:2,stderr:expect.stringMatching(/exceeds bed size/)});
 // `arrange` packs onto multiple 60x60 plates and exports centered ready-to-slice 3MFs with elephant's-foot bevel.
 const arranged=await json('arrange',path,'--bed','60,60','--gap','4','--margin','4','--export-3mf',join(folder,'plates'),'--first-layer-bevel','0.25');
 expect(arranged.committed).toBe(true);
 expect(arranged.plates.length).toBeGreaterThanOrEqual(2);
 expect(arranged.exportedPlates).toHaveLength(arranged.plates.length);
 for(const p of arranged.exportedPlates){
  expect((await readFile(p.path)).subarray(0,2).toString()).toBe('PK');
  expect(p.meshIssues).toBeUndefined();
 }
 // Plate 2's 3MF is centered on (0,0) rather than offset at +80 mm.
 const p2Doc=join(folder,'plate2-check.bcad');
 await json('import',p2Doc,arranged.exportedPlates[1].path);
 const p2Info=await json('inspect',p2Doc);
 const p2CenterX=(p2Info.bodies[0].boundsMm.min[0]+p2Info.bodies[0].boundsMm.max[0])/2;
 expect(Math.abs(p2CenterX)).toBeLessThan(15);
 // After arrange, strict interference and strict printability both exit 0.
 const cleanInt=await json('interference',path,'--strict');
 expect(cleanInt.interfering).toEqual([]);
 const cleanPrint=await json('printability',path,'--bed','256,256,256','--nozzle','0.4','--strict');
 expect(cleanPrint.bodies.every((b:any)=>b.current.fitsBed)).toBe(true);
},120_000);

