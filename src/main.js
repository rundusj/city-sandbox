import * as THREE from 'three';
import { createCity } from './world/city.js';
import { createInput } from './player/input.js';
import { createPlayer } from './player/player.js';
import { createOrbitCamera } from './player/orbitCamera.js';
import { createVehicles } from './vehicles/vehicles.js';
import { createDriving } from './vehicles/driving.js';
import { createDayNight } from './sim/daynight.js';
import { showFatal, hideLoader, showHint, setHintText } from './ui.js';

/** Clamp long frames so a stall never teleports the player through walls. */
const MAX_FRAME_SECONDS = 0.05;
/** How close the player must walk to a car before E can enter it. */
const INTERACT_DISTANCE = 2.5;
/** The car must be slower than this before E will let the player out. */
const EXIT_MAX_SPEED = 1.2;
/** Impact speed → camera shake strength. */
const SHAKE_PER_SPEED = 0.03;
const SHAKE_MAX = 0.4;
/** Camera descriptor while driving. */
const DRIVE_PIVOT_HEIGHT = 1.6;
const DRIVE_CAMERA_DISTANCE = 9;

/** Contextual controls-hint text, keyed by game state. */
const HINT_TEXT = {
  unlocked: 'Click to look around · WASD to move · Shift to sprint · Esc to release the mouse',
  walk: 'WASD to move · Shift to sprint · Walk up to a parked car to steal it',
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
  scene.fog = new THREE.Fog(0xcfe6f5, 50, 235);
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 800);

  const city = createCity(scene);
  const input = createInput(renderer.domElement);
  const player = createPlayer(scene, city);
  const orbit = createOrbitCamera(camera, input, city.collision);
  const vehicles = createVehicles(scene, {
    parkingRows: city.parkingRows,
    groundHeightAt: city.groundHeightAt,
    collision: city.collision,
  });
  const driving = createDriving();
  const dayNight = createDayNight(scene, {
    windowMaterial: city.materials.window,
    lampGlowMaterial: city.materials.lampGlow,
    nightLightPositions: city.nightLightPositions,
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
  let hintKey = 'unlocked';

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
      pivotHeight: DRIVE_PIVOT_HEIGHT,
      cameraDistance: DRIVE_CAMERA_DISTANCE,
      followYaw: car.state.yaw + Math.PI,
    };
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
   * React to the E key (edge-triggered): enter the nearest car on foot,
   * leave the current car while driving — but only when it has stopped.
   * @param {Object | null} nearCar Car within reach this frame, if any.
   */
  function handleInteract(nearCar) {
    const eDown = input.keys.has('KeyE');
    const pressed = eDown && !eWasDown;
    eWasDown = eDown;
    if (!pressed) return;
    if (mode.current === 'walk') {
      if (nearCar) enterCar(nearCar);
    } else if (Math.hypot(mode.car.state.velocity.x, mode.car.state.velocity.z) < EXIT_MAX_SPEED) {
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

    const nearCar = mode.current === 'walk'
      ? vehicles.findNearest(player.state.position, INTERACT_DISTANCE)
      : null;
    handleInteract(nearCar);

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
    dayNight.update(dt, mode.focus.position);

    // Contextual controls hint — only touch the DOM when the text changes.
    // Driving state wins over the mouse-unlocked text: while behind the wheel
    // the walk-oriented "click to look around" pill would be wrong advice.
    const key = mode.current === 'drive'
      ? 'drive'
      : !input.isLocked ? 'unlocked' : (nearCar ? 'enter' : 'walk');
    if (key !== hintKey) {
      hintKey = key;
      setHintText(HINT_TEXT[key]);
    }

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
