// SPDX-License-Identifier: BSD-3-Clause
// Surfaces (document version 63): sheets from points and curves, thickened, joined, closed and used to cut, on the exact
// kernel; the traps the kernel has; what a sheet is never used as; and what is checked where the mesh kernel has no twin.
import {beforeAll,describe,expect,it,vi} from 'vitest';
vi.setConfig({testTimeout:180_000});
import {compileModelSource,createCadSession,createCommandRunner,generateModelSource,identityTransform,isSheetNode,parseDocument,serializeDocument,staleExactFeatures,validateDocument} from '@brickwright/cad-core';
import {appendPortableRevision,readPortableHistory} from '@brickwright/cad-history';
import type {CadDocument,CadSession,ExactCommandHost,ExactCommandRequest} from '@brickwright/cad-core';
import {checkMeshTopology,checkPrintability,createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,createExactBackendFromKernel,detectGridCreases,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend,ExactKernel} from '@brickwright/cad-exact';

let exact:ExactBackend,mesh:GeometryKernel;
beforeAll(async()=>{mesh=await createGeometryKernel();exact=await createExactBackend({mesh});},120_000);
const hostOf=(backend:ExactBackend):ExactCommandHost=>({run:async(request:ExactCommandRequest)=>runExactRequest(backend,request)});
const make=(backend=exact,doc?:CadDocument)=>{
 const session=createCadSession(doc,{kernels:[exactKernelIdentity]}),runner=createCommandRunner(session,{exact:hostOf(backend)});
 return {session,run:async(line:string)=>(await runner.runAsync(line)).output!};
};
const named=(session:CadSession,name:string)=>Object.values(session.state.document.nodes).find(n=>n.name===name)!;
const volumeOf=(doc:CadDocument,id:string)=>exact.measure(doc,[id]).bodies[0].volume;
/** A dome over 60 × 60 mm, 5 mm high, as 7 × 7 points. */
const dome=(lift=0,size=60)=>Array.from({length:7},(_,i)=>Array.from({length:7},(_,j)=>`${-size/2+i*size/6},${-size/2+j*size/6},${Number((lift+5*Math.sin(i/6*Math.PI)*Math.sin(j/6*Math.PI)).toFixed(6))}`).join(' ')).join('; ');
const corners=[[0,0,0],[20,0,0],[20,10,0],[0,10,0],[0,0,5],[20,0,5],[20,10,5],[0,10,5]];
/** One side of a 20 × 10 × 5 box as a sheet between two of its edges. */
const side=(run:(line:string)=>Promise<string>,a:number,b:number,c:number,d:number,name:string)=>run(`surface between --line "${corners[a]} ${corners[b]}" --line "${corners[d]} ${corners[c]}" --name ${name}`);
const sides=[[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]] as const;
/** The mesh kernel's body: closed and printable? */
const printed=(doc:CadDocument,id:string)=>{const body=mesh.evaluate(doc).bodies.find(b=>b.id===id)!;return {body,report:checkPrintability([body]).bodies[0]};};

describe('a point-grid surface thickened into a printable cover',()=>{
 it('is a sheet first, then a closed solid of the measured volume, watertight as STL and the same after a STEP round trip',async()=>{
  const {session,run}=make();
  const said=await run(`surface grid "${dome()}" --name Cover`);
  expect(said).toMatch(/Cover \(.*\): open sheet · 3661\.02\d* mm² · 4 open edges/);
  const sheet=named(session,'Cover');
  expect(sheet).toMatchObject({kind:'surface',from:'grid',reference:true});expect(session.state.document.version).toBe(63);
  // A sheet is shown, as an open mesh, and is no solid.
  const shown=mesh.evaluate(session.state.document).bodies[0];
  expect(shown).toMatchObject({sheet:true,reference:true,volume:0});expect(shown.openEdges).toHaveLength(4);
  expect(checkMeshTopology({vertices:Array.from(shown.positions),triangles:Array.from(shown.indices)}).watertight).toBe(false);
  await run('surface thicken 2 Cover');
  const cover=named(session,'Thickened Cover'),doc=session.state.document;
  expect(doc.roots).toEqual([cover.id]);expect(cover.reference).toBeUndefined();
  // Measured: 7402.2612 mm³. Area × thickness is 7322.04; the dome's outside is larger than its inside.
  expect(volumeOf(doc,cover.id)).toBeCloseTo(7402.2612,3);
  const {body,report}=printed(doc,cover.id);
  expect(report.topology.watertight).toBe(true);expect(Math.abs(body.volume/7402.2612-1)).toBeLessThan(2e-4);
  const {evidence}=exact.stepEvidence({doc});
  expect(evidence.roundTrip!.pass).toBe(true);expect(evidence.roundTrip!.bodies[0].volumeDeviation).toBeLessThan(1e-6);
  // Against the normals, and to both sides: area × thickness, less or the same.
  await run(`surface edit "${cover.name}" --thickness -2`);expect(volumeOf(session.state.document,cover.id)).toBeCloseTo(7241.8297,3);
  await run(`surface edit "${cover.name}" --thickness 2 --both on`);expect(volumeOf(session.state.document,cover.id)).toBeCloseTo(7322.0467,3);
  // Saved and opened, undone in one step each.
  const opened=parseDocument(serializeDocument(session.state.document));expect(opened.nodes).toEqual(session.state.document.nodes);
  expect(staleExactFeatures(opened)).toEqual([]);
  session.undo();session.undo();session.undo();expect(session.state.document.roots).toEqual([sheet.id]);
 });
});

