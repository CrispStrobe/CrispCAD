// SPDX-License-Identifier: BSD-3-Clause
// Sketches on a face over MCP and the CLI (document version 62): a pocket on the top of a box that stays there as the box
// grows, in STEP, a face that is gone reported by name, and the same command from the CLI.
import {execFile} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {afterEach,expect,it} from 'vitest';
import {createExactBackend} from '@brickwright/cad-exact';
import {createCodeHost} from '../apps/mcp/host.mjs';

const cleanups:(()=>unknown)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});

it('cuts a pocket into the top of a box over MCP; it follows the growing box, into STEP and the CLI',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 let {revision}=await host.call('cad_get_model');
 const commands=async(text:string)=>{const done=await host.call('cad_run_commands',{commands:text,expectedRevision:revision});revision=(await host.call('cad_get_model')).revision;return done;};
 const act=async(args:object)=>{const done=await host.call('cad_sketch_on_face',{...args,expectedRevision:revision});revision=(await host.call('cad_get_model')).revision;return done;};
 await commands('box 40,30,20 0,0,0\nrename Block\nparam h 20 mm\nparam drive Block height h');
 const box=(await host.call('cad_get_model')).objects[0].id;
 const cut=await act({action:'cut',objectId:box,face:'top',depth:5,width:10,height:6});
 expect(cut.results[0].invocation).toMatch(/^face-sketch cut 5 \S+ --face \S+:f\d --rect 10x6$/);
 const measure=async()=>(await host.call('cad_measure_exact',{})).bodies[0];
 expect((await measure()).volume).toBeCloseTo(24000-300,6);
 // The box grows; recomputed, the pocket is on the new top.
 await commands('param h 40 mm\nrecompute exact all');
 const grown=await measure();expect(grown.volume).toBeCloseTo(48000-300,6);expect(grown.bounds.max[2]).toBeCloseTo(20,9);
 const root=(await host.call('cad_get_model')).objects[0].id,frame=await act({action:'frame',objectId:root,face:'top'});expect(frame.results[0].output).toMatch(/0, 0 at \[0, 0, 20\]/);
 // In STEP: the exact kernel reads the file back with the pocket in it.
 const step=Buffer.from((await host.call('cad_export_step',{})).base64,'base64').toString();expect(step).toMatch(/^ISO-10303-21;/);
 const backend=await createExactBackend(),k=backend.kernel;k.scope(()=>{expect(k.volume(k.importStep(step))).toBeCloseTo(48000-300,5);});
 // A boss on the pocket's floor, then the pocket goes through: the floor is gone, and the boss says which face.
 const cutId=root;
 await act({action:'extrude',face:`${cutId}:gb`,distance:2,diameter:3});
 const bossId=(await host.call('cad_get_model')).objects[0].id;
 await expect(act({action:'edit',feature:cutId,through:true})).rejects.toThrow(/face.*no longer exists.*Choose another face/s);
 // The CLI runs the same command on the saved project.
 const directory=await mkdtemp(join(tmpdir(),'crispcad-face-'));cleanups.push(()=>rm(directory,{recursive:true,force:true}));
 const project=join(directory,'part.bcad');await writeFile(project,Buffer.from((await host.call('cad_export_project')).base64,'base64'));
 const run=promisify(execFile),out=JSON.parse((await run(process.execPath,[resolve('apps/cli/crispcad.mjs'),'run',project,`face-sketch frame ${bossId} --face top`,'--dry-run','--locale','de'])).stdout);
 expect(out.results[0].output).toMatch(/0, 0 bei \[0, 0, 20\]/);
},240_000);
