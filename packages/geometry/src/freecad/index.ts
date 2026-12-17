// SPDX-License-Identifier: BSD-3-Clause
// FreeCAD documents (.FCStd): the clean-room reader (see docs/FREECAD-IMPORT.md).
export {readFreecadDocument,isFreecadFileName,FreecadError,FREECAD_LIMITS_TABLET,FREECAD_LIMITS_DESKTOP,IDENTITY_PLACEMENT,firstMaterial,packedColor} from './document.js';
export type {FreecadDocument,FreecadObject,FreecadPlacement,FreecadProperty,FreecadView,FreecadLimits} from './document.js';
export {planFreecadImport,composePlacements,invertPlacement,isIdentityPlacement,rotateVector} from './plan.js';
export type {FreecadPlan,FreecadBody,FreecadLink,FreecadStep,FreecadParameter,FreecadScalar,FreecadLeftOut,FreecadTool,FreecadPrimitive} from './plan.js';
export {sketchLoops,sketchIslands} from './sketch.js';
export type {SketchLoop,SketchLoops,SketchOutlineLoop,SketchCircleLoop,Point2} from './sketch.js';
export {readBrepTopology,BrepFormatError} from './brep-topology.js';
export type {BrepEdge,BrepTopology} from './brep-topology.js';
