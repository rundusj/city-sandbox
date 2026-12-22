import * as THREE from 'three';
import { createCity } from './world/city.js';
import { createSignage } from './world/signage.js';
import { createDistricts } from './world/districts.js';
import { createInput } from './player/input.js';
import { createPlayer } from './player/player.js';
import { createOrbitCamera } from './player/orbitCamera.js';
import { createVehicles } from './vehicles/vehicles.js';
import { createDriving } from './vehicles/driving.js';
import { createExecutives } from './npcs/executives.js';
import { createWanderer } from './npcs/wanderer.js';
import { createDayNight } from './sim/daynight.js';
import { createHud } from './hud.js';
import { createDelivery } from './delivery.js';
import { showFatal, hideLoader, showHint, setHintText, setupTitle } from './ui.js';

/** Clamp long frames so a stall never teleports the player through walls. */
const MAX_FRAME_SECONDS = 0.05;
/** Outer bound on E-to-enter distance. Each vehicle only responds within
 * its own profile's `interactDistance` clamped by this, so the long delivery
 * truck can be boarded from farther away than a car. */
const INTERACT_DISTANCE = 3.8;
/** The vehicle must be slower than this before E will let the player out. */
const EXIT_MAX_SPEED = 1.2;
/** Impact speed → camera shake strength. */
const SHAKE_PER_SPEED = 0.03;
const SHAKE_MAX = 0.4;

/** Contextual controls-hint text, keyed by game state. */
const HINT_TEXT = {
  unlocked: 'Click to look around · WASD to move · Shift to sprint · Esc to release the mouse',
  walk: 'WASD to move · Shift to sprint · Walk up to a vehicle and press E to get in',
  enter: 'Press E to get in',
  drive: 'W accelerate · S brake/reverse · A/D steer · Space handbrake · E to get out (when stopped)',
};

/**
 * Boot the game: renderer, city, player, vehicles, camera and day/night,
 * then start the frame loop. Systems are wired together only through the
 * explicit values passed into each update call; this module owns the
 * walk/drive mode switch and routes input to the active controller.
 */
