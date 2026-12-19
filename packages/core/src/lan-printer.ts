// SPDX-License-Identifier: BSD-3-Clause
// Clean-room LAN 3D printer upload client (PLAN.md P42): Moonraker/Klipper, OctoPrint, PrusaLink.
import { t } from './i18n.js';

export type LanPrinterKind = 'moonraker' | 'octoprint' | 'prusalink';

export interface LanPrinterTarget {
  readonly kind: LanPrinterKind;
  readonly baseUrl: string;
  readonly apiKey?: string;
  readonly startPrint?: boolean;
}

export interface LanUploadResult {
  readonly kind: LanPrinterKind;
  readonly filename: string;
  readonly started: boolean;
  readonly status: number;
}

/** Validates an http/https printer base URL and strips trailing slashes. */
export function normalizePrinterUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error(t('Enter a printer URL (for example http://printer.local).'));
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(t`Invalid printer URL: ${trimmed}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(t('Printer URL must use http:// or https://.'));
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

/** Sanitizes a filename for LAN printer upload, ensuring a `.gcode` extension. */
export function sanitizeGcodeFilename(name: string): string {
  const base = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/^\.+/, '').trim() || 'model';
  return base.toLowerCase().endsWith('.gcode') ? base : `${base}.gcode`;
}

/**
 * Uploads G-code to a LAN 3D printer running Moonraker (Klipper), OctoPrint, or PrusaLink.
 * Uses standard Fetch + FormData with zero external dependencies.
 */
export async function uploadGcodeToLanPrinter(
  target: LanPrinterTarget,
  filename: string,
  gcode: string,
  fetchImpl: typeof fetch = fetch,
): Promise<LanUploadResult> {
  const base = normalizePrinterUrl(target.baseUrl);
  const safeName = sanitizeGcodeFilename(filename);
  const startPrint = !!target.startPrint;
  const headers: Record<string, string> = {};
  if (target.apiKey?.trim()) headers['X-Api-Key'] = target.apiKey.trim();

  let endpoint: string;
  let method: 'POST' | 'PUT' = 'POST';
  let body: BodyInit;

  if (target.kind === 'moonraker') {
    endpoint = `${base}/server/files/upload`;
    const form = new FormData();
    form.append('file', new Blob([gcode], { type: 'text/plain' }), safeName);
    if (startPrint) form.append('print', 'true');
    body = form;
  } else if (target.kind === 'octoprint') {
    if (!headers['X-Api-Key']) throw new Error(t('OctoPrint requires an API key.'));
    endpoint = `${base}/api/files/local`;
    const form = new FormData();
    form.append('file', new Blob([gcode], { type: 'text/plain' }), safeName);
    if (startPrint) {
      form.append('select', 'true');
      form.append('print', 'true');
    }
    body = form;
  } else if (target.kind === 'prusalink') {
    if (!headers['X-Api-Key']) throw new Error(t('PrusaLink requires an API key.'));
    endpoint = `${base}/api/v1/files/usb/${encodeURIComponent(safeName)}`;
    method = 'PUT';
    headers['Content-Type'] = 'text/plain; charset=utf-8';
    if (startPrint) headers['Print-After-Upload'] = '?1';
    body = gcode;
  } else {
    throw new Error(t`Unsupported LAN printer kind: ${String(target.kind)}`);
  }

  let response: Response;
  try {
    response = await fetchImpl(endpoint, { method, headers, body });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(t`Could not reach printer at ${base}: ${detail}`);
  }
  if (!response.ok) {
    let detail = response.statusText || String(response.status);
    try {
      const text = (await response.text()).trim();
      if (text) detail = text.slice(0, 200);
    } catch { /* ignore body read failure */ }
    throw new Error(t`Printer rejected upload (${response.status}): ${detail}`);
  }
  return { kind: target.kind, filename: safeName, started: startPrint, status: response.status };
}
