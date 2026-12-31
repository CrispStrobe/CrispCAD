// SPDX-License-Identifier: BSD-3-Clause
/**
 * One command vocabulary for every front end: terminal, command palette, MCP
 * and CLI. Each entry describes its canonical name, aliases, typed arguments
 * and whether it edits the model. Commands marked `headless` run here, over a
 * CadSession, with no DOM. View and panel commands stay in the editor, but
 * are described here so help, completion and the palette agree.
 *
 * Descriptions, labels and prompts are English i18n keys; translate with t().
 */
import {runCurveCommand} from './curve-commands.js';
import {isOpenProfile} from './features.js';
import {parsePaintCommand,runPaintCommand} from './paint-commands.js';
import {runLoftCommand} from './loft-commands.js';
import {parseLoftCommand} from './loft-feature.js';
import {identityTransform,newId} from './document.js';
import type {CadDocument,Vec3} from './document.js';
import {t} from './i18n.js';
import type {CadSession} from './session.js';
import {parseLdrawCommand,runLdrawCommand} from './ldraw-commands.js';
import type {LdrawHost} from './ldraw-commands.js';
import {commandArguments,commandNumber,commandTokens,parseCommandPoint} from './command-arguments.js';
import {changeStepWithKernel,parseStepChange} from './step-commands.js';
import {parseRemoveFeature,removeExactFeatureWithKernel} from './exact-feature-remove.js';
import {parseEdgeGroupCommand,runEdgeGroupCommand} from './edge-group-command.js';
import {EXACT_FEATURE_COMMANDS,formatExactResult,parseExactCommand,parseExactFeatureCommand,parseImportCommand,parseRecomputeCommand,recomputeExactFeatures,runExactFeatureCommand,runStepImport,runStepFeatureImport,runIgesImport,runFreecadImport} from './exact-commands.js';
import {parseSheetCommand,runSheetCommand} from './sheet-metal-commands.js';
import {parseFaceSketchCommand,runFaceSketchCommand} from './face-sketch-commands.js';
import {runConstraintCommand} from './constraint-commands.js';
import {runDrawCommand} from './draw-commands.js';
import type {SketchSolver} from './sketch-rules.js';
import type {LetterOutlines} from './sketch-made.js';
import {parseScriptNumberCommand,runScriptNumberCommand,runScriptNumberCommandSync} from './code-number-commands.js';
import {parseSurfaceCommand,runSurfaceCommand} from './surface-commands.js';
import type {ExactCommandFile,ExactCommandHost,ExactKernelReport} from './exact-commands.js';
import {fastenerTable,parseFastenCommand,parseHoleCommand,parsePartCommand} from './fastening-commands.js';
import type {GeneratedBuilder} from './fasteners.js';
import {formatManufacturingReport,parseManufacturingCommand} from './manufacturing.js';
import {ASSEMBLY_COMMANDS,parseAssemblyCommand} from './assembly-commands.js';
import type {AssemblyHost} from './assembly-commands.js';
import type {ManufacturingHost} from './manufacturing.js';
import {parseSplitCommand} from './split.js';
import {formatMaterialsReport,parseMaterialsCommand} from './materials.js';
import type {MaterialsHost} from './materials.js';
import {formatSurfaceBlendReport,parseSurfaceBlendCommand} from './surface-blends.js';
import type {SurfaceBlendHost} from './surface-blends.js';
import {parseStepEvidenceCommand} from './step-evidence.js';
import {formatSectionProbeReport,parseSectionProbeCommand} from './section-probe.js';
import type {SectionProbeHost} from './section-probe.js';
import {runParameterSweepCommand} from './parameter-sweep.js';
import type {DesignMeasureHost} from './parameter-sweep.js';
import {runRevisionDiffCommand} from './revision-diff.js';
import type {RevisionSourceHost} from './revision-diff.js';
import {DRAWING_GDT_COMMANDS,parseDrawingGdtCommand} from './drawing-gdt-commands.js';
import {EDIT_COMMANDS,parseEditCommand} from './edit-commands.js';
import {REQUIRE_USAGE,parseRequireCommand} from './requirements.js';
import {parseStepsCommand} from './instructions.js';
import {REPAIR_USAGE,parseRepairCommand,runRepairCommand} from './mesh-repair.js';
import type {MeshRepairHost} from './mesh-repair.js';
import {parseArrangeCommand,parseFitBedCommand,parseLayFlatCommand,runArrangeCommand,runFitBedCommand,runLayFlatCommand} from './print-prep.js';
import type {PrintHost} from './print-prep.js';
import {ESTIMATE_USAGE,formatPrintEstimate,parseEstimateCommand,runEstimateCommand} from './print-estimate.js';
import {PRINTER_USAGE,parsePrinterCommand} from './printer-fits.js';
import {JOINT_USAGE,parseJointCommand} from './print-joints.js';
import {formatFaceListing,listFaces,parseFacesCommand} from './face-listing.js';
import type {EditCommandName,EditHost} from './edit-commands.js';
import type {DrawingGdtHost} from './drawing-gdt-commands.js';

export type CommandCategory='terminal'|'create'|'sketch'|'feature'|'selection'|'transform'|'history'|'edit'|'boolean'|'view'|'panel'|'replay'|'exchange'|'analysis';
export type CommandArgumentKind='point'|'vector'|'number'|'sketch'|'bodies'|'command'|'alias'|'json'|'keyword'|'file';
export interface CommandArgumentSpec {
 readonly name:string;
 readonly kind:CommandArgumentKind;
 readonly optional?:boolean;
 /** Points restricted to the XY workplane (Z must be zero). */
 readonly plane?:'XY';
 /** Allowed words for `keyword` arguments. */
 readonly values?:readonly string[];
 /** Inclusive numeric bounds in millimetres or as plain factors. */
 readonly min?:number;
 readonly max?:number;
 /** Accepts several values (selection targets). */
 readonly repeated?:boolean;
}
/** Availability flags known to the editor; used by the command palette. */
export type CommandAvailability='canWrapBody'|'canDrop'|'canEditMirror'|'canEditPattern'|'canEditSplit'|'canEditRib'|'canUndo'|'canRedo'|'hasSelection'|'canDelete'|'canCombine'|'canExport'|'hasBodies'|'ready';
export interface CommandPaletteSpec {readonly label:string;readonly keywords?:string;
 /** What other CAD apps call this tool (push/pull, pocket, fillet, Fase, …): found by the palette and ranked first when typed whole. */
 readonly otherNames?:readonly string[];readonly requires?:CommandAvailability;readonly order:number}
export interface CommandSpec {
 readonly name:string;
 readonly aliases:readonly string[];
 /** English i18n key. */
 readonly description:string;
 readonly usage:string;
 readonly category:CommandCategory;
 /** Running the command can change the model (and adds Undo steps). */
 readonly editsModel:boolean;
 readonly arguments:readonly CommandArgumentSpec[];
 /** Runs in core without an editor: MCP, CLI and tests. */
 readonly headless:boolean;
 /** Listed by terminal help and completion. */
 readonly terminal:boolean;
 /** The terminal routes this command through the editor's command bridge. */
 readonly editorBridge:boolean;
 readonly palette?:CommandPaletteSpec;
 /** Served by the optional exact B-rep kernel (lazily loaded; never a silent fallback). */
 readonly kernel?:'exact';
}

