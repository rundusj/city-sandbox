import * as THREE from 'three';

/**
 * Arcade driving model — kinematic bicycle steering with lateral grip, no
 * physics engine (see decision #11 in DESIGN.md). Tuned for fun over
 * realism: quick acceleration, speed-dependent steering so the car can't
 * spin on the spot at speed, mild lateral drift through corners, a hard
 * speed cap and a handbrake that trades grip for a slide.
 */

/** Top forward speed in units/second. */
const MAX_SPEED = 17;
/** Top reverse speed in units/second. */
const MAX_REVERSE = 5.5;
/** Acceleration from standstill. */
const ENGINE_ACCEL = 15;
/** Acceleration in reverse (gentler than forward). */
const REVERSE_ACCEL = 9;
/** Braking deceleration when moving forward and pressing S. */
const BRAKE_DECEL = 28;
/** Coasting deceleration with no pedals pressed. */
const COAST_DECEL = 4.5;
/** Extra deceleration while the handbrake (Space) is held. */
const HANDBRAKE_DECEL = 20;
/** Lateral velocity damping per second — higher means grippier corners. */
const GRIP = 8;
/** Lateral damping while handbraking — lower means slidey. */
const HANDBRAKE_GRIP = 2.2;
/** Distance between the axles, driving the yaw rate. */
const WHEELBASE = 2.7;
/** Front wheel angle at standstill. */
const STEER_LOCK = 0.65;
/** How quickly steering tightens with speed (radians shaved per unit/s). */
const STEER_FADE = 0.075;
/** How fast the steering wheel moves toward its target angle. */
const STEER_RESPONSE = 7;
/** Radius of each collision circle (≈ half the body width). */
const CAR_CIRCLE_RADIUS = 1.0;
/** Collision circles ride the front/rear axle line, half the wheelbase from
 * the centre, so nose and tail stay outside walls. A single centre circle
 * let a head-on hit clip a full radius of nose into a building. */
const CAR_AXLE_OFFSET = WHEELBASE / 2;
/** Shrink step of the penetration probe used when a frame starts with the
 * car already inside static collision (e.g. shoved there by another car). */
const ESCAPE_PROBE_STEP = 0.125;

/**
 * Whether the car body — two circles riding the axle line — overlaps static
 * city collision at (x, z) for the given heading. Exported so the fleet
 * update gates shoved cars with the exact same footprint the driven car uses.
 * @param {{hasCollision: (x: number, z: number, radius?: number) => boolean}} collision
 *   City collision grid (called as a method, so its `this` stays bound).
 * @param {number} x World X of the car centre.
 * @param {number} z World Z of the car centre.
 * @param {number} yaw Car heading (nose toward +Z when yaw is 0).
 * @param {number} [radius] Circle radius.
 * @returns {boolean} True when any part of the body touches a building.
 */
export function carBodyCollides(collision, x, z, yaw, radius = CAR_CIRCLE_RADIUS) {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  return collision.hasCollision(x + fx * CAR_AXLE_OFFSET, z + fz * CAR_AXLE_OFFSET, radius)
    || collision.hasCollision(x - fx * CAR_AXLE_OFFSET, z - fz * CAR_AXLE_OFFSET, radius);
}

/**
 * Create the arcade driving model. The model is stateless: everything it
 * needs lives on the car's explicit state, so any car can be driven and a
 * physics engine could later replace this module behind the same interface.
 * @returns {{
 *   update: (car: Object, input: {keys: Set<string>}, dt: number,
 *     context: {collision: {hasCollision: (x:number, z:number, radius?:number)=>boolean},
 *               worldBounds: {minX:number, maxX:number, minZ:number, maxZ:number}}) => number,
 * }} Driving model handle.
 */
