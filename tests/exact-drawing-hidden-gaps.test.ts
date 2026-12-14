// SPDX-License-Identifier: BSD-3-Clause
// Hidden lines on exact sheets where two faces meet at a curve: nothing behind shows through beside it
// (the UNO R3 case's sheet had specks next to every stud), and a curve that lies on the same cylinder as
// a rim is not cut up by the rim's chords.
import {readFileSync} from 'node:fs';
import {beforeAll,expect,it,vi} from 'vitest';
import {createCadSession} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,EXACT_LIMITS_TABLET,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {projectExactAssembly} from '../packages/editor/src/exact-drawing-projection.js';
import type {ExactViewLines} from '../packages/editor/src/exact-drawing-projection.js';

vi.setConfig({testTimeout:120_000});
let manifold:GeometryKernel,exact:ExactBackend;
beforeAll(async()=>{[exact,manifold]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);},120_000);
const project=(source:string)=>{
 const session=createCadSession();session.addCode({version:1,language:'brickwright-cad-script',source,parameters:{}});
 const result=runExactRequest(exact,{operation:'drawing',document:session.state.document,bodies:[]},0,{limits:EXACT_LIMITS_TABLET});
 if(result.operation!=='drawing'||result.failures.length)throw new Error('unexpected');
 return projectExactAssembly(manifold.evaluate(session.state.document),{bodies:result.bodies,failures:[]});
};
const length=(points:readonly (readonly number[])[])=>points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-points[i][0],p[1]-points[i][1]),0);
/** Visible curves and outlines of a view with their lengths. */
const visible=({arcs,ellipses,polylines}:ExactViewLines)=>[
 ...arcs.filter(a=>!a.hidden).map(a=>({kind:'arc',length:Math.abs(a.sweep)*a.radius})),
 ...ellipses.filter(a=>!a.hidden).map(a=>({kind:'ellipse',length:Math.abs(a.sweep)*Math.hypot(...a.major)})),
 ...polylines.filter(p=>!p.hidden).map(p=>({kind:"line "+p.points.map(q=>q.map(v=>v.toFixed(2))).join(" "),length:length(p.points)}))];

it('shows nothing of a bore that runs below studs',()=>{
 const studs='move([0,0,11],repeat(3,[16,0,0],cylinder(2.4,2,48)))';
 const bores='move([8,0,4],repeat(2,[16,0,0],rotate([90,0,0],cylinder(5.8,30,48))))';
 const plain=project(`return union(move([16,0,5],box(48,12,10)),${studs});`),bored=project(`return subtract(union(move([16,0,5],box(48,12,10)),${studs}),${bores});`);
 // Seen from above the bores are covered everywhere: their outlines pass under the studs' edges.
 expect(visible(bored.lines[0])).toEqual(visible(plain.lines[0]));
 expect(visible(bored.lines[0])).toHaveLength(3);
 // The isometric view has their rims, but no fragments.
 for(const item of visible(bored.iso.lines))expect(item.length,item.kind).toBeGreaterThan(.5);
});

it('draws the curve where two equal bores cross once, on the rim above it',()=>{
 const crossing=project('return subtract(box(40,30,20),rotate([90,0,0],cylinder(6,60,48)),cylinder(6,60,48));');
 const lines=crossing.lines[0].polylines.filter(line=>Math.abs(length(line.points))>1);
 // Seen from above: the curve over the whole rim, not a chain of visible and hidden pieces.
 expect(lines.filter(line=>line.hidden&&length(line.points)<5)).toEqual([]);
 expect(Math.max(...lines.filter(line=>!line.hidden).map(line=>length(line.points)))).toBeGreaterThan(18);
});
