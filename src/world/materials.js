import * as THREE from 'three';

/** Muted low-poly building colours, rotated through the generated blocks. */
export const BUILDING_COLORS = [
  new THREE.Color(0xa87f68),
  new THREE.Color(0xb5a48b),
  new THREE.Color(0x8b95a1),
  new THREE.Color(0x7d8a72),
  new THREE.Color(0xa89486),
  new THREE.Color(0x93755e),
  new THREE.Color(0x77828f),
  new THREE.Color(0x8d6e63),
].map((color) => color.clone());

/** Low-poly foliage greens for park and planter trees. */
export const FOLIAGE_COLORS = [
  new THREE.Color(0x4e7d3a),
  new THREE.Color(0x5d8a4a),
  new THREE.Color(0x6b9a52),
  new THREE.Color(0x3f6b34),
].map((color) => color.clone());

/**
 * Build the small set of shared materials for the whole city. Materials are
 * reused across every mesh to keep draw calls and GPU state changes low.
 * @returns {Record<string, THREE.MeshLambertMaterial>} Named materials, keyed
 *   by surface role (road, building, window, …). The `window` and `lampGlow`
 *   materials carry emissive channels driven by the day/night system.
 */
export function createCityMaterials() {
  const lambert = (hex) => new THREE.MeshLambertMaterial({ color: hex });
  return {
    ground: lambert(0x46503f),
    road: lambert(0x45484e),
    sidewalk: lambert(0x9aa0a3),
    marking: lambert(0xd8dad0),
    building: new THREE.MeshLambertMaterial({ vertexColors: true }),
    window: new THREE.MeshLambertMaterial({
      vertexColors: true,
      emissive: 0xffc98a,
      emissiveIntensity: 0,
    }),
    trim: lambert(0x453e37),
    plaza: lambert(0xb5af9f),
    stone: lambert(0x8f8a80),
    // No water material yet — water arrives with a later milestone.
    grass: lambert(0x5d8a4a),
    foliage: new THREE.MeshLambertMaterial({ vertexColors: true }),
    trunk: lambert(0x6b4a34),
    pole: lambert(0x3f4448),
    lampGlow: new THREE.MeshLambertMaterial({
      color: 0x2e3338,
      emissive: 0xffe3a3,
      emissiveIntensity: 0,
    }),
  };
}
