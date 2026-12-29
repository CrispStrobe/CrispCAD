import {describeSelection,formatEdgeReference,drawingBendTables,drawingHoleTables,frameOfJoint,parseJointCommand,runLayFlatCommand,physicsMaterials,documentGeometryKey,deletionImpact,unknownDeletionImpact,isSurfaceOperation} from '@brickwright/cad-core';
import {Box3,Vector3} from 'three';
import {canAddRobotElectronics,addRobotElectronics} from './robot-electronics.js';
import {mountSimulationPanel} from './simulation-panel.js';
import {mountScrewRedesign} from './screw-redesign.js';
// SPDX-License-Identifier: BSD-3-Clause
import {prepareMeshExport} from './export-policy.js';
import {mountPrintabilityPanel} from './printability-panel.js';
import {mountManufacturingPanel} from './manufacturing-panel.js';
import {splitTool} from './split-tool.js';
import {mountInterferencePanel,mountMaterialsPanel,mountMeshMeasurePanel,mountSectionProbePanel,mountStepEvidencePanel,mountSurfaceBlendPanel} from './inspection-panels.js';
import {mountParameterSweepPanel,mountRevisionDiffPanel} from './sweep-diff-panels.js';
import {mountAssemblyPanel} from './assembly-panel.js';
import {mountInstructionsPanel} from './instructions-panel.js';
import type {mountModelLibraryPanel, ModelLibraryOptions, ModelLibraryProject} from './model-library-panel.js';
export type {ModelLibraryOptions} from './model-library-panel.js';
import {fineNumberKeys} from './precision.js';
import { layCurveWithKernel,changeStepWithKernel,runStepFeatureImport,EXACT_FEATURE_SETTING_KEYS,describeFaceName,editExactFeatureWithKernel,faceSketchBody,runParameterSweep,sweepVariantAsync,applySweepValuesAsync,diffRevisions,isKernelCADFileName,importKernelCADFile,t,formatExactResult,validateDocument as validateExportDocument,FeatureEvaluationError,STALE_EXACT_CODE,staleExactFeatures,isEdgeReferences,isOldEdgeReference,recomputeExactFeatures,undoBrokenMove,runEdgeGroupCommand,describeEdgeGroup,EDGE_GROUP_CHANGED_CODE,runStepImport,runIgesImport,runFreecadImport,MAX_STEP_IMPORT_BYTES,MAX_FREECAD_IMPORT_BYTES } from '@brickwright/cad-core';
import { pruneDocument, nodeSketchIds, sketchCrossings, bodySteps, documentAtStep, isSingleInputWrapper, rootOfStep, describeHole,drawingAssemblyAvailable,isAssemblyDrawingSource,bodyAlone, constructionInputs, modelInputs, createCadSession, createDocument, identityTransform, newId, parseDocument, defaultPartPhysics,defaultGenerator,generatorFields,validateDocument,serializeDocument,designGraph,evaluateParameters,compileCode,attributedExport,exportPolicy,isCube,screwTipStyles,screwTipParameters,redesignScrew } from '@brickwright/cad-core';
import type { BodyStep } from '@brickwright/cad-core';
import type { CollisionProxyMode, MeshRepairHost, PrintHost, CadDocument, CadSession, DrawingInputs, PartMassOverride, Primitive, SolidNode, Transform, Vec3, GeneratorRecipe, ExactDrawingData , ExactSectionData, ManufacturingHost, MaterialsHost, SurfaceBlendHost, SectionProbeHost, StepEvidence, AssemblyHost, DesignMeasureHost } from '@brickwright/cad-core';
import {configuredDocument,createPlanetaryDocument,explodeOffsets,explodedExactDrawing} from '@brickwright/cad-core';
import { assemblyCutJogs,meshFileFragment,lylImport,formatLylReport,kicadImport,formatKicadReport,LYL_LIMITS_DESKTOP,LYL_LIMITS_TABLET,formatExportMeshIssues,inspectBodies,massProperties } from '@brickwright/cad-geometry';
import {behindPlaneSketches,bodiesToFollow,bodyFollowKey,edgeCurves,edgesForSketch,edgesOfOther,faceSketchBehind,followBody,isDatumPlane,isFacePlane,isOpenProfile,localFaceFrame,localToWorldPoint,onFrame,resolveFaceSketchFrame,sketchHome,sketchPlaneFrame,worldToLocalPoint} from '@brickwright/cad-core';
import type {ExactKernelReport,PlanarSketch,SketchFaceFrame} from '@brickwright/cad-core';
import {inspectMaterials,printableBodies} from '@brickwright/cad-core';
import {insertLdraw,LDRAW_MODEL_LABEL,LDRAW_PART_LABEL} from '@brickwright/cad-core';
import type {LdrawHost} from '@brickwright/cad-core';
import {ldrawImport,formatLdrawReport,exportDocumentLdraw,formatLdrawExport,LdrawMissingError,LDRAW_LIMITS_DESKTOP,LDRAW_LIMITS_TABLET} from '@brickwright/cad-geometry';
import type {LdrawImportOptions,LdrawInput} from '@brickwright/cad-geometry';
import {mountLdrawPanel} from './ldraw-panel.js';
import {importStep} from './step-import.js';
import type { AssemblyCut,AssemblySection,GeometryResult } from '@brickwright/cad-geometry';
import { createGeometryClient } from './geometry-client.js';
// Identity only: no WebAssembly is loaded until an exact command runs in the exact worker.
import {trackTextEdits,undoesText} from './text-edits.js';
import {createEditorSession,exactEditHost,exactKernelIdentity,providesKernel} from './kernels.js';
import {artworkSketchTargets,prepareArtworkSketchRefresh} from './costume-refresh.js';
import type {ExactCommandHost,ExactEdgeReference,SketchProfile} from '@brickwright/cad-core';
import {mountTransformReadout} from './transform-readout.js';
import type {GridDisplay} from './workplane-grid.js';
export type {GridDisplay} from './workplane-grid.js';
import type {CameraGestures,NavigationPreset} from './camera-input.js';
export type {CameraGestures,NavigationPreset} from './camera-input.js';
import { mountViewport } from './viewport.js';
import { tryRigidTransformResult } from './rigid-transform-fastpath.js';
import { createSmartDuplicate } from './smart-duplicate.js';
import { editorStyle } from './style.js';
import {themedEditorStyle} from './color-mode.js';
import type {CadColorMode} from './color-mode.js';
export type {CadColorMode} from './color-mode.js';
import { toolIcon, iconButton } from './icons.js';
import {placeFragment} from './surface-placement.js';
import type {PlacementPointer} from './surface-placement.js';
import type {ShapeBrowserLayout} from './shape-picker.js';
import type {ShapePreset} from './shapes.js';
import { mountShapePicker } from './shape-picker.js';
import { createPresetDocument, evaluatedPreview, presetPreview, shapeCatalog } from './shapes.js';
import {isTestPiece,testPieceCentre} from './test-pieces.js';
import {mountRibPanel} from './rib-panel.js';
import {mountFasteningPanel} from './fastening-panel.js';
import {mountModelSourcePanel} from './model-source-panel.js';
import {mountCodePanel} from './code-panel.js';
import {mountKcadPanel} from './kcad-panel.js';
import {mountLicencePanel} from './licence-panel.js';
import {mountDeleteQuestion} from './delete-question.js';
import {mountRequirementsPanel} from './requirements-panel.js';
import {mountPrinterPanel} from './printer-panel.js';
import {mountLivePanel} from './live-panel.js';
import {mountAgentReviewPanel} from './agent-review-panel.js';
import {mountFirstStepsPanel} from './first-steps-panel.js';
import {mountAgentAskPanel} from './agent-ask-panel.js';
import type {CodeWorkspaceStorage} from './code-workspace-state.js';
import type {CodeLanguage} from './code-languages.js';
import {mountTerminalPanel,terminalStyle} from './terminal-panel.js';
import {exportSketchDxf} from './sketch-dxf.js';
import {exportSketchDwg} from './sketch-dwg-client.js';
import {exportDrawingSetPdf} from './drawing-pdf.js';
import {assemblyCutKey,resolveAssemblyCut} from './assembly-drawing.js';
import type {DrawnAssemblySection} from './assembly-section-view.js';
import {createAssemblyProjectionClient} from './assembly-projection-client.js';
import {mountDrawingPanel} from './drawing-panel.js';
import {createDrawingGdtHost} from './drawing-gdt-place.js';
import {layoutDrawingPages} from './drawing-layout.js';
import {exportSketchPdf} from './sketch-pdf.js';
import {mountSketchPanel} from './sketch-panel.js';
import {mountPathPanel} from './path-panel.js';
import {mirrorTool} from './mirror-tool.js';
import {patternTool} from './pattern-tool.js';
import {createPartsCache,edgesOfFace,enclosingNodes,fromWorld,exactFeatureAt,outermostFace,tiltedBy} from './body-parts.js';
import {anySketchFace,curvedFace,faceSketchFeatureOf,faceSketchTool,sketchFrame,sketchPlaneOn,sketchableFace,storedSpot as storedSpotOf,worldFrame} from './face-sketch-tool.js';
import {mountSketcher} from './sketcher.js';
import {planeSketchTool} from './plane-sketch-tool.js';
import {readDrawnDxf} from './import-sketch-dxf.js';
import {readSketchSvg} from './import-sketch-svg.js';
import {faceLabel} from './part-labels.js';
import {mountPartSelection} from './part-selection.js';
import {faceNumbers,scriptNumberEntries,scriptNumberTool,scriptOfFace} from './script-number-tool.js';
import {jointFace,jointOfFace,jointTool} from './joint-tool.js';
import {holeFace,holeTool} from './hole-tool.js';
import {mountToolSession} from './tool-session.js';
import {exactFeatureTool} from './exact-feature-tools.js';
import type {ToolModel} from './tool-session.js';
import {bendTool,cutoutTool,flangeEdges,flangeTool,hemTool,isSheetBody,readSheet,sheetFeatureOf} from './sheet-metal-tools.js';
import {mountSheetPlatePanel} from './sheet-plate-panel.js';
import {combineBodyParts,editSurfaceTool,sheetChoice,sheetTool,surfacePointsTool,surfaceTool} from './surface-tools.js';
import {mountSheetBar} from './sheet-bar.js';
import {mountBodyBar} from './body-bar.js';
import {mountBarDock} from './bar-dock.js';
import {dragNumber} from './number-drag.js';
import {designInputs} from './design-inputs.js';
import {mountAlignPanel} from './align-panel.js';
import {mountRulerPanel} from './ruler-panel.js';
import {guidesForSketchFrame} from './construction-guides.js';
import {mountLoftSweepPanel} from './loft-panel.js';
import {mountLayPanel} from './lay-panel.js';
import {bodyHidden,hiddenBodies,hideBodies,isolateBodies,showAllBodies,viewState} from './view-state.js';
import {mountViewsPanel} from './views-panel.js';
import {curveShown,showCurve,shownLines,showsAsLine} from './saved-curves.js';
import {mountCurveTool} from './curve-tool.js';
import {mountLoftThroughPanel} from './loft-through-panel.js';
import {lookPanelStyle,mountLookPanel} from './look-panel.js';
import {mountStepBar,stepBarStyle} from './step-bar.js';
import {mountDatumPanel} from './datum-panel.js';
import {mountProjectSketchPanel} from './project-panel.js';
import {mountReviewPanel} from './review-panel.js';
import {mountSectionAnalysisPanel} from './section-analysis-panel.js';
import {mountMeshBar,mountRepairPanel,selectedMesh} from './mesh-tools.js';
import {mountFreeformPrototype} from './freeform-prototype.js';
import {mountArrangeBedPanel,mountEstimatePanel,mountFitBedPanel,startLayFlat} from './print-tools.js';
import {mountSlicerPanel} from './slicer-panel.js';
import type {BambuLanPrintRequest} from './slicer-panel.js';
export type {BambuLanPrintRequest};
import {mountFlatPatternPanel} from './flat-pattern-panel.js';
import {PROBLEM_COLOUR,overlapMark} from './viewport-findings.js';
import {isToolOperation,toolTitle} from './exact-feature-tools.js';
import type {ToolOperation} from './exact-feature-tools.js';
import type {PartChoice} from './part-selection.js';
import {mountExactMeasurePanel} from './exact-measure-panel.js';
import {editorToolbarMenu,resolveEditorMenu} from './editor-menu.js';
import type {EditorMenuItem,EditorToolbarMenu} from './editor-menu.js';
import {mountExactActivity} from './exact-activity.js';
import type {ExactLimits} from '@brickwright/cad-exact/limits';
import {resolveExactLimits} from '@brickwright/cad-exact/limits';
import {mountCommandPalette} from './command-palette.js';
import { mountParametersPanel, propertyLabels } from './parameters-panel.js';
import {solveOutlinePoints} from './outline-constraint-solve.js';
export interface CadFile { name: string; bytes: Uint8Array; mime: string }
export interface CadEditorOptions {
  headerContent?: HTMLElement;
  /** Host-owned controls stay in light DOM, slotted into the single tool row. */
  toolbarContent?:HTMLElement;
  /** Embedded hosts already own project files; avoid a second File menu. */
  embedded?:boolean;
  /** A host may own the sole project title. */
  showDocumentTitle?:boolean;
  /** Optional whole-project choices supplied by an embedding application. */
  presetProjects?:{items:readonly ModelLibraryProject[];open:(presetId:string)=>Promise<boolean|void>};
  /** Desktop hosts provide the sole File menu through their native menu bar. */
  nativeMenus?:boolean;
  modelLibrary?: ModelLibraryOptions;
  colorMode?:CadColorMode;
  navigationPreset?:NavigationPreset;
  cameraGestures?:CameraGestures;
  /** Two-finger scrolling moves the model against the fingers instead of with them. */
  reverseScroll?:boolean;
  /** Soft shadows where bodies meet, once the view stands still (default: on, but off without a graphics chip, where they take seconds). */
  softShadows?:boolean;
  resizeControls?:'dimensions'|'gizmo';
  gridDisplay?:GridDisplay;
  surfaceSnap?:boolean;
  onSurfaceSnapChange?:(enabled:boolean)=>void;
  rightPane?:{shapesFirst:boolean;split:number};
  shapeBrowserLayout?:ShapeBrowserLayout;
  onShapeBrowserLayoutChange?:(layout:ShapeBrowserLayout)=>void;
  showTransformReadout?:boolean;
  /** Host-owned local draft/history storage. Omit for an in-memory workspace. */
  workspaceStorage?:CodeWorkspaceStorage;
  appearance?:{background:string;baseplate:string};
  onTransformReadoutChange?:(visible:boolean)=>void;
  saveProject?: () => Promise<void>;
  decodeProject?: (bytes:Uint8Array) => Promise<CadDocument>;
  /** Reads a .bcad history file's head revision without importing it anywhere (Compare revisions). */
  readHistoryFile?: (bytes:Uint8Array) => Promise<CadDocument>;
  /** Saved project iterations from the host (standalone history store), listed in Compare revisions. */
  savedRevisions?: {list():Promise<readonly {id:string;serial:number;label:string}[]>;read(id:string):Promise<CadDocument>};
  readClipboard?:()=>Promise<string|null>;
  writeClipboard?:(text:string)=>Promise<void>;
  /**
   * The host's file chooser for imports. `request` is given for STEP import as exact bodies
   * (`accept` '.step,.stp'), or purpose 'kcad-script' for Import kernelCAD script (`accept` '.ts,.js': a
   * .kcad.ts or .kcad.js file); without it the chooser offers STL and STEP.
   */
  requestImport?:(request?:{accept:string;purpose:'exact-step'|'exact-iges'|'freecad'|'kcad-script'|'lyl-project'|'kicad-pcb'|'ldraw-model'})=>Promise<{name:string;bytes:Uint8Array}|null>;
  onCommandStateChange?:(state:CadCommandState)=>void;
  wasmURL: string;
  session?: CadSession;
  document?: CadDocument;
  createWorker?: () => Worker;
  /** Exact requests when the exact worker cannot start; see GeometryClientOptions.exactFallback. */
  exactFallback?: ExactCommandHost;
  /**
   * How much one exact job may take (see GeometryClientOptions.exactLimits). Defaults to
   * EXACT_LIMITS_TABLET from `@brickwright/cad-exact/limits`, which is safe on an iPad; desktop
   * hosts may pass EXACT_LIMITS_DESKTOP or their own values.
   */
  exactLimits?: Partial<ExactLimits>;
  onDocumentChange?: (document: CadDocument, revision: number) => void;
  onSimulationInterrupt?:()=>void;
  onSelectionChange?: (selection: readonly string[]) => void;
  onExport?: (file: CadFile) => void | Promise<void>;
  /** Opens an exported 3MF file directly in a desktop slicer app (e.g. Bambu Studio, OrcaSlicer, PrusaSlicer, Cura). */
  onOpenInSlicer?: (file: CadFile) => Promise<{app?:string}|void>;
  /** Uploads G-code directly to a Bambu Lab printer in LAN-only mode via FTPS + optional local MQTT start. */
  /** The serial number a Bambu Lab printer names itself, so that nobody has to type it. */
  onBambuSerial?: (host: string) => Promise<string>;
  onSendBambuLan?: (request: BambuLanPrintRequest) => Promise<{ filename: string; started: boolean }>;
  requestOpen?: () => Promise<{ name: string; bytes: Uint8Array } | null>;
  requestNew?: () => boolean | Promise<boolean>;
  onError?: (error: Error) => void;
}
export interface CadCommandState {canUndo:boolean;canRedo:boolean;hasSelection:boolean;canDelete:boolean;canCombine:boolean;canExport:boolean;hasBodies:boolean;ready:boolean}
/** The sheet that datums and tolerance frames go on from the menu: the first exact assembly sheet. */
function exactDrawingSheet(doc:CadDocument){return doc.drawings?.find(sheet=>sheet.exactEdges===true&&isAssemblyDrawingSource(sheet.source));}
export type CadCommand='views'|'hide-body'|'isolate-body'|'show-all'|'look'|'parts-list'|'subtract-keep'|'split-by-body'|'freeform-prototype'|'sketch-form'|'rib'|'edit-rib'|'new'|'open'|'save'|'import'|'import-step'|'import-iges'|'import-freecad'|'import-lyl'|'import-kicad'|'import-ldraw'|'ldraw-part'|'import-kcad'|'kcad-workspace'|'licences'|'connect-agent'|'first-steps'|'export'|'slice-print'|'open-in-slicer'|'printability'|'manufacturing'|'undo'|'redo'|'cut'|'copy'|'paste'|'duplicate'|'delete'|'select-all'|'deselect'|'select'|'move'|'rotate'|'scale'|'home'|'fit'|'top'|'front'|'right'|'back'|'left'|'bottom'|'projection'|'workplane'|'workplane-face'|'section-analysis'|'objects'|'properties'|'drop'|'align-bodies'|'measure-ruler'|'toggle-guides'|'clear-guides'|'add-text'|'parameters'|'printer'|'shapes'|'sketch'|'sketch-path'|'space-curve'|'lay-curve'|'meet-curve'|'revolve'|'loft-sketches'|'sweep-sketch'|'datum-planes'|'project-sketch'|'model-review'|'mirror'|'pattern'|'edit-mirror'|'edit-pattern'|'exact-feature'|'round-edges'|'bevel-edges'|'tilt-faces'|'hollow-body'|'defeature-faces'|'offset-faces'|'offset-pull'|'move-faces'|'dome-faces'|'split-face'|'replace-face'|'sheet-plate'|'flange'|'hem-sheet'|'bend-sheet'|'cut-out-sheet'|'sketch-on-face'|'script-number'|'flat-pattern'|'surface-edges'|'surface-points'|'thicken-sheet'|'join-sheets'|'fillet-sheets'|'cut-with-sheet'|'trim-sheet'|'extend-sheet'|'command-palette'|'readout'|'code'|'code-workspace'|'terminal'|'model-source'|'model-library'|'robot-projects'|'union'|'subtract'|'intersect'|'upgrade-lofts'|'hole'|'standard-part'|'fasten'|'thread'|'coil'|'export-step'|'exact-edges'|'measure-exact'|'recompute-exact'|'drawing'|'drawing-exact'|'drawing-export'|'split-body'|'convert-solid'|'repair-mesh'|'lay-flat'|'fit-bed'|'arrange-bed'|'print-estimate'|'edit-split'|'materials'|'surface-blends'|'step-evidence'|'assembly'|'explode-view'|'configurations'|'mechanism-check'|'interference'|'measure-mesh'|'section-probe'|'parameter-sweep'|'revision-diff'|'planetary-gear'|'mates'|'linked-copy'|'add-datum'|'add-tolerance'|'building-instructions'|'joint';
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element;
}
/** Mounts one isolated editor. No storage, window keyboard handlers, React or Scratch globals. */
export function mountCadEditor(host: HTMLElement, options: CadEditorOptions) {
  const session = options.session ?? createEditorSession(options.document); const ownsSession = !options.session;
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  if (shadow.childElementCount) throw new Error(t('Mount target is already in use'));
  const style = el('style'); style.textContent = themedEditorStyle(editorStyle+terminalStyle+lookPanelStyle+stepBarStyle);host.dataset.cadColorMode=options.colorMode??'dark'; const shell = el('section', 'editor'); shell.setAttribute('aria-label', 'CAD editor');
  const toolbar = el('div', 'toolbar'); toolbar.setAttribute('role', 'toolbar'); toolbar.setAttribute('aria-label', 'Model tools');
  if(options.embedded){shell.classList.add('embedded');style.textContent+='\n.editor.embedded .design-bar{grid-template-columns:minmax(76px,130px) minmax(0,1fr) auto}.editor.embedded .project-actions,.editor.embedded .units-label{display:none}.editor.embedded .toolbar{max-width:calc(100vw - 24px);overflow-x:auto;scrollbar-width:none;flex-wrap:nowrap}.editor.embedded .toolbar>slot{order:-2}';}
  if(options.toolbarContent){const slot=document.createElement('slot');slot.name='host-toolbar-controls';slot.style.display='inline-flex';slot.style.flexShrink='0';options.toolbarContent.slot=slot.name;host.append(options.toolbarContent);toolbar.append(slot);}
  const iterationControl=options.headerContent?.querySelector<HTMLSelectElement>('#iterations');const projectsControl=options.headerContent?.querySelector<HTMLButtonElement>('#library');
  const main = el('div', 'main'); const tree = el('aside', 'panel tree'); const viewWorkspace = el('div', 'view-workspace'); const viewHost = el('div', 'viewport'); const inspector = el('aside', 'panel inspector');
  let rightPane={shapesFirst:true,split:50};const setRightPane=(value:typeof rightPane)=>{if(typeof value.shapesFirst!=='boolean'||!Number.isFinite(value.split)||value.split<20||value.split>80)throw new Error(t('Choose a pane split between 20 and 80 percent'));rightPane={...value};main.dataset.shapesFirst=String(value.shapesFirst);main.style.setProperty('--right-pane-split',`${value.split}%`);};setRightPane(options.rightPane??rightPane);
  const status = el('div', 'status'); const message = el('span'); message.setAttribute('role', 'status');message.setAttribute('aria-label',t('Editor status')); message.setAttribute('aria-live', 'polite'); const nextStepButton = el('button', 'status-next-step'); nextStepButton.type = 'button'; nextStepButton.hidden = true; let nextStepAction: (() => void) | undefined; nextStepButton.addEventListener('click', () => run(() => nextStepAction?.())); const stats = el('span', 'stats'); status.append(message, nextStepButton, stats);
  const designBar = el('div', 'design-bar');
  const titleInput = el('input'); titleInput.setAttribute('aria-label', 'Design title'); titleInput.addEventListener('keydown',event=>{if(event.key==='Enter')titleInput.blur();else if(event.key==='Escape'){titleInput.value=session.state.document.title;titleInput.blur();}}); titleInput.addEventListener('change', () => run(() => session.rename(titleInput.value))); designBar.append(titleInput, el('span', 'units-label', t('mm · Z up')));
  if(options.showDocumentTitle===false){titleInput.hidden=true;designBar.style.gridTemplateColumns='minmax(0,1fr) auto';}
  viewWorkspace.append(viewHost); main.append(tree, viewWorkspace, inspector); designBar.append(toolbar);shell.append(designBar, main, status); shadow.append(style, shell);
  const fileLifetime=new AbortController();
  let disposed = false; let builtRevision = -1; let built: GeometryResult | null = null; let builtDoc: CadDocument | null = null; let running = false; let busyTimer: ReturnType<typeof setTimeout> | undefined; let lastRevision = -1; let lastSelection = ''; let geometryError = ''; let mode: 'select' | 'translate' | 'rotate' | 'scale' = 'select'; let grid = 1;
  const inspectorSizeInputs: Partial<Record<'X' | 'Y' | 'Z', HTMLInputElement>> = {};
  const inspectorTransformInputs: Record<'position' | 'rotation' | 'scale', (HTMLInputElement | undefined)[]> = { position: [], rotation: [], scale: [] };
  const waiters = new Set<{ resolve: (r: GeometryResult) => void; reject: (e: Error) => void }>();
  let operationError = '';
  function report(e: unknown) { const given = e instanceof Error ? e : new Error(String(e)), error = /dynamically imported module|importing a module script failed/i.test(given.message) ? new Error(t('Part of the app could not be loaded. It may have been updated while it was open: save the project and restart.'),{cause:given}) : given; operationError = error.message; message.textContent = error.message; if (!disposed) options.onError?.(error); }
  const run = (fn: () => unknown) => { try { const result = fn(); if (result instanceof Promise) result.catch(report); } catch (e) { report(e); } };
  const client = createGeometryClient(new URL(options.wasmURL, document.baseURI).href, options.createWorker, {exactFallback:options.exactFallback,exactLimits:options.exactLimits});
  const printHost:PrintHost={evaluate:doc=>client.evaluate(doc)};
  const exactActivity=mountExactActivity(status,client);
  let viewport: ReturnType<typeof mountViewport>;let customAppearance=!!options.appearance;
  try { viewport = mountViewport(viewHost, session, report,options.appearance);if(!options.appearance&&options.colorMode==='light')viewport.setAppearance({background:'#e7eef7',baseplate:'#cdd9e8'});viewport.setNavigation(options.navigationPreset??'tinkercad');if(options.cameraGestures)viewport.setCameraGestures(options.cameraGestures);viewport.setReverseScroll(!!options.reverseScroll);viewport.setSoftShadows(options.softShadows);viewport.setResizeControls(options.resizeControls??'dimensions');viewport.setGridDisplay(options.gridDisplay??'snap');viewport.setSurfaceSnap(options.surfaceSnap??true); } catch (e) { client.dispose(); shadow.replaceChildren(); if (ownsSession) session.dispose(); throw e; }
  const empty = el('div', 'empty'); empty.append(el('strong', '', t('Your next idea starts here.')), document.createTextNode(t('Pick a shape above.'))); empty.title = t('Pick a shape above. Set its dimensions in Properties. Drag to orbit; pinch to zoom.'); viewHost.append(empty);
  // New to CAD: three short guided builds (P20).
  const firstStepsButton=el('button','empty-first-steps',t('First steps: three short guided builds'));firstStepsButton.type='button';firstStepsButton.onclick=()=>void run(()=>executeCommand('first-steps'));empty.append(firstStepsButton);
  const busy = el('div', 'busy', t('Building solid…')); busy.hidden = true; viewHost.append(busy);
  const rollbackBar = el('div', 'rollback-bar'); rollbackBar.hidden = true; rollbackBar.setAttribute('role', 'status'); rollbackBar.setAttribute('aria-live', 'polite'); viewHost.append(rollbackBar);
  const errorPanel = el('div', 'error'); errorPanel.hidden = true; errorPanel.setAttribute('role', 'alert'); viewHost.append(errorPanel);
  let rollback:{rootId:string;stepId:string}|undefined,rollbackGen=0,builtKey='';
  function syncRollbackBar(){
    const doc=session.state.document;
    if(rollback&&(!doc.roots.includes(rollback.rootId)||!bodySteps(doc,rollback.rootId).some(s=>s.id===rollback!.stepId)))rollback=undefined;
    stepBar?.update();
    if(!rollback){rollbackBar.hidden=true;rollbackBar.replaceChildren();return;}
    const step=doc.nodes[rollback.stepId];
    const label=el('span','',t`Rolled back to ${step?.name??rollback.stepId}`);
    const end=button('Back to the end',()=>leaveRollback(),rollbackBar,'primary');
    rollbackBar.replaceChildren(label,end);
    rollbackBar.hidden=false;
  }
  function enterRollback(rootId:string,stepId:string){
    const doc=session.state.document;
    documentAtStep(doc,rootId,stepId); // validates rootId & stepId
    rollback={rootId,stepId};rollbackGen++;
    syncRollbackBar();
    session.select([stepId]);
    buildTree();
    void buildLatest();
  }
  function leaveRollback(){
    if(!rollback)return;
    const rootId=rollback.rootId;
    rollback=undefined;rollbackGen++;
    syncRollbackBar();
    if(session.state.document.roots.includes(rootId))session.select([rootId]);
    buildTree();
    void buildLatest();
  }
  let toolParent: HTMLElement = toolbar;
  const menus:HTMLDetailsElement[]=[];
  function toolGroup(label: string, className = '') {
    if(['File','Edit','Combine','More sketch tools','More'].includes(label)){
      const group=el('details',`command-menu ${className}`);const trigger=el('summary','',`${t(label)} ▾`);trigger.setAttribute('aria-label',label==='More sketch tools'?t(label):label==='More'?t('More tools'):t`${t(label)} menu`);if(label!=='File'){trigger.textContent='';if(label==='More sketch tools')trigger.append(el('span','','▾'));else{const icon=toolIcon(label==='Combine'?'Union':label==='More'?'More':'Edit');if(icon)trigger.append(icon);}trigger.title=label==='More'?t('More tools'):t(label);}
      const tools=el('div','command-popup');group.append(trigger,tools);toolbar.append(group);group.hidden=label==='File'&&(options.nativeMenus===true||options.embedded===true);toolParent=tools;menus.push(group);
      group.addEventListener('toggle',()=>{
        if(!group.open)return;
        menus.forEach(menu=>{if(menu!==group)menu.open=false;});
        positionMenu(group);
      });
      tools.addEventListener('click',event=>{if((event.target as Element).closest('button:not(:disabled)'))group.open=false;});return;
    }
    const group = el('div', `tool-group ${className}`); group.setAttribute('role', 'group'); group.setAttribute('aria-label', t(label)); const tools = el('div', 'group-tools'); group.append(tools); toolbar.append(group); toolParent = tools;
  }
  function positionMenu(menu:HTMLDetailsElement){
    const anchor=menu.querySelector('summary')!.getBoundingClientRect();
    const popup=menu.querySelector<HTMLElement>('.command-popup')!;
    // Measure the fixed containing block before positioning below the trigger.
    Object.assign(popup.style,{left:'0px',right:'auto',top:'0px'});
    const box=popup.getBoundingClientRect();
    const left=Math.max(8,Math.min(anchor.left,document.documentElement.clientWidth-box.width-8));
    const below=anchor.bottom+4;
    const available=document.documentElement.clientHeight;
    const top=below+box.height>available-8&&anchor.top-box.height-4>=8?anchor.top-box.height-4:below;
    popup.style.left=`${left-box.left}px`;
    popup.style.top=`${top-box.top}px`;
    popup.style.maxHeight=`${Math.max(40,available-top-8)}px`;
    popup.style.overflowY='auto';
  }
  toolbar.addEventListener('scroll',()=>menus.forEach(menu=>{if(menu.open)positionMenu(menu);}),{passive:true});
  function button(label: string, action: () => unknown, parent: HTMLElement = toolParent, className = '', translate = true) {
    const b = el('button', className); const icon = toolIcon(label); if (icon) b.append(icon); const display = translate ? t(label) : label; b.append(el('span', '', display)); b.type = 'button'; b.title = display; b.setAttribute('aria-label', display); b.addEventListener('click', () => run(action)); parent.append(b); return b;
  }
  /** An Edit action as a pencil icon; the words are its tooltip and accessible name. */
  function editButton(label: string, action: () => unknown, parent: HTMLElement) { const b = iconButton('Edit', t(label), () => run(action)); parent.append(b); return b; }
  function togglePanel(panel: HTMLElement, toggle: HTMLButtonElement) { const visible = getComputedStyle(panel).display !== 'none'; showPanel(panel, toggle, !visible); if (!visible && upright) { const other = panel === tree ? inspector : tree; showPanel(other, other === tree ? partsToggle : propertiesToggle, false); } }
  function showPanel(panel: HTMLElement, toggle: HTMLButtonElement, shown: boolean) { panel.classList.toggle('closed', !shown); panel.classList.toggle('open', shown); toggle.setAttribute('aria-pressed', String(shown)); }
  // On a tablet held upright the two panels would leave the model less than half the width: they start closed there and open one at
  // a time. Held the other way round again, they are as they were.
  let upright = false, panelsBefore: boolean[] = [];
  function fitPanels() {
    const width = shell.clientWidth, now = options.embedded !== true && width > 720 && width <= 900; if (!width || now === upright) return;
    const panels = [[tree, partsToggle], [inspector, propertiesToggle]] as const;
    if (now) panelsBefore = panels.map(([panel]) => !panel.classList.contains('closed'));
    upright = now;
    panels.forEach(([panel, toggle], i) => { if (now) showPanel(panel, toggle, false); else { panel.classList.toggle('closed', !panelsBefore[i]); panel.classList.remove('open'); toggle.setAttribute('aria-pressed', String(panelsBefore[i] && width > 900)); } });
  }
  const simulation=mountSimulationPanel(viewHost,session,options.wasmURL,whenIdle,value=>viewport.setSimulationPoses(value),{connectorHandles:visible=>viewport.setConnectorHandlesVisible(visible),dragEnabled:enabled=>viewport.setSimulationDragEnabled(enabled),pickPoint:done=>viewport.pickPoint(done),traces:paths=>viewport.setSimulationTraces(paths),canvas:viewport.canvas,onExport:options.onExport,onInterrupt:options.onSimulationInterrupt});
  viewport.setSimulationDrag(value=>{void(value?simulation.dragBody(value.bodyId,value.point,value.target):simulation.releaseDrag()).catch(error=>{viewport.cancelSimulationDrag();options.onError?.(error);});});
  const simulateButton=!options.embedded?button('Simulate',()=>simulation.open(),toolbar,'compact-icon'):undefined;
  const partsToggle = button('Objects', () => togglePanel(tree, partsToggle), status, 'panel-toggle objects-toggle');
  partsToggle.title = t('Show objects');
  const propertiesToggle = button('Properties', () => togglePanel(inspector, propertiesToggle), status, 'panel-toggle properties-toggle');
  const panelsResize = new ResizeObserver(fitPanels); panelsResize.observe(shell);
  let modelLibraryPanel:ReturnType<typeof mountModelLibraryPanel>|undefined;
  async function openModelLibrary(filter?:'projects'){
    if(disposed)return;
    if(!modelLibraryPanel){
      const {mountModelLibraryPanel}=await import('./model-library-panel.js');
      if(disposed)return;
      modelLibraryPanel??=mountModelLibraryPanel(shell,session,doc=>client.evaluate(doc),options.modelLibrary,async()=>{await whenIdle();viewport.frame();},options.onExport,options.presetProjects&&{
        open:options.presetProjects.open,
        items:options.presetProjects.items.map(item=>{
          const preset=shapeCatalog.find(shape=>shape.id===item.id);
          return {...item,preview:item.preview??(preset?()=>presetPreview(preset):undefined)};
        })
      });
    }
    modelLibraryPanel.open(filter);
  }
  const parametersPanel=mountParametersPanel(shell,session);
  const sketchPanel=mountSketchPanel(shell,session,doc=>client.evaluate(doc),client.offsetSketch,async()=>{await whenIdle();viewport.frame();},()=>grid);
  const sketchButton=button('Sketch',()=>openSketchTool(),toolbar,'compact-icon');sketchButton.title=t('Draw a sketch on the chosen face or on a plane');
  toolGroup('More sketch tools','sketch-tools');
  const pathPanel=mountPathPanel(shell,session,()=>{
    if(getComputedStyle(tree).display==='none')togglePanel(tree,partsToggle);
  },options.onExport);
  button('Sketch by numbers',()=>sketchPanel.open()).title=t('Create a dimensioned sketch and extrusion');
  button('Sketch path',()=>pathPanel.open()).title=t('Create an open line and arc path');
  button('Curve through space',()=>openCurve());
  button('Lay a line onto a body',()=>openLay());
  button('Curve where two bodies meet',()=>openMeet());
  button('Revolve',()=>openPlaneSketch(undefined,undefined,true)).title=t('Revolve a sketch around an axis');
  const openMirrorTool=(id?:string,edit=false)=>{
    const doc=session.state.document,targetId=id??(session.state.selection.length===1?session.state.selection[0]:undefined);
    if(!targetId)throw new Error(t('Select one top-level body to mirror'));
    partSelection.leave();
    const mesh=built?.bodies.find(b=>b.id===targetId);
    beginTool(mirrorTool({doc,parts:{body:targetId,faces:[],edges:[]},id:targetId,edit,mesh,restart:beginTool}));
  };
  const openMirror=()=>openMirrorTool();
  const openSplitTool=async(id?:string,edit=false)=>{
    const doc=session.state.document,roots=session.state.selection.filter(key=>doc.roots.includes(key));
    const targetId=id??(session.state.selection.length===1&&roots.length===1?roots[0]:undefined);
    if(!targetId)throw new Error(edit?t('Select a split body'):t('Select one top-level body to split'));
    const node=doc.nodes[targetId];
    if(!node||(edit?node.kind!=='split':node.reference||node.role==='hole'||!doc.roots.includes(targetId)))throw new Error(edit?t('Select a split body'):t('Select one top-level body to split'));
    partSelection.leave();
    let mesh=built?.bodies.find(b=>b.id===targetId);
    // An existing split: the plane is chosen on the body as it was before the cut.
    if(edit&&node.kind==='split'){
      const nodes:CadDocument['nodes']={},take=(key:string)=>{if(!nodes[key]){nodes[key]=doc.nodes[key];modelInputs(doc.nodes[key]).forEach(take);}};take(node.source);
      const {joints:_joints,tracers:_tracers,...rest}=doc;
      mesh=(await client.evaluate({...rest,nodes,roots:[node.source]} as CadDocument)).bodies[0];
      if(disposed||session.state.document!==doc||toolSession.active)return;
    }
    let parts:Awaited<ReturnType<typeof partsCache.read>>={body:targetId,faces:[],edges:[]};
    if(partSelection.enterable(targetId)){
      message.textContent=t('Reading edges and faces…');
      try{parts=await partsCache.read(doc,targetId);}catch{parts={body:targetId,faces:[],edges:[]};}
      if(disposed||session.state.document!==doc||toolSession.active)return;
      message.textContent=readyMessage();
    }
    beginTool(splitTool({doc,parts,id:targetId,edit,mesh,restart:beginTool}));
  };
  const openPatternTool=async(id?:string,edit=false)=>{
    const doc=session.state.document,targetId=id??(session.state.selection.length===1?session.state.selection[0]:undefined);
    if(!targetId)throw new Error(t('Select one top-level body to pattern'));
    partSelection.leave();
    let mesh=built?.bodies.find(b=>b.id===targetId),first=false;
    const node=doc.nodes[targetId];
    // A pattern that lies where it was made is edited with its first copy alone; the others are drawn from it.
    if(edit&&node?.kind==='pattern'&&!node.transform.position.some(v=>v)&&!node.transform.rotation.some(v=>v)&&node.transform.scale.every(v=>v===1)){
      mesh=(await client.evaluate(bodyAlone(doc,node.source))).bodies[0];first=true;
      if(disposed||session.state.document!==doc||toolSession.active)return;
    }
    const faceFrames=new Map<string,SketchFaceFrame>();let faceKernel:ExactKernelReport|undefined;
    const pendingFaceSketches=Object.values(doc.sketches??{}).filter(s=>isFacePlane(s.plane)&&!s.plane.at&&(!s.plane.frame||faceSketchBehind(doc,s.id)));
    if(pendingFaceSketches.length){
      message.textContent=t('Reading edges and faces…');
      for(const s of pendingFaceSketches){
        try{const r=await resolveFaceSketchFrame(doc,exactEdits,s.id);faceFrames.set(s.id,r.frame);faceKernel=r.kernel;}catch{/* Ignore faces that are gone or non-flat when listing lines. */}
      }
      if(disposed||session.state.document!==doc||toolSession.active)return;
      message.textContent=readyMessage();
    }
    const viewDoc:CadDocument=faceFrames.size?{...doc,sketches:Object.fromEntries(Object.entries(doc.sketches??{}).map(([k,s]):[string,PlanarSketch]=>faceFrames.has(k)&&isFacePlane(s.plane)?[k,{...s,plane:{face:s.plane.face,frame:faceFrames.get(k)!}}]:[k,s]))}:doc;
    beginTool(patternTool({doc:viewDoc,parts:{body:targetId,faces:[],edges:[]},id:targetId,edit,mesh,first,faceFrames,faceKernel,restart:beginTool}));
  };
  const openPattern=()=>openPatternTool();
  // Exact features commit kernel output, which only a session declaring the exact kernel accepts
  // (see createEditorSession). Refuse before loading and running the kernel, not after.
  const exactEdits=exactEditHost(session,client.exact);
  // A second tap on the selected body chooses its edges and faces; the bar offers what fits them.
  const partsCache=createPartsCache(()=>exactEdits);
  // The modelling tools on the tool session: arrow with number, side panel, preview, exact result.
  const toolSession=mountToolSession({session,view:viewport,main,viewHost,shell,exact:()=>exactEdits,evaluate:doc=>client.evaluate(doc),
    show:result=>{if(result??built)viewport.update((result??built)!);},ensureVisible:bounds=>viewport.ensureVisible(bounds),mark:mark=>viewport.showFinding(mark,false,PROBLEM_COLOUR),started:()=>{operationError='';viewport.showAxes(true);sheetBar?.update();bodyBar?.update();stepBar?.update();refreshNextStep();message.textContent=toolSession.status;},statusChanged:text=>{if(!operationError&&!running)message.textContent=text;},ended:()=>{viewport.showAxes(toolSession.active);sheetBar?.update();bodyBar?.update();stepBar?.update();refreshNextStep();if(!operationError&&!running&&built)message.textContent=readyMessage();}});
  let sheetBar:ReturnType<typeof mountSheetBar>|undefined;
  let bodyBar:ReturnType<typeof mountBodyBar>|undefined;let stepBar:ReturnType<typeof mountStepBar>|undefined;
  const beginTool=(model:ToolModel)=>{partSelection.leave();toolSession.start(model);};
  const roundable=({edges,faces}:PartChoice)=>edges.length>0||faces.length>0;
  const startTool=(operation:ToolOperation,{parts,edges,faces}:PartChoice)=>beginTool(exactFeatureTool({doc:session.state.document,parts,operation,choice:{edges,faces}}));
  /** Why an exact feature cannot be opened in a tool, or undefined. */
  function cannotChange(id:string):string|undefined{const node=session.state.document.nodes[id];return node?.kind==='exact-feature'&&!isToolOperation(node.operation)&&!isSurfaceOperation(node.operation)&&node.operation!=='flange'&&node.operation!=='bend'&&node.operation!=='cutout'&&node.operation!=='hem'&&node.operation!=='extrude'&&node.operation!=='cut'&&node.operation!=='mark'?t`${node.name} has settings that cannot be changed here yet.`:undefined;}
  /** A rounding, bevel or hollow body opens its own tool with its values. */
  async function changeFeature(id:string,touched?:string){
    const doc=session.state.document,node=doc.nodes[id],refused=cannotChange(id);
    if(node?.kind==='exact-feature'&&(node.operation==='flange'||node.operation==='bend'||node.operation==='cutout'||node.operation==='hem')){
      message.textContent=t('Reading edges and faces…');
      const [parts,sheet]=await Promise.all([partsCache.read(doc,node.source),readSheet(exactEdits,doc,node.source)]);
      if(disposed||session.state.document!==doc)return;
      message.textContent=readyMessage();beginTool(node.operation==='flange'?flangeTool({doc,parts,sheet,edit:node,restart:beginTool}):node.operation==='hem'?hemTool({doc,parts,sheet,edit:node,restart:beginTool}):node.operation==='bend'?bendTool({doc,parts,sheet,edit:node}):cutoutTool({doc,parts,sheet,edit:node,restart:beginTool}));return;
    }
    if(node?.kind==='exact-feature'&&(node.operation==='extrude'||node.operation==='cut'||node.operation==='mark')){await changeFaceSketch(id);return;}
    if(node?.kind==='exact-feature'&&isSurfaceOperation(node.operation)){
      const kind=node.operation==='join'?node.others?.length?'join':'close':node.operation==='split'?'cut':node.operation==='sheet-fillet'?'fillet':node.operation==='trim'?'trim':node.operation==='extend'?'extend':'thicken';
      const sheets=node.operation==='split'?node.others!:node.operation==='trim'?[node.source]:[node.source,...(node.others??[])];
      const body=node.operation==='split'?node.source:node.operation==='trim'?node.others?.[0]:undefined;
      beginTool(sheetTool({doc,kind,sheets,...(body?{body}:{}),edit:node}));return;
    }
    if(node?.kind!=='exact-feature'||!isToolOperation(node.operation))throw new Error(refused??t('Select an exact feature'));
    message.textContent=t('Reading edges and faces…');
    const parts=await partsCache.read(doc,node.source);let references:readonly ExactEdgeReference[]|undefined;
    if(isEdgeReferences(node.edges)&&(node.edges.group||node.edges.references.some(reference=>isOldEdgeReference(doc,reference)))){
      // A kept rule: the edges it finds now, however many. Or chosen in an older version by face numbers that can change.
      // Chosen in an older version by face numbers that can change: the same edges by their names of now.
      const named=await exactEdits.run({operation:'edge-names',document:doc,bodies:[id]});
      references=named.operation==='edge-names'?named.features[0]?.references:undefined;
    }
    if(disposed||session.state.document!==doc)return;
    message.textContent=readyMessage();beginTool(exactFeatureTool({doc,parts,operation:node.operation,edit:{node,references,touched}}));
  }
  /** Turn the view to look straight at a face of a body (its frame in world millimetres). */
  function lookAtFace(body:string,frame:import('@brickwright/cad-core').FaceFrame,slanted=false){
    const doc=session.state.document,world=worldFrame(doc,body,frame),root=enclosingNodes(doc,body).at(-1)?.id??body,mesh=built?.bodies.find(b=>b.id===root);
    const size=mesh?Math.hypot(...mesh.bounds.max.map((v,i)=>v-mesh.bounds.min[i]))/2:NaN;
    // Straight at the face to sketch; from aside, over the face, for the arrow that pulls along its normal.
    const n=world.n,lean=Math.abs(n[2])>=.766?-.8:.6,direction=slanted?n.map((c,i)=>c+lean*world.v[i]+.5*world.u[i]) as Vec3:n; // tops from the front, sides from above
    viewport.lookAt(world.origin,direction,Number.isFinite(size)&&size>=5?size:30);
  }
  /** Sketch here: the sketch panel on the chosen face, with the view turned to it; then Extrude or cut. */
  function openFaceSketch({parts,faces,spot:tapped}:PartChoice,operation?:'extrude'|'cut'){
    const doc=session.state.document,face=faces[0];
    if(faces.length!==1||!anySketchFace(parts,face))throw new Error(t('A sketch cannot lie on this face. Choose another face.'));
    const spot=tapped&&fromWorld(doc,parts.body,tapped),frame=sketchFrame(doc,parts,face,spot);
    partSelection.leave();lookAtFace(parts.body,frame);
    sketchInView(parts,face,frame,undefined,(sketch,solid)=>{
      if(!solid){session.addSketch(sketch.profile,{name:sketch.name,plane:sketchPlaneOn(doc,parts,face,spot)});return;}
      lookAtFace(parts.body,frame,true);
      beginTool(faceSketchTool({doc,parts,face,sketch,...(spot?{spot}:{}),operation:operation??(curvedFace(parts,face)?'extrude':undefined),
        revolve:selected=>{
          toolSession.cancel();
          const picked=parts.faces[selected],flat=localFaceFrame(doc,parts.body,picked.name,picked,bodyFollowKey(doc,parts.body));
          run(()=>openPlaneSolid({...sketch,plane:{face:picked.name,frame:flat}},true));
        },
      }));
    });
  }
  let sketcher:Pick<ReturnType<typeof mountSketcher>,'active'|'cancel'|'undo'|'redo'>|undefined;
  type Sketched={name:string;profile:import('@brickwright/cad-core').SketchProfile};
  const readSketch=async(file:File)=>/\.svg$/i.test(file.name)?readSketchSvg(await file.text()):readDrawnDxf(new Uint8Array(await file.arrayBuffer()));
  /** Opens the sketcher in the view (sketcher.ts); the model is changed only by what `done` does. */
  function sketchWith(options:Omit<Parameters<typeof mountSketcher>[0],'doc'|'view'|'viewHost'|'dock'|'say'|'cancelled'|'read'>,sketchId?:string){
    sketcher?.cancel();if(toolSession.active)toolSession.cancel();partSelection.leave();
    // The body's own handles, sizes and bar would lie over the drawing.
    session.select([]);const revision=session.state.revision;shell.dataset.sketching='true';
    drawingSketch=sketchId;refreshCurves();const closed=()=>{sketcher=undefined;drawingSketch=undefined;refreshCurves();delete shell.dataset.sketching;message.textContent=readyMessage();};
    const guideProjection=()=>viewport.guidesVisible&&viewport.constructionGuides.length?guidesForSketchFrame(viewport.constructionGuides,options.frame):undefined;
    const baseCrossings=options.crossings;
    sketcher=mountSketcher({...options,
      crossings:()=>{const base=baseCrossings?.()??[];const gp=guideProjection()?.points??[];return gp.length?[...base,...gp.map(p=>({at:p.at,sketch:p.label}))]:base;},
      guideLines:()=>guideProjection()?.lines??[],
      doc:session.state.document,view:viewport,viewHost,dock:barDock,read:readSketch,say:text=>{message.textContent=text||t('Sketch');},cancelled:closed,
      done:(sketch,solid)=>{closed();if(session.state.revision!==revision){message.textContent=t('The model changed meanwhile. Choose the face again.');return;}run(()=>options.done(sketch,solid));}});
  }
  /** Edges to draw with: those of the flat face, and the others of the body dropped onto it. A curved face has none, since it is rolled out. */
  function sketchEdges(doc:CadDocument,parts:PartChoice['parts'],face:number,frame:import('@brickwright/cad-core').FaceFrame){
    if(curvedFace(parts,face))return [];const name=parts.faces[face].name,{origin,u,v}=worldFrame(doc,parts.body,frame),local=(p:readonly number[]):[number,number]=>{const d=p.map((c,i)=>c-origin[i]);return [d[0]*u[0]+d[1]*u[1]+d[2]*u[2],d[0]*v[0]+d[1]*v[1]+d[2]*v[2]];};
    return edgesForSketch(parts.edges,name,local).map(({edge,on,index})=>({points:parts.edges[index].points,name:edge,...(on?{}:{lines:(line:readonly [number,number][])=>edgeCurves(edge,name,line as [number,number][])})}));
  }
  /** Edges of other bodies: read when the pointer comes to one. `on` is the body whose face the sketch lies on, or the feature made of it on a plane; `frame` where it lies there. */
  function otherEdges(doc:CadDocument,on:{face:string}|{feature?:string},frame:()=>import('@brickwright/cad-core').FaceFrame,sketchId?:string){
    const home=sketchHome(doc,on),inside='face' in on?on.face:on.feature&&doc.nodes[on.feature]?on.feature:undefined,feature='face' in on?undefined:inside;
    return {bodies:new Set(bodiesToFollow(doc,sketchId,inside)),async edges(body:string){
      const parts=await partsCache.read(doc,body),of=followBody(doc,body,home),local=onFrame(frame());
      const see=(p:readonly number[])=>{let q=[p[0],p[1],p[2]] as Vec3;if(inside)q=fromWorld(doc,inside,q);return local(feature?worldToLocalPoint(q,doc.nodes[feature].transform):q);};
      return edgesOfOther(parts.edges,see).map(({edge,index,lines})=>({points:parts.edges[index].points,name:edge,of,lines:()=>lines}));
    }};
  }
  /** The sketch on a face, in the view: no window over the model. */
  function sketchInView(parts:PartChoice['parts'],face:number,frame:import('@brickwright/cad-core').FaceFrame,existing:Sketched&{id?:string}|undefined,done:(sketch:Sketched,solid:boolean)=>void){
    const doc=session.state.document;
    sketchWith({frame:worldFrame(doc,parts.body,frame),edges:sketchEdges(doc,parts,face,frame),...(curvedFace(parts,face)?{}:{others:otherEdges(doc,{face:parts.body},()=>frame,existing?.id)}),body:parts.body,
      name:existing?.name??t('Sketch on face'),...(existing?{profile:existing.profile}:{}),solid:{icon:'Extrude',label:t('Extrude or cut (Enter)')},done});
  }
  const planeName=(plane:import('@brickwright/cad-core').PlanarSketch['plane'])=>typeof plane==='string'?plane:'datum' in plane?session.state.document.datumPlanes?.[plane.datum]?.name??plane.datum:'';
  function lookAtPlane(frame:import('@brickwright/cad-core').FaceFrame,slanted=false,size=60){const n=frame.n,up=frame.v[2]>.3?.8:-.8,direction=slanted?n.map((v,i)=>v+up*frame.v[i]+.5*frame.u[i]) as Vec3:n;viewport.lookAt(frame.origin,direction,size);}
  /** The sketcher on a principal or datum plane: a new sketch, or one of the model. */
  function openPlaneSketch(sketchId?:string,featureId?:string,turn=false){
    const doc=session.state.document,sketch=sketchId?doc.sketches?.[sketchId]:undefined;if(sketchId&&!sketch)throw new Error(t('Sketch does not exist'));
    let plane:import('@brickwright/cad-core').PlanarSketch['plane']=sketch?.plane??'XY';
    const node=featureId?doc.nodes[featureId]:undefined,frame=sketchPlaneFrame(doc,plane),place=node?.transform?(p:readonly number[])=>localToWorldPoint([p[0],p[1],p[2]],node.transform):(p:readonly number[])=>[...p] as Vec3,origin=place(frame.origin);
    const at=(f:typeof frame):typeof frame=>node?{origin,u:turned(f,f.u),v:turned(f,f.v),n:turned(f,f.n)}:f,turned=(f:typeof frame,d:Vec3)=>{const q=place(f.origin.map((v,i)=>v+d[i])),l=Math.hypot(...q.map((v,i)=>v-origin[i]))||1;return q.map((v,i)=>(v-origin[i])/l) as Vec3;};
    lookAtPlane(at(frame));
    const planes=sketch?undefined:[...(['XY','XZ','YZ'] as const),...Object.values(doc.datumPlanes??{}).map(d=>({datum:d.id}))].map(p=>{const f=sketchPlaneFrame(doc,p);return {name:planeName(p),frame:f,chosen(){plane=p;lookAtPlane(f);}};});
    sketchWith({frame:at(frame),others:otherEdges(doc,{feature:node?.id},()=>sketchPlaneFrame(doc,plane),sketch?.id),...(planes?{planes}:{}),crossings:()=>sketchCrossings(doc,sketchPlaneFrame(doc,plane),sketch?.id),name:sketch?.name??t('Sketch'),...(sketch?{profile:sketch.profile}:{}),...(node?{}:{solid:{icon:turn?'Revolve':'Extrude',label:turn?t('Revolve (Enter)'):t('Extrude (Enter)')}}),
      done:({name,profile},solid)=>{
        if(sketch){session.updateSketch(sketch.id,{profile:{...profile,id:sketch.profile.id} as typeof profile});if(solid)openPlaneSolid(sketch.id,turn);return;}
        if(solid)openPlaneSolid({name,profile,plane},turn);else{const id=session.addSketch(profile,{name,plane});message.textContent=t`Saved: ${session.state.document.sketches![id].name}`;}
      }},sketch?.id);
  }
  /** A curve through space, drawn in the view as it is turned: a new one, or one of the model. */
  /** Lines of saved sketches in the view; the one that is being drawn is left to its tool. */
  let drawingSketch:string|undefined,curvesFor:unknown[]=[];
  function refreshCurves(force=false){
    const doc=session.state.document,now=[doc.sketches,doc.nodes,doc.datumPlanes,doc.parametric,drawingSketch];if(!force&&now.every((v,i)=>v===curvesFor[i])&&curvesFor.length)return;curvesFor=now;viewport.showCurves(shownLines(doc,drawingSketch));
  }
  function openCurve(sketchId?:string){
    const doc=session.state.document,sketch=sketchId?doc.sketches?.[sketchId]:undefined,was=sketch?.profile;if(sketchId&&was?.kind!=='space')throw new Error(t('Sketch does not exist'));
    if(sketch&&was?.kind==='space'&&was.on){openLay(sketch.id);return;}if(sketch&&was?.kind==='space'&&was.meets){openMeet(sketch.id);return;}
    if(sketch&&was?.kind==='space'&&was.along){message.textContent=t('Its points come from edges of a body. Change the body, or choose other edges there.');return;}
    sketcher?.cancel();if(toolSession.active)toolSession.cancel();partSelection.leave();pathSweepPanel.close();loftPanel.close();layPanel.close();meetPanel.close();session.select([]);const revision=session.state.revision;shell.dataset.sketching='true';
    drawingSketch=sketchId;refreshCurves();const closed=()=>{sketcher=undefined;drawingSketch=undefined;refreshCurves();delete shell.dataset.sketching;message.textContent=readyMessage();};
    sketcher=mountCurveTool({doc,frame:sketchPlaneFrame(doc,sketch?.plane??'XY'),name:sketch?.name??t('Curve'),...(was?.kind==='space'?{profile:was}:{}),view:viewport,viewHost,dock:barDock,say:text=>{message.textContent=text||t('Curve through space');},cancelled:closed,
      async corners(body){
        const {edges}=await partsCache.read(doc,body);
        return edges.flatMap(({points:p})=>{const a=p[0] as Vec3,b=p[p.length-1] as Vec3,ring=Math.hypot(...a.map((v,i)=>v-b[i]))<1e-6;if(ring){const own=p.slice(0,-1);return [{at:[0,1,2].map(i=>own.reduce((sum,q)=>sum+q[i],0)/own.length) as Vec3,label:t('centre')}];}
          return [{at:a,label:t('corner')},{at:b,label:t('corner')},...(p.length===2?[{at:a.map((v,i)=>(v+b[i])/2) as Vec3,label:t('middle')}]:[])];});
      },
      done:({name,profile},pipe)=>{closed();if(session.state.revision!==revision){message.textContent=t('The model changed meanwhile.');return;}run(()=>{
        const id=sketch?.id??session.addSketch(profile,{name,plane:'XY'});if(sketch)session.updateSketch(sketch.id,{profile});message.textContent=t`Saved: ${session.state.document.sketches![id].name}`;
        // One that is followed already shows its pipe; else go on to it.
        if(pipe&&!(sketch&&Object.values(session.state.document.nodes).some(n=>nodeSketchIds(n).includes(sketch.id))))openSweep(id);
      });}});
  }
  function openSweep(path?:string,id?:string,also?:readonly string[]){sketcher?.cancel();if(toolSession.active)toolSession.cancel();loftPanel.close();layPanel.close();meetPanel.close();partSelection.leave();pathSweepPanel.open(path,id,also);}
  /** Lay a line onto a body: a new curve on the chosen body, or one of the model. */
  function openLay(curve?:string){sketcher?.cancel();if(toolSession.active)toolSession.cancel();loftPanel.close();pathSweepPanel.close();partSelection.leave();meetPanel.close();const {document:doc,selection}=session.state;layPanel.open(selection.find(id=>doc.roots.includes(id)),curve);}
  /** A pipe or an outline along edges of a body: they become a line that follows the body. */
  async function openAlongEdges({parts,edges}:PartChoice){
    message.textContent=t('Reading edges and faces…');const {ids:[first,...also],output}=await layCurveWithKernel(session,exactEdits,{body:parts.body,edges:edges.map(i=>parts.edges[i].reference!)});
    message.textContent=output;openSweep(first,undefined,also);
  }
  /** The curves where two bodies cut through each other: of the chosen bodies, or one of the model. */
  function openMeet(curve?:string){sketcher?.cancel();if(toolSession.active)toolSession.cancel();loftPanel.close();pathSweepPanel.close();layPanel.close();partSelection.leave();const {document:doc,selection}=session.state,[a,b]=selection.filter(id=>doc.roots.includes(id));meetPanel.open(a,curve,b);}
  /** Extrude, or revolve, for a sketch on a plane (or revolve a closed sketch on a flat face): the arrow in the view. */
  async function openPlaneSolid(sketch:Parameters<typeof planeSketchTool>[0]['sketch'],turn=false){
    const doc=session.state.document,plane=typeof sketch==='string'?doc.sketches?.[sketch]?.plane:sketch.plane;
    if(!plane)return;
    const faceFrames=new Map<string,SketchFaceFrame>();let faceKernel:ExactKernelReport|undefined;
    if(typeof sketch==='string'&&isFacePlane(plane)&&!plane.at&&(!plane.frame||faceSketchBehind(doc,sketch))){
      message.textContent=t('Reading edges and faces…');
      const r=await resolveFaceSketchFrame(doc,exactEdits,sketch);
      if(disposed||session.state.document!==doc||toolSession.active)return;
      faceFrames.set(sketch,r.frame);faceKernel=r.kernel;
      message.textContent=readyMessage();
    }
    const viewDoc:CadDocument=faceFrames.size?{...doc,sketches:Object.fromEntries(Object.entries(doc.sketches??{}).map(([k,s]):[string,PlanarSketch]=>faceFrames.has(k)&&isFacePlane(s.plane)?[k,{...s,plane:{face:s.plane.face,frame:faceFrames.get(k)!}}]:[k,s]))}:doc;
    const viewPlane=typeof sketch==='string'?viewDoc.sketches![sketch].plane:sketch.plane;
    lookAtPlane(sketchPlaneFrame(viewDoc,viewPlane),true);
    beginTool(planeSketchTool({doc:viewDoc,sketch,turn,faceFrames,faceKernel,other:()=>{toolSession.cancel();run(()=>openPlaneSolid(sketch,!turn));}}));
  }
  /** Sketch: on the flat face that is chosen, else on a plane. */
  function openSketchTool(){const chosen=partSelection.choice;if(chosen?.faces.length===1&&anySketchFace(chosen.parts,chosen.faces[0]))openFaceSketch(chosen);else openPlaneSketch();}
  /** An extrusion or cut on a face opens its tool; a face that is gone is named there, with another to choose. */
  async function changeFaceSketch(id:string){
    const doc=session.state.document,node=doc.nodes[id];
    if(node?.kind!=='exact-feature'||!node.sketchId||!doc.sketches?.[node.sketchId])throw new Error(t('Select an exact feature'));
    message.textContent=t('Reading edges and faces…');
    const parts=await partsCache.read(doc,node.source),sketch=doc.sketches[node.sketchId],name=typeof sketch.plane==='object'&&'face' in sketch.plane?sketch.plane.face:undefined;
    if(disposed||session.state.document!==doc)return;
    const spot=storedSpotOf(doc,parts,sketch),face=parts.faces.findIndex(f=>f.name===name&&(f.surface==='plane'||!!spot));
    message.textContent=readyMessage();
    if(face>=0)lookAtFace(node.source,sketchFrame(doc,parts,face,spot),true);
    beginTool(faceSketchTool({doc,parts,face,...(spot?{spot}:{}),sketch:sketch.id,edit:node,editSketch:face<0?undefined:()=>{
      toolSession.cancel();
      lookAtFace(node.source,sketchFrame(doc,parts,face,spot));
      sketchInView(parts,face,sketchFrame(doc,parts,face,spot),{id:sketch.id,profile:sketch.profile,name:sketch.name},next=>run(async()=>{
        const now=session.state.document.nodes[id];if(now?.kind!=='exact-feature')return;
        const keep=Object.fromEntries(EXACT_FEATURE_SETTING_KEYS.filter(key=>now[key]!==undefined).map(key=>[key,now[key]])) as unknown as import('@brickwright/cad-core').ExactFeatureSettings;
        message.textContent=t('Recomputing exact features on the exact kernel…');
        await editExactFeatureWithKernel(session,exactEdits,id,keep,{sketch:{profile:next.profile,name:next.name}});
        message.textContent=readyMessage();
      }));
    }}));
  }
  /** Extrude or cut for a sketch of the model that lies on a face (made by a host, a command or Save sketch). */
  async function openFaceSketchTool(id:string){
    const doc=session.state.document,sketch=doc.sketches?.[id];
    if(!sketch||typeof sketch.plane!=='object')throw new Error(t('Sketch does not exist'));
    if(typeof sketch.plane!=='object'||!('face' in sketch.plane))return;
    const face=sketch.plane.face,body=faceSketchBody(doc,face);
    if(!body)throw new Error(t`The face ${describeFaceName(doc,face)} no longer exists. Choose another face.`);
    message.textContent=t('Reading edges and faces…');
    const parts=await partsCache.read(doc,body),spot=storedSpotOf(doc,parts,sketch),index=parts.faces.findIndex(f=>f.name===face&&(f.surface==='plane'||!!spot));
    if(disposed||session.state.document!==doc)return;
    if(index<0)throw new Error(t`The face ${describeFaceName(doc,face)} is no longer flat or no longer there. Choose another face.`);
    message.textContent=readyMessage();lookAtFace(body,sketchFrame(doc,parts,index,spot),true);
    beginTool(faceSketchTool({doc,parts,face:index,...(spot?{spot}:{}),sketch:id}));
  }
  /** A number of the script that made a face, on the arrow of the tool base (P13). */
  function openScriptNumber({parts,faces}:PartChoice,number?:string){
    beginTool(scriptNumberTool({doc:session.state.document,parts,face:faces[0],number,restart:beginTool,
      showInScript:(node,at,end)=>{const code=session.state.document.nodes[node];if(code?.kind==='code')codePanel.reveal(node,at,end,code.program.source);}}));
  }
  /** From the menu: a chosen face of a script body, else go into the selected body to choose one. */
  function openScriptNumberFromMenu(){
    const chosen=partSelection.choice;
    if(chosen?.faces.length===1&&scriptOfFace(session.state.document,chosen.parts,chosen.faces[0])){partSelection.leave();openScriptNumber(chosen);return;}
    if(!partSelection.enter())throw new Error(t('Select a script body, then tap a face that the script made.'));
    message.textContent=t('Tap a face that the script made, then a number in the bar.');
  }
  /** Joints for printed parts (P37): on a flat face, or a face of a joint to change it. The bodies are measured first. */
  async function openJoint({parts,faces}:PartChoice){
    const doc=session.state.document,joint=jointOfFace(doc,parts,faces[0]);
    if(!joint&&!jointFace(doc,parts,faces[0]))throw new Error(t('A joint goes on a flat face of a top-level body.'));
    message.textContent=t('Measuring the bodies…');
    const meshes=(await printHost.evaluate(doc)).bodies;
    if(disposed||session.state.document!==doc||toolSession.active)return;
    message.textContent=readyMessage();
    beginTool(jointTool({doc,parts,face:faces[0],meshes,host:printHost,...(joint?{joint,frame:frameOfJoint(doc,joint)}:{}),restart:beginTool,
      testPiece:(kind,existing)=>run(async()=>{toolSession.cancel();const done=await parseJointCommand(session,`coupon ${existing?JSON.stringify(existing.name):kind}`).run(session,printHost);const id=session.state.document.roots[session.state.document.roots.length-1];session.select([id]);message.textContent=done;})}));
  }
  function openJointFromMenu(){
    const chosen=partSelection.choice;
    if(chosen?.faces.length===1&&(jointFace(session.state.document,chosen.parts,chosen.faces[0])||jointOfFace(session.state.document,chosen.parts,chosen.faces[0]))){partSelection.leave();void run(()=>openJoint(chosen));return;}
    if(!partSelection.enter())throw new Error(t('Select a body, then tap the flat face the joint goes on.'));
    message.textContent=t('Tap the flat face the joint goes on, then Printed joint in the bar.');
  }
  /** Standard hole on the tool base (P39): on a tapped face, from the menu/palette, or editing an existing hole. */
  async function openHoleTool(given?:PartChoice,editId?:string){
    const doc=session.state.document,meshes=built?.bodies??[];
    if(editId){beginTool(holeTool({doc,parts:{body:editId,faces:[],edges:[]},meshes,editId,restart:beginTool}));return;}
    const chosen=given??partSelection.choice;
    if(chosen?.faces.length===1&&holeFace(doc,chosen.parts,chosen.faces[0])){partSelection.leave();beginTool(holeTool({doc,parts:chosen.parts,meshes,face:chosen.faces[0],restart:beginTool}));return;}
    const roots=doc.roots.filter(id=>!doc.nodes[id].reference&&doc.nodes[id].role!=='hole');
    const body=session.state.selection.find(id=>roots.includes(id))??(roots.length===1?roots[0]:undefined);
    if(!body)throw new Error(t('Select a top-level body for the standard hole.'));
    partSelection.leave();message.textContent=t('Reading edges and faces…');
    const parts=await partsCache.read(doc,body);
    if(disposed||session.state.document!==doc||toolSession.active)return;
    message.textContent=readyMessage();
    beginTool(holeTool({doc,parts,meshes,restart:beginTool}));
  }
  /** A tap on a face of a script body marks the call that made it in the code workspace, when that shows the body. */
  function markScriptLine(choice:PartChoice|undefined){
    if(choice?.faces.length!==1)return;
    const doc=session.state.document,node=scriptOfFace(doc,choice.parts,choice.faces[0]),code=node?doc.nodes[node]:undefined;
    if(!node||code?.kind!=='code')return;
    const found=faceNumbers(doc,choice.parts.faces[choice.faces[0]].name);if('error' in found)return;
    const call=found.face.map.shape(found.face.path[found.face.path.length-1])?.call;
    if(call)codePanel.mark(node,call.at,found.face.map.end(call),code.program.source);
  }
  /** From the menu: a chosen face, else go into the selected body to choose one. */
  function openFaceSketchFromMenu(){
    const chosen=partSelection.choice;
    if(chosen?.faces.length===1&&anySketchFace(chosen.parts,chosen.faces[0])){openFaceSketch(chosen);return;}
    if(!partSelection.enter())throw new Error(t('Select a body, then tap the face to sketch on.'));
    message.textContent=t('Tap the face to sketch on, then Sketch here.');
  }
  /** From the menu: with what is chosen in the view, else the tool asks for it. */
  async function openTool(operation:ToolOperation){
    const chosen=partSelection.choice,{selection,document:doc}=session.state;
    if(chosen){partSelection.leave();startTool(operation,chosen);return;}
    if(selection.length!==1||!partSelection.enterable(selection[0]))throw new Error(t('Select a top-level body for the exact feature'));
    message.textContent=t('Reading edges and faces…');
    const reading=session.state.revision;let parts:Awaited<ReturnType<typeof partsCache.read>>;
    try{parts=await partsCache.read(doc,selection[0]);}catch(error){partSelection.failed(selection[0],reading,error);bodyBar?.update();stepBar?.update();throw error;}
    if(disposed||session.state.document!==doc||session.state.selection[0]!==parts.body)return;
    message.textContent=readyMessage();startTool(operation,{parts,edges:[],faces:[]});
  }
  /** Flange, Bend or Cut-out, on what is chosen in the view or with nothing chosen yet. */
  async function openSheetTool(kind:'flange'|'hem'|'bend'|'cutout',given?:PartChoice){
    const chosen=given??partSelection.choice,{selection,document:doc}=session.state,body=chosen?.parts.body??selection[0];
    if(!chosen&&(selection.length!==1||!partSelection.enterable(body)))throw new Error(t('Select a top-level body for the exact feature'));
    partSelection.leave();message.textContent=t('Reading edges and faces…');
    const [parts,sheet]=await Promise.all([chosen?chosen.parts:partsCache.read(doc,body),readSheet(exactEdits,doc,body)]);
    if(disposed||session.state.document!==doc||toolSession.active)return;
    message.textContent=readyMessage();beginTool(kind==='flange'?flangeTool({doc,parts,sheet,choice:chosen,restart:beginTool}):kind==='hem'?hemTool({doc,parts,sheet,choice:chosen,restart:beginTool}):kind==='bend'?bendTool({doc,parts,sheet,choice:chosen}):cutoutTool({doc,parts,sheet,choice:chosen,restart:beginTool}));
  }
  const sheetPart=(choice:PartChoice)=>isSheetBody(session.state.document,choice.parts.body);
  const sheetPlate=mountSheetPlatePanel({session,main,canvas:viewport.canvas,exact:()=>exactEdits,evaluate:doc=>client.evaluate(doc),preview:shape=>viewport.showPreview(shape),
    body:()=>{const [id]=session.state.selection,node=id?session.state.document.nodes[id]:undefined;return session.state.selection.length===1&&node&&!node.reference&&session.state.document.roots.includes(id)&&!isSheetBody(session.state.document,id)?id:undefined;},done:()=>{if(!operationError&&!running&&built)message.textContent=readyMessage();}});
  const partSelection:ReturnType<typeof mountPartSelection>=mountPartSelection(viewHost,{session,view:viewport,cache:partsCache,
    available:()=>!simulation.active&&!toolSession.active&&!sketcher?.active&&!sheetPlate.active&&mode==='select'&&!multi&&providesKernel(session.kernels,exactKernelIdentity),
    tools:[
      // A face of a joint (P37) opens it again.
      {label:t('Change joint'),hint:t('Open the joint this face belongs to'),icon:'Joint',fits:({parts,faces})=>faces.length===1&&!!jointOfFace(session.state.document,parts,faces[0]),start:choice=>run(()=>openJoint(choice))},
      // The numbers of the script that made the face (P13): "Height 20", "Hole Ø 5.1".
      {label:t('Number in the script'),hint:t('Change a number of the script that made this face (CAD Script)'),icon:'Code',fits:({parts,faces})=>faces.length===1&&!!scriptOfFace(session.state.document,parts,faces[0]),
        start:choice=>run(()=>openScriptNumber(choice)),entries:choice=>scriptNumberEntries(session.state.document,choice.parts,choice.faces[0],key=>run(()=>openScriptNumber(choice,key)))},
      {label:t('Change tilt'),hint:t('Open the tool that tilted this face'),icon:'Tilt faces',fits:({parts,faces})=>faces.length===1&&!!tiltedBy(session.state.document,parts,faces[0]),start:({parts,faces})=>run(()=>changeFeature(tiltedBy(session.state.document,parts,faces[0])!))},
      {label:t('Sketch here'),hint:t('Draw a sketch on this face, then extrude or cut it; on a curved face it is raised or sunk (emboss, engrave)'),icon:'Sketch',fits:({parts,faces})=>faces.length===1&&anySketchFace(parts,faces[0]),start:choice=>run(()=>openFaceSketch(choice))},
      {label:t('Change extrusion'),hint:t('Open the extrusion or cut that made this face'),icon:'Extrude',fits:({parts,faces})=>faces.length===1&&!!faceSketchFeatureOf(session.state.document,parts.faces[faces[0]]?.name),start:({parts,faces})=>run(()=>changeFeature(faceSketchFeatureOf(session.state.document,parts.faces[faces[0]].name)!))},
      {label:t('Put this face down'),hint:t('Turn the body so that this face lies on the bed'),icon:'Lay flat',fits:({parts,faces})=>faces.length===1&&parts.faces[faces[0]]?.surface==='plane'&&session.state.document.roots.includes(parts.body),start:({parts,faces})=>run(async()=>{const body=parts.body,direction=parts.faces[faces[0]].normal;const done=await runLayFlatCommand(session,printHost,{body,direction:[...direction] as Vec3,invocation:`lay-flat ${JSON.stringify(session.state.document.nodes[body].name)} ${direction.map(v=>Number(v.toFixed(9))).join(',')}`});message.textContent=done.output;})},
      {label:t('Printed joint'),hint:t('Snap fit, twist lock, print-in-place hinge or dovetail on this face'),icon:'Joint',fits:choice=>choice.faces.length===1&&jointFace(session.state.document,choice.parts,choice.faces[0])&&!jointOfFace(session.state.document,choice.parts,choice.faces[0])&&!sheetPart(choice),start:choice=>run(()=>openJoint(choice))},
      {label:t('Round edges'),hint:t('Round the edges (fillet)'),icon:'Round edges',fits:roundable,start:choice=>startTool('fillet',choice)},
      {label:t('Bevel edges'),hint:t('Bevel the edges (chamfer)'),icon:'Bevel edges',fits:roundable,start:choice=>startTool('chamfer',choice)},
      {label:t('Colour and finish'),hint:t('Give these faces a colour or finish of their own'),icon:'Colour and finish',fits:choice=>choice.faces.length>0&&session.state.document.roots.includes(choice.parts.body),start:({parts,faces})=>run(()=>openLook([parts.body],faces.map(face=>parts.faces[face].name)))},
      {label:t('Move'),hint:t('Move and turn a hole, a pocket or a boss of a finished body'),icon:'Move',fits:choice=>choice.faces.length>0&&!sheetPart(choice),start:choice=>startTool('move-faces',choice)},
      {label:t('Replace face'),hint:t('Let a flat face end at the plane of another face'),icon:'Replace face',fits:choice=>choice.faces.length>0&&choice.faces.length<=2&&!sheetPart(choice)&&choice.faces.every(face=>choice.parts.faces[face]?.surface==='plane'),start:choice=>startTool('replace-faces',choice)},
      {label:t('Offset and pull'),hint:t('Offset the boundary of a flat face and pull it into a boss or recess'),icon:'Extrude',fits:({parts,faces})=>faces.length===1&&parts.faces[faces[0]]?.surface==='plane'&&!isSheetBody(session.state.document,parts.body),start:choice=>startTool('offset-pull',choice)},
      {label:t('Dome'),hint:t('Raise a flat face to a dome, or hollow it'),icon:'Dome',fits:choice=>choice.faces.length>0&&!sheetPart(choice)&&choice.faces.every(face=>choice.parts.faces[face]?.surface==='plane'),start:choice=>startTool('dome-faces',choice)},
      {label:t('Split face'),hint:t('Split a face in two, so that each piece can be pulled or coloured on its own'),icon:'Split face',fits:choice=>choice.faces.length>0&&!sheetPart(choice),start:choice=>startTool('split-faces',choice)},
      {label:t('Tilt'),hint:t('Tilt faces so that the body comes out of a mould (draft)'),icon:'Tilt faces',fits:choice=>choice.faces.length>0&&!sheetPart(choice)&&!choice.faces.some(face=>tiltedBy(session.state.document,choice.parts,face)),start:choice=>startTool('draft',choice)},
      {label:t('Hollow'),hint:t('Hollow the body, open at this face (shell)'),icon:'Hollow body',fits:choice=>choice.faces.length>0&&choice.faces.length<=6&&!sheetPart(choice),start:choice=>startTool('shell',choice)},
      {label:t('Hole'),hint:t('Drill a standard screw hole into a flat face'),icon:'Hole',fits:choice=>choice.faces.length===1&&holeFace(session.state.document,choice.parts,choice.faces[0])&&!sheetPart(choice),start:choice=>run(()=>openHoleTool(choice))},
      {label:t('Surface'),hint:t('A sheet from edges: between two, along a direction, or filling a loop'),icon:'Surface',fits:choice=>choice.edges.length>0&&!sheetPart(choice),start:choice=>beginTool(surfaceTool({doc:session.state.document,parts:choice.parts,choice,restart:beginTool}))},
      {label:t('Along edges'),hint:t('Run a pipe or an outline along these edges'),icon:'Pipe',fits:({parts,edges})=>edges.length>0&&edges.every(i=>!!parts.edges[i].reference)&&session.state.document.roots.includes(parts.body),start:choice=>run(()=>openAlongEdges(choice))},
      {label:t('Flange'),hint:t('Bend a flange up from an edge of the sheet'),icon:'Flange',fits:choice=>choice.edges.length>0&&sheetPart(choice)&&choice.edges.every(i=>choice.parts.edges[i].curve==='line'),start:choice=>run(()=>openSheetTool('flange',choice))},
      {label:t('Hem'),hint:t('Fold the edge of the sheet back onto it, or roll it (hem)'),icon:'Hem',fits:choice=>choice.edges.length>0&&sheetPart(choice)&&choice.edges.every(i=>choice.parts.edges[i].curve==='line'),start:choice=>run(()=>openSheetTool('hem',choice))},
      {label:t('Bend'),hint:t('Fold the sheet at a line across it'),icon:'Bend',fits:choice=>choice.faces.length===1&&choice.parts.faces[choice.faces[0]].surface==='plane'&&sheetPart(choice),start:choice=>run(()=>openSheetTool('bend',choice))},
      {label:t('Cut-out'),hint:t('Cut a hole straight through the sheet (cut-out)'),icon:'Cut-out',fits:choice=>choice.faces.length===1&&choice.parts.faces[choice.faces[0]].surface==='plane'&&sheetPart(choice),start:choice=>run(()=>openSheetTool('cutout',choice))},
    ],
    change:(body,point,made)=>{const named=!!made&&session.state.document.nodes[made.feature]?.kind==='exact-feature',feature=named?made.feature:exactFeatureAt(session.state.document,body,point);if(!feature)return false;const refused=cannotChange(feature);if(refused)return refused;run(()=>changeFeature(feature,named?made.face:undefined));return true;},
    say:text=>{message.textContent=text;},picked:choice=>markScriptLine(choice),
    changed:()=>{showInFlat();bodyBar?.update();stepBar?.update();refreshNextStep();if(!operationError&&!running&&built)message.textContent=readyMessage();}});
  viewport.setPartTap((id,tap)=>partSelection.tap(id,tap));
  // Selected sheets: what they are, and Thicken, Join, Close, Fillet, Cut with it or Trim.
  sheetBar=mountSheetBar(viewHost,{session,say:text=>{message.textContent=text;},available:()=>!simulation.active&&!toolSession.active&&!sheetPlate.active&&!partSelection.active&&mode==='select'&&providesKernel(session.kernels,exactKernelIdentity),
    start:(kind,chosen)=>beginTool(sheetTool({doc:session.state.document,kind,sheets:chosen.sheets,...(chosen.body?{body:chosen.body}:{})})),
    editDistance:id=>{const node=session.state.document.nodes[id];if(node?.kind==='surface'&&node.from==='along')beginTool(editSurfaceTool({doc:session.state.document,node}));}});
  // Meshes from files (P27): a bar with Repair mesh, and the repair panel beside the model.
  // Freeform, prototype (P12d): only the menu entry Exact › Freeform (Prototype) opens it.
  const freeformPanel=mountFreeformPrototype({session,view:viewport,main,viewHost,exact:()=>client.exact,frame:(min,max,radius)=>viewport.frame(undefined,false,new Box3(new Vector3(...min),new Vector3(...max)),radius),selectionBounds:()=>{const id=selectedRoots()[0],body=id?built?.bodies.find(b=>b.id===id):undefined;return body?{min:[...body.bounds.min] as Vec3,max:[...body.bounds.max] as Vec3,name:body.name}:undefined;},done:()=>{if(!operationError&&!running&&built)message.textContent=readyMessage();}});
  const repairPanel=mountRepairPanel({session,main,canvas:viewport.canvas,host:()=>meshRepairHost,scaleAt:point=>viewport.scaleAt(point),
   focus:points=>{
    const saved=viewport.cameraState,box=new Box3();
    for(const point of points)box.expandByPoint(new Vector3(...point));
    viewport.frame(undefined,false,box,Math.max(1,box.getSize(new Vector3()).length()*.8));
    return ()=>viewport.setCameraState(saved);
   },preview:(shape,instead)=>viewport.showPreview(shape,instead),done:()=>{meshBar.update();bodyBar?.update();stepBar?.update();if(!operationError&&!running&&built)message.textContent=readyMessage();}});
  // Ready to print (P29): Put a face down, and Split to fit the bed.
  const fitBedPanel=mountFitBedPanel({session,main,canvas:viewport.canvas,host:printHost,preview:shape=>viewport.showPreview(shape),done:()=>{meshBar.update();bodyBar?.update();stepBar?.update();if(!operationError&&!running&&built)message.textContent=readyMessage();}});
  const arrangeBedPanel=mountArrangeBedPanel({session,main,canvas:viewport.canvas,host:printHost,preview:shape=>viewport.showPreview(shape),
    exportPlate:options.onExport?async(plate,placements)=>{
      const plateDoc=structuredClone(session.state.document);
      for(const p of placements){
        const node=plateDoc.nodes[p.id];
        if(node)node.transform={position:[p.transform.position[0]-plate.centerXMm,p.transform.position[1],p.transform.position[2]],rotation:[...p.transform.rotation] as Vec3,scale:[...p.transform.scale] as Vec3};
      }
      plateDoc.roots=[...plate.bodies];
      delete plateDoc.joints;delete plateDoc.tracers;delete plateDoc.assembly;delete plateDoc.drawings;
      pruneDocument(plateDoc);
      const {bytes,mime}=await prepareMeshExport(plateDoc,'3mf',d=>client.evaluate(d),()=>{},undefined,{},exactEdits);
      const base=(plateDoc.title||'design').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g,'-').trim().slice(0,200)||'design';
      await options.onExport!({name:`${base}-plate-${plate.plate}.3mf`,bytes,mime});
    }:undefined,
    done:output=>{meshBar.update();bodyBar?.update();stepBar?.update();if(output)message.textContent=output;else if(!operationError&&!running&&built)message.textContent=readyMessage();}});
  const estimatePanel=mountEstimatePanel({session,main,canvas:viewport.canvas,host:printHost,done:()=>{bodyBar?.update();stepBar?.update();if(!operationError&&!running&&built)message.textContent=readyMessage();}});
  const slicerPanel=mountSlicerPanel({session,main,canvas:viewport.canvas,slice:(doc,settings,signal)=>client.sliceForPrint(doc,settings,signal),preview:shape=>viewport.showPreview(shape),downloadGcode:async(name,gcode)=>{if(!options.onExport)throw new Error(t('This host has not provided file export'));await options.onExport({name,bytes:new TextEncoder().encode(gcode),mime:'text/plain;charset=utf-8'});},openInSlicer:options.onOpenInSlicer?()=>openInSlicer():undefined,arrangeBed:()=>{slicerPanel.close();arrangeBedPanel.open();},sendBambuLan:options.onSendBambuLan,bambuSerial:options.onBambuSerial,done:()=>{bodyBar?.update();stepBar?.update();if(!operationError&&!running&&built)message.textContent=readyMessage();}});
  const layFlat=(id?:string)=>startLayFlat({session,host:printHost,pickPoint:done=>viewport.pickPoint(done),say:text=>{message.textContent=text;},done:text=>{void whenIdle().then(()=>{message.textContent=text;},()=>{});}},id);
  const meshBar=mountMeshBar(inspector,{session,view:viewport,available:()=>!simulation.active&&!toolSession.active&&!sheetPlate.active&&!partSelection.active&&!repairPanel.active&&!fitBedPanel.active&&!arrangeBedPanel.active&&!estimatePanel.active&&mode==='select',
    repair:id=>run(()=>repairPanel.open(id)),layFlat:id=>run(()=>layFlat(id))});
  // Docked quick-action bar at the bottom of the viewport for selected solid/mesh bodies.
  const lookPanel=mountLookPanel(viewHost,{session,say:text=>{message.textContent=text;}});
  const facesLost=(names:readonly string[])=>names.length?[t`The file holds one colour per body; the colours of single faces are missing on ${names.join(', ')}.`]:[];
  function openLook(bodies:readonly string[],faces?:readonly string[]){if(toolSession.active)toolSession.cancel();sketcher?.cancel();for(const panel of [loftPanel,pathSweepPanel,layPanel,meetPanel,alignPanel])if(panel.active)panel.close();partSelection.leave();lookPanel.open(bodies,faces);}
  viewport.setFaceReader(async(doc,body)=>{const listed=await exactEdits.run({operation:'faces',document:bodyAlone(doc,body),bodies:[body],faceMesh:true});if(listed.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));const one=listed.bodies[0];return {names:one?.faces.map(face=>face.name)??[],...(one?.mesh?{mesh:one.mesh}:{})};});
  const alignPanel=mountAlignPanel(viewHost,{session,bounds:()=>(built?.bodies??[]).map(b=>({id:b.id,min:b.bounds.min,max:b.bounds.max})),say:text=>{message.textContent=text;},done:()=>{bodyBar?.update();stepBar?.update();}});
  const rulerPanel=mountRulerPanel(viewHost,{pickGuidePoint:done=>viewport.pickGuidePoint(done),showOverlay:(a,b)=>viewport.setRulerOverlay(a,b),setGuides:guides=>viewport.setConstructionGuides(guides),setGuidesVisible:visible=>viewport.setGuidesVisible(visible),done:()=>{bodyBar?.update();stepBar?.update();}});
  const pathSweepPanel=mountLoftSweepPanel(viewHost,{session,exact:()=>exactEdits,say:text=>{message.textContent=text;},preview:(shape,instead)=>viewport.showPreview(shape,instead),build:async doc=>{
    const {bodies}=await client.evaluate(doc);if(bodies.length<2)return bodies[0];const positions:number[]=[],indices:number[]=[];
    for(const body of bodies){const from=positions.length/3;for(const v of body.positions)positions.push(v);for(const i of body.indices)indices.push(i+from);}return {positions,indices};
  }});
  const layPanel=mountLayPanel(viewHost,{session,exact:()=>exactEdits,preview:shape=>viewport.showPreview(shape),say:text=>{message.textContent=text;},pipe:([first,...also])=>openSweep(first,undefined,also)});
  const meetPanel=mountLayPanel(viewHost,{kind:'meet',session,exact:()=>exactEdits,preview:shape=>viewport.showPreview(shape),say:text=>{message.textContent=text;},pipe:([first,...also])=>openSweep(first,undefined,also)});
  const loftPanel=mountLoftThroughPanel(viewHost,{session,exact:()=>exactEdits,preview:(shape,instead)=>viewport.showPreview(shape,instead),say:text=>{message.textContent=text;}});
  const datumPanel=mountDatumPanel(viewHost,{session,say:text=>{message.textContent=text;}});
  const projectPanel=mountProjectSketchPanel(viewHost,{session,say:text=>{message.textContent=text;}});
  const reviewPanel=mountReviewPanel(viewHost,{session,say:text=>{message.textContent=text;}});
  const sectionAnalysisPanel=mountSectionAnalysisPanel(viewHost,{setSectionPlane:spec=>viewport.setSectionPlane(spec),modelBounds:()=>viewport.modelBounds(),pickPoint:done=>viewport.pickPoint(done),say:text=>{message.textContent=text;}});
  const barDock=mountBarDock(viewHost,()=>viewport.canvas.focus({preventScroll:true}));
  bodyBar=mountBodyBar(viewHost,{session,available:()=>!simulation.active&&!toolSession.active&&!sheetPlate.active&&!partSelection.active&&!repairPanel.active&&!fitBedPanel.active&&!arrangeBedPanel.active&&!estimatePanel.active&&!slicerPanel.active&&mode==='select',
    exact:()=>providesKernel(session.kernels,exactKernelIdentity),
    refusal:id=>partSelection.refusal(id),say:text=>{message.textContent=text;},run:(action,{keepTool})=>keepTool&&(action==='subtract'||action==='intersect')?run(()=>session.combine(action,undefined,{keepTools:true})):keepTool&&action==='split-by-body'?run(()=>splitChosen(true)):executeCommand(action)});
  /** Everything a step bar may not stand in the way of: tools, sketches and the simulation. */
  stepBar=mountStepBar(viewHost,{session,available:()=>!simulation.active&&!toolSession.active&&!sketcher&&!partSelection.active&&mode==='select',viewed:()=>rollback,
    view:(root,step)=>{if(step)enterRollback(root,step);else leaveRollback();},editable:id=>session.state.document.nodes[id]?.kind==='exact-feature'&&!cannotChange(id),edit:id=>run(()=>changeFeature(id)),say:text=>{message.textContent=text;},
    change:change=>run(async()=>{message.textContent=t('Running on the exact kernel…');try{const done=await changeStepWithKernel(session,exactEdits,change);if(!disposed){session.select([change.step]);message.textContent=done.output;}}catch(error){stepBar?.redraw();throw error;}})});
  function openFitBed(){
    const roots=session.state.selection.filter(id=>session.state.document.roots.includes(id));
    if(roots.length!==1)throw new Error(t('Select one top-level body.'));
    fitBedPanel.open(roots[0]);
  }
  function openRepair(){
    const node=selectedMesh(session);
    if(!node)throw new Error(t('Select a mesh body (an imported STL, OBJ, PLY or 3MF) to repair.'));
    repairPanel.open(node.id);
  }
  /** Thicken, Extend, Join, Fillet, Cut or Trim from the menu: on the sheets selected. */
  function openSheetBodyTool(kind:'thicken'|'extend'|'join'|'fillet'|'cut'|'trim'){
    const chosen=sheetChoice(session.state.document,session.state.selection);
    if(!chosen)throw new Error(t('Select a sheet (a surface) first.'));
    const close=kind==='join'&&chosen.sheets.length===1;
    if(kind==='extend'&&chosen.sheets.length!==1)throw new Error(t('Select one sheet to extend.'));
    if(kind==='fillet'&&chosen.sheets.length!==2)throw new Error(t('Select two sheets to fillet.'));
    if((kind==='cut'||kind==='trim')&&chosen.bodies.length!==1)throw new Error(kind==='trim'?t('Select the sheet and the one solid that trims it.'):t('Select the sheet and the one body it cuts.'));
    beginTool(sheetTool({doc:session.state.document,kind:close?'close':kind,sheets:chosen.sheets,...(chosen.bodies[0]?{body:chosen.bodies[0]}:{})}));
  }
  const ribPanel=mountRibPanel(shell,session,doc=>client.evaluate(doc),async()=>{await whenIdle();},id=>built?.bodies.find(b=>b.id===id)?.bounds);
  const openRib=(edit:boolean)=>{const id=session.state.selection.length===1?session.state.selection[0]:undefined;if(!id)throw new Error(edit?t('Select a body with a rib'):t('Select one top-level body for the rib'));ribPanel.open(id,edit);};
  const fasteningPanel=mountFasteningPanel(shell,session,{evaluate:doc=>client.evaluate(doc),afterApply:async()=>{await whenIdle();},pickPoint:done=>viewport.pickPoint(done),bodies:()=>built?.bodies,generated:(recipe,name)=>createPresetDocument(recipe.preset,name,{recipe})});
  const exactMeasurePanel=mountExactMeasurePanel(shell,session,exactEdits);
  // Recompute policy: after a committed user edit (never a preview, Undo, Redo or load) leaves an
  // exact feature stale, the editor recomputes it once on the exact kernel and commits the new
  // display mesh as its own, kernel-attributed step, "Recompute exact features". Undoing that step
  // returns to the stale state without recomputing again; Recompute exact (inspector) or
  // `recompute exact` (terminal) does it on request.
  // In the editor's own Undo and Redo that automatic step goes together with the edit that caused it:
  // one edit, one Undo, also in its terminal. Headless sessions (CLI, MCP) take single steps.
  let autoRecomputeRevision:number|undefined,recomputing=false;
  const automaticRecomputes=new WeakSet<CadDocument>();
  /** Undo while a tool is open only leaves the tool: nothing of it is in the model yet. */
  function undoStep(){
    if(sketcher){sketcher.undo();return;}
    if(toolSession.active){toolSession.cancel();return;}
    const together=automaticRecomputes.has(session.state.document);
    session.undo();if(together)session.undo();
  }
  function redoStep(){
    if(sketcher){sketcher.redo();return;}
    if(toolSession.active)return;
    session.redo();if(session.history.future[0]==='Recompute exact features')session.redo();
  }
  const unsubscribeRecompute=session.subscribeCommands(record=>{
    if(record.command.kind==='select')return;
    autoRecomputeRevision=record.command.kind==='apply'&&(!record.command.context?.kernel||!recomputing&&outOfDate(session.state.document))?session.state.revision:undefined;
  });
  /** Exact features to compute again, or sketches on planes whose edges come from a body that has changed. */
  const outOfDate=(doc:CadDocument)=>staleExactFeatures(doc).length>0||behindPlaneSketches(doc).length>0;
  async function recomputeExact(automatic=false){
    if(recomputing)return;
    const doc=session.state.document,stale=staleExactFeatures(doc);
    if(!outOfDate(doc))return;
    recomputing=true;message.textContent=t('Recomputing exact features on the exact kernel…');
    try{await recomputeExactFeatures(session,exactEdits,stale,{solve:solveOutlinePoints});if(automatic&&session.state.document!==doc)automaticRecomputes.add(session.state.document);}
    catch(error){if(askEdgeGroup(error))return;if(automatic){const undone=undoBrokenMove(session,doc,stale,error);if(undone){report(undone);return;}}if(!automatic||session.state.document===doc)throw error;}
    finally{recomputing=false;}
  }
  /**
   * A fillet or chamfer that keeps the rule its edges were chosen by finds another number of edges now (P15 part two):
   * nothing was rebuilt; ask beside the model whether to take all of them or keep the edges chosen and drop the rule.
   */
  function askEdgeGroup(error:unknown):boolean{
    const diagnostic=(error as {diagnostic?:{reason?:string;nodeId?:string;counts?:{chosen:number;found:number};message?:string}})?.diagnostic;
    if(diagnostic?.reason!==EDGE_GROUP_CHANGED_CODE||!diagnostic.nodeId||!diagnostic.counts)return false;
    const id=diagnostic.nodeId,{chosen,found}=diagnostic.counts,doc=session.state.document;
    const text=el('p','edge-group-question'),actions=el('div','edge-group-actions');
    // In plain words; the command form (edge-group … take) is for the terminal, MCP and CLI.
    const node=doc.nodes[id],rule=node?.kind==='exact-feature'&&isEdgeReferences(node.edges)?node.edges.group:undefined;
    text.textContent=node&&rule?t`${node.name}: ${chosen} edges ${describeEdgeGroup(doc,rule)} were chosen, now there are ${found}. Nothing was rebuilt.`:diagnostic.message??'';
    const act=(label:string,hint:string,action:'take'|'keep')=>{const b=el('button','',label) as HTMLButtonElement;b.type='button';b.title=hint;b.dataset.edgeGroup=action;
      b.addEventListener('click',()=>run(async()=>{if(session.state.document!==doc)return;for(const other of actions.querySelectorAll('button'))(other as HTMLButtonElement).disabled=true;message.textContent=t('Running on the exact kernel…');
        const done=await runEdgeGroupCommand(session,exactEdits,{id,action});operationError='';message.textContent=done.output.split('\n')[0];}));
      actions.append(b);};
    act(found?t`Take all ${found}`:t('Choose again'),t('Choose every edge the rule finds now and keep the rule'),'take');
    act(t`Keep the ${chosen} chosen`,t('Keep the edges chosen and drop the rule'),'keep');
    errorPanel.replaceChildren(text,actions);errorPanel.hidden=false;errorPanel.dataset.ask='edge-group';
    message.textContent=t`${found} edges instead of ${chosen}: take all or keep those chosen.`;
    return true;
  }
  const palette=mountCommandPalette(shell,()=>{
    const selection=session.state.selection,node=selection.length===1?session.state.document.nodes[selection[0]]:undefined;
    return {...commandState(),canWrapBody:!patternButton.disabled,canDrop:!dropButton.disabled,
      canEditMirror:node?.kind==='mirror'&&!running,canEditPattern:node?.kind==='pattern'&&!running,canEditSplit:node?.kind==='split'&&!running,canEditRib:node?.kind==='rib'&&!running};
  },command=>run(()=>executeCommand(command)));
  const paletteButton=button('Command palette',()=>{
    paletteButton.focus({preventScroll:true});
    palette.open();
  },toolbar,'compact-icon');
  paletteButton.title=t('Command palette (Ctrl/⌘+Shift+P)');
  paletteButton.setAttribute('aria-keyshortcuts','Control+Shift+P Meta+Shift+P');
  const assemblyProjection=createAssemblyProjectionClient();
  const assemblySections=new WeakMap<GeometryResult,Map<string,Promise<AssemblySection>>>();
  // Exact drawing data per document, fetched from the exact worker only when a sheet or the
  // manufacturing check asks for it (both read the same B-rep data, so they share it).
  const exactDrawings=new WeakMap<CadDocument,Promise<ExactDrawingData>>();
  let lastExactDrawing:{key:string;data:Promise<ExactDrawingData>}|undefined;
  function exactBrepData(doc:CadDocument,signal?:AbortSignal){
    let data=exactDrawings.get(doc);
    // A commit that leaves the geometry alone (a saved sheet) keeps the data and its projection.
    const key=data?undefined:documentGeometryKey(doc);
    if(!data&&lastExactDrawing?.key===key){data=lastExactDrawing!.data;exactDrawings.set(doc,data);}
    if(!data){
      data=client.exact.run({operation:'drawing',document:doc,bodies:[]},signal).then(result=>{
        if(result.operation!=='drawing')throw new Error(t('The exact kernel returned an unexpected result.'));
        return {bodies:result.bodies,failures:result.failures};
      });
      const latest={key:key!,data};
      exactDrawings.set(doc,data);lastExactDrawing=latest;
      void data.catch(()=>{if(exactDrawings.get(doc)===data)exactDrawings.delete(doc);if(lastExactDrawing===latest)lastExactDrawing=undefined;});
    }
    return data;
  }
  const exactDrawingData=(doc:CadDocument)=>exactBrepData(doc).catch(error=>{throw new Error(t`Exact edges are unavailable: ${error instanceof Error?error.message:String(error)}`);});
  // Exact sections per document and cut (the cut faces of each body at each leg's plane).
  const exactSections=new WeakMap<CadDocument,Map<string,Promise<ExactSectionData>>>();
  function exactSectionData(doc:CadDocument,cut:AssemblyCut){
    const positions=[cut.position,...assemblyCutJogs(cut).map(jog=>jog.position)],key=cut.axis+':'+positions.join(',');
    let cache=exactSections.get(doc);
    if(!cache){cache=new Map();exactSections.set(doc,cache);}
    let data=cache.get(key);
    if(!data){
      if(cache.size>=8)cache.delete(cache.keys().next().value!);
      data=client.exact.run({operation:'section',document:doc,bodies:[],section:{axis:cut.axis,positions}}).then(result=>{
        if(result.operation!=='section')throw new Error(t('The exact kernel returned an unexpected result.'));
        return {axis:result.axis,positions:result.positions,bodies:result.bodies,failures:result.failures};
      });
      const saved=data,map=cache;
      map.set(key,saved);
      void saved.catch(()=>{if(map.get(key)===saved)map.delete(key);});
    }
    return data.catch(error=>{throw new Error(t`Exact edges are unavailable: ${error instanceof Error?error.message:String(error)}`);});
  }
  // Check for manufacturing (read-only): the exact data when asked for (no fallback in silence: a
  // body or a kernel that fails is checked on its mesh and the report says why), then the meshes
  // and the analysis in the geometry worker.
  const manufacturingHost:ManufacturingHost={
    async check(doc,{bodies,settings},signal){
      let exact:ExactDrawingData|undefined,exactUnavailable:string|undefined;
      if(settings.exact){
        try{exact=await exactBrepData(doc,signal);}
        catch(error){if(signal?.aborted)throw error;exactUnavailable=error instanceof Error?error.message:String(error);}
      }
      signal?.throwIfAborted();
      const kernel=`${exactKernelIdentity.id} · ${exactKernelIdentity.package} ${exactKernelIdentity.version}`;
      return client.checkManufacturing(doc,{settings,bodies:[...bodies],...(exact?{exact,kernel}:{}),...(exactUnavailable?{exactUnavailable}:{})},signal);
    },
  };
  const exactKernelLabel=()=>`${exactKernelIdentity.id} · ${exactKernelIdentity.package} ${exactKernelIdentity.version}`;
  // Materials and mass (read-only): volumes and overlaps from the meshes in the geometry worker;
  // exact volumes, when asked, from the exact worker, body by body where some have no B-rep.
  const materialsHost:MaterialsHost={
    async inspect(doc,{bodies,exact},signal){
      const measures=await client.materialMeasures(doc,signal);
      let volumes=measures.volumes;
      if(exact){
        const wanted=bodies.length?bodies:printableBodies(doc);
        const measured=new Map<string,number>(),reasons=new Map<string,string>();
        try{const result=await client.exact.run({operation:'measure',document:doc,bodies:[...wanted]},signal);if(result.operation==='measure')for(const b of result.bodies)measured.set(b.id,b.volume);}
        catch(error){
          if(signal?.aborted)throw error;
          for(const id of wanted){
            try{const result=await client.exact.run({operation:'measure',document:doc,bodies:[id]},signal);if(result.operation==='measure')measured.set(id,result.bodies[0].volume);}
            catch(inner){if(signal?.aborted)throw inner;reasons.set(id,t`no exact B-rep: ${inner instanceof Error?inner.message:String(inner)}`);}
          }
        }
        volumes=volumes.map(v=>measured.has(v.id)?{id:v.id,volumeMm3:measured.get(v.id)!,geometry:'exact' as const}:reasons.has(v.id)?{...v,reason:reasons.get(v.id)!}:v);
      }
      signal?.throwIfAborted();
      return inspectMaterials(doc,volumes,{bodies,...(measures.overlaps?{overlaps:measures.overlaps}:{}),kernel:exactKernelLabel()});
    },
  };
  // Surface blends (read-only): the exact drawing data (shared with drawings and the manufacturing
  // check), analysed in the geometry worker; bodies without an exact B-rep are listed as such.
  const blendsHost:SurfaceBlendHost&{marks?:boolean}={
    async inspect(doc,{bodies},signal){
      const exact=await exactBrepData(doc,signal);
      signal?.throwIfAborted();
      return client.inspectBlends({document:doc,exact,bodies:[...bodies],kernel:exactKernelLabel(),marks:!!blendsHost.marks},signal);
    },
  };
  async function stepEvidence(request:{file?:{name:string;bytes:Uint8Array};bodies:string[]},signal?:AbortSignal):Promise<StepEvidence>{
    const result=await client.exact.run({operation:'step-evidence',document:session.state.document,bodies:request.bodies,...(request.file?{step:request.file}:{})},signal);
    if(result.operation!=='step-evidence')throw new Error(t('The exact kernel returned an unexpected result.'));
    return result.evidence;
  }
  // Assemblies (Phase 6.4): bounds for planning exploded views and the mechanism check, both in
  // the geometry worker on the model as built now.
  // `section` in the terminal and the Section probe dialog: the meshes are cut in the geometry worker.
  const sectionHost:SectionProbeHost={probe:(doc,request,signal)=>client.probeSections(doc,request,signal)};
  // `sweep` and `diff` in the terminal, Parameter sweep and Compare revisions: measures in the geometry worker.
  // ldraw part, import ldraw and export ldraw in the terminal; a missing library is asked for (ldraw-panel.ts).
  const ldrawHost:LdrawHost={
    async part(request){const read=await readLdraw({part:request.part},{reference:!request.solid,...(request.nonCommercial?{nonCommercial:true}:{}),...(request.colour!==undefined?{colour:request.colour}:{}),...(request.at?{at:request.at}:{})},request.online);await client.evaluate(read.fragment);return {fragment:read.fragment,output:formatLdrawReport(read.report)};},
    async model(file,request){const read=await readLdraw({name:file.name,text:new TextDecoder().decode(file.bytes)},{...(request.split?{split:request.split}:{}),...(request.nonCommercial?{nonCommercial:true}:{})},request.online);await client.evaluate(read.fragment);return {fragment:read.fragment,output:formatLdrawReport(read.report)};},
    async export(document,bodies,request){const evaluated=(await client.evaluate(document)).bodies,file=await licencePanel.withConfirmation(confirmed=>exportDocumentLdraw(document,evaluated,bodies,{...request,...confirmed}));if(!file)throw new Error(t('Not exported: the licence allows non-commercial use only.'));return {file:{name:file.name,mime:file.mime,text:file.text},output:formatLdrawExport(file)};},
  };
  const measureHost:DesignMeasureHost={measure:(doc,request,signal)=>client.measureDesign(doc,request,signal)};
  const meshRepairHost:MeshRepairHost={repair:(mesh,settings,signal)=>client.repairMesh(mesh,settings,signal)};
  // Requirements kept in the model, in the side panel: checked after every change, never during a drag.
  // Printer profiles and fits by name, with test pieces (P28).
  const printerPanel=mountPrinterPanel(shell,session);
  const requirementsPanel=mountRequirementsPanel({session,measure:measureHost,exact:()=>exactEdits,idle:()=>whenIdle(),busy:()=>viewport.interacting,mark:ids=>viewport.markRequirementsBroken(ids)});
  const assemblyHost:AssemblyHost={
    async volumes(doc){const geometry=doc===session.state.document?await whenIdle():await client.evaluate(doc);return new Map(geometry.bodies.map(body=>[body.id,body.volume]));},
    async bounds(doc){const geometry=doc===session.state.document?await whenIdle():await client.evaluate(doc);return geometry.bodies.map(body=>({id:body.id,bounds:body.bounds}));},
    mechanism:(doc,settings,signal)=>client.checkMechanism(doc,settings,signal),
  };
  async function projectDrawingAssembly(sheets:readonly DrawingInputs[],options:{exact?:boolean;document?:CadDocument}={}){
    // `document`: a model other than the session's (a terminal script's trial copy); it is evaluated
    // on its own and stays valid whatever the session does meanwhile.
    const current=options.document??session.state.document,own=current!==session.state.document;
    const active=()=>!disposed&&(own||session.state.document===current);
    const built=own?await client.evaluate(current):await whenIdle();
    if(!active())return undefined;
    // A sheet drawn in an exploded view projects the bodies where the view puts them.
    const explode=sheets.find(sheet=>isAssemblyDrawingSource(sheet.source)&&sheet.explode)?.explode;
    const geometry=explode?explodedGeometry(built,current,explode.view,explode.factor):built;
    // Exact edges in an exploded view: the B-rep data moved by the same offsets as the meshes.
    const assembled=options.exact?await exactDrawingData(current):undefined;
    const exact=assembled&&explode?explodedExactDrawing(assembled,explodeOffsets(current,explode.view,explode.factor)):assembled;
    if(!active())return undefined;
    const projection=await assemblyProjection.project(geometry,exact);
    if(!active())return undefined;
    const sections:DrawnAssemblySection[]=[];
    for(const sheet of sheets){
      if(!isAssemblyDrawingSource(sheet.source)||!sheet.section)continue;
      try{
        const cut=resolveAssemblyCut(current,sheet.section);
        const key=assemblyCutKey(cut);
        let cache=assemblySections.get(geometry);
        if(!cache){cache=new Map();assemblySections.set(geometry,cache);}
        let result=cache.get(key);
        if(!result){
          if(cache.size>=8)cache.delete(cache.keys().next().value!);
          result=client.sliceAssembly(geometry,cut);
          cache.set(key,result);
          const saved=result;
          void saved.catch(()=>{if(cache.get(key)===saved)cache.delete(key);});
        }
        const sliced=await result;
        if(!active())return undefined;
        // Exact edges: the cut faces from the exact B-rep as well (bodies it cannot cut stay on the mesh slice).
        // (An exploded sheet cuts the moved meshes; its exact cut faces would sit where the bodies were.)
        sections.push(options.exact&&!explode?{...sliced,exact:await exactSectionData(current,cut)}:sliced);
        if(!active())return undefined;
      }catch(error){
        throw new Error(sheet.title+' · '+(error instanceof Error?error.message:String(error)));
      }
    }
    // A bend table (document version 70): each sheet-metal body laid flat on the exact kernel.
    const bends=sheets.some(sheet=>isAssemblyDrawingSource(sheet.source)&&sheet.bendTable)?await drawingBendTables(current,exactEdits):undefined;
    if(!active())return undefined;
    // A hole table (document version 108): the round walls of each body, from the exact kernel.
    const holes=sheets.some(sheet=>isAssemblyDrawingSource(sheet.source)&&sheet.holeTable)?await drawingHoleTables(current,exactEdits):undefined;
    if(!active())return undefined;
    return {...projection,sections,...(bends?{bends}:{}),...(holes?{holeTables:holes}:{})};
  }
  const explodedGeometries=new WeakMap<GeometryResult,Map<string,GeometryResult>>();
  function explodedGeometry(geometry:GeometryResult,doc:CadDocument,view:string,factor:number):GeometryResult{
    const key=`${view}|${factor}|${JSON.stringify(doc.assembly?.views?.find(v=>v.id===view)??null)}`;
    let cache=explodedGeometries.get(geometry);if(!cache){cache=new Map();explodedGeometries.set(geometry,cache);}
    const cached=cache.get(key);if(cached)return cached;
    const offsets=explodeOffsets(doc,view,factor);
    const result={...geometry,bodies:geometry.bodies.map(body=>{const d=offsets.get(body.id);if(!d)return body;const positions=new Float32Array(body.positions);for(let i=0;i<positions.length;i+=3){positions[i]+=d[0];positions[i+1]+=d[1];positions[i+2]+=d[2];}return {...body,positions,bounds:{min:body.bounds.min.map((v,k)=>v+d[k]),max:body.bounds.max.map((v,k)=>v+d[k])}};})};
    cache.set(key,result);return result;
  }
  const drawingPanel=mountDrawingPanel(shell,session,projectDrawingAssembly,options.onExport);
  // `datum` and `tolerance` in the terminal: the sheet laid out on the projection the dialog uses.
  // `drawing` lays out part sheets without a projection, and assembly sheets with the sheet's own choice of edges.
  const drawingHost=createDrawingGdtHost(async(doc,sheet)=>{
    if(!isAssemblyDrawingSource(sheet.source))return layoutDrawingPages(doc,sheet)[0];
    const projection=await projectDrawingAssembly([sheet],{exact:sheet.exactEdges===true,document:doc});
    if(!projection)throw new Error(t('The model changed while the sheet was laid out. Run the command again.'));
    return layoutDrawingPages(doc,sheet,projection)[0];
  });
  const modelSourcePanel=mountModelSourcePanel(shell,status,session,doc=>client.evaluate(doc),(recipe,name)=>createPresetDocument(recipe.preset,name,{recipe}));
  const codePanel=mountCodePanel(shell,session,doc=>client.evaluate(doc),async()=>{await whenIdle();viewport.frame();},options.onExport,()=>run(()=>modelSourcePanel.open()),{workspaceStorage:options.workspaceStorage,openKernelCad:source=>kcadPanel.open(source),exact:client.exact,withConfirmation:action=>licencePanel.withConfirmation(action),...(options.writeClipboard?{writeClipboard:options.writeClipboard}:{})});
  const licencePanel=mountLicencePanel(shell,session);
  // Building instructions (P35): steps by hand and the booklet, drawn in a worker of its own.
  const instructionsPanel=mountInstructionsPanel(shell,session,{
    booklet:(doc,bookletOptions,progress,signal)=>client.instructions(doc,bookletOptions,progress,signal),
    meshes:async()=>(await whenIdle()).bodies,
    save:async file=>{if(!options.onExport)throw new Error(t('This host has not provided file export'));await options.onExport(file);},
    withConfirmation:action=>licencePanel.withConfirmation(action),
    show:ids=>{session.select(ids);message.textContent=t`${ids.length} bodies of the step are selected.`;},
  });
  const deleteQuestion=mountDeleteQuestion(shell);
  // The flat pattern beside the model; a bend chosen in one is marked in the other.
  const flatPattern=mountFlatPatternPanel(main,{session,exact:()=>exactEdits,withConfirmation:licencePanel.withConfirmation,mark:(mark,problem)=>viewport.showFinding(mark,false,problem?PROBLEM_COLOUR:undefined),change:feature=>run(()=>changeFeature(feature)),say:text=>{message.textContent=text;},
    saveFile:async file=>{if(!options.onExport)throw new Error(t('This host has not provided file export'));await options.onExport({name:file.name,bytes:new TextEncoder().encode(file.text),mime:file.mime});}});
  function showInFlat(){const chosen=partSelection.choice;if(!flatPattern.visible||!chosen?.faces.length)return;flatPattern.select(sheetFeatureOf(session.state.document,chosen.parts.body,chosen.parts.faces[chosen.faces[0]].name));}
  // First steps (P20): three guided builds on the real tools, in a card over the view.
  const firstSteps=mountFirstStepsPanel({view:viewHost,session,exportModel:()=>void run(()=>executeCommand('export')),reveal(within){
    if(within==='properties'){if(getComputedStyle(inspector).display==='none')propertiesToggle.click();return;}
    if(within==='shapes')return;
    const name=within==='combine'?'Combine':within==='edit'?'Edit':'File',summary=[...shell.querySelectorAll<HTMLElement>('summary')].find(s=>s.getAttribute('aria-label')===t`${t(name)} menu`);
    if(summary&&!(summary.parentElement as HTMLDetailsElement).open)summary.click();
  }});
  // An agent's change is shown beside the model before it applies (P16).
  const agentReview=mountAgentReviewPanel({main,canvas:viewport.canvas,current:()=>whenIdle(),evaluate:doc=>client.evaluate(doc),triangles:()=>built?.triangles??0});
  // P21: what the user has selected, as stable names, and questions from the agent beside the model.
  const pickedNow=()=>{
    const c=partSelection.choice,parts=c?{body:c.parts.body,edges:c.edges.map(i=>{const e=c.parts.edges[i];return {number:e.number,...(e.reference?{reference:formatEdgeReference(e.reference)}:{})};}),faces:c.faces.map(i=>c.parts.faces[i].name)}:undefined;
    return describeSelection(session.state.document,session.state.selection,parts);
  };
  const agentAsk=mountAgentAskPanel({main,view:viewHost,canvas:viewport.canvas,session,picked:pickedNow,pickPoint:(onPoint,requireBody)=>{let active=true,cancel:(()=>void)|undefined;const arm=()=>{if(!active)return;cancel=requireBody?viewport.pickPoint(hit=>{if(!active)return;if(hit)onPoint({point:hit.point,objectId:hit.bodyId});if(active)arm();}):viewport.pickDraftPoint(pt=>{if(!active)return;if(pt)onPoint({point:pt});if(active)arm();},'XY');};arm();return ()=>{active=false;cancel?.();};},current:()=>whenIdle(),evaluate:doc=>client.evaluate(doc)});
  const livePanel=mountLivePanel(shell,session,{selection:pickedNow,ask:(question,signal)=>agentAsk.ask(question,signal),evaluate:doc=>client.evaluate(doc),busy:()=>!!shell.querySelector('dialog[open]:not(.live-dialog):not(.code-workspace)')||main.dataset.tool!==undefined,say:text=>{message.textContent=text;},review:request=>agentReview.review(request)});
  const kcadPanel=mountKcadPanel(shell,session,{evaluate:doc=>client.evaluate(doc),exact:client.exact,withConfirmation:licencePanel.withConfirmation,after:async()=>{await whenIdle();viewport.frame();},...(options.onExport?{onExport:options.onExport}:{}),...(options.workspaceStorage?{storage:options.workspaceStorage}:{}),openCadScript:language=>openCodeWorkspace(language),...(options.writeClipboard?{writeClipboard:options.writeClipboard}:{})});
  const openCodeWorkspace=(language?:CodeLanguage)=>codePanel.openWorkspace(session.state.selection.length===1&&session.state.document.nodes[session.state.selection[0]]?.kind==='code'?session.state.selection[0]:undefined,language);
  const terminalToggle=button('Terminal',()=>terminal.toggle(),status,'panel-toggle');
  terminalToggle.title=t('CAD terminal (Ctrl/⌘+`)');terminalToggle.setAttribute('aria-keyshortcuts','Control+Backquote Meta+Backquote');
  const terminal=mountTerminalPanel(shell,session,{executeEditorCommand:executeCommand,importLyl:()=>chooseLylImport(),ldraw:ldrawHost,pickLdrawFile:()=>pickLdraw(),openCodeWorkspace,storage:options.workspaceStorage,exact:exactEdits,manufacturing:manufacturingHost,materials:materialsHost,meshRepair:meshRepairHost,print:printHost,blends:blendsHost,assembly:assemblyHost,drawing:drawingHost,section:sectionHost,measure:measureHost,rollback:{enter:(stepRef)=>{const doc=session.state.document,node=doc.nodes[stepRef]??Object.values(doc.nodes).find(n=>n.name===stepRef);if(!node)throw new Error(t`Step not found: ${stepRef}`);const root=rootOfStep(doc,node.id);if(!root)throw new Error(t`Step not found on this body: ${stepRef}`);enterRollback(root,node.id);return t`Rolled back to ${node.name}.`;},leave:()=>{leaveRollback();return t('Back to the end.');}},saveFile:async file=>{if(!options.onExport)throw new Error(t('This host has not provided file export'));await options.onExport({name:file.name,bytes:new TextEncoder().encode(file.text),mime:file.mime});},pickStepFile:()=>pickExactStep(),pickIgesFile:()=>pickExactIges(),pickFreecadFile:()=>pickFreecad(),afterStepImport:ids=>afterExactImport(ids),pickPoint:(done,plane)=>viewport.pickDraftPoint(done,plane),focusCanvas:()=>viewport.canvas.focus({preventScroll:true}),onVisibilityChange:visible=>terminalToggle.setAttribute('aria-pressed',String(visible))});
  const codeButton=button('Code',()=>codePanel.open(session.state.selection.length===1&&session.state.document.nodes[session.state.selection[0]]?.kind==='code'?session.state.selection[0]:undefined),toolbar,'compact-icon');codeButton.title=t('Code an object');
  const parametersButton=button('Parameters',()=>parametersPanel.open(),toolbar,'compact-icon');parametersButton.title=t('Model parameters and formulas');
  // Overflow menu (…) for lesser-used model-wide tools and narrow-width toolbar overflow.
  toolGroup('More', 'more-tools');
  const moreMenu=menus.at(-1)!,moreOverflow=el('div','more-overflow'),moreOverflowSep=el('div','menu-separator');
  moreOverflowSep.setAttribute('role','separator');moreOverflowSep.hidden=true;
  toolParent.append(moreOverflow,moreOverflowSep);
  const printerButton=button('Printer',()=>printerPanel.toggle(),toolParent);printerButton.title=t('Printer and fits');
  const sliceMenuButton=button('Slice and print',()=>executeCommand('slice-print'),toolParent);sliceMenuButton.title=t('Slice to G-code with layer preview and send to a LAN printer');
  const slicerMenuButton=button('Open in slicer',()=>executeCommand('open-in-slicer'),toolParent);slicerMenuButton.title=t('Export 3MF and open it in Bambu Studio, OrcaSlicer, PrusaSlicer or Cura');
  if(options.headerContent){options.headerContent.classList.add('host-actions');designBar.append(options.headerContent);}
  toolGroup('Shapes', 'shapes-tools');
  const shapesButton = button('Shapes', () => picker.toggle(), toolParent, 'shape-library-toggle');
  const previewCache = new Map<string, string>(),presetBuilds=new Map<string,Promise<{document:CadDocument;geometry:GeometryResult}>>();
  function buildPreset(preset:ShapePreset,text:string,svg?:string,font?:import('@brickwright/cad-core').GeneratorRecipe['font']){const lettering=['text','name-tag','icon-tag','qr'].includes(preset.id),fitValue=isTestPiece(preset.id)?testPieceCentre(preset.id,session.state.document):undefined,key=JSON.stringify([preset.id,lettering?text:'',lettering?svg:'',lettering?font:'',fitValue]);let pending=presetBuilds.get(key);if(!pending){const doc=createPresetDocument(preset.id,text,{svg,font,...(fitValue===undefined?{}:{fitValue})});pending=client.evaluate(doc).then(geometry=>({document:doc,geometry}));presetBuilds.set(key,pending);if(presetBuilds.size>80)presetBuilds.delete(presetBuilds.keys().next().value!);void pending.catch(()=>{if(presetBuilds.get(key)===pending)presetBuilds.delete(key);});}return pending;}
  let placing:{name:string;projectId:string;revision:number;selection:string[];ready:Promise<{document:CadDocument;geometry:GeometryResult}>;point?:PlacementPointer;dropping:boolean;role:'solid'|'hole'}|undefined;
  function cancelShapePlacement(){const prior=placing;if(!prior)return;placing=undefined;viewport.cancelPlacement();if(session.state.document.id===prior.projectId&&session.state.revision===prior.revision&&!session.state.selection.length)session.select(prior.selection);}
  function beginShapePlacement(preset:ShapePreset,text:string,svg:string|undefined,font:import('@brickwright/cad-core').GeneratorRecipe['font'],point?:PlacementPointer){cancelShapePlacement();try{const pending=buildPreset(preset,text,svg,font),active={name:t(preset.name),projectId:session.state.document.id,revision:session.state.revision,selection:[...session.state.selection],ready:Promise.all([pending,whenIdle()]).then(([built])=>built),point,dropping:false,role:'solid' as const};placing=active;viewport.beginPlacement();session.select([]);if(point)viewport.movePlacement(point);void active.ready.then(({geometry})=>{if(placing!==active||disposed)return;viewport.setPlacementGeometry(geometry);if(active.point)viewport.movePlacement(active.point);}).catch(error=>{if(placing===active){cancelShapePlacement();report(error);}});}catch(error){report(error);}}
  function moveShapePlacement(point:PlacementPointer){if(!placing)return;placing.point=point;viewport.movePlacement(point);}
  async function dropShapePlacement(point:PlacementPointer):Promise<boolean>{const active=placing;if(!active||active.dropping)return false;active.dropping=true;active.point=point;try{const built=await active.ready;if(disposed||placing!==active)return false;if(session.state.document.id!==active.projectId||session.state.revision!==active.revision){cancelShapePlacement();return false;}const pose=viewport.movePlacement(point);if(!pose){cancelShapePlacement();return false;}const fragment=placeFragment(built.document,pose);if(active.role==='hole'){fragment.version=7;for(const id of fragment.roots)fragment.nodes[id].role='hole';}await client.evaluate(fragment);if(disposed||placing!==active)return false;if(session.state.document.id!==active.projectId||session.state.revision!==active.revision){cancelShapePlacement();return false;}placing=undefined;viewport.cancelPlacement();session.insert(fragment,[0,0,0],{mergeParameters:true,label:'Place shape'});await whenIdle();picker.placed(active.name);viewport.canvas.focus({preventScroll:true});return true;}catch(error){if(placing===active)cancelShapePlacement();throw error;}}
  viewport.setPlacementHandlers(point=>{void dropShapePlacement(point).catch(report);},cancelShapePlacement);
  const picker = mountShapePicker(main, shapesButton, async (preset, text, svg, font) => {
    const projectId=session.state.document.id,wasEmpty=!session.state.document.roots.length;const {document:doc,geometry:result}=await buildPreset(preset,text,svg,font);
    if(disposed)return;if(session.state.document.id!==projectId)throw new Error(t('Shape insertion was canceled because a different model was opened'));
    const minZ=Math.min(...result.bodies.map(body=>body.bounds.min[2]));session.insert(doc,[session.state.document.roots.length*12,0,-minZ],{mergeParameters:true});await whenIdle();if(wasEmpty)viewport.frame();
  },report,(preset,wanted)=>{
    // Thumbnails are drawn on this thread, one per task and only for cards still shown: a search
    // or a click on a card must not wait behind thumbnails of cards it has just replaced.
    const cached=previewCache.get(preset.id);if(cached)return Promise.resolve(cached);
    return buildPreset(preset,'ABC').then(async built=>{await new Promise(resolve=>setTimeout(resolve,0));const done=previewCache.get(preset.id);if(done)return done;if(disposed||!wanted())throw new Error('Thumbnail no longer shown');const url=evaluatedPreview(built.geometry.bodies);previewCache.set(preset.id,url);return url;});
  },{excludedIds:options.presetProjects?.items.map(item=>item.id),layout:options.shapeBrowserLayout,onLayoutChange:options.onShapeBrowserLayoutChange,placement:{begin:beginShapePlacement,move:moveShapePlacement,drop:dropShapePlacement,cancel:cancelShapePlacement}});

  const add = (shape: Primitive) => {
    const transform = identityTransform(); const height = shape.kind === 'box' ? shape.size[2] : shape.kind === 'cylinder' ? shape.height : shape.radius * 2;
    transform.position = [session.state.document.roots.length * 12, 0, height / 2]; session.add(shape, { transform });
  };
  toolGroup('Combine');
  const opButtons = (['union', 'subtract', 'intersect'] as const).map(operation => {
    const b = button(operation[0].toUpperCase() + operation.slice(1), () => session.combine(operation));
    b.title = operation === 'subtract' ? t('First selected body is the base. Later selected bodies cut it.') : t(operation === 'union' ? 'Union solids and subtract holes' : 'Intersect'); return b;
  });
  toolGroup('Transform');
  const modeButtons = (['select', 'translate', 'rotate', 'scale'] as const).map((m, i) => {
    const b = button(['Select', 'Move', 'Rotate', 'Scale'][i], () => setMode(m)); b.title = t(['Select and drag (V / Esc)', 'Move (W)', 'Rotate (E)', 'Scale (R)'][i]); return b;
  });
  const dropButton = button('Drop to workplane', () => viewport.dropSelection());
  const surfaceSnapButton=button('Snap to surfaces',()=>setSurfaceSnap(!viewport.surfaceSnap),toolbar,'compact-icon');surfaceSnapButton.title=t('Snap to surfaces (C) · Alt-drag temporarily bypasses');surfaceSnapButton.setAttribute('aria-pressed',String(viewport.surfaceSnap));surfaceSnapButton.classList.toggle('active',viewport.surfaceSnap);
  function setSurfaceSnap(value:boolean){viewport.setSurfaceSnap(value);surfaceSnapButton.setAttribute('aria-pressed',String(value));surfaceSnapButton.classList.toggle('active',value);options.onSurfaceSnapChange?.(value);}
  const readout=mountTransformReadout(viewHost,session,report,visible=>{numbersToggle.checked=visible;viewport.setReadoutVisible(visible);options.onTransformReadoutChange?.(visible);});
  const numbersLabel=el('label','numbers-toggle','XYZ');numbersLabel.title=t('Show axis values in Move/Rotate and while dragging');const numbersToggle=el('input');numbersToggle.type='checkbox';numbersToggle.setAttribute('aria-label',t('Show on-canvas parameters'));numbersToggle.onchange=()=>readout.setVisible(numbersToggle.checked);numbersLabel.prepend(numbersToggle);
  readout.setVisible(options.showTransformReadout??false);
  viewport.setTransformPreviewListener(preview=>{readout.update(preview);if(preview.bounds)for(const [i,axis] of (['X','Y','Z'] as const).entries()){const input=inspectorSizeInputs[axis];if(input)input.value=String(Number((preview.bounds.max[i]-preview.bounds.min[i]).toFixed(3)));}const pose=preview.poses[0]?.transform;if(!pose)return;for(const key of ['position','rotation','scale'] as const){const inputs=inspectorTransformInputs[key];for(let i=0;i<3;i++){const input=inputs[i];if(input){input.readOnly=preview.dragging;if(shadow.activeElement!==input||preview.dragging)input.value=String(Number(pose[key][i].toFixed(5)));}}}});
  const planeBar = el('div', 'plane-bar'); planeBar.append(el('span', 'plate-size', t('400 × 400 mm workplane')));
  const gridLabel = el('label','grid-control');gridLabel.title=t('Snap Grid'); const gridSelect = el('select'); gridSelect.setAttribute('aria-label',t('Grid spacing'));gridSelect.title=t('Snap Grid');
  for (const n of [0, 0.1, 1, 5, 10]) { const o = el('option', '', n === 0 ? t('Off') : `${n} mm`); o.value = String(n); gridSelect.append(o); } gridSelect.value = '1';
  gridSelect.addEventListener('change', () => { grid = Number(gridSelect.value); viewport.setGrid(grid); }); gridLabel.append(gridSelect); const fineLabel=el('label','numbers-toggle',t('Fine')),fineToggle=el('input');fineToggle.type='checkbox';fineToggle.setAttribute('aria-label',t('Fine adjustments'));fineLabel.title=t('Fine adjustments: Shift for move/rotate; Ctrl/⌘ for resize. Shift resizes proportionally; Alt resizes about the center.');fineToggle.onchange=()=>viewport.setFine(fineToggle.checked);fineLabel.prepend(fineToggle);planeBar.append(numbersLabel,fineLabel,gridLabel); viewHost.append(planeBar);
  const hiddenChip=iconButton('Hidden in the view',t('Show all'),()=>{showAllBodies(session.state.document);visibilityChanged();viewport.canvas.focus({preventScroll:true});},'hidden-chip'),hiddenCount=el('span');hiddenChip.classList.remove('icon-button');hiddenChip.append(hiddenCount);hiddenChip.hidden=true;
  const undoButton = button('Undo', undoStep,toolbar,'compact-icon'); const redoButton = button('Redo', redoStep,toolbar,'compact-icon');undoButton.classList.add('toolbar-undo');redoButton.classList.add('toolbar-redo');
  // The toolbar's File and Edit dropdowns are rendered from the editor's menu (editor-menu.ts), so
  // they list what a host's menus list; each item runs executeCommand.
  const menuButtons=new Map<CadCommand,HTMLButtonElement>();
  const menuOmit=options.presetProjects?new Set<CadCommand>():new Set<CadCommand>(['robot-projects']);
  function renderToolbarMenu(menu:EditorToolbarMenu){
    let last:string|undefined;
    for(const item of editorToolbarMenu(menu,menuOmit)){
      const group=`${item.section}:${item.group}`;
      if(last!==undefined&&group!==last){const rule=el('div','menu-separator');rule.setAttribute('role','separator');toolParent.append(rule);}
      last=group;
      const b=button(item.short??item.label,()=>executeCommand(item.command));
      if(item.hint)b.title=t(item.hint);
      b.dataset.command=item.command;
      menuButtons.set(item.command,b);
    }
  }
  const menuButton=(command:CadCommand)=>menuButtons.get(command)!;
  toolGroup('Edit');
  renderToolbarMenu('edit');
  const mirrorButton=menuButton('mirror'),patternButton=menuButton('pattern'),splitButton=menuButton('split-body'),toolButtons=(['round-edges','bevel-edges','tilt-faces','hollow-body','defeature-faces','offset-faces','offset-pull','move-faces','replace-face','dome-faces','split-face','sketch-on-face','script-number','flange','hem-sheet','bend-sheet','cut-out-sheet'] as const).map(menuButton);
  const cutButton=menuButton('cut'),copyButton=menuButton('copy'),duplicateButton=menuButton('duplicate'),deleteButton=menuButton('delete');
  // Copy, paste, duplicate and delete keep their place in the bar at every width, grey while nothing is selected; rarer tools make room.
  const contextActions=el('div','context-actions');contextActions.setAttribute('role','group');contextActions.setAttribute('aria-label',t('Selection actions'));undoButton.before(contextActions);
  const selectionActions=(['Copy','Paste','Duplicate','Delete'] as const).map(label=>{const control=button(label,()=>executeCommand(label.toLowerCase() as CadCommand),contextActions,'compact-icon');control.dataset.action=label.toLowerCase();return control;});
  // Buttons that gracefully overflow into the More (…) dropdown when the toolbar is narrow
  // (least frequently needed first, restored in original order when space returns).
  const overflowEntries=([parametersButton,paletteButton,simulateButton,codeButton,surfaceSnapButton,dropButton,sketchButton].filter((b):b is HTMLButtonElement=>!!b)).map(item=>{
    const anchor=document.createComment('toolbar-anchor');
    item.before(anchor);
    return {item,anchor};
  });
  const updateToolbarLayout=()=>{
    const ribbon=options.toolbarContent;
    if(ribbon){
      ribbon.removeAttribute('data-cad-ribbon-compact');
      ribbon.toggleAttribute('data-cad-ribbon-compact',toolbar.scrollWidth>toolbar.clientWidth+1);
    }
    for(const {item,anchor} of overflowEntries){
      if(item.parentElement!==toolbar)anchor.after(item);
    }
    moreOverflowSep.hidden=true;
    if(toolbar.clientWidth>0){
      for(const {item} of overflowEntries){
        if(toolbar.scrollWidth<=toolbar.clientWidth+1)break;
        moreOverflow.append(item);
      }
    }
    const overflowCount=moreOverflow.childElementCount;
    moreOverflowSep.hidden=overflowCount===0;
    moreMenu.dataset.overflowCount=String(overflowCount);
    toolbar.toggleAttribute('data-scrolls',toolbar.scrollWidth>toolbar.clientWidth+1);
    menus.forEach(menu=>{if(menu.open)positionMenu(menu);});
  };
  const toolbarResize=new ResizeObserver(updateToolbarLayout);toolbarResize.observe(toolbar);
  if(options.toolbarContent)toolbarResize.observe(options.toolbarContent);
  toolGroup('File', 'file-tools');
  renderToolbarMenu('file');
  // Host-specific File items after the shared ones.
  {const rule=el('div','menu-separator');rule.setAttribute('role','separator');toolParent.append(rule);}
  if(options.embedded)button('Model library',()=>openModelLibrary(),toolbar,'compact-icon').style.order='-1';
  button('Model source',()=>modelSourcePanel.toggle());
  if(projectsControl){projectsControl.textContent=t('Projects');toolParent.append(projectsControl);}
  if(iterationControl)button('History…',()=>{if(getComputedStyle(tree).display==='none')togglePanel(tree,partsToggle);iterationControl.focus();});
  async function newProject(){if(!options.requestNew||await options.requestNew())session.load(createDocument());}
  const input = el('input'); input.type = 'file'; input.setAttribute('aria-label',t('Open CAD project or geometry')); input.hidden = true; shell.append(input);
  async function chooseOpen(){if(options.requestOpen){const file=await options.requestOpen();if(file)await openFile(file.name,file.bytes);}else input.click();}
  input.accept='.bcad,.bcadhistory,.json,.stl,.obj,.ply,.3mf,.step,.stp';input.addEventListener('change', () => { const file = input.files?.[0]; input.value = ''; if (file) run(async () => { if (file.size > 64 * 1024 * 1024) throw new Error(t('Project exceeds 64 MiB')); await openFile(file.name, new Uint8Array(await file.arrayBuffer())); }); });
  const save = menuButton('save'); save.classList.add('primary'); const canSave = !!options.onExport||!!options.saveProject; save.disabled = !canSave;
  const projectActions=el('div','project-actions');projectActions.setAttribute('role','group');projectActions.setAttribute('aria-label',t('Project actions'));
  projectActions.hidden=options.embedded===true;
  const quickAction=(icon:string,label:string,action:()=>unknown)=>{const control=button(icon,action,projectActions,'project-action');control.setAttribute('aria-label',t(label));control.title=t(label);return control;};
  quickAction('New','New project',newProject);quickAction('Open','Open project',chooseOpen);
  const quickSave=quickAction('Save project','Save project file',()=>deliver('bcad'));quickSave.disabled=save.disabled;quickSave.title=t('Save a portable project file, including history. Your working project autosaves.');
  designBar.insertBefore(projectActions,toolbar);
  const importInput=el('input');importInput.type='file';importInput.accept='.stl,.obj,.ply,.3mf,.step,.stp';importInput.hidden=true;importInput.setAttribute('aria-label',t('Import mesh or STEP geometry (STL, OBJ, PLY, 3MF, STEP)'));shell.append(importInput);
  importInput.onchange=()=>{const file=importInput.files?.[0];importInput.value='';if(file)run(async()=>{if(file.size>16*1024*1024)throw new Error(t('Geometry file exceeds 16 MiB'));await importFile(file.name,new Uint8Array(await file.arrayBuffer()));});};
  const kcadInput=el('input');kcadInput.type='file';kcadInput.accept='.ts,.js';kcadInput.hidden=true;kcadInput.setAttribute('aria-label',t('Import kernelCAD script'));shell.append(kcadInput);
  kcadInput.onchange=()=>{const file=kcadInput.files?.[0];kcadInput.value='';if(file)run(async()=>{if(file.size>64*1024)throw new Error(t('kernelCAD source exceeds 64 KiB'));if(!isKernelCADFileName(file.name))throw new Error(t('Choose a .kcad.ts or .kcad.js file'));await importFile(file.name,new Uint8Array(await file.arrayBuffer()));});};
  async function chooseKcadImport(){if(options.requestImport){const file=await options.requestImport({accept:'.ts,.js',purpose:'kcad-script'});if(file){if(!isKernelCADFileName(file.name))throw new Error(t('Choose a .kcad.ts or .kcad.js file'));await importFile(file.name,file.bytes);}}else kcadInput.click();}
  async function chooseImport(){if(options.requestImport){const file=await options.requestImport();if(file)await importFile(file.name,file.bytes);}else importInput.click();}
  // STEP as exact bodies: the B-rep is kept (exact export, measures, fillet, chamfer, shell), read
  // by the lazily loaded exact kernel. The importer above keeps STEP as reference surface meshes.
  const exactStepInput=el('input');exactStepInput.type='file';exactStepInput.accept='.step,.stp';exactStepInput.hidden=true;exactStepInput.setAttribute('aria-label',t('Import STEP as exact bodies'));shell.append(exactStepInput);
  let exactStepChoice:((file:{name:string;bytes:Uint8Array}|undefined)=>void)|undefined;
  exactStepInput.onchange=()=>{const file=exactStepInput.files?.[0];exactStepInput.value='';const done=exactStepChoice;exactStepChoice=undefined;if(!done)return;if(!file){done(undefined);return;}
    if(file.size>MAX_STEP_IMPORT_BYTES){done(undefined);run(()=>{throw new Error(t`The STEP file is larger than ${MAX_STEP_IMPORT_BYTES/1048576} MiB.`);});return;}
    void file.arrayBuffer().then(buffer=>done({name:file.name,bytes:new Uint8Array(buffer)}),()=>done(undefined));};
  exactStepInput.addEventListener('cancel',()=>{const done=exactStepChoice;exactStepChoice=undefined;done?.(undefined);});
  async function pickExactStep():Promise<{name:string;bytes:Uint8Array}|undefined>{
    if(options.requestImport){const file=await options.requestImport({accept:'.step,.stp',purpose:'exact-step'});if(file&&!/\.(step|stp)$/i.test(file.name))throw new Error(t('Import STEP accepts .step and .stp files.'));return file??undefined;}
    exactStepChoice?.(undefined);
    return new Promise(resolve=>{exactStepChoice=resolve;exactStepInput.click();});
  }
  // IGES as exact bodies: the exact host's clean-room IGES reader hands the kernel STEP, so the
  // bodies are stored like imported STEP bodies.
  const exactIgesInput=el('input');exactIgesInput.type='file';exactIgesInput.accept='.igs,.iges';exactIgesInput.hidden=true;exactIgesInput.setAttribute('aria-label',t('Import IGES as exact bodies'));shell.append(exactIgesInput);
  let exactIgesChoice:((file:{name:string;bytes:Uint8Array}|undefined)=>void)|undefined;
  exactIgesInput.onchange=()=>{const file=exactIgesInput.files?.[0];exactIgesInput.value='';const done=exactIgesChoice;exactIgesChoice=undefined;if(!done)return;if(!file){done(undefined);return;}
    if(file.size>MAX_STEP_IMPORT_BYTES){done(undefined);run(()=>{throw new Error(t`The IGES file is larger than ${MAX_STEP_IMPORT_BYTES/1048576} MiB.`);});return;}
    void file.arrayBuffer().then(buffer=>done({name:file.name,bytes:new Uint8Array(buffer)}),()=>done(undefined));};
  exactIgesInput.addEventListener('cancel',()=>{const done=exactIgesChoice;exactIgesChoice=undefined;done?.(undefined);});
  async function pickExactIges():Promise<{name:string;bytes:Uint8Array}|undefined>{
    if(options.requestImport){const file=await options.requestImport({accept:'.igs,.iges',purpose:'exact-iges'});if(file&&!/\.(igs|iges)$/i.test(file.name))throw new Error(t('Import IGES accepts .igs and .iges files.'));return file??undefined;}
    exactIgesChoice?.(undefined);
    return new Promise(resolve=>{exactIgesChoice=resolve;exactIgesInput.click();});
  }
  async function importExactIges(){
    const file=await pickExactIges();if(!file)return;
    message.textContent=t('Reading the IGES file on the exact kernel…');
    const done=await runIgesImport(session,exactEdits,file);
    message.textContent=done.output.split('\n')[0];
    await afterExactImport(done.ids);
  }
  // FreeCAD documents (.FCStd): bodies, replayed PartDesign steps and parameters, read on the exact kernel.
  const freecadInput=el('input');freecadInput.type='file';freecadInput.accept='.FCStd,.fcstd';freecadInput.hidden=true;freecadInput.setAttribute('aria-label',t('Import FreeCAD file'));shell.append(freecadInput);
  let freecadChoice:((file:{name:string;bytes:Uint8Array}|undefined)=>void)|undefined;
  freecadInput.onchange=()=>{const file=freecadInput.files?.[0];freecadInput.value='';const done=freecadChoice;freecadChoice=undefined;if(!done)return;if(!file){done(undefined);return;}
    if(file.size>MAX_FREECAD_IMPORT_BYTES){done(undefined);run(()=>{throw new Error(t`The FreeCAD file is larger than ${MAX_FREECAD_IMPORT_BYTES/1048576} MiB.`);});return;}
    void file.arrayBuffer().then(buffer=>done({name:file.name,bytes:new Uint8Array(buffer)}),()=>done(undefined));};
  freecadInput.addEventListener('cancel',()=>{const done=freecadChoice;freecadChoice=undefined;done?.(undefined);});
  async function pickFreecad():Promise<{name:string;bytes:Uint8Array}|undefined>{
    if(options.requestImport){const file=await options.requestImport({accept:'.FCStd,.fcstd',purpose:'freecad'});if(file&&!/\.fcstd$/i.test(file.name))throw new Error(t('Import FreeCAD file accepts .FCStd files.'));return file??undefined;}
    freecadChoice?.(undefined);
    return new Promise(resolve=>{freecadChoice=resolve;freecadInput.click();});
  }
  async function importFreecad(){
    const file=await pickFreecad();if(!file)return;
    message.textContent=t('Reading the FreeCAD file on the exact kernel…');
    const done=await runFreecadImport(session,exactEdits,file);
    message.textContent=done.output.split('\n')[0];
    await afterExactImport(done.ids);
  }
  // Layerling projects (.lyl): the current state's objects in one step, at their own place. The
  // device's limits follow the exact limits: tablet unless the host chose desktop ones.
  const lylLimits=resolveExactLimits(options.exactLimits).maxStepImportBytes>4*1048576?LYL_LIMITS_DESKTOP:LYL_LIMITS_TABLET;
  const lylInput=el('input');lylInput.type='file';lylInput.accept='.lyl,.skf';lylInput.hidden=true;lylInput.setAttribute('aria-label',t('Import layerling project'));shell.append(lylInput);
  let lylChoice:((file:{name:string;bytes:Uint8Array}|undefined)=>void)|undefined;
  lylInput.onchange=()=>{const file=lylInput.files?.[0];lylInput.value='';const done=lylChoice;lylChoice=undefined;if(!done)return;if(!file){done(undefined);return;}
    if(file.size>lylLimits.maxFileBytes){done(undefined);run(()=>{throw new Error(t`The .lyl file is larger than ${Math.floor(lylLimits.maxFileBytes/1048576)} MiB.`);});return;}
    void file.arrayBuffer().then(buffer=>done({name:file.name,bytes:new Uint8Array(buffer)}),()=>done(undefined));};
  lylInput.addEventListener('cancel',()=>{const done=lylChoice;lylChoice=undefined;done?.(undefined);});
  async function pickLyl():Promise<{name:string;bytes:Uint8Array}|undefined>{
    if(options.requestImport){const file=await options.requestImport({accept:'.lyl,.skf',purpose:'lyl-project'});if(file&&!/\.(lyl|skf)$/i.test(file.name))throw new Error(t('Import layerling project accepts .lyl and .skf files.'));return file??undefined;}
    lylChoice?.(undefined);
    return new Promise(resolve=>{lylChoice=resolve;lylInput.click();});
  }
  /** Chooses and imports a layerling project; returns the import report (undefined: cancelled). */
  async function chooseLylImport():Promise<string|undefined>{
    const file=await pickLyl();if(!file)return undefined;
    const expected=session.state.revision,{fragment,report}=lylImport(file.name,file.bytes,{limits:lylLimits,generated:(recipe,title)=>createPresetDocument(recipe.preset,title,{recipe})});
    await client.evaluate(fragment);
    if(disposed)return undefined;
    if(session.state.revision!==expected)throw new Error(t('The model changed while importing. Try importing again.'));
    const before=new Set(session.state.document.roots);
    session.insert(fragment,[0,0,0],{label:'Import layerling project',keepSuppressed:true});
    const output=formatLylReport(report);
    // The finished build writes the status line too: the report comes after it.
    await afterExactImport(session.state.document.roots.filter(id=>!before.has(id)));message.textContent=output.split('\n').join(' ');
    return output;
  }
  const kicadInput=el('input');kicadInput.type='file';kicadInput.accept='.kicad_pcb';kicadInput.hidden=true;kicadInput.setAttribute('aria-label',t('Import KiCad board'));shell.append(kicadInput);
  let kicadChoice:((file:{name:string;bytes:Uint8Array}|undefined)=>void)|undefined;
  kicadInput.onchange=()=>{const file=kicadInput.files?.[0];kicadInput.value='';const done=kicadChoice;kicadChoice=undefined;if(!done)return;if(!file){done(undefined);return;}
    if(file.size>16*1024*1024){done(undefined);run(()=>{throw new Error(t('The KiCad PCB file exceeds the 16 MiB limit.'));});return;}
    void file.arrayBuffer().then(buffer=>done({name:file.name,bytes:new Uint8Array(buffer)}),()=>done(undefined));};
  kicadInput.addEventListener('cancel',()=>{const done=kicadChoice;kicadChoice=undefined;done?.(undefined);});
  async function pickKicad():Promise<{name:string;bytes:Uint8Array}|undefined>{
    if(options.requestImport){const file=await options.requestImport({accept:'.kicad_pcb',purpose:'kicad-pcb'});if(file&&!/\.kicad_pcb$/i.test(file.name))throw new Error(t('Import KiCad board accepts .kicad_pcb files.'));return file??undefined;}
    kicadChoice?.(undefined);
    return new Promise(resolve=>{kicadChoice=resolve;kicadInput.click();});
  }
  async function chooseKicadImport():Promise<string|undefined>{
    const file=await pickKicad();if(!file)return undefined;
    const expected=session.state.revision,{fragment,report}=kicadImport(file.name,file.bytes);
    await client.evaluate(fragment);
    if(disposed)return undefined;
    if(session.state.revision!==expected)throw new Error(t('The model changed while importing. Try importing again.'));
    const before=new Set(session.state.document.roots);
    session.insert(fragment,[0,0,0],{label:'Import KiCad board',keepSuppressed:true});
    const output=formatKicadReport(report);
    await afterExactImport(session.state.document.roots.filter(id=>!before.has(id)));message.textContent=output.split('\n').join(' ');
    return output;
  }
  // LDraw models and library parts (ldraw-panel.ts holds the library): meshes in one step, refused
  // whole when a file is missing. A model that needs no library files never asks for one.
  const ldrawLimits=lylLimits===LYL_LIMITS_DESKTOP?LDRAW_LIMITS_DESKTOP:LDRAW_LIMITS_TABLET;
  const ldrawPanel=mountLdrawPanel(shell,{insert:async choice=>insertLdrawRead(await readLdraw({part:choice.part},{reference:!choice.solid}),LDRAW_PART_LABEL)});
  const ldrawInput=el('input');ldrawInput.type='file';ldrawInput.accept='.ldr,.mpd,.dat';ldrawInput.hidden=true;ldrawInput.setAttribute('aria-label',t('Import LDraw model'));shell.append(ldrawInput);
  let ldrawChoice:((file:{name:string;bytes:Uint8Array}|undefined)=>void)|undefined;
  ldrawInput.onchange=()=>{const file=ldrawInput.files?.[0];ldrawInput.value='';const done=ldrawChoice;ldrawChoice=undefined;if(!done)return;if(!file){done(undefined);return;}
    if(file.size>ldrawLimits.maxModelBytes){done(undefined);run(()=>{throw new Error(t`The LDraw model is larger than ${Math.floor(ldrawLimits.maxModelBytes/1048576)} MiB.`);});return;}
    void file.arrayBuffer().then(buffer=>done({name:file.name,bytes:new Uint8Array(buffer)}),()=>done(undefined));};
  ldrawInput.addEventListener('cancel',()=>{const done=ldrawChoice;ldrawChoice=undefined;done?.(undefined);});
  async function pickLdraw():Promise<{name:string;bytes:Uint8Array}|undefined>{
    const file=options.requestImport?await options.requestImport({accept:'.ldr,.mpd,.dat',purpose:'ldraw-model'})??undefined:(ldrawChoice?.(undefined),await new Promise<{name:string;bytes:Uint8Array}|undefined>(resolve=>{ldrawChoice=resolve;ldrawInput.click();}));
    if(file&&!/\.(ldr|mpd|dat)$/i.test(file.name))throw new Error(t('Import LDraw model accepts .ldr, .mpd and .dat files.'));
    return file;
  }
  async function readLdraw(input:LdrawInput,settings:LdrawImportOptions,online=false){
    const read=async(library:typeof ldrawPanel.library)=>{
      const done=await licencePanel.withConfirmation(confirmed=>ldrawImport(library,input,{...settings,...confirmed,limits:ldrawLimits}));
      if(!done)throw new Error(t('Not imported: the licence allows non-commercial use only.'));
      return done;
    };
    if(online)return read(await ldrawPanel.online());
    try{return await read(ldrawPanel.library);}
    catch(error){
      if(!(error instanceof LdrawMissingError)||error.hadLibrary)throw error;
      const library=await ldrawPanel.require(error.message);if(!library||disposed)throw error;
      return read(library);
    }
  }
  async function insertLdrawRead(read:Awaited<ReturnType<typeof ldrawImport>>,label:typeof LDRAW_MODEL_LABEL|typeof LDRAW_PART_LABEL){
    const expected=session.state.revision;await client.evaluate(read.fragment);
    if(disposed)throw new Error(t('Editor was disposed'));
    if(session.state.revision!==expected)throw new Error(t('The model changed while importing. Try importing again.'));
    const ids=insertLdraw(session,read.fragment,label),output=formatLdrawReport(read.report);
    // The finished build writes the status line too: the report comes after it.
    await whenIdle();session.select(ids);viewport.frame(undefined,true);message.textContent=label===LDRAW_PART_LABEL?output.split('\n')[0]:output.split('\n').join(' ');
    return output;
  }
  async function importLdraw(){
    const file=await pickLdraw();if(!file)return;
    await insertLdrawRead(await readLdraw({name:file.name,text:new TextDecoder().decode(file.bytes)},{}),LDRAW_MODEL_LABEL);
    viewport.canvas.focus({preventScroll:true});
  }
  async function afterExactImport(ids:readonly string[]){await whenIdle();session.select([...ids]);viewport.frame(undefined,true);viewport.canvas.focus({preventScroll:true});}
  // File › Import STEP: after the file is chosen, a dialog offers to recognise features (P36); with that, it
  // lists what was recognised in each body and leads to the parameters that edit it.
  const stepDialog=el('dialog','export-dialog printability-dialog step-import-dialog');stepDialog.setAttribute('aria-label',t('Import STEP file'));
  const stepTitle=el('h2','',t('Import STEP file')),stepFile=el('p','step-import-file');
  const stepOption=el('label','step-import-option'),stepCheck=el('input');stepCheck.type='checkbox';stepCheck.setAttribute('aria-label',t('Recognise features'));
  stepOption.append(stepCheck,el('span','',t('Recognise features')));
  // What recognising does is the option's tooltip.
  const stepHint=el('p');stepOption.title=t('Holes, pockets, bosses, cut-outs, fillets and chamfers of prismatic parts become editable features with parameters, where the rebuilt part is the same solid as the imported one. Everything else stays the imported shape, named.');
  const stepResults=el('ul','step-import-results');stepResults.setAttribute('aria-label',t('Recognised features'));stepResults.hidden=true;
  const stepActions=el('footer');
  let stepChoice:((features:boolean|undefined)=>void)|undefined;
  const stepCancel=button('Cancel',()=>{const done=stepChoice;stepChoice=undefined;stepDialog.close();done?.(undefined);},stepActions);
  const stepParameters=button('Parameters…',()=>{stepDialog.close();void executeCommand('parameters');},stepActions);stepParameters.hidden=true;
  const stepRun=button('Import',()=>{const done=stepChoice;stepChoice=undefined;done?.(stepCheck.checked);},stepActions,'primary');
  stepDialog.append(stepTitle,stepFile,stepOption,stepHint,stepResults,stepActions);
  stepDialog.addEventListener('cancel',()=>{const done=stepChoice;stepChoice=undefined;done?.(undefined);});
  stepDialog.addEventListener('keydown',event=>event.stopPropagation());shell.append(stepDialog);
  const relabel=(b:HTMLButtonElement,label:string)=>{const text=t(label);b.querySelector('span:last-child')!.textContent=text;b.title=text;b.setAttribute('aria-label',text);};
  function chooseStepImport(name:string):Promise<boolean|undefined>{
    stepFile.textContent=name;stepOption.hidden=stepHint.hidden=false;stepResults.hidden=true;stepResults.replaceChildren();
    stepRun.hidden=false;stepRun.disabled=false;stepParameters.hidden=true;relabel(stepCancel,'Cancel');
    stepDialog.showModal();stepRun.focus();
    return new Promise(resolve=>{stepChoice=resolve;});
  }
  async function importExactStep(){
    const file=await pickExactStep();if(!file)return;
    const features=await chooseStepImport(file.name);
    if(features===undefined)return;
    message.textContent=t('Reading the STEP file on the exact kernel…');
    if(!features){
      stepDialog.close();
      const done=await runStepImport(session,exactEdits,file);
      message.textContent=done.output.split('\n')[0];
      await afterExactImport(done.ids);
      return;
    }
    stepRun.disabled=true;stepFile.textContent=t`Recognising features in ${file.name}…`;
    try{
      const done=await runStepFeatureImport(session,exactEdits,file);
      message.textContent=done.output.split('\n')[0];
      // What was recognised, body by body: each line as the report has it.
      stepFile.textContent=done.output.split('\n')[0];
      stepOption.hidden=stepHint.hidden=true;stepRun.hidden=true;
      for(const line of done.output.split('\n').slice(1)){
        if(/^Exact kernel|^Exakter Kern/.test(line))continue;
        const item=el('li',line.startsWith('  ')?'step-import-feature':'step-import-body',line.trim());stepResults.append(item);
      }
      stepResults.hidden=false;stepParameters.hidden=!done.features.some(f=>f.parameters.length);
      relabel(stepCancel,'Close');
      await afterExactImport(done.ids);
    }catch(error){stepDialog.close();throw error;}
  }
  async function exportStep(){if(exportButton.disabled)throw new Error(t('Build a solid before exporting'));showExport();exportFormat.value='step';exportFormat.dispatchEvent(new Event('change'));}
  const exportDialog=el('dialog','export-dialog');exportDialog.setAttribute('aria-label',t('Export model'));exportDialog.append(el('h2','',t('Export model')));
  const exportFormat=el('select');exportFormat.setAttribute('aria-label',t('Export format'));for(const [value,label] of [['stl','STL · triangle mesh'],['3mf','3MF · packaged mesh with colours'],['obj','OBJ · mesh with colours (OBJ and MTL in a ZIP)'],['urdf','URDF · robot mechanism (URDF and STL meshes in a ZIP)'],['mjcf','MJCF · MuJoCo mechanism with closed loops (XML and STL meshes in a ZIP)'],['sdf','SDFormat · Gazebo/Drake mechanism with closed loops (SDF and STL meshes in a ZIP)'],['ldraw','LDraw part · .dat with edge lines'],['step','STEP · exact B-rep (loads the exact kernel)']]){const option=el('option','',t(label));option.value=value;exportFormat.append(option);}exportDialog.append(exportFormat);
  const attributionHelp=el('p','',t('Recorded sources export as one ZIP containing STL and attribution JSON. Distribute both files together and retain any separately required licence texts and notices.'));
  const notesLabel=el('label','',t('Changes since insertion'));
  const exportNotes=el('textarea');exportNotes.maxLength=4096;exportNotes.rows=3;exportNotes.setAttribute('aria-label',t('Changes since insertion'));notesLabel.append(exportNotes);
  const notesHelp=el('p');exportNotes.title=exportNotes.placeholder=t('Describe changes since insertion accurately, including when unchanged.');
  exportDialog.append(attributionHelp,notesLabel,notesHelp);
  let exporting=false,exportCanceled=false,exportDialogRevision=-1;
  function showExport(){exportNotes.value='';exportCanceled=false;exportDialogRevision=session.state.revision;refreshExportAttribution();exportDialog.showModal();}
  function refreshExportAttribution(){
    const policy=exportPolicy(session.state.document,exportFormat.value as 'stl'|'3mf'|'obj'|'urdf'|'mjcf'|'sdf'|'ldraw'|'step');
    attributionHelp.textContent=(policy.carrier==='embedded'?t('Recorded sources export inside the 3MF package, with credits and licences. Retain any separately required licence texts and notices.'):policy.carrier==='comments'?t('Recorded sources are credited in comment lines of the file.'):t('Recorded sources export as one ZIP containing STL and attribution JSON. Distribute both files together and retain any separately required licence texts and notices.'));
    if(policy.attributed)attributionHelp.textContent=[attributionHelp.textContent,...policy.terms.obligations,...policy.terms.conflicts].join(' ');
    attributionHelp.hidden=!policy.attributed;notesLabel.hidden=notesHelp.hidden=!policy.notesRequired;exportNotes.required=policy.notesRequired;
  }
  const stepHelp=el('p','export-step-help',t('Exact bodies only; meshes are listed, not exported.'));stepHelp.title=t('STEP export rebuilds the selected bodies (or all bodies) with the exact B-rep kernel, which loads on first use (about 9 MB). Bodies without an exact construction, such as imported meshes, are reported instead of being exported as triangles.');stepHelp.hidden=true;exportDialog.append(stepHelp);
  // Print exports (STL, 3MF): an optional bevel of the first layer (P29), against the squashed first layer bulging out.
  const bevelLabel=el('label','export-bevel'),bevelCheck=el('input'),bevelText=el('span','',t('Bevel the first layer (mm)')),bevelSize=el('input');
  bevelCheck.type='checkbox';bevelCheck.setAttribute('aria-label',t('Bevel the first layer'));bevelSize.type='number';bevelSize.min='0.1';bevelSize.max='5';bevelSize.step='0.1';bevelSize.value='0.4';bevelSize.setAttribute('aria-label',t('First-layer bevel (mm)'));bevelSize.disabled=true;
  bevelCheck.onchange=()=>{bevelSize.disabled=!bevelCheck.checked;};bevelLabel.title=t('Bevels the lowest millimetres of each body inward at 45°, so that the squashed first layer does not bulge out (elephant\'s foot)');
  bevelLabel.append(bevelCheck,bevelText,bevelSize);exportDialog.append(bevelLabel);
  const firstLayerBevel=()=>{const value=Number(bevelSize.value);return bevelCheck.checked&&(exportFormat.value==='stl'||exportFormat.value==='3mf')&&value>0&&value<=5?value:0;};
  exportFormat.addEventListener('change',()=>{stepHelp.hidden=exportFormat.value!=='step';bevelLabel.hidden=exportFormat.value!=='stl'&&exportFormat.value!=='3mf';refreshExportAttribution();});
  const exportActions=el('footer');button('Cancel export',()=>{exportCanceled=true;if(exporting&&exportFormat.value==='step')client.cancelExact();exportDialog.close();},exportActions);
  const openSlicerButton=options.onOpenInSlicer?button('Open in slicer',async()=>{exportDialog.close();await openInSlicer();},exportActions):undefined;
  exportDialog.addEventListener('cancel',()=>{exportCanceled=true;});
  const exportRun=button('Export',async()=>{
    if(exporting)return;
    exporting=true;refreshButtons();
    try{const done=await licencePanel.withConfirmation(async confirmed=>{await deliver(exportFormat.value as 'stl'|'3mf'|'obj'|'urdf'|'mjcf'|'sdf'|'ldraw'|'step',exportNotes.value,()=>{
      if(exportCanceled||!exportDialog.open)throw new Error(t('Export canceled'));
      if(session.state.revision!==exportDialogRevision)throw new Error(t('The model changed while exporting. Export again from the current model.'));
    },confirmed);return true;});if(done)exportDialog.close();}finally{exporting=false;refreshButtons();}
  },exportActions,'primary');exportDialog.append(exportActions);exportDialog.addEventListener('keydown',event=>event.stopPropagation());shell.append(exportDialog);
  const exportButton=menuButton('export');exportButton.disabled=true;
  const printabilityPanel=mountPrintabilityPanel(shell,()=>session.state.document,(doc,settings)=>client.checkPrintability(doc,settings),async(body,direction)=>{const node=session.state.document.nodes[body];if(!node)return;const done=await runLayFlatCommand(session,printHost,{body,direction,invocation:`lay-flat ${JSON.stringify(node.name)} ${direction.join(',')}`});message.textContent=done.output;});
  const printabilityButton=menuButton('printability');printabilityButton.disabled=true;
  const assemblyPanel=mountAssemblyPanel(shell,viewHost,session,{bounds:doc=>assemblyHost.bounds(doc),mechanism:(doc,settings,signal)=>assemblyHost.mechanism(doc,settings,signal),present:motions=>viewport.setPresentation(motions),
    overlaps:async(doc,motions)=>(await client.overlapsInPose(doc,motions)).interfering,mark:pairs=>{const found=overlapMark(pairs);viewport.showFinding(found&&found.mark,false,found?.colours);},volumes:doc=>assemblyHost.volumes!(doc),
    ...(options.onExport?{save:async file=>{await options.onExport!({name:file.name,bytes:new TextEncoder().encode(file.text),mime:file.mime});}}:{}),
    faces:async(doc,ids,signal,options)=>{const result=await client.exact.run({operation:'faces',document:doc,bodies:ids,...(options?.mesh?{faceMesh:true}:{})},signal);if(result.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));return [...result.bodies];},
    pickFaces:options=>viewport.pickFaces(options)});
  const manufacturingPanel=mountManufacturingPanel(shell,viewHost,{document:()=>session.state.document,selection:()=>session.state.selection.filter(id=>session.state.document.roots.includes(id)),check:(doc,request,signal)=>manufacturingHost.check(doc,request,signal),show:mark=>viewport.showFinding(mark)});
  const manufacturingButton=menuButton('manufacturing');manufacturingButton.disabled=true;
  const selectedRoots=()=>session.state.selection.filter(id=>session.state.document.roots.includes(id));
  const materialsPanel=mountMaterialsPanel(shell,{document:()=>session.state.document,selection:selectedRoots,inspect:(doc,request,signal)=>materialsHost.inspect(doc,request,signal),select:ids=>session.select(ids)});
  const blendsPanel=mountSurfaceBlendPanel(shell,viewHost,{document:()=>session.state.document,selection:selectedRoots,inspect:async(doc,request,signal)=>{blendsHost.marks=true;try{return await blendsHost.inspect(doc,request,signal);}finally{blendsHost.marks=false;}},show:mark=>viewport.showFinding(mark)});
  const stepEvidencePanel=mountStepEvidencePanel(shell,{document:()=>session.state.document,selection:selectedRoots,evidence:(request,signal)=>stepEvidence(request,signal),chooseFile:()=>pickExactStep()});
  // Read-only checks on the evaluated meshes, in the geometry worker (never the exact kernel).
  const interferencePanel=mountInterferencePanel(shell,viewHost,{show:pairs=>{const found=overlapMark(pairs);viewport.showFinding(found&&found.mark,true,found?.colours);},document:()=>session.state.document,check:(doc,request,signal)=>client.checkInterference(doc,request,signal),select:ids=>session.select(ids)});
  session.subscribe(()=>interferencePanel.changed());
  const meshMeasurePanel=mountMeshMeasurePanel(shell,{document:()=>session.state.document,selection:selectedRoots,inspect:(doc,signal)=>client.inspectMeshes(doc,signal)});
  // Parameter sweep: a tapped case is built in the worker and shown in the view without committing it.
  let sweepPreview=0;
  const sweepPreset=(recipe:import('@brickwright/cad-core').GeneratorRecipe,name:string)=>createPresetDocument(recipe.preset,name,{recipe});
  const sweepPanel=mountParameterSweepPanel(shell,viewHost,{document:()=>session.state.document,revision:()=>session.state.revision,
    sweep:(doc,request,signal,progress)=>runParameterSweep(doc,request,measureHost,{signal,kernels:session.kernels,exact:exactEdits,generated:sweepPreset,solveOutline:solveOutlinePoints,progress}),
    async preview(assignments){
      const id=++sweepPreview;
      if(!assignments.length){if(built&&builtRevision===session.state.revision)viewport.update(built);else{builtRevision=-1;void buildLatest();}return;}
      const variant=await sweepVariantAsync(session.state.document,assignments,{kernels:session.kernels,generated:sweepPreset,solveOutline:solveOutlinePoints});
      const result=await client.evaluate(variant);
      if(id===sweepPreview&&!disposed)viewport.update(result);
    },
    async apply(assignments){sweepPreview++;if(!(await applySweepValuesAsync(session,assignments,{generated:sweepPreset,solveOutline:solveOutlinePoints}))&&built)viewport.update(built);}});
  const revisionDiffPanel=mountRevisionDiffPanel(shell,{document:()=>session.state.document,history:()=>session.history.past,pastDocument:steps=>session.pastDocument(steps),savedRevisions:options.savedRevisions,
    decode:async(_name,bytes)=>{
      // Read only: a .bcad history goes through the host's reader, never into its project library.
      const text=new TextDecoder().decode(bytes);let value:unknown;
      try{value=JSON.parse(text);}catch{throw new Error(t('The file to compare is neither a .bcad project nor model JSON.'));}
      if((value as {format?:unknown}|null)?.format==='brickwright-cad-history'){
        if(!options.readHistoryFile)throw new Error(t('This host cannot read .bcad history files for comparison; choose model JSON.'));
        return options.readHistoryFile(bytes);
      }
      return validateExportDocument(value);
    },diff:(from,to,labels,geometry,signal)=>diffRevisions(from,to,labels,{...(geometry?{measure:measureHost}:{}),signal}),select:ids=>session.select(ids)});
  const sectionProbePanel=mountSectionProbePanel(shell,{document:()=>session.state.document,selection:selectedRoots,probe:(doc,request,signal)=>sectionHost.probe(doc,request,signal)});
  const viewActions = el('div', 'view-actions view-bar'); viewActions.setAttribute('role', 'toolbar'); viewActions.setAttribute('aria-label', 'View controls');
  button('Home', () => viewport.frame('iso'), viewActions); button('Fit', () => viewport.frame(undefined,true), viewActions);
  button('Zoom in', () => viewport.zoom(1.25), viewActions); button('Zoom out', () => viewport.zoom(0.8), viewActions);
  let ortho = false; const projectionButton = button('Orthographic view', () => { ortho = !ortho; viewport.setProjection(ortho); projectionButton.setAttribute('aria-pressed', String(ortho)); }, viewActions); projectionButton.setAttribute('aria-pressed', 'false');
  const viewsPanel=mountViewsPanel(viewWorkspace,{document:()=>session.state.document,camera:()=>viewport.cameraState,section:()=>{const s=sectionAnalysisPanel.state;return s?{normal:s.normal,offset:s.offset,showPlane:s.showPlane!==false}:null;},look:camera=>{if(camera.orthographic!==ortho)projectionButton.click();viewport.setCameraState(camera);},setSection:spec=>sectionAnalysisPanel.restore(spec),
    changed:()=>visibilityChanged(),say:text=>{message.textContent=text;},closed:()=>{viewsButton.setAttribute('aria-pressed','false');viewport.canvas.focus({preventScroll:true});}});
  const viewsButton=button('Views and display',()=>toggleViews(),viewActions);viewsButton.setAttribute('aria-pressed','false');
  function toggleViews(){if(viewsPanel.active){viewsPanel.close();return;}viewsPanel.open();viewsButton.setAttribute('aria-pressed','true');}
  /** What is hidden or how it is drawn has changed: the view, the list of bodies and the count of hidden ones follow. */
  function visibilityChanged(){
    const doc=session.state.document,state=viewState(doc),gone=new Set(hiddenBodies(doc));viewport.setDisplayStyle(state.style);viewport.setHidden(state.hidden);
    const kept=session.state.selection.filter(id=>!gone.has(id));if(kept.length!==session.state.selection.length)session.select(kept);else buildTree();
    refreshHidden();
  }
  function refreshHidden(){const count=hiddenBodies(session.state.document).length;hiddenChip.hidden=!count;hiddenCount.textContent=String(count);hiddenChip.title=t('Show all');hiddenChip.setAttribute('aria-label',t`Show all (${count} hidden)`);viewsPanel.refresh();}
  function chosenBodies(){const chosen=session.state.selection.filter(id=>session.state.document.roots.includes(id));if(!chosen.length)throw new Error(t('Select a body first'));return chosen;}
  /** Hidden bodies are left out: nobody should delete or move what they do not see. */
  const selectAll=()=>{const doc=session.state.document;session.select(doc.roots.filter(id=>!bodyHidden(doc,id)));};
  const smartDuplicate = createSmartDuplicate();
  function runSmartDuplicate() {
    const result = smartDuplicate.duplicate(session);
    if (result.smart && result.delta) {
      const [dx, dy, dz] = result.delta.position.map(v => Number(v.toFixed(1)));
      message.textContent = t`Smart duplicated (Δ ${dx}, ${dy}, ${dz} mm)`;
    }
  }
  function toggleFaceWorkplane() {
    if (viewport.getWorkplaneFrame()) {
      viewport.setWorkplaneFrame(null);
      message.textContent = t('Workplane reset to ground plane.');
      return;
    }
    message.textContent = t('Click any face to place the temporary workplane, or click empty space to reset.');
    viewport.pickPoint(hit => {
      if (!hit || !hit.normal) {
        viewport.setWorkplaneFrame(null);
        message.textContent = t('Workplane reset to ground plane.');
        return;
      }
      viewport.setWorkplaneFrame({ origin: hit.point, normal: hit.normal });
      message.textContent = t('Workplane placed on face. Press Shift+W or choose Workplane on face again to reset.');
    });
  }
  barDock.add(viewActions,'view');barDock.add(bodyBar!.element,'body');barDock.add(partSelection.element,'body');barDock.add(sheetBar!.element,'body');barDock.add(stepBar!.element,'steps','bottom');
  let planeVisible = true; const planeButton = button('Show workplane', () => { planeVisible = !planeVisible; viewport.setWorkplaneVisible(planeVisible); planeButton.setAttribute('aria-pressed', String(planeVisible)); }, viewActions); planeButton.setAttribute('aria-pressed', 'true');
  let multi = false; const multiButton = button('Multi-select', () => { multi = !multi; viewport.setMultiSelect(multi); multiButton.setAttribute('aria-pressed', String(multi)); }, viewActions); multiButton.setAttribute('aria-pressed', 'false');
  const viewSelect = el('select'); viewSelect.setAttribute('aria-label', 'View direction');
  for (const name of ['iso', 'top', 'front', 'right', 'back', 'left', 'bottom'] as const) { const option = el('option', '', t(name === 'iso' ? '3D view' : `${name[0].toUpperCase()}${name.slice(1)} view`)); option.value = name; viewSelect.append(option); }
  viewSelect.addEventListener('change', () => viewport.setView(viewSelect.value as import('./viewport.js').ViewDirection)); planeBar.prepend(viewSelect);viewSelect.after(hiddenChip);
  viewport.setViewListener(view => { viewSelect.value = view; });
  function setMode(next: typeof mode) { mode = next; viewport.setMode(mode); modeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String((['select', 'translate', 'rotate', 'scale'] as const)[i] === mode)));shell.dataset.mode=mode;if(mode==='rotate'||mode==='scale'){inspector.classList.remove('closed');inspector.classList.add('open');}sheetBar?.update();bodyBar?.update();stepBar?.update();buildInspector(); }
  setMode('select');
  const browserExpanded=new Set<string>();let browserProject="";
  function buildTree() {
    tree.replaceChildren();const content=el('div','browser-content'); const header = el('div', 'panel-header'); header.append(el('h2', '', t('Objects'))); header.append(iconButton('Close', t('Close objects'), () => { tree.classList.remove('open'); tree.classList.add('closed'); partsToggle.setAttribute('aria-pressed', 'false'); })); tree.append(header,content);if(iterationControl){const footer=el('div','browser-history');footer.append(el('span','',t('History')),iterationControl);tree.append(footer);}
    titleInput.value = session.state.document.title;
    const selected = session.state.selection; const doc = session.state.document;
    if(browserProject!==doc.id){browserExpanded.clear();browserProject=doc.id;}
    const section=(key:string,label:string,parent:HTMLElement,defaultOpen=false)=>{
      const details=el('details','browser-section');details.open=browserExpanded.has(key)||defaultOpen&&!browserExpanded.has(`closed:${key}`);
      const summary=el('summary','',t(label));details.append(summary);parent.append(details);
      details.addEventListener('toggle',()=>{if(!details.isConnected)return;if(details.open){browserExpanded.add(key);browserExpanded.delete(`closed:${key}`);}else{browserExpanded.delete(key);browserExpanded.add(`closed:${key}`);}});return details;
    };
    const bodies=section('bodies',t`Bodies · ${doc.roots.length}`,content,true);

    const seenNames=new Map<string,number>();const counts=new Map<string,number>();doc.roots.forEach(id=>counts.set(doc.nodes[id].name,(counts.get(doc.nodes[id].name)??0)+1));
    const append = (id: string, parent: HTMLElement, child = false) => {
      const n = doc.nodes[id]; const item = el('div', 'node'); const row = el('div', 'node-row'); item.dataset.objectId = id;
      const number=(seenNames.get(n.name)??0)+1;seenNames.set(n.name,number);const displayName=(counts.get(n.name)??0)>1?`${n.name} (${number})`:n.name;
      if (!child) { const check = el('input'); check.type = 'checkbox'; check.checked = selected.includes(id); check.setAttribute('aria-label', t`Select ${displayName}`); check.addEventListener('change', () => {session.select(check.checked ? [...selected, id] : selected.filter(x => x !== id));viewport.canvas.focus({preventScroll:true});}); row.append(check); }
      const select = button(displayName, () => {session.select([id]);viewport.canvas.focus({preventScroll:true});}, row, '', false);
      const icon=toolIcon(n.kind==='code'?'Code':n.kind==='extrusion'?'Sketch':n.kind==='revolution'?'Revolve':n.kind==='loft'?'Loft':n.kind==='mirror'?'Mirror':n.kind==='pattern'?'Pattern':n.kind==='boolean'?'Union':n.kind==='cylinder'?'Cylinder':n.kind==='sphere'?'Sphere':'Box');if(icon&&!select.querySelector('svg'))select.prepend(icon); select.classList.toggle('selected', selected.includes(id)); select.setAttribute('aria-pressed',String(selected.includes(id)));row.classList.toggle('selected',selected.includes(id));select.title = `${displayName} · ${n.role==='hole'?t('Hole'):t(n.kind)}`;if(n.role==='hole'){const tag=el('small','hole-tag',t('Hole'));row.append(tag);} if(!child){const off=bodyHidden(doc,id),eye=iconButton(off?'Hidden in the view':'Shown in the view',off?t`Show ${displayName}`:t`Hide ${displayName}`,()=>{hideBodies(session.state.document,[id],!off);visibilityChanged();},'body-eye');eye.setAttribute('aria-pressed',String(off));row.classList.toggle('not-shown',off);row.append(eye);} select.dataset.testid = child?'construction-name':'object-name'; item.append(row);
      parent.append(item);
      // A generated preset is one editable part. Its implementation operands are
      // deliberately hidden; user-authored booleans retain browsable inputs.
      if(constructionInputs(n).length&&!n.generator&&!n.physics?.sourcePreset){
        if(!child){
          const steps=bodySteps(doc,id);
          if(steps.length>1){
            const stepsSection=section(`steps:${id}`,t`Steps · ${steps.length}`,item);
            const activeRollback=rollback?.rootId===id?steps.findIndex(s=>s.id===rollback!.stepId):-1;
            const renderStepList=(list:readonly BodyStep[],parentEl:HTMLElement,isBranch:boolean)=>{
              const ol=el('ol',isBranch?'body-step-branch':'body-steps');
              let afterBox:HTMLElement|undefined;
              for(let i=0;i<list.length;i++){
                const st=list[i];
                const isAfter=!isBranch&&activeRollback>=0&&i>activeRollback;
                if(isAfter&&!afterBox){
                  afterBox=el('div','after-rollback');
                  afterBox.dataset.afterRollback='true';
                  afterBox.append(el('small','',t('After this point')));
                  const backBtn=button('Back to the end',()=>leaveRollback(),afterBox);
                  backBtn.classList.add('step-action');
                  parentEl.append(afterBox);
                }
                const li=el('li','body-step-row');
                li.dataset.stepId=st.id;
                const stepBtn=button(`${st.step}. ${st.name}${st.suppressed?` (${t('suppressed')})`:''}`,()=>{
                  const node=session.state.document.nodes[st.id];
                  if(node?.kind==='exact-feature'&&!cannotChange(st.id))run(()=>changeFeature(st.id));
                  else{session.select([st.id]);viewport.canvas.focus({preventScroll:true});}
                },li,'',false);
                stepBtn.dataset.testid='body-step';
                stepBtn.classList.toggle('selected',selected.includes(st.id));
                if(st.suppressed)stepBtn.style.opacity='0.55';
                if(isAfter)stepBtn.disabled=true;
                const stepNode=doc.nodes[st.id];
                if(!isBranch&&!isAfter&&isSingleInputWrapper(stepNode)){
                  const toggleSup=button(st.suppressed?'Unsuppress':'Suppress',()=>run(async()=>{session.setFeatureSuppressed(st.id,!st.suppressed);}),li,'step-action');
                  toggleSup.title=st.suppressed?t`Unsuppress ${st.name}`:t`Suppress ${st.name}`;
                  if(i>0&&isSingleInputWrapper(doc.nodes[list[i-1].id])){
                    const upBtn=button('↑',()=>run(async()=>{session.reorderFeatureStep(st.id,'earlier');}),li,'step-action',false);
                    upBtn.setAttribute('aria-label',t`Move ${st.name} earlier`);upBtn.title=t`Move ${st.name} earlier`;
                  }
                  if(i<list.length-1&&isSingleInputWrapper(doc.nodes[list[i+1].id])){
                    const dnBtn=button('↓',()=>run(async()=>{session.reorderFeatureStep(st.id,'later');}),li,'step-action',false);
                    dnBtn.setAttribute('aria-label',t`Move ${st.name} later`);dnBtn.title=t`Move ${st.name} later`;
                  }
                }
                if(!isBranch&&!isAfter&&i<list.length-1&&rollback?.stepId!==st.id){
                  const goBack=button('Go back to here',()=>enterRollback(id,st.id),li,'step-action');
                  goBack.title=t`Show ${n.name} right after ${st.name}`;
                }
                (isAfter?afterBox!:ol).append(li);
                for(const branch of st.branches)renderStepList(branch,li,true);
              }
              parentEl.append(ol);
            };
            renderStepList(steps,stepsSection,false);
          }
        }
        const inputs=section(`inputs:${id}`,'Inputs',item);const children=el('div','children');inputs.append(children);constructionInputs(n).forEach(input=>append(input,children,true));
      }else if(n.kind==='code'){
        const definition=section(`code:${id}`,'Code & parameters',item);editButton('Edit code definition',()=>codePanel.open(id),definition);
        const compiled=compileCode(n.program);for(const [name,value] of Object.entries(compiled.values)){const entry=el('div','browser-value');entry.append(el('span','',name),el('span','',`${Number(value.value.toFixed(4))} ${compiled.parameters[name].unit==='scalar'?'':compiled.parameters[name].unit}`));definition.append(entry);}
      }else if(n.kind==='loft'){
        const definition=section(`loft:${id}`,'Sketches of the loft',item);
        for(const key of nodeSketchIds(n)){const sketch=doc.sketches?.[key];if(sketch)button(t`Edit sketch: ${sketch.name}`,()=>sketch.profile.kind==='path'?pathPanel.open(key):sketch.profile.kind==='space'?run(()=>openCurve(key)):openPlaneSketch(key,id),definition);}
      }else if(n.kind==='extrusion'||n.kind==='revolution'){
        const definition=section(`${n.kind}:${id}`,n.kind==='extrusion'?'Sketch & extrusion':'Sketch & revolution',item);const sketch=doc.sketches?.[n.sketchId];if(sketch)button(t`Edit sketch: ${sketch.name}`,()=>openPlaneSketch(sketch.id,id),definition);
      }
    };
    doc.roots.forEach(id => append(id, bodies));
    const sketches=Object.values(doc.sketches??{});
    if(sketches.length){
      const group=section('sketches',t`Sketches · ${sketches.length}`,content,true);
      for(const sketch of sketches){
        const eye=()=>{const on=curveShown(doc,sketch.id),b=iconButton(on?'Shown in the view':'Hidden in the view',on?t`Hide ${sketch.name}`:t`Show ${sketch.name}`,()=>{showCurve(doc,sketch.id,!on);refreshCurves(true);b.replaceWith(eye());});return b;};
        if(sketch.profile.kind==='path'){
          const row=el('div','curve-row');button(t`Sketch path: ${sketch.name}`,()=>pathPanel.open(sketch.id),row);row.append(eye());group.append(row);
          continue;
        }
        if(sketch.profile.kind==='space'){
          const row=el('div','curve-row');button(sketch.name,()=>run(()=>openCurve(sketch.id)),row,'',false).title=t`Curve: ${sketch.name}`;
          row.append(eye(),iconButton('Pipe',t('Pipe along it'),()=>run(()=>openSweep(sketch.id))),iconButton('Delete',t`Delete ${sketch.name}`,()=>run(()=>session.removeSketchPath(sketch.id))));group.append(row);
          continue;
        }
        if(isFacePlane(sketch.plane)){
          // On a face: its extrusion or cut, or the tool to make one; flat face sketches can also be piped, swept, or revolved.
          const made=Object.values(doc.nodes).find(n=>n.kind==='exact-feature'&&n.sketchId===sketch.id);
          const row=el('div','curve-row');
          if(made)button(t`Sketch: ${sketch.name}`,()=>run(()=>changeFeature(made.id)),row);
          else button(t`Extrude or cut: ${sketch.name}`,()=>run(()=>openFaceSketchTool(sketch.id)),row);
          if(showsAsLine(sketch))row.append(eye());
          if(!sketch.plane.at){
            if(!isOpenProfile(sketch.profile))row.append(iconButton('Revolve',t('Revolve sketch'),()=>run(()=>openPlaneSolid(sketch.id,true))));
            row.append(iconButton('Pipe',t('Pipe along it'),()=>run(()=>openSweep(sketch.id))));
          }
          group.append(row);
          continue;
        }
        if(typeof sketch.plane==='object'){
          const made=Object.values(doc.nodes).find(n=>n.kind==='exact-feature'&&n.sketchId===sketch.id);
          if(made)button(t`Sketch: ${sketch.name}`,()=>run(()=>changeFeature(made.id)),group);
          else button(t`Extrude or cut: ${sketch.name}`,()=>run(()=>openFaceSketchTool(sketch.id)),group);
          continue;
        }
        const feature=Object.values(doc.nodes).find(n=>(n.kind==='extrusion'||n.kind==='revolution')&&n.sketchId===sketch.id);
        if(feature)button(t`Sketch: ${sketch.name}`,()=>openPlaneSketch(sketch.id,feature.id),group);
        else{
          const row=el('div','curve-row');button(t`Edit sketch: ${sketch.name}`,()=>openPlaneSketch(sketch.id),row);if(showsAsLine(sketch))row.append(eye());group.append(row);
          button(t`Extrude sketch: ${sketch.name}`,()=>openPlaneSolid(sketch.id),group);
          button(t`Revolve sketch: ${sketch.name}`,()=>openPlaneSolid(sketch.id,true),group);
        }
      }
    }
    const assemblyAvailable=drawingAssemblyAvailable(doc);
    if(assemblyAvailable||doc.drawings?.length){
      const sheets=doc.drawings??[];
      const group=section('drawings',t`Drawings · ${sheets.length}`,content,true);
      if(assemblyAvailable)button('Create assembly drawing',()=>drawingPanel.open({assembly:true}),group);
      if(options.onExport&&sheets.length>1){
        button('Export drawing set (PDF)',async()=>{
          const current=session.state.document;
          // Each assembly sheet with the projection it saved: exact edges or the display meshes.
          const assembly=sheets.filter(sheet=>isAssemblyDrawingSource(sheet.source)),exactSheets=assembly.filter(sheet=>sheet.exactEdges),meshSheets=assembly.filter(sheet=>!sheet.exactEdges);
          const [exact,mesh]=await Promise.all([exactSheets.length?projectDrawingAssembly(exactSheets,{exact:true}):undefined,meshSheets.length?projectDrawingAssembly(meshSheets,{exact:false}):undefined]);
          if(disposed)return;
          if(exactSheets.length&&!exact||meshSheets.length&&!mesh||session.state.document!==current)throw new Error(t('The design changed while preparing the drawing set. Export again.'));
          await options.onExport!(exportDrawingSetPdf(current,sheet=>sheet.exactEdges?exact:mesh));
        },group);
      }
      for(const sheet of sheets)button(t`Drawing: ${sheet.title}`,()=>drawingPanel.open({sheetId:sheet.id}),group);
    }
    const parameters=Object.entries(doc.parametric?.parameters??{});if(parameters.length){const group=section('parameters',t`Parameters · ${parameters.length}`,content);editButton('Edit model parameters',()=>parametersPanel.open(),group);for(const [name,p] of parameters){const entry=el('div','browser-value');entry.append(el('span','',name),el('span','',p.expression));group.append(entry);}}

    if (!doc.roots.length) content.append(el('p', 'hint', t('No objects yet. Start with a box.')));
  }
  // The model while a value is dragged: one build at a time, always the latest value. Nothing is saved.
  const dragPreview=(()=>{
    let wanted:(()=>Promise<CadDocument>)|undefined,busy=false,turn=0;
    const restore=()=>{if(built&&builtRevision===session.state.revision)viewport.update(built);};
    async function go(){
      if(busy)return;busy=true;
      try{while(wanted&&!disposed){const make=wanted,mine=turn;wanted=undefined;try{const result=await client.evaluate(await make());if(mine===turn&&!disposed)viewport.update(result);}catch{/* A value on the way that cannot be built: the last good one stays. */}}}
      finally{busy=false;}
    }
    return {show(make:()=>Promise<CadDocument>){wanted=make;void go();},stop(back=false){turn++;wanted=undefined;if(back)restore();}};
  })();
  function field(parent: HTMLElement, label: string, value: string | number, change: (value: string) => void, type = 'number', step = '1') {
    const wrap = el('label', 'field');wrap.append(el('span','field-name',t(label))); const input = el('input'); input.type = type; input.value = String(value); input.setAttribute('aria-label', t(label)); input.step = step;
    input.addEventListener('change', () => run(() => change(input.value)));input.addEventListener('keydown',event=>{if(fineNumberKeys(input,event))return;if(event.key==='Enter'){event.preventDefault();event.stopPropagation();const apply=input.closest('.shape-parameters')?.querySelector<HTMLButtonElement>(`[aria-label="${t('Apply shape parameters')}"]`);input.blur();apply?.click();viewport.canvas.focus({preventScroll:true});}}); wrap.append(input); parent.append(wrap);
    if(type==='number')dragNumber(input,{read:()=>input.readOnly||input.disabled||input.value===''?undefined:input.valueAsNumber,show:value=>{input.value=String(value);input.dispatchEvent(new Event('input',{bubbles:true}));},commit:()=>input.dispatchEvent(new Event('change',{bubbles:true})),...(input.min===''?{}:{min:Number(input.min)}),...(input.max===''?{}:{max:Number(input.max)})});
    return input;
  }
  function buildInspector(){buildInspectorFields();inspector.append(meshBar.element,requirementsPanel.element);}
  function buildInspectorFields() {
    inspectorSizeInputs.X=inspectorSizeInputs.Y=inspectorSizeInputs.Z=undefined;
    inspectorTransformInputs.position.length=0;inspectorTransformInputs.rotation.length=0;inspectorTransformInputs.scale.length=0;
    inspector.replaceChildren(); const header = el('div', 'panel-header'); header.append(el('h2', '', t('Properties'))); header.append(iconButton('Close', t('Close properties'), () => { inspector.classList.remove('open'); inspector.classList.add('closed'); propertiesToggle.setAttribute('aria-pressed', 'false'); })); inspector.append(header);
    if(canAddRobotElectronics(session.state.document)){
      const complete=button('Add controller and power',()=>{
        if(simulation.state.state!=='idle')throw new Error(t('Stop simulation before adding electronics.'));
        session.editAssembly(t('Add controller and power'),addRobotElectronics,{expectedRevision:session.state.revision});
      },inspector);
      complete.dataset.testid='add-robot-electronics';
    }
    const selection = session.state.selection;const styleRow=el('div','object-style');inspector.append(styleRow);
    if(selection.some(id=>session.state.document.roots.includes(id))){const dimensions=el('div','property-matrix actual-size');dimensions.setAttribute('role','group');dimensions.setAttribute('aria-label',t('Dimensions after transform (mm)'));const marker=el('div','property-kind');marker.title=t('Dimensions after transform (mm)');marker.append(toolIcon('Dimensions')!,el('small','','mm'));dimensions.append(marker);inspector.append(dimensions);for(const axis of ['X','Y','Z'] as const){const bodies=built?.bodies.filter(body=>selection.includes(body.id))??[];const i=['X','Y','Z'].indexOf(axis),size=bodies.length?Math.max(...bodies.map(body=>body.bounds.max[i]))-Math.min(...bodies.map(body=>body.bounds.min[i])):'';const input=field(dimensions,t`Size ${axis} (mm)`,typeof size==='number'?Number(size.toFixed(3)):'',()=>{},'number','.1');input.readOnly=true;input.dataset.sizeAxis=axis;input.title=t`Size ${axis} (mm)`;input.parentElement!.querySelector('.field-name')!.textContent=axis;inspectorSizeInputs[axis]=input;}}
    if(selection.length&&selection.every(id=>session.state.document.roots.includes(id)&&!session.state.document.nodes[id].reference)){const roles=el('div','shape-role');roles.setAttribute('role','group');roles.setAttribute('aria-label',t('Solid or hole'));for(const role of ['solid','hole'] as const){const label=role==='solid'?'Solid':'Hole',b=button(label,()=>session.setRole(role),roles,'role-icon');b.setAttribute('aria-pressed',String(selection.every(id=>(session.state.document.nodes[id].role??'solid')===role)));b.dataset.testid=`role-${role}`;b.style.setProperty('--part-colour',session.state.document.nodes[selection[0]].color);b.title=role==='hole'?t('Union subtracts hole shapes from solid shapes'):t('Printable solid');}styleRow.append(roles);}
    const activeKey=mode==='rotate'?'rotation':mode==='scale'?'scale':'position';
    function transformFields(ids:readonly string[],key:'position'|'rotation'|'scale'){
      const title=key==='rotation'?'Rotation':key==='scale'?'Scale':'Position',units=key==='rotation'?'°':key==='scale'?'×':'mm',group=el('div','property-matrix');group.setAttribute('role','group');group.setAttribute('aria-label',`${t(title)} (${units})`);const marker=el('div','property-kind');marker.title=`${t(title)} (${units})`;marker.append(toolIcon(key==='rotation'?'Rotate':key==='scale'?'Scale':'Move')!,el('small','',units));group.append(marker);inspector.append(group);
      ['X','Y','Z'].forEach((axis,i)=>{const input=field(group,`${t(title)} ${axis}`,session.state.document.nodes[ids[0]].transform[key][i],value=>{session.transform(ids.map(id=>{const transform=structuredClone(session.state.document.nodes[id].transform);transform[key][i]=Number(value);return {id,transform};}));},'number',key==='rotation'?'1':'0.1');input.title=`${t(title)} ${axis} (${units})`;input.parentElement!.querySelector('.field-name')!.textContent=axis;inspectorTransformInputs[key][i]=input;});
    }
    if (selection.length !== 1) { inspector.append(el('p', 'selection-count', selection.length ? t`${selection.length} selected · per-object values` : t('Nothing selected')));if(selection.length)transformFields(selection,activeKey);return; }
    const id = selection[0], n = session.state.document.nodes[id];
    if(!session.state.document.roots.includes(id)){const parent=Object.values(session.state.document.nodes).find(node=>constructionInputs(node).includes(id));if(parent)button(t`Back to ${parent.name}`,()=>{session.select([parent.id]);viewport.canvas.focus({preventScroll:true});},inspector);}
    const nameInput=field(styleRow, 'Object name', n.name, value => session.update(id, { name: value }), 'text');nameInput.parentElement!.classList.add('object-name');nameInput.title=t('Object name');styleRow.prepend(nameInput.parentElement!);const colour=field(styleRow,'Color',n.color,value=>session.update(id,{color:value}),'color');colour.parentElement!.classList.add('color-swatch');colour.title=t('Color');if(!n.reference&&n.role!=='hole'&&session.state.document.roots.includes(id))styleRow.append(iconButton('Colour and finish',t('Colour and finish'),()=>openLook([id])));
    transformFields([id],activeKey);for(const key of ['position','rotation','scale'] as const)if(key!==activeKey)transformFields([id],key);
    const recipe=n.generator??(n.reference&&n.kind!=='mesh'&&n.kind!=='surface'&&n.kind!=='exact-feature'?defaultGenerator('ruler'):session.state.document.roots.includes(id)?defaultGenerator(n.physics?.sourcePreset??''):undefined);
    if(n.generator?.preset==='screw')mountScrewRedesign(inspector,n.generator,n.transform.scale,async request=>{const expected=session.state.revision,redesigned=redesignScrew(n.generator!,n.transform.scale,request),fragment=createPresetDocument('screw','BRICKWRIGHT',{recipe:redesigned}),trial=createCadSession(session.state.document);try{trial.replaceGenerated(id,fragment,{resetScale:true,label:'Redesign thread'});await client.evaluate(trial.state.document);if(disposed)return;if(session.state.revision!==expected)throw new Error(t('The model changed while generating this shape. Apply again.'));session.replaceGenerated(id,fragment,{resetScale:true,label:'Redesign thread'});await whenIdle();}finally{trial.dispose();}},report);
    if(recipe&&!isCube(n)){
      const draft=structuredClone(recipe);const legacyLettering=!n.generator&&['text','name-tag'].includes(recipe.preset);if(legacyLettering)draft.text='';const form=el('div','shape-parameters');form.append(el('div','inspect-title',t`${t(shapeCatalog.find(p=>p.id===recipe.preset)?.name??recipe.preset)} parameters`));
      let refreshScrewFields=()=>{};const screwExtraFields=new Map<string,HTMLInputElement>();
      if(legacyLettering)form.append(Object.assign(el('p','hint',t('Enter the lettering to edit it.')),{title:t('This older object did not retain its text. Enter the lettering to make it editable; the existing solid stays unchanged until Apply.')}));
      if(draft.preset==='ruler'){const wrap=el('label','field',t('Ruler units')),unit=el('select');unit.setAttribute('aria-label',t('Ruler units'));for(const [value,label]of [['mm','mm'],['in','in']]){const o=el('option','',label);o.value=value;unit.append(o);}unit.value=draft.rulerUnit??'mm';unit.onchange=()=>draft.rulerUnit=unit.value as 'mm'|'in';wrap.append(unit);form.append(wrap);const numbers=el('label','field',t('Ruler numbers')),toggle=el('input');toggle.type='checkbox';toggle.checked=draft.rulerNumbers!==false;toggle.setAttribute('aria-label',t('Ruler numbers'));toggle.onchange=()=>draft.rulerNumbers=toggle.checked;numbers.append(toggle);form.append(numbers);}
      if(draft.preset==='text'||draft.preset==='name-tag'){
        field(form,'Text',draft.text??'',value=>draft.text=value,'text');const label=el('label','field',t('Font')),select=el('select');select.setAttribute('aria-label',t('Font'));
        for(const [value,name] of [['sans','Droid Sans'],['serif','Droid Serif'],['mono','Droid Sans Mono'],['block',t('Original block letters')]]){const option=el('option','',name);option.value=value;select.append(option);}select.value=draft.font??'sans';select.onchange=()=>draft.font=select.value as typeof draft.font;label.append(select);form.append(label);
      }
      if(draft.preset==='screw'){
       for(const [key,label,choices]of [['headStyle','Head type',[['cylindrical','Cylindrical head'],['hex','External hex head'],['countersunk','Countersunk head'],['pan','Pan head'],['headless','Headless']]],['driveStyle','Drive type',[['slot','Slotted'],['cross','Cross recess'],['hex','Hex socket'],['none','No recess']]]] as const){const wrap=el('label','field',t(label)),select=el('select');select.setAttribute('aria-label',t(label));for(const [value,name]of choices){const option=el('option','',t(name));option.value=value;select.append(option);}select.value=String(draft[key]??(key==='headStyle'?'cylindrical':'slot'));select.onchange=()=>{if(draft.version===1)draft.orientation='legacy';draft.version=2;draft.headStyle??='cylindrical';draft.driveStyle??='slot';draft.driveDepth??=draft.values.headHeight*.3;draft.headAngle??=90;draft.threadAngle??=60;(draft as any)[key]=select.value;refreshScrewFields();};wrap.append(select);form.append(wrap);}
       const tipLabel=el('label','field',t('Point type')),tipSelect=el('select');tipSelect.setAttribute('aria-label',t('Point type'));for(const [value,label] of screwTipStyles){const option=el('option','',t(label));option.value=value;tipSelect.append(option);}tipSelect.value=draft.tipStyle??'flat';tipLabel.append(tipSelect);form.append(tipLabel);
       const tip=screwTipParameters(draft),tipLength=field(form,'Point length (mm)',tip.length,value=>draft.tipLength=Number(value),'number','.1'),tipDiameter=field(form,'End / cup diameter (mm)',tip.diameter,value=>draft.tipDiameter=Number(value),'number','.1'),cupDepth=field(form,'Cup depth (mm)',tip.depth,value=>{draft.cupDepth=Number(value);draft.tipLength=Math.max(screwTipParameters(draft).length,draft.cupDepth/.8);},'number','.1');
       const showTip=()=>{tipLength.parentElement!.hidden=['flat','cup'].includes(tipSelect.value);tipDiameter.parentElement!.hidden=!['chamfer','dog','cup'].includes(tipSelect.value);cupDepth.parentElement!.hidden=tipSelect.value!=='cup';};tipSelect.onchange=()=>{if(draft.version===1)draft.orientation='legacy';draft.version=2;draft.headStyle??='cylindrical';draft.driveStyle??='slot';draft.driveDepth??=draft.values.headHeight*.3;draft.headAngle??=90;draft.threadAngle??=60;draft.tipStyle=tipSelect.value as NonNullable<GeneratorRecipe['tipStyle']>;showTip();refreshScrewFields();};showTip();
       screwExtraFields.set('driveDepth',field(form,'Drive recess depth (mm)',draft.driveDepth??draft.values.headHeight*.3,value=>draft.driveDepth=Number(value),'number','.1'));screwExtraFields.set('threadAngle',field(form,'Thread angle (°)',draft.threadAngle??60,value=>draft.threadAngle=Number(value),'number','1'));screwExtraFields.set('headAngle',field(form,'Countersink angle (°)',draft.headAngle??90,value=>draft.headAngle=Number(value),'number','1'));
      }
      if(!n.generator&&!legacyLettering&&recipe.preset!=='ruler')form.append(el('p','hint',t('These dimensions were not retained. Apply regenerates this older shape.')));
      const parameterInputs=new Map<string,HTMLInputElement>(),surfaceDetail=el('details','surface-detail');surfaceDetail.append(el('summary','',t('Surface detail')));
      for(const parameter of generatorFields(recipe.preset)){
        if(draft.version===2&&draft.preset==='screw'&&parameter.key==='diameter'){field(form,'Thread diameter (mm)',draft.values.diameter+2*draft.values.threadDepth,value=>draft.values.diameter=Number(value)-2*draft.values.threadDepth,'number','.1');continue;}
        if(draft.version===2&&draft.preset==='screw'&&parameter.key==='threadDepth'){field(form,parameter.label,draft.values.threadDepth,value=>{const diameter=draft.values.diameter+2*draft.values.threadDepth;draft.values.threadDepth=Number(value);draft.values.diameter=diameter-2*draft.values.threadDepth;},'number',String(parameter.step));continue;}
        if(parameter.key==='hand'){const label=el('label','field',t('Thread handedness'));const select=el('select');select.setAttribute('aria-label',t('Thread handedness'));for(const [value,name] of [[1,'Right hand'],[-1,'Left hand']] as const){const option=el('option','',t(name));option.value=String(value);select.append(option);}select.value=String(draft.values.hand);select.onchange=()=>draft.values.hand=Number(select.value);label.append(select);form.append(label);}
        else{const input=field(['segments','tubeSegments','detail','profileSegments','arcSegments'].includes(parameter.key)?surfaceDetail:form,draft.preset==='screw'&&parameter.key==='slotWidth'&&draft.driveStyle==='hex'?'Socket width across flats (mm)':draft.preset==='screw'&&parameter.key==='slotWidth'&&draft.driveStyle==='cross'?'Drive width (mm)':draft.preset==='screw'&&parameter.key==='headDiameter'&&draft.headStyle==='hex'?'Head width across flats (mm)':parameter.label,draft.values[parameter.key],value=>draft.values[parameter.key]=Number(value),'number',String(parameter.step));input.min=String(parameter.min);input.max=String(parameter.max);parameterInputs.set(parameter.key,input);if(draft.preset==='loft'&&parameter.key==='wallThickness')input.title=t('0 makes a solid transition');if(draft.preset==='dovetail'&&parameter.key==='clearance')input.title=t('Clearance offsets profile faces; slide length stays unchanged');}
      }
      if(draft.preset==='screw'){
       refreshScrewFields=()=>{
        const hide=(key:string,hidden:boolean)=>{const input=parameterInputs.get(key)??screwExtraFields.get(key);if(input)input.parentElement!.hidden=hidden;};
        const rename=(key:string,label:string)=>{const input=parameterInputs.get(key);if(input){input.setAttribute('aria-label',t(label));input.parentElement!.querySelector('.field-name')!.textContent=t(label);}};
        hide('headHeight',['countersunk','headless'].includes(draft.headStyle??''));hide('headDiameter',draft.headStyle==='headless');hide('slotWidth',draft.driveStyle==='none');
        hide('driveDepth',draft.version!==2||draft.driveStyle==='none');hide('threadAngle',draft.version!==2);hide('headAngle',draft.version!==2||draft.headStyle!=='countersunk');
        rename('headDiameter',draft.headStyle==='hex'?'Head width across flats (mm)':'Head diameter (mm)');rename('slotWidth',draft.driveStyle==='hex'?'Socket width across flats (mm)':draft.driveStyle==='cross'?'Drive width (mm)':'Drive slot width (mm)');
       };refreshScrewFields();
      }
      if(draft.preset==='tube'||draft.preset==='washer'||draft.preset==='bent-tube'){
       const bore=field(form,'Bore diameter (mm)',draft.values.outerDiameter-2*draft.values.wallThickness,value=>{draft.values.wallThickness=(draft.values.outerDiameter-Number(value))/2;parameterInputs.get('wallThickness')!.value=String(draft.values.wallThickness);},'number','.1');bore.min='.01';
       for(const key of ['outerDiameter','wallThickness'])parameterInputs.get(key)!.addEventListener('change',()=>{bore.value=String(Number((draft.values.outerDiameter-2*draft.values.wallThickness).toFixed(6)));});
      }
      if(draft.preset==='countersink'||draft.preset==='finishing-washer'){
       const diameterKey=draft.preset==='countersink'?'recessDiameter':'seatDiameter';
       const seatDepth=()=>Number(((draft.values[diameterKey]-draft.values.boreDiameter)/2/Math.tan(draft.values.seatAngle*Math.PI/360)).toFixed(4));
       const derived=field(form,'Seat depth (mm)',seatDepth(),()=>{},'number','.1');derived.readOnly=true;derived.title=t('Calculated from diameters and seat angle');
       for(const key of ['boreDiameter',diameterKey,'seatAngle'])parameterInputs.get(key)!.addEventListener('input',()=>{const v=Object.fromEntries([...parameterInputs].map(([key,input])=>[key,Number(input.value)]));const value=(v[diameterKey]-v.boreDiameter)/2/Math.tan(v.seatAngle*Math.PI/360);derived.value=Number.isFinite(value)&&value>0?String(Number(value.toFixed(4))):'';});
      }
      if(surfaceDetail.children.length>1)form.append(surfaceDetail);
      const apply=button('Apply shape parameters',async()=>{const expected=session.state.revision;apply.disabled=true;try{const fragment=createPresetDocument(draft.preset,'BRICKWRIGHT',{recipe:draft});await client.evaluate(fragment);if(disposed)return;if(session.state.revision!==expected)throw new Error(t('The model changed while generating this shape. Apply again.'));session.replaceGenerated(id,fragment);await whenIdle();}finally{apply.disabled=false;}},form,'primary');if(n.generator){const advanced=el('details');advanced.append(el('summary','',t('Advanced')));button('Detach generator',()=>session.detachGenerator(id),advanced);form.append(advanced);}inspector.append(form);
    }
    // A QR code or an icon tag does not keep what it was made from: give it anew to change it.
    if(!recipe&&['qr','icon-tag'].includes(n.physics?.sourcePreset??'')){
      const preset=n.physics!.sourcePreset!,form=el('div','shape-parameters');
      const rebuild=async(text:string,svg?:string)=>{const expected=session.state.revision,fragment=createPresetDocument(preset,text,{svg});await client.evaluate(fragment);if(disposed)return;if(session.state.revision!==expected)throw new Error(t('The model changed while generating this shape. Apply again.'));session.replaceGenerated(id,fragment);await whenIdle();};
      if(preset==='qr'){const input=field(form,'QR code content','',value=>{if(value.trim())run(()=>rebuild(value));},'text');input.placeholder='https://';}
      else{
        const file=el('input');file.type='file';file.accept='.svg,image/svg+xml';file.hidden=true;file.setAttribute('aria-label',t('Icon SVG file'));
        file.onchange=()=>run(async()=>{const given=file.files?.[0];if(!given)return;if(given.size>65536)throw new Error(t('SVG exceeds 64 KiB'));await rebuild('',await given.text());});
        form.append(file);button('Choose an SVG icon',()=>file.click(),form);
      }
      inspector.append(form);
    }
    if(n.kind==='mesh'&&!n.surface){
      inspector.append(el('p','hint',t('Triangle mesh — exact Round, Bevel and Hollow require a solid body (primitive, sketch, code or STEP).')));
    }
    if(n.kind==='code')editButton('Edit code',()=>codePanel.open(id),inspector);
    if(n.kind==='surface'){
      inspector.append(el('p','hint',t`Open sheet, ${n.display?.openEdges?.length??0} open edges: never printed or exported as a solid.`));
      if(n.from==='along')editButton('Change distance',()=>beginTool(editSurfaceTool({doc:session.state.document,node:n})),inspector);
    }
    if(n.kind==='mirror')editButton('Edit mirror',()=>openMirrorTool(id,true),inspector);
    if(n.kind==='rib')editButton('Edit rib',()=>ribPanel.open(id,true),inspector);
    if(n.kind==='code'&&n.sweep)inspector.append(iconButton('Pipe',t('Edit sweep'),()=>run(()=>openSweep(undefined,id))));
    if(n.kind==='loft'){
      editButton('Edit loft',()=>run(()=>{pathSweepPanel.close();partSelection.leave();loftPanel.open(id);}),inspector);
      if(staleExactFeatures(session.state.document,[id]).includes(id))button('Recompute exact',()=>recomputeExact(),inspector);
    }
    if(n.kind==='split'){inspector.append(el('p','hint',t`Split at ${n.normal.map(v=>Number(v.toFixed(4))).join(', ')} · ${String(n.offset)} mm · ${n.side==='positive'?t('+ side'):t('− side')}`));editButton('Edit split',()=>run(()=>openSplitTool(id,true)),inspector);}
    if(n.kind==='pattern')editButton('Edit pattern',()=>openPatternTool(id,true),inspector);
    if(n.kind==='exact-feature'){
      const size=n.operation==='mark'?session.state.document.sketches?.[n.sketchId!]?.name??'':typeof n.size==='number'?n.operation==='draft'||n.operation==='bend'?`${n.size}°`:`${n.size} mm`:n.size,stale=staleExactFeatures(session.state.document,[id]).includes(id);
      inspector.append(el('p','hint',t`Exact ${['replace-faces','move-faces','remove-faces','offset-faces','offset-pull','dome-faces','split-faces'].includes(n.operation)?toolTitle(n.operation)!:n.operation==='mark'?t('Split face'):t(n.operation)} · ${size} · ${stale?t('out of date'):t('up to date')}`));
      if(n.operation==='flange'||n.operation==='bend'||n.operation==='cutout'||n.operation==='hem')button(n.operation==='flange'?'Change flange':n.operation==='bend'?'Change bend':n.operation==='hem'?'Change hem':'Change cut-out',()=>changeFeature(id),inspector);
      if(isSurfaceOperation(n.operation))button(n.operation==='thicken'?'Change thickness':n.operation==='split'?'Change cut':n.operation==='sheet-fillet'?'Change fillet':n.operation==='trim'?'Change trim':n.operation==='extend'?'Change extension':'Change join',()=>changeFeature(id),inspector);
      if(n.display?.sheet)inspector.append(el('p','hint',t`Open sheet, ${n.display.openEdges?.length??0} open edges: never printed or exported as a solid.`));
      if(isToolOperation(n.operation))button(n.operation==='fillet'?'Change rounding':n.operation==='chamfer'?'Change bevel':n.operation==='draft'?'Change tilt':n.operation==='shell'?'Change hollow':n.operation==='offset-pull'?'Change offset and pull':'Change',()=>changeFeature(id),inspector);
      const recompute=button('Recompute exact',()=>recomputeExact(),inspector);recompute.disabled=!stale;
    }
    if(n.kind==='hole'){
      inspector.append(el('p','hint',describeHole(n)));
      editButton('Edit standard hole',()=>run(()=>openHoleTool(undefined,id)),inspector);
      button('Fasten this hole',()=>fasteningPanel.openFasten([id]),inspector);
    }else if(session.state.document.roots.includes(id)&&n.kind==='boolean'){
      const holes:string[]=[],walk=(key:string)=>{const node=session.state.document.nodes[key];if(node?.kind==='hole')holes.push(key);else if(node?.kind==='boolean')node.inputs.forEach(walk);};walk(id);
      if(holes.length)button(t`Fasten holes (${holes.length})`,()=>fasteningPanel.openFasten(holes),inspector);
    }
    if(n.kind==='instance'){
      // A linked instance (document version 51): its part is edited, the instance only placed.
      const part=session.state.document.nodes[n.source];
      inspector.append(el('p','hint',t`Linked instance of ${part?.name??n.source}: edit the part to change every instance.`));
      button('Select the part',()=>session.select([n.source]),inspector);
      button('Unlink',()=>session.unlinkInstances([id]),inspector);
    }
    if(n.kind==='exact-body'){
      const from=n.origin?t`from ${n.origin.file}, body ${n.origin.body} of ${n.origin.bodies}`:n.freeform?t('freeform'):t('imported');
      inspector.append(el('p','hint',t`Exact body (STEP B-rep) ${from} · volume ${Number(n.measures.volume.toPrecision(9))} mm³`));
      if(n.freeform)editButton('Edit freeform cage',()=>freeformPanel.open(n.freeform!.cage.closed?'box':'sheet',id),inspector);
    }
    if(n.kind==='extrusion'||n.kind==='revolution'){
      const doc=session.state.document,sketch=doc.sketches![n.sketchId];
      const planeName=isFacePlane(sketch.plane)?describeFaceName(doc,sketch.plane.face):isDatumPlane(sketch.plane)?doc.datumPlanes?.[sketch.plane.datum]?.name??'datum':t`${sketch.plane} plane`;
      inspector.append(el('p','hint',t`${sketch.name} · ${t(sketch.profile.kind)} · ${planeName}`));
      if(!isFacePlane(sketch.plane))button('Edit sketch',()=>openPlaneSketch(n.sketchId,id),inspector);
      if(n.kind==='revolution'||sketch.profile.kind!=='drawing')
        button(n.kind==='extrusion'?'Edit sketch & extrusion':'Edit sketch & revolution',()=>sketchPanel.open(id),inspector);
    }
    if(n.kind==='extrusion'){
      button('Revolve this sketch',()=>openPlaneSolid(n.sketchId,true),inspector);
      button('Create drawing sheet',()=>drawingPanel.open({featureId:id}),inspector);
      if(options.onExport&&!n.provenance?.length){
        const exportProfile=button('Export sketch as DXF',()=>options.onExport!(exportSketchDxf(session.state.document,id)),inspector);
        exportProfile.title=t('Export the 2D profile at sketch dimensions in millimetres.');
        const exportDwg=button('Export sketch as DWG',async()=>{
         const doc=session.state.document;
         exportDwg.disabled=true;
         try{
          const file=await exportSketchDwg(doc,id,fileLifetime.signal);
          if(!disposed&&session.state.document.id===doc.id)await options.onExport!(file);
         }catch(error){if(!disposed&&session.state.document.id===doc.id)throw error;}
         finally{exportDwg.disabled=false;}
        },inspector);
        exportDwg.title=exportProfile.title;
        const exportTemplate=button('Export drilling template (PDF)',()=>options.onExport!(exportSketchPdf(session.state.document,id)),inspector);
        exportTemplate.title=t('Download an A4 sketch-plane template with hole centers at 1:1 scale.');
      }
    }
    const graph=designGraph(session.state.document),entries=new Map(graph.map(e=>[e.key,e])),upstream=new Set<string>();
    const visitInput=(key:string)=>{if(upstream.has(key))return;upstream.add(key);entries.get(key)?.dependencies.forEach(visitInput);};visitInput(`feature:${id}`);
    const dimensions=graph.filter(e=>e.kind==='parameter'&&upstream.has(e.key));
    if(dimensions.length&&session.state.document.parametric){
      const design=el('details','design-inputs');design.open=true;design.append(el('summary','',t('Design inputs')));const values=evaluateParameters(session.state.document.parametric);
      const withValue=(parameter:string,expression:string)=>{const next=structuredClone(session.state.document.parametric!);next.parameters[parameter].expression=expression;return next;};
      design.append(designInputs(dimensions.map(({id:key,label})=>{const p=session.state.document.parametric!.parameters[key];return {id:key,label,unit:p.unit,expression:p.expression,value:values[key].value};}),{
        async change(key,expression){dragPreview.stop();await session.setParametricWithOutlineSolve(withValue(key,expression),solveOutlinePoints,fileLifetime.signal);},
        preview(key,expression){if(expression===undefined)dragPreview.stop(true);else dragPreview.show(async()=>{const trial=createCadSession(session.state.document,{kernels:session.kernels});await trial.setParametricWithOutlineSolve(withValue(key,expression),solveOutlinePoints,fileLifetime.signal);return trial.state.document;});},
        fail(error){if(!disposed)void run(()=>{throw error;});},
      }));
      inspector.append(design);
    }
    const primitiveFields=el('div','primitive-parameters');inspector.append(primitiveFields);
    if(isCube(n)&&n.kind==='box'){field(primitiveFields,'Edge length (mm)',n.size[0]*n.transform.scale[0],value=>{const edge=Number(value)/session.state.document.nodes[id].transform.scale[0];session.update(id,{size:[edge,edge,edge]});},'number','0.1');}
    else if (n.kind === 'box') {
      (['Width', 'Depth', 'Height'] as const).forEach((label, i) => field(primitiveFields, `${label} (mm)`, n.size[i], value => { const size = [...n.size] as Vec3; size[i] = Number(value); session.update(id, { size }); }, 'number', '0.1'));
    } else if (n.kind === 'cylinder' || n.kind === 'sphere') {
      field(primitiveFields, 'Radius (mm)', n.radius, value => session.update(id, { radius: Number(value) }), 'number', '0.1');
      if (n.kind === 'cylinder') field(primitiveFields, 'Height (mm)', n.height, value => session.update(id, { height: Number(value) }), 'number', '0.1');
      field(primitiveFields, 'Segments', n.segments, value => session.update(id, { segments: Number(value) }), 'number', '4');
    } else if (constructionInputs(n).length&&!recipe&&!n.physics?.sourcePreset&&!n.reference) {
      const sources=el('details','construction-sources');sources.append(el('summary','',t('Edit source shapes')));for(const sourceId of constructionInputs(n)){const source=session.state.document.nodes[sourceId];button(t`Edit ${source.name}`,()=>{session.select([sourceId]);viewport.canvas.focus({preventScroll:true});},sources);}inspector.append(sources);
      if(n.kind==='boolean')button('Separate operands', () => session.separate(id), inspector);
    }
    button('Reset transform', () => session.update(id, { transform: identityTransform() }), inspector);
    if(!n.reference&&n.role!=='hole' && session.state.document.roots.includes(id)) {
      const physics=el('details','physics-settings');physics.append(el('summary','',t('Physics material')));inspector.append(physics);
      const p=n.physics??defaultPartPhysics();
      const materialLabel=el('label','field',t('Material preset')),material=el('select');material.setAttribute('aria-label',t('Material preset'));for(const preset of [{id:'custom',name:'Custom'},...physicsMaterials]){const option=el('option','',t(preset.name));option.value=preset.id;material.append(option);}material.value=p.material??'custom';material.onchange=()=>{if(material.value!=='custom')run(()=>session.applyPhysicsMaterial(material.value,[id]));};materialLabel.append(material);physics.append(materialLabel);
      for(const [key,label,step] of [['densityKgM3','Density (kg/m³)','10'],['friction','Friction','0.05'],['restitution','Restitution','0.05']] as const)field(physics,label,p[key],value=>session.update(id,{physics:{...p,material:'custom',[key]:Number(value)}}),'number',step);
      const label=el('label','field',t('Body motion'));const select=el('select');select.setAttribute('aria-label',t('Body motion'));for(const motion of ['dynamic','static'] as const){const option=el('option','',t(motion==='dynamic'?'Dynamic':'Fixed in world'));option.value=motion;select.append(option);}select.value=p.motion;select.addEventListener('change',()=>run(()=>session.update(id,{physics:{...p,motion:select.value as 'dynamic'|'static'}})));label.append(select);physics.append(label);
      const proxyLabel=el('label','field',t('Collision proxy')),proxySelect=el('select');proxySelect.setAttribute('aria-label',t('Collision proxy'));for(const [value,text] of [['compound','Auto (compound)'],['convex-hull','Convex hull'],['box','Bounding box'],['none','None (no collision)']] as const){const option=el('option','',t(text));option.value=value;proxySelect.append(option);}proxySelect.value=p.collisionMode??'compound';proxySelect.addEventListener('change',()=>run(()=>{const next={...p};const mode=proxySelect.value as CollisionProxyMode;if(mode==='compound')delete next.collisionMode;else next.collisionMode=mode;session.update(id,{physics:next});}));proxyLabel.append(proxySelect);physics.append(proxyLabel);
      const massSection=el('details','mass-override-settings');massSection.open=!!p.massOverride;massSection.append(el('summary','',t('Mass & inertia override')));physics.append(massSection);
      const bodyMesh=built?.bodies.find(b=>b.id===id);
      const computedMassKg=bodyMesh?bodyMesh.volume*p.densityKgM3*1e-9:undefined;
      if(computedMassKg!==undefined&&computedMassKg>0)massSection.append(el('small','hint',t`Geometry mass: ${computedMassKg.toFixed(4)} kg`));
      const ov=p.massOverride;
      const optInput=(text:string,value:number|undefined,step:string,placeholder:string)=>{const wrap=el('label','field',t(text)),input=el('input');input.type='number';input.step=step;input.placeholder=placeholder;input.setAttribute('aria-label',t(text));if(value!==undefined)input.value=String(value);wrap.append(input);massSection.append(wrap);return input;};
      const massInput=optInput('Mass override (kg)',ov?.massKg,'0.001',computedMassKg!==undefined?computedMassKg.toFixed(4):'');
      const comInputs=(['X','Y','Z'] as const).map((axis,i)=>optInput(`Center of mass ${axis} (mm)`,ov?.centerOfMassMm?.[i],'0.1',''));
      const inertiaInputs=(['Ixx','Iyy','Izz'] as const).map((axis,i)=>optInput(`Inertia ${axis} (kg·mm²)`,ov?.inertiaKgMm2?.[i],'0.1',''));
      const massActions=el('div','mass-override-actions');Object.assign(massActions.style,{display:'flex',gap:'6px',flexWrap:'wrap',marginTop:'6px'});
      const applyMassBtn=button('Apply mass override',()=>{
        const next:PartMassOverride={};
        const rawMass=massInput.value.trim();if(rawMass!=='')next.massKg=Number(rawMass);
        const rawCom=comInputs.map(i=>i.value.trim());
        if(rawCom.some(v=>v!=='')){if(rawCom.some(v=>v===''))throw new Error(t('Enter all three center of mass coordinates'));next.centerOfMassMm=rawCom.map(Number) as Vec3;}
        const rawI=inertiaInputs.map(i=>i.value.trim());
        if(rawI.some(v=>v!=='')){if(rawI.some(v=>v===''))throw new Error(t('Enter all three diagonal inertia values'));next.inertiaKgMm2=rawI.map(Number) as Vec3;}
        session.setMassOverride(id,Object.keys(next).length?next:undefined);
      },massActions);
      applyMassBtn.style.minHeight='44px';
      const resetMassBtn=button('Reset to geometry',()=>session.setMassOverride(id,undefined),massActions);
      resetMassBtn.style.minHeight='44px';resetMassBtn.disabled=!ov;
      massSection.append(massActions);
      const gizmoWrap=el('label','field'),gizmoCheck=el('input');gizmoCheck.type='checkbox';gizmoCheck.setAttribute('aria-label',t('Show CoM & inertia axes'));
      gizmoCheck.onchange=()=>{
        if(!gizmoCheck.checked||!bodyMesh){viewport.setInertiaOverlay(null);return;}
        const [insp]=inspectBodies([bodyMesh]);
        if(!insp){viewport.setInertiaOverlay(null);return;}
        const mp=massProperties(insp,p.densityKgM3);
        const radiusMm=Math.max(5,Math.hypot(insp.sizeMm[0],insp.sizeMm[1],insp.sizeMm[2])/2);
        const centerMm=(ov?.centerOfMassMm?new Vector3(...ov.centerOfMassMm).toArray():mp.centroidMm) as Vec3;
        viewport.setInertiaOverlay([{centerMm,axes:mp.principalAxes as Vec3[],radiusMm}]);
      };
      gizmoWrap.append(gizmoCheck,document.createTextNode(t('Show CoM & inertia axes')));
      massSection.append(gizmoWrap);
      if(p.intent!=='rigid')physics.append(Object.assign(el('p','hint',t`Mechanical role: ${t(p.intent)}`),{title:t`Mechanical role: ${t(p.intent)}. Rigid collision preview does not qualify elastic behavior, mating fit or a complete mechanism.`}));
      if(session.state.document.joints?.some(j=>j.bodyA===id||j.bodyB===id))button('Detach joints',()=>session.detachJoints([id]),inspector);
    }
    const bindings=session.state.document.parametric?.bindings.filter(binding=>binding.nodeId===id)??[];
    for(const binding of bindings){const label=isCube(n)&&binding.property==='width'?'Edge length (mm)':propertyLabels[binding.property];if(!label)continue;const input=Array.from(inspector.querySelectorAll('input')).find(input=>input.getAttribute('aria-label')===t(label));if(input){input.disabled=true;input.title=t`Driven by ${binding.expression}`;input.parentElement?.append(el('small','driven-expression',`= ${binding.expression}`));}}
    if(bindings.length)editButton('Edit driving expressions',()=>parametersPanel.open(),inspector);
  }
  const readyMessage=()=>toolSession.active?toolSession.status:!session.state.document.roots.length?t('Add a solid to begin'):session.state.selection.length===1&&!partSelection.active&&partSelection.enterable(session.state.selection[0])?t('Tap the body again to choose an edge or a face.'):t('Ready · mm · Z up');
  function applyBuiltResult(viewDoc: CadDocument, revision: number, gen: number, result: GeometryResult) {
    built = result; builtDoc = viewDoc; builtRevision = revision; builtKey = `${revision}:${gen}`; geometryError = ''; errorPanel.hidden = true; delete errorPanel.dataset.ask; viewport.setHidden(viewState(viewDoc).hidden,false);viewport.setDisplayStyle(viewState(viewDoc).style);viewport.update(result); empty.hidden = !!viewDoc.roots.length;
    stats.textContent = viewDoc.roots.length === 1 ? t`${viewDoc.roots.length} body · ${result.triangles.toLocaleString()} triangles · ${result.volume.toLocaleString(undefined, { maximumFractionDigits: 1 })} mm³` : t`${viewDoc.roots.length} bodies · ${result.triangles.toLocaleString()} triangles · ${result.volume.toLocaleString(undefined, { maximumFractionDigits: 1 })} mm³`;
    message.textContent = operationError || readyMessage();
    host.dataset.state = 'ready'; host.dataset.triangles = String(result.triangles);
    for (const w of waiters) w.resolve(result); waiters.clear();
  }
  function syncInspectorTransformValues() {
    const selection = session.state.selection;
    if (!selection.length) return;
    const node = session.state.document.nodes[selection[0]];
    if (node) {
      for (const key of ['position', 'rotation', 'scale'] as const) {
        const inputs = inspectorTransformInputs[key];
        for (let i = 0; i < 3; i++) {
          const input = inputs[i];
          if (input && shadow.activeElement !== input) input.value = String(node.transform[key][i]);
        }
      }
      // A Cube shows its edge after scaling.
      if (isCube(node) && node.kind === 'box') {
        const edge = [...inspector.querySelectorAll<HTMLInputElement>('.primitive-parameters input')].find(input => input.getAttribute('aria-label') === t('Edge length (mm)'));
        if (edge && shadow.activeElement !== edge) edge.value = String(node.size[0] * node.transform.scale[0]);
      }
    }
    const bodies = built?.bodies.filter(body => selection.includes(body.id)) ?? [];
    if (bodies.length) {
      for (const [i, axis] of (['X', 'Y', 'Z'] as const).entries()) {
        const input = inspectorSizeInputs[axis];
        if (input) {
          const size = Math.max(...bodies.map(body => body.bounds.max[i])) - Math.min(...bodies.map(body => body.bounds.min[i]));
          input.value = String(Number(size.toFixed(3)));
        }
      }
    }
  }
  /** The model as saved cannot be built: say so, with Undo at hand, and let the note be put away. */
  function showGeometryError(){
    const actions=el('div','error-actions'),undo=iconButton('Undo',t('Undo'),()=>run(()=>session.undo())),close=iconButton('Close',t('Close'),()=>{errorPanel.hidden=true;viewport.canvas.focus({preventScroll:true});});
    undo.disabled=!session.state.canUndo;actions.append(undo,close);
    errorPanel.replaceChildren(el('p','',t`${geometryError.replace(/^feature [0-9a-f-]{36}: /,'')} Showing the previous geometry. Fix the edit or Undo.`),actions);
  }
  async function buildLatest() {
    const targetKey=()=>`${session.state.revision}:${rollbackGen}`;
    if (running || disposed || builtKey === targetKey()) return;
    // Fast path: pure rigid transforms of independent root bodies update synchronously without
    // a worker round-trip or "Building solid…" stall.
    {
      const { document: doc, revision } = session.state;
      const gen = rollbackGen;
      syncRollbackBar();
      const viewDoc = rollback ? documentAtStep(doc, rollback.rootId, rollback.stepId).document : doc;
      const fast = tryRigidTransformResult(builtDoc, built, viewDoc);
      if (fast) {
        client.primeBodies(viewDoc, fast.result);
        applyBuiltResult(viewDoc, revision, gen, fast.result);
        refreshButtons();
        return;
      }
    }
    running = true; host.dataset.state = 'building';
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => { busyTimer = undefined; if (running && !disposed) busy.hidden = false; }, 150);
    while (!disposed && builtKey !== targetKey()) {
      const { document: doc, revision } = session.state;
      const gen = rollbackGen;
      syncRollbackBar();
      const viewDoc = rollback ? documentAtStep(doc, rollback.rootId, rollback.stepId).document : doc;
      const fast = tryRigidTransformResult(builtDoc, built, viewDoc);
      if (fast) {
        applyBuiltResult(viewDoc, revision, gen, fast.result);
        continue;
      }
      try {
        const result = await client.evaluate(viewDoc);
        if (disposed) break;
        if (revision !== session.state.revision || gen !== rollbackGen) continue;
        applyBuiltResult(viewDoc, revision, gen, result);
        // The solids are as they were saved, but a sketch follows a body that has changed.
        if(autoRecomputeRevision===revision&&outOfDate(doc)){autoRecomputeRevision=undefined;run(()=>recomputeExact(true));}
      } catch (e) {
        if (disposed) break; if (revision !== session.state.revision || gen !== rollbackGen) continue;
        builtRevision = revision; builtKey = `${revision}:${gen}`; built = null; builtDoc = null; geometryError = e instanceof Error ? e.message : String(e); showGeometryError(); delete errorPanel.dataset.ask; errorPanel.hidden = false; host.dataset.state = 'error'; report(e);
        if(e instanceof FeatureEvaluationError&&e.code===STALE_EXACT_CODE&&autoRecomputeRevision===revision){autoRecomputeRevision=undefined;run(()=>recomputeExact(true));}
        for (const w of waiters) w.reject(new Error(geometryError)); waiters.clear();
      }
    }
    clearTimeout(busyTimer); busyTimer = undefined;
    running = false; busy.hidden = true; refreshButtons();
  }
  function refreshNextStep() {
    if (disposed || running || operationError || toolSession.active || partSelection.active) {
      nextStepButton.hidden = true; nextStepAction = undefined; return;
    }
    const state = session.state;
    const roots = state.selection.filter(id => state.document.roots.includes(id));
    if (!state.document.roots.length) {
      nextStepButton.textContent = t('Add a shape');
      nextStepAction = () => picker.open(true);
      nextStepButton.hidden = false;
    } else if (state.selection.length === 1 && partSelection.enterable(state.selection[0])) {
      nextStepButton.textContent = t('Choose edge or face');
      nextStepAction = () => { partSelection.enter(); };
      nextStepButton.hidden = false;
    } else if (roots.length >= 2) {
      nextStepButton.textContent = t('Combine');
      nextStepAction = () => session.combine('union');
      nextStepButton.hidden = false;
    } else {
      nextStepButton.hidden = true; nextStepAction = undefined;
    }
  }
  function refreshButtons() {
    refreshNextStep();
    const state = session.state; const roots = state.selection.filter(id => state.document.roots.includes(id));
    // The menu's availability first; the toolbar's own rules below are as strict or stricter.
    for(const item of menuItems()){const b=menuButtons.get(item.command);if(b)b.disabled=!item.enabled;}
    save.disabled=!canSave;
    undoButton.disabled = !state.canUndo; redoButton.disabled = !state.canRedo; duplicateButton.disabled = deleteButton.disabled = !roots.length;
    cutButton.disabled=copyButton.disabled=!roots.length;
    dropButton.disabled = !roots.length || running || builtRevision !== state.revision || !built;
    patternButton.disabled=mirrorButton.disabled=splitButton.disabled=running||state.selection.length!==1||roots.length!==1||!!state.document.nodes[roots[0]]?.reference;for(const button of toolButtons)button.disabled=patternButton.disabled;
    opButtons.forEach(b => { b.disabled = roots.length < 2; });
    {const none=!state.selection.some(id=>state.document.roots.includes(id));for(const control of selectionActions)control.disabled=running||none&&control.dataset.action!=='paste';}
    refreshExportAttribution();
    exportButton.disabled = exportRun.disabled = sliceMenuButton.disabled = slicerMenuButton.disabled = exporting || !options.onExport || running || !built || !built.triangles || builtRevision !== state.revision;
    if (openSlicerButton) openSlicerButton.disabled = exportButton.disabled;
    palette.refresh();
    printabilityButton.disabled = running || !built || !built.triangles || builtRevision !== state.revision;
    manufacturingButton.disabled = printabilityButton.disabled;
    run(()=>options.onCommandStateChange?.(commandState()));
  }
  function menuItems():EditorMenuItem[]{
    const state=session.state,roots=state.selection.filter(id=>state.document.roots.includes(id)),base=commandState();
    return resolveEditorMenu({canUndo:base.canUndo,canRedo:base.canRedo,hasSelection:base.hasSelection,canDelete:base.canDelete,canCombine:base.canCombine,canExport:base.canExport,hasBodies:base.hasBodies,
      oneBody:state.selection.length===1&&roots.length===1&&!state.document.nodes[roots[0]]?.reference&&!running,canDraw:drawingAssemblyAvailable(state.document),hasExactSheet:!!exactDrawingSheet(state.document)},options.presetProjects?new Set():new Set(['robot-projects']));
  }
  /** The first chosen body, split where the second lies in it. */
  function splitChosen(keepTool:boolean){
    const chosen=session.state.selection.filter(id=>session.state.document.roots.includes(id));
    if(chosen.length!==2)throw new Error(t('Select the body to split, then the body that cuts it'));
    session.splitByBody(chosen[0],chosen[1],{keepTool});
  }
  function commandState():CadCommandState {const state=session.state,roots=state.selection.filter(id=>state.document.roots.includes(id));return {canUndo:state.canUndo,canRedo:state.canRedo,hasSelection:!!state.selection.length,canDelete:!!roots.length,canCombine:roots.length>=2,canExport:!!options.onExport&&!exporting&&!running&&!!built?.triangles&&builtRevision===state.revision,hasBodies:!!state.document.roots.length,ready:!running&&builtRevision===state.revision&&!!built};}
  refreshCurves();refreshHidden();
  const unsubscribe = session.subscribe(state => {if(placing&&(state.document.id!==placing.projectId||state.revision!==placing.revision))cancelShapePlacement();
    if (disposed) return;refreshCurves();refreshHidden();
    const selection = JSON.stringify(state.selection);
    const sameSelection = selection === lastSelection;
    if (state.revision !== lastRevision) {
      lastRevision = state.revision; operationError = '';
      const rigidOnly = sameSelection && !rollback && !running && !!tryRigidTransformResult(builtDoc, built, state.document);
      if (rigidOnly) {
        void buildLatest();
        syncInspectorTransformValues();
        sweepPanel.modelChanged();
        run(() => options.onDocumentChange?.(state.document, state.revision));
      } else {
        buildTree(); buildInspector(); sweepPanel.modelChanged();
        run(() => options.onDocumentChange?.(state.document, state.revision)); void buildLatest();
      }
    } else { buildTree(); buildInspector(); }
    if (!sameSelection) { lastSelection = selection; viewport.setSelection(state.selection);if(!operationError&&!running&&built)message.textContent=readyMessage(); run(() => options.onSelectionChange?.(state.selection)); }
    refreshButtons();
  });
  const keyboard = (event: KeyboardEvent) => {
    const editable = event.composedPath().some(x => x instanceof HTMLInputElement || x instanceof HTMLTextAreaElement || x instanceof HTMLSelectElement);
    const command = event.ctrlKey || event.metaKey; const key = event.key.toLowerCase(); let action: (() => unknown) | undefined;
    if(command&&event.code==='Backquote'&&!event.altKey){event.preventDefault();event.stopPropagation();terminal.toggle();return;}
    if(!editable&&key==='enter'&&terminal.controller.state.prompt?.command==='select'){event.preventDefault();event.stopPropagation();void terminal.controller.submit('').then(()=>terminal.focus());return;}
    if(command&&event.shiftKey&&key==='p'&&!event.altKey){
      event.preventDefault();event.stopPropagation();palette.open();return;
    }
    if(editable&&key!=='escape'&&!(command&&key==='s'))return;
    if(editable&&(key==='escape'||command&&key==='s'))(event.composedPath()[0] as HTMLElement).blur();
    if(placing&&!command&&['h','s'].includes(key)){placing.role=key==='h'?'hole':'solid';viewport.setPlacementRole(placing.role);event.preventDefault();event.stopPropagation();return;}
    if(placing&&(key==='delete'||key==='backspace')){cancelShapePlacement();event.preventDefault();event.stopPropagation();return;}
    // Enter in the view goes into the selected body: its edges and faces, without a tap.
    if(!editable&&!command&&key==='enter'&&event.composedPath()[0]===viewport.canvas&&partSelection.enter()){event.preventDefault();event.stopPropagation();return;}
    if (command && key === 'z') action = () => event.shiftKey ? redoStep() : undoStep();
    else if (command && key === 'y') action = redoStep;
    else if (command && key === 's') action = () => deliver('bcad');
    else if (command && key === 'a') action = selectAll;
    else if(command&&key==='g')action=()=>event.shiftKey?session.separate(session.state.selection[0]):session.combine('union');
    else if(event.ctrlKey&&!event.metaKey&&!event.altKey&&key==='h')action=()=>executeCommand(event.shiftKey?'show-all':'hide-body');
    else if(!command&&event.shiftKey&&key==='i')action=()=>executeCommand('isolate-body');
    else if(!command&&key==='h'&&session.state.selection.length)action=()=>session.setRole('hole');
    else if(!command&&key==='s'&&session.state.selection.length)action=()=>session.setRole('solid');
    else if (!command && key === 'c') action=()=>setSurfaceSnap(!viewport.surfaceSnap);
    else if (!command && key === 'd') action = () => viewport.dropSelection();
    else if (command && key === 'd') action = () => runSmartDuplicate();
    else if (command && key === 'c') action=()=>copySelection();
    else if (command && key === 'x') action=()=>copySelection(true);
    else if (command && key === 'v') action=()=>pasteSelection();
    else if ((command && key === 'k') || (!command && event.shiftKey && key === 'a')) action = () => picker.open(true);
    else if (key === 'delete' || key === 'backspace') action = () => deleteSelection();
    else if (key === 'escape') action = () => {if(terminal.controller.state.prompt){terminal.controller.cancel();return;}const openMenu=menus.find(menu=>menu.open);if(openMenu){openMenu.open=false;openMenu.querySelector('summary')?.focus();return;}const cancelled=viewport.interacting;cancelShapePlacement(); viewport.cancelTransform();menus.forEach(menu=>menu.open=false);if(cancelled)return;if(mode!=='select')setMode('select');else session.select([]); };
    else if (key === 'v') action = () => setMode('select');
    else if (!command&&key === 'f') action = () => viewport.frame(undefined,!event.shiftKey);
    else if (!command&&key==='o')action=()=>projectionButton.click();
    else if (!command&&event.code==='NumpadDecimal')action=()=>viewport.frame(undefined,true);
    else if (!command&&['Numpad1','Numpad3','Numpad7'].includes(event.code))action=()=>viewport.setView(event.code==='Numpad1'?'front':event.code==='Numpad3'?'right':'top');
    else if (!command&&event.code==='Numpad5')action=()=>projectionButton.click();
    else if (!command&&key==='home')action=()=>viewport.frame();
    else if (!command&&['+','=','-','_'].includes(key))action=()=>viewport.zoom(key==='-'||key==='_'?1/1.2:1.2);
    else if (!command&&/^[1-6]$/.test(key))action=()=>{viewport.setView((['front','right','top','back','left','bottom'] as const)[Number(key)-1]);if(event.shiftKey)viewport.frame(undefined,true);};
    else if (key.startsWith('arrow')&&!session.state.selection.length)action=()=>command?viewport.pan(key==='arrowleft'?-30:key==='arrowright'?30:0,key==='arrowup'?-30:key==='arrowdown'?30:0):viewport.orbit(key==='arrowleft'?-Math.PI/6/.005:key==='arrowright'?Math.PI/6/.005:0,key==='arrowup'?-Math.PI/6/.005:key==='arrowdown'?Math.PI/6/.005:0);
    else if (!command && event.shiftKey && key === 'w') action = () => toggleFaceWorkplane();
    else if (key === 'w') action = () => setMode('translate');
    else if (key === 'e') action = () => setMode('rotate');
    else if (key === 'r') action = () => setMode('scale');
    else if (key.startsWith('arrow') && session.state.selection.length) action = () => { const fine=event.shiftKey||viewport.fine,d = (grid || .1)/(fine?10:1); viewport.nudge(key === 'arrowleft' ? -d : key === 'arrowright' ? d : 0, key === 'arrowup' && !event.altKey ? d : key === 'arrowdown' && !event.altKey ? -d : 0, event.altKey ? (key === 'arrowup' ? d : key === 'arrowdown' ? -d : 0) : 0,fine); };
    if (action) { event.preventDefault(); event.stopPropagation(); run(action); }
  }; shell.addEventListener('keydown', keyboard);
  // A dialog opened from a menu cannot give the focus back to its button, which is hidden by then. Without a focus in the
  // app no shortcut arrives, so the view takes it. For a moment the closed dialog's own field still counts as focused.
  const keepFocus=()=>{const active=(shell.getRootNode() as Document|ShadowRoot).activeElement;if(!disposed&&(!active||active===document.body||!active.checkVisibility({visibilityProperty:true})))viewport.canvas.focus({preventScroll:true});};
  shell.addEventListener('close',keepFocus,true);
  // Undo and Redo from a field whose value was already applied (it keeps the focus) go to the model.
  const stopTextEdits=trackTextEdits(shell);
  shell.addEventListener('keydown',event=>{
    const key=event.key.toLowerCase(),active=event.composedPath()[0];
    if(!(event.ctrlKey||event.metaKey)||event.altKey||key!=='z'&&key!=='y'||!(active instanceof HTMLInputElement||active instanceof HTMLSelectElement)||active.closest('dialog[open]')||undoesText(active))return;
    event.preventDefault();event.stopImmediatePropagation();active.blur();viewport.canvas.focus({preventScroll:true});
    run(key==='y'||event.shiftKey?redoStep:undoStep);
  },true);
  const dismissMenus=(event:Event)=>{const path=event.composedPath();for(const menu of menus)if(menu.open&&!path.includes(menu))menu.open=false;};document.addEventListener('pointerdown',dismissMenus,true);document.addEventListener('focusin',dismissMenus,true);
  function whenIdle(): Promise<GeometryResult> {
    if (disposed) return Promise.reject(new Error(t('Editor was disposed')));
    if (!running && builtRevision === session.state.revision) return built ? Promise.resolve(built) : Promise.reject(new Error(geometryError));
    return new Promise((resolve, reject) => { waiters.add({ resolve, reject }); });
  }
  // Written to the status line after the build, which writes there too.
  let importNote='';
  const attributionNote=({records,changed}:{records:number;changed:boolean})=>changed?t`Credits of ${records} sources were recorded again. The model in the file was changed since CrispCAD wrote it, so they count for every body.`:t`Credits of ${records} sources were recorded again.`;
  /** The exact kernel for a kernelCAD script: loaded when the first fillet, chamfer or shell asks for it. */
  const exactFileHost=()=>({run:(request:Parameters<typeof client.exact.run>[0],signal?:AbortSignal)=>{message.textContent=t('Computing fillets, chamfers and shells on the exact kernel…');return client.exact.run(request,signal);}});
  async function geometryDocument(name:string,bytes:Uint8Array):Promise<CadDocument>{
    // kernelCAD model scripts: one editable code body per part, with the licence's credits.
    if(isKernelCADFileName(name)){
      const read=await licencePanel.withConfirmation(confirmed=>importKernelCADFile(name,new TextDecoder('utf-8',{fatal:true}).decode(bytes),{},confirmed,exactFileHost(),fileLifetime.signal));
      if(!read)throw new Error(t('Not imported: the licence allows non-commercial use only.'));
      return read.fragment;
    }
    const kind=/\.(stl|obj|ply|3mf|step|stp)$/i.exec(name)?.[1].toLowerCase();
    const fragment=createDocument(name.replace(/\.(stl|obj|ply|3mf|step|stp)$/i,''));
    const meshes=kind==='step'||kind==='stp'?undefined:await licencePanel.withConfirmation(confirmed=>meshFileFragment(name,bytes,confirmed)??null);
    if(meshes===undefined&&kind!=='step'&&kind!=='stp')throw new Error(t('Not imported: the licence allows non-commercial use only.'));
    if(meshes){
      // One mesh body per object of the file, with its name and colour where the file gives them.
      // Shells written facing the wrong way (a void as extra solid) were turned on import.
      if(meshes.reoriented)message.textContent=kind==='stl'?t`Turned ${meshes.reoriented} mesh shells of the STL file to face the right way: a shell inside another is a sealed void.`:t`Turned ${meshes.reoriented} mesh shells of the file to face the right way: a shell inside another is a sealed void.`;
      if(meshes.attribution)importNote=attributionNote(meshes.attribution);
      if(meshes.open)importNote=[importNote,t`Not closed solids, shown as references and not printed: ${meshes.open.join(', ')}. Select one and choose Repair mesh.`].filter(Boolean).join(' ');
      return meshes.fragment;
    }else if(kind==='step'||kind==='stp'){
      message.textContent=t('Reading STEP geometry…');
      const meshes=await importStep(bytes,fileLifetime.signal);
      fragment.version=30;
      for(const mesh of meshes){
        const id=newId();
        fragment.nodes[id]={
          id,kind:'mesh',name:mesh.name.trim()||fragment.title,color:mesh.color,reference:true,surface:true,
          transform:identityTransform(),positions:Array.from(mesh.positions),indices:Array.from(mesh.indices)
        };
        fragment.roots.push(id);
      }
    }else throw new Error(t('Geometry import accepts STL, OBJ, PLY, 3MF and STEP files.'));
    return fragment;
  }
  async function openFile(name:string,bytes:Uint8Array){
    const expectedRevision=session.state.revision;
    const doc=/\.(stl|obj|ply|3mf|step|stp)$/i.test(name)?await geometryDocument(name,bytes):
      options.decodeProject?await options.decodeProject(bytes):parseDocument(new TextDecoder().decode(bytes));
    await client.evaluate(doc);
    if(disposed)return;
    if(session.state.revision!==expectedRevision)throw new Error(t('The model changed while opening the file. Try opening it again.'));
    session.load(doc);await whenIdle();viewport.frame();viewport.canvas.focus({preventScroll:true});
  }
  async function importFile(name:string,bytes:Uint8Array){
    importNote='';
    const expected=session.state.revision,fragment=await geometryDocument(name,bytes);
    const geometry=await client.evaluate(fragment);
    if(disposed)return;
    if(session.state.revision!==expected)throw new Error(t('The model changed while importing. Try importing again.'));
    const bottom=Math.min(...geometry.bodies.map(body=>body.bounds.min[2]));
    session.insert(fragment,[session.state.document.roots.length*12,0,-bottom],{label:'Import geometry'});
    await whenIdle();viewport.frame();if(importNote)message.textContent=importNote;
  }
  let clipboardText='',pasteCount=0;
  /** Deletes the selection; when more goes with it (a rounding, mates, a drawing sheet), asks first. False: cancelled. */
  async function confirmDelete(ids:readonly string[]):Promise<boolean>{
    const roots=ids.filter(id=>session.state.document.roots.includes(id));if(!roots.length)return true;
    // When what goes along cannot be worked out, the question says so instead of deleting unasked.
    const expected=session.state.revision;let impact:ReturnType<typeof deletionImpact>;
    try{impact=deletionImpact(session.state.document,roots);}catch(error){impact=unknownDeletionImpact(session.state.document,roots,error);}
    if(!impact.sentence)return true;
    if(!await deleteQuestion.ask(impact))return false;
    if(session.state.revision!==expected)throw new Error(t('The model changed meanwhile; nothing was deleted.'));
    return true;
  }
  async function deleteSelection(){
    const ids=[...session.state.selection];
    if(!await confirmDelete(ids)){viewport.canvas.focus({preventScroll:true});return;}
    session.remove(ids);viewport.canvas.focus({preventScroll:true});
  }
  async function copySelection(cut=false){
    if(cut&&!await confirmDelete(session.state.selection))return;
    const expected=session.state.revision,ids=[...session.state.selection],fragment=session.fragment(ids);serializeDocument(fragment);
    const text=JSON.stringify({format:'brickwright-cad-clipboard',version:1,document:fragment});
    if(options.writeClipboard)await options.writeClipboard(text);else if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(text);else throw new Error(t('Clipboard access is unavailable in this host'));
    if(cut){if(session.state.revision!==expected)throw new Error(t('The model changed: objects were copied, but cutting was canceled'));session.remove(ids,'Cut objects');}
    viewport.canvas.focus({preventScroll:true});message.textContent=cut?'Cut objects':'Copied objects';
  }
  async function pasteSelection(){
    const expected=session.state.revision,text=options.readClipboard?await options.readClipboard():navigator.clipboard?.readText?await navigator.clipboard.readText():null;
    if(!text||new TextEncoder().encode(text).length>16*1024*1024)throw new Error(t('Clipboard does not contain a supported CAD selection'));
    let value:unknown;try{value=JSON.parse(text);}catch{throw new Error(t('Clipboard does not contain CAD objects'));}
    const payload=value as {format?:string;version?:number;document?:unknown};if(payload?.format!=='brickwright-cad-clipboard'||payload.version!==1)throw new Error(t('Clipboard does not contain CAD objects'));
    const fragment=validateDocument(payload.document);await client.evaluate(fragment);if(disposed)return;if(session.state.revision!==expected)throw new Error(t('The model changed while pasting. Try pasting again.'));
    pasteCount=text===clipboardText?pasteCount+1:1;clipboardText=text;session.insert(fragment,[10*pasteCount,0,0],{mergeParameters:true,label:'Paste objects'});await whenIdle();viewport.canvas.focus({preventScroll:true});viewport.frame();
  }
  async function executeCommand(command:CadCommand){
    switch(command){
      case 'terminal':terminal.toggle();break;case 'code-workspace':kcadPanel.close();openCodeWorkspace();break;
      case 'new':await newProject();break;case 'open':await chooseOpen();break;case 'save':await deliver('bcad');break;case 'import':await chooseImport();break;case 'import-step':await importExactStep();break;case 'import-iges':await importExactIges();break;case 'import-freecad':await importFreecad();break;case 'import-lyl':await chooseLylImport();break;case 'import-kicad':await chooseKicadImport();break;case 'import-ldraw':await importLdraw();break;case 'ldraw-part':ldrawPanel.open();break;case 'import-kcad':await chooseKcadImport();break;case 'kcad-workspace':codePanel.close();kcadPanel.open();break;case 'licences':licencePanel.open();break;case 'connect-agent':livePanel.open();break;case 'first-steps':firstSteps.open();break;case 'export':if(exportButton.disabled)throw new Error(t('Build a solid before exporting'));showExport();break;case 'slice-print':if(exportButton.disabled)throw new Error(t('Build a solid before exporting'));slicerPanel.open();break;case 'open-in-slicer':await openInSlicer();break;case 'printability':if(printabilityButton.disabled)throw new Error(t('Build a solid before checking printability'));printabilityPanel.open();break;case 'manufacturing':if(manufacturingButton.disabled)throw new Error(t('Build a solid before checking for manufacturing'));manufacturingPanel.open();break;
      case 'undo':undoStep();break;case 'redo':redoStep();break;case 'cut':await copySelection(true);break;case 'copy':await copySelection();break;case 'paste':await pasteSelection();break;case 'duplicate':runSmartDuplicate();break;case 'delete':await deleteSelection();break;
      case 'select-all':selectAll();break;case 'views':toggleViews();break;case 'hide-body':hideBodies(session.state.document,chosenBodies());visibilityChanged();break;case 'isolate-body':isolateBodies(session.state.document,chosenBodies());visibilityChanged();break;case 'show-all':showAllBodies(session.state.document);visibilityChanged();break;
      case 'deselect':session.select([]);break;
      case 'select':setMode('select');break;case 'move':setMode('translate');break;case 'rotate':setMode('rotate');break;case 'scale':setMode('scale');break;
      case 'home':viewport.frame('iso');break;case 'fit':viewport.frame(undefined,true);break;case 'top':case 'front':case 'right':case 'back':case 'left':case 'bottom':viewport.setView(command);break;
      case 'projection':projectionButton.click();break;case 'workplane':planeButton.click();break;case 'workplane-face':toggleFaceWorkplane();break;case 'section-analysis':sectionAnalysisPanel.active?sectionAnalysisPanel.close():sectionAnalysisPanel.open();break;case 'objects':partsToggle.click();break;case 'properties':propertiesToggle.click();break;case 'drop':viewport.dropSelection();break;case 'align-bodies':alignPanel.active?alignPanel.close():alignPanel.open();break;case 'measure-ruler':rulerPanel.active?rulerPanel.close():rulerPanel.open();break;case 'toggle-guides':{const shown=rulerPanel.toggleGuides();message.textContent=shown?t('Construction guides shown'):t('Construction guides hidden');break;}case 'clear-guides':rulerPanel.clearGuides();message.textContent=t('Cleared construction guides');break;case 'add-text':{const frag=createPresetDocument('text','CrispCAD');session.insert(frag,[0,0,0],{mergeParameters:true,label:'Add 3D Text'});inspector.classList.remove('closed');inspector.classList.add('open');break;}case 'convert-solid':{const id=selectedMesh(session)?.id;if(!id)throw new Error(t('Select one imported triangle mesh body to convert.'));const made=session.convertMeshToSolid(id);message.textContent=t`Converted ${session.state.document.nodes[made].name} to an editable solid — Round, Bevel and Hollow are now available.`;break;}case 'parameters':parametersPanel.open();break;case 'printer':printerPanel.open();break;case 'sketch':openSketchTool();break;case 'sketch-form':sketchPanel.open();break;case 'sketch-path':pathPanel.open();break;case 'revolve':sketchPanel.openRevolution();break;case 'loft-sketches':pathSweepPanel.close();loftPanel.open();break;case 'sweep-sketch':openSweep();break;case 'space-curve':openCurve();break;case 'lay-curve':openLay();break;case 'meet-curve':openMeet();break;case 'datum-planes':datumPanel.active?datumPanel.close():datumPanel.open();break;case 'project-sketch':projectPanel.active?projectPanel.close():projectPanel.open();break;case 'model-review':reviewPanel.active?reviewPanel.close():reviewPanel.open();break;case 'mirror':openMirror();break;case 'pattern':await openPattern();break;
      case 'edit-mirror':openMirrorTool(session.state.selection[0],true);break;
      case 'split-body':await openSplitTool();break;case 'rib':openRib(false);break;case 'edit-rib':openRib(true);break;
      case 'repair-mesh':openRepair();break;
      case 'freeform-prototype':if(simulation.active)throw new Error(t('Reset the simulation first.'));toolSession.cancel();freeformPanel.open();break;
      case 'lay-flat':{const roots=session.state.selection.filter(id=>session.state.document.roots.includes(id));if(roots.length!==1)throw new Error(t('Select one top-level body.'));layFlat(roots[0]);break;}
      case 'fit-bed':openFitBed();break;
      case 'arrange-bed':if(!printableBodies(session.state.document).length)throw new Error(t('The design has no solid bodies to export'));arrangeBedPanel.open();break;
      case 'print-estimate':if(!printableBodies(session.state.document).length)throw new Error(t('The design has no solid bodies to export'));estimatePanel.open();break;
      case 'edit-split':await openSplitTool(session.state.selection[0],true);break;
      case 'materials':if(!printableBodies(session.state.document).length)throw new Error(t('The design has no solid bodies to export'));materialsPanel.open();break;
      case 'interference':if(!printableBodies(session.state.document).length)throw new Error(t('The design has no solid bodies to export'));interferencePanel.open();break;
      case 'measure-mesh':if(!printableBodies(session.state.document).length)throw new Error(t('The design has no solid bodies to export'));meshMeasurePanel.open();break;
      case 'section-probe':if(!printableBodies(session.state.document).length)throw new Error(t('The design has no solid bodies to export'));sectionProbePanel.open();break;
      case 'parameter-sweep':sweepPanel.open();break;
      case 'revision-diff':revisionDiffPanel.open();break;
      case 'surface-blends':if(!printableBodies(session.state.document).length)throw new Error(t('The design has no solid bodies to export'));blendsPanel.open();break;
      case 'step-evidence':stepEvidencePanel.open();break;
      case 'edit-pattern':await openPatternTool(session.state.selection[0],true);break;
      case 'round-edges':case 'exact-feature':case 'exact-edges':await openTool('fillet');break;
      case 'bevel-edges':await openTool('chamfer');break;
      case 'tilt-faces':await openTool('draft');break;
      case 'hollow-body':await openTool('shell');break;
      case 'defeature-faces':await openTool('remove-faces');break;
      case 'offset-faces':await openTool('offset-faces');break;
      case 'offset-pull':await openTool('offset-pull');break;
      case 'move-faces':await openTool('move-faces');break;
      case 'replace-face':await openTool('replace-faces');break;
      case 'dome-faces':await openTool('dome-faces');break;
      case 'split-face':await openTool('split-faces');break;
      case 'sheet-plate':partSelection.leave();toolSession.cancel();sheetPlate.open();break;
      case 'flange':await openSheetTool('flange');break;
      case 'bend-sheet':await openSheetTool('bend');break;
      case 'cut-out-sheet':await openSheetTool('cutout');break;
      case 'hem-sheet':await openSheetTool('hem');break;
      case 'sketch-on-face':openFaceSketchFromMenu();break;
      case 'script-number':openScriptNumberFromMenu();break;
      case 'joint':openJointFromMenu();break;
      case 'flat-pattern':flatPattern.toggle();break;
      case 'surface-edges':{
        const chosen=partSelection.choice;
        if(chosen?.edges.length){partSelection.leave();beginTool(surfaceTool({doc:session.state.document,parts:chosen.parts,choice:chosen,restart:beginTool}));break;}
        const doc=session.state.document,roots=session.state.selection.filter(id=>doc.roots.includes(id)&&!doc.nodes[id]?.reference&&doc.nodes[id]?.role!=='hole');
        if(roots.length===2){
          message.textContent=t('Reading edges and faces…');
          const list=await Promise.all(roots.map(id=>partsCache.read(doc,id)));
          if(disposed||session.state.document!==doc)return;
          message.textContent=readyMessage();
          beginTool(surfaceTool({doc,parts:combineBodyParts(list),state:{chosen:[],mode:'between',distance:10,direction:'+Z'},restart:beginTool}));
          break;
        }
        if(roots.length===1)throw new Error(t('Tap the selected body again, then the edges the surface starts from.'));
        partSelection.leave();beginTool(surfacePointsTool({doc,pickPoint:(done,plane)=>viewport.pickDraftPoint(done,plane),restart:beginTool}));
        break;
      }
      case 'surface-points':partSelection.leave();beginTool(surfacePointsTool({doc:session.state.document,pickPoint:(done,plane)=>viewport.pickDraftPoint(done,plane),restart:beginTool}));break;
      case 'thicken-sheet':openSheetBodyTool('thicken');break;
      case 'join-sheets':openSheetBodyTool('join');break;
      case 'fillet-sheets':openSheetBodyTool('fillet');break;
      case 'cut-with-sheet':openSheetBodyTool('cut');break;
      case 'trim-sheet':openSheetBodyTool('trim');break;
      case 'extend-sheet':openSheetBodyTool('extend');break;
      case 'measure-exact':await exactMeasurePanel.open();break;
      case 'recompute-exact':if(!outOfDate(session.state.document)){message.textContent=t('No exact feature is out of date.');break;}await recomputeExact();message.textContent=t('Exact features recomputed.');break;
      case 'export-step':await exportStep();break;
      case 'drawing':case 'drawing-exact':if(!drawingAssemblyAvailable(session.state.document))throw new Error(t('Add a solid body to draw the assembly.'));drawingPanel.open({assembly:true,exact:command==='drawing-exact'});break;
      case 'drawing-export':{
        // The sheet to export: a saved one (an exact assembly sheet first), else a new exact assembly drawing.
        const sheets=session.state.document.drawings??[],sheet=sheets.find(item=>item.exactEdges)??sheets[0];
        if(sheet)drawingPanel.open({sheetId:sheet.id,export:true});
        else if(drawingAssemblyAvailable(session.state.document))drawingPanel.open({assembly:true,exact:true,export:true});
        else throw new Error(t('Add a solid body to draw the assembly.'));
        break;
      }
      case 'command-palette':palette.open();break;case 'model-source':modelSourcePanel.toggle();break;case 'model-library':return openModelLibrary();case 'robot-projects':return openModelLibrary('projects');case 'code':codePanel.open(session.state.selection.length===1&&session.state.document.nodes[session.state.selection[0]]?.kind==='code'?session.state.selection[0]:undefined);break;case 'readout':readout.setVisible(!readout.visible);break;
      case 'shapes':picker.open(true);break;
      case 'union':case 'subtract':case 'intersect':session.combine(command);break;
      case 'subtract-keep':session.combine('subtract',undefined,{keepTools:true});break;
      case 'split-by-body':splitChosen(false);break;
      case 'look':{const {document:doc,selection}=session.state,bodies=selection.filter(id=>doc.roots.includes(id)&&!doc.nodes[id].reference&&doc.nodes[id].role!=='hole'),chosen=partSelection.choice;if(!bodies.length)throw new Error(t('Select a top-level body'));if(chosen?.faces.length)openLook([chosen.parts.body],chosen.faces.map(face=>chosen.parts.faces[face].name));else openLook(bodies);break;}
      case 'upgrade-lofts':session.upgradeLofts();break;
      case 'assembly':assemblyPanel.open('groups');break;
      case 'explode-view':assemblyPanel.showExploded();break;
      case 'configurations':assemblyPanel.open('configurations');break;
      case 'parts-list':assemblyPanel.open('parts');break;
      case 'mechanism-check':assemblyPanel.open('mechanism');break;
      case 'mates':assemblyPanel.open('mates');break;
      case 'linked-copy':message.textContent=await assemblyPanel.placeLinkedCopies(1);break;
      case 'building-instructions':instructionsPanel.open();break;
      case 'add-datum':case 'add-tolerance':{
        const sheet=exactDrawingSheet(session.state.document);
        if(!sheet)throw new Error(t('Datums and tolerances go on an exact assembly sheet. Make one with Assembly drawing from exact edges first.'));
        drawingPanel.open({sheetId:sheet.id,gdt:command==='add-datum'?'datum':'tolerance'});
        break;
      }
      case 'planetary-gear':session.insert(createPlanetaryDocument(),[0,0,0],{label:'Insert planetary gear set'});await whenIdle();viewport.frame();break;
      case 'hole':await openHoleTool();break;case 'standard-part':fasteningPanel.openPart();break;case 'fasten':fasteningPanel.openFasten();break;case 'thread':fasteningPanel.openThread();break;case 'coil':fasteningPanel.openCoil();break;
      default:throw new Error(t('Unknown editor command'));
    }
    if(!['rib','edit-rib','kcad-workspace','licences','connect-agent','first-steps','open','import','import-step','import-iges','import-freecad','import-lyl','import-kicad','import-ldraw','ldraw-part','import-kcad','save','export','slice-print','open-in-slicer','parameters','printer','shapes','code','code-workspace','terminal','model-source','sketch','sketch-path','revolve','mirror','pattern','edit-mirror','edit-pattern','exact-feature','round-edges','bevel-edges','tilt-faces','hollow-body','defeature-faces','offset-faces','offset-pull','move-faces','replace-face','dome-faces','split-face','joint','sheet-plate','flange','hem-sheet','bend-sheet','cut-out-sheet','flat-pattern','model-library','robot-projects','command-palette','hole','standard-part','fasten','thread','coil','exact-edges','measure-exact','export-step','drawing','drawing-exact','drawing-export','split-body','edit-split','materials','surface-blends','step-evidence','repair-mesh','fit-bed','arrange-bed','print-estimate','assembly','configurations','mechanism-check','interference','measure-mesh','section-probe','parameter-sweep','revision-diff','mates','add-datum','add-tolerance','building-instructions'].includes(command))viewport.canvas.focus({preventScroll:true});
  }
  async function openInSlicer(): Promise<void> {
    if (exportButton.disabled) throw new Error(t('Build a solid before exporting'));
    if (exporting) return;
    exporting = true; refreshButtons();
    try {
      await licencePanel.withConfirmation(async confirmed => {
        const exportRevision = session.state.revision;
        const checkCurrent = () => {
          if (disposed) throw new Error(t('Editor was disposed'));
          if (session.state.revision !== exportRevision) throw new Error(t('The model changed while exporting. Export again from the current model.'));
        };
        const { meshIssues, plain, ...file } = await prepareMeshExport(session.state.document, '3mf', firstLayerBevel() ? doc => client.evaluateBevelled(doc, firstLayerBevel()) : () => whenIdle(), checkCurrent, undefined, confirmed, exactEdits);
        checkCurrent();
        if (options.onOpenInSlicer) {
          const opened = await options.onOpenInSlicer(file);
          if (!disposed) {
            const note = opened && typeof opened === 'object' && opened.app ? t`Opened in ${opened.app}.` : t('Sent 3MF to slicer.');
            message.textContent = [note, ...(meshIssues.length ? [formatExportMeshIssues(meshIssues)] : []), ...facesLost(plain)].join(' ');
          }
        } else {
          if (!options.onExport) throw new Error(t('This host has not provided file export'));
          await options.onExport(file);
          if (!disposed) message.textContent = [meshIssues.length ? formatExportMeshIssues(meshIssues) : t('Downloaded 3MF. Open it in your slicer.'), ...facesLost(plain)].join(' ');
        }
        return true;
      });
    } finally { exporting = false; refreshButtons(); }
  }
  async function deliver(format: 'bcad' | 'stl' | '3mf' | 'obj' | 'urdf' | 'mjcf' | 'sdf' | 'ldraw' | 'step', modificationNotes?: string, checkCanceled: () => void = () => {}, confirmed: {nonCommercial?: boolean} = {}): Promise<void> {
    if(format==='bcad'&&options.saveProject){await options.saveProject();return;}
    if (!options.onExport) throw new Error(t('This host has not provided file export'));
    if(format==='bcad'){
      const title=session.state.document.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').trim()||'design';
      await options.onExport({name:`${title}.bcad`,bytes:new TextEncoder().encode(session.serialize()),mime:'application/vnd.brickwright.cad+json'});return;
    }
    const exportRevision=session.state.revision;
    const checkCurrent=()=>{
      if(disposed)throw new Error(t('Editor was disposed'));
      checkCanceled();
      if(session.state.revision!==exportRevision)throw new Error(t('The model changed while exporting. Export again from the current model.'));
    };
    if(format==='step'){
      // Exact B-rep only: never a Manifold mesh. Unsupported bodies fail with their feature named.
      const snapshot=validateExportDocument(session.state.document);
      const bodies=session.state.selection.filter(id=>snapshot.roots.includes(id));
      attributedExport(snapshot,'step',{rootIds:bodies,...confirmed});
      const result=await client.exact.run({operation:'export-step',document:snapshot,bodies});
      checkCurrent();
      const {file}=formatExactResult(result,snapshot);
      await options.onExport({name:file!.name,bytes:new TextEncoder().encode(file!.text),mime:file!.mime});
      if(result.operation==='export-step'&&result.plain?.length&&!disposed)message.textContent=facesLost(result.plain).join(' ');
      return;
    }
    if(format==='ldraw'){
      // Selected bodies (or all solid ones) as one part; recorded sources are credited in the file.
      const document=validateDocument(session.state.document),{bodies}=await whenIdle();checkCurrent();
      const file=exportDocumentLdraw(document,bodies,session.state.selection.filter(id=>document.roots.includes(id)&&!document.nodes[id].reference&&document.nodes[id].role!=='hole'),confirmed);
      await options.onExport({name:file.name,bytes:new TextEncoder().encode(file.text),mime:file.mime});
      message.textContent=formatLdrawExport(file).split('\n').join(' ');return;
    }
    const {meshIssues,plain,...file}=await prepareMeshExport(session.state.document,format,firstLayerBevel()?doc=>client.evaluateBevelled(doc,firstLayerBevel()):()=>whenIdle(),checkCurrent,modificationNotes,confirmed,exactEdits);
    checkCurrent();
    await options.onExport(file);
    if((meshIssues.length||plain.length)&&!disposed)message.textContent=[...(meshIssues.length?[formatExportMeshIssues(meshIssues)]:[]),...facesLost(plain)].join(' ');
  }
  buildTree(); buildInspector(); lastRevision = session.state.revision; lastSelection = JSON.stringify(session.state.selection); viewport.setSelection(session.state.selection); void buildLatest(); refreshButtons();
  return {
    /**
     * The editor's menu (editor-menu.ts) in the current locale, with each item's availability now.
     * Hosts list it in their own menus and run an item with executeCommand(item.command).
     */
    menuItems,
    setTerminalVisible(visible:boolean){terminal.setVisible(visible);},get terminalVisible(){return terminal.visible;},
    openCodeWorkspace,
    setColorMode(mode:CadColorMode){if(!['light','dark'].includes(mode))throw new Error(t('Choose light or dark mode'));host.dataset.cadColorMode=mode;if(!customAppearance)viewport.setAppearance(mode==='light'?{background:'#e7eef7',baseplate:'#cdd9e8'}:{background:'#111e29',baseplate:'#233644'});},get colorMode(){return host.dataset.cadColorMode as CadColorMode;},simulation,session, whenIdle, openFile,setRightPane,get rightPane(){return {...rightPane};},importFile,executeCommand,setSurfaceSnap,get surfaceSnap(){return viewport.surfaceSnap;},setNavigation:viewport.setNavigation,setReverseScroll:viewport.setReverseScroll,setSoftShadows:viewport.setSoftShadows,get softShadows(){return viewport.softShadows;},setCameraGestures:viewport.setCameraGestures,setResizeControls:viewport.setResizeControls,setGridDisplay:viewport.setGridDisplay,get gridDisplay(){return viewport.gridDisplay;},get resizeControls(){return viewport.resizeControls;},setShapeBrowserLayout:(layout:ShapeBrowserLayout)=>picker.setLayout(layout),get shapeBrowserLayout(){return picker.layout;},setAppearance(value:{background:string;baseplate:string}){viewport.setAppearance(value);customAppearance=true;},get appearance(){return viewport.appearance;},get commandState(){return commandState();}, export: deliver, frame: viewport.frame,
    openSketchExtrusion(id:string){
      if(disposed)throw new Error(t('Editor was disposed'));
      const doc=session.state.document,sketch=doc.sketches?.[id];
      if(!sketch)throw new Error(t('Sketch does not exist'));
      if(sketch.profile.kind==='path')throw new Error(t('Choose a closed sketch to extrude'));
      // A sketch on a face (document version 62): the extrude or cut tool on that face.
      if(typeof sketch.plane==='object'){run(()=>openFaceSketchTool(id));return;}
      openPlaneSolid(id);
    },
    /**
     * The flat face chosen in the 3D view (second tap on a body), as a sketch plane: hosts offer it next to XY, XZ and
     * YZ and pass `plane` to `session.addSketch`, then `openSketchExtrusion`. Undefined when no flat face is chosen.
     */
    sketchFaceTarget():{plane:import('@brickwright/cad-core').SketchFacePlane;label:string;body:string;bodyName:string}|undefined{
      const chosen=partSelection.choice,doc=session.state.document;
      if(!chosen||chosen.faces.length!==1||!sketchableFace(chosen.parts,chosen.faces[0]))return undefined;
      const body=doc.roots.includes(chosen.parts.body)?chosen.parts.body:faceSketchBody(doc,chosen.parts.faces[chosen.faces[0]].name)??chosen.parts.body;
      return {plane:{face:chosen.parts.faces[chosen.faces[0]].name},label:faceLabel(doc,chosen.parts,chosen.faces[0]),body,bodyName:doc.nodes[body]?.name??body};
    },
    /** Every flat face of a body (default: the one selected) as a sketch plane, with words for it. Loads the exact kernel. */
    async sketchFaces(body?:string){
      const doc=session.state.document,id=body??session.state.selection.find(key=>doc.roots.includes(key));
      if(!id||!doc.roots.includes(id))throw new Error(t('Select a body, then tap the flat face to sketch on.'));
      const parts=await partsCache.read(doc,id);
      return parts.faces.flatMap((face,index)=>sketchableFace(parts,index)?[{plane:{face:face.name},label:faceLabel(doc,parts,index),body:id,bodyName:doc.nodes[id].name,normal:face.normal}]:[]);
    },
    artworkSketchTargets(kind?:SketchProfile['kind']){return artworkSketchTargets(session.state.document,kind);},
    previewArtworkSketchRefresh(id:string,profile:SketchProfile,artwork?:Parameters<typeof prepareArtworkSketchRefresh>[5]){
      return prepareArtworkSketchRefresh(session,doc=>client.evaluate(doc),id,profile,()=>!disposed,artwork);
    },
    setTransformReadoutVisible(visible:boolean){readout.setVisible(visible);},get transformReadoutVisible(){return readout.visible;},
    focus() { simulation.refresh(); viewport.canvas.focus(); },
    setStatus(text: string) { if (!disposed) message.textContent = text; },
    dispose() { if (disposed) return;panelsResize.disconnect();stopTextEdits();lookPanel.dispose();stepBar?.dispose();ribPanel.dispose();loftPanel.dispose();pathSweepPanel.dispose();layPanel.dispose();meetPanel.dispose();toolSession.dispose();deleteQuestion.dispose();requirementsPanel.dispose();printerPanel.dispose();slicerPanel.dispose();instructionsPanel.dispose();sheetPlate.dispose();sheetBar?.dispose();bodyBar?.dispose();barDock.dispose();alignPanel.dispose();rulerPanel.dispose();loftPanel.dispose();datumPanel.dispose();projectPanel.dispose();reviewPanel.dispose();sectionAnalysisPanel.dispose();meshBar.dispose();repairPanel.dispose();freeformPanel.dispose();fitBedPanel.dispose();arrangeBedPanel.dispose();estimatePanel.dispose();flatPattern.dispose();partSelection.dispose();ldrawPanel.dispose();fasteningPanel.dispose();assemblyPanel.dispose();cancelShapePlacement(); simulation.dispose();manufacturingPanel.dispose();materialsPanel.dispose();blendsPanel.dispose();interferencePanel.dispose();meshMeasurePanel.dispose();sectionProbePanel.dispose();sweepPanel.dispose();revisionDiffPanel.dispose();stepEvidencePanel.dispose(); disposed = true; clearTimeout(busyTimer); busyTimer = undefined; fileLifetime.abort(); toolbarResize.disconnect();unsubscribe();document.removeEventListener('pointerdown',dismissMenus,true);document.removeEventListener('focusin',dismissMenus,true); shell.removeEventListener('keydown', keyboard); picker.dispose(); modelLibraryPanel?.dispose(); parametersPanel.dispose(); sketchPanel.dispose(); pathPanel.dispose();  exactActivity.dispose(); unsubscribeRecompute(); palette.dispose(); drawingPanel.dispose(); assemblyProjection.dispose(); terminal.dispose(); codePanel.dispose();kcadPanel.dispose();licencePanel.dispose();livePanel.dispose();agentReview.dispose();agentAsk.dispose();firstSteps.dispose(); modelSourcePanel.dispose(); printabilityPanel.dispose(); readout.dispose(); viewport.dispose(); client.dispose(); for (const w of waiters) w.reject(new Error(t('Editor was disposed'))); waiters.clear(); if (ownsSession) session.dispose(); shadow.replaceChildren(); options.toolbarContent?.remove(); host.removeAttribute('data-state'); host.removeAttribute('data-triangles'); },
  };
}
export type CadEditor = ReturnType<typeof mountCadEditor>;
export {verifyOutlineSolve} from './outline-constraint-solve.js';
export {editorMenu,editorMenuSections,resolveEditorMenu,editorToolbarMenu,editorToolbarMenuOf} from './editor-menu.js';
export {sectionPlaneProjectionRange} from './section-analysis-panel.js';
export type {EditorMenuEntry,EditorMenuItem,EditorMenuRequirement,EditorMenuSection,EditorToolbarMenu} from './editor-menu.js';
export { createCadSession } from '@brickwright/cad-core';
export {undoesText} from './text-edits.js';
export {createEditorSession,editorKernels,exactKernelIdentity,providesKernel} from './kernels.js';
// Limits for exact jobs (no kernel code: importing these loads nothing under assets/exact/).
export {EXACT_LIMITS_TABLET,EXACT_LIMITS_DESKTOP,resolveExactLimits} from '@brickwright/cad-exact/limits';
export type {ExactLimits} from '@brickwright/cad-exact/limits';
export type {ExactActivity} from './geometry-client.js';
export {browserCodeWorkspaceStorage} from './code-workspace-state.js';
export type {CodeWorkspaceStorage} from './code-workspace-state.js';
export { shapeCatalog, createPresetDocument } from './shapes.js';

export {readCostumeProfiles,costumeSketchProfile,costumeProfileBounds,matchCostumeProfile} from './costume-profiles.js';

// Shared external-clock controller, also usable by a host without mounting UI.
export {createSimulationController} from './simulation-controller.js';
