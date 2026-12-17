import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CollisionGrid } from './collision.js';
import { createCityMaterials, BUILDING_COLORS, FOLIAGE_COLORS } from './materials.js';

const GRID_BLOCKS = 5;
const BLOCK_SIZE = 36;
const SIDEWALK_WIDTH = 3;
const BLOCK_PITCH = BLOCK_SIZE + 10;
const SIDEWALK_TOP = 0.12;
const ROAD_TOP = 0.05;
const CITY_SEED = 20261217;
/** Distance from the city centre (in blocks) where towers stop getting taller. */
const MAX_CENTRALITY = 2;

/**
 * Deterministic pseudo-random number generator (mulberry32) so the city is
 * identical on every load.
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
 * Fold a world coordinate onto the offset from the nearest block centre,
 * used by groundHeightAt to separate road level from sidewalk level.
 * @param {number} v World coordinate.
 * @returns {number} Offset in [-BLOCK_PITCH/2, BLOCK_PITCH/2).
 */
function foldToBlock(v) {
  return ((v % BLOCK_PITCH) + BLOCK_PITCH * 1.5) % BLOCK_PITCH - BLOCK_PITCH / 2;
}

/**
 * Generate the whole milestone-1 city and add it to a scene: 5×5 blocks with
 * buildings, roads, sidewalks, three landmarks (plaza, park, parking lot)
 * and street lamps. All static geometry is merged into one mesh per material
 * so the city renders in roughly a dozen draw calls. Collision boxes are
 * registered for every solid structure.
 * @param {THREE.Scene} scene Scene to add the city meshes to.
 * @returns {{
 *   collision: CollisionGrid,
 *   spawnPoint: THREE.Vector3,
 *   worldBounds: {minX:number, maxX:number, minZ:number, maxZ:number},
 *   groundHeightAt: (x:number, z:number) => number,
 *   materials: Record<string, THREE.MeshLambertMaterial>,
 *   nightLightPositions: Array<{x:number, y:number, z:number}>,
 * }} City handles shared with the other systems.
 */
