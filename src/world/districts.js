import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ASHLEY_ORANGE, ASHLEY_CHARCOAL, ASHLEY_ORANGE_CSS, ASHLEY_CHARCOAL_CSS, ASHLEY_INK_CSS,
} from '../ui/palette.js';
import { FOLIAGE_COLORS } from './materials.js';
import { drawTracked, fitTrackedSize, createSignMaterial } from './signage.js';

/**
 * Phase-W2 district layer of the ASHLEYCRAFT expansion — nine landmarks in
 * the open ground beyond the city's perimeter ring road, plus the spur-road
 * network that connects each of them back to the ring:
 *
 *  - One Ashley Plaza (World Headquarters) — the world's tallest structure,
 *    a glass-and-stone tower with a giant orange Ashley "A" on its crown;
 *  - Factory District — the Ashley Manufacturing Plant with smokestacks,
 *    conveyor bridges and a loading-dock row;
 *  - Distribution Valley — the Ashley Distribution Center warehouse with
 *    dock doors, pallet stacks, forklifts and box trucks;
 *  - Logistics Loop — the Ashley Trucking Terminal with a fuel canopy,
 *    roll-up-door bays and parked semis;
 *  - Arcadia Origins — the Founder's rustic sawmill workshop;
 *  - Wanek Way — the monumental brick Wanek Legacy Hall;
 *  - Outlet Alley — the Ashley Outlet warehouse storefront;
 *  - Dreamland — the Hope to Dream Pavilion with gently floating beds (the
 *    one animated landmark; the bob reuses object transforms only);
 *  - Angels Park — the Ashley's Angels Garden (no building; trellis arch,
 *    festive trees, flower beds, benches, donation stand).
 *
 * Build style matches the city: low-poly boxes/cylinders/cones baked with
 * explicit vertex colours, merged into ONE mesh per district per material,
 * so the whole layer costs ~30 draw calls. Every solid footprint is
 * registered on the city's collision grid; signs and ground aprons register
 * none (same rule as the W1 signage). Each district's sign is a canvas
 * texture (charcoal panel, orange/white type — the HomeStore fascia
 * pattern) whose material is returned in `glowMaterials` so the day/night
 * system lights it at dusk exactly like the W1 signs.
 *
 * Compass note (as in signage.js): north is −Z. Districts north of the city
 * face +Z (south) toward it; southern districts face −Z (north).
 */

/** The perimeter ring's outer edge (ring centrelines ±115, roads 10 wide). */
const RING_EDGE = 120;
/** Half-size of the 1100×1100 ground plane (set in city.js for W2). */
const GROUND_HALF = 550;
/** Districts must sit at least this far from the ring-road edge. */
const MIN_RING_CLEARANCE = 25;
/** Maximum distance of a district centre from the world origin. */
const MAX_CENTER_RADIUS = 250;
/** Minimum centre-to-centre spacing between districts. */
const MIN_DISTRICT_SPACING = 60;
/** Spur-road width, and the thin slab height of aprons/yards. */
const SPUR_WIDTH = 8;
const SLAB_HEIGHT = 0.06;

/**
 * The nine districts, in build order. `name` is the display name; `title`
 * and `subtitle` are the sign layout split, and `signText` is the owner's
 * verbatim sign text (what the title/subtitle rejoin to). `faceYaw` is the
 * yaw the district's signage faces (toward the city / its entrance).
 * @type {Array<{key: string, name: string, signText: string, x: number,
 *   z: number, title: string, subtitle: string | null, faceYaw: number,
 *   wood?: boolean}>}
 */
export const DISTRICT_SPECS = [
  {
    key: 'plaza', name: 'One Ashley Plaza — World Headquarters',
    signText: 'ONE ASHLEY PLAZA — WORLD HEADQUARTERS',
    x: 0, z: -190, title: 'ONE ASHLEY PLAZA', subtitle: 'WORLD HEADQUARTERS', faceYaw: 0,
  },
  {
    key: 'factory', name: 'Ashley Manufacturing',
    signText: 'ASHLEY MANUFACTURING',
    x: 175, z: -85, title: 'ASHLEY MANUFACTURING', subtitle: null, faceYaw: -Math.PI / 2,
  },
  {
    key: 'distribution', name: 'Ashley Distribution Center',
    signText: 'ASHLEY DISTRIBUTION CENTER',
    x: 190, z: 105, title: 'ASHLEY DISTRIBUTION CENTER', subtitle: null, faceYaw: -Math.PI / 2,
  },
  {
    key: 'logistics', name: 'Ashley Trucking Terminal',
    signText: 'ASHLEY TRUCKING TERMINAL',
    x: 95, z: 170, title: 'ASHLEY TRUCKING TERMINAL', subtitle: null, faceYaw: Math.PI,
  },
  {
    key: 'arcadia', name: 'Arcadia Origins — Where It Began, 1945',
    signText: 'ARCADIA ORIGINS — WHERE IT BEGAN, 1945',
    x: -165, z: -165, title: 'ARCADIA ORIGINS', subtitle: 'WHERE IT BEGAN, 1945',
    faceYaw: Math.PI / 4, wood: true,
  },
  {
    key: 'wanek', name: 'Wanek Legacy Hall',
    signText: 'WANEK LEGACY HALL',
    x: -180, z: 60, title: 'WANEK LEGACY HALL', subtitle: null, faceYaw: Math.PI / 2,
  },
  {
    key: 'outlet', name: 'Ashley Outlet — Clearance',
    signText: 'ASHLEY OUTLET — CLEARANCE',
    x: 28, z: 182, title: 'ASHLEY OUTLET', subtitle: 'CLEARANCE', faceYaw: Math.PI,
  },
  {
    key: 'dreamland', name: 'Hope to Dream Pavilion',
    signText: 'HOPE TO DREAM PAVILION',
    x: -175, z: 170, title: 'HOPE TO DREAM PAVILION', subtitle: null, faceYaw: 3 * Math.PI / 4,
  },
  {
    key: 'angels', name: "Ashley's Angels Garden",
    signText: "ASHLEY'S ANGELS GARDEN",
    x: -85, z: 190, title: "ASHLEY'S ANGELS GARDEN", subtitle: null, faceYaw: Math.PI,
  },
];

// ---------------------------------------------------------------------------
// Shared district colours (the brand palette + the city's surface tones).
// ---------------------------------------------------------------------------
const COLOR = {
  orange: new THREE.Color(ASHLEY_ORANGE),
  charcoal: new THREE.Color(ASHLEY_CHARCOAL),
  white: new THREE.Color(0xf2f0ec),
  stoneLight: new THREE.Color(0xa9a49a),
  stoneMid: new THREE.Color(0x96918a),
  stone: new THREE.Color(0x8f8a80),
  glassGreen: new THREE.Color(0x3f5f52),
  towerDark: new THREE.Color(0x2b2d2f),
  steelWall: new THREE.Color(0x6f7680),
  steelWall2: new THREE.Color(0x7a8290),
  steelDark: new THREE.Color(0x4c525a),
  asphalt: new THREE.Color(0x3f4247),
  conveyor: new THREE.Color(0x3c4045),
  stackDark: new THREE.Color(0x3a3d40),
  doorDark: new THREE.Color(0x35383c),
  smoke: new THREE.Color(0xbfc3c7),
  wallGray: new THREE.Color(0x8b95a1),
  wallGray2: new THREE.Color(0x9a948a),
  roofGray: new THREE.Color(0x6e7378),
  marking: new THREE.Color(0xd8dad0),
  crate: new THREE.Color(0xa07a52),
  pallet: new THREE.Color(0x8a6a4a),
  doorLight: new THREE.Color(0xb8bcc0),
  canopyGray: new THREE.Color(0x9aa0a3),
  postDark: new THREE.Color(0x3f4448),
  hutCream: new THREE.Color(0xd8d2c4),
  steelBlue: new THREE.Color(0x5a6b7d),
  woodWall: new THREE.Color(0x8a6a4a),
  woodLight: new THREE.Color(0x9a7a52),
  woodDark: new THREE.Color(0x7a5c40),
  timber: new THREE.Color(0x4a3826),
  log: new THREE.Color(0x6b4a34),
  windowWarm: new THREE.Color(0xd9a75e),
  dirt: new THREE.Color(0x6b5138),
  sawSteel: new THREE.Color(0x9aa2a8),
  sawHub: new THREE.Color(0x565c60),
  brick: new THREE.Color(0x9a4f3f),
  brickDark: new THREE.Color(0x7c3f31),
  whiteStone: new THREE.Color(0xd8d5cc),
  stonePlinth: new THREE.Color(0xb0aba0),
  glassDark: new THREE.Color(0x2a3846),
  pastelBlue: new THREE.Color(0xa9c6de),
  whitePale: new THREE.Color(0xe8eef2),
  linen: new THREE.Color(0xf0f0ea),
  orangeSoft: new THREE.Color(0xf8a75e),
  lawn: new THREE.Color(0x5d8a4a),
  soil: new THREE.Color(0x4a3a2c),
  red: new THREE.Color(0xc0452f),
  yellow: new THREE.Color(0xe0b83a),
  trunk: new THREE.Color(0x6b4a34),
};

