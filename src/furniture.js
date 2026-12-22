import * as THREE from 'three';

/**
 * Procedural low-poly furniture for Grand Delivery Ashley (milestone 3b).
 * Each piece is a handful of boxes in a muted Ashley-catalogue palette,
 * built at the origin with its base on y = 0 and its front facing +Z, so it
 * can be dropped straight into a truck-bed slot (rotated to face the
 * tailgate) or onto a customer's doorstep (rotated to face the street).
 */

/** Muted fabric colours, rotated per piece so a load never looks uniform. */
const FABRIC_COLORS = [0x5b6d7f, 0x6b7a4f, 0x93755e, 0xb5a48b, 0x4e5d6b];
/** Warm wood tones for tables and lamp bases. */
const WOOD_COLORS = [0x8a6a4a, 0x6e5238, 0xa07a52];
const LAMP_METAL_COLOR = 0x3a3d44;
const LAMP_SHADE_COLOR = 0xf2e6c8;

/** The three furniture types, in rotation order for loading. */
export const FURNITURE_TYPES = Object.freeze(['sofa', 'armchair', 'tableLamp']);

/** Shared Lambert materials, cached by hex so every piece reuses them. */
const materialCache = new Map();

/**
 * Get (or create) the shared material for a hex colour.
 * @param {number} hex Colour as 0xRRGGBB.
 * @returns {THREE.MeshLambertMaterial} Shared material instance.
 */
function materialFor(hex) {
  let material = materialCache.get(hex);
  if (!material) {
    material = new THREE.MeshLambertMaterial({ color: hex });
    materialCache.set(hex, material);
  }
  return material;
}

/**
 * Build one furniture piece.
 * @param {'sofa'|'armchair'|'tableLamp'} type Piece to build.
 * @param {number} [variant] Index rotating the colour choices per piece.
 * @returns {THREE.Group} The piece, base on y = 0, front toward +Z.
 */
export function buildFurniture(type, variant = 0) {
  const group = new THREE.Group();
  const fabric = materialFor(FABRIC_COLORS[variant % FABRIC_COLORS.length]);
  const wood = materialFor(WOOD_COLORS[variant % WOOD_COLORS.length]);
  const metal = materialFor(LAMP_METAL_COLOR);
  const shade = materialFor(LAMP_SHADE_COLOR);
  const add = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  if (type === 'sofa') {
    // Base, back and two arms — the classic three-seater silhouette.
    add(new THREE.BoxGeometry(1.7, 0.4, 0.85), fabric, 0, 0.2, 0);
    add(new THREE.BoxGeometry(1.7, 0.55, 0.2), fabric, 0, 0.675, -0.325);
    add(new THREE.BoxGeometry(0.2, 0.35, 0.85), fabric, -0.75, 0.375, 0);
    add(new THREE.BoxGeometry(0.2, 0.35, 0.85), fabric, 0.75, 0.375, 0);
  } else if (type === 'armchair') {
    // A smaller sibling of the sofa, same construction.
    add(new THREE.BoxGeometry(0.95, 0.38, 0.8), fabric, 0, 0.19, 0);
    add(new THREE.BoxGeometry(0.95, 0.5, 0.18), fabric, 0, 0.63, -0.31);
    add(new THREE.BoxGeometry(0.18, 0.4, 0.8), fabric, -0.385, 0.39, 0);
    add(new THREE.BoxGeometry(0.18, 0.4, 0.8), fabric, 0.385, 0.39, 0);
  } else {
    // Lamp table: wooden top on two slab legs, lamp beside the centre.
    add(new THREE.BoxGeometry(1.15, 0.08, 0.7), wood, 0, 0.62, 0);
    add(new THREE.BoxGeometry(0.09, 0.58, 0.6), wood, -0.49, 0.29, 0);
    add(new THREE.BoxGeometry(0.09, 0.58, 0.6), wood, 0.49, 0.29, 0);
    add(new THREE.CylinderGeometry(0.09, 0.11, 0.06, 8), metal, 0.28, 0.69, 0);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6), metal, 0.28, 1.08, 0);
    add(new THREE.ConeGeometry(0.3, 0.38, 10), shade, 0.28, 1.6, 0);
  }
  return group;
}