const arg=(name:string,kind:CommandArgumentKind,extra:Partial<CommandArgumentSpec>={}):CommandArgumentSpec=>({name,kind,...extra});
const xy=(name:string)=>arg(name,'point',{optional:true,plane:'XY'});
type Draft=Omit<CommandSpec,'terminal'|'editorBridge'|'palette'|'headless'>&{headless?:boolean};
// Terminal order is significant: help lists commands in this order.
const drafting:readonly Draft[]=[
 {name:'help',aliases:['?'],description:'Command help',usage:'help [command]',category:'terminal',editsModel:false,arguments:[arg('command','command',{optional:true})],headless:true},
 {name:'list',aliases:['ls'],description:'List objects and sketches',usage:'list',category:'terminal',editsModel:false,arguments:[],headless:true},
 {name:'clear',aliases:['cls'],description:'Clear the terminal transcript',usage:'clear',category:'terminal',editsModel:false,arguments:[]},
 {name:'alias',aliases:[],description:'List, inspect or define a custom command alias',usage:'alias [name [command]]',category:'terminal',editsModel:false,arguments:[arg('name','alias',{optional:true}),arg('command','command',{optional:true})]},
 {name:'unalias',aliases:[],description:'Remove a custom command alias',usage:'unalias <name>',category:'terminal',editsModel:false,arguments:[arg('name','alias')]},
 {name:'repeat',aliases:[],description:'Repeat the last command or script',usage:'repeat',category:'terminal',editsModel:true,arguments:[]},
 {name:'box',aliases:['b'],description:'Create a box',usage:'box [width,depth,height] [center]',category:'create',editsModel:true,arguments:[arg('size','vector',{min:.01,max:100000}),arg('center','point',{optional:true})],headless:true},
 {name:'sphere',aliases:['sp'],description:'Create a sphere',usage:'sphere [radius] [center]',category:'create',editsModel:true,arguments:[arg('radius','number',{min:.01,max:50000}),arg('center','point',{optional:true})],headless:true},
 {name:'cylinder',aliases:['cyl'],description:'Create a cylinder',usage:'cylinder [radius] [height] [center]',category:'create',editsModel:true,arguments:[arg('radius','number',{min:.01,max:50000}),arg('height','number',{min:.01,max:100000}),arg('center','point',{optional:true})],headless:true},
 {name:'text',aliases:[],description:'Create extruded 3D text using the built-in font engine',usage:'text "<label>" [size] [height] [--font sans|serif|mono] [--name "name"]',category:'create',editsModel:true,arguments:[arg('label','keyword'),arg('size','number',{optional:true,min:.5,max:5000}),arg('height','number',{optional:true,min:.5,max:5000})],headless:true},
 {name:'convert-solid',aliases:['mesh-to-solid'],description:'Convert a flat Z-prismatic imported triangle mesh into an editable sketch + extrusion solid',usage:'convert-solid ["name"|id]',category:'feature',editsModel:true,arguments:[arg('target','bodies',{optional:true})],headless:true},
 {name:'loft',aliases:[],description:'Loft a solid across two or more closed sketches at ascending Z heights',usage:'loft "Sketch1" "Sketch2" ["Sketch3" …] [--step <mm> | --heights z0,z1,…] [--smooth] [--name "name"]',category:'feature',editsModel:true,arguments:[arg('sketches','sketch',{repeated:true})],headless:true},
 {name:'loft-through',aliases:[],description:'Loft through closed sketches where they lie, along guide curves, square to the first and last sketch, or closed into a ring; the loft follows its sketches',usage:'loft-through [edit "Loft"] "Sketch1" [--offset <mm>] "Sketch2" … [--guide "Path"] … [--start <strength>] [--end <strength>] [--straight] [--ring] [--name "name"]',category:'feature',editsModel:true,arguments:[arg('sketches','sketch',{repeated:true})],headless:true,kernel:'exact'},
 {name:'sweep-path',aliases:[],description:'Sweep a closed profile sketch along a path sketch into a solid',usage:'sweep-path [edit "Sweep"] "ProfileSketch" "PathSketch" [--twist <deg>] [--scale <factor>] [--name "name"]',category:'feature',editsModel:true,arguments:[arg('profile','sketch'),arg('path','sketch')],headless:true},
 {name:'pipe',aliases:[],description:'Make a round pipe or rod along a path sketch',usage:'pipe [edit "Pipe"] "PathSketch" <diameter mm> [--wall <mm>] [--name "name"]',category:'feature',editsModel:true,arguments:[arg('path','sketch'),arg('diameter','number',{min:.02,max:100000})],headless:true},
 {name:'thread',aliases:['screw-thread'],description:'Model an ISO metric screw thread: a threaded rod, or the thread in a hole, with a gap for printing',usage:'thread <M8|M8x1|8x1.25> <length|through <thickness>> [internal] [left] [gap <mm>] [ends both|start|end|none] [at X,Y,Z] [axis X,Y,Z] [in body] [--name "name"]',category:'create',editsModel:true,arguments:[arg('size','keyword'),arg('length','number',{optional:true,min:.05,max:100000})],headless:true},
 {name:'coil',aliases:['helix','spring'],description:'Make a spring: a round or flat wire wound about an axis, straight or tapered',usage:'coil <radius> wire <mm|WxH> turns <n> pitch <mm>|height <mm> [end <radius>] [left] [at X,Y,Z] [axis X,Y,Z] [--name "name"]',category:'create',editsModel:true,arguments:[arg('radius','number',{min:.01,max:100000})],headless:true},
 {name:'rib',aliases:['web','gusset'],description:'Make a rib: a wall along an open sketch line that runs on to the walls of a body and becomes part of it',usage:'rib ["body"|id] "Line sketch" <thickness> [back|front|left|right] [draft <degrees>] [--name "name"]',category:'feature',editsModel:true,arguments:[arg('targets','bodies',{optional:true}),arg('line','sketch'),arg('thickness','number',{min:.01,max:100000}),arg('side','keyword',{optional:true,values:['back','front','left','right']})],headless:true},
 {name:'datum-plane',aliases:[],description:'Create, list or delete reusable offset/angled datum planes for sketches',usage:'datum-plane add <XY|XZ|YZ> [--offset <mm>] [--tilt-x <deg>] [--tilt-y <deg>] [--tilt-z <deg>] [--name "name"] | datum-plane list | datum-plane delete <name|id>',category:'feature',editsModel:true,arguments:[arg('action','keyword')],headless:true},
 {name:'step',aliases:[],description:'List, suppress/unsuppress, or reorder wrapper steps on a body feature timeline',usage:'step list ["body"] | step suppress <stepId> | step unsuppress <stepId> | step move <stepId> <earlier|later|to <number>>',category:'feature',editsModel:true,arguments:[arg('action','keyword')],headless:true},
 {name:'project-sketch',aliases:[],description:'Project a closed master sketch onto another plane or datum plane with optional clearance offset',usage:'project-sketch <sketch> <XY|XZ|YZ|datum> [--offset <mm>] [--extrude <mm>] [--name "name"]',category:'feature',editsModel:true,arguments:[arg('sketch','sketch'),arg('plane','keyword')],headless:true},
 {name:'extrude-sketch',aliases:[],description:'Create a new extrusion body sharing an existing master sketch',usage:'extrude-sketch <sketch> <distance> [--symmetric]',category:'feature',editsModel:true,arguments:[arg('sketch','sketch'),arg('distance','number')],headless:true},
 {name:'review',aliases:[],description:'Run a read-only structural health check of the current model (stale exact features, open sheets, meshes, suppressed steps, unused sketches/datums)',usage:'review',category:'analysis',editsModel:false,arguments:[],headless:true},
 {name:'line',aliases:['l'],description:'Draw an XY sketch line',usage:'line [start] [end]',category:'sketch',editsModel:true,arguments:[{...xy('start'),optional:false},{...xy('end'),optional:false}],headless:true},
 {name:'rectangle',aliases:['rect'],description:'Draw an XY sketch rectangle',usage:'rectangle [corner] [opposite]',category:'sketch',editsModel:true,arguments:[{...xy('corner'),optional:false},{...xy('opposite'),optional:false}],headless:true},
 {name:'circle',aliases:['c'],description:'Draw an XY sketch circle',usage:'circle [center] [radius]',category:'sketch',editsModel:true,arguments:[{...xy('center'),optional:false},arg('radius','number',{min:.01,max:100000})],headless:true},
 {name:'extrude',aliases:['ex'],description:'Extrude a closed sketch',usage:'extrude [sketch ID or "name"] [height]',category:'feature',editsModel:true,arguments:[arg('sketch','sketch'),arg('height','number',{min:.01,max:100000})],headless:true},
 {name:'draw-curve',aliases:[],description:'Draw a curve through space from points X,Y,Z that are corners, rounded or smooth, give its points sizes and rules, lay the line of a sketch onto a body, or find the curves where two bodies meet; pipes, sweeps and lofts can follow it',usage:'draw-curve new "name" [--plane XY|XZ|YZ|"datum"] [--smooth] [--closed] : X,Y,Z [smooth|radius <mm>] [way <dX,dY,dZ|x|y|z|-x|-y|-z>] [straight] ; … | draw-curve edit "curve" : <points> | draw-curve rules "curve" : length 1 2 <mm> ; x|y|z 1 2 <mm> ; angle 1 2 3 <deg> ; along 1 2 x|y|z ; equal|parallel|square 1 2 3 4 ; fix 1 | draw-curve show "curve" | draw-curve lay "sketch" on "body" [--below] [--replace "curve"] [--name "name"] | draw-curve meet "body" "body" [--replace "curve"] [--name "name"]',category:'feature',editsModel:true,arguments:[arg('curve','keyword'),arg('points','keyword',{optional:true,repeated:true})],headless:true},
 {name:'draw-sketch',aliases:[],description:'Draw a sketch with lines, arcs, circles, curves, text and patterns, and give it sizes and rules; several steps with ; between them are solved together and saved as one Undo step. Points are named by place (X,Y), lines by a place on them (@X,Y)',usage:'draw-sketch show <sketch> | draw-sketch new "name" [--plane XY|XZ|YZ|"datum"] [--face <face> [--body "body"] [--on X,Y,Z on a curved face]] : <steps> | draw-sketch <sketch> <steps>. Steps: point X,Y …; move-point <point> X,Y; line X,Y X,Y … [close]; arc from through to; circle X,Y <diameter>; rect X,Y X,Y; middle-rect; rounded-rect X,Y X,Y <radius>; polygon [across-flats]; star; slot; center-slot; ellipse; curve X,Y … [close]; text X,Y "words" [height] [angle] [font]; rows <line> … count <n> across <mm> [rows <n> up <mm>]; round <line> … about X,Y count <n> [angle]; edges all|@X,Y … [of "body"]; rule <rule> <points and lines>; size <value> <points and lines> [x|y]; set <size, pattern or text> …; fillet|chamfer <size> X,Y …; trim|split @X,Y …; offset <distance> <line>; mirror <axis> <line> …; move <dx>,<dy> <line> …; helper|apart|remove …',category:'sketch',editsModel:true,arguments:[arg('sketch','keyword'),arg('steps','keyword',{optional:true,repeated:true})],headless:true},
 {name:'constraint',aliases:['constraints'],description:'Add, list, remove or clear geometric constraints on a closed outline sketch (horizontal, vertical, length, parallel, perpendicular, equal, angle, concentric, midpoint, symmetric)',usage:'constraint list|clear <sketch> | constraint remove <sketch> <n> | constraint add <sketch> horizontal|vertical|length|parallel|perpendicular|equal|angle|concentric|midpoint|symmetric …',category:'sketch',editsModel:true,arguments:[arg('action','keyword',{values:['add','list','remove','clear']}),arg('options','keyword',{optional:true,repeated:true})],headless:true},
 {name:'rollback',aliases:[],description:'View a body as it was right after an earlier step (view state only, never saved), or return to the end',usage:'rollback <step name|id> | rollback end',category:'view',editsModel:false,arguments:[arg('step','keyword')],headless:false},
 {name:'move',aliases:['m'],description:'Move selected bodies between points',usage:'move [base] [destination]',category:'transform',editsModel:true,arguments:[arg('base','point',{optional:true}),arg('destination','point')],headless:true},
 {name:'rotate',aliases:['ro'],description:'Rotate selected bodies by XYZ degrees',usage:'rotate [x,y,z]',category:'transform',editsModel:true,arguments:[arg('degrees','vector')],headless:true},
 {name:'scale',aliases:['sc'],description:'Scale selected bodies by XYZ factors',usage:'scale [x,y,z]',category:'transform',editsModel:true,arguments:[arg('factors','vector',{min:0,max:100000})],headless:true},
 {name:'align',aliases:[],description:'Align two or more bodies to their collective min, center or max along X, Y or Z',usage:'align <x|y|z> <min|center|max> [all|"name"|id ...]',category:'transform',editsModel:true,arguments:[arg('axis','keyword',{values:['x','y','z']}),arg('mode','keyword',{values:['min','center','max']}),arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'distribute',aliases:[],description:'Distribute three or more bodies evenly along X, Y or Z (by equal gaps or centers)',usage:'distribute <x|y|z> [gaps|centers] [all|"name"|id ...]',category:'transform',editsModel:true,arguments:[arg('axis','keyword',{values:['x','y','z']}),arg('mode','keyword',{optional:true,values:['gaps','centers']}),arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'distance',aliases:['dist','ruler'],description:'Measure Euclidean distance and ΔX/ΔY/ΔZ between two 3D points or two bodies (read-only)',usage:'distance <x1,y1,z1> <x2,y2,z2> | distance "bodyA" "bodyB"',category:'analysis',editsModel:false,arguments:[arg('from','keyword'),arg('to','keyword')],headless:true},
 {name:'select',aliases:['sel'],description:'Select bodies by ID or exact name',usage:'select [all|none|"name"|id ...]',category:'selection',editsModel:false,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'code',aliases:['script'],description:'Open the persistent code workspace',usage:'code',category:'panel',editsModel:false,arguments:[]},
 {name:'kcad',aliases:['kernelcad'],description:'Open the kernelCAD script workspace',usage:'kcad',category:'panel',editsModel:false,arguments:[]},
 {name:'apply',aliases:[],description:'Replay a recorded model edit',usage:'apply <recorded JSON>',category:'replay',editsModel:true,arguments:[arg('record','json')],headless:true},
 {name:'export',aliases:[],description:'Export geometry',usage:'export [step|ldraw [all|"name"|id ...]]',category:'exchange',editsModel:false,arguments:[arg('format','keyword',{optional:true,values:['step','ldraw']}),arg('targets','bodies',{optional:true,repeated:true})],headless:true,kernel:'exact'},
 {name:'import',aliases:[],description:'Import a STEP or IGES file as exact bodies with the B-rep kernel (a STEP part with features recognised: add features), a FreeCAD file, a layerling project or an LDraw model',usage:'import step|iges|freecad|lyl|ldraw [file] [features]',category:'exchange',editsModel:true,arguments:[arg('format','keyword',{values:['step','iges','freecad','lyl','ldraw']}),arg('file','file',{optional:true}),arg('features','keyword',{optional:true,values:['features']})],headless:true,kernel:'exact'},
 {name:'ldraw',aliases:[],description:'Insert an LDraw library part by number (for example 3001) as a reference body for fit checks',usage:'ldraw part <number> [--colour <code>] [--at X,Y,Z] [--solid] [--online] [--non-commercial]',category:'exchange',editsModel:true,arguments:[arg('action','keyword',{values:['part']}),arg('part','keyword')],headless:true},
 {name:'measure',aliases:[],description:'Measure volume, area and bounds exactly with the B-rep kernel',usage:'measure exact [all|"name"|id ...]',category:'analysis',editsModel:false,arguments:[arg('mode','keyword',{values:['exact']}),arg('targets','bodies',{optional:true,repeated:true})],headless:true,kernel:'exact'},
 {name:'check',aliases:['dfm'],description:'Check bodies for manufacturing (FDM, CNC milling, laser-cut sheet, injection moulding, bent sheet metal) on the exact B-rep where they have one; read-only',usage:'check fdm|cnc|laser|molding|sheet-metal [all|"name"|id ...] [--tool <mm>] [--axes +z,+x] [--depth-ratio <n>] [--dogbones] [--pull +z] [--draft <deg>] [--min-wall <mm>] [--max-wall <mm>] [--variation <fraction>] [--nozzle <mm>] [--min-hole <mm>] [--min-radius <mm>] [--max-radius <mm>] [--edge-break none|external|internal|all] [--bend-ratio <n>] [--flange <n>] [--mesh]',category:'analysis',editsModel:false,arguments:[arg('process','keyword',{values:['fdm','cnc','laser','molding']}),arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'faces',aliases:[],description:'List the exact faces of bodies with their stable names, optionally of one surface kind or nearest a point; read-only',usage:'faces [all|"name"|id ...] [--kind plane|cylinder|cone|sphere|torus|…] [--near X,Y,Z]',category:'analysis',editsModel:false,arguments:[arg('targets','bodies',{optional:true,repeated:true}),arg('kind','keyword',{optional:true,values:['--kind']}),arg('near','keyword',{optional:true,values:['--near']})],headless:true,kernel:'exact'},
 {name:'edges',aliases:[],description:'List the exact B-rep edges of bodies, numbered for fillet and chamfer',usage:'edges ["name"|id ...]',category:'analysis',editsModel:false,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true,kernel:'exact'},
 {name:'fillet',aliases:[],description:'Round edges exactly with the B-rep kernel',usage:'fillet <radius> [all|"name"|id ...] [--face <normal>] [--end <mm>] | fillet <radius> "name"|id edges <number|reference> ... [--end <mm>] | fillet <radius> "name"|id group line|size <number|reference> [--end <mm>] | fillet <radius> "name"|id group around <face> [--end <mm>]',category:'feature',editsModel:true,arguments:[arg('radius','number',{min:.01,max:10000}),arg('targets','bodies',{optional:true,repeated:true}),arg('face','keyword',{optional:true,values:['--face']}),arg('end','keyword',{optional:true,values:['--end']})],headless:true,kernel:'exact'},
 {name:'chamfer',aliases:[],description:'Bevel edges exactly with the B-rep kernel',usage:'chamfer <distance> [all|"name"|id ...] [--face <normal>] [--distance2 <mm>|--angle <degrees> --on <normal>] | chamfer <distance> "name"|id edges <number|reference> ... | chamfer <distance> "name"|id group line|size <number|reference> | chamfer <distance> "name"|id group around <face>',category:'feature',editsModel:true,arguments:[arg('distance','number',{min:.01,max:10000}),arg('targets','bodies',{optional:true,repeated:true}),arg('face','keyword',{optional:true,values:['--face']}),arg('leg','keyword',{optional:true,values:['--distance2','--angle','--on']})],headless:true,kernel:'exact'},
 {name:'shell',aliases:[],description:'Hollow a body to a wall thickness with open faces, exactly with the B-rep kernel',usage:'shell <thickness> [all|"name"|id ...] --open <normal> [--open <normal> ...] [--outward] | shell <thickness> [all|"name"|id ...] --closed [--outward]',category:'feature',editsModel:true,arguments:[arg('thickness','number',{min:.01,max:10000}),arg('targets','bodies',{optional:true,repeated:true}),arg('open','keyword',{values:['--open','--closed','--outward'],repeated:true})],headless:true,kernel:'exact'},
 {name:'draft',aliases:[],description:'Tilt faces by a draft angle so that a moulded part comes out of its mould, exactly with the B-rep kernel',usage:'draft <angle> [all|"name"|id ...] --face <normal> [--face <normal> ...] [--keep <normal>]',category:'feature',editsModel:true,arguments:[arg('angle','number',{min:-89,max:89}),arg('targets','bodies',{optional:true,repeated:true}),arg('face','keyword',{values:['--face'],repeated:true}),arg('keep','keyword',{optional:true,values:['--keep']})],headless:true,kernel:'exact'},
 {name:'defeature',aliases:[],description:'Remove selected faces (holes, pockets, bosses) or fillets from a body and heal the surrounding exact B-rep',usage:'defeature [all|"name"|id ...] --face <face> [--face <face> ...] | defeature [all|"name"|id ...] --fillets [--face <face> ...]',category:'feature',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true}),arg('face','keyword',{optional:true,values:['--face'],repeated:true}),arg('fillets','keyword',{optional:true,values:['--fillets']})],headless:true,kernel:'exact'},
 {name:'offset-face',aliases:['push-pull'],description:'Push or pull selected faces along their normals (positive outward, negative inward) on the exact B-rep',usage:'offset-face <distance> [all|"name"|id ...] --face <face> [--face <face> ...]',category:'feature',editsModel:true,arguments:[arg('distance','number',{min:-10000,max:10000}),arg('targets','bodies',{optional:true,repeated:true}),arg('face','keyword',{values:['--face'],repeated:true})],headless:true,kernel:'exact'},
 {name:'offset-pull',aliases:[],description:'Offset the outer boundary of a flat face and pull it into a boss or recess in one step',usage:'offset-pull <distance> ["name"|id] --face <face> --offset <mm>',category:'feature',editsModel:true,arguments:[arg('distance','keyword'),arg('body','bodies',{optional:true}),arg('options','keyword',{repeated:true})],headless:true},
 {name:'move-faces',aliases:[],description:'Move and turn a hole, a pocket or a boss of a finished body: its faces by name, or one of them with --whole; what the body was closes behind it',usage:'move-faces ["name"|id] --face <face> [--face <face> ...] [--whole] [--by X,Y,Z] [--turn <degrees> [--about x|y|z|X,Y,Z] [--through X,Y,Z]]',category:'feature',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true}),arg('face','keyword',{values:['--face'],repeated:true}),arg('whole','keyword',{optional:true,values:['--whole']}),arg('by','keyword',{optional:true,values:['--by']}),arg('turn','keyword',{optional:true,values:['--turn','--about','--through']})],headless:true,kernel:'exact'},
 {name:'replace-face',aliases:[],description:'Lay a flat face of a body on the plane of another face, also a slanted one: the body grows or shrinks until it ends there',usage:'replace-face ["name"|id] --face <face> --to <face> [--beyond <mm>]',category:'feature',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true}),arg('face','keyword',{values:['--face']}),arg('to','keyword',{values:['--to']}),arg('beyond','keyword',{optional:true,values:['--beyond']})],headless:true,kernel:'exact'},
 {name:'sheetmetal',aliases:[],description:'Sheet metal: make a plate, add flanges, bends and cut-outs, change them, and unfold the part with its bend table and DXF for cutting',usage:'sheetmetal plate <width>x<depth>x<thickness>|<thickness> --sketch "name"|"body" [--radius <mm>] [--k <0…1>|din6935] | sheetmetal flange <length> ["body"] [--angle <deg>] [--position inward|edge] [--radius <mm>] [--k <k>] edges <number|reference> ... | sheetmetal bend <angle> ["body"] --line X1,Y1,X2,Y2 [--on <face>] [--moves left|right] [--radius <mm>] [--k <k>] | sheetmetal cut ["body"] --circle <d>|--rect <w>x<h>|--sketch "name" [--at X,Y] [--turn <deg>] [--on <face>] | sheetmetal edit <feature> --length|--angle|--position|--radius|--k|--thickness|--line|--moves|--at|--size|--height|--turn <value> ... | sheetmetal list ["body"] | sheetmetal flat ["body"] [--dxf [--bend-lines]] [--k <k>]',category:'feature',editsModel:true,arguments:[arg('action','keyword',{values:['plate','flange','bend','cut','edit','list','flat']}),arg('options','keyword',{optional:true,repeated:true})],headless:true,kernel:'exact'},
 {name:'dome',aliases:[],description:'Raise flat faces to a dome, or hollow them with a negative height: a round face as part of a ball, a face between straight sides as one smooth hill',usage:'dome <height> ["name"|id] --face <face> [--face <face> ...]',category:'feature',editsModel:true,arguments:[arg('height','number',{min:-10000,max:10000}),arg('targets','bodies',{optional:true,repeated:true}),arg('face','keyword',{values:['--face']})],headless:true,kernel:'exact'},
 {name:'split-face',aliases:[],description:'Split faces in two along a plane parallel to a flat face, without changing the body; each piece can then be pulled, coloured or raised on its own. Along a sketch: face-sketch split',usage:'split-face ["name"|id] --face <face> [--face <face> ...] --by <face> [--distance <mm>]',category:'feature',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true}),arg('face','keyword',{values:['--face']}),arg('by','keyword',{values:['--by']}),arg('distance','keyword',{optional:true,values:['--distance']})],headless:true,kernel:'exact'},
 {name:'face-sketch',aliases:['onface'],description:'Sketch on a face of a body: extrude the sketch outward from the face, or cut it into the body to a depth or through, or split the face along it; on a curved face the sketch is rolled on or pushed straight on (emboss, engrave); it follows the face when the body changes',usage:'face-sketch extrude <distance>|up-to <face> | cut <depth>|through|up-to <face> | split | sketch ["body"|id] --face <name|top|bottom|front|back|left|right> --rect <width>x<height> [--corner-radius <mm>]|--circle <diameter>|--slot <length>x<width>|--polygon <sides>x<size> [--across-corners]|--outline "X,Y X,Y …"|--sketch "name"|id [--at X,Y] [--angle <deg>] [--offset <mm>] [--on X,Y,Z on a curved face [--straight]]; face-sketch edit <feature> [--distance|--depth <mm>|--through|--up-to <face> [--offset <mm>]] [--straight|--rolled] [--face <face> [--on X,Y,Z]]; face-sketch frame ["body"|id] --face <face> [--on X,Y,Z]',category:'feature',editsModel:true,arguments:[arg('action','keyword',{values:['extrude','cut','split','sketch','edit','frame']}),arg('options','keyword',{optional:true,repeated:true})],headless:true,kernel:'exact'},
 {name:'surface',aliases:[],description:'Surfaces: make a sheet through points, between or along curves or edges, filling a loop, a four-curve Coons patch, or a curve network; thicken, extend, fillet, trim, join sheets into a closed body, close flat openings, or cut a solid with a sheet',usage:'surface grid "x,y,z …; …" | surface cloud "x,y,z …" [--controls <n>] [--smoothing <0…1>] [--tolerance <mm>] | surface between --line|--spline|--arc "x,y,z …" ×2 | surface between "body" edges <a> <b> | surface along <curve>|"body" edges <n> … --direction X,Y,Z --distance <mm> | surface fill <curve> …|"body" edges <n> … | surface coons <curve> ×4|"body" edges <e1> <e2> <e3> <e4> | surface network --u-line|--u-spline|--u-arc "…" ×2+ --v-line|--v-spline|--v-arc "…" ×2+ | surface thicken <mm> ["sheet"] [--both] | surface extend <mm> ["sheet"] [--side all|u0|u1|v0|v1] | surface join "sheet" "sheet" … [--close] [--gap <mm>] | surface close ["sheet"] | surface cut ["body"] --with "sheet" [--keep above|below|both] | surface edit <name> --thickness|--radius|--both|--gap|--keep|--side|--distance|--direction|--tolerance <value> | surface list',category:'feature',editsModel:true,arguments:[arg('action','keyword',{values:['grid','cloud','between','along','fill','coons','network','thicken','extend','join','close','cut','fillet','trim','edit','list']}),arg('options','keyword',{optional:true,repeated:true})],headless:true,kernel:'exact'},
 {name:'recompute',aliases:[],description:'Recompute out-of-date exact fillets, chamfers, shells and drafts with the B-rep kernel',usage:'recompute exact [all|"name"|id ...]',category:'feature',editsModel:true,arguments:[arg('mode','keyword',{values:['exact']}),arg('targets','bodies',{optional:true,repeated:true})],headless:true,kernel:'exact'},
 {name:'remove-feature',aliases:[],description:'Remove an exact fillet, chamfer, shell or draft; the body under it takes its place',usage:'remove-feature ["name"|id]',category:'feature',editsModel:true,arguments:[arg('feature','keyword',{optional:true})],headless:true,kernel:'exact'},
 {name:'edge-group',aliases:[],description:'A fillet or chamfer that keeps the rule its edges were chosen by: say what the rule finds now; when that is another number of edges, take all of them or keep the edges chosen and drop the rule',usage:'edge-group ["name"|id] [take|keep]',category:'feature',editsModel:true,arguments:[arg('feature','keyword',{optional:true}),arg('action','keyword',{optional:true,values:['take','keep']})],headless:true,kernel:'exact'},
 {name:'script-number',aliases:['code-number'],description:'Read and change the numbers inside a script body: list those of the script or of one face (with what each changes, or why it cannot be changed), and set one, naming the number expected there; a parameter\'s value changes the parameter. Comments and formatting stay; one Undo step',usage:'script-number list ["body"|id] [--face <face>]; script-number set ["body"|id] <@offset|parameter> <old> <new> [--face <face>]',category:'edit',editsModel:true,arguments:[arg('action','keyword',{values:['list','set']}),arg('options','keyword',{optional:true,repeated:true})],headless:true},
 {name:'upgrade-lofts',aliases:[],description:'Rebuild triangulated lofts (CAD Script revision 1) as ruled surfaces in one Undo step',usage:'upgrade-lofts [all|"name"|id ...]',category:'edit',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'hole',aliases:[],description:'Add a standard hole: ISO 273 clearance, tapped, counterbore, countersink or heat-set insert pocket',usage:'hole <clearance|tapped|counterbore|countersink|heat-set> <M2…M20> [close|normal|loose] [fit "M3 loose"] [<depth>|through <thickness>] [at X,Y,Z] [axis X,Y,Z] [in "body"|id]',category:'feature',editsModel:true,arguments:[arg('type','keyword',{values:['clearance','tapped','counterbore','countersink','heat-set']}),arg('thread','keyword',{values:['M2','M2.5','M3','M4','M5','M6','M8','M10','M12','M16','M20']}),arg('options','keyword',{optional:true,repeated:true})],headless:true},
 {name:'fasten',aliases:[],description:'Place ISO fasteners in standard holes: the screw, washers and nut each hole needs',usage:'fasten [hole|body|M3 ...] [socket-head|button-head|countersunk|hex-bolt|heat-set-insert] [screw|bolt] [length <mm>] [envelope|threaded]',category:'feature',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'part',aliases:[],description:'Insert a standard part with ISO dimensions: screw, nut, washer or heat-set insert',usage:'part <socket-head|button-head|countersunk|hex-bolt|set-screw|hex-nut|washer|heat-set-insert> <M2…M20> [length] [at X,Y,Z] [axis X,Y,Z] [envelope|threaded]',category:'create',editsModel:true,arguments:[arg('family','keyword',{values:['socket-head','button-head','countersunk','hex-bolt','set-screw','hex-nut','washer','heat-set-insert']}),arg('thread','keyword'),arg('options','keyword',{optional:true,repeated:true})],headless:true},
 {name:'fasteners',aliases:[],description:'List the ISO fastener tables: clearance holes, tap drills, heads, nuts, washers, inserts',usage:'fasteners [M2…M20]',category:'analysis',editsModel:false,arguments:[arg('thread','keyword',{optional:true})],headless:true},
 {name:'split',aliases:[],description:'Split a body at a plane, or by another body, into two bodies (both kernels; the exact path cuts the B-rep)',usage:'split ["name"|id] <x|y|z|-x|-y|-z|X,Y,Z> [offset] [both|positive|negative] | split ["name"|id] by "tool" [both|outside|inside] [--keep-tool]',category:'feature',editsModel:true,arguments:[arg('targets','bodies',{optional:true}),arg('normal','keyword'),arg('offset','number',{optional:true,min:-100000,max:100000}),arg('keep','keyword',{optional:true,values:['both','positive','negative']})],headless:true},
 {name:'repair',aliases:['mend'],description:'Repair mesh bodies (STL, OBJ, PLY, 3MF): join corners a hair apart, remove triangles without area and doubled ones, split T-junctions, turn triangles and shells to face the right way, close openings and merge overlapping shells; lists every change, refuses what it cannot fix safely, one Undo step',usage:REPAIR_USAGE,category:'feature',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'lay-flat',aliases:['face-down'],description:'Put a face of a body on the bed: turn the body about its middle so that the given direction (out of that face) points down, then drop it onto the bed; reports how much lies on the bed. One Undo step',usage:'lay-flat ["name"|id] <x|-x|y|-y|z|-z|X,Y,Z>',category:'transform',editsModel:true,arguments:[arg('targets','bodies',{optional:true}),arg('direction','keyword')],headless:true},
 {name:'fit-bed',aliases:['split-to-fit'],description:'Split a body that is too large for the bed into pieces that fit, with holes for alignment pins at every joint (at least two per pair of pieces) and the pins as bodies to print; one Undo step',usage:'fit-bed ["name"|id] [bed X,Y,Z] [pin <diameter>] [pin-length <mm>] [clearance <mm>] [wall <mm>] [no-pins]',category:'feature',editsModel:true,arguments:[arg('targets','bodies',{optional:true})],headless:true},
 {name:'arrange',aliases:['pack-bed','nest-bed'],description:'Drop printable bodies onto Z=0 and pack them onto one or more printer build plates with a clean gap and optional 90° Z turns; one Undo step',usage:'arrange [bodies…] [bed X,Y] [gap <mm>] [margin <mm>] [no-rotate]',category:'transform',editsModel:true,arguments:[arg('targets','bodies',{optional:true})],headless:true},
 {name:'place',aliases:['set-transform'],description:'Set absolute position, rotation, scale and/or colour of a named body in one idempotent step',usage:'place <"name"|id> [at X,Y,Z] [rotate RX,RY,RZ] [scale SX,SY,SZ] [color #rrggbb]',category:'transform',editsModel:true,arguments:[arg('target','bodies')],headless:true},
 {name:'estimate',aliases:['filament','print-time'],description:'Filament weight, length and print time as a slicer would print the bodies: walls, top and bottom skins and infill instead of solid bodies, with the range of the error measured against a slicer; time is far less certain than weight; read-only',usage:ESTIMATE_USAGE,category:'analysis',editsModel:false,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'materials',aliases:['mass'],description:'Report the material, colour, volume and mass of each body, per material and per colour, and fused or overlapping materials; read-only',usage:'materials [all|"name"|id ...] [--exact]',category:'analysis',editsModel:false,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'blends',aliases:[],description:'Inspect the fillets, rounds, chamfers and freeform blends of bodies on their exact B-rep, with their radii and tangency; read-only',usage:'blends [all|"name"|id ...]',category:'analysis',editsModel:false,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true,kernel:'exact'},
 {name:'evidence',aliases:[],description:'STEP evidence: exact measures and a topology summary of a STEP file, or of the model\'s bodies written as STEP and read back; read-only',usage:'evidence step [all|"name"|id ...] | evidence step --file <file.step>',category:'analysis',editsModel:false,arguments:[arg('format','keyword',{values:['step']}),arg('targets','bodies',{optional:true,repeated:true})],headless:true,kernel:'exact'},
 {name:'group',aliases:[],description:'Group top-level bodies under a name (an assembly)',usage:'group "name" [bodies…] [in "group"]',category:'edit',editsModel:true,arguments:[arg('name','keyword'),arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'ungroup',aliases:[],description:'Dissolve a group; its bodies move to the parent group',usage:'ungroup "group"',category:'edit',editsModel:true,arguments:[arg('group','keyword')],headless:true},
 {name:'groups',aliases:[],description:'List the assembly: groups, bodies, exploded views and configurations',usage:'groups',category:'analysis',editsModel:false,arguments:[],headless:true},
 {name:'suppress',aliases:[],description:'Leave bodies out of the model (not built, exported, simulated or drawn) until unsuppressed',usage:'suppress [bodies…]',category:'edit',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'unsuppress',aliases:[],description:'Put suppressed bodies back into the model',usage:'unsuppress [bodies…|all]',category:'edit',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'config',aliases:['configuration'],description:'Configurations: named parameter values and suppressed bodies, saved and switched in one Undo step',usage:'config [save|use|delete "name"]',category:'edit',editsModel:true,arguments:[arg('action','keyword',{optional:true,values:['save','use','delete']}),arg('name','keyword',{optional:true})],headless:true},
 {name:'explode',aliases:[],description:'Exploded views: plan one from the bodies, list or delete them (the model does not move)',usage:'explode [auto [axis|radial] [+z|X,Y,Z] [spacing <mm>] [group "name"] [name "view"] | delete "view"]',category:'edit',editsModel:true,arguments:[arg('action','keyword',{optional:true,values:['auto','delete']})],headless:true},
 {name:'bom',aliases:[],description:'Bill of materials: every part with quantity, material and mass; as text, CSV or a Markdown table; read-only',usage:'bom [csv|md]',category:'analysis',editsModel:false,arguments:[arg('format','keyword',{optional:true,values:['csv','md']})],headless:true},
 {name:'mechanism',aliases:[],description:'Sweep a joint (and the gears it drives) through its range and report collisions at every sampled pose; read-only (mechanism range <joint> ... [apply] suggests or applies safe limits)',usage:'mechanism [range] [joint] [range <from> <to>] [steps <n>] [clearance <mm>] [margin <v>] [apply]',category:'analysis',editsModel:false,arguments:[arg('joint','keyword',{optional:true})],headless:true},
 {name:'instance',aliases:['link'],description:'Place linked instances of a body: copies that share its definition, so editing the part changes every instance',usage:'instance "body" [count <n>] [step X,Y,Z] [rotate X,Y,Z]',category:'edit',editsModel:true,arguments:[arg('targets','bodies')],headless:true},
 {name:'unlink',aliases:[],description:'Make linked instances independent copies of their part',usage:'unlink [instances…]',category:'edit',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'mate',aliases:['mates'],description:'Fit bodies with mates, define named face and edge connectors, and add limited revolute or slider motion',usage:'mate [connector ... | revolute|slider <min>..<max> "A" <connector> "B" <connector> | coincident|concentric "A" <face> "B" <face> [aligned] | faces "body" | solve | delete <number>]',category:'edit',editsModel:true,arguments:[arg('action','keyword',{optional:true,values:['connector','revolute','slider','coincident','concentric','distance','angle','edge-coincident','symmetric','tangent','faces','ground','solve','delete']})],headless:true},
 {name:'planetary',aliases:[],description:'Insert a planetary gear set: sun, planets and ring gear on hinges with gear meshes; the carrier is held, or turns with the ring or the sun fixed',usage:'planetary [sun <teeth>] [planet <teeth>] [planets <n>] [module <mm>] [width <mm>] [backlash <mm>] [fixed carrier|ring|sun]',category:'create',editsModel:true,arguments:[],headless:true},
 {name:'drawing',aliases:['drawings','sheet'],description:'Create, change, list or remove drawing sheets of the assembly or of a sketch extrusion, and place dimensions on them',usage:'drawing [list] | drawing "sheet" | drawing new assembly|<body> [title "T"] [scale 1:2] [hidden on|off] [zones on|off] [number|revision|drawn-by "text"|none] [section x|y <mm> [jog <at> <mm>]…|off] [parts-list on|off] [exact on|off] [auto-dimensions on|off] [explode "view"|off] | drawing set "sheet" [options] [source <body>] | drawing remove "sheet" | drawing anchors "sheet" [body <body>] [view top|front|right] [kind edge|circle] [near X,Y[,Z]] [limit <n>] | drawing dimension "sheet" <kind> <from> [<to>] at X,Y | drawing dimension "sheet" ordinate|baseline x|y <origin> <anchor> [<anchor>…] at X,Y | drawing dimension "sheet" delete <number|id> | drawing dimension "sheet" delete set <number>',category:'edit',editsModel:true,arguments:[arg('action','keyword',{optional:true,values:['list','new','set','remove','anchors','dimension']})],headless:true},
 {name:'datum',aliases:['datums'],description:'Place a datum feature symbol on a face or edge of a saved exact drawing sheet, remove one, or list the datums and tolerances',usage:'datum ["sheet"] | datum "sheet" <letter> <face|edge> [top|front|right] [at X,Y] | datum delete|confirm "sheet" <letter>',category:'edit',editsModel:true,arguments:[arg('sheet','keyword',{optional:true})],headless:true},
 {name:'tolerance',aliases:['tolerances','fcf'],description:'Place a geometric tolerance frame on a face or edge of a saved exact drawing sheet, remove one, or list them',usage:'tolerance ["sheet"] | tolerance "sheet" <characteristic> <mm> [diameter] [M|L] [datums A,B,C] <face|edge> [top|front|right] [at X,Y] | tolerance delete|confirm "sheet" <number|id>',category:'edit',editsModel:true,arguments:[arg('sheet','keyword',{optional:true})],headless:true},
 {name:'licence',aliases:['license'],description:'Record or list where bodies come from and their licence',usage:'licence [list] | licence [all|"name"|id ...] <licence|none> [--title <text>] [--author <name>] [--source <https address>]',category:'edit',editsModel:true,arguments:[arg('targets','bodies',{optional:true}),arg('licence','keyword',{optional:true})],headless:true},
 {name:'require',aliases:['requirement','requirements'],description:'Requirements kept in the model: at most or at least a size per axis, a volume, a mass, a clearance between two bodies, a hole diameter or a parameter; list, check, add, change and remove them',usage:REQUIRE_USAGE,category:'analysis',editsModel:true,arguments:[arg('action','keyword',{optional:true,values:['list','check','size','volume','mass','clearance','hole','param','set','remove']})],headless:true},
 {name:'steps',aliases:['instructions'],description:'Building steps for instructions: list them, make them from the model order, put bodies into a step, move, join and remove steps',usage:'steps | steps new [--per body|group|all] | steps put <bodies…> in <n> | steps add <bodies…> [at <n>] | steps move <n> to <m> | steps merge <n> | steps remove <n> | steps clear',category:'edit',editsModel:true,arguments:[arg('action','keyword',{optional:true,values:['list','new','put','add','move','merge','remove','clear']})],headless:true},
 {name:'joint',aliases:['joints','printed-joint'],description:'Joints for printed parts: snap fit, twist lock, print-in-place hinge and dovetail on a face of a body, with their few values, checks with numbers (strain, walls, overhangs, bridges, gaps) and a test piece; the play comes from the printer profile. One Undo step',usage:JOINT_USAGE,category:'feature',editsModel:true,arguments:[arg('action','keyword',{optional:true,values:['kinds','list','add','set','check','remove','coupon']})],headless:true},
 {name:'printer',aliases:['printers','fits'],description:'Printer profiles and fits by name: list, add and choose a profile, set or measure a fit, and make a test piece for it; scripts name a fit with param d: mm = 4.9 fit "Brick stud";',usage:PRINTER_USAGE,category:'edit',editsModel:true,arguments:[arg('action','keyword',{optional:true,values:['list','fits','add','use','remove','set','coupon','pick']})],headless:true},
 {name:'dependents',aliases:['depends'],description:'Name what goes with bodies or breaks when they are deleted (roundings, holes, parts, mates, connectors, drawing sheets); read-only',usage:'dependents [all|"name"|id ...]',category:'analysis',editsModel:false,arguments:[arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'rename',aliases:[],description:'Rename a body',usage:'rename ["name"|id] "new name"',category:'edit',editsModel:true,arguments:[arg('target','bodies',{optional:true}),arg('name','keyword')],headless:true},
 {name:'color',aliases:['colour'],description:'Set the colour of bodies',usage:'color [all|"name"|id ...] <#rrggbb>',category:'edit',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true}),arg('color','keyword')],headless:true},
 {name:'paint',aliases:['finish'],description:'Colour and finish (satin, matt, gloss, metal, glass) of a body, or of single faces of it that keep it when the body changes',usage:'paint "Body" [top|bottom|left|right|front|back|<face name> …] [<#rrggbb>] [satin|matt|gloss|metal|glass] | paint "Body" [faces] none',category:'edit',editsModel:true,arguments:[arg('target','bodies'),arg('look','keyword',{repeated:true,values:['top','bottom','left','right','front','back','satin','matt','gloss','metal','glass','none']})],headless:true,kernel:'exact'},
 {name:'material',aliases:[],description:'Apply a material preset (density, friction, restitution) to bodies',usage:'material [all|"name"|id ...] <plastic|wood|steel|rubber|ice|foam>',category:'edit',editsModel:true,arguments:[arg('targets','bodies',{optional:true,repeated:true}),arg('material','keyword',{values:['plastic','wood','steel','rubber','ice','foam']})],headless:true},
 {name:'param',aliases:['parameter'],description:'List, set or delete a named parameter',usage:'param [<name> <expression> [mm|deg|scalar] | delete <name> | drive <body> <property> <expression> | release <body> <property>]',category:'edit',editsModel:true,arguments:[arg('name','keyword',{optional:true}),arg('expression','keyword',{optional:true}),arg('unit','keyword',{optional:true,values:['mm','deg','scalar']})],headless:true},
 {name:'section',aliases:['cross-section'],description:'Section probe: area, perimeter and loops of the bodies cut at a plane, and a stack scan for the thinnest section; read-only',usage:'section <x|y|z|-x|-y|-z|X,Y,Z> [at <mm>] [scan [<planes>]] [all|"name"|id ...]',category:'analysis',editsModel:false,arguments:[arg('normal','keyword'),arg('targets','bodies',{optional:true,repeated:true})],headless:true},
 {name:'clash',aliases:['overlaps'],description:'Check static interference and clearance gaps between solid bodies; read-only',usage:'clash [clearance <mm>] [min-volume <mm3>]',category:'analysis',editsModel:false,arguments:[arg('option','keyword',{optional:true,values:['clearance','min-volume']}),arg('value','number',{optional:true,min:0})],headless:true},
 {name:'sweep',aliases:['variants'],description:'Parameter sweep: build the model over values of one or two parameters and report volume, area, box, mass and optional checks per value, without changing it; sweep apply commits values as one Undo step',usage:'sweep [<parameter> <values> [by <parameter> <values>] [interference [<clearance mm>]] [printability] | apply <parameter> <value> [by <parameter> <value>]]',category:'analysis',editsModel:true,arguments:[arg('parameter','keyword',{optional:true}),arg('values','keyword',{optional:true})],headless:true},
 {name:'diff',aliases:['compare'],description:'Revision diff: added, removed and changed nodes, parameters, program sources and the volume and box of each body between an earlier state and the current model; read-only',usage:'diff [undo <n> | revision <serial>] [--no-geometry]',category:'analysis',editsModel:false,arguments:[arg('reference','keyword',{optional:true,values:['undo','revision']}),arg('n','number',{optional:true})],headless:true},
 {name:'journal',aliases:[],description:'Summarize or export the command journal',usage:'journal [export [cadscript|replay]]',category:'terminal',editsModel:false,arguments:[arg('action','keyword',{optional:true,values:['export']}),arg('format','keyword',{optional:true,values:['cadscript','replay']})],headless:true},
];
type PaletteDraft={command:string;label:string;alias?:string;requires?:CommandAvailability};
/** Names other CAD apps use for our tools (Fusion, Shapr3D, SketchUp, Tinkercad, FreeCAD, SolidWorks, Onshape and their German
 * versions). Names only, so that someone coming from another app finds the tool; nothing of those apps is used. */
