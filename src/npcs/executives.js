import { createCharacter, animateWalk, STRIDE_RATE } from '../player/character.js';

/** The patroller's stately executive pace — well below the player's jog. */
const PATROL_SPEED = 1.5;
/** Half-length of the patrol beat along the front sidewalk (±6 units). */
const PATROL_HALF_LENGTH = 6;
/** How firmly the patroller swings round at the ends of his beat. */
const PATROL_TURN_RATE = 5;
/** Idle-breathing rate and depth — a tiny torso sine, per standing exec. */
const BREATH_RATE = 1.7;
const BREATH_DEPTH = 0.02;
/** Distance at which an executive notices the player and turns to watch. */
const WATCH_RADIUS = 14;
/** How firmly an executive turns to watch the player (and eases back). */
const WATCH_TURN_RATE = 3.5;
/** How far the store building reaches from its centre along each axis. */
const STORE_HALF_WIDTH = 11;
const STORE_HALF_DEPTH = 7;
/** City block pitch (36-unit block + 10-unit road): the parking lot sits
 * exactly one pitch west of the HomeStore block, at the same Z. */
const LOT_BLOCK_PITCH = 46;

/**
 * How the five visiting caricatures are dressed. Purely visual factory
 * options — no names, just the look: two dark suits with the orange lapel
 * pin, a bald chairman in blue, a receding director in charcoal, a
 * silver-haired founder in a blazer with an open collar, and a sandy-haired
 * operator in a near-black blazer over a plain black shirt.
 */
const CLOSER = {
  hairColor: 0x3a2b22,
  goateeColor: 0x2a2019,
  jacketColor: 0x1f2733,
  pantsColor: 0x1f2733,
  shirtColor: 0xf2f2f0,
  tieColor: 0x4a6fa5,
  tiePatternColor: 0x7fa3cf,
  pinColor: 0xf07818,
};
const CHAIRMAN = {
  hairColor: null, // clean-shaven bald head — no hair box at all
  jacketColor: 0x33507a,
  pantsColor: 0x33507a,
  shirtColor: 0xf2f2f0,
  tieColor: 0x7a2230,
  tiePatternColor: 0x9c4152,
  pinColor: 0xf07818,
};
const DIRECTOR = {
  hairColor: 0x8a6a48,
  recedingHairline: true,
  jacketColor: 0x3a3d44,
  pantsColor: 0x3a3d44,
  shirtColor: 0xf2f2f0,
  tieColor: 0x6e3444,
};
const FOUNDER = {
  hairColor: 0xd8d8dc,
  jacketColor: 0x2f5288,
  pantsColor: 0x5a5f66,
  shirtColor: 0x9fc4e8, // open-collar light-blue shirt — deliberately no tie
  shoeColor: 0x4a3324,
};
const OPERATOR = {
  hairColor: 0xbfae90, // sandy, going grey-blond, and thinning at the temples
  recedingHairline: true,
  goateeColor: 0x96826d, // trimmed light-brown-and-grey beard, goatee included
  beardColor: 0x96826d,
  jacketColor: 0x2e3036, // near-black charcoal, darker than the founder's blue
  pantsColor: 0x2e3036,
  shirtColor: 0x141414, // plain black open-collar shirt — no tie, no pin
};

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
 * The Ashley leadership's surprise store visit: five blocky caricatures of
 * company executives posted around the HomeStore — two conferring beside
 * the main entrance, one inspecting the fleet out on the parking lot's east
 * edge (directly on the walk route from the spawn), one watching the
 * loading dock from beside the pad, one pacing the front sidewalk. Purely
 * decorative: no collision boxes, no names, no interaction, and nobody
 * standing where the truck drives.
 * @param {Object} scene three.js scene to add the executives to.
 * @param {{store: {position: {x: number, z: number}}, groundHeightAt: (x:number, z:number) => number}} storeInfo
 *   The HomeStore handle (its position at the block centre) and the city's
 *   ground-height helper.
 * @returns {{update: (dt: number, playerPosition?: {x: number, z: number} | null) => void}}
 *   Per-frame executive update; pass the watched character's position (the
 *   player on foot, the driven vehicle while driving) or null.
 */
