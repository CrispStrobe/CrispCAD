// SPDX-License-Identifier: BSD-3-Clause
// Original line icons for the workbench. No external icon/font dependency.
const paths: Record<string, string> = {
  'Model library':'M3 4h7v16H3Z M13 4h7v16h-7Z M6 8h1 M16 8h1 M6 12h1 M16 12h1',
  Simulate: 'M7 3 21 12 7 21Z',
  'Snap to surfaces':'M5 3h5v8a2 2 0 0 0 4 0V3h5v8a7 7 0 0 1-14 0Z M5 7h5 M14 7h5 M3 19l-2 2 M21 19l2 2',
  Solid: 'M12 2 22 7v10l-10 5-10-5V7Z M2 7l10 5 10-5 M12 12v10',
  Hole: 'M12 2 22 7v10l-10 5-10-5V7Z M2 7l10 5 10-5 M12 12v10 M6 9v9 M9 11v9 M15 11v9 M18 9v9',
  'Sketch width': 'M2 12h20 M6 8l-4 4 4 4 M18 8l4 4-4 4',
  'Sketch depth': 'M12 2v20 M8 6l4-4 4 4 M8 18l4 4 4-4',
  'Sketch radius': 'M20 6A10 10 0 1 0 22 12 M12 12l8-6 M15 6h5v5',
  'Command palette': 'M3 4h18v16H3Z M6 8l4 4-4 4 M12 16h6',
  Pattern: 'M3 3h5v5H3Z M16 3h5v5h-5Z M3 16h5v5H3Z M16 16h5v5h-5Z',
  Mirror: 'M12 2v20 M3 18V6l6 8v4H3Z M21 18V6l-6 8v4h6Z',
  Revolve: 'M12 2v20 M12 5h6v14h-6 M4 13c-3 2 1 4 8 4s11-2 8-4 M4 9l-1 4 4-1',
  Extrude: 'M2 10l8-4 8 4-8 4Z M2 10v9l8 4 8-4v-9 M10 14v9 M22 2v11 M19 5l3-3 3 3',
  Dimensions: 'M3 8h18v10H3Z M6 8v5 M10 8v3 M14 8v5 M18 8v3',
  'Lettering options': 'M3 5V3h18v2 M12 3v18 M8 21h8',
  'Additional shapes': 'M3 3h7v7H3Z M14 3h7v7h-7Z M3 14h7v7H3Z M14 17h8 M18 13v8',
  'Dock shapes': 'M2 3h20v18H2Z M15 3v18 M17 12h3 M18.5 10.5v3',
  'Popup shapes': 'M3 8v13h13 M8 3h13v13H8Z M11 10l7-4 M14 5h5v5',
  Select:'M5 2 5 20l5-5 4 7 4-2-4-7h7Z',
  Code:'M8 5 2 12l6 7 M16 5l6 7-6 7 M14 3l-4 18',
  Sketch:'M3 3h13v5 M3 3v18h18v-8 M8 17l2-6L18 3l4 4-8 8Z M10 11l4 4',
  Parameters:'M3 6h18 M3 12h18 M3 18h18 M7 3v6 M16 9v6 M10 15v6',
  Shapes: 'M12 2 22 7v10l-10 5-10-5V7Z M2 7l10 5 10-5 M12 12v10 M18 21l3 2 3-2',
  Box: 'M12 2 22 7v10l-10 5-10-5V7Z M2 7l10 5 10-5 M12 12v10',
  Cylinder: 'M3 6c0-5 18-5 18 0s-18 5-18 0v12c0 5 18 5 18 0V6',
  Sphere: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M2 12h20 M12 2c-7 6-7 14 0 20 7-6 7-14 0-20',
  Move: 'M12 2v20 M2 12h20 M8 6l4-4 4 4 M8 18l4 4 4-4 M6 8l-4 4 4 4 M18 8l4 4-4 4',
  Rotate: 'M20 8A9 9 0 1 0 21 16 M20 2v6h-6',
  'Keep proportions': 'M9 15l6-6 M8 17l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0 M16 7l2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0',
  'Round edges': 'M4 21v-3A14 14 0 0 1 18 4h3',
  'Bevel edges': 'M4 21v-5L16 4h5 M4 11V4h7',
  'Tilt faces': 'M3 21h18 M7 21 10 4h8 M18 4v17 M3 4h3 M3 9h2',
  'Sheet': 'M3 8l9-4 9 4-9 4z M3 8v2l9 4 9-4V8',
  'Flange': 'M3 20h13a4 4 0 0 0 4-4V4 M14 8l6-4 2 5',
  'Bend': 'M3 18h7a4 4 0 0 0 3-1l7-7 M11 6v3 M11 13v2 M11 20v2',
  'Hem': 'M3 18h12a4 4 0 0 0 0-8H8 M3 14h12',
  'Cut-out': 'M3 7l9-4 9 4v10l-9 4-9-4z M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  'Surface': 'M3 17c3-6 6-6 9-3s6 3 9-3 M3 17l3 4 M21 11l0 6 M6 21c3-4 7-4 10-2s4 0 5-2',
  'Thicken': 'M3 9c4-4 8-4 12 0s4 2 6 0 M3 15c4-4 8-4 12 0s4 2 6 0 M3 9v6 M21 9v6',
  'Join': 'M3 7h7v6H3z M14 11h7v6h-7z M10 10h4 M10 14h4',
  'Cut with sheet': 'M4 4h16v16H4z M2 15c5-4 9 2 13-2s5-3 7-2',
  'Hollow body': 'M3 5v16h18V5 M8 5v11h8V5 M3 5h5 M16 5h5',
  'Resize about center': 'M2 7V2h5 M17 2h5v5 M22 17v5h-5 M7 22H2v-5 M8 12h8 M12 8v8',
  Scale: 'M3 14v7h7 M21 10V3h-7 M3 21l7-7 M21 3l-7 7',
  Union: 'M3 3h11v5h7v13H8v-7H3Z',
  Subtract: 'M3 3h12v5H8v7H3Z M8 8h13v13H8Z',
  Intersect: 'M3 3h12v12H3Z M9 9h12v12H9Z M9 9h6v6H9',
  'Move bar': 'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01',
  Undo: 'M9 4 3 10l6 6 M3 10h11a7 7 0 0 1 7 7v3',
  Redo: 'M15 4l6 6-6 6 M21 10H10a7 7 0 0 0-7 7v3',
  Copy: 'M8 7h11v15H8Z M15 7V2H3v15h5 M11 11h5 M11 15h5',
  Cut: 'M4 3l16 17 M20 3 10 13 M8 16l-2 4 M7 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M23 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  Paste: 'M8 3H4v19h16V3h-4 M8 2h8v5H8Z M8 12h8 M8 16h8',
  Duplicate: 'M8 8h13v13H8Z M16 8V3H3v13h5',
  Delete: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  'Drop to workplane': 'M12 2v12 M7 9l5 5 5-5 M3 17v4h18v-4',
  'Repair mesh': 'M3 20L12 4l9 16z M9 13h6v5H9z M12 13v5 M9 15.5h6',
  'Lay flat': 'M6 3h12v9H6z M12 14v4 M9.5 16l2.5 2.5 2.5-2.5 M3 21h18',
  'Joint': 'M3 14h18v7H3z M3 3h18v6H3z M9 14V7.5 M9 7.5h3.5 M12.5 7.5L11 9',
  'Split to fit': 'M3 6h18v12H3z M12 4v3 M12 9v2 M12 13v2 M12 17v3 M8 12h8',
  'Filament': 'M12 3a9 9 0 1 0 .01 0z M12 9a3 3 0 1 0 .01 0z M12 3v6 M21 12h2',
  New: 'M5 2h10l4 4v16H5Z M15 2v5h4 M8 14h8 M12 10v8',
  Open: 'M2 19V5h8l3 3h9 M2 19l4-9h16l-4 9Z',
  'Save project': 'M3 3h15l3 3v15H3Z M7 3v6h9V3 M7 21v-8h10v8',
  STL: 'M12 2 22 7v10l-10 5-10-5V7Z M12 2v10l10 5 M12 12 2 17',
  '3MF': 'M12 2 22 7v10l-10 5-10-5V7Z M2 7l10 5 10-5 M12 12v10',
  Edit: 'M4 20l4-1 12-12-3-3L5 16Z M14 7l3 3 M3 22h18',
  Objects: 'M8 5h14 M8 12h14 M8 19h14 M2 4h2v2H2Z M2 11h2v2H2Z M2 18h2v2H2Z',
  Properties: 'M4 3v18 M12 3v18 M20 3v18 M1 8h6 M9 16h6 M17 7h6',
  Fit: 'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6 M8 8h8v8H8Z',
  Home: 'M2 11 12 2l10 9 M5 9v12h14V9 M9 21v-8h6v8',
  'Zoom in': 'M4 12h16 M12 4v16',
  'Zoom out': 'M4 12h16',
  'Orthographic view': 'M4 4h16v16H4Z M8 8h8v8H8Z',
  'Show workplane': 'M12 3 23 12l-11 9L1 12Z M6 8l11 9 M6 16 17 7',
  'Multi-select': 'M3 3h7v7H3Z M14 3h7v7h-7Z M3 14h7v7H3Z M14 18l3 3 5-7',
  // Standard actions (iconButton): close, add, remove.
  Close: 'M6 6l12 12 M18 6 6 18',
  Add: 'M12 5v14 M5 12h14',
  Remove: 'M5 12h14',
  // The code dialogs (code-panel.ts, kcad-panel.ts).
  Find: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6',
  'Import source': 'M12 3v12 M7 10l5 5 5-5 M3 15v6h18v-6',
  'Export source': 'M12 15V3 M7 8l5-5 5 5 M3 15v6h18v-6',
  'Tidy indentation': 'M3 4h18 M10 9h11 M10 14h11 M3 19h18 M3 9l3.5 2.5L3 14',
  'Language reference': 'M12 6c-2-2-5-3-9-3v15c4 0 7 1 9 3 2-2 5-3 9-3V3c-4 0-7 1-9 3Z M12 6v15',
  'Model source': 'M13 3H5v18h14v-9 M9 13l-2 2 2 2 M13 13l2 2-2 2 M15 9l6-6 M16 3h5v5',
  'Reset value': 'M4 10h11a5 5 0 0 1 0 10h-4 M8 6l-4 4 4 4',
  Printer: 'M6 9V3h12v6 M6 17H3v-8h18v8h-3 M6 13h12v8H6Z M17 12h1',
  'Open in slicer': 'M6 9V3h12v6 M6 17H3v-8h18v8h-3 M6 13h12v8H6Z M17 12h1',
  'Slice and print': 'M4 7h16 M4 12h16 M4 17h16 M8 4v3 M16 12v5',
  More: 'M4 11h2v2H4Z M11 11h2v2h-2Z M18 11h2v2h-2Z',
};
export function toolIcon(name: string): SVGSVGElement | null {
  const d = paths[name]; if (!d) return null;
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'tool-icon');
  const path = document.createElementNS(ns, 'path'); path.setAttribute('d', d); path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.6'); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round'); svg.append(path); return svg;
}
/**
 * A standard action as an icon button (rules in docs/UX-MODELLING-TOOLS.md, "Panels and buttons"): `Close` ×, `Add` +,
 * `Remove` −, `Delete` (bin), `Edit` (pencil). `label` (already translated) is the tooltip and the accessible name, so
 * screen readers and specs find the button by its words; the target is 44 px (style: `.icon-button`).
 */
export function iconButton(icon:string,label:string,action?:()=>unknown,className=''):HTMLButtonElement{
  const button=document.createElement('button');button.type='button';button.className=`icon-button${className?` ${className}`:''}`;
  button.title=label;button.setAttribute('aria-label',label);const svg=toolIcon(icon);if(svg)button.append(svg);else button.textContent=label;
  if(action)button.addEventListener('click',()=>{void action();});return button;
}
/** A form's add button: the + icon while it adds (its words are the tooltip and name), words while it applies an edit. */
export const actionFace=(button:HTMLButtonElement,icon:string|undefined,label:string)=>{button.classList.toggle('icon-button',!!icon);if(icon){button.replaceChildren(toolIcon(icon)!);button.title=label;button.setAttribute('aria-label',label);}else{button.textContent=label;button.removeAttribute('title');button.removeAttribute('aria-label');}};
