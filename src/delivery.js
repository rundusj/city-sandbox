import * as THREE from 'three';
import { buildFurniture, FURNITURE_TYPES } from './furniture.js';
import { TRUCK_BED } from './vehicles/truck.js';
import { ASHLEY_ORANGE } from './ui/palette.js';

/**
 * The delivery loop (milestone 3b) — an independent system that turns the
 * Ashley truck into the game's core fantasy: load three pieces at the
 * HomeStore's loading dock, follow the beacon to a marked home, deliver one
 * piece per stop, return for the next load, forever.
 *
 * The system owns its state machine, its beacons (truck-finder and delivery
 * target) and the furniture meshes (in the bed and left at doorsteps). It
 * reaches into nothing: every frame main.js feeds it explicit inputs — the
 * control mode, which vehicle is driven, the E key's edge, the frame time —
 * and gets back explicit outputs (the contextual E prompt and whether this
 * frame's E press was consumed by a delivery action). Banner text and the
 * delivery counter go out through the HUD handle it was given.
 */

/** Seed base for the per-load home-selection RNG (mulberry32): completed
 * load N draws its homes from seed DELIVERY_SEED + N, so a reload replays
 * the same route. */
export const DELIVERY_SEED = 20261222;

/** Machine phases — these double as keys into the HUD's OBJECTIVES map. */
export const DELIVERY_PHASE = Object.freeze({
  /** On foot before the first hire: find and board the truck. */
  SEEK_TRUCK: 'seekTruck',
  /** In the truck with an empty bed: back up to the loading dock. */
  GO_LOAD: 'goLoad',
  /** The ~1.2 s furniture-loading animation is running. */
  LOADING: 'loading',
  /** Delivering to the beaconed home. */
  DELIVER: 'deliver',
  /** The ~0.6 s handoff animation is running. */
  HANDOFF: 'handoff',
  /** Bed empty after a full load: come back for more. */
  RETURN: 'return',
  /** Banner-only keys for suspended periods (not machine phases). */
  WALK_BACK: 'walkBack',
  NOT_TRUCK: 'notTruck',
});

/** Seconds the furniture load takes once E is pressed at the dock. */
const LOAD_SECONDS = 1.2;
/** Seconds a doorstep handoff takes once E is pressed at the beacon. */
const HANDOFF_SECONDS = 0.6;
/** Pieces loaded per dock stop (and delivered per load). */
const LOAD_PIECES = 3;
/** |speed| below this counts as stopped for prompts and actions. */
const STOP_SPEED = 0.6;
/** |speed| above this mid-action cancels it (no drive-by deliveries). */
const CANCEL_SPEED = 1.2;
/** Stopped within this of the dock marker → E loads furniture. */
const DOCK_RADIUS = 4.5;
/** Drifting past this mid-load cancels (hysteresis over DOCK_RADIUS). */
const DOCK_CANCEL_RADIUS = 5.5;
/** Stopped within this of the delivery beacon → E delivers a piece. */
const HOME_RADIUS = 4;
/** Drifting past this mid-handoff cancels. */
const HOME_CANCEL_RADIUS = 5;
/** Beacon pillar shape: translucent Ashley orange. Kept slender because
 * doorstep alleys leave only ~0.9 of clearance (a fat pillar clips into the
 * flanking walls) and tall enough to top the city's 42-unit towers. */
const BEACON_RADIUS = 0.75;
const BEACON_HEIGHT = 46;
const BEACON_BASE_Y = 0;
/** Seconds for one full beacon pulse (opacity + scale sine). */
const BEACON_PULSE_PERIOD = 2.4;
/** Furniture pops into its slot with a short scale-in, staggered per slot. */
const PIECE_POP_SECONDS = 0.35;
const PIECE_POP_STAGGER = 0.25;
/** Ground height on every regular block (sidewalk level) where doorsteps sit. */
const DOORSTEP_GROUND_Y = 0.12;
/** How far a delivered piece sits out from the wall, along the door's facing. */
const DOORSTEP_SETBACK = 0.35;
/** Doorstep keepsake cap: beyond the newest 24 delivered pieces the oldest
 * groups are removed from the scene and disposed, so an endless shift cannot
 * accumulate shadow-casting meshes without bound. */
