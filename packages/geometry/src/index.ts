export * from './kernel.js';
export * from './files.js';
export {checkModelLibrarySTL, MODEL_LIBRARY_MESH_CHECK_VERSION, MODEL_LIBRARY_MESH_MAX_BYTES, MODEL_LIBRARY_MESH_MAX_TRIANGLES} from './model-library-quality.js';
export type {ModelLibraryMeshCheck, ModelLibraryMeshQualityOptions, ModelLibraryMeshQualityResult} from './model-library-quality.js';
export * from './model-library-insert.js';
export * from './kcad-catalog-insert.js';

export {getBundledFontData,sketchLetters,textProfileOutlines} from './font-profile.js';
export type {TextOutline,TextOutlinePiece} from './font-profile.js';

export {GeometryResourceLimitError} from './limits.js';

export {assemblyCutJogs} from './assembly-section.js';
export type {AssemblyCut, AssemblySection} from './assembly-section.js';
export {checkMeshTopology} from './analysis/mesh-topology.js';
export type {MeshTopologyCheck} from './analysis/mesh-topology.js';
export {checkPrintability,DEFAULT_PRINTABILITY_SETTINGS,PRINTABILITY_CHECK_VERSION} from './analysis/printability.js';
export type {PrintabilityReport,PrintabilitySettings,BodyPrintability,PrintOrientationSummary} from './analysis/printability.js';
export {TriangleBvh} from './analysis/meshBvh.js';
export {checkMinWall} from './analysis/minWall.js';
export {measureMeshDeviation} from './analysis/mesh-deviation.js';
export {repairMesh} from './analysis/mesh-repair.js';
export type {ShellUnion} from './analysis/mesh-repair.js';
export {inspectBodies,massProperties,symmetricEigen,exportMeshIssues,formatExportMeshIssues} from './analysis/inspect.js';
export type {ExportMeshIssue} from './analysis/inspect.js';
export type {MassProperties} from './analysis/inspect.js';
export type {BodyInspection} from './analysis/inspect.js';
export {bambuPackage} from './slicer/bambu-package.js';
export {renderBodies,encodePNG,RENDER_VIEWS} from './analysis/render.js';
export type {RenderView} from './analysis/render.js';
export {compareModelChange,describeLoss,describePieces,meshPieces,scriptParts,LOST_VOLUME_SHARE} from './analysis/model-change.js';
export type {ModelChange,BodyLoss,PieceWarning,ModelSide} from './analysis/model-change.js';
export {checkManufacturing,MAX_MANUFACTURING_FINDINGS} from './analysis/manufacturing.js';
export type {ManufacturingInput} from './analysis/manufacturing.js';
export {inspectSurfaceBlends} from './analysis/blends.js';
export type {SurfaceBlendInput} from './analysis/blends.js';
export {materialMeasures,MAX_OVERLAP_BODIES} from './analysis/materials.js';
export {checkMechanism,overlapsInPose} from './analysis/mechanism.js';
export {withFaceColours} from './face-colours.js';
export {meshFileFragment,importMeshFile,importOBJ,importPLY,import3MF,exportOBJ,exportOBJArchive,parseMTL,MESH_IMPORT_FORMATS} from './mesh-formats.js';
export type {ImportedMeshBody,MeshImportFormat} from './mesh-formats.js';
export {exportURDF,exportURDFArchive} from './urdf.js';
export type {UrdfExportOptions,UrdfLinkSummary,UrdfJointSummary,UrdfExportReport,UrdfExportResult} from './urdf.js';
export {exportMJCF,exportMJCFArchive} from './mjcf.js';
export type {MjcfExportOptions,MjcfExportReport,MjcfExportResult} from './mjcf.js';
export {exportSDF,exportSDFArchive} from './sdf.js';
export type {SdfExportOptions,SdfExportReport,SdfExportResult} from './sdf.js';
export {probeSections,sectionFrame} from './analysis/section-probe.js';
export {measureDesign} from './analysis/design-measure.js';
export * from './lyl/index.js';
export * from './ldraw/index.js';
export {bookletPdf} from './instructions/booklet.js';
export type {BookletMesh,BookletOptions,BookletPaper,BookletResult} from './instructions/booklet.js';
export {
  sliceBodiesForFdm,
  EmptyModelSliceError,
  normalizeFdmSettings,
  DEFAULT_FDM_SLICE_SETTINGS,
  SLICER_ROLE_OUTER_WALL,
  SLICER_ROLE_INNER_WALL,
  SLICER_ROLE_SKIN,
  SLICER_ROLE_INFILL,
  SLICER_ROLE_SKIRT,
} from './slicer/fdm-slicer.js';
export type {
  FdmSlicerEngine,
  KiriPrinterProfileId,
  FdmInfillPattern,
  FdmGcodeFlavor,
  FdmSliceSettings,
  SlicerLayerPreview,
  FdmSliceStats,
  FdmSliceResult,
} from './slicer/fdm-slicer.js';
export {rasterize,DEFAULT_VIEW} from './instructions/raster.js';
export type {RasterMesh,RasterView,RasterOptions} from './instructions/raster.js';
export * from './freecad/index.js';
export * from './kicad/index.js';
