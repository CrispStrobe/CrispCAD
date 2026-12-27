// SPDX-License-Identifier: BSD-3-Clause
// Headless triangle rasterizer. All screen-space depths are relative to the
// camera target, scaled by the same reciprocal W as the screen coordinates.
import {Color,Vector3} from 'three';
import {encodePNG} from '@brickwright/cad-geometry';
import {surfaceGeometry} from '../../packages/editor/dist/surface-geometry.js';

const unit=(x,y,z)=>new Vector3(x,y,z).normalize();
const look={
 iso:unit(1,-1,.8),front:unit(0,-1,0),back:unit(0,1,0),
 left:unit(-1,0,0),right:unit(1,0,0),top:unit(0,0,1),bottom:unit(0,0,-1),
};
const key=unit(-.34,-.65,1);
const rim=unit(.25,.9,.52);
const xyz=(p,i)=>new Vector3().fromArray(p,i*3);
const clamp=v=>Math.max(0,Math.min(v,1));

/** Use a fixed bounding box when animating and fit the actual vertices otherwise. */
function camera(bodies,bounds,{frame,view,perspective,clash},width){
 const eye=look[view],up=eye.z===1?unit(0,1,0):eye.z===-1?unit(0,-1,0):unit(0,0,1);
 const right=up.cross(eye).normalize();
 const vertical=eye.clone().cross(right);
 const target=bounds.getCenter(new Vector3());
 const span=Math.max(bounds.getSize(new Vector3()).length(),1e-6);
 const distance=span*1.65;
 const project=p=>{
  const q=p.clone().sub(target),z=q.dot(eye);
  const factor=perspective?distance/Math.max(distance-z,span*.01):1;
  return new Vector3(q.dot(right)*factor,-q.dot(vertical)*factor,z*factor);
 };
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 function include(point){
  const {x,y}=project(point);
  minX=Math.min(minX,x);maxX=Math.max(maxX,x);
  minY=Math.min(minY,y);maxY=Math.max(maxY,y);
 }
 if(clash){
  // Use projected extents. A thin collision may be several millimetres
  // deep yet only a few hundredths wide in a top view.
  for(let i=0;i<clash.length;i+=3)include(new Vector3().fromArray(clash,i));
  const pad=Math.max(.05,Math.max(maxX-minX,maxY-minY)*.45);
  minX-=pad;minY-=pad;maxX+=pad;maxY+=pad;
 }else if(frame){
  for(let i=0;i<8;i++)include(new Vector3(
   i&1?bounds.max.x:bounds.min.x,i&2?bounds.max.y:bounds.min.y,i&4?bounds.max.z:bounds.min.z));
 }else{
  const seen=new Set();
  for(const {positions} of bodies){
   if(seen.has(positions))continue;
   seen.add(positions);
   for(let i=0;i<positions.length;i+=3)include(new Vector3().fromArray(positions,i));
  }
 }
 const scale=width*.84/Math.max(maxX-minX,maxY-minY,1e-6);
 const shift=new Vector3((width-(maxX+minX)*scale)/2,(width-(maxY+minY)*scale)/2,0);
 return {
  eye,span,scale,
  screen:p=>project(p).multiplyScalar(scale).add(shift),
  toViewer:perspective?p=>target.clone().addScaledVector(eye,distance).sub(p).normalize():()=>eye,
 };
}

// Rough surfaces give a broad diffuse lobe. Polished metal picks up the
// colour of the body in the reflections of the light panels.
const finishes={
 satin:[.08,.65],matt:[0,1],gloss:[0,.12],metal:[1,.3],glass:[0,.04],rubber:[0,.96],
};
function illuminate(base,finish,n,viewer){
 const [metal,rough]=finishes[finish]??finishes.satin;
 const diffuse=clamp(key.dot(n)),edge=clamp(rim.dot(n)),facing=clamp(viewer.dot(n));
 const specular=clamp(n.dot(key.clone().add(viewer).normalize()))**(8+100*(1-rough)**2);
 const reflection=viewer.clone().negate().reflect(n);
 const panel=Math.exp(-((reflection.z-.58)**2)/(.04+.2*rough));
 const grazing=(1-facing)**4;
 const bodyLight=.3+.14*n.z+.63*diffuse+.16*edge+.08*facing;
 const shine=(.24*(1-rough)+.54*metal)*specular+(.42*metal+.05*(1-rough))*panel;
 const sparkle=(.05+.19*(1-rough))*grazing+.12*(1-rough)*edge**6;
 const rgb=['r','g','b'].map(c=>{
  const dye=base[c];
  const linear=dye*bodyLight*(1-.18*metal)+shine*(1-metal+metal*dye)+sparkle;
  return Math.round(255*clamp(linear**(1/2.2)));
 });
 return [...rgb,Math.round(255*(.32+.42*grazing))];
}

