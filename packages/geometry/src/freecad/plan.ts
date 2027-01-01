// SPDX-License-Identifier: BSD-3-Clause
// What of a FreeCAD document becomes what in CrispCAD, decided from the document alone (no
// geometry is built here): which objects are bodies (PartDesign bodies, and Part objects that are
// shown and not consumed by another object), their names, colours and placements, the feature
// steps of each PartDesign body that CrispCAD may replay, the parameters (spreadsheet aliases and
// variable sets), and every object that is left out, with the reason. The exact backend
// (packages/exact/src/freecad-import.ts) then reads the stored shapes and replays the steps.
//
// Original CrispCAD code, written on 2026-12-15; see document.ts and docs/FREECAD-IMPORT.md.
import {t} from '@brickwright/cad-core';
import {boolListValue,boolValue,enumValue,expressions,linkListValue,linkSubListValue,linkSubValue,linkValue,numberValue,placementListValue,placementValue,shapeFile,vectorListValue,vectorValue,xlinkValue,IDENTITY_PLACEMENT} from './document.js';
import type {FreecadDocument,FreecadObject,FreecadPlacement,Vec3} from './document.js';
import {child,childrenNamed} from './xml.js';
import {sketchLoops} from './sketch.js';
import type {SketchLoops} from './sketch.js';

export interface FreecadParameter {
 /** The CrispCAD parameter name. */
 readonly name:string;
 /** Where it comes from, e.g. "Spreadsheet.length" (label of the sheet, alias). */
 readonly source:string;
 readonly value:number;
 readonly unit:'mm'|'deg'|'scalar';
}
/** A length or angle of a feature: its value, and the parameter expression it was bound to, when
 * CrispCAD can write that expression. */
export interface FreecadScalar {readonly value:number;readonly expression?:string;/** The FreeCAD expression CrispCAD could not carry over. */readonly unbound?:string}

export type FreecadStep=
 |{readonly kind:'pad'|'pocket';readonly object:FreecadObject;readonly shape?:string;readonly sketch?:FreecadObject;readonly loops:SketchLoops;
   /** The sketch's placement in the body. */readonly plane:FreecadPlacement;
   readonly type:string;readonly length:FreecadScalar;readonly length2:FreecadScalar;readonly midplane:boolean;readonly reversed:boolean;
   /** The object the sketch is attached to (AttachmentSupport, Support before 1.0), when it is one object
    * (or the support of the datum plane it is attached to). */
   readonly attachedTo?:string;
   /** Human-readable name of a non-origin support (a feature face or datum plane), for reporting when
    * the sketch stays where FreeCAD placed it. */
   readonly attachedLabel?:string;
   /** Parametric normal offset of the sketch or its datum plane (AttachmentOffset.Base.z / Placement.Base.z). */
   readonly planeOffset?:FreecadScalar;
   /** Why this step cannot be replayed (taper, a custom direction, up to a face …), or undefined. */
   readonly problem?:string;readonly tool?:FreecadTool}
 |{readonly kind:'fillet'|'chamfer';readonly object:FreecadObject;readonly shape?:string;
   /** The feature it rounds and that feature's edge names ("Edge7"). */
   readonly base?:string;/** The file of the base feature's stored shape, on which the edges are named. */readonly baseShape?:string;readonly edges:readonly string[];readonly allEdges:boolean;
   readonly size:FreecadScalar;readonly size2?:FreecadScalar;readonly angle?:FreecadScalar;readonly flipDirection?:boolean;readonly chamferType?:string;readonly problem?:string}
 |{readonly kind:'thickness';readonly object:FreecadObject;readonly shape?:string;
   readonly base?:string;readonly baseShape?:string;readonly faces:readonly string[];
   readonly size:FreecadScalar;readonly reversed:boolean;readonly join?:string;readonly mode?:string;readonly problem?:string}
 |{readonly kind:'draft';readonly object:FreecadObject;readonly shape?:string;
   readonly base?:string;readonly baseShape?:string;readonly faces:readonly string[];
   readonly neutralFace?:string;readonly angle:FreecadScalar;readonly reversed:boolean;readonly problem?:string}
 |{readonly kind:'other';readonly object:FreecadObject;readonly shape?:string;
   /** An additive or subtractive feature CrispCAD does not rebuild (revolution, groove, hole, loft …):
    * the tool shape FreeCAD stored for it (AddSubShape), and whether it is joined or cut. */
   readonly tool?:FreecadTool};
