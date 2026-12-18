// SPDX-License-Identifier: BSD-3-Clause
// Clean-room KiCad PCB (.kicad_pcb) reader for P30: imports a PCB as CrispCAD reference bodies
// (board outline on Edge.Cuts with thickness, inner cutouts, mounting/through-holes, and component
// height envelopes from courtyards/Fab/pads + explicit Height properties).
// All imported bodies are marked `reference: true` so they guide enclosure design without exporting
// as printable solids. No new document version is required.
import { createDocument, identityTransform, newId, t, validateDocument } from '@brickwright/cad-core';
import type { CadDocument, PlanarSketch, SolidNode, Vec3 } from '@brickwright/cad-core';

type Vec2 = [number, number];

export class KicadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KicadError';
  }
}

export interface KicadImportOptions {
  /** Minimum drill diameter (mm) to cut as a board hole (default 1.2 mm; skips tiny vias). */
  minHoleMm?: number;
  /** Override board thickness (mm) instead of `(general (thickness ...))` (default 1.6 mm). */
  thicknessMm?: number;
  /** Maximum input size in bytes (default 16 MiB). */
  maxBytes?: number;
}

export interface KicadHoleSummary {
  readonly xMm: number;
  readonly yMm: number;
  readonly diameterMm: number;
  readonly slotLengthMm?: number;
  readonly angleDeg?: number;
  readonly plated: boolean;
}

export interface KicadComponentSummary {
  readonly reference: string;
  readonly value: string;
  readonly footprint: string;
  readonly side: 'top' | 'bottom';
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly depthMm: number;
  readonly heightMm: number;
  readonly heightSource: 'property' | 'estimated';
}

export interface KicadImportReport {
  readonly fileName: string;
  readonly sizeMm: readonly [number, number, number];
  readonly offsetMm: readonly [number, number];
  readonly cutoutCount: number;
  readonly holeCount: number;
  readonly skippedSmallHoles: number;
  readonly componentCount: number;
  readonly explicitHeightCount: number;
  readonly estimatedHeightCount: number;
  readonly holes: readonly KicadHoleSummary[];
  readonly components: readonly KicadComponentSummary[];
}

export interface KicadImportResult {
  readonly fragment: CadDocument;
  readonly report: KicadImportReport;
}

// ---------------------------------------------------------------------------
// S-expression parser
// ---------------------------------------------------------------------------
type SExpr = string | SExpr[];

function parseSexpr(text: string, maxDepth = 64): SExpr {
  const stack: SExpr[][] = [];
  let root: SExpr | undefined;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i]!;
    if (ch <= ' ') {
      i++;
      continue;
    }
    if (ch === ';') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }
    if (ch === '(') {
      if (stack.length >= maxDepth) throw new KicadError(t('The KiCad PCB file is nested too deeply.'));
      const list: SExpr[] = [];
      if (stack.length) stack[stack.length - 1]!.push(list);
      else if (root !== undefined) throw new KicadError(t('The KiCad PCB file has unexpected trailing data.'));
      else root = list;
      stack.push(list);
      i++;
      continue;
    }
    if (ch === ')') {
      if (!stack.length) throw new KicadError(t('The KiCad PCB file has an unmatched closing parenthesis.'));
      stack.pop();
      i++;
      continue;
    }
    if (!stack.length) throw new KicadError(t('The KiCad PCB file must start with (kicad_pcb ...).'));
    if (ch === '"') {
      i++;
      let s = '';
      let closed = false;
      while (i < n) {
        const c = text[i++]!;
        if (c === '\\' && i < n) {
          const esc = text[i++]!;
          s += esc === 'n' ? '\n' : esc === 'r' ? '\r' : esc === 't' ? '\t' : esc;
        } else if (c === '"') {
          closed = true;
          break;
        } else {
          s += c;
        }
      }
      if (!closed) throw new KicadError(t('The KiCad PCB file has an unterminated string.'));
      stack[stack.length - 1]!.push(s);
      continue;
    }
    const start = i;
    while (i < n && text[i]! > ' ' && text[i] !== '(' && text[i] !== ')' && text[i] !== '"') i++;
    stack[stack.length - 1]!.push(text.slice(start, i));
  }
  if (stack.length || !Array.isArray(root) || root[0] !== 'kicad_pcb') {
    throw new KicadError(t('The file is not a valid KiCad PCB (.kicad_pcb).'));
  }
  return root;
}

