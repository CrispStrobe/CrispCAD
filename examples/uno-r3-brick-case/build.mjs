// SPDX-License-Identifier: BSD-3-Clause
// Build and check the UNO R3 case with CrispCAD itself:
//   npm run build:packages && node examples/uno-r3-brick-case/build.mjs --out <folder>
// Writes STL, 3MF, projects, views and checks.json; exits 1 if a check fails. --check only
// tests the fit and writes nothing.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileCode, createCadSession, starterProfiles } from '@brickwright/cad-core';
import { createGeometryKernel, checkModelLibrarySTL } from '@brickwright/cad-geometry';
import { createCodeHost } from '../../apps/mcp/host.mjs';
import { unoReference } from './reference.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
// The printer the parts are made for (fits by name, P28): its profile gives the stud, socket and pin bore diameters; the
// scripts name the fits and need no change for another printer. --printer generic-pla builds with the assumed values.
const printerFlag = process.argv.indexOf('--printer'), printer = printerFlag < 0 ? 'bambu-a1-pla' : process.argv[printerFlag + 1];
/** Makes the printer profile active in a project (once). */
const usePrinter = async host => { const model = await host.call('cad_run_commands', { commands: 'printer list', expectedRevision: (await host.call('cad_get_model')).revision });
  if (!/\(active\)/.test(JSON.stringify(model))) await host.call('cad_run_commands', { commands: `printer add "${starterProfiles('').find(p => p.id === printer)?.name ?? printer}" from ${printer}`, expectedRevision: (await host.call('cad_get_model')).revision }); };
const flag = process.argv.indexOf('--out'), out = resolve(flag < 0 ? join(root, 'output/uno-r3-brick-case') : process.argv[flag + 1]);
const LID_Z = 19.2, LID_TOP = 22.4;
const source = Object.fromEntries(await Promise.all(['base', 'lid'].map(async k => [k, await readFile(join(here, `${k}.cadcode`), 'utf8')])));
const program = text => ({ version: 1, language: 'brickwright-cad-script', source: text, parameters: {} });
const value = key => Object.fromEntries(Object.entries(compileCode(program(source[key])).values).map(([k, v]) => [k, typeof v === 'number' ? v : v.value]));
const base = value('base'), lid = value('lid');
if (base.board_fit !== lid.board_fit) throw new Error('base and lid disagree on board_fit');
const pose = { x: 7.9 + base.board_fit, y: 9.33, bottom: 3.2 + base.board_clearance, lidTop: LID_TOP };
const { parts, access } = unoReference(pose);

// Fit: every pair that must stay apart, on solids evaluated together.
const kernel = await createGeometryKernel({ wasmBinary: await readFile(join(root, 'node_modules/manifold-3d/manifold.wasm')) });
const session = createCadSession(), ids = {};
const placedLid = source.lid.replace('subtract(union(body,studs),', `move([0,0,${LID_Z}],subtract(union(body,studs),`).replace(/labels\)\);\s*$/, 'labels)));\n');
for (const [key, text] of [['base', source.base], ['lid', placedLid], ...Object.entries({ ...parts, ...access }).map(([k, s]) => [k, `return ${s};`])]) ids[key] = session.addCode(program(text), key);
const bodies = kernel.evaluate(session.state.document).bodies, body = key => bodies.find(b => b.id === ids[key]);
const collisions = [];
for (const printed of ['base', 'lid']) for (const other of Object.keys({ ...parts, ...access }))
  for (const hit of kernel.interference([body(printed), body(other)], { minVolumeMm3: 0.01 }).interfering) collisions.push({ printed, other, volumeMm3: hit.volumeMm3, boundsMm: hit.boundsMm });
