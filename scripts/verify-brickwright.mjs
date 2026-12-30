// Read-only integration proof against a separate real Brickwright checkout.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { attachCadProject, extractCadProject } from '@brickwright/cad-brickwright';
import { CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION, CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION, REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION, MATE_CONNECTOR_DOCUMENT_VERSION, DRAWING_DETAIL_DOCUMENT_VERSION, planMateMotion, applyMotion, FACE_BOUNDARY_PULL_DOCUMENT_VERSION, POINT_PATTERN_DOCUMENT_VERSION, GRID_PATTERN_DOCUMENT_VERSION, UP_TO_FACE_DOCUMENT_VERSION, FACE_PATH_DOCUMENT_VERSION, PROFILE_LET_AND_TEARDROP_DOCUMENT_VERSION, PRINTABLE_THREAD_DOCUMENT_VERSION, EDGE_LINE_DOCUMENT_VERSION, MOVE_FACES_DOCUMENT_VERSION, REPLACE_FACE_DOCUMENT_VERSION, HOLE_TABLE_DOCUMENT_VERSION, DOME_SPLIT_DOCUMENT_VERSION, PATH_PATTERN_DOCUMENT_VERSION, RING_LOFT_DOCUMENT_VERSION, FACE_LOFT_DOCUMENT_VERSION, FACE_LOOKS_DOCUMENT_VERSION, KEPT_TOOL_DOCUMENT_VERSION, MEETING_CURVES_DOCUMENT_VERSION, SPACE_RULES_DOCUMENT_VERSION, SPACE_CURVE_DOCUMENT_VERSION, OTHER_BODY_EDGES_DOCUMENT_VERSION, behindPlaneSketches, followBody, sketchHome, TEXT_ALONG_DOCUMENT_VERSION, CAD_SCRIPT_REVISION, INSTRUCTIONS_DOCUMENT_VERSION, INSTRUCTIONS_VIEW_DOCUMENT_VERSION, REQUIREMENTS_DOCUMENT_VERSION, REQUIREMENT_DETAILS_DOCUMENT_VERSION, PRINTER_FITS_DOCUMENT_VERSION, JOINT_FITS_DOCUMENT_VERSION, BRICK_FIT_DOCUMENT_VERSION, EDGE_GROUP_DOCUMENT_VERSION, bodyShapeKey, EXACT_DRAWING_DOCUMENT_VERSION, GDT_DRAWING_DOCUMENT_VERSION, SPLIT_DOCUMENT_VERSION, ZONE_GRID_DOCUMENT_VERSION, DIMENSION_SET_DOCUMENT_VERSION, FEATURE_DIMENSION_DOCUMENT_VERSION, DIMENSION_IDENTITY_DOCUMENT_VERSION, FACE_PROVENANCE_DOCUMENT_VERSION, EXACT_DRAFT_DOCUMENT_VERSION, SHEET_METAL_DOCUMENT_VERSION, HEM_DOCUMENT_VERSION, PARTIAL_FLANGE_DOCUMENT_VERSION, CORNER_RELIEF_DOCUMENT_VERSION, BEND_TABLE_DOCUMENT_VERSION, FACE_SKETCH_DOCUMENT_VERSION, SURFACE_DOCUMENT_VERSION, SURFACE_ADVANCED_DOCUMENT_VERSION, EXTENDED_SKETCH_CONSTRAINTS_DOCUMENT_VERSION, FREEFORM_DOCUMENT_VERSION, MASS_OVERRIDE_DOCUMENT_VERSION, JOINT_DRIVE_DOCUMENT_VERSION, COLLISION_PROXY_DOCUMENT_VERSION, COONS_SURFACE_DOCUMENT_VERSION, SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION, DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION, FEATURE_TIMELINE_DOCUMENT_VERSION, VARIABLE_FILLET_DOCUMENT_VERSION, DIRECT_FACE_DOCUMENT_VERSION, OFFSET_FACE_DOCUMENT_VERSION, SWEEP_DOCUMENT_VERSION, HELIX_DOCUMENT_VERSION, SKETCH_MAKERS_DOCUMENT_VERSION, LOFT_DOCUMENT_VERSION, CURVED_SKETCH_DOCUMENT_VERSION, SketchDraft, emptyDrawing, DRAWN_SKETCH_DOCUMENT_VERSION, RIB_DOCUMENT_VERSION, PATH_PROFILE_DOCUMENT_VERSION, boxCage, licenceTerms, exportTerms, DECLARED_LICENCE_DOCUMENT_VERSION, activeRoots, configuredDocument, createCadSession, createCommandRunner, createDocument, drawingSourceFor, explodeOffsets, identityTransform, parseDocument, runStepImport, serializeDocument, staleExactFeatures } from '@brickwright/cad-core';
import { createExactBackend, exactKernelIdentity, runExactRequest } from '@brickwright/cad-exact';
import { createGeometryKernel, sketchLetters } from '@brickwright/cad-geometry';
const root = resolve(process.argv[2] ?? '../local/lite-work');
const require = createRequire(resolve(root, 'package.json')); const JSZip = require('jszip');
const bundle = await import(pathToFileURL(resolve(root, 'overlay/scratch-gui/src/lib/bw-project-bundle.js')));
// CrispWright renamed these functions with the app; the paths inside a project stay the same.
const attachState = bundle.attachCrispwrightState ?? bundle.attachBrickwrightState;
const extractState = bundle.extractCrispwrightState ?? bundle.extractBrickwrightState;
const { SIM_LAB_STORAGE_KEY } = await import(pathToFileURL(resolve(root, 'overlay/scratch-gui/src/lib/bw-sim/model/sim-lab-persist.js')));
const { CAD_STORAGE_KEY } = await import(pathToFileURL(resolve(root, 'overlay/scratch-gui/src/lib/bw-cad-project.js')));
const { readFile } = await import('node:fs/promises');
const ldraw = await readFile(resolve(root, 'overlay/scratch-gui/static/sim-lab/models/driving-base.ldr'), 'utf8');
const saved = new Map([[SIM_LAB_STORAGE_KEY, JSON.stringify({ name: 'Existing brick model', ldraw })]]);
globalThis.localStorage = { get length() { return saved.size; }, key: i => [...saved.keys()][i] ?? null, getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, String(v)), removeItem: k => saved.delete(k) };
globalThis.window = { dispatchEvent() {} }; globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
try {
 const zip = new JSZip(); zip.file('project.json', JSON.stringify({ targets: [{ isStage: true, name: 'Stage', blocks: {}, costumes: [], sounds: [] }], meta: { semver: '3.0.0' } }));
 const base = new Blob([await zip.generateAsync({ type: 'uint8array' })]);
 const existing = new Uint8Array(await (await attachState(base)).arrayBuffer());
 const session = createCadSession(); session.add({ kind: 'box', size: [20, 30, 40] });
 const attached = attachCadProject(existing, session.state.document);
 const original = unzipSync(existing), after = unzipSync(attached);
 for (const [path, bytes] of Object.entries(original)) assert.deepEqual(after[path], bytes);
 assert.equal(serializeDocument(extractCadProject(attached)), session.serialize());
 saved.clear(); const result = await extractState(attached.buffer.slice(attached.byteOffset, attached.byteOffset + attached.byteLength));
 assert.notEqual(result?.outcome, 'refused'); assert.equal(JSON.parse(saved.get(SIM_LAB_STORAGE_KEY)).ldraw, ldraw);
 console.log('PASS: real Brickwright SB3 writer → CAD adapter → real Brickwright loader; brick model and all original entries preserved.');
 // Document version 41 (exact fillet/chamfer/shell): this SDK writes and reads it, and the
 // Brickwright bundle keeps it byte for byte. Brickwright's own CAD editor opens it only after
 // it syncs an SDK with version 41 (docs/INTEGRATION.md).
 const exact = createCadSession(); const block = exact.add({ kind: 'box', size: [20, 30, 10] });
 exact.addExactFeatures([{ source: block, settings: { operation: 'fillet', size: 2, edges: 'all' } }]);
 assert.equal(exact.state.document.version, 41);
 const v41 = attachCadProject(existing, exact.state.document);
 assert.deepEqual(extractCadProject(v41), exact.state.document);
 saved.clear(); const loaded = await extractState(v41.buffer.slice(v41.byteOffset, v41.byteOffset + v41.byteLength));
 assert.notEqual(loaded?.outcome, 'refused'); assert.equal(saved.get(CAD_STORAGE_KEY), exact.serialize());
 assert.deepEqual(parseDocument(saved.get(CAD_STORAGE_KEY)), exact.state.document);
 console.log('PASS: document version 41 (exact features) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 42 (CAD Script revision 2, ruled lofts): the same byte-for-byte path. An
 // older vendored SDK refuses the version instead of triangulating the lofts (docs/INTEGRATION.md).
 const ruled = createCadSession();
 ruled.addCode({ version: CAD_SCRIPT_REVISION, language: 'brickwright-cad-script', parameters: {}, source: 'return loft([[[0,0,0],[20,0,0],[20,20,0],[0,20,0]],[[10,-4,15],[24,10,15],[10,24,15],[-4,10,15]]]);' });
 assert.equal(ruled.state.document.version, 42);
 const v42 = attachCadProject(existing, ruled.state.document);
 assert.deepEqual(extractCadProject(v42), ruled.state.document);
 saved.clear(); const loadedRuled = await extractState(v42.buffer.slice(v42.byteOffset, v42.byteOffset + v42.byteLength));
 assert.notEqual(loadedRuled?.outcome, 'refused'); assert.equal(saved.get(CAD_STORAGE_KEY), ruled.serialize());
 assert.deepEqual(parseDocument(saved.get(CAD_STORAGE_KEY)), ruled.state.document);
 console.log('PASS: document version 42 (ruled lofts) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 43 (CAD Script smoothLoft): the same byte-for-byte path.
 const smooth = createCadSession();
 smooth.addCode({ version: CAD_SCRIPT_REVISION, language: 'brickwright-cad-script', parameters: {}, source: 'return smoothLoft([[[0,0,0],[20,0,0],[20,20,0],[0,20,0]],[[-2,-2,10],[22,-2,10],[22,22,10],[-2,22,10]],[[4,4,25],[16,4,25],[16,16,25],[4,16,25]]]);' });
 assert.equal(smooth.state.document.version, 43);
 const v43 = attachCadProject(existing, smooth.state.document);
 assert.deepEqual(extractCadProject(v43), smooth.state.document);
 saved.clear(); const loadedSmooth = await extractState(v43.buffer.slice(v43.byteOffset, v43.byteOffset + v43.byteLength));
 assert.notEqual(loadedSmooth?.outcome, 'refused'); assert.equal(saved.get(CAD_STORAGE_KEY), smooth.serialize());
 assert.deepEqual(parseDocument(saved.get(CAD_STORAGE_KEY)), smooth.state.document);
 console.log('PASS: document version 43 (smooth lofts) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // The same byte-for-byte path for a document, then a parse with this SDK.
 const roundTrip = async (session, version) => {
  assert.equal(session.state.document.version, version);
  // As saved: a live document may hold properties set to undefined (version 47's hole physics),
  // which no file keeps.
  const expected = parseDocument(session.serialize());
  const sb3 = attachCadProject(existing, session.state.document);
  assert.deepEqual(extractCadProject(sb3), expected);
  saved.clear(); const loadedDoc = await extractState(sb3.buffer.slice(sb3.byteOffset, sb3.byteOffset + sb3.byteLength));
  assert.notEqual(loadedDoc?.outcome, 'refused'); assert.equal(saved.get(CAD_STORAGE_KEY), session.serialize());
  const parsed = parseDocument(saved.get(CAD_STORAGE_KEY)); assert.deepEqual(parsed, expected);
  return parsed;
 };
 const exactBackend = await createExactBackend(); const kernels = [exactKernelIdentity];
 const host = { run: async request => runExactRequest(exactBackend, request) };
 // Document version 44 (exact fillet of chosen edges): the edges are recorded as stable
 // references (the two faces each edge bounds), resolved again on the loaded document.
 const chosen = createCadSession(undefined, { kernels });
 chosen.add({ kind: 'box', size: [20, 30, 10] }, { name: 'Block', transform: { ...identityTransform(), position: [0, 0, 5] } });
 const filleted = await createCommandRunner(chosen, { exact: host }).runAsync('fillet 1 Block edges 1 4');
 assert.equal(filleted.edited, true);
 const chosenNode = chosen.state.document.nodes[chosen.state.document.roots[0]];
 assert.equal(chosenNode.kind, 'exact-feature'); assert.equal(chosenNode.edges?.references?.length, 2);
 const v44 = await roundTrip(chosen, 44);
 assert.deepEqual(staleExactFeatures(v44), []);
 const reloaded = createCadSession(v44, { kernels });
 // The references resolve on the loaded document's B-rep: the kernel rebuilds the fillet.
 const relisted = await createCommandRunner(reloaded, { exact: host }).runAsync(`edges ${v44.roots[0]}`);
 assert.equal(relisted.edited, false); assert.match(relisted.output, /Fillet of Block \(.+\): \d+ edges/);
 console.log('PASS: document version 44 (fillet of chosen edges, stable edge references) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 45 (STEP import as exact bodies): the B-rep and the kernel's display mesh are
 // stored, so the loaded document opens and displays with Manifold alone, without the kernel.
 const part = createCadSession(); part.add({ kind: 'box', size: [20, 30, 40] }, { name: 'Part' });
 const { step } = exactBackend.exportStep(part.state.document);
 const stepSession = createCadSession(undefined, { kernels });
 const stepImport = await runStepImport(stepSession, host, { name: 'part.step', bytes: new TextEncoder().encode(step) });
 assert.equal(stepImport.ids.length, 1);
 assert.equal(stepSession.state.document.nodes[stepSession.state.document.roots[0]].kind, 'exact-body');
 const v45 = await roundTrip(stepSession, 45);
 const manifold = await createGeometryKernel({ wasmBinary: await readFile(new URL('../node_modules/manifold-3d/manifold.wasm', import.meta.url)) });
 const withoutKernel = createCadSession(v45); assert.deepEqual(withoutKernel.state.document, v45);
 const shown = manifold.evaluate(v45).bodies; assert.equal(shown.length, 1);
 assert.ok(Math.abs(shown[0].volume - 24000) / 24000 < 1e-6, `exact body displays ${shown[0].volume} mm³, expected 24000`);
 withoutKernel.dispose?.();
 console.log('PASS: document version 45 (STEP import as exact bodies) survives the real Brickwright SB3 writer and loader unchanged, parses with this SDK and opens without the kernel (Manifold displays 24000 mm³).');
 // Document version 46 (CAD Script loft pairing "closest"): the same byte-for-byte path.
 const paired = createCadSession();
 paired.addCode({ version: CAD_SCRIPT_REVISION, language: 'brickwright-cad-script', parameters: {}, source: 'return loft([[[0,0,0],[20,0,0],[20,20,0],[0,20,0]],[[20,20,15],[0,20,15],[0,0,15],[20,0,15]]], {pairing: "closest"});' });
 await roundTrip(paired, 46);
 console.log('PASS: document version 46 (loft pairing "closest") survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 47 (standard holes): a counterbored through hole in a plate, the same path,
 // then displayed by Manifold from the loaded document.
 const drilled = createCadSession();
 drilled.add({ kind: 'box', size: [30, 30, 10] }, { name: 'Plate', transform: { ...identityTransform(), position: [0, 0, 5] } });
 createCommandRunner(drilled).run('hole counterbore M4 through 10 at 0,0,10 in Plate');
 const v47 = await roundTrip(drilled, 47);
 assert.ok(Object.values(v47.nodes).some(node => node.kind === 'hole'), 'a hole node');
 const drilledVolume = manifold.evaluate(v47).bodies[0].volume;
 assert.ok(drilledVolume > 8000 && drilledVolume < 9000, `drilled plate ${drilledVolume} mm³`);
 console.log(`PASS: document version 47 (standard holes) survives the real Brickwright SB3 writer and loader unchanged, parses with this SDK and displays (${drilledVolume.toFixed(1)} mm³).`);
 // Document version 48 (exact drawing sheet settings): an assembly sheet of the drilled plate that
 // keeps "Exact edges (B-rep)" and automatic dimensions; the loaded sheet still has both.
 const sheeted = createCadSession(v47);
 const sheetId = sheeted.saveDrawingSheet({ title: 'Plate', source: { kind: 'assembly' }, scale: '1:1', hiddenLines: true, exactEdges: true, autoDimensions: true });
 assert.equal(EXACT_DRAWING_DOCUMENT_VERSION, 48);
 const v48 = await roundTrip(sheeted, 48);
 assert.deepEqual(v48.drawings?.map(sheet => [sheet.id, sheet.exactEdges, sheet.autoDimensions]), [[sheetId, true, true]]);
 assert.ok(Math.abs(manifold.evaluate(v48).bodies[0].volume - drilledVolume) < 1e-6, 'the sheet does not change the model');
 console.log('PASS: document version 48 (exact drawing sheet: exact edges and automatic dimensions) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 49 (split by plane): both sides of a 30 x 30 x 10 block cut at z = 4 are split
 // nodes on the same source; the loaded document displays them with Manifold and the exact kernel
 // measures them.
 const cut = createCadSession();
 const slab = cut.add({ kind: 'box', size: [30, 30, 10] }, { name: 'Slab', transform: { ...identityTransform(), position: [0, 0, 5] } });
 const sides = cut.splitBody(slab, { normal: [0, 0, 1], offset: 4 });
 assert.equal(SPLIT_DOCUMENT_VERSION, 49); assert.equal(sides.length, 2);
 const v49 = await roundTrip(cut, 49);
 assert.deepEqual(v49.roots, sides); assert.ok(sides.every(id => v49.nodes[id].kind === 'split' && v49.nodes[id].source === slab));
 const halves = manifold.evaluate(v49).bodies.map(body => body.volume), exactHalves = exactBackend.measure(v49).bodies.map(body => body.volume);
 for (const [shown, expected] of [[halves, [5400, 3600]], [exactHalves, [5400, 3600]]]) shown.forEach((volume, i) => assert.ok(Math.abs(volume - expected[i]) < 1e-6, `split side ${i}: ${volume} mm³, expected ${expected[i]}`));
 console.log('PASS: document version 49 (split by plane) survives the real Brickwright SB3 writer and loader unchanged, parses with this SDK and displays both sides (Manifold and exact: 5400 + 3600 mm³).');
 // Document version 50 (assembly block): a nested group, an exploded view, two configurations and a
 // suppressed body, plus an assembly sheet drawn in the exploded view. The loaded document keeps the
 // block, leaves the suppressed body out of the model, and switches configurations.
 const bench = createCadSession();
 bench.setParametric({ version: 1, parameters: { width: { expression: '10 mm', unit: 'mm' } }, bindings: [] });
 const baseBox = bench.add({ kind: 'box', size: [10, 10, 10] }, { name: 'Base', transform: { ...identityTransform(), position: [0, 0, 5] } });
 const lid = bench.add({ kind: 'box', size: [10, 10, 10] }, { name: 'Lid', transform: { ...identityTransform(), position: [0, 0, 15] } });
 const pin = bench.add({ kind: 'cylinder', radius: 2, height: 10, segments: 48 }, { name: 'Pin', transform: { ...identityTransform(), position: [20, 0, 5] } });
 bench.setParametric({ ...bench.state.document.parametric, bindings: [{ nodeId: baseBox, property: 'width', expression: 'width' }] });
 const housing = bench.groupBodies('Housing', [baseBox, lid]); const hardware = bench.groupBodies('Hardware', [pin], { parent: housing });
 const assemblyHost = { bounds: async doc => manifold.evaluate(doc).bodies.map(body => ({ id: body.id, bounds: body.bounds })) };
 const benchRunner = createCommandRunner(bench, { assembly: assemblyHost });
 await benchRunner.runAsync('explode auto axis +z spacing 12 group Housing');
 const viewId = bench.state.document.assembly.views[0].id;
 bench.saveDrawingSheet({ title: 'Exploded', source: { kind: 'assembly' }, scale: '1:1', hiddenLines: false, explode: { view: viewId, factor: 1 } });
 benchRunner.run('config save Narrow');
 bench.setParametric({ ...bench.state.document.parametric, parameters: { width: { expression: '25 mm', unit: 'mm' } } });
 benchRunner.run('suppress Pin'); benchRunner.run('config save "Wide, no pin"');
 const v50 = await roundTrip(bench, 50);
 assert.deepEqual(v50.assembly, bench.state.document.assembly);
 assert.deepEqual(v50.assembly.groups.map(group => [group.id, group.name, group.members, group.parent]), [[housing, 'Housing', [baseBox, lid], undefined], [hardware, 'Hardware', [pin], housing]]);
 assert.deepEqual(v50.assembly.suppressed, [pin]); assert.deepEqual(activeRoots(v50), [baseBox, lid]);
 assert.deepEqual(configuredDocument(v50).roots, [baseBox, lid]);
 assert.deepEqual(v50.assembly.configurations.map(config => config.name), ['Narrow', 'Wide, no pin']);
 assert.deepEqual(v50.drawings?.[0].explode, { view: viewId, factor: 1 });
 const offsets = explodeOffsets(v50, viewId, 1); assert.ok(offsets.size > 0 && [...offsets.values()].every(offset => offset[0] === 0 && offset[1] === 0 && offset[2] > 0), 'exploded along +z');
 const shownBench = manifold.evaluate(v50).bodies; assert.deepEqual(shownBench.map(body => body.id), [baseBox, lid]);
 assert.ok(Math.abs(shownBench[0].volume - 2500) < 1e-6, `wide base ${shownBench[0].volume} mm³`);
 const reopened = createCadSession(v50); createCommandRunner(reopened).run('config use Narrow');
 assert.deepEqual(activeRoots(reopened.state.document), [baseBox, lid, pin]);
 assert.ok(Math.abs(manifold.evaluate(reopened.state.document).bodies[0].volume - 1000) < 1e-6, 'narrow base');
 console.log(`PASS: document version 50 (assembly: 2 nested groups, an exploded view with ${offsets.size} moved items and a sheet drawn in it, 2 configurations, 1 suppressed body) survives the real Brickwright SB3 writer and loader unchanged, parses with this SDK, leaves the suppressed body out and switches configurations.`);
 // Document version 51 (linked instances and mates): two linked instances of a bracket and a plate
 // with a bore; a coincident mate puts instance 1 on the plate and a concentric mate puts a pin in
 // the bore. The loaded document keeps one definition of the bracket (its instances follow an edit
 // of it), the exact kernel measures the instances like their part, and the mates still hold.
 const rig = createCadSession(createDocument('Rig'), { kernels }), exactHost = { run: async request => runExactRequest(exactBackend, request) };
 const plateBox = rig.add({ kind: 'box', size: [40, 40, 10] }, { name: 'Plate', transform: { ...identityTransform(), position: [0, 0, 5] } });
 const bore = rig.add({ kind: 'cylinder', radius: 3, height: 20, segments: 48 }, { name: 'Bore', transform: { ...identityTransform(), position: [10, 10, 5] } });
 rig.combine('subtract', [plateBox, bore]); const plate = rig.state.document.roots[0];
 const bracket = rig.add({ kind: 'box', size: [20, 10, 5] }, { name: 'Bracket', transform: { ...identityTransform(), position: [60, 0, 2.5] } });
 const rod = rig.add({ kind: 'cylinder', radius: 3, height: 16, segments: 48 }, { name: 'Rod', transform: { ...identityTransform(), position: [-50, 0, 8], rotation: [40, 0, 0] } });
 const rigRunner = createCommandRunner(rig, { exact: exactHost });
 rigRunner.run('instance Bracket count 2 step 0,30,0 rotate 0,0,90');
 const [firstCopy, secondCopy] = rig.state.document.roots.filter(id => rig.state.document.nodes[id].kind === 'instance');
 const faceOf = async (id, test) => { const r = await exactHost.run({ operation: 'faces', document: rig.state.document, bodies: [id] }); return r.bodies[0].faces.findIndex(test) + 1; };
 const up = f => f.surface === 'plane' && Math.abs(f.normal[2] - 1) < 1e-9, down = f => f.surface === 'plane' && Math.abs(f.normal[2] + 1) < 1e-9, round = f => f.surface === 'cylinder';
 await rigRunner.runAsync(`mate coincident ${plate} ${await faceOf(plate, up)} ${firstCopy} ${await faceOf(firstCopy, down)}`);
 await rigRunner.runAsync(`mate concentric ${plate} ${await faceOf(plate, round)} ${rod} ${await faceOf(rod, round)}`);
 const v51 = await roundTrip(rig, 51);
 assert.deepEqual(v51.assembly.mates, rig.state.document.assembly.mates); assert.equal(v51.assembly.mates.length, 2);
 assert.equal(Object.values(v51.nodes).filter(node => node.kind === 'box' && node.name === 'Bracket').length, 1, 'one definition of the bracket');
 assert.deepEqual([firstCopy, secondCopy].map(id => [v51.nodes[id].kind, v51.nodes[id].source]), [['instance', bracket], ['instance', bracket]]);
 const shownRig = new Map(manifold.evaluate(v51).bodies.map(body => [body.id, body]));
 assert.ok(Math.abs(shownRig.get(firstCopy).bounds.min[2] - 10) < 1e-6, `instance 1 sits on the plate (${shownRig.get(firstCopy).bounds.min[2]})`);
 const rodBox = shownRig.get(rod).bounds; assert.ok(Math.abs((rodBox.min[0] + rodBox.max[0]) / 2 - 10) < 1e-5 && Math.abs((rodBox.min[1] + rodBox.max[1]) / 2 - 10) < 1e-5, 'the rod is in the bore');
 const exactRig = exactBackend.measure(v51, [bracket, firstCopy, secondCopy]).bodies.map(body => body.volume);
 assert.ok(exactRig.every(volume => Math.abs(volume - 1000) < 1e-6), `exact volumes ${exactRig}`);
 const reopenedRig = createCadSession(v51, { kernels }); reopenedRig.update(bracket, { size: [20, 10, 8] });
 assert.ok([firstCopy, secondCopy].every(id => Math.abs(manifold.evaluate(reopenedRig.state.document).bodies.find(body => body.id === id).volume - 1600) < 1e-6), 'instances follow the edited part');
 assert.match((await createCommandRunner(createCadSession(v51, { kernels }), { exact: exactHost }).runAsync('mate solve').catch(error => ({ output: error.message }))).output, /2 mates hold; 0 bodies moved/);
 console.log('PASS: document version 51 (2 linked instances of one part, a coincident and a concentric mate) survives the real Brickwright SB3 writer and loader unchanged, parses with this SDK, measures the instances exactly like their part, follows an edit of the part and keeps the mates satisfied.');
 // Document version 52 (datums and tolerances on an exact sheet): datum A on the drilled plate's top
 // face, datum B on the counterbore's bore, a flatness frame on A and a position frame Ø0.1 (M) to A
 // and B, attached by stable face names from the exact kernel's drawing data; the loaded sheet keeps
 // them, and the names still resolve on the loaded model's exact B-rep.
 const faces = async doc => (await runExactRequest(exactBackend, { operation: 'drawing', document: doc, bodies: [] })).bodies.flatMap(body => body.faces);
 const holeNode = Object.values(v47.nodes).find(node => node.kind === 'hole').id, plateNode = Object.values(v47.nodes).find(node => node.kind === 'box').id;
 const v47Faces = await faces(v47);
 const topFace = v47Faces.find(face => face.name?.startsWith(plateNode + ':f') && face.surface === 'plane' && Math.abs(face.normal[2] - 1) < 1e-9)?.name;
 // The hole's bore by the number documents before version 59 hold (its name of now needs 59, below).
 const boreFace = v47Faces.find(face => face.name?.startsWith(holeNode + ':') && face.surface === 'cylinder')?.old?.name;
 assert.ok(topFace && boreFace, 'named faces in the drawing data');
 const toleranced = createCadSession(v47);
 const datums = [{ id: 'datumA', letter: 'A', target: topFace, view: 1, at: [60, 75] }, { id: 'datumB', letter: 'B', target: boreFace, view: 0, at: [20, 160] }];
 const tolerances = [{ id: 'flat', characteristic: 'flatness', tolerance: 0.05, target: topFace, view: 1, at: [95, 72] },
  { id: 'pos', characteristic: 'position', tolerance: 0.1, diameter: true, modifier: 'M', datums: ['A', 'B'], target: boreFace, view: 0, at: [60, 165] }];
 toleranced.saveDrawingSheet({ title: 'Plate', source: { kind: 'assembly' }, scale: '1:1', hiddenLines: true, exactEdges: true, datums, tolerances });
 assert.equal(GDT_DRAWING_DOCUMENT_VERSION, 52);
 const v52 = await roundTrip(toleranced, 52);
 assert.deepEqual(v52.drawings?.[0].datums, datums); assert.deepEqual(v52.drawings?.[0].tolerances, tolerances);
 assert.deepEqual(v52.nodes, v47.nodes, 'the sheet does not change the model');
 const v52Faces = new Set((await faces(v52)).flatMap(face => [face.name, face.old?.name]));
 assert.ok(v52Faces.has(topFace) && v52Faces.has(boreFace), 'the datum faces resolve on the loaded model');
 console.log('PASS: document version 52 (2 datums and 2 tolerance frames on exact faces, by stable name) survives the real Brickwright SB3 writer and loader unchanged, parses with this SDK, leaves the model unchanged and still resolves on the exact B-rep.');
 // Document version 53 (more mate kinds, limits, a grounded body): the drilled plate stays put; a rod
 // sits in its bore by an edge-coincident mate between circles, a roller lies on it (tangent), a
 // wedge stands at 30° to it, two tabs are mirrored in its side face, and a lid keeps 2 to 6 mm
 // above it. The loaded document keeps the mates and the grounded body, and they still hold.
 const kinds = createCadSession(createDocument('Mate kinds'), { kernels });
 const base53 = kinds.add({ kind: 'box', size: [40, 40, 10] }, { name: 'Plate', transform: { ...identityTransform(), position: [0, 0, 5] } });
 const hole53 = kinds.add({ kind: 'cylinder', radius: 3, height: 20, segments: 48 }, { name: 'Bore', transform: { ...identityTransform(), position: [10, 10, 5] } });
 kinds.combine('subtract', [base53, hole53]); const plate53 = kinds.state.document.roots[0];
 const place = (position, rotation = [0, 0, 0]) => ({ ...identityTransform(), position, rotation });
 const rod53 = kinds.add({ kind: 'cylinder', radius: 3, height: 16, segments: 48 }, { name: 'Rod', transform: place([-50, 0, 8], [40, 0, 0]) });
 const roller = kinds.add({ kind: 'cylinder', radius: 4, height: 10, segments: 48 }, { name: 'Roller', transform: place([0, 60, 20], [0, 30, 0]) });
 const wedge = kinds.add({ kind: 'box', size: [20, 10, 5] }, { name: 'Wedge', transform: place([60, 0, 2.5]) });
 const tabL = kinds.add({ kind: 'box', size: [6, 6, 6] }, { name: 'Tab L', transform: place([-40, -40, 3], [0, 0, 10]) });
 const tabR = kinds.add({ kind: 'box', size: [6, 6, 6] }, { name: 'Tab R', transform: place([50, -40, 3]) });
 const lid53 = kinds.add({ kind: 'box', size: [30, 30, 3] }, { name: 'Lid', transform: place([0, 0, 40]) });
 const kindsRunner = createCommandRunner(kinds, { exact: exactHost });
 const geometry = async id => (await exactHost.run({ operation: 'faces', document: kinds.state.document, bodies: [id] })).bodies[0];
 const faceNo = async (id, test) => (await geometry(id)).faces.findIndex(test) + 1;
 const plane = n => f => f.surface === 'plane' && n.every((v, i) => Math.abs(f.normal[i] - v) < 1e-9);
 const plateTop = await faceNo(plate53, f => plane([0, 0, 1])(f) && Math.abs(f.point[2] - 10) < 1e-9);
 await kindsRunner.runAsync(`mate ground ${plate53}`);
 const holeEdge = (await geometry(plate53)).edges.find(e => e.curve === 'circle' && Math.abs(e.point[2] - 10) < 1e-9);
 const rodEdge = (await geometry(rod53)).edges.find(e => e.curve === 'circle');
 await kindsRunner.runAsync(`mate edge-coincident ${plate53} ${holeEdge.number} ${rod53} ${rodEdge.name}`);
 await kindsRunner.runAsync(`mate tangent ${plate53} ${plateTop} ${roller} ${await faceNo(roller, f => f.surface === 'cylinder')}`);
 await kindsRunner.runAsync(`mate angle 30 ${plate53} ${plateTop} ${wedge} ${await faceNo(wedge, plane([0, 0, 1]))}`);
 await kindsRunner.runAsync(`mate symmetric ${tabL} ${await faceNo(tabL, f => f.surface === 'plane' && f.normal[0] > .9)} ${tabR} ${await faceNo(tabR, plane([-1, 0, 0]))} ${plate53} ${await faceNo(plate53, plane([1, 0, 0]))}`);
 await kindsRunner.runAsync(`mate distance 2..6 ${plate53} ${plateTop} ${lid53} ${await faceNo(lid53, plane([0, 0, -1]))}`);
 const v53 = await roundTrip(kinds, 53);
 assert.deepEqual(v53.assembly.mates, kinds.state.document.assembly.mates); assert.deepEqual(v53.assembly.grounded, [plate53]);
 assert.deepEqual(v53.assembly.mates.map(mate => mate.kind), ['edge-coincident', 'tangent', 'angle', 'symmetric', 'distance']);
 assert.deepEqual(v53.nodes[plate53].transform, identityTransform(), 'the grounded plate stayed');
 const shown53 = new Map(manifold.evaluate(v53).bodies.map(body => [body.id, body.bounds]));
 const rodBox53 = shown53.get(rod53); assert.ok(Math.abs((rodBox53.min[0] + rodBox53.max[0]) / 2 - 10) < 1e-5 && Math.abs((rodBox53.min[1] + rodBox53.max[1]) / 2 - 10) < 1e-5, 'the rod is in the bore');
 assert.ok(Math.abs(shown53.get(lid53).min[2] - 16) < 1e-6, `the lid is 6 mm above the plate (${shown53.get(lid53).min[2]})`);
 assert.match((await createCommandRunner(createCadSession(v53, { kernels }), { exact: exactHost }).runAsync('mate solve')).output, /5 mates hold; 0 bodies moved/);
 console.log('PASS: document version 53 (an edge-coincident, a tangent, an angle, a symmetric and a limited distance mate, and a grounded body) survives the real Brickwright SB3 writer and loader unchanged, parses with this SDK and keeps the mates satisfied around the grounded body.');
 // Document version 54 (the ISO 5457 zone grid): the version 48 sheet of the drilled plate with zones;
 // the loaded sheet keeps them and the model is unchanged.
 const zoned = createCadSession(v48);
 const { id: zonedId, ...zonedInputs } = structuredClone(zoned.state.document.drawings[0]);
 zoned.saveDrawingSheet({ ...zonedInputs, zones: true }, zonedId);
 assert.equal(ZONE_GRID_DOCUMENT_VERSION, 54);
 const v54 = await roundTrip(zoned, 54);
 assert.deepEqual(v54.drawings?.map(sheet => [sheet.id, sheet.zones, sheet.exactEdges]), [[zonedId, true, true]]);
 assert.ok(Math.abs(manifold.evaluate(v54).bodies[0].volume - drilledVolume) < 1e-6, 'the zone grid does not change the model');
 console.log('PASS: document version 54 (a drawing sheet with the ISO 5457 zone grid) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 55 (ordinate and baseline dimension sets): a part sheet of a sketch extrusion with
 // one set of each kind, on outline points and a hole; the loaded sheet keeps both sets.
 const sets = createCadSession(v54);
 const setsBody = sets.addSketchExtrusion({ kind: 'region', id: 'bracket', loops: [
  { kind: 'outline', id: 'outer', points: [[0, 0], [40, 0], [40, 20], [0, 20]] },
  { kind: 'circle', id: 'hole', center: [20, 10], radius: 4, segments: 32 },
 ] }, { name: 'Bracket' });
 const bracketSource = drawingSourceFor(sets.state.document, setsBody);
 const setsVolume = manifold.evaluate(sets.state.document).bodies.reduce((sum, body) => sum + body.volume, 0);
 const setsId = sets.saveDrawingSheet({ title: 'Bracket', source: bracketSource, scale: '1:1', hiddenLines: true, dimensionSets: [
  { id: 'ordinates', sketchId: bracketSource.sketchId, kind: 'ordinate', axis: 'x', origin: 'vertex:outer:p0', anchors: ['circle:hole', 'vertex:outer:p1'], at: [30, 150] },
  { id: 'baselines', sketchId: bracketSource.sketchId, kind: 'baseline', axis: 'y', origin: 'bounds:sw', anchors: ['bounds:nw', 'circle:hole'], at: [120, 100] },
 ] });
 assert.equal(DIMENSION_SET_DOCUMENT_VERSION, 55);
 const v55 = await roundTrip(sets, 55);
 const loadedSets = v55.drawings.find(sheet => sheet.id === setsId).dimensionSets;
 assert.deepEqual(loadedSets.map(set => [set.id, set.kind, set.axis, set.anchors.length, set.at]), [['ordinates', 'ordinate', 'x', 2, [30, 150]], ['baselines', 'baseline', 'y', 2, [120, 100]]]);
 assert.match(loadedSets[0].origin, /^vertex:outer:(?!p0)/, 'the outline point got a persistent identity');
 assert.ok(Math.abs(manifold.evaluate(v55).bodies.reduce((sum, body) => sum + body.volume, 0) - setsVolume) < 1e-6, 'dimension sets do not change the model');
 console.log('PASS: document version 55 (a part drawing sheet with an ordinate and a baseline dimension set) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 56 (declared licences): a body whose source the user recorded as non-commercial.
 const licensed = createCadSession(v55);
 licensed.recordLicence([licensed.state.document.roots[0]], { title: 'Borrowed bracket', author: 'Ada', sourceUrl: 'https://example.org/bracket', licence: licenceTerms('CC-BY-NC-4.0') });
 assert.equal(DECLARED_LICENCE_DOCUMENT_VERSION, 56);
 const v56 = await roundTrip(licensed, 56);
 assert.deepEqual(v56.provenance.records.map(r => [r.asset.title, r.asset.licence.spdx, r.asset.licence.review]), [['Borrowed bracket', 'CC-BY-NC-4.0', 'declared']]);
 assert.equal(exportTerms(v56).nonCommercial.length, 1, 'the loaded project still asks before a commercial export');
 console.log('PASS: document version 56 (a declared non-commercial source) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 57 (dimensions on edges and circles of any body): an assembly sheet of a CAD Script
 // plate with a distance between two exact holes and a bore's diameter, each with its face names.
 const features = createCadSession();
 const platePart = features.addCode({ version: 1, language: 'brickwright-cad-script', parameters: {}, source: 'return subtract(move([30,15,4],box(60,30,8)),repeat(2,[20,0,0],move([10,15,4],cylinder(2,40,32))));' }, 'Plate');
 const plateHole = (x, wall) => ({ center: [x, 15, 8], radius: 2, faces: `${platePart}:f1+${platePart}:f${wall}` });
 const featureSheet = features.saveDrawingSheet({ title: 'Plate', scale: '1:1', hiddenLines: false, source: { kind: 'assembly' }, exactEdges: true,
  curveDimensions: [{ id: 'bore', bodyId: platePart, view: 0, source: plateHole(10, 6), at: [100, 120], kind: 'diameter' }],
  distanceDimensions: [{ id: 'pitch', view: 0, axis: 'x', from: { bodyId: platePart, curve: plateHole(10, 6) }, to: { bodyId: platePart, curve: plateHole(30, 7) }, at: [50, 140] }] });
 assert.equal(FEATURE_DIMENSION_DOCUMENT_VERSION, 57);
 const v57 = await roundTrip(features, 57);
 assert.deepEqual(v57.drawings.find(sheet => sheet.id === featureSheet), features.state.document.drawings[0]);
 console.log('PASS: document version 57 (an assembly drawing sheet with a distance and a diameter on holes of a coded body) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 58 (how dimensions are recognised after a change): the same sheet with the script
 // operations of the holes' faces, and an edge with the shape it was chosen on, as a mesh sheet stores it.
 const identity = createCadSession(v57), made = number => `${platePart}~0123456789abcdef.00112233aabbccdd.${number}/3~0`;
 const { id: identifiedId, ...identified } = structuredClone(identity.state.document.drawings.find(sheet => sheet.id === featureSheet));
 const pitchDimension = identified.distanceDimensions[0];
 for (const circle of [identified.curveDimensions[0].source, pitchDimension.from.curve, pitchDimension.to.curve]) circle.origin = [made(0), made(1)].join('+');
 identified.edgeDimensions = [{ id: 'width', bodyId: platePart, view: 0, at: [50, 70], endpoints: [[0, 0, 8], [60, 0, 8]], shape: bodyShapeKey(identity.state.document, platePart) }];
 identity.saveDrawingSheet(identified, identifiedId);
 assert.equal(DIMENSION_IDENTITY_DOCUMENT_VERSION, 58);
 const v58 = await roundTrip(identity, 58);
 assert.deepEqual(v58.drawings, identity.state.document.drawings);
 console.log('PASS: document version 58 (dimensions with the operations and the shape they were placed on) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 59 (faces named after what made them): a datum on a named side, an edge told apart by its ends.
 const provenance = createCadSession(v58), { id: datumSheetId, ...datumSheet } = structuredClone(provenance.state.document.drawings.find(sheet => sheet.id === featureSheet));
 const side = `${platePart}:g0a1b2c3d4e.s1.4`, cap = `${platePart}:g0a1b2c3d4e.t~00aa11bb`;
 datumSheet.datums = [{ id: 'datum-a', letter: 'A', target: side, view: 0, at: [60, 75] }, { id: 'datum-b', letter: 'B', target: `${side}+${cap}@~0123abcd`, view: 0, at: [80, 75] }];
 provenance.saveDrawingSheet(datumSheet, datumSheetId);
 assert.equal(FACE_PROVENANCE_DOCUMENT_VERSION, 59);
 const v59 = await roundTrip(provenance, 59);
 assert.deepEqual(v59.drawings, provenance.state.document.drawings);
 console.log('PASS: document version 59 (faces named after what made them) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 60: a draft with faces by name and by normal, and a chamfer with two legs.
 const drafted = createCadSession(), draftBox = drafted.add({ kind: 'box', size: [40, 30, 20] });
 const [draftNode] = drafted.addExactFeatures([{ source: draftBox, settings: { operation: 'draft', size: 3, faces: [{ face: `${draftBox}:f1` }, { faceNormal: [0, 1, 0], outermost: true }], neutral: { origin: [0, 0, -10], normal: [0, 0, 1] } } }]);
 drafted.addExactFeatures([{ source: draftNode, settings: { operation: 'chamfer', size: 1, edges: { faceNormal: [0, 0, 1], outermost: true }, distance2: 2, measuredOn: [{ faceNormal: [0, 0, 1], outermost: true }, { face: `${draftNode}:g(${draftBox}=f1!${draftBox}=f5)` }] } }]);
 assert.equal(EXACT_DRAFT_DOCUMENT_VERSION, 60);
 const v60 = await roundTrip(drafted, 60);
 assert.deepEqual(v60.nodes, drafted.state.document.nodes);
 console.log('PASS: document version 60 (an exact draft with faces by name, a chamfer with two legs measured on a face another feature made) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 61: a sheet-metal plate with a flange, a bend and a cut-out on the flange, with formulas.
 const sheetMetal = createCadSession(); sheetMetal.setParametric({ version: 1, parameters: { r: { expression: '3', unit: 'mm' } }, bindings: [] });
 const sheetPlate = sheetMetal.addSheetPlate({ sketch: { kind: 'rectangle', id: 'outline', width: 100, depth: 60 }, thickness: 2, plateId: 'plate', settings: { operation: 'sheet', size: 'r', kFactor: 'din6935' } });
 const [flange] = sheetMetal.addExactFeatures([{ source: sheetPlate, settings: { operation: 'flange', size: 25, angle: 90, bendPosition: 'inward', edges: { references: [{ faces: ['plate:gs1.4', 'plate:gt'] }] }, kFactor: 0.44 } }]);
 const [bent] = sheetMetal.addExactFeatures([{ source: flange, settings: { operation: 'bend', size: 45, line: [-20, -30, -20, 30], moves: 'left', radius: 2 } }]);
 sheetMetal.addExactFeatures([{ source: bent, settings: { operation: 'cutout', size: 1, loops: [{ kind: 'circle', center: [0, 0], radius: 'r' }], at: [-10, 15], angle: 30, on: { face: `${flange}:gfo0` } } }]);
 assert.equal(SHEET_METAL_DOCUMENT_VERSION, 61);
 const v61 = await roundTrip(sheetMetal, 61);
 assert.deepEqual(v61.nodes, sheetMetal.state.document.nodes);
 console.log('PASS: document version 61 (sheet metal: plate, flange, bend, cut-out) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 62: sketches on a face. A pocket cut into the top of a box from a rectangle on that face, a boss
 // from a circle on the pocket's floor, and a sketch on a face that no feature uses yet (a costume sent to a face).
 const faced = createCadSession(), facedBox = faced.add({ kind: 'box', size: [40, 30, 20] });
 const pocket = faced.addFaceSketchFeature({ source: facedBox, sketch: { profile: { kind: 'rectangle', id: 'pocket', width: 10, depth: 6 }, plane: { face: `${facedBox}:f4` }, name: 'Pocket' }, settings: { operation: 'cut', size: 5 } });
 faced.addFaceSketchFeature({ source: pocket, sketch: { profile: { kind: 'circle', id: 'boss', radius: 2, segments: 64 }, plane: { face: `${pocket}:gb` } }, settings: { operation: 'extrude', size: 3 } });
 faced.addSketch({ kind: 'outline', id: 'costume', points: [[0, 0], [8, 0], [4, 6]] }, { name: 'Costume', plane: { face: `${facedBox}:f2` } });
 assert.equal(FACE_SKETCH_DOCUMENT_VERSION, 62);
 const v62 = await roundTrip(faced, 62);
 assert.deepEqual(v62.nodes, faced.state.document.nodes);
 assert.deepEqual(v62.sketches, faced.state.document.sketches);
 console.log('PASS: document version 62 (sketches on a face: a pocket in the top of a box, a boss on its floor, a sketch on a side) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 63: surfaces. A point grid thickened, a curve pulled along a direction by a formula, two sheets joined
 // and a block cut by a sheet; sheets are reference bodies.
 const surfaced = createCadSession(); surfaced.setParametric({ version: 1, parameters: { d: { expression: '15', unit: 'mm' } }, bindings: [] });
 const rows = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => [i * 10, j * 10, (i % 3) * (j % 3)]));
 const sCover = surfaced.addSurface({ definition: { from: 'grid', rows }, name: 'Cover' });
 surfaced.addSurfaceFeatures([{ source: sCover, settings: { operation: 'thicken', size: 2, both: true } }]);
 const sWall = surfaced.addSurface({ definition: { from: 'along', curves: [{ start: [0, 0, 0], segments: [{ kind: 'arc', via: [10, 5, 0], to: [20, 0, 0] }] }], direction: [0, 0, 1], distance: 'd' }, name: 'Wall' });
 const sLid = surfaced.addSurface({ definition: { from: 'fill', curves: [{ start: [0, 0, 15], segments: [{ kind: 'arc', via: [10, 5, 15], to: [20, 0, 15] }, { kind: 'line', to: [0, 0, 15] }] }] }, name: 'Lid' });
 surfaced.addSurfaceFeatures([{ source: sWall, others: [sLid], settings: { operation: 'join', size: 0.01, close: true } }]);
 const sBlock = surfaced.add({ kind: 'box', size: [30, 30, 30] }, { name: 'Block', transform: identityTransform() });
 const sKnife = surfaced.addSurface({ definition: { from: 'between', curves: [{ start: [-20, -20, 0], segments: [{ kind: 'spline', through: [[0, -20, 4], [20, -20, 0]] }] }, { start: [-20, 20, 0], segments: [{ kind: 'line', to: [20, 20, 0] }] }] }, name: 'Knife' });
 surfaced.addSurfaceFeatures([{ source: sBlock, others: [sKnife], settings: { operation: 'split', size: 0, keep: 'above' } }, { source: sBlock, others: [sKnife], settings: { operation: 'split', size: 0, keep: 'below' } }]);
 assert.equal(SURFACE_DOCUMENT_VERSION, 63);
 const v63 = await roundTrip(surfaced, 63);
 assert.deepEqual(v63.nodes, surfaced.state.document.nodes);
 console.log('PASS: document version 63 (surfaces: a point grid thickened, a curve pulled along by a formula and joined with its lid, a block cut by a sheet) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 64: requirements kept in the model, one of each kind (the UNO case's "fits 88 × 72 mm" and a gap).
 const required = createCadSession(); required.setParametric({ version: 1, parameters: { wall: { expression: '1.6', unit: 'mm' } }, bindings: [] });
 const rBase = required.add({ kind: 'box', size: [87.8, 71.8, 19.2] }, { name: 'Base' }), rBoard = required.add({ kind: 'box', size: [68.6, 53.3, 1.6] }, { name: 'Board', transform: { ...identityTransform(), position: [0, 0, 20] } });
 required.addRequirement({ kind: 'size', axis: 'x', bound: 'max', value: 88, body: rBase, note: 'fits the drawer' });
 required.addRequirement({ kind: 'size', axis: 'y', bound: 'max', value: 72 });
 required.addRequirement({ kind: 'clearance', body: rBoard, other: rBase, bound: 'min', value: 0.2 });
 required.addRequirement({ kind: 'volume', bound: 'max', value: 200000, body: rBase });
 required.addRequirement({ kind: 'mass', bound: 'max', value: 40, body: rBase });
 required.addRequirement({ kind: 'hole', body: rBase, at: [10, 10, 0], bound: 'min', value: 3.1 });
 required.addRequirement({ kind: 'parameter', parameter: 'wall', bound: 'min', value: 1.2 });
 assert.equal(REQUIREMENTS_DOCUMENT_VERSION, 64);
 const v64 = await roundTrip(required, 64);
 assert.deepEqual(v64.requirements, required.state.document.requirements);
 console.log('PASS: document version 64 (requirements: size, volume, mass, clearance, hole and parameter, with a note) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 65: a clearance sideways (the UNO board's play) and a hole by the name of its face.
 const detailed = createCadSession(v64), [dBoard, dBase] = [rBoard, rBase];
 detailed.addRequirement({ kind: 'clearance', body: dBoard, other: dBase, direction: 'xy', bound: 'min', value: 0.1, note: 'the board moves a little' });
 detailed.addRequirement({ kind: 'hole', body: dBase, face: `${dBase}:f3`, bound: 'max', value: 3.3 });
 assert.equal(REQUIREMENT_DETAILS_DOCUMENT_VERSION, 65);
 const v65 = await roundTrip(detailed, 65);
 assert.deepEqual(v65.requirements, detailed.state.document.requirements);
 console.log('PASS: document version 65 (a clearance sideways and a hole by its face name) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 66: building steps (the UNO case by hand: base, board, lid), a sub-assembly built twice and LDraw part numbers.
 const built = createCadSession(); const iBase = built.add({ kind: 'box', size: [87.8, 71.8, 19.2] }, { name: 'Base' }), iBoard = built.add({ kind: 'box', size: [68.6, 53.3, 1.6] }, { name: 'Board' }), iLid = built.add({ kind: 'box', size: [87.8, 71.8, 3] }, { name: 'Lid' }), iFoot = built.add({ kind: 'box', size: [8, 8, 3] }, { name: 'Foot' }), iFoot2 = built.add({ kind: 'box', size: [8, 8, 3] }, { name: 'Foot 2' });
 built.setInstructions({ version: 1, steps: [{ id: 's1', bodies: [iFoot], sub: 'feet' }, { id: 's2', bodies: [iBase], add: ['feet'] }, { id: 's3', bodies: [iBoard] }, { id: 's4', bodies: [iLid] }], subassemblies: [{ id: 'feet', name: 'Foot', count: 2, copies: [iFoot2] }], parts: { [iBase]: { part: '3001', colour: '4', colourName: 'Red', title: 'Brick 2 x 4' } } });
 assert.equal(INSTRUCTIONS_DOCUMENT_VERSION, 66);
 const v66 = await roundTrip(built, 66);
 assert.deepEqual(v66.instructions, built.state.document.instructions);
 console.log('PASS: document version 66 (building steps by hand, a sub-assembly built twice, an LDraw part number and colour) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 67: hems and folds of 180°. A single hem on one edge, a teardrop with its radius a formula on another,
 // and a plate folded flat onto itself.
 const hemmed = createCadSession(); hemmed.setParametric({ version: 1, parameters: { r: { expression: '2', unit: 'mm' } }, bindings: [] });
 const hemPlate = hemmed.addSheetPlate({ sketch: { kind: 'rectangle', id: 'outline', width: 100, depth: 60 }, thickness: 2, plateId: 'plate', settings: { operation: 'sheet', size: 2, kFactor: 0.44 } });
 const [single] = hemmed.addExactFeatures([{ source: hemPlate, settings: { operation: 'hem', hem: 'single', size: 10, gap: 1, edges: { references: [{ faces: ['plate:gs1.4', 'plate:gt'] }] } } }]);
 const [teardrop] = hemmed.addExactFeatures([{ source: single, settings: { operation: 'hem', hem: 'teardrop', size: 'r', angle: 250, gap: 0.5, kFactor: 'din6935', edges: { references: [{ faces: ['plate:gs3.4', 'plate:gt'] }] } } }]);
 hemmed.addExactFeatures([{ source: teardrop, settings: { operation: 'bend', size: 180, line: [-20, -30, -20, 30], moves: 'left', radius: 1 } }]);
 assert.equal(HEM_DOCUMENT_VERSION, 67);
 const v67 = await roundTrip(hemmed, 67);
 assert.deepEqual(v67.nodes, hemmed.state.document.nodes);
 console.log('PASS: document version 67 (hems: single and teardrop with a formula, a fold of 180°) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 68: flanges over part of an edge. One with an inset given by a formula and round reliefs, one bent at the edge.
 const partial = createCadSession(); partial.setParametric({ version: 1, parameters: { free: { expression: '30', unit: 'mm' } }, bindings: [] });
 const partialPlate = partial.addSheetPlate({ sketch: { kind: 'rectangle', id: 'outline', width: 100, depth: 60 }, thickness: 2, plateId: 'plate', settings: { operation: 'sheet', size: 2, kFactor: 0.44 } });
 const [inward] = partial.addExactFeatures([{ source: partialPlate, settings: { operation: 'flange', size: 20, angle: 90, bendPosition: 'inward', inset: ['free', 30], relief: { kind: 'round', width: 2, depth: 3 }, edges: { references: [{ faces: ['plate:gs1.4', 'plate:gt'] }] } } }]);
 partial.addExactFeatures([{ source: inward, settings: { operation: 'flange', size: 15, angle: 60, bendPosition: 'edge', inset: [5, 0.5], edges: { references: [{ faces: ['plate:gs3.4', 'plate:gt'] }] } } }]);
 assert.equal(PARTIAL_FLANGE_DOCUMENT_VERSION, 68);
 const v68 = await roundTrip(partial, 68);
 assert.deepEqual(v68.nodes, partial.state.document.nodes);
 console.log('PASS: document version 68 (flanges over part of an edge: an inset by a formula with round reliefs, one bent at the edge) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 69: printer profiles, a script parameter that names a fit, and a hole with a printer fit. The brick fit by
 // its former id and name (lego-stud, "LEGO stud"), as a version-69 project holds it: still read, and the version stays.
 const fitted = createCadSession();
 fitted.addPrinterProfile({ name: 'Bambu Lab A1', material: 'PLA', nozzleMm: 0.4, date: '2026-12-14', fits: { 'lego-stud': { value: 4.9, source: 'measured', date: '2026-12-14' }, 'm3-loose': { value: 3.3, source: 'assumed' } } });
 fitted.addCode({ version: 1, language: 'brickwright-cad-script', parameters: {}, source: 'param d: mm = 4.8 fit "LEGO stud";\nreturn cylinder(d / 2, 1.8, 64);' }, 'Stud');
 const fPlate = fitted.add({ kind: 'box', size: [20, 20, 5] }, { name: 'Plate' });
 createCommandRunner(fitted).run(`hole clearance M3 fit "M3 loose" through 5 at 0,0,2.5 in ${fPlate}`);
 assert.equal(PRINTER_FITS_DOCUMENT_VERSION, 69);
 const v69 = await roundTrip(fitted, 69);
 assert.deepEqual(v69.printers, fitted.state.document.printers);
 assert.deepEqual(v69.nodes, parseDocument(fitted.serialize()).nodes);
 console.log('PASS: document version 69 (printer profiles, a script parameter that names a fit, a hole with a printer fit) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 70: a corner relief where two flanges meet, and an assembly sheet with the bend table.
 const cornered = createCadSession();
 const cPlate = cornered.addSheetPlate({ sketch: { kind: 'rectangle', id: 'outline', width: 100, depth: 60 }, thickness: 2, plateId: 'plate', settings: { operation: 'sheet', size: 2, kFactor: 0.44 } });
 const [cWall] = cornered.addExactFeatures([{ source: cPlate, settings: { operation: 'flange', size: 30, angle: 90, bendPosition: 'inward', edges: { references: [{ faces: ['plate:gs1.4', 'plate:gt'] }] } } }]);
 cornered.addExactFeatures([{ source: cWall, settings: { operation: 'flange', size: 30, angle: 90, bendPosition: 'inward', cornerRelief: { kind: 'rectangular', size: 3 }, edges: { references: [{ faces: ['plate:gs2.4', 'plate:gt'] }] } } }]);
 cornered.saveDrawingSheet({ title: 'Bends', source: { kind: 'assembly' }, scale: '1:2', hiddenLines: true, bendTable: true });
 assert.equal(CORNER_RELIEF_DOCUMENT_VERSION, 70); assert.equal(BEND_TABLE_DOCUMENT_VERSION, 70);
 const v70 = await roundTrip(cornered, 70);
 assert.deepEqual(v70.nodes, cornered.state.document.nodes); assert.deepEqual(v70.drawings, cornered.state.document.drawings);
 console.log('PASS: document version 70 (a corner relief where two flanges meet, an assembly sheet with the bend table) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 71: the play of a printed joint held in a printer profile, and a snap fit between two bodies (P37).
 const jointed = createCadSession();
 jointed.add({ kind: 'box', size: [40, 30, 20] }, { name: 'Base', transform: { position: [0, 0, 10], rotation: [0, 0, 0], scale: [1, 1, 1] } });
 jointed.add({ kind: 'box', size: [40, 30, 3] }, { name: 'Lid', transform: { position: [0, 0, 21.5], rotation: [0, 0, 0], scale: [1, 1, 1] } });
 jointed.addPrinterProfile({ name: 'Bambu Lab A1', material: 'PLA', nozzleMm: 0.4, date: '2026-12-15', fits: { 'snap-fit': { value: 0.25, source: 'measured', date: '2026-12-15' } } });
 await createCommandRunner(jointed).runAsync('joint add snap-fit Base Lid at 0,0,20 normal 0,0,1 width 6 thickness 1.6 hook 0.6 lip 1.6 plate 3 sunk 9');
 assert.equal(JOINT_FITS_DOCUMENT_VERSION, 71);
 const v71 = await roundTrip(jointed, 71);
 assert.deepEqual(v71.printers, jointed.state.document.printers);
 assert.deepEqual(v71.nodes, parseDocument(jointed.serialize()).nodes);
 console.log('PASS: document version 71 (a joint play in a printer profile, a snap fit between two bodies) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 72: a chamfer that keeps the rule its edges were chosen by, the edges around a face (P15 part two).
 const grouped = createCadSession(undefined, { kernels }), groupedPlate = grouped.add({ kind: 'box', size: [40, 30, 10] }, { name: 'Plate' });
 const groupRunner = createCommandRunner(grouped, { exact: host }), top = /(\S+:f\d+) · plane · 1200 mm² · normal \[0, 0, 1\]/.exec((await groupRunner.runAsync(`faces ${groupedPlate}`)).output)[1];
 await groupRunner.runAsync(`chamfer 1 ${groupedPlate} group around ${top}`);
 assert.equal(EDGE_GROUP_DOCUMENT_VERSION, 72);
 const v72 = await roundTrip(grouped, 72), chamfer = Object.values(v72.nodes).find(node => node.kind === 'exact-feature');
 assert.deepEqual(chamfer.edges.group, { kind: 'face', face: top, count: 4 });
 assert.deepEqual(v72.nodes, parseDocument(grouped.serialize()).nodes);
 console.log('PASS: document version 72 (a chamfer that keeps its edges as the rule "around a face") survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 73: the brick fits under their own ids and names (brick-stud, "Brick socket", a hole with brick-pin).
 const bricked = createCadSession();
 bricked.addPrinterProfile({ name: 'Bambu Lab A1', material: 'PLA', nozzleMm: 0.4, date: '2026-12-15', fits: { 'brick-stud': { value: 4.9, source: 'measured', date: '2026-12-14' }, 'brick-pin': { value: 5.1, source: 'measured', date: '2026-12-14' } } });
 bricked.addCode({ version: 1, language: 'brickwright-cad-script', parameters: {}, source: 'param d: mm = 5.1 fit "Brick socket";\nreturn subtract(box(8, 8, 3), cylinder(d / 2, 4, 32));' }, 'Socket');
 const bPlate = bricked.add({ kind: 'box', size: [20, 20, 8] }, { name: 'Wall' });
 createCommandRunner(bricked).run(`hole clearance M3 fit "Brick pin hole" through 8 at 0,0,4 in ${bPlate}`);
 assert.equal(BRICK_FIT_DOCUMENT_VERSION, 73);
 const v73 = await roundTrip(bricked, 73);
 assert.deepEqual(v73.printers, bricked.state.document.printers);
 assert.deepEqual(v73.nodes, parseDocument(bricked.serialize()).nodes);
 assert.ok(Object.values(v73.nodes).some(node => node.kind === 'hole' && node.standard.printerFit === 'brick-pin'));
 console.log('PASS: document version 73 (the brick fits under their own ids: a profile, a script that names one, a hole with brick-pin) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 74: building instructions with a per-step viewing direction (ROTSTEP / steps view).
 const viewed = createCadSession();
 viewed.add({ kind: 'box', size: [20, 10, 8] }, { name: 'Base' });
 viewed.add({ kind: 'box', size: [10, 10, 8] }, { name: 'Top', transform: { position: [0, 0, 8], rotation: [0, 0, 0], scale: [1, 1, 1] } });
 const viewRunner = createCommandRunner(viewed);
 viewRunner.run('steps new');
 viewRunner.run('steps view 2 back');
 assert.equal(INSTRUCTIONS_VIEW_DOCUMENT_VERSION, 74);
 const v74 = await roundTrip(viewed, 74);
 assert.deepEqual(v74.instructions, viewed.state.document.instructions);
 assert.deepEqual(v74.instructions.steps[1].view, { eye: [0, 1, 0.25], up: [0, 0, 1] });
 console.log('PASS: document version 74 (building instructions with a per-step viewing direction) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 75: sheet-to-sheet fillet (`sheet-fillet`) and trimming a sheet by a solid (`trim`) (P12b2).
 const advSurf = createCadSession(undefined, { kernels }), advRunner = createCommandRunner(advSurf, { exact: host });
 await advRunner.runAsync('surface between --line "0,0,0 20,0,0" --line "0,20,0 20,20,0" --name Floor');
 await advRunner.runAsync('surface between --line "0,0,0 20,0,0" --line "0,0,20 20,0,20" --name Wall');
 await advRunner.runAsync('surface fillet 3 Floor Wall');
 await advRunner.runAsync('surface between --line "-10,-10,5 30,-10,5" --line "-10,30,5 30,30,5" --name Plate');
 advSurf.add({ kind: 'box', size: [12, 12, 20] }, { name: 'Cutter', transform: { position: [10, 10, 5], rotation: [0, 0, 0], scale: [1, 1, 1] } });
 await advRunner.runAsync('surface trim Plate --with Cutter --keep outside');
 assert.equal(SURFACE_ADVANCED_DOCUMENT_VERSION, 75);
 const v75 = await roundTrip(advSurf, 75);
 assert.deepEqual(v75.nodes, parseDocument(advSurf.serialize()).nodes);
 assert.ok(Object.values(v75.nodes).some(node => node.kind === 'exact-feature' && node.operation === 'sheet-fillet'));
 assert.ok(Object.values(v75.nodes).some(node => node.kind === 'exact-feature' && node.operation === 'trim' && node.keep === 'outside'));
 console.log('PASS: document version 75 (sheet-to-sheet fillet and trimming a sheet by a solid) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 76: extended sketch constraints (angle, symmetric, midpoint, concentric) (P18).
 const constrained = createCadSession();
 const vIds = ['v0', 'v1', 'v2'];
 constrained.addSketch({
  kind: 'outline',
  id: 'tri-outline',
  points: [[0, 0], [10, 0], [5, Math.sqrt(75)]],
  vertexIds: vIds,
  relations: [
   { kind: 'horizontal', edge: ['v0', 'v1'] },
   { kind: 'length', edge: ['v0', 'v1'], length: 10 },
   { kind: 'length', edge: ['v1', 'v2'], length: 10 },
   { kind: 'angle', edge: ['v0', 'v1'], other: ['v1', 'v2'], angle: 120 },
  ],
 }, { name: 'Triangle', plane: 'XY' });
 assert.equal(EXTENDED_SKETCH_CONSTRAINTS_DOCUMENT_VERSION, 76);
 const v76 = await roundTrip(constrained, 76);
 assert.deepEqual(v76.sketches, parseDocument(constrained.serialize()).sketches);
 console.log('PASS: document version 76 (extended sketch constraints: angle/concentric/midpoint/symmetric) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 77: saved freeform control cage on an exact-body (P12d slice 1).
 const freeformed = createCadSession(undefined, { kernels });
 const cage77 = boxCage([40, 40, 30], [0, 0, 0], { crisp: true });
 const ffBuilt = await runExactRequest(exactBackend, { operation: 'freeform', document: freeformed.state.document, bodies: [], freeform: { cage: cage77, name: 'Freeform' } });
 freeformed.withKernel(ffBuilt.kernel, () => freeformed.addExactBodies([{ name: 'Freeform', body: { ...ffBuilt.body, freeform: { cage: cage77 } } }], 'Freeform'));
 assert.equal(FREEFORM_DOCUMENT_VERSION, 77);
 const v77 = await roundTrip(freeformed, 77);
 assert.deepEqual(v77.nodes, parseDocument(freeformed.serialize()).nodes);
 assert.deepEqual(v77.nodes[v77.roots[0]].freeform.cage.creaseColumns, [0, 2, 4, 6]);
 console.log('PASS: document version 77 (saved freeform control cage on exact-body) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 78: per-body mass, centre-of-mass and inertia overrides (P43b).
 const inertial = createCadSession();
 const payload = inertial.add({ kind: 'box', size: [40, 20, 10] }, { name: 'Payload' });
 inertial.setMassOverride(payload, { massKg: 1.25, centerOfMassMm: [5, -2, 1], inertiaKgMm2: [120, 200, 280] });
 assert.equal(MASS_OVERRIDE_DOCUMENT_VERSION, 78);
 const v78 = await roundTrip(inertial, 78);
 assert.deepEqual(v78.nodes[payload].physics.massOverride, { massKg: 1.25, centerOfMassMm: [5, -2, 1], inertiaKgMm2: [120, 200, 280] });
 console.log('PASS: document version 78 (per-body mass/CoM/inertia overrides) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 79: joint spring-dampers and authored actuators / motion profiles (P43c).
 const driven = createCadSession();
 const base79 = driven.add({ kind: 'box', size: [30, 30, 10] }, { name: 'Base' });
 const arm79 = driven.add({ kind: 'box', size: [40, 10, 10] }, { name: 'Arm', transform: { position: [20, 0, 15], rotation: [0, 0, 0], scale: [1, 1, 1] } });
 const joint79 = driven.addJoint('hinge', base79, arm79, [0, 0, 10], [0, 0, 1]);
 driven.updateJoint(joint79, {
  spring: { stiffness: 0.08, damping: 0.005, rest: 0.5 },
  drive: { mode: 'velocity', profile: { kind: 'sine', amplitude: 3, frequencyHz: 1 }, maxEffort: 0.5 },
 });
 assert.equal(JOINT_DRIVE_DOCUMENT_VERSION, 79);
 const v79 = await roundTrip(driven, 79);
 assert.deepEqual(v79.joints[0].spring, { stiffness: 0.08, damping: 0.005, rest: 0.5 });
 assert.deepEqual(v79.joints[0].drive, { mode: 'velocity', profile: { kind: 'sine', amplitude: 3, frequencyHz: 1 }, maxEffort: 0.5 });
 console.log('PASS: document version 79 (joint spring-dampers and authored actuators) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 80: per-body collision proxy modes and explicit collision pair exclusions (P43d).
 const filtered = createCadSession();
 const partA = filtered.add({ kind: 'box', size: [20, 20, 20] }, { name: 'PartA' });
 const partB = filtered.add({ kind: 'box', size: [20, 20, 20] }, { name: 'PartB', transform: { position: [0, 0, 30], rotation: [0, 0, 0], scale: [1, 1, 1] } });
 filtered.update(partA, { physics: { ...filtered.state.document.nodes[partA].physics, version: 1, motion: 'static', densityKgM3: 1050, friction: 0.4, restitution: 0.05, intent: 'rigid', collisionMode: 'box' } });
 filtered.setSimulation({ gravity: [0, 0, -9.81], ground: true, groundFriction: 0.4, groundRestitution: 0.05, ignoreJointedCollisions: true, collisionExclusions: [[partA, partB]] });
 assert.equal(COLLISION_PROXY_DOCUMENT_VERSION, 80);
 const v80 = await roundTrip(filtered, 80);
 assert.equal(v80.nodes[partA].physics.collisionMode, 'box');
 assert.equal(v80.simulation.ignoreJointedCollisions, true);
 assert.deepEqual(v80.simulation.collisionExclusions, [[partA, partB]]);
 console.log('PASS: document version 80 (collision proxy modes and pair exclusions) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 81: four-boundary-curve Coons surface patch (P33 / P12b).
 const coonsSession = createCadSession();
 const patchId = coonsSession.addSurface({
  name: 'CoonsPatch',
  definition: {
   from: 'coons',
   curves: [
    { start: [0, 0, 0], segments: [{ kind: 'arc', via: [10, 0, 3], to: [20, 0, 0] }] },
    { start: [20, 0, 0], segments: [{ kind: 'line', to: [20, 20, 0] }] },
    { start: [20, 20, 0], segments: [{ kind: 'arc', via: [10, 20, 3], to: [0, 20, 0] }] },
    { start: [0, 20, 0], segments: [{ kind: 'line', to: [0, 0, 0] }] },
   ],
  },
 });
 assert.equal(COONS_SURFACE_DOCUMENT_VERSION, 81);
 const v81 = await roundTrip(coonsSession, 81);
 assert.equal(v81.nodes[patchId].kind, 'surface');
 assert.equal(v81.nodes[patchId].from, 'coons');
 assert.equal(v81.nodes[patchId].curves.length, 4);
 console.log('PASS: document version 81 (Coons surface patch) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 82: curve-network (Gordon) surface and surface extend (P33 / P12b-P12d).
 const netSession = createCadSession();
 const netId = netSession.addSurface({
  name: 'NetPatch',
  definition: {
   from: 'network',
   uCurves: [
    { start: [0, 0, 0], segments: [{ kind: 'line', to: [20, 0, 0] }] },
    { start: [0, 10, 0], segments: [{ kind: 'arc', via: [10, 10, 4], to: [20, 10, 0] }] },
    { start: [0, 20, 0], segments: [{ kind: 'line', to: [20, 20, 0] }] },
   ],
   vCurves: [
    { start: [0, 0, 0], segments: [{ kind: 'line', to: [0, 20, 0] }] },
    { start: [10, 0, 0], segments: [{ kind: 'arc', via: [10, 10, 4], to: [10, 20, 0] }] },
    { start: [20, 0, 0], segments: [{ kind: 'line', to: [20, 20, 0] }] },
   ],
  },
 });
 const [extId] = netSession.addSurfaceFeatures([{ source: netId, settings: { operation: 'extend', size: 5, keep: 'all' } }]);
 assert.equal(SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION, 82);
 const v82 = await roundTrip(netSession, 82);
 assert.equal(v82.nodes[netId].from, 'network');
 assert.equal(v82.nodes[netId].uCurves.length, 3);
 assert.equal(v82.nodes[extId].operation, 'extend');
 assert.equal(v82.nodes[extId].size, 5);
 console.log('PASS: document version 82 (curve-network surface and surface extend) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 83: reusable offset/angled datum planes & declarative 3D exact post-ops in CAD Script (P44g).
 const datumSession = createCadSession();
 const datumId = datumSession.addDatumPlane({ base: 'XY', offset: 20, angleX: 15, name: 'TiltedDeck' });
 datumSession.addSketchExtrusion({ kind: 'rectangle', id: 'drect', width: 20, depth: 10 }, { name: 'DeckPad', plane: { datum: datumId }, distance: 4 });
 datumSession.addCode({ version: 2, language: 'brickwright-cad-script', parameters: {}, source: 'return fillet(2, box(30, 20, 12), "top");' }, 'FilletedCode');
 assert.equal(DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION, 83);
 const v83 = await roundTrip(datumSession, 83);
 assert.equal(v83.datumPlanes[datumId].offset, 20);
 assert.equal(v83.datumPlanes[datumId].angleX, 15);
 console.log('PASS: document version 83 (reusable datum planes and coded exact post-ops) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 84: non-destructive feature-timeline step suppression (P44h).
 const tlSession = createCadSession();
 const tlBox = tlSession.add({ kind: 'box', size: [20, 10, 5] });
 const patId = tlSession.patternBody(tlBox, { axis: 'X', count: 3, mode: 'linear', spacing: 25 });
 tlSession.setFeatureSuppressed(patId, true);
 assert.equal(FEATURE_TIMELINE_DOCUMENT_VERSION, 84);
 const v84 = await roundTrip(tlSession, 84);
 assert.equal(v84.nodes[patId].suppressed, true);
 assert.ok(Math.abs(manifold.evaluate(v84).bodies[0].volume - 1000) < 1e-3, 'suppressed pattern passes through base box');
 console.log('PASS: document version 84 (feature-timeline suppression) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 85: variable-radius exact fillets (P44h).
 const vfSession = createCadSession(undefined, { kernels: [exactKernelIdentity] });
 const vfBox = vfSession.add({ kind: 'box', size: [30, 20, 15] });
 const [vfId] = vfSession.withKernel(exactKernelIdentity, () => vfSession.addExactFeatures([{ source: vfBox, settings: { operation: 'fillet', size: 1, endSize: 4, edges: { faceNormal: [0, 0, 1], outermost: true } } }]));
 assert.equal(VARIABLE_FILLET_DOCUMENT_VERSION, 85);
 const v85 = await roundTrip(vfSession, 85);
 assert.equal(v85.nodes[vfId].endSize, 4);
 console.log('PASS: document version 85 (variable-radius exact fillet) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 86: direct face defeature (P45b).
 const dfSession = createCadSession(undefined, { kernels: [exactKernelIdentity] });
 const dfBox = dfSession.add({ kind: 'box', size: [30, 20, 15] });
 const [dfFillet] = dfSession.withKernel(exactKernelIdentity, () => dfSession.addExactFeatures([{ source: dfBox, settings: { operation: 'fillet', size: 2, edges: 'all' } }]));
 const [dfId] = dfSession.withKernel(exactKernelIdentity, () => dfSession.addExactFeatures([{ source: dfFillet, settings: { operation: 'remove-fillets', size: 0 } }]));
 assert.equal(DIRECT_FACE_DOCUMENT_VERSION, 86);
 const v86 = await roundTrip(dfSession, 86);
 assert.equal(v86.nodes[dfId].operation, 'remove-fillets');
 console.log('PASS: document version 86 (direct face defeature) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 87: direct face push-pull / offset (P45b-2).
 const ofSession = createCadSession(undefined, { kernels: [exactKernelIdentity] });
 const ofBox = ofSession.add({ kind: 'box', size: [30, 20, 15] });
 const [ofId] = ofSession.withKernel(exactKernelIdentity, () => ofSession.addExactFeatures([{ source: ofBox, settings: { operation: 'offset-faces', size: 5, faces: [{ faceNormal: [0, 0, 1], outermost: true }] } }]));
 assert.equal(OFFSET_FACE_DOCUMENT_VERSION, 87);
 const v87 = await roundTrip(ofSession, 87);
 assert.equal(v87.nodes[ofId].operation, 'offset-faces');
 assert.equal(v87.nodes[ofId].size, 5);
 console.log('PASS: document version 87 (direct face push-pull / offset) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 88: CAD Script sweep (P45e).
 const swSession = createCadSession();
 const swId = swSession.addCode({ version: CAD_SCRIPT_REVISION, language: 'brickwright-cad-script', parameters: {}, source: 'return sweep(circle2d(5, 96), [[0,0,0],[30,0,0],[30,40,0]]);' });
 assert.equal(SWEEP_DOCUMENT_VERSION, 88);
 const v88 = await roundTrip(swSession, 88);
 assert.ok(v88.nodes[swId]);
 console.log('PASS: document version 88 (CAD Script sweep) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 89: CAD Script path2d, an outline with true arcs.
 const p2Session = createCadSession();
 const p2Id = p2Session.addCode({ version: 1, language: 'brickwright-cad-script', parameters: {}, source: 'return extrudeProfile(4, path2d([[-5,-5],[5,-5],arc([10,0],[5,5]),[-5,5]]));' });
 assert.equal(PATH_PROFILE_DOCUMENT_VERSION, 89);
 const v89 = await roundTrip(p2Session, 89);
 assert.ok(v89.nodes[p2Id]);
 console.log('PASS: document version 89 (CAD Script path2d) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 90: CAD Script thread and coil (P45f).
 const hxSession = createCadSession();
 const hxId = hxSession.addCode({ version: CAD_SCRIPT_REVISION, language: 'brickwright-cad-script', parameters: {}, source: 'return union(thread(8, 1.25, 12, {clearance: 0.1}), move([30, 0, 0], coil(circle2d(1, 48), 10, 4, 6)));' });
 assert.equal(HELIX_DOCUMENT_VERSION, 90);
 const v90 = await roundTrip(hxSession, 90);
 assert.ok(v90.nodes[hxId]);
 console.log('PASS: document version 90 (CAD Script thread and coil) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 91: ribs (P45g).
 const ribSession = createCadSession();
 const ribBody = ribSession.addCode({ version: CAD_SCRIPT_REVISION, language: 'brickwright-cad-script', parameters: {}, source: 'return subtract(move([0, 0, 15], box(60, 40, 30)), move([0, 0, 23], box(54, 34, 40)));' });
 ribSession.addDatumPlane({ name: 'Level', base: 'XY', offset: 20 });
 const ribLine = ribSession.addSketch({ kind: 'path', id: 'line', points: [[-5, 3], [5, 3]] }, { name: 'Middle', plane: { datum: Object.keys(ribSession.state.document.datumPlanes)[0] } });
 const ribId = ribSession.addRib(ribBody, { sketchId: ribLine, side: 'back', thickness: 2 });
 assert.equal(RIB_DOCUMENT_VERSION, 91);
 const v91 = await roundTrip(ribSession, 91);
 assert.equal(v91.nodes[ribId].kind, 'rib');
 console.log('PASS: document version 91 (ribs) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 92: drawn sketches (the sketcher).
 const drawnSession = createCadSession();
 const drawnId = drawnSession.addSketchExtrusion({ kind: 'drawing', id: 'drawn', points: { a: [0, 0], b: [20, 0], c: [20, 10], d: [0, 10], m: [10, 5] },
  curves: [{ id: 'e', kind: 'line', from: 'a', to: 'b' }, { id: 'f', kind: 'arc', from: 'b', to: 'c', bulge: 0.5 }, { id: 'g', kind: 'line', from: 'c', to: 'd' }, { id: 'h', kind: 'line', from: 'd', to: 'a' }, { id: 'k', kind: 'circle', center: 'm', radius: 2 }],
  rules: [{ id: 'r', kind: 'horizontal', a: 'a', b: 'b' }, { id: 's', kind: 'distance', a: 'a', b: 'b', value: 20 }] }, { name: 'Drawn', plane: 'XY', distance: 5 });
 assert.equal(DRAWN_SKETCH_DOCUMENT_VERSION, 92);
 const v92 = await roundTrip(drawnSession, 92);
 assert.equal(v92.sketches[v92.nodes[drawnId].sketchId].profile.kind, 'drawing');
 console.log('PASS: document version 92 (drawn sketches) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 93: a pattern and text that stay changeable in a drawn sketch.
 const madeSession = createCadSession(), madeDraft = new SketchDraft(emptyDrawing('made'));
 const hole = madeDraft.circle(madeDraft.point([5, 5]), 2);
 madeDraft.repeat([hole], { kind: 'rows', count: 3, across: 10 }, Number);
 madeDraft.text(madeDraft.point([0, 20]), { text: 'Bo', font: 'sans', size: 8, angle: 0 }, sketchLetters('Bo', 'sans'), Number);
 const madeId = madeSession.addSketchExtrusion(madeDraft.profile, { name: 'Made', plane: 'XY', distance: 3 });
 assert.equal(SKETCH_MAKERS_DOCUMENT_VERSION, 93);
 const v93 = await roundTrip(madeSession, 93);
 assert.deepEqual(v93.sketches[v93.nodes[madeId].sketchId].profile.made.map(m => m.kind), ['rows', 'text']);
 console.log('PASS: document version 93 (patterns, curves with handles and text in drawn sketches) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 94: a loft along guide curves; its mesh comes from the exact kernel, so here it is stored without one.
 const loftSession = createCadSession();
 const ring = (name, plane) => loftSession.addSketch({ kind: 'circle', id: name, radius: 10, segments: 64 }, { name, plane });
 loftSession.addDatumPlane({ name: 'Up', base: 'XY', offset: 30 });
 const loftGuide = loftSession.addSketch({ kind: 'path', id: 'guide', points: [[10, 0], [10, 30]], bulges: [.3, 0] }, { name: 'Guide', plane: 'XZ' });
 const loftSections = [{ sketchId: ring('Low', 'XY') }, { sketchId: ring('High', { datum: Object.keys(loftSession.state.document.datumPlanes)[0] }) }];
 const loftId = loftSession.addLoft({ sections: loftSections, guides: [loftGuide] });
 assert.equal(LOFT_DOCUMENT_VERSION, 94);
 const v94 = await roundTrip(loftSession, 94);
 assert.deepEqual([v94.nodes[loftId].kind, v94.nodes[loftId].sections, v94.nodes[loftId].guides], ['loft', loftSections, [loftGuide]]);
 console.log('PASS: document version 94 (lofts through sketches, along guide curves) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');

 // Document version 95: a sketch on a curved face, pushed straight on; the body comes from the exact kernel, so here it is stored without one.
 const curvedSession = createCadSession(), cup = curvedSession.add({ kind: 'cylinder', radius: 20, height: 40, segments: 64 }, { name: 'Cup' });
 const curvedPlane = { face: `${cup}:f0`, at: [20, 0, 5] };
 const embossed = curvedSession.addFaceSketchFeature({ source: cup, sketch: { profile: { kind: 'rectangle', id: 'mark', width: 10, depth: 6 }, plane: curvedPlane, name: 'Mark' }, settings: { operation: 'extrude', size: 1, projected: true } });
 assert.equal(CURVED_SKETCH_DOCUMENT_VERSION, 95);
 const v95 = await roundTrip(curvedSession, 95);
 assert.deepEqual([v95.sketches[v95.nodes[embossed].sketchId].plane, v95.nodes[embossed].projected], [curvedPlane, true]);
 console.log('PASS: document version 95 (sketches on curved faces) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 96: text that follows a circle in a drawn sketch.
 const alongSession = createCadSession(), alongDraft = new SketchDraft(emptyDrawing('along'));
 const rim = alongDraft.circle(alongDraft.point([0, 0]), 20, true);
 alongDraft.text(alongDraft.point([0, 20]), { text: 'Round', font: 'sans', size: 6, angle: 0, along: [rim], flip: true }, sketchLetters('Round', 'sans'), Number);
 const alongId = alongSession.addSketchExtrusion(alongDraft.profile, { name: 'Along', plane: 'XY', distance: 3 });
 assert.equal(TEXT_ALONG_DOCUMENT_VERSION, 96);
 const v96 = await roundTrip(alongSession, 96);
 assert.deepEqual(v96.sketches[v96.nodes[alongId].sketchId].profile.made, alongDraft.profile.made);
 console.log('PASS: document version 96 (text along lines in drawn sketches) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 97: a sketch on a plane that takes the rim of another body.
 const otherSession = createCadSession(), rimPin = otherSession.add({ kind: 'cylinder', radius: 5, height: 20, segments: 64 }, { name: 'Pin' });
 const otherDraft = new SketchDraft(emptyDrawing('other')), rimEdge = { faces: [`${rimPin}:f0`, `${rimPin}:f1`] };
 otherDraft.useFaceEdges([rimEdge], () => ({ points: { m: [0, 0] }, curves: [{ id: 'c', kind: 'circle', center: 'm', radius: 5 }] }), followBody(otherSession.state.document, rimPin, sketchHome(otherSession.state.document, {})));
 const otherId = otherSession.addSketchExtrusion(otherDraft.profile, { name: 'Other', plane: 'XY', distance: 3 });
 assert.equal(OTHER_BODY_EDGES_DOCUMENT_VERSION, 97);
 const v97 = await roundTrip(otherSession, 97);
 assert.deepEqual(v97.sketches[v97.nodes[otherId].sketchId].profile.made, otherDraft.profile.made);
 assert.deepEqual(behindPlaneSketches(v97), []);
 console.log('PASS: document version 97 (edges of other bodies in drawn sketches) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 98: a curve through space and a pipe that follows it.
 const spaceSession = createCadSession(), leadId = spaceSession.addSketch({ kind: 'space', id: 'lead', points: [{ at: [0, 0, 0] }, { at: [0, 0, 20], radius: 5 }, { at: [30, 0, 20], straight: true }, { at: [50, 10, 20], smooth: true }, { at: [50, 30, 30], smooth: true }] }, { name: 'Lead' });
 const tubeId = spaceSession.addSweep({ path: leadId, diameter: 4, wall: 1 });
 assert.equal(SPACE_CURVE_DOCUMENT_VERSION, 98);
 const v98 = await roundTrip(spaceSession, 98);
 assert.deepEqual(v98.sketches[leadId], spaceSession.state.document.sketches[leadId]);
 assert.deepEqual(v98.nodes[tubeId].sweep, spaceSession.state.document.nodes[tubeId].sweep);
 console.log('PASS: document version 98 (curves through space and sweeps that follow them) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 99: sizes and rules between the points of a curve.
 const ruledSession = createCadSession(), ruledId = ruledSession.addSketch({ kind: 'space', id: 'run', points: [{ id: 'p1', at: [0, 0, 0] }, { id: 'p2', at: [0, 0, 20] }, { at: [30, 0, 20] }], rules: [{ id: 'r1', kind: 'along', a: 'p1', b: 'p2', axis: 'z' }, { id: 'r2', kind: 'distance', a: 'p1', b: 'p2', value: 20 }, { id: 'r3', kind: 'fix', point: 'p1', at: [0, 0, 0] }] }, { name: 'Run', plane: 'XY' });
 assert.equal(SPACE_RULES_DOCUMENT_VERSION, 99);
 const v99 = await roundTrip(ruledSession, 99);
 assert.deepEqual(v99.sketches[ruledId], ruledSession.state.document.sketches[ruledId]);
 console.log('PASS: document version 99 (sizes and rules of curves through space) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 100: a curve where two bodies meet, and a direction at a point.
 const metSession = createCadSession(), lying = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], [one, two] = [10, 6].map(size => metSession.add({ kind: 'box', size: [size, size, 40] }));
 const metId = metSession.addSketch({ kind: 'space', id: 'met', points: [{ at: [5, 0, 0], smooth: true, way: [0, 1, 0] }, { at: [0, 5, 0], smooth: true }, { at: [-5, 0, 3], smooth: true }], closed: true, meets: { bodies: [{ body: one, place: lying, was: 'a' }, { body: two, place: lying, was: 'b' }], piece: 0, parts: 2 } }, { name: 'Met', plane: 'XY' });
 assert.equal(MEETING_CURVES_DOCUMENT_VERSION, 100);
 const v100 = await roundTrip(metSession, 100);
 assert.deepEqual(v100.sketches[metId], metSession.state.document.sketches[metId]);
 // Document version 101: a tool that stays after it cut.
 const keepSession = createCadSession(), [keptBlock, keptPunch] = [20, 6].map(size => keepSession.add({ kind: 'box', size: [size, size, 40] })), keptCut = keepSession.combine('subtract', [keptBlock, keptPunch], { keepTools: true });
 assert.equal(KEPT_TOOL_DOCUMENT_VERSION, 101);
 const v101 = await roundTrip(keepSession, 101);
 assert.deepEqual([v101.nodes[keptCut].inputs, v101.roots], [keepSession.state.document.nodes[keptCut].inputs, [keptCut, keptPunch]]);
 // Document version 102: a loft from a sketch on a face.
 const flSession = createCadSession(createDocument(), { kernels }), flBox = flSession.add({ kind: 'box', size: [20, 20, 10] }), flFace = exactBackend.faces(flSession.state.document, [flBox]).bodies[0].faces.find(f => f.normal[2] > .9).name;
 const flA = flSession.addSketch({ kind: 'rectangle', id: 'r', width: 8, depth: 8 }, { name: 'Foot', plane: { face: flFace } }), flB = flSession.addSketch({ kind: 'rectangle', id: 'r', width: 4, depth: 4 }, { name: 'Tip', plane: { face: flFace } }), flLoft = flSession.addLoft({ sections: [{ sketchId: flA }, { sketchId: flB, offset: 10 }] });
 assert.equal(FACE_LOFT_DOCUMENT_VERSION, 102);
 const v102 = await roundTrip(flSession, 102);
 assert.deepEqual(v102.nodes[flLoft].sections.map(s => s.on), [flBox, flBox]);
 console.log('PASS: document version 102 (lofts from sketches on faces) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 103: a finish, and a face with a colour of its own.
 const fcSession = createCadSession(createDocument(), { kernels }), fcBox = fcSession.add({ kind: 'box', size: [20, 20, 10] }), fcFace = exactBackend.faces(fcSession.state.document, [fcBox]).bodies[0].faces.find(f => f.normal[2] > .9).name;
 fcSession.paintFaces(fcBox, [fcFace], { color: '#ff0000', finish: 'metal' }); fcSession.dressBodies({ finish: 'glass' }, [fcBox]);
 assert.equal(FACE_LOOKS_DOCUMENT_VERSION, 103);
 const v103 = await roundTrip(fcSession, 103);
 assert.deepEqual([v103.nodes[fcBox].finish, v103.nodes[fcBox].looks], ['glass', [{ face: fcFace, color: '#ff0000', finish: 'metal' }]]);
 // Document version 104: a loft closed into a ring.
 const rgSession = createCadSession(createDocument(), { kernels }), rgSketches = [['XZ', 20], ['YZ', 20], ['XZ', -20], ['YZ', -20]].map(([plane, x], i) => rgSession.addSketch({ kind: 'circle', id: 'c', radius: 4, segments: 32, center: [x, 0] }, { name: `Ring ${i}`, plane }));
 const rgLoft = rgSession.addLoft({ sections: rgSketches.map(sketchId => ({ sketchId })), ring: true });
 assert.equal(RING_LOFT_DOCUMENT_VERSION, 104);
 const v104 = await roundTrip(rgSession, 104);
 assert.equal(v104.nodes[rgLoft].ring, true);
 // Document version 105: a line along an edge of a body, of true arcs.
 const elSession = createCadSession(createDocument(), { kernels }), elPost = elSession.add({ kind: 'cylinder', radius: 5, height: 10, segments: 32 }), elEdge = exactBackend.edges(elSession.state.document, [elPost]).bodies[0].edges.find(e => e.reference).reference;
 const elId = elSession.addSketch({ kind: 'space', id: 'rim', closed: true, points: [{ at: [5, 0, 5], through: [0, 5, 5] }, { at: [-5, 0, 5], through: [-3, -4, 5] }, { at: [0, -5, 5], through: [3, -4, 5] }], along: { body: elPost, place: lying, was: 'a', edges: [elEdge] } }, { name: 'Rim', plane: 'XY' });
 assert.equal(EDGE_LINE_DOCUMENT_VERSION, 105);
 const v105 = await roundTrip(elSession, 105);
 assert.deepEqual(v105.sketches[elId], elSession.state.document.sketches[elId]);
 // Document version 106: a hole of a finished body, moved and turned.
 const mvSession = createCadSession(createDocument(), { kernels }), mvPlate = mvSession.add({ kind: 'box', size: [60, 40, 10] }), mvDrill = mvSession.add({ kind: 'cylinder', radius: 4, height: 30, segments: 32 });
 mvSession.combine('subtract', [mvPlate, mvDrill]);
 const mvRoot = mvSession.state.document.roots[0], mvFace = exactBackend.faces(mvSession.state.document, [mvRoot]).bodies[0].faces.find(f => f.surface === 'cylinder').name;
 const [mvId] = mvSession.withKernel(exactKernelIdentity, () => mvSession.addExactFeatures([{ source: mvRoot, settings: { operation: 'move-faces', size: 0, faces: [{ face: mvFace }], shift: [12, 0, 0], turn: { axis: [1, 0, 0], angle: 10 } } }]));
 assert.equal(MOVE_FACES_DOCUMENT_VERSION, 106);
 const v106 = await roundTrip(mvSession, 106);
 assert.deepEqual(v106.nodes[mvId], mvSession.state.document.nodes[mvId]);
 assert.ok(Math.abs(exactBackend.measure(v106, [mvId]).bodies[0].volume - (24000 - Math.PI * 160 / Math.cos(Math.PI / 18))) < 1e-3);
 // Document version 107: a flat face laid on a slanted plane.
 const rfSession = createCadSession(createDocument(), { kernels }), rfBox = rfSession.add({ kind: 'box', size: [60, 40, 10] });
 const [rfId] = rfSession.withKernel(exactKernelIdentity, () => rfSession.addExactFeatures([{ source: rfBox, settings: { operation: 'replace-faces', size: 2, faces: [{ faceNormal: [0, 0, 1], outermost: true }], neutral: { origin: [0, 0, 5], normal: [0.1, 0, 1] } } }]));
 assert.equal(REPLACE_FACE_DOCUMENT_VERSION, 107);
 const v107 = await roundTrip(rfSession, 107);
 assert.deepEqual(v107.nodes[rfId], rfSession.state.document.nodes[rfId]);
 // Document version 108: an assembly sheet with the hole table.
 const htSession = createCadSession(createDocument(), { kernels }); htSession.add({ kind: 'box', size: [60, 40, 10] });
 htSession.saveDrawingSheet({ title: 'Holes', source: { kind: 'assembly' }, scale: '1:1', hiddenLines: true, holeTable: true });
 assert.equal(HOLE_TABLE_DOCUMENT_VERSION, 108);
 const v108 = await roundTrip(htSession, 108);
 assert.deepEqual(v108.drawings, htSession.state.document.drawings);
 // Document version 109: a dome, a face split along a plane and one split along a sketch.
 const dsSession = createCadSession(createDocument(), { kernels }), dsRun = settings => dsSession.withKernel(exactKernelIdentity, () => dsSession.addExactFeatures([{ source: dsSession.state.document.roots[0], settings }]))[0];
 dsSession.add({ kind: 'box', size: [60, 40, 10] });
 const dsIds = [dsRun({ operation: 'split-faces', size: 20, faces: [{ faceNormal: [0, -1, 0], outermost: true }], neutral: { faceNormal: [1, 0, 0], outermost: true } }), dsRun({ operation: 'dome-faces', size: 5, faces: [{ faceNormal: [0, 0, 1], outermost: true }] })];
 const dsUnder = exactBackend.faces(dsSession.state.document, dsSession.state.document.roots).bodies[0].faces.find(face => face.normal[2] < -0.999).name;
 dsIds.push(dsSession.withKernel(exactKernelIdentity, () => dsSession.addFaceSketchFeature({ source: dsSession.state.document.roots[0], sketch: { profile: { kind: 'circle', id: 'mark', radius: 8, segments: 48 }, plane: { face: dsUnder } }, settings: { operation: 'mark', size: 0 } })));
 assert.equal(DOME_SPLIT_DOCUMENT_VERSION, 109);
 const v109 = await roundTrip(dsSession, 109);
 for (const id of dsIds) assert.deepEqual(v109.nodes[id], dsSession.state.document.nodes[id]);
 assert.ok(Math.abs(exactBackend.measure(v109, [dsIds[2]]).bodies[0].volume - (24000 + 5 * 2400 * 4 / 9)) < 1e-3);
 // Document version 110: a pattern along a curve through space.
 const ppSession = createCadSession(createDocument(), { kernels }), ppBox = ppSession.add({ kind: 'box', size: [2, 4, 6] });
 const ppWay = ppSession.addSketch({ kind: 'space', id: 'way', points: [{ at: [0, 0, 0] }, { at: [30, 0, 0], radius: 5 }, { at: [30, 40, 10] }] }, { name: 'Way' });
 const ppId = ppSession.patternBody(ppBox, { mode: 'path', path: ppWay, count: 4, spacing: 15, start: 2, reverse: true, fixed: true });
 assert.equal(PATH_PATTERN_DOCUMENT_VERSION, 110);
 const v110 = await roundTrip(ppSession, 110);
 assert.deepEqual(v110.nodes[ppId], ppSession.state.document.nodes[ppId]);
 assert.deepEqual(v110.sketches, ppSession.state.document.sketches);
 console.log('PASS: document version 110 (patterns along a line) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 console.log('PASS: document version 109 (domes and split faces) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 console.log('PASS: document version 108 (a sheet with the hole table) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 console.log('PASS: document version 107 (replaced faces) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 console.log('PASS: document version 106 (moved and turned faces) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 console.log('PASS: document version 105 (lines along edges of a body) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 console.log('PASS: document version 104 (lofts closed into a ring) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 111: custom thread flank angle and thread-clearance printer fit.
 const thSession = createCadSession();
 thSession.addCode({ version: CAD_SCRIPT_REVISION, language: 'brickwright-cad-script', parameters: {}, source: 'param gap: mm = 0.2 fit "Thread clearance";\nreturn thread(14, 2.5, 16, {angle: 90, clearance: gap});' }, 'Printable bolt');
 assert.equal(PRINTABLE_THREAD_DOCUMENT_VERSION, 111);
 const v111 = await roundTrip(thSession, 111);
 assert.ok(manifold.evaluate(v111).bodies[0].volume > 1000, 'printable thread builds');
 console.log('PASS: document version 111 (printable thread flank angle and thread-clearance fit) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 112: named 2D profile let bindings and teardrop2d.
 const tdSession = createCadSession();
 tdSession.addCode({ version: CAD_SCRIPT_REVISION, language: 'brickwright-cad-script', parameters: {}, source: 'let bore = teardrop2d(5, 43);\nreturn subtract(move([0, 0, 10], box(24, 24, 20)), move([0, 14, 10], rotate([90, 0, 0], extrudeProfile(28, bore))));' }, 'Teardrop block');
 assert.equal(PROFILE_LET_AND_TEARDROP_DOCUMENT_VERSION, 112);
 const v112 = await roundTrip(tdSession, 112);
 assert.ok(manifold.evaluate(v112).bodies[0].volume > 5000, 'named 2D profile + teardrop2d builds');
 console.log('PASS: document version 112 (named 2D profiles and teardrop2d) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 113: patterns and pipes along a line drawn on a flat face of a body.
 const fpSession = createCadSession(createDocument(), { kernels });
 const fpBase = fpSession.add({ kind: 'box', size: [50, 30, 12] }, { name: 'Plate', transform: { ...identityTransform(), position: [0, 0, 6] } });
 const fpTop = exactBackend.faces(fpSession.state.document, [fpBase]).bodies[0].faces.find(f => f.surface === 'plane' && f.normal[2] > 0.999).name;
 fpSession.addSketch({ kind: 'path', id: 'fp', points: [[-18, 0], [18, 0]] }, { name: 'FaceRail', plane: { face: fpTop } });
 fpSession.add({ kind: 'box', size: [4, 4, 6] }, { name: 'Pin', transform: { ...identityTransform(), position: [-18, 0, 15] } });
 await createCommandRunner(fpSession, { exact: host }).runAsync('pattern "Pin" path "FaceRail" 4');
 await createCommandRunner(fpSession, { exact: host }).runAsync('pipe "FaceRail" 4 --name "FacePipe"');
 assert.equal(FACE_PATH_DOCUMENT_VERSION, 113);
 const v113 = await roundTrip(fpSession, 113);
 assert.equal(manifold.evaluate(v113).bodies.length, 3);
 console.log('PASS: document version 113 (patterns and pipes along a face sketch) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 114: up-to-face extrusion and cut end condition with signed offset.
 const utSession = createCadSession(createDocument(), { kernels });
 utSession.add({ kind: 'box', size: [40, 30, 20] }, { name: 'Block', transform: { ...identityTransform(), position: [0, 0, 10] } });
 await createCommandRunner(utSession, { exact: host }).runAsync('face-sketch cut up-to bottom "Block" --face top --rect 10x10 --offset -2');
 assert.equal(UP_TO_FACE_DOCUMENT_VERSION, 114);
 const v114 = await roundTrip(utSession, 114);
 assert.ok(Math.abs(manifold.evaluate(v114).bodies[0].volume - 22200) < 1, 'up-to-face cut displays 22200 mm³');
 console.log('PASS: document version 114 (up-to-face extrusion and cut) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 115: two-axis linear body patterns.
 const gridSession = createCadSession(createDocument(), { kernels });
 gridSession.add({ kind: 'box', size: [4, 6, 8] }, { name: 'Pin' });
 await createCommandRunner(gridSession).runAsync('pattern "Pin" linear x 3 12 grid y 2 -14');
 assert.equal(GRID_PATTERN_DOCUMENT_VERSION, 115);
 const v115 = await roundTrip(gridSession, 115);
 const grid = manifold.evaluate(v115).bodies[0];
 assert.ok(Math.abs(grid.volume - 1152) < 0.1);
 assert.deepEqual(grid.bounds, { min: [-2, -17, -4], max: [26, 3, 4] });
 console.log('PASS: document version 115 (two-axis linear patterns) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 116: an irregular layout driven by named sketch points.
 const pointSession = createCadSession(createDocument(), { kernels });
 pointSession.addSketch({ kind: 'drawing', id: 'layout', points: { a: [10, 0], b: [30, 12], c: [16, 26] }, curves: [] }, { name: 'Layout' });
 pointSession.add({ kind: 'box', size: [4, 6, 8] }, { name: 'Pin' });
 await createCommandRunner(pointSession).runAsync('pattern "Pin" points "Layout" all');
 assert.equal(POINT_PATTERN_DOCUMENT_VERSION, 116);
 const v116 = await roundTrip(pointSession, 116);
 const pointPattern = manifold.evaluate(v116).bodies[0];
 assert.ok(Math.abs(pointPattern.volume - 576) < 0.1);
 assert.deepEqual(pointPattern.bounds, { min: [8, -3, -4], max: [32, 29, 4] });
 console.log('PASS: document version 116 (sketch-point body patterns) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 117: offset the outside of a flat face and pull its new profile.
 const pullSession = createCadSession(createDocument(), { kernels });
 pullSession.add({ kind: 'box', size: [40, 30, 10] }, { name: 'Plate' });
 await createCommandRunner(pullSession, { exact: exactHost }).runAsync('offset-pull -4 "Plate" --face top --offset -3');
 assert.equal(FACE_BOUNDARY_PULL_DOCUMENT_VERSION, 117);
 const v117 = await roundTrip(pullSession, 117);
 assert.ok(Math.abs(manifold.evaluate(v117).bodies[0].volume - 8736) < 0.1);
 console.log('PASS: document version 117 (face boundary offset and pull) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 118: construction-line revolve axis and flat face-sketch revolution.
 const revSession = createCadSession(createDocument(), { kernels });
 const revBase = revSession.add({ kind: 'box', size: [40, 30, 20] }, { name: 'Block', transform: { ...identityTransform(), position: [0, 0, 10] } });
 const revTop = exactBackend.faces(revSession.state.document, [revBase]).bodies[0].faces.find(f => f.surface === 'plane' && f.normal[2] > 0.999).name;
 revSession.addSketch({ kind: 'drawing', id: 'frev', points: { p0: [2, 2], p1: [10, 2], p2: [10, 8], p3: [2, 8], a0: [0, -2], a1: [12, -2] }, curves: [
  { id: 'c0', kind: 'line', from: 'p0', to: 'p1' }, { id: 'c1', kind: 'line', from: 'p1', to: 'p2' },
  { id: 'c2', kind: 'line', from: 'p2', to: 'p3' }, { id: 'c3', kind: 'line', from: 'p3', to: 'p0' },
  { id: 'ax', kind: 'line', from: 'a0', to: 'a1', construction: true },
 ] }, { name: 'FaceRev', plane: { face: revTop } });
 await createCommandRunner(revSession, { exact: exactHost }).runAsync('revolve "FaceRev" 360 axis line ax');
 assert.equal(REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION, 118);
 const v118 = await roundTrip(revSession, 118);
 const revBody = manifold.evaluate(v118).bodies.find(b => v118.nodes[b.id].kind === 'revolution');
 assert.ok(revBody && Math.abs(revBody.volume - Math.PI * (100 - 16) * 8) < 25, `revolved volume ${revBody?.volume}`);
 console.log('PASS: document version 118 (construction-line revolve axis and face-sketch revolution) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 119: named exact connector anchors and a limited slider through them.
 const slideSession = createCadSession(createDocument(), { kernels });
 const rail = slideSession.add({ kind: 'box', size: [40, 30, 10] }, { name: 'Rail', transform: { ...identityTransform(), position: [0, 0, 5] } });
 const shoe = slideSession.add({ kind: 'box', size: [8, 8, 4] }, { name: 'Shoe', transform: { ...identityTransform(), position: [15, 20, 30] } });
 const connectorCmd = createCommandRunner(slideSession, { exact: exactHost });
 const topFor = id => exactBackend.faces(slideSession.state.document, [id]).bodies[0].faces.find(f => f.surface === 'plane' && f.normal[2] > 0.999).name;
 await connectorCmd.runAsync(`mate connector add "Guide" "Rail" face ${topFor(rail)}`);
 await connectorCmd.runAsync(`mate connector add "Runner" "Shoe" face ${topFor(shoe)} offset 0,0,-4`);
 await connectorCmd.runAsync('mate slider 0..15 "Rail" "Guide" "Shoe" "Runner"');
 assert.equal(MATE_CONNECTOR_DOCUMENT_VERSION, 119);
 const v119 = await roundTrip(slideSession, 119);
 const [guide, runner] = v119.assembly.connectors;
 const [slideMate] = v119.assembly.mates;
 assert.equal(slideMate.a.connector, guide.id);
 assert.equal(slideMate.b.connector, runner.id);
 const plan = planMateMotion(v119, slideMate.id, exactBackend.faces(v119, [rail, shoe]).bodies);
 assert.deepEqual(plan.range, [0, 15]);
 assert.ok(Math.abs(plan.value - 15) < 1e-6);
 assert.ok(Math.abs(applyMotion(plan.pose(0).get(shoe), v119.nodes[shoe].transform.position)[2] - 12) < 1e-6);
 console.log('PASS: document version 119 (named mate connectors and a slider with limits) survives the real Brickwright SB3 writer and loader unchanged and previews its endpoint.');
 // Document version 120: an exact sheet with a circular detail and automatic center marks.
 const drawingSession = createCadSession(createDocument());
 drawingSession.add({kind: 'box', size: [40, 30, 8]}, {name: 'Plate', transform: identityTransform()});
 const detail = {view: 0, center: [15, 0], radius: 8, magnification: 3};
 drawingSession.saveDrawingSheet({title: 'Plate drawing', source: {kind: 'assembly'}, scale: '1:1',
  hiddenLines: false, exactEdges: true, centerMarks: true, detail});
 assert.equal(DRAWING_DETAIL_DOCUMENT_VERSION, 120);
 const v120 = await roundTrip(drawingSession, 120);
 assert.deepEqual(v120.drawings[0].detail, detail);
 assert.equal(v120.drawings[0].centerMarks, true);
 console.log('PASS: document version 120 (exact drawing detail and center marks) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 121: CAD Script 2D shape primitives (slot2d, roundedRectangle2d, regularPolygon2d).
 const shapes2dSession = createCadSession(createDocument());
 shapes2dSession.addCode({ version: CAD_SCRIPT_REVISION, language: 'brickwright-cad-script', parameters: {}, source: 'return extrudeProfile(8, subtract2d(roundedRectangle2d(40, 24, 5), union2d(move2d(-10, 0, slot2d(10, 4)), move2d(10, 0, regularPolygon2d(6, 7)))));' }, 'Slotted bracket');
 assert.equal(CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION, 121);
 const v121 = await roundTrip(shapes2dSession, 121);
 const shapes2dVol = manifold.evaluate(v121).bodies[0].volume;
 const expectedShapes2dVol = 8 * (40 * 24 - (4 - Math.PI) * 25 - (6 * 4 + Math.PI * 4) - (Math.sqrt(3) / 2) * 49);
 assert.ok(Math.abs(shapes2dVol - expectedShapes2dVol) < 20, `2D shapes plate volume ${shapes2dVol}, expected ~${expectedShapes2dVol.toFixed(1)}`);
 console.log('PASS: document version 121 (CAD Script slot2d, roundedRectangle2d and regularPolygon2d) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 // Document version 122: 2D and 3D polar patterns in CAD Script.
 const patternsSession = createCadSession(createDocument());
 patternsSession.addCode({ version: CAD_SCRIPT_REVISION, language: 'brickwright-cad-script', parameters: {}, source: 'let flange = subtract2d(circle2d(24, 64), polarRepeat2d(6, move2d(16, 0, circle2d(2.5, 32))));\nlet lugs = polarRepeat(4, [0, 0, 1], move([26, 0, 3], box(6, 6, 6)));\nreturn union(extrudeProfile(6, flange), lugs);' }, 'Bolt flange');
 assert.equal(CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION, 122);
 const v122 = await roundTrip(patternsSession, 122);
 const patternsVol = manifold.evaluate(v122).bodies[0].volume;
 const flangeRadius = 24;
 const halfLug = 3;
 const innerLugEdge = 26 - halfLug;
 // Each lug overlaps the rim. Integrate the circular strip inside the lug
 // and subtract it once from the summed areas before extruding.
 const rimOverlap = halfLug * Math.sqrt(flangeRadius ** 2 - halfLug ** 2)
  + flangeRadius ** 2 * Math.asin(halfLug / flangeRadius) - 2 * halfLug * innerLugEdge;
 const expectedPatternsVol = 6 * (Math.PI * (flangeRadius ** 2 - 6 * 2.5 ** 2) + 4 * (36 - rimOverlap));
 assert.ok(Math.abs(patternsVol - expectedPatternsVol) < 20, `patterns flange volume ${patternsVol}, expected ~${expectedPatternsVol.toFixed(1)}`);
 console.log('PASS: document version 122 (CAD Script polarRepeat and polarRepeat2d) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 console.log('PASS: document version 103 (finishes and colours of faces) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 console.log('PASS: document version 101 (tools that stay after a cut) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
 console.log('PASS: document version 100 (curves where bodies meet, directions at points) survives the real Brickwright SB3 writer and loader unchanged and parses with this SDK.');
} finally { delete globalThis.localStorage; delete globalThis.window; delete globalThis.CustomEvent; }
