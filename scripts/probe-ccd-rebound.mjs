// SPDX-License-Identifier: BSD-3-Clause
// node scripts/probe-ccd-rebound.mjs [--engine /path/to/jolt-physics.wasm-compat.js] [--check]
// All lengths, velocities and masses use SI units.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const { values } = parseArgs({
  options: { engine: { type: 'string' }, check: { type: 'boolean' } },
});
const engine = values.engine ? pathToFileURL(values.engine).href : 'jolt-physics/wasm-compat';
const { default: initializeJolt } = await import(engine);
const J = await initializeJolt();

const STATIC = 0;
const MOVING = 1;
const rates = [200, 400];

function inWorld({ hz, speculation, slop, gravityY = 0, narrowPairs = false }, run) {
  const settings = new J.JoltSettings();
  settings.mMaxBodies = 64;
  settings.mMaxBodyPairs = 64;
  settings.mMaxContactConstraints = 64;
  const pairs = new J.ObjectLayerPairFilterTable(2);
  pairs.EnableCollision(STATIC, MOVING);
  pairs.EnableCollision(MOVING, MOVING);
  const broad = new J.BroadPhaseLayerInterfaceTable(2, 2);
  for (const layer of [STATIC, MOVING]) {
    const broadLayer = new J.BroadPhaseLayer(layer);
    broad.MapObjectToBroadPhaseLayer(layer, broadLayer);
    J.destroy(broadLayer);
  }
  // The interface owns these three filters after construction.
  settings.mObjectLayerPairFilter = pairs;
  settings.mBroadPhaseLayerInterface = broad;
  settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(broad, 2, pairs, 2);
  const world = new J.JoltInterface(settings);
  J.destroy(settings);

  const system = world.GetPhysicsSystem();
  const bodies = system.GetBodyInterface();
  const owned = [];
  let listener;
  try {
    const tuning = new J.PhysicsSettings();
    tuning.mAllowSleeping = false;
    tuning.mUseBodyPairContactCache = false;
    tuning.mDeterministicSimulation = true;
    tuning.mSpeculativeContactDistance = speculation;
    tuning.mPenetrationSlop = slop;
    tuning.mLinearCastThreshold = 0.25;
    tuning.mMinVelocityForRestitution = 0.1;
    system.SetPhysicsSettings(tuning);
    J.destroy(tuning);
    const gravity = new J.Vec3(0, gravityY, 0);
    system.SetGravity(gravity);
    J.destroy(gravity);

    if (narrowPairs) {
      // Match the CAD adapter for these unrelated bodies. Otherwise the
      // discrete solver can act on the wide primary contact before CCD.
      listener = new J.ContactListenerJS();
      listener.OnContactValidate = (_a, _b, _base, result) =>
        J.wrapPointer(result, J.CollideShapeResult).mPenetrationDepth < -0.0001
          ? J.ValidateResult_RejectContact : J.ValidateResult_AcceptContact;
      listener.OnContactAdded = () => {};
      listener.OnContactPersisted = () => {};
      listener.OnContactRemoved = () => {};
      system.SetContactListener(listener);
    }

    function box({ center, size, restitution, mass, velocityX = 0 }) {
      const dynamic = mass !== undefined;
      const half = new J.Vec3(...size.map(length => length / 2));
      const shape = new J.BoxShape(half, 0.0005);
      shape.AddRef();
      J.destroy(half);
      const position = new J.RVec3(...center);
      const rotation = new J.Quat(0, 0, 0, 1);
      const creation = new J.BodyCreationSettings(shape, position, rotation,
        dynamic ? J.EMotionType_Dynamic : J.EMotionType_Static, dynamic ? MOVING : STATIC);
      J.destroy(rotation);
      J.destroy(position);
      try {
        creation.mRestitution = restitution;
        creation.mFriction = 0;
        if (dynamic) {
          creation.mMotionQuality = J.EMotionQuality_LinearCast;
          creation.mLinearDamping = 0;
          creation.mAngularDamping = 0;
          creation.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
          const massProperties = creation.mMassPropertiesOverride;
          massProperties.mMass = mass;
          creation.mMassPropertiesOverride = massProperties;
          const velocity = new J.Vec3(velocityX, 0, 0);
          creation.mLinearVelocity = velocity;
          J.destroy(velocity);
        }
        const body = bodies.CreateBody(creation);
        if (!J.getPointer(body)) throw new Error('Jolt body allocation failed');
        bodies.AddBody(body.GetID(), dynamic ? J.EActivation_Activate : J.EActivation_DontActivate);
        owned.push(body);
        return body;
      } finally {
        J.destroy(creation);
        shape.Release();
      }
    }

    return run(box, () => world.Step(1 / hz, 1));
  } finally {
    for (const body of owned) {
      const id = body.GetID();
      bodies.RemoveBody(id);
      bodies.DestroyBody(id);
    }
    J.destroy(world);
    if (listener) J.destroy(listener);
  }
}