const otherAppNames:Readonly<Record<string,readonly string[]>>={'sketch': ['push/pull', 'press pull', 'extrude', 'pad', 'boss', 'Drücken/Ziehen', 'Extrusion', 'Extrudieren', 'Aufpolsterung', 'Austragung'], 'subtract': ['pocket', 'cut extrude', 'difference', 'Tasche', 'Differenz', 'Abziehen'], 'union': ['group', 'combine', 'merge', 'Gruppieren', 'Vereinigen', 'Kombinieren'], 'hole': ['hole tool', 'hole wizard', 'Bohrung', 'Bohrungswerkzeug'], 'round-edges': ['fillet', 'round', 'Verrundung', 'Abrunden', 'Rundung'], 'bevel-edges': ['chamfer', 'Fase', 'Anfasen', 'Abschrägen'], 'hollow-body': ['shell', 'Wandstärke', 'Schale', 'Aushöhlen'], 'tilt-faces': ['draft', 'taper', 'Formschräge', 'Entformungsschräge', 'Auszugsschräge'], 'flange': ['flange', 'edge flange', 'Lasche', 'Flansch'], 'revolve': ['revolve', 'lathe', 'Rotation', 'Drehen'], 'mirror': ['mirror', 'Spiegeln'], 'pattern': ['array', 'pattern', 'Muster', 'Anordnung', 'Reihe'], 'split-body': ['split', 'Trennen', 'Teilen'], 'scale': ['resize', 'Skalieren']};
// Palette order is significant: it is the default palette listing.
const palette:readonly PaletteDraft[]=[
 {command:'shapes',label:'Find a shape',alias:'shape browser primitives'},
 {command:'model-library',label:'Model library',alias:'parts catalog'},
 {command:'sketch',label:'Sketch & extrude',alias:'profile DXF'},
 {command:'sketch-path',label:'Sketch path',alias:'open sketch line arc'},
 {command:'revolve',label:'Revolve',alias:'shaft sweep'},
 {command:'mirror',label:'Mirror body',alias:'reflect symmetry',requires:'canWrapBody'},
 {command:'edit-mirror',label:'Edit mirror',requires:'canEditMirror'},
 {command:'pattern',label:'Pattern body',alias:'linear circular repeat bolt circle curve path along line sketch points',requires:'canWrapBody'},
 {command:'edit-pattern',label:'Edit pattern',requires:'canEditPattern'},
 {command:'import-step',label:'Import STEP as exact bodies',alias:'step stp B-rep exact import'},
 {command:'import-freecad',label:'Import FreeCAD file',alias:'FreeCAD FCStd PartDesign import'},
 {command:'hole',label:'Standard hole',alias:'drill clearance tapped counterbore countersink heat-set insert ISO 273'},
 {command:'standard-part',label:'Standard parts',alias:'screw bolt nut washer fastener ISO 4762 insert'},
 {command:'thread',label:'Screw thread',alias:'helix metric ISO M8 external internal tap bolt nut thread cutting'},
 {command:'coil',label:'Spring',alias:'coil helix spiral wire winding'},
 {command:'fasten',label:'Fasten holes',alias:'screw bolt nut washer insert fastener'},
 {command:'split-body',label:'Split body',alias:'cut plane halves section separate',requires:'canWrapBody'},
 {command:'edit-split',label:'Edit split',requires:'canEditSplit'},
 {command:'rib',label:'Rib',alias:'web gusset stiffener wall brace',requires:'canWrapBody'},
 {command:'edit-rib',label:'Edit rib',requires:'canEditRib'},
 {command:'print-estimate',label:'Filament and time',alias:'filament weight grams print time duration slicer estimate infill walls',requires:'hasBodies'},
 {command:'lay-flat',label:'Put a face on the bed',alias:'lay flat orient bottom print bed rotate',requires:'hasSelection'},
 {command:'fit-bed',label:'Split to fit the bed',alias:'too large print bed pieces pins dowels cut',requires:'hasSelection'},
 {command:'arrange-bed',label:'Arrange on build plate',alias:'pack nest layout bed plates 3mf print',requires:'hasBodies'},
 {command:'repair-mesh',label:'Repair mesh',alias:'STL fix close holes flipped normals non-manifold watertight heal mend',requires:'hasSelection'},
 {command:'materials',label:'Materials and mass',alias:'multi-material colour filament weight density print',requires:'hasBodies'},
 {command:'surface-blends',label:'Inspect surface blends',alias:'fillet round chamfer radius tangency G1 exact B-rep',requires:'hasBodies'},
 {command:'step-evidence',label:'STEP evidence',alias:'step stp review topology measures round trip SHA-256'},
 {command:'assembly',label:'Assembly',alias:'groups exploded view configurations suppress mechanism',requires:'hasBodies'},
 {command:'building-instructions',label:'Building instructions',alias:'brick LEGO®-compatible steps booklet manual PDF parts list kit Bauanleitung',requires:'hasBodies'},
 {command:'explode-view',label:'Exploded view',alias:'explode assembly animation',requires:'hasBodies'},
 {command:'configurations',label:'Configurations',alias:'variants parameter sets suppress',requires:'hasBodies'},
 {command:'mechanism-check',label:'Check mechanism',alias:'joint sweep collision interference gear motion',requires:'hasBodies'},
 {command:'parts-list',label:'Parts list',alias:'bom bill of materials quantity mass csv markdown',requires:'hasBodies'},
 {command:'interference',label:'Check interference',alias:'overlap collision clearance clash static',requires:'hasBodies'},
 {command:'measure-mesh',label:'Measure (mesh)',alias:'volume area surface topology watertight inspect',requires:'hasBodies'},
 {command:'section-probe',label:'Section probe',alias:'cross section cut plane area perimeter thinnest',requires:'hasBodies'},
 {command:'parameter-sweep',label:'Parameter sweep',alias:'variants vary range table what-if study parameters',requires:'hasBodies'},
 {command:'revision-diff',label:'Compare revisions',alias:'diff changes history undo step file compare versions'},
 {command:'planetary-gear',label:'Planetary gear set',alias:'epicyclic sun planet ring gear transmission'},
 {command:'manufacturing',label:'Check for manufacturing',alias:'DFM CNC milling FDM printing laser sheet wall thickness corner radius edge radius undercut',requires:'hasBodies'},
 {command:'round-edges',label:'Round edges',alias:'fillet rounding exact B-rep',requires:'canWrapBody'},
 {command:'bevel-edges',label:'Bevel edges',alias:'chamfer exact B-rep',requires:'canWrapBody'},
 {command:'tilt-faces',label:'Tilt faces',alias:'draft mould taper exact B-rep',requires:'canWrapBody'},
 {command:'defeature-faces',label:'Defeature faces',alias:'remove delete faces holes pockets bosses fillets heal exact B-rep',requires:'canWrapBody'},
 {command:'offset-faces',label:'Push-Pull face',alias:'offset face push pull move normal exact B-rep',requires:'canWrapBody'},
 {command:'offset-pull',label:'Offset and pull',alias:'offset boundary face pull boss lip recess pocket',requires:'canWrapBody'},
 {command:'move-faces',label:'Move hole, pocket or boss',alias:'move turn rotate face hole pocket boss exact B-rep',requires:'canWrapBody'},
 {command:'replace-face',label:'Replace face',alias:'replace extend trim face plane slanted exact B-rep',requires:'canWrapBody'},
 {command:'dome-faces',label:'Dome',alias:'dome face dish convex concave spherical cap nurbs exact B-rep',requires:'canWrapBody'},
 {command:'split-face',label:'Split face',alias:'divide imprint cut face plane sketch exact B-rep',requires:'canWrapBody'},
 {command:'sketch-on-face',label:'Sketch on a face',alias:'sketch here pocket boss extrude cut workplane face',requires:'canWrapBody'},
 {command:'script-number',label:'Change a number in the script',alias:'code script CAD Script number literal parameter drag face',requires:'canWrapBody'},
 {command:'hollow-body',label:'Hollow',alias:'shell wall exact B-rep',requires:'canWrapBody'},
 {command:'sheet-plate',label:'Sheet',alias:'sheet metal plate thickness'},
 {command:'flange',label:'Flange',alias:'sheet metal bend edge wall',requires:'canWrapBody'},
 {command:'hem-sheet',label:'Hem',alias:'sheet metal hem fold back rolled teardrop edge',requires:'canWrapBody'},
 {command:'bend-sheet',label:'Bend',alias:'sheet metal fold line',requires:'canWrapBody'},
 {command:'cut-out-sheet',label:'Cut-out',alias:'sheet metal hole cutout',requires:'canWrapBody'},
 {command:'flat-pattern',label:'Flat pattern',alias:'sheet metal unfold DXF bend table cutting',requires:'hasBodies'},
 {command:'parameters',label:'Parameters',alias:'named dimensions formulas'},
 {command:'code',label:'Code an object',alias:'CAD Script'},
 {command:'terminal',label:'CAD terminal',alias:'command line console'},
 {command:'code-workspace',label:'Code workspace',alias:'persistent CAD Script editor'},
 {command:'kcad-workspace',label:'kernelCAD script workspace',alias:'kcad code javascript typescript script'},
 {command:'connect-agent',label:'Connect to an agent…',alias:'mcp live session claude ai assistant'},
 {command:'first-steps',label:'First steps…',alias:'tutorial guide learn beginner start help lesson anleitung'},
 {command:'licences',label:'Source and licence…',alias:'license credits attribution non-commercial creative commons'},
 {command:'model-source',label:'Model source'},
 {command:'upgrade-lofts',label:'Upgrade lofts to ruled surfaces',alias:'ruled loft triangulated revision'},
 {command:'union',label:'Union',alias:'combine join',requires:'canCombine'},
 {command:'joint',label:'Snap fit, twist lock, hinge or dovetail',alias:'printed joint clip bayonet print in place dovetail rail coupon play',requires:'canWrapBody'},
 {command:'subtract',label:'Subtract',alias:'boolean cut difference',requires:'canCombine'},
 {command:'subtract-keep',label:'Subtract, keep tool',alias:'keep tools boolean cut punch',requires:'canCombine'},
 {command:'look',label:'Colour and finish…',alias:'color colour material paint face metal glass gloss matt finish appearance',requires:'canDrop'},
 {command:'split-by-body',label:'Split by body',alias:'split body divide with body slice',requires:'canCombine'},
 {command:'intersect',label:'Intersect',alias:'boolean overlap',requires:'canCombine'},
 {command:'drop',label:'Drop to workplane',alias:'ground',requires:'canDrop'},
 {command:'align-bodies',label:'Align & Distribute',alias:'align distribute center space evenly line up',requires:'hasBodies'},
 {command:'measure-ruler',label:'Measure distance (Ruler)',alias:'ruler distance caliper tape measure construction guides offset line point delta'},
 {command:'toggle-guides',label:'Toggle construction guides',alias:'show hide construction guides tape measure layout lines points'},
 {command:'clear-guides',label:'Clear construction guides',alias:'delete remove construction guides tape measure layout'},
 {command:'add-text',label:'Add 3D Text',alias:'text label letters emboss font 3d text'},
 {command:'convert-solid',label:'Convert mesh to solid',alias:'convert mesh solid brep prismatic stl fillet round',requires:'hasBodies'},
 {command:'loft-sketches',label:'Loft…',alias:'loft guide rail tangent blend sections sketches smooth transition'},
 {command:'space-curve',label:'Curve through space',alias:'3d sketch curve spline line wire path rail space bend tube'},
 {command:'lay-curve',label:'Lay a line onto a body',alias:'project drape wrap curve sketch line face surface body'},
 {command:'meet-curve',label:'Curve where two bodies meet',alias:'intersection curve intersect faces edge crossing seam weld bodies',requires:'hasBodies'},
 {command:'sweep-sketch',label:'Sweep along path…',alias:'sweep pipe rail path profile sketch'},
 {command:'datum-planes',label:'Datum plane…',alias:'datum construction plane offset angled workplane'},
 {command:'project-sketch',label:'Project master sketch…',alias:'project master sketch clearance offset cross body reuse'},
 {command:'model-review',label:'Model review…',alias:'review audit health check stale unused suppressed issues'},
 {command:'move',label:'Move',alias:'translate'},
 {command:'rotate',label:'Rotate'},
 {command:'scale',label:'Scale',alias:'resize'},
 {command:'select',label:'Select'},
 {command:'select-all',label:'Select all',requires:'hasBodies'},
 {command:'deselect',label:'Deselect',alias:'clear selection',requires:'hasSelection'},
 {command:'undo',label:'Undo',requires:'canUndo'},
 {command:'redo',label:'Redo',requires:'canRedo'},
 {command:'copy',label:'Copy',requires:'canDelete'},
 {command:'cut',label:'Cut',requires:'canDelete'},
 {command:'paste',label:'Paste'},
 {command:'duplicate',label:'Duplicate',requires:'canDelete'},
 {command:'delete',label:'Delete',requires:'canDelete'},
 {command:'fit',label:'Fit',alias:'frame selection'},
 {command:'home',label:'Home',alias:'isometric reset camera'},
 {command:'top',label:'Top view'},
 {command:'front',label:'Front view'},
 {command:'right',label:'Right view'},
 {command:'back',label:'Back view'},
 {command:'left',label:'Left view'},
 {command:'bottom',label:'Bottom view'},
 {command:'views',label:'Views and display',alias:'saved named view scene wireframe x-ray transparent shaded style'},
 {command:'hide-body',label:'Hide',alias:'invisible visibility body',requires:'canDelete'},
 {command:'isolate-body',label:'Show only this',alias:'isolate hide others solo',requires:'canDelete'},
 {command:'show-all',label:'Show all',alias:'unhide reveal visible bodies',requires:'hasBodies'},
 {command:'projection',label:'Toggle projection',alias:'perspective orthographic'},
 {command:'workplane',label:'Show workplane'},
 {command:'workplane-face',label:'Workplane on face',alias:'temporary workplane align face ground'},
 {command:'section-analysis',label:'Section analysis',alias:'clipping plane cross section cut view inside inspect'},
 {command:'objects',label:'Objects'},
 {command:'properties',label:'Properties'},
 {command:'readout',label:'Show on-canvas parameters',alias:'transform values XYZ'},
 {command:'export',label:'Export geometry',alias:'STL 3MF',requires:'canExport'},
 {command:'slice-print',label:'Slice and print…',alias:'gcode kiri moto bambu lan printer slice',requires:'canExport'},
 {command:'open-in-slicer',label:'Open in slicer…',alias:'bambu studio orcaslicer prusaslicer cura 3mf',requires:'canExport'}
];
const bridgeAliases:Record<string,readonly string[]>={undo:['u'],redo:['re'],delete:['erase','del'],duplicate:['dup'],fit:['zoom'],union:['join']};
const bridgeCategory:Record<string,CommandCategory>={mirror:'feature',pattern:'feature',revolve:'feature',manufacturing:'analysis',interference:'analysis','measure-mesh':'analysis','section-probe':'analysis','parameter-sweep':'analysis','revision-diff':'analysis','surface-blends':'analysis','step-evidence':'analysis','split-body':'feature','split-by-body':'feature','subtract-keep':'feature','edit-split':'feature','repair-mesh':'feature','lay-flat':'transform','fit-bed':'feature','print-estimate':'analysis',undo:'history',redo:'history',copy:'edit',cut:'edit',paste:'edit',duplicate:'edit',delete:'edit',drop:'transform',union:'boolean',subtract:'boolean',intersect:'boolean','select-all':'selection',deselect:'selection',fit:'view',home:'view',top:'view',front:'view',right:'view',back:'view',left:'view',bottom:'view',projection:'view',workplane:'view'};
/** Bridged commands that also run headlessly (below, or as edit commands with arguments). */
const headlessBridge=new Set(['undo','redo','duplicate','delete','union','subtract','intersect','select-all','deselect','drop','mirror','pattern','revolve']);
const bridgeEdits=new Set(['undo','redo','cut','paste','duplicate','delete','drop','union','subtract','intersect','mirror','pattern','revolve']);
/** Typed forms of bridged commands. Without arguments the editor opens its dialog or acts on the
 * selection; with them the command runs as an edit command (edit-commands.ts) on every front end. */
