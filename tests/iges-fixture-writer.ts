// SPDX-License-Identifier: BSD-3-Clause
// Writes small IGES 5.3 files (fixed 80-column ASCII form) for the IGES import tests: original
// fixtures authored for CrispCAD from the public IGES specification, not taken from any program or
// corpus. `node --experimental-strip-types`-free: the tests import it, and
// `tests/fixtures/iges/*.igs` are written from it (see writeFixtures at the end).

/** A pointer to the n-th entity of the list (1-based). */
export type Ref={ref:number};
export type Param=number|string|Ref|null;
export interface FixtureEntity {
 type:number;form?:number;params:Param[];
 /** 1-based index of a 124 entity. */
 transform?:number;
 color?:number;label?:string;subscript?:number;
 /** Status digits: blank, subordinate, use, hierarchy. */
 status?:[number,number,number,number];
}
export interface FixtureFile {
 units?:{flag:number;name:string};scale?:number;resolution?:number;system?:string;
 entities:FixtureEntity[];
}
export const ref=(n:number):Ref=>({ref:n});
const de=(n:number)=>2*n-1;
const num=(x:number)=>{
 if(Number.isInteger(x))return String(x);
 const s=x.toExponential(15).replace(/\.?0+e/,'e');
 return s.replace('e','D');
};
const hollerith=(s:string)=>`${s.length}H${s}`;
const col=(text:string,width:number)=>text.length>width?text.slice(0,width):text.padStart(width,' ');
const record=(body:string,letter:string,seq:number)=>body.padEnd(72,' ').slice(0,72)+letter+String(seq).padStart(7,' ');

/** The file's text. Parameters wrap after a delimiter at column 64. */
export function writeIgesFixture(file:FixtureFile):string{
 const out:string[]=[];
 out.push(record('CrispCAD IGES import test fixture (original, BSD-3-Clause)','S',1));
 const units=file.units??{flag:2,name:'MM'};
 const global=[hollerith(','),hollerith(';'),hollerith('crispcad-fixture'),hollerith('fixture.igs'),hollerith(file.system??'CrispCAD fixture writer'),
  hollerith('1.0'),'32','38','6','308','15',hollerith('crispcad-fixture'),num(file.scale??1),String(units.flag),hollerith(units.name),'1','0.01',
  hollerith('20261210.120000'),num(file.resolution??1e-6),'1000',hollerith('CrispCAD'),hollerith('CrispCAD'),'11','0',hollerith('20261210.120000')].join(',')+';';
 const g:string[]=[];for(let i=0;i<global.length;i+=72)g.push(global.slice(i,i+72));
 g.forEach((line,i)=>out.push(record(line,'G',i+1)));
 // Parameter data first, to know each entity's first line and line count.
 const p:string[]=[];const starts:number[]=[];const counts:number[]=[];
 file.entities.forEach((e,i)=>{
  const tokens=[String(e.type),...e.params.map(v=>v===null?'':typeof v==='number'?num(v):typeof v==='string'?hollerith(v):String(de(v.ref)))];
  const lines:string[]=[];let line='';
  tokens.forEach((tok,k)=>{
   const piece=tok+(k===tokens.length-1?';':',');
   if(line.length+piece.length>64&&line){lines.push(line);line='';}
   // A token longer than a line (long Hollerith) is split across lines.
   let rest=piece;
   while(line.length+rest.length>64){const take=64-line.length;line+=rest.slice(0,take);lines.push(line);line='';rest=rest.slice(take);}
   line+=rest;
  });
  if(line)lines.push(line);
  starts.push(p.length+1);counts.push(lines.length);
  for(const l of lines)p.push(l.padEnd(64,' ')+col(String(de(i+1)),8));
 });
 file.entities.forEach((e,i)=>{
  const st=e.status??[0,0,0,0];
  const status=st.map(v=>String(v).padStart(2,'0')).join('');
  const a=[e.type,starts[i],0,0,0,0,e.transform?de(e.transform):0,0].map(v=>col(String(v),8)).join('')+status;
  const b=[e.type,0,e.color??0,counts[i],e.form??0,'','',e.label??'',e.subscript??0].map(v=>col(String(v),8)).join('');
  out.push(record(a,'D',2*i+1),record(b,'D',2*i+2));
 });
 p.forEach((line,i)=>out.push(record(line,'P',i+1)));
 out.push(record(`S${col('1',7)}G${col(String(g.length),7)}D${col(String(2*file.entities.length),7)}P${col(String(p.length),7)}`,'T',1));
 return out.join('\n')+'\n';
}

