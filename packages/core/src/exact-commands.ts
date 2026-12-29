// SPDX-License-Identifier: BSD-3-Clause
/**
 * Commands served by the optional exact B-rep kernel: `export step`,
 * `measure exact`, the exact features `fillet`, `chamfer`, `shell` and `draft`, and
 * `recompute exact`. Core only parses, resolves targets and formats results;
 * the host owns the kernel (loaded lazily in a worker, or in Node) and runs
 * the request. There is no fallback: without an exact host the commands fail,
 * and a body without an exact construction is an error naming the feature.
 */
import {wholeFeatureFaces} from './feature-faces.js';
import type {CadDocument,SolidNode,Transform,Vec3} from './document.js';
import type {FreeformCage} from './freeform-cage.js';
import {stepImportGroups} from './assembly.js';
import type {StepImportOccurrence} from './assembly.js';
import {modelInputs,newId} from './document.js';
import {createCadSession} from './session.js';
import type {CadSession} from './session.js';
import {behindPlaneSketches,exactFeatureKey,staleExactFeatures} from './exact-feature.js';
import {chooseFace} from './face-sketch-commands.js';
import {computedAlong,followFaceEdges} from './face-edges.js';
import type {SketchSolver} from './sketch-rules.js';
import type {ExactFaceChoice,ExactFaceSelector,ExactFeatureDisplay,ExactFeatureOperation,ExactFeatureSettings} from './exact-feature.js';
import {checkEdgeReferences,formatEdgeReference,parseEdgeReference,isEdgeReferences,isExactFaceName,isOldEdgeReference,FACE_PROVENANCE_DOCUMENT_VERSION} from './exact-edge-references.js';
import type {ExactEdgeReference,ExactEdgeReferences} from './exact-edge-references.js';
import {chooseEdgeGroup,edgeGroupChangedOn} from './edge-group-rule.js';
import type {GroupChoice} from './edge-group-rule.js';
import {featureValue} from './features.js';
import type {FeatureScalar,PlanarSketch} from './features.js';
import type {PartPhysics} from './physics.js';
import type {KernelIdentity} from './session-commands.js';
import type {ExactBodyData,ExactBodyEntry} from './exact-body.js';
import {formatBendReport,formatFlatPattern} from './sheet-metal-commands.js';
import type {BendReport,SheetMetalOperation,FlatPatternReport,FlatPatternRequest} from './sheet-metal.js';
import type {SurfaceOperation} from './surfaces.js';
import type {ExactDrawingBody,ExactDrawingFailure,ExactSectionBody} from './exact-drawing.js';
import type {StepEvidence} from './step-evidence.js';
import {formatStepEvidence} from './step-evidence.js';
import {MAX_STEP_IMPORT_BYTES} from './exact-body.js';
/** The largest FreeCAD file `import freecad` takes (a .FCStd keeps every feature's shape). */
export const MAX_FREECAD_IMPORT_BYTES=64*1048576;
import {sha256Hex} from './hash.js';
import {attributedExport,creditStep,exportPolicy} from './attributed-export.js';
import {commandNumber,commandTokens} from './command-arguments.js';
import {t} from './i18n.js';
import type {MateBodyFaces} from './mates.js';
import type {SpacePoint} from './space-curve.js';
import type {SweepPath} from './code-sweep.js';
import {formatMateFaces} from './mates.js';

export type ExactOperation='export-step'|'measure'|'feature-display'|'edges'|'edge-names'|'import-step'|'import-iges'|'import-step-features'|'import-freecad'|'drawing'|'section'|'step-evidence'|'faces'|'flat-pattern'|'freeform'|'lay-curve'|'meet-curves'|'edge-curves';
export interface ExactCommandRequest {
 readonly operation:ExactOperation;
 /** Snapshot taken when the command ran. */
 readonly document:CadDocument;
 /** Top-level bodies; empty means every printable body. For `feature-display`, the
  * exact-feature nodes whose display mesh to compute (empty: every stale one). For `edges`, the
  * bodies whose B-rep edges to list. For `drawing`, the bodies to draw (empty: every printable one). */
 readonly bodies:readonly string[];
 /** `import-step` and `step-evidence` of a file: the file (its name without a path, and its bytes).
  * `step-evidence` without it is a round trip of `bodies` (empty: every printable body). */
 readonly step?:{readonly name:string;readonly bytes:Uint8Array};
 /** `section` only: the world axis the cutting planes are normal to (0: X, 1: Y) and their positions. */
 readonly section?:{readonly axis:0|1;readonly positions:readonly number[]}; /** `faces` only: also each body's face-wise mesh, for picking faces by tapping them in the 3D view. */
 readonly faceMesh?:boolean;
 /** `flat-pattern` only: the drawing for cutting, and the K-factor of bends that have none. */
 readonly flat?:FlatPatternRequest;
 /** `lay-curve` only: a line and the way it goes to the body named in `bodies`, both where the kernel lists the body. */
 readonly curve?:{readonly path:SweepPath;readonly down:Vec3};
 /** `edge-curves` only: the edges of the body named in `bodies` to run along. */
 readonly along?:readonly ExactEdgeReference[];
 /** `freeform` only (prototype, P12d): the cage to build as an exact solid, a sheet's thickness. Reads no document. */
 readonly freeform?:{readonly cage:FreeformCage;readonly thickness?:number;readonly name?:string};
}
/** A request as it goes to a worker: every field that is set, whatever operation it belongs to. */
export const exactRequestMessage=(request:ExactCommandRequest):ExactCommandRequest&{bodies:string[]}=>({...Object.fromEntries(Object.entries(request).filter(([,value])=>value!==undefined)),bodies:[...request.bodies]} as unknown as ExactCommandRequest&{bodies:string[]});
/** One PartDesign step of an imported FreeCAD body: replayed as a CrispCAD feature that matches the
 * shape FreeCAD stored, or that stored shape used instead (with the reason). */
export interface FreecadStepOutcome {
 readonly body:string;readonly feature:string;readonly type:string;
 /** replayed: a CrispCAD feature; tool: FreeCAD's tool shape for the step (AddSubShape) joined or cut by a
  * CrispCAD Boolean; change: what the step added and removed, as FreeCAD computed it, joined and cut by CrispCAD
  * Booleans; stored: FreeCAD's whole shape after the step; superseded: replayed, then dropped because a
  * later step took FreeCAD's whole shape. */
 readonly outcome:'replayed'|'tool'|'change'|'stored'|'superseded';readonly reason?:string;
 /** Relative volume, largest box difference (mm) and volume of the difference both ways (mm³). */
 readonly difference?:{readonly volume:number;readonly box:number;readonly mismatch:number};
}
/** One feature recognised in a body of an imported STEP part (P36). */
export interface StepFeatureOutcome {
 readonly body:string;
 /** The base outline, a hole (or a group of equal holes), a pocket, a cut-out through the part, a boss, a fillet or
  * chamfer (one size), or a part kept as the imported shape. */
 readonly kind:'base'|'hole'|'pocket'|'cut-out'|'boss'|'fillet'|'chamfer'|'imported';
 /** Translated, with its sizes: "4 × Ø6.6 mm, through". */
 readonly label:string;
 /** The parameters that drive it, by name. */
 readonly parameters:readonly string[];
 /** rebuilt: an editable CrispCAD feature; imported: kept as the imported shape (with the reason). */
 readonly outcome:'rebuilt'|'imported';
 readonly reason?:string;
}
/** One body of a STEP part read into features: rebuilt from features as a whole, in part (the rest kept as the
 * imported shape), or imported as it was; with the faces it has and the faces no feature explains. */
export interface StepFeatureBody {
 readonly name:string;readonly outcome:'rebuilt'|'partial'|'imported';readonly faces:number;readonly leftover:number;
 readonly reason?:string;
 /** Relative volume, largest box difference (mm) and volume of the difference both ways (mm³) of the result against the imported solid. */
 readonly difference?:{readonly volume:number;readonly box:number;readonly mismatch:number};
}
/** One body of an imported STEP file, as the exact kernel read and stored it. */
export type ImportedExactBodyReport={readonly name:string;readonly color:string|null;
 /** Where the body sits in the file's product structure (top product first), or null when the
  * kernel could not match it (exact kernel 0.1.11 and later; absent from older kernels). */
 readonly occurrence?:readonly StepImportOccurrence[]|null}&(
 /** `looks`: faces with a colour other than the body's, by their index in the exact body. */
 |{readonly body:Omit<ExactBodyData,'origin'>;readonly looks?:readonly (readonly [number,string])[];readonly copyOf?:undefined}
 /** A placed copy of the earlier body `source` (exact kernel 0.1.12): no B-rep of its own; it is
  * imported as a linked instance of that body at `transform`. */
 |{readonly body?:undefined;readonly copyOf:{readonly source:number;readonly transform:Transform}})
export interface ExactKernelReport extends KernelIdentity {readonly smlib?:string;readonly licence?:string}
export interface ExactBodyMeasureReport {
 readonly id:string;readonly name:string;
 readonly volume:number;readonly area:number;
 readonly bounds:{readonly min:readonly number[];readonly max:readonly number[]};
 readonly centroid:readonly number[];
 readonly solids:number;
}
/** Measured where the kernel runs: loading (0 once loaded), the request, and WASM memory. */
export interface ExactTiming {readonly loadMs:number;readonly runMs:number;readonly memoryBytes:number}
/**
 * How far a long exact job has got, reported while it runs (STEP import: reading the file, then
 * storing and meshing each body). `done` of `total` steps of the phase.
 */