// ---------------------------------------------------------------------------
// Vertex-colour batch collector (the city.js batching pattern, local to the
// district layer so city.js stays untouched beyond the envelope changes).
// ---------------------------------------------------------------------------

/**
 * Bake an explicit colour into a geometry's vertices and normalise it to
 * non-indexed form (mirrors city.js's colorize).
 * @param {THREE.BufferGeometry} geo Geometry to bake.
 * @param {THREE.Color} color Explicit colour for every vertex.
 * @returns {THREE.BufferGeometry} The bakeable geometry.
 */
function colorize(geo, color) {
  const plain = geo.index ? geo.toNonIndexed() : geo;
  if (plain !== geo) geo.dispose();
  const count = plain.attributes.position.count;
  const shades = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    shades[i * 3] = color.r;
    shades[i * 3 + 1] = color.g;
    shades[i * 3 + 2] = color.b;
  }
  plain.setAttribute('color', new THREE.BufferAttribute(shades, 3));
  return plain;
}

/**
 * Create a district's geometry collector: coloured boxes, cylinders and
 * cones accumulate and merge into one geometry at the end, so a whole
 * district renders in a single draw call per material.
 * @returns {{
 *   box: Function, cylinder: Function, cone: Function,
 *   merged: () => THREE.BufferGeometry | null,
 * }} Push helpers and the final merge.
 */
function createBatch() {
  const geometries = [];
  // Verification manifest: every pushed solid records its build parameters
  // (the caller converts district-local frames to world) so the W2 harness
  // can audit coplanar faces on the real built geometry. Cylinders and
  // cones are recorded too, but the audit only compares boxes.
  const manifest = [];
  const hexOf = (color) =>
    (Math.round(color.r * 255) << 16) | (Math.round(color.g * 255) << 8) | Math.round(color.b * 255);
  const push = (geo, color, x, y, z) => {
    const baked = colorize(geo, color);
    baked.translate(x, y, z);
    geometries.push(baked);
  };
  return {
    /** Build manifest of everything pushed so far (local frame). */
    manifest,
    /**
     * Append a coloured box.
     * @param {number} w X extent. @param {number} h Y extent.
     * @param {number} d Z extent. @param {number} x Centre X.
     * @param {number} y Centre Y. @param {number} z Centre Z.
     * @param {THREE.Color} color Explicit colour.
     * @param {number} [rotY] Y rotation applied before the translate.
     * @param {number} [rotX] X rotation applied before the translate
     *   (after the Y rotation) — gable roofs and chutes.
     */
    box(w, h, d, x, y, z, color, rotY = 0, rotX = 0) {
      manifest.push({ w, h, d, x, y, z, rotY, rotX, color: hexOf(color) });
      const geo = new THREE.BoxGeometry(w, h, d);
      if (rotY) geo.rotateY(rotY);
      if (rotX) geo.rotateX(rotX);
      push(geo, color, x, y, z);
    },
    /**
     * Append a coloured vertical cylinder.
     * @param {number} rTop Top radius. @param {number} rBottom Bottom radius.
     * @param {number} h Height. @param {number} segments Radial segments.
     * @param {number} x Centre X. @param {number} y Centre Y.
     * @param {number} z Centre Z. @param {THREE.Color} color Explicit colour.
     * @param {{rotX?: number, rotZ?: number}} [rot] Optional pre-translate
     *   rotations (the horizontal water-saw blade and the chipper's wheels).
     */
    cylinder(rTop, rBottom, h, segments, x, y, z, color, rot = {}) {
      manifest.push({ cyl: true, rTop, rBottom, h, segments, x, y, z, color: hexOf(color) });
      const geo = new THREE.CylinderGeometry(rTop, rBottom, h, segments);
      if (rot.rotX) geo.rotateX(rot.rotX);
      if (rot.rotZ) geo.rotateZ(rot.rotZ);
      push(geo, color, x, y, z);
    },
    /**
     * Append a coloured cone (pyramid-ish turret roofs, tree tiers).
     * @param {number} r Base radius. @param {number} h Height.
     * @param {number} segments Radial segments.
     * @param {number} x Centre X. @param {number} y Centre Y.
     * @param {number} z Centre Z. @param {THREE.Color} color Explicit colour.
     */
    cone(r, h, segments, x, y, z, color) {
      manifest.push({ cone: true, r, h, segments, x, y, z, color: hexOf(color) });
      push(new THREE.ConeGeometry(r, h, segments), color, x, y, z);
    },
    /**
     * Merge everything collected so far.
     * @returns {THREE.BufferGeometry | null} Merged geometry, or null when
     *   nothing was collected (the caller skips creating a mesh).
     */
    merged() {
      if (geometries.length === 0) return null;
      const merged = mergeGeometries(geometries, false);
      for (const geo of geometries) geo.dispose();
      return merged;
    },
  };
}

// ---------------------------------------------------------------------------
// Sign artwork — canvas textures drawn with the shared signage.js helpers.
// ---------------------------------------------------------------------------

/**
 * Draw a district sign panel: charcoal field with a thin orange frame, the
 * district name in huge orange tracked type and an optional white subtitle
 * below it. The `wood` variant draws weathered planks and dark carved type
 * instead (the Founder's rough-wood sign). Layout is relative to the canvas
 * size, exactly like the W1 billboard painter.
 * @param {string} title District name (top line, orange).
 * @param {string | null} subtitle Optional second line (white).
 * @param {{wood?: boolean}} [opts] Style switches.
 * @returns {HTMLCanvasElement} Canvas ready to be wrapped in a texture.
 */
export function drawDistrictSignCanvas(title, subtitle, opts = {}) {
  const width = 1536;
  const height = subtitle ? 560 : 420;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (opts.wood) {
    // Rough plank field: vertical boards with grain-tone variation.
    const planks = 9;
    for (let p = 0; p < planks; p++) {
      const tone = 0.82 + ((p * 37) % 10) / 40;
      ctx.fillStyle = `rgb(${Math.round(138 * tone)}, ${Math.round(106 * tone)}, ${Math.round(74 * tone)})`;
      ctx.fillRect((p * width) / planks, 0, width / planks + 1, height);
      ctx.fillStyle = 'rgba(30, 20, 10, 0.35)';
      ctx.fillRect((p * width) / planks, 0, 3, height);
    }
    ctx.strokeStyle = '#4a3826';
    ctx.lineWidth = 16;
    ctx.strokeRect(14, 14, width - 28, height - 28);
  } else {
    ctx.fillStyle = ASHLEY_CHARCOAL_CSS;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(246, 140, 44, 0.65)';
    ctx.lineWidth = 6;
    ctx.strokeRect(24, 24, width - 48, height - 48);
  }

  const titleColor = opts.wood ? '#2e2114' : ASHLEY_ORANGE_CSS;
  const subtitleColor = opts.wood ? 'rgba(46, 33, 20, 0.9)' : '#f4f2ee';
  const titleSize = fitTrackedSize(ctx, title, width - 130, subtitle ? 150 : 190, 0.06);
  if (subtitle) {
    const lineHeight = titleSize * 1.24;
    drawTracked(ctx, title, `900 ${titleSize}px system-ui, "Segoe UI", sans-serif`,
      titleColor, width / 2, height / 2 - lineHeight * 0.18, titleSize * 0.06);
    const subSize = fitTrackedSize(ctx, subtitle, width - 170, 86, 0.14);
    drawTracked(ctx, subtitle, `800 ${subSize}px system-ui, "Segoe UI", sans-serif`,
      subtitleColor, width / 2, height / 2 + lineHeight * 0.62, subSize * 0.14);
  } else {
    drawTracked(ctx, title, `900 ${titleSize}px system-ui, "Segoe UI", sans-serif`,
      titleColor, width / 2, height / 2 + titleSize * 0.35, titleSize * 0.06);
  }
  return canvas;
}

/**
 * Draw the giant orange Ashley "A" for the HQ tower's crown: solid orange
 * letter on a charcoal field — the brand mark at monument scale.
 * @returns {HTMLCanvasElement} Canvas ready to be wrapped in a texture.
 */
function drawCrownACanvas() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = ASHLEY_CHARCOAL_CSS;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(246, 140, 44, 0.5)';
  ctx.lineWidth = 12;
  ctx.strokeRect(16, 16, size - 32, size - 32);
  ctx.fillStyle = ASHLEY_ORANGE_CSS;
  ctx.font = '900 380px system-ui, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('A', size / 2, size / 2 + 134);
  ctx.textAlign = 'left';
  return canvas;
}

/**
 * Draw the Outlet's tilted clearance banner: alternating orange/red stripes
 * with CLEARANCE in heavy charcoal type across the middle.
 * @returns {HTMLCanvasElement} Canvas ready to be wrapped in a texture.
 */
function drawClearanceBannerCanvas() {
  const width = 1280;
  const height = 232;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const stripes = 4;
  for (let s = 0; s < stripes; s++) {
    ctx.fillStyle = s % 2 === 0 ? ASHLEY_ORANGE_CSS : '#b03a2e';
    ctx.fillRect(0, (s * height) / stripes, width, height / stripes + 1);
  }
  drawTracked(ctx, 'CLEARANCE', '900 150px system-ui, "Segoe UI", sans-serif',
    ASHLEY_INK_CSS, width / 2, height / 2 + 54, 10);
  return canvas;
}

