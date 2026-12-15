# Precision and workspace controls

Shift during a drag uses one-tenth pointer sensitivity. Snap increments become
one tenth of the selected move grid, 1 degree rotation (normally 15 degrees), and
0.01 scale (normally 0.1). The Fine checkbox provides this on touch devices.
Changing precision during a drag integrates travel rather than jumping back to
its origin; fine snap resolution remains until that gesture ends. Shift-click
still means multi-select: start ordinary object dragging first, then hold Shift.
Shift with an arrow key moves one tenth of the grid. Numeric input Shift-Up/Down
uses one tenth of that field's step; expression inputs retain normal text editing.

This follows [Blender's documented precision convention](https://docs.blender.org/manual/en/latest/scene_layout/object/editing/transform/control/precision.html).
Other CAD tools differ in modifier bindings. Numeric dimensions, explicit snap
settings and a visible touch option avoid making modifier knowledge mandatory.

Objects controls only the model browser. The browser has a scrolling content
area and a fixed iteration selector footer; File > History opens it when hidden.
File also contains Projects, STL import and format-based export. Edit and Combine
are icon menus with accessible names; pointer/focus outside dismisses menus.
Selection adds common actions when the top bar has room. Shape creation uses the
workplane: presets, imports, new code objects and new sketch extrusions are placed
with their lowest point at Z=0. Editing existing definitions preserves placement.

Code examples are original programs with English/German titles in the core SDK,
selected explicitly using Load example in Code an object. Loading changes only
the draft. Preview does not change history; Create/Apply commits the result. All
34 examples compile, evaluate, export and reimport as solid STL in local tests.

## Every exact result is checked

The exact kernel can return a body that is closed, valid and still wrong. Found on 2026-12-14: a pipe elbow with a ball in its corner,
joined to a body with a flange, came out 10 % too small. So STEP files, exact measures, exact features and their sources, drawings,
sections, named faces and edges, and flat patterns only ever use a body that passed this check (`packages/exact/src/cross-check.ts`).
It is part of lowering, so the editor, MCP and CLI cannot skip it.

- **Against the mesh kernel.** The same body is built a second time with the mesh kernel. Volume, box and number of separate solids must agree.
- **How far they may differ** follows from the straight sides of that mesh, not from a fixed percentage. A circle with n sides
  lacks (π − n/2 · sin(2π/n)) · r²; balls, turned bodies, arcs and lofts have such a value too. Added up over all parts of a body, that is the most any
  combination can be off (`packages/geometry/src/faceting.ts`). Where it is more than 0.2 % of the volume, the second body is
  drawn with 2 to 16 times as many sides. The boxes may differ by four times the height of one straight
  side; where they differ more, the body is drawn finer once more, and the difference has to shrink with it (a fault would stay).
- **Every join, cut and intersection:** a union holds at least its largest part and at most all of them together, a cut takes no more than its tools, a
  common part fits into every operand.
- **Fillets, chamfers, shells and drafts** have no second kernel. Their source is checked as above, their result against the most such a step can add or
  remove, against the source's box and its number of solids. What is built on top is compared using their mesh. Sheet metal checks
  each flange, fold, cut-out and flat pattern against its own formula.
- **Sheets (surfaces, document version 63)** have no twin in the mesh kernel: an open surface is no solid there. What is checked instead
  (`packages/exact/src/surfaces.ts`): every sheet passes the kernel's own checks of faces, edges and joints, and its area is that of its fine
  mesh (within 1 %); a fitted cloud of points lies within its tolerance of the surface. A **thickened** sheet must be one valid solid whose
  volume is the thickness times the mean area of the sheet and its offset as its own surface gives them (within 2 %), lies between half
  and one and a half times area × thickness, equals the volume its fine mesh encloses, and reaches no further than the thickness beyond the
  sheet. A **joined** body must enclose a volume (sheets sewn into a closed shell can read as a solid of almost no volume), have the area
  of its pieces (within 1e-6) and the volume its mesh encloses. The two sides of a **cut** must add up to the body that was cut (within
  1e-6), each must have a volume, and the side kept lies in that body's box; that body itself is checked against the mesh kernel. What is
  built on these results is compared with the mesh kernel using their display meshes, as for fillets.
- **Exact measures of such bodies** are also held against a fine mesh of the body itself: the kernel integrates rounded corners that are not
  square slightly wrong (under 0.01 % where it builds them at all).
- **Imported STEP and IGES bodies:** the kernel's volume against the volume their surface encloses, and the two boxes. A body that the
  file itself describes wrongly cannot be noticed.

A body that fails is refused by name, with a way out. Nothing is written and nothing falls back to the mesh unseen (a drawing names the
bodies it draws from their mesh, and why).

**What can still slip through:** a fault smaller than the limit. In the 717 test scripts it is below 0.002 % of the volume for half the bodies, below 0.12 % for 99 of 100, and 5 % at worst (thin-walled twisted lofts, whose sampling is fixed). A shift of the same volume inside the same box is not noticed either, and a fillet that is wrong by less than
2.5 · radius² · edge length. For sheets: a surface that is wrong where its area does not show it (a fold the same size), a
thickening off by less than 2 %, and a cut whose sides are wrong in the same amount the other way.
