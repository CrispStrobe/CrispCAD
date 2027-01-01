# Parameters & Formulas

Named parameters let you drive dimensions, sketch constraints, extrusions, transforms, exact features, and CAD Script inputs from one central table. Changing a single parameter updates every dependent feature across your model in one undoable step.

---

## 1. Quick Start

Try the ready-made examples [parametric-mounting-plate.bcad](../examples/parametric-mounting-plate.bcad) or [parametric-sketch-plate.bcad](../examples/parametric-sketch-plate.bcad): open either file, click **Parameters**, adjust `thickness` or `holeDiameter`, and click **Apply parameters**.

### Creating Parameters and Driving Properties (GUI)

1. Click **Parameters** in the top bar (or `⌘K` › `Parameters`).
2. Add a named parameter — for example, name `width`, expression `40`, unit `mm`.
3. Add derived parameters that reference earlier or later parameters — for example, `half`, expression `width / 2`, unit `mm`.
4. Use a parameter in any supported place:
   - **Direct properties:** Click **Drive a property**, choose an object and property (box width/depth/height, cylinder radius/height, sphere radius, position, rotation, or scale — including operands inside retained Booleans), enter `width`, and click **Apply**.
   - **Sketches & 3D curves:** Type `width` or `width / 2` directly into any sketch dimension, pattern count/spacing, or 3D curve distance.
   - **Exact features:** Type a parameter formula into fillet radius (including variable-radius end radius), chamfer size, shell wall thickness, extrusion depth, or offset distance.
   - **CAD Script:** Bind a script's `param` input to a model parameter using `param:<name>`.
5. To return a driven property to manual numeric entry at its current value, remove its binding and click **Apply**.

---

## 2. Expression Language Reference

Expressions are evaluated safely offline with strict unit checking (no arbitrary script execution).

### Units

| Unit | Meaning | Stored as |
| --- | --- | --- |
| `mm`, `cm`, `m`, `in` | Length | Millimetres (`mm`) |
| `deg`, `rad` | Angle | Degrees (`deg`) |
| `scalar` | Dimensionless number (counts, ratios, scale factors) | Scalar |

- Addition and subtraction require matching units: write `width + 5 mm`, not `width + 5`.
- A bare number in a typed field adopts that field's declared unit.
- Multiplication and division track dimensions automatically (`sqrt(9 mm * 9 mm)` → `9 mm`; `sin(2 mm)` is rejected as a unit mismatch).

### Operators & Functions

- **Operators:** `+`, `-`, `*`, `/`, unary `+`/`-`, parentheses `(...)`, scientific notation (`1.5e-2`).
- **Trigonometry (degrees):** `sin(a)`, `cos(a)`, `tan(a)`, `asin(x)`, `acos(x)`, `atan(x)`, `atan2(y, x)`.
- **Algebra & rounding:** `sqrt(x)`, `pow(x, y)`, `exp(x)`, `ln(x)`, `log(x)`, `abs(x)`, `floor(x)`, `ceil(x)`, `round(x)` (half away from zero), `min(a, b, …)`, `max(a, b, …)`.

#### Valid Formula Examples

```text
width / 2 + 4 mm
sin(30 deg) * 20 mm
max(2 cm, 15 mm)
floor(plateLength / pitch)
```

---

## 3. Working with Copies, Undo & Errors

- **Validation before commit:** Cycles, unknown parameter names, unit mismatches, division by zero, and out-of-range dimensions are reported before changing the model, leaving your previous valid geometry untouched.
- **One Undo step:** Applying parameter changes records a single undoable history revision.
- **Duplicate & paste:** Duplicating a driven body keeps its parameter bindings (with an explicit offset formula on `Position X`). Pasting between projects preserves formulas and automatically renames colliding parameter names.
- **Deleting bodies:** Deleting a body removes its property bindings; Undo restores them.

---

## 4. Terminal, CLI & SDK Usage

- **Terminal / CLI:**
  ```text
  param set width 60 mm
  param set clearance "0.2 mm"
  param list
  ```
- **JavaScript / TypeScript SDK (`@brickwright/cad-core`):**
  - Update the parametric design table via `session.setParametric(design)`.
  - Evaluate expressions and inspect driven fields using `evaluateParameters`, `evaluateExpression`, `drivenProperties`, and `propertyValue`.
  - When inserting a fragment from another model, pass `session.insert(fragment, offset, { mergeParameters: true })` to preserve and merge parameter namespaces cleanly.

---

## 5. Limits

| Resource | Limit |
| --- | --- |
| Named model parameters | 64 |
| Property bindings | 256 |
| Expression length / tokens / nesting depth | 1,024 chars / 512 tokens / 32 levels |
