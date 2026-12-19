// SPDX-License-Identifier: BSD-3-Clause
// Plane geometry of the kernelCAD path builder, as points: arcs given in the builder's different ways,
// Bézier curves, ellipses, slots, and the outlines of tapered extrusions and ribs. Original code; the sign
// conventions were read from how kernelCAD builds them (replicad's 2D drawing pen): a positive sagitta or
// radius bulges to the left of the way from start to end, a positive DXF bulge turns counterclockwise.
export type Point=number[];
const PER_HALF_TURN=24;
/** Maximum chord-to-arc sagitta error (mm) for sampled arcs, preventing long shallow arcs from collapsing to 2 flat chords. */
const MAX_ARC_SAGITTA_MM=0.01;
const MAX_ARC_SEGMENTS=64;
const sub=(a:Point,b:Point)=>[a[0]-b[0],a[1]-b[1]],length=(v:Point)=>Math.hypot(v[0],v[1]),unit=(v:Point)=>{const l=length(v);return [v[0]/l,v[1]/l];};
export interface Segment {points:Point[];/** Direction at the end of the segment. */tangent:Point}

/** Segment count for a circular or elliptical arc of radius `radius` and signed sweep `sweep` (radians),
 * bounded by both angular density (`perHalfTurn`) and chord sagitta tolerance (`maxErrorMm`). */
export function arcSegmentCount(radius:number,sweep:number,perHalfTurn=PER_HALF_TURN,maxErrorMm=MAX_ARC_SAGITTA_MM,maxSegments=MAX_ARC_SEGMENTS):number{
 const absSweep=Math.abs(sweep);
 const byAngle=Math.ceil(perHalfTurn*absSweep/Math.PI);
 const bySagitta=radius>maxErrorMm&&absSweep>1e-9?Math.ceil(absSweep/(2*Math.acos(Math.max(-1,1-maxErrorMm/radius)))):2;
 const raw=Math.max(2,Math.min(maxSegments,Math.max(byAngle,bySagitta)));
 // Keep an even segment count so symmetric arcs always place a vertex at their exact midpoint.
 return raw%2===1&&raw<maxSegments?raw+1:raw;
}

