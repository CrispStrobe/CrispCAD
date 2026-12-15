// @vitest-environment happy-dom
// SPDX-License-Identifier: BSD-3-Clause
// The Surface and sheet tools without a screen: which mode fits the chosen edges, edges as curves, the preview against the
// exact result, what the bar offers for a selection, and that the tools run the same command as the terminal.
import {beforeAll,expect,it} from 'vitest';
import {chainEdges,createCadSession,createCommandRunner,edgeCurve,identityTransform} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost} from '@brickwright/cad-core';
import {createExactBackend,createInThreadExactHost,exactKernelIdentity} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {readBodyParts} from '../packages/editor/src/body-parts.js';
import {sheetChoice,sheetMeshOf,sheetTool,surfaceModeFor,surfaceTool} from '../packages/editor/src/surface-tools.js';

let exact:ExactBackend;const host:ExactCommandHost=createInThreadExactHost();
beforeAll(async()=>{exact=await createExactBackend();},120_000);
const made=()=>{const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});session.add({kind:'box',size:[40,20,10]},{name:'Box',transform:identityTransform()});return session;};
const at=(parts:Awaited<ReturnType<typeof readBodyParts>>,x:number,y:number,z:number)=>parts.edges.findIndex(e=>{const a=e.points[0],b=e.points.at(-1)!;return [x,y,z].every((v,i)=>Math.abs((a[i]+b[i])/2-v)<1e-6);});
const area=(session:CadSession,id:string)=>exact.featureDisplays(session.state.document,[id]).features[0].area!;

it('edges become curves: lines and arcs exact, chained end to end and turned to follow each other',()=>{
 expect(edgeCurve({curve:'line',points:[[0,0,0],[5,0,0]]})).toEqual({start:[0,0,0],segments:[{kind:'line',to:[5,0,0]}]});
 const arc=Array.from({length:9},(_,i)=>[10*Math.cos(i/8*Math.PI),10*Math.sin(i/8*Math.PI),0]);
 expect(edgeCurve({curve:'circle',points:arc}).segments).toEqual([{kind:'arc',via:arc[4],to:arc[8]}]);
 const ring=[...arc,...arc.slice(0,-1).map(([x,y])=>[x,-y,0]).reverse()];
 expect(edgeCurve({curve:'circle',points:ring}).segments.map(s=>s.kind)).toEqual(['arc','arc']);
 const chain=chainEdges([{curve:'line',points:[[0,0,0],[1,0,0]]},{curve:'line',points:[[1,1,0],[1,0,0]]},{curve:'line',points:[[0,0,0],[0,1,0]]}]);
 expect(chain.map(e=>e.points)).toEqual([[[0,1,0],[0,0,0]],[[0,0,0],[1,0,0]],[[1,0,0],[1,1,0]]]);
 expect(()=>chainEdges([{curve:'line',points:[[0,0,0],[1,0,0]]},{curve:'line',points:[[5,5,0],[6,5,0]]}])).toThrow(/do not join end to end/);
});

