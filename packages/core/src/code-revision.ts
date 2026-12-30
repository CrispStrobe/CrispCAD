// SPDX-License-Identifier: BSD-3-Clause
// CAD Script language revisions in documents (docs/CODE-MODE.md#language-revisions).
//
// Revision 1 and 2 differ only in `loft`: revision 1 splits each side quad along a fixed
// diagonal, revision 2 builds the ruled surface. The revision belongs to the program, so a
// document can hold old and new programs side by side and a saved program never changes its
// geometry. Rules, applied by every session commit:
//  - a program that does not call `loft` is stored at revision 1, where both revisions agree, so
//    documents without lofts stay readable by SDKs that predate revision 2;
//  - a new program keeps the revision it was created with (new content uses
//    CAD_SCRIPT_REVISION; copies, pastes and JSCAD imports keep revision 1 lofts);
//  - an edit of an existing program never introduces revision-1 lofts: only a program that
//    already called `loft` at revision 1 keeps revision 1 when edited;
//  - a document holding a revision-2 program is document version 42.
// `smoothLoft` (2026-11-26) is the same in both revisions; a document holding a program that calls
// it is document version 43, so SDKs that cannot build it refuse the document.
// The loft pairing option (`loft([...], {pairing: "closest"})`, 2026-11-27) is the same in both
// revisions too; a document holding a program that writes it is document version 46.
// `sweep` (2026-12-22) is the same in both revisions; a document holding a program that calls it is version 88.
// So are `thread` and `coil` (2026-12-22), with document version 90, and `rib` with document version 91.
import {compileCode} from './code.js';
import {CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION,CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION,HELIX_DOCUMENT_VERSION,PRINTABLE_THREAD_DOCUMENT_VERSION,PROFILE_LET_AND_TEARDROP_DOCUMENT_VERSION,RIB_DOCUMENT_VERSION,PATH_PROFILE_DOCUMENT_VERSION,SWEEP_DOCUMENT_VERSION} from './document-version.js';
import type {CodeProgram} from './code.js';
import type {CadDocument} from './document.js';
import {sameModelValue} from './model-source.js';

interface Uses {loft:boolean;smooth:boolean;pairing:boolean;sweep:boolean;path:boolean;helix:boolean;threadAngle:boolean;profileLetOrTeardrop:boolean;shapes2d:boolean;patterns:boolean;rib:boolean}
const loftUse=new WeakMap<CodeProgram,Uses|undefined>();
function loftCalls(program:CodeProgram):Uses|undefined{
 if(loftUse.has(program))return loftUse.get(program);
 let uses:Uses|undefined;
 try{const compiled=compileCode(program);uses={loft:compiled.usesLoft,smooth:compiled.usesSmoothLoft,pairing:compiled.usesLoftPairing,sweep:compiled.usesSweep,path:compiled.usesPath,helix:compiled.usesHelix,threadAngle:compiled.usesThreadAngle,profileLetOrTeardrop:compiled.usesProfileLet||compiled.usesTeardrop2d,shapes2d:compiled.usesShapes2d,patterns:compiled.usesPatterns,rib:compiled.usesRib};}catch{uses=undefined;}
 if(uses!==undefined&&Object.isFrozen(program))loftUse.set(program,uses);
 return uses;
}
/** True when the source calls `loft` anywhere; undefined when the program does not compile. */
export function programUsesLoft(program:CodeProgram):boolean|undefined{return loftCalls(program)?.loft;}
/** True when the source calls `smoothLoft` anywhere; undefined when the program does not compile. */
export function programUsesSmoothLoft(program:CodeProgram):boolean|undefined{return loftCalls(program)?.smooth;}
/** True when a `loft` or `smoothLoft` call takes a pairing option; undefined when the program does not compile. */
export function programUsesLoftPairing(program:CodeProgram):boolean|undefined{return loftCalls(program)?.pairing;}
/** A revision-1 program with a loft: its lofts are triangulated along the fixed diagonal. */
export function hasTriangulatedLofts(program:CodeProgram):boolean{
 return program.version===1&&programUsesLoft(program)===true;
}
/** Apply the revision rules to the code nodes a commit changed (`previous` → `draft`). */
export function normalizeCodeRevisions(previous:CadDocument,draft:CadDocument):void{
 let ruled=false,smooth=false,pairing=false,sweep=false,path=false,helix=false,threadAngle=false,profileLetOrTeardrop=false,shapes2d=false,patterns=false,rib=false;
 for(const [id,node] of Object.entries(draft.nodes)){
  if(node.kind!=='code')continue;
  smooth||=programUsesSmoothLoft(node.program)===true;
  pairing||=programUsesLoftPairing(node.program)===true;
  sweep||=loftCalls(node.program)?.sweep===true;path||=loftCalls(node.program)?.path===true;helix||=loftCalls(node.program)?.helix===true;threadAngle||=loftCalls(node.program)?.threadAngle===true;profileLetOrTeardrop||=loftCalls(node.program)?.profileLetOrTeardrop===true;shapes2d||=loftCalls(node.program)?.shapes2d===true;patterns||=loftCalls(node.program)?.patterns===true;rib||=loftCalls(node.program)?.rib===true;
  const before=previous.nodes[id],old=before?.kind==='code'?before.program:undefined;
  if(old&&(old===node.program||sameModelValue(old,node.program))){ruled||=node.program.version===2;continue;}
  let revision=node.program.version;
  if(old&&revision===1&&!hasTriangulatedLofts(old))revision=2;
  if(revision===2&&programUsesLoft(node.program)===false)revision=1;
  if(revision!==node.program.version)draft.nodes[id]={...node,program:{...node.program,version:revision}};
  ruled||=revision===2;
 }
 if(ruled&&draft.version<42)draft.version=42;
 if(smooth&&draft.version<43)draft.version=43;
 if(pairing&&draft.version<46)draft.version=46;
 if(sweep&&draft.version<SWEEP_DOCUMENT_VERSION)draft.version=SWEEP_DOCUMENT_VERSION;
 if(path&&draft.version<PATH_PROFILE_DOCUMENT_VERSION)draft.version=PATH_PROFILE_DOCUMENT_VERSION;
 if(helix&&draft.version<HELIX_DOCUMENT_VERSION)draft.version=HELIX_DOCUMENT_VERSION;
 if(threadAngle&&draft.version<PRINTABLE_THREAD_DOCUMENT_VERSION)draft.version=PRINTABLE_THREAD_DOCUMENT_VERSION;
 if(profileLetOrTeardrop&&draft.version<PROFILE_LET_AND_TEARDROP_DOCUMENT_VERSION)draft.version=PROFILE_LET_AND_TEARDROP_DOCUMENT_VERSION;
 if(shapes2d&&draft.version<CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION)draft.version=CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION;
 if(patterns&&draft.version<CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION)draft.version=CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION;
 if(rib&&draft.version<RIB_DOCUMENT_VERSION)draft.version=RIB_DOCUMENT_VERSION;
}
