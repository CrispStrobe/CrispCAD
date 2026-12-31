// SPDX-License-Identifier: BSD-3-Clause
/**
 * `draw-sketch`: drawn sketches from the terminal, the CLI and MCP. One command holds any number of steps, with ; between them; the
 * sketch is solved once at the end and saved as one Undo step. Points are named by their place (X,Y) and lines by a place on
 * them (@X,Y), as the sketch lies when the command starts, or by the names `draw-sketch show` lists.
 */
import {t} from './i18n.js';
import {commandTokens} from './command-arguments.js';
import {featureValue} from './features.js';
import type {FeatureScalar,PlanarSketch,SketchPlacement} from './features.js';
import {newId} from './document.js';
import type {Vec3} from './document.js';
import {resolveExactTargets} from './exact-commands.js';
import type {ExactCommandHost} from './exact-commands.js';
import {formatEdgeReference} from './exact-edge-references.js';
import type {ExactEdgeReference} from './exact-edge-references.js';
import {bodyAlone,chooseFace} from './face-sketch-commands.js';
import {faceSketchFrame,faceSketchBody} from './face-sketch.js';
import type {CadSession} from './session.js';
import {arrangeDrawing,drawingRegions,drawnRuleParts,nearestOnDrawn} from './sketch-drawing.js';
import type {DrawnCurve,DrawnRule,SketchDrawingProfile} from './sketch-drawing.js';
import {dist,shapeOf,at as along} from './sketch-curves.js';
import {SketchDraft,drawnRuleGroup,emptyDrawing,measuredRule,offeredRules} from './sketch-edit.js';
import {edgeCurves,edgesForSketch,edgesOfOther,listedEdges,onFrame} from './face-edges.js';
import {bodiesToFollow,followBody,seenFrom,sketchHome} from './followed-bodies.js';
import {nodeSketchIds} from './loft-feature.js';
import {sketchPlaneFrame} from './loft-sweep.js';
import type {OtherBody} from './sketch-made.js';
import {SKETCH_FONTS,madeCurves,makerOf,textRunsBack} from './sketch-made.js';
import {placePoint} from './sketch-infer.js';
import type {DrawnMaker,LetterOutlines,SketchFont} from './sketch-made.js';
import {drawnValueIn,solveDrawing} from './sketch-rules.js';
import type {SketchSolver} from './sketch-rules.js';
import type {SketchPoint} from './sketch-outline.js';

export interface DrawHost {
 solve?:SketchSolver;
 /** Outlines of letters 1 mm high on the base line (cad-geometry's textProfileOutlines). */
 letters?:LetterOutlines;
 /** For sketches on a face and its edges. */
 exact?:ExactCommandHost;
 signal?:AbortSignal;
 record?:<T>(invocation:string,commit:()=>T)=>T;
}
export interface DrawOutput {output:string;edited:boolean;invocation:string;id?:string}
const usage=()=>t('Usage: draw-sketch show <sketch> | draw-sketch new "name" [--plane XY|XZ|YZ|"datum"] [--face <face> [--body "body"] [--on X,Y,Z on a curved face]] : <steps> | draw-sketch <sketch> <steps>. Steps, with ; between them: point|move-point|line|arc|circle|rect|middle-rect|rounded-rect|polygon|star|slot|center-slot|ellipse|curve|text|rows|round|edges|rule|size|set|fillet|chamfer|trim|split|offset|mirror|move|helper|apart|remove');
/** What each step takes, for a step that is written wrong. */
const STEPS:Record<string,string>={
 point:'point X,Y …','move-point':'move-point <point> X,Y',
 line:'line X,Y X,Y … [close]',arc:'arc X,Y through X,Y',circle:'circle X,Y <diameter>',rect:'rect X,Y X,Y','middle-rect':'middle-rect X,Y X,Y','rounded-rect':'rounded-rect X,Y X,Y <radius>',polygon:'polygon X,Y X,Y <sides> [across-flats]',star:'star X,Y X,Y <tips>',
 slot:'slot X,Y X,Y <width>','center-slot':'center-slot X,Y X,Y <width>',ellipse:'ellipse X,Y X,Y <half axis>',curve:'curve X,Y X,Y … [close]',text:'text X,Y "words" [height <mm>] [angle <deg>] [font sans|serif|mono] [along <line> [flip]]',
 rows:'rows <line> … count <n> across <mm> [rows <n> up <mm>]',round:'round <line> … about X,Y count <n> [angle <deg>]',edges:'edges all | edges @X,Y … [of "body"]',
 rule:'rule horizontal|vertical|parallel|perpendicular|equal|collinear|tangent|concentric|on|midpoint|symmetric|fix <points and lines>',size:'size <value> <points and lines> [x|y]',
 set:'set <size> <value> | set <pattern or text> [count <n>] [across <mm>] [rows <n>] [up <mm>] [angle <deg>] [height <mm>] [text "words"] [font <font>] [along <line>|none] [flip]',
 fillet:'fillet <radius> X,Y …',chamfer:'chamfer <size> X,Y …',trim:'trim @X,Y …',split:'split @X,Y …',offset:'offset <distance> <line>',mirror:'mirror <axis> <line> …',move:'move <dx>,<dy> <line> …',helper:'helper <line> …',apart:'apart <pattern, curve, text or edges>',remove:'remove <points, lines, sizes or rules>'};
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
interface Word {value:string;quoted:boolean}