// ---------------------------------------------------------------------------
// Sign mounting (the W1 patterns, local and lightweight).
// ---------------------------------------------------------------------------

/** Half-depth offsets: the sign plane rides a hair proud of its backing. */
const SIGN_PLANE_OFFSET = 0.26;
const SIGN_PYLON_OFFSET = 0.29;

/**
 * Mount a textured sign plane on a charcoal backing box the builder already
 * placed (centred at x/z). Adds the canvas plane facing `faceYaw`; a
 * `pylon` sign gets a second back-facing plane so a freestanding panel
 * never shows a blank side. The material is pushed to `glowMaterials` for
 * the dusk wiring.
 * @param {THREE.Group} parent Group to add the plane(s) to.
 * @param {HTMLCanvasElement} canvas Sign artwork.
 * @param {number} w Plane width in world units.
 * @param {number} h Plane height in world units.
 * @param {number} x Backing centre X.
 * @param {number} y Backing centre Y.
 * @param {number} z Backing centre Z.
 * @param {number} faceYaw Yaw the artwork should face.
 * @param {{pylon?: boolean}} [opts] Pylon adds the back plane.
 * @param {Array<{material: THREE.MeshLambertMaterial, intensity: number}>} glowMaterials
 *   Dusk-glow wiring list to append to.
 * @param {number} [intensity=1.1] Peak emissive intensity at full dusk.
 */
function mountSign(parent, canvas, w, h, x, y, z, faceYaw, opts, glowMaterials, intensity = 1.1) {
  const material = createSignMaterial(canvas);
  const geometry = new THREE.PlaneGeometry(w, h);
  const nx = Math.sin(faceYaw);
  const nz = Math.cos(faceYaw);
  const offset = opts?.pylon ? SIGN_PYLON_OFFSET : SIGN_PLANE_OFFSET;
  const front = new THREE.Mesh(geometry, material);
  front.position.set(x + nx * offset, y, z + nz * offset);
  front.rotation.y = faceYaw;
  front.castShadow = false;
  parent.add(front);
  if (opts?.pylon) {
    const back = new THREE.Mesh(geometry, material);
    back.position.set(x - nx * offset, y, z - nz * offset);
    back.rotation.y = faceYaw + Math.PI;
    back.castShadow = false;
    parent.add(back);
  }
  glowMaterials.push({ material, intensity });
}

/**
 * Offset (dx, dz) in a district's local frame rotated by yaw — used by the
 * diagonally approached districts (Arcadia, Dreamland) whose entrance-side
 * props sit along the spur direction.
 * @param {number} dx Local X offset. @param {number} dz Local Z offset.
 * @param {number} yaw Rotation applied to the local frame.
 * @returns {{x: number, z: number}} Rotated offset.
 */
function rotOffset(dx, dz, yaw) {
  return { x: dx * Math.cos(yaw) + dz * Math.sin(yaw), z: -dx * Math.sin(yaw) + dz * Math.cos(yaw) };
}

// ---------------------------------------------------------------------------
// District builders. Each receives the district context `d`: cx/cz centre,
// batch push helpers (box/cylinder/cone), the smoke pusher (Factory only),
// the beds registrar (Dreamland only) and collide() for the city grid.
// ---------------------------------------------------------------------------

/**
 * One Ashley Plaza — World Headquarters: the world's tallest structure.
 * Stepped stone podium, glass-and-stone banded tower with corner stone
 * piers, charcoal crown carrying the giant orange "A", and a flag plaza in
 * front (south, toward the city).
 * @param {{box: Function, cylinder: Function, cone: Function, collide: Function}} d
 *   District build context (local coordinates are relative to the centre).
 */
function buildPlaza(d) {
  const { box, cylinder, cone, collide } = d;
  // Stepped podium.
  box(46, 5, 46, 0, 2.5, 0, COLOR.stoneLight);
  box(38, 5, 38, 0, 7.5, 0, COLOR.stoneMid);
  // Twelve alternating glass-green / dark bands with proud glass ribs.
  for (let i = 0; i < 12; i++) {
    const proud = i % 2 === 0;
    box(proud ? 30.4 : 29.6, 4.5, proud ? 30.4 : 29.6, 0, 12.25 + i * 4.5, 0,
      proud ? COLOR.glassGreen : COLOR.towerDark);
  }
  // Four stone corner piers running the full tower height.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(3.4, 54, 3.4, sx * 13.3, 37, sz * 13.3, COLOR.stone);
    }
  }
  // Charcoal crown and stone cap.
  box(31.8, 2.2, 31.8, 0, 65.1, 0, COLOR.charcoal);
  box(33.4, 0.8, 33.4, 0, 66.6, 0, COLOR.stoneLight);
  // Flag plaza (south, toward the city): three poles with static flags.
  const flagColors = [COLOR.orange, COLOR.white, COLOR.charcoal];
  [-12, 0, 12].forEach((px, index) => {
    cylinder(0.12, 0.18, 9, 6, px, 4.55, 38, COLOR.postDark);
    box(2.6, 1.6, 0.08, px + 1.4, 8, 38, flagColors[index]);
  });
  // Plaza corner planters with foliage cones — solid to the player like
  // every other district prop (each registers its footprint AABB).
  for (const [px, pz] of [[-19, 25], [19, 25], [-19, 43], [19, 43]]) {
    box(4, 1, 4, px, 0.56, pz, COLOR.stonePlinth);
    cone(1.5, 2.4, 7, px, 2.3, pz, FOLIAGE_COLORS[(px + pz > 0 ? 2 : 1)]);
    collide(px - 2, pz - 2, px + 2, pz + 2);
  }
  // Fascia sign backing on the podium's upper step (city face), and the
  // crown backing for the giant "A". The crown backing's front face sits at
  // 15.3 — strictly proud of the tower's 15.2 glass ribs it overlaps (no
  // coplanar pair) — and with the standard 0.26 sign-plane offset the panel
  // rides 0.06 proud of it, the same margin as every other fascia sign.
  box(26.6, 3.7, 0.4, 0, 8.3, 19.2, COLOR.charcoal);
  box(15.8, 15.8, 0.4, 0, 57, 15.1, COLOR.charcoal);
  collide(-23.3, -23.3, 23.3, 23.3);
}

/**
 * Factory District — Ashley Manufacturing Plant: two steel halls joined by
 * conveyor bridges on trestles, three dark smokestacks with static
 * translucent plumes, and a loading-dock row facing the city (west).
 * @param {{box: Function, cylinder: Function, collide: Function, smoke: Function}} d
 *   District build context; `smoke` appends translucent plume boxes.
 */
function buildFactory(d) {
  const { box, collide, smoke } = d;
  // Asphalt yard under the complex (east of the loading apron).
  box(106, 0.07, 54, 24, 0.035, 0, COLOR.asphalt);
  // Hall A — the tall hall (city-facing west wall carries the docks).
  box(56, 26, 32, -1, 13, -1, COLOR.steelWall);
  box(57, 0.6, 33, -1, 26.3, -1, COLOR.steelDark);
  for (let k = 0; k < 6; k++) {
    box(0.6, 24, 0.9, -27 + k * 10.4, 12, -16.4, COLOR.steelDark);
    box(0.6, 24, 0.9, -27 + k * 10.4, 12, 16.4, COLOR.steelDark);
  }
  // Hall B — the connected lower hall east of A, with roof vents.
  box(32, 18, 24, 53, 9, -1, COLOR.steelWall2);
  box(33, 0.6, 25, 53, 18.3, -1, COLOR.steelDark);
  for (const vx of [-16, -4, 8, 20]) box(3, 1.5, 3, vx, 27.3, 3, COLOR.steelDark);
  // Three dark smokestacks with stacked translucent plumes.
  const stacks = [[75, -11], [81, 0], [75, 11]];
  for (const [sx, sz] of stacks) {
    box(4.2, 34, 4.2, sx, 17, sz, COLOR.stackDark);
    box(5.2, 0.9, 5.2, sx, 34.45, sz, COLOR.towerDark);
    smoke(3.4, sx, 37.5, sz);
    smoke(4.4, sx + 1.2, 41.5, sz - 0.8);
    smoke(5.4, sx - 1, 46, sz + 1);
    smoke(6.4, sx + 0.8, 51, sz - 0.5);
  }
  // Conveyor bridges between the halls, on trestle legs.
  box(12, 1, 1.7, 32, 8.5, -3, COLOR.conveyor);
  box(12, 1, 1.7, 32, 12, 5, COLOR.conveyor);
  for (const lx of [28.5, 35.5]) {
    box(0.6, 8, 0.6, lx, 4, -3, COLOR.conveyor);
    box(0.6, 12, 0.6, lx, 6, 5, COLOR.conveyor);
  }
  box(12, 1.1, 1.1, 32, 0.75, -8, COLOR.steelDark);
  // Loading-dock row on the city-facing (west) wall.
  for (const dz of [-12, -4, 4, 12]) {
    box(0.3, 3.6, 3.4, -29.1, 1.8, dz, COLOR.doorDark);
    box(0.32, 0.5, 3.6, -29.15, 3.95, dz, COLOR.orange);
    box(0.5, 0.4, 0.4, -29.4, 0.5, dz - 1.9, COLOR.charcoal);
    box(0.5, 0.4, 0.4, -29.4, 0.5, dz + 1.9, COLOR.charcoal);
  }
  // Props: pallet stacks by the docks, crates beside hall B.
  for (const [px, pz] of [[-26.5, -13], [-26.5, 13]]) {
    box(1.6, 0.15, 1.4, px, 0.14, pz, COLOR.pallet);
    box(1.25, 0.95, 1.1, px, 0.7, pz, COLOR.crate);
  }
  for (const [px, pz] of [[57, 13], [61, -9]]) {
    box(1.6, 0.15, 1.4, px, 0.14, pz, COLOR.pallet);
    box(1.2, 0.9, 1.1, px, 0.68, pz, COLOR.crate);
    box(1.05, 0.8, 1, px + 0.1, 1.55, pz - 0.05, COLOR.orange);
  }
  // Fascia sign backing on the city-facing wall: thin along X, long along Z.
  box(0.4, 4, 34.5, -29.2, 21, -1, COLOR.charcoal);
  collide(-29.2, -17.2, 27.2, 15.2);
  collide(36.8, -13.2, 69.2, 11.2);
  for (const [sx, sz] of stacks) collide(sx - 2.3, sz - 2.3, sx + 2.3, sz + 2.3);
}