const DOORSTEP_KEEP = 24;

/**
 * Deterministic pseudo-random number generator (mulberry32) — the same
 * generator the city builder uses, kept local so the delivery route's
 * sequence is owned here and reproducible across reloads.
 * @param {number} seed Initial seed.
 * @returns {() => number} Function producing values in [0, 1).
 */
function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Create the delivery system.
 * @param {THREE.Scene} scene Scene to add the beacon to.
 * @param {{
 *   dockMarker: THREE.Vector3,
 *   homes: Array<{x: number, z: number, facingYaw: number}>,
 *   truck: {group: THREE.Group, state: Object},
 *   hud: {setObjective: (key: string) => void,
 *         setObjectiveDistance: (meters: number) => void,
 *         setDeliveries: (count: number) => void},
 * }} options The dock marker, the city's delivery homes, the truck entry
 *   from createVehicles (pieces are parented to its group) and the HUD.
 * @returns {{
 *   update: (input: {
 *     dt: number,
 *     mode: 'walk' | 'drive',
 *     vehicle: Object | null,
 *     ePressed: boolean,
 *   }) => {phase: string, prompt: string | null, actionTaken: string | null,
 *          target: number},
 *   state: Object,
 *   bed: Array<{type: string, group: THREE.Group, popT: number}>,
 * }} Delivery handle. `state` is the internal machine state and `bed` the
 *   pieces currently aboard — both exposed for verification and automated
 *   staging.
 */
