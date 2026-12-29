// SPDX-License-Identifier: BSD-3-Clause
// The editor's menu, as data: one definition for every host that shows the editor's commands in
// its own menus (BrickWright's File and Edit menus, the standalone app's native menus). Hosts read
// it through `editor.menuItems()`, which adds the translated label and whether the item can run
// now, and run an item with `editor.executeCommand(item.command)`. Adding a command here makes it
// appear in every such host; nothing else needs to change on their side: the standalone toolbar's
// File and Edit dropdowns are rendered from it (`editorToolbarMenu`), and the macOS app's native
// menus are generated from it at build time (scripts/generate-mac-menus.mjs).
import {t} from '@brickwright/cad-core';
import type {CadCommand} from './index.js';

/**
 * The menu an item belongs to. `file`, `edit`, `view` and `object` match the standalone app's
 * menus; `exact` (exact B-rep modeling), `sheet` (sheet metal and surfaces), `fastening` (standard holes, ISO parts, fasteners), `assembly` (groups, exploded views, configurations, mechanism check), `drawing` (drawings and checks) and `tools` group the
 * rest so a host with only File and Edit menus can show them as submenus.
 */
export type EditorMenuSection='file'|'exact'|'sheet'|'fastening'|'assembly'|'drawing'|'edit'|'view'|'object'|'tools';
/** When an item is enabled (all items without one always are). */
export type EditorMenuRequirement='hasSelection'|'canDelete'|'canCombine'|'canExport'|'hasBodies'|'canUndo'|'canRedo'|'oneBody'|'canDraw'|'hasExactSheet';
export interface EditorMenuEntry {
 readonly command:CadCommand;
 /** English i18n key (translated by `menuItems()`). */
 readonly label:string;
 readonly section:EditorMenuSection;
 /** Items of one section with different groups are separated. */
 readonly group:number;
 readonly requires?:EditorMenuRequirement;
 /** The item loads the exact B-rep kernel on first use (about 9 MB). */
 readonly exact?:true;
 /** The editor toolbar's dropdown that lists the item: by default Edit for the exact, sheet, assembly and
  * edit sections, none for view, object and tools, File for the rest. */
 readonly toolbar?:EditorToolbarMenu|false;
 /** Shorter English i18n key for the toolbar dropdown (default: `label`). */
 readonly short?:string;
 /** English i18n key for the toolbar button's tooltip. */
 readonly hint?:string;
}
export type EditorToolbarMenu='file'|'edit';
export interface EditorMenuItem extends EditorMenuEntry {
 /** `label`, translated for the current locale. */
 readonly title:string;
 /** The section's name (editorMenuSections), translated. */
 readonly sectionTitle:string;
 readonly enabled:boolean;
}
/** English i18n keys naming each section, for hosts that show sections as submenus. */
export const editorMenuSections:Readonly<Record<EditorMenuSection,string>>=Object.freeze({
 file:'File',exact:'Exact modeling (B-rep)',sheet:'Sheets and surfaces',fastening:'Holes and fasteners',assembly:'Assemblies',drawing:'Drawings and checks',edit:'Edit',view:'View',object:'Object',tools:'CAD tools',
});
type EntryOptions={requires?:EditorMenuRequirement;exact?:true;toolbar?:EditorToolbarMenu|false;short?:string;hint?:string};
const entry=(section:EditorMenuSection,group:number,command:CadCommand,label:string,extra:EntryOptions={}):EditorMenuEntry=>({command,label,section,group,...extra});
export const editorMenu:readonly EditorMenuEntry[]=Object.freeze([
 entry('file',0,'new','New project',{short:'New'}),
 entry('file',0,'open','Open…',{short:'Open'}),
 entry('file',0,'save','Save project'),
 entry('file',1,'model-library','Model library…',{short:'Model library'}),
 entry('file',1,'robot-projects','Robot projects…'),
 entry('file',1,'first-steps','First steps…',{hint:'Three short guided builds on the real tools: a box with a hole, a name tag, a holder for brick plates'}),
 entry('file',2,'import','Import mesh or STEP…'),
 entry('file',2,'import-step','Import STEP as exact bodies…',{exact:true}),
 entry('file',2,'import-iges','Import IGES as exact bodies…',{exact:true}),
 entry('file',2,'import-freecad','Import FreeCAD file…',{exact:true,hint:'A FreeCAD document (.FCStd): bodies with names and colours, simple PartDesign steps as features, spreadsheet values as parameters'}),
 entry('file',2,'import-lyl','Import layerling project…',{hint:'A layerling design (.lyl) with its shapes, groups, colours and imported meshes'}),
 entry('file',2,'import-kicad','Import KiCad board…',{hint:'A KiCad PCB (.kicad_pcb) as reference bodies: board outline, holes and component heights'}),
 entry('file',2,'import-ldraw','Import LDraw model…',{hint:'A model of LEGO®-compatible parts (.ldr, .mpd, .dat) as mesh bodies with their colours and credits'}),
 entry('file',2,'ldraw-part','Insert LDraw part…',{hint:'A library part by number, such as 3001, as a reference to check fits against'}),
 entry('file',2,'import-kcad','Import kernelCAD script…',{hint:'A .kcad.ts or .kcad.js model as editable CAD Script parts, with its credits'}),
 entry('file',2,'licences','Source and licence…',{requires:'hasBodies',hint:'Who made the parts you imported and under which licence; exports carry it'}),
 entry('file',3,'export','Export…',{requires:'canExport'}),
 entry('file',3,'slice-print','Slice and print…',{requires:'canExport',hint:'Slice to G-code with layer preview and send to a LAN printer'}),
 entry('file',3,'open-in-slicer','Open in slicer…',{requires:'canExport',hint:'Export 3MF and open it in Bambu Studio, OrcaSlicer, PrusaSlicer or Cura'}),
 entry('file',4,'connect-agent','Connect to an agent…',{hint:'Let an agent on this computer work in this window over MCP; each edit is one Undo step'}),
 entry('file',3,'export-step','Export STEP (exact B-rep)…',{requires:'canExport',exact:true}),
 entry('file',3,'step-evidence','STEP evidence…',{exact:true}),
 entry('exact',0,'round-edges','Round edges',{requires:'oneBody',exact:true,hint:'Round the edges (fillet)'}),
 entry('exact',0,'bevel-edges','Bevel edges',{requires:'oneBody',exact:true,hint:'Bevel the edges (chamfer)'}),
 entry('exact',0,'tilt-faces','Tilt faces',{requires:'oneBody',exact:true,hint:'Tilt faces so that the body comes out of a mould (draft)'}),
 entry('exact',0,'hollow-body','Hollow',{requires:'oneBody',exact:true,hint:'Hollow the body, open at this face (shell)'}),
 entry('exact',0,'defeature-faces','Defeature faces',{requires:'oneBody',exact:true,hint:'Remove selected faces (holes, pockets, bosses) or fillets and heal the solid'}),
 entry('exact',0,'offset-faces','Push-Pull face',{requires:'oneBody',exact:true,hint:'Push or pull selected faces along their normals (positive outward, negative inward)'}),
 entry('exact',0,'offset-pull','Offset and pull',{requires:'oneBody',exact:true,hint:'Offset the boundary of a flat face and pull it into a boss or recess'}),
 entry('exact',0,'move-faces','Move hole, pocket or boss',{requires:'oneBody',exact:true,hint:'Move and turn a hole, a pocket or a boss of a finished body'}),
 entry('exact',0,'replace-face','Replace face',{requires:'oneBody',exact:true,hint:'Let a flat face end at the plane of another face'}),
 entry('exact',0,'dome-faces','Dome',{requires:'oneBody',exact:true,hint:'Raise a flat face to a dome, or hollow it'}),
 entry('exact',0,'split-face','Split face',{requires:'oneBody',exact:true,hint:'Split a face in two, so that each piece can be pulled or coloured on its own'}),
 entry('exact',0,'sketch-on-face','Sketch on a face',{requires:'oneBody',exact:true,hint:'Draw a sketch on a flat face, then extrude or cut it'}),
 entry('exact',0,'script-number','Change a number in the script',{requires:'oneBody',exact:true,hint:'Tap a face of a script body and change a number that made it'}),
 entry('exact',2,'measure-exact','Measure exactly',{requires:'hasBodies',exact:true,hint:'Volume, area, bounds and centroid from the exact B-rep kernel (selected bodies, or all)'}),
 entry('exact',2,'recompute-exact','Recompute exact features',{requires:'hasBodies',exact:true}),
 entry('exact',3,'surface-blends','Inspect surface blends…',{requires:'canExport',exact:true}),
 entry('sheet',0,'sheet-plate','Sheet',{exact:true,hint:'A plate of sheet metal to bend, from a closed sketch, a rectangle or a flat body'}),
 entry('sheet',0,'flange','Flange',{requires:'oneBody',exact:true,hint:'Bend a flange up from an edge of the sheet'}),
 entry('sheet',0,'hem-sheet','Hem',{requires:'oneBody',exact:true,hint:'Fold the edge of the sheet back onto it, or roll it (hem)'}),
 entry('sheet',0,'bend-sheet','Bend',{requires:'oneBody',exact:true,hint:'Fold the sheet at a line across it'}),
 entry('sheet',0,'cut-out-sheet','Cut-out',{requires:'oneBody',exact:true,hint:'Cut a hole straight through the sheet (cut-out)'}),
 entry('sheet',0,'flat-pattern','Flat pattern',{requires:'hasBodies',exact:true,hint:'The sheet laid flat beside the model: bend table and DXF for cutting'}),
 entry('sheet',1,'surface-edges','Surface',{exact:true,hint:'A sheet from edges or points: between two, along a direction, or filling a loop'}),
 entry('sheet',1,'surface-points','Surface from points',{exact:true,hint:'Tap points in the 3D view to build a surface'}),
 entry('sheet',1,'thicken-sheet','Thicken',{requires:'hasBodies',exact:true,hint:'Give the sheet a thickness: a solid that can be printed'}),
 entry('sheet',1,'join-sheets','Join',{requires:'hasBodies',exact:true,hint:'Sew sheets along their common edges; closed all round, they are a solid'}),
 entry('sheet',1,'fillet-sheets','Fillet sheets',{requires:'hasBodies',exact:true,hint:'Round the corner between two sheets (sheet fillet)'}),
 entry('sheet',1,'cut-with-sheet','Cut with it',{requires:'hasBodies',exact:true,hint:'Cut a body with the sheet (split)'}),
 entry('sheet',1,'trim-sheet','Trim sheet',{requires:'hasBodies',exact:true,hint:'Trim the sheet where it meets a solid'}),
 entry('sheet',1,'extend-sheet','Extend sheet',{requires:'hasBodies',exact:true,hint:'Extend the sheet along its boundary tangents'}),
 entry('sheet',2,'freeform-prototype','Freeform (Prototype)',{exact:true,hint:'Try freeform modelling: drag a cage of points over a smooth surface (not finished; nothing of it is saved but the solid you add)'}),
 entry('fastening',0,'hole','Standard hole',{requires:'hasBodies'}),
 entry('fastening',0,'fasten','Fasten holes',{requires:'hasBodies'}),
 entry('fastening',1,'standard-part','Standard parts'),
 entry('fastening',1,'thread','Screw thread'),
 entry('fastening',1,'coil','Spring'),
 entry('assembly',0,'assembly','Groups and suppression…',{requires:'hasBodies'}),
 entry('assembly',0,'mates','Mates…',{requires:'hasBodies'}),
 entry('assembly',0,'linked-copy','Linked copy',{requires:'oneBody',hint:'Place a linked instance of the selected body: editing the part changes every instance'}),
 entry('assembly',0,'explode-view','Exploded view',{requires:'hasBodies'}),
 entry('assembly',0,'configurations','Configurations…',{requires:'hasBodies'}),
 entry('assembly',1,'mechanism-check','Check mechanism…',{requires:'hasBodies'}),
 entry('assembly',1,'parts-list','Parts list…',{requires:'hasBodies'}),
 entry('assembly',1,'planetary-gear','Insert planetary gear set'),
 entry('assembly',2,'building-instructions','Building instructions…',{requires:'hasBodies',hint:'Steps to build the model by hand, and a booklet (PDF) with the parts, one page per step and the credits'}),
 entry('drawing',0,'drawing','Assembly drawing…',{requires:'canDraw'}),
 entry('drawing',0,'drawing-exact','Assembly drawing from exact edges…',{requires:'canDraw',exact:true}),
 entry('drawing',0,'drawing-export','Export drawing (PDF, SVG, DXF or DWG)…',{requires:'canDraw'}),
 entry('drawing',0,'add-datum','Add datum…',{requires:'hasExactSheet',hint:'Place a datum on a face or edge of the exact assembly sheet'}),
 entry('drawing',0,'add-tolerance','Add tolerance frame…',{requires:'hasExactSheet',hint:'Place a geometric tolerance frame on a face or edge of the exact assembly sheet'}),
 entry('drawing',1,'printability','Check printability…',{requires:'canExport'}),
 entry('drawing',2,'printer','Printer and fits…',{short:'Printer',hint:'The printer the model is built for, and the measured sizes of its fits'}),
 entry('drawing',2,'lay-flat','Put a face on the bed…',{requires:'oneBody',hint:'Tap the face of the selected body that should lie on the bed'}),
 entry('drawing',2,'joint','Joint for printed parts…',{requires:'oneBody',exact:true,hint:'Snap fit, twist lock, print-in-place hinge or dovetail: tap the flat face it goes on'}),
 entry('drawing',2,'fit-bed','Split to fit the bed…',{requires:'oneBody',hint:'Cut a body that is too large for the bed into pieces, with holes and pins for alignment'}),
 entry('drawing',2,'arrange-bed','Arrange on build plate…',{requires:'canExport',hint:'Drop printable bodies onto Z = 0 and pack them onto one or more printer build plates'}),
 entry('drawing',2,'repair-mesh','Repair mesh…',{requires:'oneBody',hint:'Close openings, turn faces the right way and clean a mesh from a file (STL, OBJ, PLY, 3MF)'}),
 entry('drawing',1,'manufacturing','Check for manufacturing…',{requires:'canExport',exact:true}),
 entry('drawing',1,'materials','Materials and mass…',{requires:'canExport'}),
 entry('drawing',1,'print-estimate','Filament and time…',{requires:'canExport',hint:'Weight, filament and print time as a slicer would print it (walls and infill), with the measured error'}),
 entry('drawing',1,'interference','Check interference…',{requires:'canExport',hint:'Bodies that overlap, and pairs closer than a clearance, as the model stands'}),
 entry('drawing',1,'measure-mesh','Measure (mesh)…',{requires:'canExport',hint:'Volume, area and mesh topology per body from the meshes, without the exact kernel'}),
 entry('drawing',1,'measure-ruler','Measure distance (Ruler)',{hint:'Measure between points and place 3D tape-measure construction guide lines and points'}),
 entry('drawing',1,'section-probe','Section probe…',{requires:'canExport',hint:'Area, perimeter and loops of the bodies cut at a plane, and the thinnest section'}),
 entry('drawing',1,'parameter-sweep','Parameter sweep…',{requires:'hasBodies',hint:'Build the model over a range of parameter values and compare volume, area, box and mass, without changing it'}),
 entry('drawing',1,'revision-diff','Compare revisions…',{hint:'What changed since an Undo step or against a project file: nodes, parameters, sources and geometry'}),
 entry('drawing',1,'model-review','Model review…',{hint:'Check the model for stale exact features, open sheets, suppressed steps, and unused sketches or datum planes'}),
 entry('edit',0,'undo','Undo',{requires:'canUndo',toolbar:false}),
 entry('edit',0,'redo','Redo',{requires:'canRedo',toolbar:false}),
 entry('edit',1,'cut','Cut',{requires:'canDelete'}),
 entry('edit',1,'copy','Copy',{requires:'canDelete'}),
 entry('edit',1,'paste','Paste'),
 entry('edit',1,'duplicate','Duplicate',{requires:'canDelete'}),
 entry('edit',1,'delete','Delete',{requires:'canDelete'}),
 entry('edit',2,'select-all','Select all',{requires:'hasBodies'}),
 entry('edit',2,'deselect','Deselect',{requires:'hasSelection'}),
 entry('view',0,'fit','Fit'),
 entry('view',0,'home','Home'),
 entry('view',1,'top','Top view'),
 entry('view',1,'front','Front view'),
 entry('view',1,'right','Right view'),
 entry('view',1,'back','Back view'),
 entry('view',1,'left','Left view'),
 entry('view',1,'bottom','Bottom view'),
 entry('view',2,'projection','Toggle projection'),
 entry('view',2,'workplane','Show workplane'),
 entry('view',2,'workplane-face','Workplane on face',{hint:'Click any face to place a temporary workplane on it (Shift+W); invoke again to reset to ground'}),
 entry('view',2,'toggle-guides','Toggle construction guides',{hint:'Show or hide 3D tape-measure construction guide lines and points without deleting them'}),
 entry('view',2,'clear-guides','Clear construction guides',{hint:'Remove all 3D tape-measure construction guides from the view'}),
 entry('view',2,'section-analysis','Section analysis…',{hint:'Slice the 3D view with a live section plane to inspect inside parts'}),
 entry('view',2,'views','Views and display…',{hint:'Save views by name; draw bodies with edges, see-through or as lines'}),
 entry('view',3,'hide-body','Hide',{requires:'canDelete'}),
 entry('view',3,'isolate-body','Show only this',{requires:'canDelete'}),
 entry('view',3,'show-all','Show all',{requires:'hasBodies'}),
 entry('view',2,'readout','Show on-canvas parameters'),
 entry('view',2,'objects','Objects'),
 entry('view',2,'properties','Properties'),
 entry('view',2,'model-source','Model source'),
 entry('object',0,'shapes','Find a shape'),
 entry('object',0,'add-text','Add 3D Text',{hint:'Insert editable extruded 3D text on the workplane'}),
 entry('object',0,'sketch','Sketch'),
 entry('object',0,'sketch-form','Sketch by numbers'),
 entry('object',0,'sketch-path','Sketch path'),
 entry('object',0,'space-curve','Curve through space',{hint:'Draw lines and smooth curves in all three directions'}),
 entry('object',0,'lay-curve','Lay a line onto a body',{hint:'The line of a sketch follows the faces of a body'}),
 entry('object',0,'meet-curve','Curve where two bodies meet',{hint:'The line in which two bodies cut through each other'}),
 entry('object',0,'revolve','Revolve'),
 entry('object',0,'loft-sketches','Loft…',{hint:'Make a solid through closed sketches, along guide curves if you like'}),
 entry('object',0,'sweep-sketch','Sweep along path…',{hint:'A pipe or an outline along the line of a sketch or curve'}),
 entry('object',0,'datum-planes','Datum plane…',{hint:'Create offset or angled construction planes for sketches'}),
 entry('object',0,'project-sketch','Project master sketch…',{hint:'Project a closed sketch onto another plane or datum plane with optional offset'}),
 entry('object',0,'code','Code an object'),
 entry('object',0,'parameters','Parameters'),
 entry('object',1,'select','Select'),
 entry('object',1,'move','Move'),
 entry('object',1,'rotate','Rotate'),
 entry('object',1,'scale','Scale'),
 entry('object',2,'mirror','Mirror body',{requires:'oneBody',toolbar:'edit',short:'Mirror',hint:'Mirror a selected body across a plane'}),
 entry('object',2,'pattern','Pattern body',{requires:'oneBody',toolbar:'edit',short:'Pattern',hint:'Repeat a selected body in a line, in a circle, along a curve or at sketch points'}),
 entry('object',2,'split-body','Split body…',{requires:'oneBody',toolbar:'edit',short:'Split',hint:'Cut a selected body into two at a plane'}),
 entry('object',2,'rib','Rib',{requires:'oneBody',hint:'Turn an open sketch line into a wall of the selected body'}),
 entry('object',2,'drop','Drop to workplane',{requires:'canDelete'}),
 entry('object',2,'align-bodies','Align & Distribute',{requires:'hasBodies',hint:'Align or distribute selected bodies along X, Y or Z'}),
 entry('object',2,'look','Colour and finish…',{requires:'canDelete',hint:'Colour and finish of the selected body, or of the faces chosen on it'}),
 entry('object',2,'convert-solid','Convert mesh to solid',{requires:'hasBodies',hint:'Convert a flat Z-extruded triangle mesh into an editable solid'}),
 entry('object',4,'union','Union',{requires:'canCombine'}),
 entry('object',4,'subtract','Subtract',{requires:'canCombine'}),
 entry('object',4,'intersect','Intersect',{requires:'canCombine'}),
 entry('object',4,'subtract-keep','Subtract, keep tool',{requires:'canCombine'}),
 entry('object',4,'split-by-body','Split by body',{requires:'canCombine'}),
 entry('tools',0,'terminal','CAD terminal'),
 entry('tools',0,'command-palette','Command palette'),
 entry('tools',0,'code-workspace','Code workspace'),
 entry('tools',0,'kcad-workspace','kernelCAD script workspace'),
 entry('tools',1,'upgrade-lofts','Upgrade lofts to ruled surfaces',{requires:'hasBodies'}),
].map(item=>Object.freeze(item)));

