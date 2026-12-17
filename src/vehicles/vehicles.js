import * as THREE from 'three';

/** Muted low-poly body colours — one per parked car, in placement order. */
const BODY_COLORS = [
  0x8c3b34, 0x5b6d7f, 0x6b7a4f, 0xb5a48b, 0x3f4448,
  0x93755e, 0x77828f, 0x8d6e63, 0x4e5d6b,
].map((hex) => new THREE.Color(hex));

/** Car dimensions, matching the city's human scale. */
const BODY_WIDTH = 1.9;
const BODY_HEIGHT = 0.6;
const BODY_LENGTH = 4.3;
const CABIN_WIDTH = 1.6;
const CABIN_HEIGHT = 0.55;
const CABIN_LENGTH = 2.05;
const WHEEL_RADIUS = 0.34;
const WHEEL_WIDTH = 0.26;
const WHEEL_HALF_TRACK = 0.84;
const WHEEL_Z_FRONT = 1.35;
const WHEEL_Z_REAR = -1.35;
const GROUND_CLEARANCE = 0.35;
/** Half-extents of the car's solid footprint (the player can't walk into it). */
const HALF_WIDTH = BODY_WIDTH / 2 + 0.06;
const HALF_LENGTH = BODY_LENGTH / 2 + 0.06;
/** Circle radius used when cars push against each other. */
export const CAR_SEPARATION_RADIUS = 1.15;
/** Rammed parked cars slide briefly, then come to rest. */
const UNOCCUPIED_DRAG = 5;
/** Car-to-car bumps faster than this count as an impact (camera shake). */
const IMPACT_MIN_SPEED = 5;
/** Which bays hold cars: two rows of nine bays, staggered for a lived-in lot. */
const BAY_PICKS = [
  { row: 0, bays: [1, 4, 7] },
  { row: 1, bays: [0, 2, 3, 5, 6, 8] },
];
/** How fast cars settle onto ground level (sidewalk vs road height). */
const GROUND_LERP = 12;

const TIRE_COLOR = 0x1d2024;
const GLASS_COLOR = 0x27394a;
const TRIM_COLOR = 0x2f3338;
const HEADLIGHT_COLOR = 0xd8d2a8;
const TAILLIGHT_COLOR = 0x8a2f26;

/**
 * Build one low-poly car: body, glass cabin with a body-coloured roof plate,
 * bumpers, lights and four wheels — the front pair mounted on steering
 * pivots. The model faces +Z, so `group.rotation.y = yaw` aims the nose.
 * @param {THREE.Color} color Body colour.
 * @param {THREE.BufferGeometry} wheelGeometry Shared wheel geometry.
 * @param {Record<string, THREE.MeshLambertMaterial>} shared Materials shared by every car.
 * @returns {{group: THREE.Group, wheels: THREE.Mesh[], frontPivots: THREE.Group[]}} Car visuals.
 */
function buildCar(color, wheelGeometry, shared) {
  const group = new THREE.Group();
  const body = new THREE.MeshLambertMaterial({ color });
  const add = (geometry, material, x, y, z, parent = group) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const bodyY = GROUND_CLEARANCE + BODY_HEIGHT / 2;
  add(new THREE.BoxGeometry(BODY_WIDTH, BODY_HEIGHT, BODY_LENGTH), body, 0, bodyY, 0);
  const cabinY = GROUND_CLEARANCE + BODY_HEIGHT + CABIN_HEIGHT / 2;
  add(new THREE.BoxGeometry(CABIN_WIDTH, CABIN_HEIGHT, CABIN_LENGTH), shared.glass, 0, cabinY, -0.15);
  add(
    new THREE.BoxGeometry(CABIN_WIDTH + 0.06, 0.07, CABIN_LENGTH + 0.06),
    body, 0, cabinY + CABIN_HEIGHT / 2, -0.15,
  );
  add(new THREE.BoxGeometry(BODY_WIDTH + 0.08, 0.24, 0.3), shared.trim, 0, 0.42, BODY_LENGTH / 2 - 0.12);
  add(new THREE.BoxGeometry(BODY_WIDTH + 0.08, 0.24, 0.3), shared.trim, 0, 0.42, -(BODY_LENGTH / 2 - 0.12));
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.36, 0.16, 0.08), shared.headlight, side * 0.58, bodyY, BODY_LENGTH / 2 + 0.02);
    add(new THREE.BoxGeometry(0.36, 0.16, 0.08), shared.taillight, side * 0.58, bodyY, -(BODY_LENGTH / 2 + 0.02));
  }

  const wheels = [];
  const frontPivots = [];
  for (const side of [-1, 1]) {
    wheels.push(add(wheelGeometry, shared.tire, side * WHEEL_HALF_TRACK, WHEEL_RADIUS, WHEEL_Z_REAR));
    const pivot = new THREE.Group();
    pivot.position.set(side * WHEEL_HALF_TRACK, WHEEL_RADIUS, WHEEL_Z_FRONT);
    group.add(pivot);
    wheels.push(add(wheelGeometry, shared.tire, 0, 0, 0, pivot));
    frontPivots.push(pivot);
  }
  return { group, wheels, frontPivots };
}