export function createDelivery(scene, options) {
  const { dockMarker, homes, truck, hud } = options;

  const s = {
    phase: DELIVERY_PHASE.SEEK_TRUCK,
    /** Whether the player has ever boarded the truck this session. */
    hired: false,
    /** Seconds left on the active load/handoff animation (0 = none). */
    timer: 0,
    /** Homes index of the active delivery target (−1 = none). */
    target: -1,
    lastTarget: -1,
    /** Pieces delivered this session (the HUD counter). */
    deliveries: 0,
    /** Completed loads; load N's home picks draw from seed
     * DELIVERY_SEED + N, re-seeded in completeLoad before its first pick. */
    loadsDone: 0,
    /** Per-load home-selection RNG. Seeded only when a load completes —
     * nothing draws from it before that, so there is no initial instance. */
    rng: null,
  };

  /** Furniture currently in the bed: {type, group, popT}. */
  const bed = [];
  /** Furniture left at doorsteps — the newest DOORSTEP_KEEP groups; older
   * ones are removed and disposed as new deliveries land. */
  const doorstepPieces = [];

  // One beacon mesh serves both jobs — over the truck while the player is
  // on foot, over the active delivery home while a load is aboard. It only
  // ever exists while something needs finding.
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(BEACON_RADIUS, BEACON_RADIUS, BEACON_HEIGHT, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: ASHLEY_ORANGE,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  beacon.renderOrder = 5;
  beacon.visible = false;
  scene.add(beacon);
  let beaconTime = 0;
  /** Whether the previous frame ran with the player in the Ashley truck —
   * the not-in-truck → in-truck edge re-asserts the banner (see update). */
  let wasInTruck = false;

  /** Flat XZ distance between the truck and a world point, in metres. */
  function truckDistanceTo(x, z) {
    return Math.hypot(truck.state.position.x - x, truck.state.position.z - z);
  }

  /** Total horizontal speed. The stopped/cancel gates read this rather than
   * forward speed so a handbrake slide (lateral motion, ~zero forward speed)
   * never counts as stopped — matching main.js's exit gate. */
  function truckGroundSpeed() {
    return Math.hypot(truck.state.velocity.x, truck.state.velocity.z);
  }

  /**
   * Pick the next delivery home: deterministic per load, never the same
   * home twice in a row.
   */
  function pickNextTarget() {
    // Starvation guard: an empty homes list cannot be indexed — the modulo
    // below would be 0 % 0 = NaN and poison every distance from there. Fall
    // back to the previous valid target index, or −1 ("no target") when
    // there has never been one; the DELIVER branch parks the loop at the
    // dock rather than chase an undefined home.
    if (homes.length === 0) {
      s.target = s.lastTarget >= 0 ? s.lastTarget : -1;
      return;
    }
    let index = Math.floor(s.rng() * homes.length) % homes.length;
    let guard = 0;
    while (index === s.lastTarget && guard++ < homes.length) {
      index = Math.floor(s.rng() * homes.length) % homes.length;
    }
    s.target = index;
    s.lastTarget = index;
  }

  /** Point the HUD banner at a state's static text. */
  function banner(key) {
    hud.setObjective(key);
  }

  /** Show the beacon over a world point (ground level). */
  function showBeaconAt(x, z) {
    beacon.visible = true;
    beacon.position.set(x, BEACON_BASE_Y + BEACON_HEIGHT / 2, z);
  }

  /** Spawn the load's three pieces into the bed slots, staged to pop in. */
  function spawnBedPieces() {
    for (let slot = 0; slot < LOAD_PIECES && slot < TRUCK_BED.slots.length; slot++) {
      const type = FURNITURE_TYPES[(s.loadsDone + slot) % FURNITURE_TYPES.length];
      const group = buildFurniture(type, s.loadsDone * LOAD_PIECES + slot);
      const spot = TRUCK_BED.slots[slot];
      group.position.set(spot.x, TRUCK_BED.floorY, spot.z);
      // Fronts toward the tailgate: the chase camera sits behind the truck,
      // so the player sees each piece's face, not its back.
      group.rotation.y = Math.PI;
      group.scale.setScalar(0.01);
      truck.group.add(group);
      bed.push({ type, group, popT: -slot * PIECE_POP_STAGGER });
    }
    truck.state.bedLoad = bed.length;
  }

  /** Free a furniture group's geometries. The materials are shared across
   * every piece (furniture.js caches them by colour), so only geometries
   * may go — disposing a material would kill every other piece's look. */
  function disposePiece(group) {
    group.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
    });
  }

  /** Remove every bed piece (load cancelled or fully delivered), freeing
   * their geometries; the shared materials stay alive. */
  function clearBed() {
    for (const piece of bed) {
      truck.group.remove(piece.group);
      disposePiece(piece.group);
    }
    bed.length = 0;
    truck.state.bedLoad = 0;
  }

  /** Advance the pop-in scale of freshly loaded pieces. */
  function animateBedPieces(dt) {
    for (const piece of bed) {
      if (piece.popT >= PIECE_POP_SECONDS) continue;
      piece.popT += dt;
      const t = Math.min(1, Math.max(0, piece.popT / PIECE_POP_SECONDS));
      const eased = 1 - (1 - t) * (1 - t) * (1 - t);
      piece.group.scale.setScalar(0.01 + 0.99 * eased);
    }
  }

  /** A load was interrupted — back to waiting at an empty bed. */
  function cancelLoad() {
    s.timer = 0;
    clearBed();
    s.phase = DELIVERY_PHASE.GO_LOAD;
    banner(DELIVERY_PHASE.GO_LOAD);
  }

  /** A handoff was interrupted — still delivering to the same home. */
  function cancelHandoff() {
    s.timer = 0;
    s.phase = DELIVERY_PHASE.DELIVER;
  }

  /** The load animation finished: bed full, pick the first home. */
  function completeLoad() {
    s.timer = 0;
    s.loadsDone += 1;
    s.rng = createRng(DELIVERY_SEED + s.loadsDone);
    pickNextTarget();
    s.phase = DELIVERY_PHASE.DELIVER;
    banner(DELIVERY_PHASE.DELIVER);
  }

  /** The handoff animation finished: one piece lands at the doorstep. */
  function completeHandoff() {
    s.timer = 0;
    const piece = bed.shift();
    truck.group.remove(piece.group);
    truck.state.bedLoad = bed.length;

    const home = homes[s.target];
    const dropX = home.x + Math.sin(home.facingYaw) * DOORSTEP_SETBACK;
    const dropZ = home.z + Math.cos(home.facingYaw) * DOORSTEP_SETBACK;
    piece.group.position.set(dropX, DOORSTEP_GROUND_Y, dropZ);
    piece.group.rotation.y = home.facingYaw;
    piece.group.scale.setScalar(1);
    piece.popT = PIECE_POP_SECONDS;
    scene.add(piece.group);
    doorstepPieces.push(piece);
    // Keep only the newest DOORSTEP_KEEP keepsakes: drop the oldest group(s)
    // from the scene and free their geometries so an endless shift cannot
    // accumulate shadow-casting meshes without bound.
    while (doorstepPieces.length > DOORSTEP_KEEP) {
      const oldest = doorstepPieces.shift();
      scene.remove(oldest.group);
      disposePiece(oldest.group);
    }

    s.deliveries += 1;
    hud.setDeliveries(s.deliveries);
    if (bed.length === 0) {
      s.target = -1;
      s.phase = DELIVERY_PHASE.RETURN;
      banner(DELIVERY_PHASE.RETURN);
    } else {
      pickNextTarget();
      s.phase = DELIVERY_PHASE.DELIVER;
    }
  }

  /**
   * Advance the delivery loop one frame.
   * @param {Object} input Explicit per-frame inputs.
   * @param {number} input.dt Frame time in seconds.
   * @param {'walk'|'drive'} input.mode Current control mode.
   * @param {Object | null} input.vehicle The vehicle being driven, if any.
   * @param {boolean} input.ePressed True on the frame the E key goes down.
   * @returns {{phase: string, prompt: string | null, actionTaken: string | null,
   *     target: number}} Outputs: the contextual E prompt for the hint pill
   *   (null when none), what this frame's E press was spent on ('load',
   *   'deliver' or 'cancel' — null when main.js may spend it on exiting),
   *   and the active target's homes index.
   */
  function update(input) {
    const { dt, mode, vehicle, ePressed } = input;
    const inTruck = mode === 'drive' && vehicle === truck;

    // A suspended period (on foot, or in a borrowed car) rewrites the banner
    // every frame with its walk-back text, while the in-truck path below only
    // banners on phase transitions — so without this edge, re-entering the
    // truck mid-shift would leave the stale "get back in your truck" text up
    // while driving. LOADING/HANDOFF cannot be the phase here: they cancel
    // the moment control leaves the truck, so s.phase is always a bannerable
    // driving phase.
    if (inTruck && !wasInTruck) banner(s.phase);
    wasInTruck = inTruck;

    beaconTime += dt;
    const pulse = Math.sin((beaconTime / BEACON_PULSE_PERIOD) * Math.PI * 2);
    if (beacon.visible) {
      beacon.material.opacity = 0.32 + 0.1 * (0.5 + 0.5 * pulse);
      const scale = 1 + 0.05 * pulse;
      beacon.scale.set(scale, 1, scale);
    }

    animateBedPieces(dt);

    let prompt = null;
    let actionTaken = null;

    // On foot or in a borrowed car the loop is suspended: any in-flight
    // action cancels cleanly, the beacon marks the truck so it can be found
    // again, and the banner says where to go.
    if (!inTruck) {
      if (s.timer > 0) {
        if (s.phase === DELIVERY_PHASE.LOADING) cancelLoad();
        else if (s.phase === DELIVERY_PHASE.HANDOFF) cancelHandoff();
      }
      banner(mode === 'drive'
        ? DELIVERY_PHASE.NOT_TRUCK
        : (s.hired ? DELIVERY_PHASE.WALK_BACK : DELIVERY_PHASE.SEEK_TRUCK));
      showBeaconAt(truck.state.position.x, truck.state.position.z);
      return { phase: s.phase, prompt, actionTaken, target: s.target };
    }

    // Behind the wheel of the Ashley truck — the loop runs.
    if (s.phase === DELIVERY_PHASE.SEEK_TRUCK) {
      s.hired = true;
      s.phase = bed.length > 0 ? DELIVERY_PHASE.DELIVER : DELIVERY_PHASE.GO_LOAD;
      banner(s.phase);
    }

    if (s.phase === DELIVERY_PHASE.GO_LOAD || s.phase === DELIVERY_PHASE.RETURN) {
      if (truckDistanceTo(dockMarker.x, dockMarker.z) <= DOCK_RADIUS
        && truckGroundSpeed() < STOP_SPEED) {
        prompt = 'Press E to load furniture';
        if (ePressed) {
          s.phase = DELIVERY_PHASE.LOADING;
          s.timer = LOAD_SECONDS;
          spawnBedPieces();
          banner(DELIVERY_PHASE.LOADING);
          actionTaken = 'load';
        }
      }
    } else if (s.phase === DELIVERY_PHASE.LOADING) {
      s.timer -= dt;
      const leftTheDock = truckDistanceTo(dockMarker.x, dockMarker.z) > DOCK_CANCEL_RADIUS
        || truckGroundSpeed() > CANCEL_SPEED;
      if (ePressed || leftTheDock || s.timer <= 0) {
        if (s.timer > 0 && (ePressed || leftTheDock)) {
          cancelLoad();
          if (ePressed) actionTaken = 'cancel';
        } else {
          completeLoad();
        }
      }
    } else if (s.phase === DELIVERY_PHASE.DELIVER) {
      const home = homes[s.target];
      if (!home) {
        // Starvation backstop: with no homes at all there is no target to
        // chase (pickNextTarget keeps −1). Dump the bed and wait at the dock
        // rather than measure NaN distances to an undefined home. Unreachable
        // while the city exports homes (homes.js never returns an empty list
        // when candidates exist); this is the guard if that ever changes.
        cancelLoad();
      } else {
        const distance = truckDistanceTo(home.x, home.z);
        hud.setObjectiveDistance(distance);
        if (distance <= HOME_RADIUS && truckGroundSpeed() < STOP_SPEED) {
          prompt = 'Press E to deliver';
          if (ePressed) {
            s.phase = DELIVERY_PHASE.HANDOFF;
            s.timer = HANDOFF_SECONDS;
            actionTaken = 'deliver';
          }
        }
      }
    } else if (s.phase === DELIVERY_PHASE.HANDOFF) {
      s.timer -= dt;
      const home = homes[s.target];
      const leftTheHome = truckDistanceTo(home.x, home.z) > HOME_CANCEL_RADIUS
        || truckGroundSpeed() > CANCEL_SPEED;
      if (ePressed || leftTheHome || s.timer <= 0) {
        if (s.timer > 0 && (ePressed || leftTheHome)) {
          cancelHandoff();
          if (ePressed) actionTaken = 'cancel';
        } else {
          completeHandoff();
        }
      }
      if (s.phase === DELIVERY_PHASE.DELIVER) {
        hud.setObjectiveDistance(truckDistanceTo(homes[s.target].x, homes[s.target].z));
      }
    }

    if (s.phase === DELIVERY_PHASE.DELIVER || s.phase === DELIVERY_PHASE.HANDOFF) {
      const home = homes[s.target];
      // Starvation guard: a targetless DELIVER (empty homes list) has no
      // home to mark — hide the beacon rather than read undefined coords.
      if (home) showBeaconAt(home.x, home.z);
      else beacon.visible = false;
    } else {
      beacon.visible = false;
    }

    return { phase: s.phase, prompt, actionTaken, target: s.target };
  }

  hud.setObjective(DELIVERY_PHASE.SEEK_TRUCK);
  hud.setDeliveries(0);

  return { update, state: s, bed };
}
