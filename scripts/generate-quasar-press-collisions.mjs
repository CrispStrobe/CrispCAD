// SPDX-License-Identifier: BSD-3-Clause
import {createQuasarPressPart,quasarPressPartPrograms} from '../packages/editor/dist/quasar-press.js';
import {generateRobotCollisionAssets} from './lib/robot-collision-candidates.mjs';

// Keep a continuous contact surface across the floor of the channel. The
// lower layer has a shaft socket. Above the floor are the stops and cheeks.
await generateRobotCollisionAssets({
 mode:process.argv[2],
 format:'brickwright-quasar-press-collision-candidates',
 targetPath:'packages/editor/src/robot-assets/quasar-press-collisions.json',
 partPrograms:quasarPressPartPrograms,
 createPartDocument:createQuasarPressPart,
 parts:['dialPlate'],
 quantities:{dialPlate:1},
 customCandidates:{
  dialPlate:({mesh,extrudedCandidates})=>[[0,2.5],[2.5,6],[6,6.8],[6.8,9]].flatMap(([a,b])=>extrudedCandidates(mesh,a,b)),
 },
});
