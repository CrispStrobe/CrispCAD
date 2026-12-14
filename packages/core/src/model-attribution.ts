// SPDX-License-Identifier: BSD-3-Clause
import {recordTerms} from './content-licence.js';
import {exportPolicy, isPrintableRoot, validModificationNotes} from './attributed-export.js';
import {serializeDocument, validateDocument} from './document.js';
import type {CadDocument} from './document.js';
import {sha256Hex} from './hash.js';
import type {ModelProvenanceRecord} from './model-provenance.js';

export interface ModelAttributionExport {
  /** The STL file, or for 3MF the model part inside the package (3dmodel.model). */
  filename: string;
  format: 'stl' | '3mf';
  bytes: Uint8Array;
  /** Describe changes made after catalogue insertion, including when unchanged. */
  modificationNotes: string;
  /** Printable document roots included by the caller; defaults to all printable roots. */
  rootIds?: readonly string[];
}

export interface ModelAttributionSidecar {
  format: 'brickwright-model-attribution';
  version: 1;
  /** This covers recorded library sources, never a claim about unrecorded sources. */
  scope: 'recorded-library-provenance';
  geometryBinding: 'caller-supplied-export';
  output: {filename: string; format: 'stl' | '3mf'; sha256: string; bytes: number; units: 'mm'; modificationNotes: string};
  project: {id: string; title: string; sha256: string; hashEncoding: 'utf8-serializeDocument'};
  rootIds: string[];
  nodes: {id: string; provenanceIds: string[]}[];
  records: ModelProvenanceRecord[];
  /** 3MF only: the records behind each object of the model part, for importing the package again. */
  objects?: {object: number; provenanceIds: string[]}[];
  /** Present when the export contains non-commercial sources: they need this confirmation. */
  nonCommercialUseConfirmed?: true;
}

/** Whether any printable root or boolean operand retains recorded library sources.
 * Legacy extension fields are opaque. Validate before deciding to omit a sidecar.
 */
export function hasModelAttribution(input: CadDocument): boolean {
  return exportPolicy(input, 'stl').attributed;
}

/**
 * Build metadata for caller-supplied export bytes without changing the project.
 * The caller must export exactly these roots from this document, in millimetres.
 * Hashing proves byte identity only: this function does not parse STL, evaluate
 * geometry, verify derivation, establish legal rights or qualify physics.
 */
export async function createModelAttributionSidecar(
  input: CadDocument,
  output: ModelAttributionExport,
): Promise<ModelAttributionSidecar> {
  const document = validateDocument(input);
  if(document.version<5)throw new Error('No recorded library provenance for selected geometry; legacy fields are opaque.');
  if (!['stl', '3mf'].includes(output.format) || typeof output.filename !== 'string' ||
      !output.filename.trim() || output.filename.length > 240 ||
      /[\u0000-\u001f\u007f/\\]/.test(output.filename) || !(output.format === 'stl' ? /\.stl$/i : /\.model$/i).test(output.filename)) {
    throw new Error('Attribution requires an STL or 3MF model part filename without a path.');
  }
  if (!(output.bytes instanceof Uint8Array) || !output.bytes.byteLength) {
    throw new Error('Attribution requires nonempty export bytes.');
  }
  if (!validModificationNotes(output.modificationNotes)) {
    throw new Error('Explicit export modification notes are required.');
  }
  const rootIds = [...(output.rootIds ?? document.roots.filter(id => isPrintableRoot(document, id)))];
  if (!rootIds.length || new Set(rootIds).size !== rootIds.length ||
      rootIds.some(id => !isPrintableRoot(document, id))) {
    throw new Error('Attribution requires distinct printable document roots.');
  }
  const policy = exportPolicy(document, output.format, rootIds), records = [...policy.records];
  const nodes = policy.nodes.map(({id, provenanceIds}) => ({id, provenanceIds: [...provenanceIds]}));
  if (!records.length) throw new Error('No recorded library provenance for selected geometry.');
  // Capture both byte and metadata inputs before awaiting host hashing APIs.
  const bytes = output.bytes.slice();
  const {filename, format} = output;
  const modificationNotes = output.modificationNotes;
  const source = new TextEncoder().encode(serializeDocument(document));
  const [outputHash, projectHash] = await Promise.all([sha256Hex(bytes), sha256Hex(source)]);
  return {
    format: 'brickwright-model-attribution', version: 1,
    scope: 'recorded-library-provenance', geometryBinding: 'caller-supplied-export',
    output: {filename, format, sha256: outputHash, bytes: bytes.byteLength, units: 'mm', modificationNotes},
    project: {id: document.id, title: document.title, sha256: projectHash, hashEncoding: 'utf8-serializeDocument'},
    rootIds, nodes, records, ...(policy.terms.nonCommercial.length ? {nonCommercialUseConfirmed: true as const} : {}),
  };
}

/** The recorded sources as a text to read: who made what, under which licence, where it comes from and
 * what was changed. 3MF packages carry it beside the JSON manifest. */
export function modelAttributionText(sidecar: ModelAttributionSidecar): string {
  const lines = [`Credits and licences for: ${sidecar.project.title}`, '',
    `This model contains ${sidecar.records.length} recorded source${sidecar.records.length === 1 ? '' : 's'}. Keep these credits with the model when you share it.`,
    `Changes before this export: ${sidecar.output.modificationNotes}`, ''];
  const terms = recordTerms(sidecar.records);
  if (terms.nonCommercial.length) lines.push(`Non-commercial use only: ${terms.nonCommercial.join(', ')}. Exported after the user confirmed non-commercial use.`, '');
  for (const {asset, selectedFile, modificationNotes} of sidecar.records) {
    lines.push(`${asset.title} (version ${asset.version})`, `  Author: ${asset.author}`, `  Licence: ${asset.licence.spdx}`, `  Attribution: ${asset.licence.attribution}`,
      `  Source: ${asset.sourceUrl}`, `  File: ${selectedFile.url ?? selectedFile.path} (SHA-256 ${selectedFile.sha256})`, `  Changes when inserted: ${modificationNotes}`, '');
  }
  return lines.join('\n');
}
