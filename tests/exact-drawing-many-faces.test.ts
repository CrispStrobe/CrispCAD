// SPDX-License-Identifier: BSD-3-Clause
// An exact drawing names every face of every body, so that dimensions can refer to faces. Until
// exact kernel 0.1.13 that copied the whole solid once per face: the UNO R3 chassis (hundreds of
// faces) took over 30 s of naming and reached the 60 s request limit. Naming must stay a small part.
import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {createCadSession} from '@brickwright/cad-core';
import {createExactBackend,EXACT_LIMITS_TABLET,runExactRequest} from '@brickwright/cad-exact';

it('draws the UNO R3 chassis with named faces well inside the request limit',async()=>{
 const exact=await createExactBackend(),session=createCadSession();
 session.addCode({version:1,language:'brickwright-cad-script',source:readFileSync('tests/fixtures/uno-chassis/chassis-before.cadcode','utf8'),parameters:{}});
 const started=performance.now();
 const result=runExactRequest(exact,{operation:'drawing',document:session.state.document,bodies:[]},0,{limits:EXACT_LIMITS_TABLET});
 const elapsed=performance.now()-started;
 if(result.operation!=='drawing')throw new Error('unexpected');
 expect(result.failures).toEqual([]);
 expect(result.bodies).toHaveLength(1);
 const names=result.bodies[0].faces.map(face=>face.name);
 expect(names.length).toBeGreaterThan(200);
 for(const name of names)expect(name).toMatch(/:g[0-9a-f]{10}/);
 expect(new Set(names).size).toBeGreaterThan(200);
 // The request limit is 60 s. The measured time is far below this bound, which leaves room for a busy machine.
 expect(elapsed).toBeLessThan(30_000);
 expect(EXACT_LIMITS_TABLET.requestTimeoutMs).toBe(60_000);
},180_000);