/** The menu with labels in the current locale and each item's availability. */
export function resolveEditorMenu(state:Readonly<Record<EditorMenuRequirement,boolean>>,omit:ReadonlySet<CadCommand>=new Set()):EditorMenuItem[]{
 return editorMenu.filter(item=>!omit.has(item.command)).map(item=>({...item,title:t(item.label),sectionTitle:t(editorMenuSections[item.section]),enabled:!item.requires||state[item.requires]}));
}

/** Edit lists modeling sections; File lists files and every other section (fastening, drawing and
 * any section added later), in definition order. View, object (unless marked) and tools: none. */
const editSections:readonly EditorMenuSection[]=['object','exact','sheet','assembly','edit'];
const toolbarSections:Readonly<Record<EditorToolbarMenu,readonly EditorMenuSection[]>>=Object.freeze({
 file:(Object.keys(editorMenuSections) as EditorMenuSection[]).filter(section=>!editSections.includes(section)&&!['view','object','tools'].includes(section)),
 edit:editSections,
});
/** The toolbar dropdown an entry appears in, or undefined. */
export function editorToolbarMenuOf(item:EditorMenuEntry):EditorToolbarMenu|undefined{
 if(item.toolbar===false)return undefined;
 if(item.toolbar)return item.toolbar;
 // Object items (mirror, pattern) are listed only when they say so.
 if(item.section==='object')return undefined;
 return (['file','edit'] as const).find(menu=>toolbarSections[menu].includes(item.section));
}
/** The entries of one toolbar dropdown, in its order: by section (File: file, then the other
 * file-side sections; Edit: object, exact, sheet, assembly, edit), then as defined. */
export function editorToolbarMenu(menu:EditorToolbarMenu,omit:ReadonlySet<CadCommand>=new Set()):EditorMenuEntry[]{
 const order=toolbarSections[menu];
 return editorMenu.filter(item=>!omit.has(item.command)&&editorToolbarMenuOf(item)===menu).map((item,index)=>({item,index})).sort((a,b)=>order.indexOf(a.item.section)-order.indexOf(b.item.section)||a.index-b.index).map(entry=>entry.item);
}