// ---------------------------------------------------------------- the fixtures

/** Builder: entities appended in order, each returning its 1-based index. */
class Builder{
 readonly entities:FixtureEntity[]=[];
 add(e:FixtureEntity){this.entities.push(e);return this.entities.length;}
 point(p:number[]){return this.add({type:116,params:[...p,0],status:[0,1,0,0]});}
 direction(d:number[]){return this.add({type:123,params:d,status:[0,1,0,0]});}
 line(a:number[],b:number[],sub=1){return this.add({type:110,params:[...a,...b],status:[0,sub,0,0]});}
 /** An arc in the plane z = zt about (cx, cy), counter-clockwise from start to end. */
 arc(zt:number,c:number[],s:number[],f:number[],transform?:number){return this.add({type:100,params:[zt,...c,...s,...f],status:[0,1,0,0],...(transform?{transform}:{})});}
 composite(parts:number[]){return this.add({type:102,params:[parts.length,...parts.map(ref)],status:[0,1,0,0]});}
 transform(m:number[][],t:number[]){return this.add({type:124,params:[m[0][0],m[0][1],m[0][2],t[0],m[1][0],m[1][1],m[1][2],t[1],m[2][0],m[2][1],m[2][2],t[2]],status:[0,1,0,0]});}
}

/** One box-shaped closed shell (514) from `o` of `size`: vertex list 502, edge list 504 of lines,
 * six loops 508 and faces 510 on plane surfaces 190. */
function boxShell(b:Builder,o:[number,number,number],size:[number,number,number],reversed:boolean):number{
 const [X,Y,Z]=size;
 const v=[[0,0,0],[X,0,0],[X,Y,0],[0,Y,0],[0,0,Z],[X,0,Z],[X,Y,Z],[0,Y,Z]].map(p=>[p[0]+o[0],p[1]+o[1],p[2]+o[2]]);
 const edges:[number,number][]=[[1,2],[2,3],[3,4],[4,1],[5,6],[6,7],[7,8],[8,5],[1,5],[2,6],[3,7],[4,8]];
 const lines=edges.map(([s,e])=>b.line(v[s-1],v[e-1]));
 const vlist=b.add({type:502,form:1,params:[8,...v.flat()],status:[0,1,0,0]});
 const elist=b.add({type:504,form:1,params:[12,...edges.flatMap(([s,e],i)=>[ref(lines[i]),ref(vlist),s,ref(vlist),e])],status:[0,1,0,0]});
 // Faces: outward normal, a reference direction, and the loop as (edge, forward?) going
 // counter-clockwise seen from outside.
 const faces:{o:number[];n:number[];x:number[];loop:[number,boolean][]}[]=[
  {o:[0,0,0],n:[0,0,-1],x:[1,0,0],loop:[[4,false],[3,false],[2,false],[1,false]]},
  {o:[0,0,Z],n:[0,0,1],x:[1,0,0],loop:[[5,true],[6,true],[7,true],[8,true]]},
  {o:[0,0,0],n:[0,-1,0],x:[1,0,0],loop:[[1,true],[10,true],[5,false],[9,false]]},
  {o:[X,0,0],n:[1,0,0],x:[0,1,0],loop:[[2,true],[11,true],[6,false],[10,false]]},
  {o:[0,Y,0],n:[0,1,0],x:[1,0,0],loop:[[3,true],[12,true],[7,false],[11,false]]},
  {o:[0,0,0],n:[-1,0,0],x:[0,1,0],loop:[[4,true],[9,true],[8,false],[12,false]]},
 ];
 const faceIds=faces.map(f=>{
  const at=[f.o[0]+o[0],f.o[1]+o[1],f.o[2]+o[2]];
  const surface=b.add({type:190,form:1,params:[ref(b.point(at)),ref(b.direction(f.n)),ref(b.direction(f.x))],status:[0,1,0,0]});
  const loopEdges=reversed?[...f.loop].reverse().map(([e,fwd]):[number,boolean]=>[e,!fwd]):f.loop;
  const loop=b.add({type:508,form:1,params:[4,...loopEdges.flatMap(([e,fwd])=>[0,ref(elist),e,fwd?1:0,0])],status:[0,1,0,0]});
  return b.add({type:510,form:1,params:[ref(surface),1,1,ref(loop)],status:[0,1,0,0]});
 });
 return b.add({type:514,form:1,params:[faceIds.length,...faceIds.flatMap(f=>[ref(f),1])],status:[0,1,0,0]});
}