export function createDriving() {
  /**
   * Advance one car one frame under player control.
   * @param {{state: {position: THREE.Vector3, yaw: number, speed: number,
   *     steer: number, velocity: THREE.Vector3, impact: number}}} car Car to drive.
   * @param {{keys: Set<string>}} input Input state from createInput.
   * @param {number} dt Frame time in seconds.
   * @param {Object} context City collision and world bounds.
   * @returns {number} Strongest impact speed this frame (0 when none) —
   *   main.js turns it into camera shake.
   */
  function update(car, input, dt, context) {
    const s = car.state;
    const keys = input.keys;
    const handbrake = keys.has('Space');
    const steerInput = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)
      - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);

    // Steering tightens with speed so the car can't pirouette at full tilt.
    const maxSteer = STEER_LOCK / (1 + Math.abs(s.speed) * STEER_FADE);
    s.steer += (steerInput * maxSteer - s.steer) * (1 - Math.exp(-STEER_RESPONSE * dt));

    // Bicycle-model yaw rate from last frame's forward speed (zero at rest).
    s.yaw += (s.speed / WHEELBASE) * Math.tan(s.steer) * dt;

    // Decompose the world-frame velocity onto the (possibly turned) heading.
    const fx = Math.sin(s.yaw);
    const fz = Math.cos(s.yaw);
    const rx = -Math.cos(s.yaw);
    const rz = Math.sin(s.yaw);
    let fwd = s.velocity.x * fx + s.velocity.z * fz;
    let lat = s.velocity.x * rx + s.velocity.z * rz;

    // Pedals: W accelerates, S brakes then reverses, nothing coasts.
    const accel = keys.has('KeyW') || keys.has('ArrowUp');
    const braking = keys.has('KeyS') || keys.has('ArrowDown');
    if (accel && fwd < MAX_SPEED) fwd = Math.min(MAX_SPEED, fwd + ENGINE_ACCEL * dt);
    if (braking) {
      if (fwd > 0.35) fwd = Math.max(0, fwd - BRAKE_DECEL * dt);
      else fwd = Math.max(-MAX_REVERSE, fwd - REVERSE_ACCEL * dt);
    }
    if (!accel && !braking) {
      fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), COAST_DECEL * dt);
    }
    if (handbrake) {
      fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), HANDBRAKE_DECEL * dt);
    }

    // Lateral grip: the sideways part of the velocity bleeds away. Less grip
    // while handbraking is what makes the car slide through corners.
    lat *= Math.exp(-(handbrake ? HANDBRAKE_GRIP : GRIP) * dt);
    s.velocity.set(fx * fwd + rx * lat, 0, fz * fwd + rz * lat);

    // Axis-separated movement: the car stops at walls but slides along them,
    // exactly like the player does. The body is tested as two circles on the
    // axle line so the nose and tail cannot clip into a building. Hard hits
    // are reported for camera shake.
    const collides = (x, z, radius = CAR_CIRCLE_RADIUS) =>
      carBodyCollides(context.collision, x, z, s.yaw, radius);
    // How deep the body sits inside static collision, measured as the circle
    // shrink that would clear it (0 when free). Probes only run when a step
    // is blocked, so the common case stays two grid queries per axis.
    const escapeDepth = (x, z) => {
      for (let shrink = 0; shrink <= CAR_CIRCLE_RADIUS; shrink += ESCAPE_PROBE_STEP) {
        if (!collides(x, z, CAR_CIRCLE_RADIUS - shrink)) return shrink;
      }
      return CAR_CIRCLE_RADIUS + ESCAPE_PROBE_STEP;
    };
    let impact = 0;
    const stepX = s.position.x + s.velocity.x * dt;
    if (!collides(stepX, s.position.z)) {
      s.position.x = stepX;
    } else if (escapeDepth(stepX, s.position.z) <= escapeDepth(s.position.x, s.position.z)) {
      // Already overlapping a building (e.g. another car shoved us there):
      // take any step that doesn't dig deeper — a tie keeps the car creeping
      // (sliding along or backing out gradually) instead of being pinned
      // inside the wall forever. A free car never enters this branch: its
      // depth is 0 and a blocked destination always measures deeper.
      s.position.x = stepX;
    } else {
      impact = Math.max(impact, Math.abs(s.velocity.x));
      s.velocity.x = 0;
    }
    const stepZ = s.position.z + s.velocity.z * dt;
    if (!collides(s.position.x, stepZ)) {
      s.position.z = stepZ;
    } else if (escapeDepth(s.position.x, stepZ) <= escapeDepth(s.position.x, s.position.z)) {
      s.position.z = stepZ;
    } else {
      impact = Math.max(impact, Math.abs(s.velocity.z));
      s.velocity.z = 0;
    }

    // Never drive off the edge of the world.
    const bounds = context.worldBounds;
    if (s.position.x < bounds.minX || s.position.x > bounds.maxX) {
      impact = Math.max(impact, Math.abs(s.velocity.x));
      s.velocity.x = 0;
      s.position.x = THREE.MathUtils.clamp(s.position.x, bounds.minX, bounds.maxX);
    }
    if (s.position.z < bounds.minZ || s.position.z > bounds.maxZ) {
      impact = Math.max(impact, Math.abs(s.velocity.z));
      s.velocity.z = 0;
      s.position.z = THREE.MathUtils.clamp(s.position.z, bounds.minZ, bounds.maxZ);
    }

    s.speed = s.velocity.x * fx + s.velocity.z * fz;
    return impact;
  }

  return { update };
}
