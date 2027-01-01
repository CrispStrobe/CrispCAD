# 3D Printing, Fits, Joints & Slicing

CrispCAD takes parts straight from CAD to your 3D printer — with calibrated printer profiles, printable joints, bed splitting, printability checks, filament/time estimates, G-code slicing, and direct Bambu Lab LAN printing.

---

## 1. Printer Profiles & Calibrated Fits

Different printers and filaments shrink and expand slightly differently. Instead of hardcoding clearances into every part, choose a **Printer Profile** and reference fits by name in [CAD Script](CODE-MODE.md):

```cad
param stud: mm = 4.9 fit "Brick stud";
param gap: mm = 0.2 fit "Thread clearance";
```

When a printer profile is active, CrispCAD automatically applies that profile's calibrated values. Switch printers or materials and every fit-bound part updates together.

### Managing Profiles & Fits in the Terminal

```text
printer list                         # show available printer profiles
printer use "Bambu Lab A1"           # activate a profile
printer fits                         # list named fits and current values
printer pick snap-fit 0.25           # store your measured snap-fit clearance (mm)
printer pick twist-lock 0.20
printer pick print-in-place 0.30
printer pick dovetail 0.20
```

Common built-in fit names include `Brick stud`, `Brick socket`, `Brick pin hole`, `M3 loose`, `608 bearing press fit`, `3 mm dowel pin`, `Thread clearance`, `Snap fit play`, `Twist lock play`, `Print-in-place gap`, and `Dovetail play`.

---

## 2. Designing Printable Joints

CrispCAD includes parametric joint generators tuned for FDM printing — **Snap fit**, **Twist lock** (with detent), **Print-in-place hinge**, **Dovetail**, **Finger joint**, and **Half-lap**:

- **GUI:** Select two meeting bodies (or a split body) and choose **Joint** from the toolbar or command palette (`⌘K` → `joint`).
- **Terminal / CLI:**
  ```text
  joint add dovetail "LeftHalf" "RightHalf"
  joint add snap-fit "Base" "Lid"
  joint remove "Base"
  ```
- **Calibration tip:** Print a small clearance test coupon in your target filament (PLA, PETG, etc.) and record the tightest smooth value with `printer pick <fit> <mm>`.

---

## 3. Pre-Print Checks & Bed Preparation

1. **Repair imported meshes (if needed):** Select an imported STL/OBJ/3MF mesh and click **Repair mesh** to close holes and fix non-manifold edges. See [Mesh Repair Guide](MESH-REPAIR.md).
2. **Check Printability:** Click **Printability** (or run `printability`) to inspect overhangs, thin walls, and build-plate fit.
3. **Lay Flat:** Select a body and click **Lay flat** to orient its best flat face onto `Z = 0`.
4. **Split for Bed:** If a part exceeds your build volume, split it along X, Y, or Z with optional alignment pins or printed joints.
5. **Estimate Weight & Time:** Click **Slice & Print** (or run `estimate`) to inspect estimated filament weight and print duration before slicing. *(Note: estimates reflect walls, top/bottom, and infill; supports, brims, and purge towers add extra filament.)*

---

## 4. Slicing & Sending to a Bambu Lab Printer (LAN)

### In the macOS and iPad Apps

1. Open **Slice & Print**, choose your **Bambu Lab** preset and print settings (layer height, walls, infill, supports, temperatures), and slice the model.
2. Click **Send to LAN printer › Bambu Lab (LAN)**.
3. Enter your printer's local IP address and **LAN Access Code** (shown on the printer's network screen). The access code is never saved to disk or command history.
4. CrispCAD uploads a `.gcode.3mf` package (G-code, thumbnail, estimated time, and weight) over encrypted FTPS (port 990) and verifies the stored file size.
   - To start the print directly from CrispCAD on newer Bambu firmware, enable **LAN Only Mode + Developer Mode** on the printer. Otherwise, upload the file and start it from the printer's touchscreen.
   - CrispCAD checks printer status first and refuses to overwrite or start a job while another print is running.

*(Web browsers cannot open raw FTPS/MQTT connections; in the browser app, download `.gcode.3mf`, `.3mf`, or `.stl` and open it in Bambu Studio or your preferred slicer.)*

### From the Command Line (CLI)

Slice any `.bcad` project to G-code or send directly to a Bambu Lab printer on your LAN:

```bash
# Slice to local G-code
node apps/cli/crispcad.mjs slice part.bcad part.gcode \
  --printer "Bambu Lab A1" --layer 0.2 --walls 3 --infill 20 --nozzle-temp 210 --bed-temp 60

# Upload .gcode.3mf to a Bambu Lab printer (does not start printing automatically)
node apps/cli/crispcad.mjs print part.bcad 192.168.1.50 --code-file ~/.bambu-code

# Upload and immediately start printing (make sure the build plate is clear first!)
node apps/cli/crispcad.mjs print part.bcad 192.168.1.50 --code-file ~/.bambu-code --start
```

You can provide the LAN access code interactively, via `--code-file <path>`, or via the `BAMBU_ACCESS_CODE` environment variable.

---

## 5. Example Printable Project

Try [examples/uno-r3-brick-case/](../examples/uno-r3-brick-case/) for a complete snap-fit enclosure using calibrated stud/socket fits, or [examples/scout-tt-rover/](../examples/scout-tt-rover/) for a multi-part printable PLA kit.

*LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize or endorse this project.*
