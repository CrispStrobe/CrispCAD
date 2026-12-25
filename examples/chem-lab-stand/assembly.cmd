# SPDX-License-Identifier: BSD-3-Clause
# CrispCAD CLI batch command script for assembling and checking the
# All-PLA Chemical Laboratory Toolkit.
# Run via: node apps/cli/crispcad.mjs run <assembly.bcad> --file examples/chem-lab-stand/assembly.cmd
# Every placement uses the idempotent `place` command (safe to re-run without drifting).

# Activate Bambu Lab A1 PLA profile (all fit "Thread clearance" and fit "Dovetail play" parameters follow automatically)
printer add "Bambu Lab A1" from bambu-a1-pla

# 1. Fillable Ballast Base (flip deck-up: desk at z=0, working deck at z=26)
place "Base" at 0,0,26 rotate 180,0,0 color #2c4a6e

# 2. Recessed Ballast Cover and Flush M14x2.5 Bolts (bolt heads recessed above desk at z=0.4..3.0)
place "Base Cover" at 0,0,3 color #3c5f87
place "Base Bolt 1" at 62,36,0.4 color #d97724
place "Base Bolt 2" at 62,-36,0.4 color #d97724

# 3. Flat-Printed 220 mm Notched Upright Mast (seated in rear-center socket, V-detents facing +Y)
place "Mast 220" at -58,-8,6.5 rotate 0,-90,-90 color #4a6b8a

# 4. Universal 16-Tooth Rosette Bosshead at z=200 (rosette hub forward at x=-22, teeth facing +Y)
place "Bosshead" at -44,-13.25,200 rotate -90,0,0 color #1f7a7a

# 5. Horizontal-Printed Double-Flat M14x2.5 Thumbscrews (mast clamp + rosette lock)
place "Bosshead Mast Screw" at -58,34.5,195.2 rotate 0,0,-90 color #d97724
place "Rosette Lock Screw" at -22,20.8,195.2 rotate 0,0,-90 color #d97724

# 6. Rubber-Band V-Jaw Glassware Clamp (fixed rosette jaw + forked clevis pivot jaw + vertical PLA pivot pin)
place "Clamp Fixed Jaw" at -22,14.55,200 rotate 90,0,0 color #2b8a8a
place "Clamp Pivot Jaw" at -22,-27.45,200 rotate -90,0,0 color #3aa6a6
place "Clamp Pivot Pin" at 43.9,-6.45,211.5 rotate 0,90,0 color #d97724

# 7. Level Slotted Filtration Funnel Ring on mast at z=142 (ring centered at [+24, 0] over flask neck)
place "Funnel Ring" at -58,0,142 color #1f7a7a
place "Funnel Ring Nut" at -58,21.5,154.5 rotate 90,0,0 color #d97724
place "Funnel Ring Screw" at -58,35,149.7 rotate 0,0,-90 color #d97724

# 8. Snap-On Tubing & Dropper Guide Clip on mast at z=72
place "Tubing Clip" at -58,0,72 color #d97724

# 9. Modular 6-Tube Test-Tube Rack docked onto Base's -Y dovetail rail
place "Tube Rack Base" at 0,-97.25,0 rotate 0,0,180 color #2c4a6e
place "Tube Rack Top" at 0,-97.25,90 rotate 180,0,180 color #3c5f87

# 10. Reference Lab Glassware (Ø21 mm test tubes, 100 mL Erlenmeyer flask, 55 mm funnel; NOT printed)
place "Ref Test Tube Clamped" at 75,-6.45,72 color #b8e3f5
place "Ref Erlenmeyer Flask" at 24,0,26.2 color #b8e3f5
place "Ref Funnel" at 24,0,85 color #d6eef8
place "Ref Test Tube Racked" at 82,-93.2,9.2 color #b8e3f5

# Record model-level dimensional requirements
require size x max 256 "Base" --note "Fits Bambu Lab A1 X bed"
require size y max 256 "Base" --note "Fits Bambu Lab A1 Y bed"
require size z max 256 "Mast 220" --note "Fits Bambu Lab A1 Z / flat X bed"
require size x max 256 "Tube Rack Base" --note "Rack fits Bambu Lab A1 bed"

# Generate ordered building instructions steps
steps new --per body
