import * as THREE from 'three';
import {
  ASHLEY_ORANGE,
  ASHLEY_ORANGE_CSS,
  ASHLEY_CHARCOAL,
  ASHLEY_CHARCOAL_CSS,
  ASHLEY_INK_CSS,
} from '../ui/palette.js';

/**
 * Milestone-W1 signage for ASHLEYCRAFT — the world's advertising and
 * workplace humour, all drawn in-engine on canvas textures:
 *
 *  - the eight-slogan highway billboard campaign on the perimeter road ring
 *    (two per side, corners skipped, faces pointing inward at the city so
 *    drivers heading outward read them face-on down their street);
 *  - ten joke workplace plates on street-facing walls;
 *  - six department plaques foreshadowing the planned districts;
 *  - Todd's reserved parking spot with its painted outline;
 *  - the One Ashley Way street signpost beside spawn;
 *  - the WELCOME TO ASHLEY WORLD gateway arch over the main road north of
 *    spawn.
 *
 * The three low-level canvas helpers at the top — {@link drawTracked},
 * {@link fitTrackedSize} and {@link createSignMaterial} — are exported for
 * the W2 district layer (src/world/districts.js), so every sign in the
 * world shares one drawing discipline instead of each layer duplicating it.
 *
 * Every canvas texture here is created exactly once, inside
 * {@link createSignage}, never per frame. Signs mounted on sidewalks and
 * walls register NO collision boxes — nothing in the delivery loop's path
 * may be blocked by decoration. Each textured sign's material carries an
 * emissive map so the day/night system lights the campaign at dusk (the
 * same pattern the HomeStore wordmark uses; see src/sim/daynight.js).
 *
 * Compass note used throughout this file: north is -Z (the convention the
 * city's own comments use — the HomeStore front "faces +Z (south)").
 */

/** Grid facts mirrored from src/world/city.js (frozen layout): blocks sit
 * at (index − 2) × 46, road centre lines at ±23, ±69 and the perimeter ring
 * at ±115, each road 10 wide (so the ring's outer edge is at ±120). */
const BLOCK_PITCH = 46;
/** Outer strip where the billboards stand, just beyond the ring's edge. */
const RING_OUTER = 123;
/** Billboard panel world size and height above the ground. */
const PANEL_WIDTH = 22;
const PANEL_HEIGHT = 10;
const PANEL_BOTTOM = 11;
/** The HomeStore's half-width — its west (dock) wall sits this far west of
 * the store centre (mirrors BUILDING_WIDTH / 2 in ashleyStore.js). */
const STORE_HALF_WIDTH = 11;
/** The HomeStore's half-depth — its front wall sits this far south of the
 * store centre (mirrors BUILDING_DEPTH / 2 in ashleyStore.js). */
const STORE_HALF_DEPTH = 7;
/** Joke-plate and plaque sizes (world units). */
const JOKE_PLATE_W = 2.3;
const JOKE_PLATE_H = 1.05;
const PLAQUE_W = 3.6;
const PLAQUE_H = 1.55;

/**
 * The billboard campaign — the owner's copy, verbatim, in the order it
 * should appear around the ring. `lines` is the same string split for the
 * panel typography (the words joined back with single spaces reproduce the
 * verbatim text; audited by the W1 report). Each entry is placed on the
 * perimeter ring with the inward direction its faces point.
 */
const BILLBOARDS = [
  {
    text: 'WELCOME TO ASHLEY WORLD',
    lines: ['WELCOME TO', 'ASHLEY WORLD'],
    // North ring, straight up the main x=23 corridor from spawn.
    x: 23, z: -RING_OUTER, nx: 0, nz: 1,
  },
  {
    text: 'THIS IS HOME.',
    lines: ['THIS IS HOME.'],
    x: -69, z: -RING_OUTER, nx: 0, nz: 1,
  },
  {
    text: 'GOOD IS NEVER GOOD ENOUGH.',
    lines: ['GOOD IS NEVER', 'GOOD ENOUGH.'],
    x: -RING_OUTER, z: 23, nx: 1, nz: 0,
  },
  {
    text: 'ONE ASHLEY. ONE WORLD.',
    lines: ['ONE ASHLEY.', 'ONE WORLD.'],
    x: -RING_OUTER, z: -69, nx: 1, nz: 0,
  },
  {
    text: 'BUILD BIG. DREAM BIGGER.',
    lines: ['BUILD BIG.', 'DREAM BIGGER.'],
    x: -23, z: RING_OUTER, nx: 0, nz: -1,
  },
  {
    text: 'YOUR NEXT ADVENTURE IS FURNISHED.',
    lines: ['YOUR NEXT ADVENTURE', 'IS FURNISHED.'],
    x: 69, z: RING_OUTER, nx: 0, nz: -1,
  },
  {
    text: 'CAUTION: FURNITURE EMPIRE AHEAD',
    lines: ['CAUTION:', 'FURNITURE EMPIRE AHEAD'],
    x: RING_OUTER, z: -23, nx: -1, nz: 0,
  },
  {
    text: "YOU CAN'T SPELL FURNITURE WITHOUT FUN.",
    lines: ["YOU CAN'T SPELL", 'FURNITURE WITHOUT FUN.'],
    x: RING_OUTER, z: 69, nx: -1, nz: 0,
  },
];

