// SPDX-License-Identifier: BSD-3-Clause
import { describe, expect, it } from 'vitest';
import { sectionPlaneProjectionRange } from '@brickwright/cad-editor';

describe('Live 3D viewport section analysis (P45a)', () => {
  it('computes exact projection bounds along principal and arbitrary normals', () => {
    const box = { min: [-10, 0, 5] as [number, number, number], max: [30, 20, 25] as [number, number, number] };

    expect(sectionPlaneProjectionRange(box, [1, 0, 0])).toEqual({ min: -10, max: 30, mid: 10 });
    expect(sectionPlaneProjectionRange(box, [0, 1, 0])).toEqual({ min: 0, max: 20, mid: 10 });
    expect(sectionPlaneProjectionRange(box, [0, 0, 1])).toEqual({ min: 5, max: 25, mid: 15 });

    // Flipped normal negates min/max/mid symmetrically.
    const flipped = sectionPlaneProjectionRange(box, [0, 0, -1]);
    expect(flipped).toEqual({ min: -25, max: -5, mid: -15 });

    // Non-unit diagonal normal is normalized before projecting.
    const diag = sectionPlaneProjectionRange({ min: [0, 0, 0], max: [10, 10, 0] }, [3, 3, 0]);
    expect(diag.min).toBeCloseTo(0, 9);
    expect(diag.max).toBeCloseTo(10 * Math.SQRT2, 9);
    expect(diag.mid).toBeCloseTo(5 * Math.SQRT2, 9);
  });
});
