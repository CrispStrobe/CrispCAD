// SPDX-License-Identifier: BSD-3-Clause
import {createTitanVisePart,titanVisePartPrograms} from '../packages/editor/dist/titan-vise.js';
import {generateRobotCollisionAssets} from './lib/robot-collision-candidates.mjs';

// Keep the pilot and through bore open. Cut at the socket ceiling, deck
// face and rail tops, with a continuous flat support around the pin.
await generateRobotCollisionAssets({
 mode:process.argv[2],
 format:'brickwright-titan-vise-collision-candidates',
 targetPath:'packages/editor/src/robot-assets/titan-vise-collisions.json',
 partPrograms:titanVisePartPrograms,
 createPartDocument:createTitanVisePart,
 parts:['rotaryBed','workpiece'],
 quantities:{rotaryBed:1,workpiece:1},
 customMethod:'Full-resolution convex prisms sliced at height changes, live source CSG qualification',
 customCandidates:{
  rotaryBed:({mesh,extrudedCandidates})=>[[0,2.5],[2.5,6],[6,8],[8,11]].flatMap(([a,b])=>extrudedCandidates(mesh,a,b)),
  workpiece:({mesh,extrudedCandidates})=>extrudedCandidates(mesh),
 },
});