function init() {
  const app = document.getElementById('app');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // Fog far grew 235 → 430 with the W2 districts: they sit up to ~250 from
  // the centre and must read as skyline on the horizon instead of fog wall.
  scene.fog = new THREE.Fog(0xcfe6f5, 50, 430);
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 800);

  const city = createCity(scene);
  // The W1 signage layer: billboard campaign, workplace signs, department
  // plaques, Todd's spot, the One Ashley Way post and the spawn gateway —
  // an independent decorative layer like the store, registering no
  // collision so nothing ever blocks the delivery loop.
  const signage = createSignage(scene, {
    signWalls: city.signWalls,
    store: city.ashleyStore,
  });
  // The W2 district layer: nine landmarks beyond the ring road with their
  // spur roads and entrance aprons — another independent decorative layer,
  // registering solid footprints on the city grid like every building, and
  // returning its own dusk-glow wiring plus the floating-beds animation.
  const districts = createDistricts(scene, {
    collision: city.collision,
    materials: city.materials,
  });
  const input = createInput(renderer.domElement);
  const player = createPlayer(scene, city);
  const orbit = createOrbitCamera(camera, input, city.collision);
  const vehicles = createVehicles(scene, {
    parkingRows: city.parkingRows,
    truckSpot: city.ashleyStore.truckSpot,
    groundHeightAt: city.groundHeightAt,
    collision: city.collision,
  });
  const driving = createDriving();
  // Ashley leadership's surprise store visit — an independent decorative
  // system with its own slice of the frame loop, fed the store handle, the
  // city's ground helper, and (each frame) a plain {x, z} for whoever the
  // player currently is, so the execs can turn to watch them.
  const executives = createExecutives(scene, {
    store: city.ashleyStore,
    groundHeightAt: city.groundHeightAt,
  });
  // Richard — the wandering executive performer — is the other decorative
  // NPC system: he picks his own curated spot, performs an act, and
  // relocates around the city on his own schedule.
  const wanderer = createWanderer(scene, {
    groundHeightAt: city.groundHeightAt,
  });
  const dayNight = createDayNight(scene, {
    windowMaterial: city.materials.window,
    lampGlowMaterial: city.materials.lampGlow,
    nightLightPositions: city.nightLightPositions,
    // The HomeStore's fascia band and wordmark glow at dusk, exactly like
    // the city's windows and street lamps do, along with the whole W1
    // signage layer's panels and plates.
    glowMaterials: [
      { material: city.ashleyStore.materials.signBand, intensity: 0.35 },
      { material: city.ashleyStore.materials.wordmark, intensity: 1.5 },
      ...signage.glowMaterials,
      ...districts.glowMaterials,
    ],
  });
  const hud = createHud();

  // The delivery loop (milestone 3b): an independent system fed explicit
  // inputs each frame — control mode, driven vehicle, E-key edge — and it
  // owns the banners, beacons, furniture and the shift's state machine.
  const delivery = createDelivery(scene, {
    dockMarker: city.ashleyStore.dockMarker,
    homes: city.homes,
    truck: vehicles.truck,
    hud,
  });

  // The title screen is visible from the first paint; START SHIFT hides it
  // and flows into the normal click-to-lock flow (this click IS the lock
  // gesture — the same one a plain click on the canvas would produce).
  setupTitle(() => {
    try {
      const request = renderer.domElement.requestPointerLock();
      if (request && typeof request.catch === 'function') request.catch(() => {});
    } catch {
      // Pointer lock is unavailable; the game stays playable without look.
    }
  });

  // On foot, cars are solid too: main.js composes the player's collision
  // query out of the city grid plus the vehicle footprints. Neither system
  // imports the other — this wiring lives here.
  const playerWorld = {
    collision: {
      hasCollision: (x, z, radius) =>
        city.collision.hasCollision(x, z, radius) || vehicles.hasCollision(x, z, radius),
    },
    groundHeightAt: city.groundHeightAt,
  };

  /**
   * The explicit control mode. `walk` routes input to the player; `drive`
   * routes it to the driving model. `focus` is the object the camera orbits
   * — a fresh descriptor per entry so the camera can glide between them.
   */
  const mode = { current: 'walk', car: null, focus: player.state };
  let eWasDown = false;

  /**
   * Take control of a car: the character hides, the camera glides behind
   * the car and input starts feeding the driving model.
   * @param {Object} car Vehicle from createVehicles.
   */
  function enterCar(car) {
    car.state.occupied = true;
    // A car that was rammed earlier may still carry an unconsumed impact —
    // clear it so re-entering doesn't fire a phantom camera shake.
    car.state.impact = 0;
    player.setVisible(false);
    mode.current = 'drive';
    mode.car = car;
    mode.focus = {
      position: car.state.position,
      pivotHeight: car.state.profile.cameraPivotHeight,
      cameraDistance: car.state.profile.cameraDistance,
      followYaw: car.state.yaw + Math.PI,
    };
    // A profile may suggest a resting pitch — the truck wants the idle
    // chase camera looking down into its open stake bed; the camera eases
    // toward it while the mouse is idle. Cars have no such pitch and skip
    // this, leaving the on-foot pitch behaviour untouched.
    if (car.state.profile.pitchDefault !== undefined) {
      mode.focus.pitchDefault = car.state.profile.pitchDefault;
    }
  }

  /**
   * Leave the car: it stays exactly where it stands (position + rotation),
   * the character reappears beside the door and walking resumes.
   */
  function exitCar() {
    const car = mode.car;
    // The car stays put: kill its velocity so it can't keep sliding once
    // the player is out of it.
    car.state.velocity.set(0, 0, 0);
    car.state.speed = 0;
    const spot = vehicles.getExitSpot(car);
    player.placeAt(spot.x, spot.z, spot.yaw, city.groundHeightAt(spot.x, spot.z));
    player.setVisible(true);
    car.state.occupied = false;
    mode.current = 'walk';
    mode.car = null;
    mode.focus = player.state;
  }

  /**
   * Spend this frame's E press. On foot it enters the nearest vehicle. In a
   * vehicle the delivery system decides first: when the loop offers an
   * action (load at the dock, deliver at a beacon) or is mid-animation (E
   * cancels), it consumes the press; otherwise E means get out — but only
   * when the vehicle has stopped.
   * @param {Object | null} nearCar Car within reach this frame, if any.
   * @param {boolean} ePressed True on the frame the E key goes down.
   * @param {{actionTaken: string | null}} deliveryFrame The delivery
   *   system's outputs for this frame.
   */
  function handleInteract(nearCar, ePressed, deliveryFrame) {
    if (!ePressed) return;
    if (mode.current === 'walk') {
      if (nearCar) enterCar(nearCar);
    } else if (!deliveryFrame.actionTaken
      && Math.hypot(mode.car.state.velocity.x, mode.car.state.velocity.z) < EXIT_MAX_SPEED) {
      // Gate on total horizontal speed, not forward speed: a car drifting
      // sideways is still moving and must not be left mid-slide.
      exitCar();
    }
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  window.addEventListener('error', () => {
    showFatal('Something went wrong while running the city. Reload the page to try again.');
  }, { once: true });

  showHint(true);
  const clock = new THREE.Clock();
  let frameCount = 0;

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), MAX_FRAME_SECONDS);

    // E is edge-triggered once per frame and shared by every consumer: the
    // delivery loop may spend it (load / deliver / cancel an animation),
    // otherwise it enters a vehicle on foot or exits one while driving.
    const eDown = input.keys.has('KeyE');
    const ePressed = eDown && !eWasDown;
    eWasDown = eDown;

    const nearCar = mode.current === 'walk'
      ? vehicles.findNearest(player.state.position, INTERACT_DISTANCE)
      : null;
    const deliveryFrame = delivery.update({
      dt,
      mode: mode.current,
      vehicle: mode.car,
      ePressed,
    });
    handleInteract(nearCar, ePressed, deliveryFrame);

    if (mode.current === 'drive') {
      mode.focus.followYaw = mode.car.state.yaw + Math.PI;
      orbit.update(mode.focus, dt);
      const impact = driving.update(mode.car, input, dt, city);
      if (impact > 0) orbit.addShake(Math.min(SHAKE_MAX, impact * SHAKE_PER_SPEED));
      const bump = mode.car.state.impact;
      mode.car.state.impact = 0;
      if (bump > 0) orbit.addShake(Math.min(SHAKE_MAX, bump * SHAKE_PER_SPEED));
    } else {
      orbit.update(player.state, dt);
      player.update(dt, input, playerWorld, orbit.getYaw());
    }
    vehicles.update(dt);
    // The execs watch whoever the player currently is: the character on
    // foot, or the vehicle being driven (mode.focus is the active one).
    // A plain {x, z} keeps the decorative system independent of both.
    executives.update(dt, { x: mode.focus.position.x, z: mode.focus.position.z });
    // Richard watches (and performs for) the same watched character.
    wanderer.update(dt, { x: mode.focus.position.x, z: mode.focus.position.z });
    // The Dreamland beds bob — the districts' one animated landmark.
    districts.update(dt);
    // The camera rides along so the sky dome is always centred on the
    // viewer — at the ±272 corners an origin-fixed dome fell past the far
    // plane (black sky band) and sliced the distant ground with a seam.
    dayNight.update(dt, mode.focus.position, camera);

    // Contextual hint pill. The delivery loop's action prompt wins whenever
    // it is showing ("Press E to load furniture" / "Press E to deliver");
    // otherwise the pill carries the plain control hints. setHintText
    // self-guards on unchanged text, so per-frame calls stay cheap.
    const modeKey = mode.current === 'drive'
      ? 'drive'
      : !input.isLocked ? 'unlocked' : (nearCar ? 'enter' : 'walk');
    setHintText(deliveryFrame.prompt ?? HINT_TEXT[modeKey]);

    renderer.render(scene, camera);
    frameCount += 1;
    if (frameCount === 1) hideLoader();
  });
}

try {
  init();
} catch (error) {
  console.error(error);
  showFatal(
    'The city failed to start. Your browser may not support 3D graphics — try the latest Chrome or Edge and reload.',
    error instanceof Error ? error.message : String(error),
  );
}