/**
 * The parked-car fleet: procedural low-poly cars placed in the parking lot's
 * bays, plus the shared car state (position, yaw, speed, velocity) the
 * driving model and the camera read. The fleet knows nothing about the
 * player or the input system — main.js routes those in explicitly.
 * @param {THREE.Scene} scene Scene to add the cars to.
 * @param {{
 *   parkingRows: Array<Array<{x: number, z: number, yaw: number}>>,
 *   groundHeightAt: (x: number, z: number) => number,
 *   collision: {hasCollision: (x: number, z: number, radius?: number) => boolean},
 * }} options City-provided bay positions, ground heights and static collision.
 * @returns {{
 *   cars: Array<{group: THREE.Group, wheels: THREE.Mesh[], frontPivots: THREE.Group[], state: Object}>,
 *   update: (dt: number) => void,
 *   findNearest: (position: THREE.Vector3, maxDistance: number) => Object | null,
 *   getExitSpot: (car: Object) => {x: number, z: number, yaw: number},
 *   hasCollision: (x: number, z: number, radius?: number) => boolean,
 * }} Vehicle system handle.
 */
export function createVehicles(scene, options) {
  const { parkingRows, groundHeightAt, collision } = options;

  const wheelGeometry = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 9);
  wheelGeometry.rotateZ(-Math.PI / 2);
  const shared = {
    tire: new THREE.MeshLambertMaterial({ color: TIRE_COLOR }),
    glass: new THREE.MeshLambertMaterial({ color: GLASS_COLOR }),
    trim: new THREE.MeshLambertMaterial({ color: TRIM_COLOR }),
    headlight: new THREE.MeshLambertMaterial({ color: HEADLIGHT_COLOR }),
    taillight: new THREE.MeshLambertMaterial({ color: TAILLIGHT_COLOR }),
  };

  /** @type {Array<{group: THREE.Group, wheels: THREE.Mesh[], frontPivots: THREE.Group[], state: Object}>} */
  const cars = [];
  let colorIndex = 0;
  for (const { row, bays } of BAY_PICKS) {
    for (const bay of bays) {
      const spot = parkingRows[row][bay];
      const visuals = buildCar(BODY_COLORS[colorIndex++ % BODY_COLORS.length], wheelGeometry, shared);
      const state = {
        position: new THREE.Vector3(spot.x, groundHeightAt(spot.x, spot.z), spot.z),
        yaw: spot.yaw,
        /** Signed forward speed; negative while reversing. */
        speed: 0,
        /** Front wheel angle in radians (positive = turning left). */
        steer: 0,
        velocity: new THREE.Vector3(),
        occupied: false,
        /** Strongest impact speed since the frame began, consumed by main.js. */
        impact: 0,
      };
      visuals.group.position.copy(state.position);
      visuals.group.rotation.y = state.yaw;
      scene.add(visuals.group);
      cars.push({ ...visuals, state });
    }
  }

  /**
   * Push overlapping cars apart (simple circle separation) and damp the
   * closing speed so bumps feel solid instead of grinding. Fast bumps are
   * recorded as impacts for the camera shake.
   */
  function separateCars() {
    const minDist = CAR_SEPARATION_RADIUS * 2;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i].state;
        const b = cars[j].state;
        const dx = a.position.x - b.position.x;
        const dz = a.position.z - b.position.z;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minDist * minDist || distSq === 0) continue;
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const push = (minDist - dist) / 2;
        a.position.x += nx * push;
        a.position.z += nz * push;
        b.position.x -= nx * push;
        b.position.z -= nz * push;
        const closing = (a.velocity.x - b.velocity.x) * nx + (a.velocity.z - b.velocity.z) * nz;
        if (closing < 0) {
          const impulse = -closing / 2;
          a.velocity.x += nx * impulse;
          a.velocity.z += nz * impulse;
          b.velocity.x -= nx * impulse;
          b.velocity.z -= nz * impulse;
          if (-closing > IMPACT_MIN_SPEED) {
            a.impact = Math.max(a.impact, -closing);
            b.impact = Math.max(b.impact, -closing);
          }
        }
      }
    }
  }

  /**
   * Advance the fleet one frame: car-to-car separation, ground settling and
   * wheel visuals. Only the driven car (if any) has live velocity; parked
   * cars that got nudged briefly slide and then rest where they ended up.
   * @param {number} dt Frame time in seconds.
   */
  function update(dt) {
    separateCars();
    for (const car of cars) {
      const s = car.state;
      if (!s.occupied) {
        const drag = Math.exp(-UNOCCUPIED_DRAG * dt);
        s.velocity.multiplyScalar(drag);
        const fx = Math.sin(s.yaw);
        const fz = Math.cos(s.yaw);
        s.speed = s.velocity.x * fx + s.velocity.z * fz;
        s.steer *= drag;
      }
      const groundY = groundHeightAt(s.position.x, s.position.z);
      s.position.y += (groundY - s.position.y) * Math.min(1, dt * GROUND_LERP);
      car.group.position.copy(s.position);
      car.group.rotation.y = s.yaw;
      const spin = (s.speed / WHEEL_RADIUS) * dt;
      for (const wheel of car.wheels) wheel.rotation.x += spin;
      for (const pivot of car.frontPivots) pivot.rotation.y = s.steer;
    }
  }

  /**
   * Nearest car to a world position within a radius.
   * @param {THREE.Vector3} position Point to search from (XZ is used).
   * @param {number} maxDistance Largest distance that still counts.
   * @returns {Object | null} The closest car, or null when none is in range.
   */
  function findNearest(position, maxDistance) {
    let best = null;
    let bestSq = maxDistance * maxDistance;
    for (const car of cars) {
      const dx = car.state.position.x - position.x;
      const dz = car.state.position.z - position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < bestSq) {
        bestSq = distSq;
        best = car;
      }
    }
    return best;
  }

  /**
   * A safe spot to stand after leaving the car: beside the driver's door
   * when free, otherwise the other side, behind or in front of the car.
   * @param {Object} car The car being left.
   * @returns {{x: number, z: number, yaw: number}} Exit position and facing.
   */
  function getExitSpot(car) {
    const s = car.state;
    const cos = Math.cos(s.yaw);
    const sin = Math.sin(s.yaw);
    // Local directions: car nose is +Z, its left side is +X before rotation.
    const candidates = [
      { dx: cos * 1.8, dz: -sin * 1.8, yaw: s.yaw + Math.PI / 2 },   // left of the car
      { dx: -cos * 1.8, dz: sin * 1.8, yaw: s.yaw - Math.PI / 2 },   // right of the car
      { dx: -sin * 3.1, dz: -cos * 3.1, yaw: s.yaw + Math.PI },      // behind the car
      { dx: sin * 3.1, dz: cos * 3.1, yaw: s.yaw },                  // in front of the car
    ];
    for (const c of candidates) {
      const x = s.position.x + c.dx;
      const z = s.position.z + c.dz;
      if (!collision.hasCollision(x, z, 0.5) && !hasCollision(x, z, 0.45)) {
        return { x, z, yaw: c.yaw };
      }
    }
    return { x: s.position.x + candidates[0].dx, z: s.position.z + candidates[0].dz, yaw: candidates[0].yaw };
  }

  /**
   * Whether a circle at (x, z) overlaps any car, tested against each car's
   * rotated rectangle footprint so the player can brush along the bodywork.
   * @param {number} x World X.
   * @param {number} z World Z.
   * @param {number} [radius] Circle radius.
   * @returns {boolean} True when the circle touches a car.
   */
  function hasCollision(x, z, radius = 0.5) {
    for (const car of cars) {
      const s = car.state;
      const dx = x - s.position.x;
      const dz = z - s.position.z;
      // Cheap bail-out before the exact rotated-rectangle test.
      const reach = HALF_LENGTH + radius;
      if (dx * dx + dz * dz > reach * reach) continue;
      const cos = Math.cos(s.yaw);
      const sin = Math.sin(s.yaw);
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      const px = Math.min(Math.max(localX, -HALF_WIDTH), HALF_WIDTH);
      const pz = Math.min(Math.max(localZ, -HALF_LENGTH), HALF_LENGTH);
      const ox = localX - px;
      const oz = localZ - pz;
      if (ox * ox + oz * oz < radius * radius) return true;
    }
    return false;
  }

  return { cars, update, findNearest, getExitSpot, hasCollision };
}
