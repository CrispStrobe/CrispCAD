// SPDX-License-Identifier: BSD-3-Clause
import {t} from './i18n.js';

// Only translate labels emitted by the application. Arbitrary labels supplied by
// API callers are preserved, and this function never changes stored revisions.
const labels = new Set([
  'Before restoring an iteration', 'Opened', 'Opened model', 'Opened project', 'Edit', 'Rename design',
  'Edit parameters', 'Detach shape generator', 'Edit shape parameters',
  'Add code object', 'Edit code object', 'Upgrade lofts to ruled surfaces', 'Add sketch', 'Extrude sketch',
  'Add sketch extrusion', 'Edit sketch', 'Edit sketch extrusion', 'Add shape', 'Place shape', 'Change solid/hole role', 'Paint faces', 'Change finish',
  'Add box', 'Add cylinder', 'Add sphere', 'Edit object', 'Transform selection',
  'union', 'intersect', 'Subtract (first selected is the base)', 'Separate operands',
  'Duplicate', 'Delete', 'Detach joints', 'Import geometry', 'Cut objects',
  'Paste objects', 'Restore coded project', 'Imported project', 'Duplicate project', 'Rename project', 'Edit model source', 'Run commands', 'Run command script',
  'Fillet body', 'Chamfer body', 'Shell body', 'Add exact features', 'Edit exact feature', 'Recompute exact features', 'Import STEP', 'Import IGES', 'Import FreeCAD file', 'Record source and licence', 'Remove recorded licence', 'Create kernelCAD parts', 'Update kernelCAD parts', 'Import layerling project', 'Import LDraw model', 'Insert LDraw part',
  'Add requirement', 'Edit requirement', 'Remove requirement', 'Edit building steps',
  'Add printer profile', 'Edit printer profile', 'Remove printer profile', 'Use printer profile', 'Set fit from test piece', 'Set fit by hand', 'Add joint', 'Change joint', 'Remove joint',
  'Add standard hole', 'Insert standard part', 'Insert standard parts', 'Fasten holes',
  'Split body', 'Edit split', 'Repair mesh', 'Split to fit the bed',
  'Group bodies', 'Rename group', 'Ungroup', 'Edit exploded view', 'Remove exploded view', 'Suppress bodies', 'Unsuppress bodies',
  'Save configuration', 'Use configuration', 'Remove configuration', 'Insert planetary gear set',
  'Add linked instances', 'Apply parameter sweep value', 'Unlink instances', 'Add mate', 'Delete mate', 'Solve mates',
]);
export function translateHistoryLabel(label: string): string {
  if (labels.has(label)) return t(label);
  const restored = /^Restored iteration ([1-9]\d*)$/.exec(label);
  if (restored) return t`Restored iteration ${restored[1]}`;
  return label;
}