/**
 * The ten joke workplace plates, verbatim. Store-mounted ones carry exact
 * coordinates; the rest name the wall they want via {@link resolveWall}
 * requests (block + outward normal preference, with deterministic
 * fallbacks so a skipped lot never breaks a sign).
 */
const JOKES = [
  {
    text: 'WARNING: ANOTHER MEETING COULD HAVE BEEN AN EMAIL',
    // Faces the plaza across the x=23 road — meetings happen there.
    walls: [{ blockI: 3, blockJ: 2, normal: [-1, 0] }],
  },
  {
    text: 'CAUTION: FORKLIFTS HAVE THE RIGHT OF WAY',
    // The HomeStore dock wall, beside the dock door the trucks back into.
    store: { x: -STORE_HALF_WIDTH, y: 2.4, z: 3.0, nx: -1, nz: 0 },
  },
  {
    text: 'UNDER CONSTRUCTION SINCE 1945',
    // A mid-city building's street wall.
    walls: [{ blockI: 1, blockJ: 1, normal: [0, 1] }],
  },
  {
    text: 'PLEASE DO NOT FEED THE EXECUTIVES',
    // The HomeStore front — the five have been seen there.
    store: { x: 7.6, y: 2.0, z: STORE_HALF_DEPTH, nx: 0, nz: 1 },
  },
  {
    text: 'NO PARKING. TODD\'S SPOT.',
    // Freestanding post at the parking lot edge, beside the painted bay.
    todd: true,
  },
  {
    text: 'YOU ARE NOW ENTERING THE SCOPE CREEP ZONE',
    // A wall facing the perimeter ring — the city's edge.
    walls: [{ blockI: 2, blockJ: 4, normal: [0, 1] }],
  },
  {
    text: 'IT SUPPORT: HAVE YOU TRIED RESTARTING THE WORLD?',
    // The plain service wall of an east-side block.
    walls: [{ blockI: 4, blockJ: 1, normal: [-1, 0] }],
  },
  {
    text: 'WELCOME TO THE BACKLOG. GOOD LUCK GETTING OUT.',
    // The HomeStore's back-of-house wall, over the yard by the dock side.
    store: { x: 7.6, y: 2.0, z: -STORE_HALF_DEPTH, nx: 0, nz: -1 },
  },
  {
    text: 'DANGER: UNDOCUMENTED PROCESS AHEAD',
    // The alley mouth between two east buildings on block (1,1).
    walls: [{ blockI: 1, blockJ: 1, normal: [1, 0], alongFrac: -1 }],
  },
  {
    text: 'THIS BUILDING IS 99% COMPLETE. ESTIMATED DELIVERY: TBD.',
    // Gets the scaffolding hint; a different wall of the meeting block.
    // The plate mounts at the wall's far end so the scaffold poles (which
    // cluster at the centre) never cross the text.
    walls: [{ blockI: 3, blockJ: 2, normal: [0, -1], index: 1, alongFrac: 1 }],
    scaffold: true,
  },
];

/** The six department plaques — larger plates on six DIFFERENT
 * regular-block buildings, spread across the grid, foreshadowing the
 * districts the expansion will build (DESIGN.md, planned districts). */
const PLAQUES = [
  {
    title: 'PRODUCT KINGDOM',
    tagline: 'WHERE IDEAS BECOME REALITY',
    walls: [{ blockI: 2, blockJ: 0, normal: [0, 1] }],
  },
  {
    title: 'FINANCE FORTRESS',
    tagline: 'EVERY BLOCK COUNTS',
    walls: [{ blockI: 0, blockJ: 2, normal: [1, 0] }],
  },
  {
    title: 'HR VILLAGE',
    tagline: 'PEOPLE FIRST',
    walls: [{ blockI: 4, blockJ: 2, normal: [-1, 0] }],
  },
  {
    title: 'THE IT DUNGEON',
    tagline: 'HERE BE LEGACY SYSTEMS',
    walls: [{ blockI: 1, blockJ: 0, normal: [0, 1] }],
  },
  {
    title: 'THE DATA MINE',
    tagline: 'DIG FOR INSIGHTS',
    walls: [{ blockI: 3, blockJ: 4, normal: [0, -1] }],
  },
  {
    title: 'OPERATIONS CENTRAL',
    tagline: 'KEEP THE WORLD MOVING',
    walls: [{ blockI: 0, blockJ: 4, normal: [0, -1] }],
  },
];

/**
 * Draw tracked (letter-spaced) text on a 2D context, one glyph at a time —
 * the fascia-texture helper pattern from ashleyStore.js, so spacing is
 * identical in every browser.
 * @param {CanvasRenderingContext2D} ctx Canvas context to draw on.
 * @param {string} text Text to draw.
 * @param {string} font CSS font shorthand.
 * @param {string} fill Fill colour.
 * @param {number} centerX Horizontal centre of the text.
 * @param {number} baselineY Text baseline.
 * @param {number} tracking Extra pixels between glyphs.
 * @returns {number} Total drawn width in pixels (for layout callers).
 */
export function drawTracked(ctx, text, font, fill, centerX, baselineY, tracking) {
  ctx.font = font;
  ctx.fillStyle = fill;
  // Glyphs and their widths both come from the code-point spread, so the
  // two loops can never desync (text[i] would iterate code units instead
  // and mis-draw any non-BMP glyph).
  const glyphs = [...text];
  const widths = glyphs.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((sum, w) => sum + w, 0) + tracking * Math.max(0, glyphs.length - 1);
  let x = centerX - total / 2;
  glyphs.forEach((glyph, index) => {
    ctx.fillText(glyph, x, baselineY);
    x += widths[index] + tracking;
  });
  return total;
}

