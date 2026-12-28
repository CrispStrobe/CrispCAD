# Review and repair meshes

## One STL, without a project

Run from the checkout after building the packages. The direct command reads
binary and ASCII STL in millimetres. It preserves the input coordinate system,
including negative Z, and writes binary STL with normals calculated from the
output triangles. No file is uploaded.

```sh
node apps/cli/crispcad.mjs repair "part.stl" "part-fixed.stl" --report part-audit.json
node apps/cli/crispcad.mjs repair part.stl --dry-run --mode conservative
node apps/cli/crispcad.mjs repair wheel.stl bracket.stl --out repaired --min-wall 1.2
```

The last command processes one file at a time and creates
`repaired/wheel-repaired.stl` and `repaired/bracket-repaired.stl`. Use distinct
basenames. Existing files are protected, including input files. Choose new
output and report names for a second run. A dry run performs the same in-memory
export and reinspection, and writes only the JSON report if requested.

Read the JSON on stdout or in `--report`. Each item in `files` gives the
input name, elapsed milliseconds, success and write status. On a successful
read it includes `before`, `after`, `changes` and `refused`. A successful
export includes `serialized` from the exact output bytes and a sampled
`print` screen when available. Defects that remain, an open result or a
second pass that would still change the geometry prevent STL output. The
rest of a batch continues. A failed file makes the process exit nonzero.
A thin wall or an overhang is a print warning and does not block export.

The STL reader accepts files up to 16 MiB, from 4 through 83,333 triangles.
STL stores no unit information. ASCII coordinates are rounded to binary
32-bit floats on export. Two distinct indexed vertices can share a position
and become one on export. Reopening the binary result catches these changes
in topology before the file is published.

## How much shape changed?

The CLI compares the input against the reopened STL. Read `deviation.maxMm`
for the largest sampled gap in either direction. `originalToRepaired` helps
find missing details. `repairedToOriginal` reveals new material such as a
patch across a hole. Each direction includes a sample count, maximum, RMS
and, for a positive distance, a worst sample with its zero-based triangle,
position and nearest point. A missing target surface gives a null distance.

The seven probes per triangle are its corners, edge midpoints and centroid.
Identical triangles contribute seven zeros regardless of winding or order.
Each probe has equal weight, so dense areas contribute more to RMS. The
samples can miss a change between probes. Zero distance also says nothing
about winding or topology. Check the defect counts alongside these values.
The [offline benchmark](REPAIR-BENCHMARK.md) applies these checks to a
directory of files and can compare deliberately damaged parts to intact ones.

## Review a project mesh

Select one imported STL, OBJ, PLY or 3MF mesh. Choose **Repair mesh** in
the mesh bar or use **Repair mesh…** from the command palette. The palette
also works on a closed mesh. Normal project import can adjust placement
to the build plate. Use the direct command above to keep file placement.

1. Choose **Original** to see defects and **Preview** to inspect the proposed
   geometry. Select a highlighted row for orange outlines of the affected
   edges or triangles. Each kind displays at most 512 marks. The counts
   cover the entire mesh. Use **Previous** and **Next** to focus on each mark.
   **Return to view** restores the camera from before the inspection.
2. Select the operations to keep. Each opening has its own checkbox.
   Welding includes the collapsed triangles it creates. Changing the mode
   resets selections. Changing an earlier operation recalculates the rims.
3. Under **Surface deviation**, choose a direction to colour each triangle
   by its largest sampled gap and locate the worst sample. Both maps use
   the same scale, from blue at zero to red at the displayed maximum
   (minimum scale 0.001 mm). These measurements use the placed preview
   before export. Switch back to **Original** or **Preview** at any time.
4. Review the print estimates on the closed result. Change the minimum wall
   threshold to suit your process. Choose the thin spots button to locate
   sample clusters. The check uses the body's placed geometry, a 220 × 220 ×
   250 mm bed and the Printability tool's default FDM settings. It compares
   six axis directions. Sampling can miss small features and flag thin
   edges. Check the slice and supports before printing.
5. **Apply** makes one undoable edit. Partial repairs of an open reference
   can be kept for further work. **Cancel** or Escape leaves the project
   unchanged. Preview settings never enter model history.

The existing project command `repair "Mesh"` and MCP tool `cad_repair_mesh`
use standard mode. A project may retain a reference where the standalone
STL command refuses to publish a solid.

## Modes

| Mode | Weld distance | Flat patch limit | Curved patch limit | Other changes |
|---|---|---|---|---|
| `conservative` | Normal | 5% | 1% | Keeps loose pieces and avoids shell union and cutting out self-crossings |
| `standard` (default) | Normal | No area limit | 5% | Existing automatic cleanup and checked reconstruction |
| `aggressive` | 5 × normal | No area limit | 20% | Can remove fine detail or bridge gaps |

Patch limits are per opening as a share of the surface area before filling.
Normal weld distance is two millionths of the bounding box diagonal,
clamped to 0.00001–0.001 mm. The actual value is in `weldMm`.

## Reading the counts

- `openEdges` have one incident triangle. `nonManifoldEdges` have more
  than two. `flippedEdges` have exactly two using the same direction.
- `planarHoles` and `nonPlanarHoles` count simple boundary loops.
  `irregularBoundaries` counts open or branching components without a
  unique rim. `shells` includes the first edge-connected component.
- `inconsistentFaces` counts local winding corrections on orientable
  patches. A whole shell may still need reversing. STL `storedNormals`
  separately counts normals opposed to triangle winding and zero or
  missing normals. Imported projects retain winding, not STL facet normals.
- `duplicateFaces` counts **every** member of each coincident group,
  irrespective of order. `oppositePairs` counts pairs facing opposite ways.
  `degenerateTriangles` counts zero area. `sliverTriangles` have positive
  area and altitude no greater than the weld distance. Findings can
  overlap. Two opposite slivers can account for two duplicate faces,
  two slivers and one non-manifold edge, and require removing just two
  triangles.
