import * as THREE from 'three';
import { createCity } from './world/city.js';
import { createInput } from './player/input.js';
import { createPlayer } from './player/player.js';
import { createOrbitCamera } from './player/orbitCamera.js';
import { createDayNight } from './sim/daynight.js';
import { showFatal, hideLoader, showHint } from './ui.js';

/** Clamp long frames so a stall never teleports the player through walls. */
const MAX_FRAME_SECONDS = 0.05;

/**
 * Boot the game: renderer, city, player, camera and day/night, then start
 * the frame loop. Systems are wired together only through the explicit
 * values passed into each update call.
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
  const dayNight = createDayNight(scene, {
    windowMaterial: city.materials.window,
    lampGlowMaterial: city.materials.lampGlow,
    nightLightPositions: city.nightLightPositions,
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  window.addEventListener('error', () => {
    showFatal('Something went wrong while running the city. Reload the page to try again.');
  }, { once: true });

  const clock = new THREE.Clock();
  let frameCount = 0;
  let hintVisible = true;

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), MAX_FRAME_SECONDS);
    orbit.update(player.state);
    player.update(dt, input, city, orbit.getYaw());
    dayNight.update(dt, player.state.position);

    const locked = input.isLocked;
    if (locked !== hintVisible) {
      hintVisible = locked;
      showHint(!locked);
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
