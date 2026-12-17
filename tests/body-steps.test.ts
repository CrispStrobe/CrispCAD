// SPDX-License-Identifier: BSD-3-Clause
// Change an earlier step (P19, docs/CHANGE-EARLIER-STEP.md): bodySteps (trunk + Boolean branches),
// documentAtStep (view-only rollback), and spliceStepBefore (insert before a wrapper, Boolean input, or leaf).
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {
 bodySteps,
 createCadSession,
 createCommandRunner,
 documentAtStep,
 identityTransform,
 rootOfStep,
 spliceStepBefore,
 staleExactFeatures,
} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

let exact:Awaited<ReturnType<typeof createExactBackend>>;
beforeAll(async()=>{
 const mesh=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});
 exact=await createExactBackend({},mesh);
},60_000);

describe('change an earlier step (P19)',()=>{
 it('walks trunk steps leaf-to-root with Boolean branches indented',()=>{
  const session=createCadSession();
  const base=session.add({kind:'box',size:[40,30,10]},{name:'Base'});
  const hole=session.add({kind:'cylinder',radius:5,height:12,segments:24},{name:'Hole'});
  session.combine('subtract',[base,hole]);
  const boolId=session.state.document.roots[0];
  session.mirrorBody(boolId,{plane:'YZ',offset:0});
  const rootId=session.state.document.roots[0];

  const steps=bodySteps(session.state.document,rootId);
  expect(steps.map(s=>[s.step,s.id])).toEqual([[1,base],[2,boolId],[3,rootId]]);
  expect(steps[0].branches).toHaveLength(0);
  expect(steps[1].branches).toHaveLength(1);
  expect(steps[1].branches[0].map(s=>[s.step,s.id])).toEqual([[1,hole]]);
  expect(rootOfStep(session.state.document,base)).toBe(rootId);
  expect(rootOfStep(session.state.document,hole)).toBe(rootId);
 });

 it('produces a view-only rolled-back document without mutating the model',()=>{
  const session=createCadSession();
  const base=session.add({kind:'box',size:[20,20,10]},{name:'Base'});
  const hole=session.add({kind:'cylinder',radius:4,height:12,segments:24},{name:'Hole'});
  session.combine('subtract',[base,hole]);
  const boolId=session.state.document.roots[0];
  const other=session.add({kind:'box',size:[10,10,10]},{name:'Other',transform:{...identityTransform(),position:[50,0,0]}});

  const original=session.state.document;
  const rolled=documentAtStep(original,boolId,base);
  expect(rolled.document.roots).toEqual([base,other]);
  expect(rolled.after.map(s=>s.id)).toEqual([boolId]);
  // Original document is untouched
  expect(original.roots).toEqual([boolId,other]);
 });

 it('splices a new wrapper step before an existing wrapper, a Boolean input, or a leaf',()=>{
  const session=createCadSession();
  const base=session.add({kind:'box',size:[20,20,10]},{name:'Base'});
  session.mirrorBody(base,{plane:'YZ',offset:0});
  const mirrorId=session.state.document.roots[0];

  // Splice a split wrapper between Base and Mirror
  const spliced=spliceStepBefore(session.state.document,mirrorId,inputId=>({
   id:'split-new',
   kind:'split',
   name:'Split',
   color:'#88aacc',
   transform:identityTransform(),
   source:inputId,
   normal:[0,0,1],
   offset:0,
   side:'positive',
  }));
  expect(spliced.insertedId).toBe('split-new');
  expect(spliced.downstream).toEqual([mirrorId]);
  const mirrorNode=spliced.document.nodes[mirrorId];
  expect(mirrorNode.kind==='mirror'&&mirrorNode.source).toBe('split-new');
  const splitNode=spliced.document.nodes['split-new'];
  expect(splitNode.kind==='split'&&splitNode.source).toBe(base);
 });

 it('inserts an exact fillet before an existing chamfer via --before, and refuses or allows --anyway on breakage',async()=>{
  const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
  const host={run:async(request:Parameters<typeof runExactRequest>[1])=>runExactRequest(exact,request)};
  const runner=createCommandRunner(session,{exact:host});
  session.add({kind:'box',size:[30,20,10]},{name:'Block'});
  await runner.runAsync('chamfer 1 Block --face +z');
  const chamferId=session.state.document.roots[0];
  // Insert a bottom-face fillet before the top-face chamfer: both rebuild cleanly in one Undo step
  const ok=await runner.runAsync(`fillet 1 --face -z --before ${chamferId}`);
  expect(ok.output).toMatch(/Exact fillet/);
  const steps=bodySteps(session.state.document,chamferId);
  expect(steps.map(s=>s.kind)).toEqual(['box','fillet','chamfer']);
  expect(staleExactFeatures(session.state.document)).toEqual([]);

  // Now try inserting a large top-face fillet before the top-face chamfer: would break the chamfer
  const revBefore=session.state.revision;
  await expect(runner.runAsync(`fillet 3 --face +z --before ${chamferId}`)).rejects.toThrow(/would break.*Add --anyway/);
  expect(session.state.revision).toBe(revBefore);

  // With --anyway, it inserts and marks the downstream chamfer stale
  const forced=await runner.runAsync(`fillet 3 --face +z --before ${chamferId} --anyway`);
  expect(forced.output).toMatch(/Inserted anyway.*out of date/);
  expect(staleExactFeatures(session.state.document)).toContain(chamferId);
 });
});
