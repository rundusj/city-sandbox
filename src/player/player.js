import * as THREE from 'three';
import { createCharacter, animateWalk, STRIDE_RATE } from './character.js';
import { ASHLEY_ORANGE } from '../ui/palette.js';

const WALK_SPEED = 6;
const SPRINT_SPEED = 11;
const MOVE_SMOOTHING = 10;
const TURN_SMOOTHING = 12;
const PLAYER_RADIUS = 0.5;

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
 * Create the on-foot player: mesh, movement state and per-frame update.
 * The player only touches the world through the explicit context handed to
 * {@link player.update} — no direct references to camera or sky internals.
 * @param {THREE.Scene} scene Scene to add the character to.
 * @param {{spawnPoint: THREE.Vector3, worldBounds: {minX:number, maxX:number, minZ:number, maxZ:number}}} world City-provided spawn and bounds.
 * @returns {{
 *   state: {position: THREE.Vector3, yaw: number, speed: number, isSprinting: boolean},
 *   update: (dt:number, input:Object, world:Object, cameraYaw:number) => void,
 * }} Player handle.
 */
export function createPlayer(scene, world) {
  // The Ashley delivery uniform — one options set of the shared character
  // factory: dark navy work jacket, orange company cap, plus the shared
  // face upgrades (white+pupil eyes, eyebrows, big grin) on the same look.
  const { group, parts } = createCharacter({
    skinColor: 0xdfb08c,
    hairColor: 0x3a2b22,
    capColor: ASHLEY_ORANGE,
    jacketColor: 0x1f2733,
    pantsColor: 0x33507a,
    shoeColor: 0x22252b,
    smile: 'teeth',
  });
  group.position.copy(world.spawnPoint);
  scene.add(group);

  const state = {
    position: world.spawnPoint.clone(),
    yaw: Math.PI, // facing -Z, toward the plaza
    speed: 0,
    isSprinting: false,
  };

  const velocity = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  let walkPhase = 0;

  /**
   * Advance the player one frame: read input, move with axis-separated
   * collision, turn toward the movement direction and animate the walk cycle.
   * @param {number} dt Frame time in seconds.
   * @param {{keys: Set<string>}} input Input state from createInput.
   * @param {{collision: Object, groundHeightAt: (x:number,z:number)=>number}} worldContext City collision and ground helpers.
   * @param {number} cameraYaw Current camera yaw so movement is camera-relative.
   */
  function update(dt, input, worldContext, cameraYaw) {
    const keys = input.keys;
    const worldBounds = world.worldBounds;
    const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0)
      - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
      - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);

    let targetSpeed = 0;
    if (forward !== 0 || strafe !== 0) {
      const sinYaw = Math.sin(cameraYaw);
      const cosYaw = Math.cos(cameraYaw);
      // Camera-relative basis: camera looks along (-sinYaw, -cosYaw).
      moveDir.set(
        -sinYaw * forward + cosYaw * strafe,
        0,
        -cosYaw * forward - sinYaw * strafe,
      ).normalize();
      state.isSprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
      targetSpeed = state.isSprinting ? SPRINT_SPEED : WALK_SPEED;
    } else {
      moveDir.set(0, 0, 0);
      state.isSprinting = false;
    }

    const smoothing = 1 - Math.exp(-MOVE_SMOOTHING * dt);
    velocity.x += (moveDir.x * targetSpeed - velocity.x) * smoothing;
    velocity.z += (moveDir.z * targetSpeed - velocity.z) * smoothing;

    // Axis-separated movement lets the player slide along walls.
    const stepX = state.position.x + velocity.x * dt;
    if (!worldContext.collision.hasCollision(stepX, state.position.z, PLAYER_RADIUS)) {
      state.position.x = stepX;
    } else {
      velocity.x = 0;
    }
    const stepZ = state.position.z + velocity.z * dt;
    if (!worldContext.collision.hasCollision(state.position.x, stepZ, PLAYER_RADIUS)) {
      state.position.z = stepZ;
    } else {
      velocity.z = 0;
    }
    state.position.x = THREE.MathUtils.clamp(state.position.x, worldBounds.minX, worldBounds.maxX);
    state.position.z = THREE.MathUtils.clamp(state.position.z, worldBounds.minZ, worldBounds.maxZ);

    state.speed = Math.hypot(velocity.x, velocity.z);
    if (state.speed > 0.15) {
      state.yaw = dampAngle(state.yaw, Math.atan2(velocity.x, velocity.z), TURN_SMOOTHING, dt);
    }

    walkPhase += state.speed * STRIDE_RATE * dt;
    animateWalk(parts, walkPhase, state.speed, dt, WALK_SPEED);

    group.position.set(state.position.x, group.position.y, state.position.z);
    const groundY = worldContext.groundHeightAt(state.position.x, state.position.z);
    group.position.y += (groundY - group.position.y) * Math.min(1, dt * 12);
    group.rotation.y = state.yaw;
  }

  return {
    state,
    update,
    /**
     * Show or hide the character — hidden while the player is driving.
     * @param {boolean} visible Whether the character should render.
     */
    setVisible(visible) {
      group.visible = visible;
    },
    /**
     * Teleport the character to a world position (used when leaving a car).
     * @param {number} x World X.
     * @param {number} z World Z.
     * @param {number} yaw Facing angle in radians.
     * @param {number} groundY Ground height at the new position.
     */
    placeAt(x, z, yaw, groundY) {
      velocity.set(0, 0, 0);
      state.position.set(x, groundY, z);
      state.yaw = yaw;
      state.speed = 0;
      group.position.set(x, groundY, z);
      group.rotation.y = yaw;
    },
  };
}