function wallImpact(hz, speculation, gap, sideWall) {
  const slop = 0.00002;
  const restitution = 0.1;
  const speed = 2.4;
  return inWorld({ hz, speculation, slop, narrowPairs: true }, (box, step) => {
    box({ center: [0, 0, 0], size: [0.010, 0.030, 0.010], restitution });
    if (sideWall) {
      // The parallel side wall is 1 mm clear of the moving box.
      box({ center: [-0.020, 0.011, 0], size: [0.030, 0.010, 0.010], restitution });
    }
    const projectile = box({
      center: [-0.010 - gap, 0, 0], size: [0.010, 0.010, 0.010],
      restitution, mass: 0.001, velocityX: speed,
    });
    step();
    const firstVx = projectile.GetLinearVelocity().GetX();
    step();
    const secondVx = projectile.GetLinearVelocity().GetX();
    return { hz, speculation, slop, gap, sideWall, firstVx, secondVx, expectedVx: -restitution * speed };
  });
}

// Same-height beam drop geometry from the MIT-licensed Brickwright Jolt fork,
// brickwright/verify.mjs at c1bea92b. The floor is also a single-support control.
function drop(hz, twoBeams, slop) {
  const restitution = 0.4;
  const dropHeight = 0.2;
  const surfaceY = twoBeams ? 0.008 : 0;
  const halfHeight = 0.0048;
  return inWorld({ hz, speculation: 0.002, slop, gravityY: -9.81 }, (box, step) => {
    box({ center: [0, -0.010, 0], size: [1, 0.020, 1], restitution });
    if (twoBeams) {
      for (const z of [-0.008, 0.008]) {
        box({ center: [0, 0.004, z], size: [0.120, 0.008, 0.008], restitution });
      }
    }
    const brick = box({
      center: [0, surfaceY + halfHeight + dropHeight, 0],
      size: [0.032, 0.0096, 0.016], restitution, mass: 0.0027,
    });
    let previousVy = 0;
    let impactVy = null;
    let reboundVy = null;
    let peakSpin = 0;
    let lowestY = Infinity;
    let apexY = -Infinity;
    for (let frame = 0; frame < hz; frame++) {
      step();
      const vy = brick.GetLinearVelocity().GetY();
      const y = brick.GetCenterOfMassPosition().GetY();
      if (reboundVy === null) {
        lowestY = Math.min(lowestY, y);
        if (vy > 0) {
          impactVy = previousVy;
          reboundVy = vy;
        }
      }
      if (reboundVy !== null) {
        const angular = brick.GetAngularVelocity();
        peakSpin = Math.max(peakSpin, Math.hypot(angular.GetX(), angular.GetY(), angular.GetZ()));
        apexY = Math.max(apexY, y);
        if (vy <= 0) break;
      }
      previousVy = vy;
    }
    return {
      hz, slop, support: twoBeams ? 'two-static-beams' : 'floor', restitution, impactVy, reboundVy,
      speedRatio: reboundVy === null ? 0 : reboundVy / -impactVy,
      heightRatio: reboundVy === null ? 0 : (apexY - lowestY) / dropHeight,
      peakSpin,
    };
  });
}

const wallImpacts = [];
const drops = [];
for (const hz of rates) {
  for (const speculation of [0.0001, 0.002]) {
    for (const gap of [0.0002, 0.0008]) {
      for (const sideWall of [false, true]) {
        wallImpacts.push(wallImpact(hz, speculation, gap, sideWall));
      }
    }
  }
  for (const slop of [0.00002, 0.0002]) {
    drops.push(drop(hz, true, slop), drop(hz, false, slop));
  }
}

const failures = [];
for (const result of wallImpacts) {
  const { hz, speculation, gap, sideWall, firstVx, secondVx, expectedVx } = result;
  const label = `wall ${hz} Hz, speculation ${speculation} m, gap ${gap} m, side wall ${sideWall}`;
  if (!(Math.abs(firstVx - expectedVx) <= 0.02)) {
    failures.push(`${label}: first vx ${firstVx} m/s, expected ${expectedVx} m/s (second vx ${secondVx} m/s)`);
  }
}
for (const { hz, slop, support, restitution, speedRatio, heightRatio, peakSpin } of drops) {
  const label = `${support} ${hz} Hz, slop ${slop} m`;
  if (!(Math.abs(speedRatio - restitution) < 0.03)) {
    failures.push(`${label}: rebound speed ratio ${speedRatio}, expected ${restitution}`);
  }
  if (!(Math.abs(heightRatio / restitution ** 2 - 1) < 0.15)) {
    failures.push(`${label}: rebound height ratio ${heightRatio}, expected ${restitution ** 2}`);
  }
  if (!(peakSpin < 0.5)) failures.push(`${label}: rebound spin ${peakSpin} rad/s, expected < 0.5 rad/s`);
}
console.log(JSON.stringify({ engine, wallImpacts, drops, failures }, null, 2));
if (values.check && failures.length) process.exitCode = 1;
