// SPDX-License-Identifier: BSD-3-Clause
/** The newest document version this code reads and writes: the one place to raise it (with the type of
 * CadDocument.version). Readers of a project, its model source included, accept everything up to it. */
export const LATEST_DOCUMENT_VERSION=122;
/** Document version that introduces per-body collision proxy modes and explicit collision pair exclusions. */
export const COLLISION_PROXY_DOCUMENT_VERSION = 80 as const;
/** Document version that introduces four-boundary-curve Coons surface patches (`from: 'coons'`). */
export const COONS_SURFACE_DOCUMENT_VERSION = 81 as const;
/** Document version that introduces curve-network (Gordon) surfaces (`from: 'network'`) and surface extension (`operation: 'extend'`). */
export const SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION = 82 as const;
/** Document version that introduces reusable datum planes (offset & angled) and declarative 3D exact post-ops (`fillet`, `chamfer`, `shell`) in CAD Script. */
export const DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION = 83 as const;
/** Document version that introduces non-destructive feature-timeline step suppression (`suppressed?: true`). */
export const FEATURE_TIMELINE_DOCUMENT_VERSION = 84 as const;
/** Document version that introduces variable-radius exact fillets (`endSize` on `exact-feature` with `operation: 'fillet'`). */
export const VARIABLE_FILLET_DOCUMENT_VERSION = 85 as const;
/** Document version that introduces direct face defeature operations (`remove-faces` and `remove-fillets` on `exact-feature`). */
export const DIRECT_FACE_DOCUMENT_VERSION = 86 as const;
/** Document version that introduces direct face push-pull / offset (`offset-faces` on `exact-feature`). */
export const OFFSET_FACE_DOCUMENT_VERSION = 87 as const;
/** Document version that introduces CAD Script `sweep`: a profile along a path of lines and arcs. */
export const SWEEP_DOCUMENT_VERSION = 88 as const;
/** Document version that introduces CAD Script `path2d`: an outline of lines and true arcs. */
export const PATH_PROFILE_DOCUMENT_VERSION = 89 as const;
/** Document version that introduces CAD Script `thread` and `coil`: screw threads and springs. */
export const HELIX_DOCUMENT_VERSION = 90 as const;
/** Document version that introduces ribs: the `rib` feature of a body and CAD Script `rib`. */
export const RIB_DOCUMENT_VERSION = 91 as const;
/** Document version that introduces drawn sketches (`kind: 'drawing'`): lines, arcs and circles that share points, with rules. */
export const DRAWN_SKETCH_DOCUMENT_VERSION = 92 as const;
/** Document version that introduces makers in drawn sketches (`made`): patterns with a count, curves with handles, text, edges of the face. */
export const SKETCH_MAKERS_DOCUMENT_VERSION = 93 as const;
/** Document version that introduces lofts through sketches where they lie (`kind: 'loft'`), along guide curves or square to their ends. */
export const LOFT_DOCUMENT_VERSION = 94 as const;
/** Document version that introduces sketches on curved faces (`plane: {face, at}`), raised from them or sunk into them. */
export const CURVED_SKETCH_DOCUMENT_VERSION = 95 as const;
/** Document version that introduces text along lines in drawn sketches (`along` of a text maker). */
export const TEXT_ALONG_DOCUMENT_VERSION = 96 as const;
/** Document version that introduces edges of other bodies in drawn sketches (`body` of a face maker). */
export const OTHER_BODY_EDGES_DOCUMENT_VERSION = 97 as const;
/** Document version that introduces curves through space (`kind: 'space'`), also laid onto a body, and pipes and sweeps that follow their sketches. */
export const SPACE_CURVE_DOCUMENT_VERSION = 98 as const;
/** Sizes and rules between the points of curves through space, and lines laid onto a body in several parts. */
export const SPACE_RULES_DOCUMENT_VERSION = 99 as const;
/** Curves where two bodies meet (`meets`), and directions at points of curves through space (`way`). */
export const MEETING_CURVES_DOCUMENT_VERSION = 100 as const;
/** Document version that introduces kept tools: a linked instance as an operand of a combination, never the first. */
export const KEPT_TOOL_DOCUMENT_VERSION = 101 as const;
/** Document version that introduces lofts through sketches on faces of bodies (`on` of a loft's sketch). */
export const FACE_LOFT_DOCUMENT_VERSION = 102 as const;
/** Document version that introduces the finish of bodies and the colour and finish of single faces (`finish`, `looks`). */
export const FACE_LOOKS_DOCUMENT_VERSION = 103 as const;
/** Document version that introduces lofts closed into a ring (`ring`). */
export const RING_LOFT_DOCUMENT_VERSION = 104 as const;
/** Lines through space along edges of a body (`along`), and true arcs between points of them (`through`). */
export const EDGE_LINE_DOCUMENT_VERSION = 105 as const;
/** A hole, a pocket or a boss of a finished body moved and turned (`move-faces` on `exact-feature`). */
export const MOVE_FACES_DOCUMENT_VERSION = 106 as const;
/** A flat face laid on another plane (`replace-faces` on `exact-feature`). */
export const REPLACE_FACE_DOCUMENT_VERSION = 107 as const;
/** An assembly sheet with a table of the holes. */
export const HOLE_TABLE_DOCUMENT_VERSION = 108 as const;
/** Flat faces raised to domes, and faces split along a plane or a sketch (`dome-faces`, `split-faces` and `mark` on `exact-feature`). */
export const DOME_SPLIT_DOCUMENT_VERSION = 109 as const;
/** Patterns along a line: a sketch or a curve through space (`mode: 'path'`). */
export const PATH_PATTERN_DOCUMENT_VERSION = 110 as const;
/** Document version that introduces custom thread flank angles (`angle` on `thread`) and the `thread-clearance` printer fit. */
export const PRINTABLE_THREAD_DOCUMENT_VERSION = 111 as const;
/** Document version that introduces named 2D profile `let` bindings and `teardrop2d` in CAD Script. */
export const PROFILE_LET_AND_TEARDROP_DOCUMENT_VERSION = 112 as const;
/** Document version that introduces resolved flat face frames on face-attached sketches so patterns, pipes and sweeps follow lines drawn on faces. */
export const FACE_PATH_DOCUMENT_VERSION = 113 as const;
/** Document version that introduces up-to-face end conditions (`upTo` target face and signed offset) on face-sketch extrusions and cuts. */
export const UP_TO_FACE_DOCUMENT_VERSION = 114 as const;
/** A linear body pattern can use a second axis, count and spacing. */
export const GRID_PATTERN_DOCUMENT_VERSION = 115 as const;
/** A body can repeat at identified points of a drawn sketch. */
export const POINT_PATTERN_DOCUMENT_VERSION = 116 as const;
/** A flat face’s outer boundary can be offset and extruded or cut in one retained feature. */
export const FACE_BOUNDARY_PULL_DOCUMENT_VERSION=117 as const;
/** Revolutions can turn about a construction line inside a sketch and can revolve a closed sketch drawn on a flat face. */
export const REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION = 118 as const;
/** Reusable exact face and edge connectors, and revolute and slider mates that refer to them. */
export const MATE_CONNECTOR_DOCUMENT_VERSION=119 as const;
export const isDocumentVersion=(value:unknown,oldest=1):boolean=>Number.isInteger(value)&&(value as number)>=oldest&&(value as number)<=LATEST_DOCUMENT_VERSION;
/** Document version that adds detail views and hole center marks on exact drawing sheets. */
export const DRAWING_DETAIL_DOCUMENT_VERSION=120 as const;
/** Document version that adds CAD Script slot2d, roundedRectangle2d and regularPolygon2d 2D profile primitives. */
export const CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION=121 as const;
/** Document version that adds CAD Script polarRepeat, polarRepeat2d, repeat2d and mirror2d pattern and symmetry combinators. */
export const CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION=122 as const;
