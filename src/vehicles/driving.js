import * as THREE from 'three';

/**
 * Arcade driving model — kinematic bicycle steering with lateral grip, no
 * physics engine (see decision #11 in DESIGN.md). Tuned for fun over
 * realism: quick acceleration, speed-dependent steering so the car can't
 * spin on the spot at speed, mild lateral drift through corners, a hard
 * speed cap and a handbrake that trades grip for a slide.
 *
 * The model itself is generic: every vehicle carries a `profile` with its
 * own tuning numbers (see {@link CAR_PROFILE}), so cars and the heavy
 * Ashley delivery truck share one code path with different numbers.
 */

/**
 * Driving, collision and camera tuning for the standard parked cars. These
 * are the exact numbers the model shipped with in milestone 2 — changing
 * any of them changes how every car feels, so treat them as frozen.
 */
export const CAR_PROFILE = Object.freeze({
  /** Top forward speed in units/second. */
  maxSpeed: 17,
  /** Top reverse speed in units/second. */
  maxReverse: 5.5,
  /** Acceleration from standstill. */
  engineAccel: 15,
  /** Acceleration in reverse (gentler than forward). */
  reverseAccel: 9,
  /** Braking deceleration when moving forward and pressing S. */
  brakeDecel: 28,
  /** Coasting deceleration with no pedals pressed. */
  coastDecel: 4.5,
  /** Extra deceleration while the handbrake (Space) is held. */
  handbrakeDecel: 20,
  /** Lateral velocity damping per second — higher means grippier corners. */
  grip: 8,
  /** Lateral damping while handbraking — lower means slidey. */
  handbrakeGrip: 2.2,
  /** Distance between the axles, driving the yaw rate. */
  wheelbase: 2.7,
  /** Front wheel angle at standstill. */
  steerLock: 0.65,
  /** How quickly steering tightens with speed (radians shaved per unit/s). */
  steerFade: 0.075,
  /** How fast the steering wheel moves toward its target angle. */
  steerResponse: 7,
  /** Wheel radius, driving the visual wheel-spin rate. */
  wheelRadius: 0.34,
  /** Radius of each body collision circle (≈ half the body width). */
  circleRadius: 1.0,
  /** Centre-to-centre distance from the body centre to each collision
   * circle: they ride the front/rear axle line, half the wheelbase back, so
   * nose and tail stay outside walls. A single centre circle let a head-on
   * hit clip a full radius of nose into a building. */
  axleOffset: 1.35,
  /** Camera framing while driving (orbit pivot height + distance). */
  cameraPivotHeight: 1.6,
  cameraDistance: 9,
  /** How far away E starts working on this vehicle (outer clamp; vehicles
   * may reach less, never more). */
  interactDistance: 2.5,
});

/** Shrink step of the penetration probe used when a frame starts with the
 * vehicle already inside static collision (e.g. shoved there by another). */
const ESCAPE_PROBE_STEP = 0.125;

/**
 * Whether a vehicle body — two circles riding the axle line — overlaps
 * static city collision at (x, z) for the given heading. Exported so the
 * fleet update gates shoved cars with the exact same footprint the driven
 * vehicle uses.
 * @param {{hasCollision: (x: number, z: number, radius?: number) => boolean}} collision
 *   City collision grid (called as a method, so its `this` stays bound).
 * @param {number} x World X of the vehicle centre.
 * @param {number} z World Z of the vehicle centre.
 * @param {number} yaw Vehicle heading (nose toward +Z when yaw is 0).
 * @param {number} [radius] Circle radius (defaults to the car's).
 * @param {number} [axleOffset] Centre-to-circle distance along the axle line.
 * @returns {boolean} True when any part of the body touches a building.
 */
export function carBodyCollides(collision, x, z, yaw, radius = CAR_PROFILE.circleRadius, axleOffset = CAR_PROFILE.axleOffset) {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  return collision.hasCollision(x + fx * axleOffset, z + fz * axleOffset, radius)
    || collision.hasCollision(x - fx * axleOffset, z - fz * axleOffset, radius);
}