/** The tool shape FreeCAD stored for an additive or subtractive feature (AddSubShape). */
export interface FreecadTool {readonly shape:string;readonly operation:'union'|'subtract'}

export interface FreecadBody {
 readonly object:FreecadObject;
 readonly name:string;
 readonly color?:string;
 /** Number of distinct per-face colours when the body has more than one (DiffuseColor / ShapeAppearance). */
 readonly faceColorCount?:number;
 /** Then the colour of every face, in the order of the shape's faces. */
 readonly faceColors?:readonly string[];
 /** The file of the stored shape (the result), or undefined when the file holds none. */
 readonly shape?:string;
 /** Placement of the containers around it (App::Part), applied on top of the stored shape. */
 readonly placement:FreecadPlacement;
 /** The body's own placement (PartDesign bodies; features are stored in the body's frame). */
 readonly bodyPlacement:FreecadPlacement;
 /** The object's own Placement property (for resolving App::Link transforms against stored shapes). */
 readonly ownPlacement:FreecadPlacement;
 /** Hidden in FreeCAD (imported suppressed). */
 readonly hidden:boolean;
 /** A PartDesign body's features from the first to the tip, in order. */
 readonly steps?:readonly FreecadStep[];
 /** The groups (App::Part, folders) it sits in, outermost first. */
 readonly groups:readonly string[];
 /** A Part box, cylinder or sphere: its sizes and its own placement (inside its containers), to be
  * rebuilt as a CrispCAD primitive where that matches the stored shape. */
 readonly primitive?:FreecadPrimitive;
}
/** An App::Link to a body in the same document, to be imported as a CrispCAD linked instance. */
export interface FreecadLink {
 readonly object:FreecadObject;
 readonly name:string;
 /** FreeCAD internal name of the linked target body. */
 readonly target:string;
 readonly color?:string;
 /** Placement of the containers around the link (App::Part). */
 readonly placement:FreecadPlacement;
 /** The link's own Placement property (composed through chained links when applicable). */
 readonly linkPlacement:FreecadPlacement;
 /** When true, the link's placement is applied on top of the target's own placement. */
 readonly linkTransform:boolean;
 readonly hidden:boolean;
 readonly groups:readonly string[];
}
export type FreecadPrimitive=(({readonly kind:'box';readonly size:Vec3}|{readonly kind:'cylinder';readonly radius:number;readonly height:number}|{readonly kind:'sphere';readonly radius:number})&{readonly placement:FreecadPlacement;/** FreeCAD expressions on its sizes (kept as values). */readonly unbound:readonly string[]})
 /** A Part Boolean (Cut, Fuse, Common) of primitives. */
 |{readonly kind:'boolean';readonly operation:'union'|'subtract'|'intersect';readonly operands:readonly FreecadPrimitive[];readonly labels:readonly string[];readonly placement:FreecadPlacement;readonly unbound:readonly string[]};
export interface FreecadLeftOut {readonly label:string;readonly type:string;readonly reason:string}
export interface FreecadPlan {
 readonly bodies:readonly FreecadBody[];
 readonly links:readonly FreecadLink[];
 readonly parameters:readonly FreecadParameter[];
 readonly leftOut:readonly FreecadLeftOut[];
 /** Construction objects (origins, datums) and sketches inside bodies: not imported, counted. */
 readonly construction:number;
 readonly notes:readonly string[];
}

const CONSTRUCTION=/^(App::(Origin|Line|Plane|Point)|Part::Datum|PartDesign::(Plane|Line|Point|CoordinateSystem|ShapeBinder|SubShapeBinder))/;
const CONTAINERS=new Set(['App::Part','App::DocumentObjectGroup','App::DocumentObjectGroupPython']);
const UNIT_NAMES=new Set(['mm','cm','m','in','deg','rad']);

