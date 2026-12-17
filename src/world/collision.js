/**
 * Uniform-grid spatial index for axis-aligned collision boxes on the XZ plane.
 * Boxes are registered into every grid cell they overlap; a query only tests
 * the boxes in the cells its (small) footprint touches, so cost stays flat
 * no matter how many boxes the city contains.
 */
export class CollisionGrid {
  /**
   * @param {number} [cellSize] World units per grid cell.
   */
  constructor(cellSize = 24) {
    this.cellSize = cellSize;
    /** @type {Map<string, Array<{minX:number, minZ:number, maxX:number, maxZ:number}>>} */
    this.cells = new Map();
  }

  /**
   * Register an axis-aligned box footprint (world XZ coordinates).
   * @param {number} minX Minimum X.
   * @param {number} minZ Minimum Z.
   * @param {number} maxX Maximum X.
   * @param {number} maxZ Maximum Z.
   */
  addBox(minX, minZ, maxX, maxZ) {
    const box = { minX, minZ, maxX, maxZ };
    const c0 = Math.floor(minX / this.cellSize);
    const c1 = Math.floor(maxX / this.cellSize);
    const r0 = Math.floor(minZ / this.cellSize);
    const r1 = Math.floor(maxZ / this.cellSize);
    for (let cx = c0; cx <= c1; cx++) {
      for (let cz = r0; cz <= r1; cz++) {
        const key = `${cx},${cz}`;
        let list = this.cells.get(key);
        if (!list) {
          list = [];
          this.cells.set(key, list);
        }
        list.push(box);
      }
    }
  }

  /**
   * Test whether a circle at (x, z) overlaps any registered box.
   * @param {number} x World X of the circle centre.
   * @param {number} z World Z of the circle centre.
   * @param {number} [radius] Circle radius.
   * @returns {boolean} True when the circle touches a box.
   */
  hasCollision(x, z, radius = 0.5) {
    const r2 = radius * radius;
    const c0 = Math.floor((x - radius) / this.cellSize);
    const c1 = Math.floor((x + radius) / this.cellSize);
    const r0 = Math.floor((z - radius) / this.cellSize);
    const r1 = Math.floor((z + radius) / this.cellSize);
    const seen = new Set();
    for (let cx = c0; cx <= c1; cx++) {
      for (let cz = r0; cz <= r1; cz++) {
        const list = this.cells.get(`${cx},${cz}`);
        if (!list) continue;
        for (const box of list) {
          if (seen.has(box)) continue;
          seen.add(box);
          const nearestX = Math.min(Math.max(x, box.minX), box.maxX);
          const nearestZ = Math.min(Math.max(z, box.minZ), box.maxZ);
          const dx = x - nearestX;
          const dz = z - nearestZ;
          if (dx * dx + dz * dz < r2) return true;
        }
      }
    }
    return false;
  }
}
