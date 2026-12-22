import * as THREE from 'three';
import { createCharacter } from '../player/character.js';

/**
 * Richard — the wandering executive performer. The sandy-haired, bearded
 * fifth leadership caricature (formerly the "Operator" parked on the lot)
 * is untied from the store: he turns up at curated performance spots all
 * over the city — plaza stone, park lawn, parking-lot apron, HomeStore
 * corners and wide sidewalk corners — and performs procedurally animated
 * acts on the shared box-person rig: dance, fire-breathing, jumping jacks
 * and a celebration spin. Each stay lasts 20–35 s, then he either picks a
 * new act on the spot (~40%) or relocates with a theatrical shrink-down /
 * grow-back (~60%), so players keep finding him in new places during
 * deliveries. Purely decorative: no collision, no interaction. The flame
 * cone, its flicker boxes and its brief point light are created once and
 * only shown during bursts; the act loops allocate nothing per frame.
 */

/** Deterministic seed for Richard's stay/act choices — the first session
 * is reproducible (same convention as the city's own seed). */
const RNG_SEED = 20261222;

/** How long a stay lasts before he changes act or relocates. */
const STAY_MIN_SECONDS = 20;
const STAY_MAX_SECONDS = 35;
/** Chance a finished stay turns into a new act on the same spot. */
const KEEP_ACT_CHANCE = 0.4;
/** Theatrical transition timing: shrink away, then grow back. */
const SHRINK_SECONDS = 0.5;
const GROW_SECONDS = 0.5;
/** Seconds easing a finished pose back to rest after an in-place act change. */
const SETTLE_SECONDS = 0.4;
/** Seconds an act takes to ease its amplitudes in from rest. */
const ACT_HEAT_SECONDS = 0.6;
/** Within this distance of the watched player, the non-fire acts ease their
 * whole yaw toward them (the head is part of the torso on this rig, so the
 * body itself turns — dance/jacks/spin read great aimed at the viewer). */
const WATCH_RADIUS = 10;
const WATCH_TURN_RATE = 3.5;

// Dance: a 4-beat loop — two full arm-swing sines per torso wobble.
const DANCE_RATE = 5.2;
const DANCE_ARM_SWING = 0.95;
const DANCE_BODY_BOB = 0.06;
const DANCE_WOBBLE = 0.18;
const DANCE_KICK = 0.5;
// Jumping jacks: a clean 2-beat loop — arms sides → overhead → sides.
const JACK_RATE = 4.6;
const JACK_LEG_SPREAD = 0.25;
const JACK_HOP = 0.1;
// Celebration spin: a full group turn, a rest, then the next set of 2–3.
const SPIN_SECONDS = 1.2;
const SPIN_REST_SECONDS = 1.1;
const SPIN_ARM_RAISE = 0.3; // seconds easing the arms into the T-pose
// Fire-breathing: a fixed safe facing, a burst every interval, never
// toward a player standing in the front cone.
const FIRE_INTERVAL = 1.6;
const FIRE_BURST_SECONDS = 0.45;
const FIRE_LEAN = 0.16;
const FIRE_ARM_RAISE = 2.65;
const FIRE_CONE_MIN_DOT = 0.5; // cos(60°)
const FIRE_LIGHT_COLOR = 0xff8c1a;
const FIRE_LIGHT_DISTANCE = 8;
const FIRE_LIGHT_PEAK = 35;
const FLAME_COLOR = 0xff7a1e;
const FLAME_CORE_COLOR = 0xffd23a;
const FLAME_LENGTH = 1.6;
const FLAME_RADIUS = 0.35;

const ACT_DANCE = 'dance';
const ACT_FIRE = 'fire';
const ACT_JACKS = 'jacks';
const ACT_SPIN = 'spin';
/** The acts Richard performs, in stable pick order. */
export const ACT_NAMES = [ACT_DANCE, ACT_FIRE, ACT_JACKS, ACT_SPIN];

/**
 * Richard's curated performance spots, hand-picked against the generated
 * city and validated by the logic harness: each is on walkable ground,
 * clear of every static collision box by more than 1.2 u, off the road
 * surface (roads run along x/z ∈ {-115,-69,-23,23,69,115}, 10 wide), at
 * least 6 u from every delivery doorstep and the dock marker, and inside
 * the world bounds (±272 since W2; every spot is well inside). `yaw` is the
 * facing he holds on arrival.
 * @type {Array<{x: number, z: number, yaw: number, label: string}>}
 */
