// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {billOfMaterials,bomCsv,createCadSession,createCommandRunner,formatBom,identityTransform,setLocale,t} from '@brickwright/cad-core';
import {massProperties,symmetricEigen} from '@brickwright/cad-geometry';
import {inspectBodies} from '../packages/geometry/src/analysis/inspect.js';

/** A closed box mesh from (0,0,0) to (a,b,c), outward triangles. */
function boxMesh(a:number,b:number,c:number,offset=[0,0,0]){
 const v=[[0,0,0],[a,0,0],[a,b,0],[0,b,0],[0,0,c],[a,0,c],[a,b,c],[0,b,c]].map(p=>p.map((x,i)=>x+offset[i]));
 const quads=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
 const indices=quads.flatMap(([p,q,r,s])=>[p,q,r,p,r,s]);
 return {id:'b',name:'B',color:'#ffffff',positions:new Float32Array(v.flat()),indices:new Uint32Array(indices),bounds:{min:offset,max:[a+offset[0],b+offset[1],c+offset[2]]}} as any;
}

describe('mass properties',()=>{
 it('gives a box its mass, centroid and inertia tensor',()=>{
  const [body]=inspectBodies([boxMesh(10,20,30,[5,-5,0])]);
  expect(body.volumeMm3).toBeCloseTo(6000,6);
  expect(body.centroidMm.map(v=>+v.toFixed(9))).toEqual([10,5,15]);
  const mass=massProperties(body,1000);
  // 6000 mm³ of water: 6 g. I_xx = m(b²+c²)/12 = 0.006 kg · (400+900) mm² / 12.
  expect(mass.massG).toBeCloseTo(6,9);
  expect(mass.inertiaKgMm2[0][0]).toBeCloseTo(.006*1300/12,9);
  expect(mass.inertiaKgMm2[1][1]).toBeCloseTo(.006*1000/12,9);
  expect(mass.inertiaKgMm2[2][2]).toBeCloseTo(.006*500/12,9);
  expect(Math.abs(mass.inertiaKgMm2[0][1])).toBeLessThan(1e-9);
  expect(mass.principalMomentsKgMm2[0]).toBeCloseTo(.006*500/12,9);
  expect(mass.principalAxes[0].map(Math.abs).map(v=>+v.toFixed(9))).toEqual([0,0,1]);
 });
 it('finds principal moments of a rotated tensor',()=>{
  const c=Math.SQRT1_2,{values,vectors}=symmetricEigen([[2,1,0],[1,2,0],[0,0,5]]);
  expect(values.map(v=>+v.toFixed(9))).toEqual([1,3,5]);
  expect(Math.abs(vectors[0][0])).toBeCloseTo(c,9);expect(Math.abs(vectors[0][1])).toBeCloseTo(c,9);
 });
});

describe('bill of materials',()=>{
 it('counts instances as their part and merges identical standard parts',()=>{
  const session=createCadSession(),runner=createCommandRunner(session);
  runner.run('box 10,10,10');
  const box=session.state.document.roots[0];
  runner.run('instance "Box" count 2 step 20,0,0');
  runner.run('part washer M3 at 50,0,0 envelope');runner.run('part washer M3 at 60,0,0 envelope');
  runner.run('material "Box" steel');
  runner.run('cylinder 2 4 0,40,2');runner.run('select "Cylinder"');runner.run('suppress');
  const doc=session.state.document,volumes=new Map(doc.roots.map(id=>[id,id===box||doc.nodes[id].kind==='instance'?1000:10]));
  const report=billOfMaterials(doc,volumes);
  const boxRow=report.rows.find(r=>r.bodies.includes(box))!;
  expect(boxRow).toMatchObject({item:1,quantity:3,name:'Box',material:'steel',densityKgM3:7800,volumeMm3:1000});
  expect(boxRow.massG).toBeCloseTo(7.8,9);expect(boxRow.totalMassG).toBeCloseTo(23.4,9);
  const washers=report.rows.filter(r=>/washer|7089/i.test(r.name));
  expect(washers).toHaveLength(1);expect(washers[0].quantity).toBe(2);
  expect(report.rows.some(r=>r.name==='Cylinder')).toBe(false);
  expect(report.totalQuantity).toBe(5);
  expect(formatBom(report)).toMatch(/1\. 3 × Box · Steel · 1000 mm³ · 7\.8 g \(23\.4 g\)/);
  const csv=bomCsv(report).split('\r\n');
  expect(csv[0]).toBe('item,quantity,name,kind,material,density_kg_m3,color,volume_mm3,mass_g,total_mass_g,group,bodies');
  expect(csv[1]).toMatch(/^1,3,Box,box,Steel,7800,/);
  setLocale('de');try{expect(formatBom(report)).toContain(t('Bill of materials:'));expect(t('Bill of materials:')).toBe('Stückliste:');}finally{setLocale('en');}
 });
});

it('cad_inspect reports mass properties and cad_bom the bill of materials over MCP',async()=>{
 const {createCodeHost}=await import('../apps/mcp/host.mjs');
 const host=await createCodeHost();
 try{
  const {revision}=await host.call('cad_get_model');
  await host.call('cad_run_commands',{commands:'box 10,20,30 0,0,15\nmaterial "Box" wood',expectedRevision:revision});
  const inspected=await host.call('cad_inspect',{});
  const mass=inspected.bodies[0].mass;
  expect(mass).toMatchObject({material:'wood',densityKgM3:700});
  expect(mass.massG).toBeCloseTo(6000*700e-9*1000,6);
  expect(mass.inertiaKgMm2[0][0]).toBeCloseTo(.0042*1300/12,6);
  expect(inspected.bodies[0]).not.toHaveProperty('secondMomentsMm5');
  const bom=await host.call('cad_bom',{format:'csv'});
  expect(bom.rows).toHaveLength(1);expect(bom.rows[0]).toMatchObject({quantity:1,material:'wood'});
  expect(bom.csv.split('\r\n')[1]).toMatch(/^1,1,Box,box,Wood,700,/);
 }finally{await host.dispose();}
},240000);
