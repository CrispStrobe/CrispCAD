#!/usr/bin/env bash
# SPDX-License-Identifier: BSD-3-Clause
# Fully CLI-scripted build, strict printability & interference verification,
# build-plate auto-nesting, STL ZIP packaging, render, BOM, and instructions
# pipeline for the All-PLA Chemical Laboratory Toolkit.
#
# Usage:
#   npm run build:packages && bash examples/chem-lab-stand/build.sh [output-dir]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
KIT_DIR="$ROOT/examples/chem-lab-stand"
OUT="${1:-$ROOT/output/chem-lab-stand}"
CLI="$ROOT/apps/cli/crispcad.mjs"

mkdir -p "$OUT/stl" "$OUT/3mf" "$OUT/plates" "$OUT/renders" "$OUT/checks"

echo "==> 1. Generating Bambu Lab A1 Thread-Clearance Calibration Coupon"
COUPON_BCAD="$OUT/thread-clearance-coupon.bcad"
rm -f "$COUPON_BCAD"
node "$CLI" run "$COUPON_BCAD" \
  'printer add "Bambu Lab A1" from bambu-a1-pla' \
  'printer coupon "Thread clearance"' >/dev/null
node "$CLI" stl "$COUPON_BCAD" "$OUT/stl/coupon-thread-clearance.stl" >/dev/null
node "$CLI" 3mf "$COUPON_BCAD" "$OUT/3mf/coupon-thread-clearance.3mf" >/dev/null
node "$CLI" printability "$COUPON_BCAD" --bed 256,256,256 --nozzle 0.4 --strict > "$OUT/checks/coupon-printability.json"

echo "==> 2. Batch-Importing & Strict-Screening Every Printable PLA Part (Bambu Lab A1: 256x256x256 mm, 0.4 mm nozzle)"
PRINT_BCAD="$OUT/chem-lab-print-kit.bcad"
rm -f "$PRINT_BCAD"
node "$CLI" run "$PRINT_BCAD" 'printer add "Bambu Lab A1" from bambu-a1-pla' >/dev/null

# Import all 19 unique printable parts in one geometry validation pass.
node "$CLI" import "$PRINT_BCAD" --manifest - >/dev/null <<EOF
[
  {"file": "$KIT_DIR/parts/base.cadcode", "name": "Base"},
  {"file": "$KIT_DIR/parts/base-cover.cadcode", "name": "Base Cover"},
  {"file": "$KIT_DIR/parts/base-bolt.cadcode", "name": "Base Bolt"},
  {"file": "$KIT_DIR/parts/mast.cadcode", "name": "Mast 220"},
  {"file": "$KIT_DIR/parts/mast.cadcode", "name": "Cross Arm 140", "params": {"length": "140"}},
  {"file": "$KIT_DIR/parts/mast-coupler.cadcode", "name": "Mast Coupler"},
  {"file": "$KIT_DIR/parts/bosshead.cadcode", "name": "Bosshead"},
  {"file": "$KIT_DIR/parts/thumbscrew.cadcode", "name": "Thumbscrew 26"},
  {"file": "$KIT_DIR/parts/thumbscrew.cadcode", "name": "Thumbscrew 34", "params": {"shaft_length": "34"}},
  {"file": "$KIT_DIR/parts/wing-nut.cadcode", "name": "Wing Nut"},
  {"file": "$KIT_DIR/parts/captive-nut.cadcode", "name": "Captive Nut"},
  {"file": "$KIT_DIR/parts/clamp-fixed-jaw.cadcode", "name": "Clamp Fixed Jaw"},
  {"file": "$KIT_DIR/parts/clamp-pivot-jaw.cadcode", "name": "Clamp Pivot Jaw"},
  {"file": "$KIT_DIR/parts/clamp-pin.cadcode", "name": "Clamp Pivot Pin"},
  {"file": "$KIT_DIR/parts/funnel-ring.cadcode", "name": "Funnel Ring"},
  {"file": "$KIT_DIR/parts/tube-rack-base.cadcode", "name": "Tube Rack Base"},
  {"file": "$KIT_DIR/parts/tube-rack-top.cadcode", "name": "Tube Rack Top"},
  {"file": "$KIT_DIR/parts/tubing-clip.cadcode", "name": "Tubing Clip"},
  {"file": "$KIT_DIR/parts/desk-clamp.cadcode", "name": "Desk Clamp"}
]
EOF
node "$CLI" printability "$PRINT_BCAD" --bed 256,256,256 --nozzle 0.4 --strict > "$OUT/checks/all-parts-printability.json"

echo "==> 3. Exporting Per-Part STLs, Per-Part 3MFs, and Single STL ZIP Bundle (0.25 mm elephant's-foot bevel)"
node "$CLI" stl "$PRINT_BCAD" "$OUT/stl" --per-object --first-layer-bevel 0.25 > "$OUT/checks/stl-manifest.json"
node "$CLI" 3mf "$PRINT_BCAD" "$OUT/3mf" --per-object --first-layer-bevel 0.25 > "$OUT/checks/3mf-manifest.json"

