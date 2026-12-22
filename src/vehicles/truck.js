import * as THREE from 'three';
import { ASHLEY_ORANGE, ASHLEY_ORANGE_CSS, ASHLEY_INK_CSS } from '../ui/palette.js';

/**
 * The Ashley delivery truck — the player's own vehicle. A stake-bed truck:
 * white cab, solid lower cargo walls carrying the "Ashley Home Delivery"
 * livery (canvas texture, drawn in-engine), an open top with slim stakes so
 * loaded furniture stays visible, and an orange accent rail. Only the visual
 * builder and its tuning live here; the driving model in driving.js stays
 * generic via the {@link TRUCK_PROFILE} below.
 */

/** Truck body dimensions, matching the city's human scale (a long, tall box). */
const CAB_WIDTH = 2.3;
const CAB_HEIGHT = 1.55;
const CAB_LENGTH = 1.7;
const CAB_Z = 2.75;
const BOX_WIDTH = 2.4;
const BOX_LENGTH = 4.3;
const BOX_Z = -1.4;
/** The cargo area is an open-top stake bed: a solid lower half with the
 * "Ashley Home Delivery" livery, slim stakes above it, and a floor plate the
 * furniture rides on (milestone 3b). `BOX_HEIGHT` from 3a remains the height
 * the stakes reach, so the truck's silhouette is unchanged. */
const BOX_HEIGHT = 2.5;
const BOX_BOTTOM = 0.75;
const BED_WALL_HEIGHT = 1.15;
const BED_WALL_THICKNESS = 0.09;
const STAKE_SIZE = 0.09;
/** Stake rise above the bed walls — up to the original box roofline. */
const STAKE_HEIGHT = BOX_HEIGHT - BED_WALL_HEIGHT;
const CHASSIS_WIDTH = 2.1;
const CHASSIS_HEIGHT = 0.3;
const TRUCK_LENGTH = 7.2;
const GROUND_CLEARANCE = 0.4;
const WHEEL_RADIUS = 0.48;
const WHEEL_WIDTH = 0.36;
const WHEEL_HALF_TRACK = 0.98;
const WHEEL_Z_FRONT = 2.35;
/** Tandem rear axles (two pairs = four rear wheels). */
const WHEEL_Z_REAR = [-1.7, -2.75];

/** Where furniture sits in the bed, in truck-local coordinates (the model
 * faces +Z, so the slots run from the tailgate toward the cab). Consumed by
 * the milestone-3b delivery system when it loads pieces. */
export const TRUCK_BED = Object.freeze({
  /** Top of the bed floor plate — pieces rest here. */
  floorY: BOX_BOTTOM + 0.08,
  /** Three slots: tailgate-end, centre, cab-end. */
  slots: Object.freeze([
    Object.freeze({ x: 0, z: -2.5 }),
    Object.freeze({ x: 0, z: -1.4 }),
    Object.freeze({ x: 0, z: -0.3 }),
  ]),
});

/** Truck driving profile: heavy — sluggish off the line, modest top speed,
 * a wide turning circle and planted grip (almost no drift). */
export const TRUCK_PROFILE = Object.freeze({
  maxSpeed: 11.5,
  maxReverse: 3.2,
  engineAccel: 6.5,
  reverseAccel: 5,
  brakeDecel: 16,
  coastDecel: 4,
  handbrakeDecel: 13,
  grip: 11,
  handbrakeGrip: 4.5,
  wheelbase: 4.6,
  steerLock: 0.5,
  steerFade: 0.09,
  steerResponse: 5,
  wheelRadius: 0.48,
  /** Two fat body circles (r ≈ 1.35) riding the axle line at ±2.3 cover the
   * full 7.2-unit body so neither the nose nor the tail clips a wall. */
  circleRadius: 1.35,
  axleOffset: 2.3,
  cameraPivotHeight: 3.2,
  cameraDistance: 13,
  /** Resting camera pitch while driving (radians). The stake bed is the
   * whole point of this truck, so the idle chase camera looks down into
   * it. Player mouse input overrides at once. */
  pitchDefault: 0.55,
  interactDistance: 3.8,
});

/** Half-extents of the truck's solid footprint (cars and the player collide
 * with it through the same rotated-rectangle test as the cars). */
export const TRUCK_DIMS = Object.freeze({
  halfWidth: BOX_WIDTH / 2 + 0.06,
  halfLength: TRUCK_LENGTH / 2 + 0.06,
  halfDiagonal: Math.hypot(BOX_WIDTH / 2 + 0.06, TRUCK_LENGTH / 2 + 0.06),
});

const CAB_COLOR = 0xd7dbde;
const BOX_COLOR = 0xf1f2f4;
const ACCENT_COLOR = ASHLEY_ORANGE;
const CHASSIS_COLOR = 0x2f3338;
const BED_FLOOR_COLOR = 0x5a4632;

