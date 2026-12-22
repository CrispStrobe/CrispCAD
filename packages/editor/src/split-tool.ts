// SPDX-License-Identifier: BSD-3-Clause
// Split body on the tool base (PLAN.md P39): cut a selected body at a plane into its two sides, with no modal window.
// The wall shown is as large as the body, the outline on it is the body's own section at that place, and the handle runs on a
// rail across the body in the colour of its axis. A tap on a flat face puts the plane there. Uses the same `splitBody` /
// `editSplit` commands as the terminal, MCP and CLI, one Undo step.
import {describeFaceName,formatSplitNormal,parseSplitNormal,t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,FeatureScalar,SplitSide,Vec3} from '@brickwright/cad-core';
import type {BodyMesh} from '@brickwright/cad-geometry';
import {Vector3} from 'three';
import {AXIS_COLOURS} from './axis-colours.js';
import {faceMiddle} from './joint-tool.js';
import {transformMatrix} from './transform-selection.js';
import type {BodyParts} from './body-parts.js';
import type {PartHit} from './part-selection.js';
import type {HandleSpot,ToolPreview} from './tool-preview.js';
import type {ToolModel,ToolPick} from './tool-session.js';

type Axis='x'|'y'|'z'|'custom';
export interface SplitToolOptions {
 readonly doc:CadDocument;
 readonly parts:BodyParts;
 readonly id:string;
 readonly edit?:boolean;
 /** The body that is cut, before the cut. Editing: the split's source, without the split body's own placement. */
 readonly mesh?:Pick<BodyMesh,'positions'|'indices'>;
 readonly face?:number;
 readonly axis?:Axis;
 readonly custom?:string;
 readonly offset?:FeatureScalar;
 readonly keep?:'both'|SplitSide;
 restart(model:ToolModel):void;
}

const AXES={x:[1,0,0],y:[0,1,0],z:[0,0,1]} as const satisfies Record<string,Vec3>;
const sides=(axis:Axis):readonly [string,string]=>axis==='x'?[t('Left'),t('Right')]:axis==='y'?[t('Front'),t('Back')]:axis==='z'?[t('Bottom'),t('Top')]:[t('− side'),t('+ side')];
const round=(v:number,digits=6)=>Number(v.toFixed(digits))+0;
const normalise=(v:Vec3):Vec3=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const along=(a:Vec3,b:Vec3,s:number):Vec3=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
const across=(n:Vec3):[Vec3,Vec3]=>{
 const ref:Vec3=Math.abs(n[2])<.9?[0,0,1]:[1,0,0],u=normalise([ref[1]*n[2]-ref[2]*n[1],ref[2]*n[0]-ref[0]*n[2],ref[0]*n[1]-ref[1]*n[0]]);
 return [u,[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]]];
};

/** How far the body reaches along a direction: the only places where a plane across it can cut. */
export function extent(positions:ArrayLike<number>,n:readonly number[]):readonly [number,number]{
 let low=Infinity,high=-Infinity;
 for(let i=0;i+2<positions.length;i+=3){const at=positions[i]*n[0]+positions[i+1]*n[1]+positions[i+2]*n[2];if(at<low)low=at;if(at>high)high=at;}
 return low<=high?[low,high]:[-30,30];
}
/** Where the plane `dot(point, n) = offset` cuts the body's surface, as line segments. */
export function planeSection(mesh:Pick<BodyMesh,'positions'|'indices'>,n:readonly number[],offset:number):Vec3[][]{
 const {positions:P,indices:I}=mesh,lines:Vec3[][]=[],plane=offset+1e-7;
 for(let i=0;i+2<I.length;i+=3){
  const corners=[I[i]*3,I[i+1]*3,I[i+2]*3],high=corners.map(c=>P[c]*n[0]+P[c+1]*n[1]+P[c+2]*n[2]-plane);
  if(high[0]>0===high[1]>0&&high[1]>0===high[2]>0)continue;
  const cut:Vec3[]=[];
  for(let k=0;k<3;k++){const a=corners[k],b=corners[(k+1)%3],from=high[k],to=high[(k+1)%3];if(from>0===to>0)continue;const f=from/(from-to);cut.push([P[a]+(P[b]-P[a])*f,P[a+1]+(P[b+1]-P[a+1])*f,P[a+2]+(P[b+2]-P[a+2])*f]);}
  if(cut.length===2)lines.push(cut);
 }
 return lines;
}

