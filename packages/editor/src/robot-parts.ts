// SPDX-License-Identifier: BSD-3-Clause
// Expand into self-contained CAD Script so a copied body stays editable offline.
export function splineGauge(width:number,depth:number){
 return `param play:mm=0.3;
// From the notched end, 5 mm shaft plus 0.15, 0.30 and 0.45 mm diametral play.
let stock=hull(move([-29,0,2],cylinder(12,4,24)),move([29,0,2],cylinder(12,4,24)));
let sockets=forRange(i,0,2,1,move([-28+i*12,0,2],cylinder(2.575+i*0.075,8,24)));
let guide=move([19,0,2],box(${width} mm+play,${depth} mm+play,8));
let mounting=union(move([33,4,2],cylinder(1 mm+play/2,8,24)),move([33,-4,2],cylinder(1.5 mm+play/2,8,24)));
return subtract(stock,sockets,guide,mounting,move([-41,0,2],cylinder(3,8,16)));`;
}

// Both mobile frames use the same axle datums. Keep the two O-ring seats
// concentric with the tyre mesh and leave the inboard clamp unperforated.
export const wheelWeb=`param vent:mm=4.5;
let disc=move([0,0,4],cylinder(28.5,8,32));
let ribs=forValues(z,[0.25,4,7.75],move([0,0,z],cylinder(30,0.5,32)));
let ports=forRange(i,0,300,60,rotate([0,0,i],move([20,0,4],cylinder(vent,12,12))));
let web=subtract(union(disc,ribs),ports);`;

export const clampWheel=`param clearance:mm=0.25;
param shaftDiameter:mm=5.4;
param shaftFlats:mm=3.7;
${wheelWeb}
let hub=move([0,0,13],cylinder(10,10,20));
let ears=move([7.5,0,13],box(10,19,10));
let socket=move([0,0,15.2],intersect(cylinder((shaftDiameter+clearance)/2,6.4,16),box(10,shaftFlats+clearance,6.4)));
let slit=move([9,0,15],box(18,1,7));
let clamp=move([6.5,0,13.5],rotate([90,0,0],cylinder(1.7,24,12)));
let nut=move([6.5,-7.8,13.5],rotate([90,0,0],cylinder(3.3,3.8,6)));
let boss=subtract(union(hub,ears),socket,slit,clamp,nut);
return union(web,boss);`;
