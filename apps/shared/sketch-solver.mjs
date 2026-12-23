// SPDX-License-Identifier: BSD-3-Clause
// The sketch solver (dart_csp, compiled to JavaScript) for Node: the MCP server and the CLI. The same file the editor runs in a worker.
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {t} from '@brickwright/cad-core';
import {verifyOutlineSolve} from '@brickwright/cad-editor';

let context;
/** Its own global object, loaded at the first sketch that has something to solve. */
function call(name,request){
 if(!context){
  const made=createContext({});made.self=made;
  try{runInContext(readFileSync(new URL('../../packages/editor/assets/sketch-constraints.dart.js',import.meta.url),'utf8'),made);}catch(cause){throw new Error(t('Could not load the outline constraint solver.'),{cause});}
  context=made;
 }
 return JSON.parse(context[name](JSON.stringify(request)));
}
/** A SketchSolver (packages/core/src/sketch-rules.ts). */
export const solveSketch=Object.assign(
 async(request,signal)=>{signal?.throwIfAborted();return verifyOutlineSolve(request,call('solveBrickwrightOutline',request)).points;},
 {drawing:async(request,signal)=>{signal?.throwIfAborted();return call('solveBrickwrightDrawing',request);}});
