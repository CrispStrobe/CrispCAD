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

describe('hems (document version 67) on a 100 × 60 × 2 plate, radius 2, K 0.44: the outside size stays',()=>{
 /** The reference plate, and the hem on its 100 mm edge at Y = 30. */
 async function hemmed(command:string){const made=make();await made.run('sheetmetal plate 100x60x2 --radius 2');await made.run(`sheetmetal hem ${command} edges ${await edgeAt(made.session,[0,30,2])}`);return made;}
 const K=.44,t=2;
 it('single, gap 1, length 10: 13942.478 mm³, flat 69.335 mm',async()=>{
  const {session}=await hemmed('single 10 --gap 1'),report=await flat(session);
  // The fold: inside radius 0.5, outside 2.5; the sheet is cut back by 2.5 and the leg is 7.5 long.
  const mid=57.5+Math.PI*(.5+t/2)+7.5;expect(volume(session)).toBeCloseTo(100*t*mid,6);expect(volume(session)).toBeCloseTo(13942.478,3);
  expect(report.size[1]).toBeCloseTo(57.5+Math.PI*(.5+K*t)+7.5,9);expect(report.size[1]).toBeCloseTo(69.335,3);
  expect(report.bends).toMatchObject([{name:'Hem',angle:180,radius:.5}]);expect(report.overlaps).toEqual([]);
  expect(backend.measure(session.state.document).bodies[0].bounds.max[1]).toBeCloseTo(30,9);
  expect(session.state.document.version).toBe(67);
 },120000);
 it('double, gap 1, length 10: three layers, the third ends where the first fold is outside',async()=>{
  const {session}=await hemmed('double 10 --gap 1'),report=await flat(session);
  // Legs 5 and 7.5 (the other app's test has 15984.956 / 79.171: its third layer is 0.5 mm longer).
  expect(volume(session)).toBeCloseTo(100*t*(57.5+5+7.5+2*Math.PI*1.5),6);expect(volume(session)).toBeCloseTo(15884.956,3);
  expect(report.size[1]).toBeCloseTo(70+2*Math.PI*(.5+K*t),9);expect(report.size[1]).toBeCloseTo(78.671,3);
  expect(report.bends).toHaveLength(2);expect(report.bends.map(b=>b.direction).sort()).toEqual(['down','up']);
 },120000);
 it('rolled, radius 3, 180°: 13513.274 mm³, flat 67.189 mm',async()=>{
  const {session}=await hemmed('rolled 3 --angle 180'),report=await flat(session);
  expect(volume(session)).toBeCloseTo(100*t*(55+Math.PI*(3+t/2)),6);expect(volume(session)).toBeCloseTo(13513.274,3);
  expect(report.size[1]).toBeCloseTo(55+Math.PI*(3+K*t),9);expect(report.size[1]).toBeCloseTo(67.189,3);
 },120000);
 it('teardrop, radius 2, 250°, its end 0.5 above the sheet: 14282.835 mm³, flat 70.891 mm',async()=>{
  const {session}=await hemmed('teardrop 2 --angle 250 --gap 0.5'),report=await flat(session);
  const a=250*Math.PI/180,leg=(2-2*Math.cos(a)-.5)/-Math.sin(a);
  expect(volume(session)).toBeCloseTo(100*t*(56+a*(2+t/2)+leg),6);expect(volume(session)).toBeCloseTo(14282.835,3);
  expect(report.size[1]).toBeCloseTo(56+a*(2+K*t)+leg,9);expect(report.size[1]).toBeCloseTo(70.891,3);
  expect(report.bends).toMatchObject([{angle:250,radius:2}]);
 },120000);
 it('is refused where it does not fit, says why, and is changed by command',async()=>{
  const made=make();await made.run('sheetmetal plate 100x60x2 --radius 2');const edge=await edgeAt(made.session,[0,30,2]);
  await expect(made.run(`sheetmetal hem single 2 --gap 1 edges ${edge}`)).rejects.toThrow('longer than 2.5 mm');
  await expect(made.run(`sheetmetal hem single 10 edges ${edge}`)).rejects.toThrow('gap');
  await expect(made.run(`sheetmetal hem teardrop 2 --angle 350 --gap 0.5 edges ${edge}`)).rejects.toThrow(/closer than|run into/);
  await made.run(`sheetmetal hem single 10 --gap 1 edges ${edge}`);
  await made.run('sheetmetal edit Hem --kind rolled --size 3 --angle 180');expect(volume(made.session)).toBeCloseTo(13513.274,3);
  expect(await made.run('sheetmetal list')).toContain('--kind rolled');
 },120000);
});

describe('folds of 180° (document version 67)',()=>{
 it('fold the sheet flat onto itself, the layers twice the radius apart',async()=>{
  const {session,run}=make();await run('sheetmetal plate 100x60x2 --radius 1');
  await run('sheetmetal bend 180 --line 20,-30,20,30');
  const box=backend.measure(session.state.document).bodies[0].bounds;expect(box.max[2]-box.min[2]).toBeCloseTo(2+2+2,6);
  // The strip of the bend is π(r + K·t) long in the flat and π(r + t/2) in the middle of the sheet.
  expect(volume(session)).toBeCloseTo(12000+60*2*Math.PI*((1+1)-(1+.44*2)),6);expect((await flat(session)).size[0]).toBeCloseTo(100,6);
  expect(session.state.document.version).toBe(67);
  // At radii where the kernel's own fold of 180° is not a valid solid (1 mm on 2 mm here, 0.5 on 1): every one is.
  for(const [t,r] of [[1,.5],[1,1],[3,.25],[3,3]]){
   const other=make();await other.run(`sheetmetal plate 100x60x${t} --radius ${r}`);await other.run('sheetmetal bend 180 --line 20,-30,20,30');
   expect(volume(other.session)).toBeCloseTo(6000*t+60*t*Math.PI*((r+t/2)-(r+.44*t)),6);
  }
  // A hole across the line: refused, as the strip would not be whole.
  const holed=make();await holed.run('sheetmetal plate 100x60x2 --radius 1');await holed.run('sheetmetal cut --circle 6 --at 20,0');
  await expect(holed.run('sheetmetal bend 180 --line 20,-30,20,30')).rejects.toThrow('whole across the bend');
  await holed.run('sheetmetal bend 179 --line 20,-30,20,30');
 },120000);
});
