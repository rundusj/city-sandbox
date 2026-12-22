import * as THREE from 'three';

/** Seconds for one full day/night cycle ("a few minutes per day"). */
export const DAY_LENGTH_SECONDS = 180;
/** Cycle fraction the game starts at: mid-morning. */
const START_OF_DAY = 0.09;
const SUN_ORBIT_RADIUS = 115;

/** Sky, fog and light colours for each phase of the day. */
const PALETTE = {
  day: {
    skyTop: new THREE.Color(0x4f9de8),
    skyBottom: new THREE.Color(0xbfe3ff),
    fog: new THREE.Color(0xcfe6f5),
    sun: new THREE.Color(0xfff1d0),
    hemiSky: new THREE.Color(0xbfd9ff),
    hemiGround: new THREE.Color(0x8a9078),
  },
  dusk: {
    skyTop: new THREE.Color(0x2c3e66),
    skyBottom: new THREE.Color(0xff9e63),
    fog: new THREE.Color(0xe0a37a),
    sun: new THREE.Color(0xffa14f),
    hemiSky: new THREE.Color(0xd9a878),
    hemiGround: new THREE.Color(0x6f5f4e),
  },
  night: {
    skyTop: new THREE.Color(0x070b1a),
    skyBottom: new THREE.Color(0x16203a),
    fog: new THREE.Color(0x101828),
    sun: new THREE.Color(0xbdd2ff),
    hemiSky: new THREE.Color(0x24314f),
    hemiGround: new THREE.Color(0x1c2233),
  },
};

