// SPDX-License-Identifier: BSD-3-Clause
// The kernel lab catalog bundles (library/kcad-catalog) and their loader.
import {beforeAll,describe,expect,it} from 'vitest';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {checkModelProvenance,createCadSession,kcadParameterValues,readKcadCatalog,readKcadCatalogKit,searchKcadCatalog,verifyKcadCatalogSprite,validateDocument,
 KCAD_CATALOG_FORMAT,KCAD_CATALOG_KIT_FORMAT,KCAD_CATALOG_REPOSITORY,type KcadCatalog} from '@brickwright/cad-core';
import {createGeometryKernel,kcadCatalogFragment,insertKcadCatalogModel,type GeometryKernel} from '@brickwright/cad-geometry';

const sha=(text:string|Buffer)=>createHash('sha256').update(text).digest('hex');
const commit='c61e505eba71e655894485b3f302067eb3c9824d';
const script="meta({ name: 'crate', license: 'CC0-1.0' });\nconst size = param('size', 100, { min: 50, max: 200 });\nconst paint = param('paint', '#aa5522');\nconst lid = param('lid', 'flat', { choices: ['flat', 'peaked'] });\nconst a = assembly('crate');\na.part('body', box(size, size, size).color(paint));\nif (lid === 'peaked') a.part('lid', box(size, size, 10).translate(0, 0, size).color('#333'));\nreturn a.model();\n";
function tinyCatalog(){
 const entry={id:'crate',path:'catalog/kits/props/crate.kcad.ts',sourceSha256:sha('original'),sourceBytes:8,script,scriptSha256:sha(script),
  params:[{name:'size',type:'number',default:100,label:'Size',min:50,max:200,step:10},{name:'paint',type:'color',default:'#aa5522',label:'Paint'},{name:'lid',type:'choice',default:'flat',label:'Lid',choices:['flat','peaked']}],
  presets:{tall:{size:180,lid:'peaked'},odd:{size:'x',unknown:1}}};
 const kitJson=JSON.stringify({format:KCAD_CATALOG_KIT_FORMAT,version:1,kit:'props',commit,models:[entry]});
 const sprite=Buffer.from('RIFF....WEBPVP8 ');
 const catalog={format:KCAD_CATALOG_FORMAT,version:1,source:{repository:KCAD_CATALOG_REPOSITORY,commit,committedOn:'2026-12-09',index:'catalog/index.json',indexSha256:sha('index')},licence:'CC0-1.0',counts:{converted:1,partial:0,refused:1},
  kits:[{id:'props',title:'Props',description:'Scene props',models:2,bundle:{file:'kits/props.json.gz',sha256:sha(kitJson)},thumbnails:{file:'thumbs/props.webp',sha256:sha(sprite),columns:8,rows:1}}],
  models:[{id:'crate',kit:'props',title:'Wooden crate',description:'A shipping crate with a lid.',tags:['storage','wood'],status:'converted',parts:1,tile:0},
   {id:'spring',kit:'props',title:'Coil spring',description:'A helical spring.',tags:['metal'],status:'refused',reason:'Unknown kernelCAD name “helix”',parts:0,tile:1}]};
 return {catalogBytes:gzipSync(JSON.stringify(catalog)),kitBytes:gzipSync(kitJson),kitJson,sprite};
}

