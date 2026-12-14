// SPDX-License-Identifier: BSD-3-Clause
import { describe, expect, it } from 'vitest';
import { createCadSession, licenceTerms, assertLicenceForImport, attributedExport, exportTerms, importKernelCADFile, parseDocument, parseEditCommand, NonCommercialUseError } from '@brickwright/cad-core';

const box = (session: ReturnType<typeof createCadSession>, name: string) => session.addCode({ version: 1, language: 'brickwright-cad-script', source: 'return box(10,10,10);', parameters: {} }, name);
const run = (session: ReturnType<typeof createCadSession>, line: string) => parseEditCommand(session, 'licence', line).run(session) as string;

describe('licence names', () => {
  it.each([
    ['CC-BY-NC-SA-4.0', 'CC-BY-NC-SA-4.0'], ['CC BY-NC 4.0', 'CC-BY-NC-4.0'], ['cc by-sa 3.0', 'CC-BY-SA-3.0'],
    ['Creative Commons - Attribution - Non-Commercial - Share Alike 4.0', 'CC-BY-NC-SA-4.0'],
    ['https://creativecommons.org/licenses/by-nd/4.0/', 'CC-BY-ND-4.0'], ['CC0 1.0', 'CC0-1.0'], ['mit', 'MIT'],
  ])('%s is %s', (name, id) => expect(licenceTerms(name)?.id).toBe(id));
  it('does not guess a missing version or an unknown licence', () => {
    expect(licenceTerms('CC BY-NC')).toBeUndefined();
    expect(licenceTerms('Personal use')).toBeUndefined();
    expect(() => assertLicenceForImport('Personal use', 'Vase')).toThrow(/not one CrispCAD knows/);
    expect(() => assertLicenceForImport('CC-BY-NC-ND-4.0', 'Vase', { nonCommercial: true })).toThrow(/changed versions/);
  });
});

describe('recorded licences', () => {
  it('asks at every export of a non-commercial part, also when it only cuts another body', () => {
    const session = createCadSession(), mine = box(session, 'Mine'), theirs = box(session, 'Theirs');
    expect(exportTerms(session.state.document)).toEqual({ nonCommercial: [], obligations: [], conflicts: [] });
    expect(run(session, '"Theirs" CC-BY-NC-4.0 --title "Bracket" --author "Ada" --source https://example.org/b')).toMatch(/Do not sell/);
    expect(session.state.document.version).toBe(56);
    const combined = session.combine('subtract', [mine, theirs]);
    expect(() => attributedExport(session.state.document, 'stl', { rootIds: [combined], modificationNotes: 'cut' })).toThrow(NonCommercialUseError);
    expect(attributedExport(session.state.document, 'stl', { rootIds: [combined], nonCommercial: true, modificationNotes: 'cut' }).terms.nonCommercial).toEqual(['Bracket (CC-BY-NC-4.0)']);
    const reopened = parseDocument(session.serialize());
    expect(() => attributedExport(reopened, '3mf')).toThrow(/Bracket/);
    expect(run(session, '')).toMatch(/Bracket · CC-BY-NC-4.0 · Ada/);
  });
  it('leaves other bodies free and takes back only what the user recorded', () => {
    const session = createCadSession(), mine = box(session, 'Mine'); box(session, 'Theirs');
    run(session, '"Theirs" CC-BY-NC-4.0');
    expect(() => attributedExport(session.state.document, 'stl', { rootIds: [mine] })).not.toThrow();
    run(session, '"Theirs" none');
    expect(session.state.document.provenance).toBeUndefined();
    session.undo(); expect(exportTerms(session.state.document).nonCommercial).toHaveLength(1);
  });
  it('names share-alike licences that cannot be combined', () => {
    const session = createCadSession(); box(session, 'A'); box(session, 'B');
    run(session, '"A" CC-BY-SA-4.0'); expect(exportTerms(session.state.document).conflicts).toEqual([]);
    run(session, '"B" CC-BY-NC-4.0'); expect(exportTerms(session.state.document).conflicts.join()).toMatch(/cannot be shared/);
  });
  it('keeps older versions strict: a declared licence does not open as version 55', () => {
    const session = createCadSession(); box(session, 'A'); run(session, '"A" CC-BY-NC-4.0');
    const older = { ...JSON.parse(session.serialize()), version: 55 };
    expect(() => parseDocument(JSON.stringify(older))).toThrow(/provenance/);
  });
  it('keeps the credits of an imported kernelCAD script, and replaces parts in one step', async () => {
    const source = "meta({ title: 'Clip', author: 'Ada', license: 'CC-BY-4.0', source: 'https://example.org/clip' });\nreturn box(5, 5, 5);";
    const session = createCadSession(); box(session, 'Mine');
    session.insert((await importKernelCADFile('a.kcad.ts', source)).fragment);
    const first = session.state.document.roots[1];
    expect(exportTerms(session.state.document, [first]).obligations).toHaveLength(1);
    session.insert((await importKernelCADFile('a.kcad.ts', source.replace('5, 5, 5', '6, 6, 6'))).fragment, [0, 0, 0], { replace: [first] });
    expect(session.state.document.roots).toHaveLength(2); expect(session.state.document.provenance!.records).toHaveLength(1);
    session.undo(); expect(session.state.document.roots[1]).toBe(first);
  });
});
