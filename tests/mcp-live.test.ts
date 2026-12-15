// SPDX-License-Identifier: BSD-3-Clause
import { afterEach, expect, it } from 'vitest';
import { createCadSession, type CadDocument } from '@brickwright/cad-core';
// @ts-expect-error plain JavaScript host
import { createCodeHost } from '../apps/mcp/host.mjs';
// @ts-expect-error plain JavaScript link
import { createLiveLink } from '../apps/mcp/live.mjs';

const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const done of cleanup.splice(0).reverse()) await done(); });
const box = (size: number) => ({ version: 1 as const, language: 'brickwright-cad-script' as const, source: `return box(${size},10,10);`, parameters: {} });
async function start(options = {}) {
  const host = await createCodeHost(options); cleanup.push(() => host.dispose());
  const { address } = await host.call('cad_live_session'), url = new URL(address), token = url.hash.slice(1);
  const send = async (path: string, body?: unknown, session?: string, code = token) => {
    const response = await fetch(url.origin + path, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${code}`, ...(session ? { 'x-session': session } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, value: await response.json() as any };
  };
  return { host, url, send };
}

it('works in the open editor: reads its model, proposes edits, follows its changes', async () => {
  const { host, send } = await start(), editor = createCadSession(); cleanup.push(() => editor.dispose());
  editor.addCode(box(10), 'Mine');
  const { value: { session } } = await send('/connect', { document: editor.state.document, version: 1 });
  const read = await host.call('cad_get_model');
  expect(read.objects.map((o: any) => o.name)).toEqual(['Mine']);
  expect(await host.call('cad_live_session')).toMatchObject({ connected: true });

  // A tool's edit waits for the editor and lands there as one Undo step, ids kept.
  const edit = host.call('cad_create_code_object', { source: 'return box(5,5,5);', name: 'Agent', expectedRevision: read.revision });
  const { value: { proposal } } = await send('/next', undefined, session);
  expect(proposal.base).toBe(1);
  editor.replaceDocument(proposal.document as CadDocument, proposal.label);
  await send('/answer', { id: proposal.id, applied: true, version: 2 }, session);
  expect((await edit).committed ?? true).toBeTruthy();
  expect(editor.state.document.roots).toHaveLength(2);
  expect(editor.state.document.roots[0]).toBe(read.objects[0].id);

  // The user's own change arrives here and makes the agent's old revision stale.
  const before = (await host.call('cad_get_model')).revision;
  editor.undo(); await send('/change', { document: editor.state.document, label: 'Undo', version: 3 }, session);
  await expect(host.call('cad_create_code_object', { source: 'return box(1,1,1);', expectedRevision: before })).rejects.toThrow(/revision/i);
  expect((await host.call('cad_get_model')).objects).toHaveLength(1);
}, 60_000);

it('changes nothing when the editor refuses, and says why', async () => {
  const { host, send } = await start(), editor = createCadSession(); cleanup.push(() => editor.dispose()); editor.addCode(box(10), 'Mine');
  const { value: { session } } = await send('/connect', { document: editor.state.document, version: 1 });
  const { revision } = await host.call('cad_get_model');
  const edit = host.call('cad_create_code_object', { source: 'return box(5,5,5);', expectedRevision: revision }), outcome = expect(edit).rejects.toThrow(/changed the model/);
  const { value: { proposal } } = await send('/next', undefined, session);
  await send('/answer', { id: proposal.id, applied: false, version: 1 }, session); await outcome;
  expect(await host.call('cad_get_model')).toMatchObject({ revision, objects: [{ name: 'Mine' }] });
}, 60_000);

it('lets in only the right code, host name and one editor', async () => {
  const { host, url, send } = await start(), editor = createCadSession(); cleanup.push(() => editor.dispose());
  expect((await send('/connect', { document: editor.state.document, version: 1 }, undefined, '0'.repeat(48))).status).toBe(401);
  expect((await send('/connect', { document: editor.state.document, version: 1 })).status).toBe(200);
  expect((await send('/connect', { document: editor.state.document, version: 1 })).status).toBe(409);
  expect((await send('/next', undefined, 'someone-else')).status).toBe(410);
  const { request } = await import('node:http');
  const rebound = await new Promise(resolve => { const r = request({ host: '127.0.0.1', port: url.port, path: '/connect', method: 'POST', headers: { host: 'evil.example' } }, response => { response.resume(); resolve(response.statusCode); }); r.end(); });
  expect(rebound).toBe(403);
  expect(await host.call('cad_live_session', { close: true })).toMatchObject({ open: false });
  await expect(fetch(url.origin)).rejects.toThrow();
}, 60_000);

// P16: the user sees the change first and chooses Apply or Discard; the agent learns how it ended.
it('waits while the user looks, and tells the agent who applied it', async () => {
  // A one-second time limit: the user's two seconds of looking do not count against it.
  const { host, send } = await start({ commandSeconds: 1 }), editor = createCadSession(); cleanup.push(() => editor.dispose()); editor.addCode(box(10), 'Mine');
  const { value: { session } } = await send('/connect', { document: editor.state.document, version: 1, review: true });
  expect(await host.call('cad_live_session')).toMatchObject({ connected: true, review: true });
  const { revision } = await host.call('cad_get_model');
  const edit = host.call('cad_create_code_object', { source: 'return box(5,5,5);', name: 'Agent', expectedRevision: revision });
  const { value: { proposal } } = await send('/next', undefined, session);
  expect(await send('/answer', { id: proposal.id, reviewing: true }, session)).toMatchObject({ status: 200, value: {} });
  await new Promise(resolve => setTimeout(resolve, 2000));
  editor.replaceDocument(proposal.document as CadDocument, proposal.label);
  await send('/answer', { id: proposal.id, outcome: 'applied', by: 'user', reason: 'looks right', applied: true, version: 2 }, session);
  expect(await edit).toMatchObject({ live: { outcome: 'applied', by: 'user', reason: 'looks right' } });
  expect((await host.call('cad_get_model')).objects.map((o: any) => o.name)).toEqual(['Mine', 'Agent']);
  // The switch in the editor: changes apply at once, and the agent can see that.
  await send('/review', { review: false }, session);
  expect(await host.call('cad_live_session')).toMatchObject({ review: false });
}, 60_000);

it('gives the agent the reason the user typed when they discard, and changes nothing', async () => {
  const { host, send } = await start(), editor = createCadSession(); cleanup.push(() => editor.dispose()); editor.addCode(box(10), 'Mine');
  const { value: { session } } = await send('/connect', { document: editor.state.document, version: 1, review: true });
  const { revision } = await host.call('cad_get_model');
  const edit = host.call('cad_create_code_object', { source: 'return box(5,5,5);', expectedRevision: revision });
  const outcome = expect(edit).rejects.toThrow('The user looked at this change and discarded it. Their reason: “Make it 5 mm thinner”. Nothing was changed.');
  const { value: { proposal } } = await send('/next', undefined, session);
  await send('/answer', { id: proposal.id, reviewing: true }, session);
  await send('/answer', { id: proposal.id, outcome: 'discarded', reason: 'Make it 5 mm thinner', applied: false, version: 1 }, session); await outcome;
  expect(await host.call('cad_get_model')).toMatchObject({ revision, objects: [{ name: 'Mine' }] });
  // A change that does not build in the editor says so instead of blaming the user.
  const second = host.call('cad_create_code_object', { source: 'return box(6,6,6);', expectedRevision: revision }), failed = expect(second).rejects.toThrow('The change did not build in the editor: Geometry exceeded 30 seconds. Nothing was changed.');
  const { value: { proposal: next } } = await send('/next', undefined, session);
  await send('/answer', { id: next.id, outcome: 'failed', reason: 'Geometry exceeded 30 seconds.', applied: false, version: 1 }, session); await failed;
}, 60_000);

it('stops waiting after the review time and tells the editor to withdraw the change', async () => {
  const link = await createLiveLink({ adopt: async () => {}, reviewMs: 300 }); cleanup.push(() => link.close());
  const url = new URL(link.address), token = url.hash.slice(1);
  const send = async (path: string, body?: unknown, session?: string) => (await fetch(url.origin + path, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${token}`, ...(session ? { 'x-session': session } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })).json() as Promise<any>;
  const { session } = await send('/connect', { document: createCadSession().state.document, version: 1 });
  expect(link.review).toBe(true);
  const waiting = link.propose({}, 'Edit'), outcome = expect(waiting).rejects.toThrow('The user did not decide within 10 minutes. Nothing was changed.');
  const { proposal } = await send('/next', undefined, session);
  expect(await send('/answer', { id: proposal.id, reviewing: true }, session)).toEqual({});
  await outcome;
  expect(await send('/answer', { id: proposal.id, reviewing: true }, session)).toEqual({ withdrawn: true });
}, 30_000);