for (const hit of kernel.interference([body('base'), body('lid')], { minVolumeMm3: 0.01 }).interfering) collisions.push({ printed: 'base', other: 'lid', volumeMm3: hit.volumeMm3, boundsMm: hit.boundsMm });
// Lateral play: the board moves a little in every direction, and no more than the rib gap.
const pcb = body('pcb'), play = {};
for (const [name, dx, dy] of [['+x', 1, 0], ['-x', -1, 0], ['+y', 0, 1], ['-y', 0, -1]]) {
  const blocked = d => kernel.interference([body('base'), { ...pcb, positions: pcb.positions.map((v, i) => v + (i % 3 === 0 ? dx * d : i % 3 === 1 ? dy * d : 0.02)),
    bounds: { min: pcb.bounds.min.map((v, i) => v + [dx * d, dy * d, 0.02][i]), max: pcb.bounds.max.map((v, i) => v + [dx * d, dy * d, 0.02][i]) } }], { minVolumeMm3: 1e-4 }).interfering.length > 0;
  let d = 0; while (d < 2 && !blocked(d + 0.05)) d += 0.05;
  play[name] = Number(d.toFixed(2));
}
session.dispose();
const loose = Object.entries(play).filter(([, d]) => d < 0.1 || d > base.board_fit + 0.05).map(([k, d]) => `board play ${k} is ${d} mm`);
if (process.argv.includes('--check')) {
  console.log(JSON.stringify({ collisions, play }));
  process.exit(collisions.length || loose.length ? 1 : 0);
}

