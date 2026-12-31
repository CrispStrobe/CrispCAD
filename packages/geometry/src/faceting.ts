// SPDX-License-Identifier: BSD-3-Clause
// How far the mesh of a body can be from the true body, because curves are drawn with straight sides. Every
// primitive's own error is known (a circle with n sides has (n/2)·sin(2π/n)·r² instead of π·r²), and it carries
// through joins, cuts and intersections: where two such results differ, at least one of their parts differs. So the
// errors of the parts, added up, are the most the volume of any combination can be off. No factor for safety is in here.
import {drawingRegions,meshForm,smoothMeshForm,outlineLoss,roundLoop,evaluateExtrusion,evaluatePattern,evaluateRib,evaluateRevolution,featureValue,holeProfile,sketchBulgeArc,sketchBulgeTessellation,smoothLoftCurves,smoothLoftVolume,SMOOTH_LOFT_TOLERANCE,arcSteps,pathContour} from '@brickwright/cad-core';
import type {CadDocument,CodeProfile,CodeShape,SketchLoop,SketchPoint,SketchProfile,SolidNode,Vec3} from '@brickwright/cad-core';
import type {CrossSection,Manifold,ManifoldToplevel} from 'manifold-3d';
import {textOutlineLoss} from './font-profile.js';
import {sweepFaceting} from './sweep.js';
import {ribFaceting} from './rib.js';
import {coilFaceting,threadFaceting} from './helix.js';

/** The most the volume can be off (mm³), and the most the surface can stand back from the curve (mm). */
export interface Faceting {volume:number;sag:number}
export interface FacetingTools {
 module:ManifoldToplevel;
 profile(p:CodeProfile):CrossSection;
 solid(s:CodeShape):Manifold;
 /** A node's construction before its own transform. */
 local(id:string):Manifold;
 /** The mesh an exact node is shown with: how far its triangles may stand back from the exact faces. */
 displaySag(node:SolidNode):number;
 /** The shape of a script as it was built here. */
 script(node:Extract<SolidNode,{kind:'code'}>):CodeShape;
 /** Steps of a full turn of a turned sketch. */
 turnSegments:number;
}
const NONE:Faceting={volume:0,sag:0};
type Flat={area:number;sag:number};
const FLAT:Flat={area:0,sag:0};
/** What a circle of radius 1 loses to n straight sides: area and height. */
const lost=(n:number)=>Math.PI-n/2*Math.sin(2*Math.PI/n),stand=(n:number)=>1-Math.cos(Math.PI/n);
const total=(list:readonly Faceting[]):Faceting=>list.reduce((a,b)=>({volume:a.volume+b.volume,sag:Math.max(a.sag,b.sag)}),NONE);
const totalFlat=(list:readonly Flat[]):Flat=>list.reduce((a,b)=>({area:a.area+b.area,sag:Math.max(a.sag,b.sag)}),FLAT);
const scaled=(f:Faceting,s:readonly number[]):Faceting=>({volume:f.volume*Math.abs(s[0]*s[1]*s[2]),sag:f.sag*Math.max(...s.map(Math.abs))});
type Ring=readonly (readonly [number,number])[];
const length=(rings:readonly Ring[])=>rings.reduce((sum,ring)=>sum+ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+Math.hypot(q[0]-p[0],q[1]-p[1]);},0),0);
/** How far the outlines turn at their corners, to one side (in full turns). */
function turning(rings:readonly Ring[],outwards:boolean):number{
 let sum=0;
 for(const ring of rings)ring.forEach((b,i)=>{const a=ring[(i+ring.length-1)%ring.length],c=ring[(i+1)%ring.length],u=[b[0]-a[0],b[1]-a[1]],v=[c[0]-b[0],c[1]-b[1]],angle=Math.atan2(u[0]*v[1]-u[1]*v[0],u[0]*v[0]+u[1]*v[1]);if(outwards===angle>0)sum+=Math.abs(angle);});
 return sum/(2*Math.PI);
}
/** A mesh whose round forms the exact kernel builds as true ones (core: mesh-form.ts). */
function meshFaceting(node:Extract<SolidNode,{kind:'mesh'}>):Faceting{
 let form:ReturnType<typeof meshForm>;try{form=smoothMeshForm(node.positions,node.indices)??meshForm(node.positions,node.indices);}catch{return NONE;}
 if(form.kind==='turned'){const {sides,contours}=form;return {volume:contours.reduce((sum,ring)=>sum+moment([ring]),0)*2*lost(sides),sag:stand(sides)*reachOf(contours)};}
 if(form.kind==='wound'){
  const {section,radius,turns,steps}=form,way=2*Math.PI*radius*turns;
  if('wire' in section)return {volume:lost(section.sides)*section.wire**2*Math.hypot(way,form.pitch*turns)+Math.PI*section.wire**2*radius*2*lost(steps)*turns,sag:stand(section.sides)*section.wire+stand(steps)*(radius+section.wire)};
  // What the outside loses: once the inside is hidden in another body, nothing makes up for it (a ridge on its core).
  const outside=section.loops.reduce((sum,loop)=>{const turn=Math.sign(loop.reduce((v,p,i)=>{const q=loop[(i+1)%loop.length];return v+p[0]*q[1]-q[0]*p[1];},0));return sum+loop.reduce((v,p,i)=>{const q=loop[(i+1)%loop.length],up=(q[1]-p[1])*turn;return v+(up>0?up*(p[0]*p[0]+p[0]*q[0]+q[0]*q[0])/3:0);},0);},0);
  return {volume:outside*lost(steps)*turns+section.loops.reduce((sum,loop)=>{const round=roundLoop(loop,1e-5*Math.max(1,radius));return sum+('circle' in round?lost(loop.length)*round.circle.radius**2*way:0);},0),sag:stand(steps)*reachOf(section.loops)};
 }
 if(form.kind==='layers')return total(form.layers.flatMap(({from,to,loops})=>loops.flatMap(loop=>'circle' in loop?[{volume:lost(loop.circle.sides)*loop.circle.radius**2*(to-from),sag:stand(loop.circle.sides)*loop.circle.radius}]:loop.curves?[(({area,sag})=>({volume:area*(to-from),sag}))(outlineLoss(loop.points,loop.curves))]:[])));
 return NONE;
}
/** ∫ r dA of the region between the outlines: its way round the axis, in radians, makes the volume. */
const moment=(rings:readonly Ring[])=>Math.abs(rings.reduce((sum,ring)=>sum+ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+(p[0]*p[0]+p[0]*q[0]+q[0]*q[0])*(q[1]-p[1]);},0),0)/6);
const reachOf=(rings:readonly Ring[])=>rings.reduce((m,ring)=>ring.reduce((n,p)=>Math.max(n,Math.abs(p[0])),m),0);