export interface ExactProgress {readonly phase:'read'|'body';readonly done:number;readonly total:number}
export type ExactCommandResult=
 |{readonly operation:'measure';readonly kernel:ExactKernelReport;readonly bodies:readonly ExactBodyMeasureReport[];readonly timing?:ExactTiming}
 |{readonly operation:'export-step';readonly kernel:ExactKernelReport;readonly bodies:readonly {id:string;name:string}[];readonly step:string;readonly bytes:number;
  /** Names of bodies whose face colours the file does not hold. */
  readonly plain?:readonly string[];readonly timing?:ExactTiming}
 /** Sheet-metal bodies laid flat. */
 |{readonly operation:'flat-pattern';readonly kernel:ExactKernelReport;readonly bodies:readonly FlatPatternReport[];readonly timing?:ExactTiming}
 |{readonly operation:'feature-display';readonly kernel:ExactKernelReport;readonly features:readonly ExactFeatureDisplayReport[];readonly timing?:ExactTiming}
 /** The edges of features chosen before version 59, as they are named now, or why that is not known. */
 |{readonly operation:'edge-names';readonly kernel:ExactKernelReport;readonly features:readonly {readonly id:string;readonly references?:readonly ExactEdgeReference[];readonly problem?:string}[];readonly timing?:ExactTiming}
 |{readonly operation:'edges';readonly kernel:ExactKernelReport;readonly bodies:readonly ExactBodyEdgesReport[];readonly timing?:ExactTiming}
 |{readonly operation:'drawing';readonly kernel:ExactKernelReport;readonly bodies:readonly ExactDrawingBody[];readonly failures:readonly ExactDrawingFailure[];readonly timing?:ExactTiming}
 |{readonly operation:'section';readonly kernel:ExactKernelReport;readonly axis:0|1;readonly positions:readonly number[];readonly bodies:readonly ExactSectionBody[];readonly failures:readonly ExactDrawingFailure[];readonly timing?:ExactTiming}
 |{readonly operation:'import-step';readonly kernel:ExactKernelReport;readonly bodies:readonly ImportedExactBodyReport[];readonly notes:readonly string[];
  /** IGES files: the IGES reader's report (translated lines: what it read, built and left out). */
  readonly report?:readonly string[];readonly timing?:ExactTiming}
 |{readonly operation:'import-iges';readonly kernel:ExactKernelReport;readonly bodies:readonly ImportedExactBodyReport[];readonly notes:readonly string[];
  readonly report?:readonly string[];readonly timing?:ExactTiming}
 /** A FreeCAD file: its bodies, sketches, parameters and groups as a fragment to insert, and the report. */
 /** A STEP part read into features (P36): bodies, sketches and parameters as a fragment to insert, the report. */
 |{readonly operation:'import-step-features';readonly kernel:ExactKernelReport;readonly fragment:CadDocument;readonly report:readonly string[];readonly features:readonly StepFeatureOutcome[];readonly bodies:readonly StepFeatureBody[];readonly timing?:ExactTiming}
 |{readonly operation:'import-freecad';readonly kernel:ExactKernelReport;readonly fragment:CadDocument;readonly report:readonly string[];readonly steps:readonly FreecadStepOutcome[];readonly timing?:ExactTiming}
 |{readonly operation:'step-evidence';readonly kernel:ExactKernelReport;readonly evidence:StepEvidence;readonly timing?:ExactTiming}
 /** The named faces of top-level bodies in world space, for mates (document version 51). */
 |{readonly operation:'faces';readonly kernel:ExactKernelReport;readonly bodies:readonly MateBodyFaces[];readonly timing?:ExactTiming}
 /** The freeform prototype's exact solid (P12d): stored as an exact body would be, with what was checked. */
 /** `edges`: which of the edges asked for each piece runs along, in its order. */
 |{readonly operation:'edge-curves';readonly kernel:ExactKernelReport;readonly pieces:readonly {readonly points:readonly SpacePoint[];readonly closed:boolean;readonly edges:readonly number[]}[];readonly timing?:ExactTiming}
 |{readonly operation:'meet-curves';readonly kernel:ExactKernelReport;readonly pieces:readonly {readonly points:readonly SpacePoint[];readonly closed:boolean}[];readonly timing?:ExactTiming}
 |{readonly operation:'lay-curve';readonly kernel:ExactKernelReport;readonly pieces:readonly {readonly points:readonly SpacePoint[];readonly closed:boolean}[];readonly cut:boolean;readonly timing?:ExactTiming}
 |{readonly operation:'freeform';readonly kernel:ExactKernelReport;readonly body:Omit<ExactBodyData,'origin'>;readonly kind:'tube'|'sheet';readonly pieces:number;readonly checks:readonly string[];readonly buildMs:number;readonly checkMs:number;readonly timing?:ExactTiming};
/**
 * One B-rep edge of a body, for picking: its number in `edges` listings (1-based, in kernel
 * order), curve kind, length, points from start to end in the body's parent frame (world for a
 * top-level body), and its stable reference, or why it has none (`unnamed`: a face without a
 * name, such as a fillet's round; `seam`: the seam of a closed surface).
 */
export interface ExactBodyEdge {
 readonly number:number;readonly curve:string;readonly length:number;
 readonly points:readonly (readonly number[])[];
 readonly reference?:ExactEdgeReference;readonly unreferable?:'unnamed'|'seam';
}
export interface ExactBodyEdgesReport {readonly id:string;readonly name:string;readonly edges:readonly ExactBodyEdge[]}
/** One exact feature's display mesh (tessellated at EXACT_DISPLAY_TOLERANCE) and exact volume. */
export interface ExactFeatureDisplayReport {readonly id:string;readonly name:string;readonly display:ExactFeatureDisplay;readonly volume:number;/** Sheets (version 62): their area; their display says `sheet`. */readonly area?:number;/** Sheet-metal flanges and bends. */readonly bend?:BendReport;/** An extrusion or cut on a face whose result is more than one solid. */readonly pieces?:number}
/** Runs exact requests. Implemented by the editor's geometry client and the MCP host. */
export interface ExactCommandHost {run(request:ExactCommandRequest,signal?:AbortSignal):Promise<ExactCommandResult>}
export interface ExactCommandFile {readonly name:string;readonly mime:string;readonly text:string}
export interface ExactCommandOutput {readonly output:string;readonly file?:ExactCommandFile;readonly kernel:ExactKernelReport}