/** Pixel-centre scan conversion, with one function for surfaces and shadows. */
function triangle(a,b,c,width,write){
 const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)-.5));
 const x1=Math.min(width-1,Math.floor(Math.max(a.x,b.x,c.x)-.5));
 const y0=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)-.5));
 const y1=Math.min(width-1,Math.floor(Math.max(a.y,b.y,c.y)-.5));
 const bx=b.x-a.x,by=b.y-a.y,cx=c.x-a.x,cy=c.y-a.y;
 const det=bx*cy-cx*by;
 if(Math.abs(det)<1e-10)return;
 for(let y=y0;y<=y1;y++){
  const yb=(y+.5-a.y)*bx,yc=(y+.5-a.y)*cx;
  for(let x=x0;x<=x1;x++){
   const dx=x+.5-a.x,u=(dx*cy-yc)/det,v=(yb-dx*by)/det;
   if(u>=-1e-9&&v>=-1e-9&&u+v<=1.000000001)write(y*width+x,a.z+(b.z-a.z)*u+(c.z-a.z)*v,u,v);
  }
 }
}

// The cap comes from the actual mesh/plane contour. An even-odd fill on
// each body keeps bores open, including nested contours and disjoint islands.
function recordCut(rows,a,b,width){
 if(a.y>b.y)[a,b]=[b,a];
 const start=Math.max(0,Math.ceil(a.y-.5)),end=Math.min(width,Math.ceil(b.y-.5));
 for(let y=start;y<end;y++){
  const f=(y+.5-a.y)/(b.y-a.y);
  (rows[y]??=[]).push({x:a.x+f*(b.x-a.x),z:a.z+f*(b.z-a.z)});
 }
}
function cap(rows,width,write){
 rows.forEach((hits,y)=>{
  hits.sort((a,b)=>a.x-b.x);
  for(let i=1;i<hits.length;i+=2){
   const a=hits[i-1],b=hits[i];
   const start=Math.max(0,Math.ceil(a.x-.5)),end=Math.min(width,Math.ceil(b.x-.5));
   for(let x=start;x<end;x++){
    const z=a.z+(x+.5-a.x)*(b.z-a.z)/(b.x-a.x);
    write(y*width+x,z,(x+y)%16<3);
   }
  }
 });
}
function clip(points,height,rows,cam,width){
 const inside=[],cut=[];
 let last=points[2];
 for(const p of points){
  if((p.z<=height)!==(last.z<=height)){
   const intersection=last.clone().lerp(p,(height-last.z)/(p.z-last.z));
   inside.push(intersection);
   cut.push(intersection);
  }
  if(p.z<=height)inside.push(p);
  last=p;
 }
 if(rows&&cut.length===2)recordCut(rows,cam.screen(cut[0]),cam.screen(cut[1]),width);
 return inside;
}

function layer(width){
 return {depth:new Float32Array(width*width).fill(-Infinity),rgba:new Uint8Array(4*width*width)};
}
function paint(target,rgba){
 return (k,z)=>{
  if(z<=target.depth[k])return;
  target.depth[k]=z;
  target.rgba.set(rgba,4*k);
 };
}

// Interpolate creased corner shading across curved surfaces. A flat face
// keeps one constant colour all the way to its sharp edge.
function gradient(target,colors){
 const [a,b,c]=colors;
 return (k,z,u,v)=>{
  if(z<=target.depth[k])return;
  target.depth[k]=z;
  for(let i=0;i<4;i++)target.rgba[4*k+i]=Math.round(a[i]+u*(b[i]-a[i])+v*(c[i]-a[i]));
 };
}

// Two sliding box filters on each axis approximate an area light. The
// sharp contact is strongest where the shadow caster is close to the floor.
function blur(pixels,width,radius){
 const tmp=new Float32Array(pixels.length);
 function pass(input,output){
  for(let y=0;y<width;y++){
   const start=y*width;
   let sum=0;
   for(let x=0;x<radius;x++)sum+=input[start+x];
   for(let x=0;x<width;x++){
    if(x+radius<width)sum+=input[start+x+radius];
    if(x>radius)sum-=input[start+x-radius-1];
    output[x*width+y]=sum/(2*radius+1);
   }
  }
 }
 for(let i=0;i<2;i++){pass(pixels,tmp);pass(tmp,pixels);}
}

