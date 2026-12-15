# Change an earlier step (P19): design, before any code

Written 2026-12-15. No code exists yet for anything below; this says what "go back to here" and "insert before" mean in our
model, so that the build can be judged against it. Ideas only from public documentation of other apps; nothing copied.

## What a step is in our model

We keep a graph of construction nodes, not a sequence (`packages/core/src/document.ts`, `constructionInputs`):

- **Leaves** make geometry from nothing: box, cylinder, sphere, extrusion, revolution, CAD Script, imported exact body, mesh.
- **Wrappers** take one body and change it: exact features (fillet, chamfer, shell, draft, sheet metal, face sketch, surface
  operations; `source`, sometimes `others`), mirror, pattern, split (`source`).
- **Booleans** join several bodies (`inputs`).
- A top-level body is a root. Linked instances (version 51) reuse another body's subtree.

So every body is a tree whose trunk, read from the root down through `source` (and the first input of a Boolean), is the only
sequence there is: *the steps of the body*. A Boolean is a step whose other inputs are branches with steps of their own.
Faces are named where they are made (`<leaf>:g…`, `<feature>:g(…)`), and edges by their two faces, so a step above can name
geometry from any step below it.

## "Go back to here"

**Meaning.** Tapping a step of a body and choosing *Go back to here* shows that body as it is right after that step. The steps
above it are listed greyed under "After this point", are not evaluated, and their faces cannot be picked. Other bodies stay
as they are. It is a **view state, never saved** (P33): reopening a project, Undo, another device or an agent always sees the
whole model. There is one such point at a time.

**While back.** Every tool works as usual on the body as shown: changing the step itself (its tool opens with its values),
changing a step below it, or adding a step, which then goes **directly above the point** (see "Insert before" below: adding
while back at step S inserts before S's former parent). Each change is one Undo step, as today.

**Leaving** (*Back to the end*, Escape with nothing else open, or the last step chosen) evaluates the steps above again, as
any upstream edit does today. A step above that built before and no longer builds is named at its place:
"Fillet of Block no longer builds: its edge Block top / Block side 2 is gone." Two ways out: *Undo the change* (the default;
the model returns to before the change, one Undo) or *Keep and fix* (the step stays marked as out of date, as a stale
exact feature is today, and its tool opens). A rule for edges that now finds another number asks as in P15 part two. The
point is never left silently with a broken step.

**Commands.** `rollback <step>` and `rollback end` in the editor's terminal (view commands; refused headless like other
view commands). Agents do not need the view state: they read and change any step directly, and `measure`, `edges`, `faces`
and pictures take `--at <step>` to look at the body as it is after that step, read-only.

## "Insert before"

**Meaning.** *Insert before* on step S puts a new step N between S and what S is built on: N takes S's input (`source`, or the
Boolean input S stood on), and S takes N as its input. One graph splice, one Undo step, no new saved fields, so **no new
document version**. Inserting before a leaf wraps the leaf. In a Boolean the user picks which input.

**Names.** Everything above N keeps naming faces of the steps below by their stable names. N can still break those names: a
fillet inserted below a chamfer may round away an edge the chamfer uses, or split a face. The insert is therefore tried on a
copy first, as delete is since P17: the steps above are rebuilt on the copy and compared. Steps that would fail are named
before anything changes ("Chamfer of Block would lose 2 of its 4 edges"), with *Insert anyway* (they become out of date,
with their tools as the way out) or *Cancel*. A rule for edges is offered take or keep as in P15 part two.

**Commands.** Every command that adds a wrapper takes `--before <step>`: `fillet 2 "Block" edges … --before "Chamfer of
Block"`. Same text for terminal, MCP (`cad_run_commands`) and CLI; the refusal lists the steps that would fail and is
overridden only by `--anyway`.

## What stays out

- No global timeline across bodies, no reordering of existing steps (a move is a remove plus an insert; if wanted later it
  is built from these two, with the same trial on a copy).
- No saved rollback point, no "suppress everything above" stored in the file (suppressing a step is a separate, existing
  assembly feature).
- Linked instances: a change below the point also changes every linked copy; the panel says so with P17's dependents
  sentence ("also changes 2 linked copies") before the first change, not after.

## Build order and done-when

1. **Steps of a body** in the tree: the trunk as a numbered list, branches indented; tap opens the step's tool (exists for
   exact features). Done when a body with a Boolean shows trunk and branch on chromium and ipad.
2. **Go back to here** as above, with *Back to the end* and the two ways out. Done when a pocket can be moved under an
   existing fillet by mouse, finger and keyboard, and a change that breaks the fillet is undone with its name shown.
3. **Insert before** with the trial on a copy, `--before` and `--anyway`. Done when a fillet inserted below a chamfer works
   by the editor and by `cad_run_commands`, and an insert that would break the chamfer is named before anything changes.
