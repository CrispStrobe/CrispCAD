// SPDX-License-Identifier: BSD-3-Clause
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CAD_SCRIPT_REVISION,
  createCadSession,
  createCommandRunner,
  exportJSCAD,
  exportOpenSCAD,
  scriptFace,
  scriptNumberMotion,
  scriptNumbersOfBody,
  scriptNumbersOfFace,
} from '@brickwright/cad-core';
import type { CodeProgram, ExactCommandHost, ScriptNumber } from '@brickwright/cad-core';
import { createExactBackend, EXACT_LIMITS_DESKTOP, exactKernelIdentity, runExactRequest } from '@brickwright/cad-exact';
import type { ExactBackend } from '@brickwright/cad-exact';
import { createCodeHost } from '../apps/mcp/host.mjs';

vi.setConfig({ testTimeout: 120_000 });

let exact: ExactBackend;
let exactHost: ExactCommandHost;
const cleanups: (() => unknown)[] = [];

beforeAll(async () => {
  exact = await createExactBackend();
  exactHost = { run: async req => runExactRequest(exact, req, 0, { limits: EXACT_LIMITS_DESKTOP }) };
}, 120_000);

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const programOf = (source: string): CodeProgram => ({
  version: CAD_SCRIPT_REVISION,
  language: 'brickwright-cad-script',
  parameters: {},
  source,
});

const byLabel = (numbers: readonly ScriptNumber[], label: string) => {
  const found = numbers.find(n => n.label === label);
  if (!found) throw new Error(`"${label}" not found in [${numbers.map(n => n.label).join(', ')}]`);
  return found;
};

describe('CAD Script 2D profile direct-edit handles & named profile bindings', () => {
  it('exposes and edits numbers on slot2d, roundedRectangle2d, regularPolygon2d and teardrop2d through let bindings without duplicates', async () => {
    const source = [
      '// Bracket plate',
      'let outer = roundedRectangle2d(40, 24, 5);',
      'let slot = slot2d(12, 4);',
      'let nut = regularPolygon2d(6, 7);',
      'let bore = teardrop2d(2.5, 43);',
      'return extrudeProfile(8, subtract2d(outer, union2d(move2d(-10, -4, slot), move2d(-10, 4, slot), move2d(10, 0, nut), move2d(0, 0, bore))));',
    ].join('\n');

    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] });
    const id = session.addCode(programOf(source), 'Bracket');
    const runner = createCommandRunner(session, { exact: exactHost });
    const doc = session.state.document;

    const bodyNumbers = scriptNumbersOfBody(doc, id);
    expect(byLabel(bodyNumbers, 'Height').value).toBe(8);
    expect(byLabel(bodyNumbers, 'Rectangle width').value).toBe(40);
    expect(byLabel(bodyNumbers, 'Rectangle height').value).toBe(24);
    expect(byLabel(bodyNumbers, 'Corner radius').value).toBe(5);
    expect(byLabel(bodyNumbers, 'Slot length').value).toBe(12);
    expect(byLabel(bodyNumbers, 'Slot width').value).toBe(4);
    expect(byLabel(bodyNumbers, 'Sides').value).toBe(6);
    expect(byLabel(bodyNumbers, 'Across flats').value).toBe(7);
    expect(byLabel(bodyNumbers, 'Teardrop radius').value).toBe(2.5);
    expect(byLabel(bodyNumbers, 'Overhang angle').value).toBe(43);

    // `slot` is referenced twice in `union2d(...)`, so its scalar offset must appear only once.
    expect(bodyNumbers.filter(n => n.label === 'Slot length')).toHaveLength(1);

    // Face inspection + 3D viewport drag handle motion on an outer flat face (+X side at x = 20).
    const allFaces = exact.faces(doc, [id]).bodies[0].faces;
    const rightFace = allFaces.find(f => f.surface === 'plane' && f.normal[0] > 0.999 && f.point[0] > 19)!;
    const faceNumbers = scriptNumbersOfFace(doc, rightFace.name);
    const widthNum = byLabel(faceNumbers, 'Rectangle width');
    const motion = scriptNumberMotion(doc, scriptFace(doc, rightFace.name), widthNum, rightFace.point, rightFace.normal)!;
    expect(motion).toBeDefined();
    expect(motion.perMm).toBeCloseTo(2, 6);
    expect(Math.abs(motion.direction[0])).toBeCloseTo(1, 6);

    // Edit Slot length via script-number set: preserves comment and updates only the literal.
    const slotLen = byLabel(bodyNumbers, 'Slot length');
    const beforeVol = exact.measure(session.state.document).bodies[0].volume;
    runner.run(`script-number set "Bracket" ${slotLen.target!.site} ${slotLen.target!.text} 16`);
    const updatedSource = (session.state.document.nodes[id] as { program: CodeProgram }).program.source;
    expect(updatedSource).toContain('// Bracket plate');
    expect(updatedSource).toContain('let slot = slot2d(16, 4);');
    // Two slots each grew by 4 mm length * 4 mm width * 8 mm height = 128 mm³ each (256 mm³ total removed).
    const afterVol = exact.measure(session.state.document).bodies[0].volume;
    expect(beforeVol - afterVol).toBeCloseTo(256, 3);
  });

  it('exports v121 2D shape primitives cleanly to OpenSCAD and JSCAD snapshots', () => {
    const program = programOf(
      'return extrudeProfile(6, subtract2d(roundedRectangle2d(40, 24, 5), union2d(move2d(-10, 0, slot2d(10, 4)), move2d(10, 0, regularPolygon2d(6, 7)))));',
    );
    const scad = exportOpenSCAD(program);
    const jscad = exportJSCAD(program);
    expect(scad).toContain('linear_extrude(height=6');
    expect(scad).toContain('polygon(points=[');
    expect(jscad).toContain('extrudeLinear({height:6');
    expect(jscad).toContain('polygon({points:');
  });
});

