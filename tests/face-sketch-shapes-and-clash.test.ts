// SPDX-License-Identifier: BSD-3-Clause
// P53: face-sketch --slot, --polygon (hex nut pocket / regular N-gon) and --angle on exact B-rep,
// plus headless `clash` (static interference and clearance gap) command via DesignMeasureHost.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it,vi} from 'vitest';
import {createCadSession,createCommandRunner,identityTransform} from '@brickwright/cad-core';
import type {DesignMeasureHost,ExactCommandHost} from '@brickwright/cad-core';
import {createGeometryKernel,measureDesign} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

vi.setConfig({testTimeout:120_000});

let exact:ExactBackend,manifold:GeometryKernel;
beforeAll(async()=>{
 [exact,manifold]=await Promise.all([
  createExactBackend(),
  createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')}),
 ]);
},120_000);

const exactHost=():ExactCommandHost=>({run:async req=>runExactRequest(exact,req)});
const measureHost=():DesignMeasureHost=>({
 measure:async(doc,req)=>{
  const evaluated=manifold.evaluate(doc);
  return measureDesign(evaluated.bodies,req,(bodies,opts)=>manifold.interference(bodies,opts),(body,box)=>manifold.clipBody(body,box));
 },
});

describe('face-sketch --slot, --polygon, and --angle',()=>{
 it('cuts an exact B-rep slotted hole with true semicircular arcs and rotated hex nut pocket',async()=>{
  const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
  session.add({kind:'box',size:[60,40,10]},{name:'Bracket',transform:{...identityTransform(),position:[0,0,5]}});
  const runner=createCommandRunner(session,{exact:exactHost()});

  // 1. Through-slot 16 × 6 mm rotated 30° at (-12, 0).
  const slotRes=await runner.runAsync('face-sketch cut through "Bracket" --face top --slot 16x6 --at -12,0 --angle 30');
  expect(slotRes.edited).toBe(true);
  const slotArea=10*6+Math.PI*9;
  const afterSlotExact=exact.measure(session.state.document).bodies[0].volume;
  const afterSlotMesh=manifold.evaluate(session.state.document).bodies[0].volume;
  expect(afterSlotExact).toBeCloseTo(24000-slotArea*10,0);
  expect(Math.abs(afterSlotMesh-afterSlotExact)).toBeLessThan(15);
  // Exact B-rep retains the two cylindrical end faces of the slot (radius 3 mm).
  const faces=exact.faces(session.state.document,session.state.document.roots).bodies[0].faces;
  const slotCyls=faces.filter(f=>f.surface==='cylinder');
  expect(slotCyls.length).toBeGreaterThanOrEqual(2);

  // 2. Hex nut pocket 6 sides, 8 mm across flats, 4 mm deep at (14, 0).
  const hexRes=await runner.runAsync(`face-sketch cut 4 ${session.state.document.roots[0]} --face top --polygon 6x8 --at 14,0`);
  expect(hexRes.edited).toBe(true);
  const hexArea=6*16*Math.tan(Math.PI/6);
  const afterHexExact=exact.measure(session.state.document).bodies[0].volume;
  expect(afterHexExact).toBeCloseTo(24000-slotArea*10-hexArea*4,0);

  // 3. Rotated rectangular boss 10 × 6 mm, 5 mm high, rotated 45° at (0, 10).
  const bossRes=await runner.runAsync(`face-sketch extrude 5 ${session.state.document.roots[0]} --face top --rect 10x6 --at 0,10 --angle 45`);
  expect(bossRes.edited).toBe(true);
  const afterBossExact=exact.measure(session.state.document).bodies[0].volume;
  expect(afterBossExact).toBeCloseTo(afterHexExact+300,0);

  // Single Undo reverts the boss cleanly.
  session.undo();
  expect(exact.measure(session.state.document).bodies[0].volume).toBeCloseTo(afterHexExact,1);
 });

 it('rejects invalid slot, polygon, and angle combinations',async()=>{
  const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
  session.add({kind:'box',size:[40,40,10]},{name:'Plate',transform:{...identityTransform(),position:[0,0,5]}});
  const runner=createCommandRunner(session,{exact:exactHost()});
  await expect(runner.runAsync('face-sketch cut 4 "Plate" --face top --slot 4x8')).rejects.toThrow(/length at least its width/i);
  await expect(runner.runAsync('face-sketch cut 4 "Plate" --face top --polygon 2x8')).rejects.toThrow(/3 to 64/i);
  await expect(runner.runAsync('face-sketch cut 4 "Plate" --face top --circle 10 --angle 45')).rejects.toThrow(/omit --angle/i);
 });
});

describe('headless clash interference and clearance command',()=>{
 it('reports interfering pairs, min-volume filtering, clearance violations, and clean models',async()=>{
  const session=createCadSession();
  const a=session.add({kind:'box',size:[10,10,10]},{name:'Shaft',transform:{...identityTransform(),position:[0,0,5]}});
  const b=session.add({kind:'box',size:[10,10,10]},{name:'Hub',transform:{...identityTransform(),position:[8,0,5]}});
  const runner=createCommandRunner(session,{measure:measureHost()});

  // Overlap volume = 2 × 10 × 10 = 200 mm³.
  const hit=await runner.runAsync('clash');
  expect(hit.edited).toBe(false);
  expect(hit.output).toContain('Interfering pairs (1)');
  expect(hit.output).toContain('Shaft ↔ Hub: 200 mm³ overlap');

  // Filtering above 250 mm³ suppresses the 200 mm³ overlap.
  const filtered=await runner.runAsync('clash min-volume 250');
  expect(filtered.output).toContain('No interference found across 2 solid bodies.');

  // Move Hub to x = 10.4 -> 0.4 mm gap between Shaft [−5..5] and Hub [5.4..15.4].
  runner.run('place "Hub" at 10.4,0,5');
  const noOverlap=await runner.runAsync('overlaps');
  expect(noOverlap.output).toContain('No interference found across 2 solid bodies.');

  const gapViolation=await runner.runAsync('clash clearance 1');
  expect(gapViolation.output).toContain('Clearance violations (1)');
  expect(gapViolation.output).toContain('Shaft ↔ Hub:');
  expect(gapViolation.output).toContain('0.4 mm gap');

  // Move Hub to x = 15 -> 5 mm gap clears 1 mm clearance check.
  runner.run('place "Hub" at 15,0,5');
  const clean=await runner.runAsync('clash clearance 1');
  expect(clean.output).toContain('No interference or clearance violations (< 1 mm) across 2 solid bodies.');
  expect(a).toBeTruthy();
  expect(b).toBeTruthy();
 });
});
