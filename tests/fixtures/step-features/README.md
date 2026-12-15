# STEP feature recognition fixtures (P36)

- `lab-plate.step`: the plate of the kernel lab's "STEP to editable feature tree" demo (80 × 50 × 10 mm,
  R5 vertical corners, 4 × Ø6.6 mm through holes), authored in the lab as `original.kcad.ts` and exported to
  STEP there. Source: CrispStrobe/crispcad-kernel-lab, `docs/demos/step-to-features/source.step`, commit
  94c92af62d41d179c782c733f5c8eda726c545ec (MIT, kernelCAD contributors). SHA-256
  `6e61c59d106b9d77196d3b533f29233bcd29ef723310c63b2d60d62f8156f024`.

The other parts in `tests/step-features.test.ts` are written by the exact kernel inside the test, or built in
CrispCAD and exported (our own round trip); they are not stored here.
