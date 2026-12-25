// SPDX-License-Identifier: BSD-3-Clause
// cad_draw_curve over MCP: a curve, a pipe that follows it, a line laid onto a body.
import {afterEach,expect,it} from 'vitest';
import {createCodeHost} from '../apps/mcp/host.mjs';

const cleanups:(()=>unknown)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});
it('draws a curve, pipes along it, follows a change and lays a line onto a body',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 const call=async(name:string,args:object)=>host.call(name,{...args,expectedRevision:(await host.call('cad_get_model')).revision});
 const volumes=async()=>(await host.call('cad_measure_exact',{})).bodies.map((b:{volume:number})=>b.volume);
 await call('cad_draw_curve',{action:'new',name:'Lead',points:['0,0,0','@0,0,20 radius 5','@30,0,0']});await call('cad_draw_curve',{action:'pipe',curve:'Lead',diameter:4,name:'Tube'});
 expect((await volumes())[0]).toBeCloseTo(Math.PI*4*(15+25+Math.PI*2.5),3);
 await call('cad_draw_curve',{action:'edit',curve:'Lead',points:['0,0,0','0,0,20 radius 5','50,0,20']});expect((await volumes())[0]).toBeCloseTo(Math.PI*4*(15+45+Math.PI*2.5),3);
 await call('cad_draw_curve',{action:'pipe',feature:'Tube',curve:'Lead',diameter:4,wall:1});expect((await volumes())[0]).toBeCloseTo(Math.PI*3*(60+Math.PI*2.5),3);
 expect((await call('cad_draw_curve',{action:'show',curve:'Lead'})).results[0].output).toMatch(/3 points/);
 await call('cad_run_commands',{commands:'cylinder 20 30'});const id=(await host.call('cad_measure_exact',{})).bodies[1].id;
 await call('cad_draw_sketch',{action:'new',name:'Flat',plane:'XY',steps:['line -5,0 5,0']});
 const laid=await call('cad_draw_curve',{action:'lay',sketch:'Flat',objectId:id,name:'On top'});expect(JSON.stringify(laid)).toMatch(/On top/);
 await expect(call('cad_draw_curve',{action:'pipe',curve:'Lead'})).rejects.toThrow(/diameter/);
},60000);
it('finds where two bodies meet and puts a bead round it',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 const call=async(name:string,args:object)=>host.call(name,{...args,expectedRevision:(await host.call('cad_get_model')).revision});
 await call('cad_run_commands',{commands:'cylinder 20 30\nbox 8,60,8'});const [post,bar]=(await host.call('cad_measure_exact',{})).bodies.map((b:{id:string})=>b.id);
 expect(JSON.stringify(await call('cad_draw_curve',{action:'meet',objectId:post,otherObjectId:bar,name:'Joint'}))).toMatch(/Joint/);
 const shown=(await call('cad_draw_curve',{action:'show',curve:'Joint 1'})).results[0].output;expect(shown).toMatch(/meet/);
 await call('cad_draw_curve',{action:'new',name:'Hook',points:['0,0,60 way z','30,0,60 way -z']});await call('cad_draw_curve',{action:'pipe',curve:'Hook',diameter:3,name:'Handle'});
 expect((await host.call('cad_measure_exact',{})).bodies.at(-1).volume).toBeGreaterThan(Math.PI*2.25*30);
 await expect(call('cad_draw_curve',{action:'meet',objectId:post})).rejects.toThrow(/otherObjectId/);
},60000);
it('runs a line along edges of a body, through the worker, and a pipe along it',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 const call=async(name:string,args:object)=>host.call(name,{...args,expectedRevision:(await host.call('cad_get_model')).revision});
 await call('cad_run_commands',{commands:'cylinder 20 30'});const id=(await host.call('cad_measure_exact',{})).bodies[0].id;
 const made=await call('cad_draw_curve',{action:'edges',objectId:id,edges:['1'],name:'Rim'});expect(JSON.stringify(made)).toMatch(/Rim/);
 expect((await call('cad_draw_curve',{action:'show',curve:'Rim'})).results[0].output).toMatch(/Along 1 edges of/);
 await call('cad_draw_curve',{action:'pipe',curve:'Rim',diameter:2,name:'Bead'});expect((await host.call('cad_measure_exact',{})).bodies.at(-1).volume).toBeCloseTo(2*Math.PI**2*20,2);
 await expect(call('cad_draw_curve',{action:'edges',objectId:id})).rejects.toThrow(/edges/);
},60000);