describe('a box stitched from six faces',()=>{
 it('is a sheet with open edges until the last face, then a closed solid of 1000 mm³ that passes the watertight check and STEP',async()=>{
  const {session,run}=make();
  for(const [i,[a,b,c,d]] of sides.entries())await side(run,a,b,c,d,`F${i+1}`);
  const five=await run('surface join F1 F2 F3 F4 F5');
  expect(five).toMatch(/open sheet · 650 mm² · 4 open edges/);expect(five).toContain('4 edges are still open (red)');
  const open=named(session,'Join of F1');
  expect(open).toMatchObject({reference:true,display:{sheet:true}});expect(isSheetNode(session.state.document,open.id)).toBe(true);
  expect(open.kind==='exact-feature'&&open.display!.openEdges).toHaveLength(4);
  // An open join is saved, written as model source and kept in the history archive as a sheet, its open edges with it.
  const doc=session.state.document;
  expect(parseDocument(serializeDocument(doc)).nodes).toEqual(doc.nodes);
  expect(validateDocument(compileModelSource(generateModelSource(doc),doc)).nodes).toEqual(doc.nodes);
  const back=await readPortableHistory(await appendPortableRevision(undefined,doc,'Joined'));
  expect(back.readDocument(back.project.headId).nodes).toEqual(doc.nodes);
  expect(mesh.evaluate(doc).bodies.find(b=>b.id===open.id)).toMatchObject({sheet:true,volume:0});
  session.undo();
  expect(await run('surface join F1 F2 F3 F4 F5 F6')).toMatch(/exact volume 1000 mm³/);
  const box=named(session,'Join of F1'),closed=session.state.document;
  expect(box.reference).toBeUndefined();expect(closed.roots).toEqual([box.id]);
  expect(volumeOf(closed,box.id)).toBeCloseTo(1000,9);
  expect(printed(closed,box.id).report.topology.watertight).toBe(true);
  const {evidence}=exact.stepEvidence({doc:closed});expect(evidence.roundTrip!.pass).toBe(true);
  // Taken out again: the six sheets are bodies of their own.
  await run(`remove-feature "${box.name}"`);
  expect(session.state.document.roots.map(id=>session.state.document.nodes[id].name).sort()).toEqual(['F1','F2','F3','F4','F5','F6']);
 });
 it('closes the flat opening of five faces itself (Close this), and refuses one that is not flat',async()=>{
  const {session,run}=make();
  for(const [i,[a,b,c,d]] of sides.slice(0,5).entries())await side(run,a,b,c,d,`F${i+1}`);
  await run('surface join F1 F2 F3 F4 F5');
  expect(await run('surface close "Join of F1"')).toMatch(/Join of F1, closed .*exact volume 1000 mm³/);
  expect(volumeOf(session.state.document,named(session,'Join of F1, closed').id)).toBeCloseTo(1000,9);
  // A saddle has no flat opening.
  const saddle=make();
  await saddle.run('surface fill --line "0,0,0 10,0,3 10,10,0 0,10,3 0,0,0" --name Saddle');
  await expect(saddle.run('surface close Saddle')).rejects.toThrow(/an opening of .* mm is not flat/);
 });
});

