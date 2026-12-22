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
 * @param {number} [options.eyesColor=0x202020] Pupil colour inside the white
 *   sclera. Eyes are always on and read as eyes — a white box with a dark
 *   pupil mounted proud of it — not as two specks; without them a plain
 *   skin-tone box reads as "no face", especially at game distance.
 * @param {number|null} [options.hairColor=0x3a2b22] Hair colour, or null for
 *   a bare bald head.
 * @param {'short'|'bald'|'receding'|'swept'} [options.hairStyle] Shaped hair
 *   build: 'short' adds a back-of-head panel and sideburns to the cap,
 *   'bald' is bare, 'receding' keeps the slid-back cap plus temple patches,
 *   'swept' raises a thicker swept-back cap with back panel and side
 *   volume. Omitted, the legacy options apply unchanged: hair colour alone
 *   is the plain cap, recedingHairline slides it back.
 * @param {boolean} [options.recedingHairline=false] Legacy: slide the hair
 *   box back and up for a receding hairline (superseded by hairStyle).
 * @param {number|null} [options.eyebrowColor] Brow colour — two thin boxes
 *   above the eyes. Defaults to the hair colour (or a neutral brown on a
 *   bald head).
 * @param {number} [options.eyebrowHeight=0.025] Brow thickness, for thicker
 *   statement brows.
 * @param {'teeth'|'line'|'none'} [options.smile='none'] Mouth: 'teeth' is a
 *   big white grin with a dark lip border around it, 'line' a thin closed
 *   dark strip, 'none' no mouth at all.
 * @param {number|null} [options.goateeColor=null] Chin goatee colour, or null
 *   for a clean-shaven chin. The strip sits below the mouth so a smile stays
 *   visible above it.
 * @param {number|null} [options.beardColor=null] Full mouth-framing beard —
 *   jaw-side boxes, a chin box and a mustache strip above the lip, with the
 *   mouth/smile visible between mustache and chin beard. Supersedes the
 *   goatee when set; null leaves the goatee (or bare chin) alone.
 * @param {number|null} [options.capColor=null] Flat company-cap colour, or
 *   null for bare hair.
 * @param {number} [options.jacketColor=0x1f2733] Jacket/suit colour (torso and arms).
 * @param {number} [options.pantsColor=0x33507a] Trousers colour.
 * @param {number|null} [options.shirtColor=null] Shirt colour — adds a thin
 *   chest strip (jacket worn open) topped by a visible collar V — or null
 *   for a closed jacket.
 * @param {boolean} [options.lapels=false] Two narrow jacket-coloured boxes
 *   angled slightly, flanking the shirt collar V — suit lapels.
 * @param {number|null} [options.pocketSquareColor=null] Optional small box
 *   on the left chest (breast-pocket square).
 * @param {number|null} [options.tieColor=null] Tie colour — a thin strip down
 *   the chest over the shirt, or null for an open collar.
 * @param {number|null} [options.tiePatternColor=null] Optional diagonal-stripe
 *   colour overlaid on the tie so it reads as patterned.
 * @param {number|null} [options.pinColor=null] Optional tiny lapel pin on the
 *   left chest — mounted proud of the lapel when lapels are on.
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
  // the mouth, goatee and cap brim all sit on +Z, and every yaw in the
  // game (faceYaw, the walk cycle, patrol turns) points local +Z forward.
  // So the eyes go on +Z too — a white sclera box proud of the face with a
  // dark pupil mounted on it, two layers so they read as eyes (white +
  // iris) at game distance instead of two specks.
  const eyes = sharedMaterial(options.eyesColor ?? 0x202020);
  const white = sharedMaterial(0xf4f2ee); // sclera, teeth, pocket square
  for (const side of [-1, 1]) {
    addPart(body, new THREE.BoxGeometry(0.11, 0.075, 0.03), white, side * 0.105, 2.14, 0.25);
    addPart(body, new THREE.BoxGeometry(0.045, 0.05, 0.02), eyes, side * 0.105, 2.14, 0.27);
  }

  // Eyebrows — thin boxes above the eyes, tinted per character (hair colour
  // by default, a neutral brown on a bald head) and optionally thickened.
  const brows = sharedMaterial(options.eyebrowColor ?? options.hairColor ?? 0x4a3626);
  const browHeight = options.eyebrowHeight ?? 0.025;
  for (const side of [-1, 1]) {
    addPart(body, new THREE.BoxGeometry(0.12, browHeight, 0.02), brows, side * 0.105, 2.215, 0.245);
  }

  // Hair sits on the crown; hairStyle picks a shaped build, and without one
  // the legacy options apply unchanged (hair colour alone is the plain cap,
  // recedingHairline slides it back). Null colour leaves the bald scalp.
  const hair = options.hairColor != null ? sharedMaterial(options.hairColor) : null;
  if (options.hairStyle === 'short' && hair) {
    // Dark, neat: cap plus a back-of-head panel and two sideburns.
    addPart(body, new THREE.BoxGeometry(0.52, 0.16, 0.52), hair, 0, 2.37, 0);
    addPart(body, new THREE.BoxGeometry(0.5, 0.2, 0.06), hair, 0, 2.27, -0.25);
    for (const side of [-1, 1]) {
      addPart(body, new THREE.BoxGeometry(0.05, 0.15, 0.06), hair, side * 0.23, 2.225, 0.1);
    }
  } else if (options.hairStyle === 'receding' && hair) {
    // Slid-back cap plus small temple-back patches — a high bare forehead.
    addPart(body, new THREE.BoxGeometry(0.52, 0.16, 0.44), hair, 0, 2.39, -0.05);
    for (const side of [-1, 1]) {
      addPart(body, new THREE.BoxGeometry(0.05, 0.12, 0.2), hair, side * 0.245, 2.27, -0.1);
    }
  } else if (options.hairStyle === 'swept' && hair) {
    // Thick swept-back look: a slightly taller cap, a back panel and side
    // volume biasing toward the back of the head.
    addPart(body, new THREE.BoxGeometry(0.52, 0.2, 0.52), hair, 0, 2.39, 0);
    addPart(body, new THREE.BoxGeometry(0.5, 0.24, 0.06), hair, 0, 2.31, -0.25);
    for (const side of [-1, 1]) {
      addPart(body, new THREE.BoxGeometry(0.06, 0.2, 0.3), hair, side * 0.25, 2.29, -0.05);
    }
  } else if (options.hairStyle === 'bald' || hair == null) {
    // 'bald' (or no hair colour): the bare scalp shows.
  } else if (options.recedingHairline) {
    addPart(body, new THREE.BoxGeometry(0.52, 0.16, 0.44), hair, 0, 2.39, -0.05);
  } else {
    addPart(body, new THREE.BoxGeometry(0.52, 0.16, 0.52), hair, 0, 2.37, 0);
  }
  if (options.beardColor != null) {
    // Full mouth-framing beard: jaw-side boxes, a chin box and a mustache
    // strip above the lip — the mouth/smile shows between mustache and
    // chin beard. Supersedes the goatee.
    const beard = sharedMaterial(options.beardColor);
    for (const side of [-1, 1]) {
      addPart(body, new THREE.BoxGeometry(0.07, 0.16, 0.05), beard, side * 0.185, 1.93, 0.245);
    }
    addPart(body, new THREE.BoxGeometry(0.32, 0.1, 0.05), beard, 0, 1.895, 0.245);
    addPart(body, new THREE.BoxGeometry(0.26, 0.045, 0.05), beard, 0, 2.042, 0.245);
  } else if (options.goateeColor != null) {
    // Chin goatee: a strip below the mouth, so a configured smile stays
    // visible above it.
    const goatee = sharedMaterial(options.goateeColor);
    addPart(body, new THREE.BoxGeometry(0.18, 0.11, 0.05), goatee, 0, 1.9, 0.255);
  }

  // Mouth under the nose area: 'teeth' is a big white grin inside a dark
  // lip border (the teeth box sits proud of the border so the white strip
  // reads with dark around it), 'line' a thin closed dark strip.
  if (options.smile === 'teeth') {
    addPart(body, new THREE.BoxGeometry(0.18, 0.055, 0.02), eyes, 0, 1.99, 0.245);
    addPart(body, new THREE.BoxGeometry(0.16, 0.035, 0.02), white, 0, 1.99, 0.255);
  } else if (options.smile === 'line') {
    addPart(body, new THREE.BoxGeometry(0.14, 0.025, 0.02), eyes, 0, 1.99, 0.245);
  }
  if (options.capColor != null) {
    const cap = sharedMaterial(options.capColor);
    addPart(body, new THREE.BoxGeometry(0.56, 0.13, 0.56), cap, 0, 2.51, 0);
    addPart(body, new THREE.BoxGeometry(0.5, 0.05, 0.2), cap, 0, 2.47, 0.36);
  }

  // Open jacket over a shirt: a thin strip down the chest plus two collar
  // halves angled into the V under the chin. Suit lapels — narrow
  // jacket-coloured boxes angled slightly — flank the collar V.
  if (options.shirtColor != null) {
    const shirt = sharedMaterial(options.shirtColor);
    addPart(body, new THREE.BoxGeometry(0.2, 0.88, 0.04), shirt, 0, 1.36, 0.215);
    for (const side of [-1, 1]) {
      const collar = addPart(
        body, new THREE.BoxGeometry(0.13, 0.18, 0.02), shirt, side * 0.085, 1.73, 0.245,
      );
      collar.rotation.z = -side * 0.5; // bottoms slope toward the V's point
      if (options.lapels) {
        const lapel = addPart(
          body, new THREE.BoxGeometry(0.09, 0.32, 0.02), jacket, side * 0.14, 1.64, 0.235,
        );
        lapel.rotation.z = side * 0.15; // bottoms flare outward, opening the V
      }
    }
  }
  if (options.pocketSquareColor != null) {
    // Breast-pocket square on the left chest, clear of the lapel's flare.
    const square = sharedMaterial(options.pocketSquareColor);
    addPart(body, new THREE.BoxGeometry(0.07, 0.05, 0.02), square, 0.25, 1.56, 0.215);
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
    // With lapels the pin rides ON the lapel, so it mounts proud of it;
    // without, it sits straight on the chest as before.
    const pinZ = options.lapels ? 0.252 : 0.225;
    addPart(body, new THREE.BoxGeometry(0.07, 0.07, 0.035), pin, 0.17, 1.52, pinZ);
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