function setting(label:string,control:HTMLElement){
 const wrap=document.createElement('div');wrap.className='tool-setting';
 const span=document.createElement('span');span.textContent=label;
 wrap.append(span,control);return wrap;
}
/** One choice out of a few, as buttons side by side. */
function choice<T extends string>(label:string,given:readonly {readonly value:T;readonly text:string;readonly note?:string;readonly hint?:string;readonly colour?:string}[],chosen:T,change:(value:T)=>void){
 const group=document.createElement('div');group.className='tool-segments';group.setAttribute('role','group');group.setAttribute('aria-label',label);
 let value=chosen;
 for(const {value:own,text,note,hint,colour} of given){
  const button=document.createElement('button');button.type='button';button.textContent=text;button.dataset.value=own;button.setAttribute('aria-pressed',String(own===value));
  if(colour){button.classList.add('tool-axis');button.style.setProperty('--axis',colour);}
  if(note){const small=document.createElement('small');small.textContent=note;button.append(small);}
  if(hint)button.title=hint;
  button.onclick=()=>{if(own===value)return;value=own;for(const other of group.querySelectorAll('button'))other.setAttribute('aria-pressed',String(other===button));change(own);};
  group.append(button);
 }
 return {element:group,get value(){return value;}};
}

export function splitTool(options:SplitToolOptions):ToolModel{
 const {doc,parts,id,edit}=options,node=doc.nodes[id];
 if(!node||(edit?node.kind!=='split':node.reference||node.role==='hole'||!doc.roots.includes(id)))
  throw new Error(edit?t('Select a split body'):t('Select one top-level body to split'));
 const previous=edit&&node.kind==='split'?node:undefined,mesh=options.mesh?.positions.length?options.mesh:undefined;

 // The plane is shown along +X, +Y or +Z; a saved split that points the other way keeps its two sides as they are.
 const saved=previous?formatSplitNormal(previous.normal):'z',axis:Axis=options.axis??(/^-?[xyz]$/.test(saved)?saved.replace('-','') as Axis:'custom'),flip=saved==='-'+axis;
 const signed=(offset:FeatureScalar):FeatureScalar=>!flip?offset:typeof offset==='number'?-offset+0:`-(${offset})`;
 const custom=document.createElement('input');custom.type='text';custom.inputMode='decimal';custom.placeholder='0,1,1';custom.setAttribute('aria-label',t('Direction X,Y,Z'));
 custom.value=options.custom??(previous&&axis==='custom'?previous.normal.join(','):'');
 const normal=():Vec3|undefined=>{if(axis!=='custom')return [...AXES[axis]];try{return normalise(parseSplitNormal(custom.value));}catch{return undefined;}};
 const n=normal(),[low,high]=mesh&&n?extent(mesh.positions,n):[-10000,10000],middle=mesh?round((low+high)/2,2):0;

 // A split body that was moved after the cut is shown where it is now; the plane belongs to the place where it was cut.
 const placed=previous?.transform,matrix=placed&&transformMatrix(placed),back=matrix?.clone().invert();
 const shown=(p:Vec3):Vec3=>matrix?new Vector3(...p).applyMatrix4(matrix).toArray() as Vec3:p;

 let changed=()=>{},last:FeatureScalar=options.offset??(previous&&!options.axis?signed(previous.offset):middle);
 const restart=(patch:Partial<SplitToolOptions>)=>options.restart(splitTool({...options,axis,custom:custom.value,offset:last,keep:keep.value,...patch}));
 const axisHint=(key:'x'|'y'|'z')=>sides(key).join(' | ');
 const axes=choice<Axis>(t('Cut across'),[
  ...(['x','y','z'] as const).map(key=>({value:key,text:key.toUpperCase(),note:axisHint(key),colour:AXIS_COLOURS[key]})),
  {value:'custom',text:'…',hint:t('Another direction (X,Y,Z)'),colour:AXIS_COLOURS.custom},
 ],axis,value=>restart({axis:value,custom:value==='custom'?custom.value||(n??[0,1,1]).join(','):'',offset:undefined,face:undefined}));
 const [below,above]=sides(axis);
 const keep=choice<'both'|SplitSide>(t('Keep'),[{value:'both',text:t('Both')},{value:'negative',text:below},{value:'positive',text:above}],options.keep??'both',()=>changed());
 custom.onchange=()=>restart({offset:undefined,face:undefined});
 const fields=document.createElement('div');fields.className='tool-fields';
 fields.append(setting(t('Cut across'),axes.element),...(axis==='custom'?[setting(t('Direction X,Y,Z'),custom)]:[]),...(previous?[]:[setting(t('Keep'),keep.element)]));

 // The body's box in the plane's own directions: the wall covers it with a small rim, the rail runs at the body's top.
 const wall=(()=>{
  if(!mesh||!n)return undefined;
  const [u,v]=across(n),[u0,u1]=extent(mesh.positions,u),[v0,v1]=extent(mesh.positions,v),rim=Math.max(2,.06*Math.max(u1-u0,v1-v0));
  const base=(a:number,b:number,at:number)=>along(along([n[0]*at,n[1]*at,n[2]*at],u,a),v,b);
  const top=extent(mesh.positions,[0,0,1])[1],centre=base((u0+u1)/2,(v0+v1)/2,0),flat=Math.abs(n[2])<1e-9;
  const rail=(at:number):Vec3=>{const p=along(centre,n,at);if(flat)p[2]=top;return p;};
  return {corners:(at:number)=>[base(u0-rim,v0-rim,at),base(u1+rim,v0-rim,at),base(u1+rim,v1+rim,at),base(u0-rim,v1+rim,at)],rail,u};
 })();
 const colour=AXIS_COLOURS[axis];

 return {
  title:previous?t('Edit split'):t('Split body'),
  hint:t('Cut a selected body into two at a plane'),
  icon:'Split to fit',
  parts,stays:true,
  value:{label:axis==='custom'?t('Position (mm)'):t`Position on ${axis.toUpperCase()} (mm)`,unit:'mm',min:round(low,3),max:round(high,3),initial:last,...(axis==='custom'?{}:{prefix:axis.toUpperCase()})},
  accepts:'faces',
  chosen:()=>({edges:[],faces:options.face!==undefined?[options.face]:[]}),
  state:()=>JSON.stringify({id,edit,axis,custom:custom.value,keep:keep.value}),
  summary:()=>node.name,
  missing:()=>n?undefined:t('Enter a direction as X,Y,Z, not all zero.'),
  tap(hit:PartHit){
   const face=hit.face===undefined?undefined:parts.faces[hit.face];
   if(hit.face===undefined||!face||face.surface!=='plane')return t('Choose a flat face.');
   let unit=normalise(face.normal as Vec3),point=(hit.point??faceMiddle(parts,hit.face)) as Vec3;
   if(back&&matrix){
    // A normal goes back with the transposed matrix, a point with the inverse.
    const m=matrix.elements;unit=normalise([dot([m[0],m[1],m[2]],unit),dot([m[4],m[5],m[6]],unit),dot([m[8],m[9],m[10]],unit)]);
    point=new Vector3(...point).applyMatrix4(back).toArray() as Vec3;
   }
   const word=formatSplitNormal(unit),known=/^-?[xyz]$/.test(word);if(known&&word.startsWith('-'))unit=unit.map(v=>-v+0) as Vec3;
   restart({face:hit.face,axis:known?word.replace('-','') as Axis:'custom',custom:known?'':unit.map(v=>round(v)).join(','),offset:round(dot(unit,point),3)});
   return undefined;
  },
  picks:():readonly ToolPick[]=>parts.faces.flatMap((f,index)=>f.surface==='plane'?[{index,label:describeFaceName(doc,f.name)}]:[]),
  fields,
  connect(onChange){changed=onChange;},
  spots():readonly HandleSpot[]{
   if(!n)return [];
   const from=wall?.rail(0)??[0,0,0],on=(value:number)=>shown(along(from as Vec3,n,value)),zero=on(0),one=on(1),length=Math.hypot(one[0]-zero[0],one[1]-zero[1],one[2]-zero[2])||1;
   return [{at:zero,direction:[(one[0]-zero[0])/length,(one[1]-zero[1])/length,(one[2]-zero[2])/length],perMm:1/length,on}];
  },
  preview(value:number):ToolPreview|undefined{
   last=value;if(!n||!wall||!mesh)return undefined;
   const c=wall.corners(value).map(shown),over=Math.max(3,(high-low)*.08),tick=over*.4;
   const ends=[low,high].map(at=>[along(wall.rail(at),wall.u,-tick),along(wall.rail(at),wall.u,tick)].map(shown));
   return {positions:c.flat(),indices:[0,1,2,0,2,3],depth:true,lines:[],accents:[
    {colour,lines:[[...c,c[0]]],width:1.5},
    {colour,lines:[[shown(wall.rail(low-over)),shown(wall.rail(high+over))],...ends],width:3},
    {colour:'#ffd84d',lines:planeSection(mesh,n,value).map(line=>line.map(shown)),width:3},
   ],tint:colour};
  },
  failure:(error)=>{
   const message=error instanceof Error?error.message:String(error);
   return mesh?{message:t`The plane does not cut the body here. It reaches from ${round(low,2)} to ${round(high,2)} mm.`,smaller:false,detail:message}:{message,smaller:false};
  },
  async run(target:CadSession,_host,value:FeatureScalar){
   last=value;
   const inputs={normal:(axis==='custom'?parseSplitNormal(custom.value):AXES[axis].map(v=>v*(flip?-1:1)+0)) as Vec3,offset:signed(value)};
   if(previous)target.editSplit(id,inputs);else target.splitBody(id,{...inputs,keep:keep.value});
  },
 };
}