export function createCity(scene) {
  const rng = createRng(CITY_SEED);
  const materials = createCityMaterials();
  const collision = new CollisionGrid(24);
  /** @type {Record<string, THREE.BufferGeometry[]>} One bucket per material. */
  const batches = {
    buildings: [], windows: [], trim: [], roads: [], sidewalks: [],
    markings: [], plaza: [], stone: [], grass: [], foliage: [],
    trunks: [], poles: [], lampHeads: [],
  };
  /** Whether each batch casts shadows; everything receives by default. */
  const castShadowBatches = new Set([
    'buildings', 'trim', 'stone', 'foliage', 'trunks', 'poles',
  ]);

  /** Append a coloured box to a merge batch. */
  function pushBox(batch, w, h, d, x, y, z, color) {
    const geo = new THREE.BoxGeometry(w, h, d);
    colorize(geo, color);
    geo.translate(x, y, z);
    batches[batch].push(geo);
  }

  /** Append a coloured vertical cylinder to a merge batch. */
  function pushCylinder(batch, rTop, rBottom, h, segments, x, y, z, color) {
    const geo = new THREE.CylinderGeometry(rTop, rBottom, h, segments);
    colorize(geo, color);
    geo.translate(x, y, z);
    batches[batch].push(geo);
  }

  /** Append a coloured low-poly blob to a merge batch. */
  function pushBlob(batch, radius, x, y, z, color) {
    const geo = new THREE.IcosahedronGeometry(radius, 0);
    colorize(geo, color);
    geo.translate(x, y, z);
    batches[batch].push(geo);
  }

  /** Bake a vertex-colour attribute; normalises indexed geometry on the way. */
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

  const shade = (color, factor) => color.clone().multiplyScalar(factor);
  const jitter = (color) => color.clone().multiplyScalar(0.92 + rng() * 0.16);
  const pick = (list) => list[Math.floor(rng() * list.length) % list.length];

  // Ground plane extends well past the city so fog, not a hard edge, ends it.
  const groundGeo = new THREE.PlaneGeometry(600, 600);
  groundGeo.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(groundGeo, materials.ground);
  ground.receiveShadow = true;
  scene.add(ground);

  // Roads: six full-length horizontal lines, vertical lines split into
  // segments that exactly abut (never overlap) the horizontal ones.
  const lineCenters = [];
  for (let i = 0; i <= GRID_BLOCKS; i++) lineCenters.push((i - 2.5) * BLOCK_PITCH);
  for (const z of lineCenters) pushBox('roads', 2 * 120, ROAD_TOP, 10, 0, ROAD_TOP / 2, z, new THREE.Color(1, 1, 1));
  for (const x of lineCenters) {
    for (let s = 0; s < GRID_BLOCKS; s++) {
      const centerZ = (lineCenters[s] + lineCenters[s + 1]) / 2;
      pushBox('roads', 10, ROAD_TOP, BLOCK_SIZE, x, ROAD_TOP / 2, centerZ, new THREE.Color(1, 1, 1));
    }
  }

  // Dashed centre lines, skipped where roads cross.
  const white = new THREE.Color(1, 1, 1);
  for (const z of lineCenters) {
    for (let x = -108; x <= 108; x += 6) {
      if (lineCenters.some((l) => Math.abs(x - l) < 8)) continue;
      pushBox('markings', 2.4, 0.02, 0.2, x, 0.06, z, white);
    }
  }
  for (const x of lineCenters) {
    for (let s = 0; s < GRID_BLOCKS; s++) {
      const centerZ = (lineCenters[s] + lineCenters[s + 1]) / 2;
      for (let z = centerZ - 15; z <= centerZ + 15; z += 6) {
        pushBox('markings', 0.2, 0.02, 2.4, x, 0.06, z, white);
      }
    }
  }

  const landmarkFor = { '2,2': 'plaza', '1,2': 'park', '2,3': 'parking' };

  for (let i = 0; i < GRID_BLOCKS; i++) {
    for (let j = 0; j < GRID_BLOCKS; j++) {
      const cx = (i - 2) * BLOCK_PITCH;
      const cz = (j - 2) * BLOCK_PITCH;
      const inner = BLOCK_SIZE / 2 - SIDEWALK_WIDTH;

      // Sidewalk ring along the block edge (a raised kerb above road level).
      pushBox('sidewalks', BLOCK_SIZE, SIDEWALK_TOP, SIDEWALK_WIDTH, cx, SIDEWALK_TOP / 2, cz - (BLOCK_SIZE / 2 - SIDEWALK_WIDTH / 2), white);
      pushBox('sidewalks', BLOCK_SIZE, SIDEWALK_TOP, SIDEWALK_WIDTH, cx, SIDEWALK_TOP / 2, cz + (BLOCK_SIZE / 2 - SIDEWALK_WIDTH / 2), white);
      pushBox('sidewalks', SIDEWALK_WIDTH, SIDEWALK_TOP, BLOCK_SIZE - 2 * SIDEWALK_WIDTH, cx - (BLOCK_SIZE / 2 - SIDEWALK_WIDTH / 2), SIDEWALK_TOP / 2, cz, white);
      pushBox('sidewalks', SIDEWALK_WIDTH, SIDEWALK_TOP, BLOCK_SIZE - 2 * SIDEWALK_WIDTH, cx + (BLOCK_SIZE / 2 - SIDEWALK_WIDTH / 2), SIDEWALK_TOP / 2, cz, white);

      const landmark = landmarkFor[`${i},${j}`];
      if (landmark === 'plaza') buildPlaza(cx, cz, inner);
      else if (landmark === 'park') buildPark(cx, cz, inner);
      else if (landmark === 'parking') buildParking(cx, cz, inner);
      else buildCityBlock(cx, cz, inner);
    }
  }

  function buildCityBlock(cx, cz, inner) {
    // Asphalt yard under the lots so gaps between buildings read as alleys.
    pushBox('roads', inner * 2, SIDEWALK_TOP, inner * 2, cx, SIDEWALK_TOP / 2, cz, white);

    const centrality = MAX_CENTRALITY - Math.max(
      Math.abs(Math.round(cx / BLOCK_PITCH)),
      Math.abs(Math.round(cz / BLOCK_PITCH)),
    );
    for (const lotX of [-inner / 2 - 0.5, inner / 2 + 0.5]) {
      for (const lotZ of [-inner / 2 - 0.5, inner / 2 + 0.5]) {
        if (rng() < 0.12) continue; // occasional gap / courtyard lot
        const w = 11 + rng() * 3;
        const d = 11 + rng() * 3;
        let h = 7 + rng() * 9 + Math.max(0, centrality) * 7;
        if (rng() < 0.12) h += 12;
        h = Math.min(h, 42);
        const bx = cx + lotX;
        const bz = cz + lotZ;
        const color = jitter(pick(BUILDING_COLORS));
        pushBox('buildings', w, h, d, bx, h / 2, bz, color);
        pushBox('buildings', w + 0.35, 0.5, d + 0.35, bx, h + 0.25, bz, shade(color, 0.55));
        if (rng() < 0.35) {
          const clutterX = bx + (rng() - 0.5) * (w - 4);
          const clutterZ = bz + (rng() - 0.5) * (d - 4);
          pushBox('trim', 2 + rng() * 1.5, 1 + rng() * 1.2, 2, clutterX, h + 1.1, clutterZ, shade(color, 0.4));
        }
        addWindows(bx, bz, w, d, h);
        addDoor(bx, bz, w, d, cx, cz);
        collision.addBox(bx - w / 2 - 0.15, bz - d / 2 - 0.15, bx + w / 2 + 0.15, bz + d / 2 + 0.15);
      }
    }
  }

  function addWindows(bx, bz, w, d, h) {
    const rows = Math.min(12, Math.max(1, Math.floor((h - 3.2) / 3.1)));
    const litTint = new THREE.Color(0xffca7a);
    const darkTint = new THREE.Color(0x2a3846);
    for (const [axis, sign, span] of [
      ['x', 1, w], ['x', -1, w], ['z', 1, d], ['z', -1, d],
    ]) {
      const faceWidth = span;
      const cols = Math.max(2, Math.floor((faceWidth - 2.6) / 2.4));
      const start = -((cols - 1) * 2.4) / 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const y = 2.8 + r * 3.1;
          const along = start + c * 2.4;
          const tint = (rng() < 0.55 ? litTint : darkTint).clone().multiplyScalar(0.55 + rng() * 0.45);
          if (axis === 'x') {
            pushBox('windows', 0.07, 1.5, 1.15, bx + sign * (w / 2 + 0.035), y, bz + along, tint);
          } else {
            pushBox('windows', 1.15, 1.5, 0.07, bx + along, y, bz + sign * (d / 2 + 0.035), tint);
          }
        }
      }
    }
  }

  function addDoor(bx, bz, w, d, cx, cz) {
    const dx = cx - bx;
    const dz = cz - bz;
    const dark = new THREE.Color(0x4a4038);
    if (Math.abs(dx) > Math.abs(dz)) {
      const sign = Math.sign(dx) || 1;
      pushBox('trim', 0.1, 2.3, 1.4, bx + sign * (w / 2 + 0.05), 1.27, bz, dark);
    } else {
      const sign = Math.sign(dz) || 1;
      pushBox('trim', 1.4, 2.3, 0.1, bx, 1.27, bz + sign * (d / 2 + 0.05), dark);
    }
  }

  function buildPlaza(cx, cz, inner) {
    pushBox('plaza', inner * 2, SIDEWALK_TOP, inner * 2, cx, SIDEWALK_TOP / 2, cz, white);
    pushCylinder('stone', 3.1, 3.3, 0.9, 12, cx, SIDEWALK_TOP + 0.45, cz, white);
    pushBox('stone', 1.1, 2.4, 1.1, cx, SIDEWALK_TOP + 1.5, cz, white);
    collision.addBox(cx - 3.2, cz - 3.2, cx + 3.2, cz + 3.2);
    for (const px of [-11, 11]) {
      for (const pz of [-11, 11]) {
        pushBox('stone', 1.8, 0.9, 1.8, cx + px, SIDEWALK_TOP + 0.45, cz + pz, white);
        pushBlob('foliage', 1.2, cx + px, SIDEWALK_TOP + 1.6, cz + pz, jitter(pick(FOLIAGE_COLORS)));
        collision.addBox(cx + px - 0.95, cz + pz - 0.95, cx + px + 0.95, cz + pz + 0.95);
      }
    }
  }

  function buildPark(cx, cz, inner) {
    pushBox('grass', inner * 2, SIDEWALK_TOP, inner * 2, cx, SIDEWALK_TOP / 2, cz, white);
    pushBox('plaza', inner * 2, 0.02, 2.6, cx, SIDEWALK_TOP + 0.01, cz, white);
    pushBox('plaza', 2.6, 0.02, inner * 2, cx, SIDEWALK_TOP + 0.01, cz, white);
    const trunkColor = new THREE.Color(0x6b4a34);
    for (let n = 0; n < 14; n++) {
      let tx = 0;
      let tz = 0;
      for (let tries = 0; tries < 8; tries++) {
        tx = cx + (rng() * 2 - 1) * (inner - 3);
        tz = cz + (rng() * 2 - 1) * (inner - 3);
        if (Math.abs(tx - cx) > 2.5 && Math.abs(tz - cz) > 2.5) break;
      }
      pushCylinder('trunks', 0.18, 0.26, 1.7, 5, tx, SIDEWALK_TOP + 0.85, tz, trunkColor);
      pushBlob('foliage', 1.4 + rng() * 1.1, tx, SIDEWALK_TOP + 2.5 + rng(), tz, jitter(pick(FOLIAGE_COLORS)));
    }
  }

  function buildParking(cx, cz, inner) {
    pushBox('roads', inner * 2, SIDEWALK_TOP, inner * 2, cx, SIDEWALK_TOP / 2, cz, white);
    for (const row of [-1, 1]) {
      for (let k = 0; k < 10; k++) {
        const x = cx - 13 + k * 2.8;
        pushBox('markings', 0.16, 0.02, 5, x, SIDEWALK_TOP + 0.01, cz + row * 2.5, white);
      }
    }
  }

  // Street lamps on alternating sidewalk corners of every block.
  const lampMetal = new THREE.Color(1, 1, 1);
  for (let i = 0; i < GRID_BLOCKS; i++) {
    for (let j = 0; j < GRID_BLOCKS; j++) {
      const cx = (i - 2) * BLOCK_PITCH;
      const cz = (j - 2) * BLOCK_PITCH;
      const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
      corners.forEach((corner, index) => {
        if ((i * GRID_BLOCKS + j + index) % 2 !== 0) return;
        const lx = cx + corner[0] * (BLOCK_SIZE / 2 - SIDEWALK_WIDTH / 2);
        const lz = cz + corner[1] * (BLOCK_SIZE / 2 - SIDEWALK_WIDTH / 2);
        pushBox('poles', 0.2, 5.4, 0.2, lx, SIDEWALK_TOP + 2.7, lz, lampMetal);
        pushBox('lampHeads', 0.55, 0.28, 0.55, lx, SIDEWALK_TOP + 5.5, lz, lampMetal);
      });
    }
  }

  for (const [name, geometries] of Object.entries(batches)) {
    if (geometries.length === 0) continue;
    const merged = mergeGeometries(geometries, false);
    for (const geo of geometries) geo.dispose();
    const mesh = new THREE.Mesh(merged, materials[name]);
    mesh.castShadow = castShadowBatches.has(name);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  scene.fog = new THREE.Fog(0xcfe6f5, 50, 235);

  const nightLightPositions = [
    { x: -12, y: 4.5, z: -12 }, { x: 12, y: 4.5, z: -12 },
    { x: -12, y: 4.5, z: 12 }, { x: 12, y: 4.5, z: 12 },
    { x: -46, y: 4.5, z: 0 }, { x: 0, y: 4.5, z: 46 },
  ];

  const worldBounds = { minX: -117, maxX: 117, minZ: -117, maxZ: 117 };
  const spawnPoint = new THREE.Vector3(0, SIDEWALK_TOP, 62.5);

  /**
   * Height of walkable ground: sidewalk level inside blocks, road level on
   * the roads. Keeps the player's feet on the surface without real terrain.
   * @param {number} x World X.
   * @param {number} z World Z.
   * @returns {number} Ground height in world units.
   */
  function groundHeightAt(x, z) {
    const onBlock = Math.abs(foldToBlock(x)) <= BLOCK_SIZE / 2
      && Math.abs(foldToBlock(z)) <= BLOCK_SIZE / 2;
    return onBlock ? SIDEWALK_TOP : ROAD_TOP;
  }

  return { collision, spawnPoint, worldBounds, groundHeightAt, materials, nightLightPositions };
}
