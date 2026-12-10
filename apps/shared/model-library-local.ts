// SPDX-License-Identifier: BSD-3-Clause
/// <reference path="../../packages/editor/src/library-preview-assets.d.ts" />
/// <reference path="./library-catalogue-assets.d.ts" />
/// <reference path="./kcad-catalog-assets.d.ts" />
import {bundledLibraryFiles,bundledAssetLicenceTexts} from './model-library-files.js';
import {t, createLocalModelLibraryCatalogue, parseModelLibraryCatalogue, validateModelLibraryCatalogue} from '@brickwright/cad-core';
import readManifests from 'brickwright:cad-catalogue-manifests';
import seedText from '../../library/seed-catalogue.json?raw';
import previewData from 'brickwright:cad-model-previews';
import kcadFiles from 'brickwright:kcad-catalog';
import bsdNotice from '../../library/evidence/brickwright-examples-LICENSE.txt?raw';
import cc0Notice from '../../library/evidence/slicer-test-models-LICENSE.md?raw';
import mitNotice from '../../library/evidence/jscad-LICENSE.txt?raw';

// Only exact files bundled at build time are exposed; no path is read from a host filesystem.
const sources = import.meta.glob(['../../library/sources/**/*.cad','../../library/sources/**/*.scad','../../library/sources/**/*.js','../../library/sources/**/*.dat'], {query:'?raw',import:'default',eager:true}) as Record<string,string>;
const licenceDocuments = import.meta.glob(['../../library/evidence/*.txt','../../library/evidence/*.md'], {query:'?raw',import:'default',eager:true}) as Record<string,string>;
const meshData = import.meta.glob('../../library/meshes/ldraw/*.stl', {query: '?url&inline', import: 'default', eager: true}) as Record<string, string>;
// The kernel lab catalog (docs/MODEL-LIBRARY.md): file URLs only; the panel fetches the catalog when the
// library opens and each kit's bundle and sprite when that kit is shown.
async function fetchCatalogFile(url: string|undefined) {
  if (!url) throw new Error(t('Model catalog file is not bundled.'));
  const response = await fetch(url);
  if (!response.ok) throw new Error(t`Model catalog file unavailable (${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
}
const kcadCatalog = kcadFiles['catalog.json.gz'] ? {catalog: () => fetchCatalogFile(kcadFiles['catalog.json.gz']), file: (name: string) => fetchCatalogFile(Object.hasOwn(kcadFiles, name) ? kcadFiles[name] : undefined)} : undefined;
export function createBundledModelLibraryOptions() {
  const bundledFiles = bundledLibraryFiles(sources,meshData);
  // Attribution needs the original manifest records as well as the normalized catalogue.
  const manifests = readManifests();
  const [examples,fixtures,supported, ...remaining] = manifests.map(createLocalModelLibraryCatalogue);
  const seeds = parseModelLibraryCatalogue(seedText);
  if (!seeds.valid) throw new Error(seeds.errors.join(' '));
  // Explicit admission: only this pinned seed has a qualified supported conversion.
  // Keep the immutable original URL alongside the local copy's exact byte identity.
  const gear = seeds.catalogue.assets.find(asset => asset.id === 'jscad-involute-gear');
  if (!gear) throw new Error('Missing reviewed gear seed.');
  gear.modificationNotes = 'Unmodified upstream JavaScript retained. Insertion translates default parameters with Brickwright’s bounded interpreter into an editable CAD Script evaluated snapshot; original JavaScript parameters are not project parameters. No mesh or physics qualification.';
  gear.editableSource = {path: 'sources/jscad/gear.js', format: gear.original.format, bytes: gear.original.bytes, sha256: gear.original.sha256};
  gear.licence.attribution += ` Applicable original JSCAD MIT notice (retained for source and converted geometry; line breaks normalized to spaces): ${mitNotice.replace(/\r?\n/g, ' ')}`;
  const checked = validateModelLibraryCatalogue({...examples, assets: [...examples.assets, ...fixtures.assets, ...supported.assets, gear,
    ...remaining.flatMap(catalogue=>catalogue.assets)]});
  if (!checked.valid) throw new Error(checked.errors.join(' '));
  const previews=new Map<string,string>(Object.entries(previewData.previews));
  for(const asset of checked.catalogue.assets)if(!previews.has(asset.original.sha256))throw new Error('Missing bundled model preview: '+asset.id);
  const notices = bundledAssetLicenceTexts([...manifests.flatMap(manifest=>manifest.assets), ...seeds.catalogue.assets],licenceDocuments);
  return {catalogue:checked.catalogue,bundledFiles,previews,kcadCatalog,licenceTexts:new Map([['BSD-3-Clause',bsdNotice],['CC0-1.0',cc0Notice],['MIT',mitNotice],...notices])};
}

export function createBundledModelLibrary() {
  const {bundledFiles,...options}=createBundledModelLibraryOptions();
  return {...options,localFiles:bundledFiles.materialize()};
}
