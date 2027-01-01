# Editing Earlier Steps (Rollback & Insert Before)

Every multi-step body in CrispCAD remembers the tree of features that built it — primitives, sketches, extrusions, Booleans, fillets, chamfers, shells, drafts, mirrors, patterns, and splits. You can inspect a body at any earlier stage, edit an earlier dimension, reorder steps, or insert a new feature *before* an existing one without rebuilding from scratch.

---

## 1. Viewing & Editing a Body's Steps

Select any multi-step body to see its steps in two places:

- **Steps bar (bottom of viewport):** Displays the body's construction steps as icons in order.
  - **Drag** a step icon to reorder it (on touch screens, tap first, then drag).
  - Click the **pencil** icon to edit that step's values.
  - Click the **eye** icon to temporarily suppress or unsuppress a step.
  - Drag the **vertical rollback marker** to preview the body as it existed after any earlier step.
- **Objects tree › Steps:** Expands the body's trunk and Boolean branches so you can inspect, suppress, reorder (`↑` / `↓`), or roll back to any step.

---

## 2. Rolling Back ("Go back to here")

Rolling back lets you work on your part as it looked before later finishing features (such as fillets, chamfers, or shells) were applied:

1. Tap or right-click a step and choose **Go back to here** (or drag the rollback marker in the Steps bar).
2. Later steps appear dimmed under **After this point** and are temporarily paused. Rollback is a view state — it is never saved into the project file, so opening the project later always shows the complete model.
3. While rolled back, edit that step, modify an earlier step, or add a new feature — any new feature is inserted automatically right above the rollback point.
4. Click **Back to the end** (or press `Esc`) to replay the later steps on top of your edit.

### Handling Broken Downstream References

Because edges and faces carry stable names, most upstream edits replay downstream fillets, chamfers, and holes automatically. If an edit deletes or splits an edge needed by a later step, CrispCAD stops and names the exact step and missing edge (for example, *"Fillet of Block no longer builds: its edge Block top / Block side 2 is gone"*), offering two clear options:

- **Undo the change** *(default)*: reverts to the last valid model in one step.
- **Keep and fix**: keeps your edit, marks the affected downstream step as out of date, and opens its tool so you can pick the new edge.

---

## 3. Inserting a Feature Before an Existing Step

You can splice a new feature directly underneath an existing wrapper without rolling back manually:

1. Select a step and choose **Insert before** (or pass `--before "<Step Name>"` in the Terminal / CLI / MCP).
2. CrispCAD tests the splice on a copy first and replays every downstream step.
3. If all downstream steps still build cleanly, the insert commits as one undoable step. If any downstream step would lose an edge or face, CrispCAD names it before changing anything so you can cancel or proceed and fix it.

---

## 4. Terminal, CLI & MCP Reference

| Task | Command |
| --- | --- |
| List steps of a body | `step list "<Body>"` |
| Suppress / unsuppress a step | `step suppress <stepId>` · `step unsuppress <stepId>` |
| Reorder a step | `step move <stepId> to 2` · `step move <stepId> earlier\|later` |
| Roll back in the editor terminal | `rollback "<Step>"` · `rollback end` |
| Inspect a body at an earlier step (headless / CLI / MCP) | `measure "<Body>" --at "<Step>"` · `edges "<Body>" --at "<Step>"` · `faces "<Body>" --at "<Step>"` |
| Insert a feature before an existing step | `fillet 2 "Block" --face top --before "Chamfer of Block"` *(add `--anyway` to keep stale downstream steps for repair)* |
