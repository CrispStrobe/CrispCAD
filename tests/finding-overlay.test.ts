// SPDX-License-Identifier: BSD-3-Clause
// Marks over the model: drawn anew without new materials, so that the graphics card compiles their shaders once.
import {expect,it,vi} from 'vitest';
import * as THREE from 'three';
import {createFindingOverlay} from '../packages/editor/src/viewport-findings.js';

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