/** Quaternion product and rotation of a vector. */
const qmul=(a:readonly number[],b:readonly number[]):[number,number,number,number]=>[
 a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
 a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
 a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
 a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
export const rotateVector=(q:readonly number[],v:Vec3):Vec3=>{const r=qmul(qmul(q,[v[0],v[1],v[2],0]),[-q[0],-q[1],-q[2],q[3]]);return [r[0],r[1],r[2]];};
/** `outer` after `inner`: a point placed by inner, then by outer. */
export function composePlacements(outer:FreecadPlacement,inner:FreecadPlacement):FreecadPlacement{
 const p=rotateVector(outer.rotation,inner.position);
 return {position:[p[0]+outer.position[0],p[1]+outer.position[1],p[2]+outer.position[2]],rotation:qmul(outer.rotation,inner.rotation)};
}
/** Inverse of a rigid placement: composePlacements(p, invertPlacement(p)) is the identity. */
export function invertPlacement(p:FreecadPlacement):FreecadPlacement{
 const q:FreecadPlacement['rotation']=[-p.rotation[0],-p.rotation[1],-p.rotation[2],p.rotation[3]];
 const t=rotateVector(q,[-p.position[0],-p.position[1],-p.position[2]]);
 return {position:t,rotation:q};
}
export const isIdentityPlacement=(p:FreecadPlacement)=>p.position.every(v=>Math.abs(v)<1e-12)&&Math.abs(Math.abs(p.rotation[3])-1)<1e-12;

/** A FreeCAD name as a CrispCAD parameter name (letters, digits, _; at most 40; not a unit). */
function parameterName(alias:string,used:Set<string>):string{
 let base=alias.replace(/[^A-Za-z0-9_]/g,'_').replace(/^[^A-Za-z]+/,'').slice(0,36)||'p';
 if(UNIT_NAMES.has(base)||['constructor','prototype'].includes(base))base=`${base}_`;
 let name=base;for(let i=2;used.has(name);i++)name=`${base.slice(0,34)}_${i}`;
 used.add(name);return name;
}

/** A unit as FreeCAD writes it after a number, as a CrispCAD unit and factor. */
const UNITS:Record<string,{unit:'mm'|'deg'|'scalar';factor:number}>={'':{unit:'scalar',factor:1},mm:{unit:'mm',factor:1},cm:{unit:'mm',factor:10},m:{unit:'mm',factor:1000},in:{unit:'mm',factor:25.4},'"':{unit:'mm',factor:25.4},ft:{unit:'mm',factor:304.8},'°':{unit:'deg',factor:1},deg:{unit:'deg',factor:1},rad:{unit:'deg',factor:180/Math.PI}};
/** A cell's content that is a plain quantity ("40", "40 mm", "=40mm", "12.5°"). */
function quantity(text:string):{value:number;unit:'mm'|'deg'|'scalar'}|undefined{
 const m=/^=?\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*(mm|cm|m|in|"|ft|°|deg|rad)?\s*$/.exec(text.trim());
 if(!m)return undefined;
 const u=UNITS[m[2]??''];
 return {value:Number(m[1])*u.factor,unit:u.unit};
}

interface ParameterTable {params:FreecadParameter[];/** FreeCAD reference ("Sheet.alias", "<<Label>>.alias") → parameter name. */refs:Map<string,string>;notes:string[]}

/** Spreadsheet aliases and variable-set properties as parameters (their values). */
function readParameters(doc:FreecadDocument):ParameterTable{
 const params:FreecadParameter[]=[],refs=new Map<string,string>(),notes:string[]=[],used=new Set<string>();
 const add=(object:FreecadObject,key:string,value:number,unit:FreecadParameter['unit'])=>{
  const name=parameterName(key,used);
  params.push({name,source:`${object.label}.${key}`,value,unit});
  for(const owner of new Set([object.name,object.label]))for(const form of [`${owner}.${key}`,`<<${owner}>>.${key}`])refs.set(form,name);
 };
 for(const object of doc.objects){
  if(object.type==='Spreadsheet::Sheet'){
   const cells=child(object.properties.get('cells')?.element,'Cells');
   const unread:string[]=[];
   for(const cell of childrenNamed(cells,'Cell')){
    const alias=cell.attributes.alias,content=cell.attributes.content??'',address=cell.attributes.address??'';
    if(!alias)continue;
    // The computed value is kept as a property named after the alias (or the cell); a plain
    // quantity in the cell is used when there is none.
    const stored=object.properties.get(alias)??object.properties.get(address);
    let value=numberValue(stored),unit:FreecadParameter['unit']=/Length|Distance/.test(stored?.type??'')?'mm':/Angle/.test(stored?.type??'')?'deg':'scalar';
    const q=quantity(content);
    if(value===undefined&&q){value=q.value;unit=q.unit;}
    else if(q&&unit==='scalar')unit=q.unit;
    if(value===undefined){unread.push(alias);continue;}
    add(object,alias,value,unit);
   }
   if(unread.length)notes.push(t`${object.label}: ${unread.length} aliased cells hold no number and were not made parameters (${unread.slice(0,6).join(', ')}).`);
  }else if(object.type==='App::VarSet'){
   for(const p of object.properties.values()){
    if(['Label','Label2','ExpressionEngine','Visibility'].includes(p.name)||!/Float|Length|Distance|Angle|Integer|Quantity|Percent/.test(p.type))continue;
    const value=numberValue(p);if(value===undefined)continue;
    add(object,p.name,value,/Length|Distance/.test(p.type)?'mm':/Angle/.test(p.type)?'deg':'scalar');
   }
  }
 }
 return {params,refs,notes};
}

/** A FreeCAD expression as a CrispCAD parameter expression: references to parameters, numbers
 * with units, + - * / and brackets; undefined for anything else. */
function translateExpression(expression:string,refs:ReadonlyMap<string,string>,unit:'mm'|'deg'):string|undefined{
 let out='',rest=expression.trim(),usesParameter=false;
 const reference=/^(<<[^>]{1,120}>>|[A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)/;
 while(rest.length){
  let m:RegExpExecArray|null;
  if((m=/^\s+/.exec(rest))){out+=' ';rest=rest.slice(m[0].length);continue;}
  if((m=reference.exec(rest))){
   const name=refs.get(`${m[1]}.${m[2]}`);
   if(!name)return undefined;
   out+=name;usesParameter=true;rest=rest.slice(m[0].length);continue;
  }
  if((m=/^((?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*(mm|cm|m|in|deg|°|rad)?(?![A-Za-z_])/.exec(rest))){
   out+=m[2]?`${m[1]} ${m[2]==='°'?'deg':m[2]}`:m[1];rest=rest.slice(m[0].length);continue;
  }
  if((m=/^[-+*/()]/.exec(rest))){out+=m[0];rest=rest.slice(1);continue;}
  return undefined;
 }
 if(!usesParameter)return undefined;
 // A bare number times a length parameter is a length; CrispCAD checks the units when it evaluates.
 void unit;
 return out.replace(/\s+/g,' ').trim();
}

function scalar(object:FreecadObject,property:string,refs:ReadonlyMap<string,string>,unit:'mm'|'deg'):FreecadScalar{
 const value=numberValue(object.properties.get(property))??0;
 const bound=expressions(object).get(property);
 if(bound===undefined)return {value};
 const expression=translateExpression(bound,refs,unit);
 return expression?{value,expression}:{value,unbound:bound};
}

function featureStep(doc:FreecadDocument,object:FreecadObject,refs:ReadonlyMap<string,string>):FreecadStep{
 const shape=shapeFile(object.properties.get('Shape'));
 const type=object.type;
 const toolShape=shapeFile(object.properties.get('AddSubShape'));
 const operation=/^PartDesign::(Pocket|Groove|Hole|Subtractive)/.test(type)?'subtract':/^PartDesign::(Pad|Revolution|Additive|Loft|Pipe|Helix)/.test(type)?'union':undefined;
 const tool=toolShape&&operation?{tool:{shape:toolShape,operation} as FreecadTool}:{};
 if(type==='PartDesign::Pad'||type==='PartDesign::Pocket'){
  const profile=linkSubValue(object.properties.get('Profile'));
  const sketch=profile?doc.byName.get(profile.object):undefined;
  const plane=placementValue(sketch?.properties.get('Placement'))??IDENTITY_PLACEMENT;
  let problem:string|undefined;
  const loops:SketchLoops=!sketch?{problem:t('its profile is missing')}:sketch.type!=='Sketcher::SketchObject'?{problem:t`its profile is a ${sketch.type}, not a sketch`}:profile!.subs.some(s=>s)?{problem:t('it uses only some faces of its sketch')}:sketchLoops(sketch);
  if(Math.abs(numberValue(object.properties.get('TaperAngle'))??0)>1e-9||Math.abs(numberValue(object.properties.get('TaperAngle2'))??0)>1e-9)problem=t('it is tapered');
  else if(boolValue(object.properties.get('UseCustomVector')))problem=t('it runs along a custom direction');
  else if(Math.abs(numberValue(object.properties.get('Offset'))??0)>1e-9)problem=t('it has an offset');
  // Since FreeCAD 1.1 (26.x) the side is its own setting: one side, two sides or symmetric.
  const side=enumValue(object.properties.get('SideType'))??'0';
  const twoSides=/two/i.test(side)||side==='1',symmetric=/symm/i.test(side)||side==='2';
  const typeName=twoSides?'TwoLengths':enumValue(object.properties.get('Type'))??'0';
  const supportLinks=sketch?[...linkSubListValue(sketch.properties.get('AttachmentSupport')),...linkSubListValue(sketch.properties.get('Support'))]:[];
  const supports=[...new Set(supportLinks.map(l=>l.object))];
  let attachedTo:string|undefined=supports.length===1?supports[0]:undefined;
  let attachedLabel:string|undefined;
  let planeOffset:FreecadScalar|undefined;
  const normalOffsetOf=(obj:FreecadObject):FreecadScalar|undefined=>{
   const ex=expressions(obj);
   for(const [path,prop] of [['AttachmentOffset.Base.z','AttachmentOffset'],['Placement.Base.z','Placement']] as const){
    const bound=ex.get(path);
    if(bound===undefined)continue;
    const value=placementValue(obj.properties.get(prop))?.position[2]??0;
    const expression=translateExpression(bound,refs,'mm');
    return expression?{value,expression}:{value,unbound:bound};
   }
   return undefined;
  };
  if(sketch)planeOffset=normalOffsetOf(sketch);
  if(attachedTo){
   const supportObj=doc.byName.get(attachedTo);
   if(supportObj?.type==='PartDesign::Plane'){
    attachedLabel=supportObj.label;
    if(!planeOffset)planeOffset=normalOffsetOf(supportObj);
    const datumSupports=[...new Set([...linkSubListValue(supportObj.properties.get('AttachmentSupport')),...linkSubListValue(supportObj.properties.get('Support'))].map(l=>l.object))];
    attachedTo=datumSupports.length===1?datumSupports[0]:undefined;
   }else if(supportObj&&!/^App::(Origin|Plane|Line|Point)$/.test(supportObj.type)){
    const sub=supportLinks.find(l=>l.object===attachedTo&&l.sub)?.sub;
    attachedLabel=sub?`${supportObj.label} (${sub})`:supportObj.label;
   }
  }
  return {kind:type==='PartDesign::Pad'?'pad':'pocket',object,shape,sketch,loops,plane,type:typeName,
   length:scalar(object,'Length',refs,'mm'),length2:scalar(object,'Length2',refs,'mm'),
   midplane:symmetric||!!boolValue(object.properties.get('Midplane')),reversed:!!boolValue(object.properties.get('Reversed')),
   ...(attachedTo?{attachedTo}:{}),...(attachedLabel?{attachedLabel}:{}),...(planeOffset?{planeOffset}:{}),...(problem?{problem}:{}),...tool};
 }
 if(type==='PartDesign::Fillet'||type==='PartDesign::Chamfer'){
  const base=linkSubValue(object.properties.get('Base'));
  const allEdges=!!boolValue(object.properties.get('UseAllEdges'));
  const chamferType=type==='PartDesign::Chamfer'?enumValue(object.properties.get('ChamferType')):undefined;
  const baseShape=base?shapeFile(doc.byName.get(base.object)?.properties.get('Shape')):undefined;
  const extra=type==='PartDesign::Chamfer'?{
   ...(chamferType!==undefined?{chamferType}:{}),
   size2:scalar(object,'Size2',refs,'mm'),
   angle:scalar(object,'Angle',refs,'deg'),
   flipDirection:!!boolValue(object.properties.get('FlipDirection')),
  }:{};
  return {kind:type==='PartDesign::Fillet'?'fillet':'chamfer',object,shape,base:base?.object,...(baseShape?{baseShape}:{}),edges:base?.subs.filter(s=>s)??[],allEdges,
   size:scalar(object,type==='PartDesign::Fillet'?'Radius':'Size',refs,'mm'),...extra};
 }
 if(type==='PartDesign::Thickness'){
  const base=linkSubValue(object.properties.get('Base'));
  const baseShape=base?shapeFile(doc.byName.get(base.object)?.properties.get('Shape')):undefined;
  const join=enumValue(object.properties.get('Join'));
  const mode=enumValue(object.properties.get('Mode'));
  return {kind:'thickness',object,shape,base:base?.object,...(baseShape?{baseShape}:{}),faces:base?.subs.filter(s=>s)??[],
   size:scalar(object,'Value',refs,'mm'),reversed:!!boolValue(object.properties.get('Reversed')),
   ...(join!==undefined?{join}:{}),...(mode!==undefined?{mode}:{})};
 }
 if(type==='PartDesign::Draft'){
  const base=linkSubValue(object.properties.get('Base'));
  const neutral=linkSubValue(object.properties.get('NeutralPlane'));
  const baseShape=base?shapeFile(doc.byName.get(base.object)?.properties.get('Shape')):undefined;
  const neutralFace=neutral&&neutral.object===base?.object?neutral.subs.find(s=>/^Face\d+$/.test(s)):undefined;
  return {kind:'draft',object,shape,base:base?.object,...(baseShape?{baseShape}:{}),faces:base?.subs.filter(s=>s)??[],
   ...(neutralFace?{neutralFace}:{}),angle:scalar(object,'Angle',refs,'deg'),reversed:!!boolValue(object.properties.get('Reversed'))};
 }
 return {kind:'other',object,shape,...tool};
}

/** The features of a PartDesign body from its first one to its tip, following BaseFeature links. */
function bodySteps(doc:FreecadDocument,body:FreecadObject,refs:ReadonlyMap<string,string>,notes:string[]):FreecadStep[]|undefined{
 const tip=doc.byName.get(linkValue(body.properties.get('Tip'))??'');
 if(!tip)return undefined;
 const chain:FreecadObject[]=[];
 for(let at:FreecadObject|undefined=tip;at;){
  if(chain.includes(at)||chain.length>10000)return undefined;
  chain.unshift(at);
  const base=linkValue(at.properties.get('BaseFeature'));
  at=base?doc.byName.get(base):undefined;
  if(at&&!linkListValue(body.properties.get('Group')).includes(at.name)){
   // A base feature outside the body (Body.BaseFeature): its stored shape starts the chain.
   chain.unshift(at);break;
  }
 }
 const steps=chain.filter(o=>!boolValue(o.properties.get('Suppressed'))).map(o=>featureStep(doc,o,refs));
 const suppressed=chain.filter(o=>boolValue(o.properties.get('Suppressed')));
 if(suppressed.length)notes.push(t`${body.label}: ${suppressed.length} suppressed features are left out, as in FreeCAD (${suppressed.map(o=>o.label).slice(0,6).join(', ')}).`);
 return steps;
}

/** A whole Part box, cylinder or sphere (no partial angles), or undefined. */
function primitiveOf(object:FreecadObject,doc?:FreecadDocument,depth=0):FreecadPrimitive|undefined{
 const n=(name:string)=>numberValue(object.properties.get(name));
 const placement=placementValue(object.properties.get('Placement'))??IDENTITY_PLACEMENT;
 const unbound=[...expressions(object).values()];
 const full=(name:string,value:number)=>{const v=n(name);return v===undefined||Math.abs(v-value)<1e-9;};
 if(object.type==='Part::Box'){const l=n('Length'),w=n('Width'),h=n('Height');if(l&&w&&h&&l>0&&w>0&&h>0)return {kind:'box',size:[l,w,h],placement,unbound};}
 if(object.type==='Part::Cylinder'&&full('Angle',360)){const r=n('Radius'),h=n('Height');if(r&&h&&r>0&&h>0)return {kind:'cylinder',radius:r,height:h,placement,unbound};}
 if(object.type==='Part::Sphere'&&full('Angle1',-90)&&full('Angle2',90)&&full('Angle3',360)){const r=n('Radius');if(r&&r>0)return {kind:'sphere',radius:r,placement,unbound};}
 // Booleans of primitives (and of such Booleans), as far as 8 levels.
 const operation=object.type==='Part::Cut'?'subtract':object.type==='Part::Fuse'||object.type==='Part::MultiFuse'?'union':object.type==='Part::Common'||object.type==='Part::MultiCommon'?'intersect':undefined;
 if(operation&&doc&&depth<8){
  const names=object.properties.has('Shapes')?linkListValue(object.properties.get('Shapes')):[linkValue(object.properties.get('Base')),linkValue(object.properties.get('Tool'))].filter((x):x is string=>!!x);
  const inputs=names.map(name=>doc.byName.get(name));
  if(inputs.length<2||inputs.some(o=>!o))return undefined;
  const operands=inputs.map(o=>primitiveOf(o!,doc,depth+1));
  if(operands.some(o=>!o))return undefined;
  return {kind:'boolean',operation,operands:operands as FreecadPrimitive[],labels:inputs.map(o=>o!.label),placement,unbound};
 }
 return undefined;
}

/** Objects other objects build on (their links), by name. */
function consumed(doc:FreecadDocument):Set<string>{
 const out=new Set<string>();
 for(const object of doc.objects){
  if(CONTAINERS.has(object.type)||object.type==='PartDesign::Body'||object.type.startsWith('App::Link'))continue;
  for(const p of object.properties.values()){
   if(!/^App::PropertyLink/.test(p.type)||/Hidden|Child/.test(p.type)||['ExpressionEngine','AttachmentSupport','Support','MapPathParameter'].includes(p.name))continue;
   const v=p.element.children[0];if(!v)continue;
   if(v.name==='Link'||v.name==='LinkSub'){if(v.attributes.value)out.add(v.attributes.value);}
   else for(const l of v.children){const name=l.attributes.value??l.attributes.obj;if(name)out.add(name);}
  }
 }
 return out;
}

/** What to import from a FreeCAD document. */
export function planFreecadImport(doc:FreecadDocument):FreecadPlan{
 const notes:string[]=[],leftOut:FreecadLeftOut[]=[],bodies:FreecadBody[]=[],links:FreecadLink[]=[];
 const {params,refs,notes:parameterNotes}=readParameters(doc);
 notes.push(...parameterNotes);
 // Containers: the parent of each object, and the placement each container adds.
 const parent=new Map<string,FreecadObject>();
 for(const object of doc.objects)if(CONTAINERS.has(object.type)||object.type==='PartDesign::Body')
  for(const member of linkListValue(object.properties.get('Group')))if(!parent.has(member))parent.set(member,object);
 const containerChain=(object:FreecadObject)=>{const chain:FreecadObject[]=[];for(let p=parent.get(object.name);p&&chain.length<64&&!chain.includes(p);p=parent.get(p.name))chain.unshift(p);return chain;};
 const usedBy=consumed(doc);
 const linkElements=new Set<string>();
 for(const object of doc.objects)if(object.type==='App::Link')for(const el of linkListValue(object.properties.get('ElementList')))linkElements.add(el);
 let construction=0,noShape=0;const noShapeTypes=new Set<string>();
 const visible=(object:FreecadObject)=>doc.views.get(object.name)?.visible??boolValue(object.properties.get('Visibility'));
 const isScaled=(obj:FreecadObject)=>{
  const s=numberValue(obj.properties.get('Scale')),sv=vectorValue(obj.properties.get('ScaleVector'));
  return s!==undefined&&Math.abs(s-1)>1e-9||!!(sv&&sv.some(v=>Math.abs(v-1)>1e-9));
 };
 for(const object of doc.objects){
  const type=object.type;
  const chain=containerChain(object);
  const inBody=chain.some(c=>c.type==='PartDesign::Body');
  if(CONSTRUCTION.test(type)||inBody||CONTAINERS.has(type)||linkElements.has(object.name)){if(!CONTAINERS.has(type))construction++;continue;}
  if(type==='Spreadsheet::Sheet'||type==='App::VarSet'||type==='App::TextDocument'||type==='App::MaterialObjectPython'||type.startsWith('TechDraw::'))continue;
  if(type==='Sketcher::SketchObject'){if(!usedBy.has(object.name))leftOut.push({label:object.label,type,reason:t('a sketch on its own (no solid)')});continue;}
  if(type==='App::Link'){
   let placement=IDENTITY_PLACEMENT;
   for(const c of chain)if(c.type==='App::Part')placement=composePlacements(placement,placementValue(c.properties.get('Placement'))??IDENTITY_PLACEMENT);
   const planLink=(linkObj:FreecadObject):FreecadLink[]|string=>{
    const elCount=Math.floor(numberValue(linkObj.properties.get('ElementCount'))??0);
    if(elCount>1000)return t('link arrays are not imported yet');
    let cur=linkObj,acc=IDENTITY_PLACEMENT,applyTarget=false;
    const seen=new Set<string>();
    for(let hop=0;hop<8;hop++){
     if(seen.has(cur.name))return t('the link refers to itself');
     seen.add(cur.name);
     if(hop>0&&(numberValue(cur.properties.get('ElementCount'))??0)>0)return t('link arrays are not imported yet');
     if(isScaled(cur))return t('scaled links are not imported yet');
     const scaleList=vectorListValue(cur.properties.get('ScaleList'));
     if(scaleList==='binary'||scaleList.some(v=>v.some(c=>Math.abs(c-1)>1e-9)))return t('scaled links are not imported yet');
     const xlink=xlinkValue(cur.properties.get('LinkedObject'));
     if(xlink?.file)return t('links to objects in other files are not imported');
     if(!xlink?.object)return t('its linked object is missing');
     if(xlink.sub)return t('links to sub-elements are not imported yet');
     const next=doc.byName.get(xlink.object);
     if(!next)return t('its linked object is missing');
     const lp=placementValue(cur.properties.get('Placement'))??IDENTITY_PLACEMENT;
     const lt=!!boolValue(cur.properties.get('LinkTransform'));
     acc=hop===0?lp:applyTarget?composePlacements(acc,lp):acc;
     applyTarget=hop===0?lt:applyTarget&&lt;
     if(next.type!=='App::Link'){
      const view=doc.views.get(linkObj.name),baseGroups=chain.map(c=>c.label),baseHidden=visible(linkObj)===false;
      if(elCount<=0){
       return [{object:linkObj,name:linkObj.label,target:next.name,...(view?.color?{color:view.color}:{}),placement,linkPlacement:acc,linkTransform:applyTarget,hidden:baseHidden,groups:baseGroups}];
      }
      const elNames=linkListValue(linkObj.properties.get('ElementList'));
      const placements=placementListValue(linkObj.properties.get('PlacementList'));
      const visList=boolListValue(linkObj.properties.get('VisibilityList'));
      const out:FreecadLink[]=[];
      for(let i=0;i<elCount;i++){
       const elObj=elNames[i]?doc.byName.get(elNames[i]):undefined;
       if(elObj&&isScaled(elObj))return t('scaled links are not imported yet');
       const ep=(elObj?placementValue(elObj.properties.get('Placement')):undefined)??placements[i]??IDENTITY_PLACEMENT;
       const elHidden=baseHidden||(elObj?visible(elObj)===false:visList[i]===false);
       const elColor=(elObj?doc.views.get(elObj.name)?.color:undefined)??view?.color;
       const elName=elObj?.label||`${linkObj.label} ${i+1}`;
       out.push({object:linkObj,name:elName,target:next.name,...(elColor?{color:elColor}:{}),placement,linkPlacement:composePlacements(acc,ep),linkTransform:applyTarget,hidden:elHidden,groups:[...baseGroups,linkObj.label]});
      }
      return out;
     }
     cur=next;
    }
    return t('the link chain is too deep');
   };
   const resolved=planLink(object);
   if(typeof resolved==='string')leftOut.push({label:object.label,type,reason:resolved});
   else links.push(...resolved);
   continue;
  }
  const shape=shapeFile(object.properties.get('Shape'));
  const isBody=type==='PartDesign::Body';
  if(!object.properties.has('Shape')){
   if(type.startsWith('App::Link'))leftOut.push({label:object.label,type,reason:t('links to other objects are not imported yet')});
   else{noShape++;noShapeTypes.add(type);}
   continue;
  }
  const shown=visible(object);
  // An object another one builds on (a boolean's input, a pad's sketch) is part of that one.
  if(!isBody&&usedBy.has(object.name)&&shown!==true)continue;
  if(!shape){leftOut.push({label:object.label,type,reason:t('the file holds no shape for it (save it in FreeCAD after a recompute)')});continue;}
  let placement=IDENTITY_PLACEMENT;
  for(const c of chain)if(c.type==='App::Part')placement=composePlacements(placement,placementValue(c.properties.get('Placement'))??IDENTITY_PLACEMENT);
  const view=doc.views.get(object.name);
  const steps=isBody?bodySteps(doc,object,refs,notes):undefined;
  const primitive=primitiveOf(object,doc);
  const ownPlacement=placementValue(object.properties.get('Placement'))??IDENTITY_PLACEMENT;
  bodies.push({object,name:object.label,...(view?.color?{color:view.color}:{}),...(view?.faceColorCount?{faceColorCount:view.faceColorCount,faceColors:view.faceColors}:{}),shape,placement,
   bodyPlacement:isBody?ownPlacement:IDENTITY_PLACEMENT,ownPlacement,
   hidden:shown===false,...(steps?{steps}:{}),groups:chain.map(c=>c.label),...(primitive?{primitive}:{})});
 }
 if(noShape)notes.push(t`${noShape} objects without a shape (${[...noShapeTypes].slice(0,8).join(', ')}) are not imported.`);
 return {bodies,links,parameters:params,leftOut,construction,notes};
}


