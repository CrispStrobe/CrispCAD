// SPDX-License-Identifier: BSD-3-Clause
// The .gcode.3mf that Bambu Lab printers list and print: a 3MF package around finished G-code, with a picture for the
// printer's screen. Which files it needs follows the 3MF export of Kiri:Moto (MIT, copyright Stewart Allen; THIRD-PARTY-NOTICES.md).
import { strToU8, zipSync } from 'fflate';
import { renderBodies } from '../analysis/render.js';
import type { BodyMesh } from '../kernel.js';

const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';
const RELATIONS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const TYPES = 'http://schemas.microsoft.com/3dmanufacturing/2013/01';

const SHIFT = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];
const SINE = Uint32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32));
/** MD5 (RFC 1321), only because the package format asks for this checksum. */
export function md5(bytes: Uint8Array): string {
  const size = ((bytes.length + 8) >> 6) + 1 << 6, padded = new Uint8Array(size), view = new DataView(padded.buffer), state = Uint32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476);
  padded.set(bytes); padded[bytes.length] = 0x80;
  view.setUint32(size - 8, bytes.length * 8 >>> 0, true); view.setUint32(size - 4, Math.floor(bytes.length / 2 ** 29), true);
  for (let at = 0; at < size; at += 64) {
    let [a, b, c, d] = state;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4;
      const mix = round === 0 ? (b & c) | (~b & d) : round === 1 ? (d & b) | (~d & c) : round === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const word = round === 0 ? i : round === 1 ? (5 * i + 1) & 15 : round === 2 ? (3 * i + 5) & 15 : (7 * i) & 15;
      const sum = (a + mix + SINE[i] + view.getUint32(at + word * 4, true)) | 0, turn = SHIFT[round][i & 3];
      [a, d, c, b] = [d, c, b, (b + ((sum << turn) | (sum >>> (32 - turn)))) | 0];
    }
    state[0] += a; state[1] += b; state[2] += c; state[3] += d;
  }
  const out = new DataView(new ArrayBuffer(16)); state.forEach((value, i) => out.setUint32(i * 4, value, true));
  return [...new Uint8Array(out.buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export interface BambuPackageOptions {
  readonly seconds: number;
  readonly grams: number;
  readonly nozzleMm: number;
  readonly supports: boolean;
  /** What the picture on the printer's screen shows. */
  readonly bodies: readonly BodyMesh[];
}

/** One plate of finished G-code as the package a Bambu Lab printer lists on its screen. */
export function bambuPackage(gcode: string, options: BambuPackageOptions): Uint8Array {
  const code = strToU8(gcode), large = renderBodies(options.bodies, 'iso', 512), small = renderBodies(options.bodies, 'iso', 128), top = renderBodies(options.bodies, 'top', 512);
  const setting = (key: string, value: string | number | boolean) => `    <metadata key="${key}" value="${value}"/>\n`;
  const relation = (target: string, type: string) => strToU8(`${XML}<Relationships xmlns="${RELATIONS}">\n <Relationship Target="${target}" Id="rel-1" Type="${TYPES}/${type}"/>\n</Relationships>\n`);
  const stored = (bytes: Uint8Array): [Uint8Array, { level: 0 }] => [bytes, { level: 0 }];
  return zipSync({
    '[Content_Types].xml': strToU8(`${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n`
      + ' <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n <Default Extension="png" ContentType="image/png"/>\n <Default Extension="gcode" ContentType="text/x.gcode"/>\n</Types>\n'),
    '_rels/.rels': relation('/3D/3dmodel.model', '3dmodel'),
    '3D/3dmodel.model': strToU8(`${XML}<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n <metadata name="Application">CrispCAD</metadata>\n <resources/>\n <build/>\n</model>\n`),
    'Metadata/_rels/model_settings.config.rels': relation('/Metadata/plate_1.gcode', 'gcode'),
    'Metadata/model_settings.config': strToU8(`${XML}<config>\n  <plate>\n${setting('plater_id', 1)}${setting('plater_name', '')}${setting('locked', false)}${setting('gcode_file', 'Metadata/plate_1.gcode')}`
      + `${setting('thumbnail_file', 'Metadata/plate_1.png')}${setting('thumbnail_no_light_file', 'Metadata/plate_no_light_1.png')}${setting('top_file', 'Metadata/top_1.png')}${setting('pick_file', 'Metadata/pick_1.png')}  </plate>\n</config>\n`),
    'Metadata/slice_info.config': strToU8(`${XML}<config>\n  <header>\n    <header_item key="X-BBL-Client-Type" value="slicer"/>\n    <header_item key="X-BBL-Client-Version" value="01.10.01.50"/>\n  </header>\n  <plate>\n`
      + `${setting('index', 1)}${setting('nozzle_diameters', options.nozzleMm)}${setting('timelapse_type', 0)}${setting('prediction', Math.round(options.seconds))}${setting('weight', options.grams.toFixed(2))}`
      + `${setting('outside', false)}${setting('support_used', options.supports)}${setting('label_object_enabled', false)}  </plate>\n</config>\n`),
    'Metadata/project_settings.config': strToU8('{}\n'),
    'Metadata/plate_1.gcode': code,
    'Metadata/plate_1.gcode.md5': strToU8(md5(code).toUpperCase()),
    'Metadata/plate_1.png': stored(large), 'Metadata/plate_no_light_1.png': stored(large), 'Metadata/plate_1_small.png': stored(small),
    'Metadata/top_1.png': stored(top), 'Metadata/pick_1.png': stored(top),
  }, { mtime: new Date(2026, 0, 1) });
}
