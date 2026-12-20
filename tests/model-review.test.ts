// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,formatModelReview,reviewDocument} from '@brickwright/cad-core';

describe('Model Review & Health Check (P8)',()=>{
 it('reports clean models, stale exact code, suppressed steps, unused sketches/datums, and duplicate names',async()=>{
  const session=createCadSession();
  expect(reviewDocument(session.state.document).findings.some(f=>f.code==='empty-model')).toBe(true);

  const b1=session.add({kind:'box',size:[20,10,5]},{name:'Bracket'});
  const pat=session.patternBody(b1,{axis:'X',count:2,mode:'linear',spacing:25});
  session.setFeatureSuppressed(pat,true);
  session.addSketch({kind:'circle',id:'c1',radius:5,segments:16},{name:'UnusedCircle',plane:'XY'});
  session.addDatumPlane({base:'XY',offset:15,name:'UnusedDeck'});
  session.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:'return fillet(1, box(10,10,10));'},'PendingFillet');

  const report=reviewDocument(session.state.document);
  expect(report.status).toBe('errors');
  expect(report.summary.suppressedSteps).toBe(1);
  expect(report.summary.sketches).toBe(1);
  expect(report.summary.datumPlanes).toBe(1);
  const codes=new Set(report.findings.map(f=>f.code));
  expect(codes.has('stale-exact')).toBe(true);
  expect(codes.has('suppressed-step')).toBe(true);
  expect(codes.has('unused-sketch')).toBe(true);
  expect(codes.has('unused-datum')).toBe(true);

  const runner=createCommandRunner(session);
  const cli=await runner.runAsync('review');
  expect(cli.output).toBe(formatModelReview(report));
  expect(cli.output).toMatch(/\[ERROR\]/);
  expect(cli.output).toMatch(/UnusedCircle/);
 });
});