/**
 * Distribution Valley — Ashley Distribution Center: one giant 120-long
 * warehouse with an orange trim band, six dock doors on the city-facing
 * west wall, palletised box stacks, three forklifts and two parked box
 * trucks.
 * @param {{box: Function, collide: Function}} d District build context.
 */
function buildDistribution(d) {
  const { box, collide } = d;
  // Warehouse volume: 45 wide × 120 long × 22 tall, long axis north–south.
  box(45, 22, 120, -0.5, 11, 0, COLOR.wallGray);
  box(46, 0.6, 121, -0.5, 22.3, 0, COLOR.roofGray);
  // Orange trim band wrapping the whole volume.
  box(45.8, 1.1, 0.35, -0.5, 18.6, -60.15, COLOR.orange);
  box(45.8, 1.1, 0.35, -0.5, 18.6, 60.15, COLOR.orange);
  box(0.35, 1.1, 120.6, -23.3, 18.6, 0, COLOR.orange);
  box(0.35, 1.1, 120.6, 22.3, 18.6, 0, COLOR.orange);
  // Six dock doors on the west (city) face.
  for (const dz of [-47, -31, -15, 1, 17, 33]) {
    box(0.35, 4.5, 5, -23.15, 2.25, dz, COLOR.doorDark);
    box(0.4, 0.4, 5.4, -23.2, 4.75, dz, COLOR.marking);
    box(0.5, 0.4, 0.4, -23.4, 0.5, dz - 2.7, COLOR.charcoal);
    box(0.5, 0.4, 0.4, -23.4, 0.5, dz + 2.7, COLOR.charcoal);
  }
  // Roof plant.
  for (const [ux, uz] of [[-12, -30], [0, 30], [12, -5]]) {
    box(4, 1.6, 4, ux, 23.2, uz, COLOR.steelDark);
  }
  // Two parked box trucks on the apron (cab + van, wheels skipped — the
  // spec asks for these at smaller effort than the driving trucks).
  const truck = (tz, cabColor, vanColor) => {
    box(2.2, 2.3, 2.2, -35.2, 1.15, tz, cabColor);
    box(2.3, 0.4, 1.9, -36.1, 2.45, tz, cabColor);
    box(2.3, 2.6, 5.8, -31.2, 1.35, tz, vanColor);
  };
  truck(-17, COLOR.charcoal, COLOR.white);
  truck(-7, COLOR.orange, COLOR.marking);
  // Palletised cargo clusters along the apron.
  const cargoColors = [COLOR.crate, COLOR.orange, COLOR.charcoal, COLOR.marking];
  for (let c = 0; c < 5; c++) {
    const px = -39 + (c % 3) * 5;
    const pz = -40 + c * 20;
    box(1.7, 0.15, 1.5, px, 0.14, pz, COLOR.pallet);
    box(1.35, 1.05, 1.25, px, 0.75, pz, cargoColors[c % 4]);
    box(1.2, 0.9, 1.15, px + 0.06, 1.72, pz + 0.05, cargoColors[(c + 2) % 4]);
  }
  // Three tiny forklifts: body + mast + forks + overhead guard.
  for (const [fx, fz] of [[-28, -25], [-30, -2], [-27, 20]]) {
    box(1.7, 1.1, 2.7, fx, 0.75, fz, COLOR.orange);
    box(0.18, 2.3, 0.22, fx - 0.95, 1.35, fz, COLOR.postDark);
    box(1.15, 0.09, 0.75, fx - 1.15, 0.32, fz, COLOR.postDark);
    box(1.5, 0.08, 2.2, fx, 1.95, fz, COLOR.postDark);
  }
  // Fascia sign backing on the west wall: thin along X, long along Z (the
  // backing must run ALONG the wall face like the plane does).
  box(0.4, 4, 30.5, -23.2, 16.5, 0, COLOR.charcoal);
  collide(-23.3, -60.2, 22.3, 60.2);
  collide(-37.5, -18.4, -29.9, -15.6);
  collide(-37.5, -8.4, -29.9, -5.6);
}

/**
 * Logistics Loop — Ashley Trucking Terminal: four roll-up-door bays, a
 * fuel-style canopy on posts, four parked semis with varied colours and a
 * dispatch hut, all facing the city (north).
 * @param {{box: Function, collide: Function}} d District build context.
 */
function buildLogistics(d) {
  const { box, collide } = d;
  // Depot hall with the four roll-up doors on its north face.
  box(30, 6.5, 10, 0, 3.25, -7, COLOR.wallGray2);
  box(31, 0.5, 11, 0, 6.75, -7, COLOR.roofGray);
  for (const dx of [-10, -3.4, 3.4, 10]) {
    box(4.8, 4.2, 0.15, dx, 2.1, -12.1, COLOR.doorLight);
    // Scroll ribs run 0.05 narrower than the door so their side faces
    // never sit flush with the door's (0.7-wide ribs at the full width
    // shared the door's exact side planes).
    for (const sy of [1.2, 2.1, 3]) box(4.7, 0.12, 0.2, dx, sy, -12.2, COLOR.steelDark);
  }
  // Fuel-style canopy on four posts, orange fascia strips.
  box(26, 0.7, 13, 5, 6.8, 6, COLOR.canopyGray);
  box(26.3, 0.55, 0.35, 5, 6.55, -0.4, COLOR.orange);
  box(26.3, 0.55, 0.35, 5, 6.55, 12.4, COLOR.orange);
  box(0.35, 0.55, 13.2, -7.95, 6.55, 6, COLOR.orange);
  box(0.35, 0.55, 13.2, 17.95, 6.55, 6, COLOR.orange);
  for (const [px, pz] of [[-5, 1.5], [15, 1.5], [-5, 10.5], [15, 10.5]]) {
    box(0.55, 6.8, 0.55, px, 3.4, pz, COLOR.postDark);
  }
  // Two fuel pumps under the canopy.
  for (const px of [2.5, 7.5]) {
    box(0.85, 1.6, 0.65, px, 0.85, 6, COLOR.orange);
    box(0.9, 0.5, 0.15, px, 1.25, 5.72, COLOR.charcoal);
  }
  // Four parked semis: cab + long box trailer, varied colours.
  const cabColors = [COLOR.charcoal, COLOR.orange, COLOR.steelBlue, COLOR.white];
  const trailerColors = [COLOR.marking, COLOR.charcoal, COLOR.canopyGray, COLOR.whitePale];
  for (let s = 0; s < 4; s++) {
    const sx = -12 + s * 8;
    box(2.5, 2.6, 2.3, sx, 1.3, -23.4, cabColors[s]);
    box(2.6, 0.5, 0.3, sx, 2.85, -24.4, COLOR.glassDark);
    box(2.7, 3.1, 9.2, sx, 1.75, -17.5, trailerColors[s]);
    box(0.2, 1.7, 0.2, sx + 0.95, 1.7, -22.4, COLOR.sawHub);
  }
  // Dispatch hut with a service window.
  box(4.6, 3.2, 3.8, 13, 1.6, 6.5, COLOR.hutCream);
  box(5.2, 0.35, 4.4, 13, 3.4, 6.5, COLOR.roofGray);
  box(0.12, 1.1, 2.2, 15.35, 1.9, 6.5, COLOR.glassDark);
  // Entrance bollards.
  for (const bx of [-2, 2]) box(0.3, 1, 0.3, bx, 0.55, -30, COLOR.orange);
  // Entrance pylon: posts and charcoal backing (planes mounted later).
  box(0.4, 5.6, 0.4, -20.6, 2.8, -20, COLOR.postDark);
  box(0.4, 5.6, 0.4, -18.4, 2.8, -20, COLOR.postDark);
  box(11.5, 3.7, 0.5, -19.5, 7.35, -20, COLOR.charcoal);
  collide(-15.2, -12.2, 15.2, -1.8);
  collide(10.6, 4.5, 15.4, 8.5);
  for (let s = 0; s < 4; s++) {
    const sx = -12 + s * 8;
    collide(sx - 1.5, -24.8, sx + 1.5, -12.7);
  }
}