const bodies=arg('targets','bodies',{optional:true,repeated:true});
const bridgeTyped:Record<string,Pick<CommandSpec,'usage'|'arguments'>>={
 union:{usage:'union [all|"name"|id ...]',arguments:[bodies]},
 subtract:{usage:'subtract ["base" "tool" ...] [--keep-tool]',arguments:[bodies]},
 intersect:{usage:'intersect [all|"name"|id ...] [--keep-tool]',arguments:[bodies]},
 delete:{usage:'delete [all|"name"|id ...]',arguments:[bodies]},
 duplicate:{usage:'duplicate [all|"name"|id ...]',arguments:[bodies]},
 drop:{usage:'drop [all|"name"|id ...]',arguments:[bodies]},
 mirror:{usage:'mirror ["name"|id] <yz|xz|xy> [offset]',arguments:[arg('target','bodies',{optional:true}),arg('plane','keyword',{values:['yz','xz','xy']}),arg('offset','number',{optional:true,min:-100000,max:100000})]},
 pattern:{usage:'pattern ["name"|id] linear <x|y|z> <count> <spacing> [grid <axis> <count> <spacing>] | pattern ["name"|id] circular <x|y|z> <count> [sweep <deg>] [center <a>,<b>] | pattern ["name"|id] path <"line"> <count> [spacing <mm>] [start <mm>] [reverse] [upright] | pattern ["name"|id] points <"sketch"> <all|point-id|X,Y> …',arguments:[arg('target','bodies',{optional:true}),arg('mode','keyword',{values:['linear','circular','path','points']}),arg('axis or sketch','keyword'),arg('options','keyword',{repeated:true})]},
 revolve:{usage:'revolve <sketch ID or "name"> [angle] [axis <offset>|line [<curve ID or @X,Y>]]',arguments:[arg('sketch','sketch'),arg('angle','number',{optional:true,min:-360,max:360}),arg('axis','keyword',{optional:true,values:['axis','line']})]},
};
/** Front-end toggles that open the surface they are typed into. */
const notInTerminal=new Set(['terminal','code-workspace','kcad-workspace','licences','connect-agent','first-steps']);

