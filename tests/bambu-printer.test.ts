import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bambuModel, bambuSliceProblem } from '../packages/core/src/index.js';

describe('which G-code may go to a Bambu Lab printer', () => {
  it('reads the model from the serial number', () => {
    expect(bambuModel('03900A000000001')).toBe('a1');
    expect(bambuModel(' 01p00a000000001 ')).toBe('p1s');
    expect(bambuModel('99900A000000001')).toBeUndefined();
    expect(bambuModel('')).toBeUndefined();
  });
  it('refuses every slice that was not made for a Bambu Lab printer', () => {
    // The built-in slicer writes no start sequence of the machine, whatever G-code flavor is chosen.
    expect(bambuSliceProblem({ engine: 'builtin', printerProfile: 'bambu-a1' })).toMatch(/Slice for this printer first/);
    for (const printerProfile of ['generic-marlin', 'generic-klipper', 'prusa-mk3s', 'prusa-mini', 'creality-ender3', 'toString', undefined])
      expect(bambuSliceProblem({ engine: 'kiri', printerProfile })).toMatch(/Slice for this printer first/);
    expect(bambuSliceProblem({})).toBeDefined();
  });
  it('refuses a slice for another Bambu Lab model when the serial number tells which it is', () => {
    const a1 = { engine: 'kiri', printerProfile: 'bambu-a1' }, p1s = { engine: 'kiri', printerProfile: 'bambu-p1s' };
    expect(bambuSliceProblem(a1, '039X')).toBeUndefined();
    expect(bambuSliceProblem(a1, '030X')).toBe('This G-code is not for a Bambu Lab A1 mini.');
    expect(bambuSliceProblem(a1, '01PX')).toBe('This G-code is not for a Bambu Lab P1S.');
    for (const serial of ['01PX', '01SX', '00MX', '03WX']) expect(bambuSliceProblem(p1s, serial)).toBeUndefined();
    expect(bambuSliceProblem(p1s, '039X')).toBe('This G-code is not for a Bambu Lab A1.');
    for (const slice of [a1, p1s]) for (const serial of ['', '999X']) expect(bambuSliceProblem(slice, serial)).toBeUndefined();
  });
});

describe('what the native client says', () => {
  it('has a translation for each of its messages', () => {
    const swift = readFileSync(new URL('../apps/shared/BambuPrinter.swift', import.meta.url), 'utf8');
    const messages = new Set([...swift.matchAll(/(?:message: |ask\([^\n]*, |refused = )"([^"\\(]+?)(?: \(|")/g)].map(match => match[1]));
    expect(messages.size).toBeGreaterThan(12);
    const files = readFileSync(new URL('../apps/standalone/src/files.ts', import.meta.url), 'utf8');
    for (const message of messages) if (message !== 'TYPE I' && message !== 'PASV') expect(files, message).toContain(`'${message}':()=>t('${message}')`);
  });
});
