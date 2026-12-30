// SPDX-License-Identifier: BSD-3-Clause
// Every function CAD Script knows, with its arguments: read by the code editor (colours, completion, language
// reference). tests/code-functions.test.ts compares it with the names the compiler's sources test for, so a function
// added to code.ts, code-profiles.ts, code-text.ts or parameters.ts has to be listed here too.
/** `solid`: returns a body. `profile`: a plane outline inside extrudeProfile, revolve or sweep. `points`: the points of
 * polygonGenerated2d. `value`: used in an expression. `part`: only inside the function named in its arguments. */
export type CadScriptFunctionKind='solid'|'profile'|'points'|'value'|'part';
export interface CadScriptFunction {readonly name:string;readonly kind:CadScriptFunctionKind;/** The arguments as written; optional ones in square brackets with a leading comma. */readonly args:string}
const list=(kind:CadScriptFunctionKind,rows:Record<string,string>):CadScriptFunction[]=>Object.entries(rows).map(([name,args])=>({name,kind,args}));
export const cadScriptFunctions:readonly CadScriptFunction[]=Object.freeze([
 ...list('solid',{
  box:'width, depth, height',cylinder:'radius, height[, segments]',sphere:'radius[, segments]',frustum:'bottom, top, height[, segments]',
  torus:'radius, tube[, tubeSegments, segments, tubeAngle, sweep, start]',ellipsoid:'rx, ry, rz[, segments]',roundedCylinder:'radius, height, round[, segments]',
  ellipticFrustum:'bottomX, bottomY, topX, topY, height[, segments, start, end, angularSegments]',
  extrude:'height, [[x, y], …]',extrudeProfile:'height, profile[, twist, steps, topScaleX, topScaleY]',revolve:'profile[, angle, segments]',
  sweep:'profile, [[x, y, z], arc(via, to), …][, {twist: 0, scale: 1, segments: 96}]',
  thread:'diameter, pitch, length[, {type: "external", hand: "right", clearance: 0, ends: "both", angle: 60, segments: 72}]',
  coil:'profile, radius, pitch, turns[, {endRadius: 5, hand: "right", segments: 72}]',
  rib:'body, [[x, y, z], arc(via, to), …], thickness[, {direction: [0, 0, -1], draft: 0}]',
  loft:'[[[x, y, z], …], …][, {pairing: "closest"}]',smoothLoft:'[[[x, y, z], …], …][, {pairing: "closest"}]',polyhedron:'[[x, y, z], …], [[i, j, k], …]',
  union:'a, b, …',subtract:'base, cut, …',intersect:'a, b, …',hull:'a, …',minkowski:'a, b, …',
  move:'[x, y, z], shape',rotate:'[x, y, z], shape',scale:'[x, y, z], shape',mirror:'[x, y, z], shape',axisRotate:'[x, y, z], angle, shape',
  resize:'[x, y, z][, [autoX, autoY, autoZ]], shape',affine:'[12 numbers], shape',repeat:'count, [dx, dy, dz], shape',polarRepeat:'count, [ax, ay, az], shape[, sweep]',
  fillet:'radius, shape[, [edges]]',chamfer:'size, shape[, [edges]]',shell:'wall, shape[, face]',
  choose:'condition, a, b',forRange:'i, start, end, step, shape',forValues:'i, [values], shape',assertShape:'condition, shape',assertCode:'condition, "message", shape',empty:'',
 }),
 ...list('profile',{
  circle2d:'radius[, segments]',rectangle2d:'width, depth[, center]',roundedRectangle2d:'width, depth, radius[, segments]',slot2d:'length, width[, segments]',regularPolygon2d:'sides, acrossFlats[, acrossCorners]',teardrop2d:'radius[, overhangDeg, segments]',polygon2d:'[[x, y], …][, [paths]]',polygonGenerated2d:'points[, [paths]]',path2d:'[[x, y], arc([via], [to]), …][, segments]',
  text2d:'"text", size[, "sans", "left", "baseline", spacing, curveSteps]',spurGear2d:'module, teeth[, pressureAngle, backlash]',internalSpurGear2d:'module, teeth[, pressureAngle, backlash]',
  union2d:'a, b, …',subtract2d:'base, cut, …',intersect2d:'a, b, …',hull2d:'a, …',minkowski2d:'a, b, …',
  move2d:'x, y, profile',rotate2d:'angle, profile',scale2d:'x, y, profile',mirror2d:'nx, ny, profile',repeat2d:'count, dx, dy, profile',polarRepeat2d:'count, profile[, sweep]',affine2d:'a, b, tx, c, d, ty, profile',resize2d:'width, depth, autoX, autoY, profile',offset2d:'distance, round, segments, profile',
  choose2d:'condition, a, b',forRange2d:'i, start, end, step, profile',forValues2d:'i, [values], profile',assert2d:'condition, "message", profile',
 }),
 ...list('points',{point:'x, y',pointRange:'i, start, end, step, points',pointValues:'i, [values], points',pointConcat:'points, …',pointChoose:'condition, a, b'}),
 ...list('value',{
  sin:'angle',cos:'angle',tan:'angle',asin:'x',acos:'x',atan:'x',atan2:'y, x',sqrt:'x',pow:'x, y',exp:'x',ln:'x',log:'x',abs:'x',floor:'x',ceil:'x',round:'x',min:'a, …',max:'a, …',
  minRange:'i, start, end, step[, condition], value',maxRange:'i, start, end, step[, condition], value',sumRange:'i, start, end, step, value',filterAt:'i, start, end, step, condition, index',
  pick:'index, a, …',rangeAt:'start, end, step, index',rangeCount:'start, end, step',randomValue:'min, max, seed, index',assertValue:'condition, value[, "message"]',isNumber:'x',isBoolean:'x',formatLength:'x',formatLengthSCAD:'x',
 }),
 ...list('part',{arc:'[x, y, z], [x, y, z]',formatText:'"text", value, …',formatSCAD:'"text", value, …'}),
]);
export const CAD_SCRIPT_KEYWORDS=Object.freeze(['param','const','let','return','fit']);
export const CAD_SCRIPT_UNITS=Object.freeze(['mm','cm','m','in','deg','rad','scalar']);
