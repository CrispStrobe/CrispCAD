// SPDX-License-Identifier: BSD-3-Clause
// IGES entities → closed shells → AP214 STEP text for the exact kernel's strict reader.
//
// Solids come from manifold solid B-rep objects (186, with their shells, faces, loops, edges and
// vertices 514/510/508/504/502), from closed shells (514 form 1), and from surfaces (trimmed 144,
// bounded 143, and untrimmed 128, 118, 120, 122, bounded planes 108) stitched along shared edges
// into closed shells. Subfigure instances (408 of 308) and transformation matrices (124) place
// them; the global units and model scale turn them into millimetres. Every face boundary is
// oriented on its surface here (in the surface's parameters), so the kernel gets consistent faces.
// Everything else is reported, by entity type and directory entry, never dropped silently.
//
// Clean-room provenance: written for CrispCAD from the public IGES 5.3 specification (US Product
// Data Association / NIST) and general knowledge of the format; no existing IGES implementation
// (OpenCASCADE, occt-import-js, FreeCAD or any other GPL/LGPL code) was read or copied. See
// docs/IGES-IMPORT.md.
import {getLocale,t} from '@brickwright/cad-core';
import {IgesError} from './errors.js';
import type {IgesEntity,IgesFile,IgesParameter} from './read.js';
import {igesNumber,readIges} from './read.js';
import type {Affine,Curve,Surface,V3} from './geometry.js';
import {IDENTITY,add,apply,compose,cross,curvePoint,curveRange,curveSampleCount,determinant,dist,dot,invertSurface,len,linear,loopWinding,mul,nurbsIsoCurve,nurbsMakeCompatible,perpendicular,scaling,similarityScale,sub,surfaceDomain,surfacePoint,transformCurve,unit} from './geometry.js';
import type {StepBody,StepBound,StepEdge,StepFace,StepModel,StepShell} from './step.js';
import {writeStep} from './step.js';

/** Bodies one IGES import may produce (the STEP import's limit). */
export const MAX_IGES_BODIES=64;
/** Faces in all bodies of one file. */
export const MAX_IGES_FACES=20_000;
/** Subfigure instances (408) one file may expand, nested ones included. */
export const MAX_IGES_INSTANCES=1_000;
/** Control points of one B-spline curve or surface. */
export const MAX_IGES_POLES=250_000;
/** Nesting of composite curves, subfigures and transformation chains. */
const MAX_DEPTH=16;
/** The STEP text handed to the kernel (its STEP import limit). */
export const MAX_IGES_STEP_CHARS=64*1024*1024;

/** English names of IGES entity types (translated where they are shown). */
export const IGES_ENTITY_NAMES:Readonly<Record<number,string>>={
 0:'null entity',100:'circular arc',102:'composite curve',104:'conic arc',106:'copious data',108:'plane',110:'line',112:'parametric spline curve',
 114:'parametric spline surface',116:'point',118:'ruled surface',120:'surface of revolution',122:'tabulated cylinder',123:'direction',
 124:'transformation matrix',125:'flash',126:'rational B-spline curve',128:'rational B-spline surface',130:'offset curve',132:'connect point',
 134:'node',136:'finite element',138:'nodal displacement and rotation',140:'offset surface',141:'boundary',142:'curve on a parametric surface',
 143:'bounded surface',144:'trimmed surface',146:'nodal results',148:'element results',150:'block',152:'right angular wedge',
 154:'right circular cylinder',156:'right circular cone frustum',158:'sphere',160:'torus',162:'solid of revolution',164:'solid of linear extrusion',
 168:'ellipsoid',180:'boolean tree',182:'selected component',184:'solid assembly',186:'manifold solid B-rep object',190:'plane surface',
 192:'right circular cylindrical surface',194:'right circular conical surface',196:'spherical surface',198:'toroidal surface',
 202:'angular dimension',204:'curve dimension',206:'diameter dimension',208:'flag note',210:'general label',212:'general note',213:'new general note',
 214:'leader (arrow)',216:'linear dimension',218:'ordinate dimension',220:'point dimension',222:'radius dimension',228:'general symbol',230:'sectioned area',
 302:'associativity definition',304:'line font definition',306:'macro definition',308:'subfigure definition',310:'text font definition',
 312:'text display template',314:'color definition',316:'units data',320:'network subfigure definition',322:'attribute table definition',
 402:'associativity instance',404:'drawing',406:'property',408:'singular subfigure instance',410:'view',412:'rectangular array subfigure instance',
 414:'circular array subfigure instance',416:'external reference',418:'nodal load/constraint',420:'network subfigure instance',
 422:'attribute table instance',430:'solid instance',502:'vertex list',504:'edge list',508:'loop',510:'face',514:'shell',
};
/** German names of IGES entity types. */
const IGES_ENTITY_NAMES_DE:Readonly<Record<number,string>>={
 0:'Null-Entität',100:'Kreisbogen',102:'zusammengesetzte Kurve',104:'Kegelschnittbogen',106:'Copious Data',108:'Ebene',110:'Linie',112:'parametrische Spline-Kurve',
 114:'parametrische Spline-Fläche',116:'Punkt',118:'Regelfläche',120:'Rotationsfläche',122:'tabellierter Zylinder',123:'Richtung',
 124:'Transformationsmatrix',125:'Flash',126:'rationale B-Spline-Kurve',128:'rationale B-Spline-Fläche',130:'Offsetkurve',132:'Verbindungspunkt',
 134:'Knoten',136:'finites Element',138:'Knotenverschiebung und -drehung',140:'Offsetfläche',141:'Rand',142:'Kurve auf einer parametrischen Fläche',
 143:'begrenzte Fläche',144:'getrimmte Fläche',146:'Knotenergebnisse',148:'Elementergebnisse',150:'Quader',152:'rechtwinkliger Keil',
 154:'gerader Kreiszylinder',156:'gerader Kreiskegelstumpf',158:'Kugel',160:'Torus',162:'Rotationskörper',164:'Extrusionskörper',
 168:'Ellipsoid',180:'boolescher Baum',182:'ausgewählte Komponente',184:'Körperbaugruppe',186:'B-Rep-Volumenkörper (Manifold Solid)',190:'ebene Fläche',
 192:'gerade Kreiszylinderfläche',194:'gerade Kreiskegelfläche',196:'Kugelfläche',198:'Torusfläche',
 202:'Winkelmaß',204:'Kurvenmaß',206:'Durchmessermaß',208:'Fahnennotiz',210:'allgemeine Beschriftung',212:'allgemeine Notiz',213:'neue allgemeine Notiz',
 214:'Hinweislinie (Pfeil)',216:'Längenmaß',218:'Ordinatenmaß',220:'Punktmaß',222:'Radiusmaß',228:'allgemeines Symbol',230:'Schnittfläche',
 302:'Assoziativitätsdefinition',304:'Linienartdefinition',306:'Makrodefinition',308:'Unterfigur-Definition',310:'Schriftdefinition',
 312:'Textanzeigevorlage',314:'Farbdefinition',316:'Einheitendaten',320:'Netzwerk-Unterfigur-Definition',322:'Attributtabellendefinition',
 402:'Assoziativitätsinstanz',404:'Zeichnung',406:'Eigenschaft',408:'einzelne Unterfigur-Instanz',410:'Ansicht',412:'rechteckige Unterfigur-Anordnung',
 414:'kreisförmige Unterfigur-Anordnung',416:'externer Verweis',418:'Knotenlast/-randbedingung',420:'Netzwerk-Unterfigur-Instanz',
 422:'Attributtabelleninstanz',430:'Körperinstanz',502:'Eckpunktliste',504:'Kantenliste',508:'Schleife',510:'Fläche',514:'Schale',
};
/** The entity type's name in the current locale. */
export const igesEntityName=(type:number)=>(getLocale()==='de'?IGES_ENTITY_NAMES_DE[type]:IGES_ENTITY_NAMES[type])??t('unknown entity');
const describe=(e:IgesEntity)=>t`entity ${e.type} (${igesEntityName(e.type)}) at directory entry ${e.de}`;

const CURVES=new Set([100,102,104,106,110,112,116,123,126,130,142]);
const SURFACES=new Set([108,114,118,120,122,128,140,143,144,190,192,194,196,198]);
const STANDARD_COLORS:Record<number,string>={1:'#000000',2:'#ff0000',3:'#00ff00',4:'#0000ff',5:'#ffff00',6:'#ff00ff',7:'#00ffff',8:'#ffffff'};

/** A curve walked forwards (`reversed` false) or backwards over its range. */
interface Seg {readonly curve:Curve;readonly reversed:boolean}
const segPoint=(s:Seg,f:number)=>{const [a,b]=curveRange(s.curve);return curvePoint(s.curve,s.reversed?b+(a-b)*f:a+(b-a)*f);};
const reverseSeg=(s:Seg):Seg=>({curve:s.curve,reversed:!s.reversed});
interface RawLoop {segs:Seg[];outer:boolean}
interface RawFace {surface:Surface;loops:RawLoop[];source:IgesEntity;color:number;
 /** From a B-rep (186/514): the file's own face orientation (true: outward along the surface normal). */
 outward?:boolean}
export type IgesCsgNode=
 |{readonly kind:'leaf';readonly stepIndex:number}
 |{readonly kind:'boolean';readonly op:'union'|'intersect'|'subtract';readonly left:IgesCsgNode;readonly right:IgesCsgNode};
type PendingCsg=
 |{readonly kind:'leaf';readonly faces:RawFace[];readonly voids:RawFace[][];readonly source:IgesEntity}
 |{readonly kind:'boolean';readonly op:'union'|'intersect'|'subtract';readonly left:PendingCsg;readonly right:PendingCsg};
interface Pending {faces:RawFace[];voids:RawFace[][];csg?:PendingCsg;source:IgesEntity;name:string;color:number;subfig?:{key:string;affine:Affine}}

export interface IgesTranslation {
 readonly step:string;
 readonly stepBodyCount:number;
 readonly bodies:readonly {name:string;color:string|null;faces:number;csg?:IgesCsgNode;copyOf?:{source:number;affine:Affine}}[];
 /** What was read, built and left out (translated lines). */
 readonly report:readonly string[];
}

/**
 * Translate an IGES file into AP214 STEP text holding its closed solids. Refuses (IgesError) a file
 * that is not readable IGES, one without a closed solid, surfaces that do not close, and geometry
 * this reader cannot carry over exactly, naming the entity.
 */
export function igesToStep(bytes:Uint8Array,fileName:string):IgesTranslation{
 const file=readIges(bytes);
 return new Translator(file,fileName).run();
}

class Translator{
 private readonly unit:Affine;
 private readonly used=new Set<number>();
 private readonly matrices=new Map<number,Affine>();
 private instances=0;
 private readonly notes:string[]=[];
 constructor(private readonly file:IgesFile,private readonly fileName:string){
  this.unit=scaling(file.global.unitMm/file.global.modelScale);
 }

 // ------------------------------------------------------------ parameters
 private params(e:IgesEntity){return this.file.parameters(e);}
 private num(e:IgesEntity,p:readonly IgesParameter[],i:number,fallback?:number):number{
  const q=p[i];
  if(!q||q.text===''){if(fallback!==undefined)return fallback;throw new IgesError(t`The IGES file is malformed: ${describe(e)} is missing parameter ${i+1}.`);}
  const v=igesNumber(q.text);
  if(!Number.isFinite(v)||q.string)throw new IgesError(t`The IGES file is malformed: parameter ${i+1} of ${describe(e)} is not a number.`);
  return v;
 }
 private int(e:IgesEntity,p:readonly IgesParameter[],i:number,fallback?:number):number{
  const v=this.num(e,p,i,fallback);
  if(!Number.isInteger(v))throw new IgesError(t`The IGES file is malformed: parameter ${i+1} of ${describe(e)} is not an integer.`);
  return v;
 }
 private count(e:IgesEntity,p:readonly IgesParameter[],i:number,max:number):number{
  const v=this.int(e,p,i);
  if(v<0||v>max)throw new IgesError(t`The IGES file is malformed: parameter ${i+1} of ${describe(e)} is out of range.`);
  return v;
 }
 private ref(e:IgesEntity,p:readonly IgesParameter[],i:number):IgesEntity{
  const v=Math.abs(this.int(e,p,i));
  const child=this.file.entity(v);
  if(!child)throw new IgesError(t`The IGES file is malformed: ${describe(e)} points to directory entry ${v}, which does not exist.`);
  return child;
 }
 private point(e:IgesEntity,p:readonly IgesParameter[],i:number):V3{return [this.num(e,p,i),this.num(e,p,i+1),this.num(e,p,i+2)];}
 private unsupported(e:IgesEntity,what:string):never{throw new IgesError(t`${describe(e)}: ${what}`,'unsupported');}

 // ------------------------------------------------------------ placement
 /** The entity's own transformation (its 124 chain), definition space → parent space. */
 private matrix(e:IgesEntity,depth=0):Affine{
  return e.transform?this.matrixEntity(e.transform,e,depth):IDENTITY;
 }
 private matrixEntity(de:number,owner:IgesEntity,depth=0):Affine{
  const cached=this.matrices.get(de);if(cached)return cached;
  if(depth>MAX_DEPTH)throw new IgesError(t`The IGES file is malformed: the transformation matrices of ${describe(owner)} are nested too deep or form a cycle.`);
  const m=this.file.entity(de);
  if(!m||m.type!==124)throw new IgesError(t`The IGES file is malformed: ${describe(owner)} names directory entry ${de} as its transformation, which is not a transformation matrix (124).`);
  this.used.add(m.de);
  const p=this.params(m),v=Array.from({length:12},(_,i)=>this.num(m,p,i));
  const own:Affine={m:[v[0],v[1],v[2],v[4],v[5],v[6],v[8],v[9],v[10]],t:[v[3],v[7],v[11]]};
  if(!own.m.every(Number.isFinite)||Math.abs(own.m[0]*(own.m[4]*own.m[8]-own.m[5]*own.m[7])-own.m[1]*(own.m[3]*own.m[8]-own.m[5]*own.m[6])+own.m[2]*(own.m[3]*own.m[7]-own.m[4]*own.m[6]))<1e-12)
   throw new IgesError(t`${describe(m)} is singular, so the geometry it places cannot be read.`,'unsupported');
  const out=compose(this.matrix(m,depth+1),own);
  this.matrices.set(de,out);
  return out;
 }
 private place(parent:Affine,e:IgesEntity){this.used.add(e.de);return compose(parent,this.matrix(e));}

