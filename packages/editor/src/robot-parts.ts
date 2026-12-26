// SPDX-License-Identifier: BSD-3-Clause
// Expand into self-contained CAD Script so a copied body stays editable offline.
export function splineGauge(width:number,depth:number){
 return `param play:mm=0.3;
// From the notched end, 5 mm shaft plus 0.15, 0.30 and 0.45 mm diametral play.
let stock=hull(move([-29,0,2],cylinder(12,4,24)),move([29,0,2],cylinder(12,4,24)));
let sockets=forRange(i,0,2,1,move([-28+i*12,0,2],cylinder(2.575+i*0.075,8,24)));
let guide=move([19,0,2],box(${width} mm+play,${depth} mm+play,8));
return subtract(stock,sockets,guide,move([-41,0,2],cylinder(3,8,16)));`;
}