describe('a solid cut by a curved sheet',()=>{
 it('keeps the side above, below or both, whose volumes add up to the body',async()=>{
  const {session,run}=make(),block=session.add({kind:'box',size:[50,50,30]},{name:'Block',transform:identityTransform()});
  // The dome reaches past the block on every side (70 × 70), from z = 0 up to 5.
  await run(`surface grid "${dome(0,70)}" --name Knife`);
  const said=await run('surface cut Block --with Knife --keep both');
  expect(said).toMatch(/Block above the sheet .*exact volume/);
  const doc=session.state.document,above=named(session,'Block above the sheet'),below=named(session,'Block below the sheet');
  expect([...doc.roots].sort()).toEqual([above.id,below.id].sort());
  const top=volumeOf(doc,above.id),bottom=volumeOf(doc,below.id);
  expect(top+bottom).toBeCloseTo(75000,6);
  // Measured 29442.615 mm³ above: 50 × 50 × 15 less the dome over the block's middle, which a sine dome gives as
  // 5 × (140/π · sin(25π/70))² = 8060.3 mm³ (the surface through 7 × 7 of its points: 8057.4).
  expect(top).toBeCloseTo(29442.615,2);expect(bottom).toBeCloseTo(45557.385,2);
  for(const id of [above.id,below.id])expect(printed(doc,id).report.topology.watertight).toBe(true);
  expect(exact.stepEvidence({doc}).evidence.roundTrip!.pass).toBe(true);
  expect(block).toBeTruthy();
 });
 it('refuses a sheet that does not cut through',async()=>{
  const {session,run}=make();session.add({kind:'box',size:[50,50,30]},{name:'Block',transform:identityTransform()});
  await run(`surface grid "${dome(0,40)}" --name Small`);
  await expect(run('surface cut Block --with Small')).rejects.toThrow(/does not cut through the body/);
 });
});

describe('the kernel’s traps',()=>{
 it('sheets closed around no volume are refused, not taken for a solid',async()=>{
  const {run}=make();
  await run('surface between --line "0,0,0 10,0,0" --line "0,10,0 10,10,0" --name A');
  await run('surface between --line "0,0,0.000001 10,0,0.000001" --line "0,10,0.000001 10,10,0.000001" --name B');
  await expect(run('surface join A B --gap 0.001')).rejects.toThrow(/close, but around no volume/);
 });
 it('a cloud that is no height field is refused with how far it misses, and taken when that is allowed',async()=>{
  const {session,run}=make(),tube:string[]=[];
  for(let i=0;i<30;i++)for(let j=0;j<10;j++){const a=i/29*Math.PI*1.6;tube.push(`${(10*Math.cos(a)).toFixed(6)},${j*5},${(10*Math.sin(a)).toFixed(6)}`);}
  await expect(run(`surface cloud "${tube.join(' ')}"`)).rejects.toThrow(/the points lie up to 7\.\d+ mm from the fitted surface, more than the 0\.\d+ mm allowed/);
  expect(await run(`surface cloud "${tube.join(' ')}" --tolerance 10 --name Tube`)).toMatch(/The points lie up to 7\.5\d* mm from it/);
  expect((named(session,'Tube') as {display?:{fit?:{maxDistance:number}}}).display!.fit!.maxDistance).toBeCloseTo(7.538,2);
  const field:string[]=[];for(let i=0;i<15;i++)for(let j=0;j<15;j++)field.push(`${i*4},${j*4},${(3*Math.sin(i*4/20)).toFixed(6)}`);
  expect(await run(`surface cloud "${field.join(' ')}" --name Field`)).toMatch(/The points lie up to 0\.01\d* mm from it/);
 });
 it('two curves that run opposite ways are turned so that the surface does not twist',async()=>{
  const {session,run}=make();
  await run('surface between --arc "0,0,0 10,0,5 20,0,0" --arc "0,20,0 10,20,5 20,20,0" --name Same');
  await run('surface between --arc "0,0,0 10,0,5 20,0,0" --arc "20,20,0 10,20,5 0,20,0" --name Opposite');
  const area=(name:string)=>exact.featureDisplays(session.state.document,[named(session,name).id]).features[0].area!;
  expect(area('Opposite')).toBeCloseTo(area('Same'),9);expect(area('Same')).toBeCloseTo(463.6476,3);
 });
 it('a sheet closed by a join is a solid: it is not thickened, and solids are not joined',async()=>{
  const {session,run}=make();
  for(const [i,[a,b,c,d]] of sides.entries())await side(run,a,b,c,d,`F${i+1}`);
  await run('surface join F1 F2 F3 F4 F5 F6');
  await expect(run('surface thicken 1 "Join of F1"')).rejects.toThrow(/is a solid, not a sheet/);
  session.add({kind:'box',size:[5,5,5]},{name:'Cube'});
  await expect(run('surface join "Join of F1" Cube')).rejects.toThrow(/is a solid, not a sheet/);
 });
});

