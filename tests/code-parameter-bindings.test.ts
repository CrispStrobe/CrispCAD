// SPDX-License-Identifier: BSD-3-Clause
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { compileCode, createCadSession, parseDocument, parseEditCommand } from '@brickwright/cad-core';

const script = (source: string) => ({ version: 1 as const, language: 'brickwright-cad-script' as const, source, parameters: {} });
const value = (session: ReturnType<typeof createCadSession>, id: string, name: string) => { const node = session.state.document.nodes[id]; if (node.kind !== 'code') throw new Error('code'); return compileCode(node.program).values[name].value; };
const run = (session: ReturnType<typeof createCadSession>, line: string) => parseEditCommand(session, 'param', line).run(session);

it('drives two scripts and a placement from one design parameter, and keeps it through save, undo and source', () => {
  const session = createCadSession();
  const base = session.addCode(script('param gap: mm = 1;\nreturn box(10+gap, 10, 10);'.replace('10+gap', 'gap + 10 mm')), 'Base');
  const lid = session.addCode(script('param gap: mm = 1;\nparam n: scalar = 2;\nreturn box(gap * n, 5, 5);'), 'Lid');
  run(session, 'gap 0.5 mm'); run(session, 'drive "Base" gap gap'); run(session, 'drive "Lid" gap "gap * 2"'); run(session, 'drive "Lid" positionX "gap + 7 mm"');
  expect(session.state.document.version).toBe(56);
  expect([value(session, base, 'gap'), value(session, lid, 'gap'), session.state.document.nodes[lid].transform.position[0]]).toEqual([0.5, 1, 7.5]);
  run(session, 'gap 0.8');
  expect([value(session, base, 'gap'), value(session, lid, 'gap')]).toEqual([0.8, 1.6]);
  session.undo(); expect(value(session, lid, 'gap')).toBe(1); session.redo();
  expect(parseDocument(session.serialize())).toEqual(session.state.document);
  // The whole-design source names the drives and reads them back.
  const source = session.modelSource; expect(source).toContain('drives');
  { const copy = createCadSession(JSON.parse(session.serialize())); copy.applyModelSource(source.replace('0.8', '0.9')); expect(value(copy, lid, 'gap')).toBeCloseTo(1.8); }
  const node = session.state.document.nodes[base]; if (node.kind !== 'code') throw new Error('code');
  expect(() => session.updateCode(base, { ...node.program, parameters: { gap: '3 mm' } })).toThrow(/driven/);
  run(session, 'release "Base" gap'); session.updateCode(base, { ...node.program, parameters: { gap: '3 mm' } }); expect(value(session, base, 'gap')).toBe(3);
  expect(() => run(session, 'drive "Base" nothing gap')).toThrow(/Available: gap/);
  expect(() => parseDocument(JSON.stringify({ ...JSON.parse(session.serialize()), version: 55 }))).toThrow(/version 56/);
});

it('moves case, lid and board together in the UNO example', () => {
  const session = createCadSession(), read = (name: string) => readFileSync(`examples/uno-r3-brick-case/${name}.cadcode`, 'utf8');
  const base = session.addCode(script(read('base')), 'Base'), lid = session.addCode(script(read('lid')), 'Lid');
  run(session, 'board_fit 0.35 mm'); run(session, 'drive "Base" board_fit board_fit'); run(session, 'drive "Lid" board_fit board_fit');
  run(session, 'board_fit 0.5'); expect([value(session, base, 'board_fit'), value(session, lid, 'board_fit')]).toEqual([0.5, 0.5]);
});