/**
 * Find the largest font size (px) at which tracked text still fits a width.
 * @param {CanvasRenderingContext2D} ctx Context to measure with.
 * @param {string} text Line to fit.
 * @param {number} maxWidth Available width in pixels.
 * @param {number} startSize First size to try.
 * @param {number} trackingRatio Letter tracking as a ratio of the font size.
 * @returns {number} A font size in pixels that fits.
 */
export function fitTrackedSize(ctx, text, maxWidth, startSize, trackingRatio) {
  let size = startSize;
  const widthAt = (trySize) => {
    ctx.font = `900 ${trySize}px system-ui, "Segoe UI", sans-serif`;
    const widths = [...text].map((ch) => ctx.measureText(ch).width);
    return widths.reduce((sum, w) => sum + w, 0) + trackingRatio * trySize * Math.max(0, text.length - 1);
  };
  while (size > 24 && widthAt(size) > maxWidth) size -= 4;
  return size;
}

/**
 * Draw one billboard panel: charcoal field, thin orange frame, the slogan
 * in huge type (first line orange, further lines white), and the small
 * ASHLEYCRAFT footer with its A mark. Created once per slogan; all layout
 * is relative to the canvas size so the texture resolution is just
 * pixels-per-world-unit (the fit loop adapts).
 * @param {{text: string, lines: string[]}} billboard Slogan and line split.
 * @returns {HTMLCanvasElement} Canvas ready to be wrapped in a texture.
 */
function drawBillboardCanvas(billboard) {
  const width = 1536;
  const height = 698;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = ASHLEY_CHARCOAL_CSS;
  ctx.fillRect(0, 0, width, height);

  // Thin orange frame inset from the panel edge.
  ctx.strokeStyle = 'rgba(246, 140, 44, 0.65)';
  ctx.lineWidth = 5;
  ctx.strokeRect(22, 22, width - 44, height - 44);

  // Slogan lines share one size (the largest every line fits), centred in
  // the panel's upper area; the footer strip lives below.
  const textBottom = height - 116;
  const sizes = billboard.lines.map(
    (line) => fitTrackedSize(ctx, line, width - 160, 172, 0.06),
  );
  const fontSize = Math.min(...sizes);
  const lineHeight = fontSize * 1.16;
  const blockHeight = lineHeight * billboard.lines.length;
  let baselineY = (textBottom - blockHeight) / 2 + fontSize * 0.86;
  billboard.lines.forEach((line, index) => {
    const fill = index === 0 ? ASHLEY_ORANGE_CSS : '#f4f2ee';
    drawTracked(
      ctx, line, `900 ${fontSize}px system-ui, "Segoe UI", sans-serif`,
      fill, width / 2, baselineY, fontSize * 0.06,
    );
    baselineY += lineHeight;
  });

  // Footer: small orange A mark plus a tracked ASHLEYCRAFT signature.
  const markSize = 54;
  const markX = width / 2 - 158;
  const markY = height - 86;
  ctx.fillStyle = ASHLEY_ORANGE_CSS;
  ctx.fillRect(markX, markY, markSize, markSize);
  ctx.fillStyle = ASHLEY_INK_CSS;
  ctx.font = '900 38px system-ui, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('A', markX + markSize / 2, markY + 41);
  ctx.textAlign = 'left';
  drawTracked(
    ctx, 'ASHLEYCRAFT', '700 33px system-ui, "Segoe UI", sans-serif',
    'rgba(244, 242, 238, 0.85)', width / 2 + 50, markY + 41, 10,
  );
  return canvas;
}

/**
 * Draw a joke workplace plate: charcoal field, orange border, the joke in
 * bold white (wrapped to at most three lines).
 * @param {string} text The joke, verbatim.
 * @returns {HTMLCanvasElement} Canvas ready to be wrapped in a texture.
 */
function drawJokePlateCanvas(text) {
  const width = 640;
  const height = 288;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = ASHLEY_CHARCOAL_CSS;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = ASHLEY_ORANGE_CSS;
  ctx.lineWidth = 10;
  ctx.strokeRect(16, 16, width - 32, height - 32);

  // Greedy word wrap into lines that fit, then size down until the tallest
  // line count fits the plate.
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    ctx.font = '800 52px system-ui, "Segoe UI", sans-serif';
    if (ctx.measureText(candidate).width > width - 84 && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);

  const lineHeight = Math.min(64, (height - 76) / lines.length);
  const fontSize = Math.min(52, lineHeight * 0.9);
  let baselineY = height / 2 + fontSize * 0.34 - (lineHeight * (lines.length - 1)) / 2;
  for (const wrapped of lines) {
    drawTracked(
      ctx, wrapped, `800 ${fontSize}px system-ui, "Segoe UI", sans-serif`,
      '#f4f2ee', width / 2, baselineY, 1,
    );
    baselineY += lineHeight;
  }
  return canvas;
}

/**
 * Draw a department plaque: an orange header band carrying the department
 * name in dark ink, over a charcoal field carrying the tagline in white.
 * @param {string} title Department name (e.g. "THE DATA MINE").
 * @param {string} tagline The department's line, verbatim.
 * @returns {HTMLCanvasElement} Canvas ready to be wrapped in a texture.
 */