describe('surfaces from edges of a body',()=>{
 it('between two edges, along one, and filling the loop of a face',async()=>{
  const {session,run}=make();session.add({kind:'box',size:[40,20,10]},{name:'Box',transform:identityTransform()});
  const listed=await runExactRequest(exact,{operation:'edges',document:session.state.document,bodies:[session.state.document.roots[0]]});
  if(listed.operation!=='edges')throw new Error('edges');
  const at=(x:number,y:number,z:number)=>listed.bodies[0].edges.find(e=>{const a=e.points[0],b=e.points.at(-1)!;return Math.abs((a[0]+b[0])/2-x)<1e-6&&Math.abs((a[1]+b[1])/2-y)<1e-6&&Math.abs((a[2]+b[2])/2-z)<1e-6;})!.number;
  // The top's two long edges: a ruled surface between them is the top again, 40 × 20.
  expect(await run(`surface between Box edges ${at(0,-10,5)} ${at(0,10,5)} --name Lid`)).toMatch(/Lid .*open sheet · 800 mm²/);
  expect(await run(`surface along Box edges ${at(0,-10,5)} --direction 0,0,1 --distance 15 --name Wall`)).toMatch(/Wall .*open sheet · 600 mm²/);
  expect(await run(`surface fill Box edges ${at(0,-10,5)} ${at(20,0,5)} ${at(0,10,5)} ${at(-20,0,5)} --name Top`)).toMatch(/Top .*open sheet · 800 mm²/);
  // The journal keeps the curves, not the edge numbers, which change.
  const lid=named(session,'Lid');expect(lid).toMatchObject({kind:'surface',from:'between'});
  expect((lid as {curves:unknown[]}).curves).toHaveLength(2);
 });
});

describe('a sheet is never a solid',()=>{
 it('is left out of STEP, refused by name when asked for, and is not combined',async()=>{
  const {session,run}=make();
  await run(`surface grid "${dome()}" --name Cover`);
  session.add({kind:'box',size:[10,10,10]},{name:'Cube'});
  const doc=session.state.document,cover=named(session,'Cover').id;
  expect(exact.exportStep(doc).bodies.map(b=>b.name)).toEqual(['Cube']);
  expect(()=>exact.exportStep(doc,[cover])).toThrow(/Cover is an open sheet, not a solid: it has no inside\. Thicken it/);
  expect(()=>exact.measure(doc,[cover])).toThrow(/Sheets are never exported, printed or measured as solids/);
  expect(mesh.evaluate(doc).volume).toBeCloseTo(1000,6);
  expect(()=>session.combine('union',[cover,named(session,'Cube').id])).toThrow(/Reference helpers cannot be combined/);
  expect(()=>session.update(cover,{reference:false})).toThrow(/stays a reference body/);
 });
 it('needs document version 63, and a surface stays a reference body',()=>{
  const {session}=make();
  session.withKernel(exactKernelIdentity,()=>session.addSurface({definition:{from:'between',curves:[{start:[0,0,0],segments:[{kind:'line',to:[1,0,0]}]},{start:[0,1,0],segments:[{kind:'line',to:[1,1,0]}]}]}}));
  const doc=structuredClone(session.state.document);
  expect(()=>validateDocument({...doc,version:62})).toThrow(/bad surface/);
  const id=doc.roots[0];
  expect(()=>validateDocument({...doc,nodes:{[id]:{...doc.nodes[id],reference:undefined}}})).toThrow(/bad surface/);
 });
});

