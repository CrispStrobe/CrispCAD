// SPDX-License-Identifier: BSD-3-Clause
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DOME_SPLIT_DOCUMENT_VERSION, createCadSession, createCommandRunner, evaluateExactFeature, parseDocument, serializeDocument } from '@brickwright/cad-core';
import type { ExactCommandHost, ExactFeatureSettings, SolidNode, Vec3 } from '@brickwright/cad-core';
import type { ExactBackend } from '@brickwright/cad-exact';
import { createExactBackend, exactKernelIdentity, runExactRequest } from '@brickwright/cad-exact';

vi.setConfig({ testTimeout: 60_000 });
type Feature = Extract<SolidNode, { kind: 'exact-feature' }>;
type Add = (session: ReturnType<typeof createCadSession>) => string;
const place = (position: Vec3, rotation: Vec3 = [0, 0, 0]) => ({ transform: { position, rotation, scale: [1, 1, 1] as Vec3 } });
/** Volume of a dome over a rectangle: the mean of x(1-x)·4 is two thirds along each side. */
const pillow = (width: number, depth: number, height: number) => width * depth * height * 4 / 9;
const cap = (radius: number, height: number) => Math.PI * height * (3 * radius ** 2 + height ** 2) / 6;

describe('Domes and split faces (P49, document version 109)', () => {
  let backend: ExactBackend, host: ExactCommandHost;
  beforeAll(async () => { backend = await createExactBackend(); host = { run: async request => runExactRequest(backend, request) }; }, 60_000);
  function part(make: Add = session => session.add({ kind: 'box', size: [60, 40, 10] }, place([0, 0, 5]))) {
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] }), runner = createCommandRunner(session, { exact: host }); make(session);
    const doc = () => session.state.document, root = () => doc().roots[0], body = () => backend.faces(doc(), [root()]).bodies[0];
    const measure = () => backend.measure(doc(), [root()]).bodies[0];
    const run = (command: string) => runner.runAsync(command.replace('$', root()));
    const tops = () => body().faces.filter(f => f.surface === 'plane' && f.normal[2] > .999);
    return { session, runner, doc, root, run, faces: () => body().faces, tops, volume: () => measure().volume, bounds: () => measure().bounds };
  }
  const rod: Add = session => session.add({ kind: 'cylinder', radius: 10, height: 20, segments: 48 }, place([0, 0, 10]));

  describe('dome', () => {
    it('raises and hollows a rectangular face by the calculated volume', async () => {
      for (const height of [5, -5, .05, 25]) {
        const p = part(); await p.run(`dome ${height} $ --face top`);
        expect(p.volume()).toBeCloseTo(24000 + pillow(60, 40, height), 3);
        expect(p.bounds().max[2]).toBeCloseTo(10 + Math.max(0, height), 4); expect(p.doc().version).toBe(DOME_SPLIT_DOCUMENT_VERSION);
      }
    });
    it('raises and hollows a round face as part of a ball, up to half of one', async () => {
      for (const height of [3, -3, 10, -10]) { const p = part(rod); await p.run(`dome ${height} $ --face top`); expect(p.volume()).toBeCloseTo(Math.PI * 2000 + Math.sign(height) * cap(10, Math.abs(height)), 3); expect(p.faces().some(f => f.surface === 'sphere')).toBe(true); }
      const p = part(rod); await expect(p.run('dome 10.5 $ --face top')).rejects.toThrow(/half a ball/);
    });
    it('takes three to eight sides', async () => {
      for (const sides of [3, 5, 6, 8]) {
        const points = Array.from({ length: sides }, (_, i) => [20 * Math.cos(2 * Math.PI * i / sides), 20 * Math.sin(2 * Math.PI * i / sides)] as [number, number]);
        const p = part(s => s.addSketchExtrusion({ kind: 'outline', id: 'o', points }, { distance: 10 })), flat = p.volume();
        const z = p.bounds().max[2]; await p.run(`dome 4 $ --face top`);
        expect(p.bounds().max[2]).toBeCloseTo(z + 4, 3); expect(p.volume()).toBeGreaterThan(flat * 1.1); expect(p.volume()).toBeLessThan(flat * 1.4);
      }
    });
    it('cuts holes and rounded corners out of the dome', async () => {
      const holed = part(s => { const box = s.add({ kind: 'box', size: [60, 40, 10] }, place([0, 0, 5])), pin = s.add({ kind: 'cylinder', radius: 4, height: 40, segments: 48 }, place([10, 5, 5])); return s.combine('subtract', [box, pin]); });
      const before = holed.volume(); await holed.run('dome 5 $ --face top');
      // The hole takes the hill's height over its circle, by the mean over a disc: h(x,y) = 5·(1−x²/900)(1−y²/400).
      const u = 100 + 4, v = 25 + 4, mixed = 100 * 25 + (100 + 25) * 4 + 256 / 24;
      expect(holed.volume()).toBeCloseTo(before + pillow(60, 40, 5) - 16 * Math.PI * 5 * (1 - u / 900 - v / 400 + mixed / 360000), 2);
      const round = part(), upright = backend.edges(round.doc(), [round.root()]).bodies[0].edges.filter(e => Math.abs(e.points[0][2] - e.points.at(-1)![2]) > 5).map(e => e.number);
      await round.run(`fillet 6 $ edges ${upright.join(' ')}`); const small = round.volume(); await round.run('dome 5 $ --face top');
      // The same as doming first and rounding after: the hill less what stands over the four corners.
      let corner = 0; const steps = 600; for (let i = 0; i < steps; i++) for (let j = 0; j < steps; j++) { const x = (i + .5) * 6 / steps, y = (j + .5) * 6 / steps; if (Math.hypot(6 - x, 6 - y) > 6) corner += 5 * (1 - (30 - x) ** 2 / 900) * (1 - (20 - y) ** 2 / 400) * (6 / steps) ** 2; }
      expect(round.volume()).toBeCloseTo(small + pillow(60, 40, 5) - 4 * corner, 1);
    });
    it('raises two faces in one step and works on a turned body', async () => {
      const p = part(s => s.add({ kind: 'box', size: [60, 40, 10] }, place([5, 6, 7], [20, 35, 50]))); const flat = p.faces().filter(f => Math.abs(f.area! - 2400) < 1e-3); expect(flat).toHaveLength(2); await p.run(`dome 5 $ --face ${flat[0].name} --face ${flat[1].name}`);
      expect(p.volume()).toBeCloseTo(24000 + 2 * pillow(60, 40, 5), 3);
    });
    it('says why it cannot: corners pointing inward, no straight sides, too deep, a curved face', async () => {
      const outline = (points: [number, number][]): Add => s => s.addSketchExtrusion({ kind: 'outline', id: 'o', points }, { distance: 10 });
      const l = part(outline([[0, 0], [40, 0], [40, 10], [10, 10], [10, 30], [0, 30]])); await expect(l.run('dome 3 $ --face top')).rejects.toThrow(/points inward/);
      const nine = part(outline(Array.from({ length: 9 }, (_, i) => [20 * Math.cos(i * 2 * Math.PI / 9), 20 * Math.sin(i * 2 * Math.PI / 9)]))); await expect(nine.run('dome 3 $ --face top')).rejects.toThrow(/at most 8/);
      const p = part(), saved = serializeDocument(p.doc()); await expect(p.run('dome -11 $ --face top')).rejects.toThrow(/too deep/); await expect(p.run('dome 0 $ --face top')).rejects.toThrow(/height of a dome/);
      expect(serializeDocument(p.doc())).toBe(saved);
      const r = part(rod), wall = r.faces().find(f => f.surface === 'cylinder')!.name; await expect(r.run(`dome 3 $ --face ${wall}`)).rejects.toThrow(/Only a flat face/);
    });
    it('gives the new surface a name that a later step can use, and follows the body', async () => {
      const p = part(rod); await p.run('dome 3 $ --face top'); const ball = p.faces().find(f => f.surface === 'sphere')!;
      expect(ball.name).toContain(':go(');
      const inner = (p.doc().nodes[p.root()] as Feature).source; await p.run('chamfer 1 $ --face bottom'); const one = p.volume();
      p.session.transform([{ id: inner, transform: { ...p.doc().nodes[inner].transform, scale: [1, 1, 2] } }]); await p.run('recompute exact all');
      expect(p.volume()).toBeCloseTo(one + Math.PI * 2000, 3);
    });
  });

  describe('split face', () => {
    const names = (p: ReturnType<typeof part>) => { const all = p.tops().map(f => f.name); return { inner: all.find(n => n.includes(':go('))!, rest: all.find(n => !n.includes(':go('))! }; };
    it('splits along a plane measured from a side, without changing the body', async () => {
      const p = part(); await p.run('split-face $ --face top --by right --distance 20');
      expect(p.volume()).toBeCloseTo(24000, 6); expect(p.faces()).toHaveLength(7); expect(new Set(p.tops().map(f => f.name)).size).toBe(2);
      expect(p.doc().version).toBe(DOME_SPLIT_DOCUMENT_VERSION);
    });
    it('pulls or pushes one piece alone', async () => {
      for (const by of [3, -3]) for (const which of ['inner', 'rest'] as const) {
        // The normal of the plane points into the body: the inner piece is the one away from the side, 40 mm wide.
        const p = part(); await p.run('split-face $ --face top --by right --distance 20'); const area = which === 'inner' ? 1600 : 800;
        await p.run(`offset-face ${by} $ --face ${names(p)[which]}`); expect(p.volume()).toBeCloseTo(24000 + by * area, 4);
      }
    });
    it('pulls both pieces together as before the split', async () => {
      const p = part(); await p.run('split-face $ --face top --by right --distance 20'); const { inner, rest } = names(p);
      await p.run(`offset-face 2 $ --face ${inner} --face ${rest}`); expect(p.volume()).toBeCloseTo(28800, 4);
    });
    it('refuses to push a piece through the body', async () => {
      const p = part(); await p.run('split-face $ --face top --by right --distance 20'); await expect(p.run(`offset-face -12 $ --face ${names(p).inner}`)).rejects.toThrow(/through the body/);
    });
    it('splits along a sketch; the piece can become a dome', async () => {
      const p = part(); await p.run('face-sketch split $ --face top --circle 16 --at 5,3'); expect(p.volume()).toBeCloseTo(24000, 6); expect(p.tops()).toHaveLength(2);
      await p.run(`dome 3 $ --face ${names(p).inner}`); expect(p.volume()).toBeCloseTo(24000 + cap(8, 3), 3);
    });
    it('follows the sketch and the body, and keeps later steps on their piece', async () => {
      const p = part(); await p.run('face-sketch split $ --face top --rect 20x10'); const split = p.root(); await p.run(`offset-face 4 $ --face ${names(p).inner}`);
      expect(p.volume()).toBeCloseTo(24800, 4); const node = p.doc().nodes[split] as Feature, box = node.source;
      p.session.transform([{ id: box, transform: { ...p.doc().nodes[box].transform, scale: [1, 1, 2] } }]); await p.run('recompute exact all'); expect(p.volume()).toBeCloseTo(48800, 4);
      await p.run('fillet 1 $ --face bottom'); expect(p.volume()).toBeLessThan(48800); expect(p.volume()).toBeGreaterThan(48700);
    });
    it('splits curved faces, several at once and a ball', async () => {
      const r = part(rod), wall = r.faces().find(f => f.surface === 'cylinder')!.name; await r.run(`split-face $ --face ${wall} --by bottom --distance 8`);
      const walls = r.faces().filter(f => f.surface === 'cylinder'); expect(walls).toHaveLength(2); expect(r.volume()).toBeCloseTo(2000 * Math.PI, 4);
      const p = part(); await p.run('split-face $ --face top --face bottom --face front --by right --distance 20'); expect(p.faces()).toHaveLength(9); expect(p.volume()).toBeCloseTo(24000, 6);
      const b = part(s => s.add({ kind: 'sphere', radius: 10, segments: 48 })), ball = b.faces()[0].name;
      b.session.withKernel(exactKernelIdentity, () => b.session.addExactFeatures([{ source: b.root(), settings: { operation: 'split-faces', size: 0, faces: [{ face: ball }], neutral: { origin: [0, 0, 3], normal: [0, 0, 1] } } }]));
      await b.run('recompute exact all'); expect(b.faces()).toHaveLength(2); expect(b.volume()).toBeCloseTo(4000 * Math.PI / 3, 3);
    });
    it('can split a piece again', async () => {
      const p = part(); await p.run('split-face $ --face top --by right --distance 20'); await p.run(`split-face $ --face ${names(p).rest} --by front --distance 10`);
      expect(p.tops()).toHaveLength(3); expect(new Set(p.tops().map(f => f.name)).size).toBe(3); expect(p.volume()).toBeCloseTo(24000, 6);
    });
    it('lists the seams for the view, where the surface has no crease, and saves them', async () => {
      const p = part(); await p.run('split-face $ --face top --by right --distance 20');
      const shown = () => { const node = p.doc().nodes[p.root()] as Feature; return node.display!; };
      const seams = shown().seams!, line = seams.find(points => points.every((v, i) => i % 3 !== 0 || Math.abs(v - 10) < 1e-6));
      expect(line, JSON.stringify(seams)).toBeDefined(); expect(line!.filter((_, i) => i % 3 === 2).every(z => Math.abs(z - 10) < 1e-6)).toBe(true);
      const saved = serializeDocument(p.doc()), again = parseDocument(saved); expect((again.nodes[p.root()] as Feature).display!.seams).toEqual(seams);
      expect(() => parseDocument(saved.replace(/"seams": \[/, '"seams": [[1, 2],'))).toThrow();
      // A later step on the body keeps them; a body that was never split has none.
      await p.run('fillet 1 $ --face 0,0,-1'); expect(shown().seams?.length).toBeGreaterThan(0);
      const plain = part(); await plain.run('dome 3 $ --face top'); expect((plain.doc().nodes[plain.root()] as Feature).display!.seams).toBeUndefined();
    });
    it('stays through later steps that would join the pieces again: rounds, bevels, hollowing, holes and unions', async () => {
      const pieces = (p: ReturnType<typeof part>) => p.tops().map(f => f.name.includes(':go(')).sort();
      for (const step of ['fillet 1 $ --face 0,0,-1', 'fillet 1 $ --face 0,0,1', 'chamfer 1 $ --face 0,0,-1', 'fillet 2 $', 'shell 1 $ --open 0,0,-1', 'shell 1 $ --open 0,0,1']) {
        const plain = part(); await plain.run(step); const p = part(); await p.run('split-face $ --face top --by right --distance 20'); await p.run(step);
        expect(p.volume(), step).toBeCloseTo(plain.volume(), 5); if (step.endsWith('open 0,0,1')) continue;
        expect(pieces(p), step).toEqual([false, true]);
        if (step.startsWith('shell')) continue; // Its inner walls carry the names of the outer ones.
        // The piece can still be pulled alone.
        const before = p.volume(); await p.run(`offset-face 2 $ --face ${p.tops().find(f => f.name.includes(':go('))!.name}`); expect(p.volume() - before, step).toBeGreaterThan(1000); expect(p.volume() - before, step).toBeLessThan(3201);
      }
      for (const operation of ['subtract', 'union'] as const) {
        const p = part(); await p.run('split-face $ --face top --by right --distance 20'); const id = p.root();
        // Across the seam at x = 10.
        const pin = p.session.add({ kind: 'box', size: [8, 8, 30] }, place([10, 0, 5])); p.session.combine(operation, [id, pin]);
        const level = p.tops().filter(f => Math.abs(f.point[2] - 10) < 1e-6); expect(level.map(f => f.name.includes(':go(')).sort(), operation).toEqual([false, true]);
        expect(p.volume(), operation).toBeCloseTo(operation === 'subtract' ? 24000 - 640 : 24000 + 1280, 5);
      }
    });
    it('says so when the cut misses the face', async () => {
      const p = part(), saved = serializeDocument(p.doc());
      await expect(p.run('split-face $ --face top --by right --distance 70')).rejects.toThrow(/does not run across/); await expect(p.run('split-face $ --face top --by bottom --distance 5')).rejects.toThrow(/does not run across/);
      await expect(p.run('face-sketch split $ --face top --circle 4 --at 50,0')).rejects.toThrow(/does not run across/); expect(serializeDocument(p.doc())).toBe(saved);
    });
    it('leaves faces in one plane that no split made to the kernel, as before', async () => {
      const slot: Add = s => s.combine('subtract', [s.add({ kind: 'box', size: [60, 40, 10] }, place([0, 0, 5])), s.add({ kind: 'box', size: [10, 60, 6] }, place([0, 0, 10]))]);
      const p = part(slot), before = p.volume(); await p.run('offset-face 2 $ --face top'); expect(p.volume()).toBeCloseTo(before + 2 * 50 * 40, 4);
    });
  });

  it('is kept by saving, and refused in an older document or with settings of other steps', async () => {
    const p = part(); await p.run('dome 5 $ --face top'); await p.run('split-face $ --face front --by right --distance 20');
    const text = serializeDocument(p.doc()); expect(serializeDocument(parseDocument(text))).toBe(text);
    expect(() => parseDocument(JSON.stringify({ ...JSON.parse(text), version: 108 }))).toThrow();
    const base = { id: 'x', kind: 'exact-feature', featureVersion: 1, source: 'y' } as const, evaluate = (settings: Partial<ExactFeatureSettings>) => () => evaluateExactFeature({ ...base, ...settings } as never, {});
    expect(evaluate({ operation: 'dome-faces', size: 2 })).toThrow(); expect(evaluate({ operation: 'dome-faces', size: 2, faces: [{ faceNormal: [0, 0, 1] }], neutral: { faceNormal: [0, 0, 1] } })).toThrow(/only flat faces and a height/);
    expect(evaluate({ operation: 'split-faces', size: 2, faces: [{ faceNormal: [0, 0, 1] }] })).toThrow(/measured from/); expect(evaluate({ operation: 'mark', size: 0 })).toThrow();
  });
});
