import * as THREE from 'three';
import {
  ASHLEY_ORANGE,
  ASHLEY_ORANGE_CSS,
  ASHLEY_INK,
  ASHLEY_INK_CSS,
} from '../ui/palette.js';

/**
 * The Ashley HomeStore — the big-box furniture store that anchors block
 * (3,3). A wide low building with a giant canvas-textured ASHLEY wordmark
 * on a dark fascia band across the front, an orange accent band, storefront
 * glass, and a loading dock on the west side facing the parking lot, where
 * the delivery truck is parked (and where the milestone-3b loading loop
 * will stage furniture).
 *
 * Unlike the procedural blocks this landmark is built from individual
 * meshes with its own small material set, because the sign needs canvas
 * textures and its own day/night emissive hook (see the `materials` the
 * builder returns — main.js feeds them to the day/night system).
 */

/** Sign ink — the near-black the fascia band and wordmark sit on. */
export { ASHLEY_INK };

/** Building dimensions: a wide, low big-box volume. */
const BUILDING_WIDTH = 22;
const BUILDING_DEPTH = 14;
const BUILDING_HEIGHT = 7.5;
/** Fascia sign band across the front, and its canvas-textured wordmark. */
const FASCIA_HEIGHT = 2.6;
const FASCIA_WIDTH = BUILDING_WIDTH + 0.4;
const WORDMARK_WIDTH = 20;
const WORDMARK_HEIGHT = 2.2;
/** Concrete loading dock pad on the west face (flush with the ground: the
 * truck drives over it, so it registers NO collision). */
const PAD_WIDTH = 5.2;
const PAD_DEPTH = 12;
const PAD_TOP = 0.13;
/** Front parking apron where shoppers park (white bay dashes included). */
const APRON_DEPTH = 8;
const APRON_LINES = 6;
const APRON_LINE_SPACING = 3.5;

/**
 * Draw the giant fascia artwork onto an offscreen canvas: near-black band,
 * huge tracked ASHLEY wordmark in brand orange, and a smaller HOMESTORE
 * subline beneath it. Letters are drawn one glyph at a time with fixed
 * tracking so the spacing is identical in every browser.
 * @param {number} [width] Canvas width in pixels.
 * @param {number} [height] Canvas height in pixels.
 * @returns {HTMLCanvasElement} Canvas ready to be wrapped in a texture.
 */
function drawFasciaCanvas(width = 2048, height = 226) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = ASHLEY_INK_CSS;
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'alphabetic';

  const drawTracked = (text, font, fill, baselineY, tracking) => {
    ctx.font = font;
    ctx.fillStyle = fill;
    const widths = [...text].map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((sum, w) => sum + w, 0) + tracking * (text.length - 1);
    let x = (width - total) / 2;
    for (let i = 0; i < text.length; i++) {
      ctx.fillText(text[i], x, baselineY);
      x += widths[i] + tracking;
    }
  };

  drawTracked('ASHLEY', '900 250px system-ui, "Segoe UI", sans-serif', ASHLEY_ORANGE_CSS, 172, 6);
  drawTracked('HOMESTORE', '700 46px system-ui, "Segoe UI", sans-serif', ASHLEY_ORANGE_CSS, 218, 18);
  return canvas;
}

/**
 * Draw the wordmark texture and wrap it in a THREE canvas texture.
 * @returns {THREE.CanvasTexture} Texture for the fascia wordmark plane.
 */
