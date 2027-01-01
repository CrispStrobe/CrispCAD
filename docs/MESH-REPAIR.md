# Inspecting & Repairing Meshes (STL, OBJ, PLY, 3MF)

Downloaded or scanned triangle meshes often have holes, flipped normals, duplicate faces, or non-manifold edges that cause slicers and CAD operations to fail. CrispCAD includes an interactive visual mesh repair tool in the editor and a strict batch repair workflow on the command line.

---

## 1. Repairing a Mesh in the Editor (GUI)

1. Select any imported `STL`, `OBJ`, `PLY`, or `3MF` mesh body.
2. Click **Repair mesh** in the action bar (or run **Repair mesh…** from the command palette `⌘K`).
3. **Inspect defects:** Switch between **Original** and **Preview**. Click any defect row (open edges, holes, flipped normals, non-manifold edges, duplicates) to highlight affected geometry in orange and step through marks with **Previous / Next**. Click **Return to view** to restore your previous camera angle.
4. **Choose repair mode & openings:** Select `Conservative`, `Standard` (default), or `Aggressive`, and check or uncheck individual hole patches or operations to keep.
5. **Check surface deviation:** Turn on **Surface deviation** to color each triangle from blue (`0 mm`) to red (max gap) and jump to the worst deviation sample.
6. **Review print readiness:** Adjust the minimum wall threshold to highlight thin spots on the repaired solid.
7. Click **Apply** to save the repaired mesh in one undoable step (or **Cancel** / `Esc` to leave the model unchanged).

### Terminal & MCP Shortcuts

- **Terminal:** `repair "MeshName"` (runs standard mode in one undo step).
- **MCP:** `cad_repair_mesh`.

---

## 2. Standalone STL Repair on the Command Line (CLI)

Repair STL files directly without creating a project — preserving the original coordinate system (including negative Z) and writing verified binary STL output:

```bash
# Repair a single STL and save a JSON audit report
node apps/cli/crispcad.mjs repair "part.stl" "part-fixed.stl" --report part-audit.json

# Inspect defects without writing an output file
node apps/cli/crispcad.mjs repair part.stl --dry-run --mode conservative

# Batch-repair multiple STLs into a folder with a 1.2 mm thin-wall check
node apps/cli/crispcad.mjs repair wheel.stl bracket.stl --out repaired --min-wall 1.2
```

- Existing files are never overwritten; pick a fresh output path for reruns.
- Before writing output, CrispCAD reopens the exported binary STL in memory to verify that 32-bit float rounding did not introduce new defects, holes, or topology changes. If defects remain, no broken STL is written and the CLI exits nonzero.
- **Limits:** Binary or ASCII STL up to 16 MiB and 4–83,333 triangles (assumed in millimetres).

---

## 3. Repair Modes

| Mode | Weld Tolerance | Max Flat Patch | Max Curved Patch | Behavior |
| --- | --- | --- | --- | --- |
| `conservative` | Normal (`2e-6 × diagonal`, clamped `0.00001–0.001 mm`) | 5% of area | 1% of area | Keeps loose components; avoids shell union and self-intersection cuts. |
| `standard` *(default)* | Normal | Unlimited | 5% of area | Automatic cleanup, hole patching, and checked watertight reconstruction. |
| `aggressive` | 5× normal | Unlimited | 20% of area | Bridges larger gaps; inspect surface deviation before accepting fine-detail parts. |

---

## 4. Understanding Audit Reports & Defect Counts

Each JSON audit report includes `before`, `after`, `changes`, `refused`, `deviation`, and a `print` summary:

- **Surface Deviation (`deviation.maxMm`):** Compares 7 probes per triangle (3 corners, 3 edge midpoints, centroid) in both directions:
  - `originalToRepaired`: highlights any original detail that was lost.
  - `repairedToOriginal`: highlights newly added material (such as hole patches).
- **Topology Defect Counts:**
  - `openEdges`: edges belonging to only 1 triangle (boundary of a hole).
  - `nonManifoldEdges`: edges shared by 3 or more triangles.
  - `flippedEdges` / `inconsistentFaces`: neighboring triangles wound in opposite directions.
  - `planarHoles` / `nonPlanarHoles`: simple closed boundary loops.
  - `irregularBoundaries`: branching or open rims without a single clean loop.
  - `duplicateFaces` / `oppositePairs`: coincident triangles (facing the same or opposite directions).
  - `degenerateTriangles` / `sliverTriangles`: zero-area or razor-thin triangles smaller than the weld tolerance.