/** A mesh that samples a curved surface: how far the triangles stand back from it, from the angles between them,
 * and the area of the triangles that belong to curved parts. Edges that turn by more than 40° are edges of the body. */
export function curvedSurface(positions:ArrayLike<number>,indices:ArrayLike<number>):{sag:number;area:number}{
 const at=new Map<string,number>(),of=Array.from({length:positions.length/3},(_,i)=>{const key=`${positions[3*i]},${positions[3*i+1]},${positions[3*i+2]}`,known=at.get(key);if(known!==undefined)return known;at.set(key,i);return i;});
 const sides=new Map<string,{normal:number[];height:number;triangle:number}>(),curved=new Set<number>(),areas:number[]=[];let sag=0;
 const p=(i:number)=>[positions[3*i],positions[3*i+1],positions[3*i+2]];
 for(let t=0;t<indices.length;t+=3){
  const v=[of[indices[t]],of[indices[t+1]],of[indices[t+2]]],[a,b,c]=v.map(p),u=b.map((x,i)=>x-a[i]),w=c.map((x,i)=>x-a[i]);
  const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],twice=Math.hypot(...n);areas.push(twice/2);if(!(twice>1e-12))continue;
  const normal=n.map(x=>x/twice);
  for(let k=0;k<3;k++){
   const i=v[k],j=v[(k+1)%3],q=p(i),r=p(j),height=twice/(Math.hypot(r[0]-q[0],r[1]-q[1],r[2]-q[2])||1),key=i<j?`${i},${j}`:`${j},${i}`,other=sides.get(key);
   if(!other){sides.set(key,{normal,height,triangle:t/3});continue;}
   const turn=Math.acos(Math.max(-1,Math.min(1,other.normal.reduce((s,x,m)=>s+x*normal[m],0))));
   if(turn<1e-4||turn>.7)continue;
   curved.add(t/3).add(other.triangle);sag=Math.max(sag,Math.max(height,other.height)*turn/8);
  }
 }
 return {sag,area:[...curved].reduce((sum,i)=>sum+areas[i],0)};
}
const spheres=new Map<number,Faceting>();
function unitSphere(module:ManifoldToplevel,segments:number):Faceting{
 const known=spheres.get(segments);if(known)return known;
 const solid=module.Manifold.sphere(1,segments);
 try{
  const {vertProperties:v,triVerts:t,numProp}=solid.getMesh();let near=1;
  for(let i=0;i<t.length;i+=3){const [a,b,c]=[0,1,2].map(k=>[0,1,2].map(j=>v[t[i+k]*numProp+j])),u=b.map((x,j)=>x-a[j]),w=c.map((x,j)=>x-a[j]),n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...n);if(l>0)near=Math.min(near,Math.abs(n.reduce((s,x,j)=>s+x*a[j],0))/l);}
  const out={volume:4/3*Math.PI-solid.volume(),sag:1-near};spheres.set(segments,out);return out;
 }finally{solid.delete();}
}