it('chooses Along for one edge, Between for two loose ones and Fill for a loop, and makes the surface the terminal makes',async()=>{
 const session=made(),doc=session.state.document,parts=await readBodyParts(host,doc,doc.roots[0]);
 const front=at(parts,0,-10,5),back=at(parts,0,10,5),right=at(parts,20,0,5),left=at(parts,-20,0,5);
 expect(surfaceModeFor(parts,[front])).toBe('along');
 expect(surfaceModeFor(parts,[front,back])).toBe('between');
 expect(surfaceModeFor(parts,[front,right,back,left])).toBe('fill');
 // Along +Z by 15: the preview is the band the exact sheet covers.
 const along=surfaceTool({doc,parts,choice:{edges:[front]}});
 expect(along.missing()).toBeUndefined();expect(along.summary()).toContain('along +Z');
 const preview=along.preview(15)!,zs=[];for(let i=2;i<preview.positions.length;i+=3)zs.push(preview.positions[i]);
 expect(Math.min(...zs)).toBeCloseTo(5,9);expect(Math.max(...zs)).toBeCloseTo(20,9);
 expect(along.spots()[0].direction).toEqual([0,0,1]);
 const trial=createCadSession(doc,{kernels:session.kernels});await along.run(trial,host,15,new AbortController().signal);
 const sheet=trial.state.document.roots.at(-1)!;expect(trial.state.selection).toEqual([sheet]);expect(area(trial,sheet)).toBeCloseTo(600,6);
 // Between needs two edges; with one it asks for the second.
 const between=surfaceTool({doc,parts,choice:{edges:[front]},state:{chosen:[front],mode:'between',distance:10,direction:'+Z'}});
 expect(between.value.hidden).toBe(true);expect(between.missing()).toBe('Choose two edges: the surface spans between them.');
 expect(between.tap({edge:back})).toBeUndefined();expect(between.missing()).toBeUndefined();
 // The same surface by command.
 const terminal=made();await createCommandRunner(terminal,{exact:host}).runAsync(`surface between Box edges ${front+1} ${back+1}`);
 const copy=createCadSession(doc,{kernels:session.kernels});await between.run(copy,host,0,new AbortController().signal);
 expect(area(copy,copy.state.document.roots.at(-1)!)).toBeCloseTo(area(terminal,terminal.state.document.roots.at(-1)!),9);
 const fill=surfaceTool({doc,parts,choice:{edges:[front,right,back]}});
 expect(fill.missing()).toBeUndefined();
 const loop=surfaceTool({doc,parts,choice:{edges:[front,right,back]},state:{chosen:[front,right,back],mode:'fill',distance:10,direction:'+Z'}});
 expect(loop.missing()).toBe('Choose edges that go all the way round: a fill needs a closed loop.');
},120_000);

it('offers Thicken for a sheet, Join for several, Cut with a body; thickens along the arrow and says what stays open',async()=>{
 const session=made(),runner=createCommandRunner(session,{exact:host}),run=(line:string)=>runner.runAsync(line);
 await run('surface between --line "0,0,0 20,0,0" --line "0,10,0 20,10,0" --name A');
 await run('surface between --line "20,0,0 20,10,0" --line "20,0,5 20,10,5" --name B');
 const doc=session.state.document,[box,a,b]=doc.roots;
 expect(sheetChoice(doc,[a])).toMatchObject({sheets:[a],bodies:[],open:4});
 expect(sheetChoice(doc,[a,b])).toMatchObject({sheets:[a,b],bodies:[]});
 expect(sheetChoice(doc,[a,box])).toMatchObject({sheets:[a],bodies:[box]});
 expect(sheetChoice(doc,[box])).toBeUndefined();
 const mesh=sheetMeshOf(doc,a)!;expect(mesh.positions.length).toBeGreaterThan(8);
 const thicken=sheetTool({doc,kind:'thicken',sheets:[a]}),spot=thicken.spots()[0];
 expect(Math.abs(spot.direction[2])).toBeCloseTo(1,9);
 const trial=createCadSession(doc,{kernels:session.kernels});await thicken.run(trial,host,2,new AbortController().signal);
 expect(exact.measure(trial.state.document,trial.state.selection).bodies[0].volume).toBeCloseTo(400,6);
 // The preview's second layer lies the thickness away along the arrow.
 const preview=thicken.preview(2)!,n=preview.positions.length/2;expect(preview.positions[n+2]-preview.positions[2]).toBeCloseTo(2*spot.direction[2],9);
 const join=sheetTool({doc,kind:'join',sheets:[a,b]});expect(join.value.hidden).toBe(true);
 const joined=createCadSession(doc,{kernels:session.kernels});await join.run(joined,host,0,new AbortController().signal);
 expect(join.fields!.textContent).toContain('6 edges are still open (red): it stays a sheet.');
},120_000);