/**
 * Arcadia Origins — the Founder's Workshop: warm-wood cabin with a dark
 * timber frame, open shed with the static water-saw blade, lumber piles, a
 * wood chipper and a dirt yard. The yard's east side stays clear for the
 * 1945 commemorative egg arriving in W3.
 * @param {{box: Function, cylinder: Function, collide: Function}} d
 *   District build context.
 */
function buildArcadia(d) {
  const { box, cylinder, collide } = d;
  // Dirt yard.
  box(46, 0.07, 42, 0, 0.035, 2, COLOR.dirt);
  // Cabin: wood-plank walls, dark timber frame, gable roof. The four
  // corner posts stand proud of the 14×10 wall (±7.2/±5.2 — they used to
  // sit at ±6.7/±4.7, fully hidden inside the wall volume).
  box(14, 6, 10, 0, 3, 0, COLOR.woodWall);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) box(0.55, 6.2, 0.55, sx * 7.2, 3.1, sz * 5.2, COLOR.timber);
  }
  // Top plates close the timber frame over the moved posts (lengths reach
  // past the post faces so no post corner pokes out bare).
  box(15, 0.5, 0.55, 0, 5.95, -5.2, COLOR.timber);
  box(15, 0.5, 0.55, 0, 5.95, 5.2, COLOR.timber);
  box(0.55, 0.5, 11, -7.2, 5.95, 0, COLOR.timber);
  box(0.55, 0.5, 11, 7.2, 5.95, 0, COLOR.timber);  box(1.6, 2.6, 0.15, 0, 1.3, 5.05, COLOR.doorDark);
  box(1.2, 1.1, 0.12, -4, 3.2, 5.06, COLOR.windowWarm);
  box(1.2, 1.1, 0.12, 4, 3.2, 5.06, COLOR.windowWarm);
  box(15, 0.45, 6.2, 0, 7.3, -2.55, COLOR.timber, 0, -0.42);
  box(15, 0.45, 6.2, 0, 7.3, 2.55, COLOR.timber, 0, 0.42);
  box(15.2, 0.3, 0.4, 0, 8.2, 0, COLOR.timber);
  box(1.1, 3, 1.1, -4, 7.4, -3, COLOR.stone);
  // Open shed east of the cabin.
  for (const px of [7.4, 14.6]) {
    for (const pz of [-3.6, 3.6]) box(0.4, 3.7, 0.4, px, 1.85, pz, COLOR.timber);
  }
  box(8.4, 0.4, 8.6, 11, 3.9, 0, COLOR.timber);
  // Water-saw blade: big vertical steel circle, half sunk in a log.
  cylinder(2.1, 2.1, 0.16, 14, 11, 2.15, 0, COLOR.sawSteel, { rotZ: Math.PI / 2 });
  cylinder(0.45, 0.45, 0.34, 8, 11, 2.15, 0, COLOR.sawHub, { rotZ: Math.PI / 2 });
  box(5.5, 1.05, 1.5, 11.5, 0.55, 0, COLOR.log);
  box(0.3, 3.9, 0.3, 11, 1.95, -2.4, COLOR.timber);
  box(0.3, 3.9, 0.3, 11, 1.95, 2.4, COLOR.timber);
  box(0.35, 0.35, 5.2, 11, 3.95, 0, COLOR.timber);
  // Lumber piles.
  const shades = [COLOR.woodLight, COLOR.woodWall, COLOR.woodDark];
  for (const [px, pz] of [[-7, 11], [1, 12.5], [-12, 5]]) {
    for (let s = 0; s < 4; s++) {
      box(2.3, 0.28, 1.35, px + (s % 2) * 0.08, 0.16 + s * 0.3, pz + (s % 2 ? 0.06 : -0.06),
        shades[s % 3]);
    }
  }
  // Wood chipper: orange body, angled hopper, wheels.
  box(3.1, 1.7, 2.1, 8, 1, -8, COLOR.orange);
  box(1.1, 1, 1.1, 8.6, 2.35, -8, COLOR.charcoal, 0, -0.5);
  box(1.6, 0.5, 0.8, 6.4, 1.9, -8, COLOR.charcoal);
  for (const wz of [-9.05, -6.95]) {
    cylinder(0.5, 0.5, 0.3, 8, 8, 0.5, wz, COLOR.charcoal, { rotX: Math.PI / 2 });
  }
  // Rough-wood sign on two posts, facing the SE entrance spur.
  for (const px of [-1.1, 1.1]) {
    const off = rotOffset(px, 0, Math.PI / 4);
    box(0.3, 3.4, 0.3, 14 + off.x, 1.7, 9 + off.z, COLOR.timber);
  }
  box(9.4, 3.1, 0.35, 14, 3.6, 9, COLOR.woodWall, Math.PI / 4);
  collide(-7.3, -5.3, 7.3, 5.3);
  collide(6.4, -9.1, 9.6, -6.9);
  collide(10.4, -1.6, 11.6, 1.6);
  for (const [px, pz] of [[-7, 11], [1, 12.5], [-12, 5]]) {
    collide(px - 1.3, pz - 0.9, px + 1.3, pz + 0.9);
  }
}

/**
 * Wanek Way — Wanek Legacy Hall: monumental red-brick building with darker
 * pilasters, a white-stone cornice, a six-column portico, tall centre
 * doors and two exhibit windows, facing the city (east).
 * @param {{box: Function, cylinder: Function, collide: Function}} d
 *   District build context.
 */
function buildWanek(d) {
  const { box, cylinder, collide } = d;
  box(34, 14, 16, 0, 7, 0, COLOR.brick);
  for (let k = 0; k < 6; k++) {
    box(0.4, 14, 0.9, 17.2, 7, -6.8 + k * 2.72, COLOR.brickDark);
  }
  box(35.2, 0.9, 17.2, 0, 14.45, 0, COLOR.whiteStone);
  // Plinth runs 0.05 shy of the pilaster fronts (they used to share the
  // exact −162.6 plane across each pilaster's 1.2-tall base course).
  box(34.7, 1.2, 16.8, 0, 0.6, 0, COLOR.stonePlinth);
  // Six-column portico with bases and capitals. The bases sit ON the
  // entrance apron's top (0.06 — they used to hover 0.09 above it); the
  // columns' buried feet stay hidden inside the bases.
  for (let k = 0; k < 6; k++) {
    const z = -5.15 + k * 2.06;
    cylinder(0.72, 0.78, 9.2, 10, 18, 4.75, z, COLOR.whiteStone);
    box(1.9, 0.5, 1.9, 18, 0.31, z, COLOR.whiteStone);
    box(1.9, 0.4, 1.9, 18, 9.55, z, COLOR.whiteStone);
  }
  box(2.6, 0.9, 14, 17.6, 10.6, 0, COLOR.whiteStone);
  // Tall centre doors and the two exhibit windows.
  box(0.3, 6, 3.4, 17.1, 3, 0, COLOR.doorDark);
  box(0.4, 0.5, 4, 17.15, 6.2, 0, COLOR.whiteStone);
  for (const wz of [-5.8, 5.8]) {
    box(0.3, 3.4, 4, 17.1, 2.6, wz, COLOR.whiteStone);
    box(0.45, 3, 3.6, 17.25, 2.6, wz, COLOR.glassDark);
  }
  // Side windows with brick sills.
  for (const wx of [-12, -4, 4, 12]) {
    for (const wz of [-8.06, 8.06]) {
      box(2, 2, 0.14, wx, 5.5, wz, COLOR.glassDark);
      box(2.4, 0.25, 0.2, wx, 4.35, wz, COLOR.brickDark);
    }
  }
  // Front steps.
  box(6, 0.35, 3, 18.2, 0.18, 0, COLOR.stonePlinth);
  box(4.6, 0.35, 2.2, 18.4, 0.53, 0, COLOR.stonePlinth);
  // Frieze sign backing above the columns: thin along X, long along Z. Its
  // front face stands 0.05 proud of the six pilaster fronts (the backing
  // used to share their exact 17.4 plane — the crown "A" bug's twin) and
  // the canvas plane rides the standard 0.06 proud of it.
  box(0.4, 3, 16.5, 17.25, 12.7, 0, COLOR.charcoal);
  collide(-17.4, -8.4, 19.2, 8.4);
}

/**
 * Outlet Alley — Ashley Outlet: long low warehouse storefront with a tilted
 * CLEARANCE banner band, grab-box stacks by the doors, facing the city
 * (north).
 * @param {{box: Function, collide: Function}} d District build context.
 */
