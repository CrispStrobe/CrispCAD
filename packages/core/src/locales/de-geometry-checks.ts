// SPDX-License-Identifier: BSD-3-Clause
// Read-only checks on the evaluated meshes: Check interference and Measure (mesh).
export const messages:Record<string,string>={
 // Dialogs.
 'Check interference':'Durchdringung prüfen',
 'Check interference…':'Durchdringung prüfen …',
 'Finds solid bodies that overlap, and pairs closer than the clearance, as the model stands. Nothing is saved.':'Findet Volumenkörper, die sich überlappen, und Paare, die näher als der Mindestabstand liegen, so wie das Modell steht. Es wird nichts gespeichert.',
 'Smallest overlap (mm³)':'Kleinste Überlappung (mm³)',
 '{0} overlapping pairs · {1} pairs closer than {2} mm':'{0} überlappende Paare · {1} Paare näher als {2} mm',
 '{0} overlapping pairs':'{0} überlappende Paare',
 'No bodies overlap or come closer than {0} mm.':'Keine Körper überlappen sich oder kommen sich näher als {0} mm.',
 'No bodies overlap.':'Keine Körper überlappen sich.',
 '{0} and {1} overlap by {2} mm³':'{0} und {1} überlappen sich um {2} mm³',
 '{0} and {1} are {2} mm apart':'{0} und {1} liegen {2} mm auseinander',
 'Measured on the evaluated meshes (Manifold). Reference helpers and hole cutters are left out.':'An den berechneten Netzen gemessen (Manifold). Referenzhilfen und Lochkörper bleiben außen vor.',
 'Enter a clearance between 0 and 100 mm.':'Geben Sie einen Mindestabstand zwischen 0 und 100 mm ein.',
 'Enter a smallest overlap greater than zero.':'Geben Sie eine kleinste Überlappung größer als null ein.',
 'Measure (mesh)':'Messen (Netz)',
 'Measure (mesh)…':'Messen (Netz) …',
 'Volume, area, size and mesh topology from the display meshes, without the exact kernel. Measure exactly reads the B-rep.':'Volumen, Fläche, Größe und Netztopologie aus den Anzeigenetzen, ohne den exakten Kernel. „Exakt messen“ liest das B-Rep.',
 '{0} open edges, {1} non-manifold':'{0} offene Kanten, {1} nicht mannigfaltig',
 '{0} bodies · {1} mm³ · {2} mm²':'{0} Körper · {1} mm³ · {2} mm²',
 'Size (mm)':'Größe (mm)',
 'Centroid (mm)':'Schwerpunkt (mm)',
 'Triangles':'Dreiecke',
 'A body whose mesh is not closed has no reliable volume.':'Ein Körper mit nicht geschlossenem Netz hat kein verlässliches Volumen.',
 'Mesh measures: curved faces are faceted, so volumes and areas are slightly below the exact values.':'Netzmaße: Gekrümmte Flächen sind facettiert, daher liegen Volumen und Flächen etwas unter den exakten Werten.',
 // Menu hints and palette keywords.
 'Bodies that overlap, and pairs closer than a clearance, as the model stands':'Körper, die sich überlappen, und Paare näher als ein Mindestabstand, so wie das Modell steht',
 'Volume, area and mesh topology per body from the meshes, without the exact kernel':'Volumen, Fläche und Netztopologie je Körper aus den Netzen, ohne den exakten Kernel',
};
