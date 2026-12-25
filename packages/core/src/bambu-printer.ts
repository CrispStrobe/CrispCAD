// SPDX-License-Identifier: BSD-3-Clause
// Which G-code may go to a Bambu Lab printer (PLAN.md P47). G-code for another machine can drive the head into the bed or
// the frame, so only a slice for the same printer is let through.
import { t } from './i18n.js';

export type BambuModel = 'a1' | 'a1-mini' | 'p1p' | 'p1s' | 'x1c' | 'x1e';
const MODEL_OF_SERIAL: Readonly<Record<string, BambuModel>> = { '039': 'a1', '030': 'a1-mini', '01S': 'p1p', '01P': 'p1s', '00M': 'x1c', '03W': 'x1e' };
const MODEL_NAME: Readonly<Record<BambuModel, string>> = { a1: 'A1', 'a1-mini': 'A1 mini', p1p: 'P1P', p1s: 'P1S', x1c: 'X1 Carbon', x1e: 'X1E' };
const PROFILE_MODELS: Readonly<Record<string, readonly BambuModel[]>> = { 'bambu-a1': ['a1'], 'bambu-p1s': ['p1p', 'p1s', 'x1c', 'x1e'] };

/** The printer model from the first three characters of a serial number; undefined for one that is not known. */
export function bambuModel(serial: string): BambuModel | undefined {
  return MODEL_OF_SERIAL[serial.trim().slice(0, 3).toUpperCase()];
}

/** Why this slice must not go to the printer with this serial number, or undefined when it may. */
export function bambuSliceProblem(slice: { readonly engine?: string; readonly printerProfile?: string }, serial = ''): string | undefined {
  const models = slice.engine === 'kiri' && Object.hasOwn(PROFILE_MODELS, slice.printerProfile ?? '') ? PROFILE_MODELS[slice.printerProfile ?? ''] : undefined;
  if (!models) return t('Slice for this printer first: Kiri:Moto with a Bambu Lab preset.');
  const model = bambuModel(serial);
  if (model && !models.includes(model)) return t`This G-code is not for a Bambu Lab ${MODEL_NAME[model]}.`;
  return undefined;
}