// P21: the agent reads the selection, asks the user to point, or offers variants.
it('reads the selection and asks the user to point, as stable names', async () => {
  const { host, send } = await start(), editor = createCadSession(); cleanup.push(() => editor.dispose());
  const plate = editor.addCode(box(10), 'Plate');
  const { value: { session } } = await send('/connect', { document: editor.state.document, version: 1 });
  // Without an answer from the editor nothing is invented.
  const reading = host.call('cad_get_selection');
  const { value: { question } } = await send('/next', undefined, session);
  expect(question).toMatchObject({ kind: 'selection' });
  await send('/answer', { id: question.id, outcome: 'answered', picked: { bodies: [{ id: plate, name: 'Plate' }] } }, session);
  expect(await reading).toMatchObject({ selection: { bodies: [{ id: plate, name: 'Plate' }] }, dataFromModel: expect.anything() });

  const asking = host.call('cad_ask_user', { question: 'Which face gets the label?', pick: 'faces', body: 'Plate' });
  const { value: { question: pick } } = await send('/next', undefined, session);
  expect(pick).toMatchObject({ kind: 'pick', pick: 'faces', min: 1, max: 1, body: plate, text: 'Which face gets the label?' });
  await send('/answer', { id: pick.id, reviewing: true }, session);
  await send('/answer', { id: pick.id, outcome: 'answered', picked: { bodies: [{ id: plate, name: 'Plate' }], body: { id: plate, name: 'Plate' }, faces: [{ name: `${plate}:f5`, description: 'Plate top' }] }, reason: 'the top' }, session);
  expect(await asking).toMatchObject({ answered: true, picked: { faces: [{ name: `${plate}:f5` }] }, note: 'the top' });

  const declined = host.call('cad_ask_user', { question: 'Which edge?', pick: 'edges' }), outcome = expect(declined).rejects.toThrow('The user did not answer. Their reason: “Round none of them”.');
  const { value: { question: second } } = await send('/next', undefined, session);
  await send('/answer', { id: second.id, outcome: 'declined', reason: 'Round none of them' }, session); await outcome;
  await expect(host.call('cad_ask_user', { question: 'x', pick: 'edges', variants: [{ label: 'A', commands: 'box 1,1,1' }, { label: 'B', commands: 'box 2,2,2' }] })).rejects.toThrow('Give either pick or variants.');
}, 60_000);

