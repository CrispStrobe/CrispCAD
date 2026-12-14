// SPDX-License-Identifier: BSD-3-Clause
// UNO R3 case, lid: the same part as lid.cadcode, written as a kernelCAD script.
meta({ name: 'uno-r3-case-lid', title: 'UNO R3 case lid', license: 'CC0-1.0' });

const boardFit = 0.35, studD = 4.8, studH = 1.8, socketGrip = 4.9, socketClear = 5.3, slotWidth = 3.6, textDepth = 0.5;
const plate = 3.2, pcbX = 7.9 + boardFit, pcbY = 9.33, yLow = pcbY + 2.54, yHigh = pcbY + 50.8;
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const all = (shapes: Shape[]): Shape => shapes.slice(1).reduce((sum, s) => sum.union(s), shapes[0]);

// Studs wherever a whole one fits beside the openings: [first x, y, count].
const stud = path().moveTo(0, plate - 0.05).lineTo(studD / 2, plate - 0.05).lineTo(studD / 2, plate + studH - 0.2).lineTo(studD / 2 - 0.15, plate + studH).lineTo(0, plate + studH).close().revolve();
const studRows: [number, number, number][] = [[4, 4, 11], [4, 68, 11], [28, 12, 1], [28, 20, 7], [4, 28, 10], [4, 36, 8], [28, 44, 5], [36, 52, 6], [4, 60, 1]];
const studs = all([...studRows.flatMap(([x, y, n]) => range(n).map((i) => stud.translate(x + 8 * i, y, 0))), ...range(7).map((j) => stud.translate(84, 12 + 8 * j, 0))]);

// A window through the plate, by its centre and size.
const window = (x: number, y: number, w: number, d: number): Shape => box(w, d, plate + 2, true).translate(x, y, plate / 2);
const openings = all([
  window(pcbX + 41.145, yHigh, 48.4, slotWidth), window(pcbX + 36.83, yLow, 21.4, slotWidth), window(pcbX + 57.15, yLow, 16.3, slotWidth),
  window(pcbX + 64.897, pcbY + 27.94, 6, 8.6), window(pcbX + 18.288, pcbY + 46.228, 8.6, 6),
  cylinder(plate + 2, 3.3).translate(pcbX + 6.35, pcbY + 49.403, -1),
  window((pcbX + 12.3) / 2, pcbY + 7.798, pcbX + 12.3, 12), window((pcbX + 10) / 2, pcbY + 38.1, pcbX + 10, 13.8),
  ...range(3).map((j) => window(48, 24 + 8 * j, 26, 2))]);

// Sockets for the base's wall studs; every fifth one grips.
const socket = (x: number, y: number, grips: boolean): Shape => cylinder(2.2, (grips ? socketGrip : socketClear) / 2).translate(x, y, -0.2);
const sockets = all([...range(11).flatMap((i) => [socket(4 + 8 * i, 4, i % 5 === 0), socket(4 + 8 * i, 68, i % 5 === 0)]),
  ...range(7).map((j) => socket(84, 12 + 8 * j, j === 3)), socket(4, 28, false), socket(4, 36, true), socket(4, 60, false)]);

const label = (text: string, x: number, y: number): Shape => sketch.text(text, { size: 2.6, align: 'center', position: [pcbX + x, y] }).extrude(1).translate(0, 0, plate - textDepth);
const labels = all([label('13', 28.956, yHigh - 4.6), label('8', 41.2, yHigh - 4.6), label('7', 46.2, yHigh - 4.6), label('0', 63.5, yHigh - 4.6),
  label('A0', 50.8, yLow + 2.2), label('A5', 63.5, yLow + 2.2), label('VIN', 44.6, yLow + 2.2)]);

return box(87.8, 71.8, plate).translate(0.1, 0.1, 0).union(studs).subtract(openings, sockets, labels).color('#348faa');