const isList = (v: SExpr | undefined): v is SExpr[] => Array.isArray(v);
const child = (list: SExpr[], tag: string): SExpr[] | undefined =>
  list.find((item): item is SExpr[] => Array.isArray(item) && item[0] === tag);
const children = (list: SExpr[], tag: string): SExpr[][] =>
  list.filter((item): item is SExpr[] => Array.isArray(item) && item[0] === tag);
const numAt = (list: SExpr[] | undefined, idx: number): number | undefined => {
  if (!list || typeof list[idx] !== 'string') return undefined;
  const v = Number(list[idx]);
  return Number.isFinite(v) ? v : undefined;
};
const strAt = (list: SExpr[] | undefined, idx: number): string | undefined =>
  list && typeof list[idx] === 'string' ? (list[idx] as string) : undefined;

const xyOf = (list: SExpr[] | undefined): Vec2 | undefined => {
  const x = numAt(list, 1), y = numAt(list, 2);
  return x !== undefined && y !== undefined ? [x, -y] : undefined; // KiCad Y-down -> CrispCAD Y-up
};

// ---------------------------------------------------------------------------
// 2D geometry helpers (outline loops, arcs, polygon area)
// ---------------------------------------------------------------------------
const dist2 = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

function signedArea(loop: readonly Vec2[]): number {
  let a = 0;
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i]!, q = loop[(i + 1) % loop.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** Sample a 3-point circular arc (start -> mid -> end) into polyline points (including endpoints). */
function sampleArc3(start: Vec2, mid: Vec2, end: Vec2, segments = 16): Vec2[] {
  const ax = start[0], ay = start[1], bx = mid[0], by = mid[1], cx = end[0], cy = end[1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return [start, mid, end];
  const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  const r = Math.hypot(ax - ux, ay - uy);
  const a0 = Math.atan2(ay - uy, ax - ux);
  const am = Math.atan2(by - uy, bx - ux);
  const a1 = Math.atan2(cy - uy, cx - ux);
  const norm = (ang: number) => ((ang % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const ccwMid = norm(am - a0), ccwEnd = norm(a1 - a0);
  const sweep = ccwMid <= ccwEnd ? ccwEnd : ccwEnd - 2 * Math.PI;
  const steps = Math.max(4, Math.min(48, Math.ceil((Math.abs(sweep) / (2 * Math.PI)) * segments * 4)));
  const pts: Vec2[] = [];
  for (let k = 0; k <= steps; k++) {
    const ang = a0 + (sweep * k) / steps;
    pts.push([ux + r * Math.cos(ang), uy + r * Math.sin(ang)]);
  }
  pts[0] = start;
  pts[pts.length - 1] = end;
  return pts;
}

/** Stitch open polyline segments (from gr_line / gr_arc on Edge.Cuts) into closed loops. */
function stitchSegments(segments: Vec2[][], tol = 0.08): Vec2[][] {
  const remaining = segments.map(s => [...s]);
  const loops: Vec2[][] = [];
  while (remaining.length) {
    const chain = remaining.shift()!;
    let grew = true;
    while (grew) {
      grew = false;
      const tail = chain[chain.length - 1]!;
      const head = chain[0]!;
      if (chain.length >= 3 && dist2(head, tail) <= tol) break;
      let bestIdx = -1, bestDist = tol, reverse = false;
      for (let i = 0; i < remaining.length; i++) {
        const seg = remaining[i]!;
        const dStart = dist2(tail, seg[0]!);
        const dEnd = dist2(tail, seg[seg.length - 1]!);
        if (dStart <= bestDist) {
          bestDist = dStart; bestIdx = i; reverse = false;
        }
        if (dEnd <= bestDist) {
          bestDist = dEnd; bestIdx = i; reverse = true;
        }
      }
      if (bestIdx >= 0) {
        const seg = remaining.splice(bestIdx, 1)[0]!;
        if (reverse) seg.reverse();
        chain.push(...seg.slice(1));
        grew = true;
      }
    }
    if (chain.length >= 4 && dist2(chain[0]!, chain[chain.length - 1]!) <= tol) {
      chain.pop();
    }
    if (chain.length >= 3) {
      // Remove near-duplicate consecutive vertices.
      const clean: Vec2[] = [];
      for (const p of chain) {
        if (!clean.length || dist2(clean[clean.length - 1]!, p) > 1e-4) clean.push(p);
      }
      if (clean.length >= 3 && dist2(clean[0]!, clean[clean.length - 1]!) <= 1e-4) clean.pop();
      if (clean.length >= 3) loops.push(clean);
    }
  }
  return loops;
}

function circleLoop(center: Vec2, radius: number, segments = 48): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (2 * Math.PI * i) / segments;
    pts.push([center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)]);
  }
  return pts;
}

function stadiumLoop(length: number, width: number, segments = 24): Vec2[] {
  const r = width / 2;
  const half = Math.max(0, length / 2 - r);
  const pts: Vec2[] = [];
  const halfSeg = Math.max(6, Math.round(segments / 2));
  for (let i = 0; i <= halfSeg; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / halfSeg;
    pts.push([half + r * Math.cos(a), r * Math.sin(a)]);
  }
  for (let i = 0; i <= halfSeg; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / halfSeg;
    pts.push([-half + r * Math.cos(a), r * Math.sin(a)]);
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Component height estimation
// ---------------------------------------------------------------------------
function parseExplicitHeight(fp: SExpr[]): number | undefined {
  for (const prop of children(fp, 'property')) {
    const key = (strAt(prop, 1) ?? '').trim().toLowerCase();
    if (key === 'height' || key === 'height_mm' || key === '3d_height' || key === 'z_height') {
      const raw = (strAt(prop, 2) ?? '').trim().replace(/\s*mm$/i, '');
      const val = Number(raw);
      if (Number.isFinite(val) && val > 0 && val <= 500) return val;
    }
  }
  return undefined;
}

function estimateComponentHeight(ref: string, footprint: string, widthMm: number, depthMm: number): number {
  const fp = footprint.toLowerCase();
  const r = ref.toUpperCase();
  if (/mountinghole|fiducial|testpoint|logo|silkscreen/.test(fp) || /^(H|MH|TP|FID)\d/.test(r)) return 0;
  if (/usb|hdmi|rj45|ethernet|jack|barrel|dc_jack|jst|molex|pinheader|pinsocket|terminalblock|din|sma|bnc/.test(fp) || /^(J|CN|CON|P)\d/.test(r)) {
    return /usb_c|usb-c/.test(fp) ? 3.5 : 8.5;
  }
  if (/sw_|switch|button|tact|push|slide/.test(fp) || /^(SW|BTN|S)\d/.test(r)) return 5.0;
  if (/relay|transformer|buzzer|speaker|battery|holder/.test(fp)) return 10.0;
  if (/cp_radial|electrolytic|to-220|to-92|dip|sip/.test(fp)) return 8.0;
  if (/qfn|qfp|soic|tssop|ssop|bga|sot|ic|esp32|stm32|atmega|mcu/.test(fp) || /^(U|IC)\d/.test(r)) {
    return Math.min(4.0, Math.max(1.2, Math.min(widthMm, depthMm) * 0.25));
  }
  if (/led|diode|0402|0603|0805|1206/.test(fp) || /^(R|C|L|D|LED|FB|Q)\d/.test(r)) return 1.5;
  return 2.5;
}

/** Rotate a 2D point in Y-up coordinates by `deg` degrees CCW. */
function rot2(p: Vec2, deg: number): Vec2 {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
}

/** Extract footprint local XY bounding box (in Y-up coordinates) from CrtYd -> Fab -> pads. */
function footprintLocalBounds(fp: SExpr[], side: 'top' | 'bottom'): { minX: number; maxX: number; minY: number; maxY: number } | null {
  const prefLayers = side === 'bottom' ? [['B.CrtYd'], ['B.Fab'], ['B.SilkS', 'B.Silkscreen']] : [['F.CrtYd'], ['F.Fab'], ['F.SilkS', 'F.Silkscreen']];
  for (const layers of prefLayers) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const include = (x: number, y: number) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    };
    const layerMatches = (el: SExpr[]) => {
      const l = strAt(child(el, 'layer'), 1);
      return l !== undefined && layers.includes(l);
    };
    for (const el of fp) {
      if (!isList(el)) continue;
      const tag = el[0];
      if ((tag === 'fp_line' || tag === 'fp_rect') && layerMatches(el)) {
        const s = xyOf(child(el, 'start')), e = xyOf(child(el, 'end'));
        if (s) include(s[0], s[1]);
        if (e) include(e[0], e[1]);
      } else if (tag === 'fp_circle' && layerMatches(el)) {
        const c = xyOf(child(el, 'center')), e = xyOf(child(el, 'end'));
        if (c && e) {
          const r = dist2(c, e);
          include(c[0] - r, c[1] - r);
          include(c[0] + r, c[1] + r);
        }
      } else if (tag === 'fp_poly' && layerMatches(el)) {
        const pts = child(el, 'pts');
        if (pts) {
          for (const xy of children(pts, 'xy')) {
            const p = xyOf(xy);
            if (p) include(p[0], p[1]);
          }
        }
      }
    }
    if (Number.isFinite(minX) && maxX - minX > 0.1 && maxY - minY > 0.1) {
      return { minX, maxX, minY, maxY };
    }
  }
  // Fallback: pad extents.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const pad of children(fp, 'pad')) {
    const at = xyOf(child(pad, 'at'));
    const sz = child(pad, 'size');
    const sx = (numAt(sz, 1) ?? 0) / 2, sy = (numAt(sz, 2) ?? sx * 2) / 2;
    if (at) {
      minX = Math.min(minX, at[0] - sx);
      maxX = Math.max(maxX, at[0] + sx);
      minY = Math.min(minY, at[1] - sy);
      maxY = Math.max(maxY, at[1] + sy);
    }
  }
  if (Number.isFinite(minX) && maxX - minX > 0.1 && maxY - minY > 0.1) {
    return { minX, maxX, minY, maxY };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Main KiCad PCB importer
// ---------------------------------------------------------------------------
export function kicadImport(fileName: string, bytes: Uint8Array | string, options: KicadImportOptions = {}): KicadImportResult {
  const maxBytes = options.maxBytes ?? 16 * 1024 * 1024;
  const text = typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes);
  if (text.length > maxBytes) {
    throw new KicadError(t`The KiCad PCB file exceeds the ${(maxBytes / (1024 * 1024)).toFixed(0)} MiB limit.`);
  }
  const tree = parseSexpr(text) as SExpr[];
  const minHoleMm = options.minHoleMm ?? 1.2;

  // 1. Board thickness.
  const general = child(tree, 'general');
  const thickness = options.thicknessMm ?? numAt(child(general ?? [], 'thickness'), 1) ?? 1.6;
  if (!(thickness >= 0.1 && thickness <= 50)) {
    throw new KicadError(t('The KiCad board thickness must lie between 0.1 and 50 mm.'));
  }

  // 2. Collect Edge.Cuts outline primitives.
  const closedLoops: Vec2[][] = [];
  const openSegments: Vec2[][] = [];
  for (const el of tree) {
    if (!isList(el)) continue;
    const tag = el[0];
    const layer = strAt(child(el, 'layer'), 1);
    if (layer !== 'Edge.Cuts') continue;
    if (tag === 'gr_rect') {
      const s = xyOf(child(el, 'start')), e = xyOf(child(el, 'end'));
      if (s && e) {
        const x0 = Math.min(s[0], e[0]), x1 = Math.max(s[0], e[0]);
        const y0 = Math.min(s[1], e[1]), y1 = Math.max(s[1], e[1]);
        if (x1 - x0 > 1e-4 && y1 - y0 > 1e-4) {
          closedLoops.push([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
        }
      }
    } else if (tag === 'gr_circle') {
      const c = xyOf(child(el, 'center')), e = xyOf(child(el, 'end'));
      if (c && e) {
        const r = dist2(c, e);
        if (r > 1e-4) closedLoops.push(circleLoop(c, r));
      }
    } else if (tag === 'gr_poly') {
      const ptsNode = child(el, 'pts');
      if (ptsNode) {
        const pts = children(ptsNode, 'xy').map(xyOf).filter((p): p is Vec2 => !!p);
        if (pts.length >= 3) closedLoops.push(pts);
      }
    } else if (tag === 'gr_line') {
      const s = xyOf(child(el, 'start')), e = xyOf(child(el, 'end'));
      if (s && e && dist2(s, e) > 1e-5) openSegments.push([s, e]);
    } else if (tag === 'gr_arc') {
      const s = xyOf(child(el, 'start')), m = xyOf(child(el, 'mid')), e = xyOf(child(el, 'end'));
      if (s && m && e) {
        openSegments.push(sampleArc3(s, m, e));
      } else if (s && e) {
        // KiCad 5 legacy format: (gr_arc (start cx cy) (end sx sy) (angle deg))
        const deg = numAt(child(el, 'angle'), 1);
        if (deg !== undefined) {
          const r = dist2(s, e);
          const a0 = Math.atan2(e[1] - s[1], e[0] - s[0]);
          const sweep = (-deg * Math.PI) / 180; // Y-down -> Y-up negates sweep sign
          const steps = Math.max(4, Math.min(48, Math.ceil((Math.abs(sweep) / (2 * Math.PI)) * 64)));
          const pts: Vec2[] = [];
          for (let k = 0; k <= steps; k++) {
            const ang = a0 + (sweep * k) / steps;
            pts.push([s[0] + r * Math.cos(ang), s[1] + r * Math.sin(ang)]);
          }
          openSegments.push(pts);
        }
      }
    }
  }

  closedLoops.push(...stitchSegments(openSegments));
  if (!closedLoops.length) {
    throw new KicadError(t('The KiCad PCB has no closed board outline on Edge.Cuts.'));
  }

  // Largest loop by |area| is the outer board outline; any others are inner cutouts.
  closedLoops.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
  const outerRaw = closedLoops[0]!;
  const cutoutsRaw = closedLoops.slice(1);

  const xs = outerRaw.map(p => p[0]), ys = outerRaw.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const boardW = maxX - minX, boardH = maxY - minY;
  const shift = (p: Vec2): Vec2 => [Number((p[0] - cx).toFixed(4)), Number((p[1] - cy).toFixed(4))];

  const outerLoop = outerRaw.map(shift);
  if (signedArea(outerLoop) < 0) outerLoop.reverse();
  const cutoutLoops = cutoutsRaw.map(loop => {
    const shifted = loop.map(shift);
    if (signedArea(shifted) > 0) shifted.reverse();
    return shifted;
  });

  // 3. Extract holes and components from footprints (KiCad 6+ `footprint` and legacy `module`).
  const footprints = [...children(tree, 'footprint'), ...children(tree, 'module')];
  const holes: KicadHoleSummary[] = [];
  const components: KicadComponentSummary[] = [];
  let skippedSmallHoles = 0;
  let explicitHeightCount = 0;
  let estimatedHeightCount = 0;

  for (const fp of footprints) {
    const fpName = strAt(fp, 1) ?? '';
    const atNode = child(fp, 'at');
    const fpPos = xyOf(atNode) ?? [0, 0];
    const fpAngle = numAt(atNode, 3) ?? 0;
    const layer = strAt(child(fp, 'layer'), 1) ?? 'F.Cu';
    const side: 'top' | 'bottom' = layer === 'B.Cu' ? 'bottom' : 'top';

    let reference = '';
    let value = '';
    for (const prop of children(fp, 'property')) {
      const k = strAt(prop, 1), v = strAt(prop, 2) ?? '';
      if (k === 'Reference') reference = v;
      else if (k === 'Value') value = v;
    }
    if (!reference || !value) {
      for (const ft of children(fp, 'fp_text')) {
        const k = strAt(ft, 1), v = strAt(ft, 2) ?? '';
        if (k === 'reference' && !reference) reference = v;
        else if (k === 'value' && !value) value = v;
      }
    }

    // Pads -> through-holes and mounting holes.
    for (const pad of children(fp, 'pad')) {
      const padType = strAt(pad, 2);
      if (padType !== 'thru_hole' && padType !== 'np_thru_hole') continue;
      const drill = child(pad, 'drill');
      if (!drill) continue;
      const isOval = strAt(drill, 1) === 'oval';
      const d1 = numAt(drill, isOval ? 2 : 1);
      const d2 = isOval ? numAt(drill, 3) : undefined;
      if (d1 === undefined || d1 <= 0) continue;
      const maxDim = Math.max(d1, d2 ?? d1);
      if (maxDim < minHoleMm) {
        skippedSmallHoles++;
        continue;
      }
      const padAt = child(pad, 'at');
      const localPad = xyOf(padAt) ?? [0, 0];
      const padAngle = numAt(padAt, 3) ?? 0;
      const rotated = rot2(localPad, fpAngle);
      const worldX = fpPos[0] + rotated[0] - cx;
      const worldY = fpPos[1] + rotated[1] - cy;
      if (isOval && d2 !== undefined && Math.abs(d1 - d2) > 0.05) {
        const len = Math.max(d1, d2), wid = Math.min(d1, d2);
        const slotAngle = padAngle + (d2 > d1 ? 90 : 0);
        holes.push({
          xMm: Number(worldX.toFixed(4)),
          yMm: Number(worldY.toFixed(4)),
          diameterMm: wid,
          slotLengthMm: len,
          angleDeg: Number(slotAngle.toFixed(3)),
          plated: padType === 'thru_hole',
        });
      } else {
        holes.push({
          xMm: Number(worldX.toFixed(4)),
          yMm: Number(worldY.toFixed(4)),
          diameterMm: d1,
          plated: padType === 'thru_hole',
        });
      }
    }

    // Component bounding box.
    const bounds = footprintLocalBounds(fp, side);
    if (!bounds) continue;
    const widthMm = bounds.maxX - bounds.minX;
    const depthMm = bounds.maxY - bounds.minY;
    const explicit = parseExplicitHeight(fp);
    const heightMm = explicit ?? estimateComponentHeight(reference, fpName, widthMm, depthMm);
    if (!(heightMm > 0)) continue;
    if (explicit !== undefined) explicitHeightCount++;
    else estimatedHeightCount++;

    const localCenter: Vec2 = [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
    const worldCenter = rot2(localCenter, fpAngle);
    components.push({
      reference: reference || fpName || 'Part',
      value,
      footprint: fpName,
      side,
      xMm: Number((fpPos[0] + worldCenter[0] - cx).toFixed(4)),
      yMm: Number((fpPos[1] + worldCenter[1] - cy).toFixed(4)),
      widthMm: Number(widthMm.toFixed(3)),
      depthMm: Number(depthMm.toFixed(3)),
      heightMm: Number(heightMm.toFixed(3)),
      heightSource: explicit !== undefined ? 'property' : 'estimated',
    });
  }

  // 4. Build CrispCAD fragment with `reference: true` board + component envelopes.
  const baseName = fileName.replace(/\.kicad_pcb$/i, '').trim() || 'KiCad board';
  const doc = createDocument(baseName);
  doc.sketches = {};

  const boardSketchId = newId();
  const boardSketch: PlanarSketch = {
    version: 1,
    id: boardSketchId,
    name: `${baseName} outline`,
    plane: 'XY',
    profile: { kind: 'outline', id: newId(), points: outerLoop },
  };
  doc.sketches[boardSketchId] = boardSketch;

  const slabId = newId();
  const slabNode: SolidNode = {
    id: slabId,
    kind: 'extrusion',
    featureVersion: 1,
    sketchId: boardSketchId,
    distance: thickness,
    symmetric: false,
    name: `${baseName} PCB`,
    color: '#2d7a47',
    transform: identityTransform(),
    reference: true,
  };
  doc.nodes[slabId] = slabNode;

  let boardRootId = slabId;
  const cutterIds: string[] = [];
  const cutDepth = thickness + 1;
  for (const cutout of cutoutLoops) {
    const cid = newId(), skId = newId();
    // Extrude inner Edge.Cuts cutout slightly taller than the board and subtract.
    const ccw = signedArea(cutout) < 0 ? [...cutout].reverse() : cutout;
    doc.sketches[skId] = {
      version: 1,
      id: skId,
      name: 'Board cutout',
      plane: 'XY',
      profile: { kind: 'outline', id: newId(), points: ccw },
    };
    doc.nodes[cid] = {
      id: cid,
      kind: 'extrusion',
      featureVersion: 1,
      sketchId: skId,
      distance: cutDepth,
      symmetric: false,
      name: 'Board cutout',
      color: '#2d7a47',
      transform: { position: [0, 0, -0.5], rotation: [0, 0, 0], scale: [1, 1, 1] },
      reference: true,
    };
    cutterIds.push(cid);
  }
  for (const h of holes) {
    const hid = newId();
    if (h.slotLengthMm && h.slotLengthMm > h.diameterMm) {
      const skId = newId();
      doc.sketches[skId] = {
        version: 1,
        id: skId,
        name: 'Slot hole',
        plane: 'XY',
        profile: { kind: 'outline', id: newId(), points: stadiumLoop(h.slotLengthMm, h.diameterMm) },
      };
      doc.nodes[hid] = {
        id: hid,
        kind: 'extrusion',
        featureVersion: 1,
        sketchId: skId,
        distance: cutDepth,
        symmetric: false,
        name: 'Slot hole',
        color: '#2d7a47',
        transform: { position: [h.xMm, h.yMm, -0.5], rotation: [0, 0, h.angleDeg ?? 0], scale: [1, 1, 1] },
        reference: true,
      };
    } else {
      doc.nodes[hid] = {
        id: hid,
        kind: 'cylinder',
        radius: h.diameterMm / 2,
        height: cutDepth,
        segments: 32,
        name: 'Board hole',
        color: '#2d7a47',
        transform: { position: [h.xMm, h.yMm, thickness / 2], rotation: [0, 0, 0], scale: [1, 1, 1] },
        reference: true,
      };
    }
    cutterIds.push(hid);
  }
  if (cutterIds.length) {
    const subId = newId();
    doc.nodes[subId] = {
      id: subId,
      kind: 'boolean',
      operation: 'subtract',
      inputs: [slabId, ...cutterIds],
      name: `${baseName} PCB`,
      color: '#2d7a47',
      transform: identityTransform(),
      reference: true,
    };
    boardRootId = subId;
  }
  doc.roots.push(boardRootId);

  if (components.length) {
    const compIds: string[] = [];
    for (const comp of components) {
      const cid = newId();
      const zCenter = comp.side === 'top' ? thickness + comp.heightMm / 2 : -comp.heightMm / 2;
      doc.nodes[cid] = {
        id: cid,
        kind: 'box',
        size: [comp.widthMm, comp.depthMm, comp.heightMm],
        name: comp.value ? `${comp.reference} (${comp.value})` : comp.reference,
        color: '#3b4252',
        transform: { position: [comp.xMm, comp.yMm, zCenter] as Vec3, rotation: [0, 0, 0], scale: [1, 1, 1] },
        reference: true,
      };
      compIds.push(cid);
    }
    if (compIds.length === 1) {
      doc.roots.push(compIds[0]!);
    } else {
      const unionId = newId();
      doc.nodes[unionId] = {
        id: unionId,
        kind: 'boolean',
        operation: 'union',
        inputs: compIds,
        name: `${baseName} components`,
        color: '#3b4252',
        transform: identityTransform(),
        reference: true,
      };
      doc.roots.push(unionId);
    }
  }

  // Bump version to 16 if sketches are present (planar sketches require version >= 16).
  doc.version = Math.max(doc.version, 16) as CadDocument['version'];
  const validated = validateDocument(doc);

  return {
    fragment: validated,
    report: {
      fileName,
      sizeMm: [Number(boardW.toFixed(3)), Number(boardH.toFixed(3)), Number(thickness.toFixed(3))],
      offsetMm: [Number(cx.toFixed(3)), Number(cy.toFixed(3))],
      cutoutCount: cutoutLoops.length,
      holeCount: holes.length,
      skippedSmallHoles,
      componentCount: components.length,
      explicitHeightCount,
      estimatedHeightCount,
      holes,
      components,
    },
  };
}

export function formatKicadReport(report: KicadImportReport): string {
  const [w, h, th] = report.sizeMm;
  const parts = [
    t`Imported KiCad board ${report.fileName} as reference: ${w.toFixed(1)} × ${h.toFixed(1)} × ${th.toFixed(2)} mm`,
    t`${String(report.holeCount)} holes${report.cutoutCount ? t`, ${String(report.cutoutCount)} cutouts` : ''}`,
    t`${String(report.componentCount)} components (${String(report.explicitHeightCount)} explicit heights, ${String(report.estimatedHeightCount)} estimated)`,
  ];
  return `${parts.join('; ')}.`;
}
