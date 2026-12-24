// SPDX-License-Identifier: BSD-3-Clause
// Marks over the model: drawn anew without new materials, so that the graphics card compiles their shaders once.
import {expect,it,vi} from 'vitest';
import * as THREE from 'three';
import {createFindingOverlay,overlapColour,overlapMark} from '../packages/editor/src/viewport-findings.js';

it('keeps its materials from mark to mark and lets every geometry go',()=>{
 const scene=new THREE.Scene(),overlay=createFindingOverlay(scene),mark={lines:[[0,0,0,1,0,0]],triangles:[0,0,0,1,0,0,0,1,0],points:[0,0,0]};
 const drawn=()=>scene.children.flatMap(g=>g.children) as THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>[];
 overlay.show(mark,'#ff0000');const first=drawn(),materials=first.map(m=>m.material);expect(first).toHaveLength(5);
 const gone=vi.fn(),lost=vi.fn();new Set(first.map(m=>m.geometry)).forEach(g=>g.addEventListener('dispose',gone));materials.forEach(m=>m.addEventListener('dispose',lost));
 overlay.clear();expect(scene.children).toHaveLength(0);expect(gone).toHaveBeenCalledTimes(3);
 overlay.show(mark,'#00ff00');overlay.show(mark,'#0000ff');expect(scene.children).toHaveLength(1);expect(drawn().map(m=>m.material)).toEqual(materials);drawn().forEach((m,i)=>expect(m.material).toBe(materials[i]));
 expect(materials.every(m=>m.color.getHexString()==='0000ff')).toBe(true);expect(lost).not.toHaveBeenCalled();
 overlay.dispose();expect(scene.children).toHaveLength(0);expect(lost).toHaveBeenCalledTimes(5);
});

it('colours each pair by its depth, on a scale that stays the same',()=>{
 expect([0,.01,.05].map(overlapColour)).toEqual(['#fff096','#fff096','#fff096']);expect(overlapColour(.5)).toBe('#ff2d91');expect([5,400].map(overlapColour)).toEqual(['#a80020','#a80020']);
 const green=[.05,.1,.2,.5,1,2,5].map(d=>parseInt(overlapColour(d).slice(3,5),16));expect([...green].sort((a,b)=>b-a)).toEqual(green);expect(new Set(green).size).toBe(7);
 const one=[0,0,0,1,0,0,0,1,0],two=[...one,...one],found=overlapMark([{triangles:one,depthMm:.05},{triangles:two,depthMm:5}])!;expect(found.colours).toEqual(['#fff096','#a80020','#a80020']);expect(found.mark.triangles).toHaveLength(27);expect(overlapMark([])).toBeNull();
 const scene=new THREE.Scene(),overlay=createFindingOverlay(scene);overlay.show(found.mark,found.colours);const mesh=scene.children[0].children[1] as THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>;
 expect(mesh.material.vertexColors).toBe(true);expect(mesh.material.color.getHexString()).toBe('ffffff');const tint=mesh.geometry.getAttribute('color');
 const at=(i:number)=>'#'+new THREE.Color(tint.getX(i),tint.getY(i),tint.getZ(i)).getHexString();expect([0,2,3,8].map(at)).toEqual(['#fff096','#fff096','#a80020','#a80020']);
 // One colour for all again: the other material, untouched.
 overlay.show(found.mark,'#00ff00');expect((scene.children[0].children[1] as typeof mesh).material.vertexColors).toBe(false);overlay.dispose();
});