function drawPlaqueCanvas(title, tagline) {
  const width = 768;
  const height = 360;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = ASHLEY_CHARCOAL_CSS;
  ctx.fillRect(0, 0, width, height);

  // Header band with a thin orange underline.
  ctx.fillStyle = ASHLEY_ORANGE_CSS;
  ctx.fillRect(0, 0, width, 118);
  ctx.fillStyle = ASHLEY_INK_CSS;
  const titleSize = fitTrackedSize(ctx, title, width - 90, 62, 0.08);
  drawTracked(
    ctx, title, `900 ${titleSize}px system-ui, "Segoe UI", sans-serif`,
    ASHLEY_INK_CSS, width / 2, 82, titleSize * 0.08,
  );
  ctx.fillStyle = ASHLEY_ORANGE_CSS;
  ctx.fillRect(0, 118, width, 8);

  // Tagline, possibly wrapped, in white.
  const words = tagline.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    ctx.font = '700 46px system-ui, "Segoe UI", sans-serif';
    if (ctx.measureText(candidate).width > width - 90 && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  const lineHeight = Math.min(62, 150 / lines.length);
  const fontSize = Math.min(46, lineHeight * 0.88);
  let baselineY = 128 + (height - 128) / 2 + fontSize * 0.34 - (lineHeight * (lines.length - 1)) / 2;
  for (const wrapped of lines) {
    drawTracked(
      ctx, wrapped, `700 ${fontSize}px system-ui, "Segoe UI", sans-serif`,
      '#f4f2ee', width / 2, baselineY, 1,
    );
    baselineY += lineHeight;
  }
  return canvas;
}

/**
 * Draw a street-name blade: charcoal plate, orange border, small A mark and
 * the street name in white.
 * @param {string} name Street name (e.g. "ONE ASHLEY WAY").
 * @returns {HTMLCanvasElement} Canvas ready to be wrapped in a texture.
 */
function drawBladeCanvas(name) {
  const width = 640;
  const height = 140;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = ASHLEY_CHARCOAL_CSS;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = ASHLEY_ORANGE_CSS;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, width - 20, height - 20);

  // Small orange A mark on the left, name tracked to the right of it.
  ctx.fillStyle = ASHLEY_ORANGE_CSS;
  ctx.fillRect(36, 38, 64, 64);
  ctx.fillStyle = ASHLEY_INK_CSS;
  ctx.font = '900 44px system-ui, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('A', 68, 80);
  ctx.textAlign = 'left';
  const nameSize = fitTrackedSize(ctx, name, width - 170, 58, 0.05);
  drawTracked(
    ctx, name, `800 ${nameSize}px system-ui, "Segoe UI", sans-serif`,
    '#f4f2ee', (width + 110) / 2, height / 2 + nameSize * 0.34, nameSize * 0.05,
  );
  return canvas;
}

/**
 * Draw the gateway banner: orange top and bottom stripes, "WELCOME TO" as a
 * small white eyebrow over a huge orange ASHLEY WORLD (the owner's wording,
 * split for typographic punch — the words joined read the verbatim line).
 * @returns {HTMLCanvasElement} Canvas ready to be wrapped in a texture.
 */
function drawGatewayBannerCanvas() {
  const width = 1664;
  const height = 360;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = ASHLEY_CHARCOAL_CSS;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = ASHLEY_ORANGE_CSS;
  ctx.fillRect(0, 0, width, 26);
  ctx.fillRect(0, height - 26, width, 26);

  drawTracked(
    ctx, 'WELCOME TO', '700 64px system-ui, "Segoe UI", sans-serif',
    '#f4f2ee', width / 2, 108, 22,
  );
  drawTracked(
    ctx, 'ASHLEY WORLD', '900 190px system-ui, "Segoe UI", sans-serif',
    ASHLEY_ORANGE_CSS, width / 2, 292, 8,
  );
  return canvas;
}

/**
 * Draw Todd's reserved-spot plate: a white parking sign with an orange
 * border — the one plate in the campaign that isn't charcoal.
 * @returns {HTMLCanvasElement} Canvas ready to be wrapped in a texture.
 */
function drawToddPlateCanvas() {
  const width = 560;
  const height = 260;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f2f0ec';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = ASHLEY_ORANGE_CSS;
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, width - 28, height - 28);
  drawTracked(
    ctx, 'NO PARKING.', '800 62px system-ui, "Segoe UI", sans-serif',
    ASHLEY_INK_CSS, width / 2, 108, 2,
  );
  drawTracked(
    ctx, "TODD'S SPOT.", '900 72px system-ui, "Segoe UI", sans-serif',
    ASHLEY_CHARCOAL_CSS, width / 2, 202, 2,
  );
  return canvas;
}

/**
 * Wrap a canvas in a sRGB canvas texture with modest anisotropy.
 * @param {HTMLCanvasElement} canvas Canvas to wrap.
 * @returns {THREE.CanvasTexture} Texture for a sign plane.
 */
function createSignTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Build the emissive-capable material for a canvas-textured sign: the
 * emissive map IS the artwork, so dark panel areas stay dark while the
 * type glows at dusk (exactly the HomeStore wordmark's trick).
 * @param {HTMLCanvasElement} canvas The sign artwork.
 * @returns {THREE.MeshLambertMaterial} Material for the sign face.
 */
export function createSignMaterial(canvas) {
  const texture = createSignTexture(canvas);
  return new THREE.MeshLambertMaterial({
    map: texture,
    emissive: 0xffffff,
    emissiveMap: texture,
    emissiveIntensity: 0,
  });
}

/**
 * Resolution request for {@link resolveWall}: a preferred block + outward
 * normal, optionally an index into the matching walls (to reach a specific
 * building on a block) and an along-face fraction for off-centre mounts.
 * @typedef {{blockI: number, blockJ: number, normal: [number, number],
 *   index?: number, alongFrac?: number}} WallRequest
 */

/**
 * Resolve a street-facing wall for a sign. Tries each request in order;
 * the first request with an unused matching wall wins (walls already taken
 * by another sign on this block+face are skipped). Deterministic: the
 * candidate order comes from the city's fixed generation order.
 * @param {Array<{blockI: number, blockJ: number, x: number, z: number,
 *   nx: number, nz: number, halfAlong: number}>} signWalls
 *   Wall candidates exported by the city builder.
 * @param {WallRequest[]} requests Preference list.
 * @param {Set<string>} usedWalls Keys of walls already carrying a sign.
 * @returns {{wall: Object, key: string} | null} The chosen wall and its key.
 */
function resolveWall(signWalls, requests, usedWalls) {
  for (const request of requests) {
    const [nx, nz] = request.normal;
    const matches = signWalls.filter((candidate) =>
      candidate.blockI === request.blockI
      && candidate.blockJ === request.blockJ
      && candidate.nx === nx && candidate.nz === nz
      && !usedWalls.has(`${candidate.blockI},${candidate.blockJ},${candidate.nx},${candidate.nz},${candidate.x},${candidate.z}`));
    if (matches.length === 0) continue;
    const wall = matches[Math.min(request.index ?? 0, matches.length - 1)];
    const key = `${wall.blockI},${wall.blockJ},${wall.nx},${wall.nz},${wall.x},${wall.z}`;
    usedWalls.add(key);
    return { wall, key };
  }
  // Last resort: any wall not yet used, so a sign never silently vanishes.
  for (const wall of signWalls) {
    const key = `${wall.blockI},${wall.blockJ},${wall.nx},${wall.nz},${wall.x},${wall.z}`;
    if (!usedWalls.has(key)) {
      usedWalls.add(key);
      return { wall, key };
    }
  }
  return null;
}

/**
 * The shared materials for signage structure: dark steel posts, charcoal
 * frames, orange paint and scaffold parts. One set serves every sign so
 * the whole campaign costs a handful of materials.
 * @returns {Record<string, THREE.MeshLambertMaterial>} Shared materials.
 */
function createSignMaterials() {
  return {
    post: new THREE.MeshLambertMaterial({ color: 0x2e3033 }),
    frame: new THREE.MeshLambertMaterial({ color: ASHLEY_CHARCOAL }),
    edge: new THREE.MeshLambertMaterial({ color: 0x1c1d1e }),
    paint: new THREE.MeshLambertMaterial({ color: ASHLEY_ORANGE }),
    scaffoldPole: new THREE.MeshLambertMaterial({ color: ASHLEY_ORANGE }),
    scaffoldLedger: new THREE.MeshLambertMaterial({ color: 0x3a3b3d }),
    plank: new THREE.MeshLambertMaterial({ color: 0x8a6a4a }),
  };
}

/**
 * Build one two-sided pylon billboard on the perimeter ring. The panel's
 * faces point along `nx`/`nz` (inward, toward the city); both faces carry
 * the same artwork so the panel never shows a blank back.
 * @param {THREE.Group} parent Group to add the billboard to.
 * @param {{text: string, lines: string[], x: number, z: number, nx: number,
 *   nz: number}} billboard Slogan, line split and ring placement.
 * @param {Record<string, THREE.MeshLambertMaterial>} shared Shared materials.
 * @returns {THREE.MeshLambertMaterial} The panel material (for glow wiring).
 */
function buildBillboard(parent, billboard, shared) {
  const group = new THREE.Group();
  group.position.set(billboard.x, 0, billboard.z);
  // Aim the group's local +Z (the panel faces) along the inward direction.
  group.rotation.y = Math.atan2(billboard.nx, billboard.nz);

  const add = (geometry, material, x, y, z, rotY = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Twin dark posts and the charcoal frame around the panel.
  const postTop = PANEL_BOTTOM - 0.5;
  for (const side of [-1, 1]) {
    add(
      new THREE.BoxGeometry(0.7, postTop, 0.7),
      shared.post, side * 4.2, postTop / 2, 0,
    );
  }
  add(
    new THREE.BoxGeometry(PANEL_WIDTH + 1, PANEL_HEIGHT + 1, 0.6),
    shared.frame, 0, PANEL_BOTTOM + PANEL_HEIGHT / 2, 0,
  );

  // Both panel faces share one material; the back plane is rotated so the
  // artwork reads correctly (never mirrored) from either side.
  const panelMaterial = createSignMaterial(drawBillboardCanvas(billboard));
  const panelGeometry = new THREE.PlaneGeometry(PANEL_WIDTH, PANEL_HEIGHT);
  const panelY = PANEL_BOTTOM + PANEL_HEIGHT / 2;
  const front = add(panelGeometry, panelMaterial, 0, panelY, 0.32);
  front.castShadow = false;
  const back = add(panelGeometry, panelMaterial, 0, panelY, -0.32, Math.PI);
  back.castShadow = false;

  parent.add(group);
  return panelMaterial;
}

/**
 * Mount a textured plate flush on a street-facing wall. The plate is a thin
 * box whose outward face carries the artwork; registers no collision.
 * @param {THREE.Group} parent Group to add the plate to.
 * @param {HTMLCanvasElement} canvas Plate artwork.
 * @param {number} w Plate width (along the face) in world units.
 * @param {number} h Plate height in world units.
 * @param {number} x Mount centre X.
 * @param {number} y Mount centre Y.
 * @param {number} z Mount centre Z.
 * @param {number} nx Outward normal X (±1 or 0).
 * @param {number} nz Outward normal Z (±1 or 0).
 * @param {Record<string, THREE.MeshLambertMaterial>} shared Shared materials.
 * @returns {THREE.MeshLambertMaterial} The plate's face material.
 */
function mountPlate(parent, canvas, w, h, x, y, z, nx, nz, shared) {
  // BoxGeometry material order: +x, -x, +y, -y, +z, -z.
  const faceIndex = nx === 1 ? 0 : nx === -1 ? 1 : nz === 1 ? 4 : 5;
  const faces = Array.from({ length: 6 }, () => shared.edge);
  faces[faceIndex] = createSignMaterial(canvas);
  // The plate's width always runs ALONG the wall face: on a z-facing wall
  // that is the X axis, on an x-facing wall the Z axis — so the artwork
  // lands on the full-size outward face, never on the plate's edge.
  const geometry = nx === 0
    ? new THREE.BoxGeometry(w, h, 0.12)
    : new THREE.BoxGeometry(0.12, h, w);
  // Sit a hair proud of the wall so the plate reads as mounted hardware.
  const plate = new THREE.Mesh(geometry, faces);
  plate.position.set(x + nx * 0.02, y, z + nz * 0.02);
  plate.receiveShadow = true;
  parent.add(plate);
  return faces[faceIndex];
}

/**
 * Mount a freestanding double-sided plate, optionally on its own post
 * (Todd's spot) or postless on a pole the caller built (the street
 * signpost's crossed blades). Two back-to-back textured planes so the text
 * reads correctly from both sides; registers no collision.
 * @param {THREE.Group} parent Group to add the plate to.
 * @param {HTMLCanvasElement} canvas Plate artwork.
 * @param {number} w Plate width in world units.
 * @param {number} h Plate height in world units.
 * @param {number} x Plate base X.
 * @param {number} baseY Ground Y at the base.
 * @param {number} z Plate base Z.
 * @param {number} mountHeight Height from the base to the plate's
 *   underside. With `postless` false the post is built up to exactly this
 *   height; with `postless` true no post is built (the caller provides the
 *   pole this plate mounts onto).
 * @param {number} nx Face normal X for the "front" plane.
 * @param {number} nz Face normal Z for the "front" plane.
 * @param {Record<string, THREE.MeshLambertMaterial>} shared Shared materials.
 * @param {boolean} [postless=false] Skip the post. The plate planes then
 *   sit a hair proud of the standard 0.14 post so a blade mounted on a
 *   caller-built pole never hides behind it.
 * @returns {THREE.MeshLambertMaterial} The plate's face material.
 */
function mountPostPlate(parent, canvas, w, h, x, baseY, z, mountHeight, nx, nz, shared, postless = false) {
  const group = new THREE.Group();
  group.position.set(x, baseY, z);
  group.rotation.y = Math.atan2(nx, nz);
  if (!postless) {
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, mountHeight, 0.14), shared.post,
    );
    post.position.set(0, mountHeight / 2, 0);
    post.castShadow = true;
    group.add(post);
  }
  const material = createSignMaterial(canvas);
  const geometry = new THREE.PlaneGeometry(w, h);
  const plateY = mountHeight + h / 2;
  // Postless plates sandwich the caller's 0.14-wide pole with a 0.01 gap
  // each side, so the blade reads unbroken instead of striped by the pole.
  const halfGap = postless ? 0.08 : 0.015;
  const front = new THREE.Mesh(geometry, material);
  front.position.set(0, plateY, halfGap);
  front.castShadow = true;
  const back = new THREE.Mesh(geometry, material);
  back.position.set(0, plateY, -halfGap);
  back.rotation.y = Math.PI;
  back.castShadow = true;
  group.add(front, back);
  parent.add(group);
  return material;
}