describe('MCP cad_sketch_on_face parity (slot, polygon, angle, upTo, offset)', () => {
  it('cuts a rotated up-to-face slot, edits its offset, and cuts an angled hex nut pocket over MCP', async () => {
    const host = await createCodeHost();
    cleanups.push(() => host.dispose());

    let { revision } = await host.call('cad_get_model');
    const call = async (name: string, args: object) => {
      const res = await host.call(name, { ...args, expectedRevision: revision });
      revision = (await host.call('cad_get_model')).revision;
      return res;
    };
    const volume = async () => (await host.call('cad_measure_exact', {})).bodies[0].volume;

    await call('cad_run_commands', { commands: 'box 40,30,20 0,0,10\nrename Plate' });
    const boxId = (await host.call('cad_get_model')).objects[0].id;
    expect(await volume()).toBeCloseTo(24000, 4);

    // Cut a 16x6 slot rotated 90 deg, up-to bottom with -2 mm offset -> depth 18 mm.
    const slotArea = 10 * 6 + Math.PI * 9;
    const slotCut = await call('cad_sketch_on_face', {
      action: 'cut',
      objectId: boxId,
      face: 'top',
      upTo: 'bottom',
      offset: -2,
      slot: [16, 6],
      at: [-10, 0],
      angle: 90,
    });
    expect(slotCut.results[0].invocation).toContain('--slot 16x6');
    expect(slotCut.results[0].invocation).toContain('--angle 90');
    expect(slotCut.results[0].invocation).toContain('--offset -2');
    expect(await volume()).toBeCloseTo(24000 - 18 * slotArea, 2);

    const slotFeatureId = (await host.call('cad_get_model')).objects[0].id;
    // Exact B-rep retains 2 true cylindrical faces of radius 3 for the slot ends.
    const facesRes = await host.call('cad_faces', { objectIds: [slotFeatureId] });
    const slotCylinders = facesRes.bodies[0].faces.filter((f: { surface: string; radiusMm?: number }) => f.surface === 'cylinder');
    expect(slotCylinders).toHaveLength(2);
    for (const cyl of slotCylinders) expect(cyl.radiusMm).toBeCloseTo(3, 5);

    // Edit the up-to offset to -5 mm (depth becomes 15 mm -> restores 3 * slotArea mm³).
    await call('cad_sketch_on_face', {
      action: 'edit',
      feature: slotFeatureId,
      offset: -5,
    });
    expect(await volume()).toBeCloseTo(24000 - 15 * slotArea, 2);

    // Cut a 6-sided hex nut pocket (7 mm across flats, rotated 30 deg, depth 4 mm) at [10, 0].
    const hexArea = (Math.sqrt(3) / 2) * 49;
    const hexCut = await call('cad_sketch_on_face', {
      action: 'cut',
      objectId: slotFeatureId,
      face: 'top',
      depth: 4,
      polygon: [6, 7],
      at: [10, 0],
      angle: 30,
    });
    expect(hexCut.results[0].invocation).toContain('--polygon 6x7');
    expect(hexCut.results[0].invocation).toContain('--angle 30');
    expect(await volume()).toBeCloseTo(24000 - 15 * slotArea - 4 * hexArea, 2);
  });
});