export const PERFORMANCE_SPOTS = [
  { x: 7, z: 0, yaw: -Math.PI / 2, label: 'plaza stone, east of the fountain' },
  { x: -7, z: -7, yaw: Math.PI / 4, label: 'plaza stone, south-west quarter' },
  { x: -46, z: -6, yaw: 0, label: 'park lawn, facing the centre path' },
  { x: -46, z: 4, yaw: Math.PI, label: 'park lawn beside the crossing paths' },
  { x: 14, z: 54, yaw: -Math.PI / 2, label: 'parking-lot apron (the operator’s old beat)' },
  { x: 62.5, z: 62.5, yaw: -3 * Math.PI / 4, label: 'HomeStore front, south-east corner' },
  { x: 62.5, z: 29.5, yaw: 3 * Math.PI / 4, label: 'HomeStore front, north-east corner' },
  { x: -75, z: -109, yaw: -Math.PI / 4, label: 'far south-west sidewalk corner' },
  { x: -63, z: -75, yaw: 3 * Math.PI / 4, label: 'west-side sidewalk corner' },
  { x: 75, z: -29, yaw: 3 * Math.PI / 4, label: 'east-side sidewalk corner' },
  { x: 29, z: 75, yaw: Math.PI / 4, label: 'north-east sidewalk corner' },
];

/**
 * Damp a yaw angle toward a target along the shortest arc (the same
 * helper the player and the store executives use).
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
 * Deterministic pseudo-random number generator (mulberry32, as in city.js).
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
 * Yaw that turns a character at one point to face another point.
 * @param {number} fromX Character's X.
 * @param {number} fromZ Character's Z.
 * @param {number} toX Target X.
 * @param {number} toZ Target Z.
 * @returns {number} Facing yaw in radians.
 */