/**
 * Create the arcade driving model. The model is stateless: everything it
 * needs lives on the vehicle's explicit state, so any vehicle can be driven
 * and a physics engine could later replace this module behind the same
 * interface.
 * @returns {{
 *   update: (vehicle: Object, input: {keys: Set<string>}, dt: number,
 *     context: {collision: {hasCollision: (x:number, z:number, radius?:number)=>boolean},
 *               worldBounds: {minX:number, maxX:number, minZ:number, maxZ:number}}) => number,
 * }} Driving model handle.
 */
export function createDriving() {
  /**
   * Advance one vehicle one frame under player control. The vehicle's state
   * must carry a `profile` ({@link CAR_PROFILE}-shaped) alongside the
   * standard driving fields.
   * @param {{state: {profile: Object, position: THREE.Vector3, yaw: number, speed: number,
   *     steer: number, velocity: THREE.Vector3, impact: number}}} vehicle Vehicle to drive.
   * @param {{keys: Set<string>}} input Input state from createInput.
   * @param {number} dt Frame time in seconds.
   * @param {Object} context City collision and world bounds.
   * @returns {number} Strongest impact speed this frame (0 when none) —
   *   main.js turns it into camera shake.
   */
  function update(vehicle, input, dt, context) {
    const s = vehicle.state;
    const p = s.profile;
    const keys = input.keys;
    const handbrake = keys.has('Space');
    const steerInput = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)
      - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);

    // Steering tightens with speed so the vehicle can't pirouette at full tilt.
    const maxSteer = p.steerLock / (1 + Math.abs(s.speed) * p.steerFade);
    s.steer += (steerInput * maxSteer - s.steer) * (1 - Math.exp(-p.steerResponse * dt));

    // Bicycle-model yaw rate from last frame's forward speed (zero at rest).
    s.yaw += (s.speed / p.wheelbase) * Math.tan(s.steer) * dt;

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
    if (accel && fwd < p.maxSpeed) fwd = Math.min(p.maxSpeed, fwd + p.engineAccel * dt);
    if (braking) {
      if (fwd > 0.35) fwd = Math.max(0, fwd - p.brakeDecel * dt);
      else fwd = Math.max(-p.maxReverse, fwd - p.reverseAccel * dt);
    }
    if (!accel && !braking) {
      fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), p.coastDecel * dt);
    }
    if (handbrake) {
      fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), p.handbrakeDecel * dt);
    }

    // Lateral grip: the sideways part of the velocity bleeds away. Less grip
    // while handbraking is what makes the vehicle slide through corners.
    lat *= Math.exp(-(handbrake ? p.handbrakeGrip : p.grip) * dt);
    s.velocity.set(fx * fwd + rx * lat, 0, fz * fwd + rz * lat);

    // Axis-separated movement: the vehicle stops at walls but slides along
    // them, exactly like the player does. The body is tested as two circles
    // on the axle line (sized by the profile) so nose and tail cannot clip
    // into a building. Hard hits are reported for camera shake.
    const collides = (x, z, radius = p.circleRadius) =>
      carBodyCollides(context.collision, x, z, s.yaw, radius, p.axleOffset);
    // How deep the body sits inside static collision, measured as the circle
    // shrink that would clear it (0 when free). Probes only run when a step
    // is blocked, so the common case stays two grid queries per axis.
    const escapeDepth = (x, z) => {
      for (let shrink = 0; shrink <= p.circleRadius; shrink += ESCAPE_PROBE_STEP) {
        if (!collides(x, z, p.circleRadius - shrink)) return shrink;
      }
      return p.circleRadius + ESCAPE_PROBE_STEP;
    };
    let impact = 0;
    const stepX = s.position.x + s.velocity.x * dt;
    if (!collides(stepX, s.position.z)) {
      s.position.x = stepX;
    } else if (escapeDepth(stepX, s.position.z) <= escapeDepth(s.position.x, s.position.z)) {
      // Already overlapping a building (e.g. another car shoved us there):
      // take any step that doesn't dig deeper — a tie keeps the vehicle
      // creeping (sliding along or backing out gradually) instead of being
      // pinned inside the wall forever. A free vehicle never enters this
      // branch: its depth is 0 and a blocked destination always measures deeper.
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