/**
 * A box from the origin as a manifold solid B-rep (186): vertex list 502, edge list 504 of lines,
 * six loops 508 and faces 510 on plane surfaces 190, one closed shell 514.
 */
export function boxBrep(size:[number,number,number],options:{units?:{flag:number;name:string};transform?:{m:number[][];t:number[]};label?:string;extra?:(b:Builder)=>void;
 /** Put the box in a subfigure definition (308) and place it by these instances (408). */
 instances?:{at:number[];scale:number;transform?:{m:number[][];t:number[]}}[];
 /** Write every loop clockwise (the reader orients loops itself). */
 reversedLoops?:boolean;
 /** A box-shaped void (inner shell) from `at`, of this size. */
 cavity?:{at:[number,number,number];size:[number,number,number]}}={}):FixtureFile{
 const b=new Builder();
 const shell=boxShell(b,[0,0,0],size,!!options.reversedLoops);
 const voids=options.cavity?[boxShell(b,options.cavity.at,options.cavity.size,false)]:[];
 const transform=options.transform?b.transform(options.transform.m,options.transform.t):undefined;
 const solid=b.add({type:186,params:[ref(shell),1,voids.length,...voids.flatMap(v=>[ref(v),0])],...(transform?{transform}:{}),label:options.label??'BOX',color:2,...(options.instances?{status:[0,1,0,0] as [number,number,number,number]}:{})});
 if(options.instances){
  const def=b.add({type:308,params:[0,'BOXDEF',1,ref(solid)],status:[0,1,0,0]});
  for(const i of options.instances){
   const tr=i.transform?b.transform(i.transform.m,i.transform.t):undefined;
   b.add({type:408,params:[ref(def),...i.at,i.scale],...(tr?{transform:tr}:{})});
  }
 }
 options.extra?.(b);
 return {units:options.units,entities:b.entities};
}

/** A cylinder of radius r and height h on the z axis: side from a surface of revolution (120) or a
 * tabulated cylinder (122), caps as bounded planes (108 form 1) bounded by full-circle arcs. */
export function cylinder(r:number,h:number,side:'revolution'|'tabulated'):FixtureFile{
 const b=new Builder();
 if(side==='revolution'){
  const axis=b.line([0,0,0],[0,0,1]);
  const generatrix=b.line([r,0,0],[r,0,h]);
  b.add({type:120,params:[ref(axis),ref(generatrix),0,2*Math.PI]});
 }else{
  const directrix=b.arc(0,[0,0],[r,0],[r,0]);
  b.add({type:122,params:[ref(directrix),r,0,h]});
 }
 for(const z of [0,h]){
  const rim=b.arc(z,[0,0],[r,0],[r,0]);
  b.add({type:108,form:1,params:[0,0,1,z,ref(rim),0,0,z,0]});
 }
 return {entities:b.entities};
}