function buildOutlet(d) {
  const { box, collide } = d;
  box(40, 8, 16, 0, 4, 0, COLOR.wallGray2);
  box(41, 0.5, 17, 0, 8.25, 0, COLOR.roofGray);
  // Parapet: 0.05 narrower than the roof slab (its sides used to share the
  // roof's exact 7.5/48.5 planes) and lifted so its soffit sits 0.15 clear
  // of the roof's (both bottoms used to lie on the same 8.0 plane).
  box(40.9, 1.2, 0.5, 0, 8.7, -8.1, COLOR.wallGray2);
  box(41.2, 0.8, 0.4, 0, 6.9, -8.15, COLOR.orange);
  // Storefront: wide glass strip, mullions, door frames. The mullions and
  // frames stand 0.105 proud of the glass strip's city face (they were
  // 0.005 — inside the z-fight band); their 0.3 depth keeps the back faces
  // 0.045 clear of the glass's back face and buried in the wall, and the
  // mullions run 0.05 taller/shorter than the glass band so their top and
  // bottom faces cap clear of the glass's (all four used to be coplanar).
  box(24, 2.6, 0.15, 0, 1.9, -8.06, COLOR.glassDark);
  for (const mx of [-6, 0, 6]) box(0.18, 2.7, 0.3, mx, 1.9, -8.09, COLOR.wallGray2);
  for (const dx of [-9.5, 9.5]) box(1.4, 2.9, 0.3, dx, 1.45, -8.09, COLOR.charcoal);
  // Grab-box stacks by the doors.
  const grabColors = [COLOR.crate, COLOR.orange, COLOR.marking, COLOR.charcoal];
  for (const [gx, gz] of [[-14, -6.2], [16, -6.2], [-2, -6.9]]) {
    for (let s = 0; s < 3; s++) {
      box(1.25 - s * 0.12, 0.85, 1.1 - s * 0.08, gx + (s % 2 ? 0.12 : -0.1), 0.48 + s * 0.88,
        gz + (s % 2 ? 0.08 : 0), grabColors[(s + (gx > 0 ? 1 : 0)) % 4]);
    }
  }
  // Tilted clearance banner brackets (the tilted canvas plane mounts later).
  for (const bx of [-10, 10]) box(0.16, 1.3, 0.5, bx, 6.6, -8.4, COLOR.charcoal);
  // Fascia sign backing above the parapet.
  box(24.5, 3.6, 0.4, 0, 10.4, -8.2, COLOR.charcoal);
  collide(-20.3, -8.3, 20.3, 8.3);
  collide(-15.2, -7, -12.8, -5.4);
  collide(14.8, -7, 17.2, -5.4);
  // The middle grab-box stack collides like its two siblings.
  collide(-3.2, -7.7, -0.8, -6.1);
}

/**
 * Dreamland — Hope to Dream Pavilion: pastel-blue octagonal tower with an
 * orange cone roof, two white turrets, wall stars, and three floating beds
 * bobbing gently (the one animated landmark).
 * @param {{box: Function, cylinder: Function, cone: Function, collide: Function, beds: Function}} d
 *   District build context; `beds(baseY, index)` registers a floating bed.
 */
function buildDreamland(d) {
  const { box, cylinder, cone, collide, beds } = d;
  // Central bedroom-castle tower (octagon) with crown band and cone roof.
  cylinder(6.5, 6.9, 16, 8, 0, 8, 0, COLOR.pastelBlue);
  cylinder(6.75, 6.75, 1.6, 8, 0, 14.8, 0, COLOR.whitePale);
  cone(8, 7, 8, 0, 19.5, 0, COLOR.orange);
  box(0.7, 1.3, 0.7, 0, 23.6, 0, COLOR.orange);
  // Door on the NE face (toward the entrance spur). The octagon's side
  // planes face the half-way bearings (22.5° + k·45°), so the door rotates
  // onto the flat at 112.5° instead of straddling the 135° vertex — where
  // the wall fell away to a 6.34 apothem on both sides of a 6.86 vertex
  // and the door face (6.775) floated with open side gaps. Its face now
  // lands at radius 6.30: flush with the flat at the door's top (the tower
  // tapers 6.9→6.5, so the apothem shrinks with height) and recessed
  // toward the sill — seated, no gaps, nothing poking through.
  const doorYaw = 5 * Math.PI / 8;
  const doorOff = rotOffset(0, 6.125, doorYaw);
  box(2.4, 3.2, 0.35, doorOff.x, 1.6, doorOff.z, COLOR.doorDark, doorYaw);
  // Warm windows around the tower.
  for (const wy of [Math.PI / 4, Math.PI * 0.95, Math.PI * 1.45, Math.PI * 1.95]) {
    box(1.2, 1.6, 0.15, Math.sin(wy) * 6.6, 9, Math.cos(wy) * 6.6, COLOR.windowWarm, wy);
  }
  // Two smaller side turrets with cone roofs.
  for (const [tx, tz] of [[-11.5, -5], [11.5, 5]]) {
    cylinder(2.6, 2.8, 10, 8, tx, 5, tz, COLOR.whitePale);
    cone(3.4, 4.5, 8, tx, 12.25, tz, COLOR.orange);
    box(1, 1.3, 0.14, tx, 6.5, tz + (tz < 0 ? 2.7 : -2.7), COLOR.windowWarm);
  }
  // Wall stars: little plus-shaped crosses of two crossed boxes.
  const star = (sx, sy, sz, yaw, color) => {
    box(1.35, 0.3, 0.14, sx, sy, sz, color, yaw);
    box(0.3, 1.35, 0.14, sx, sy, sz, color, yaw);
  };
  star(Math.sin(0.75 * Math.PI) * 6.6, 12, Math.cos(0.75 * Math.PI) * 6.6, 0.75 * Math.PI, COLOR.orange);
  star(Math.sin(1.75 * Math.PI) * 6.6, 10.5, Math.cos(1.75 * Math.PI) * 6.6, 1.75 * Math.PI, COLOR.white);
  star(Math.sin(1.25 * Math.PI) * 6.6, 6.5, Math.cos(1.25 * Math.PI) * 6.6, 1.25 * Math.PI, COLOR.orange);
  star(Math.sin(0.25 * Math.PI) * 6.6, 6.5, Math.cos(0.25 * Math.PI) * 6.6, 0.25 * Math.PI, COLOR.white);
  star(-11.5, 8.6, -2.25, 0, COLOR.orange);
  star(11.5, 8.6, 2.25, Math.PI, COLOR.white);
  // Entrance sign pylon on the NE spur line: posts + backing (planes later).
  // The pylon keeps the district's 135° face bearing — only the door moved
  // onto the octagon flat, so the backing stays square with its canvas.
  const signYaw = 3 * Math.PI / 4;
  const signOffA = rotOffset(-4.6, 0, signYaw);
  const signOffB = rotOffset(4.6, 0, signYaw);
  box(0.3, 3.2, 0.3, 7 + signOffA.x, 1.6, -13 + signOffA.z, COLOR.postDark);
  box(0.3, 3.2, 0.3, 7 + signOffB.x, 1.6, -13 + signOffB.z, COLOR.postDark);
  box(12.5, 3.7, 0.4, 7, 3.55, -13, COLOR.charcoal, signYaw);
  // Three floating beds (6–10 high), gently bobbing.
  beds(7.5, 0);
  beds(9.5, 1);
  beds(6.5, 2);
  collide(-6.6, -6.6, 6.6, 6.6);
  collide(-14.2, -7.7, -8.8, -2.3);
  collide(8.8, 2.3, 14.2, 7.7);
}

/**
 * Angels Park — Ashley's Angels Garden: no building — an orange trellis
 * arch entrance carrying the sign, six festive trees, flower beds, two
 * benches and a donation-box stand on a lawn patch.
 * @param {{box: Function, cylinder: Function, cone: Function, collide: Function}} d
 *   District build context.
 */
