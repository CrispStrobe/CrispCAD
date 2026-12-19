# Multibody Dynamics (MBD) Preprocessor Workflow (PLAN.md P43)

Clean-room roadmap for turning CrispCAD's existing assembly, joint (`CadJoint`), Jolt Physics
simulation, mechanism-range checking, URDF export, and kernelCAD closed-loop mate solver into a
complete CAD-to-MBD preprocessor.

## Reference & Licensing Boundary

All items below are **BSD-3-Clause clean-room designs** informed only by public documentation and
standard mechanical-engineering workflow concepts (including high-level workflow review of
`utk11/MBD-PreProcessor`, FreeCAD MBDyn, Project Chrono, `onshape-to-robot`, `sw_urdf_exporter`,
MuJoCo/MJCF, and SDFormat).

- **Excluded (copyleft — never clone, link, or copy code):** `utk11/MBD-PreProcessor` (GPL-3.0 +
  LGPL `pythonocc-core` / PySide6), MBDyn (GPL-2.0+), FreeCAD workbenches (LGPL), GPL/LGPL
  SuiteSparse modules.
- **Permissive & compatible:** Jolt Physics (MIT, already bundled), MJCF & SDFormat specifications
  (Apache-2.0), CoACD (MIT, if convex decomposition is added later), clean-room dense QR/SVD in
  TypeScript.

## Scoped Tasks (P43a–P43e)

### P43a — Pre-solve mechanism diagnostics (DOF, redundancy & assembly check)
- Build a pre-flight mechanism analyzer over `document.joints` / mates before simulation starts:
  1. Connected-component count and Grübler–Kutzbach topological mobility (DOF) estimate.
  2. Initial $t = 0$ assembly residual check (anchor coincidence / axis alignment gaps).
  3. Clean-room dense QR/SVD rank check on the constraint Jacobian $\Phi_q$ to flag over-constrained
     loops, redundant constraints, and the specific conflicting joints.
- Surface in the Assembly / Mechanism panel, terminal (`mechanism diagnostics`), and MCP.
- **Done when** a 4-bar linkage, a redundant double-hinged door, and a misaligned joint report exact
  DOF, redundancy flags, and initial gaps with unit + browser tests (English + German).

### P43b — Body mass/inertia inspector, CoM gizmos & manual overrides
- Compute per-body mass, center of mass (CoM), and 3×3 principal inertia tensor from geometry and
  material density, with optional viewport CoM + principal-axes gizmo overlay.
- Allow per-body manual override (measured mass, custom CoM offset, custom inertia) for purchased
  sub-components (motors, batteries, gearboxes) — gated behind the next document version when
  persisted.
- Wire overrides into Jolt Physics body creation and URDF/MJCF/SDF exporters.
- **Done when** overrides round-trip through save/load, affect Jolt dynamics and exported inertia,
  and pass unit + iPad UI tests.

### P43c — Joint actuators, spring-dampers & time-profiled motion drivers
- Extend `CadJoint` (next document version) with optional:
  - Rotary / linear **spring-damper** ($k$, $c$, rest angle/offset).
  - **Motor / actuator** mode (`position`, `velocity`, `torque` with max force/torque and speed
    limits).
  - Simple **motion profiles** (`constant`, `sine`, `ramp` / trapezoid) driving Jolt's native
    `MotorSettings` and spring constraints.
- **Done when** a spring-loaded latch and a velocity/sine-driven crank run in Jolt Physics with
  English + German inspector controls and tests.

### P43d — Collision proxies, contact/friction authoring & joint pair filtering
- Per-body collision proxy mode (`auto primitive`, `convex hull`, `compound`, `none`) and contact
  properties (static/dynamic friction $\mu$, restitution).
- Automatic **"ignore collisions between directly-jointed bodies"** toggle plus explicit pair
  exclusions to prevent joint-pin self-collision jitter.
- **Done when** collision modes and pair exclusions drive Jolt Physics and export cleanly, verified
  by simulation tests.

### P43e — Simulation trace recording, timeline scrubbing, plotter & MJCF/SDF export
- Record per-frame body poses and joint signals (position, velocity, applied torque / reaction
  impulse) during Jolt runs; add timeline scrubbing, a lightweight in-panel sparkline/chart viewer,
  and CSV export.
- Add **MJCF (MuJoCo XML)** and/or **SDFormat (`.sdf`)** export (Apache-2.0 specs) supporting
  closed kinematic loops (`<equality>` / loop joints), collision proxies, friction, and actuators,
  plus optional `cylindrical` / `universal` / `planar` joints and `gear` / `rack-and-pinion`
  couplers mapped to Jolt's native constraints.
- **Done when** a closed-loop 4-bar linkage records and plots joint angles/torques, scrubs cleanly,
  and exports valid MJCF/SDF XML verified by unit tests.
