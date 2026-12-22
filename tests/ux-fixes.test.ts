// SPDX-License-Identifier: BSD-3-Clause
import {expect,it} from 'vitest';
import {createCadSession,isCube} from '@brickwright/cad-core';
import {createPresetDocument} from '../packages/editor/src/shapes.js';
import {firstCopyBox} from '../packages/editor/src/pattern-tool.js';

it('releases the linked edges of a Cube as one Undo step and keeps its size',()=>{
 const session=createCadSession(createPresetDocument('cube')),id=session.state.document.roots[0],before=session.state.document.nodes[id];
 expect(isCube(before)).toBe(true);
 session.unlinkCubes([id]);
 const node=session.state.document.nodes[id];
 expect(isCube(node)).toBe(false);
 expect(node.kind==='box'&&node.size).toEqual(before.kind==='box'&&before.size);
 session.transform([{id,transform:{...node.transform,scale:[2,1,1]}}]);
 expect(session.state.document.nodes[id].transform.scale).toEqual([2,1,1]);
 session.undo();session.undo();
 expect(isCube(session.state.document.nodes[id])).toBe(true);
 expect(()=>{session.unlinkCubes([id]);session.unlinkCubes([id]);}).toThrow('Select a Cube');
});

it('finds the first copy of a row in both directions',()=>{
 expect(firstCopyBox({min:[0,0,0],max:[100,30,30]},0,35,3)).toEqual({min:[0,0,0],max:[30,30,30],center:[15,15,15]});
 expect(firstCopyBox({min:[-70,0,0],max:[30,30,30]},0,-35,3)).toEqual({min:[0,0,0],max:[30,30,30],center:[15,15,15]});
 expect(firstCopyBox({min:[0,0,0],max:[10,30,30]},0,35,3)).toBeUndefined();
});