const freeze=<T extends object>(value:T):T=>{Object.freeze(value);for(const item of Object.values(value))if(item&&typeof item==='object'&&!Object.isFrozen(item))freeze(item);return value;};
const paletteSpec=(command:string):CommandPaletteSpec|undefined=>{
 const index=palette.findIndex(entry=>entry.command===command);if(index<0)return undefined;
 const entry=palette[index];
 return {label:entry.label,order:index,...(entry.alias?{keywords:entry.alias}:{}),...(otherAppNames[command]?{otherNames:otherAppNames[command]}:{}),...(entry.requires?{requires:entry.requires}:{})};
};
export const commandRegistry:readonly CommandSpec[]=freeze([
 ...drafting.map(({headless,...entry}):CommandSpec=>{const spec=paletteSpec(entry.name);return {...entry,headless:!!headless,terminal:true,editorBridge:false,...(spec?{palette:spec}:{})} as CommandSpec;}),
 ...palette.filter(entry=>!drafting.some(d=>d.name===entry.command)).map(({command,label}):CommandSpec=>{
  const spec=paletteSpec(command)!;
  return {name:command,aliases:bridgeAliases[command]??[],description:label,usage:bridgeTyped[command]?.usage??command,category:bridgeCategory[command]??'panel',editsModel:bridgeEdits.has(command),arguments:bridgeTyped[command]?.arguments??[],headless:headlessBridge.has(command),terminal:!notInTerminal.has(command),editorBridge:true,palette:spec};
 }),
]);

