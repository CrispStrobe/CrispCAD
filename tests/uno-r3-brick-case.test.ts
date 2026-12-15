// SPDX-License-Identifier: BSD-3-Clause
import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('the UNO R3 case holds the board snugly and keeps every header, plug and the lid clear', () => {
  const result = JSON.parse(execFileSync(process.execPath, ['examples/uno-r3-brick-case/build.mjs', '--check'], { encoding: 'utf8' }));
  expect(result.collisions).toEqual([]);
  for (const play of Object.values(result.play)) { expect(play).toBeGreaterThanOrEqual(0.1); expect(play).toBeLessThanOrEqual(0.4); }
}, 120_000);