export function createExecutives(scene, storeInfo) {
  const { store, groundHeightAt } = storeInfo;
  const cx = store.position.x;
  const cz = store.position.z;
  const frontZ = cz + STORE_HALF_DEPTH;
  const dockWallX = cx - STORE_HALF_WIDTH; // west wall, where the dock door is

  const execs = [];
  let breathClock = 0;

  /**
   * Place one executive on the ground facing a direction. The spawn facing
   * is remembered as the exec's default, so he can ease back to it after
   * watching the player.
   * @param {Object} appearance Character-factory options for this caricature.
   * @param {number} x World X.
   * @param {number} z World Z.
   * @param {number} yaw Facing angle in radians.
   * @returns {{group: Object, parts: Object<string, Object>,
   *   yaw: number, defaultYaw: number, breathOffset: number, mode: string}}
   *   Executive handle.
   */
  const spawnExecutive = (appearance, x, z, yaw) => {
    const { group, parts } = createCharacter(appearance);
    group.position.set(x, groundHeightAt(x, z), z);
    group.rotation.y = yaw;
    scene.add(group);
    const exec = {
      group, parts, yaw, defaultYaw: yaw,
      breathOffset: execs.length * 1.9, mode: 'idle',
    };
    execs.push(exec);
    return exec;
  };

  /**
   * Yaw that turns a character at one point to face another point.
   * @param {number} fromX Character's X.
   * @param {number} fromZ Character's Z.
   * @param {number} toX Target X.
   * @param {number} toZ Target Z.
   * @returns {number} Facing yaw in radians.
   */
  const faceYaw = (fromX, fromZ, toX, toZ) => Math.atan2(toX - fromX, toZ - fromZ);

  // Two leaders conferring on the front apron beside the entrance doors,
  // slightly angled toward each other. Both wear the orange lapel pin.
  const closer = spawnExecutive(
    CLOSER, cx - 2.1, frontZ + 2.1,
    faceYaw(cx - 2.1, frontZ + 2.1, cx + 2.6, frontZ + 1.9),
  );
  const chairman = spawnExecutive(
    CHAIRMAN, cx + 2.6, frontZ + 1.9,
    faceYaw(cx + 2.6, frontZ + 1.9, cx - 2.1, frontZ + 2.1),
  );

  // The Operator out on the parking lot's east edge — an executive walking
  // the lot, inspecting the fleet. The lot block sits one block pitch west
  // of the store block; its bay markings stop 12.2 units from the lot centre
  // and the sidewalk kerb starts 15 out, so x = +14 lands him on open apron
  // just east of the bays, and z = +8 keeps him south of the +Z bay row.
  // He faces west toward the parked cars, straight onto the walk route
  // between the spawn sidewalk and the store doors — well south of the
  // truck's westward path out of the dock.
  spawnExecutive(OPERATOR, cx - LOT_BLOCK_PITCH + 14, cz + 8, -Math.PI / 2);

  // The director at the loading dock: on the sidewalk west of the pad
  // (never on it, clear of the parked truck), watching the dock operations.
  spawnExecutive(DIRECTOR, dockWallX - 5.7, cz + 3.4, faceYaw(dockWallX - 5.7, cz + 3.4, dockWallX, cz));

  // The founder patrols the front sidewalk — the one executive in motion.
  const patroller = spawnExecutive(FOUNDER, cx, cz + 16.5, Math.PI / 2);
  patroller.mode = 'patrol';
  patroller.startX = cx;
  patroller.x = cx;
  patroller.direction = 1;
  patroller.walkPhase = 0;

  /**
   * Advance the patroller one frame: pace along his beat, swing round at
   * the ends, and drive the shared walk-cycle limbs at his stately pace.
   * While a player is near he keeps walking but glances over — the yaw
   * blends toward them while the stride continues — and eases back to the
   * travel facing once they move out of range. Watching never moves his
   * feet: the beat position advances exactly as before.
   * @param {{group: Object, parts: Object<string, Object>,
   *   x: number, startX: number, direction: number, yaw: number, walkPhase: number}} exec The patroller.
   * @param {number} dt Frame time in seconds.
   * @param {{x: number, z: number} | null} playerPosition Watched position, or null.
   * @returns {void}
   */
  function updatePatroller(exec, dt, playerPosition) {
    exec.x += exec.direction * PATROL_SPEED * dt;
    if (exec.direction > 0 && exec.x >= exec.startX + PATROL_HALF_LENGTH) {
      exec.x = exec.startX + PATROL_HALF_LENGTH;
      exec.direction = -1;
    } else if (exec.direction < 0 && exec.x <= exec.startX - PATROL_HALF_LENGTH) {
      exec.x = exec.startX - PATROL_HALF_LENGTH;
      exec.direction = 1;
    }
    let targetYaw = exec.direction > 0 ? Math.PI / 2 : -Math.PI / 2;
    let turnRate = PATROL_TURN_RATE;
    if (playerPosition && Math.hypot(
      playerPosition.x - exec.x,
      playerPosition.z - exec.group.position.z,
    ) <= WATCH_RADIUS) {
      targetYaw = faceYaw(exec.x, exec.group.position.z, playerPosition.x, playerPosition.z);
      turnRate = WATCH_TURN_RATE;
    }
    exec.yaw = dampAngle(exec.yaw, targetYaw, turnRate, dt);
    exec.walkPhase += PATROL_SPEED * STRIDE_RATE * dt;
    animateWalk(exec.parts, exec.walkPhase, PATROL_SPEED, dt, PATROL_SPEED);
    exec.group.position.x = exec.x;
    exec.group.rotation.y = exec.yaw;
  }

  /**
   * Turn one standing executive toward the player when they come close, and
   * ease back to his spawn facing when they wander off. The dampAngle
   * shortest-arc keeps this a natural head-and-shoulders turn — never a
   * full spin — and only the yaw ever changes: the body stays planted.
   * @param {{group: Object, yaw: number, defaultYaw: number}} exec A standing executive.
   * @param {number} dt Frame time in seconds.
   * @param {{x: number, z: number} | null} playerPosition Watched position, or null.
   * @returns {void}
   */
  function updateWatcher(exec, dt, playerPosition) {
    const watching = playerPosition !== null
      && Math.hypot(
        playerPosition.x - exec.group.position.x,
        playerPosition.z - exec.group.position.z,
      ) <= WATCH_RADIUS;
    const targetYaw = watching
      ? faceYaw(exec.group.position.x, exec.group.position.z, playerPosition.x, playerPosition.z)
      : exec.defaultYaw;
    exec.yaw = dampAngle(exec.yaw, targetYaw, WATCH_TURN_RATE, dt);
    exec.group.rotation.y = exec.yaw;
  }

  /**
   * Advance every executive one frame: the patroller walks his beat, the
   * standers breathe in place (a tiny torso sine, out of phase with each
   * other so they never bob in unison) and turn to watch the player while
   * they are near.
   * @param {number} dt Frame time in seconds.
   * @param {{x: number, z: number} | null} [playerPosition] The watched
   *   character's world position this frame — the player on foot, or the
   *   vehicle being driven — as a plain {x, z}, or null for nobody.
   */
  function update(dt, playerPosition = null) {
    for (const exec of execs) {
      if (exec.mode === 'patrol') {
        updatePatroller(exec, dt, playerPosition);
      } else {
        exec.parts.body.position.y = Math.sin(breathClock * BREATH_RATE + exec.breathOffset) * BREATH_DEPTH;
        updateWatcher(exec, dt, playerPosition);
      }
    }
    breathClock += dt;
  }

  return { update };
}