/** Exact canonical name or fixed alias, case-insensitive. */
export function findCommandSpec(token:string):CommandSpec|undefined{
 const name=token.toLowerCase();
 return commandRegistry.find(entry=>entry.name===name||entry.aliases.includes(name));
}
/** Palette entries, in palette order. */
export function paletteCommandSpecs():CommandSpec[]{
 return commandRegistry.filter(entry=>entry.palette).sort((a,b)=>a.palette!.order-b.palette!.order);
}

export type CommandValue=number|Vec3|string[];
export interface CommandStep {
 readonly message:string;
 readonly point?:boolean;
 readonly plane?:'XY';
 readonly completion?:'bodies'|'sketches';
 parse(text:string,values:readonly CommandValue[]):CommandValue;
}
export interface PreparedCommand {
 readonly name:string;
 readonly steps:readonly CommandStep[];
 /** Selected bodies captured when a transform starts. */
 readonly targets?:readonly string[];
 /** Performs the session edit: one commit, one Undo step. */
 finish(values:readonly CommandValue[]):void;
 /** Canonical, absolute form of the accepted input (no relative points). */
 invocation(values:readonly CommandValue[]):string;
}
export interface CommandContext {lastPoint?:()=>Vec3|undefined}

/** `faces`: the exact kernel's named faces (with the face mesh when measuring `--near`), filtered. */
export async function runFaceListing(session:CadSession,exact:ExactCommandHost,query:ReturnType<typeof parseFacesCommand>,signal?:AbortSignal){
 const document=session.state.document,bodies=query.bodies.length?query.bodies:document.roots.filter(id=>!document.nodes[id].reference);
 if(!bodies.length)throw new Error(t('No objects or sketches.'));
 const result=await exact.run({operation:'faces',document,bodies,...(query.near?{faceMesh:true}:{})},signal);
 if(result.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
 const listed=listFaces(result.bodies,query);
 return {bodies:listed,kernel:result.kernel,text:formatFaceListing(listed)};
}
const isEditCommand=(name:string):name is EditCommandName=>(EDIT_COMMANDS as readonly string[]).includes(name);
const formatNumber=(value:number)=>String(Object.is(value,-0)?0:value);
const formatVector=(value:readonly number[])=>value.map(formatNumber).join(',');
const quoteWord=(value:string)=>/^[A-Za-z0-9_-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';

/** Interactive steps and executor for commands that take typed arguments. */
export function prepareCommand(session:CadSession,name:string,context:CommandContext={}):PreparedCommand{
 const lastPoint=()=>context.lastPoint?.();
 const positive=(text:string)=>{const value=commandNumber(text);if(value<=0||value>100000)throw new Error(t('Enter a value greater than zero and at most 100000.'));return value;};
 const dimension=(text:string)=>{const value=commandNumber(text);if(value<.01||value>100000)throw new Error(t('Dimension must be between 0.01 and 100000 mm'));return value;};
 const solidRadius=(text:string)=>{const value=dimension(text);if(value>50000)throw new Error(t('Radius must be between 0.01 and 50000 mm.'));return value;};
 function vector(text:string):Vec3 {const parts=text.split(',');if(parts.length!==3)throw new Error(t('Enter three values as X,Y,Z.'));return parts.map(commandNumber) as Vec3;}
 function selected():string[]{const ids=session.state.selection.filter(id=>session.state.document.roots.includes(id));if(!ids.length)throw new Error(t('Select a top-level body'));return [...ids];}
 function resolveSelection(text:string):string[]{
  if(!text.trim())return selected();
  const tokens=commandTokens(text),doc=session.state.document;
  if(tokens.length===1&&!tokens[0].quoted&&tokens[0].value.toLowerCase()==='all')return [...doc.roots];
  if(tokens.length===1&&!tokens[0].quoted&&tokens[0].value.toLowerCase()==='none')return [];
  return [...new Set(tokens.map(({value:token})=>{if(doc.roots.includes(token))return token;const matches=doc.roots.filter(id=>doc.nodes[id].name===token);if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${token}`);return matches[0];}))];
 }
 const point=(message:string,plane?:'XY',fallback?:()=>Vec3):CommandStep=>({message,point:true,plane,parse:text=>{
  const result=!text.trim()&&fallback?fallback():parseCommandPoint(text,lastPoint());
  if(plane==='XY'&&Math.abs(result[2])>1e-8)throw new Error(t('This sketch command uses the XY plane; Z must be zero.'));
  return result;
 }});
 const center=()=>point(t('Center X,Y,Z — Enter places it on the workplane.'),undefined,()=>[0,0,0]);
 const prepared=(steps:CommandStep[],finish:(values:readonly CommandValue[])=>void,invocation:(values:readonly CommandValue[])=>string,targets?:string[]):PreparedCommand=>({name,steps,finish,invocation:values=>name+(invocation(values)?' '+invocation(values):''),...(targets?{targets}:{})});
 if(name==='box'){
  const dimensions:CommandStep={message:t('Box dimensions: width,depth,height (mm).'),parse:text=>{const v=vector(text);v.forEach(n=>dimension(String(n)));return v;}};
  return prepared([dimensions,{...center(),parse:(text,values)=>text.trim()?parseCommandPoint(text,lastPoint()):[0,0,(values[0] as Vec3)[2]/2]}],
   values=>{session.add({kind:'box',size:values[0] as Vec3},{transform:{...identityTransform(),position:values[1] as Vec3}});},
   values=>`${formatVector(values[0] as Vec3)} ${formatVector(values[1] as Vec3)}`);
 }
 if(name==='sphere'||name==='cylinder'){
  const steps:CommandStep[]=[{message:t('Radius (mm).'),parse:solidRadius}];
  if(name==='cylinder')steps.push({message:t('Height (mm).'),parse:dimension});
  steps.push({...center(),parse:(text,values)=>text.trim()?parseCommandPoint(text,lastPoint()):[0,0,name==='sphere'?values[0] as number:(values[1] as number)/2]});
  return prepared(steps,
   values=>{session.add(name==='sphere'?{kind:'sphere',radius:values[0] as number,segments:48}:{kind:'cylinder',radius:values[0] as number,height:values[1] as number,segments:48},{transform:{...identityTransform(),position:values.at(-1) as Vec3}});},
   values=>values.map(value=>typeof value==='number'?formatNumber(value):formatVector(value as Vec3)).join(' '));
 }
 if(name==='line'||name==='rectangle'){
  return prepared([point(t('First point: X,Y — type or pick on the XY workplane.'),'XY'),point(t('Next point: X,Y, @dX,dY or @distance<angle.'),'XY')],values=>{
   const [a,b]=values as Vec3[];
   if(name==='line')session.addSketch({id:newId(),kind:'path',points:[[a[0],a[1]],[b[0],b[1]]]},{name:t('Line'),plane:'XY'});
   else session.addSketch({id:newId(),kind:'outline',points:[[a[0],a[1]],[b[0],a[1]],[b[0],b[1]],[a[0],b[1]]]},{name:t('Rectangle'),plane:'XY'});
  },values=>(values as Vec3[]).map(p=>formatVector(p.slice(0,2))).join(' '));
 }
 if(name==='circle'){
  return prepared([point(t('Center: X,Y — type or pick on the XY workplane.'),'XY'),{message:t('Radius (mm).'),parse:dimension}],values=>{const a=values[0] as Vec3;session.addSketch({id:newId(),kind:'circle',center:[a[0],a[1]],radius:values[1] as number,segments:64},{name:t('Circle'),plane:'XY'});},
   values=>`${formatVector((values[0] as Vec3).slice(0,2))} ${formatNumber(values[1] as number)}`);
 }
 if(name==='extrude'){
  return prepared([{message:t('Closed sketch ID or exact name (use list to see sketches).'),completion:'sketches',parse:text=>{
   const quoted=/^["']/.test(text.trim()),parts=quoted?commandArguments(text):[];
   if(quoted&&parts.length!==1)throw new Error(t('Choose one closed sketch by ID or unique name.'));
   const target=quoted?parts[0]:text.trim();
   const sketches=Object.values(session.state.document.sketches??{}),byId=sketches.find(sketch=>sketch.id===target),matches=byId?[byId]:sketches.filter(sketch=>sketch.name===target);
   if(matches.length!==1||isOpenProfile(matches[0].profile))throw new Error(t('Choose one closed sketch by ID or unique name.'));
   return [matches[0].id];
  }},{message:t('Height (mm).'),parse:dimension}],values=>{session.extrudeSketch((values[0] as string[])[0],{distance:values[1] as number});},
   values=>`${(values[0] as string[])[0]} ${formatNumber(values[1] as number)}`);
 }
 if(name==='select'){
  return prepared([{message:t('Select objects on the canvas, then Enter; or type all, none, an ID or a quoted name.'),completion:'bodies',parse:resolveSelection}],values=>session.select(values[0] as string[]),
   values=>(values[0] as string[]).length?(values[0] as string[]).map(quoteWord).join(' '):'none');
 }
 if(name==='move'||name==='rotate'||name==='scale'){
  const ids=selected();
  const steps=name==='move'?[point(t('Base point: X,Y,Z — Enter uses the origin.'),undefined,()=>[0,0,0]),point(t('Destination: X,Y,Z or @dX,dY,dZ.'))]:[{message:name==='rotate'?t('Rotation delta: X,Y,Z in degrees.'):t('Scale factors: X,Y,Z, each greater than zero.'),parse:(text:string)=>{const v=vector(text);if(name==='scale')v.forEach(n=>positive(String(n)));return v;}}];
  return prepared(steps,values=>session.transform(ids.map(id=>{const transform=structuredClone(session.state.document.nodes[id].transform);if(name==='move')transform.position=transform.position.map((n,i)=>n+(values[1] as Vec3)[i]-(values[0] as Vec3)[i]) as Vec3;else if(name==='rotate')transform.rotation=transform.rotation.map((n,i)=>n+(values[0] as Vec3)[i]) as Vec3;else transform.scale=transform.scale.map((n,i)=>n*(values[0] as Vec3)[i]) as Vec3;return {id,transform};})),
   values=>(values as Vec3[]).map(formatVector).join(' '),ids);
 }
 throw new Error(t('Unknown editor command'));
}
/** Commands that take typed arguments and prompt for missing ones. */
export const interactiveCommandNames:readonly string[]=Object.freeze(['box','sphere','cylinder','line','rectangle','circle','extrude','move','rotate','scale','select']);

/** Headless executors for bridged editor commands. Same session calls as the editor. */
const bridgeExecutors:Record<string,(session:CadSession)=>void>={
 undo:session=>session.undo(),redo:session=>session.redo(),
 'select-all':session=>session.select(session.state.document.roots),deselect:session=>session.select([]),
};

/** `help` text for all commands or one; extra aliases are user-defined. */
export function commandHelp(spec?:CommandSpec,extraAliases:readonly string[]=[],commands:readonly CommandSpec[]=commandRegistry.filter(entry=>entry.terminal)):string{
 if(!spec)return commands.map(entry=>`${entry.usage} — ${t(entry.description)}`).join('\n');
 const names=[...spec.aliases,...extraAliases];
 return `${spec.usage}\n${t(spec.description)}${names.length?'\n'+t('Aliases')+': '+names.join(', '):''}`;
}
/** `upgrade-lofts [all|"name"|id ...]`: the code objects to upgrade (none named: every code object
 * with triangulated lofts), the canonical invocation, and `run`, which makes the one commit
 * (session.upgradeLofts) and returns the terminal output. */
export function parseUpgradeLofts(session:CadSession,tail:string):{invocation:string;run():string}{
 const doc=session.state.document,tokens=commandTokens(tail);
 let ids:string[]|undefined;
 if(tokens.length&&!(tokens.length===1&&!tokens[0].quoted&&tokens[0].value.toLowerCase()==='all')){
  ids=[...new Set(tokens.map(({value:token})=>{if(doc.roots.includes(token))return token;const matches=doc.roots.filter(id=>doc.nodes[id].name===token);if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${token}`);return matches[0];}))];
 }
 return {invocation:'upgrade-lofts'+(ids?' '+ids.map(quoteWord).join(' '):''),run(){
  const upgraded=session.upgradeLofts(ids),names=upgraded.map(id=>session.state.document.nodes[id].name);
  return t`Upgraded the lofts of ${upgraded.length} code objects to ruled surfaces: ${names.join(', ')}. Undo restores the triangulated lofts.`;
 }};
}
/** `list` text: bodies, then sketches. */
export function listModel(session:CadSession):string{
 const doc=session.state.document;
 return [...doc.roots.map(id=>`${id}  ${doc.nodes[id].name}`),...Object.values(doc.sketches??{}).map(sketch=>`${sketch.id}  ${sketch.name} (${sketch.plane})`)].join('\n')||t('No objects or sketches.');
}

export interface CommandRunResult {
 readonly command:string;
 /** Canonical input for interactive commands; otherwise the trimmed line. */
 readonly invocation:string;
 readonly output?:string;
 /** True when the model revision changed. */
 readonly edited:boolean;
 /** A file the command produced (`export step`). */
 readonly file?:ExactCommandFile;
 /** The kernel that served an exact command. */
 readonly kernel?:ExactKernelReport;
}
export interface CommandRunnerOptions {
 /** Records invocations and answers `journal`. */
 journal?:{withInvocation<T>(line:string,run:()=>T):T;summary():string;export(format?:'cadscript'|'replay'):string};
 /** Serves `export step`, `measure exact`, `fillet`, `chamfer`, `shell`, `draft` and `recompute exact`;
  * only `runAsync`/`runScriptAsync` use it. */
 exact?:ExactCommandHost;
 /** Serves `check` (the manufacturing check): meshes, and the exact kernel's data when asked. */
 manufacturing?:ManufacturingHost;
 /** Serves `materials` (volumes and overlaps from the meshes, exact volumes when asked). */
 materials?:MaterialsHost;
 /** Serves `repair` (mesh repair beside the mesh kernel). */
 meshRepair?:MeshRepairHost;
 /** Serves `lay-flat`, `fit-bed` and `estimate` (the evaluated meshes). */
 print?:PrintHost;
 /** Serves `blends` (the exact kernel's data and the blend analysis). */
 blends?:SurfaceBlendHost;
 /** Reads the file `import step <file>` names (the CLI; MCP and the editor have their own way in). */
 readFile?:(path:string)=>Promise<{name:string;bytes:Uint8Array}>;
 /** Serves `explode auto` (body bounds) and `mechanism` (the mechanism check). */
 assembly?:AssemblyHost;
 /** Lays out exact sheets for `datum` and `tolerance` (placing on a face or edge). */
 drawing?:DrawingGdtHost;
 /** Serves `drop` (body bounds); the assembly host's `bounds` when not given. */
 edit?:EditHost;
 /** Serves `section` (the section probe on the evaluated meshes). */
 section?:SectionProbeHost;
 /** Solves sketches with sizes and rules (the dart_csp solver): `constraint add`, `draw-sketch`, parameters, edges that follow. */
 solveOutline?:SketchSolver;
 /** Outlines of letters for `draw-sketch … text` (the geometry package's fonts). */
 letters?:LetterOutlines;
 /** Serves `sweep` (each case's measures) and the geometry of `diff`, on the evaluated meshes. */
 measure?:DesignMeasureHost;
 /** Serves `diff revision <serial>` (the project's saved history). */
 revisions?:RevisionSourceHost;
 /** Builds threaded screws for `part` and `fasten` (the editor's createPresetDocument); without it
  * screws are inserted as envelopes. */
 generated?:GeneratedBuilder;
 /** Reads a layerling project (.lyl) for `import lyl <file>`: the fragment to insert and the
  * report (the geometry package's lylImport; core does not read ZIP files). */
 lyl?:(file:{name:string;bytes:Uint8Array})=>{fragment:CadDocument;output:string};
 /** Serves `import ldraw`, `ldraw part` and `export ldraw` (the geometry package's ldraw module). */
 ldraw?:LdrawHost;
 signal?:AbortSignal;
}
export const COMMAND_LINE_LIMIT=256*1024;

/**
 * Runs complete command lines headlessly. There are no prompts: a missing
 * argument uses the same default an empty Enter would, or fails. Never
 * evaluates JavaScript; `apply` and `select [...]` accept data only.
 */
export function createCommandRunner(session:CadSession,options:CommandRunnerOptions={}){
 let lastPoint:Vec3|undefined;
 function parse(raw:string){
  const text=raw.trim();
  if(!text)throw new Error(t('Enter a command.'));
  if(text.length>COMMAND_LINE_LIMIT)throw new Error(t('Command text exceeds the terminal limit.'));
  const match=/^(\S+)(?:\s+([\s\S]*))?$/.exec(text)!;
  const spec=findCommandSpec(match[1]),tail=match[2]??'';
  if(!spec)throw new Error(t`Unknown command: ${match[1].toLowerCase()}. Type help.`);
  if(!spec.headless)throw new Error(t`${spec.name} needs the interactive editor.`);
  return {text,spec,tail};
 }
 /** Exact commands read the model; the request holds the snapshot taken now. */
 function exactRequest(spec:CommandSpec,tail:string){
  if(spec.kernel!=='exact'||EXACT_FEATURE_COMMANDS.includes(spec.name)||spec.name==='recompute'||spec.name==='remove-feature'||spec.name==='edge-group'||spec.name==='sheetmetal'||spec.name==='face-sketch'||spec.name==='surface'||spec.name==='loft-through'||spec.name==='paint'||spec.name==='faces'||spec.name==='import'||spec.name==='blends'||spec.name==='evidence')return undefined;
  const parsed=parseExactCommand(session,spec.name,tail);
  if(!parsed)throw new Error(t('Usage: export step [all|"name"|id ...].'));
  return parsed;
 }
 async function runAsync(raw:string):Promise<CommandRunResult>{
  const {spec,tail}=parse(raw);
  if(EXACT_FEATURE_COMMANDS.includes(spec.name)||spec.name==='recompute'){
   // Exact edits: the kernel computes the result first, then one commit records it with the kernel.
   const parsed=spec.name==='recompute'?undefined:parseExactFeatureCommand(session,spec.name,tail),recompute=parsed?undefined:parseRecomputeCommand(session,tail);
   if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
   const before=session.state.revision,record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const done=parsed?await runExactFeatureCommand(session,options.exact,parsed,{signal:options.signal,record}):await recomputeExactFeatures(session,options.exact,recompute!.features,{signal:options.signal,record,invocation:recompute!.invocation,solve:options.solveOutline});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before,...(done.kernel?{kernel:done.kernel}:{})};
  }
  if(spec.name==='sheetmetal'){
   const before=session.state.revision,record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const done=await runSheetCommand(session,options.exact,parseSheetCommand(session,tail),{signal:options.signal,record});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before,...(done.kernel?{kernel:done.kernel}:{}),...(done.file?{file:done.file}:{})};
  }
  if(spec.name==='constraint'){
   const before=session.state.revision;
   const output=await runConstraintCommand(session,tail,options.solveOutline&&(request=>options.solveOutline!(request,options.signal??new AbortController().signal)));
   return {command:spec.name,invocation:`constraint ${tail}`.trim(),output,edited:session.state.revision!==before};
  }
  if(spec.name==='draw-sketch'){
   const record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const done=await runDrawCommand(session,tail,{solve:options.solveOutline,letters:options.letters,exact:options.exact,signal:options.signal,record});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:done.edited};
  }
  if(spec.name==='draw-curve'){
   const record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const done=await runCurveCommand(session,tail,{exact:options.exact,solve:options.solveOutline,signal:options.signal,record});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:done.edited};
  }
  if(spec.name==='face-sketch'){
   const before=session.state.revision,record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const done=await runFaceSketchCommand(session,options.exact,parseFaceSketchCommand(session,tail),{signal:options.signal,record});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before,...(done.kernel?{kernel:done.kernel}:{})};
  }
  if(spec.name==='script-number'){
   const before=session.state.revision,record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const done=await runScriptNumberCommand(session,options.exact,parseScriptNumberCommand(session,tail),{signal:options.signal,record});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before,...(done.kernel?{kernel:done.kernel}:{})};
  }
  if(spec.name==='surface'){
   const before=session.state.revision,record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const done=await runSurfaceCommand(session,options.exact,parseSurfaceCommand(session,tail),{signal:options.signal,record});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before,...(done.kernel?{kernel:done.kernel}:{})};
  }
  if(spec.name==='paint'){
   const before=session.state.revision,record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const done=await runPaintCommand(session,options.exact,parsePaintCommand(session.state.document,tail),{signal:options.signal,record});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before,...(done.kernel?{kernel:done.kernel}:{})};
  }
  if(spec.name==='loft-through'){
   const before=session.state.revision,record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const done=await runLoftCommand(session,options.exact,parseLoftCommand(session.state.document,tail),{signal:options.signal,record});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before,...(done.kernel?{kernel:done.kernel}:{})};
  }
  if(spec.name==='edge-group'){
   const command=parseEdgeGroupCommand(session,tail);
   if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
   const before=session.state.revision,done=await runEdgeGroupCommand(session,options.exact,command,{signal:options.signal,...(options.journal?{record:<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit)}:{})});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before};
  }
  const stepChange=spec.name==='step'&&options.exact?parseStepChange(session,tail):undefined;
  if(stepChange){
   const before=session.state.revision,done=await changeStepWithKernel(session,options.exact,stepChange,{signal:options.signal,...(options.journal?{record:<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit)}:{})});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before};
  }
  if(spec.name==='remove-feature'){
   const id=parseRemoveFeature(session,tail);
   if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
   const before=session.state.revision,done=await removeExactFeatureWithKernel(session,options.exact,id,{signal:options.signal,...(options.journal?{record:<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit)}:{})});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before};
  }
  const ldraw=spec.name==='ldraw'||spec.name==='import'||spec.name==='export'?parseLdrawCommand(session,spec.name,tail):undefined;
  if(ldraw){
   if(ldraw.kind==='model'){
    if(!ldraw.file)throw new Error(t('Usage: import ldraw [file] [--by-colour] [--online] [--non-commercial].'));
    if(!options.readFile)throw new Error(t('import ldraw needs a host that can read files: use File › Import LDraw model in the editor, cad_import_ldraw over MCP, or the CLI.'));
   }
   const before=session.state.revision,record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const done=await runLdrawCommand(session,options.ldraw,ldraw,{signal:options.signal,record,...(ldraw.kind==='model'?{file:await options.readFile!(ldraw.file!)}:{})});
   return {command:spec.name,invocation:ldraw.invocation,output:done.output,edited:session.state.revision!==before,...(done.file?{file:done.file}:{})};
  }
  if(spec.name==='import'){
   const {format,file,features}=parseImportCommand(tail),iges=format==='iges';
   if(format==='lyl'){
    // A layerling project: its objects in one step, at their own place (no kernel needed).
    if(!file)throw new Error(t('Usage: import lyl <file>.'));
    if(!options.readFile)throw new Error(t('import lyl needs a host that can read files: use File › Import layerling project in the editor, cad_import_lyl over MCP, or the CLI.'));
    if(!options.lyl)throw new Error(t('This host cannot read layerling projects.'));
    const read=options.lyl(await options.readFile(file)),before=session.state.revision,invocation=`import lyl ${JSON.stringify(file)}`;
    const commit=()=>session.insert(read.fragment,[0,0,0],{label:'Import layerling project',keepSuppressed:true});
    if(options.journal)options.journal.withInvocation(invocation,commit);else commit();
    return {command:spec.name,invocation,output:read.output,edited:session.state.revision!==before};
   }
   if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
   if(format==='freecad'){
    if(!file)throw new Error(t('Usage: import freecad <file>.'));
    if(!options.readFile)throw new Error(t('import freecad needs a host that can read files: use File › Import FreeCAD file in the editor, cad_import_freecad over MCP, or the CLI.'));
    const before=session.state.revision,record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
    const done=await runFreecadImport(session,options.exact,await options.readFile(file),{signal:options.signal,record});
    return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before,...(done.kernel?{kernel:done.kernel}:{})};
   }
   if(!file)throw new Error(iges?t('Usage: import iges <file>.'):t('Usage: import step <file>.'));
   if(!options.readFile)throw new Error(iges?t('import iges needs a host that can read files: use File › Import IGES in the editor, cad_import_iges over MCP, or the CLI.'):t('import step needs a host that can read files: use File › Import STEP in the editor, cad_import_step over MCP, or the CLI.'));
   const before=session.state.revision,record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const done=features?await runStepFeatureImport(session,options.exact,await options.readFile(file),{signal:options.signal,record}):await (iges?runIgesImport:runStepImport)(session,options.exact,await options.readFile(file),{signal:options.signal,record});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before,...(done.kernel?{kernel:done.kernel}:{})};
  }
  if((ASSEMBLY_COMMANDS as readonly string[]).includes(spec.name)){
   const command=parseAssemblyCommand(session,spec.name,tail);
   if(!command.async)return run(raw);
   const before=session.state.revision;
   const output=await command.run(session,options.assembly,options.signal,options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined,options.exact);
   return {command:spec.name,invocation:command.invocation,output,edited:session.state.revision!==before};
  }
  if((DRAWING_GDT_COMMANDS as readonly string[]).includes(spec.name)){
   const command=parseDrawingGdtCommand(session,spec.name,tail);
   if(!command.async)return run(raw);
   const before=session.state.revision;
   const output=await command.run(session,options.drawing,options.signal,options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined);
   return {command:spec.name,invocation:command.invocation,output,edited:session.state.revision!==before};
  }
  if(spec.name==='faces'){
   const query=parseFacesCommand(session,tail);
   if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
   const output=await runFaceListing(session,options.exact,query,options.signal);
   return {command:spec.name,invocation:query.invocation,output:output.text,edited:false,kernel:output.kernel};
  }
  if(isEditCommand(spec.name)){
   const command=parseEditCommand(session,spec.name,tail);
   if(!command.async)return run(raw);
   const before=session.state.revision;
   const output=await command.run(session,options.edit??options.assembly,options.signal,options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined,options.exact);
   return {command:spec.name,invocation:command.invocation,output,edited:session.state.revision!==before};
  }
  if(spec.name==='check'){
   const parsed=parseManufacturingCommand(session,tail);
   if(!options.manufacturing)throw new Error(t('The manufacturing check is not available in this host.'));
   const report=await options.manufacturing.check(session.state.document,{bodies:parsed.bodies,settings:parsed.settings},options.signal);
   return {command:spec.name,invocation:parsed.invocation,output:formatManufacturingReport(report),edited:false};
  }
  if(spec.name==='estimate'){
   const parsed=parseEstimateCommand(session,tail);
   return {command:spec.name,invocation:parsed.invocation,output:formatPrintEstimate(await runEstimateCommand(session,options.print,parsed,options.signal)),edited:false};
  }
  if(spec.name==='joint'){
   const parsed=parseJointCommand(session,tail),before=session.state.revision;
   const output=await parsed.run(session,options.print,options.signal,options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined);
   return {command:spec.name,invocation:parsed.invocation,output,edited:session.state.revision!==before};
  }
  if(spec.name==='lay-flat'||spec.name==='fit-bed'||spec.name==='arrange'){
   const before=session.state.revision,record=options.journal?<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit):undefined;
   const parsed=spec.name==='lay-flat'?parseLayFlatCommand(session,tail):spec.name==='fit-bed'?parseFitBedCommand(session,tail):parseArrangeCommand(session,tail);
   const done=spec.name==='lay-flat'?await runLayFlatCommand(session,options.print,parsed as ReturnType<typeof parseLayFlatCommand>,{signal:options.signal,record}):spec.name==='fit-bed'?await runFitBedCommand(session,options.print,parsed as ReturnType<typeof parseFitBedCommand>,{signal:options.signal,record}):await runArrangeCommand(session,options.print,parsed as ReturnType<typeof parseArrangeCommand>,{signal:options.signal,record});
   return {command:spec.name,invocation:parsed.invocation,output:done.output,edited:session.state.revision!==before};
  }
  if(spec.name==='repair'){
   const parsed=parseRepairCommand(session,tail),before=session.state.revision;
   const done=await runRepairCommand(session,options.meshRepair,parsed,{signal:options.signal,...(options.journal?{record:<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit)}:{})});
   return {command:spec.name,invocation:parsed.invocation,output:done.output,edited:session.state.revision!==before};
  }
  if(spec.name==='materials'){
   const parsed=parseMaterialsCommand(session,tail);
   if(!options.materials)throw new Error(t('The materials report is not available in this host.'));
   const report=await options.materials.inspect(session.state.document,{bodies:parsed.bodies,exact:parsed.exact},options.signal);
   return {command:spec.name,invocation:parsed.invocation,output:formatMaterialsReport(report),edited:false};
  }
  if(spec.name==='section'){
   const parsed=parseSectionProbeCommand(session,tail);
   if(!options.section)throw new Error(t('The section probe is not available in this host.'));
   const report=await options.section.probe(session.state.document,parsed.request,options.signal);
   return {command:spec.name,invocation:parsed.invocation,output:formatSectionProbeReport(report),edited:false};
  }
  if(spec.name==='clash'){
   const tokens=commandTokens(tail);
   let clearanceMm:number|undefined,minVolumeMm3:number|undefined;
   const parts:string[]=[];
   for(let i=0;i<tokens.length;i+=2){
    const key=tokens[i].value.toLowerCase(),val=tokens[i+1];
    if(!val)throw new Error(t('Usage: clash [clearance <mm>] [min-volume <mm3>].'));
    const num=commandNumber(val.value);
    if(key==='clearance'||key==='--clearance'){
     if(!(num>=0&&num<=1000))throw new Error(t('Clearance must be between 0 and 1000 mm.'));
     clearanceMm=num;parts.push('clearance',String(+num.toFixed(6)));
    }else if(key==='min-volume'||key==='--min-volume'){
     if(!(num>=0&&num<=1e9))throw new Error(t('Minimum overlap volume must be non-negative.'));
     minVolumeMm3=num;parts.push('min-volume',String(+num.toFixed(6)));
    }else throw new Error(t('Usage: clash [clearance <mm>] [min-volume <mm3>].'));
   }
   if(!options.measure)throw new Error(t('The interference check is not available in this host.'));
   const doc=session.state.document;
   const measured=await options.measure.measure(doc,{interference:{...(clearanceMm!==undefined?{clearanceMm}:{}),...(minVolumeMm3!==undefined?{minVolumeMm3}:{})}},options.signal);
   const report=measured.interference??{interfering:[],closerThanClearance:[]};
   const nameOf=(id:string)=>doc.nodes[id]?.name??id;
   const fmt=(v:number)=>String(Number(v.toFixed(3))+0);
   const lines:string[]=[];
   if(!report.interfering.length&&!report.closerThanClearance.length){
    lines.push(clearanceMm!==undefined
     ?t`No interference or clearance violations (< ${fmt(clearanceMm)} mm) across ${measured.bodies.length} solid bodies.`
     :t`No interference found across ${measured.bodies.length} solid bodies.`);
   }else{
    if(report.interfering.length){
     lines.push(t`Interfering pairs (${report.interfering.length}):`);
     for(const pair of report.interfering)lines.push(t`  ${nameOf(pair.a)} ↔ ${nameOf(pair.b)}: ${fmt(pair.volumeMm3)} mm³ overlap`);
    }
    if(report.closerThanClearance.length){
     lines.push(t`Clearance violations (${report.closerThanClearance.length}):`);
     for(const pair of report.closerThanClearance)lines.push(t`  ${nameOf(pair.a)} ↔ ${nameOf(pair.b)}: ${fmt(pair.gapMm)} mm gap`);
    }
   }
   return {command:spec.name,invocation:['clash',...parts].join(' '),output:lines.join('\n'),edited:false};
  }
  if(spec.name==='require'){
   const command=parseRequireCommand(session,tail),before=session.state.revision;
   const hosts={...(options.measure?{measure:options.measure}:{}),...(options.exact?{exact:options.exact}:{})};
   const output=command.edits&&options.journal?options.journal.withInvocation(command.invocation,()=>command.runNow(session)):await command.run(session,hosts,options.signal);
   return {command:spec.name,invocation:command.invocation,output,edited:session.state.revision!==before};
  }
  if(spec.name==='sweep'){
   const before=session.state.revision;
   const done=await runParameterSweepCommand(session,tail,options.measure,{signal:options.signal,exact:options.exact,generated:options.generated,solveOutline:options.solveOutline,...(options.journal?{record:<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit)}:{})});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:session.state.revision!==before};
  }
  if(spec.name==='diff'){
   const done=await runRevisionDiffCommand(session,tail,{...(options.measure?{measure:options.measure}:{}),...(options.revisions?{revisions:options.revisions}:{}),signal:options.signal});
   return {command:spec.name,invocation:done.invocation,output:done.output,edited:false};
  }
  if(spec.name==='blends'){
   const parsed=parseSurfaceBlendCommand(session,tail);
   if(!options.blends)throw new Error(t('The surface-blend inspection is not available in this host.'));
   const report=await options.blends.inspect(session.state.document,{bodies:parsed.bodies},options.signal);
   return {command:spec.name,invocation:parsed.invocation,output:formatSurfaceBlendReport(report),edited:false};
  }
  if(spec.name==='evidence'){
   const parsed=parseStepEvidenceCommand(session,tail);
   if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
   let step:{name:string;bytes:Uint8Array}|undefined;
   if(parsed.file){
    if(!options.readFile)throw new Error(t('evidence step --file needs a host that can read files: use the STEP evidence dialog in the editor, cad_step_evidence over MCP, or the CLI.'));
    step=await options.readFile(parsed.file);
   }
   const document=session.state.document;
   const result=await options.exact.run({operation:'step-evidence',document,bodies:parsed.bodies,...(step?{step}:{})},options.signal);
   const formatted=formatExactResult(result,document);
   return {command:spec.name,invocation:parsed.invocation,output:formatted.output,edited:false,kernel:formatted.kernel};
  }
  const request=exactRequest(spec,tail);
  if(!request)return run(raw);
  if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
  const document=session.state.document;
  const result=await options.exact.run({operation:request.operation,document,bodies:request.bodies},options.signal);
  const formatted=formatExactResult(result,document);
  return {command:spec.name,invocation:request.invocation,output:formatted.output,edited:false,kernel:formatted.kernel,...(formatted.file?{file:formatted.file}:{})};
 }
 function run(raw:string):CommandRunResult{
  const {text,spec,tail}=parse(raw);
  if(spec.name==='ldraw'||spec.name==='export'&&/^\s*ldraw\b/i.test(tail))throw new Error(t`${spec.name} reads the model asynchronously; run it with runAsync.`);
  if(spec.name==='check')throw new Error(t('check runs the manufacturing check; run it in a host that provides it.'));
  if(spec.name==='materials')throw new Error(t('materials measures the evaluated bodies; run it in a host that provides it.'));
  if(spec.name==='repair')throw new Error(t('repair works beside the mesh kernel; run it with runAsync.'));
  if(spec.name==='lay-flat'||spec.name==='fit-bed'||spec.name==='arrange'||spec.name==='estimate'||spec.name==='joint')throw new Error(t`${spec.name} needs evaluated geometry; run it with runAsync.`);
  if(spec.name==='section')throw new Error(t('section cuts the evaluated bodies; run it in a host that provides it.'));
  if(spec.name==='clash'||spec.name==='sweep'||spec.name==='diff')throw new Error(t`${spec.name} reads the model asynchronously; run it with runAsync.`);
  if(spec.name==='printer'){const command=parsePrinterCommand(session,tail);return {command:spec.name,invocation:command.invocation,output:command.edits&&options.journal?options.journal.withInvocation(command.invocation,()=>command.run(session)):command.run(session),edited:command.edits};}
  if(spec.name==='require'){const command=parseRequireCommand(session,tail);return {command:spec.name,invocation:command.invocation,output:command.edits&&options.journal?options.journal.withInvocation(command.invocation,()=>command.runNow(session)):command.runNow(session),edited:command.edits};}
  if(spec.name==='blends'||spec.name==='evidence'||spec.name==='faces')throw new Error(t`${spec.name} uses the exact kernel; run it in a host that loads it.`);
  if(EXACT_FEATURE_COMMANDS.includes(spec.name)||spec.name==='recompute'||spec.name==='remove-feature'||spec.name==='edge-group'||spec.name==='sheetmetal'||spec.name==='face-sketch'||spec.name==='surface'||spec.name==='loft-through'||spec.name==='paint'||spec.name==='import'||exactRequest(spec,tail))throw new Error(t`${spec.name} uses the exact kernel; run it in a host that loads it.`);
  const name=spec.name,before=session.state.revision;
  const done=(invocation:string,output?:string):CommandRunResult=>({command:name,invocation,...(output!==undefined?{output}:{}),edited:session.state.revision!==before});
  if(name==='apply'||name==='select'&&tail.trim().startsWith('[')){session.executeCommand(name+' '+tail);return done(text.length>240?name:text);}
  const args=name==='select'?(tail.trim()?[tail]:[]):commandArguments(tail);
  if(name==='extrude'&&args.length){const first=commandTokens(tail)[0];args[0]=tail.slice(first.start,first.end);}
  if(name==='help'){
   if(args.length>1)throw new Error(t('Too many arguments. Use help for command syntax.'));
   const entry=args.length?findCommandSpec(args[0]):undefined;
   if(args.length&&!entry)throw new Error(t('Unknown editor command'));
   return done(text,commandHelp(entry));
  }
  if(name==='list'){if(args.length)throw new Error(t('Too many arguments. Use help for command syntax.'));return done(text,listModel(session));}
  if(name==='hole'||name==='fasten'||name==='part'){const command=name==='hole'?parseHoleCommand(session,tail):name==='fasten'?parseFastenCommand(session,tail,{generated:options.generated}):parsePartCommand(session,tail,{generated:options.generated}),output=options.journal?options.journal.withInvocation(command.invocation,()=>command.run()):command.run();return done(command.invocation,output);}
  if(name==='fasteners')return done(text,fastenerTable(tail));
  if(name==='steps'){const command=parseStepsCommand(session,tail,newId),output=options.journal&&command.edits?options.journal.withInvocation(command.invocation,()=>command.run(session)):command.run(session);return done(command.invocation,output);}
  if(name==='split'){const command=parseSplitCommand(session,tail),output=options.journal?options.journal.withInvocation(command.invocation,()=>command.run()):command.run();return done(command.invocation,output);}
  if((ASSEMBLY_COMMANDS as readonly string[]).includes(name)){
   const command=parseAssemblyCommand(session,name,tail);
   if(command.async)throw new Error(t`${name} needs evaluated geometry; run it in a host that provides it.`);
   const output=options.journal&&command.edits?options.journal.withInvocation(command.invocation,()=>command.run(session) as string):command.run(session) as string;
   return done(command.invocation,output);
  }
  if((DRAWING_GDT_COMMANDS as readonly string[]).includes(name)){
   const command=parseDrawingGdtCommand(session,name,tail);
   if(command.async)throw new Error(name==='drawing'?t('Saving a drawing sheet lays it out first, as the drawing dialog does; run it in the editor, over MCP or in the CLI.'):t('Placing datums and tolerances lays out the sheet on the exact kernel; run it in the editor, over MCP or in the CLI.'));
   const output=options.journal&&command.edits?options.journal.withInvocation(command.invocation,()=>command.run(session) as string):command.run(session) as string;
   return done(command.invocation,output);
  }
  if(isEditCommand(name)){
   const command=parseEditCommand(session,name,tail);
   if(command.async)throw new Error(t`${name} needs evaluated geometry; run it in a host that provides it.`);
   const output=options.journal&&command.edits?options.journal.withInvocation(command.invocation,()=>command.run(session) as string):command.run(session) as string;
   return done(command.invocation,output);
  }
  if(name==='script-number'){const command=parseScriptNumberCommand(session,tail),result=runScriptNumberCommandSync(session,command,options.journal?{record:<T,>(line:string,commit:()=>T)=>options.journal!.withInvocation(line,commit)}:{});return done(command.invocation,result.output);}
  if(name==='upgrade-lofts'){const command=parseUpgradeLofts(session,tail),output=options.journal?options.journal.withInvocation(command.invocation,()=>command.run()):command.run();return done(command.invocation,output);}
  if(name==='journal'){
   if(!options.journal)throw new Error(t('No command journal is attached.'));
   if(!args.length)return done(text,options.journal.summary());
   if(args[0]!=='export'||args.length>2||args[1]!==undefined&&!['cadscript','replay'].includes(args[1]))throw new Error(t('Usage: journal [export [cadscript|replay]].'));
   return done(text,options.journal.export((args[1]??'cadscript') as 'cadscript'|'replay'));
  }
  const bridge=bridgeExecutors[name];
  if(bridge){if(args.length)throw new Error(t('Too many arguments. Use help for command syntax.'));bridge(session);return done(name);}
  const command=prepareCommand(session,name,{lastPoint:()=>lastPoint});
  if(name==='move'&&args.length===1)args.unshift('');
  if(args.length>command.steps.length)throw new Error(t('Too many arguments. Use help for command syntax.'));
  const values:CommandValue[]=[];
  for(let i=0;i<command.steps.length;i++){
   const step=command.steps[i];let value:CommandValue;
   if(i<args.length)value=step.parse(args[i],values);
   else{try{value=step.parse('',values);}catch{throw new Error(t`Missing arguments. Usage: ${spec.usage}`);}}
   values.push(value);if(step.point)lastPoint=[...value as Vec3];
  }
  const invocation=command.invocation(values);
  if(options.journal)options.journal.withInvocation(invocation,()=>command.finish(values));else command.finish(values);
  return done(invocation);
 }
 function scriptLines(script:string,limits:{maxLines?:number}){
  const commands=script.split(/\r?\n/).map((line,index)=>({line:line.trim(),number:index+1})).filter(entry=>entry.line&&!entry.line.startsWith('//'));
  if(commands.length>(limits.maxLines??256))throw new Error(t`A command script accepts at most ${limits.maxLines??256} commands.`);
  return commands;
 }
 const lineError=(error:unknown,number:number,results:CommandRunResult[])=>Object.assign(new Error(t`Line ${number}: ${error instanceof Error?error.message:String(error)}`),{line:number,results});
 return {
  run,
  /** Like `run`, and also serves exact-kernel commands through `options.exact`. */
  runAsync,
  /** Runs a script: one command per line; blank lines and `//` comments are skipped. Stops at the first error, reporting its line. */
  runScript(script:string,limits:{maxLines?:number}={}):CommandRunResult[]{
   const results:CommandRunResult[]=[];
   for(const entry of scriptLines(script,limits)){
    try{results.push(run(entry.line));}
    catch(error){throw lineError(error,entry.number,results);}
   }
   return results;
  },
  /** `runScript` with exact-kernel commands; each reads the model as of its own line. */
  async runScriptAsync(script:string,limits:{maxLines?:number}={}):Promise<CommandRunResult[]>{
   const results:CommandRunResult[]=[];
   for(const entry of scriptLines(script,limits)){
    try{results.push(await runAsync(entry.line));}
    catch(error){throw lineError(error,entry.number,results);}
   }
   return results;
  },
 };
}
export type CommandRunner=ReturnType<typeof createCommandRunner>;
