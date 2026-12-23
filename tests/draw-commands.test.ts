// SPDX-License-Identifier: BSD-3-Clause
// `draw-sketch` (terminal, CLI) and cad_draw_sketch (MCP): sketches drawn with steps, solved together, one Undo step.
import {afterEach,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,drawingRegions} from '@brickwright/cad-core';
import type {CadSession,SketchDrawingProfile} from '@brickwright/cad-core';
import {sketchLetters} from '@brickwright/cad-geometry';
import {solveSketch} from '../apps/shared/sketch-solver.mjs';
import {createCodeHost} from '../apps/mcp/host.mjs';

const cleanups:(()=>unknown)[]=[];afterEach(async()=>{for(const c of cleanups.splice(0).reverse())await c();});
const start=()=>{const session=createCadSession(),runner=createCommandRunner(session,{solveOutline:solveSketch,letters:sketchLetters});return {session,run:async(line:string)=>(await runner.runAsync(line)).output};};
const profile=(s:CadSession,name='Plate')=>Object.values(s.state.document.sketches!).find(k=>k.name===name)!.profile as SketchDrawingProfile;
const box=(p:SketchDrawingProfile)=>{const q=Object.values(p.points),x=q.map(p=>p[0]),y=q.map(p=>p[1]);return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)].map(v=>Math.round(v*1e4)/1e4+0);};

describe('draw-sketch',()=>{
 it('lets text follow a line, turns it to the other side, and takes it off again',async()=>{
  const {session,run}=start(),made=await run('draw-sketch new "Ring" : circle 0,0 40 ; text 0,20 "Hi there" height 5 along @0,20');expect(session.state.document.version).toBe(96);
  const id=/(\w{6}) {2}text .* along \w+ flip/.exec(made)![1],far=()=>{const p=profile(session,'Ring');return p.curves.flatMap(c=>c.kind!=='circle'&&c.id.startsWith(id)?[Math.hypot(...p.points[c.from])]:[]);};expect(Math.min(...far())).toBeGreaterThan(19);
  await run(`draw-sketch Ring set ${id} flip`);expect(Math.max(...far())).toBeLessThan(21);expect(await run(`draw-sketch Ring set ${id} along none`)).not.toContain('along');
  await expect(run('draw-sketch Ring text 0,25 "Hi" along @0,20')).rejects.toThrow(/nearest place/);
 });
 it('draws a plate with sizes and a pattern of holes in one step, and changes it',async()=>{
  const {session,run}=start(),made=await run('draw-sketch new "Plate" : rect 0,0 38,31 ; rule fix 0,0 ; size 40 @20,0 ; size 30 @38,15 ; circle 8,8 5 ; rule fix 8,8 ; rows @10.5,8 count 3 across 12');
  expect(made).toContain('Fully settled');expect(session.history.past).toHaveLength(1);expect(box(profile(session))).toEqual([0,0,40,30]);expect(drawingRegions(profile(session))).toHaveLength(1);expect(profile(session).curves.filter(c=>c.kind==='circle')).toHaveLength(3);
  const pattern=/(\w{6}) {2}rows count 3/.exec(made)![1],width=/(\w+) {2}distance .* = 40/.exec(made)![1];
  await run(`draw-sketch Plate set ${pattern} count 2 rows 2 up 10 ; set ${width} 50`);expect(box(profile(session))).toEqual([0,0,50,30]);expect(profile(session).curves.filter(c=>c.kind==='circle')).toHaveLength(4);
  await run('undo');expect(box(profile(session))).toEqual([0,0,40,30]);
 });
 it('follows parameters, rounds corners, trims, mirrors and writes text',async()=>{
  const {session,run}=start();await run('param w 40 mm');
  await run('draw-sketch new Plate --plane XZ : rect 0,0 40,20 ; rule fix 0,0 ; size w @20,0 ; size 20 @40,10 ; fillet 3 40,0 40,20');
  expect(profile(session).curves.filter(c=>c.kind==='arc')).toHaveLength(2);expect(Object.values(session.state.document.sketches!)[0].plane).toBe('XZ');
  await run('draw-sketch new Cross : line 0,0 20,0 ; line 10,-5 10,5 ; trim @15,0');expect(box(profile(session,'Cross'))).toEqual([0,-5,10,5]);
  await run('draw-sketch new Half : line 0,0 0,20 helper ; line 0,0 10,0 10,20 0,20 ; mirror @0,10 @5,0 @10,10 @5,20');expect(drawingRegions(profile(session,'Half'))).toHaveLength(1);expect(box(profile(session,'Half'))).toEqual([-10,0,10,20]);
  await run('draw-sketch new Sign : text 0,0 "A;B" height 12');expect(profile(session,'Sign').made?.[0]).toMatchObject({text:'A;B',size:12});
  await run('draw-sketch new Arc : arc -10,0 0,10 10,0 ; line -10,0 10,0');const area=drawingRegions(profile(session,'Arc'));expect(area).toHaveLength(1);expect(Object.values(profile(session,'Arc').curves).find(c=>c.kind==='arc')).toMatchObject({bulge:expect.closeTo(-1,9)});
 });
 it('says which step or size is wrong, and changes nothing',async()=>{
  const {session,run}=start();await run('draw-sketch new Plate : rect 0,0 40,30 ; size 40 @20,0');const before=session.state.document;
  await expect(run('draw-sketch Plate size 50 @20,30')).rejects.toThrow(/do not hold together: .*distance/);
  await expect(run('draw-sketch Plate circle 5,5 4 ; size 3 @99,99')).rejects.toThrow(/Step 2 .*no line at 99,99/);
  await expect(run('draw-sketch Plate circle 5,5')).rejects.toThrow(/circle X,Y <diameter>/);
  await expect(run('draw-sketch Plate edges all')).rejects.toThrow(/on a flat face/);expect(session.state.document).toBe(before);
 });
 it('over MCP: on the top of a box, with its edges, which follow the box',async()=>{
  const host=await createCodeHost();cleanups.push(()=>host.dispose());let revision=(await host.call('cad_get_model')).revision;
  const call=async(name:string,args:object)=>{const done=await host.call(name,{...args,expectedRevision:revision});revision=(await host.call('cad_get_model')).revision;return done;};
  await call('cad_run_commands',{commands:'box 40,30,20 0,0,0\nrename Block\nparam w 40 mm\nparam drive Block width w'});
  const drawn=await call('cad_draw_sketch',{action:'new',name:'Corner',face:'top',steps:['edges @20,0 @0,15','line 20,5 10,15','rule on 20,5 @20,0','rule on 10,15 @0,15','size 10 20,15 20,5','size 10 20,15 10,15']});
  expect(drawn.results[0].output).toMatch(/1 closed area/);
  await call('cad_sketch_on_face',{action:'cut',through:true,sketch:'Corner'});
  const volume=async()=>(await host.call('cad_measure_exact',{})).bodies[0].volume;expect(await volume()).toBeCloseTo(24000-1000,4);
  await call('cad_run_commands',{commands:'param w 60 mm\nrecompute exact all'});expect(await volume()).toBeCloseTo(36000-1000,4);
  expect((await call('cad_draw_sketch',{action:'show',sketch:'Corner'})).results[0].output).toMatch(/edges \(2\)/);
 });
});
