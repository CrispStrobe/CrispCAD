// SPDX-License-Identifier: BSD-3-Clause
export const messages:Record<string,string>={
 'mate connectors require document version 119':'Verbindungsrahmen erfordern Dokumentversion 119',
 'mate connectors must be a list of at most 500 entries':'Die Liste der Verbindungsrahmen darf höchstens 500 Einträge enthalten',
 'each mate connector needs a unique ID and a non-empty name of at most 160 characters':'Jeder Verbindungsrahmen braucht eine eindeutige ID und einen Namen mit 1 bis 160 Zeichen',
 'unknown mate connector field {0}':'Unbekanntes Feld für Verbindungsrahmen: {0}',
 'a mate connector needs a top-level solid body':'Ein Verbindungsrahmen braucht einen Volumenkörper auf der obersten Ebene',
 'mate connector names must be unique on each body':'Die Namen der Verbindungsrahmen müssen je Körper eindeutig sein',
 'a mate connector needs one named face or edge':'Ein Verbindungsrahmen braucht genau eine benannte Fläche oder Kante',
 'mate connector offset must have three values within ±100000 mm':'Der Versatz eines Verbindungsrahmens braucht drei Werte innerhalb von ±100000 mm',
 'mate connector rotation must have three values within ±360°':'Die Drehung eines Verbindungsrahmens braucht drei Werte innerhalb von ±360°',
 'The body {0} for mate connector {1} is unavailable.':'Der Körper {0} für den Verbindungsrahmen {1} ist nicht verfügbar.',
 'Mate connector {0} cannot find face {1} on {2}.':'Die Fläche {1} auf {2} für den Verbindungsrahmen {0} fehlt.',
 'Mate connector {0} needs a planar, cylindrical or conical face. Face {1} on {2} is unsupported.':'Der Verbindungsrahmen {0} braucht eine ebene, zylindrische oder kegelförmige Fläche. Die Fläche {1} auf {2} wird nicht unterstützt.',
 'Mate connector {0} cannot find a supported straight or circular edge {1} on {2}.':'Die Kante {1} auf {2} für den Verbindungsrahmen {0} fehlt oder ist weder gerade noch kreisförmig.',
};