/** The steps of a line: split at ; outside quotes. */
function split(text:string,by:string):string[]{
 const parts:string[]=[];let quote='',from=0;
 for(let i=0;i<text.length;i++){const c=text[i];if(quote){if(c==='\\')i++;else if(c===quote)quote='';}else if(c==='"'||c==="'")quote=c;else if(c===by){parts.push(text.slice(from,i));from=i+1;}}
 parts.push(text.slice(from));return parts;
}
const tidy=(v:number)=>Number(v.toFixed(3))+0,spot=(p:readonly number[])=>`${tidy(p[0])},${tidy(p[1])}`;

/** Finds a drawn sketch by its ID or unique name. */
function drawnSketch(session:CadSession,name:string):PlanarSketch&{profile:SketchDrawingProfile}{
 const all=Object.values(session.state.document.sketches??{}),byId=all.filter(s=>s.id===name),found=byId.length?byId:all.filter(s=>s.name===name);
 if(found.length!==1)throw new Error(t`Choose one sketch by its ID or unique name: ${name}`);
 if(found[0].profile.kind!=='drawing')throw new Error(t`“${found[0].name}” was not drawn with lines and rules. Open it once in the sketcher and save it, or draw a new one.`);
 return found[0] as PlanarSketch&{profile:SketchDrawingProfile};
}

function describeCurve(p:SketchDrawingProfile,c:DrawnCurve):string{
 const helper=c.construction?' '+t('(helper)'):'';
 if(c.kind==='circle')return `circle ${spot(p.points[c.center])} ⌀ ${tidy(2*c.radius)}${helper}`;
 const a=p.points[c.from],b=p.points[c.to];if(c.kind==='line')return `line ${spot(a)} ${spot(b)} (${tidy(dist(a,b))} mm)${helper}`;
 const s=shapeOf(p,c);return s?.type==='arc'?`arc ${spot(a)} ${spot(along(s,.5))} ${spot(b)} (R ${tidy(s.radius)})${helper}`:`arc ${spot(a)} ${spot(b)}${helper}`;
}
function describeMaker(p:SketchDrawingProfile,m:DrawnMaker):string{
 switch(m.kind){
  case 'rows':return `rows count ${m.count} across ${m.across}${m.rows===undefined?'':` rows ${m.rows} up ${m.up??m.across}`}`;
  case 'round':return `round about ${spot(p.points[m.middle])} count ${m.count} angle ${m.angle}`;
  case 'curve':return `curve ${m.through.map(id=>spot(p.points[id])).join(' ')}${m.closed?' close':''}`;
  case 'text':return `text ${spot(p.points[m.at])} ${JSON.stringify(m.text)} height ${m.size} angle ${m.angle} font ${m.font}${m.along?` along ${m.along.slice(0,4).join(',')}${m.along.length>4?',…':''}${m.flip?' flip':''}`:''}`;
  case 'face':return `edges (${m.edges.filter(Boolean).length})${m.body?` of ${m.body}`:''}`;
 }
}
/** A sketch in words: every part with the name other commands take. */
export function describeDrawing(sketch:Pick<PlanarSketch,'name'|'id'|'plane'>,p:SketchDrawingProfile):string{
 const where=typeof sketch.plane==='string'?sketch.plane:'datum' in sketch.plane?sketch.plane.datum:sketch.plane.face,arrangement=arrangeDrawing(p),regions=arrangement.areas.length?drawingRegions(p):[],ends=arrangement.ends;
 const name=(id:string)=>p.points[id]?spot(p.points[id]):id,own=p.curves.filter(c=>!makerOf(p,c.id)),seen=new Set<string>();
 const rules=(p.rules??[]).filter(r=>{const g=drawnRuleGroup(r.id);if(seen.has(g))return false;seen.add(g);return true;});
 const list=(title:string,lines:string[])=>lines.length?[title,...lines.slice(0,200).map(l=>'  '+l),...(lines.length>200?[`  … ${lines.length-200}`]:[])]:[];
 return [t`${sketch.name} (${sketch.id}) on ${where}: ${p.curves.length} curves, ${regions.length} closed areas, ${ends.length} open ends`,
  ...list(t('Points'),Object.entries(p.points).map(([id,at])=>`${id}  ${spot(at)}`)),
  ...list(t('Lines'),own.map(c=>`${c.id}  ${describeCurve(p,c)}`)),
  ...list(t('Patterns, curves, text and edges'),(p.made??[]).map(m=>`${m.id}  ${describeMaker(p,m)}`)),
  ...list(t('Sizes and rules'),rules.map(r=>{const parts=drawnRuleParts(r);return `${drawnRuleGroup(r.id)}  ${r.kind} ${[...parts.points.map(name),...parts.curves].join(' ')}${'value' in r?` = ${r.value}`:''}`;})),
  ...(ends.length?[t`Open ends: ${ends.slice(0,20).map(spot).join(' ')}`]:[])].join('\n');
}