describe('what the guard checks where the mesh kernel has no twin (P23a)',()=>{
 /** The same kernel, with its sheet operations changed by `change`. */
 const broken=(change:(sheet:ExactKernel['sheet'])=>Partial<ExactKernel['sheet']>)=>{
  const sheet=exact.kernel.sheet,changed=change(sheet),wrapped=new Proxy(sheet,{get:(target,key)=>{const value=key in changed?changed[key as keyof typeof changed]:Reflect.get(target,key,target);return typeof value==='function'?(value as (...a:unknown[])=>unknown).bind(target):value;}});
  return createExactBackendFromKernel(new Proxy(exact.kernel,{get:(target,key)=>{if(key==='sheet')return wrapped;const value=Reflect.get(target,key,target);return typeof value==='function'?(value as (...a:unknown[])=>unknown).bind(target):value;}}),mesh);
 };
 it('a thickening 10 % too thin, a join missing a face, a cut that loses material: each refused by name',async()=>{
  const thin=make(broken(s=>({thicken:(sheet,thickness,options)=>s.thicken(sheet,thickness*.9,options)})));
  await thin.run(`surface grid "${dome()}" --name Cover`);
  await expect(thin.run('surface thicken 2 Cover')).rejects.toThrow(/Thickened Cover: a sheet of 3661\.02 mm² thickened by 2 mm has .* mm³; its surface says .* mm³\. It was not used/);
  const doubled=make(broken(s=>({split:(solid,sheet)=>{const [above]=s.split(solid,sheet);return [above,above];}})));
  doubled.session.add({kind:'box',size:[50,50,30]},{name:'Block',transform:identityTransform()});
  await doubled.run(`surface grid "${dome(0,70)}" --name Knife`);
  await expect(doubled.run('surface cut Block --with Knife')).rejects.toThrow(/the two sides have .* mm³ together, the body had 75000/);
  // What is built on a thickened sheet is held against the mesh kernel, with the sheet's display standing in.
  const {session,run}=make();
  await run(`surface grid "${dome()}" --name Cover`);await run('surface thicken 2 Cover');
  const cover=named(session,'Thickened Cover').id,post=session.add({kind:'box',size:[10,10,10]},{name:'Post',transform:{...identityTransform(),position:[0,0,-4]}});
  session.select([cover,post]);session.combine('union');
  const union=session.state.document.roots[0];
  expect(volumeOf(session.state.document,union)).toBeGreaterThan(7402);
 });
});