export const STEP_MIME='model/step';
const formatNumber=(value:number)=>String(Number(value.toPrecision(12))+0);
const formatPoint=(value:readonly number[])=>`[${value.map(formatNumber).join(', ')}]`;
const quote=(value:string)=>/^[A-Za-z0-9_-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';

/** Top-level bodies named by ID or exact name; `all`; or, when empty, the selection. */
export function resolveExactTargets(session:CadSession,text:string):string[]{
 const doc=session.state.document,tokens=commandTokens(text);
 if(!tokens.length)return session.state.selection.filter(id=>doc.roots.includes(id));
 if(tokens.length===1&&!tokens[0].quoted&&tokens[0].value.toLowerCase()==='all')return [];
 return [...new Set(tokens.map(({value})=>{
  if(doc.roots.includes(value))return value;
  const matches=doc.roots.filter(id=>doc.nodes[id].name===value);
  if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${value}`);
  return matches[0];
 }))];
}

/** Parse the arguments after `export`, `measure` or `edges`; undefined when `export` opens the dialog. */
export function parseExactCommand(session:CadSession,name:string,tail:string):{operation:ExactOperation;bodies:string[];invocation:string}|undefined{
 const tokens=commandTokens(tail);
 if(name==='edges'){
  const bodies=resolveExactTargets(session,tail);
  if(!bodies.length)throw new Error(t('Usage: edges ["name"|id ...]. Name or select the bodies whose edges to list.'));
  return {operation:'edges',bodies,invocation:`edges ${bodies.map(quote).join(' ')}`};
 }
 if(name==='export'){
  if(!tokens.length)return undefined;
  if(tokens[0].quoted||tokens[0].value.toLowerCase()!=='step')throw new Error(t('Usage: export step [all|"name"|id ...].'));
 }else if(name==='measure'){
  if(!tokens.length||tokens[0].quoted||tokens[0].value.toLowerCase()!=='exact')throw new Error(t('Usage: measure exact [all|"name"|id ...].'));
 }else return undefined;
 // `--non-commercial`: the user's word, needed when a body carries a non-commercial licence.
 const flag=name==='export'?tokens.find(token=>!token.quoted&&token.value.toLowerCase()==='--non-commercial'):undefined;
 const rest=flag?tail.slice(tokens[0].end,flag.start)+tail.slice(flag.end):tail.slice(tokens[0].end),bodies=resolveExactTargets(session,rest);
 // The same gate as every other export: recorded library sources never leave without attribution.
 if(name==='export')attributedExport(session.state.document,'step',{rootIds:bodies,nonCommercial:!!flag});
 const operation:ExactOperation=name==='export'?'export-step':'measure';
 return {operation,bodies,invocation:`${name} ${name==='export'?'step':'exact'}${bodies.length?' '+bodies.map(quote).join(' '):' all'}${flag?' --non-commercial':''}`};
}

export const kernelLabel=(kernel:ExactKernelReport)=>`${kernel.id} · ${kernel.package} ${kernel.version}`;
export const timingLine=(timing?:ExactTiming)=>timing?['\n'+t`Exact kernel: load ${Math.round(timing.loadMs)} ms · run ${Math.round(timing.runMs)} ms · WASM memory ${Math.round(timing.memoryBytes/1048576)} MiB`]:[];
/** Terminal/CLI text for a result, and the STEP file for an export. */
export function formatExactResult(result:ExactCommandResult,document:CadDocument):ExactCommandOutput{
 if(result.operation==='import-step'||result.operation==='import-iges')throw new Error(t('Import STEP files with import step.'));
 if(result.operation==='import-freecad')throw new Error(t('Import FreeCAD files with import freecad.'));
 if(result.operation==='import-step-features')throw new Error(t('Import STEP files with import step.'));
 if(result.operation==='drawing'||result.operation==='section')throw new Error(t('Exact drawings are made in the drawing workspace.'));
 if(result.operation==='measure'){
  const lines=result.bodies.map(body=>t`${body.name} (${body.id}): volume ${formatNumber(body.volume)} mm³ · area ${formatNumber(body.area)} mm² · bounds ${formatPoint(body.bounds.min)} – ${formatPoint(body.bounds.max)} · centroid ${formatPoint(body.centroid)}`);
  return {output:[t`Exact measures (${kernelLabel(result.kernel)}):`,...lines].join('\n')+timingLine(result.timing).join(''),kernel:result.kernel};
 }
 if(result.operation==='edges'){
  const lines=result.bodies.flatMap(body=>[t`${body.name} (${body.id}): ${body.edges.length} edges`,...body.edges.map(edge=>{
   const ends=`${formatPoint(edge.points[0])} – ${formatPoint(edge.points[edge.points.length-1])}`;
   const note=edge.reference?'':edge.unreferable==='seam'?' · '+t('seam, cannot be selected'):' · '+t('on a face without a stable name, cannot be selected');
   return `  ${edge.number}: ${edge.curve} · ${formatNumber(edge.length)} mm · ${ends}${note}`;
  })]);
  return {output:[t`Exact edges (${kernelLabel(result.kernel)}):`,...lines,t('Fillet or chamfer chosen edges with: fillet <radius> "name" edges <number> ...')].join('\n')+timingLine(result.timing).join(''),kernel:result.kernel};
 }
 if(result.operation==='faces')return {output:[t`Faces for mates (${kernelLabel(result.kernel)}):`,...result.bodies.map(body=>formatMateFaces(body))].join('\n')+timingLine(result.timing).join(''),kernel:result.kernel};
 if(result.operation==='step-evidence')return {output:formatStepEvidence(result.evidence)+'\n'+t`Exact kernel: ${kernelLabel(result.kernel)}`+timingLine(result.timing).join(''),kernel:result.kernel};
 if(result.operation==='flat-pattern')return {output:result.bodies.map(body=>formatFlatPattern(body)).join('\n'),kernel:result.kernel};
 if(result.operation==='lay-curve'||result.operation==='meet-curves'||result.operation==='edge-curves')return {output:t`${result.pieces.reduce((n,p)=>n+p.points.length,0)} points`,kernel:result.kernel};
 if(result.operation==='edge-names')return {output:result.features.map(feature=>feature.problem??(feature.references??[]).map(formatEdgeReference).join(' ')).join('\n'),kernel:result.kernel};
 if(result.operation==='freeform')return {output:[t`Freeform (prototype): ${result.kind==='tube'?t('closed solid'):t('thickened sheet')} of ${result.body.measures.volume.toFixed(1)} mm³ from ${result.pieces} exact faces (${kernelLabel(result.kernel)}).`,...result.checks].join('\n')+timingLine(result.timing).join(''),kernel:result.kernel};
 if(result.operation==='feature-display')return {output:[t`Exact display meshes (${kernelLabel(result.kernel)}):`,...featureLines(result)].join('\n')+timingLine(result.timing).join(''),kernel:result.kernel};
 const title=document.title.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g,'-').trim().slice(0,230)||'design';
 const file={name:`${title}.step`,mime:STEP_MIME,text:creditStep(result.step,exportPolicy(document,'step',result.bodies.map(body=>body.id)))};
 return {output:t`STEP export: ${result.bodies.length} bodies, ${Math.ceil(result.bytes/1024)} KiB, exact B-rep (${kernelLabel(result.kernel)}).`+(result.plain?.length?' '+t`The file holds one colour per body; the colours of single faces are missing on ${result.plain.join(', ')}.`:'')+timingLine(result.timing).join(''),file,kernel:result.kernel};
}

/** Outward normals by name; `+z`/`top` etc. or an explicit X,Y,Z vector. */
const namedNormals:Record<string,Vec3>={'+x':[1,0,0],'-x':[-1,0,0],'+y':[0,1,0],'-y':[0,-1,0],'+z':[0,0,1],'-z':[0,0,-1],
 x:[1,0,0],y:[0,1,0],z:[0,0,1],right:[1,0,0],left:[-1,0,0],back:[0,1,0],front:[0,-1,0],top:[0,0,1],bottom:[0,0,-1]};
export function parseFaceNormal(text:string):Vec3{
 const value=text.trim().toLowerCase();
 if(Object.hasOwn(namedNormals,value))return [...namedNormals[value]] as Vec3;
 const parts=value.split(',');
 if(parts.length!==3)throw new Error(t('Give a face normal as +x, -x, +y, -y, +z, -z, top, bottom, front, back, left, right or X,Y,Z.'));
 const normal=parts.map(commandNumber) as Vec3;
 if(Math.hypot(...normal)<1e-9)throw new Error(t('Choose a face by a non-zero outward normal X,Y,Z.'));
 return normal;
}
const formatNormal=(normal:readonly number[])=>{
 const named=Object.entries(namedNormals).find(([name,value])=>name.length===2&&value.every((v,i)=>v===normal[i]));
 return named?named[0]:normal.map(formatNumber).join(',');
};
const faceSelector=(normal:Vec3):ExactFaceSelector=>({faceNormal:normal,outermost:true});
/** A face given in a command: an outward normal (the outermost face facing that way) or a stable name. */
const faceChoice=(text:string):ExactFaceChoice=>isExactFaceName(text)?{face:text}:faceSelector(parseFaceNormal(text));
const formatFace=(face:ExactFaceChoice)=>'face' in face?face.face:formatNormal(face.faceNormal);
interface ExactOptions {faces:ExactFaceChoice[];opens:ExactFaceChoice[];on:ExactFaceChoice[];keep?:ExactFaceChoice;closed?:boolean;outward?:boolean;fillets?:boolean;endSize?:number;distance2?:number;angle?:number;by?:Vec3;turn?:number;about?:Vec3;through?:Vec3;whole?:boolean;to?:ExactFaceChoice;beyond?:number;before?:string;anyway?:boolean}
type ExactOption=((options:ExactOptions,value:string)=>void)|((options:ExactOptions)=>void);
const faceOption:ExactOption=(options,value)=>{options.faces.push(faceChoice(value));};
const pointOption=(value:string):Vec3=>{const parts=value.split(',');if(parts.length!==3)throw new Error(t`Give three numbers as X,Y,Z: ${value}`);return parts.map(commandNumber) as Vec3;};
const beforeOptions:Readonly<Record<string,ExactOption>>={'--before':(options,value)=>{options.before=value;},'--anyway':(options:ExactOptions)=>{options.anyway=true;}};
/** The options each exact feature takes; those with a value declare it as a second parameter. */
const EXACT_OPTIONS:Readonly<Record<CommandOperation,Readonly<Record<string,ExactOption>>>>={
 fillet:{'--face':faceOption,'--end':(options,value)=>{options.endSize=commandNumber(value);},...beforeOptions},
 chamfer:{'--face':faceOption,'--distance2':(options,value)=>{options.distance2=commandNumber(value);},'--angle':(options,value)=>{options.angle=commandNumber(value);},'--on':(options,value)=>{options.on.push(faceChoice(value));},...beforeOptions},
 shell:{'--open':(options,value)=>{options.opens.push(faceChoice(value));},'--closed':(options:ExactOptions)=>{options.closed=true;},'--outward':(options:ExactOptions)=>{options.outward=true;},...beforeOptions},
 draft:{'--face':faceOption,'--keep':(options,value)=>{options.keep=faceChoice(value);},...beforeOptions},
 defeature:{'--face':faceOption,'--fillets':(options:ExactOptions)=>{options.fillets=true;},...beforeOptions},
 'offset-face':{'--face':faceOption,...beforeOptions},
 'replace-face':{'--face':faceOption,'--to':(options,value)=>{options.to=faceChoice(value);},'--beyond':(options,value)=>{options.beyond=commandNumber(value);},...beforeOptions},
 dome:{'--face':faceOption,...beforeOptions},
 'split-face':{'--face':faceOption,'--by':(options,value)=>{options.to=faceChoice(value);},'--distance':(options,value)=>{options.beyond=commandNumber(value);},...beforeOptions},
 'move-faces':{'--face':faceOption,'--whole':(options:ExactOptions)=>{options.whole=true;},'--by':(options,value)=>{options.by=pointOption(value);},'--turn':(options,value)=>{options.turn=commandNumber(value);},
  '--about':(options,value)=>{options.about=parseFaceNormal(value);},'--through':(options,value)=>{options.through=pointOption(value);},...beforeOptions},
};
const chamferLeg=({endSize,distance2,angle,on}:ExactOptions):Pick<ExactFeatureSettings,'endSize'|'distance2'|'angle'|'measuredOn'>=>({...(endSize!==undefined?{endSize}:{}),...(on.length?{...(distance2!==undefined?{distance2}:{}),...(angle!==undefined?{angle}:{}),measuredOn:on}:{})});
const legText=({endSize,distance2,angle,on}:ExactOptions)=>(endSize!==undefined?` --end ${formatNumber(endSize)}`:'')+(on.length?`${distance2!==undefined?` --distance2 ${formatNumber(distance2)}`:` --angle ${formatNumber(angle!)}`}${on.map(face=>` --on ${formatFace(face)}`).join('')}`:'');
const beforeText=({before,anyway}:ExactOptions)=>before?` --before ${quote(before)}${anyway?' --anyway':''}`:'';
type CommandOperation='fillet'|'chamfer'|'shell'|'draft'|'defeature'|'offset-face'|'move-faces'|'replace-face'|'dome'|'split-face';
export const EXACT_FEATURE_COMMANDS:readonly string[]=Object.freeze(['fillet','chamfer','shell','draft','defeature','offset-face','offset-pull','move-faces','replace-face','dome','split-face']);
export interface ParsedExactFeatureCommand {
 readonly operation:ExactFeatureOperation;readonly settings:ExactFeatureSettings;readonly bodies:readonly string[];readonly invocation:string;
 /** Edges given by number (from `edges`) or reference, still to be resolved on the body's current
  * B-rep: then `settings.edges` is a placeholder and `invocation` is completed by the run. */
 readonly pendingEdges?:readonly (number|ExactEdgeReference)[];
 /** A group of edges (`group line|size <edge>`, `group around <face>`), found on the body's current B-rep and kept as a rule (version 72). */
 readonly pendingGroup?:GroupChoice;
 /** `--whole`: every face of the hole, pocket or boss the given faces are on, found on the body's current B-rep. */
 readonly pendingWhole?:boolean;
 /** P19: insert before this step ID instead of wrapping a root body. */
 readonly before?:string;
 /** P19: override downstream breakage refusal when inserting before a step. */
 readonly anyway?:boolean;
}

/** Top-level bodies by ID or exact name, `all` (every non-reference body), or the selection. */
function featureTargets(session:CadSession,tokens:readonly {value:string;quoted:boolean}[]):string[]{
 const doc=session.state.document;
 let ids:string[];
 if(!tokens.length)ids=session.state.selection.filter(id=>doc.roots.includes(id));
 else if(tokens.length===1&&!tokens[0].quoted&&tokens[0].value.toLowerCase()==='all')ids=doc.roots.filter(id=>!doc.nodes[id].reference);
 else ids=[...new Set(tokens.map(({value})=>{
  if(doc.roots.includes(value))return value;
  const matches=doc.roots.filter(id=>doc.nodes[id].name===value);
  if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${value}`);
  return matches[0];
 }))];
 if(!ids.length)throw new Error(t('Select a top-level body for the exact feature'));
 return ids;
}