/**
 * Draw the "Ashley Home Delivery" livery onto an offscreen canvas, sized for
 * the stake bed's solid lower wall (a long, low panel): warm white, giant
 * orange ASHLEY wordmark over dark HOME DELIVERY text, and an orange stripe
 * along the bottom edge.
 * @param {number} [width] Canvas width in pixels.
 * @param {number} [height] Canvas height in pixels.
 * @returns {HTMLCanvasElement} Canvas ready to be wrapped in a texture.
 */
function drawLiveryCanvas(width = 1024, height = 274) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f1f2f4';
  ctx.fillRect(0, 0, width, height);

  // Bottom accent stripe, matching the orange fascia trim on the store.
  ctx.fillStyle = ASHLEY_ORANGE_CSS;
  ctx.fillRect(0, height - 34, width, 34);

  // The wordmark: per-letter tracking keeps the spacing identical everywhere.
  const wordmark = 'ASHLEY';
  ctx.fillStyle = ASHLEY_ORANGE_CSS;
  ctx.strokeStyle = ASHLEY_INK_CSS;
  ctx.lineWidth = 8;
  ctx.textBaseline = 'alphabetic';
  ctx.font = '900 118px system-ui, "Segoe UI", sans-serif';
  const glyphWidths = [...wordmark].map((ch) => ctx.measureText(ch).width);
  const tracking = 6;
  const total = glyphWidths.reduce((sum, w) => sum + w, 0) + tracking * (wordmark.length - 1);
  let x = (width - total) / 2;
  ctx.shadowColor = 'rgba(23, 24, 26, 0.35)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 4;
  for (let i = 0; i < wordmark.length; i++) {
    ctx.strokeText(wordmark[i], x, 128);
    ctx.fillText(wordmark[i], x, 128);
    x += glyphWidths[i] + tracking;
  }
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.fillStyle = '#17181a';
  ctx.font = '700 44px system-ui, "Segoe UI", sans-serif';
  const subline = 'HOME DELIVERY';
  const subWidths = [...subline].map((ch) => ctx.measureText(ch).width);
  const subTracking = 10;
  const subTotal = subWidths.reduce((sum, w) => sum + w, 0) + subTracking * (subline.length - 1);
  let sx = (width - subTotal) / 2;
  for (let i = 0; i < subline.length; i++) {
    ctx.fillText(subline[i], sx, 206);
    sx += subWidths[i] + subTracking;
  }
  return canvas;
}

/**
 * Build the box truck as an open-top stake bed: white cab with glass, a
 * solid lower cargo wall carrying the livery on both long sides, six slim
 * stakes rising to the original roofline, a wooden bed floor, orange rail
 * cap, bumper, lights and six wheels (two steerable front + four rear). The
 * model faces +Z, so `group.rotation.y = yaw` aims the nose.
 * @param {Record<string, THREE.MeshLambertMaterial>} shared Materials shared
 *   with the cars (tire, glass, trim, headlight, taillight).
 * @returns {{group: THREE.Group, wheels: THREE.Mesh[], frontPivots: THREE.Group[]}} Truck visuals.
 */
