import * as THREE from 'three';

const YAW_SENSITIVITY = 0.0026;
const PITCH_SENSITIVITY = 0.0022;
const PITCH_MIN = -0.25;
const PITCH_MAX = 1.15;
const CAMERA_DISTANCE = 7.5;
const PIVOT_HEIGHT = 2.1;
const MIN_CAMERA_HEIGHT = 0.7;
/** Fractional steps that pull the camera in when a wall is behind it. */
const PULL_IN_STEPS = [1, 0.86, 0.72, 0.58, 0.44, 0.3];
/** Seconds the camera takes to glide to a new focus (entering/leaving a car). */
const FOCUS_BLEND_SECONDS = 0.45;
/** Seconds the mouse must be idle before the camera drifts behind the car. */
const IDLE_BEFORE_FOLLOW = 0.6;
/** How firmly the camera swings behind the car while the mouse is idle. */
const FOLLOW_LAMBDA = 2.2;
/** How fast the camera distance slides to the focus's preferred distance. */
const DISTANCE_LAMBDA = 8;
/** Camera shake cap and decay rate. */
const MAX_SHAKE = 0.5;
const SHAKE_DECAY = 6.5;

/**
 * Damp a yaw angle toward a target along the shortest arc.
 * @param {number} current Current yaw in radians.
 * @param {number} target Target yaw in radians.
 * @param {number} lambda Smoothing rate.
 * @param {number} dt Frame time in seconds.
 * @returns {number} Smoothed yaw.
 */
function dampAngle(current, target, lambda, dt) {
  const delta = ((target - current + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

/**
 * Third-person orbit camera: orbits its focus on mouse movement, keeps a
 * fixed distance, and pulls itself in when a building would block the view.
 * The focus is an explicit descriptor each frame, so walking and driving
 * share one rig:
 * - `position` — world point to orbit (player or car).
 * - `pivotHeight` — height above the point the camera looks at (optional).
 * - `cameraDistance` — preferred distance (optional).
 * - `followYaw` — while present, the camera gently drifts behind this yaw
 *   when the mouse is idle (used while driving).
 * @param {THREE.PerspectiveCamera} camera Camera to drive.
 * @param {{consumeMouseDelta: () => {dx:number, dy:number}}} input Input handle for mouse deltas.
 * @param {{hasCollision: (x:number, z:number, radius:number) => boolean}} collision City collision grid.
 * @returns {{
 *   getYaw: () => number,
 *   update: (focus:{position: THREE.Vector3, pivotHeight?: number,
 *     cameraDistance?: number, followYaw?: number, pitchDefault?: number},
 *     dt:number) => void,
 *   addShake: (amount: number) => void,
 * }} Camera rig handle.
 */
export function createOrbitCamera(camera, input, collision) {
  const rig = { yaw: 0, pitch: 0.34 };
  const pivot = new THREE.Vector3();
  const offset = new THREE.Vector3();
  /** Where the pivot actually rendered last frame (blend source). */
  const pivotUsed = new THREE.Vector3();
  const blendFrom = new THREE.Vector3();
  let lastFocus = null;
  let blendT = 1;
  let distance = CAMERA_DISTANCE;
  let idleTimer = IDLE_BEFORE_FOLLOW;
  let shake = 0;

  /**
   * Re-position the camera for this frame.
   * @param {{position: THREE.Vector3, pivotHeight?: number, cameraDistance?: number,
   *     followYaw?: number}} focus What the camera orbits this frame.
   * @param {number} dt Frame time in seconds.
   */
  function update(focus, dt) {
    const { dx, dy } = input.consumeMouseDelta();
    rig.yaw -= dx * YAW_SENSITIVITY;
    rig.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, rig.pitch + dy * PITCH_SENSITIVITY));
    idleTimer = dx !== 0 || dy !== 0 ? 0 : idleTimer + dt;

    // A new focus object means the player got into or out of a car: glide
    // there from wherever the camera actually was, then track exactly.
    if (focus !== lastFocus) {
      blendT = lastFocus === null ? 1 : 0; // snap on the very first frame
      lastFocus = focus;
      blendFrom.copy(pivotUsed);
      idleTimer = IDLE_BEFORE_FOLLOW; // start following behind the car at once
    }
    blendT = Math.min(1, blendT + dt / FOCUS_BLEND_SECONDS);
    const eased = blendT * blendT * (3 - 2 * blendT);

    // Gently settle behind the car once the mouse goes quiet: yaw drifts
    // behind the vehicle's nose, and a focus that suggests a resting pitch
    // (the delivery truck wants a steeper look down into its open bed)
    // eases toward it too. Mouse movement always overrides instantly.
    if (idleTimer >= IDLE_BEFORE_FOLLOW) {
      if (focus.followYaw !== undefined) {
        rig.yaw = dampAngle(rig.yaw, focus.followYaw, FOLLOW_LAMBDA, dt);
      }
      if (focus.pitchDefault !== undefined) {
        rig.pitch += (focus.pitchDefault - rig.pitch) * (1 - Math.exp(-FOLLOW_LAMBDA * dt));
        rig.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, rig.pitch));
      }
    }

    const pivotHeight = focus.pivotHeight ?? PIVOT_HEIGHT;
    pivot.set(focus.position.x, focus.position.y + pivotHeight, focus.position.z);
    pivotUsed.lerpVectors(blendFrom, pivot, eased);
    distance += ((focus.cameraDistance ?? CAMERA_DISTANCE) - distance) * (1 - Math.exp(-DISTANCE_LAMBDA * dt));

    const cosPitch = Math.cos(rig.pitch);
    offset.set(
      Math.sin(rig.yaw) * cosPitch,
      Math.sin(rig.pitch),
      Math.cos(rig.yaw) * cosPitch,
    );

    let pullDistance = distance * PULL_IN_STEPS[PULL_IN_STEPS.length - 1];
    for (const fraction of PULL_IN_STEPS) {
      const scaled = distance * fraction;
      const testX = pivotUsed.x + offset.x * scaled;
      const testZ = pivotUsed.z + offset.z * scaled;
      const testY = pivotUsed.y + offset.y * scaled;
      if (testY > MIN_CAMERA_HEIGHT && !collision.hasCollision(testX, testZ, 0.35)) {
        pullDistance = scaled;
        break;
      }
    }

    camera.position.set(
      pivotUsed.x + offset.x * pullDistance,
      Math.max(pivotUsed.y + offset.y * pullDistance, MIN_CAMERA_HEIGHT),
      pivotUsed.z + offset.z * pullDistance,
    );
    camera.lookAt(pivotUsed);

    // Impact shake: a brief positional jitter that decays away.
    if (shake > 0.001) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake * 0.6;
      camera.position.z += (Math.random() - 0.5) * shake;
      shake *= Math.exp(-SHAKE_DECAY * dt);
    }
  }

  /**
   * Kick the camera — called on hard car impacts.
   * @param {number} amount Shake strength in world units.
   */
  function addShake(amount) {
    shake = Math.min(MAX_SHAKE, shake + amount);
  }

  return {
    getYaw: () => rig.yaw,
    update,
    addShake,
  };
}