it('offers variants built on copies; the chosen one applies without being shown again', async () => {
  const { host, send } = await start(), editor = createCadSession(); cleanup.push(() => editor.dispose());
  editor.addCode(box(10), 'Plate');
  const { value: { session } } = await send('/connect', { document: editor.state.document, version: 1, review: true });
  const { revision } = await host.call('cad_get_model');
  const asking = host.call('cad_ask_user', { question: 'How far apart?', expectedRevision: revision, variants: [{ label: 'Close', commands: 'box 5,5,5 20,0,0' }, { label: 'Far', commands: 'box 5,5,5 60,0,0' }] });
  const { value: { question } } = await send('/next', undefined, session);
  expect(question.kind).toBe('choose');expect(question.variants.map((v: any) => v.label)).toEqual(['Close', 'Far']);
  expect(question.variants[1].document.roots).toHaveLength(2);
  await send('/answer', { id: question.id, outcome: 'answered', chosen: 2 }, session);
  // The chosen variant comes as a change marked chosen; the editor applies it.
  const { value: { proposal } } = await send('/next', undefined, session);
  expect(proposal).toMatchObject({ chosen: true, label: 'Far' });
  editor.replaceDocument(proposal.document as CadDocument, proposal.label);
  await send('/answer', { id: proposal.id, outcome: 'applied', by: 'user', applied: true, version: 2 }, session);
  expect(await asking).toMatchObject({ committed: true, chosen: { index: 2, label: 'Far' } });
  expect((await host.call('cad_get_model')).objects).toHaveLength(2);
  await expect(host.call('cad_ask_user', { question: 'x', variants: [{ label: 'A', commands: '// nothing' }, { label: 'B', commands: '// nothing' }] })).rejects.toThrow('Variant 1 (A) changes nothing.');
}, 60_000);