/** The arc from `from` to `to` around `centre`; `sweep` is signed, in radians. */
function around(from:Point,to:Point,centre:Point,sweep:number):Segment{
 const r=length(sub(from,centre)),start=Math.atan2(from[1]-centre[1],from[0]-centre[0]),n=arcSegmentCount(r,sweep),end=sub(to,centre),s=Math.sign(sweep);
 return {points:Array.from({length:n},(_,i)=>i===n-1?to:[centre[0]+r*Math.cos(start+sweep*(i+1)/n),centre[1]+r*Math.sin(start+sweep*(i+1)/n)]),tangent:unit([-end[1]*s,end[0]*s])};
}
/** Arc by the signed height of its middle over the chord. */
export function sagittaArc(from:Point,to:Point,sagitta:number):Segment{
 const chord=sub(to,from),c=length(chord),u=unit(chord);if(Math.abs(sagitta)<1e-12)return {points:[to],tangent:u};
 // Positive: the middle lies to the left, so the arc itself runs clockwise.
 const h=Math.abs(sagitta),r=(c*c/4+h*h)/(2*h),left=[-u[1],u[0]],side=Math.sign(sagitta),middle=[(from[0]+to[0])/2,(from[1]+to[1])/2];
 const centre=[middle[0]+left[0]*side*(h-r),middle[1]+left[1]*side*(h-r)];
 return around(from,to,centre,-side*4*Math.atan(2*h/c));
}
export const bulgeArc=(from:Point,to:Point,bulge:number)=>sagittaArc(from,to,-bulge*length(sub(to,from))/2);
/** The minor arc of a signed radius; undefined when the radius is too small for the chord. */
export function radiusArc(from:Point,to:Point,radius:number):Segment|undefined{
 const half=length(sub(to,from))/2,r=Math.abs(radius);if(half<1e-9||r<half-1e-9)return undefined;
 return sagittaArc(from,to,Math.sign(radius)*(r-Math.sqrt(Math.max(0,r*r-half*half))));
}
/** The arc that leaves `from` in the direction of `tangent` and ends at `to`. */
export function tangentArc(from:Point,to:Point,tangent:Point):Segment{
 const t=unit(tangent),d=sub(to,from),normal=[-t[1],t[0]],across=normal[0]*d[0]+normal[1]*d[1],along=t[0]*d[0]+t[1]*d[1];
 if(Math.abs(across)<1e-9*Math.max(1,length(d))&&along>0)return {points:[to],tangent:t};
 const r=(d[0]*d[0]+d[1]*d[1])/(2*across),centre=[from[0]+normal[0]*r,from[1]+normal[1]*r];
 // The turn at the end is twice the angle between the tangent and the chord.
 return around(from,to,centre,2*Math.atan2(across,along));
}
export function bezier(control:Point[]):Segment{
 const n=32,points=Array.from({length:n},(_,i)=>{let p=control;const s=(i+1)/n;while(p.length>1)p=p.slice(1).map((q,k)=>[p[k][0]+(q[0]-p[k][0])*s,p[k][1]+(q[1]-p[k][1])*s]);return p[0];});
 points[n-1]=control.at(-1)!;
 let k=control.length-2;while(k>0&&length(sub(control.at(-1)!,control[k]))<1e-12)k--;
 return {points,tangent:unit(sub(control.at(-1)!,control[k]))};
}
export function ellipse(cx:number,cy:number,rx:number,ry:number,degrees:number,n:number):Point[]{
 const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 return Array.from({length:n},(_,i)=>{const t=2*Math.PI*i/n,x=rx*Math.cos(t),y=ry*Math.sin(t);return [cx+x*c-y*s,cy+x*s+y*c];});
}
/** Elliptical arc from pen to point, by the two usual flags (SVG's construction; radii grow if too small). */
export function ellipseArc(from:Point,to:Point,rx:number,ry:number,degrees:number,large:boolean,clockwise:boolean):Segment{
 const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),hx=(from[0]-to[0])/2,hy=(from[1]-to[1])/2,x=c*hx+s*hy,y=-s*hx+c*hy;
 const grow=Math.max(1,Math.sqrt(x*x/(rx*rx)+y*y/(ry*ry)));rx*=grow;ry*=grow;
 const q=Math.sqrt(Math.max(0,(rx*rx*ry*ry-rx*rx*y*y-ry*ry*x*x)/(rx*rx*y*y+ry*ry*x*x)))*(large===!clockwise?-1:1),ux=q*rx*y/ry,uy=-q*ry*x/rx;
 const centre=[c*ux-s*uy+(from[0]+to[0])/2,s*ux+c*uy+(from[1]+to[1])/2],t0=Math.atan2((y-uy)/ry,(x-ux)/rx),t1=Math.atan2((-y-uy)/ry,(-x-ux)/rx);
 let sweep=t1-t0;if(clockwise&&sweep>0)sweep-=2*Math.PI;if(!clockwise&&sweep<0)sweep+=2*Math.PI;
 const at=(t:number)=>[centre[0]+rx*Math.cos(t)*c-ry*Math.sin(t)*s,centre[1]+rx*Math.cos(t)*s+ry*Math.sin(t)*c],n=arcSegmentCount(Math.max(rx,ry),sweep),d=Math.sign(sweep);
 const tx=-rx*Math.sin(t1)*d,ty=ry*Math.cos(t1)*d;
 return {points:Array.from({length:n},(_,i)=>i===n-1?to:at(t0+sweep*(i+1)/n)),tangent:unit([tx*c-ty*s,tx*s+ty*c])};
}
export function slot(cx:number,cy:number,width:number,centres:number,degrees:number):Point[]{
 const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),r=width/2,out:Point[]=[];
 for(const [x,start] of [[centres/2,-Math.PI/2],[-centres/2,Math.PI/2]])for(let i=0;i<=PER_HALF_TURN;i++){const t=start+Math.PI*i/PER_HALF_TURN,px=x+r*Math.cos(t),py=r*Math.sin(t);out.push([cx+px*c-py*s,cy+px*s+py*c]);}
 return out;
}
const area=(p:Point[])=>p.reduce((sum,a,i)=>{const b=p[(i+1)%p.length];return sum+a[0]*b[1]-b[0]*a[1];},0)/2;
/** The outline with every side moved inwards by `distance` (outwards if negative), corner by corner, so that a
 * tapered extrusion joins matching corners. Undefined when a side would vanish or turn round. */
export function insetOutline(points:Point[],distance:number):Point[]|undefined{
 const sign=Math.sign(area(points)),n=points.length;
 const out=points.map((p,i)=>{
  const a=unit(sub(p,points[(i+n-1)%n])),b=unit(sub(points[(i+1)%n],p)),na=[-a[1]*sign,a[0]*sign],nb=[-b[1]*sign,b[0]*sign],k=1+na[0]*nb[0]+na[1]*nb[1];
  return k<1e-6?[NaN,NaN]:[p[0]+distance*(na[0]+nb[0])/k,p[1]+distance*(na[1]+nb[1])/k];
 });
 for(let i=0;i<n;i++){const before=sub(points[(i+1)%n],points[i]),after=sub(out[(i+1)%n],out[i]);if(!(before[0]*after[0]+before[1]*after[1]>1e-9))return undefined;}
 return out;
}
/** An open centre line as a strip of the given thickness with mitred bends; undefined for a bend too sharp to mitre. */
export function strip(line:Point[],thickness:number):Point[]|undefined{
 const h=thickness/2,left:Point[]=[],right:Point[]=[];
 for(let i=0;i<line.length;i++){
  const a=i?unit(sub(line[i],line[i-1])):undefined,b=i+1<line.length?unit(sub(line[i+1],line[i])):undefined,u=a??b!,v=b??a!,k=1+u[0]*v[0]+u[1]*v[1];
  if(k<2/64)return undefined;
  const m=[-(u[1]+v[1])*h/k,(u[0]+v[0])*h/k];left.push([line[i][0]+m[0],line[i][1]+m[1]]);right.unshift([line[i][0]-m[0],line[i][1]-m[1]]);
 }
 return [...left,...right];
}
