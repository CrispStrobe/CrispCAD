// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {createInThreadExactHost} from '@brickwright/cad-exact';
import {parseExactFeatureCommand,runExactFeatureCommand} from '@brickwright/cad-core';
import {createEditorSession} from '@brickwright/cad-editor';
import {readBodyParts} from '../packages/editor/dist/body-parts.js';
import {edgeGroups,sameSize,smoothLine} from '../packages/editor/dist/edge-groups.js';

const host=createInThreadExactHost();
describe('edge groups',()=>{
 it('finds the edges around a face and those of the same size, and no smooth line at corners',async()=>{
  const session=createEditorSession(),id=session.add({kind:'box',size:[40,30,20]},{name:'Block'}),parts=await readBodyParts(host,session.state.document,id);
  const start=parts.edges.findIndex(edge=>Math.abs(edge.length-40)<1e-6);
  expect(smoothLine(parts,start)).toEqual([start]);expect(sameSize(parts,start)).toHaveLength(4);
  const groups=edgeGroups(parts,start);
  expect(groups.map(group=>[group.kind,group.edges.length])).toEqual([['face',4],['face',4],['size',4]]);
  for(const group of groups)expect(group.edges).toContain(start);
 },120_000);
 it('offers two equal groups once',async()=>{
  const session=createEditorSession(),id=session.add({kind:'cylinder',radius:8,height:20,segments:48},{name:'Rod'}),parts=await readBodyParts(host,session.state.document,id);
  const rim=parts.edges.findIndex(edge=>edge.curve==='circle'&&!!edge.reference);
  expect(smoothLine(parts,rim)).toEqual([rim]);
  // Both rims: the edges of the wall and the edges of the same size.
  expect(edgeGroups(parts,rim).map(group=>[group.kind,group.edges.length])).toEqual([['face',2]]);
 },120_000);
 it('follows the line around a rounded block, over the arcs of the rounding too',async()=>{
  const session=createEditorSession(),id=session.add({kind:'box',size:[40,30,20]},{name:'Block'}),before=await readBodyParts(host,session.state.document,id);
  const upright=before.edges.filter(edge=>Math.abs(edge.length-20)<1e-6).map(edge=>edge.number);expect(upright).toHaveLength(4);
  await runExactFeatureCommand(session,host,parseExactFeatureCommand(session,'fillet',`5 ${id} edges ${upright.join(' ')}`));
  const parts=await readBodyParts(host,session.state.document,session.state.document.roots[0]),start=parts.edges.findIndex(edge=>edge.reference&&Math.abs(edge.length-30)<1e-6);
  const line=smoothLine(parts,start);expect(line).toHaveLength(8);
  expect(line.filter(i=>parts.edges[i].curve==='circle')).toHaveLength(4);
 },120_000);
});