/**
 * Build the scaffolding hint beside the "99% complete" plate: three orange
 * poles against the wall, two dark ledgers and a plank platform. Purely
 * decorative — no collision.
 * @param {THREE.Group} parent Group to add the scaffold to.
 * @param {{x: number, z: number, nx: number, nz: number}} wall Resolved wall.
 * @param {Record<string, THREE.MeshLambertMaterial>} shared Shared materials.
 */
function buildScaffold(parent, wall, shared) {
  const group = new THREE.Group();
  const alongX = wall.nz !== 0;
  /**
   * Place a scaffold piece on the wall face: `along` runs along the face,
   * `out` is the distance proud of it. Boxes are dimensioned for the face
   * orientation (a z-face's along-axis is X, an x-face's is Z).
   * @param {number} along Along-face length in world units.
   * @param {number} depth Out-of-wall depth in world units.
   * @param {number} height Piece height in world units.
   * @param {number} alongPos Position along the face.
   * @param {number} y Height of the piece's centre.
   * @param {number} out Distance proud of the wall.
   * @param {THREE.MeshLambertMaterial} material Piece material.
   */
  const place = (along, depth, height, alongPos, y, out, material) => {
    const geometry = alongX
      ? new THREE.BoxGeometry(along, height, depth)
      : new THREE.BoxGeometry(depth, height, along);
    const mesh = new THREE.Mesh(geometry, material);
    if (alongX) mesh.position.set(wall.x + alongPos, y, wall.z + wall.nz * out);
    else mesh.position.set(wall.x + wall.nx * out, y, wall.z + alongPos);
    mesh.castShadow = true;
    group.add(mesh);
  };
  for (const alongPos of [-2.2, -0.4, 1.4]) {
    place(0.14, 0.14, 4.6, alongPos, 2.42, 0.4, shared.scaffoldPole);
  }
  // Ledgers sit above the plate (its top is at y≈1.98) so the joke text
  // stays readable behind the scaffold.
  for (const y of [2.6, 3.9]) {
    place(4.4, 0.12, 0.12, -0.4, y, 0.5, shared.scaffoldLedger);
  }
  place(4.4, 0.8, 0.12, -0.4, 4.35, 0.75, shared.plank);
  parent.add(group);
}