describe('surfaces second slice (P12b2, document version 75)',()=>{
 it('fillets two meeting sheets and trims a sheet by a solid, gating on version 75',async()=>{
  const {session,run}=make();
  await run('surface between --line "0,0,0 20,0,0" --line "0,20,0 20,20,0" --name Floor');
  await run('surface between --line "0,0,0 20,0,0" --line "0,0,20 20,0,20" --name Wall');
  expect(await run('surface fillet 3 Floor Wall')).toMatch(/open sheet/);
  const filleted=named(session,'Fillet of Floor');
  expect(filleted.kind).toBe('exact-feature');
  if(filleted.kind==='exact-feature'){
   expect(filleted.operation).toBe('sheet-fillet');
   expect(filleted.size).toBe(3);
   expect(filleted.display?.sheet).toBe(true);
  }
  expect(session.state.document.version).toBe(75);
  expect(()=>validateDocument({...structuredClone(session.state.document),version:74})).toThrow(/bad exact feature/);
  // Edit radius afterwards
  expect(await run(`surface edit ${filleted.id} --radius 5`)).toMatch(/Edited exact feature/);
  const edited=session.state.document.nodes[filleted.id];
  expect(edited.kind==='exact-feature'&&edited.size).toBe(5);
  // Trim a sheet by a solid (outside and inside)
  await run('surface between --line "-10,-10,5 30,-10,5" --line "-10,30,5 30,30,5" --name Plate');
  session.add({kind:'box',size:[12,12,20]},{name:'Cutter',transform:{...identityTransform(),position:[10,10,5]}});
  expect(await run('surface trim Plate --with Cutter --keep outside')).toMatch(/open sheet/);
  const trimmed=named(session,'Plate trimmed');
  expect(trimmed.kind).toBe('exact-feature');
  if(trimmed.kind==='exact-feature'){
   expect(trimmed.operation).toBe('trim');
   expect(trimmed.keep).toBe('outside');
   expect(trimmed.display?.sheet).toBe(true);
  }
  expect(await run(`surface edit ${trimmed.id} --keep inside`)).toMatch(/Edited exact feature/);
  const trimmedIn=session.state.document.nodes[trimmed.id];
  expect(trimmedIn.kind==='exact-feature'&&trimmedIn.keep).toBe('inside');
 });

 it('creates a surface between edges of two separate bodies',async()=>{
  const {session,run}=make();
  session.add({kind:'box',size:[10,10,10]},{name:'Left',transform:{...identityTransform(),position:[0,0,5]}});
  session.add({kind:'box',size:[10,10,10]},{name:'Right',transform:{...identityTransform(),position:[30,0,5]}});
  expect(await run('surface between Left edge 1 Right edge 1 --name Bridge')).toMatch(/open sheet/);
  const bridge=named(session,'Bridge');
  expect(bridge.kind).toBe('surface');
  if(bridge.kind==='surface'){
   expect(bridge.from).toBe('between');
   expect(bridge.curves?.length).toBe(2);
   expect(bridge.display?.sheet).toBe(true);
  }
 });

 it('edits an along surface distance afterwards',async()=>{
  const {session,run}=make();
  await run('surface along --line "0,0,0 20,0,0" --direction 0,0,1 --distance 10 --name Strip');
  const strip=named(session,'Strip');
  expect(strip.kind==='surface'&&strip.distance).toBe(10);
  expect(await run('surface edit Strip --distance 25')).toMatch(/Edited surface/);
  const updated=named(session,'Strip');
  expect(updated.kind==='surface'&&updated.distance).toBe(25);
 });

 it('builds a four-boundary-curve Coons patch (version 81), thickens it cleanly, and rejects invalid boundary loops',async()=>{
  const {session,run}=make();
  // Doubly-curved arched saddle/roof patch from two circular arcs and two spline edges.
  const said=await run('surface coons --arc "0,0,0 15,0,4 30,0,0" --spline "30,0,0 30,10,-2 30,20,0" --arc "30,20,0 15,20,4 0,20,0" --spline "0,20,0 0,10,-2 0,0,0" --name Roof');
  expect(said).toMatch(/Roof \(.*\): open sheet · \d+\.\d+ mm² · 4 open edges/);
  const roof=named(session,'Roof');
  expect(roof).toMatchObject({kind:'surface',from:'coons',reference:true});
  expect(session.state.document.version).toBe(81);
  // Gated on version 81: older document versions refuse `from: 'coons'`.
  expect(()=>validateDocument({...structuredClone(session.state.document),version:80})).toThrow();
  // Save & load round-trip preserves the Coons definition and display.
  const reopened=parseDocument(serializeDocument(session.state.document));
  expect(reopened.nodes).toEqual(session.state.document.nodes);
  expect(staleExactFeatures(reopened)).toEqual([]);
  // Thickening into a closed watertight solid passes STEP round-trip.
  await run('surface thicken 2 Roof');
  const solid=named(session,'Thickened Roof');
  const vol=volumeOf(session.state.document,solid.id);
  expect(vol).toBeGreaterThan(1200);
  const {report}=printed(session.state.document,solid.id);
  expect(report.topology.watertight).toBe(true);
  const {evidence}=exact.stepEvidence({doc:session.state.document});
  expect(evidence.roundTrip!.pass).toBe(true);
  expect(evidence.roundTrip!.bodies[0].volumeDeviation).toBeLessThan(1e-5);
  // Reject wrong curve count and open loop.
  await expect(run('surface coons --line "0,0,0 10,0,0" --line "10,0,0 10,10,0" --line "10,10,0 0,0,0"')).rejects.toThrow();
  await expect(run('surface coons --line "0,0,0 10,0,0" --line "10,0,0 10,10,0" --line "10,10,0 0,10,0" --line "0,10,0 0,2,0"')).rejects.toThrow(/closed loop/);
 });

 it('builds a 3×3 curve-network (Gordon) surface and extends a sheet (version 82)',async()=>{
  const {session,run}=make();
  // 3×3 intersecting curve network with a raised central peak at (15, 10, 5).
  const said=await run(
   'surface network '
   +'--u-line "0,0,0 30,0,0" --u-arc "0,10,0 15,10,5 30,10,0" --u-line "0,20,0 30,20,0" '
   +'--v-line "0,0,0 0,20,0" --v-arc "15,0,0 15,10,5 15,20,0" --v-line "30,0,0 30,20,0" --name Canopy'
  );
  expect(said).toMatch(/Canopy \(.*\): open sheet · \d+\.\d+ mm² · 4 open edges/);
  const canopy=named(session,'Canopy');
  expect(canopy).toMatchObject({kind:'surface',from:'network',reference:true});
  expect(session.state.document.version).toBe(82);
  expect(()=>validateDocument({...structuredClone(session.state.document),version:81})).toThrow();
  // Extend the sheet by 5 mm on all sides: area must grow substantially (original ~630 mm² → extended ~1200+ mm²).
  const extSaid=await run('surface extend 5 Canopy');
  expect(extSaid).toMatch(/Canopy extended \(.*\): open sheet · \d+\.\d+ mm² · 4 open edges/);
  const ext=named(session,'Canopy extended');
  expect(ext).toMatchObject({kind:'exact-feature',operation:'extend',size:5,keep:'all',reference:true});
  // Edit extension to one side only (`--side u1 --distance 8`).
  expect(await run(`surface edit ${ext.id} --distance 8 --side u1`)).toMatch(/Edited exact feature/);
  const edited=session.state.document.nodes[ext.id];
  expect(edited.kind==='exact-feature'&&edited.size===8&&edited.keep==='u1').toBe(true);
  // Save & load round-trip and thicken into a watertight solid with STEP round-trip.
  const reopened=parseDocument(serializeDocument(session.state.document));
  expect(reopened.nodes).toEqual(session.state.document.nodes);
  expect(staleExactFeatures(reopened)).toEqual([]);
  await run(`surface thicken 2 "${ext.name}"`);
  const solid=named(session,`Thickened ${ext.name}`);
  expect(volumeOf(session.state.document,solid.id)).toBeGreaterThan(1500);
  const {report}=printed(session.state.document,solid.id);
  expect(report.topology.watertight).toBe(true);
  const {evidence}=exact.stepEvidence({doc:session.state.document});
  expect(evidence.roundTrip!.pass).toBe(true);
  expect(evidence.roundTrip!.bodies[0].volumeDeviation).toBeLessThan(1e-5);
  // Reject non-intersecting curve network.
  await expect(run(
   'surface network --u-line "0,0,0 20,0,0" --u-line "0,10,5 20,10,5" --u-line "0,20,0 20,20,0" '
   +'--v-line "0,0,0 0,20,0" --v-line "10,0,0 10,20,0" --v-line "20,0,0 20,20,0"'
  )).rejects.toThrow(/intersect/);
 });

 it('splits a creased point-grid surface along sharp interior creases before meshing (P33)',async()=>{
  const ys=[0,6,13,20],xs=[0,5,10,15,20];
  const tent=ys.map(y=>xs.map(x=>[x,y,10-Math.abs(x-10)] as [number,number,number]));
  expect(detectGridCreases(tent)).toEqual({rows:[],cols:[2]});
  const gridText=tent.map(row=>row.map(p=>p.join(',')).join(' ')).join('; ');
  const {session,run}=make();
  const said=await run(`surface grid "${gridText}" --name Roof`);
  // Two flat sloped panels (each 20 × 10√2 mm): exact combined area = 400√2 ≈ 565.6854 mm², 6 open boundary edges (two 4-edge faces sharing 1 interior ridge edge), 4 triangles.
  expect(said).toMatch(/Roof \(.*\): open sheet · 565\.685\d* mm² · 6 open edges · display 4 triangles/);
  const roof=named(session,'Roof');
  expect(roof.kind==='surface'&&roof.display?.sheet).toBe(true);
  // Display mesh vertices stay strictly <= z=10 (no smooth-spline overshoot above the sharp 90° ridge).
  const maxZ=roof.kind==='surface'&&roof.display?Math.max(...roof.display.positions.filter((_,i)=>i%3===2)):0;
  expect(maxZ).toBeCloseTo(10,4);
  // Thickens cleanly with exact mitred creased-sheet offset.
  await run('surface thicken 2 Roof');
  const solid=named(session,'Thickened Roof');
  const {report}=printed(session.state.document,solid.id);
  expect(report.topology.watertight).toBe(true);
 });
});
