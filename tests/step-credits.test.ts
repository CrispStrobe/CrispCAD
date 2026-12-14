// SPDX-License-Identifier: BSD-3-Clause
import { expect, it } from 'vitest';
import { creditStep, createCadSession, exportPolicy, licenceTerms } from '@brickwright/cad-core';
// @ts-expect-error plain JavaScript host
import { createCodeHost } from '../apps/mcp/host.mjs';

it('exports credited parts as STEP and OBJ with the credits in comments, and asks before non-commercial ones', async () => {
  const host = await createCodeHost();
  try {
    const revision = async () => (await host.call('cad_get_model')).revision;
    await host.call('cad_create_code_object', { source: 'return box(10,20,30);', name: 'Halter', expectedRevision: await revision() });
    const before = await host.call('cad_export_step');
    await host.call('cad_run_commands', { commands: 'licence "Halter" CC-BY-SA-4.0 --title "Großer Bügel */ DATA;" --author "Zoë 工" --source https://example.org/b', expectedRevision: await revision() });
    const step = Buffer.from((await host.call('cad_export_step')).base64, 'base64').toString('latin1');
    expect(step).toMatch(/^ISO-10303-21;\n\/\* Contains "Grosser Bugel \* \/ DATA;" by Zoe U\+5DE5 \(https:\/\/example\.org\/b\), licence CC-BY-SA-4\.0\. \*\//);
    expect(/^[\x00-\x7f]*$/.test(step)).toBe(true);
    // The exact kernel still reads the file as the same solid.
    const read = async (base64: string) => (await host.call('cad_step_evidence', { name: 'a.step', base64 })).bodies;
    expect(JSON.stringify((await read(Buffer.from(step, 'latin1').toString('base64'))).map((b: any) => b.volume ?? b.volumeMm3))).toBe(JSON.stringify((await read(before.base64)).map((b: any) => b.volume ?? b.volumeMm3)));

    await host.call('cad_run_commands', { commands: 'licence "Halter" CC-BY-NC-4.0 --title "Vase" --author "Ada"', expectedRevision: await revision() });
    for (const tool of ['cad_export_step', 'cad_export_obj']) await expect(host.call(tool)).rejects.toThrow(/non-commercial use only: Vase/);
    await expect(host.call('cad_run_commands', { commands: 'export step "Halter"', expectedRevision: await revision() })).rejects.toThrow(/non-commercial/);
    const run = await host.call('cad_run_commands', { commands: 'export step "Halter" --non-commercial', expectedRevision: await revision() });
    const file = run.results[0].file;
    expect(file.text ?? Buffer.from(file.base64, 'base64').toString()).toContain('Non-commercial use only: Vase');
    const obj = Buffer.from((await host.call('cad_export_obj', { nonCommercial: true })).files[0].base64, 'base64').toString();
    expect(obj).toMatch(/^# Non-commercial use only: Vase/);
  } finally { await host.dispose(); }
}, 120_000);

it('leaves the files of one’s own models untouched', () => {
  const session = createCadSession(); session.addCode({ version: 1, language: 'brickwright-cad-script', source: 'return box(1,1,1);', parameters: {} });
  expect(creditStep('ISO-10303-21;\nHEADER;', exportPolicy(session.state.document, 'step'))).toBe('ISO-10303-21;\nHEADER;');
  expect(licenceTerms('CC-BY-SA-4.0')?.shareAlike).toBe(true);
});