/**
 * Build Todd's reserved spot at the parking lot edge: an orange painted
 * outline around the first north-row bay plus the freestanding
 * NO PARKING. TODD'S SPOT. post beside it.
 * @param {THREE.Group} parent Group to add the spot to.
 * @param {Record<string, THREE.MeshLambertMaterial>} shared Shared materials.
 * @returns {THREE.MeshLambertMaterial} The plate's material (for glow).
 */
function buildToddSpot(parent, shared) {
  // Parking lot block (2,3) → centre (0, 46); first bay of the north row
  // (bays between the white lines at x=-13 and x=-10.2, row at z=43.5).
  const bayX = -11.6;
  const bayZ = 43.5;
  const outline = (w, d, x, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), shared.paint);
    mesh.position.set(x, 0.155, z);
    parent.add(mesh);
  };
  outline(0.14, 4.0, bayX - 0.9, bayZ);
  outline(0.14, 4.0, bayX + 0.9, bayZ);
  outline(1.94, 0.14, bayX, bayZ - 2.0);
  outline(1.94, 0.14, bayX, bayZ + 2.0);
  return mountPostPlate(
    parent, drawToddPlateCanvas(), 1.8, 0.95, -13.9, 0.12, bayZ, 1.5, 0, 1, shared,
  );
}

/**
 * Build the One Ashley Way street signpost beside spawn on the store-front
 * street: ONE dark pole carrying two crossed blades (double-sided
 * textures). A single pole — one per blade stacked three concentric boxes
 * that z-fought and striped the lower blade.
 * @param {THREE.Group} parent Group to add the post to.
 * @param {Record<string, THREE.MeshLambertMaterial>} shared Shared materials.
 * @returns {THREE.MeshLambertMaterial[]} Both blade materials (for glow).
 */
function buildStreetPost(parent, shared) {
  // On the parking lot block's south sidewalk (z 61–64), two units east of
  // spawn so it never stands in the player's footsteps.
  const x = 2.8;
  const z = 62.9;
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.7, 0.14), shared.post);
  pole.position.set(x, 0.12 + 1.85, z);
  pole.castShadow = true;
  parent.add(pole);
  const bladeA = mountPostPlate(
    parent, drawBladeCanvas('ONE ASHLEY WAY'), 2.9, 0.62, x, 0.12, z, 2.8, 0, 1, shared, true,
  );
  const bladeB = mountPostPlate(
    parent, drawBladeCanvas('ASHLEYCRAFT SQ'), 2.5, 0.56, x, 0.12, z, 2.15, 1, 0, shared, true,
  );
  return [bladeA, bladeB];
}

/**
 * Build the WELCOME TO ASHLEY WORLD gateway arch spanning the main road
 * north of spawn (the z=23 road at x=0): two charcoal pylons on the
 * flanking sidewalks, a crossbeam, and a double-faced banner under it that
 * drivers read as they drive through. No collision anywhere.
 * @param {THREE.Group} parent Group to add the gateway to.
 * @param {Record<string, THREE.MeshLambertMaterial>} shared Shared materials.
 * @returns {THREE.MeshLambertMaterial} The banner material (for glow).
 */
function buildGateway(parent, shared) {
  const group = new THREE.Group();
  group.position.set(0, 0, 23);
  const add = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  // Pylons stand outside the roadway (the road spans z 18–28): one on the
  // plaza block's sidewalk, one on the spawn block's sidewalk.
  for (const z of [-6.5, 6.5]) {
    add(new THREE.BoxGeometry(0.8, 8.6, 0.8), shared.frame, 0, 4.3, z);
    add(new THREE.BoxGeometry(0.9, 0.5, 0.9), shared.paint, 0, 0.37, z);
  }
  add(new THREE.BoxGeometry(1.0, 1.0, 14.6), shared.frame, 0, 8.55, 0);

  // Banner under the beam, text facing the road's traffic (±X), with two
  // short straps tying it to the beam.
  const material = createSignMaterial(drawGatewayBannerCanvas());
  const geometry = new THREE.PlaneGeometry(13.6, 2.6);
  for (const side of [-1, 1]) {
    const face = new THREE.Mesh(geometry, material);
    face.position.set(side * 0.12, 6.35, 0);
    face.rotation.y = side * Math.PI / 2;
    face.castShadow = false;
    group.add(face);
  }
  for (const z of [-4, 4]) {
    add(new THREE.BoxGeometry(0.06, 0.7, 0.06), shared.post, 0, 7.9, z);
  }
  parent.add(group);
  return material;
}

