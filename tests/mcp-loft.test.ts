// SPDX-License-Identifier: BSD-3-Clause
// cad_loft over MCP and loft-through in the CLI: sketches drawn there, a loft, and a sketch changed under it.
import {execFile} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {afterEach,expect,it} from 'vitest';
import {createCodeHost} from '../apps/mcp/host.mjs';

const cleanups:(()=>unknown)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});
/** From the diameters at both ends. */
const cone=(a:number,b:number,h:number)=>Math.PI*h*(a*a+a*b+b*b)/12;

it('lofts through drawn sketches over MCP, follows a changed one, and does the same in the CLI',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 const call=async(name:string,args:object)=>host.call(name,{...args,expectedRevision:(await host.call('cad_get_model')).revision});
 const volume=async()=>(await host.call('cad_measure_exact',{})).bodies[0].volume;
 await call('cad_draw_sketch',{action:'new',name:'Low',plane:'XY',steps:['circle 0,0 10']});await call('cad_draw_sketch',{action:'new',name:'High',plane:'XY',steps:['circle 0,0 6']});
 await call('cad_loft',{sketches:['Low','High'],offsets:[0,20],name:'Cone'});
 expect(await volume()).toBeCloseTo(cone(10,6,20),3);
 await call('cad_draw_sketch',{action:'edit',sketch:'High',steps:['size 8 @3,0']});
 expect(await volume()).toBeCloseTo(cone(10,8,20),3);
 await expect(call('cad_loft',{sketches:['Low','High'],offsets:[1]})).rejects.toThrow(/one offset per sketch/);
 const directory=await mkdtemp(join(tmpdir(),'crispcad-loft-'));cleanups.push(()=>rm(directory,{recursive:true,force:true}));
 const project=join(directory,'part.bcad');await writeFile(project,Buffer.from((await host.call('cad_export_project')).base64,'base64'));
 const run=promisify(execFile),cli=(command:string)=>run(process.execPath,[resolve('apps/cli/crispcad.mjs'),'run',project,command,'--locale','de']);
 await cli('loft-through edit Cone Low High --offset 40');
 const {stdout}=await cli('measure exact Cone');expect(Number(/([\d.]+) mm³/.exec(stdout)?.[1])).toBeCloseTo(cone(10,8,40),1);
},240_000);