/**
 * `fillet <radius> [targets] [--face <normal>]`, `chamfer <distance> [targets] [--face <normal>]`
 * and `shell <thickness> [targets] --open <normal> [--open <normal> ...]`. Without `--face`
 * every edge is rounded or bevelled; `--face` takes the edges of the outermost planar face with
 * that outward normal; `edges <number|reference> ...` (one body) takes chosen edges: numbers as the
 * `edges` command lists them now, recorded as stable references. A shell removes each `--open`
 * face and hollows the body inward; with `--outward` the walls grow around it, and `--closed`
 * leaves no opening. A chamfer takes a second leg with `--distance2 <mm>` or `--angle <degrees>`, the
 * first measured on the `--on` face. `draft <angle> [targets] --face <face> ... [--keep <face>]` tilts
 * faces so that the body gets narrower away from the face that keeps its size (the bottom unless
 * given). A face is an outward normal or a stable face name.
 */
function parseOffsetPull(session:CadSession,tail:string):ParsedExactFeatureCommand{
 const usage=t('Usage: offset-pull <distance> ["name"|id] --face <face> --offset <mm>.');
 const [sizeWord,...tokens]=commandTokens(tail);
 if(!sizeWord||!sizeWord.quoted&&sizeWord.value.startsWith('--'))throw new Error(usage);
 const scalar=(text:string):FeatureScalar=>{
  const value=Number(text);
  if(text.trim()&&Number.isFinite(value))return value;
  featureValue(text,session.state.document);
  return text;
 };
 const targets:typeof tokens=[],settings:ExactFeatureSettings={operation:'offset-pull',size:scalar(sizeWord.value)};
 for(let i=0;i<tokens.length;i++){
  const token=tokens[i],flag=token.quoted?'':token.value.toLowerCase();
  if(!flag.startsWith('--')){targets.push(token);continue;}
  const value=tokens[++i]?.value;
  if(!value)throw new Error(usage);
  if(flag==='--face'&&!settings.faces)settings.faces=[faceChoice(value)];
  else if(flag==='--offset'&&settings.distance2===undefined)settings.distance2=scalar(value);
  else throw new Error(usage);
 }
 if(!settings.faces||settings.distance2===undefined||targets.length>1)throw new Error(usage);
 const bodies=featureTargets(session,targets);
 if(bodies.length!==1)throw new Error(t('Name or select one body.'));
 const show=(value:FeatureScalar)=>typeof value==='number'?formatNumber(value):quote(value);
 const invocation=`offset-pull ${show(settings.size)} ${quote(bodies[0])} --face ${formatFace(settings.faces[0])} --offset ${show(settings.distance2)}`;
 return {operation:settings.operation,settings,bodies,invocation};
}

