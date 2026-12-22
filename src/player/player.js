import * as THREE from 'three';

const WALK_SPEED = 6;
const SPRINT_SPEED = 11;
const MOVE_SMOOTHING = 10;
const TURN_SMOOTHING = 12;
const PLAYER_RADIUS = 0.5;
/** Walk-cycle phase advanced per metre travelled. */
const STRIDE_RATE = 1.55;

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
 * Assemble a simple boxy low-poly character facing +Z, with pivots arranged
 * so limbs rotate from shoulders and hips.
 * @returns {{group: THREE.Group, parts: Object<string, THREE.Object3D>}} Character root and animatable parts.
 */
function buildCharacter() {
  // Ashley delivery uniform: dark navy work jacket, yellow company cap.
  const jacket = new THREE.MeshLambertMaterial({ color: 0x1f2733 });
  const cap = new THREE.MeshLambertMaterial({ color: 0xf6be00 });
  const pants = new THREE.MeshLambertMaterial({ color: 0x33507a });
  const skin = new THREE.MeshLambertMaterial({ color: 0xdfb08c });
  const hair = new THREE.MeshLambertMaterial({ color: 0x3a2b22 });
  const shoes = new THREE.MeshLambertMaterial({ color: 0x22252b });

  const group = new THREE.Group();
  const body = new THREE.Group();
  const parts = { body };

  const addPart = (parent, geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  addPart(body, new THREE.BoxGeometry(0.74, 0.9, 0.42), jacket, 0, 1.35, 0);
  addPart(body, new THREE.BoxGeometry(0.48, 0.48, 0.48), skin, 0, 2.09, 0);
  addPart(body, new THREE.BoxGeometry(0.52, 0.16, 0.52), hair, 0, 2.37, 0);
  addPart(body, new THREE.BoxGeometry(0.56, 0.13, 0.56), cap, 0, 2.51, 0);
  addPart(body, new THREE.BoxGeometry(0.5, 0.05, 0.2), cap, 0, 2.47, 0.36);

  for (const side of [-1, 1]) {
    const armGeometry = new THREE.BoxGeometry(0.22, 0.76, 0.22);
    armGeometry.translate(0, -0.38, 0);
    parts[side < 0 ? 'leftArm' : 'rightArm'] = addPart(body, armGeometry, jacket, side * 0.48, 1.68, 0);

    const legGeometry = new THREE.BoxGeometry(0.26, 0.92, 0.26);
    legGeometry.translate(0, -0.46, 0);
    const leg = addPart(group, legGeometry, pants, side * 0.18, 0.92, 0);
    addPart(leg, new THREE.BoxGeometry(0.3, 0.12, 0.44), shoes, 0, -0.9, 0.06);
    parts[side < 0 ? 'leftLeg' : 'rightLeg'] = leg;
  }

  group.add(body);
  return { group, parts };
}

/**
 * Animate the walk cycle: limbs swing with stride, the body bobs slightly,
 * and everything relaxes back to rest when the player stops.
 * @param {Object<string, THREE.Object3D>} parts Animatable parts.
 * @param {number} phase Walk-cycle phase in radians.
 * @param {number} speed Current horizontal speed.
 * @param {number} dt Frame time in seconds.
 */
function animateCharacter(parts, phase, speed, dt) {
  const swing = Math.min(speed / WALK_SPEED, 1.5);
  const relax = Math.max(0, 1 - dt * 10);
  if (swing < 0.05) {
    for (const key of ['leftLeg', 'rightLeg', 'leftArm', 'rightArm']) {
      parts[key].rotation.x *= relax;
    }
    parts.body.position.y *= relax;
    return;
  }
  const amplitude = Math.min(swing, 1);
  const s = Math.sin(phase);
  parts.leftLeg.rotation.x = s * 0.62 * amplitude;
  parts.rightLeg.rotation.x = -s * 0.62 * amplitude;
  parts.leftArm.rotation.x = -s * 0.5 * amplitude;
  parts.rightArm.rotation.x = s * 0.5 * amplitude;
  parts.body.position.y = Math.abs(Math.cos(phase)) * 0.08 * amplitude;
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
  const { group, parts } = buildCharacter();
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
    animateCharacter(parts, walkPhase, state.speed, dt);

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