function drawBody(body,target,cam,width,section,floor,shadow){
 const {indices,positions}=body;
 const rows=section!==undefined&&cam.eye.z>0&&!body.sheet&&!body.overlay?[]:undefined;
 // The editor already computes the creases in triangle-corner order.
 // Avoid expanding very large imports or each colour group of a PCB.
 let normals;
 if(!body.overlay&&!body.appearance&&indices.length<=300_000){
  const surface=surfaceGeometry(positions,indices);
  normals=surface.getAttribute('normal').array;
  surface.dispose();
 }
 const base=new Color(body.reference?'#9ca8b8':body.color);
 const shadeShadow=(k,z)=>{shadow[k]=Math.max(shadow[k],z);};
 const cast=p=>{
  const height=Math.max(0,p.z-floor);
  const point=cam.screen(p.clone().addScaledVector(key,-height/key.z));
  point.z=.15+.43*Math.exp(-height/(cam.span*.06));
  return point;
 };
 for(let i=0;i<indices.length;i+=3){
  const a=xyz(positions,indices[i]),b=xyz(positions,indices[i+1]),c=xyz(positions,indices[i+2]);
  const points=section===undefined?[a,b,c]:clip([a,b,c],section,rows,cam,width);
  if(points.length<3)continue;
  const n=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  const viewer=cam.toViewer(a);
  if(!n.lengthSq())continue;
  if(shadow&&n.dot(key)>0){
   const s=points.map(cast);
   for(let j=2;j<s.length;j++)triangle(s[0],s[j-1],s[j],width,shadeShadow);
  }
  if(n.dot(viewer)<=0){
   if(!body.sheet&&!body.overlay)continue;
   n.negate();
  }
  const override=body.faceColors?.[i/3];
  const color=override?new Color(override):base;
  let write;
  if(normals&&points[0]===a&&points[1]===b&&points[2]===c&&!body.sheet){
   const corners=[i,i+1,i+2].map(j=>xyz(normals,j));
   if(corners.some(corner=>corner.dot(n)<.99999)){
    write=gradient(target,corners.map(corner=>illuminate(color,body.finish,corner,viewer)));
   }
  }
  write??=paint(target,illuminate(color,body.finish,n,viewer));
  const s=points.map(cam.screen);
  for(let j=2;j<s.length;j++)triangle(s[0],s[j-1],s[j],width,write);
 }
 if(rows){
  const cut=body.finish==='metal'?[94,187,209]:body.finish==='rubber'?[180,152,188]:[244,165,73];
  const fill=paint(target,[...cut,170]),hatch=paint(target,[...cut.map(v=>Math.round(.6*v)),170]);
  cap(rows,width,(k,z,stripe)=>(stripe?hatch:fill)(k,z));
 }
}

function composite(solid,glass,shadow,width,mask){
 const size=width/2,out=new Uint8Array(4*size*size);
 if(shadow)blur(shadow,width,Math.round(width*.012));
 const {depth,rgba}=solid;
 // Sample opposing directions. On a continuous inclined face one side
 // rises as much as the other falls, so only corners collect occlusion.
 const radius=Math.max(3,Math.round(width*.009));
 const offsets=[radius,width*radius,(width+1)*radius,(width-1)*radius];
 for(let y=0;y<width;y+=2)for(let x=0;x<width;x+=2){
  const total=[0,0,0];
  for(let j=0;j<4;j++){
   const px=x+(j&1),py=y+(j>>1),k=py*width+px,index=k*4,z=depth[k];
   if(mask?.[k]){
    total[0]+=255;total[1]+=18;total[2]+=85;
    continue;
   }
   let shade=1,highlight=0;
   const blank=z===-Infinity;
   if(blank){
    shade=1-(shadow?.[k]??0);
   }else if(px>=radius&&px<width-radius&&py>=radius&&py<width-radius){
    let occlusion=0;
    for(const offset of offsets){
     const left=depth[k-offset]-z,right=depth[k+offset]-z;
     const near=Math.max(left,right);
     if(near>.6&&near<radius*12&&left+right>.5)occlusion+=clamp(near/radius)*(1-near/(radius*12));
    }
    shade-=occlusion*.1;
    // A one-sample bevel cue in the key-light direction. Geometry,
    // the silhouette and all measured dimensions remain unchanged.
    if(z-depth[k-width]>2||z-depth[k-1]>2)highlight=.36;
    if(z-depth[k+width]>2||z-depth[k+1]>2)shade*=.84;
   }
   const alpha=glass&&glass.depth[k]>z?glass.rgba[index+3]/255:0;
   for(let c=0;c<3;c++){
    const base=blank?248-10*py/width+c*3:rgba[index+c];
    let value=shade*base;
    value+=highlight*(255-value);
    if(alpha)value+=(glass.rgba[index+c]-value)*alpha;
    total[c]+=value;
   }
  }
  const dst=(y*size+x)*2;
  for(let c=0;c<3;c++)out[dst+c]=Math.round(total[c]*.25);
  out[dst+3]=255;
 }
 return encodePNG(size,size,out);
}

export function rasterize(bodies,bounds,options){
 const width=2*options.size,cam=camera(bodies,bounds,options,width);
 const solid=layer(width),glass=bodies.some(b=>b.transparent)?layer(width):undefined;
 const shadow=cam.eye.z>0?new Float32Array(width*width):undefined;
 for(const body of bodies){
  drawBody(body,body.transparent?glass:solid,cam,width,options.section,bounds.min.z,body.transparent?undefined:shadow);
 }
 // Project the measured intersection through both parts. Deliberately
 // ignore depth so a buried collision remains visible from either side.
 const {clash}=options;
 let mask;
 if(clash){
  mask=new Uint8Array(width*width);
  const mark=k=>{mask[k]=1;};
  const vertex=i=>cam.screen(new Vector3().fromArray(clash,i));
  for(let i=0;i<clash.length;i+=9)triangle(vertex(i),vertex(i+3),vertex(i+6),width,mark);
 }
 return composite(solid,glass,shadow,width,mask);
}