export function buildTruck(shared) {
  const group = new THREE.Group();
  const cabMaterial = new THREE.MeshLambertMaterial({ color: CAB_COLOR });
  const boxMaterial = new THREE.MeshLambertMaterial({ color: BOX_COLOR });
  const accentMaterial = new THREE.MeshLambertMaterial({ color: ACCENT_COLOR });
  const chassisMaterial = new THREE.MeshLambertMaterial({ color: CHASSIS_COLOR });
  const bedFloorMaterial = new THREE.MeshLambertMaterial({ color: BED_FLOOR_COLOR });
  const add = (geometry, material, x, y, z, parent = group) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Chassis rail the cab and cargo bed sit on.
  add(
    new THREE.BoxGeometry(CHASSIS_WIDTH, CHASSIS_HEIGHT, TRUCK_LENGTH - 0.5),
    chassisMaterial, 0, GROUND_CLEARANCE - 0.05, 0,
  );

  // Cab at the +Z end (the nose), with a glass windscreen and headlights.
  const cabY = GROUND_CLEARANCE + CAB_HEIGHT / 2;
  add(new THREE.BoxGeometry(CAB_WIDTH, CAB_HEIGHT, CAB_LENGTH), cabMaterial, 0, cabY, CAB_Z);
  add(new THREE.BoxGeometry(2.0, 0.62, 0.1), shared.glass, 0, cabY + 0.38, CAB_Z + CAB_LENGTH / 2);
  add(new THREE.BoxGeometry(CAB_WIDTH + 0.1, 0.2, 0.28), chassisMaterial, 0, 0.5, CAB_Z + CAB_LENGTH / 2);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.34, 0.16, 0.08), shared.headlight, side * 0.7, 0.72, CAB_Z + CAB_LENGTH / 2 + 0.02);
  }
  // Orange accent stripe along the cab skirt.
  add(new THREE.BoxGeometry(CAB_WIDTH + 0.04, 0.16, CAB_LENGTH + 0.02), accentMaterial, 0, 0.48, CAB_Z);

  // Stake bed: floor plate first, then the solid lower walls (livery on the
  // two long sides), open above. Furniture loaded in milestone 3b sits on
  // the floor and stays in view through the open top.
  const liveryTexture = new THREE.CanvasTexture(drawLiveryCanvas());
  liveryTexture.colorSpace = THREE.SRGBColorSpace;
  liveryTexture.anisotropy = 4;
  const liveryMaterial = new THREE.MeshLambertMaterial({ map: liveryTexture });
  const wallY = BOX_BOTTOM + BED_WALL_HEIGHT / 2;
  const wallTop = BOX_BOTTOM + BED_WALL_HEIGHT;
  add(
    new THREE.BoxGeometry(BOX_WIDTH - 0.2, 0.08, BOX_LENGTH - 0.2),
    bedFloorMaterial, 0, BOX_BOTTOM + 0.04, BOX_Z,
  );
  for (const side of [-1, 1]) {
    add(
      new THREE.BoxGeometry(BED_WALL_THICKNESS, BED_WALL_HEIGHT, BOX_LENGTH),
      [liveryMaterial, liveryMaterial, boxMaterial, boxMaterial, boxMaterial, boxMaterial],
      side * (BOX_WIDTH / 2 - BED_WALL_THICKNESS / 2), wallY, BOX_Z,
    );
    add(
      new THREE.BoxGeometry(BOX_WIDTH - 2 * BED_WALL_THICKNESS, BED_WALL_HEIGHT, BED_WALL_THICKNESS),
      boxMaterial,
      0, wallY, BOX_Z + side * (BOX_LENGTH / 2 - BED_WALL_THICKNESS / 2),
    );
  }
  // Orange rail cap: a perimeter frame on the wall tops (not a slab — the
  // bed stays open from above so loaded furniture is visible).
  add(new THREE.BoxGeometry(0.2, 0.14, BOX_LENGTH + 0.08), accentMaterial, -(BOX_WIDTH / 2 - 0.06), wallTop + 0.07, BOX_Z);
  add(new THREE.BoxGeometry(0.2, 0.14, BOX_LENGTH + 0.08), accentMaterial, BOX_WIDTH / 2 - 0.06, wallTop + 0.07, BOX_Z);
  add(new THREE.BoxGeometry(BOX_WIDTH - 0.32, 0.14, 0.2), accentMaterial, 0, wallTop + 0.07, BOX_Z - (BOX_LENGTH / 2 - 0.06));
  add(new THREE.BoxGeometry(BOX_WIDTH - 0.32, 0.14, 0.2), accentMaterial, 0, wallTop + 0.07, BOX_Z + (BOX_LENGTH / 2 - 0.06));

  // Six slim stakes: the four corners plus one mid-stake per long side,
  // rising to the original cargo-box roofline so the silhouette holds.
  const stakeX = BOX_WIDTH / 2 - BED_WALL_THICKNESS / 2;
  const stakeZs = [-BOX_LENGTH / 2 + BED_WALL_THICKNESS / 2, 0, BOX_LENGTH / 2 - BED_WALL_THICKNESS / 2];
  for (const x of [-stakeX, stakeX]) {
    for (const z of stakeZs) {
      add(
        new THREE.BoxGeometry(STAKE_SIZE, STAKE_HEIGHT, STAKE_SIZE),
        chassisMaterial, x, wallTop + STAKE_HEIGHT / 2, BOX_Z + z,
      );
    }
  }

  // Rear doors line (dark inset on the tail wall) and taillights.
  add(
    new THREE.BoxGeometry(BOX_WIDTH - 0.2, BED_WALL_HEIGHT - 0.35, 0.06),
    chassisMaterial, 0, wallY - 0.1, BOX_Z - BOX_LENGTH / 2 - 0.01,
  );
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.36, 0.18, 0.08), shared.taillight, side * 0.8, 1.1, BOX_Z - BOX_LENGTH / 2 - 0.06);
  }

  // Six wheels: the front pair on steering pivots, four at the tandem rear.
  const wheelGeometry = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 9);
  wheelGeometry.rotateZ(-Math.PI / 2);
  const wheels = [];
  const frontPivots = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * WHEEL_HALF_TRACK, WHEEL_RADIUS, WHEEL_Z_FRONT);
    group.add(pivot);
    wheels.push(add(wheelGeometry, shared.tire, 0, 0, 0, pivot));
    frontPivots.push(pivot);
    for (const rearZ of WHEEL_Z_REAR) {
      wheels.push(add(wheelGeometry, shared.tire, side * WHEEL_HALF_TRACK, WHEEL_RADIUS, rearZ));
    }
  }
  return { group, wheels, frontPivots };
}