/**
 * Half a cylinder of radius r and length l along x (a D-shaped solid, flat side down): the curved
 * top an exact rational quadratic B-spline surface (128) trimmed by its boundary (144 with a 142
 * whose model-space curve is a composite of two arcs and two lines), the ends trimmed planes (144
 * on unbounded 108 planes, bounded by an arc and a line), the bottom a bounded plane (108 form 1).
 */
export function halfCylinder(r:number,l:number):FixtureFile{
 const b=new Builder();
 const w=Math.SQRT1_2;
 // u: along the arc from (y = r, z = 0) over the top to (y = −r, z = 0): two quarter spans.
 const arc=[[r,0],[r,r],[0,r],[-r,r],[-r,0]],aw=[1,w,1,w,1];
 const ku=[0,0,0,.5,.5,1,1,1],kv=[0,0,1,1];
 const weights:number[]=[],poles:number[]=[];
 for(let j=0;j<2;j++)for(let i=0;i<5;i++)weights.push(aw[i]);
 for(let j=0;j<2;j++)for(let i=0;i<5;i++)poles.push(j*l,arc[i][0],arc[i][1]);
 const surface=b.add({type:128,params:[4,1,2,1,0,0,0,0,0,...ku,...kv,...weights,...poles,0,1,0,1],status:[0,1,0,0]});
 // Boundary in model space: arc at x = 0 (y = r → −r over the top), line along x at y = −r,
 // arc at x = l back, line back at y = r. Arcs are defined in a plane turned by a 124.
 const toYZ=(x:number)=>b.transform([[0,0,1],[1,0,0],[0,1,0]],[x,0,0]);// (x, y, z)def → (z, x, y)
 const a0=b.arc(0,[0,0],[r,0],[-r,0],toYZ(0));
 const l0=b.line([0,-r,0],[l,-r,0]);
// The arc at x = l runs from y = r to y = −r like the first; the loop is chained by its ends.
 const a1=b.arc(0,[0,0],[r,0],[-r,0],toYZ(l));
 const l1=b.line([l,r,0],[0,r,0]);
 const top=b.composite([a0,l0,a1,l1]);
 const cos=b.add({type:142,params:[0,ref(surface),0,ref(top),2],status:[0,1,0,0]});
 b.add({type:144,params:[ref(surface),1,0,ref(cos)],label:'TOP'});
 // Ends: planes x = 0 and x = l, trimmed by an arc and the diameter line.
 for(const x of [0,l]){
  const plane=b.add({type:108,params:[1,0,0,x,0,0,0,0,0],status:[0,1,0,0]});
  const arc=b.arc(0,[0,0],[r,0],[-r,0],toYZ(x));
  const diameter=b.line([x,-r,0],[x,r,0]);
  const loop=b.composite([arc,diameter]);
  const c=b.add({type:142,params:[0,ref(plane),0,ref(loop),2],status:[0,1,0,0]});
  b.add({type:144,params:[ref(plane),1,0,ref(c)]});
 }
 const bottom=b.composite([b.line([0,-r,0],[l,-r,0]),b.line([l,-r,0],[l,r,0]),b.line([l,r,0],[0,r,0]),b.line([0,r,0],[0,-r,0])]);
 b.add({type:108,form:1,params:[0,0,1,0,ref(bottom),0,0,0,0]});
 return {entities:b.entities};
}

/** A 126 B-spline curve entity's parameters (non-rational when weights are omitted). */
function bspline(degree:number,knots:number[],poles:number[][],weights?:number[]):Param[]{
 const k=poles.length-1;
 return [k,degree,0,0,weights?0:1,0,...knots,...(weights??poles.map(()=>1)),...poles.flat(),knots[degree],knots[k+1],0,0,0];
}
/** The xz-plane as an arc's definition plane: (x, y, 0) → (x, 0, y). */
const xzPlane=(b:Builder)=>b.transform([[1,0,0],[0,0,-1],[0,1,0]],[0,0,0]);

