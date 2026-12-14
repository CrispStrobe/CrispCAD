// @vitest-environment happy-dom
// SPDX-License-Identifier: BSD-3-Clause
// The Flange and Bend tools without a screen: what they offer, their quick preview against the exact result, and
// that they run the same command as the terminal.
import {beforeAll,expect,it} from 'vitest';
import {createCadSession,createCommandRunner} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost} from '@brickwright/cad-core';
import {createExactBackend,createInThreadExactHost,exactKernelIdentity} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {readBodyParts} from '../packages/editor/src/body-parts.js';
import {bendTool,flangeEdges,flangePreview,flangeTool,readSheet} from '../packages/editor/src/sheet-metal-tools.js';

let exact:ExactBackend;const host:ExactCommandHost=createInThreadExactHost();
beforeAll(async()=>{exact=await createExactBackend();},120_000);
async function plate(){const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});await createCommandRunner(session,{exact:host}).runAsync('sheetmetal plate 100x60x2 --radius 3');return session;}
const volume=(session:CadSession)=>exact.measure(session.state.document).bodies[0].volume;

it('offers the edges between a flat side and the rim, and previews the flange where the exact one comes to stand',async()=>{
 const session=await plate(),doc=session.state.document,[body]=doc.roots,[parts,sheet]=await Promise.all([readBodyParts(host,doc,body),readSheet(host,doc,body)]);
 expect(sheet).toMatchObject({radius:3,kFactor:.44});expect(sheet.thickness).toBeCloseTo(2,9);
 const edges=flangeEdges(parts,sheet);expect(edges).toHaveLength(8);
 for(const [angle,position] of [[90,'inward'],[90,'edge'],[60,'inward'],[120,'edge']] as const){
  const turn=angle*Math.PI/180,setback=5*Math.tan(turn/2),edge=parts.edges.find(e=>e.points.every(p=>Math.abs(p[0]-50)<1e-9&&Math.abs(p[2]-2)<1e-9))!;
  const preview=flangePreview({from:edge.points[0],to:edge.points[1],out:[1,0,0],up:[0,0,1]},2,30,{turn,r:3,setback,back:position==='inward'?setback:0});
  const trial=createCadSession(doc,{kernels:[exactKernelIdentity]});
  await createCommandRunner(trial,{exact:host}).runAsync(`sheetmetal flange 30 --angle ${angle} --position ${position} edges ${edge.number}`);
  const {max}=exact.measure(trial.state.document).bodies[0].bounds,high=[0,2].map(axis=>Math.max(...preview.positions.filter((_,i)=>i%3===axis)));
  expect(high[0]).toBeCloseTo(max[0],1);expect(high[1]).toBeCloseTo(max[2],6);
 }
},120_000);
it('runs the command: one Undo step, the choice of the bend position stored, the edge kept out when it fits no flange',async()=>{
 const session=await plate(),doc=session.state.document,[body]=doc.roots,[parts,sheet]=await Promise.all([readBodyParts(host,doc,body),readSheet(host,doc,body)]);
 const upright=parts.edges.findIndex(e=>Math.abs(e.length-2)<1e-9),edges=flangeEdges(parts,sheet).filter(i=>Math.abs(parts.edges[i].length-60)<1e-9&&parts.edges[i].points.every(p=>Math.abs(p[2]-2)<1e-9));
 const tool=flangeTool({doc,parts,sheet,choice:{edges:[upright,...edges],faces:[]}});
 expect(tool.chosen().edges).toEqual(edges);expect(tool.tap({edge:upright})).toContain('straight edge');
 await tool.run(session,host,25,new AbortController().signal);
 expect(Object.values(session.state.document.nodes).find(n=>n.name==='Flange')).toMatchObject({bendPosition:'inward',size:25});
 session.undo();expect(volume(session)).toBeCloseTo(12000,6);
 const top=parts.faces.findIndex(f=>f.normal[2]>.9),fold=bendTool({doc:session.state.document,parts,sheet,choice:{edges:[],faces:[top]},at:[20,0,2]});
 expect(fold.summary()).toBe('Line at X 20');await fold.run(session,host,90,new AbortController().signal);
 expect(Object.values(session.state.document.nodes).find(n=>n.name==='Bend')).toMatchObject({line:[20,-30,20,30],moves:'right',size:90});
},120_000);
