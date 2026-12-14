// SPDX-License-Identifier: BSD-3-Clause
// UNO R3 case, base: the same part as base.cadcode, written as a kernelCAD script.
// Millimetres, Z up. box() starts at a corner; cylinder(height, radius) stands on Z = 0.
meta({ name: 'uno-r3-case-base', title: 'UNO R3 case base', license: 'CC0-1.0' });

const boardFit = 0.35, boardClearance = 5.2;
const studD = 4.8, studH = 1.8, pinBore = 5.0, recessD = 6.4, recessDepth = 0.8;
const socketGrip = 4.9, socketClear = 5.3, pilotD = 1.7, locatorD = 2.8;
const floorZ = 3.2, wallTop = 19.2, rows = [5.8, 15.4];
const boardZ = floorZ + boardClearance, pcbX = 7.9 + boardFit, pcbY = 9.33, pcbTop = boardZ + 1.6, ribTop = pcbTop + 0.4;

// A round part from [radius, z] points, turned about Z.
const turned = (points: [number, number][]): Shape => {
  const p = path().moveTo(points[0][0], points[0][1]);
  for (const [r, z] of points.slice(1)) p.lineTo(r, z);
  return p.close().revolve();
};
const all = (shapes: Shape[]): Shape => shapes.slice(1).reduce((sum, s) => sum.union(s), shapes[0]);
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

let body = box(87.8, 71.8, wallTop).translate(0.1, 0.1, 0).subtract(box(72.2, 56.2, 20).translate(7.9, 7.9, floorZ));

const stud = turned([[0, wallTop - 0.05], [studD / 2, wallTop - 0.05], [studD / 2, wallTop + studH - 0.2], [studD / 2 - 0.15, wallTop + studH], [0, wallTop + studH]]);
const studAt: [number, number][] = [
  ...range(11).flatMap((i) => [[4 + 8 * i, 4], [4 + 8 * i, 68]] as [number, number][]),
  ...range(7).map((j) => [84, 12 + 8 * j] as [number, number]), [4, 28], [4, 36], [4, 60]];
body = body.union(all(studAt.map(([x, y]) => stud.translate(x, y, 0))));

// Ribs hold the board edge; the slope on top leads it in.
const side = 1.43 - boardFit, rear = 80.1 - (pcbX + 68.58) - boardFit;
const rib = (depth: number, rise: number): Shape => extrudePolygon([[0, floorZ - 0.05], [depth, floorZ - 0.05], [depth, ribTop - 0.05], [0.2, ribTop + rise], [0, ribTop + rise]], 1.6).translate(0, 0, -0.8).rotateX(90);
const ribY = rib(side, 1.2).rotateZ(90), ribX = rib(rear, 3.2).rotateZ(180);
body = body.union(all([28, 60].flatMap((x) => [ribY.translate(x, 7.85, 0), ribY.rotateZ(180).translate(x, 64.15, 0)]).concat([20, 44].map((y) => ribX.translate(80.15, y, 0)))));

// Board posts: three for M2 x 6 thread-forming screws, one with a locator.
const post = turned([[0, floorZ - 0.05], [3.2, floorZ - 0.05], [2.5, boardZ], [0, boardZ]]);
const locator = turned([[0, floorZ - 0.05], [2.4, floorZ - 0.05], [1.9, boardZ - 3], [1.9, boardZ], [locatorD / 2, boardZ], [locatorD / 2, boardZ + 0.8], [locatorD / 2 - 0.4, boardZ + 1.4], [0, boardZ + 1.4]]);
const screws: [number, number][] = [[13.97, 2.54], [66.04, 7.62], [66.04, 35.56]];
body = body.union(all(screws.map(([x, y]) => post.translate(pcbX + x, pcbY + y, 0))), locator.translate(pcbX + 15.24, pcbY + 50.8, 0));

// Cuts. A pin hole has a recess at both faces; it is made along Z and laid down.
const pin = cylinder(8.2, pinBore / 2).translate(0, 0, -4.1).union(
  cylinder(recessDepth + 0.2, recessD / 2).translate(0, 0, 3.9 - recessDepth), cylinder(recessDepth + 0.2, recessD / 2).translate(0, 0, -4.1));
const pinY = pin.rotateX(90), pinX = pin.rotateY(90);
const pins = all([
  ...rows.flatMap((z) => range(8).flatMap((i) => [pinY.translate(16 + 8 * i, 4, z), pinY.translate(16 + 8 * i, 68, z)])),
  ...rows.flatMap((z) => range(6).map((j) => pinX.translate(84, 16 + 8 * j, z))),
  ...range(6).map((j) => pinX.translate(4, 16 + 8 * j, rows[0])), pinX.translate(4, 32, rows[1])]);
const openings = box(8.2, 12, 20).translate(-0.1, pcbY + 1.798, pcbTop - 0.4).union(box(8.2, 13.8, 20).translate(-0.1, pcbY + 31.2, pcbTop - 0.4));
const pilots = all(screws.map(([x, y]) => cylinder(5.2, pilotD / 2).translate(pcbX + x, pcbY + y, boardZ - 5)));
const grips = (i: number, j: number): boolean => i % 5 === 0 && j % 4 === 0 && !(i === 5 && j === 4);
const sockets = all(range(11).flatMap((i) => range(9).map((j) => cylinder(2.2, (grips(i, j) ? socketGrip : socketClear) / 2).translate(4 + 8 * i, 4 + 8 * j, -0.2))));
const vent = turned([[0, 1.95], [socketClear / 2, 1.95], [socketClear / 2, 2.0], [1.6, 3.15], [1.6, 4.2], [0, 4.2]]);
const vents = all(range(5).flatMap((i) => range(3).map((j) => vent.translate(28 + 8 * i, 28 + 8 * j, 0))));

return body.subtract(pins, openings, pilots, sockets, vents).color('#e4a42c');
