// SPDX-License-Identifier: BSD-3-Clause
// Sheet metal, complete (P12c): what lies on each other in the flat is marked on the bent part, and ordinary cuts on a sheet.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,ExactCommandRequest,FlatPatternReport} from '@brickwright/cad-core';
import {createExactBackend,createInThreadExactHost,exactKernelIdentity} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let backend:ExactBackend;const host:ExactCommandHost=createInThreadExactHost();
beforeAll(async()=>{backend=await createExactBackend();});
const make=()=>{const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),runner=createCommandRunner(session,{exact:host});return {session,run:async(line:string)=>(await runner.runAsync(line)).output!};};
const root=(session:CadSession)=>session.state.document.roots[0];
async function edgeAt(session:CadSession,middle:readonly number[]):Promise<number>{
 const result=await host.run({operation:'edges',document:session.state.document,bodies:[root(session)]});
 if(result.operation!=='edges')throw new Error('edges');
 const found=result.bodies[0].edges.find(e=>middle.every((v,i)=>Math.abs((e.points[0][i]+e.points.at(-1)![i])/2-v)<1e-6));
 if(!found)throw new Error(`no edge at ${middle}`);
 return found.number;
}
const flat=async(session:CadSession,extra:Partial<NonNullable<ExactCommandRequest['flat']>>={}):Promise<FlatPatternReport>=>{
 const result=await host.run({operation:'flat-pattern',document:session.state.document,bodies:[root(session)],flat:extra});
 if(result.operation!=='flat-pattern')throw new Error('flat');
 return result.bodies[0];
};
const volume=(session:CadSession)=>backend.measure(session.state.document).bodies[0].volume;

describe('flanges that lie on each other in the flat',()=>{
 it('are marked on the bent part: triangles of both flanges, where they overlap, and nowhere else',async()=>{
  const {session,run}=make();
  session.addSketch({kind:'outline',id:'u',points:[[0,0],[100,0],[100,60],[70,60],[70,24],[76,24],[76,18],[24,18],[24,24],[30,24],[30,60],[0,60]]} as never,{name:'U'});
  await run('sheetmetal plate 2 --sketch U --radius 3');
  await run(`sheetmetal flange 30 --position edge edges ${await edgeAt(session,[70,42,2])}`);await run(`sheetmetal flange 30 --position edge edges ${await edgeAt(session,[30,42,2])}`);
  const [overlap]=(await flat(session)).overlaps,marks=overlap.marks!;
  expect(marks.length).toBeGreaterThan(0);expect(marks.length%9).toBe(0);
  // Both flanges stand between the two arms, 30 < x < 70, above the sheet; nothing on the plate is marked.
  const points=Array.from({length:marks.length/3},(_,i)=>marks.slice(3*i,3*i+3));
  expect(points.every(([x,,z])=>x>30-1e-6&&x<70+1e-6&&z>2-1e-6)).toBe(true);
  expect(points.some(([x])=>x<40)).toBe(true);expect(points.some(([x])=>x>60)).toBe(true);
 },120000);
 it('are not marked where nothing overlaps',async()=>{
  const {session,run}=make();await run('sheetmetal plate 100x60x2 --radius 3');
  await run(`sheetmetal flange 25 edges ${await edgeAt(session,[50,0,2])} ${await edgeAt(session,[0,30,2])}`);
  expect((await flat(session)).overlaps).toEqual([]);
 },120000);
});

describe('ordinary cuts on a sheet',()=>{
 it('straight through a flat part keep it a sheet; flanges and the flat pattern follow',async()=>{
  const {session,run}=make();await run('sheetmetal plate 100x60x2 --radius 2');
  await run(`face-sketch cut through ${root(session)} --face top --rect 10x6 --at 10,5`);
  await run(`sheetmetal flange 20 edges ${await edgeAt(session,[0,30,2])}`);
  const report=await flat(session);
  expect(report.area).toBeCloseTo(100*(60-4)+100*(20-4+Math.PI/2*(2+.44*2))-60,5);
  expect(volume(session)).toBeCloseTo(2*(100*56-60)+2*100*(16+Math.PI/2*3),4);
 },120000);
 it('that break the sheet are named, with the cut-out as the way on',async()=>{
  const {session,run}=make();await run('sheetmetal plate 100x60x2 --radius 2');
  await run(`face-sketch cut 1 ${root(session)} --face top --rect 10x6 --at 10,5`);
  const pocket=session.state.document.nodes[root(session)].name;
  await expect(run(`sheetmetal flange 20 edges ${await edgeAt(session,[0,30,2])}`)).rejects.toThrow(`${pocket} broke the sheet`);
  await expect(run(`sheetmetal flange 20 edges ${await edgeAt(session,[0,30,2])}`)).rejects.toThrow('Cut-out (sheetmetal cut)');
 },120000);
});

