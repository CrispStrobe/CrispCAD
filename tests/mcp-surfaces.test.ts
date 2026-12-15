// SPDX-License-Identifier: BSD-3-Clause
// Surfaces over MCP and the CLI: a point grid thickened into a cover, a sheet that is never exported as a solid.
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {afterEach,expect,it} from 'vitest';
import {createCodeHost} from '../apps/mcp/host.mjs';

const cleanups:(()=>unknown)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});

it('makes a sheet, says it is open, thickens it into a printable cover and writes STEP from the CLI',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 let {revision}=await host.call('cad_get_model');
 const act=async(args:object)=>{const done=await host.call('cad_surface',{...args,expectedRevision:revision});revision=(await host.call('cad_get_model')).revision;return done;};
 const points:number[]=[];for(let i=0;i<5;i++)for(let j=0;j<5;j++)points.push(i*10,j*10,Number((4*Math.sin(i/4*Math.PI)*Math.sin(j/4*Math.PI)).toFixed(6)));
 const made=await act({action:'grid',points,columns:5,name:'Cover'});
 expect(made.results[0].output).toMatch(/Cover .*open sheet · .* mm² · 4 open edges/);
 expect(made.results[0].invocation).toMatch(/^surface grid ".*" --name Cover$/);
 // Nothing to export yet: the sheet is no solid.
 await expect(host.call('cad_export_step',{})).rejects.toThrow(/no solid bodies/);
 await expect(act({action:'grid',points:points.slice(0,30),columns:5})).rejects.toThrow(/4 × 4/);
 const thick=await act({action:'thicken',objectId:'Cover',thickness:1.5});
 expect(thick.results[0].output).toMatch(/Thickened Cover .*exact volume/);
 const id=/Thickened Cover \(([\w-]+)\)/.exec(thick.results[0].output)![1];
 await act({action:'edit',feature:id,thickness:2,both:true});
 const printable=await host.call('cad_check_printability',{});
 expect(printable.bodies[0].topology.watertight).toBe(true);
 await expect(act({action:'thicken',objectId:'Cover',thickness:0})).rejects.toThrow();
 const directory=await mkdtemp(join(tmpdir(),'crispcad-surface-'));cleanups.push(()=>rm(directory,{recursive:true,force:true}));
 const project=join(directory,'cover.bcad');await writeFile(project,Buffer.from((await host.call('cad_export_project')).base64,'base64'));await host.dispose();
 const run=promisify(execFile),out=JSON.parse((await run(process.execPath,[resolve('apps/cli/crispcad.mjs'),'run',project,'surface list','export step','--dry-run','--out',directory,'--locale','de'])).stdout);
 expect(out.results[0].output).toContain('thicken 2 --both');expect(out.results[0].output).toContain('Flächen:');
 expect(await readFile(out.results[1].file.path,'utf8')).toContain('MANIFOLD_SOLID_BREP');
},180000);