await mkdir(out, { recursive: true });
const write = (name, data) => writeFile(join(out, name), data), checks = { printer, parameters: { base, lid }, pose, collisions, boardPlayMm: play, parts: {} };
for (const key of ['base', 'lid']) {
  const host = await createCodeHost({ project: join(out, `uno-r3-case-${key}.bcad`), outputLimitBytes: 2 ** 28 });
  try {
    await usePrinter(host);
    const existing = (await host.call('cad_get_model')).objects[0], { revision } = await host.call('cad_get_model');
    if (existing) await host.call('cad_update_code_object', { objectId: existing.id, source: source[key], parameters: {}, expectedRevision: revision });
    else await host.call('cad_create_code_object', { source: source[key], name: `UNO R3 case ${key}`, expectedRevision: revision });
    const stl = await host.call('cad_export_stl'), bytes = Buffer.from(stl.base64, 'base64');
    await write(`uno-r3-case-${key}.stl`, bytes);
    const threemf = await host.call('cad_export_3mf'); await write(`uno-r3-case-${key}.3mf`, Buffer.from(threemf.base64, 'base64'));
    const strict = await checkModelLibrarySTL(bytes, { toMillimetresZUp: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], checkedOn: '2026-12-14', maxExtentMm: 160 });
    const print = await host.call('cad_check_printability', { bedXMm: 220, bedYMm: 220, bedZMm: 250 }), b = print.bodies[0];
    const size = (await host.call('cad_inspect', {})).bodies[0];
    checks.parts[key] = { sizeMm: size.sizeMm, volumeMm3: size.volumeMm3, stl: strict.checks, meshIssues: stl.meshIssues ?? [], unsupportedAreaMm2: b.current.unsupportedAreaMm2, thinnestMm: b.minWall.thinnestMm, issues: print.issues };
    for (const image of (await host.call('cad_render', { views: ['iso', 'top'], size: 1024 })).images) await write(`${key}-${image.view}.png`, Buffer.from(image.data, 'base64'));
  } finally { await host.dispose(); }
}
for (const key of ['studs', 'pins', 'sockets']) {
  const host = await createCodeHost({ outputLimitBytes: 2 ** 28 });
  try {
    await host.call('cad_create_code_object', { source: await readFile(join(here, `coupon-${key}.cadcode`), 'utf8'), name: `Coupon ${key}`, expectedRevision: (await host.call('cad_get_model')).revision });
    const stl = await host.call('cad_export_stl'); if (stl.meshIssues) throw new Error(stl.warning);
    await write(`coupon-${key}.stl`, Buffer.from(stl.base64, 'base64'));
  } finally { await host.dispose(); }
}
// The assembled scene, for looking at (not for printing).
const COLORS = { base: '#e4a42c', lid: '#348faa', pcb: '#008d96', usb: '#abb7c3', dc_jack: '#303843', reset: '#b9bec5' };
const scenes = { open: ['base'], closed: ['base', 'lid'] };
const failed = [];
for (const [name, printed] of Object.entries(scenes)) {
  const host = await createCodeHost({ project: join(out, `uno-r3-case-${name}.bcad`), outputLimitBytes: 2 ** 28 });
  try {
    const fresh = !(await host.call('cad_get_model')).objects.length;
    await usePrinter(host);
    if (fresh) for (const key of [...printed, ...Object.keys(parts)]) {
      const { revision } = await host.call('cad_get_model');
      const { objectId } = await host.call('cad_create_code_object', { source: key === 'base' ? source.base : key === 'lid' ? placedLid : `return ${parts[key]};`, name: printed.includes(key) ? key : `reference ${key}`, expectedRevision: revision });
      await host.call('cad_run_commands', { commands: `color ${objectId} ${COLORS[key] ?? (key.startsWith('screw') ? '#c4cad1' : '#252e38')}`, expectedRevision: (await host.call('cad_get_model')).revision });
    }
    // One design parameter each moves the printed parts and the board together (Parameters panel).
    const named = Object.fromEntries((await host.call('cad_get_model')).objects.map(o => [o.name, o.id])), drive = [`param board_fit ${base.board_fit} mm`, `param board_clearance ${base.board_clearance} mm`];
    for (const key of printed) drive.push(`param drive ${named[key]} board_fit board_fit`);
    drive.push(`param drive ${named.base} board_clearance board_clearance`);
    for (const [n, id] of Object.entries(named)) if (n.startsWith('reference ')) drive.push(`param drive ${id} positionX "board_fit - ${base.board_fit} mm"`, `param drive ${id} positionZ "board_clearance - ${base.board_clearance} mm"`);
    await host.call('cad_run_commands', { commands: drive.join('\n'), expectedRevision: (await host.call('cad_get_model')).revision });
    // Requirements kept in the project (document version 65): the outline that fits 11 x 9 studs, and the board's play sideways, as
    // the --check above demands it (at least 0.1 mm, at most board_fit + 0.05 mm). The board rests on the posts: a plain gap would be 0.
    const kept = await host.call('cad_run_commands', { commands: (fresh ? [`require size x max 88 ${named.base} --note "11 studs"`, `require size y max 72 ${named.base} --note "9 studs"`,
      `require clearance ${named['reference pcb']} ${named.base} sideways min 0.1 --note "the board moves a little"`,
      `require clearance ${named['reference pcb']} ${named.base} sideways max ${Number((base.board_fit + 0.05).toFixed(3))} --note "and no more than the rib gap"`] : ['require check']).join('\n'),
      expectedRevision: (await host.call('cad_get_model')).revision });
    // A new project reports them in the answer of the change; an existing one lists them as text (require check).
    checks.requirements ??= {}; checks.requirements[name] = kept.requirements?.results.map(r => ({ text: r.text, ok: r.ok, measured: r.measured, basis: r.basis })) ?? JSON.stringify(kept.results ?? kept.output ?? '');
    if (kept.requirements?.broken) failed.push(...kept.requirements.results.filter(r => r.ok === false).map(r => `${name}: ${r.message}`));
    for (const image of (await host.call('cad_render', { views: ['iso', 'top', 'front', 'left'].filter(v => v !== 'left'), size: 1024 })).images) await write(`${name}-${image.view}.png`, Buffer.from(image.data, 'base64'));
  } finally { await host.dispose(); }
}
await write('checks.json', JSON.stringify(checks, null, 2) + '\n');
failed.push(...loose, ...collisions.map(c => `${c.printed} touches ${c.other}: ${c.volumeMm3.toFixed(3)} mm³ at ${JSON.stringify(c.boundsMm)}`),
  ...Object.entries(checks.parts).flatMap(([k, p]) => [...Object.entries(p.stl).filter(([, v]) => v !== 'pass').map(([c]) => `${k}: STL ${c}`), ...(p.unsupportedAreaMm2 ? [`${k}: ${p.unsupportedAreaMm2} mm² unsupported`] : [])]));
console.log(JSON.stringify({ out, boardPlayMm: play, parts: checks.parts }, null, 1));
console.log(failed.length ? `FAILED\n${failed.join('\n')}` : 'All fit and mesh checks passed.');
process.exitCode = failed.length ? 1 : 0;