export async function runDrawCommand(session:CadSession,tail:string,host:DrawHost={}):Promise<DrawOutput>{
 const doc=session.state.document,revision=session.state.revision,value=drawnValueIn(doc),signal=host.signal??new AbortController().signal,first=commandTokens(split(tail,';')[0]);
 if(!first.length)throw new Error(usage());
 const word=first[0].quoted?'':first[0].value.toLowerCase();
 if(word==='show'){if(first.length!==2)throw new Error(usage());const s=drawnSketch(session,first[1].value);return {output:describeDrawing(s,s.profile),edited:false,invocation:`draw-sketch ${tail.trim()}`};}
 let draft:SketchDraft,steps:string,given:{name:string;plane:SketchPlacement}|undefined,sketch:(PlanarSketch&{profile:SketchDrawingProfile})|undefined,plane:SketchPlacement;
 if(word==='new'){
  const [head,...rest]=split(tail,':').length>1?headOf(tail):[tail,''],tokens=commandTokens(head).slice(1),options:Record<string,string>={};steps=rest.join(':');
  const words:string[]=[];for(let i=0;i<tokens.length;i++){const k=tokens[i];if(!k.quoted&&k.value.startsWith('--')){const v=tokens[++i];if(!v||!['--plane','--face','--body','--on'].includes(k.value)||options[k.value])throw new Error(usage());options[k.value]=v.value;}else words.push(k.value);}
  if(words.length!==1||options['--plane']&&options['--face']||(options['--body']||options['--on'])&&!options['--face'])throw new Error(usage());
  plane=options['--face']?await faceNamed(options['--face'],options['--body'],options['--on']):planeNamed(options['--plane']??'XY');
  given={name:words[0],plane};draft=new SketchDraft(emptyDrawing(newId()));
 }else{sketch=drawnSketch(session,first[0].value);plane=sketch.plane;steps=tail.slice(first[0].end);draft=new SketchDraft(sketch.profile);}
 const list=split(steps,';').map(s=>s.trim()).filter(Boolean);if(!list.length)throw new Error(usage());
 for(const [i,step] of list.entries())try{await run(step);}catch(error){throw list.length===1?error:new Error(t`Step ${i+1} (${step.slice(0,80)}): ${error instanceof Error?error.message:String(error)}`);}
 // Everything together: solved once, then saved.
 const solution=await solveDrawing(draft.profile,value,async request=>{if(!host.solve?.drawing)throw new Error(t('No sketch solver is available here.'));return host.solve.drawing(request,signal);},{limit:6000,...(host.solve?.drawing?{freedom:true}:{})});
 if(!solution.ok){const names=solution.rules.map(drawnRuleGroup).flatMap(id=>{const r=draft.rules.find(r=>drawnRuleGroup(r.id)===id);return r?[`${r.kind}${'value' in r?` ${r.value}`:''}`]:[];});throw new Error(names.length?t`These sizes and rules do not hold together: ${[...new Set(names)].join(', ')}. Nothing was changed.`:t('The sketch could not be solved with these sizes and rules. Nothing was changed.'));}
 if(session.state.revision!==revision)throw new Error(t('The model changed while the sketch was solved. Run the command again.'));
 const invocation=`draw-sketch ${tail.trim()}`,record=host.record??((_:string,commit:()=>unknown)=>commit()) as NonNullable<DrawHost['record']>;
 const id=record(invocation,()=>{if(sketch){session.updateSketch(sketch.id,{profile:solution.profile});return sketch.id;}return session.addSketch(solution.profile,given!);});
 const saved=session.state.document.sketches![id],users=Object.values(session.state.document.nodes).filter(n=>'sketchId' in n&&n.sketchId===id&&n.kind==='exact-feature');
 return {id,edited:true,invocation,output:[describeDrawing(saved,saved.profile as SketchDrawingProfile),...(solution.freedom?[solution.freedom.degrees?t`Still free: ${solution.freedom.degrees} (more sizes or rules would settle it)`:t('Fully settled by its sizes and rules.')]:[]),...(solution.freedom?.spare.length?[t`Rules that say nothing new: ${[...new Set(solution.freedom.spare.map(drawnRuleGroup))].join(', ')}`]:[]),...(users.length?[t('Bodies on the exact kernel use this sketch: run recompute exact all.')]:[])].join('\n')};

 /** `new …` and its steps: the first : outside quotes that stands alone. */
 function headOf(text:string):string[]{const m=/^((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^"'])*?)\s:\s([\s\S]*)$/.exec(text);if(!m)throw new Error(usage());return [m[1],m[2]];}
 function planeNamed(name:string):SketchPlacement{
  const upper=name.toUpperCase();if(upper==='XY'||upper==='XZ'||upper==='YZ')return upper;
  const planes=Object.values(doc.datumPlanes??{}),found=planes.filter(p=>p.id===name),named=found.length?found:planes.filter(p=>p.name===name);
  if(named.length!==1)throw new Error(t`Choose XY, XZ, YZ or one datum plane by its ID or unique name: ${name}`);return {datum:named[0].id};
 }
 async function faceNamed(face:string,body?:string,spot?:string):Promise<SketchPlacement>{
  const on=spot?.split(',').map(text=>value(text.trim(),'mm'));if(on&&on.length!==3)throw new Error(t('Give a spot on a curved face as X,Y,Z.'));
  if(!host.exact)throw new Error(t('The exact kernel is not available in this host.'));
  const owner=body?resolveExactTargets(session,JSON.stringify(body)):[faceSketchBody(doc,face)??(doc.roots.length===1?doc.roots[0]:session.state.selection.length===1?session.state.selection[0]:'')].filter(Boolean);
  if(owner.length!==1)throw new Error(t('Name or select one body.'));
  const listed=await host.exact.run({operation:'faces',document:doc,bodies:[owner[0]]},host.signal);if(listed.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
  return chooseFace(doc,owner[0],listed.bodies[0]?.faces??[],face,on as Vec3|undefined).plane;
 }
 /** The edges round the face the sketch lies on, in the sketch's own millimetres. */
 async function faceEdges(named?:string):Promise<{edge:ExactEdgeReference;on:boolean;lines:Pick<SketchDrawingProfile,'points'|'curves'>;of?:OtherBody}[]>{
  if(named!==undefined)return otherEdges(named);
  if(typeof plane!=='object'||!('face' in plane)||plane.at)throw new Error(t('Only a sketch on a flat face has edges to use. Name another body with: of "body".'));if(!host.exact)throw new Error(t('The exact kernel is not available in this host.'));
  const face=plane.face,{body,frame}=await faceFrame(face),edges=await listedEdges(doc,host.exact,body,host.signal),local=onFrame(frame);
  return edgesForSketch(edges.bodies[0]?.edges??[],face,local).map(({edge,on,line})=>({edge,on,lines:edgeCurves(edge,face,line)}));
 }

 /** The body a sketch on a flat face lies on, and where the face lies on it. */
 async function faceFrame(face:string){
  const user=sketch&&Object.values(doc.nodes).find(n=>n.kind==='exact-feature'&&n.sketchId===sketch.id),body=user&&'source' in user?user.source:faceSketchBody(doc,face);if(!body)throw new Error(t('Only a sketch on a face has edges to use.'));
  const faces=await host.exact!.run({operation:'faces',document:bodyAlone(doc,body),bodies:[body]},host.signal);if(faces.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
  const of=faces.bodies[0]?.faces.find(f=>f.name===face);if(!of)throw new Error(t('Only a sketch on a face has edges to use.'));return {body,frame:faceSketchFrame(doc,body,face,of)};
 }
 /** The edges of another body, dropped onto the sketch. */
 async function otherEdges(name:string){
  if(typeof plane==='object'&&'at' in plane)throw new Error(t('A sketch on a curved face cannot use edges of bodies.'));if(!host.exact)throw new Error(t('The exact kernel is not available in this host.'));
  const [body]=resolveExactTargets(session,JSON.stringify(name)),on=typeof plane==='object'&&'face' in plane?await faceFrame(plane.face):undefined;
  if(!bodiesToFollow(doc,sketch?.id,on?.body).includes(body))throw new Error(on&&bodiesToFollow(doc,sketch?.id).includes(body)?t`${doc.nodes[body].name} is the body the sketch lies on: leave out “of”.`:t`${doc.nodes[body].name} is made with this sketch, so its edges cannot be used.`);
  const user=on?undefined:sketch&&Object.values(doc.nodes).find(n=>nodeSketchIds(n).includes(sketch.id)&&n.kind!=='loft'),of=followBody(doc,body,sketchHome(doc,on?{face:on.body}:{feature:user?.id})),see=seenFrom(doc,of),local=onFrame(on?.frame??sketchPlaneFrame(doc,plane));
  return edgesOfOther((await listedEdges(doc,host.exact,body,host.signal)).bodies[0]?.edges??[],p=>local(see(p))).map(({edge,on,lines})=>({edge,on,lines,of}));
 }

 async function run(step:string):Promise<void>{
  const [verb,...all]=commandTokens(step),name=verb.quoted?'':verb.value.toLowerCase(),wrong=()=>new Error(STEPS[name]?t`Write it as: ${STEPS[name]}`:usage());
  if(!STEPS[name])throw wrong();
  const words:Word[]=[...all],scalar=(w:Word|undefined,unit:'mm'|'deg'|'scalar'='mm'):FeatureScalar=>{if(!w)throw wrong();const text=w.value.trim();if(decimal.test(text))return Number(text);featureValue(text,doc,unit);return text;};
  const number=(w:Word|undefined,unit:'mm'|'deg'|'scalar'='mm')=>value(scalar(w,unit),unit);
  const isPlace=(w:Word)=>!w.quoted&&!w.value.startsWith('@')&&w.value.includes(',');
  const place=(w:Word|undefined):SketchPoint=>{const parts=w?.value.replace(/^@/,'').split(',')??[];if(parts.length!==2||parts.some(p=>!p.trim()))throw wrong();const at=parts.map(p=>number({value:p,quoted:false})) as [number,number];const near=Object.values(draft.points).map(q=>({q,d:dist(q,at)})).filter(e=>e.d<=2e-3).sort((a,b)=>a.d-b.d)[0];return near?[near.q[0],near.q[1]]:at;};
  /** A point that is there. */
  const point=(w:Word):string=>{if(draft.points[w.value])return w.value;const at=place(w),id=Object.keys(draft.points).find(id=>dist(draft.points[id],at)<=2e-3);if(!id)throw new Error(t`There is no point at ${w.value}.`);return id;};
  const curve=(w:Word|undefined):string=>{
   if(!w)throw wrong();if(draft.curves.some(c=>c.id===w.value))return w.value;if(!w.value.startsWith('@'))throw new Error(t`There is no line named ${w.value}. Name a line by a place on it, @X,Y.`);
   const at=place(w),near=draft.curves.map(c=>({c,d:nearestOnDrawn(draft,c,at)?.d??Infinity})).sort((a,b)=>a.d-b.d||Number(!!a.c.construction)-Number(!!b.c.construction))[0];
   if(!near||near.d>.25)throw new Error(t`There is no line at ${w.value.slice(1)}.`);return near.c.id;
  };
  const maker=(w:Word|undefined):DrawnMaker=>{const m=w&&(draft.made.find(m=>m.id===w.value)??(w.value.startsWith('@')?draft.maker(curve(w)):undefined));if(!m)throw new Error(t`There is no pattern, curve or text here: ${w?.value??''}`);return m;};
  /** Every line of what is named: all a maker made, or the line itself. */
  const curves=(list:readonly Word[]):string[]=>{if(!list.length)throw wrong();return [...new Set(list.flatMap(w=>{const m=draft.made.find(m=>m.id===w.value);if(m)return madeCurves(draft,m.id).map(c=>c.id);const id=curve(w),of=makerOf(draft,id);return of&&of.kind!=='face'?madeCurves(draft,of.id).map(c=>c.id):[id];}))];};
  /** Words with a value behind them, taken out of the step. */
  const option=(key:string):Word|undefined=>{const i=words.findIndex(w=>!w.quoted&&w.value.toLowerCase()===key);if(i<0)return undefined;const [,v]=words.splice(i,2);if(!v)throw wrong();return v;};
  const flag=(key:string)=>{const i=words.findIndex(w=>!w.quoted&&w.value.toLowerCase()===key);if(i>=0)words.splice(i,1);return i>=0;};
  const refs=(list:readonly Word[])=>{const points:string[]=[],lines:string[]=[];for(const w of list)if(draft.points[w.value]||isPlace(w))points.push(point(w));else lines.push(curve(w));return {points,lines};};
  const exactly=(n:number)=>{if(words.length!==n)throw wrong();};
  const font=(w:Word|undefined,now:SketchFont='sans')=>{if(!w)return now;if(!SKETCH_FONTS.includes(w.value as SketchFont))throw wrong();return w.value as SketchFont;};
  const letters=(text:string,face:SketchFont)=>{if(!host.letters)throw new Error(t('Text is not available in this host.'));return host.letters(text,face);};
  /** The line text is to follow, the point of its first letter on it, and whether it would run upside down. */
  const lineOf=(w:Word,at:SketchPoint,known?:string)=>{
   const m=draft.made.find(m=>m.id===w.value),spotted=w.value.startsWith('@')?place(w):undefined;
   // A place on the line may be one on its letters too.
   const id=m?.kind==='curve'?madeCurves(draft,m.id)[0].id:spotted?draft.curves.flatMap(c=>{const n=makerOf(draft,c.id)?.kind==='text'?undefined:nearestOnDrawn(draft,c,spotted);return n&&n.d<=.25?[{id:c.id,d:n.d}]:[];}).sort((a,b)=>a.d-b.d)[0]?.id??curve(w):curve(w),along=draft.lineAt({on:[id]});if(!along)throw new Error(t('Text cannot follow other text.'));
   const lines=along[0]===id?[draft.curve(id)]:madeCurves(draft,along[0]),near=lines.flatMap(c=>{const n=nearestOnDrawn(draft,c,at);return n?[{c,...n}]:[];}).sort((a,b)=>a.d-b.d)[0];if(!near)throw wrong();
   if(!known&&near.d>1e-3)throw new Error(t`The text must start on the line it follows: ${spot(near.point)} is the nearest place.`);
   const back=textRunsBack(draft,along,at),point=known??placePoint(draft,{at,on:[near.c.id],label:'',guides:[]});return {along,at:point,back};
  };
  switch(name){
   case 'point':{if(!words.length)throw wrong();for(const at of words.map(place))draft.point(at);return;}
   case 'move-point':{exactly(2);draft.points[point(words[0])]=place(words[1]);return;}
   case 'line':{const close=flag('close'),helper=flag('helper');if(words.length<(close?3:2))throw wrong();const ids=words.map(w=>draft.point(place(w)));if(close)ids.push(ids[0]);ids.slice(1).forEach((id,i)=>{if(id!==ids[i])draft.line(ids[i],id,helper);});return;}
   case 'arc':{exactly(3);const [a,m,b]=words.map(place),l=dist(a,b);if(l<.01)throw new Error(t('An arc needs two different ends.'));const cross=(b[0]-a[0])*(m[1]-a[1])-(b[1]-a[1])*(m[0]-a[0]);if(Math.abs(cross)/l<1e-4)throw new Error(t('The three places of an arc lie on one line.'));
    // The angle at the point between, seen from both ends, is half of what the arc leaves out.
    const angle=Math.atan2((m[0]-a[0])*(b[1]-m[1])-(m[1]-a[1])*(b[0]-m[0]),(m[0]-a[0])*(b[0]-m[0])+(m[1]-a[1])*(b[1]-m[1]));draft.arc(draft.point(a),draft.point(b),Math.tan(angle/2));return;}
   case 'circle':{exactly(2);const size=scalar(words[1]),d=value(size);if(!(d>=.02))throw new Error(t('A circle needs a diameter of at least 0.02 mm.'));const id=draft.circle(draft.point(place(words[0])),d/2);draft.rule({kind:'diameter',curve:id,value:size});return;}
   case 'rect':exactly(2);draft.rectangle(place(words[0]),place(words[1]));return;
   case 'middle-rect':exactly(2);draft.centredRectangle(place(words[0]),place(words[1]));return;
   case 'rounded-rect':{
    exactly(3);const rScalar=scalar(words[2]),r=value(rScalar);
    if(!(r>=0))throw new Error(t('Corner radius must be zero or positive.'));
    const made=draft.rectangle(place(words[0]),place(words[1]));
    if(r>1e-6)draft.fillets(made.corners,r,rScalar);
    return;
   }
   case 'polygon':{
    const flats=flag('across-flats');exactly(3);
    const m=place(words[0]),p=place(words[1]),sides=number(words[2],'scalar');
    if(!Number.isInteger(sides)||sides<3||sides>64)throw new Error(t('A polygon has from 3 to 64 sides.'));
    if(!flats){draft.polygon(m,p,sides);return;}
    const apothem=dist(m,p);
    if(!(apothem>=.005))throw new Error(t('A polygon needs a non-zero size.'));
    const r=apothem/Math.cos(Math.PI/sides),angle=Math.atan2(p[1]-m[1],p[0]-m[0])+Math.PI/sides;
    draft.polygon(m,[m[0]+r*Math.cos(angle),m[1]+r*Math.sin(angle)],sides);
    return;
   }
   case 'star':exactly(3);draft.star(place(words[0]),place(words[1]),number(words[2],'scalar'));return;
   case 'slot':exactly(3);draft.slot(place(words[0]),place(words[1]),number(words[2])/2);return;
   case 'center-slot':exactly(3);draft.centredSlot(place(words[0]),place(words[1]),number(words[2])/2);return;
   case 'ellipse':exactly(3);draft.ellipse(place(words[0]),place(words[1]),number(words[2]));return;
   case 'curve':{const close=flag('close');if(words.length<(close?3:2))throw wrong();draft.curveThrough(words.map(w=>draft.point(place(w))),value,close);return;}
   case 'text':{const size=option('height'),angle=option('angle'),face=font(option('font')),to=option('along'),flip=flag('flip');if(flip&&!to)throw wrong();exactly(2);const text=words[1].value,at=place(words[0]),way=to&&lineOf(to,at);
    draft.text(way?way.at:draft.point(at),{text,font:face,size:size?scalar(size):10,angle:angle?scalar(angle,'deg'):0,...(way?{along:way.along,flip:way.back!==flip}:{})},letters(text,face),value);return;}
   case 'rows':{const count=option('count'),across=option('across'),rows=option('rows'),up=option('up');if(!rows&&(!count||!across)||rows&&!up)throw wrong();draft.repeat(curves(words),{kind:'rows',count:count?scalar(count,'scalar'):1,across:across?scalar(across):scalar(up),...(rows?{rows:scalar(rows,'scalar'),up:scalar(up)}:{})},value);return;}
   case 'round':{const about=option('about'),count=option('count'),angle=option('angle');if(!about||!count)throw wrong();const ids=curves(words);draft.repeat(ids,{kind:'round',middle:draft.point(place(about)),count:scalar(count,'scalar'),angle:angle?scalar(angle,'deg'):360},value);return;}
   case 'edges':{
    const other=option('of')?.value;if(!words.length)throw wrong();const found=await faceEdges(other),all=words.length===1&&words[0].value.toLowerCase()==='all',chosen=all?found.filter(e=>e.on||other!==undefined):words.map(w=>{const at=place(w),near=found.map(e=>({e,d:Math.min(...e.lines.curves.map(c=>nearestOnDrawn(e.lines,c,at)?.d??Infinity))})).sort((a,b)=>a.d-b.d||Number(b.e.on)-Number(a.e.on))[0];if(!near||near.d>.25)throw new Error(t`There is no edge of the body at ${w.value.replace(/^@/,'')}.`);return near.e;});
    const lines=new Map(found.map(e=>[formatEdgeReference(e.edge),e.lines]));if(!chosen.length)throw new Error(t('There are no edges to use.'));draft.useFaceEdges(chosen.map(e=>e.edge),edge=>lines.get(formatEdgeReference(edge)),chosen[0].of);return;
   }
   case 'rule':{const [kind,...list]=words;if(!kind||!list.length)throw wrong();const {points,lines}=refs(list),rule=offeredRules(draft,points,lines).find(r=>r.kind===kind.value.toLowerCase());if(!rule)throw new Error(t`The rule ${kind.value} does not fit these points and lines.`);draft.rule(rule);return;}
   case 'size':{const x=flag('x'),y=flag('y'),[size,...list]=words;if(!size||!list.length||x&&y)throw wrong();const {points,lines}=refs(list),rule=measuredRule(draft,points,lines,x?'x':y?'y':undefined);if(!rule)throw new Error(t('There is no size between these points and lines.'));draft.rule({...rule,value:scalar(size,rule.kind==='angle'?'deg':'mm')} as typeof rule);return;}
   case 'set':{
    const of=words.shift();if(!of)throw wrong();const rule=draft.rules.find(r=>drawnRuleGroup(r.id)===of.value) as DrawnRule|undefined;
    if(rule){exactly(1);if(!('value' in rule))throw new Error(t('Only sizes have a value to change.'));draft.setValue(rule.id,scalar(words[0],rule.kind==='angle'?'deg':'mm'));return;}
    const m=maker(of),read=(key:string,unit:'mm'|'deg'|'scalar')=>{const w=option(key);return w?scalar(w,unit):undefined;};
    if(m.kind==='text'){const text=option('text')?.value??m.text,face=font(option('font'),m.font),size=read('height','mm')??m.size,angle=read('angle','deg')??m.angle,to=option('along'),turn=flag('flip'),off=to?.value.toLowerCase()==='none';exactly(0);
     const way=to&&!off?lineOf(to,draft.points[m.at],m.at):undefined,along=off?undefined:way?.along??m.along;if(turn&&!along)throw wrong();
     draft.text(m.at,{text,font:face,size,angle,...(along?{along,flip:(way?way.back:!!m.flip)!==turn}:{})},letters(text,face),value,m.id);return;}
    if(m.kind!=='rows'&&m.kind!=='round')throw new Error(t('Only sizes have a value to change.'));
    const change=m.kind==='rows'?{count:read('count','scalar'),across:read('across','mm'),rows:read('rows','scalar'),up:read('up','mm')}:{count:read('count','scalar'),angle:read('angle','deg')},given=Object.fromEntries(Object.entries(change).filter(([,v])=>v!==undefined));exactly(0);if(!Object.keys(given).length)throw wrong();
    draft.setRepeat(m.id,given.rows!==undefined&&given.up===undefined&&m.kind==='rows'&&m.up===undefined?{...given,up:m.across}:given.up!==undefined&&given.rows===undefined&&m.kind==='rows'&&m.rows===undefined?{...given,rows:1}:given,value);return;
   }
   case 'fillet':case 'chamfer':{const [size,...list]=words;if(!size||!list.length)throw wrong();const v=scalar(size),ids=list.map(point);if(name==='fillet')draft.fillets(ids,value(v),v);else for(const id of ids)draft.chamfer(id,value(v),v);return;}
   case 'trim':if(!words.length)throw wrong();for(const w of words)draft.trim(curve(w),place(w));return;
   case 'split':if(!words.length)throw wrong();for(const w of words)draft.split(curve(w),place(w));return;
   case 'offset':{exactly(2);const size=scalar(words[0]),d=value(size);if(!d)throw wrong();draft.offset(draft.chain(curve(words[1])),d,d<0?typeof size==='string'?`-(${size})`:-size:size);return;}
   case 'mirror':{const [axis,...list]=words;if(!axis||!list.length)throw wrong();const about=curve(axis);draft.mirror(curves(list).filter(id=>id!==about),about);return;}
   case 'move':{const [by,...list]=words;if(!by||!list.length)throw wrong();const parts=by.value.split(',');if(parts.length!==2)throw wrong();const [dx,dy]=parts.map(p=>number({value:p,quoted:false}));draft.transform(curves(list),p=>[p[0]+dx,p[1]+dy],{value});return;}
   case 'helper':{const ids=curves(words),on=!ids.every(id=>draft.curve(id).construction);draft.setConstruction(ids,on);return;}
   case 'apart':exactly(1);draft.release(maker(words[0]).id);return;
   case 'remove':{
    if(!words.length)throw wrong();const ids:string[]=[];
    for(const w of words){const rule=draft.rules.find(r=>drawnRuleGroup(r.id)===w.value);if(rule)draft.removeRule(rule.id);else if(draft.made.some(m=>m.id===w.value)||w.value.startsWith('@')||draft.curves.some(c=>c.id===w.value))ids.push(...curves([w]));else ids.push(point(w));}
    if(ids.length)draft.remove(ids);return;
   }
  }
 }
}