/** A sphere of radius r: a half circle turned once about z (120), poles included. */
export function sphere(r:number):FixtureFile{
 const b=new Builder();
 const axis=b.line([0,0,0],[0,0,1]);
 // In the xz-plane: from the south pole (0, −r) counter-clockwise to the north pole (0, r) via (r, 0).
 const arc=b.arc(0,[0,0],[0,-r],[0,r],xzPlane(b));
 b.add({type:120,params:[ref(axis),ref(arc),0,2*Math.PI]});
 return {entities:b.entities};
}
/** A cone of base radius r and height h, apex up: its side turned from a line (120), base a disc. */
export function cone(r:number,h:number):FixtureFile{
 const b=new Builder();
 const axis=b.line([0,0,0],[0,0,1]);
 const side=b.line([r,0,0],[0,0,h]);
 b.add({type:120,params:[ref(axis),ref(side),0,2*Math.PI]});
 const rim=b.arc(0,[0,0],[r,0],[r,0]);
 b.add({type:108,form:1,params:[0,0,1,0,ref(rim),0,0,0,0]});
 return {entities:b.entities};
}
/** A ring torus: a full circle of radius r centred at (R, 0, 0) in the xz-plane, turned about z. */
export function torus(R:number,r:number):FixtureFile{
 const b=new Builder();
 const axis=b.line([0,0,0],[0,0,1]);
 const circle=b.arc(0,[R,0],[R+r,0],[R+r,0],xzPlane(b));
 b.add({type:120,params:[ref(axis),ref(circle),0,2*Math.PI]});
 return {entities:b.entities};
}
/** A vase: a quadratic B-spline profile (126) from (a, 0, 0) to (a, 0, h) bulging to radius c,
 * turned about z (a general surface of revolution), closed by two discs. */
export function vase(a:number,c:number,h:number):FixtureFile{
 const b=new Builder();
 const axis=b.line([0,0,0],[0,0,1]);
 const profile=b.add({type:126,params:bspline(2,[0,0,0,1,1,1],[[a,0,0],[2*c-a,0,h/2],[a,0,h]]),status:[0,1,0,0]});
 b.add({type:120,params:[ref(axis),ref(profile),0,2*Math.PI]});
 for(const z of [0,h]){const rim=b.arc(z,[0,0],[a,0],[a,0]);b.add({type:108,form:1,params:[0,0,1,z,ref(rim),0,0,z,0]});}
 return {entities:b.entities};
}
/** A prism over a closed periodic-looking B-spline outline (a rational full circle, 126) as a
 * tabulated cylinder (122) with the outline as the caps' boundary. */
export function splinePrism(r:number,h:number):FixtureFile{
 const b=new Builder();
 const w=Math.SQRT1_2;
 const pts=[[r,0],[r,r],[0,r],[-r,r],[-r,0],[-r,-r],[0,-r],[r,-r],[r,0]];
 const weights=[1,w,1,w,1,w,1,w,1],knots=[0,0,0,1,1,2,2,3,3,4,4,4];
 const outline=(z:number)=>b.add({type:126,params:bspline(2,knots,pts.map(p=>[p[0],p[1],z]),weights),status:[0,1,0,0]});
 b.add({type:122,params:[ref(outline(0)),r,0,h]});
 for(const z of [0,h])b.add({type:108,form:1,params:[0,0,1,z,ref(outline(z)),0,0,z,0]});
 return {entities:b.entities};
}

/**
 * A 10 mm cube of bounded planes (108 form 1) whose top is two faces (x ≤ 5 and x ≥ 5): the front
 * and back faces' top edges each run along two edges of the top, a T-junction the reader splits.
 */