function profileFaceting(p:CodeProfile,tools:FacetingTools):Flat{
 const rings=(q:CodeProfile)=>tools.profile(q).toPolygons() as unknown as Ring[];
 switch(p.kind){
  case 'circle':return {area:lost(p.segments)*p.radius**2,sag:stand(p.segments)*p.radius};
  case 'polygon':{const {arcs}=p;return arcs?totalFlat(arcs.bulges.map((bulge,i)=>{
   const arc=bulge?sketchBulgeArc(arcs.points[i],arcs.points[(i+1)%arcs.points.length],bulge):undefined;if(!arc)return FLAT;
   const n=arcSteps(arc.sweep,arcs.segments),step=Math.abs(arc.sweep)/n;return {area:arc.radius**2/2*n*(step-Math.sin(step)),sag:arc.radius*(1-Math.cos(step/2))};
  })):FLAT;}
  case 'text':return textOutlineLoss(p);
  case 'move':case 'rotate':return profileFaceting(p.profile,tools);
  case 'scale':{const f=profileFaceting(p.profile,tools);return {area:f.area*Math.abs(p.vector[0]*p.vector[1]),sag:f.sag*Math.max(...p.vector.map(Math.abs))};}
  case 'affine':{const f=profileFaceting(p.profile,tools),m=p.matrix;return {area:f.area*Math.abs(m[0]*m[4]-m[1]*m[3]),sag:f.sag*Math.max(Math.hypot(m[0],m[3]),Math.hypot(m[1],m[4]))};}
  case 'resize':{
   // The factor comes from the size of the shape, and that is itself drawn with straight sides.
   const f=profileFaceting(p.profile,tools),inner=tools.profile(p.profile).bounds(),outer=tools.profile(p).bounds(),s=[0,1].map(i=>(outer.max[i]-outer.min[i])/(inner.max[i]-inner.min[i]||1)),sag=f.sag*Math.max(...s),size=Math.min(...[0,1].map(i=>outer.max[i]-outer.min[i]));
   return {area:f.area*s[0]*s[1]+(sag?tools.profile(p).area()*4*sag/size:0),sag:sag*2};
  }
  case 'offset':{
   const f=profileFaceting(p.profile,tools),inner=rings(p.profile),r=Math.abs(p.distance);
   const rounds=p.round?turning(inner,p.distance>0):0;
   return {area:f.sag*length(rings(p))+f.area+lost(p.segments)*r*r*rounds,sag:f.sag+(p.round?stand(p.segments)*r:0)};
  }
  case 'hull':{const f=totalFlat(p.profiles.map(q=>profileFaceting(q,tools)));return f.sag?{area:f.sag*length(rings(p))+f.area,sag:f.sag}:FLAT;}
  case 'minkowski':{const fs=p.profiles.map(q=>profileFaceting(q,tools)),sag=fs.reduce((s,f)=>s+f.sag,0),area=fs.reduce((s,f)=>s+f.area,0);return sag?{area:sag*length(rings(p))+area,sag}:FLAT;}
  case 'union':case 'subtract':case 'intersect':return totalFlat(p.profiles.map(q=>profileFaceting(q,tools)));
  default:return FLAT;
 }
}
/** A turned profile: the straight steps round the axis, and the profile's own straight sides. */
function turned(rings:readonly Ring[],profile:Flat,degrees:number,segments:number):Faceting{
 const angle=Math.min(360,Math.abs(degrees)),steps=Math.max(1,Math.ceil(segments*angle/360)),sweep=angle*Math.PI/180,step=sweep/steps,reach=reachOf(rings);
 return {volume:moment(rings)*sweep*(1-Math.sin(step)/step)+profile.area*reach*sweep,sag:reach*(1-Math.cos(step/2))+profile.sag};
}
export function shapeFaceting(shape:CodeShape,tools:FacetingTools,cache=new Map<CodeShape,Faceting>()):Faceting{
 const known=cache.get(shape);if(known)return known;
 const under=(s:CodeShape)=>shapeFaceting(s,tools,cache),out=((): Faceting=>{
  switch(shape.kind){
   case 'cylinder':return {volume:lost(shape.segments)*shape.radius**2*shape.height,sag:stand(shape.segments)*shape.radius};
   case 'frustum':return {volume:lost(shape.segments)*shape.height/3*(shape.bottom**2+shape.bottom*shape.top+shape.top**2),sag:stand(shape.segments)*Math.max(shape.bottom,shape.top)};
   case 'sphere':return scaled(unitSphere(tools.module,shape.segments),[shape.radius,shape.radius,shape.radius]);
   case 'profile-extrude':{
    const f=profileFaceting(shape.profile,tools),grow=Math.max(1,...shape.scaleTop);
    if(shape.twist!==0&&Math.abs(shape.scaleTop[0]-shape.scaleTop[1])<1e-9&&shape.scaleTop[0]>0){
     return sweepFaceting(tools.profile(shape.profile),f,{path:{start:[0,0,0],segments:[{kind:'line',to:[0,0,shape.height]}]},twist:shape.twist,scale:shape.scaleTop[0],segments:Math.max(1,shape.steps-1)},tools.solid(shape).surfaceArea());
    }
    return {volume:f.area*shape.height*Math.max(1,shape.scaleTop[0]*shape.scaleTop[1]),sag:f.sag*grow};
   }
   case 'revolve':return turned(tools.profile(shape.profile).toPolygons() as unknown as Ring[],profileFaceting(shape.profile,tools),shape.angle,shape.segments);
   case 'sweep':return sweepFaceting(tools.profile(shape.profile),profileFaceting(shape.profile,tools),shape.sweep,tools.solid(shape).surfaceArea());
   case 'thread':return threadFaceting(shape.thread);
   case 'coil':return coilFaceting(tools.profile(shape.profile),profileFaceting(shape.profile,tools),shape.coil,tools.solid(shape).surfaceArea());
   case 'polyhedron':{
    if(!shape.smooth&&!shape.ruled)return NONE;
    // Between two rings each side is drawn as four triangles round its middle. Where the side is twisted, the true
    // (ruled) face lies beside them by at most a sixteenth of what the fourth corner misses the others' plane by, and
    // by a 48th on average (the integral of |v·(u − ½)| over the four triangles).
    const solid=tools.solid(shape),count=(shape.smooth??shape.ruled!)[0].length,last=Math.max(...shape.faces[shape.faces.length-1])+1,ring=(k:number)=>shape.points.slice(k*count,(k+1)*count),rings=shape.smooth?Array.from({length:Math.floor(last/count)},(_,k)=>ring(k)):shape.ruled!;
    let twist=0,off=0;
    for(let k=1;k<rings.length;k++)for(let i=0;i<count;i++){
     const n=(i+1)%count,[a,b,c,d]=[rings[k-1][i],rings[k-1][n],rings[k][n],rings[k][i]];if(!a||!b||!c||!d)continue;
     const u=c.map((x,m)=>x-a[m]),w=d.map((x,m)=>x-b[m]),normal=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],twice=Math.hypot(...normal);if(!(twice>1e-12))continue;
     const beside=Math.abs(normal.reduce((sum,x,m)=>sum+x*(a[m]-b[m]+c[m]-d[m]),0))/twice/16;twist=Math.max(twist,beside);off+=beside/3*twice/2;
    }
    const across=(r:readonly Vec3[])=>Math.hypot(...[0,1].map(x=>Math.max(...r.map(p=>p[x]))-Math.min(...r.map(p=>p[x])))),chords=shape.smooth?SMOOTH_LOFT_TOLERANCE*Math.min(...shape.smooth.map(across)):0;
    const whole=shape.smooth?Math.abs(smoothLoftVolume(smoothLoftCurves(shape.smooth))-solid.volume()):0;
    return {volume:whole+off+chords*solid.surfaceArea(),sag:twist+chords};
   }
   case 'move':case 'rotate':case 'mirror':case 'axisRotate':return under(shape.shape);
   case 'rib':return ribFaceting(under(shape.shape),shape.rib,tools.solid(shape).surfaceArea());
   case 'scale':return scaled(under(shape.shape),shape.vector);
   case 'affine':{const m=shape.matrix,columns=[0,1,2].map(c=>Math.hypot(m[c],m[4+c],m[8+c]));return scaled(under(shape.shape),columns);}
   case 'resize':{
    const f=under(shape.shape),inner=tools.solid(shape.shape).boundingBox(),outer=tools.solid(shape).boundingBox(),s=[0,1,2].map(i=>(outer.max[i]-outer.min[i])/(inner.max[i]-inner.min[i]||1)),g=scaled(f,s),size=Math.min(...[0,1,2].map(i=>outer.max[i]-outer.min[i]));
    return {volume:g.volume+(g.sag?tools.solid(shape).volume()*6*g.sag/size:0),sag:2*g.sag};
   }
   case 'repeat':{const f=under(shape.shape);return {volume:f.volume*shape.count,sag:f.sag};}
   case 'hull':{const f=total(shape.shapes.map(under));return f.sag?{volume:f.sag*tools.solid(shape).surfaceArea(),sag:f.sag}:NONE;}
   case 'minkowski':{const sag=shape.shapes.reduce((s,q)=>s+under(q).sag,0);return sag?{volume:sag*tools.solid(shape).surfaceArea(),sag}:NONE;}
   case 'union':case 'subtract':case 'intersect':return total(shape.shapes.map(under));
   default:return NONE;
  }
 })();
 cache.set(shape,out);return out;
}