function faceYaw(fromX, fromZ, toX, toZ) {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

/**
 * Create the wandering performer: build the character from the shared
 * box-person factory with the Operator's appearance, assemble the
 * once-only flame rig (cone, flicker boxes, point light) and start him on
 * a random spot performing a random act.
 * @param {THREE.Scene} scene Scene to add Richard to.
 * @param {{groundHeightAt: (x: number, z: number) => number}} cityInfo
 *   The city's ground-height helper.
 * @returns {{
 *   update: (dt: number, playerPosition?: {x: number, z: number} | null) => void,
 *   snapshot: () => Object,
 * }} Per-frame update — pass the watched character's position (the player
 *   on foot, the driven vehicle while driving) or null — plus `snapshot`,
 *   the live plain-data state for the logic harness and staged screenshots.
 */
export function createWanderer(scene, cityInfo) {
  const { groundHeightAt } = cityInfo;
  const rng = createRng(RNG_SEED);

  // Richard's exact look — the former Operator: sandy receding hair with
  // temple patches, fair-rosy skin, a full mouth-framing beard (jaw sides,
  // chin and mustache with the grin showing between) and a big teeth
  // smile, in a near-black blazer with lapels over a plain black
  // open-collar shirt, no tie, no pin.
  const { group, parts } = createCharacter({
    skinColor: 0xe0b49a,
    hairColor: 0xbfae90,
    hairStyle: 'receding',
    eyebrowColor: 0x8a7a62, // gray-brown brows
    smile: 'teeth',
    beardColor: 0x96826d,
    jacketColor: 0x2e3036,
    pantsColor: 0x2e3036,
    shirtColor: 0x141414,
    lapels: true,
  });
  scene.add(group);

  // The flame rig — built once, shown only during bursts. Parented to the
  // torso so the burst leans and points with him; the cone points along his
  // facing (+Z), base at the mouth, tip out ahead.
  const flameGroup = new THREE.Group();
  flameGroup.position.set(0, 1.95, 0.28);
  const flameMaterial = new THREE.MeshBasicMaterial({
    color: FLAME_COLOR, transparent: true, opacity: 0.95,
  });
  const coneGeometry = new THREE.ConeGeometry(FLAME_RADIUS, FLAME_LENGTH, 8);
  coneGeometry.rotateX(Math.PI / 2); // apex now points along +Z (his forward)
  coneGeometry.translate(0, 0, 0.02 + FLAME_LENGTH / 2); // base at the mouth
  const flameCone = new THREE.Mesh(coneGeometry, flameMaterial);
  flameGroup.add(flameCone);

  const coreMaterial = new THREE.MeshBasicMaterial({ color: FLAME_CORE_COLOR });
  const flameBoxes = [];
  for (let i = 0; i < 3; i++) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.2), coreMaterial);
    box.position.set(0, 0, 0.35 + i * 0.42);
    flameGroup.add(box);
    flameBoxes.push(box);
  }
  const fireLight = new THREE.PointLight(FIRE_LIGHT_COLOR, 0, FIRE_LIGHT_DISTANCE, 2);
  fireLight.position.set(0, 2.2, 0.5);
  parts.body.add(flameGroup);
  parts.body.add(fireLight);
  flameGroup.visible = false;

  /** Live state — plain data, exposed read/write through `snapshot()` so
   * the harness can assert it and the staging driver can fast-forward it. */
  const state = {
    phase: 'perform', // perform | settle | shrink | grow
    act: ACT_DANCE,
    actT: 0,
    stayT: 0,
    heat: 0,
    scale: 1,
    x: 0,
    z: 0,
    groundY: 0,
    yaw: 0,
    defaultYaw: 0,
    spotIndex: 0,
    settleT: 0,
    shrinkT: 0,
    growT: 0,
    pendingAct: null,
    pendingSpotIndex: -1,
    // Fire-breathing
    burstT: -1, // < 0 idle, else seconds into the burst
    nextBurstIn: FIRE_INTERVAL,
    // Celebration spin
    spinT: -1, // < 0 between spins, else seconds into the current spin
    spinsLeft: 0,
    spinBaseYaw: 0,
    restT: 0,
    armZLeft: 0,
    armZRight: 0,
    // Set by the flame update each frame, for assertions and staging
    flameOn: false,
  };

  /** Reset every animatable part to its rest pose. */
  function restPose() {
    for (const key of ['leftArm', 'rightArm', 'leftLeg', 'rightLeg']) {
      parts[key].rotation.x = 0;
      parts[key].rotation.z = 0;
    }
    parts.body.position.y = 0;
    parts.body.rotation.x = 0;
    parts.body.rotation.y = 0;
  }

  /** Ease every animatable part back toward rest (frame-rate independent). */
  function easeToRest(dt) {
    const relax = Math.max(0, 1 - dt * 8);
    for (const key of ['leftArm', 'rightArm', 'leftLeg', 'rightLeg']) {
      parts[key].rotation.x *= relax;
      parts[key].rotation.z *= relax;
    }
    parts.body.position.y *= relax;
    parts.body.rotation.x *= relax;
    parts.body.rotation.y *= relax;
  }

  /** Begin an act — and with it a fresh stay: reset its timers, ease its
   * amplitudes in from rest, and roll how long this stay lasts. */
  function beginAct(act) {
    state.act = act;
    state.actT = 0;
    state.heat = 0;
    state.stayT = STAY_MIN_SECONDS + rng() * (STAY_MAX_SECONDS - STAY_MIN_SECONDS);
    state.burstT = -1;
    state.nextBurstIn = FIRE_INTERVAL;
    state.spinT = -1;
    state.spinsLeft = 2 + Math.floor(rng() * 2); // 2–3 spins per set
    state.restT = 0;
    restPose();
  }

  /** Pick a random act different from the current one. */
  function pickDifferentAct() {
    const others = ACT_NAMES.filter((name) => name !== state.act);
    return others[Math.floor(rng() * others.length) % others.length];
  }

  /** Pick a random spot other than the current one. */
  function pickDifferentSpot() {
    let index = Math.floor(rng() * PERFORMANCE_SPOTS.length) % PERFORMANCE_SPOTS.length;
    if (index === state.spotIndex) index = (index + 1) % PERFORMANCE_SPOTS.length;
    return index;
  }

  /** Start the theatrical relocation: shrink away, move at zero scale, grow. */
  function startRelocation() {
    state.pendingSpotIndex = pickDifferentSpot();
    state.pendingAct = ACT_NAMES[Math.floor(rng() * ACT_NAMES.length) % ACT_NAMES.length];
    state.shrinkT = 0;
    state.phase = 'shrink';
  }

  // ---- Act drivers (absolute per-frame poses; no allocation) ----

  function driveDance() {
    const phase = state.actT * DANCE_RATE;
    parts.body.position.y = Math.abs(Math.sin(phase)) * DANCE_BODY_BOB * state.heat;
    parts.leftArm.rotation.x = Math.sin(phase) * DANCE_ARM_SWING * state.heat;
    parts.rightArm.rotation.x = -Math.sin(phase) * DANCE_ARM_SWING * state.heat;
    parts.leftArm.rotation.z = -0.35 * state.heat;
    parts.rightArm.rotation.z = 0.35 * state.heat;
    parts.body.rotation.y = Math.sin(phase * 0.5) * DANCE_WOBBLE * state.heat;
    parts.leftLeg.rotation.x = -Math.max(0, Math.sin(phase)) * DANCE_KICK * state.heat;
    parts.rightLeg.rotation.x = -Math.max(0, -Math.sin(phase)) * DANCE_KICK * state.heat;
  }

  function driveJacks() {
    const phase = state.actT * JACK_RATE;
    const lift = (1 - Math.cos(phase)) / 2 * state.heat;
    parts.leftArm.rotation.z = -lift * Math.PI * 0.95;
    parts.rightArm.rotation.z = lift * Math.PI * 0.95;
    parts.leftLeg.rotation.z = -lift * JACK_LEG_SPREAD;
    parts.rightLeg.rotation.z = lift * JACK_LEG_SPREAD;
    parts.body.position.y = Math.abs(Math.sin(phase * 0.5)) * JACK_HOP * state.heat;
  }

  function driveSpin(dt) {
    if (state.spinT >= 0) {
      state.spinT += dt;
      const progress = Math.min(state.spinT / SPIN_SECONDS, 1);
      const raise = Math.min(1, state.spinT / SPIN_ARM_RAISE);
      parts.leftArm.rotation.z = state.armZLeft + (-Math.PI / 2 - state.armZLeft) * raise;
      parts.rightArm.rotation.z = state.armZRight + (Math.PI / 2 - state.armZRight) * raise;
      parts.leftArm.rotation.x = 0;
      parts.rightArm.rotation.x = 0;
      group.rotation.y = state.spinBaseYaw + progress * Math.PI * 2;
      if (state.spinT >= SPIN_SECONDS) {
        state.spinT = -1;
        state.spinsLeft -= 1;
        group.rotation.y = state.spinBaseYaw;
        state.restT = SPIN_REST_SECONDS;
      }
    } else {
      state.restT -= dt;
      const relax = Math.max(0, 1 - dt * 8);
      parts.leftArm.rotation.z *= relax;
      parts.rightArm.rotation.z *= relax;
      parts.leftArm.rotation.x *= relax;
      parts.rightArm.rotation.x *= relax;
      if (state.restT <= 0) {
        if (state.spinsLeft > 0) {
          state.spinT = 0;
          state.spinBaseYaw = state.yaw;
          state.armZLeft = parts.leftArm.rotation.z;
          state.armZRight = parts.rightArm.rotation.z;
        } else {
          state.spinsLeft = 2 + Math.floor(rng() * 2); // roll the next set
        }
      }
    }
  }

  /** Whether the watched position stands inside the flame's front cone. */
  function playerInFireCone(playerPosition) {
    if (!playerPosition) return false;
    const dx = playerPosition.x - state.x;
    const dz = playerPosition.z - state.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return true; // standing on him — never fire
    const dot = (Math.sin(state.yaw) * dx + Math.cos(state.yaw) * dz) / len;
    return dot > FIRE_CONE_MIN_DOT;
  }

  function driveFire(dt, playerPosition) {
    parts.body.rotation.x = -FIRE_LEAN * state.heat;
    parts.leftArm.rotation.x = -FIRE_ARM_RAISE * state.heat;
    parts.rightArm.rotation.x = -FIRE_ARM_RAISE * state.heat;
    state.nextBurstIn -= dt;
    if (state.nextBurstIn <= 0) {
      if (state.burstT < 0 && !playerInFireCone(playerPosition)) state.burstT = 0;
      state.nextBurstIn = state.burstT >= 0 ? FIRE_INTERVAL : 0.5; // blocked: retry soon
    }
    if (state.burstT >= 0) {
      if (playerInFireCone(playerPosition)) {
        state.burstT = -1; // the player stepped into the cone — snuff it
      } else {
        state.burstT += dt;
        if (state.burstT >= FIRE_BURST_SECONDS) state.burstT = -1;
      }
    }
  }

  /** Show/hide + animate the flame rig from the current state, every frame —
   * fully declarative, so no state transition can leave it stale. */
  function updateFlame() {
    const active = state.phase === 'perform'
      && state.act === ACT_FIRE
      && state.burstT >= 0;
    state.flameOn = active;
    flameGroup.visible = active;
    if (!active) {
      fireLight.intensity = 0;
      return;
    }
    const p = state.burstT / FIRE_BURST_SECONDS;
    const grow = p < 0.25
      ? Math.pow(p / 0.25, 0.6)
      : Math.pow(Math.max(0, 1 - (p - 0.25) / 0.75), 0.7);
    const size = 0.25 + grow * 0.95;
    flameCone.scale.set(size, size, size);
    flameMaterial.opacity = 0.95 * (1 - p);
    for (let i = 0; i < flameBoxes.length; i++) {
      const flicker = 0.75 + 0.35 * Math.sin(state.actT * 37 + i * 2.4);
      flameBoxes[i].scale.setScalar(flicker);
      flameBoxes[i].position.z = 0.35 + i * 0.42 + 0.08 * Math.sin(state.actT * 43 + i * 1.7);
    }
    fireLight.intensity = FIRE_LIGHT_PEAK * grow * (0.8 + 0.2 * Math.sin(state.actT * 31));
  }

  /**
   * Ease the whole yaw toward the watched player when they are near (the
   * non-fire acts read best aimed at their audience), or back to the spot's
   * default facing when nobody is around. Fire keeps its fixed safe facing;
   * an active spin owns the rotation until it lands.
   */
  function updateFacing(dt, playerPosition) {
    if (state.phase !== 'perform') return;
    if (state.act === ACT_FIRE) {
      group.rotation.y = state.yaw;
      return;
    }
    if (state.act === ACT_SPIN && state.spinT >= 0) return;
    const watching = playerPosition !== null
      && Math.hypot(playerPosition.x - state.x, playerPosition.z - state.z) <= WATCH_RADIUS;
    const target = watching
      ? faceYaw(state.x, state.z, playerPosition.x, playerPosition.z)
      : state.defaultYaw;
    state.yaw = dampAngle(state.yaw, target, WATCH_TURN_RATE, dt);
  }

  /** Land at a spot: position, facing and ground height. */
  function placeAtSpot(index) {
    const spot = PERFORMANCE_SPOTS[index];
    state.spotIndex = index;
    state.x = spot.x;
    state.z = spot.z;
    state.groundY = groundHeightAt(spot.x, spot.z);
    state.defaultYaw = spot.yaw;
    state.yaw = spot.yaw;
    group.position.set(spot.x, state.groundY, spot.z);
    group.rotation.y = spot.yaw;
  }

  /**
   * Advance Richard one frame: run his act, keep him aimed at a nearby
   * player (never during fire), and drive the stay → act-change-or-
   * relocate life cycle with the theatrical shrink/grow transition.
   * @param {number} dt Frame time in seconds.
   * @param {{x: number, z: number} | null} [playerPosition] The watched
   *   character's world position as a plain {x, z}, or null for nobody.
   */
  function update(dt, playerPosition = null) {
    switch (state.phase) {
      case 'perform': {
        state.actT += dt;
        state.heat = Math.min(1, state.actT / ACT_HEAT_SECONDS);
        state.stayT -= dt;
        if (state.act === ACT_DANCE) driveDance();
        else if (state.act === ACT_JACKS) driveJacks();
        else if (state.act === ACT_SPIN) driveSpin(dt);
        else driveFire(dt, playerPosition);
        updateFacing(dt, playerPosition);
        group.rotation.y = state.act === ACT_SPIN && state.spinT >= 0
          ? group.rotation.y // mid-spin: the driver owns the rotation
          : state.yaw;
        if (state.stayT <= 0) {
          if (rng() < KEEP_ACT_CHANCE) {
            state.pendingAct = pickDifferentAct();
            state.settleT = SETTLE_SECONDS;
            state.phase = 'settle';
          } else {
            startRelocation();
          }
        }
        break;
      }
      case 'settle': {
        easeToRest(dt);
        state.settleT -= dt;
        if (state.settleT <= 0) {
          beginAct(state.pendingAct);
          state.pendingAct = null;
          state.phase = 'perform';
        }
        break;
      }
      case 'shrink': {
        easeToRest(dt);
        state.shrinkT += dt;
        const p = Math.min(state.shrinkT / SHRINK_SECONDS, 1);
        state.scale = Math.max(0, 1 - p * p);
        if (p >= 1) {
          placeAtSpot(state.pendingSpotIndex);
          state.pendingSpotIndex = -1;
          state.scale = 0;
          state.growT = 0;
          state.phase = 'grow';
        }
        break;
      }
      case 'grow': {
        state.growT += dt;
        const p = Math.min(state.growT / GROW_SECONDS, 1);
        state.scale = 1 - (1 - p) * (1 - p);
        if (p >= 1) {
          state.scale = 1;
          beginAct(state.pendingAct);
          state.pendingAct = null;
          state.phase = 'perform';
        }
        break;
      }
    }
    group.scale.setScalar(Math.max(0, state.scale));
    updateFlame();
  }

  // Game start: a random spot, a random act (deterministic seed — the first
  // session is reproducible).
  placeAtSpot(Math.floor(rng() * PERFORMANCE_SPOTS.length) % PERFORMANCE_SPOTS.length);
  beginAct(ACT_NAMES[Math.floor(rng() * ACT_NAMES.length) % ACT_NAMES.length]);

  return {
    update,
    snapshot: () => state,
  };
}
