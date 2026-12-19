// SPDX-License-Identifier: BSD-3-Clause
// Built-in FDM G-code slicer and LAN printer upload panel (PLAN.md P42).
import { t, uploadGcodeToLanPrinter } from '@brickwright/cad-core';
import type { CadDocument, CadSession, LanPrinterKind, Vec3 } from '@brickwright/cad-core';
import { DEFAULT_FDM_SLICE_SETTINGS } from '@brickwright/cad-geometry';
import type { FdmGcodeFlavor, FdmInfillPattern, FdmSliceResult, FdmSliceSettings } from '@brickwright/cad-geometry';
import { iconButton, toolIcon } from './icons.js';
import type { ToolPreview } from './tool-preview.js';

export interface SlicerPanelOptions {
  readonly session: CadSession;
  readonly main: HTMLElement;
  readonly canvas: HTMLElement;
  slice(doc: CadDocument, settings: Partial<FdmSliceSettings>, signal?: AbortSignal): Promise<FdmSliceResult>;
  preview(shape: ToolPreview | undefined): void;
  downloadGcode(name: string, gcode: string): Promise<void>;
  openInSlicer?(): Promise<void>;
  done(): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

function formatDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return t`${mins} min`;
  return t`${Math.floor(mins / 60)} h ${mins % 60} min`;
}

