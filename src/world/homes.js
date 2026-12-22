/**
 * Delivery-home selection for Grand Delivery Ashley (milestone 3b).
 *
 * Pure data helpers — no THREE, no scene — so the same logic that picks the
 * city's delivery homes can be exercised verbatim in a Node harness.
 *
 * A "home candidate" is one building's delivery doorstep: the spot on the
 * ground just outside the door the block generator placed facing the block
 * centre. Doors always open into the alley between two facing buildings (or,
 * when a lot stayed empty, straight out to the sidewalk), so every candidate
 * also carries how wide that alley is — the Ashley truck has to fit in it for
 * a delivery to be reachable at all.
 */

/** Minimum alley width, in world units, for the truck to serve a doorstep.
 * The truck's body collision circles are 1.35 radius (2.7 across), so anything
 * under ~3 leaves no steering margin once the buildings' collision padding is
 * subtracted; 3.6 keeps a workable ~0.3 of slack per side. */
const MIN_ALLEY_GAP = 3.6;

/** Relaxed fallback thresholds, tried in order when the strict minimum does
 * not yield enough homes (a heavily built-up city could starve the filter). */
const GAP_FALLBACKS = [MIN_ALLEY_GAP, 3.2, 2.9];

/** How many delivery homes the city exports. */
export const HOME_COUNT = 12;

/**
 * Pick the city's delivery homes from every doorstep the blocks generated,
 * spread across the whole grid. Selection is a fixed stride over the
 * generation-ordered candidate list — no randomness — so the same city build
 * always yields the same homes. Candidates whose alley is too narrow for the
 * truck are dropped first; if too few remain, progressively narrower alleys
 * are accepted (the truck can still nose in and reverse).
 * @param {Array<{x: number, z: number, facingYaw: number, alleyGap: number}>} candidates
 *   Every delivery doorstep, in city-generation order.
 * @returns {Array<{x: number, z: number, facingYaw: number}>} The delivery
 *   homes, at most {@link HOME_COUNT} of them — and never empty while any
 *   candidate exists.
 */
export function selectDeliveryHomes(candidates) {
  for (const minGap of GAP_FALLBACKS) {
    const eligible = candidates.filter((c) => c.alleyGap >= minGap);
    if (eligible.length > 0) return strideSelect(eligible);
  }
  // Last resort for a pathological build where even the narrowest threshold
  // starves: stride-select from every candidate regardless of alley width —
  // the truck can still nose in and reverse — because an empty list would
  // leave the delivery loop with no target at all. (Only a city that
  // generated no doorsteps whatsoever still yields nothing; the delivery
  // system guards against that.)
  return strideSelect(candidates);
}

/** Take every `stride`-th candidate in generation order, at most
 * {@link HOME_COUNT} of them — the same spread whatever pool it is fed.
 * @param {Array<{x: number, z: number, facingYaw: number, alleyGap: number}>} pool
 *   Candidates to spread across.
 * @returns {Array<{x: number, z: number, facingYaw: number}>} Delivery homes.
 */
function strideSelect(pool) {
  const stride = Math.max(1, Math.floor(pool.length / HOME_COUNT));
  const homes = [];
  for (let i = 0; i < pool.length && homes.length < HOME_COUNT; i += stride) {
    const c = pool[i];
    homes.push({ x: c.x, z: c.z, facingYaw: c.facingYaw });
  }
  return homes;
}
