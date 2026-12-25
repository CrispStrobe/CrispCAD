# 2. Rounding, Beveling, Hollowing & Holes

## Rounding Edges (Fillet)

![Rounded box with exact B-rep fillets and Properties readout](images/02-rounded-body.png)

- **GUI (1-click):**
  1. Click any solid body (primitive, sketch extrusion, CAD Script body, or STEP/IGES/FreeCAD B-rep).
  2. Click **Round** in the **action bar** (icons at the left of the view) (or press `⌘K` → type `fillet` or `round`).
  3. Click individual edges or a whole face to pick what to round (or leave all edges selected), drag the 3D radius arrow or type the radius in mm, and press **Enter** / **Apply**.
  4. For a **variable-radius fillet**, expand the **More** options in the Round panel, switch **Radius** to **Variable radius**, and enter the **End radius (mm)** (supports numbers or parameter formulas).
  5. To edit later, select the filleted body and click **Change rounding** in **Properties**.
- **Terminal / CLI:**
  ```text
  edges "Housing"                          # list numbered B-rep edges
  fillet 3 "Housing"                       # round all edges by 3 mm
  fillet 2 "Housing" edges 1 2 3 4         # round specific edges
  fillet 2 "Housing" --face top            # round edges around the top face
  fillet 1 "Housing" --face top --end 4    # variable-radius fillet tapering 1 mm → 4 mm
  fillet 2 "Housing" group around top      # parametric rule: follows top face after edits
  ```
- **CAD Script:** `fillet(2, box(30, 20, 15), "top")` for constant radius, or `fillet([1, 4], box(30, 20, 15), 0)` (or `[0, 2]`) for a variable-radius fillet on specific edge indices.
- **MCP:** `cad_exact_feature` with `operation: "fillet"`, `size: 3`, and optional `edges` or `face`.

## Beveling (Chamfer) & Hollowing (Shell)

![Hollowed and beveled enclosure built with Shell and Chamfer](images/03-bevel-and-hollow.png)

- **GUI:** Select a solid body → click **Bevel** (chamfer) or **Hollow** (shell) in the **action bar** (icons at the left of the view). For **Hollow**, click one or more faces to leave open (e.g., the top face of an enclosure), drag or type wall thickness in mm, and apply.
- **Edge numbers:** While **Round** or **Bevel** is open, every visible edge carries a number, the same one as in the list under **More**. Chosen edges appear by number in the panel; click one there to take it off.
- **Terminal / CLI:**
  ```text
  chamfer 1.5 "Housing" --face top
  shell 2 "Housing" --open top
  draft 3 "Housing" --pull 0,0,1
  ```

## Moving a Hole, a Pocket or a Boss

- **GUI:** Tap the body, then a wall or the floor of the hole → **Move** in the bar. All of it is chosen. Pull the arrow; **X**, **Y** and **Z** each keep their own distance. Along the hole it gets deeper or shallower. Type a **Turn** to tilt it. *Only the tapped face* moves one step of a stepped hole.
- **Terminal / CLI:** `faces` lists the names of the faces.
  ```text
  move-faces "Housing" --face <name> --whole --by 12,0,0
  move-faces "Housing" --face <name> --whole --turn 20 --about x
  ```
- With a rounded foot or rim it can only move along its face. Take the rounding off first to raise or tilt it.

## Letting a Face End at Another One

- **GUI:** Tap the body, then a flat face → **Replace face**, then tap the face where it shall end. The arrow goes further, or less far.
- **Terminal / CLI:** `replace-face "Housing" --face top --to <name> --beyond 2`

## Raising a Face to a Dome

- **GUI:** Tap the body, then a flat face → **Dome**, and pull the arrow up, or down for a hollow.
- **Terminal / CLI:** `dome 5 "Housing" --face top`
- It works on round faces and on faces with three to eight straight sides whose corners all point outward.

## Splitting a Face

- **GUI:** Tap the body, then the face → **Split face**, then tap a flat face beside it. The arrow moves the line. Then pull, colour or dome one piece alone.
- **Along a sketch:** **Sketch here**, draw a closed shape, then choose **Split the face**.
- **Terminal / CLI:** `split-face "Housing" --face top --by right --distance 20` or `face-sketch split "Housing" --face top --circle 16`

## Standard Screw Holes & ISO Fasteners

- **GUI:** Select a solid body → click **Hole** in the action bar (or tap a flat face → **Hole**). Choose thread (`M2`–`M20`), style (`clearance`, `counterbore`, `countersink`, `tapped`, `heat-set`), and depth. Click **Fasten this hole** in **Properties** to insert matching ISO screws, washers, nuts, or heat-set inserts.
- **Terminal / CLI:**
  ```text
  hole M3 counterbore "Housing" --at 0,0,20 --depth 12
  fasten "Housing"
  ```

## Screw Threads & Springs

- **GUI:** Open the fastening menu (or `⌘K`) → **Screw thread**. Choose **On a rod** or **In a hole**, the size (`M2`–`M20` with coarse or fine pitch, or your own diameter and pitch), the length and the winding. **Pick on a face** places it where you tap; **Cut body** puts the thread into that body. **Gap for printing** keeps every face that far from the ideal thread: with 0.1 mm on the bolt and on the nut they are 0.2 mm apart. **Spring** in the same menu winds a round or flat wire, straight or tapered.
- **Terminal / CLI:**
  ```text
  thread M8 20 gap 0.1
  thread M8x1 through 10 gap 0.1 at 0,0,5 in "Housing"
  coil 10 wire 2 turns 6 pitch 4 end 6 --name Spring
  ```
- Sizes stay parameters of the new body. For a bolt with a head, place the head and join the two. Threads below about M5 rarely print well; a heat-set insert or a tapped hole is better there.

## Rounding imported meshes and library parts

A closed triangle mesh (`.stl`, `.obj`, `.ply`, `.3mf`, or a part of the shape library such as **Dovetail**) is an exact solid of its flat faces: triangles in one plane count as one face, and **Round**, **Bevel**, **Hollow**, **Hole** and **STEP** export work on its edges. Bodies turned about an axis (washer, tube, cone, vase) and straight layers with round holes are recognised, so a rim is one circular edge. In straight layers, arcs and smooth free curves count as one side each (teardrop, heart, crescent, gear, lettering), so a round runs along the whole outline. Other curved surfaces stay as flat as their facets.

A project that already has a round, a mate or a drawing on such a part keeps the flat sides it was made with, so the edges you chose stay the same ones. New copies are smooth.

A grey button says in its tooltip why the body cannot take it:

- The mesh is **not closed**, or faces meet in more than one place: use **Repair mesh** (offered only for such meshes).
- It is joined from parts with **many small faces that run through each other**, as a **Knurl** grip from an older project is. A new one works, but takes 10 to 20 seconds.
- It has **more than 2,048 flat faces** (scans, for example). Screws, threads, springs and bent tubes from the shape library work. So does a **QR** code. A round or bevel on the end of a thread is turned, as on a lathe: its size counts from the crest, in a threaded hole from the bore outwards.

### Converting a flat-extruded mesh (like "Star component 1") to an exact solid

If your imported mesh is a flat Z-extrusion (such as an extruded star, logo, or 2D bracket):
- **GUI:** Click the mesh → click **Convert to solid** (offered only for straight Z-extrusions) in the action bar (one Undo step). It becomes an editable sketch + extrusion solid, and **Round**, **Bevel**, **Hollow**, **Hole**, and **STEP** export immediately work on it.
- **Terminal / CLI:**
  ```text
  convert-solid "Star component 1"
  fillet 1 "Star component 1" --face top
  ```