/**
 * Hermite smoothstep between edges a and b.
 * @param {number} a Edge where the result is 0.
 * @param {number} b Edge where the result is 1.
 * @param {number} x Value to map.
 * @returns {number} Mapped value in [0, 1].
 */
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Fragment shader for the gradient sky dome (follows the camera's view). */
const SKY_SHADER = {
  vertexShader: /* glsl */ `
    varying vec3 vPosition;
    void main() {
      vPosition = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 topColor;
    uniform vec3 bottomColor;
    varying vec3 vPosition;
    void main() {
      float height = normalize(vPosition).y;
      float blend = smoothstep(-0.08, 0.5, height);
      gl_FragColor = vec4(mix(bottomColor, topColor, blend), 1.0);
      #include <colorspace_fragment>
    }
  `,
};

/**
 * Create the day/night simulation: a gradient sky dome, a sun that arcs
 * overhead (switching to a moon after dark), matching fog and ambient light,
 * a star field, and street lights that come on at dusk.
 * @param {THREE.Scene} scene Scene to add lights and sky to.
 * @param {{
 *   windowMaterial: THREE.MeshLambertMaterial,
 *   lampGlowMaterial: THREE.MeshLambertMaterial,
 *   nightLightPositions?: Array<{x:number, y:number, z:number}>,
 *   glowMaterials?: Array<{material: THREE.MeshLambertMaterial, intensity: number}>,
 * }} options Shared materials to drive, spots for pooled night lights, and
 *   any extra emissive materials (e.g. the HomeStore sign) with the peak
 *   intensity each should reach at full dusk.
 * @returns {{
 *   update: (dt: number, focus: THREE.Vector3, camera?: THREE.Camera) => void,
 *   getTimeOfDay: () => number,
 * }} Day/night handle.
 */
export function createDayNight(scene, options) {
  const { windowMaterial, lampGlowMaterial, glowMaterials = [] } = options;

  const hemisphere = new THREE.HemisphereLight(0xbfd9ff, 0x8a9078, 0.8);
  scene.add(hemisphere);

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -60;
  keyLight.shadow.camera.right = 60;
  keyLight.shadow.camera.top = 60;
  keyLight.shadow.camera.bottom = -60;
  keyLight.shadow.camera.near = 10;
  keyLight.shadow.camera.far = 260;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.04;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const skyUniforms = {
    topColor: { value: PALETTE.day.skyTop.clone() },
    bottomColor: { value: PALETTE.day.skyBottom.clone() },
  };
  // Radius 700 (inside the camera's 800 far plane): origin-fixed, the dome
  // sat 835 behind a camera out at the ±272 corners — past the far plane,
  // leaving a black band and, with depthWrite off and a late draw order, a
  // hard seam across the distant ground. 700 keeps every sky pixel inside
  // the frustum wherever the camera goes.
  const skyMesh = new THREE.Mesh(
    new THREE.SphereGeometry(700, 24, 14),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: SKY_SHADER.vertexShader,
      fragmentShader: SKY_SHADER.fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  scene.add(skyMesh);

  const starCount = 420;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const y = 0.08 + Math.random() * 0.92;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    starPositions[i * 3] = Math.cos(angle) * r * 430;
    starPositions[i * 3 + 1] = y * 430;
    starPositions[i * 3 + 2] = Math.sin(angle) * r * 430;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0xdfe8ff,
    size: 2,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);

  // A handful of pooled point lights warm the landmark areas after dark.
  const nightLights = (options.nightLightPositions ?? []).map((spot) => {
    const light = new THREE.PointLight(0xffd9a0, 0, 22, 2);
    light.position.set(spot.x, spot.y, spot.z);
    scene.add(light);
    return light;
  });

  let dayT = START_OF_DAY;

  // Preallocated scratch colours/vectors keep the frame loop allocation-free.
  const scratchTop = new THREE.Color();
  const scratchBottom = new THREE.Color();
  const scratchFog = new THREE.Color();
  const scratchLight = new THREE.Color();
  const scratchHemiSky = new THREE.Color();
  const scratchHemiGround = new THREE.Color();
  const scratchDir = new THREE.Vector3();

  /**
   * Advance the cycle one frame and apply it to sky, fog, lights and lamps.
   * @param {number} dt Frame time in seconds.
   * @param {THREE.Vector3} focus World point the sun/shadows should track (the player).
   * @param {THREE.Camera} [camera] The live camera. When given, the sky dome
   *   rides with it every frame: an origin-fixed dome sat up to 835 behind a
   *   camera at the ±272 world corners — beyond the 800 far plane — clipping
   *   the sky to a black band and slicing the distant ground with a hard
   *   seam where its late depthWrite-free draw overwrote it.
   */
  function update(dt, focus, camera) {
    if (camera) skyMesh.position.copy(camera.position);
    dayT = (dayT + dt / DAY_LENGTH_SECONDS) % 1;
    const theta = dayT * Math.PI * 2;
    const elevation = Math.sin(theta);
    const dayFactor = smoothstep(-0.02, 0.28, elevation);
    const nightFactor = 1 - smoothstep(-0.24, 0, elevation);
    const duskWeight = Math.max(0, 1 - Math.abs(elevation) / 0.32) * (1 - nightFactor);

    scratchTop.copy(PALETTE.night.skyTop).lerp(PALETTE.day.skyTop, dayFactor).lerp(PALETTE.dusk.skyTop, duskWeight * 0.8);
    scratchBottom.copy(PALETTE.night.skyBottom).lerp(PALETTE.day.skyBottom, dayFactor).lerp(PALETTE.dusk.skyBottom, duskWeight * 0.8);
    scratchFog.copy(PALETTE.night.fog).lerp(PALETTE.day.fog, dayFactor).lerp(PALETTE.dusk.fog, duskWeight * 0.8);
    skyUniforms.topColor.value.copy(scratchTop);
    skyUniforms.bottomColor.value.copy(scratchBottom);
    if (scene.fog) scene.fog.color.copy(scratchFog);

    scratchDir.set(Math.cos(theta), Math.sin(theta), 0.35).normalize();
    if (elevation < 0) scratchDir.negate(); // moon rises opposite the sun
    keyLight.position.copy(focus).addScaledVector(scratchDir, SUN_ORBIT_RADIUS);
    keyLight.target.position.copy(focus);
    keyLight.target.updateMatrixWorld();

    if (elevation >= 0) {
      scratchLight.copy(PALETTE.day.sun).lerp(PALETTE.dusk.sun, duskWeight);
      keyLight.intensity = dayFactor * 2.6 + duskWeight * 0.5;
    } else {
      scratchLight.copy(PALETTE.night.sun);
      keyLight.intensity = nightFactor * 0.5;
    }
    keyLight.color.copy(scratchLight);

    scratchHemiSky.copy(PALETTE.night.hemiSky).lerp(PALETTE.day.hemiSky, dayFactor).lerp(PALETTE.dusk.hemiSky, duskWeight * 0.6);
    scratchHemiGround.copy(PALETTE.night.hemiGround).lerp(PALETTE.day.hemiGround, dayFactor);
    hemisphere.color.copy(scratchHemiSky);
    hemisphere.groundColor.copy(scratchHemiGround);
    hemisphere.intensity = 0.22 + dayFactor * 0.6;

    // Street lights and windows come on as the sun drops below the horizon.
    const lampFactor = 1 - smoothstep(-0.08, 0.1, elevation);
    lampGlowMaterial.emissiveIntensity = lampFactor * 2;
    windowMaterial.emissiveIntensity = lampFactor * 1;
    for (const glow of glowMaterials) glow.material.emissiveIntensity = lampFactor * glow.intensity;
    for (const light of nightLights) light.intensity = lampFactor * 45;

    starMaterial.opacity = nightFactor * 0.9;
    stars.rotation.z = theta;
  }

  return {
    update,
    getTimeOfDay: () => dayT,
  };
}
