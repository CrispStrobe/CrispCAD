// SPDX-License-Identifier: BSD-3-Clause
// Rules of curves through space from the terminal and over MCP.
import {afterEach,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,formatSpaceRules,parseSpaceRules} from '@brickwright/cad-core';
import type {SpacePoint,SpaceProfile} from '@brickwright/cad-core';
import {createCodeHost} from '../apps/mcp/host.mjs';
// @ts-expect-error plain module
import {solveSketch} from '../apps/shared/sketch-solver.mjs';

const start=()=>{const s=createCadSession(),run=async(line:string,solver=true)=>(await createCommandRunner(s,solver?{solveOutline:solveSketch}:{}).runAsync(line)).output;return {s,run,profile:()=>Object.values(s.state.document.sketches!)[0].profile as SpaceProfile};};
describe('draw-curve rules',()=>{
 it('sets sizes and rules, says what is free, and shows them again as typed',async()=>{
  const {s,run,profile}=start();await run('draw-curve new "Run" : 0,0,0 ; 1,2,28 ; 45,3,30');
  expect(await run('draw-curve rules "Run" : fix 1 ; along 1 2 z ; length 1 2 30')).toMatch(/3 rules\. 3 numbers are still free/);expect(profile().points[1].at.map(v=>Math.abs(v as number))).toEqual([0,0,30]);
  expect(await run('draw-curve rules "Run" : fix 1 ; along 1 2 z ; length 1 2 30 ; along 2 3 x ; x 2 3 50')).toMatch(/settled/);expect(profile().points[2].at).toEqual([50,0,30]);
  const shown=await run('draw-curve show "Run"');expect(shown).toContain('fix 1 ; along 1 2 z ; length 1 2 30 ; along 2 3 x ; x 2 3 50');s.undo();expect(profile().rules?.length).toBe(3);
 });
 it('every kind comes back as it was typed',()=>{const points:SpacePoint[]=[[0,0,0],[1,0,0],[1,1,0],[1,1,1]].map(at=>({at:at as [number,number,number]})),text='length 1 2 1 ; x 1 2 1 ; y 1 3 1 ; z 1 4 1 ; angle 1 2 3 90 ; along 3 4 z ; equal 1 2 3 4 ; parallel 1 2 3 4 ; square 1 2 2 3 ; fix 4';const rules=parseSpaceRules(text,points,createCadSession().state.document);expect(formatSpaceRules({kind:'space',id:'k',points,rules})).toBe(text);});
 it('an empty list takes the rules off, and the names with them',async()=>{const {run,profile}=start();await run('draw-curve new "Run" : 0,0,0 ; 0,0,10');await run('draw-curve rules "Run" : along 1 2 z');await run('draw-curve rules "Run" :');expect(profile().rules).toBeUndefined();expect(profile().points.some(p=>'id' in p)).toBe(false);});
 it('names a rule that says nothing new',async()=>{const {run}=start();await run('draw-curve new "Run" : 0,0,0 ; 0,0,10');expect(await run('draw-curve rules "Run" : along 1 2 z ; x 1 2 0')).toMatch(/nothing new: x 1 2 0/i);});
 it('edits points of a curve with rules only as many as there are, and solves them',async()=>{
  const {run,profile}=start();await run('draw-curve new "Run" : 0,0,0 ; 0,0,10');await run('draw-curve rules "Run" : along 1 2 z ; length 1 2 10 ; fix 1');
  await run('draw-curve edit "Run" : 5,5,0 ; 7,5,30');expect(profile().points[0].at).toEqual([5,5,0]);profile().points[1].at.forEach((v,i)=>expect(v).toBeCloseTo([5,5,10][i],6));expect(profile().rules?.length).toBe(3);
  await expect(run('draw-curve edit "Run" : 0,0,0 ; 1,0,0 ; 2,0,0')).rejects.toThrow(/has rules between its 2 points/);
 });
 it('takes formulas and follows them',async()=>{const {s,run,profile}=start();s.setParametric({version:1,parameters:{h:{expression:'12',unit:'mm'}},bindings:[]} as never);await run('draw-curve new "Run" : 0,0,0 ; 0,1,10');await run('draw-curve rules "Run" : length 1 2 "h * 2" ; along 1 2 z');expect(Math.abs((profile().points[1].at[2] as number)-(profile().points[0].at[2] as number))).toBeCloseTo(24,6);expect(formatSpaceRules(profile())).toContain('"h * 2"');});
 it.each([['length 1 9 3',/no point 9/],['length 1 1 3',/different points/],['equal 1 2 2 1',/different points/],['length 1 2',/Usage/],['glue 1 2',/Usage/],['along 1 2 w',/Usage/],['length 1 2 -4',/does not fit/],['angle 1 2 3 200',/does not fit/],['length 1 2 3 ; length 1 2 4',/do not go together/]])('refuses %s and changes nothing',async(text,message)=>{const {s,run}=start();await run('draw-curve new "Run" : 0,0,0 ; 0,1,10 ; 5,5,5');const before=s.state.document;await expect(run(`draw-curve rules "Run" : ${text}`)).rejects.toThrow(message);expect(s.state.document).toBe(before);});
 it('says so without a solver',async()=>{const {run}=start();await run('draw-curve new "Run" : 0,0,0 ; 0,1,10');await expect(run('draw-curve rules "Run" : along 1 2 z',false)).rejects.toThrow(/No sketch solver/);});
});
const cleanups:(()=>unknown)[]=[];afterEach(async()=>{for(const c of cleanups.splice(0))await c();});
it('sets rules over MCP',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());const call=async(name:string,args:object)=>host.call(name,{...args,expectedRevision:(await host.call('cad_get_model')).revision});
 await call('cad_draw_curve',{action:'new',name:'Lead',points:['0,0,0','0,0,20','30,0,20']});const done=await call('cad_draw_curve',{action:'rules',curve:'Lead',rules:['fix 1','along 1 2 z','length 1 2 45']});expect(JSON.stringify(done)).toMatch(/3 rules/);
 expect((await call('cad_draw_curve',{action:'show',curve:'Lead'})).results[0].output).toMatch(/0,0,45/);await call('cad_draw_curve',{action:'rules',curve:'Lead',rules:[]});expect((await call('cad_draw_curve',{action:'show',curve:'Lead'})).results[0].output).not.toMatch(/Rules/);
 await expect(call('cad_draw_curve',{action:'rules',curve:'Lead'})).rejects.toThrow(/rules/);
},60000);