STL_ZIP="$OUT/chem-lab-stand-stl.zip"
rm -f "$STL_ZIP"
python3 - "$OUT/stl" "$STL_ZIP" <<'PY'
import os, sys, zipfile
stl_dir, zip_path = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for name in sorted(os.listdir(stl_dir)):
        if name.endswith(".stl"):
            zf.write(os.path.join(stl_dir, name), arcname=name)
PY

echo "==> 4. Auto-Nesting Build Plates for Bambu Lab A1 (256x256 mm) & Exporting Ready-to-Slice 3MF Plates"
PLATES_BCAD="$OUT/chem-lab-plates.bcad"
cp "$PRINT_BCAD" "$PLATES_BCAD"
node "$CLI" arrange "$PLATES_BCAD" --bed 256,256 --gap 4 --margin 4 --export-3mf "$OUT/plates" --first-layer-bevel 0.25 > "$OUT/checks/arrange-plates.json"
node "$CLI" interference "$PLATES_BCAD" --min-volume 0.01 --strict > "$OUT/checks/plates-interference.json"
node "$CLI" render "$PLATES_BCAD" "$OUT/renders/plates.png" --views top --size 1024 > "$OUT/checks/plates-render.json"

echo "==> 5. Assembling Complete Lab Stand + Standard Reference Glassware"
ASM_BCAD="$OUT/chem-lab-stand-assembly.bcad"
rm -f "$ASM_BCAD"

node "$CLI" import "$ASM_BCAD" --manifest - >/dev/null <<EOF
[
  {"file": "$KIT_DIR/parts/base.cadcode", "name": "Base"},
  {"file": "$KIT_DIR/parts/base-cover.cadcode", "name": "Base Cover"},
  {"file": "$KIT_DIR/parts/base-bolt.cadcode", "name": "Base Bolt 1"},
  {"file": "$KIT_DIR/parts/base-bolt.cadcode", "name": "Base Bolt 2"},
  {"file": "$KIT_DIR/parts/mast.cadcode", "name": "Mast 220"},
  {"file": "$KIT_DIR/parts/bosshead.cadcode", "name": "Bosshead"},
  {"file": "$KIT_DIR/parts/thumbscrew.cadcode", "name": "Bosshead Mast Screw"},
  {"file": "$KIT_DIR/parts/thumbscrew.cadcode", "name": "Rosette Lock Screw"},
  {"file": "$KIT_DIR/parts/clamp-fixed-jaw.cadcode", "name": "Clamp Fixed Jaw"},
  {"file": "$KIT_DIR/parts/clamp-pivot-jaw.cadcode", "name": "Clamp Pivot Jaw"},
  {"file": "$KIT_DIR/parts/clamp-pin.cadcode", "name": "Clamp Pivot Pin"},
  {"file": "$KIT_DIR/parts/funnel-ring.cadcode", "name": "Funnel Ring"},
  {"file": "$KIT_DIR/parts/captive-nut.cadcode", "name": "Funnel Ring Nut"},
  {"file": "$KIT_DIR/parts/thumbscrew.cadcode", "name": "Funnel Ring Screw"},
  {"file": "$KIT_DIR/parts/tubing-clip.cadcode", "name": "Tubing Clip"},
  {"file": "$KIT_DIR/parts/tube-rack-base.cadcode", "name": "Tube Rack Base"},
  {"file": "$KIT_DIR/parts/tube-rack-top.cadcode", "name": "Tube Rack Top"},
  {"file": "$KIT_DIR/reference/test-tube.cadcode", "name": "Ref Test Tube Clamped"},
  {"file": "$KIT_DIR/reference/erlenmeyer-flask.cadcode", "name": "Ref Erlenmeyer Flask"},
  {"file": "$KIT_DIR/reference/filtration-funnel.cadcode", "name": "Ref Funnel"},
  {"file": "$KIT_DIR/reference/test-tube.cadcode", "name": "Ref Test Tube Racked"}
]
EOF

node "$CLI" run "$ASM_BCAD" --file "$KIT_DIR/assembly.cmd" > "$OUT/checks/assembly-run.json"

echo "==> 6. Running Strict Interference Check, BOM, Building Instructions PDF, and Multi-View Renders"
node "$CLI" interference "$ASM_BCAD" --min-volume 0.5 --strict > "$OUT/checks/assembly-interference.json"
node "$CLI" bom "$ASM_BCAD" --csv "$OUT/chem-lab-bom.csv" > "$OUT/checks/bom.json"
node "$CLI" render "$ASM_BCAD" "$OUT/renders/assembly.png" --views iso,front,right,top --size 1024 > "$OUT/checks/render.json"
node "$CLI" instructions "$ASM_BCAD" "$OUT/chem-lab-stand-instructions.pdf" --title "All-PLA Chemical Lab Stand" --paper a4 --per-page 2 > "$OUT/checks/instructions.json"

echo "==> Done! Output written to: $OUT"
echo "    STL bundle: $STL_ZIP"
