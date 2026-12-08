// SPDX-License-Identifier: BSD-3-Clause
// The editor's menu as data (editor-menu.ts) and the commands it added: Export STEP, Measure
// exactly, chosen-edge fillets with 3D picking, assembly drawings from exact edges.
export const messages:Record<string,string>={
 // Menu sections
 'Exact modeling (B-rep)':'Exakt modellieren (B-Rep)',
 'Holes and fasteners':'Bohrungen und Befestigungen',
 'Drawings and checks':'Zeichnungen und Prüfungen',
 'View':'Ansicht',
 'Object':'Objekt',
 'CAD tools':'CAD-Werkzeuge',
 // Items
 'Open…':'Öffnen…',
 'Model library…':'Modellbibliothek…',
 'Robot projects…':'Roboterprojekte…',
 'Export STEP (exact B-rep)…':'STEP exportieren (exakte B-Rep)…',
 'Fillet, chamfer or shell…':'Verrunden, anfasen oder aushöhlen…',
 'Fillet or chamfer chosen edges…':'Gewählte Kanten verrunden oder anfasen…',
 'Measure exactly':'Exakt messen',
 'Assembly drawing…':'Baugruppenzeichnung…',
 'Assembly drawing from exact edges…':'Baugruppenzeichnung aus exakten Kanten…',
 // Commands and the measure dialog
 'No exact feature is out of date.':'Kein exaktes Feature ist veraltet.',
 'Exact features recomputed.':'Exakte Features neu berechnet.',
 'Volume, area, bounds and centroid from the exact B-rep kernel (selected bodies, or all)':'Volumen, Fläche, Begrenzung und Schwerpunkt aus dem exakten B-Rep-Kern (ausgewählte Körper oder alle)',
 'Exact measurements':'Exakte Messwerte',
 'Close exact measurements':'Exakte Messwerte schließen',
 'Add a body to measure.':'Füge einen Körper zum Messen hinzu.',
 'Selected bodies: {0}':'Ausgewählte Körper: {0}',
 'All bodies (select bodies to measure only those).':'Alle Körper (wähle Körper aus, um nur diese zu messen).',
 'Measuring on the exact kernel…':'Messung auf dem exakten Kern…',
 // Direct entries for the version 51/52 features (mates, linked copies, datums, tolerance frames)
 'Mates…':'Verknüpfungen…',
 'Linked copy':'Verknüpfte Kopie',
 'Place a linked instance of the selected body: editing the part changes every instance':'Eine verknüpfte Instanz des ausgewählten Körpers platzieren: Änderungen am Teil ändern jede Instanz',
 'Add datum…':'Bezug hinzufügen…',
 'Add tolerance frame…':'Toleranzrahmen hinzufügen…',
 'Place a datum on a face or edge of the exact assembly sheet':'Einen Bezug an eine Fläche oder Kante des exakten Baugruppenblatts setzen',
 'Place a geometric tolerance frame on a face or edge of the exact assembly sheet':'Einen Form- und Lagetoleranzrahmen an eine Fläche oder Kante des exakten Baugruppenblatts setzen',
 'Datums and tolerances go on an exact assembly sheet. Make one with Assembly drawing from exact edges first.':'Bezüge und Toleranzen gehören auf ein exaktes Baugruppenblatt. Erstelle zuerst eines mit „Baugruppenzeichnung aus exakten Kanten“.',
 'This sheet has the most tolerance frames it can hold.':'Dieses Blatt hat bereits so viele Toleranzrahmen, wie es aufnehmen kann.',
};