/** The witness draws curves finer than the model asks: `times` as many sides (balls up to 256, the rest up to 2048). */
const more=(segments:number,times:number,most=2048)=>Math.max(segments,Math.min(most,segments*times));
function finerProfile(p:CodeProfile,times:number):CodeProfile{
 if(p.kind==='circle')return {...p,segments:more(p.segments,times)};
 if(p.kind==='polygon'&&p.arcs){const arcs={...p.arcs,segments:more(p.arcs.segments,times)};return {...p,arcs,contours:[pathContour(arcs)]};}
 if(p.kind==='offset')return {...p,segments:more(p.segments,times),profile:finerProfile(p.profile,times)};
 if('profiles'in p)return {...p,profiles:p.profiles.map(q=>finerProfile(q,times))};
 return 'profile'in p?{...p,profile:finerProfile(p.profile,times)}:p;
}
/** The same shape with finer curves (lofts keep the samples they were written with). */
export function finerShape(s:CodeShape,times:number):CodeShape{
 if(s.kind==='sphere')return {...s,segments:more(s.segments,times,256)};
 if(s.kind==='cylinder'||s.kind==='frustum')return {...s,segments:more(s.segments,times)};
 if(s.kind==='revolve')return {...s,segments:more(s.segments,times),profile:finerProfile(s.profile,times)};
 if(s.kind==='sweep')return {...s,sweep:{...s.sweep,segments:more(s.sweep.segments,times)},profile:finerProfile(s.profile,times)};
 if(s.kind==='thread')return {...s,thread:{...s.thread,segments:more(s.thread.segments,times,1024)}};
 if(s.kind==='coil')return {...s,coil:{...s.coil,segments:more(s.coil.segments,times,1024)},profile:finerProfile(s.profile,times)};
 if(s.kind==='profile-extrude')return {...s,...(s.twist!==0?{steps:more(s.steps,times)}:{}),profile:finerProfile(s.profile,times)};
 if('shapes'in s)return {...s,shapes:s.shapes.map(q=>finerShape(q,times))} as CodeShape;
 return 'shape'in s?{...s,shape:finerShape(s.shape,times)} as CodeShape:s;
}
/** The same model with finer circles in its primitives and sketches (a sketch circle takes up to 256 sides). */
export function finerDocument(doc:CadDocument,times:number):CadDocument{
 const nodes=Object.fromEntries(Object.entries(doc.nodes).map(([id,node])=>[id,'segments'in node&&typeof node.segments==='number'?{...node,segments:more(node.segments,times,node.kind==='sphere'?256:2048)}:node])) as CadDocument['nodes'];
 const circle=<T extends {segments:number}>(c:T):T=>({...c,segments:more(c.segments,times,256)});
 const sketches=doc.sketches&&Object.fromEntries(Object.entries(doc.sketches).map(([id,sketch])=>{
  const p=sketch.profile;return [id,p.kind==='circle'?{...sketch,profile:circle(p)}:p.kind==='region'?{...sketch,profile:{...p,loops:p.loops.map(loop=>loop.kind==='circle'?circle(loop):loop)}}:sketch];
 }));
 return {...doc,nodes,...(sketches?{sketches:sketches as CadDocument['sketches']}:{})};
}

