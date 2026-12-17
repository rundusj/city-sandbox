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

/**
 * Third-person orbit camera: orbits the player on mouse movement, keeps a
 * fixed distance, and pulls itself in when a building would block the view.
 * @param {THREE.PerspectiveCamera} camera Camera to drive.
 * @param {{consumeMouseDelta: () => {dx:number, dy:number}}} input Input handle for mouse deltas.
 * @param {{hasCollision: (x:number, z:number, radius:number) => boolean}} collision City collision grid.
 * @returns {{
 *   getYaw: () => number,
 *   update: (playerState:{position: THREE.Vector3}) => void,
 * }} Camera rig handle.
 */
export function createOrbitCamera(camera, input, collision) {
  const rig = { yaw: 0, pitch: 0.34 };
  const pivot = new THREE.Vector3();
  const offset = new THREE.Vector3();

  /**
   * Re-position the camera for this frame.
   * @param {{position: THREE.Vector3}} playerState Player position to orbit.
   */
  function update(playerState) {
    const { dx, dy } = input.consumeMouseDelta();
    rig.yaw -= dx * YAW_SENSITIVITY;
    rig.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, rig.pitch + dy * PITCH_SENSITIVITY));

    pivot.set(playerState.position.x, playerState.position.y + PIVOT_HEIGHT, playerState.position.z);
    const cosPitch = Math.cos(rig.pitch);
    offset.set(
      Math.sin(rig.yaw) * cosPitch,
      Math.sin(rig.pitch),
      Math.cos(rig.yaw) * cosPitch,
    );

    let distance = CAMERA_DISTANCE * PULL_IN_STEPS[PULL_IN_STEPS.length - 1];
    for (const fraction of PULL_IN_STEPS) {
      const scaled = CAMERA_DISTANCE * fraction;
      const testX = pivot.x + offset.x * scaled;
      const testZ = pivot.z + offset.z * scaled;
      const testY = pivot.y + offset.y * scaled;
      if (testY > MIN_CAMERA_HEIGHT && !collision.hasCollision(testX, testZ, 0.35)) {
        distance = scaled;
        break;
      }
    }

    camera.position.set(
      pivot.x + offset.x * distance,
      Math.max(pivot.y + offset.y * distance, MIN_CAMERA_HEIGHT),
      pivot.z + offset.z * distance,
    );
    camera.lookAt(pivot);
  }

  return {
    getYaw: () => rig.yaw,
    update,
  };
}
