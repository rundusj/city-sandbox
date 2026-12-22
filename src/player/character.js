import * as THREE from 'three';

/** Walk-cycle phase advanced per metre travelled (shared by every walker). */
export const STRIDE_RATE = 1.55;

/** One flat Lambert per colour, created on first use and reused by every
 * character built from this factory — five executives cost a handful of
 * materials, not five full sets. */
const sharedMaterials = new Map();

/**
 * Get the shared flat material for a colour.
 * @param {number} hex Colour as a 0xRRGGBB integer.
 * @returns {THREE.MeshLambertMaterial} Material shared by every same-coloured part.
 */
function sharedMaterial(hex) {
  let material = sharedMaterials.get(hex);
  if (!material) {
    material = new THREE.MeshLambertMaterial({ color: hex });
    sharedMaterials.set(hex, material);
  }
  return material;
}

/**
 * Assemble a boxy low-poly character facing +Z, with pivots arranged so limbs
 * rotate from shoulders and hips. One factory serves the player and every
 * NPC: colour options distinguish them, and the optional pieces (shirt,
 * tie, goatee, cap, lapel pin) appear only when their colour is provided —
 * a character with no options is the plain Ashley delivery uniform.
 * @param {Object} [options] Appearance options.
 * @param {number} [options.skinColor=0xdfb08c] Skin colour (head).
 * @param {number} [options.eyesColor=0x202020] Eye colour — two small dark
 *   dots mounted on the face (+Z) side of the head. Eyes are always on:
 *   without them a plain skin-tone box reads as "no face", especially at
 *   game distance.
 * @param {number|null} [options.hairColor=0x3a2b22] Hair colour, or null for
 *   a bare bald head.
 * @param {boolean} [options.recedingHairline=false] Slide the hair box back
 *   and up for a receding hairline.
 * @param {number|null} [options.goateeColor=null] Chin goatee colour, or null
 *   for a clean-shaven chin.
 * @param {number|null} [options.beardColor=null] Optional jaw-line beard — a
 *   wider block along the chin just below the goatee strip, for a fuller
 *   trimmed beard. Pair it with the same colour as goateeColor; null leaves
 *   the goatee (or bare chin) alone.
 * @param {number|null} [options.capColor=null] Flat company-cap colour, or
 *   null for bare hair.
 * @param {number} [options.jacketColor=0x1f2733] Jacket/suit colour (torso and arms).
 * @param {number} [options.pantsColor=0x33507a] Trousers colour.
 * @param {number|null} [options.shirtColor=null] Shirt colour — adds a thin
 *   chest strip (jacket worn open) topped by a visible collar V — or null
 *   for a closed jacket.
 * @param {number|null} [options.tieColor=null] Tie colour — a thin strip down
 *   the chest over the shirt, or null for an open collar.
 * @param {number|null} [options.tiePatternColor=null] Optional diagonal-stripe
 *   colour overlaid on the tie so it reads as patterned.
 * @param {number|null} [options.pinColor=null] Optional tiny lapel pin on the
 *   left chest.
 * @param {number} [options.shoeColor=0x22252b] Shoe colour.
 * @returns {{group: THREE.Group, parts: Object<string, THREE.Object3D>}}
 *   Character root (the caller adds it to the scene) and its animatable
 *   parts (`body`, `leftArm`, `rightArm`, `leftLeg`, `rightLeg`).
 */
