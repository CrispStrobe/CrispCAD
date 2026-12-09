// SPDX-License-Identifier: BSD-3-Clause
export const messages:Record<string,string>={
 'Use circles, ellipses, splines, hatches, blocks, closed polylines or closed chains of 2D lines and arcs. Exclude layers with unsupported entities or remove those entities before importing.':'Verwende Kreise, Ellipsen, Splines, Schraffuren, Blöcke, geschlossene Polylinien oder geschlossene Ketten aus 2D-Linien und Bögen. Schließe Ebenen mit nicht unterstützten Elementen aus oder entferne diese Elemente vor dem Import.',
 'Use one open polyline or one connected chain of planar lines, arcs, elliptical arcs and splines.':'Verwende eine offene Polylinie oder eine zusammenhängende Kette aus ebenen Linien, Bögen, Ellipsenbögen und Splines.',
 'This binary DXF file is damaged or incomplete.':'Diese binäre DXF-Datei ist beschädigt oder unvollständig.',
 'A DXF block reference names a block that is not defined in this file.':'Eine DXF-Blockreferenz nennt einen Block, der in dieser Datei nicht definiert ist.',
 'DXF external references cannot be imported. Bind them in the source program first.':'Externe DXF-Referenzen können nicht importiert werden. Binde sie zuerst im Quellprogramm ein.',
 'DXF blocks must not contain themselves or be nested more than 64 levels deep.':'DXF-Blöcke dürfen sich nicht selbst enthalten und nicht tiefer als 64 Ebenen verschachtelt sein.',
 'Geometry inside a DXF block must lie flat in the block plane.':'Geometrie in einem DXF-Block muss flach in der Blockebene liegen.',
 'A DXF spline, ellipse or block needs more arcs than a sketch allows. Simplify it and import again.':'Ein DXF-Spline, eine Ellipse oder ein Block braucht mehr Bögen, als eine Skizze erlaubt. Vereinfache die Geometrie und importiere erneut.',
 'This DXF spline has invalid knots, weights or control points, or is not continuous.':'Dieser DXF-Spline hat ungültige Knoten, Gewichte oder Kontrollpunkte oder ist nicht stetig.',
 'Fit-point DXF splines must be cubic. Export control points and knots instead.':'DXF-Splines mit Fit-Punkten müssen kubisch sein. Exportiere stattdessen Kontrollpunkte und Knoten.',
 'A DXF hatch boundary is ambiguous or does not close. Export the boundary as a closed polyline and import again.':'Eine DXF-Schraffurgrenze ist mehrdeutig oder nicht geschlossen. Exportiere die Grenze als geschlossene Polylinie und importiere erneut.',
 'DXF polygon meshes and polyface meshes cannot become sketches.':'DXF-Polygonnetze und Polyface-Netze können keine Skizzen werden.',
};
