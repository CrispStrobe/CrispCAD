# STL repair benchmark

Build the packages with `npm run build:packages`, then run the benchmark from
the checkout.

```sh
node scripts/benchmark-mesh-repair.mjs
node scripts/benchmark-mesh-repair.mjs --quick --defects --slice --json quick-repair.json
node scripts/benchmark-mesh-repair.mjs --dir "/path/to/stls" --mode conservative --json -
```

The default corpus contains 185 STL derivatives already in
[`library/meshes/ldraw`](../library/meshes/ldraw). Their source files, authors
and licensing evidence are recorded in the [editor manifest](../library/ldraw-editor-manifest.json)
and [reviewed batch manifest](../library/ldraw-reviewed-batch-manifest.json).
These parts exercise real model geometry and provide a control for damage
introduced during repair. An external directory lets you measure your own
damaged meshes. The script reads regular STL files directly in the directory.
It uses the same binary and ASCII STL reader as standalone repair and treats
coordinates as millimetres. It works offline and keeps repaired meshes in memory.

Files are sorted by filename and processed one at a time. `--quick` selects
six evenly spaced positions in that order, including both endpoints, or uses
all the files in a smaller directory. `--defects` injects three separate
defects into every STL that passes the original round trip without repair
changes. It removes, duplicates or flips the largest triangle by area,
breaking ties by input order. The untouched geometry is the reference for
those synthetic cases. The report records the selected triangle index,
starting at zero, and hashes the original file bytes.

A successful round trip requires a solid repair with no refusals. The binary
STL must reopen closed with valid normals, require no further repair and
produce identical bytes on re-export. `stl-edge-touching` records a distinct
outcome. The indexed repair can separate shells that meet along an edge, and
STL reunites their coincident coordinates. This outcome requires that the
second pass only separates touching edges, ends solid without refusals and
re-exports identical bytes. Remaining defects and proposed changes appear
under `reinspection`, with failures from earlier steps in their own fields.

The JSON includes signed bounding-box and volume deltas for the repair and
the STL round trip. Volume drift is null when closed reference volume or
accepted output volume is unavailable. The raw defect counts still include
the reader's signed triangle volume, which can be misleading on open or
overlapping meshes. The surface deviation compares triangle vertices, edge
midpoints and centroids to the nearest point on the other surface in both
directions. The report gives the sampled maximum and directional RMS
distances in millimetres. The sample can miss deviations between points.

`--slice` runs the built-in FDM slicer on the accepted round-trip STL with
0.2 mm layers, including the first layer, with skirt and brim disabled. The
report records generated layers, extrusion length, bed fit and warnings.
The settings and the slicer engine are included in the report.

Per-case timings distinguish repair, STL reinspection, surface deviation and
slicing. Memory snapshots record process RSS, heap and external memory in
bytes before and after each case that reaches repair. The process peak RSS in KiB includes startup,
the runtime and retained report data. Timings and memory vary across runs.
JSON reports separate file outcomes from invocation errors. A completed
benchmark exits zero even with failed cases. Directory and report errors exit
nonzero. `--json -` prints only JSON. A report file requires a new path.

## Interpreting a run

Read `summary.statuses` and `summary.sliceStatuses` separately. A watertight
mesh may have no model paths at the configured line width. The built-in
slicer refuses to emit a job consisting of only a skirt or brim. The
benchmark reports these cases as `empty` with the line width and warning.
Try another orientation or check the wall design before printing.
A generated path does not prove that every feature survived slicing.

In the 185-file standard-mode run on 2026-12-28, 183 files were unchanged
on the first pass. The other two, `7930.stl` and `98369.stl`, needed a
shell union. Both lost internal surfaces. Their original-to-repair sampled
maxima were 0.80 and 1.24 mm, while the reverse maxima were below 0.000001 mm.
The two directions help distinguish this pattern from a large new patch.
Volume drift is unavailable for those overlapping input shells.

All 549 injected cases matched the original bounds. Duplicate and flipped
faces had zero sampled surface deviation after repair. The largest sampled
gap after replacing a missing face was below 0.000001 mm. These figures
describe this corpus and damage to one triangle at a time. They cannot
predict how well a large missing section will be reconstructed.