export function parseExactFeatureCommand(session:CadSession,name:string,tail:string):ParsedExactFeatureCommand{
 if(name==='offset-pull')return parseOffsetPull(session,tail);
 const operation=name as CommandOperation;
 if(!EXACT_FEATURE_COMMANDS.includes(name))throw new Error(t('Unknown editor command'));
 const usage=operation==='shell'?t('Usage: shell <thickness> [all|"name"|id ...] --open <normal> [--open <normal> ...] [--outward], or shell <thickness> ... --closed.'):operation==='draft'?t('Usage: draft <angle> [all|"name"|id ...] --face <normal> [--face <normal> ...] [--keep <normal>].'):operation==='defeature'?t('Usage: defeature [all|"name"|id ...] --face <face> [--face <face> ...], or defeature [all|"name"|id ...] --fillets [--face <face> ...].'):operation==='offset-face'?t('Usage: offset-face <distance> [all|"name"|id ...] --face <face> [--face <face> ...].'):operation==='replace-face'?t('Usage: replace-face ["name"|id] --face <face> --to <face> [--beyond <mm>].'):operation==='dome'?t('Usage: dome <height> ["name"|id] --face <face> [--face <face> ...] (a negative height hollows the face).'):operation==='split-face'?t('Usage: split-face ["name"|id] --face <face> [--face <face> ...] --by <face> [--distance <mm>].'):operation==='move-faces'?t('Usage: move-faces ["name"|id] --face <face> [--face <face> ...] [--whole] [--by X,Y,Z] [--turn <degrees> [--about x|y|z|X,Y,Z] [--through X,Y,Z]].'):operation==='fillet'?t('Usage: fillet <radius> [all|"name"|id ...] [--face <normal>], or fillet <radius> "name" edges <number|reference> ..., or fillet <radius> "name" group line|size <number|reference>, or fillet <radius> "name" group around <face>.'):t('Usage: chamfer <distance> [all|"name"|id ...] [--face <normal>] [--distance2 <mm>|--angle <degrees> --on <normal>], or chamfer <distance> "name" edges <number|reference> ..., or chamfer <distance> "name" group line|size <number|reference>, or chamfer <distance> "name" group around <face>.');
 const tokens=commandTokens(tail);
 let size=0,startIndex=1;
 if(operation==='defeature'||operation==='move-faces'||operation==='replace-face'||operation==='split-face'){
  startIndex=0;
 }else{
  if(!tokens.length||tokens[0].quoted)throw new Error(usage);
  size=commandNumber(tokens[0].value);
  if(operation==='draft'){if(Math.abs(size)<.01||Math.abs(size)>89)throw new Error(t('The draft angle must be between 0.01 and 89 degrees, or negative to tilt the other way'));}
  else if(operation==='offset-face'){if(Math.abs(size)<.01||Math.abs(size)>10000)throw new Error(t('The push-pull distance must be between 0.01 and 10000 mm, positive outward or negative inward'));}
  else if(operation==='dome'){if(Math.abs(size)<.01||Math.abs(size)>10000)throw new Error(t('The height of a dome must be between 0.01 and 10000 mm, or negative for a hollow'));}
  else if(size<.01||size>10000)throw new Error(operation==='shell'?t('Wall thickness must be between 0.01 and 10000 mm'):t('Fillet and chamfer sizes must be between 0.01 and 10000 mm'));
 }
 const targets:{value:string;quoted:boolean}[]=[],edges:(number|ExactEdgeReference)[]=[];
 const options:ExactOptions={faces:[],opens:[],on:[]};
 let edgeList=false,group:GroupChoice|undefined;
 for(let i=startIndex;i<tokens.length;i++){
  const token=tokens[i],flag=!token.quoted?token.value.toLowerCase():'';
  if(edgeList&&!flag.startsWith('--')){
   if(/^\d+$/.test(token.value)){const n=Number(token.value);if(n<1)throw new Error(t`Edge numbers start at 1: ${token.value}`);edges.push(n);}
   else edges.push(parseEdgeReference(token.value));
  }else if(flag==='edges'&&(operation==='fillet'||operation==='chamfer')&&!group){edgeList=true;}
  else if(flag==='group'&&(operation==='fillet'||operation==='chamfer')&&!edgeList&&!group){
   // A group of edges kept as a rule: along the line or of the same size from an edge, or around a face.
   const kind=tokens[i+1]?.quoted?'':tokens[i+1]?.value.toLowerCase(),target=tokens[i+2];
   if(!target||!['line','size','around'].includes(kind??''))throw new Error(usage);
   i+=2;
   if(kind==='around'){if(!isExactFaceName(target.value))throw new Error(t`Not a face name: ${target.value}. The faces command lists the faces with their names.`);group={kind:'face',face:target.value};}
   else{
    if(/^\d+$/.test(target.value)&&Number(target.value)<1)throw new Error(t`Edge numbers start at 1: ${target.value}`);
    group={kind:kind as 'line'|'size',edge:/^\d+$/.test(target.value)?Number(target.value):parseEdgeReference(target.value)};
   }
  }
  else if(flag.startsWith('--')){
   const option=EXACT_OPTIONS[operation][flag];
   if(!option)throw new Error(usage);
   if(option.length<2){option(options,'');continue;}
   const next=tokens[++i];
   if(!next)throw new Error(usage);
   option(options,next.value);
  }else targets.push(token);
 }
 const {faces}=options;
 if(operation!=='draft'&&operation!=='defeature'&&operation!=='offset-face'&&operation!=='move-faces'&&operation!=='replace-face'&&operation!=='dome'&&operation!=='split-face'&&faces.length>1)throw new Error(t('Choose one face with --face; every edge is used without it.'));
 if(operation==='shell'&&!options.opens.length===!options.closed||operation==='draft'&&!faces.length||operation==='defeature'&&!options.fillets&&!faces.length||operation==='offset-face'&&!faces.length||operation==='replace-face'&&(!options.to||faces.length!==1)||operation==='dome'&&!faces.length||operation==='split-face'&&(!options.to||!faces.length)||operation==='move-faces'&&(!faces.length||!options.by&&options.turn===undefined||options.turn===undefined&&!!(options.about||options.through)))throw new Error(usage);
 if(options.endSize!==undefined&&(options.endSize<.01||options.endSize>10000))throw new Error(t('Fillet and chamfer sizes must be between 0.01 and 10000 mm'));
 const leg=options.distance2!==undefined||options.angle!==undefined;
 if(leg!==!!options.on.length||options.distance2!==undefined&&options.angle!==undefined)throw new Error(usage);
 const resolveBefore=(ref:string|undefined):string|undefined=>{
  if(!ref)return undefined;
  const doc=session.state.document;
  if(doc.nodes[ref])return ref;
  const matches=Object.values(doc.nodes).filter(n=>n.name===ref);
  if(matches.length!==1)throw new Error(t`Step not found: ${ref}`);
  return matches[0].id;
 };
 const before=resolveBefore(options.before);
 const beforeMeta=before?{before,...(options.anyway?{anyway:true}:{})}:{};
 const bodies=before?[before]:featureTargets(session,targets);
 const at=(flag:string,chosen:readonly ExactFaceChoice[])=>chosen.map(face=>` --${flag} ${formatFace(face)}`).join('');
 if(operation==='defeature'){
  const op:ExactFeatureOperation=options.fillets?'remove-fillets':'remove-faces';
  const settings:ExactFeatureSettings={operation:op,size:0,...(faces.length?{faces}:{})};
  const text=(options.fillets?' --fillets':'')+at('face',faces);
  return {operation:op,settings,bodies,invocation:`defeature ${bodies.map(quote).join(' ')}${text}${beforeText(options)}`,...beforeMeta};
 }
 if(operation==='offset-face'){
  const settings:ExactFeatureSettings={operation:'offset-faces',size,faces};
  return {operation:'offset-faces',settings,bodies,invocation:`offset-face ${formatNumber(size)} ${bodies.map(quote).join(' ')}${at('face',faces)}${beforeText(options)}`,...beforeMeta};
 }
 if(operation==='replace-face'){
  const beyond=options.beyond??0;
  return {operation:'replace-faces',settings:{operation:'replace-faces',size:beyond,faces,neutral:options.to!},bodies,invocation:`replace-face ${bodies.map(quote).join(' ')}${at('face',faces)}${at('to',[options.to!])}${beyond?` --beyond ${formatNumber(beyond)}`:''}${beforeText(options)}`,...beforeMeta};
 }
 if(operation==='dome')return {operation:'dome-faces',settings:{operation:'dome-faces',size,faces},bodies,invocation:`dome ${formatNumber(size)} ${bodies.map(quote).join(' ')}${at('face',faces)}${beforeText(options)}`,...beforeMeta};
 if(operation==='split-face'){
  const from=options.beyond??0;
  return {operation:'split-faces',settings:{operation:'split-faces',size:from,faces,neutral:options.to!},bodies,invocation:`split-face ${bodies.map(quote).join(' ')}${at('face',faces)}${at('by',[options.to!])}${from?` --distance ${formatNumber(from)}`:''}${beforeText(options)}`,...beforeMeta};
 }
 if(operation==='move-faces'){
  if(options.whole&&bodies.length!==1)throw new Error(t('Move the faces of one body at a time.'));
  const turn=options.turn===undefined?undefined:{axis:options.about??[0,0,1] as Vec3,angle:options.turn,...(options.through?{through:options.through}:{})},point=(v:Vec3)=>v.map(formatNumber).join(',');
  const settings:ExactFeatureSettings={operation,size:0,faces,shift:options.by??[0,0,0],...(turn?{turn}:{})};
  const text=(options.by?` --by ${point(options.by)}`:'')+(turn?` --turn ${formatNumber(turn.angle)} --about ${formatNormal(turn.axis)}${turn.through?` --through ${point(turn.through)}`:''}`:'')+beforeText(options);
  return {operation,settings,bodies,invocation:`move-faces ${bodies.map(quote).join(' ')}${text}${options.whole?'':at('face',faces)}`,...(options.whole?{pendingWhole:true}:{}),...beforeMeta};
 }
 if(group){
  if(faces.length)throw new Error(t('Choose edges or a face, not both.'));
  if(bodies.length!==1)throw new Error(t('Choose the edges of one body at a time.'));
  const what=group.kind==='face'?`around ${group.face}`:`${group.kind} ${typeof group.edge==='number'?group.edge:formatEdgeReference(group.edge)}`;
  return {operation,settings:{operation,size,edges:'all',...chamferLeg(options)},bodies,invocation:`${name} ${formatNumber(size)} ${quote(bodies[0])}${legText(options)} group ${what}${beforeText(options)}`,pendingGroup:group,...beforeMeta};
 }
 if(edgeList){
  if(!edges.length)throw new Error(usage);
  if(faces.length)throw new Error(t('Choose edges or a face, not both.'));
  if(bodies.length!==1)throw new Error(t('Choose the edges of one body at a time.'));
  const extra=chamferLeg(options),tailText=legText(options),head=`${name} ${formatNumber(size)} ${quote(bodies[0])}${tailText} edges`;
  if(edges.every(edge=>typeof edge!=='number')){
   const references=checkEdgeReferences({references:edges}).references;
   return {operation,settings:{operation,size,edges:{references},...extra},bodies,invocation:`${head} ${references.map(formatEdgeReference).join(' ')}${beforeText(options)}`,...beforeMeta};
  }
  return {operation,settings:{operation,size,edges:'all',...extra},bodies,invocation:`${head}${beforeText(options)}`,pendingEdges:edges,...beforeMeta};
 }
 let settings:ExactFeatureSettings,text:string;
 if(operation==='shell'){settings={operation,size,openFaces:options.opens,...(options.outward?{direction:'outward' as const}:{})};text=(options.closed?' --closed':at('open',options.opens))+(options.outward?' --outward':'');}
 else if(operation==='draft'){const neutral=options.keep??faceSelector([0,0,-1]);settings={operation,size,faces,neutral};text=at('face',faces)+at('keep',[neutral]);}
 else{
  if(faces.length&&!('faceNormal' in faces[0]))throw new Error(t('Choose the edges of a face by its normal, or name edges with edges <reference>.'));
  settings={operation,size,edges:faces.length?faces[0] as ExactFaceSelector:'all',...chamferLeg(options)};text=at('face',faces)+legText(options);
 }
 return {operation,settings,bodies,invocation:`${name} ${formatNumber(size)} ${bodies.map(quote).join(' ')}${text}${beforeText(options)}`,...beforeMeta};
}

/** `recompute exact [targets]`: the stale exact features in the targets' construction (all: the model). */
export function parseRecomputeCommand(session:CadSession,tail:string):{features:string[];invocation:string}{
 const tokens=commandTokens(tail);
 if(!tokens.length||tokens[0].quoted||tokens[0].value.toLowerCase()!=='exact')throw new Error(t('Usage: recompute exact [all|"name"|id ...].'));
 const rest=commandTokens(tail.slice(tokens[0].end)),doc=session.state.document;
 const roots=!rest.length||rest.length===1&&!rest[0].quoted&&rest[0].value.toLowerCase()==='all'?[]:featureTargets(session,rest);
 return {features:staleExactFeatures(doc,roots),invocation:`recompute exact${roots.length?' '+roots.map(quote).join(' '):' all'}`};
}

export interface ExactEditOutput {readonly output:string;readonly edited:boolean;readonly kernel?:ExactKernelReport;readonly invocation:string;/** What the flanges and bends came to. */readonly bends?:readonly BendReport[];/** The first feature's result is this many separate solids. */readonly pieces?:number}
const bendsOf=(result:Extract<ExactCommandResult,{operation:'feature-display'}>)=>{const bends=result.features.flatMap(feature=>feature.bend?[feature.bend]:[]);return bends.length?{bends}:{};};
export type CommitWrapper=<T>(invocation:string,run:()=>T)=>T;
const plain:CommitWrapper=(_invocation,run)=>run();
export function displayResult(result:ExactCommandResult){
 if(result.operation!=='feature-display')throw new Error(t('The exact kernel returned an unexpected result.'));
 return result;
}
export const featureLines=(result:Extract<ExactCommandResult,{operation:'feature-display'}>)=>result.features.map(feature=>(feature.display.sheet?sheetLine(feature):t`${feature.name} (${feature.id}): exact volume ${formatNumber(feature.volume)} mm³ · display ${feature.display.indices.length/3} triangles`)+(feature.bend?`\n${formatBendReport(feature.bend)}`:'')+(feature.pieces?`\n${t`This cuts the body into ${feature.pieces} separate pieces.`}`:''));
/** A sheet: its area, its open edges and, fitted to points, how far they lie from it. */
const sheetLine=(feature:ExactFeatureDisplayReport)=>[t`${feature.name} (${feature.id}): open sheet · ${formatNumber(feature.area??0)} mm² · ${feature.display.openEdges?.length??0} open edges · display ${feature.display.indices.length/3} triangles`,...(feature.display.fit?[t`  The points lie up to ${formatNumber(Number(feature.display.fit.maxDistance.toPrecision(3)))} mm from it (on average ${formatNumber(Number(feature.display.fit.rmsDistance.toPrecision(3)))} mm).`]:[]),t('  A sheet is never exported, printed or measured as a solid.')].join('\n');

/**
 * Add an exact fillet, chamfer or shell: the exact kernel computes the display mesh for a
 * candidate model first, then the session commits the node and its mesh as one Undo step inside
 * `withKernel`, so the recorded command carries the kernel identity.
 */