function buildAngels(d) {
  const { box, cylinder, cone, collide } = d;
  // Lawn patch — its south edge sits flush with the entrance apron's far
  // edge (world 178). It used to run 4u under the apron with both tops at
  // exactly 0.06, a full coplanar slab overlap; now the two touch edge to
  // edge with no shared footprint.
  box(36, 0.06, 28, 0, 0.03, 2, COLOR.lawn);
  // Orange trellis arch entrance on the city side (north = local −Z).
  for (const ax of [-7, 7]) box(0.55, 7.8, 0.55, ax, 3.9, -14, COLOR.orange);
  for (const ay of [4.3, 4.9, 5.5]) box(14.6, 0.35, 0.35, 0, ay, -14, COLOR.orange);
  for (const ax of [-3.4, 3.4]) box(0.3, 1.4, 0.3, ax, 4.95, -14, COLOR.orange);
  // Festive trees: trunk + double cone tiers + orange star on top.
  for (const [tx, tz] of [[-9, -8], [9, -8], [-11, 0], [11, 0], [-5, 8], [5, 8]]) {
    cylinder(0.22, 0.3, 1.8, 5, tx, 1, tz, COLOR.trunk);
    cone(1.6, 3.4, 7, tx, 3.4, tz, FOLIAGE_COLORS[(tx + 30) % 2 === 0 ? 3 : 1]);
    cone(1.1, 2.4, 7, tx, 5.7, tz, FOLIAGE_COLORS[(tz + 40) % 2 === 0 ? 2 : 0]);
    box(0.5, 0.5, 0.3, tx, 7.2, tz, COLOR.orange);
  }
  // Flower beds with little blossom boxes.
  const petals = [COLOR.red, COLOR.yellow, COLOR.white, COLOR.orange];
  for (const [fx, fz] of [[-5, -5], [5, -5], [0, 3]]) {
    box(2.8, 0.28, 1.6, fx, 0.14, fz, COLOR.soil);
    for (let b = 0; b < 5; b++) {
      box(0.32, 0.32, 0.32, fx - 1 + b * 0.5, 0.44, fz + ((b % 2) * 0.4 - 0.2),
        petals[(b + fx + 8) % 4]);
    }
  }
  // Two benches facing the path.
  for (const [bx, bz] of [[-8.5, -4], [8.5, -4]]) {
    box(2.3, 0.16, 0.65, bx, 0.78, bz, COLOR.trunk);
    box(2.3, 0.75, 0.14, bx, 1.2, bz + 0.28, COLOR.trunk);
    for (const lx of [-1, 1]) box(0.18, 0.7, 0.6, bx + lx, 0.35, bz, COLOR.trunk);
  }
  // Donation-box stand (the slot plate stands 0.03 proud of the box front
  // — 0.015 sat inside the coplanar fight band).
  box(0.28, 1.5, 0.28, 2, 0.75, -12, COLOR.timber);
  box(1, 0.85, 0.75, 2, 1.9, -12, COLOR.orange);
  box(0.7, 0.08, 0.12, 2, 2.12, -11.595, COLOR.charcoal);
  // Sign backing across the arch top (planes mounted later).
  box(14.6, 2.6, 0.35, 0, 7.1, -14, COLOR.charcoal);
  collide(-7.6, -14.5, -6.4, -13.5);
  collide(6.4, -14.5, 7.6, -13.5);
  for (const [tx, tz] of [[-9, -8], [9, -8], [-11, 0], [11, 0], [-5, 8], [5, 8]]) {
    collide(tx - 0.7, tz - 0.7, tx + 0.7, tz + 0.7);
  }
  for (const [bx, bz] of [[-8.5, -4], [8.5, -4]]) collide(bx - 1.2, bz - 0.5, bx + 1.2, bz + 0.5);
  collide(1.4, -12.5, 2.6, -11.5);
}

/**
 * Spur strips: one straight 8-wide asphalt strip per district, STARTING at
 * the nearest ring-road edge point and running `len` units outward along
 * `yaw` to the entrance apron (the two corner districts get diagonal
 * strips). The strip's centre — what the builder needs — is derived as
 * start + outward·len/2. Every `len` is tuned so the strip ENDS flush at
 * its apron's near edge: a spur that ran under the apron left two ground
 * slabs 0.01 apart flickering, and one that stopped short showed a bare
 * gap. Exported for the W2 harness.
 * @type {Array<{key: string, startX: number, startZ: number, len: number, yaw: number}>}
 */
export const SPURS = [
  { key: 'plaza', startX: 0, startZ: -120, len: 25, yaw: Math.PI },
  { key: 'factory', startX: 120, startZ: -85, len: 6, yaw: Math.PI / 2 },
  { key: 'distribution', startX: 120, startZ: 105, len: 28, yaw: Math.PI / 2 },
  { key: 'logistics', startX: 95, startZ: 120, len: 18, yaw: 0 },
  { key: 'arcadia', startX: -120, startZ: -120, len: 36.22, yaw: -3 * Math.PI / 4 },
  { key: 'wanek', startX: -120, startZ: 60, len: 29, yaw: -Math.PI / 2 },
  { key: 'outlet', startX: 28, startZ: 120, len: 38, yaw: 0 },
  { key: 'dreamland', startX: -120, startZ: 120, len: 45.31, yaw: -0.833 },
  { key: 'angels', startX: -85, startZ: 120, len: 42, yaw: 0 },
];

/**
 * Entrance aprons (world coords): a concrete pad at every district
 * entrance. Exported for the W2 harness.
 * @type {Array<{key: string, w: number, d: number, x: number, z: number, yaw: number}>}
 */
export const APRONS = [
  { key: 'plaza', w: 44, d: 22, x: 0, z: -156, yaw: 0 },
  { key: 'factory', w: 20, d: 26, x: 136, z: -85, yaw: 0 },
  { key: 'distribution', w: 19, d: 114, x: 157.5, z: 105, yaw: 0 },
  { key: 'logistics', w: 42, d: 32, x: 95, z: 154, yaw: 0 },
  // Arcadia's apron sits inside its dirt yard (top 0.07): it rides 0.025
  // proud of the yard instead of lying 0.01 under its top (a coplanar-band
  // overlap across the whole pad). `y` is the slab's centre height; every
  // other apron uses the default SLAB_HEIGHT / 2.
  { key: 'arcadia', w: 11, d: 11, x: -149.5, z: -149.5, yaw: Math.PI / 4, y: 0.065 },
  { key: 'wanek', w: 14, d: 18, x: -156, z: 60, yaw: 0 },
  { key: 'outlet', w: 44, d: 16, x: 28, z: 166, yaw: 0 },
  { key: 'dreamland', w: 12, d: 12, x: -158, z: 154.5, yaw: -0.833 },
  { key: 'angels', w: 30, d: 16, x: -85, z: 170, yaw: 0 },
];

// ---------------------------------------------------------------------------
// The layer.
// ---------------------------------------------------------------------------

/**
 * Build the whole W2 district layer: nine landmarks, their props, the spur
 * roads and entrance aprons. Textures are created exactly once here; the
 * only per-frame work is the Dreamland bed bob, which touches object
 * transforms only. Every solid footprint is registered on the city's
 * collision grid (which is unbounded by construction — re-verified by the
 * W2 harness at ±250).
 * @param {THREE.Scene} scene Scene to add the districts to.
 * @param {{collision: {addBox: (minX: number, minZ: number, maxX: number, maxZ: number) => void},
 *     materials: {road: THREE.MeshLambertMaterial, plaza: THREE.MeshLambertMaterial}}} options
 *   The city's collision grid and shared materials (spurs reuse the city's
 *   exact road material, aprons and entrance paths its plaza concrete).
 * @returns {{
 *   group: THREE.Group,
 *   glowMaterials: Array<{material: THREE.MeshLambertMaterial, intensity: number}>,
 *   update: (dt: number) => void,
 *   info: Array<{key: string, name: string, x: number, z: number, title: string,
 *     subtitle: string | null, meshes: number}>,
 *   boxes: Array<{owner: string} & Record<string, number>>,
 * }} District handles. `glowMaterials` feeds the day/night system (district
 *   signs glow at dusk like the W1 signs); `update` bobs the floating beds;
 *   `info` is the placement summary for logic-harness verification; `boxes`
 *   is the solid-box build manifest (world coordinates, owner-tagged:
 *   district key, `spur:<key>`, `apron:<key>` or `path`) for the harness's
 *   coplanar-face audit.
 */
