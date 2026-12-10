import {libraryPreviewAssets} from './scripts/library-preview-assets.js';
import {libraryCatalogueAssets} from './scripts/library-catalogue-assets.js';
import {kcadCatalogAssets} from './scripts/kcad-catalog-assets.js';
import { defineConfig } from 'vitest/config';
export default defineConfig({ plugins: [libraryPreviewAssets(), libraryCatalogueAssets(), kcadCatalogAssets()], test: { include: ['tests/**/*.test.ts'], environment: 'node', maxWorkers: 2 } });
