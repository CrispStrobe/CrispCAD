// SPDX-License-Identifier: BSD-3-Clause
// Numbers inside a script body over MCP and the CLI (PLAN.md P13): the numbers that made a face, one changed with the text
// it expects, a stale one refused, and the same command from the CLI.
import {execFile} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {afterEach,expect,it} from 'vitest';
import {createCodeHost} from '../apps/mcp/host.mjs';

const cleanups:(()=>unknown)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});
const SOURCE=`param h: mm = 20;
let plate = move([0, 0, h/2], box(40, 30, h));   // a plate
return subtract(plate, move([0, 0, h/2], cylinder(2.5, h*2)));
`;

it('lists the numbers that made a face and changes one over MCP, and in the CLI',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 let {revision}=await host.call('cad_get_model');
 await host.call('cad_create_code_object',{source:SOURCE,name:'Plate',expectedRevision:revision});
 ({revision}=await host.call('cad_get_model'));
 const plate=(await host.call('cad_get_model')).objects[0].id;
 const faces=(await host.call('cad_faces',{objectIds:[plate]})).bodies[0].faces as {name:string;surface:string}[];
 const bore=faces.find(face=>face.surface==='cylinder')!;
 const listed=await host.call('cad_script_number',{action:'list',face:bore.name});
 const radius=listed.numbers[0];
 expect(radius).toMatchObject({label:'Hole Radius',value:2.5,own:true,target:{kind:'literal',text:'2.5'}});
 expect(listed.text).toMatch(/changes 1 shape/);
 // A stale number is refused and nothing is saved.
 await expect(host.call('cad_script_number',{action:'set',objectId:plate,site:radius.target.site,old:'2.4',value:'3',expectedRevision:revision})).rejects.toThrow(/reads 2\.5 there now/);
 expect((await host.call('cad_get_model')).revision).toBe(revision);
 const done=await host.call('cad_script_number',{action:'set',objectId:plate,site:radius.target.site,old:'2.5',value:'3',expectedRevision:revision});
 expect(done.results[0].output).toMatch(/2\.5 → 3/);
 const code=await host.call('cad_get_code_object',{objectId:plate});
 expect(code.program.source).toBe(SOURCE.replace('cylinder(2.5,','cylinder(3,'));
 // The CLI runs the same command on the saved project: the parameter h, given by its name.
 const directory=await mkdtemp(join(tmpdir(),'crispcad-numbers-'));cleanups.push(()=>rm(directory,{recursive:true,force:true}));
 const project=join(directory,'part.bcad');await writeFile(project,Buffer.from((await host.call('cad_export_project')).base64,'base64'));
 const run=promisify(execFile),out=JSON.parse((await run(process.execPath,[resolve('apps/cli/crispcad.mjs'),'run',project,'script-number set Plate h 20 25','--dry-run','--locale','de'])).stdout);
 expect(out.results[0].output).toMatch(/Parameter „h“, Zeile 1: 20 → 25|Parameter “h”, Zeile 1: 20 → 25/);
},240_000);
