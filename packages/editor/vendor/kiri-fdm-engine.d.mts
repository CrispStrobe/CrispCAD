// SPDX-License-Identifier: MIT AND BSL-1.0
// Minimal TypeScript declarations for the vendored Kiri:Moto headless FDM engine.
export interface KiriWidget {
  id: string;
  settings?: Record<string, unknown>;
  slices?: unknown[];
  loadVertices(vertices: Float32Array): KiriWidget;
  clearSlices(): void;
}

export interface KiriPrintOutputPoint {
  point: { x: number; y: number; z: number };
  emit: number;
  type?: string;
}

export interface KiriPrintLayer extends Array<KiriPrintOutputPoint> {
  z?: number;
  height?: number;
  slice?: { index: number; z: number };
}

export interface KiriPrint {
  time: number;
  distance: number;
  lines: number;
  bytes: number;
  output?: KiriPrintLayer[];
}

export const FDM: {
  slice(
    settings: Record<string, unknown>,
    widget: KiriWidget,
    onProgress: (pct: number, msg?: string) => void,
    onDone: (err?: unknown) => void,
  ): void;
  slicePost?(settings: Record<string, unknown>, send: (data: unknown) => void): void;
  prepare(
    widgets: KiriWidget[],
    settings: Record<string, unknown>,
    onProgress: (pct: number, msg?: string, layer?: unknown) => void,
  ): Promise<void>;
  export(
    print: KiriPrint,
    onLine: (line?: string) => void,
    onDone?: (out: unknown) => void,
  ): Promise<void> | void;
};

export const POLY: {
  subtract(a: unknown, b: unknown, outA: unknown, outB: unknown, z: number, area: number, opts?: unknown): void;
  union(polys: unknown, minarea: number, all?: boolean): unknown;
  fillArea(polys: unknown, angle: number, spacing: number, out: unknown[], minLen?: number, maxLen?: number): unknown[];
};

export const conf: {
  defaults: {
    fdm: {
      d: Record<string, unknown>;
      p: Record<string, unknown>;
    };
  };
};

export function newWidget(id?: string): KiriWidget;