export function mountSlicerPanel(options: SlicerPanelOptions) {
  const { session, main, canvas } = options;
  let active = false;
  let controller: AbortController | undefined;
  let lastResult: FdmSliceResult | undefined;

  const panel = el('aside', 'tool-panel slicer-panel');
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', t('Slice and print'));
  panel.hidden = true;

  const header = el('div', 'tool-panel-header');
  const icon = toolIcon('Printer');
  if (icon) header.append(icon);
  header.append(el('h2', '', t('Slice and print')));
  const closeBtn = iconButton('Close', t('Close'), () => close());
  header.append(closeBtn);
  panel.append(header);

  const form = el('div', 'slicer-form');
  const numField = (label: string, value: number, min: number, max: number, step: number) => {
    const wrap = el('label', 'field');
    wrap.append(el('span', 'field-name', label));
    const input = el('input');
    input.type = 'number';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.setAttribute('aria-label', label);
    wrap.append(input);
    form.append(wrap);
    return input;
  };
  const selectField = <T extends string>(label: string, choices: readonly (readonly [T, string])[], initial: T) => {
    const wrap = el('label', 'field');
    wrap.append(el('span', 'field-name', label));
    const select = el('select');
    select.setAttribute('aria-label', label);
    for (const [value, text] of choices) {
      const opt = el('option', '', text);
      opt.value = value;
      select.append(opt);
    }
    select.value = initial;
    wrap.append(select);
    form.append(wrap);
    return select;
  };

  const d = DEFAULT_FDM_SLICE_SETTINGS;
  const layerInput = numField(t('Layer height (mm)'), d.layerHeightMm, 0.06, 0.6, 0.02);
  const wallsInput = numField(t('Walls'), d.walls, 1, 8, 1);
  const infillInput = numField(t('Infill (%)'), d.infillPercent, 0, 100, 5);
  const patternSelect = selectField<FdmInfillPattern>(t('Infill pattern'), [
    ['grid', t('Grid')],
    ['rectilinear', t('Rectilinear')],
    ['lines', t('Lines')],
  ], d.infillPattern);
  const nozzleInput = numField(t('Nozzle (°C)'), d.nozzleTempC, 150, 320, 5);
  const bedInput = numField(t('Bed (°C)'), d.bedTempC, 0, 120, 5);
  const flavorSelect = selectField<FdmGcodeFlavor>(t('G-code flavor'), [
    ['marlin', 'Marlin'],
    ['klipper', 'Klipper'],
    ['bambu', 'Bambu'],
  ], d.flavor);
  panel.append(form);

  const actions = el('div', 'tool-panel-actions');
  const sliceBtn = el('button', 'primary', t('Slice'));
  sliceBtn.type = 'button';
  sliceBtn.style.minHeight = '44px';
  const downloadBtn = el('button', '', t('Download G-code'));
  downloadBtn.type = 'button';
  downloadBtn.disabled = true;
  downloadBtn.style.minHeight = '44px';
  actions.append(sliceBtn, downloadBtn);
  if (options.openInSlicer) {
    const extBtn = el('button', '', t('Open in slicer'));
    extBtn.type = 'button';
    extBtn.style.minHeight = '44px';
    extBtn.onclick = () => { void options.openInSlicer!().catch(showError); };
    actions.append(extBtn);
  }
  panel.append(actions);

  const status = el('p', 'slicer-status', t('Configure settings and click Slice to generate G-code.'));
  status.setAttribute('aria-live', 'polite');
  panel.append(status);

  const previewWrap = el('div', 'slicer-preview-controls');
  previewWrap.hidden = true;
  const layerLabel = el('span', '', '');
  const layerSlider = el('input');
  layerSlider.type = 'range';
  layerSlider.min = '1';
  layerSlider.max = '1';
  layerSlider.value = '1';
  layerSlider.setAttribute('aria-label', t('Preview layer'));
  previewWrap.append(layerLabel, layerSlider);
  panel.append(previewWrap);

  // Direct LAN printer upload (Moonraker/Klipper, OctoPrint, PrusaLink)
  const lanDetails = el('details', 'slicer-lan');
  lanDetails.append(el('summary', '', t('Send to LAN printer')));
  const lanKind = el('select');
  lanKind.setAttribute('aria-label', t('Printer server'));
  for (const [val, label] of [
    ['moonraker', 'Moonraker / Klipper'],
    ['octoprint', 'OctoPrint'],
    ['prusalink', 'PrusaLink'],
  ] as const) {
    const opt = el('option', '', label);
    opt.value = val;
    lanKind.append(opt);
  }
  const lanUrl = el('input');
  lanUrl.type = 'url';
  lanUrl.placeholder = 'http://printer.local';
  lanUrl.setAttribute('aria-label', t('Printer URL'));
  const lanKey = el('input');
  lanKey.type = 'password';
  lanKey.placeholder = t('API key (optional for Moonraker)');
  lanKey.setAttribute('aria-label', t('Printer API key'));
  const startLabel = el('label', 'slicer-lan-start');
  const startCheck = el('input');
  startCheck.type = 'checkbox';
  startLabel.append(startCheck, document.createTextNode(t('Start print immediately')));
  const sendBtn = el('button', 'primary', t('Send G-code to printer'));
  sendBtn.type = 'button';
  sendBtn.disabled = true;
  sendBtn.style.minHeight = '44px';
  lanDetails.append(lanKind, lanUrl, lanKey, startLabel, sendBtn);
  panel.append(lanDetails);

  function showError(error: unknown) {
    status.textContent = error instanceof Error ? error.message : String(error);
  }

  function showLayer(layerNumber: number) {
    if (!lastResult || !lastResult.layers.length) {
      options.preview(undefined);
      return;
    }
    const idx = Math.max(0, Math.min(lastResult.layers.length - 1, layerNumber - 1));
    const layer = lastResult.layers[idx];
    layerLabel.textContent = t`Layer ${idx + 1} / ${lastResult.layers.length} (Z = ${layer.zMm.toFixed(2)} mm)`;
    const segs = layer.segments;
    const lines: Vec3[][] = [];
    for (let k = 0; k + 5 < segs.length; k += 6) {
      lines.push([
        [segs[k], segs[k + 1], segs[k + 2]],
        [segs[k + 3], segs[k + 4], segs[k + 5]],
      ]);
    }
    options.preview({ positions: [], indices: [], lines });
  }

  layerSlider.addEventListener('input', () => showLayer(Number(layerSlider.value)));

  async function runSlice() {
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    sliceBtn.disabled = true;
    downloadBtn.disabled = true;
    sendBtn.disabled = true;
    status.textContent = t('Slicing model into G-code…');
    try {
      const settings: Partial<FdmSliceSettings> = {
        layerHeightMm: Number(layerInput.value),
        firstLayerHeightMm: Number(layerInput.value),
        walls: Number(wallsInput.value),
        infillPercent: Number(infillInput.value),
        infillPattern: patternSelect.value as FdmInfillPattern,
        nozzleTempC: Number(nozzleInput.value),
        bedTempC: Number(bedInput.value),
        flavor: flavorSelect.value as FdmGcodeFlavor,
      };
      const result = await options.slice(session.state.document, settings, signal);
      if (signal.aborted || !active) return;
      lastResult = result;
      downloadBtn.disabled = false;
      sendBtn.disabled = false;
      const meters = (result.stats.filamentMm / 1000).toFixed(2);
      const grams = result.stats.filamentGrams.toFixed(1);
      const summary = t`${result.stats.layers} layers · ${grams} g (${meters} m) · ~${formatDuration(result.stats.estimatedSeconds)}`;
      status.textContent = result.warnings.length ? `${summary} · ${result.warnings.join(' ')}` : summary;
      previewWrap.hidden = result.layers.length === 0;
      if (result.layers.length) {
        layerSlider.max = String(result.layers.length);
        layerSlider.value = String(result.layers.length);
        showLayer(result.layers.length);
      }
    } catch (error) {
      if (!signal.aborted) showError(error);
    } finally {
      sliceBtn.disabled = false;
    }
  }

  sliceBtn.onclick = () => { void runSlice(); };
  downloadBtn.onclick = () => {
    if (!lastResult) return;
    const base = session.state.document.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim() || 'design';
    void options.downloadGcode(`${base}.gcode`, lastResult.gcode).catch(showError);
  };
  sendBtn.onclick = () => {
    if (!lastResult) return;
    const base = session.state.document.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim() || 'design';
    sendBtn.disabled = true;
    status.textContent = t('Uploading G-code to printer…');
    void uploadGcodeToLanPrinter({
      kind: lanKind.value as LanPrinterKind,
      baseUrl: lanUrl.value,
      apiKey: lanKey.value || undefined,
      startPrint: startCheck.checked,
    }, `${base}.gcode`, lastResult.gcode)
      .then(res => {
        status.textContent = res.started
          ? t`Uploaded ${res.filename} and started print.`
          : t`Uploaded ${res.filename} to printer.`;
      })
      .catch(showError)
      .finally(() => { sendBtn.disabled = !lastResult; });
  };

  function open() {
    active = true;
    panel.hidden = false;
    if (!panel.parentElement) main.append(panel);
    main.dataset.tool = 'slice-print';
  }

  function close() {
    if (!active) return;
    active = false;
    controller?.abort();
    controller = undefined;
    panel.hidden = true;
    if (main.dataset.tool === 'slice-print') delete main.dataset.tool;
    options.preview(undefined);
    canvas.focus({ preventScroll: true });
    options.done();
  }

  const onKey = (e: KeyboardEvent) => {
    if (active && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  window.addEventListener('keydown', onKey, true);

  return {
    open,
    close,
    get active() { return active; },
    dispose() {
      close();
      window.removeEventListener('keydown', onKey, true);
      panel.remove();
    },
  };
}