export async function runExactFeatureCommand(session:CadSession,host:ExactCommandHost,given:ParsedExactFeatureCommand,options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<ExactEditOutput>{
 const parsed=given.pendingWhole?await resolveWholeFeature(session,host,given,options.signal):given.pendingGroup?await resolveEdgeGroupChoice(session,host,given,options.signal):given.pendingEdges?await resolveEdgeNumbers(session,host,given,options.signal):given;
 const revision=session.state.revision;
 if(parsed.before){
  // P19: Insert before an earlier step, tried on a copy first so downstream breakage is named before committing.
  const id=newId(),trial=createCadSession(session.state.document);
  let candidate:CadDocument,downstream:string[];
  try{({downstream}=trial.insertExactFeatureBefore(parsed.before,{id,settings:parsed.settings}));candidate=trial.state.document;}finally{trial.dispose();}
  const downstreamExact=downstream.filter(key=>candidate.nodes[key]?.kind==='exact-feature');
  const insertedResult=displayResult(await host.run({operation:'feature-display',document:candidate,bodies:[id]},options.signal));
  let aboveDisplays:{id:string;display:ExactFeatureDisplay}[]=[],staleNote:string|undefined;
  if(downstreamExact.length){
   try{
    const aboveResult=displayResult(await host.run({operation:'feature-display',document:candidate,bodies:downstreamExact},options.signal));
    aboveDisplays=aboveResult.features.map(f=>({id:f.id,display:f.display}));
   }catch(error){
    const targetName=session.state.document.nodes[parsed.before]?.name??parsed.before;
    const names=downstreamExact.map(key=>candidate.nodes[key]?.name??key).join(', ');
    const reason=error instanceof Error?error.message:String(error);
    if(!parsed.anyway)throw new Error(t`Inserting before ${targetName} would break ${names}: ${reason}. Add --anyway to insert and fix them afterwards.`);
    staleNote=t`Inserted anyway; ${names} is now out of date and needs fixing.`;
   }
  }
  if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
  (options.record??plain)(parsed.invocation,()=>session.withKernel(insertedResult.kernel,()=>session.insertExactFeatureBefore(parsed.before!,{id,settings:parsed.settings,display:insertedResult.features[0].display},aboveDisplays)));
  const label=parsed.operation==='fillet'?t('Exact fillet'):parsed.operation==='chamfer'?t('Exact chamfer'):parsed.operation==='shell'?t('Exact shell'):parsed.operation==='remove-faces'?t('Defeature faces'):parsed.operation==='remove-fillets'?t('Remove fillets'):parsed.operation==='offset-pull'?t('Offset and pull'):parsed.operation==='offset-faces'?t('Push-pull face'):parsed.operation==='move-faces'?t('Move faces'):parsed.operation==='replace-faces'?t('Replace face'):parsed.operation==='dome-faces'?t('Dome'):parsed.operation==='split-faces'?t('Split face'):t('Exact draft');
  return {output:[t`${label} (${kernelLabel(insertedResult.kernel)}):`,...featureLines(insertedResult),...(staleNote?[staleNote]:[])].join('\n')+timingLine(insertedResult.timing).join(''),edited:true,kernel:insertedResult.kernel,invocation:parsed.invocation};
 }
 let settings=parsed.settings;
 const selected=settings.operation==='offset-pull'?settings.faces?.[0]:undefined;
 if(selected&&'faceNormal' in selected){
  const document=session.state.document,body=parsed.bodies[0],listed=await host.run({operation:'faces',document,bodies:[body]},options.signal);
  if(listed.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
  if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
  const {name}=chooseFace(document,body,listed.bodies[0]?.faces??[],formatNormal(selected.faceNormal));
  settings={...settings,faces:[{face:name}]};
 }
 const entries=parsed.bodies.map(source=>({source,settings,id:newId()}));
 const trial=createCadSession(session.state.document);
 let candidate:CadDocument;
 try{trial.addExactFeatures(entries);candidate=trial.state.document;}finally{trial.dispose();}
 const result=displayResult(await host.run({operation:'feature-display',document:candidate,bodies:entries.map(entry=>entry.id)},options.signal));
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 const displays=new Map(result.features.map(feature=>[feature.id,feature.display]));
 (options.record??plain)(parsed.invocation,()=>session.withKernel(result.kernel,()=>session.addExactFeatures(entries.map(entry=>({...entry,display:displays.get(entry.id)})))));
 const label=parsed.operation==='fillet'?t('Exact fillet'):parsed.operation==='chamfer'?t('Exact chamfer'):parsed.operation==='shell'?t('Exact shell'):parsed.operation==='draft'?t('Exact draft'):parsed.operation==='remove-faces'?t('Defeature faces'):parsed.operation==='remove-fillets'?t('Remove fillets'):parsed.operation==='offset-pull'?t('Offset and pull'):parsed.operation==='offset-faces'?t('Push-pull face'):parsed.operation==='move-faces'?t('Move faces'):parsed.operation==='replace-faces'?t('Replace face'):parsed.operation==='dome-faces'?t('Dome'):parsed.operation==='split-faces'?t('Split face'):parsed.operation==='sheet'?t('Sheet metal'):parsed.operation==='flange'?t('Flange'):parsed.operation==='bend'?t('Bend'):t('Cut-out');
 return {output:[t`${label} (${kernelLabel(result.kernel)}):`,...featureLines(result)].join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation:parsed.invocation,...bendsOf(result)};
}

/**
 * The edges of features chosen before document version 59, as they are named now. Face numbers on extruded and
 * coded bodies could change from one evaluation to the next, so what they meant is read off the last model
 * (this one, or an earlier one of this session) that the feature's stored mesh belongs to.
 */
async function currentEdgeNames(session:CadSession,host:ExactCommandHost,ids:readonly string[],signal?:AbortSignal):Promise<Map<string,ExactEdgeReferences>>{
 const now=session.state.document,names=new Map<string,ExactEdgeReferences>();
 for(const id of ids){
  const node=now.nodes[id];
  if(node?.kind!=='exact-feature'||!isEdgeReferences(node.edges)||!node.edges.references.some(reference=>isOldEdgeReference(now,reference)))continue;
  const chosen=JSON.stringify(node.edges);let proof:CadDocument|undefined;
  for(let steps=0,doc:CadDocument|undefined=now;doc&&!proof;doc=session.pastDocument(++steps)){
   const then=doc.nodes[id];
   if(then?.kind!=='exact-feature'||JSON.stringify(then.edges)!==chosen)break;
   try{if(then.display?.sourceKey===exactFeatureKey(doc,id))proof=doc;}catch{/* Not a model to read it off. */}
  }
  const result=await host.run({operation:'edge-names',document:proof??now,bodies:[id]},signal);
  if(result.operation!=='edge-names')throw new Error(t('The exact kernel returned an unexpected result.'));
  const [feature]=result.features;
  if(!feature?.references)throw new Error(feature?.problem?`${node.name}: ${feature.problem}`:t('The exact kernel returned an unexpected result.'));
  names.set(id,checkEdgeReferences({references:feature.references}));
 }
 return names;
}
/** A copy of the model with those names, to compute on. */
function withEdgeNames(document:CadDocument,names:ReadonlyMap<string,ExactEdgeReferences>):CadDocument{
 if(!names.size)return document;
 const nodes={...document.nodes};for(const [id,edges] of names)nodes[id]={...nodes[id],edges} as SolidNode;
 return {...document,version:Math.max(document.version,FACE_PROVENANCE_DOCUMENT_VERSION) as CadDocument['version'],nodes};
}

/** Edge numbers (as `edges` lists them on the current model) become stable references. */
async function resolveEdgeNumbers(session:CadSession,host:ExactCommandHost,parsed:ParsedExactFeatureCommand,signal?:AbortSignal):Promise<ParsedExactFeatureCommand>{
 const revision=session.state.revision,body=parsed.bodies[0];
 const result=await host.run({operation:'edges',document:session.state.document,bodies:[body]},signal);
 if(result.operation!=='edges')throw new Error(t('The exact kernel returned an unexpected result.'));
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 const listed=result.bodies[0]?.edges??[];
 const references=parsed.pendingEdges!.map(edge=>{
  if(typeof edge!=='number')return edge;
  const found=listed[edge-1];
  if(!found)throw new Error(t`Edge ${edge} does not exist; the body has ${listed.length} edges (see the edges command).`);
  if(!found.reference)throw new Error(found.unreferable==='seam'?t`Edge ${edge} is a seam and cannot be rounded or bevelled.`:t`Edge ${edge} lies on a face without a stable name (for example a fillet's round) and cannot be selected. Choose another edge, or every edge or a face.`);
  return found.reference;
 });
 const checked=checkEdgeReferences({references}).references;
 return {operation:parsed.operation,settings:{...parsed.settings,edges:{references:checked}},bodies:parsed.bodies,invocation:`${parsed.invocation} ${checked.map(formatEdgeReference).join(' ')}`};
}

/** One face of a hole, a pocket or a boss stands for all of its faces (feature-faces.ts). */
async function resolveWholeFeature(session:CadSession,host:ExactCommandHost,parsed:ParsedExactFeatureCommand,signal?:AbortSignal):Promise<ParsedExactFeatureCommand>{
 const revision=session.state.revision,document=session.state.document,bodies=[parsed.bodies[0]];
 if(parsed.before)throw new Error(t('--whole looks at the finished body; name each face to insert before a step.'));
 const [edges,faces]=await Promise.all([host.run({operation:'edges',document,bodies},signal),host.run({operation:'faces',document,bodies},signal)]);
 if(edges.operation!=='edges'||faces.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 const listed=faces.bodies[0]?.faces??[],lines=edges.bodies[0]?.edges??[],all=new Set<string>();
 for(const choice of parsed.settings.faces!){
  if(!('face' in choice))throw new Error(t('With --whole, give a face by its name (see the faces command).'));
  const start=listed.findIndex(face=>face.name===choice.face);
  if(start<0)throw new Error(t`Not a face of this body: ${choice.face}. The faces command lists the faces with their names.`);
  for(const index of wholeFeatureFaces(listed,lines,start))all.add(listed[index].name);
 }
 const names=[...all].map(face=>({face}));
 return {...parsed,pendingWhole:false,settings:{...parsed.settings,faces:names},invocation:parsed.invocation+names.map(({face})=>` --face ${face}`).join('')};
}

/** A group named by a command: its edges on the body's current B-rep, with the rule. An edge number becomes its reference. */
async function resolveEdgeGroupChoice(session:CadSession,host:ExactCommandHost,parsed:ParsedExactFeatureCommand,signal?:AbortSignal):Promise<ParsedExactFeatureCommand>{
 const revision=session.state.revision,body=parsed.bodies[0];
 const result=await host.run({operation:'edges',document:session.state.document,bodies:[body]},signal);
 if(result.operation!=='edges')throw new Error(t('The exact kernel returned an unexpected result.'));
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 const edges=chooseEdgeGroup(result.bodies[0]?.edges??[],parsed.pendingGroup!),rule=edges.group!;
 const invocation=parsed.invocation.replace(/ group (?:line|size) \d+$/,` group ${rule.kind} ${rule.kind==='face'?rule.face:formatEdgeReference(rule.edge)}`);
 return {operation:parsed.operation,settings:{...parsed.settings,edges},bodies:parsed.bodies,invocation};
}

/** Recompute stale exact display meshes and commit them as one Undo step inside `withKernel`. */
export async function recomputeExactFeatures(session:CadSession,host:ExactCommandHost,features:readonly string[],options:{signal?:AbortSignal;record?:CommitWrapper;invocation?:string;/** Solves sketches whose face edges have moved. */solve?:SketchSolver}={}):Promise<ExactEditOutput>{
 const invocation=options.invocation??'recompute exact all';
 if(!features.length&&!behindPlaneSketches(session.state.document).length)return {output:t('Every exact feature is up to date.'),edited:false,invocation};
 const revision=session.state.revision,before=new Set(staleExactFeatures(session.state.document)),names=await currentEdgeNames(session,host,features,options.signal),{document,sketches,faceFrames,kernel}=await followFaceEdges(withEdgeNames(session.state.document,names),host,features,options);
 const followed=[...new Set([...sketches.keys(),...faceFrames.keys()])].map(id=>document.sketches![id].name),moved=followed.length?[t`Sketches on edges of bodies read again: ${followed.join(', ')}`]:[];
 // A sketch that followed an edge can put features out of date that were not, and the other way round.
 const now=new Set(staleExactFeatures(document)),wanted=[...features.filter(id=>now.has(id)||!before.has(id)),...[...now].filter(id=>!before.has(id)&&!features.includes(id))];
 if(!wanted.length&&kernel){
  if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Recompute the exact features again.'));
  (options.record??plain)(invocation,()=>session.withKernel(kernel,()=>session.setExactFeatureDisplays([],sketches,faceFrames)));
  return {output:moved.join('\n')||t('Every exact feature is up to date.'),edited:true,kernel,invocation};
 }
 const result=displayResult(await host.run({operation:'feature-display',document,bodies:wanted},options.signal));
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Recompute the exact features again.'));
 (options.record??plain)(invocation,()=>session.withKernel(result.kernel,()=>session.setExactFeatureDisplays(result.features.map(({id,display})=>({id,display,...(names.has(id)?{edges:names.get(id)!}:{})})),sketches,faceFrames)));
 return {output:[t`Recomputed exact features (${kernelLabel(result.kernel)}):`,...featureLines(result),...moved].join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation};
}

/** P33 (with P19): if a move (`Transform selection`) broke a working exact feature (one that had a
 * display before the move), undo the move and return a message naming the feature; else undefined. */
export function undoBrokenMove(session:CadSession,doc:CadDocument,stale:readonly string[],error:unknown):string|undefined{
 if(session.state.document!==doc||!session.state.canUndo||session.state.label!=='Transform selection'||!stale.length)return undefined;
 const hadWorking=stale.every(id=>{const n=doc.nodes[id];return (n?.kind==='exact-feature'||n?.kind==='surface'||n?.kind==='loft')&&!!n.display;});
 if(!hadWorking)return undefined;
 const diag=(error as {diagnostic?:{nodeId?:string;feature?:string}} | null)?.diagnostic;
 const brokenId=diag?.nodeId&&doc.nodes[diag.nodeId]?diag.nodeId:stale[0];
 const featureName=(brokenId&&doc.nodes[brokenId]?.name)||diag?.feature||t('exact feature');
 const reason=error instanceof Error?error.message:String(error);
 session.undo();
 return t`Undid the move because it broke ${featureName}: ${reason}`;
}

/** Change an exact feature's settings and commit the recomputed display mesh with them, and those of every exact
 * feature built on it (one Undo step). Where one of those can no longer be built, nothing changes. */
export async function editExactFeatureWithKernel(session:CadSession,host:ExactCommandHost,id:string,given:ExactFeatureSettings,options:{signal?:AbortSignal;record?:CommitWrapper;invocation?:string;/** A sheet's plate gets this thickness in the same step. */thickness?:FeatureScalar;/** An extrusion or cut on a face: its sketch changes in the same step (another face, another shape). */sketch?:Partial<Pick<PlanarSketch,'name'|'plane'|'profile'>>}={}):Promise<ExactEditOutput>{
 const node=session.state.document.nodes[id];let settings=given;
 // The same edges as before, chosen in an older version: by the names they have now.
 if(node?.kind==='exact-feature'&&isEdgeReferences(given.edges)&&JSON.stringify(given.edges)===JSON.stringify(node.edges)){const names=await currentEdgeNames(session,host,[id],options.signal);if(names.has(id))settings={...given,edges:names.get(id)!};}
 const revision=session.state.revision,trial=createCadSession(session.state.document);
 let candidate:CadDocument;
 try{trial.editExactFeature(id,settings,undefined,[],options.thickness,options.sketch);candidate=trial.state.document;}finally{trial.dispose();}
 // Features made on this one change with it: computed and committed in the same step.
 // P15c: if a feature above keeps an edge-group rule whose count changed, commit this edit and leave `above` stale so the question follows.
 const before=new Set(staleExactFeatures(session.state.document)),above=computedAlong(candidate,staleExactFeatures(candidate).filter(key=>key!==id&&!before.has(key)));
 // Sketches on edges that move are solved when their features are computed again (followFaceEdges): that comes after.
 let result:ReturnType<typeof displayResult>,groupNote:string|undefined;
 try{result=displayResult(await host.run({operation:'feature-display',document:candidate,bodies:[id,...above]},options.signal));}
 catch(error){
  groupNote=above.length?edgeGroupChangedOn(error,above):undefined;
  if(!groupNote)throw error;
  result=displayResult(await host.run({operation:'feature-display',document:candidate,bodies:[id]},options.signal));
 }
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 (options.record??plain)(options.invocation??'',()=>session.withKernel(result.kernel,()=>session.editExactFeature(id,settings,result.features[0].display,groupNote?[]:result.features.slice(1),options.thickness,options.sketch)));
 return {output:[t`Edited exact feature (${kernelLabel(result.kernel)}):`,...featureLines(result),...(groupNote?[groupNote]:[])].join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation:options.invocation??'',...bendsOf(result),...(result.features[0].pieces?{pieces:result.features[0].pieces}:{})};
}
/** A plate of sheet metal from a sketch, with its display mesh, in one Undo step. */
export async function commitSheetPlate(session:CadSession,host:ExactCommandHost,given:{sketch:Parameters<CadSession['addSheetPlate']>[0]['sketch'];thickness:FeatureScalar;settings:ExactFeatureSettings;invocation:string;physics?:PartPhysics},options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<ExactEditOutput>{
 const {sketch,thickness,settings,invocation,physics}=given,entry={sketch,thickness,settings,...(physics?{physics}:{}),id:newId(),plateId:newId(),sketchId:newId()},revision=session.state.revision,trial=createCadSession(session.state.document);
 let candidate:CadDocument;
 try{trial.addSheetPlate(entry);candidate=trial.state.document;}finally{trial.dispose();}
 const result=displayResult(await host.run({operation:'feature-display',document:candidate,bodies:[entry.id]},options.signal));
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 (options.record??plain)(invocation,()=>session.withKernel(result.kernel,()=>session.addSheetPlate({...entry,display:result.features[0].display})));
 return {output:[t`${t('Sheet metal')} (${kernelLabel(result.kernel)}):`,...featureLines(result)].join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation};
}

/** `import step|iges|lyl|freecad [file]`: the format and the file to import, or no file to choose one (the
 * editor's picker). `import step [file] features` reads the STEP part into features (P36). */
export function parseImportCommand(tail:string):{format:'step'|'iges'|'lyl'|'freecad';file?:string;features?:true}{
 const tokens=commandTokens(tail),format=tokens[0]?.value.toLowerCase();
 const last=tokens[tokens.length-1],features=tokens.length>1&&format==='step'&&!last.quoted&&last.value.toLowerCase()==='features';
 const rest=features?tokens.slice(0,-1):tokens;
 if(!rest.length||rest[0].quoted||format!=='step'&&format!=='iges'&&format!=='lyl'&&format!=='freecad'||rest.length>2)throw new Error(t('Usage: import step|iges|lyl|ldraw|freecad [file].'));
 return {format,...(rest[1]?{file:rest[1].value}:{}),...(features?{features:true as const}:{})};
}

/** A STEP file's name for the model: no path, printable, at most 255 characters. */
export function stepFileName(name:string):string{
 const base=name.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(-255);
 if(!base)throw new Error(t('Give the STEP file a name.'));
 return base;
}

/**
 * `import step`: the exact kernel reads the file strictly (every body a closed solid, or nothing
 * is imported), then the session adds one `exact-body` per body in one Undo step inside
 * `withKernel`, so the recorded command carries the kernel identity. Bodies keep the file's
 * coordinates. The file's sha256, size and the body's place in it are kept as each body's origin.
 */
export async function runStepImport(session:CadSession,host:ExactCommandHost,file:{name:string;bytes:Uint8Array},options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<ExactEditOutput&{ids:string[]}>{
 const name=stepFileName(file.name);
 if(!/\.(step|stp)$/i.test(name))throw new Error(t('Import STEP accepts .step and .stp files.'));
 if(!file.bytes.byteLength)throw new Error(t('The STEP file is empty.'));
 if(file.bytes.byteLength>MAX_STEP_IMPORT_BYTES)throw new Error(t`The STEP file is larger than ${MAX_STEP_IMPORT_BYTES/1048576} MiB.`);
 return runExactImport(session,host,{name,bytes:file.bytes},'step',options);
}

/**
 * `import iges`: the same as `import step` for an IGES file (.igs, .iges). The exact host's
 * clean-room IGES reader turns the file's solids (manifold solid B-reps, closed shells, and
 * surfaces that stitch into closed shells) into STEP for the kernel, so the bodies are stored in
 * the same `exact-body` form (document version 45) with the IGES file as their origin. Entities
 * the reader leaves out are listed in the output, by type and directory entry.
 */
export async function runIgesImport(session:CadSession,host:ExactCommandHost,file:{name:string;bytes:Uint8Array},options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<ExactEditOutput&{ids:string[]}>{
 const name=file.name.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(-255);
 if(!name)throw new Error(t('Give the IGES file a name.'));
 if(!/\.(igs|iges)$/i.test(name))throw new Error(t('Import IGES accepts .igs and .iges files.'));
 if(!file.bytes.byteLength)throw new Error(t('The IGES file is empty.'));
 if(file.bytes.byteLength>MAX_STEP_IMPORT_BYTES)throw new Error(t`The IGES file is larger than ${MAX_STEP_IMPORT_BYTES/1048576} MiB.`);
 return runExactImport(session,host,{name,bytes:file.bytes},'iges',options);
}

/**
 * `import freecad`: a FreeCAD document (.FCStd). The exact host reads it (the clean-room reader in
 * packages/geometry/src/freecad/, the stored shapes through the kernel) and replays the PartDesign
 * steps it can, keeping each only where it matches FreeCAD's stored shape; the bodies, their
 * sketches, the spreadsheet parameters and the file's parts as groups come in as one Undo step. The
 * output lists every step (replayed or taken from the stored shape, and why) and what was left out.
 */
export async function runFreecadImport(session:CadSession,host:ExactCommandHost,file:{name:string;bytes:Uint8Array},options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<ExactEditOutput&{ids:string[]}>{
 const name=file.name.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(-255);
 if(!name)throw new Error(t('Give the FreeCAD file a name.'));
 if(!/\.fcstd$/i.test(name))throw new Error(t('Import FreeCAD file accepts .FCStd files.'));
 if(!file.bytes.byteLength)throw new Error(t('The FreeCAD file is empty.'));
 if(file.bytes.byteLength>MAX_FREECAD_IMPORT_BYTES)throw new Error(t`The FreeCAD file is larger than ${MAX_FREECAD_IMPORT_BYTES/1048576} MiB.`);
 const revision=session.state.revision;
 const result=await host.run({operation:'import-freecad',document:session.state.document,bodies:[],step:{name,bytes:file.bytes}},options.signal);
 if(result.operation!=='import-freecad')throw new Error(t('The exact kernel returned an unexpected result.'));
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was reading the FreeCAD file. Import it again.'));
 const invocation=`import freecad ${/^[\w.-]+$/.test(name)?name:quote(name)}`;
 const fragment=result.fragment;
 const ids=(options.record??plain)(invocation,()=>session.withKernel(result.kernel,()=>{
  const before=new Set(session.state.document.roots);
  session.insert(fragment,[0,0,0],{label:'Import FreeCAD file',keepSuppressed:true,mergeParameters:!!fragment.parametric});
  return session.state.document.roots.filter(id=>!before.has(id));
 }));
 const lines=ids.map(id=>{const node=session.state.document.nodes[id];return t`${node.name} (${id}): ${node.kind==='exact-body'?t('the shape FreeCAD stored, as an exact body'):node.kind==='mesh'?t('the shape FreeCAD stored, as a mesh'):t('rebuilt from its FreeCAD features')}`;});
 return {output:[...result.report.slice(0,1),...lines,...result.report.slice(1)].join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation,ids};
}

/**
 * `import step <file> features` (P36): the exact host recognises features in each body of a STEP part (base
 * outline, holes, pockets, bosses, cut-outs, fillets and chamfers of one size), rebuilds them as CrispCAD
 * features with parameters and keeps a body's rebuild only where it is the same solid as the imported one;
 * the rest stays the imported shape, named. One Undo step; the output lists every body and feature.
 * With `preview`, nothing is changed: the output is the report alone.
 */
export async function runStepFeatureImport(session:CadSession,host:ExactCommandHost,file:{name:string;bytes:Uint8Array},options:{signal?:AbortSignal;record?:CommitWrapper;preview?:boolean}={}):Promise<ExactEditOutput&{ids:string[];features:readonly StepFeatureOutcome[];bodies:readonly StepFeatureBody[]}>{
 const name=stepFileName(file.name);
 if(!/\.(step|stp)$/i.test(name))throw new Error(t('Import STEP accepts .step and .stp files.'));
 if(!file.bytes.byteLength)throw new Error(t('The STEP file is empty.'));
 if(file.bytes.byteLength>MAX_STEP_IMPORT_BYTES)throw new Error(t`The STEP file is larger than ${MAX_STEP_IMPORT_BYTES/1048576} MiB.`);
 const revision=session.state.revision;
 const result=await host.run({operation:'import-step-features',document:session.state.document,bodies:[],step:{name,bytes:file.bytes}},options.signal);
 if(result.operation!=='import-step-features')throw new Error(t('The exact kernel returned an unexpected result.'));
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was reading the STEP file. Import it again.'));
 const invocation=`import step ${/^[\w.-]+$/.test(name)?name:quote(name)} features`;
 if(options.preview)return {output:result.report.join('\n')+timingLine(result.timing).join(''),edited:false,kernel:result.kernel,invocation,ids:[],features:result.features,bodies:result.bodies};
 const fragment=result.fragment;
 const ids=(options.record??plain)(invocation,()=>session.withKernel(result.kernel,()=>{
  const before=new Set(session.state.document.roots);
  session.insert(fragment,[0,0,0],{label:'Import STEP with features',mergeParameters:!!fragment.parametric});
  return session.state.document.roots.filter(id=>!before.has(id));
 }));
 return {output:result.report.join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation,ids,features:result.features,bodies:result.bodies};
}

async function runExactImport(session:CadSession,host:ExactCommandHost,file:{name:string;bytes:Uint8Array},format:'step'|'iges',options:{signal?:AbortSignal;record?:CommitWrapper}):Promise<ExactEditOutput&{ids:string[]}>{
 const name=file.name;
 const revision=session.state.revision,sha256=await sha256Hex(file.bytes);
 const op=format==='iges'?'import-iges' as const:'import-step' as const;
 const result=await host.run({operation:op,document:session.state.document,bodies:[],step:{name,bytes:file.bytes}},options.signal);
 if(result.operation!=='import-step'&&result.operation!=='import-iges')throw new Error(t('The exact kernel returned an unexpected result.'));
 if(session.state.revision!==revision)throw new Error(format==='iges'?t('The model changed while the exact kernel was reading the IGES file. Import it again.'):t('The model changed while the exact kernel was reading the STEP file. Import it again.'));
 const invocation=`import ${format} ${/^[\w.-]+$/.test(name)?name:quote(name)}`,count=result.bodies.length;
 // The file's assembly becomes named groups; a body alone in its occurrence takes that occurrence's name.
 const structure=stepImportGroups(result.bodies.map(body=>body.occurrence??null),result.bodies.map(body=>body.name));
 // A placed copy of an earlier body (exact kernel 0.1.12) becomes a linked instance of it.
 const entries=result.bodies.map((body,i):ExactBodyEntry=>body.copyOf
  ?{name:structure.names[i],color:body.color,copyOf:{source:body.copyOf.source,transform:body.copyOf.transform}}
  :{name:structure.names[i],color:body.color,...(body.looks?{looks:body.looks}:{}),body:{...body.body,origin:{file:name,sha256,bytes:file.bytes.byteLength,body:i+1,bodies:count}}});
 const groups=structure.groups.map(g=>({...g,name:g.parent===undefined&&!g.source.product&&!g.source.instance?name.replace(/\.(step|stp)$/i,''):g.name}));
 const ids=(options.record??plain)(invocation,()=>session.withKernel(result.kernel,()=>session.addExactBodies(entries,format==='iges'?'Import IGES':'Import STEP',groups)));
 const lines=result.bodies.map((body,i)=>body.copyOf?t`${entries[i].name} (${ids[i]}): linked instance of ${entries[body.copyOf.source].name} (${ids[body.copyOf.source]}), the same part placed again`:t`${entries[i].name} (${ids[i]}): exact volume ${formatNumber(body.body.measures.volume)} mm³ · area ${formatNumber(body.body.measures.area)} mm² · bounds ${formatPoint(body.body.measures.min)} – ${formatPoint(body.body.measures.max)} · display ${body.body.display.indices.length/3} triangles`);
 const copies=result.bodies.filter(body=>body.copyOf).length;
 const notes=result.notes.map(note=>{
  let match:RegExpExecArray|null;
  if(/^The product structure was not kept/.test(note))return t('The file’s product structure could not be matched to its bodies, so they were imported without groups.');
  if((match=/^(\d+) occurrences of repeated parts are not placed copies/.exec(note)))return t`${match[1]} occurrences of repeated parts did not match their first occurrence exactly (mirrored, or read differently), so they were imported as bodies of their own.`;
  if((match=/^The face colours of (.*) were not kept$/.exec(note)))return t`${match[1]}: the colours of its faces could not be matched to them, so it has one colour.`;
  return t`Repaired while reading: ${note}`;
 });
 const linked=copies?[t`${copies} of the bodies are further occurrences of repeated parts, imported as linked instances: edit the part once and every instance follows.`]:[];
 const grouped=structure.groups.length?[t`Kept the file’s assembly as ${structure.groups.length} groups: ${structure.groups.map(g=>g.name).slice(0,12).join(', ')}${structure.groups.length>12?' …':''}.`]:[];
 // The IGES reader's report: what it read, built and left out.
 const report=format==='iges'?[...(result.report??[])]:[];
 return {output:[t`Imported ${count} exact bodies from ${name} (${kernelLabel(result.kernel)}):`,...lines,...linked,...grouped,...report,...notes].join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation,ids};
}