 // ------------------------------------------------------------ curves
 /** The curve entity as segments in parent space, in the order and direction it runs. */
 private curve(e:IgesEntity,parent:Affine,depth=0):Seg[]{
  if(depth>MAX_DEPTH)throw new IgesError(t`The IGES file is malformed: composite curves are nested too deep or form a cycle at ${describe(e)}.`);
  const a=this.place(parent,e),p=this.params(e);
  switch(e.type){
   case 110:{
    if(e.form!==0)this.unsupported(e,t('an unbounded line cannot bound a face.'));
    return [{curve:{kind:'line',p:apply(a,this.point(e,p,0)),q:apply(a,this.point(e,p,3))},reversed:false}];
   }
   case 100:{
    const z=this.num(e,p,0),c:V3=[this.num(e,p,1),this.num(e,p,2),z],s:V3=[this.num(e,p,3),this.num(e,p,4),z],f:V3=[this.num(e,p,5),this.num(e,p,6),z];
    const r=dist(c,s);
    if(!(r>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has zero radius.`);
    const x=unit(sub(s,c)),y=cross([0,0,1],x),d=sub(f,c);
    let sweep=Math.atan2(dot(d,y),dot(d,x));
    if(sweep<=1e-12)sweep+=2*Math.PI;
    return [{curve:transformCurve({kind:'circle',c,n:[0,0,1],x,r,a0:0,a1:sweep},a),reversed:false}];
   }
   case 104:return [{curve:transformCurve(this.conicArc(e,p),a),reversed:false}];
   case 112:return [{curve:transformCurve(this.parametricSplineCurve(e,p),a),reversed:false}];
   case 126:return [{curve:transformCurve(this.bsplineCurve(e,p),a),reversed:false}];
   case 102:{
    const n=this.count(e,p,0,100_000),out:Seg[]=[];
    for(let i=0;i<n;i++)out.push(...this.curve(this.ref(e,p,1+i),a,depth+1));
    return out;
   }
   case 106:{
    const ip=this.int(e,p,0),n=this.count(e,p,1,1_000_000);
    if(![11,12,13,63].includes(e.form))this.unsupported(e,t('copious data that is a set of points, not a polyline, cannot bound a face.'));
    const pts:V3[]=[];
    if(ip===1){const z=this.num(e,p,2);for(let i=0;i<n;i++)pts.push([this.num(e,p,3+2*i),this.num(e,p,4+2*i),z]);}
    else if(ip===2)for(let i=0;i<n;i++)pts.push(this.point(e,p,2+3*i));
    else if(ip===3)for(let i=0;i<n;i++)pts.push(this.point(e,p,2+6*i));
    else throw new IgesError(t`The IGES file is malformed: ${describe(e)} has an unknown interpretation flag.`);
    if(e.form===63&&pts.length>1&&dist(pts[0],pts[pts.length-1])>0)pts.push(pts[0]);
    const out:Seg[]=[];
    for(let i=0;i+1<pts.length;i++)if(dist(pts[i],pts[i+1])>0)out.push({curve:{kind:'line',p:apply(a,pts[i]),q:apply(a,pts[i+1])},reversed:false});
    return out;
   }
   case 130:{
    const flag=this.int(e,p,1,1);
    if(flag!==1)this.unsupported(e,t('only constant-distance offset curves (flag 1) are supported.'));
    const d1=this.num(e,p,5,0);
    const v=unit([this.num(e,p,9,0),this.num(e,p,10,0),this.num(e,p,11,1)]);
    if(!(len(v)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero direction.`);
    const baseSegs=this.curve(this.ref(e,p,0),IDENTITY,depth+1);
    if(!baseSegs.length)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a degenerate profile.`);
    const fwd=baseSegs.map(s=>s.reversed?reversedCurve(s.curve):s.curve);
    const off:Curve[]=fwd.map(c=>{
     if(c.kind==='line'){
      const dir=unit(sub(c.q,c.p)),perp=cross(v,dir),pl=len(perp);
      if(!(pl>1e-9))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero direction.`);
      const shift=mul(perp,d1/pl);
      return {kind:'line',p:add(c.p,shift),q:add(c.q,shift)};
     }
     if(c.kind==='circle'){
      const align=dot(v,c.n);
      if(Math.abs(align)<1-1e-6)this.unsupported(e,t('offset curves are supported for coplanar lines and circular arcs only.'));
      const newR=c.r+(align>=0?-1:1)*d1;
      if(!(newR>1e-9*Math.max(1,c.r)))throw new IgesError(t`The IGES file is malformed: ${describe(e)} offsets the curve to a non-positive radius.`);
      return {...c,r:newR};
     }
     return this.unsupported(e,t('offset curves are supported for coplanar lines and circular arcs only.'));
    });
    if(off.length>1){
     const [rFirst]=curveRange(fwd[0]),[,rLast]=curveRange(fwd[fwd.length-1]);
     const pFirst=curvePoint(fwd[0],rFirst),pLast=curvePoint(fwd[fwd.length-1],rLast);
     const closed=dist(pFirst,pLast)<=1e-6*Math.max(1,len(pFirst));
     const count=closed?off.length:off.length-1;
     for(let i=0;i<count;i++){
      const c1=off[i],c2=off[(i+1)%off.length];
      const [,e1]=curveRange(c1),[s2]=curveRange(c2);
      if(dist(curvePoint(c1,e1),curvePoint(c2,s2))<=1e-7*Math.max(1,Math.abs(d1)))continue;
      if(c1.kind==='line'&&c2.kind==='line'){
       const dv1=sub(c1.q,c1.p),dv2=sub(c2.q,c2.p),dp=sub(c2.p,c1.p);
       const denom=dot(cross(dv1,dv2),v);
       if(Math.abs(denom)>1e-10*len(dv1)*len(dv2)){
        const miter=add(c1.p,mul(dv1,dot(cross(dp,dv2),v)/denom));
        off[i]={kind:'line',p:c1.p,q:miter};
        off[(i+1)%off.length]={kind:'line',p:miter,q:c2.q};
       }
      }
     }
    }
    if(off.length===1&&p[12]?.text&&p[13]?.text){
     const tt1=this.num(e,p,12),tt2=this.num(e,p,13),c0=off[0];
     if(tt2>tt1){
      if(c0.kind==='line'&&tt1>=0&&tt2<=1+1e-9){
       const s=Math.max(0,tt1),f=Math.min(1,tt2);
       off[0]={kind:'line',p:curvePoint(c0,s),q:curvePoint(c0,f)};
      }else if(c0.kind==='circle'&&tt1>=c0.a0-1e-9&&tt2<=c0.a1+1e-9){
       off[0]={...c0,a0:Math.max(c0.a0,tt1),a1:Math.min(c0.a1,tt2)};
      }
     }
    }
    return off.map(c=>({curve:transformCurve(c,a),reversed:false}));
   }
   case 142:{
    // Curve on a surface: its model-space curve.
    const c=this.int(e,p,3,0);
    if(!c)this.unsupported(e,t('the curve on a surface has no model-space curve.'));
    return this.curve(this.ref(e,p,3),a,depth+1);
   }
   default:
    return this.unsupported(e,t('this curve type is not supported.'));
  }
 }
 private bsplineCurve(e:IgesEntity,p:readonly IgesParameter[]):Extract<Curve,{kind:'nurbs'}>{
  const k=this.int(e,p,0),m=this.int(e,p,1);
  if(k<1||m<1||m>25||k+1>MAX_IGES_POLES||m>k)throw new IgesError(k+1>MAX_IGES_POLES?t`${describe(e)} has more than ${MAX_IGES_POLES} control points.`:t`The IGES file is malformed: ${describe(e)} has an invalid degree or control point count.`,k+1>MAX_IGES_POLES?'unsupported':'invalid-input');
  const polynomial=this.int(e,p,4,0)===1;
  let i=6;
  const knots:number[]=[];for(let j=0;j<k+m+2;j++)knots.push(this.num(e,p,i++));
  const weights:number[]=[];for(let j=0;j<=k;j++)weights.push(this.num(e,p,i++));
  const poles:V3[]=[];for(let j=0;j<=k;j++){poles.push(this.point(e,p,i));i+=3;}
  const t0=this.num(e,p,i),t1=this.num(e,p,i+1);
  this.checkKnots(e,knots);
  if(weights.some(w=>!(w>0)))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a weight that is not positive.`);
  if(!(t1>t0)||t0<knots[m]-1e-9*Math.abs(knots[m]||1)||t1>knots[k+1]+1e-9*Math.abs(knots[k+1]||1))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a parameter range outside its knots.`);
  const rational=!polynomial&&weights.some(w=>Math.abs(w-weights[0])>1e-12*weights[0]);
  return {kind:'nurbs',degree:m,knots,poles,weights:rational?weights:null,t0:Math.max(t0,knots[m]),t1:Math.min(t1,knots[k+1])};
 }
 /** Entity 104 (conic arc): A x² + B xy + C y² + D x + E y + F = 0 in z = ZT from (X1,Y1) to (X2,Y2),
  * converted exactly to a rational quadratic NURBS curve (clean-room IGES 5.3 analytic conic math). */
 private conicArc(e:IgesEntity,p:readonly IgesParameter[]):Extract<Curve,{kind:'nurbs'}>{
  const A=this.num(e,p,0),B=this.num(e,p,1),C=this.num(e,p,2),D=this.num(e,p,3),E=this.num(e,p,4),F=this.num(e,p,5);
  const z=this.num(e,p,6),x1=this.num(e,p,7),y1=this.num(e,p,8),x2=this.num(e,p,9),y2=this.num(e,p,10);
  const disc=B*B-4*A*C;
  const scale=Math.max(Math.abs(A),Math.abs(B),Math.abs(C),1);
  // Ellipse (form 1 or negative discriminant): rotate to principal axes and split into ≤90° rational quadratic spans.
  if(e.form===1||(e.form===0&&disc<-1e-12*scale*scale)){
   const theta=Math.abs(B)>1e-14||Math.abs(A-C)>1e-14?0.5*Math.atan2(B,A-C):0;
   const cs=Math.cos(theta),sn=Math.sin(theta);
   const Ap=A*cs*cs+B*cs*sn+C*sn*sn,Cp=A*sn*sn-B*cs*sn+C*cs*cs;
   const Dp=D*cs+E*sn,Ep=-D*sn+E*cs;
   if(Math.abs(Ap)<1e-14||Math.abs(Cp)<1e-14||Ap*Cp<=0)throw new IgesError(t`The IGES file is malformed: ${describe(e)} is a degenerate ellipse.`);
   const u0=-Dp/(2*Ap),v0=-Ep/(2*Cp),Fp=F-Ap*u0*u0-Cp*v0*v0;
   const rx2=-Fp/Ap,ry2=-Fp/Cp;
   if(!(rx2>0&&ry2>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has non-positive ellipse axes.`);
   const rx=Math.sqrt(rx2),ry=Math.sqrt(ry2);
   const toLocal=(x:number,y:number):[number,number]=>[x*cs+y*sn-u0,-x*sn+y*cs-v0];
   const toWorld=(u:number,v:number):V3=>{const U=u+u0,V=v+v0;return [U*cs-V*sn,U*sn+V*cs,z];};
   const [lu1,lv1]=toLocal(x1,y1),[lu2,lv2]=toLocal(x2,y2);
   const t0=Math.atan2(lv1/ry,lu1/rx);
   let sweep=Math.atan2(lv2/ry,lu2/rx)-t0;
   if(sweep<=1e-12)sweep+=2*Math.PI;
   const spans=Math.max(1,Math.ceil(sweep/(Math.PI/2))),dt=sweep/spans,wMid=Math.cos(dt/2);
   const poles:V3[]=[],weights:number[]=[],knots:number[]=[0,0,0];
   const pt=(ang:number)=>toWorld(rx*Math.cos(ang),ry*Math.sin(ang));
   poles.push(pt(t0));weights.push(1);
   for(let i=0;i<spans;i++){
    const a0=t0+i*dt,a1=a0+dt,am=a0+dt/2;
    poles.push(toWorld(rx*Math.cos(am)/wMid,ry*Math.sin(am)/wMid),pt(a1));
    weights.push(wMid,1);
    const knot=(i+1)/spans;
    knots.push(knot,knot);if(i===spans-1)knots.push(knot);
   }
   return {kind:'nurbs',degree:2,knots,poles,weights,t0:0,t1:1};
  }
  // Parabola (form 3 or zero discriminant) and hyperbola (form 2 or positive discriminant):
  // exact rational quadratic Bézier via tangent intersection P1 (weight w=1 for parabola, solved from branch midpoint for hyperbola).
  const grad=(x:number,y:number):[number,number]=>[2*A*x+B*y+D,B*x+2*C*y+E];
  const g1=grad(x1,y1),g2=grad(x2,y2);
  const t1x=-g1[1],t1y=g1[0],t2x=-g2[1],t2y=g2[0];
  const det=t1x*t2y-t1y*t2x;
  if(Math.abs(det)<1e-14)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has parallel endpoint tangents.`);
  const dx=x2-x1,dy=y2-y1,s=(dx*t2y-dy*t2x)/det;
  const px=x1+s*t1x,py=y1+s*t1y;
  const P0:V3=[x1,y1,z],P1:V3=[px,py,z],P2:V3=[x2,y2,z];
  if(e.form===3||(e.form===0&&Math.abs(disc)<=1e-12*scale*scale)){
   return {kind:'nurbs',degree:2,knots:[0,0,0,1,1,1],poles:[P0,P1,P2],weights:null,t0:0,t1:1};
  }
  // Hyperbola: intersect the shoulder ray from midpoint M02=(P0+P2)/2 through P1 with Q(x,y)=0 to solve exact weight w.
  const mx=(x1+x2)/2,my=(y1+y2)/2,vx=px-mx,vy=py-my;
  const qa=A*vx*vx+B*vx*vy+C*vy*vy,qb=2*A*mx*vx+B*(mx*vy+my*vx)+2*C*my*vy+D*vx+E*vy,qc=A*mx*mx+B*mx*my+C*my*my+D*mx+E*my+F;
  const qd=qb*qb-4*qa*qc;
  if(!(qd>=0)||Math.abs(qa)<1e-14)throw new IgesError(t`The IGES file is malformed: ${describe(e)} is a degenerate hyperbola.`);
  const sq=Math.sqrt(qd),r1=(-qb+sq)/(2*qa),r2=(-qb-sq)/(2*qa);
  const lam=[r1,r2].find(r=>r>1e-9&&r<1-1e-9);
  if(lam===undefined)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has endpoints on different hyperbola branches.`);
  const w=lam/(1-lam);
  return {kind:'nurbs',degree:2,knots:[0,0,0,1,1,1],poles:[P0,P1,P2],weights:[1,w,1],t0:0,t1:1};
 }
 /** Entity 112 (parametric spline curve): piecewise cubic polynomials converted exactly to degree-3 NURBS. */
 private parametricSplineCurve(e:IgesEntity,p:readonly IgesParameter[]):Extract<Curve,{kind:'nurbs'}>{
  const n=this.count(e,p,3,100_000);
  if(3*n+1>MAX_IGES_POLES)throw new IgesError(t`${describe(e)} has more than ${MAX_IGES_POLES} control points.`,'unsupported');
  const T:number[]=[];
  for(let i=0;i<=n;i++)T.push(this.num(e,p,4+i));
  for(let i=1;i<=n;i++)if(!(T[i]>T[i-1]))throw new IgesError(t`The IGES file is malformed: the breakpoints of ${describe(e)} must strictly increase.`);
  const poles:V3[]=[],knots:number[]=[T[0],T[0],T[0],T[0]];
  let idx=5+n;
  for(let seg=0;seg<n;seg++){
   const h=T[seg+1]-T[seg],h2=h*h,h3=h2*h;
   const ax=this.num(e,p,idx++),bx=this.num(e,p,idx++),cx=this.num(e,p,idx++),dx=this.num(e,p,idx++);
   const ay=this.num(e,p,idx++),by=this.num(e,p,idx++),cy=this.num(e,p,idx++),dy=this.num(e,p,idx++);
   const az=this.num(e,p,idx++),bz=this.num(e,p,idx++),cz=this.num(e,p,idx++),dz=this.num(e,p,idx++);
   const b0:V3=[ax,ay,az];
   const b1:V3=[ax+bx*h/3,ay+by*h/3,az+bz*h/3];
   const b2:V3=[ax+2*bx*h/3+cx*h2/3,ay+2*by*h/3+cy*h2/3,az+2*bz*h/3+cz*h2/3];
   const b3:V3=[ax+bx*h+cx*h2+dx*h3,ay+by*h+cy*h2+dy*h3,az+bz*h+cz*h2+dz*h3];
   if(seg===0)poles.push(b0);
   poles.push(b1,b2,b3);
   knots.push(T[seg+1],T[seg+1],T[seg+1]);
   if(seg===n-1)knots.push(T[seg+1]);
  }
  return {kind:'nurbs',degree:3,knots,poles,weights:null,t0:T[0],t1:T[n]};
 }
 /** Entity 114 (parametric spline surface): piecewise bicubic polynomials converted exactly to degree-(3,3) NURBS. */
 private parametricSplineSurface(e:IgesEntity,p:readonly IgesParameter[],a:Affine):{surface:Surface;boundary:()=>Seg[]}{
  const m=this.count(e,p,2,10_000),n=this.count(e,p,3,10_000);
  if((3*m+1)*(3*n+1)>MAX_IGES_POLES)throw new IgesError(t`${describe(e)} has more than ${MAX_IGES_POLES} control points.`,'unsupported');
  const tu:number[]=[],tv:number[]=[];
  let idx=4;
  for(let i=0;i<=m;i++)tu.push(this.num(e,p,idx++));
  for(let j=0;j<=n;j++)tv.push(this.num(e,p,idx++));
  for(let i=1;i<=m;i++)if(!(tu[i]>tu[i-1]))throw new IgesError(t`The IGES file is malformed: the U breakpoints of ${describe(e)} must strictly increase.`);
  for(let j=1;j<=n;j++)if(!(tv[j]>tv[j-1]))throw new IgesError(t`The IGES file is malformed: the V breakpoints of ${describe(e)} must strictly increase.`);
  const M=[[1,0,0,0],[1,1/3,0,0],[1,2/3,1/3,0],[1,1,1,1]];
  const poles:V3[][]=Array.from({length:3*m+1},()=>Array.from({length:3*n+1},()=>[0,0,0] as V3));
  const baseIdx=idx;
  for(let iu=0;iu<m;iu++){
   const hu=tu[iu+1]-tu[iu],up=[1,hu,hu*hu,hu*hu*hu];
   for(let iv=0;iv<n;iv++){
    const hv=tv[iv+1]-tv[iv],vp=[1,hv,hv*hv,hv*hv*hv];
    const patchStart=baseIdx+(iu*(n+1)+iv)*48;
    const axisCoeffs=(axis:number)=>{
     const o=patchStart+axis*16,C=Array.from({length:4},()=>[0,0,0,0]);
     for(let b=0;b<4;b++)for(let q=0;q<4;q++)C[q][b]=this.num(e,p,o+b*4+q)*up[q]*vp[b];
     const B=Array.from({length:4},()=>[0,0,0,0]);
     for(let r=0;r<4;r++)for(let c=0;c<4;c++){let sum=0;for(let q=0;q<4;q++)for(let b=0;b<4;b++)sum+=M[r][q]*C[q][b]*M[c][b];B[r][c]=sum;}
     return B;
    };
    const Bx=axisCoeffs(0),By=axisCoeffs(1),Bz=axisCoeffs(2);
    for(let r=0;r<4;r++)for(let c=0;c<4;c++)poles[iu*3+r][iv*3+c]=apply(a,[Bx[r][c],By[r][c],Bz[r][c]]);
   }
  }
  const ku:number[]=[tu[0],tu[0],tu[0],tu[0]],kv:number[]=[tv[0],tv[0],tv[0],tv[0]];
  for(let i=1;i<=m;i++){ku.push(tu[i],tu[i],tu[i]);if(i===m)ku.push(tu[i]);}
  for(let j=1;j<=n;j++){kv.push(tv[j],tv[j],tv[j]);if(j===n)kv.push(tv[j]);}
  const surface:Surface={kind:'nurbs',degreeU:3,degreeV:3,knotsU:ku,knotsV:kv,poles,weights:null};
  const U0=tu[0],U1=tu[m],V0=tv[0],V1=tv[n];
  return {surface,boundary:()=>{
   const iso=(dir:'u'|'v',value:number,from:number,to:number):Seg=>{
    const c=nurbsIsoCurve(surface,dir,value);
    return {curve:{kind:'nurbs',...c,t0:Math.min(from,to),t1:Math.max(from,to)},reversed:from>to};
   };
   return [iso('v',V0,U0,U1),iso('u',U1,V0,V1),iso('v',V1,U1,U0),iso('u',U0,V1,V0)];
  }};
 }
 private checkKnots(e:IgesEntity,knots:readonly number[]){
  for(let j=1;j<knots.length;j++)if(!(knots[j]>=knots[j-1]))throw new IgesError(t`The IGES file is malformed: the knots of ${describe(e)} decrease.`);
 }
 /** The one curve a surface is built from; `refusal` says which one is composite. */
 private single(e:IgesEntity,segs:Seg[],role:string):Curve{
  if(segs.length!==1)this.unsupported(e,role);
  const s=segs[0];
  if(!s.reversed)return s.curve;
  return reversedCurve(s.curve);
 }

 // ------------------------------------------------------------ surfaces
 /** The surface entity in parent space, and its natural boundary (when it has one). */
 private surface(e:IgesEntity,parent:Affine):{surface:Surface;boundary:(()=>Seg[])|null}{
  const a=this.place(parent,e),p=this.params(e);
  switch(e.type){
   case 128:{
    const k1=this.int(e,p,0),k2=this.int(e,p,1),m1=this.int(e,p,2),m2=this.int(e,p,3);
    if(k1<1||k2<1||m1<1||m2<1||m1>25||m2>25||m1>k1||m2>k2)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has an invalid degree or control point count.`);
    if((k1+1)*(k2+1)>MAX_IGES_POLES)throw new IgesError(t`${describe(e)} has more than ${MAX_IGES_POLES} control points.`,'unsupported');
    const polynomial=this.int(e,p,6,0)===1;
    let i=9;
    const ku:number[]=[],kv:number[]=[];
    for(let j=0;j<k1+m1+2;j++)ku.push(this.num(e,p,i++));
    for(let j=0;j<k2+m2+2;j++)kv.push(this.num(e,p,i++));
    this.checkKnots(e,ku);this.checkKnots(e,kv);
    const w:number[][]=Array.from({length:k1+1},()=>[]),poles:V3[][]=Array.from({length:k1+1},()=>[]);
    for(let jv=0;jv<=k2;jv++)for(let iu=0;iu<=k1;iu++)w[iu][jv]=this.num(e,p,i++);
    for(let jv=0;jv<=k2;jv++)for(let iu=0;iu<=k1;iu++){poles[iu][jv]=apply(a,this.point(e,p,i));i+=3;}
    if(w.flat().some(x=>!(x>0)))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a weight that is not positive.`);
    const u0=this.num(e,p,i,ku[m1]),u1=this.num(e,p,i+1,ku[k1+1]),v0=this.num(e,p,i+2,kv[m2]),v1=this.num(e,p,i+3,kv[k2+1]);
    const rational=!polynomial&&w.flat().some(x=>Math.abs(x-w[0][0])>1e-12*w[0][0]);
    const surface:Surface={kind:'nurbs',degreeU:m1,degreeV:m2,knotsU:ku,knotsV:kv,poles,weights:rational?w:null};
    const U0=Math.max(u0,ku[m1]),U1=Math.min(u1,ku[k1+1]),V0=Math.max(v0,kv[m2]),V1=Math.min(v1,kv[k2+1]);
    if(!(U1>U0&&V1>V0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has an empty parameter range.`);
    return {surface,boundary:()=>{
     const iso=(dir:'u'|'v',value:number,from:number,to:number):Seg=>{
      const c=nurbsIsoCurve(surface,dir,value);
      return {curve:{kind:'nurbs',...c,t0:Math.min(from,to),t1:Math.max(from,to)},reversed:from>to};
     };
     return [iso('v',V0,U0,U1),iso('u',U1,V0,V1),iso('v',V1,U1,U0),iso('u',U0,V1,V0)];
    }};
   }
   case 108:{
    const n0:V3=[this.num(e,p,0),this.num(e,p,1),this.num(e,p,2)],d=this.num(e,p,3),l=len(n0);
    if(!(l>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has no normal.`);
    const n=unit(n0),o=mul(n,d/l),x=perpendicular(n),y=cross(n,x);
    const surface=planeThrough(apply(a,o),linear(a,x),linear(a,y));
    const boundary=e.form===1?()=>{const b=this.int(e,p,4,0);if(!b)this.unsupported(e,t('the bounded plane has no boundary curve.'));return this.curve(this.ref(e,p,4),a);}:null;
    return {surface,boundary};
   }
   case 190:case 192:case 194:case 196:case 198:return {surface:this.analytic(e,p,a),boundary:null};
   case 114:return this.parametricSplineSurface(e,p,a);
   case 118:return this.ruled(e,p,a);
   case 120:return this.revolution(e,p,a);
   case 122:{
    const directrix=this.single(e,this.curve(this.ref(e,p,0),a),t('its directrix is a composite curve; only a single line, arc or B-spline curve is supported there.'));
    const [r0]=curveRange(directrix),start=curvePoint(directrix,r0);
    // The generatrix ends at (LX, LY, LZ), given in this entity's definition space.
    const end=apply(a,this.point(e,p,1)),d=sub(end,start);
    if(!(len(d)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero-length generatrix.`);
    return this.tabulatedOf(directrix,d);
   }
   case 140:return {surface:this.offsetSurface(e,p,a),boundary:null};
   default:
    return this.unsupported(e,t('this surface type is not supported.'));
  }
 }
 /** 140: offset surface along its normal for analytic planes, cylinders, cones, spheres and tori. */
 private offsetSurface(e:IgesEntity,p:readonly IgesParameter[],a:Affine):Surface{
  const ind=linear(a,this.point(e,p,0)),d=this.num(e,p,3)*scaleOf(a);
  if(!(len(ind)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero offset indicator vector.`);
  const {surface:base}=this.surface(this.ref(e,p,4),a);
  const signed=(outward:V3)=>(dot(ind,outward)<0?-1:1)*d;
  switch(base.kind){
   case 'plane':{const delta=signed(base.n);return {...base,o:add(base.o,mul(base.n,delta))};}
   case 'cylinder':{
    const r=base.r+signed(base.x);
    if(!(r>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} offsets the surface to a non-positive radius.`);
    return {...base,r};
   }
   case 'cone':{
    const outward=sub(mul(base.x,Math.cos(base.semiAngle)),mul(base.z,Math.sin(base.semiAngle)));
    const r=base.r+signed(outward)/Math.cos(base.semiAngle);
    if(!(r>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} offsets the surface to a non-positive radius.`);
    return {...base,r};
   }
   case 'sphere':{
    const r=base.r+signed(base.x);
    if(!(r>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} offsets the surface to a non-positive radius.`);
    return {...base,r};
   }
   case 'torus':{
    const minor=base.minor+signed(base.x);
    if(!(minor>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} offsets the surface to a non-positive radius.`);
    return {...base,minor};
   }
   default:return this.unsupported(e,t('offset surfaces are supported for analytic planes, cylinders, cones, spheres and tori only.'));
  }
 }
 private tabulatedOf(directrix:Curve,d:V3):{surface:Surface;boundary:()=>Seg[]}{
  return {surface:extrusionSurface(directrix,d),boundary:()=>[
   {curve:directrix,reversed:false},
   {curve:{kind:'line',p:curvePoint(directrix,curveRange(directrix)[1]),q:add(curvePoint(directrix,curveRange(directrix)[1]),d)},reversed:false},
   {curve:transformCurve(directrix,{m:IDENTITY.m,t:d}),reversed:true},
   {curve:{kind:'line',p:curvePoint(directrix,curveRange(directrix)[0]),q:add(curvePoint(directrix,curveRange(directrix)[0]),d)},reversed:true},
  ]};
 }
 /** 190–198: the analytic surfaces a B-rep face may lie on (unbounded). */
 private analytic(e:IgesEntity,p:readonly IgesParameter[],a:Affine):Surface{
  const pointOf=(i:number)=>{const q=this.ref(e,p,i);if(q.type!==116)throw new IgesError(t`The IGES file is malformed: ${describe(e)} needs a point (116) as parameter ${i+1}.`);return apply(this.place(a,q),this.point(q,this.params(q),0));};
  const dirOf=(i:number)=>{const q=this.ref(e,p,i);if(q.type!==123)throw new IgesError(t`The IGES file is malformed: ${describe(e)} needs a direction (123) as parameter ${i+1}.`);const d=unit(linear(this.place(a,q),this.point(q,this.params(q),0)));if(!(len(d)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero direction.`);return d;};
  const ref=(z:V3,i:number)=>{const has=e.form===1&&this.int(e,p,i,0)!==0;if(!has)return perpendicular(z);const x=dirOf(i);return unit(sub(x,mul(z,dot(x,z))));};
  const s=scaleOf(a);
  switch(e.type){
   case 190:{const o=pointOf(0),n=dirOf(1),x=ref(n,2);return {kind:'plane',o,n,x};}
   case 192:{const o=pointOf(0),z=dirOf(1),r=this.num(e,p,2)*s;return {kind:'cylinder',o,z,x:ref(z,3),r};}
   case 194:{const o=pointOf(0),z=dirOf(1),r=this.num(e,p,2)*s,angle=this.num(e,p,3)*Math.PI/180;
    if(!(angle>0&&angle<Math.PI/2))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a semi-angle outside 0°–90°.`);
    return {kind:'cone',o,z,x:ref(z,4),r,semiAngle:angle};}
   case 196:{const o=pointOf(0),r=this.num(e,p,1)*s,z=e.form===1?dirOf(2):unit(linear(a,[0,0,1]));return {kind:'sphere',o,z,x:e.form===1?ref(z,3):perpendicular(z),r};}
   default:{const o=pointOf(0),z=dirOf(1),major=this.num(e,p,2)*s,minor=this.num(e,p,3)*s;return {kind:'torus',o,z,x:ref(z,4),major,minor};}
  }
 }
 private ruled(e:IgesEntity,p:readonly IgesParameter[],a:Affine){
  const c1=this.single(e,this.curve(this.ref(e,p,0),a),t('its first curve is a composite curve; only a single line, arc or B-spline curve is supported there.'));
  let c2=this.single(e,this.curve(this.ref(e,p,1),a),t('its second curve is a composite curve; only a single line, arc or B-spline curve is supported there.'));
  if(this.int(e,p,2,0)===1)c2=reversedCurve(c2);
  const devflg=this.int(e,p,3,0);
  const compat=nurbsMakeCompatible(c1,c2,Math.floor(MAX_IGES_POLES/2));
  if(!compat)throw new IgesError(t`${describe(e)} has more than ${MAX_IGES_POLES} control points.`,'unsupported');
  const [n1,n2]=compat;
  if(devflg!==1&&(c1.kind==='nurbs'||c2.kind==='nurbs'||c1.kind!==c2.kind))this.notes.push(t`${describe(e)}: ruled by equal parameter (the file asks for equal arc length).`);
  const weights=n1.weights||n2.weights?n1.poles.map((_,i)=>[n1.weights?.[i]??1,n2.weights?.[i]??1]):null;
  const surface:Surface={kind:'nurbs',degreeU:n1.degree,degreeV:1,knotsU:[...n1.knots],knotsV:[0,0,1,1],poles:n1.poles.map((q,i)=>[q,n2.poles[i]]),weights};
  return {surface,boundary:()=>{
   const [a1,b1]=curveRange(c1),[a2,b2]=curveRange(c2);
   const segs:Seg[]=[{curve:c1,reversed:false}];
   const r1:Seg={curve:{kind:'line',p:curvePoint(c1,b1),q:curvePoint(c2,b2)},reversed:false};
   const r0:Seg={curve:{kind:'line',p:curvePoint(c1,a1),q:curvePoint(c2,a2)},reversed:true};
   segs.push(r1,{curve:c2,reversed:true},r0);
   return segs;
  }};
 }
 private revolutionAxis(e:IgesEntity,p:readonly IgesParameter[],a:Affine){
  const axisEntity=this.ref(e,p,0);
  if(axisEntity.type!==110)throw new IgesError(t`The IGES file is malformed: the axis of ${describe(e)} is not a line (110).`);
  const axis=this.single(e,this.curve(axisEntity,a),t('its axis is a composite curve; only a single line is supported there.'));
  if(axis.kind!=='line')throw new IgesError(t`The IGES file is malformed: the axis of ${describe(e)} is not a line (110).`);
  const sa=this.num(e,p,2,0),ta=this.num(e,p,3,2*Math.PI);
  if(!(ta>sa)||ta-sa>2*Math.PI+1e-9)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has invalid start and end angles.`);
  const o=axis.p,d=unit(sub(axis.q,axis.p));
  if(!(len(sub(axis.q,axis.p))>0))throw new IgesError(t`The IGES file is malformed: the axis of ${describe(e)} has zero length.`);
  return {o,d,sa,ta};
 }
 private revolutionOf(o:V3,d:V3,sa:number,ta:number,generatrix:Curve){
  const surface=revolutionSurface(o,d,generatrix);
  return {surface,boundary:()=>{
   const [g0,g1]=curveRange(generatrix),ps=curvePoint(generatrix,g0),pe=curvePoint(generatrix,g1);
   const turn=(angle:number)=>transformCurve(generatrix,rotation(o,d,angle));
   const rim=(q:V3):Curve|null=>{
    const c=add(o,mul(d,dot(sub(q,o),d))),r=dist(q,c);
    if(r<=1e-9*Math.max(1,len(q)))return null;
    const x=unit(sub(q,c));
    return {kind:'circle',c,n:d,x,r,a0:sa,a1:ta};
   };
   const segs:Seg[]=[];
   const r0=rim(ps),r1=rim(pe);
   if(r0)segs.push({curve:r0,reversed:false});
   segs.push({curve:turn(ta),reversed:false});
   if(r1)segs.push({curve:r1,reversed:true});
   segs.push({curve:turn(sa),reversed:true});
   return segs;
  }};
 }
 private revolution(e:IgesEntity,p:readonly IgesParameter[],a:Affine){
  const {o,d,sa,ta}=this.revolutionAxis(e,p,a);
  const generatrix=this.single(e,this.curve(this.ref(e,p,1),a),t('its generatrix is a composite curve; only a single line, arc or B-spline curve is supported there.'));
  return this.revolutionOf(o,d,sa,ta,generatrix);
 }

 // ------------------------------------------------------------ faces
 /** One or more faces from an untrimmed surface (120/122 expand composite generatrices/directrices). */
 private facesOf(e:IgesEntity,parent:Affine):RawFace[]{
  if(e.type===120){
   const a=this.place(parent,e),p=this.params(e),{o,d,sa,ta}=this.revolutionAxis(e,p,a);
   const segs=this.curve(this.ref(e,p,1),a);
   if(!segs.length)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has an empty generatrix.`);
   return segs.map(s=>{
    const g=s.reversed?reversedCurve(s.curve):s.curve,{surface,boundary}=this.revolutionOf(o,d,sa,ta,g);
    return {surface,loops:[{segs:boundary(),outer:true}],source:e,color:e.color};
   });
  }
  if(e.type===122){
   const a=this.place(parent,e),p=this.params(e),segs=this.curve(this.ref(e,p,0),a);
   if(!segs.length)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has an empty directrix.`);
   const start=segPoint(segs[0],0),end=apply(a,this.point(e,p,1)),d=sub(end,start);
   if(!(len(d)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero-length generatrix.`);
   return segs.map(s=>{
    const c=s.reversed?reversedCurve(s.curve):s.curve,{surface,boundary}=this.tabulatedOf(c,d);
    return {surface,loops:[{segs:boundary(),outer:true}],source:e,color:e.color};
   });
  }
  return [this.face(e,parent)];
 }
 /** A trimmed (144), bounded (143) or untrimmed surface as one face. */
 private face(e:IgesEntity,parent:Affine):RawFace{
  const a=this.place(parent,e),p=this.params(e);
  if(e.type===144){
   const s=this.ref(e,p,0),{surface,boundary}=this.surface(s,a);
   const n1=this.int(e,p,1,0),n2=this.count(e,p,2,100_000);
   const loops:RawLoop[]=[];
   if(n1===0){
    if(!boundary)this.unsupported(e,t('its surface is unbounded and the trimmed surface gives no outer boundary.'));
    loops.push({segs:boundary(),outer:true});
   }else loops.push({segs:this.boundaryCurve(this.ref(e,p,3),a,surface,s.type),outer:true});
   for(let i=0;i<n2;i++)loops.push({segs:this.boundaryCurve(this.ref(e,p,4+i),a,surface,s.type),outer:false});
   return {surface,loops,source:e,color:e.color};
  }
  if(e.type===143){
   const s=this.ref(e,p,1),{surface}=this.surface(s,a),n=this.count(e,p,2,100_000);
   const loops:RawLoop[]=[];
   for(let i=0;i<n;i++){
    const b=this.ref(e,p,3+i);
    if(b.type!==141)throw new IgesError(t`The IGES file is malformed: ${describe(e)} names a boundary that is not a boundary entity (141).`);
    const ab=this.place(a,b),bp=this.params(b),count=this.count(b,bp,3,100_000);
    const segs:Seg[]=[];let at=4;
    for(let j=0;j<count;j++){
     const c=this.ref(b,bp,at),sense=this.int(b,bp,at+1,1),k=this.count(b,bp,at+2,1000);
     const part=this.curve(c,ab);
     segs.push(...(sense===2?part.reverse().map(reverseSeg):part));
     for(let q=0;q<k;q++)this.used.add(Math.abs(this.int(b,bp,at+3+q)));
     at+=3+k;
    }
    loops.push({segs,outer:i===0});
   }
   if(!loops.length)this.unsupported(e,t('the bounded surface has no boundary.'));
   return {surface,loops,source:e,color:e.color};
  }
  const {surface,boundary}=this.surface(e,parent);
  if(!boundary)this.unsupported(e,t('an unbounded surface cannot be a face on its own.'));
  return {surface,loops:[{segs:boundary(),outer:true}],source:e,color:e.color};
 }
 /** A 142 curve on a surface (or a plain curve) bounding a trimmed surface. */
 private boundaryCurve(e:IgesEntity,a:Affine,surface:Surface,surfaceType=0):Seg[]{
  if(e.type!==142)return this.curve(e,a);
  const ac=this.place(a,e),p=this.params(e),c=this.int(e,p,3,0);
  if(c)return this.curve(this.ref(e,p,3),ac);
  // Only a parameter-space curve: exact for any 2D curve on a 190 plane, and for straight
  // iso-parameter lines on B-spline or analytic surfaces (192–198).
  const b=this.int(e,p,2,0);
  const pspaceMsg=t('the trimming curve has only a parameter-space form, which is supported for 2D curves on plane surfaces (190) and straight iso-parameter lines on B-spline or analytic surfaces (192–198) only.');
  if(!b)this.unsupported(e,pspaceMsg);
  const segs=this.curve(this.ref(e,p,2),IDENTITY);
  const sc=scaleOf(a);
  if(surface.kind==='plane'&&surfaceType===190){
   const y=cross(surface.n,surface.x);
   const map:Affine={m:[surface.x[0]*sc,y[0]*sc,surface.n[0]*sc,surface.x[1]*sc,y[1]*sc,surface.n[1]*sc,surface.x[2]*sc,y[2]*sc,surface.n[2]*sc],t:surface.o};
   return segs.map(s=>({curve:transformCurve(s.curve,map),reversed:s.reversed}));
  }
  const analyticOk=(surface.kind==='cylinder'&&surfaceType===192)||(surface.kind==='cone'&&surfaceType===194)||(surface.kind==='sphere'&&surfaceType===196)||(surface.kind==='torus'&&surfaceType===198);
  if(surface.kind!=='nurbs'&&!analyticOk)this.unsupported(e,pspaceMsg);
  return segs.flatMap(s=>{
   const [r0,r1]=curveRange(s.curve),from=segPoint(s,0),to=segPoint(s,1);
   if((s.curve.kind!=='line'&&!(s.curve.kind==='nurbs'&&s.curve.degree===1&&s.curve.poles.length===2))||r0===r1)this.unsupported(e,pspaceMsg);
   const tol=1e-9*Math.max(1,Math.abs(from[0])+Math.abs(from[1]));
   const constU=Math.abs(from[0]-to[0])<=tol,constV=Math.abs(from[1]-to[1])<=tol;
   if(!constU&&!constV)this.unsupported(e,pspaceMsg);
   if(surface.kind==='nurbs'){
    if(constU){const c2=nurbsIsoCurve(surface,'u',from[0]);return [{curve:{kind:'nurbs',...c2,t0:Math.min(from[1],to[1]),t1:Math.max(from[1],to[1])},reversed:from[1]>to[1]}];}
    const c2=nurbsIsoCurve(surface,'v',from[1]);return [{curve:{kind:'nurbs',...c2,t0:Math.min(from[0],to[0]),t1:Math.max(from[0],to[0])},reversed:from[0]>to[0]}];
   }
   const arc=(center:V3,normal:V3,refX:V3,radius:number,a0:number,a1:number):Seg[]=>{
    if(radius<=1e-9*Math.max(1,len(center)))return [];
    return [{curve:{kind:'circle',c:center,n:normal,x:refX,r:radius,a0:Math.min(a0,a1),a1:Math.max(a0,a1)},reversed:a0>a1}];
   };
   if(surface.kind==='cylinder'){
    if(constU)return [{curve:{kind:'line',p:surfacePoint(surface,from[0],from[1]*sc),q:surfacePoint(surface,from[0],to[1]*sc)},reversed:false}];
    return arc(add(surface.o,mul(surface.z,from[1]*sc)),surface.z,surface.x,surface.r,from[0],to[0]);
   }
   if(surface.kind==='cone'){
    if(constU)return [{curve:{kind:'line',p:surfacePoint(surface,from[0],from[1]*sc),q:surfacePoint(surface,from[0],to[1]*sc)},reversed:false}];
    const rad=surface.r+from[1]*sc*Math.tan(surface.semiAngle);
    return arc(add(surface.o,mul(surface.z,from[1]*sc)),surface.z,surface.x,rad,from[0],to[0]);
   }
   const y=cross(surface.z,surface.x);
   if(surface.kind==='sphere'){
    if(constV)return arc(add(surface.o,mul(surface.z,surface.r*Math.sin(from[1]))),surface.z,surface.x,surface.r*Math.cos(from[1]),from[0],to[0]);
    const mX=add(mul(surface.x,Math.cos(from[0])),mul(y,Math.sin(from[0])));
    return arc(surface.o,cross(mX,surface.z),mX,surface.r,from[1],to[1]);
   }
   // torus
   if(constV)return arc(add(surface.o,mul(surface.z,surface.minor*Math.sin(from[1]))),surface.z,surface.x,surface.major+surface.minor*Math.cos(from[1]),from[0],to[0]);
   const mX=add(mul(surface.x,Math.cos(from[0])),mul(y,Math.sin(from[0])));
   return arc(add(surface.o,mul(mX,surface.major)),cross(mX,surface.z),mX,surface.minor,from[1],to[1]);
  });
 }
 /** The faces of a shell (514), with the file's orientation flags. */
 private shellFaces(e:IgesEntity,parent:Affine,outward:boolean):RawFace[]{
  if(e.type!==514)throw new IgesError(t`The IGES file is malformed: ${describe(e)} is not a shell (514).`);
  const a=this.place(parent,e),p=this.params(e),n=this.count(e,p,0,MAX_IGES_FACES);
  const faces:RawFace[]=[];
  for(let i=0;i<n;i++){
   const f=this.ref(e,p,1+2*i),of=this.int(e,p,2+2*i,1)!==0;
   if(f.type!==510)throw new IgesError(t`The IGES file is malformed: ${describe(e)} names a face that is not a face (510).`);
   faces.push(this.brepFace(f,a,of===outward));
  }
  return faces;
 }
 private brepFace(e:IgesEntity,parent:Affine,outward:boolean):RawFace{
  const a=this.place(parent,e),p=this.params(e);
  const surfaceEntity=this.ref(e,p,0),{surface}=this.surface(surfaceEntity,a);
  const n=this.count(e,p,1,100_000),firstOuter=this.int(e,p,2,1)!==0;
  const loops:RawLoop[]=[];
  for(let i=0;i<n;i++){
   const l=this.ref(e,p,3+i);
   if(l.type!==508)throw new IgesError(t`The IGES file is malformed: ${describe(e)} names a loop that is not a loop (508).`);
   loops.push({segs:this.brepLoop(l,a),outer:firstOuter&&i===0});
  }
  // The file's flag is relative to its surface's normal, which the STEP surface keeps for B-spline
  // surfaces and planes only (analytic specialisations may reverse it).
  return {surface,loops,source:e,color:e.color,...([128,108,190].includes(surfaceEntity.type)?{outward}:{})};
 }
 private brepLoop(e:IgesEntity,parent:Affine):Seg[]{
  const a=this.place(parent,e),p=this.params(e),n=this.count(e,p,0,100_000);
  const segs:Seg[]=[];let at=1;
  for(let i=0;i<n;i++){
   const type=this.int(e,p,at),list=this.ref(e,p,at+1),index=this.int(e,p,at+2),of=this.int(e,p,at+3,1)!==0,k=this.count(e,p,at+4,1000);
   for(let q=0;q<k;q++)this.used.add(Math.abs(this.int(e,p,at+6+2*q,0)));
   at+=5+2*k;
   if(type===1){this.used.add(list.de);continue;}// a vertex: a degenerate edge, nothing to walk
   if(list.type!==504)throw new IgesError(t`The IGES file is malformed: ${describe(e)} names an edge list that is not an edge list (504).`);
   const al=this.place(a,list),lp=this.params(list),count=this.count(list,lp,0,1_000_000);
   if(index<1||index>count)throw new IgesError(t`The IGES file is malformed: ${describe(e)} names edge ${index} of a list of ${count}.`);
   const base=1+5*(index-1);
   const part=this.curve(this.ref(list,lp,base),al);
   for(const v of [base+1,base+3])this.used.add(Math.abs(this.int(list,lp,v,0)));
   segs.push(...(of?part:part.reverse().map(reverseSeg)));
  }
  return segs;
 }
 /** IGES 150–164 CSG primitive solids translated directly into exact closed-shell faces. */
 private csgPrimitiveFaces(e:IgesEntity,a:Affine):RawFace[]{
  const p=this.params(e);
  const faceOf=(surface:Surface,segs:Seg[]):RawFace=>({surface,loops:[{segs,outer:true}],source:e,color:e.color});
  const polyFace=(pts:V3[]):RawFace=>{
   const segs:Seg[]=pts.map((q,i)=>({curve:{kind:'line',p:q,q:pts[(i+1)%pts.length]},reversed:false}));
   return faceOf(planeThrough(pts[0],sub(pts[1],pts[0]),sub(pts[pts.length-1],pts[0])),segs);
  };
  const diskCap=(c:V3,n:V3,x:V3,r:number):RawFace=>faceOf({kind:'plane',o:c,n,x},[{curve:{kind:'circle',c,n,x,r,a0:0,a1:2*Math.PI},reversed:false}]);
  const fitPlane=(segs:Seg[]):Extract<Surface,{kind:'plane'}>=>{
   const pts:V3[]=[];
   for(const s of segs){const n=curveSampleCount(s.curve);for(let i=0;i<n-1;i++)pts.push(segPoint(s,i/(n-1)));}
   if(pts.length<3)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a degenerate profile.`);
   const c:V3=[pts.reduce((sum,q)=>sum+q[0],0)/pts.length,pts.reduce((sum,q)=>sum+q[1],0)/pts.length,pts.reduce((sum,q)=>sum+q[2],0)/pts.length];
   let nx=0,ny=0,nz=0;
   for(let i=0;i<pts.length;i++){
    const u=sub(pts[i],c),v=sub(pts[(i+1)%pts.length],c),cr=cross(u,v);
    nx+=cr[0];ny+=cr[1];nz+=cr[2];
   }
   const n=unit([nx,ny,nz]);
   if(!(len(n)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a degenerate profile.`);
   return {kind:'plane',o:c,n,x:perpendicular(n)};
  };
  const needSim=()=>{const s=similarityScale(a);if(s===null)this.unsupported(e,t('non-uniform scaling of this solid primitive is not supported.'));return s;};
  const frame=(oIdx:number,xIdx:number,zIdx:number)=>{
   const o:V3=[this.num(e,p,oIdx,0),this.num(e,p,oIdx+1,0),this.num(e,p,oIdx+2,0)];
   const ux=unit([this.num(e,p,xIdx,1),this.num(e,p,xIdx+1,0),this.num(e,p,xIdx+2,0)]);
   const z0:V3=[this.num(e,p,zIdx,0),this.num(e,p,zIdx+1,0),this.num(e,p,zIdx+2,1)];
   const uz=unit(sub(z0,mul(ux,dot(z0,ux))));
   if(!(len(ux)>0&&len(uz)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero direction.`);
   return {o,ux,uy:cross(uz,ux),uz};
  };
  switch(e.type){
   case 150:{
    const lx=this.num(e,p,0),ly=this.num(e,p,1),lz=this.num(e,p,2);
    if(!(lx>0&&ly>0&&lz>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has non-positive dimensions.`);
    const {o,ux,uy,uz}=frame(3,6,9);
    const pt=(i:number,j:number,k:number)=>apply(a,add(o,add(mul(ux,i*lx),add(mul(uy,j*ly),mul(uz,k*lz)))));
    const [b00,b10,b11,b01,t00,t10,t11,t01]=[pt(0,0,0),pt(1,0,0),pt(1,1,0),pt(0,1,0),pt(0,0,1),pt(1,0,1),pt(1,1,1),pt(0,1,1)];
    return [polyFace([b00,b01,b11,b10]),polyFace([t00,t10,t11,t01]),polyFace([b00,b10,t10,t00]),polyFace([b10,b11,t11,t10]),polyFace([b11,b01,t01,t11]),polyFace([b01,b00,t00,t01])];
   }
   case 152:{
    const lx=this.num(e,p,0),ly=this.num(e,p,1),lz=this.num(e,p,2),ltx=this.num(e,p,3,0);
    if(!(lx>0&&ly>0&&lz>0&&ltx>=0&&ltx<lx))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has non-positive dimensions.`);
    const {o,ux,uy,uz}=frame(4,7,10);
    const pt=(x:number,y:number,z:number)=>apply(a,add(o,add(mul(ux,x),add(mul(uy,y),mul(uz,z)))));
    const [b00,b10,b11,b01]=[pt(0,0,0),pt(lx,0,0),pt(lx,ly,0),pt(0,ly,0)];
    if(ltx<=1e-12*lx){
     const [t00,t01]=[pt(0,0,lz),pt(0,ly,lz)];
     return [polyFace([b00,b01,b11,b10]),polyFace([b00,t00,t01,b01]),polyFace([b10,b11,t01,t00]),polyFace([b00,b10,t00]),polyFace([b01,t01,b11])];
    }
    const [t00,t10,t11,t01]=[pt(0,0,lz),pt(ltx,0,lz),pt(ltx,ly,lz),pt(0,ly,lz)];
    return [polyFace([b00,b01,b11,b10]),polyFace([t00,t10,t11,t01]),polyFace([b00,t00,t01,b01]),polyFace([b10,b11,t11,t10]),polyFace([b00,b10,t10,t00]),polyFace([b01,t01,t11,b11])];
   }
   case 154:{
    const h=this.num(e,p,0),r=this.num(e,p,1),s=needSim();
    if(!(h>0&&r>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has non-positive dimensions.`);
    const o=apply(a,[this.num(e,p,2,0),this.num(e,p,3,0),this.num(e,p,4,0)]);
    const z=unit(linear(a,[this.num(e,p,5,0),this.num(e,p,6,0),this.num(e,p,7,1)]));
    if(!(len(z)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero direction.`);
    const x=perpendicular(z),R=r*s,H=h*s;
    const {surface,boundary}=this.revolutionOf(o,z,0,2*Math.PI,{kind:'line',p:add(o,mul(x,R)),q:add(add(o,mul(x,R)),mul(z,H))});
    return [faceOf(surface,boundary()),diskCap(o,z,x,R),diskCap(add(o,mul(z,H)),z,x,R)];
   }
   case 156:{
    const h=this.num(e,p,0),r1=this.num(e,p,1),r2=this.num(e,p,2,0),s=needSim();
    if(!(h>0&&r1>0&&r2>=0&&r1>r2))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has non-positive dimensions.`);
    const o=apply(a,[this.num(e,p,3,0),this.num(e,p,4,0),this.num(e,p,5,0)]);
    const z=unit(linear(a,[this.num(e,p,6,0),this.num(e,p,7,0),this.num(e,p,8,1)]));
    if(!(len(z)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero direction.`);
    const x=perpendicular(z),R1=r1*s,R2=r2*s,H=h*s;
    const {surface,boundary}=this.revolutionOf(o,z,0,2*Math.PI,{kind:'line',p:add(o,mul(x,R1)),q:add(add(o,mul(x,R2)),mul(z,H))});
    const out=[faceOf(surface,boundary()),diskCap(o,z,x,R1)];
    if(R2>1e-9*R1)out.push(diskCap(add(o,mul(z,H)),z,x,R2));
    return out;
   }
   case 158:{
    const r=this.num(e,p,0),s=needSim();
    if(!(r>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has non-positive dimensions.`);
    const o=apply(a,[this.num(e,p,1,0),this.num(e,p,2,0),this.num(e,p,3,0)]),R=r*s;
    const meridian:Curve={kind:'circle',c:o,n:[0,-1,0],x:[0,0,-1],r:R,a0:0,a1:Math.PI};
    const {surface,boundary}=this.revolutionOf(o,[0,0,1],0,2*Math.PI,meridian);
    return [faceOf(surface,boundary())];
   }
   case 160:{
    const r1=this.num(e,p,0),r2=this.num(e,p,1),s=needSim();
    if(!(r2>0&&r1>r2))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has non-positive dimensions.`);
    const o=apply(a,[this.num(e,p,2,0),this.num(e,p,3,0),this.num(e,p,4,0)]);
    const z=unit(linear(a,[this.num(e,p,5,0),this.num(e,p,6,0),this.num(e,p,7,1)]));
    if(!(len(z)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero direction.`);
    const x=perpendicular(z),y=cross(z,x),R1=r1*s,R2=r2*s;
    const minor:Curve={kind:'circle',c:add(o,mul(x,R1)),n:y,x,r:R2,a0:0,a1:2*Math.PI};
    const {surface,boundary}=this.revolutionOf(o,z,0,2*Math.PI,minor);
    return [faceOf(surface,boundary())];
   }
   case 162:{
    needSim();
    const segs=this.curve(this.ref(e,p,0),a),frac=this.num(e,p,1,1);
    if(!segs.length)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a degenerate profile.`);
    if(!(frac>0&&frac<=1+1e-9))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has invalid start and end angles.`);
    const o=apply(a,[this.num(e,p,2,0),this.num(e,p,3,0),this.num(e,p,4,0)]);
    const z=unit(linear(a,[this.num(e,p,5,0),this.num(e,p,6,0),this.num(e,p,7,1)]));
    if(!(len(z)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero direction.`);
    const ta=Math.min(2*Math.PI,2*Math.PI*frac);
    const onAxis=(q:V3)=>dist(q,add(o,mul(z,dot(sub(q,o),z))))<=1e-9*Math.max(1,len(q));
    const out:RawFace[]=[];
    for(const seg of segs){
     if(onAxis(segPoint(seg,0))&&onAxis(segPoint(seg,0.5))&&onAxis(segPoint(seg,1)))continue;
     const g=seg.reversed?reversedCurve(seg.curve):seg.curve,{surface,boundary}=this.revolutionOf(o,z,0,ta,g);
     out.push(faceOf(surface,boundary()));
    }
    if(frac<1-1e-9){
     const pl=fitPlane(segs),rot=rotation(o,z,ta);
     const endPl:Surface={kind:'plane',o:apply(rot,pl.o),n:unit(linear(rot,pl.n)),x:unit(linear(rot,pl.x))};
     out.push(faceOf(pl,segs),faceOf(endPl,segs.map(s=>({curve:transformCurve(s.curve,rot),reversed:s.reversed}))));
    }
    return out;
   }
   case 168:{
    const lx=this.num(e,p,0),ly=this.num(e,p,1),lz=this.num(e,p,2);
    if(!(lx>0&&ly>0&&lz>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has non-positive dimensions.`);
    const {o,ux,uy,uz}=frame(3,6,9);
    const s2=Math.SQRT1_2,k=[0,0,0,1,1,2,2,2],w=[1,s2,1,s2,1];
    const rz:readonly [number,number][]=[[0,-1],[1,-1],[1,0],[1,1],[0,1]];
    const lune=(xy:readonly [number,number][]):RawFace=>{
     const poles:V3[][]=xy.map(([cx,cy])=>rz.map(([rv,zv])=>apply(a,add(o,add(mul(ux,lx*rv*cx),add(mul(uy,ly*rv*cy),mul(uz,lz*zv)))))));
     const weights:number[][]=w.map(u=>w.map(v=>u*v));
     const surface:Extract<Surface,{kind:'nurbs'}>={kind:'nurbs',degreeU:2,degreeV:2,knotsU:k,knotsV:k,poles,weights};
     const m0=nurbsIsoCurve(surface,'u',0),m2=nurbsIsoCurve(surface,'u',2);
     return faceOf(surface,[{curve:{kind:'nurbs',...m0,t0:0,t1:2},reversed:false},{curve:{kind:'nurbs',...m2,t0:0,t1:2},reversed:true}]);
    };
    return [lune([[1,0],[1,1],[0,1],[-1,1],[-1,0]]),lune([[-1,0],[-1,-1],[0,-1],[1,-1],[1,0]])];
   }
   default:{// 164: solid of linear extrusion
    const segs=this.curve(this.ref(e,p,0),a),l=this.num(e,p,1);
    if(!segs.length)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a degenerate profile.`);
    if(!(l>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has non-positive dimensions.`);
    const dir0=unit([this.num(e,p,2,0),this.num(e,p,3,0),this.num(e,p,4,1)]);
    if(!(len(dir0)>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a zero direction.`);
    const d=linear(a,mul(dir0,l));
    const pl=fitPlane(segs),topPl:Surface={...pl,o:add(pl.o,d)};
    const out:RawFace[]=segs.map(s=>{
     const c=s.reversed?reversedCurve(s.curve):s.curve,{surface,boundary}=this.tabulatedOf(c,d);
     return faceOf(surface,boundary());
    });
    out.push(faceOf(pl,segs),faceOf(topPl,segs.map(s=>({curve:transformCurve(s.curve,{m:IDENTITY.m,t:d}),reversed:s.reversed}))));
    return out;
   }
  }
 }
 /** Lower a solid operand inside an IGES 180 boolean tree into a PendingCsg tree. */
 private solidNode(e:IgesEntity,a:Affine,depth:number):PendingCsg{
  if(depth>MAX_DEPTH)throw new IgesError(t`The IGES file is malformed: subfigures are nested too deep or form a cycle at ${describe(e)}.`);
  if(e.type===150||e.type===152||e.type===154||e.type===156||e.type===158||e.type===160||e.type===162||e.type===164||e.type===168){
   return {kind:'leaf',faces:this.csgPrimitiveFaces(e,this.place(a,e)),voids:[],source:e};
  }
  if(e.type===186){
   const ab=this.place(a,e),p=this.params(e);
   const sof=this.int(e,p,1,1)!==0,nv=this.count(e,p,2,1000);
   const faces=this.shellFaces(this.ref(e,p,0),ab,sof);
   const voids:RawFace[][]=[];
   for(let i=0;i<nv;i++)voids.push(this.shellFaces(this.ref(e,p,3+2*i),ab,(this.int(e,p,4+2*i,1)!==0)===sof));
   return {kind:'leaf',faces,voids,source:e};
  }
  if(e.type===514&&e.form===1)return {kind:'leaf',faces:this.shellFaces(e,a,true),voids:[],source:e};
  if(e.type===430){
   if(++this.instances>MAX_IGES_INSTANCES)throw new IgesError(t`The IGES file places more than ${MAX_IGES_INSTANCES} subfigure instances.`,'unsupported');
   const p=this.params(e);
   return this.solidNode(this.ref(e,p,0),this.place(a,e),depth+1);
  }
  if(e.type===180)return this.booleanTreeNode(e,a,depth+1);
  return this.unsupported(e,t('this entity cannot be used as a boolean tree operand.'));
 }
 /** Parse an IGES 180 postfix (RPN) boolean tree (1=union, 2=intersect, 3=difference). */
 private booleanTreeNode(e:IgesEntity,a:Affine,depth:number):PendingCsg{
  if(depth>MAX_DEPTH)throw new IgesError(t`The IGES file is malformed: subfigures are nested too deep or form a cycle at ${describe(e)}.`);
  const ab=this.place(a,e),p=this.params(e),n=this.count(e,p,0,10_000);
  const stack:PendingCsg[]=[];
  for(let i=1;i<=n;i++){
   const raw=this.int(e,p,i);
   if(raw<0){
    stack.push(this.solidNode(this.ref(e,p,i),ab,depth+1));
   }else if(raw===1||raw===2||raw===3){
    if(stack.length<2)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has an invalid boolean expression.`);
    const right=stack.pop()!,left=stack.pop()!;
    stack.push({kind:'boolean',op:raw===1?'union':raw===2?'intersect':'subtract',left,right});
   }else{
    throw new IgesError(t`The IGES file is malformed: ${describe(e)} has an invalid boolean expression.`);
   }
  }
  if(stack.length!==1)throw new IgesError(t`The IGES file is malformed: ${describe(e)} has an invalid boolean expression.`);
  return stack[0];
 }

 // ------------------------------------------------------------ the file
 run():IgesTranslation{
  const file=this.file,g=file.global;
  const roots=this.roots();
  const pending:Pending[]=[],pool:RawFace[]=[];
  const skipped=new Map<string,{type:number;reason:string;des:number[]}>();
  const skip=(e:IgesEntity,reason:string)=>{const key=`${e.type}|${reason}`;const s=skipped.get(key)??{type:e.type,reason,des:[]};s.des.push(e.de);skipped.set(key,s);};
  const visit=(e:IgesEntity,a:Affine,depth:number,subfigKey?:string)=>{
   if(e.type===186){
    const ab=this.place(a,e),p=this.params(e);
    const sof=this.int(e,p,1,1)!==0,nv=this.count(e,p,2,1000);
    const faces=this.shellFaces(this.ref(e,p,0),ab,sof);
    const voids:RawFace[][]=[];
    for(let i=0;i<nv;i++)voids.push(this.shellFaces(this.ref(e,p,3+2*i),ab,(this.int(e,p,4+2*i,1)!==0)===sof));
    pending.push({faces,voids,source:e,name:labelOf(e),color:e.color,...(subfigKey?{subfig:{key:subfigKey,affine:ab}}:{})});
   }else if(e.type===514){
    if(e.form!==1){skip(e,t('an open shell, not a solid'));return;}
    pending.push({faces:this.shellFaces(e,a,true),voids:[],source:e,name:labelOf(e),color:e.color,...(subfigKey?{subfig:{key:subfigKey,affine:a}}:{})});
   }else if(e.type===408){
    if(++this.instances>MAX_IGES_INSTANCES)throw new IgesError(t`The IGES file places more than ${MAX_IGES_INSTANCES} subfigure instances.`,'unsupported');
    if(depth>MAX_DEPTH)throw new IgesError(t`The IGES file is malformed: subfigures are nested too deep or form a cycle at ${describe(e)}.`);
    const p=this.params(e),def=this.ref(e,p,0);
    if(def.type!==308)throw new IgesError(t`The IGES file is malformed: ${describe(e)} does not name a subfigure definition (308).`);
    const at:V3=[this.num(e,p,1,0),this.num(e,p,2,0),this.num(e,p,3,0)],s=this.num(e,p,4,1);
    if(!(s>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a scale that is not positive.`);
    const placed=compose(this.place(a,e),{m:[s,0,0,0,s,0,0,0,s],t:at});
    const ad=this.place(placed,def),dp=this.params(def),n=this.count(def,dp,2,1_000_000);
    for(let i=0;i<n;i++)visit(this.ref(def,dp,3+i),ad,depth+1,subfigKey?`${subfigKey}/${def.de}:${i}`:`${def.de}:${i}`);
   }else if(e.type===412||e.type===414){
    if(depth>MAX_DEPTH)throw new IgesError(t`The IGES file is malformed: subfigures are nested too deep or form a cycle at ${describe(e)}.`);
    const p=this.params(e),base=this.ref(e,p,0),ae=this.place(a,e);
    const placeBase=(local:Affine)=>{
     if(++this.instances>MAX_IGES_INSTANCES)throw new IgesError(t`The IGES file places more than ${MAX_IGES_INSTANCES} subfigure instances.`,'unsupported');
     const placed=compose(ae,local);
     if(base.type===308){
      const ad=this.place(placed,base),dp=this.params(base),n=this.count(base,dp,2,1_000_000);
      for(let i=0;i<n;i++)visit(this.ref(base,dp,3+i),ad,depth+1,subfigKey?`${subfigKey}/${base.de}:${i}`:`${base.de}:${i}`);
     }else visit(base,placed,depth+1,subfigKey?`${subfigKey}/${base.de}`:`${base.de}`);
    };
    const readList=(lcIdx:number,nIdx:number)=>{
     const lc=this.int(e,p,lcIdx,0);
     if(lc===0)return ()=>true;
     const n=this.count(e,p,nIdx,100_000);
     const set=new Set<number>();
     for(let i=0;i<n;i++)set.add(this.int(e,p,nIdx+1+i));
     return (pos:number)=>lc===1?set.has(pos):!set.has(pos);
    };
    if(e.type===412){
     const s=this.num(e,p,1,1);
     if(!(s>0))throw new IgesError(t`The IGES file is malformed: ${describe(e)} has a scale that is not positive.`);
     const ox=this.num(e,p,2,0),oy=this.num(e,p,3,0),oz=this.num(e,p,4,0);
     const nc=this.count(e,p,5,MAX_IGES_INSTANCES),nr=this.count(e,p,6,MAX_IGES_INSTANCES);
     const dx=this.num(e,p,7,0),dy=this.num(e,p,8,0),ax=this.num(e,p,9,0);
     const include=readList(10,11),cs=Math.cos(ax),sn=Math.sin(ax);
     const m=[s*cs,-s*sn,0, s*sn,s*cs,0, 0,0,s];
     for(let r=0;r<nr;r++)for(let c=0;c<nc;c++){
      if(!include(r*nc+c+1))continue;
      const lx=c*dx,ly=r*dy;
      placeBase({m,t:[ox+lx*cs-ly*sn,oy+lx*sn+ly*cs,oz]});
     }
    }else{
     const ne=this.count(e,p,1,MAX_IGES_INSTANCES);
     const cx=this.num(e,p,2,0),cy=this.num(e,p,3,0),cz=this.num(e,p,4,0);
     const rad=this.num(e,p,5,0),as=this.num(e,p,6,0),da=this.num(e,p,7,0);
     const include=readList(8,9);
     for(let k=0;k<ne;k++){
      if(!include(k+1))continue;
      const ang=as+k*da;
      placeBase({m:IDENTITY.m,t:[cx+rad*Math.cos(ang),cy+rad*Math.sin(ang),cz]});
     }
    }
   }else if(e.type===150||e.type===152||e.type===154||e.type===156||e.type===158||e.type===160||e.type===162||e.type===164||e.type===168){
    const ab=this.place(a,e);
    pending.push({faces:this.csgPrimitiveFaces(e,ab),voids:[],source:e,name:labelOf(e),color:e.color,...(subfigKey?{subfig:{key:subfigKey,affine:ab}}:{})});
   }else if(e.type===180){
    const ab=this.place(a,e);
    pending.push({faces:[],voids:[],csg:this.booleanTreeNode(e,a,depth),source:e,name:labelOf(e),color:e.color,...(subfigKey?{subfig:{key:subfigKey,affine:ab}}:{})});
   }else if(e.type===184){
    if(depth>MAX_DEPTH)throw new IgesError(t`The IGES file is malformed: subfigures are nested too deep or form a cycle at ${describe(e)}.`);
    const p=this.params(e),ae=this.place(a,e),n=this.count(e,p,0,MAX_IGES_INSTANCES);
    for(let i=0;i<n;i++){
     const child=this.ref(e,p,1+i),mDe=Math.abs(this.int(e,p,1+n+i,0));
     const placed=mDe?compose(ae,this.matrixEntity(mDe,e,depth+1)):ae;
     visit(child,placed,depth+1,subfigKey?`${subfigKey}/184:${child.de}`:`184:${child.de}`);
    }
   }else if(e.type===430){
    if(++this.instances>MAX_IGES_INSTANCES)throw new IgesError(t`The IGES file places more than ${MAX_IGES_INSTANCES} subfigure instances.`,'unsupported');
    if(depth>MAX_DEPTH)throw new IgesError(t`The IGES file is malformed: subfigures are nested too deep or form a cycle at ${describe(e)}.`);
    const p=this.params(e),target=this.ref(e,p,0),placed=this.place(a,e);
    visit(target,placed,depth+1,subfigKey?`${subfigKey}/430:${target.de}`:`430:${target.de}`);
   }else if(e.type===308){
    // A definition on its own is placed only by its instances.
    skip(e,t('a subfigure definition without an instance'));
   }else if(SURFACES.has(e.type)){
    if(e.type===108&&e.form!==1||e.type===140||e.type>=190){skip(e,t('an unbounded surface'));return;}
    pool.push(...this.facesOf(e,a));
   }else if(CURVES.has(e.type))skip(e,t('wireframe geometry (curves and points are not imported)'));
   else if(e.type===124||e.type===314||e.type===406||e.type===402||e.type===0)skip(e,t('not geometry'));
   else if(e.type>=200)skip(e,t('annotation or structure, not geometry'));
   else skip(e,t('not supported by this reader'));
  };
  for(const e of roots){
   if(e.blank===1&&e.type!==408){skip(e,t('hidden (blanked)'));continue;}
   if(e.use===6||e.use===5){skip(e,t('construction or parameter-space geometry'));continue;}
   visit(e,this.unit,0);
  }
  const report:string[]=[];
  const unitLabel=g.unitsFlag===3?g.unitsName:({1:'inch',2:'mm',4:'foot',5:'mile',6:'metre',7:'km',8:'mil',9:'micron',10:'cm',11:'microinch'} as Record<number,string>)[g.unitsFlag];
  const factor=g.unitMm/g.modelScale;
  report.push(t`IGES file from ${(g.system||g.preprocessor||'an unnamed system').trim()}: ${file.entities.length} entities, units ${unitLabel}${factor!==1?t` (× ${fmt(factor)} to millimetres${g.modelScale!==1?t`, model scale ${fmt(g.modelScale)}`:''})`:''}.`);

  // Stitch the loose faces into closed shells.
  const collectCsgFaces=(n:PendingCsg):RawFace[]=>n.kind==='leaf'?[...n.faces,...n.voids.flat()]:[...collectCsgFaces(n.left),...collectCsgFaces(n.right)];
  const tolerance=this.tolerance([...pending.flatMap(b=>b.csg?collectCsgFaces(b.csg):[...b.faces,...b.voids.flat()]),...pool]);
  const model:{vertices:{point:V3}[];edges:StepEdge[];bodies:StepBody[]}={vertices:[],edges:[],bodies:[]};
  const outBodies:{name:string;color:string|null;faces:number;csg?:IgesCsgNode;copyOf?:{source:number;affine:Affine}}[]=[];
  const directStep=new Map<number,number>();
  const base=this.fileName.replace(/\.(igs|iges)$/i,'')||'IGES body';
  let faceCount=0;
  const addStepShell=(name:string,shell:StepShell,voids:StepShell[]):number=>{
   faceCount+=shell.faces.length+voids.reduce((n,v)=>n+v.faces.length,0);
   if(faceCount>MAX_IGES_FACES)throw new IgesError(t`The IGES file's solids have more than ${MAX_IGES_FACES} faces.`,'unsupported');
   const stepIndex=model.bodies.length;
   model.bodies.push({name,shell,voids});
   return stepIndex;
  };
  const addBody=(name:string,shell:StepShell,voids:StepShell[],color:string|null)=>{
   if(outBodies.length>=MAX_IGES_BODIES)throw new IgesError(t`The IGES file holds more than ${MAX_IGES_BODIES} solids; at most ${MAX_IGES_BODIES} can be imported at once.`,'unsupported');
   directStep.set(outBodies.length,addStepShell(name,shell,voids));
   outBodies.push({name,color,faces:shell.faces.length});
  };
  const rigidRelative=(from:Affine,to:Affine):Affine|null=>{
   const s1=similarityScale(from),s2=similarityScale(to);
   if(s1===null||s2===null||Math.abs(s1-s2)>1e-7*Math.max(s1,1)||determinant(from)*determinant(to)<=0)return null;
   // Invert similarity `from`: R^{-1} = R^T / s1^2, t^{-1} = -R^{-1} t.
   const invS2=1/(s1*s1),m=from.m;
   const invM=[m[0]*invS2,m[3]*invS2,m[6]*invS2,m[1]*invS2,m[4]*invS2,m[7]*invS2,m[2]*invS2,m[5]*invS2,m[8]*invS2];
   const invT:V3=[-(invM[0]*from.t[0]+invM[1]*from.t[1]+invM[2]*from.t[2]),-(invM[3]*from.t[0]+invM[4]*from.t[1]+invM[5]*from.t[2]),-(invM[6]*from.t[0]+invM[7]*from.t[1]+invM[8]*from.t[2])];
   const rel=compose(to,{m:invM,t:invT});
   const sr=similarityScale(rel);
   return sr!==null&&Math.abs(sr-1)<=1e-6&&determinant(rel)>0?rel:null;
  };
  const firstSubfig=new Map<string,{bodyIndex:number;affine:Affine}>();
  const sources:string[]=[];
  for(const b of pending){
   const prev=b.subfig?firstSubfig.get(b.subfig.key):undefined;
   const rel=prev&&b.subfig?rigidRelative(prev.affine,b.subfig.affine):null;
   if(prev&&rel){
    if(outBodies.length>=MAX_IGES_BODIES)throw new IgesError(t`The IGES file holds more than ${MAX_IGES_BODIES} solids; at most ${MAX_IGES_BODIES} can be imported at once.`,'unsupported');
    outBodies.push({name:b.name,color:this.color(b.color),faces:outBodies[prev.bodyIndex].faces,copyOf:{source:prev.bodyIndex,affine:rel}});
    continue;
   }
   const bodyIndex=outBodies.length;
   if(b.csg){
    if(outBodies.length>=MAX_IGES_BODIES)throw new IgesError(t`The IGES file holds more than ${MAX_IGES_BODIES} solids; at most ${MAX_IGES_BODIES} can be imported at once.`,'unsupported');
    let leafFaces=0;
    const lowerCsg=(node:PendingCsg):IgesCsgNode=>{
     if(node.kind==='boolean')return {kind:'boolean',op:node.op,left:lowerCsg(node.left),right:lowerCsg(node.right)};
     const st=new Stitcher(tolerance,model);
     const shell=st.shell(node.faces,'solid',describe(node.source));
     const voids=node.voids.map(v=>st.shell(v,'solid',describe(node.source)));
     leafFaces+=shell.faces.length;
     const stepIndex=addStepShell(`${b.name||base}_csg_${model.bodies.length+1}`,shell,voids);
     return {kind:'leaf',stepIndex};
    };
    const csg=lowerCsg(b.csg);
    outBodies.push({name:b.name,color:this.color(b.color),faces:leafFaces,csg});
    if(b.subfig&&!firstSubfig.has(b.subfig.key))firstSubfig.set(b.subfig.key,{bodyIndex,affine:b.subfig.affine});
    sources.push(t`${leafFaces} faces from ${describe(b.source)}`);
    continue;
   }
   const st=new Stitcher(tolerance,model);
   const shell=st.shell(b.faces,'solid',describe(b.source));
   const voids=b.voids.map(v=>st.shell(v,'solid',describe(b.source)));
   addBody(b.name,shell,voids,this.color(b.color));
   if(b.subfig&&!firstSubfig.has(b.subfig.key))firstSubfig.set(b.subfig.key,{bodyIndex,affine:b.subfig.affine});
   sources.push(t`${b.faces.length} faces from ${describe(b.source)}`);
  }
  if(pool.length){
   const st=new Stitcher(tolerance,model);
   const groups=st.groups(pool);
   const open=groups.filter(g=>!g.closed);
   if(open.length){
    const faces=open.flatMap(g=>g.faces),list=faces.slice(0,6).map(f=>describe(f.source)).join('; ');
    throw new IgesError(t`${faces.length} of the file's ${pool.length} surfaces do not close into a solid (${open.reduce((n,g)=>n+g.openEdges,0)} open edges; ${list}${faces.length>6?' …':''}). The exact kernel imports closed solids only, so nothing was imported.`,'unsupported');
   }
   for(const g of groups){
    const shell=st.shell(g.faces,'pool',describe(g.faces[0].source));
    const colors=new Set(g.faces.map(f=>f.color));
    addBody('',shell,[],colors.size===1?this.color(g.faces[0].color):null);
    sources.push(t`${g.faces.length} surfaces stitched into a closed shell (${[...new Set(g.faces.map(f=>f.source.type))].sort().map(n=>`${n}`).join(', ')})`);
   }
  }
  if(!model.bodies.length){
   const what=[...skipped.values()].map(s=>`${s.des.length} × ${s.type}`).join(', ');
   throw new IgesError(t`The IGES file holds no solid and no surfaces that close into one${what?t` (it holds ${what})`:''}, so nothing was imported.`,'unsupported');
  }
  // Names: the entity's label, else the file's name with the body's number.
  const names=outBodies.map((b,i)=>b.name||(outBodies.length>1?`${base} ${i+1}`:base));
  outBodies.forEach((b,i)=>{b.name=names[i];const si=directStep.get(i);if(si!==undefined)model.bodies[si]={...model.bodies[si],name:names[i]};});
  report.push(t`Closed solids: ${outBodies.length} (${sources.join("; ")}).`);
  for(const s of skipped.values()){
   const list=s.des.slice(0,8).join(', ')+(s.des.length>8?' …':'');
   report.push(t`Not imported: ${s.des.length} × entity ${s.type} (${igesEntityName(s.type)}), ${s.reason}: directory entries ${list}.`);
  }
  report.push(...this.notes);
  const step=writeStep(model as StepModel,this.fileName);
  if(step.length>MAX_IGES_STEP_CHARS)throw new IgesError(t`The IGES file's solids are larger than ${MAX_IGES_STEP_CHARS/1048576} MiB as STEP.`,'unsupported');
  return {step,stepBodyCount:model.bodies.length,bodies:outBodies,report};
 }
 /** Standalone entities outside another entity's geometry or topology. */
 private roots():IgesEntity[]{
  const referenced=new Set<number>();
  const mark=(e:IgesEntity,indices:number[])=>{const p=this.params(e);for(const i of indices){const v=igesNumber(p[i]?.text??'');if(Number.isInteger(v)&&v)referenced.add(Math.abs(v));}};
  const range=(from:number,count:number,step=1)=>Array.from({length:Math.max(0,count)},(_,i)=>from+i*step);
  for(const e of this.file.entities){
   const n=(i:number)=>{const v=igesNumber(this.params(e)[i]?.text??'');return Number.isInteger(v)?v:0;};
   try{
    switch(e.type){
     case 102:mark(e,range(1,n(0)));break;
     case 108:if(e.form===1)mark(e,[4]);break;
     case 118:mark(e,[0,1]);break;
     case 120:mark(e,[0,1]);break;
     case 122:mark(e,[0]);break;
     case 130:mark(e,[0]);break;
     case 140:mark(e,[4]);break;
     case 142:mark(e,[1,2,3]);break;
     case 143:mark(e,[1,...range(3,n(2))]);break;
     case 144:mark(e,[0,3,...range(4,n(2))]);break;
     case 141:{
      const refs=[2],count=Math.min(Math.max(0,n(3)),100_000);
      let at=4;
      for(let j=0;j<count;j++){
       refs.push(at);
       const k=Math.min(Math.max(0,n(at+2)),1000);
       for(let q=0;q<k;q++)refs.push(at+3+q);
       at+=3+k;
      }
      mark(e,refs);break;
     }
     case 162:case 164:mark(e,[0]);break;
     case 180:{
      const p=this.params(e),count=Math.min(Math.max(0,n(0)),10_000);
      for(let i=1;i<=count;i++){const v=igesNumber(p[i]?.text??'');if(Number.isInteger(v)&&v<0)referenced.add(-v);}
      break;
     }
     case 184:{const count=n(0);mark(e,[...range(1,count),...range(1+count,count)]);break;}
     case 186:mark(e,[0,...range(3,n(2),2)]);break;
     case 514:mark(e,range(1,n(0),2));break;
     case 510:mark(e,[0,...range(3,n(1))]);break;
     case 508:{
      const refs:number[]=[],count=Math.min(Math.max(0,n(0)),100_000);
      let at=1;
      for(let i=0;i<count;i++){
       refs.push(at+1);
       const k=Math.min(Math.max(0,n(at+4)),1000);
       for(let q=0;q<k;q++)refs.push(at+6+2*q);
       at+=5+2*k;
      }
      mark(e,refs);break;
     }
     case 504:{
      const refs:number[]=[],count=Math.min(Math.max(0,n(0)),1_000_000);
      for(let i=0;i<count;i++){const base=1+5*i;refs.push(base,base+1,base+3);}
      mark(e,refs);break;
     }
     case 308:mark(e,range(3,n(2)));break;
     case 408:case 412:case 414:case 430:mark(e,[0]);break;
     // Match analytic(): radii and semi-angles are scalars, even when they equal a DE.
     case 190:mark(e,e.form===1?[0,1,2]:[0,1]);break;
     case 192:mark(e,e.form===1?[0,1,3]:[0,1]);break;
     case 194:case 198:mark(e,e.form===1?[0,1,4]:[0,1]);break;
     case 196:mark(e,e.form===1?[0,2,3]:[0]);break;
    }
   }catch{/* reported when the entity itself is read */}
  }
  // IGES 5.3 §2.2.4.4.9.2: logical grouping (02) leaves entities standalone.
  // Physical dependence (01 or 03) makes an entity part of its parent.
  return this.file.entities.filter(e=>(e.subordinate===0||e.subordinate===2)&&!referenced.has(e.de)&&e.type!==124&&e.type!==314&&!this.isDependentKind(e));
 }
 private isDependentKind(e:IgesEntity){
  // Topology and boundaries make sense only inside their owners.
  return [141,142,502,504,508,510].includes(e.type);
 }
 private color(c:number):string|null{
  if(c>0)return STANDARD_COLORS[c]??null;
  if(c<0){
   const e=this.file.entity(-c);
   if(!e||e.type!==314)return null;
   try{
    const p=this.params(e),v=[0,1,2].map(i=>Math.round(Math.min(100,Math.max(0,this.num(e,p,i)))*2.55));
    return '#'+v.map(x=>x.toString(16).padStart(2,'0')).join('');
   }catch{return null;}
  }
  return null;
 }
 private tolerance(faces:RawFace[]):number{
  let min:V3=[Infinity,Infinity,Infinity],max:V3=[-Infinity,-Infinity,-Infinity];
  for(const f of faces)for(const l of f.loops)for(const s of l.segs)for(const q of [segPoint(s,0),segPoint(s,.5)])for(let k=0;k<3;k++){min[k]=Math.min(min[k],q[k]);max[k]=Math.max(max[k],q[k]);}
  const diag=Number.isFinite(min[0])?dist(min,max):1;
  const resolution=this.file.global.resolution*this.file.global.unitMm/this.file.global.modelScale;
  return Math.min(Math.max(resolution,1e-6*diag,1e-9),1e-3*diag||1e-3);
 }
}

// ---------------------------------------------------------------- stitching and orientation

interface Use {face:number;loop:number;index:number;sense:boolean}
/** A piece of a chained loop with its end vertices. */
interface Piece {seg:Seg;from:number;to:number}
class Stitcher{
 private readonly grid=new Map<string,number[]>();
 constructor(private readonly tol:number,private readonly model:{vertices:{point:V3}[];edges:StepEdge[]}){}
 private vertex(p:V3):number{
  const cell=this.tol*4,key=(i:number,j:number,k:number)=>`${i},${j},${k}`;
  const ci=Math.floor(p[0]/cell),cj=Math.floor(p[1]/cell),ck=Math.floor(p[2]/cell);
  let best=-1,bestD=Infinity;
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++)for(const v of this.grid.get(key(ci+a,cj+b,ck+c))??[]){
   const d=dist(this.model.vertices[v].point,p);if(d<=this.tol&&d<bestD){best=v;bestD=d;}
  }
  if(best>=0)return best;
  const id=this.model.vertices.length;this.model.vertices.push({point:p});
  const k=key(ci,cj,ck);(this.grid.get(k)??this.grid.set(k,[]).get(k)!).push(id);
  return id;
 }
 /** Loops chained head to tail, without degenerate pieces; each piece with its end vertices. */
 private chain(face:RawFace,source:string):Piece[][]{
  return face.loops.map(loop=>{
   let segs=loop.segs.map(s=>({seg:s,from:this.vertex(segPoint(s,0)),to:this.vertex(segPoint(s,1))}));
   // Pieces with both ends at one vertex and no length (collapsed iso-curves at poles) go.
   segs=segs.filter(s=>!(s.from===s.to&&dist(segPoint(s.seg,.5),this.model.vertices[s.from].point)<=this.tol&&dist(segPoint(s.seg,.25),this.model.vertices[s.from].point)<=this.tol));
   if(!segs.length)throw new IgesError(t`${source}: a face boundary has no length.`,'unsupported');
   const flip=(s:{seg:Seg;from:number;to:number})=>({seg:reverseSeg(s.seg),from:s.to,to:s.from});
   if(segs.length>1&&segs[0].to!==segs[1].from&&segs[0].to!==segs[1].to&&(segs[0].from===segs[1].from||segs[0].from===segs[1].to))segs[0]=flip(segs[0]);
   for(let i=1;i<segs.length;i++){
    if(segs[i].from===segs[i-1].to)continue;
    if(segs[i].to===segs[i-1].to){segs[i]=flip(segs[i]);continue;}
    const gap=Math.min(dist(this.model.vertices[segs[i].from].point,this.model.vertices[segs[i-1].to].point),dist(this.model.vertices[segs[i].to].point,this.model.vertices[segs[i-1].to].point));
    throw new IgesError(t`${source}: a face boundary is not connected (a gap of ${fmt(gap)} mm).`,'unsupported');
   }
   if(segs[segs.length-1].to!==segs[0].from){
    const gap=dist(this.model.vertices[segs[segs.length-1].to].point,this.model.vertices[segs[0].from].point);
    throw new IgesError(t`${source}: a face boundary does not close (a gap of ${fmt(gap)} mm).`,'unsupported');
   }
   return segs;
  });
 }
/**
  * Faces that meet at a T-junction (one face's edge runs along two edges of its neighbours, a
  * vertex of theirs lying inside it) share no edge as written: split such pieces at those
  * vertices, so every piece meets exactly one other. Only pieces that match no other are
  * looked at, and only against the ends of other unmatched pieces.
  */
 private splitTJunctions(chained:Piece[][][]){
  const match=Math.max(10*this.tol,1e-9);
  const same=(a:Piece,b:Piece)=>curveDistance(b.seg.curve,segPoint(a.seg,.5))<=match&&curveDistance(a.seg.curve,segPoint(b.seg,.5))<=match;
  for(let round=0;round<8;round++){
   const all:{piece:Piece;loop:Piece[]}[]=[];
   for(const loops of chained)for(const loop of loops)for(const piece of loop)all.push({piece,loop});
   const byKey=new Map<string,Piece[]>();
   const keyOf=(p:Piece)=>p.from<p.to?`${p.from}-${p.to}`:`${p.to}-${p.from}`;
   for(const {piece} of all)(byKey.get(keyOf(piece))??byKey.set(keyOf(piece),[]).get(keyOf(piece))!).push(piece);
   const open=all.filter(({piece})=>!(byKey.get(keyOf(piece))??[]).some(other=>other!==piece&&same(piece,other)));
   if(!open.length)return;
   const ends=[...new Set(open.flatMap(({piece})=>[piece.from,piece.to]))];
   if(open.length*ends.length>2_000_000)return;
   let changed=false;
   for(const {piece,loop} of open){
    const c=piece.seg.curve,[a,b]=curveRange(c);
    for(const v of ends){
     if(v===piece.from||v===piece.to)continue;
     const q=this.model.vertices[v].point,at=curveParameter(c,q);
     if(dist(curvePoint(c,at),q)>this.tol||dist(curvePoint(c,a),q)<=this.tol||dist(curvePoint(c,b),q)<=this.tol)continue;
     const first:Seg={curve:subCurve(c,a,at),reversed:piece.seg.reversed},second:Seg={curve:subCurve(c,at,b),reversed:piece.seg.reversed};
     const parts:Piece[]=piece.seg.reversed?[{seg:second,from:piece.from,to:v},{seg:first,from:v,to:piece.to}]:[{seg:first,from:piece.from,to:v},{seg:second,from:v,to:piece.to}];
     loop.splice(loop.indexOf(piece),1,...parts);
     changed=true;
     break;
    }
   }
   if(!changed)return;
  }
 }
 private readonly edgeIndex=new Map<string,number[]>();
 /** The model edge a piece runs along (made on first use), and whether it runs the edge's way. */
 private edge(s:{seg:Seg;from:number;to:number}):{edge:number;sense:boolean}{
  const key=s.from<s.to?`${s.from}-${s.to}`:`${s.to}-${s.from}`;
  const mid=segPoint(s.seg,.5),match=Math.max(10*this.tol,1e-9);
  for(const i of this.edgeIndex.get(key)??[]){
   const e=this.model.edges[i];
   if(curveDistance(e.curve,mid)>match||segDistance(s.seg,curvePoint(e.curve,curveMid(e.curve)))>match)continue;
   if(e.start!==e.end)return {edge:i,sense:s.from===e.start};
   // A closed edge: compare the order of two points along it.
   const a=curveParameter(e.curve,segPoint(s.seg,.25)),b=curveParameter(e.curve,segPoint(s.seg,.75));
   return {edge:i,sense:a<b};
  }
  const c=s.seg.reversed?reversedCurve(s.seg.curve):s.seg.curve;
  const id=this.model.edges.length;this.model.edges.push({curve:c,start:s.from,end:s.to});
  (this.edgeIndex.get(key)??this.edgeIndex.set(key,[]).get(key)!).push(id);
  return {edge:id,sense:true};
 }
 /** Faces grouped by shared edges, each group closed or not. */
 groups(faces:RawFace[]):{faces:RawFace[];closed:boolean;openEdges:number}[]{
  const chained=faces.map(f=>this.chain(f,describe(f.source)));
  this.splitTJunctions(chained);
  const parent=faces.map((_,i)=>i),find=(i:number):number=>parent[i]===i?i:(parent[i]=find(parent[i]));
  const uses=new Map<number,number[]>();
  chained.forEach((loops,f)=>{for(const l of loops)for(const s of l){const {edge}=this.edge(s);(uses.get(edge)??uses.set(edge,[]).get(edge)!).push(f);}});
  for(const fs of uses.values())for(const f of fs)parent[find(f)]=find(fs[0]);
  const out=new Map<number,{faces:RawFace[];closed:boolean;openEdges:number}>();
  faces.forEach((f,i)=>{const r=find(i);(out.get(r)??out.set(r,{faces:[],closed:true,openEdges:0}).get(r)!).faces.push(f);});
  for(const [edge,fs] of uses)if(fs.length!==2){const g=out.get(find(fs[0]))!;g.closed=false;g.openEdges++;void edge;}
  return [...out.values()];
 }
 /** One closed shell: faces with their loops oriented on their surfaces and against each other. */
 shell(faces:RawFace[],mode:'solid'|'pool',source:string):StepShell{
  const chained=faces.map(f=>this.chain(f,describe(f.source)));
  this.splitTJunctions(chained);
  const uses=new Map<number,Use[]>();
  const bounds:{edges:{edge:number;sense:boolean}[];orientation:boolean;outer:boolean}[][]=chained.map((loops,fi)=>loops.map((l,li)=>({
   edges:l.map((s,si)=>{const r=this.edge(s);(uses.get(r.edge)??uses.set(r.edge,[]).get(r.edge)!).push({face:fi,loop:li,index:si,sense:r.sense});return r;}),
   orientation:true,outer:faces[fi].loops[li].outer})));
  let open=0;for(const u of uses.values())if(u.length!==2)open++;
  if(open)throw new IgesError(t`${source}: the shell is not closed (${open} edges are not shared by exactly two faces), so it is not a solid.`,'unsupported');
  // Each loop runs counter-clockwise (outer) or clockwise (holes) about its surface's normal.
  const sameSense=faces.map(()=>true);
  faces.forEach((f,fi)=>{
   const windings=chained[fi].map(l=>{
    const pts:V3[]=[];
    for(const s of l){const n=curveSampleCount(s.seg.curve);for(let k=0;k<n-1;k++)pts.push(segPoint(s.seg,k/(n-1)));}
    const w=loopWinding(f.surface,pts,this.tol);
    if(w.gap>Math.max(100*this.tol,1e-6))throw new IgesError(t`${describe(f.source)}: its boundary lies up to ${fmt(w.gap)} mm off its surface.`,'unsupported');
    return w;
   });
   const wraps=windings.filter(w=>w.kind==='wrap') as Extract<ReturnType<typeof loopWinding>,{kind:'wrap'}>[];
   const meanAcross=wraps.length?wraps.reduce((n,w)=>n+w.across,0)/wraps.length:0;
   windings.forEach((w,li)=>{
    const b=bounds[fi][li];
    if(w.kind==='closed'){if(Math.abs(w.area)>0)b.orientation=(w.area>0)===(b.outer||windings.length===1);}
    else if(wraps.length>1){
     // Two rims of a band: the lower runs forwards (u) or backwards (v).
     const lower=w.across<meanAcross,want=w.along==='u'?(lower?1:-1):(lower?-1:1);
     b.orientation=w.advance===want;
    }else if(mode==='solid'){/* one rim: the file's direction decides, with the face's flag */if(f.outward===false)sameSense[fi]=false;}
    else{
     const d=surfaceDomain(f.surface),toward=poleSide(f.surface,w.along,d);
     const want=w.along==='u'?toward:-toward;
     b.orientation=w.advance===want;
    }
   });
  });
  // Neighbours traverse a shared edge in opposite directions: flip whole faces until they do.
  const flip=faces.map(()=>0),seen=faces.map(()=>false),adjacent=faces.map(()=>[] as {face:number;same:boolean}[]);
  const eff=(u:Use)=>u.sense===bounds[u.face][u.loop].orientation;
  for(const [, us] of uses){
   const [a,b]=us;if(a.face===b.face)continue;
   const same=eff(a)===eff(b);
   adjacent[a.face].push({face:b.face,same});adjacent[b.face].push({face:a.face,same});
  }
  for(let start=0;start<faces.length;start++){
   if(seen[start])continue;
   seen[start]=true;const queue=[start];
   while(queue.length){
    const f=queue.pop()!;
    for(const {face,same} of adjacent[f]){
     const want=flip[f]^(same?1:0);
     if(!seen[face]){seen[face]=true;flip[face]=want;queue.push(face);}
     else if(flip[face]!==want)throw new IgesError(t`${source}: its faces cannot be oriented consistently (the shell is not orientable or its faces are joined wrongly).`,'unsupported');
    }
   }
  }
  // A B-rep says which side is outside: follow the majority of its faces.
  if(mode==='solid'){
   let agree=0,disagree=0;
   faces.forEach((f,i)=>{if(f.outward===undefined)return;((sameSense[i]!==!!flip[i])===f.outward?agree++:disagree++);});
   if(disagree>agree)for(let i=0;i<flip.length;i++)flip[i]^=1;
  }
  const out:StepFace[]=faces.map((f,fi)=>({surface:f.surface,sameSense:sameSense[fi]!==!!flip[fi],
   bounds:bounds[fi].map((b):StepBound=>({edges:b.edges,orientation:b.orientation!==!!flip[fi],outer:b.outer}))}));
  return {faces:out};
 }
}

/** +1 when the surface collapses at the high end of the other parameter (a pole), −1 at the low end. */
function poleSide(s:Surface,along:'u'|'v',d:ReturnType<typeof surfaceDomain>):number{
 const range=along==='u'?d.v:d.u;
 const spread=(x:number)=>{
  const pts=[0,.25,.5,.75].map(f=>along==='u'?surfacePoint(s,d.u[0]+f*(d.u[1]-d.u[0]),x):surfacePoint(s,x,d.v[0]+f*(d.v[1]-d.v[0])));
  return Math.max(...pts.map(q=>dist(q,pts[0])));
 };
 return spread(range[1])<spread(range[0])?1:-1;
}
/** The part of a curve between parameters a < b. */
function subCurve(c:Curve,a:number,b:number):Curve{
 if(c.kind==='line')return {kind:'line',p:curvePoint(c,a),q:curvePoint(c,b)};
 if(c.kind==='circle')return {...c,a0:a,a1:b};
 return {...c,t0:a,t1:b};
}
function curveMid(c:Curve){const [a,b]=curveRange(c);return (a+b)/2;}
/** The curve's parameter nearest p (sampling, then golden-section refinement). */
function curveParameter(c:Curve,p:V3):number{
 const [a,b]=curveRange(c),n=Math.max(32,2*curveSampleCount(c));
 let best=a,bd=Infinity;
 for(let i=0;i<=n;i++){const x=a+(b-a)*i/n,d=dist(curvePoint(c,x),p);if(d<bd){bd=d;best=x;}}
 let lo=Math.max(a,best-(b-a)/n),hi=Math.min(b,best+(b-a)/n);
 for(let k=0;k<60;k++){const m1=lo+(hi-lo)*0.382,m2=lo+(hi-lo)*0.618;if(dist(curvePoint(c,m1),p)<dist(curvePoint(c,m2),p))hi=m2;else lo=m1;}
 return (lo+hi)/2;
}
const curveDistance=(c:Curve,p:V3)=>dist(curvePoint(c,curveParameter(c,p)),p);
const segDistance=(s:Seg,p:V3)=>curveDistance(s.curve,p);
/** The same curve walked the other way, as a curve of its own. */
function reversedCurve(c:Curve):Curve{
 if(c.kind==='line')return {kind:'line',p:c.q,q:c.p};
 if(c.kind==='circle'){
  // Mirror the parameter: the circle about −n, starting where the arc ended.
  const n=mul(c.n,-1),y=cross(c.n,c.x);
  const end=add(mul(c.x,Math.cos(c.a1)),mul(y,Math.sin(c.a1)));
  return {kind:'circle',c:c.c,n,x:unit(end),r:c.r,a0:0,a1:c.a1-c.a0};
 }
 const [a,b]=[c.t0,c.t1],m=c.knots.length;
 const knots=c.knots.map((_,i)=>-c.knots[m-1-i]);
 return {kind:'nurbs',degree:c.degree,knots,poles:[...c.poles].reverse(),weights:c.weights?[...c.weights].reverse():null,t0:-b,t1:-a};
}
function rotation(o:V3,d:V3,angle:number):Affine{
 const c=Math.cos(angle),s=Math.sin(angle),[x,y,z]=d,C=1-c;
 const m=[c+x*x*C,x*y*C-z*s,x*z*C+y*s,y*x*C+z*s,c+y*y*C,y*z*C-x*s,z*x*C-y*s,z*y*C+x*s,c+z*z*C];
 const r:Affine={m,t:[0,0,0]};
 return {m,t:sub(o,linear(r,o))};
}
const scaleOf=(a:Affine)=>Math.cbrt(Math.abs(a.m[0]*(a.m[4]*a.m[8]-a.m[5]*a.m[7])-a.m[1]*(a.m[3]*a.m[8]-a.m[5]*a.m[6])+a.m[2]*(a.m[3]*a.m[7]-a.m[4]*a.m[6])));
function planeThrough(o:V3,x:V3,y:V3):Surface{
 const n=unit(cross(x,y));return {kind:'plane',o,n,x:unit(x)};
}
/** A surface of revolution, as the analytic surface it is where it is one. */
function revolutionSurface(o:V3,d:V3,g:Curve):Surface{
 const foot=(q:V3)=>add(o,mul(d,dot(sub(q,o),d)));
 if(g.kind==='line'){
  const dir=sub(g.q,g.p),l=len(dir),u=unit(dir),off=sub(g.p,foot(g.p));
  // Coplanar with the axis: the line, the axis and the offset lie in one plane.
  const coplanar=Math.abs(dot(cross(d,off),u))<=1e-12*Math.max(1,len(off))*l/l;
  const along=dot(u,d);
  if(coplanar&&Math.abs(Math.abs(along)-1)<1e-12&&len(off)>0)
   return {kind:'cylinder',o:foot(g.p),z:d,x:unit(off),r:len(off)};
  if(coplanar&&Math.abs(along)<1e-12){
   const c=foot(g.p),x=len(off)>len(sub(g.q,foot(g.q)))?unit(off):unit(sub(g.q,foot(g.q)));
   return {kind:'plane',o:c,n:d,x:len(x)>0?x:perpendicular(d)};
  }
  if(coplanar){
   const rp=len(off),rq=len(sub(g.q,foot(g.q)));
   const far=rp>=rq?g.p:g.q,near=rp>=rq?g.q:g.p,R=Math.max(rp,rq);
   if(R>0){
    const z=unit(sub(foot(far),foot(near)));const zz=len(z)>0?z:d;
    const semi=Math.atan2(Math.abs(rp-rq),Math.abs(dot(sub(far,near),d)));
    if(semi>1e-12&&semi<Math.PI/2-1e-12)return {kind:'cone',o:foot(far),z:zz,x:unit(sub(far,foot(far))),r:R,semiAngle:semi};
   }
  }
 }
 if(g.kind==='circle'){
  const inPlane=Math.abs(dot(g.n,d))<1e-12;
  const off=sub(g.c,foot(g.c));
  const axisInPlane=inPlane&&Math.abs(dot(sub(g.c,o),g.n))<=1e-9*Math.max(1,g.r);
  if(axisInPlane&&len(off)<=1e-9*Math.max(1,g.r))return {kind:'sphere',o:g.c,z:d,x:perpendicular(d),r:g.r};
  if(axisInPlane&&len(off)>g.r)return {kind:'torus',o:foot(g.c),z:d,x:unit(off),major:len(off),minor:g.r};
 }
 return {kind:'revolution',p:o,d,curve:g};
}
function extrusionSurface(c:Curve,d:V3):Surface{
 if(c.kind==='line'){const x=sub(c.q,c.p);if(len(cross(x,d))>0)return planeThrough(c.p,x,d);}
 if(c.kind==='circle'&&len(cross(c.n,unit(d)))<1e-12){
  const z=unit(d);return {kind:'cylinder',o:c.c,z,x:c.x,r:c.r};
 }
 return {kind:'extrusion',curve:c,d};
}
/** The entity's label (and subscript) as a body name, or '' without one. */
const labelOf=(e:IgesEntity)=>{
 const l=e.label.replace(/[\u0000-\u001f\u007f]/g,' ').trim();
 return l&&e.subscript?`${l} ${e.subscript}`:l;
};
const fmt=(x:number)=>Number(x.toPrecision(6)).toString();