/**
 * Create the whole W1 signage layer: billboards, joke plates, plaques,
 * Todd's spot, the street post and the gateway. Canvas textures are created
 * here once; nothing runs per frame.
 * @param {THREE.Scene} scene Scene to add the signage to.
 * @param {{
 *   signWalls: Array<{blockI: number, blockJ: number, x: number, z: number,
 *     nx: number, nz: number, halfAlong: number}>,
 *   store: {position: THREE.Vector3} | null,
 * }} options The city's wall candidates and the HomeStore handle (store
 *   jokes mount on its walls; null simply skips those two plates).
 * @returns {{
 *   glowMaterials: Array<{material: THREE.MeshLambertMaterial, intensity: number}>,
 *   debug: {billboards: Array<{text: string, x: number, z: number}>,
 *           jokes: Array<{text: string, x: number, z: number}>,
 *           plaques: Array<{title: string, x: number, z: number}>},
 * }} The dusk-glow wiring for the day/night system and a placement summary
 *   used by the automated verification shots.
 */
export function createSignage(scene, options) {
  const { signWalls, store } = options;
  const shared = createSignMaterials();
  const glowMaterials = [];
  const usedWalls = new Set();
  const debug = { billboards: [], jokes: [], plaques: [] };

  const layer = new THREE.Group();
  scene.add(layer);

  // 1) The highway billboard campaign — 8 panels, two per ring side.
  for (const billboard of BILLBOARDS) {
    const material = buildBillboard(layer, billboard, shared);
    glowMaterials.push({ material, intensity: 1.1 });
    debug.billboards.push({ text: billboard.text, x: billboard.x, z: billboard.z });
  }

  // 2) The joke plates — wall-mounted, store-mounted, and Todd's post.
  for (const joke of JOKES) {
    if (joke.todd) {
      glowMaterials.push({ material: buildToddSpot(layer, shared), intensity: 0.9 });
      debug.jokes.push({ text: joke.text, x: -13.9, z: 43.5 });
      continue;
    }
    if (joke.store) {
      if (!store) continue;
      const spot = joke.store;
      const material = mountPlate(
        layer, drawJokePlateCanvas(joke.text),
        JOKE_PLATE_W, JOKE_PLATE_H,
        store.position.x + spot.x, spot.y, store.position.z + spot.z, spot.nx, spot.nz, shared,
      );
      glowMaterials.push({ material, intensity: 0.9 });
      debug.jokes.push({
        text: joke.text,
        x: store.position.x + spot.x,
        z: store.position.z + spot.z,
      });
      continue;
    }
    const resolved = resolveWall(signWalls, joke.walls, usedWalls);
    if (!resolved) continue;
    const { wall } = resolved;
    // Slightly wider plates on north/south faces read better down long
    // sightlines; the clamp keeps every mount on its wall.
    const alongAxisIsZ = wall.nx !== 0;
    const alongHalf = Math.max(0, wall.halfAlong - JOKE_PLATE_W / 2 - 0.4);
    const along = (joke.walls[0].alongFrac ?? 0) * alongHalf;
    const mountX = alongAxisIsZ ? wall.x : wall.x + along;
    const mountZ = alongAxisIsZ ? wall.z + along : wall.z;
    const material = mountPlate(
      layer, drawJokePlateCanvas(joke.text),
      JOKE_PLATE_W, JOKE_PLATE_H, mountX, 1.45, mountZ, wall.nx, wall.nz, shared,
    );
    glowMaterials.push({ material, intensity: 0.9 });
    debug.jokes.push({ text: joke.text, x: mountX, z: mountZ });
    if (joke.scaffold) buildScaffold(layer, wall, shared);
  }

  // 3) The department plaques — larger plates, one per distinct building.
  for (const plaque of PLAQUES) {
    const resolved = resolveWall(signWalls, plaque.walls, usedWalls);
    if (!resolved) continue;
    const { wall } = resolved;
    const material = mountPlate(
      layer, drawPlaqueCanvas(plaque.title, plaque.tagline),
      PLAQUE_W, PLAQUE_H, wall.x, 1.25, wall.z, wall.nx, wall.nz, shared,
    );
    glowMaterials.push({ material, intensity: 0.9 });
    debug.plaques.push({ title: plaque.title, x: wall.x, z: wall.z });
  }

  // 4) Spawn identity: the street post and the gateway arch.
  const [bladeA, bladeB] = buildStreetPost(layer, shared);
  glowMaterials.push(
    { material: bladeA, intensity: 0.8 },
    { material: bladeB, intensity: 0.8 },
    { material: buildGateway(layer, shared), intensity: 1.1 },
  );

  return { glowMaterials, debug };
}