export function tJunctionCube():FixtureFile{
 const b=new Builder();
 const face=(n:number[],d:number,pts:number[][])=>{
  const parts=pts.map((p,i)=>b.line(p,pts[(i+1)%pts.length]));
  b.add({type:108,form:1,params:[...n,d,ref(b.composite(parts)),0,0,0,0]});
 };
 face([0,0,1],0,[[0,0,0],[0,10,0],[10,10,0],[10,0,0]]);
 face([0,0,1],10,[[0,0,10],[5,0,10],[5,10,10],[0,10,10]]);
 face([0,0,1],10,[[5,0,10],[10,0,10],[10,10,10],[5,10,10]]);
 face([0,1,0],0,[[0,0,0],[10,0,0],[10,0,10],[0,0,10]]);
 face([0,1,0],10,[[0,10,0],[0,10,10],[10,10,10],[10,10,0]]);
 face([1,0,0],0,[[0,0,0],[0,0,10],[0,10,10],[0,10,0]]);
 face([1,0,0],10,[[10,0,0],[10,10,0],[10,10,10],[10,0,10]]);
 return {entities:b.entities};
}

/** Every fixture under tests/fixtures/iges/, by file name. */
export function igesFixtures():Record<string,FixtureFile>{
 const quarterTurn={m:[[0,-1,0],[1,0,0],[0,0,1]],t:[10,0,0]};
 const half=halfCylinder(5,10);
 return {
  'box-brep.igs':boxBrep([10,20,30]),
  'box-brep-reversed-loops.igs':boxBrep([10,20,30],{reversedLoops:true}),
  'box-brep-cavity.igs':boxBrep([10,10,10],{cavity:{at:[2,2,2],size:[4,4,4]}}),
  // 1 × 2 × 3 inches, turned a quarter about z and moved 10 inches along x by a 124.
  'box-inch-transform.igs':boxBrep([1,2,3],{units:{flag:1,name:'INCH'},transform:quarterTurn}),
  // Two instances (408) of one subfigure (308): as defined, and doubled, moved and turned.
  'box-subfigures.igs':boxBrep([1,1,1],{instances:[{at:[0,0,0],scale:1},{at:[5,0,0],scale:2,transform:{m:[[0,-1,0],[1,0,0],[0,0,1]],t:[0,0,10]}}]}),
  'cylinder-revolution.igs':cylinder(5,10,'revolution'),
  'cylinder-tabulated.igs':cylinder(5,10,'tabulated'),
  'half-cylinder-trimmed-bspline.igs':half,
  'sphere.igs':sphere(5),
  'cone.igs':cone(5,10),
  'torus.igs':torus(10,2),
  'vase.igs':vase(2,3,5),
  'spline-prism.igs':splinePrism(5,10),
  't-junction-cube.igs':tJunctionCube(),
  // A box with things the reader leaves out: a note (212), a loose line (110), a property (406),
  // and a hidden surface.
  'box-with-extras.igs':boxBrep([10,20,30],{extra:b=>{
   b.add({type:212,params:[1,5,1,1,0,0,0,0,0,0,0,0,'NOTE ']});
   b.line([0,0,0],[50,0,0],0);
   b.add({type:406,form:15,params:[1,'part']});
   const rim=b.arc(0,[0,0],[3,0],[3,0]);
   b.add({type:108,form:1,params:[0,0,1,0,ref(rim),0,0,0,0],status:[1,0,0,0]});
  }}),
  // Refusals.
  'sheet.igs':{entities:half.entities.slice(0,13)},
  'wireframe.igs':(()=>{const b=new Builder();b.line([0,0,0],[1,0,0],0);b.line([1,0,0],[1,1,0],0);return {entities:b.entities};})(),
  'conic-boundary.igs':(()=>{
   const b=new Builder();
   // An ellipse (104 form 1): A x² + C y² + F = 0 with A = 1/16, C = 1/4, F = −1, from (4, 0) round to (4, 0).
   const ellipse=b.add({type:104,form:1,params:[1/16,0,1/4,0,0,-1,0,4,0,4,0],status:[0,1,0,0]});
   b.add({type:108,form:1,params:[0,0,1,0,ref(ellipse),0,0,0,0]});
   return {entities:b.entities};
  })(),
 };
}