describe('kernel lab catalog bundles',()=>{
 it('decodes gzip or already decoded JSON, and pins kit bundles and sprites by SHA-256',async()=>{
  const {catalogBytes,kitBytes,kitJson,sprite}=tinyCatalog();
  const catalog=await readKcadCatalog(new Uint8Array(catalogBytes));
  expect(catalog.models.map(m=>m.id)).toEqual(['crate','spring']);
  // A server may send the gzip file already decoded: the same content passes.
  expect((await readKcadCatalog(new Uint8Array(gunzipSync(catalogBytes)))).kits[0].id).toBe('props');
  const kit=await readKcadCatalogKit(catalog,'props',new Uint8Array(kitBytes));
  expect(kit.models[0].id).toBe('crate');
  expect((await readKcadCatalogKit(catalog,'props',new TextEncoder().encode(kitJson))).models).toHaveLength(1);
  await expect(readKcadCatalogKit(catalog,'props',new Uint8Array(gzipSync(kitJson.replace('Size','Sizes'))))).rejects.toThrow(/SHA-256/);
  await expect(readKcadCatalogKit(catalog,'nope',new Uint8Array(kitBytes))).rejects.toThrow(/Unknown model catalog kit/);
  await verifyKcadCatalogSprite(catalog,'props',new Uint8Array(sprite));
  await expect(verifyKcadCatalogSprite(catalog,'props',new Uint8Array([1,2,3]))).rejects.toThrow(/SHA-256/);
  await expect(readKcadCatalog(new TextEncoder().encode(JSON.stringify({format:'other'})))).rejects.toThrow(/Invalid model catalog/);
 });

 it('searches titles, tags, descriptions and kits, and resolves presets and parameter values',async()=>{
  const {catalogBytes,kitBytes}=tinyCatalog(),catalog=await readKcadCatalog(new Uint8Array(catalogBytes)),kit=await readKcadCatalogKit(catalog,'props',new Uint8Array(kitBytes));
  expect(searchKcadCatalog(catalog,'wood').map(m=>m.id)).toEqual(['crate']);
  expect(searchKcadCatalog(catalog,'HELICAL').map(m=>m.id)).toEqual(['spring']);
  expect(searchKcadCatalog(catalog,'props metal').map(m=>m.id)).toEqual(['spring']);
  expect(searchKcadCatalog(catalog,'',"other")).toEqual([]);
  const entry=kit.models[0];
  expect(kcadParameterValues(entry)).toEqual({size:100,paint:'#aa5522',lid:'flat'});
  expect(kcadParameterValues(entry,'tall')).toEqual({size:180,paint:'#aa5522',lid:'peaked'});
  // Wrong types and unknown names from presets or values are dropped; numbers are clamped to their range.
  expect(kcadParameterValues(entry,'odd',{size:999,paint:'red',lid:'round'})).toEqual({size:200,paint:'#aa5522',lid:'flat'});
  expect(()=>kcadParameterValues(entry,'missing')).toThrow(/Unknown preset/);
 });

 it('inserts a catalog model as coloured code bodies with one valid provenance record',async()=>{
  const {catalogBytes,kitBytes}=tinyCatalog(),catalog=await readKcadCatalog(new Uint8Array(catalogBytes)),entry=(await readKcadCatalogKit(catalog,'props',new Uint8Array(kitBytes))).models[0];
  const {fragment}=await kcadCatalogFragment(catalog,catalog.models[0],entry,{preset:'tall'});
  expect(fragment.version).toBe(5);expect(fragment.roots).toHaveLength(2);
  validateDocument(fragment);checkModelProvenance(fragment);
  const record=fragment.provenance!.records[0];
  expect(record.asset.licence.spdx).toBe('CC0-1.0');
  expect(record.asset.sourceUrl).toBe(`${KCAD_CATALOG_REPOSITORY}/blob/${commit}/catalog/kits/props/crate.kcad.ts`);
  expect(record.selectedFile.sha256).toBe(sha('original'));
  expect(record.modificationNotes).toMatch(/preset tall/);
  const nodes=fragment.roots.map(id=>fragment.nodes[id]);
  expect(nodes.map(n=>n.color)).toEqual(['#aa5522','#333333']);
  expect(nodes.every(n=>n.kind==='code'&&n.provenance?.[0]===record.id)).toBe(true);
  // A changed script is refused before it is converted.
  await expect(kcadCatalogFragment(catalog,catalog.models[0],{...entry,script:entry.script.replace('100','101')})).rejects.toThrow(/SHA-256/);
 });
});

describe('the committed catalog (library/kcad-catalog)',()=>{
 let catalog:KcadCatalog,kernel:GeometryKernel;
 beforeAll(async()=>{catalog=await readKcadCatalog(new Uint8Array(readFileSync('library/kcad-catalog/catalog.json.gz')));kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});
 it('lists all 2,402 CC0 models in 50 kits and every file matches its pinned hash',async()=>{
  expect(catalog.models).toHaveLength(2402);expect(catalog.kits).toHaveLength(50);
  expect(catalog.counts.converted+catalog.counts.partial+catalog.counts.refused).toBe(2402);
  for(const kit of catalog.kits){
   const bundle=await readKcadCatalogKit(catalog,kit.id,new Uint8Array(readFileSync(`library/kcad-catalog/${kit.bundle.file}`)));
   expect(bundle.models.length).toBe(catalog.models.filter(m=>m.kit===kit.id&&m.status!=='refused').length);
   await verifyKcadCatalogSprite(catalog,kit.id,new Uint8Array(readFileSync(`library/kcad-catalog/${kit.thumbnails.file}`)));
   expect(kit.thumbnails.columns*kit.thumbnails.rows).toBeGreaterThanOrEqual(kit.models);
  }
 },120000);
 it('inserts a catalog model from its kit bundle into a session',async()=>{
  const model=catalog.models.find(m=>m.kit==='standard-components'&&m.id==='flat-joining-plate')!;
  const entry=(await readKcadCatalogKit(catalog,model.kit,new Uint8Array(readFileSync(`library/kcad-catalog/kits/${model.kit}.json.gz`)))).models.find(m=>m.id===model.id)!;
  const session=createCadSession();
  const result=await insertKcadCatalogModel(session,catalog,model,entry,{evaluate:doc=>kernel.evaluate(doc),values:{holeCount:'five'}});
  expect(result.parts).toBe(11);expect(session.state.document.roots).toHaveLength(11);
  checkModelProvenance(session.state.document);
  const plate=Object.values(session.state.document.nodes).find(n=>n.name.endsWith('· plate'))!;
  expect(plate.kind==='code'&&plate.program.source).toContain('subtract(');
  session.dispose();
 },120000);
});