function createFasciaTexture() {
  const texture = new THREE.CanvasTexture(drawFasciaCanvas());
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Build the Ashley HomeStore on a city block: building volume with parapet
 * and roof, giant front signage, storefront glass, west loading dock with a
 * concrete pad (collision-free so the truck can drive over it), props, and
 * a front parking apron. Registers the building's collision box on the
 * city's collision grid like every other building does.
 * @param {THREE.Scene} scene Scene to add the store to.
 * @param {{cx: number, cz: number, collision: {addBox: (minX: number, minZ: number, maxX: number, maxZ: number) => void}}} options
 *   Block centre (city block (3,3) → (46, 46)) and the city collision grid.
 * @returns {{
 *   position: THREE.Vector3,
 *   dockMarker: THREE.Vector3,
 *   truckSpot: {x: number, z: number, yaw: number},
 *   materials: Record<string, THREE.MeshLambertMaterial>,
 * }} Store handles shared with the other systems. `dockMarker` is where the
 *   3b loading loop stages furniture; `truckSpot` parks the delivery truck
 *   facing outward; `materials.signBand` and `materials.wordmark` carry
 *   emissive channels the day/night system drives so the sign glows at dusk.
 */
export function createAshleyStore(scene, options) {
  const { cx, cz, collision } = options;

  const fasciaTexture = createFasciaTexture();
  const materials = {
    wall: new THREE.MeshLambertMaterial({ color: 0xcdbfa8 }),
    wallShade: new THREE.MeshLambertMaterial({ color: 0xa89a84 }),
    roof: new THREE.MeshLambertMaterial({ color: 0x7e7a72 }),
    /** Dark fascia band — subtle orange emissive, driven by day/night. */
    signBand: new THREE.MeshLambertMaterial({
      color: ASHLEY_INK,
      emissive: ASHLEY_ORANGE,
      emissiveIntensity: 0,
    }),
    /** The wordmark plane — the emissive map IS the artwork: dark background
     * emits almost nothing, the orange letters emit strongly, so the sign
     * lights itself at dusk exactly like the city's windows do. */
    wordmark: new THREE.MeshLambertMaterial({
      map: fasciaTexture,
      emissive: 0xffffff,
      emissiveMap: fasciaTexture,
      emissiveIntensity: 0,
    }),
    accent: new THREE.MeshLambertMaterial({ color: ASHLEY_ORANGE }),
    glass: new THREE.MeshLambertMaterial({ color: 0x223341 }),
    concrete: new THREE.MeshLambertMaterial({ color: 0xa2a49e }),
    marking: new THREE.MeshLambertMaterial({ color: 0xd8dad0 }),
    wood: new THREE.MeshLambertMaterial({ color: 0x8a6a4a }),
    crate: new THREE.MeshLambertMaterial({ color: 0xa07a52 }),
  };

  const group = new THREE.Group();
  const add = (geometry, material, x, y, z, parent = group) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w, h, d, x, y, z, material) => add(new THREE.BoxGeometry(w, h, d), material, x, y, z);

  // Main volume — a wide, low big-box store with warm neutral walls.
  box(BUILDING_WIDTH, BUILDING_HEIGHT, BUILDING_DEPTH, cx, BUILDING_HEIGHT / 2, cz, materials.wall);
  box(BUILDING_WIDTH + 0.4, 0.4, BUILDING_DEPTH + 0.4, cx, BUILDING_HEIGHT + 0.2, cz, materials.roof);

  // Parapet lip around the flat roof.
  const parapetY = BUILDING_HEIGHT + 0.65;
  box(BUILDING_WIDTH + 0.4, 0.5, 0.3, cx, parapetY, cz + BUILDING_DEPTH / 2 - 0.15, materials.wallShade);
  box(BUILDING_WIDTH + 0.4, 0.5, 0.3, cx, parapetY, cz - BUILDING_DEPTH / 2 + 0.15, materials.wallShade);
  box(0.3, 0.5, BUILDING_DEPTH - 0.6, cx - BUILDING_WIDTH / 2 + 0.15, parapetY, cz, materials.wallShade);
  box(0.3, 0.5, BUILDING_DEPTH - 0.6, cx + BUILDING_WIDTH / 2 - 0.15, parapetY, cz, materials.wallShade);

  // Giant signage: dark fascia band with the canvas wordmark plane just in
  // front of it. Faces +Z (south), toward the street the player arrives from.
  const frontZ = cz + BUILDING_DEPTH / 2;
  box(FASCIA_WIDTH, FASCIA_HEIGHT, 0.3, cx, BUILDING_HEIGHT - FASCIA_HEIGHT / 2, frontZ + 0.15, materials.signBand);
  const wordmark = add(
    new THREE.PlaneGeometry(WORDMARK_WIDTH, WORDMARK_HEIGHT),
    materials.wordmark, cx, BUILDING_HEIGHT - FASCIA_HEIGHT / 2, frontZ + 0.31,
  );
  wordmark.castShadow = false;

  // Orange accent band under the fascia (tucked tight against it), wrapping
  // the front corners.
  const accentY = BUILDING_HEIGHT - FASCIA_HEIGHT - 0.2;
  box(FASCIA_WIDTH, 0.5, 0.35, cx, accentY, frontZ + 0.13, materials.accent);
  box(0.35, 0.5, BUILDING_DEPTH, cx - BUILDING_WIDTH / 2 - 0.13, accentY, cz, materials.accent);
  box(0.35, 0.5, BUILDING_DEPTH, cx + BUILDING_WIDTH / 2 + 0.13, accentY, cz, materials.accent);

  // Storefront: wide glass panel with dark mullions and a header bar.
  box(8, 3, 0.12, cx, 1.65, frontZ + 0.06, materials.glass);
  box(0.18, 3, 0.16, cx - 0.9, 1.65, frontZ + 0.08, materials.wallShade);
  box(0.18, 3, 0.16, cx + 0.9, 1.65, frontZ + 0.08, materials.wallShade);
  box(8.4, 0.28, 0.16, cx, 3.3, frontZ + 0.08, materials.wallShade);

  // Loading dock on the west side: dock door, yellow stripe above it, and a
  // concrete pad flush with the ground — deliberately registered with NO
  // collision box so the truck (and the player) drive/walk straight over it.
  const westX = cx - BUILDING_WIDTH / 2;
  box(0.12, 3.2, 3.2, westX - 0.07, 1.6, cz, materials.glass);
  box(0.14, 0.35, 3.4, westX - 0.08, 3.55, cz, materials.accent);
  box(PAD_WIDTH, PAD_TOP, PAD_DEPTH, westX - PAD_WIDTH / 2 + 0.2, PAD_TOP / 2, cz, materials.concrete);

  // Orange dock marker on the pad — the 3b loading loop stages furniture here.
  const dockMarker = new THREE.Vector3(westX - 1.6, PAD_TOP + 0.01, cz + 3.6);
  box(1.2, 0.02, 1.2, dockMarker.x, dockMarker.y, dockMarker.z, materials.accent);

  // Low-poly shopping props: two pallet stacks flanking the dock.
  const palletStack = (x, z) => {
    box(1.2, 0.12, 1.0, x, PAD_TOP + 0.06, z, materials.wood);
    box(0.9, 0.7, 0.8, x, PAD_TOP + 0.47, z, materials.crate);
  };
  palletStack(westX - 0.9, cz - 4.6);
  palletStack(westX - 0.9, cz + 4.6);

  // Orange safety bollards at the pad's outer corners.
  box(0.22, 0.9, 0.22, westX - PAD_WIDTH + 0.35, PAD_TOP + 0.45, cz - PAD_DEPTH / 2 + 0.35, materials.accent);
  box(0.22, 0.9, 0.22, westX - PAD_WIDTH + 0.35, PAD_TOP + 0.45, cz + PAD_DEPTH / 2 - 0.35, materials.accent);

  // Front parking apron with white bay dashes, meeting the sidewalk kerb.
  const apronY = PAD_TOP;
  box(BUILDING_WIDTH + 4, apronY, APRON_DEPTH, cx, apronY / 2, frontZ + APRON_DEPTH / 2, materials.concrete);
  for (let k = 0; k < APRON_LINES; k++) {
    const lineX = cx - ((APRON_LINES - 1) * APRON_LINE_SPACING) / 2 + k * APRON_LINE_SPACING;
    box(0.16, 0.02, 5, lineX, apronY + 0.01, frontZ + APRON_DEPTH - 2.8, materials.marking);
  }

  // Solid footprint of the building on the city collision grid.
  collision.addBox(
    cx - BUILDING_WIDTH / 2 - 0.15,
    cz - BUILDING_DEPTH / 2 - 0.15,
    cx + BUILDING_WIDTH / 2 + 0.15,
    cz + BUILDING_DEPTH / 2 + 0.15,
  );

  scene.add(group);

  return {
    position: new THREE.Vector3(cx, 0, cz),
    dockMarker,
    // Dock-side parking: nose pointing west (-X) out of the dock for an
    // easy pull straight onto the road toward the parking lot.
    truckSpot: { x: westX - 3.9, z: cz, yaw: -Math.PI / 2 },
    materials,
  };
}
