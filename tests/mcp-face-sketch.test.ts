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

it('splits a face along a sketch over MCP without changing the body; the piece is raised to a dome',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());let {revision}=await host.call('cad_get_model');
 await host.call('cad_run_commands',{commands:'box 40,30,20 0,0,0',expectedRevision:revision});
 const model=async()=>{const now=await host.call('cad_get_model');revision=now.revision;return now;},box=(await model()).objects[0].id,volume=async()=>(await host.call('cad_measure_exact',{})).bodies[0].volume;
 const split=await host.call('cad_sketch_on_face',{action:'split',objectId:box,face:'top',diameter:12,at:[3,2],expectedRevision:revision});expect(split.results[0].invocation).toMatch(/^face-sketch split \S+ --face \S+ --circle 12/);
 expect(await volume()).toBeCloseTo(24000,6);
 const id=(await model()).objects[0].id,name=JSON.stringify(await host.call('cad_faces',{objectId:id}).catch(()=>host.call('cad_run_commands',{commands:'faces all',expectedRevision:revision}))).match(/[\w-]+:go\([^()"\\\s]+\)/)![0];
 await host.call('cad_run_commands',{commands:`dome 2 ${id} --face ${name}`,expectedRevision:revision});expect(await volume()).toBeCloseTo(24000+Math.PI*2*(3*36+4)/6,4);
},120_000);
it('embosses and engraves a cylinder over MCP, with lettering, and says what a curved face needs',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 let {revision}=await host.call('cad_get_model');
 const call=async(name:string,args:object)=>{const done=await host.call(name,{...args,expectedRevision:revision});revision=(await host.call('cad_get_model')).revision;return done;};
 await call('cad_run_commands',{commands:'cylinder 20 40 0,0,0\nrename Cup'});
 const root=async()=>(await host.call('cad_get_model')).objects[0].id,volume=async()=>(await host.call('cad_measure_exact',{})).bodies[0].volume,cup=await root(),before=await volume();
 const wall=(await host.call('cad_faces',{objectIds:[cup]})).bodies[0].faces.find((f:{surface:string})=>f.surface==='cylinder'),radius=20,[x,y,z]=wall.point as number[],on=[x,y,z<10&&z>-10?z:0];
 await expect(call('cad_sketch_on_face',{action:'extrude',objectId:cup,face:wall.name,distance:1,width:10,height:6})).rejects.toThrow(/is curved.*--on/s);
 const raised=await call('cad_sketch_on_face',{action:'extrude',objectId:cup,face:wall.name,on,distance:1,width:10,height:6});
 expect(raised.results[0].invocation).toMatch(/--on \S+ --rect 10x6$/);
 expect(await volume()-before).toBeCloseTo(60*(1+1/(2*radius)),3);
 const feature=await root();
 // Pushed straight on, it adds a little less than rolled on; and back.
 await call('cad_sketch_on_face',{action:'edit',feature,straight:true});const straight=await volume()-before;expect(Math.abs(straight-60*(1+1/(2*radius)))).toBeGreaterThan(.01);
 await call('cad_sketch_on_face',{action:'edit',feature,straight:false,distance:2});expect(await volume()-before).toBeCloseTo(120*(1+1/radius),3);
 // Lettering on the other side, sunk in.
 const was=await volume();
 const drawn=await call('cad_draw_sketch',{action:'new',name:'Mark',objectId:await root(),face:wall.name,on:[-x,-y,on[2]],steps:['text -2,-2 "I" height 6']});expect(JSON.stringify(drawn)).toMatch(/Mark/);
 await call('cad_sketch_on_face',{action:'cut',depth:.5,sketch:'Mark'});expect(was-await volume()).toBeGreaterThan(.5);
 expect((await host.call('cad_get_model')).version??95).toBe(95);
},60_000);
