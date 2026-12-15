// SPDX-License-Identifier: BSD-3-Clause
// Simplified Arduino UNO R3 for fit checks; not for printing. The board's pose is an argument
// taken from the base's own parameters, so the checks always follow the case.
//
// XY: outline, holes, footprints and pads from Arduino's UNO-TH_Rev3e.brd
// (docs.arduino.cc/hardware/uno-rev3, sha256 599de43d…61f3). Heights above the board are
// assumptions except the headers' nominal 8.5.
const n = v => String(Number(v.toFixed(6)));
const vec = v => `[${v.map(n).join(',')}]`;
// A boolean takes at most 64 operands, so long lists are grouped.
const union = shapes => shapes.length === 1 ? shapes[0] : shapes.length <= 60 ? `union(${shapes.join(',')})`
  : union(Array.from({ length: Math.ceil(shapes.length / 60) }, (_, i) => union(shapes.slice(i * 60, (i + 1) * 60))));
const box = (min, max) => `move(${vec(min.map((v, i) => (v + max[i]) / 2))},box(${min.map((v, i) => n(max[i] - v)).join(',')}))`;
const cyl = ([x, y], bottom, top, r) => `move(${vec([x, y, (bottom + top) / 2])},cylinder(${n(r)},${n(top - bottom)},32))`;

export const HOLES = { lowerLeft: [13.97, 2.54], lowerRight: [66.04, 7.62], upperRight: [66.04, 35.56], upperLeft: [15.24, 50.8] };
const row = (x0, count, y) => Array.from({ length: count }, (_, i) => [x0 + 2.54 * i, y]);
const grid = (xs, ys) => xs.flatMap(x => ys.map(y => [x, y]));
export const HEADERS = {
  digital_0_7: { min: [44.45, 49.53], max: [64.77, 52.07], pads: row(45.72, 8, 50.8) },
  digital_8_13: { min: [17.526, 49.53], max: [42.926, 52.07], pads: row(18.796, 10, 50.8) },
  analog: { min: [49.53, 1.27], max: [64.77, 3.81], pads: row(50.8, 6, 2.54) },
  power: { min: [26.67, 1.27], max: [46.99, 3.81], pads: row(27.94, 8, 2.54) },
  icsp: { min: [62.357, 24.13], max: [67.437, 31.75], pads: grid([63.627, 66.167], [25.4, 27.94, 30.48]) },
  icsp1: { min: [14.478, 43.688], max: [22.098, 48.768], pads: grid([15.748, 18.288, 20.828], [44.958, 47.498]) },
};
const USB = { min: [-6.34, 32.2], max: [9.41, 44], height: 11 };
const DC = { min: [-1.8034, 3.302], max: [11.684, 12.2936], height: 10.5 };
const OUTLINE = [[1, 0], [65.04, 0], [66.04, 1], [66.04, 2.54], [68.58, 5.08], [68.58, 37.846], [66.04, 40.386], [66.04, 51.816], [64.516, 53.34], [1, 53.34], [0, 52.34], [0, 1]];

/** Parts (real things that must not touch the case) and access volumes (space they need). */
export function unoReference({ x, y, bottom, lidTop }) {
  const top = bottom + 1.6, at = ([px, py]) => [px + x, py + y];
  const block = ({ min, max }, z0, z1, grow = 0) => box([...at(min).map(v => v - grow), z0], [...at(max).map(v => v + grow), z1]);
  const parts = { pcb: `subtract(move(${vec([x, y, bottom])},extrude(1.6,[${OUTLINE.map(vec).join(',')}])),${Object.values(HOLES).map(h => cyl(at(h), bottom - 1, top + 1, 1.6)).join(',')})` };
  const access = {};
  for (const [key, h] of Object.entries(HEADERS)) {
    const male = key.startsWith('icsp');
    parts[key] = male ? union([block(h, top, top + 2.5), ...h.pads.map(p => cyl(at(p), top + 2.5, top + 8.5, .4))]) : block(h, top, top + 8.5);
    access[`${key}_leads`] = union(h.pads.map(p => cyl(at(p), bottom - 3.5, bottom, 1)));
    // Jumper housings (2.54 square, stacked side by side) standing in the header, through the lid.
    access[`${key}_plugs`] = block(h, top + 8.5, lidTop + 15, .1);
  }
  parts.usb = block(USB, top, top + USB.height);
  parts.dc_jack = block(DC, top, top + DC.height);
  parts.reset = union([block({ min: [3.25, 47.203], max: [9.2, 51.603] }, top, top + 3), cyl(at([6.35, 49.403]), top + 3, top + 4.2, 1.5)]);
  for (const key of ['lowerLeft', 'lowerRight', 'upperRight']) parts[`screw_head_${key}`] = cyl(at(HOLES[key]), top, top + 2, 1.9);
  access.reset_tool = cyl(at([6.35, 49.403]), top + 4.2, lidTop + 20, 2.5);
  // Plug bodies slide in along +X up to the socket face: a 12 x 11 USB-B and an 11 mm round barrel plug.
  access.usb_plug = box([-30, y + 32.1, top], [x + USB.min[0], y + 44.1, top + 11]);
  access.dc_plug = `move(${vec([(x + DC.min[0] - 30) / 2, y + 7.798, top + 5.5])},rotate([0,90,0],cylinder(5.5,${n(x + DC.min[0] + 30)},48)))`;
  // LEGO®-compatible parts by their nominal outlines (as in LDraw): a studded plate under the base, bricks' studs
  // must find a socket each, and pins with their collar seated in the recess, from all four sides.
  const studs = []; for (let i = 0; i < 11; i++) for (let j = 0; j < 9; j++) studs.push([4 + 8 * i, 4 + 8 * j]);
  access.plate_studs = union(studs.map(p => cyl(p, 0, 1.7, 2.4)));
  const pin = (axis, at, from, dir) => {
    const spin = axis === 'x' ? '[0,90,0]' : '[90,0,0]', place = along => axis === 'x' ? [from + dir * along, at[0], at[1]] : [at[0], from + dir * along, at[1]];
    return `union(move(${vec(place(0))},rotate(${spin},cylinder(2.4,15.6,32))),move(${vec(place(0))},rotate(${spin},cylinder(3.19,1.5,32))))`;
  };
  const rows = [5.8, 15.4], across = [16, 24, 32, 40, 48, 56];
  access.pins = union([
    ...rows.flatMap(z => Array.from({ length: 8 }, (_, i) => 16 + 8 * i).flatMap(px => [pin('y', [px, z], 0, 1), pin('y', [px, z], 72, -1)])),
    ...rows.flatMap(z => across.map(py => pin('x', [py, z], 88, -1))), ...across.map(py => pin('x', [py, 5.8], 0, 1)), pin('x', [32, 15.4], 0, 1)]);
  return { parts, access };
}