export function createCharacter(options = {}) {
  const skin = sharedMaterial(options.skinColor ?? 0xdfb08c);
  const jacket = sharedMaterial(options.jacketColor ?? 0x1f2733);
  const pants = sharedMaterial(options.pantsColor ?? 0x33507a);
  const shoes = sharedMaterial(options.shoeColor ?? 0x22252b);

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

  // Torso and head — the same core proportions every character shares.
  addPart(body, new THREE.BoxGeometry(0.74, 0.9, 0.42), jacket, 0, 1.35, 0);
  addPart(body, new THREE.BoxGeometry(0.48, 0.48, 0.48), skin, 0, 2.09, 0);

  // Eyes on the face side of the head. The model's facing convention is +Z:
  // the goatee, shirt V and cap brim all sit on +Z, and every yaw in the
  // game (faceYaw, the walk cycle, patrol turns) points local +Z forward.
  // So the eyes go on +Z too — small dark dots a hair proud of the face so
  // they break the head's silhouette at distance.
  const eyes = sharedMaterial(options.eyesColor ?? 0x202020);
  for (const side of [-1, 1]) {
    addPart(body, new THREE.BoxGeometry(0.07, 0.07, 0.03), eyes, side * 0.105, 2.14, 0.25);
  }

  // Hair sits on the crown; null leaves the bald scalp. A receding hairline
  // slides the same box back and up so the forehead shows.
  if (options.hairColor != null) {
    const hair = sharedMaterial(options.hairColor);
    if (options.recedingHairline) {
      addPart(body, new THREE.BoxGeometry(0.52, 0.16, 0.44), hair, 0, 2.39, -0.05);
    } else {
      addPart(body, new THREE.BoxGeometry(0.52, 0.16, 0.52), hair, 0, 2.37, 0);
    }
  }
  if (options.goateeColor != null) {
    const goatee = sharedMaterial(options.goateeColor);
    addPart(body, new THREE.BoxGeometry(0.18, 0.11, 0.05), goatee, 0, 1.92, 0.255);
  }
  if (options.beardColor != null) {
    const beard = sharedMaterial(options.beardColor);
    // Jaw-line beard: a wider block along the chin just below the goatee
    // strip, hanging a touch under the jaw — subtle and blocky.
    addPart(body, new THREE.BoxGeometry(0.42, 0.1, 0.055), beard, 0, 1.855, 0.255);
  }
  if (options.capColor != null) {
    const cap = sharedMaterial(options.capColor);
    addPart(body, new THREE.BoxGeometry(0.56, 0.13, 0.56), cap, 0, 2.51, 0);
    addPart(body, new THREE.BoxGeometry(0.5, 0.05, 0.2), cap, 0, 2.47, 0.36);
  }

  // Open jacket over a shirt: a thin strip down the chest plus two collar
  // halves angled into the V under the chin.
  if (options.shirtColor != null) {
    const shirt = sharedMaterial(options.shirtColor);
    addPart(body, new THREE.BoxGeometry(0.2, 0.88, 0.04), shirt, 0, 1.36, 0.215);
    for (const side of [-1, 1]) {
      const collar = addPart(
        body, new THREE.BoxGeometry(0.13, 0.18, 0.02), shirt, side * 0.085, 1.73, 0.245,
      );
      collar.rotation.z = -side * 0.5; // bottoms slope toward the V's point
    }
  }
  if (options.tieColor != null) {
    const tie = sharedMaterial(options.tieColor);
    addPart(body, new THREE.BoxGeometry(0.11, 0.56, 0.03), tie, 0, 1.5, 0.25);
    if (options.tiePatternColor != null) {
      const pattern = sharedMaterial(options.tiePatternColor);
      // Alternating diagonal stripes, slightly wider than the tie so their
      // ends poke out and read as a pattern from game distance.
      [[1.64, 1], [1.5, -1], [1.36, 1]].forEach(([y, dir]) => {
        const stripe = addPart(
          body, new THREE.BoxGeometry(0.13, 0.035, 0.015), pattern, 0, y, 0.272,
        );
        stripe.rotation.z = dir * 0.6;
      });
    }
  }
  if (options.pinColor != null) {
    const pin = sharedMaterial(options.pinColor);
    addPart(body, new THREE.BoxGeometry(0.07, 0.07, 0.035), pin, 0.17, 1.52, 0.225);
  }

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
 * Animate the shared walk cycle: limbs swing with stride, the body bobs
 * slightly, and everything relaxes back to rest when the character stops.
 * @param {Object<string, THREE.Object3D>} parts Animatable parts from createCharacter.
 * @param {number} phase Walk-cycle phase in radians.
 * @param {number} speed Current horizontal speed.
 * @param {number} dt Frame time in seconds.
 * @param {number} walkSpeed Speed that counts as one full, natural stride —
 *   the player passes their walk speed, an NPC passes its own pace.
 */
export function animateWalk(parts, phase, speed, dt, walkSpeed) {
  const swing = Math.min(speed / walkSpeed, 1.5);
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