export function createDistricts(scene, options) {
  const { collision, materials } = options;
  const layer = new THREE.Group();
  scene.add(layer);
  const glowMaterials = [];
  const info = [];
  // Solid-box verification manifest (world coordinates, one entry per
  // pushed box/cylinder/cone; spurs, aprons and paths tagged by owner).
  const solidBoxes = [];

  // Shared vertex-colour materials: one for all opaque district geometry,
  // one for the translucent smoke plumes, one for the beds.
  const solidMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const smokeMaterial = new THREE.MeshLambertMaterial({
    vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false,
  });
  const bedMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });

  // One merged bed (frame + mattress + pillow + blanket) shared by all
  // three floating beds.
  const bedBatch = createBatch();
  bedBatch.box(2.7, 0.4, 4.6, 0, -0.2, 0, COLOR.charcoal);
  bedBatch.box(2.5, 0.55, 4.3, 0, 0.28, 0, COLOR.linen);
  bedBatch.box(1.5, 0.35, 0.95, 0, 0.68, -1.55, COLOR.white);
  bedBatch.box(2.55, 0.2, 2.4, 0, 0.66, 0.9, COLOR.orangeSoft);
  const bedGeometry = bedBatch.merged();
  /** @type {Array<{mesh: THREE.Mesh, baseY: number, baseYaw: number, phase: number}>} */
  const beds = [];
  const BED_SPOTS = [[-13, 6], [12, -6.5], [-6, 11.5]];
  let bedClock = 0;

  const builders = {
    plaza: buildPlaza,
    factory: buildFactory,
    distribution: buildDistribution,
    logistics: buildLogistics,
    arcadia: buildArcadia,
    wanek: buildWanek,
    outlet: buildOutlet,
    dreamland: buildDreamland,
    angels: buildAngels,
  };

  for (const spec of DISTRICT_SPECS) {
    const group = new THREE.Group();
    group.position.set(spec.x, 0, spec.z);
    layer.add(group);

    const batch = createBatch();
    const smokeBatch = createBatch();
    const d = {
      cx: spec.x,
      cz: spec.z,
      box: batch.box,
      cylinder: batch.cylinder,
      cone: batch.cone,
      smoke: (size, x, y, z) => smokeBatch.box(size, size, size, x, y, z, COLOR.smoke),
      beds: (baseY, index) => {
        const bed = new THREE.Mesh(bedGeometry, bedMaterial);
        bed.position.set(BED_SPOTS[index][0], baseY, BED_SPOTS[index][1]);
        bed.castShadow = true;
        group.add(bed);
        beds.push({ mesh: bed, baseY, baseYaw: index * 0.7, phase: index * 1.9 });
      },
      collide: (minX, minZ, maxX, maxZ) =>
        collision.addBox(spec.x + minX, spec.z + minZ, spec.x + maxX, spec.z + maxZ),
    };
    builders[spec.key](d);

    // Verification manifest: this district's solids in world coordinates.
    for (const entry of batch.manifest) {
      solidBoxes.push({ owner: spec.key, ...entry, x: entry.x + spec.x, z: entry.z + spec.z });
    }

    const solid = batch.merged();
    if (solid) {
      const mesh = new THREE.Mesh(solid, solidMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    const smokeGeo = smokeBatch.merged();
    if (smokeGeo) {
      const smokeMesh = new THREE.Mesh(smokeGeo, smokeMaterial);
      smokeMesh.castShadow = false;
      smokeMesh.receiveShadow = false;
      group.add(smokeMesh);
    }

    // District signage — every district gets its big readable panel, plus
    // the Outlet's tilted clearance banner.
    const canvas = drawDistrictSignCanvas(spec.title, spec.subtitle, { wood: spec.wood });
    const intensity = spec.wood ? 0.55 : 1.1;
    const faceYaw = spec.faceYaw;
    if (spec.key === 'plaza') {
      mountSign(group, canvas, 26, 3.4, 0, 8.3, 19.2, faceYaw, {}, glowMaterials, intensity);
      // Crown backing centre 15.1 (face 15.3) → the "A" plane lands 0.06
      // proud, and the proud 15.2 tower ribs stay strictly behind the face.
      mountSign(group, drawCrownACanvas(), 15, 15, 0, 57, 15.1, faceYaw, {}, glowMaterials, 1.3);
    } else if (spec.key === 'factory') {
      mountSign(group, canvas, 34, 3.6, -29.2, 21, -1, faceYaw, {}, glowMaterials, intensity);
    } else if (spec.key === 'distribution') {
      mountSign(group, canvas, 30, 3.8, -23.2, 16.5, 0, faceYaw, {}, glowMaterials, intensity);
    } else if (spec.key === 'logistics') {
      mountSign(group, canvas, 11, 3.4, -19.5, 7.35, -20, faceYaw, { pylon: true }, glowMaterials, intensity);
    } else if (spec.key === 'arcadia') {
      mountSign(group, canvas, 9, 2.9, 14, 3.6, 9, faceYaw, { pylon: true }, glowMaterials, intensity);
    } else if (spec.key === 'wanek') {
      mountSign(group, canvas, 16, 2.8, 17.25, 12.7, 0, faceYaw, {}, glowMaterials, intensity);
    } else if (spec.key === 'outlet') {
      mountSign(group, canvas, 24, 3.4, 0, 10.4, -8.2, faceYaw, {}, glowMaterials, intensity);
      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(26, 2.6), createSignMaterial(drawClearanceBannerCanvas()),
      );
      banner.position.set(0, 5.6, -8.55);
      banner.rotation.x = 0.14;
      banner.rotation.y = Math.PI;
      banner.castShadow = false;
      group.add(banner);
      glowMaterials.push({ material: banner.material, intensity });
    } else if (spec.key === 'dreamland') {
      mountSign(group, canvas, 12, 3.2, 7, 3.55, -13, faceYaw, { pylon: true }, glowMaterials, intensity);
    } else if (spec.key === 'angels') {
      mountSign(group, canvas, 14, 2.4, 0, 7.1, -14, faceYaw, {}, glowMaterials, intensity);
    }

    let meshes = 0;
    group.traverse((child) => {
      // `isMesh || geometry&&material`: real THREE sets isMesh on Meshes;
      // the headless stub identifies them by carrying both slots.
      if (child.isMesh || (child.geometry && child.material)) meshes += 1;
    });
    info.push({
      key: spec.key, name: spec.name, x: spec.x, z: spec.z,
      title: spec.title, subtitle: spec.subtitle, signText: spec.signText, meshes,
    });
  }

  // Spur roads + aprons + entrance paths: three merged meshes on the city's
  // own materials (spurs the exact road asphalt, aprons/paths the plaza
  // concrete). Vertex colours are baked but unused by these plain
  // materials — the colour comes from the material, as with city roads.
  const spurBatch = createBatch();
  const apronBatch = createBatch();
  const pathBatch = createBatch();
  for (const spur of SPURS) {
    const centreX = spur.startX + Math.sin(spur.yaw) * (spur.len / 2);
    const centreZ = spur.startZ + Math.cos(spur.yaw) * (spur.len / 2);
    // The strip's LENGTH must lie along its run direction. A box's Z extent
    // is the axis that rotY carries onto (sin yaw, cos yaw) — the same
    // convention every rotated sign backing uses — so the length goes in
    // the `d` slot and the 8-width in `w`. The old call put `len` in `w`:
    // rotateY carries local +X onto (cos yaw, −sin yaw), perpendicular to
    // the run, so every spur rendered as a crosswise slab that stopped
    // short of its apron (7.5–14u of bare ground) and poked back over the
    // ring road.
    spurBatch.box(SPUR_WIDTH, 0.05, spur.len, centreX, 0.025, centreZ, COLOR.marking, spur.yaw);
  }
  for (const apron of APRONS) {
    apronBatch.box(apron.w, SLAB_HEIGHT, apron.d, apron.x, apron.y ?? SLAB_HEIGHT / 2, apron.z, COLOR.marking, apron.yaw);
  }
  // Short entrance paths: Dreamland's diagonal walk to the tower door and
  // Angels Park's gravel walk from the arch into the garden. The Angels
  // walk rides 0.025 clear above both the apron (0.06) and the lawn (0.06)
  // — it used to sit 0.007 under them and flicker across its 2u apron
  // overlap; raised, it reads as the gravel path it was meant to be. The
  // diagonal walk sits inside Arcadia's dirt yard: it drops 0.025 clear
  // UNDER the yard top (0.07) so the two slabs no longer sit 0.017 apart,
  // inside each other's z-fight band.
  pathBatch.box(3, 0.05, 9, -166.5, 0.02, -161.5, COLOR.marking, 3 * Math.PI / 4);
  pathBatch.box(3, 0.05, 14, -85, 0.06, 183, COLOR.marking, 0);
  SPURS.forEach((spur, i) => solidBoxes.push({ owner: `spur:${spur.key}`, ...spurBatch.manifest[i] }));
  APRONS.forEach((apron, i) => solidBoxes.push({ owner: `apron:${apron.key}`, ...apronBatch.manifest[i] }));
  solidBoxes.push({ owner: 'path', ...pathBatch.manifest[0] });
  solidBoxes.push({ owner: 'path', ...pathBatch.manifest[1] });
  const spurGeo = spurBatch.merged();
  if (spurGeo) {
    const spurMesh = new THREE.Mesh(spurGeo, materials.road);
    spurMesh.receiveShadow = true;
    layer.add(spurMesh);
  }
  const apronGeo = apronBatch.merged();
  if (apronGeo) {
    const apronMesh = new THREE.Mesh(apronGeo, materials.plaza);
    apronMesh.receiveShadow = true;
    layer.add(apronMesh);
  }
  const pathGeo = pathBatch.merged();
  if (pathGeo) {
    const pathMesh = new THREE.Mesh(pathGeo, materials.plaza);
    pathMesh.receiveShadow = true;
    layer.add(pathMesh);
  }

  /**
   * Advance the layer one frame: the Dreamland beds bob ±0.4 and swing a
   * little (pure object-transform work; no geometry, texture or allocation).
   * @param {number} dt Frame time in seconds.
   */
  function update(dt) {
    bedClock += dt;
    for (const bed of beds) {
      const t = bedClock + bed.phase;
      bed.mesh.position.y = bed.baseY + Math.sin(t * 1.1) * 0.4;
      bed.mesh.rotation.y = bed.baseYaw + Math.sin(t * 0.4) * 0.25;
    }
  }

  return { group: layer, glowMaterials, update, info, boxes: solidBoxes };
}

/**
 * The placement rules the districts obey, exported for the logic harness so
 * the verification reads the same numbers the builders were written against.
 * @type {{RING_EDGE: number, GROUND_HALF: number, MIN_RING_CLEARANCE: number,
 *   MAX_CENTER_RADIUS: number, MIN_DISTRICT_SPACING: number, SPUR_WIDTH: number}}
 */
export const DISTRICT_RULES = {
  RING_EDGE,
  GROUND_HALF,
  MIN_RING_CLEARANCE,
  MAX_CENTER_RADIUS,
  MIN_DISTRICT_SPACING,
  SPUR_WIDTH,
};
