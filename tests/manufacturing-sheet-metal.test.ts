// SPDX-License-Identifier: BSD-3-Clause
// Check for manufacturing, bent sheet metal (handoff task 9): bends found on the exact B-rep as
// coaxial cylinder pairs one sheet thickness apart, the inner bend radius against the thickness,
// flange length from the outside of the bend, and bend relief where a leg goes on past a bend.
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {CAD_SCRIPT_REVISION,createCadSession,formatManufacturingReport,parseManufacturingCommand,resolveManufacturingSettings,setLocale} from '@brickwright/cad-core';
import type {CadDocument,ExactDrawingData,ManufacturingCheck,ManufacturingReport,ManufacturingSettings} from '@brickwright/cad-core';
import {checkManufacturing,createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,EXACT_LIMITS_TABLET,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

vi.setConfig({testTimeout:120_000});
let exact:ExactBackend,manifold:GeometryKernel;
beforeAll(async()=>{
 [exact,manifold]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);
},120_000);
afterAll(()=>setLocale('en'));

function code(source:string,name='Bracket'){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
 session.addCode({version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',source,parameters:{}},name);
 return session.state.document;
}
const drawing=(doc:CadDocument):ExactDrawingData=>{
 const result=runExactRequest(exact,{operation:'drawing',document:doc,bodies:[]},0,{limits:EXACT_LIMITS_TABLET});
 if(result.operation!=='drawing')throw new Error('unexpected');
 return {bodies:result.bodies,failures:result.failures};
};
const run=(doc:CadDocument,settings:Partial<ManufacturingSettings>={})=>checkManufacturing({meshes:manifold.evaluate(doc).bodies,exact:settings.exact===false?undefined:drawing(doc),kernel:'smlib-exact'},{process:'sheet-metal',...settings});
const find=(report:ManufacturingReport,id:string):ManufacturingCheck=>{
 const found=report.bodies[0].checks.find(c=>c.id===id);
 if(!found)throw new Error(`no check ${id}: ${report.bodies[0].checks.map(c=>c.id).join(', ')}`);
 return found;
};

/**
 * An L-bracket bent about Y: a base along +X (L1 long, baseW wide, z 0…t) and a leg up (L2 long,
 * W wide), joined by a 90° bend of inner radius r. `relief` cuts slots of that width into the base
 * beside both ends of the bend, reaching r + t past it.
 */
function bracket({t=2,r=3,L1=30,L2=20,W=30,baseW=W,relief=0}:{t?:number;r?:number;L1?:number;L2?:number;W?:number;baseW?:number;relief?:number}={}){
 const R=r+t,depth=r+t,slot=(side:number)=>`move([${(depth-(R+1))/2}, ${side*(W/2+relief/2)}, ${t/2}], box(${R+1+depth}, ${relief}, ${t+2}))`;
 const part=`union(move([${L1/2}, 0, ${t/2}], box(${L1}, ${baseW}, ${t})), move([${-(r+t/2)}, 0, ${R+L2/2}], box(${t}, ${W}, ${L2})),
  intersect(move([0, 0, ${R}], rotate([90, 0, 0], subtract(cylinder(${R}, ${W}), cylinder(${r}, ${W+2})))), move([${-(R+1)/2}, 0, ${(R-1)/2}], box(${R+1}, ${W+2}, ${R+1}))))`;
 return code(`return ${relief?`subtract(${part}, ${slot(1)}, ${slot(-1)})`:part};`);
}

describe('bent sheet metal',()=>{
 it('finds the bend and passes a bracket that follows the rules',()=>{
  const report=run(bracket());
  expect(report.bodies[0].geometry).toBe('exact');
  expect(find(report,'sheet.sheet')).toMatchObject({status:'pass',value:2,summary:'A sheet 2 mm thick with 1 bends.'});
  expect(find(report,'sheet.bend-radius')).toMatchObject({status:'pass',value:3,limit:2});
  // Flanges from the outside of the bend: 30 + 3 + 2 and 20 + 3 + 2; the limit is 4 × 2.
  const flange=find(report,'sheet.flange');
  expect(flange).toMatchObject({status:'pass',limit:8});
  expect(flange.value).toBeCloseTo(25,6);
  expect(find(report,'sheet.relief')).toMatchObject({status:'pass',summary:'Every bend runs the full width of its legs.'});
 });

 it('fails a bend tighter than the thickness and a flange shorter than four thicknesses',()=>{
  const tight=find(run(bracket({r:1})),'sheet.bend-radius');
  expect(tight).toMatchObject({status:'fail',value:1,limit:2});
  expect(tight.findings).toHaveLength(1);
  expect(tight.findings[0].text).toBe('Bend of 90° with inner radius 1 mm');
  const short=find(run(bracket({L2:2})),'sheet.flange');
  expect(short.status).toBe('fail');
  expect(short.value).toBeCloseTo(7,6);
  expect(short.findings).toHaveLength(1);
  expect(short.findings[0].location[2]).toBeGreaterThan(5); // on the leg, above the bend
  // Looser rules pass the same parts.
  expect(find(run(bracket({r:1}),{minBendRadiusRatio:.5}),'sheet.bend-radius').status).toBe('pass');
  expect(find(run(bracket({L2:2}),{minFlangeThicknesses:3}),'sheet.flange').status).toBe('pass');
 });

 it('warns where a leg goes on past a bend without relief, and passes relief slots one thickness wide',()=>{
  const none=find(run(bracket({baseW:60})),'sheet.relief');
  expect(none.status).toBe('warn');
  expect(none.findings.map(f=>f.text)).toEqual(['No bend relief: the leg goes on past the end of the bend','No bend relief: the leg goes on past the end of the bend']);
  for(const finding of none.findings)expect(Math.abs(finding.location[1])).toBeCloseTo(15,6);
  const relieved=find(run(bracket({baseW:60,relief:2})),'sheet.relief');
  expect(relieved).toMatchObject({status:'pass',summary:'Every bend end next to material has a relief at least 2 mm wide.'});
  const narrow=find(run(bracket({baseW:60,relief:1})),'sheet.relief');
  expect(narrow.status).toBe('warn');
  expect(narrow.findings.map(f=>f.text)).toEqual(['Bend relief 1 mm wide','Bend relief 1 mm wide']);
  expect(narrow.value).toBeCloseTo(1,6);
 });

 it('takes a flat sheet as a part without bends, and refuses a block',()=>{
  const flat=run(code('return box(40, 30, 2);','Plate'));
  expect(find(flat,'sheet.sheet')).toMatchObject({status:'pass',summary:'A flat sheet 2 mm thick, without bends.'});
  for(const id of ['sheet.bend-radius','sheet.flange','sheet.relief'])expect(find(flat,id)).toMatchObject({status:'pass',summary:'No bends.'});
  // A milled pocket's fillets are concave cylinders without a coaxial outside: not bends.
  const block=run(code('return subtract(box(70,50,20), extrudeProfile(11, offset2d(2.5, true, 32, rectangle2d(35,25,true))));','Pocket block'));
  expect(find(block,'sheet.sheet').status).toBe('fail');
  for(const id of ['sheet.bend-radius','sheet.flange','sheet.relief'])expect(find(block,id).status).toBe('not-checked');
  // Without the exact B-rep nothing is measured.
  const mesh=run(bracket(),{exact:false});
  expect(mesh.bodies[0].checks.filter(c=>c.id.startsWith('sheet.')).map(c=>c.status)).toEqual(['not-checked','not-checked','not-checked','not-checked']);
 });

 it('is the check command and the CLI option, with German text',()=>{
  const session=createCadSession(bracket());
  const parsed=parseManufacturingCommand(session,'sheet-metal all --bend-ratio 1.5 --flange 5');
  expect(parsed.invocation).toBe('check sheet-metal all --bend-ratio 1.5 --flange 5');
  expect(parsed.settings).toMatchObject({process:'sheet-metal',minBendRadiusRatio:1.5,minFlangeThicknesses:5});
  expect(parseManufacturingCommand(session,'sheet-metal').invocation).toBe('check sheet-metal all');
  expect(()=>resolveManufacturingSettings({process:'sheet-metal',minBendRadiusRatio:0})).toThrow('bend radius ratio');
  const report=run(session.state.document,{minBendRadiusRatio:2});
  expect(formatManufacturingReport(report)).toContain('fail  Bend radius [exact B-rep]: 1 of 1 bends tighter than R4 (2 × 2 mm thickness), as tight as R3');
  setLocale('de');
  try{
   const german=run(session.state.document,{minBendRadiusRatio:2});
   const text=formatManufacturingReport(german);
   expect(text).toContain('Gekantetes Blech');
   expect(text).toContain('Biegeradius');
  }finally{setLocale('en');}
 });
});