/** Arcs of a sketch and the straight sides they are drawn with (sketch-outline.ts). */
function sketchFaceting(profile:SketchProfile,doc:CadDocument):Flat{
 const value=(v:Parameters<typeof featureValue>[0])=>featureValue(v,doc),circle=(radius:number,segments:number):Flat=>({area:lost(segments)*radius**2,sag:stand(segments)*radius});
 const outline=(points:readonly SketchPoint[],bulges?:readonly number[]):Flat=>totalFlat((bulges??[]).map((bulge,i)=>{
  if(!bulge)return FLAT;
  const a=points[i],b=points[(i+1)%points.length],arc=sketchBulgeArc(a,b,bulge);if(!arc)return FLAT;
  const n=sketchBulgeTessellation(a,b,bulge,points.length)?.segments??1,step=Math.abs(arc.sweep)/n;
  return {area:arc.radius**2/2*n*(step-Math.sin(step)),sag:arc.radius*(1-Math.cos(step/2))};
 }));
 const loop=(entry:SketchLoop):Flat=>entry.kind==='circle'?circle(value(entry.radius),entry.segments):outline(entry.points,entry.bulges);
 switch(profile.kind){
  case 'circle':return circle(value(profile.radius),profile.segments);
  case 'outline':return outline(profile.points,profile.bulges);
  case 'region':return totalFlat(profile.loops.map(loop));
  case 'drawing':return totalFlat(drawingRegions(profile).flatMap(({outer,holes})=>[outer,...holes]).map(l=>l.kind==='circle'?circle(l.radius,l.segments):outline(l.points,l.bulges)));
  default:return FLAT;
 }
}
export function nodeFaceting(doc:CadDocument,id:string,tools:FacetingTools,cache=new Map<string,Faceting>()):Faceting{
 const known=cache.get(id);if(known)return known;
 const node=doc.nodes[id],under=(input:string)=>nodeFaceting(doc,input,tools,cache);
 const own=((): Faceting=>{
  switch(node.kind){
   case 'mesh':return node.surface?NONE:meshFaceting(node);
   case 'cylinder':return {volume:lost(node.segments)*node.radius**2*node.height,sag:stand(node.segments)*node.radius};
   case 'sphere':return scaled(unitSphere(tools.module,node.segments),[node.radius,node.radius,node.radius]);
   case 'hole':return turned([holeProfile(node) as unknown as Ring],FLAT,360,node.segments);
   case 'code':return shapeFaceting(tools.script(node),tools);
   case 'extrusion':{const f=sketchFaceting(doc.sketches![node.sketchId].profile,doc);return {volume:f.area*evaluateExtrusion(node,doc).distance,sag:f.sag};}
   case 'revolution':{const {contour,angle,axisOffset,axis2d}=evaluateRevolution(node,doc),outer=contour.map(([x,y]):[number,number]=>axis2d?[(x-axis2d.origin[0])*axis2d.radial[0]+(y-axis2d.origin[1])*axis2d.radial[1],(x-axis2d.origin[0])*axis2d.dir[0]+(y-axis2d.origin[1])*axis2d.dir[1]]:[x-axisOffset,y]);return turned([outer],sketchFaceting(doc.sketches![node.sketchId].profile,doc),angle,tools.turnSegments);}
   case 'mirror':case 'split':return under(node.source);
   case 'rib':return ribFaceting(under(node.source),evaluateRib(node,doc),tools.local(id).surfaceArea());
   case 'pattern':{const f=under(node.source);return {volume:f.volume*evaluatePattern(node,doc).count,sag:f.sag};}
   case 'boolean':return total(node.inputs.map(under));
   case 'instance':{const source=doc.nodes[node.source];under(node.source);return scaled(cache.get('local:'+node.source)??NONE,source.transform.scale);}
   case 'exact-feature':case 'loft':case 'exact-body':{
    const mesh=tools.local(id).getMesh(),positions=Array.from({length:3*mesh.numVert},(_,i)=>mesh.vertProperties[Math.floor(i/3)*mesh.numProp+i%3]),{sag,area}=curvedSurface(positions,mesh.triVerts),most=Math.min(sag*1.5,tools.displaySag(node));
    return {volume:most*area,sag:most};
   }
   default:return NONE;
  }
 })();
 cache.set('local:'+id,own);
 const out=scaled(own,node.transform.scale as Vec3);cache.set(id,out);return out;
}
