/**
 * HUD shell for Grand Delivery Ashley: the top-centre objective banner and
 * the top-right delivery counter. Deliberately tiny and data-driven — the
 * delivery system (milestone 3b) swaps banners by state key, appends a live
 * distance while a delivery is active, and bumps the counter; the DOM is
 * never touched more often than the text actually changes.
 */

/** Objective banner text, keyed by delivery-loop state. The keys must match
 * the phase keys in src/delivery.js — audited both sides. (The 'handoff'
 * phase has no banner of its own: it keeps the live 'deliver' distance line.) */
const OBJECTIVES = {
  /** On foot, before the player has ever entered the truck. */
  seekTruck: 'Walk to the Ashley HomeStore and get in your delivery truck',
  /** On foot again after hiring: the truck is parked wherever it was left. */
  walkBack: 'Get back in your delivery truck',
  /** Driving something that is not the Ashley truck. */
  notTruck: 'This isn\u2019t your delivery truck \u2014 the Ashley truck waits at the HomeStore',
  /** In the truck, bed empty: head for the loading dock. */
  goLoad: 'Back up to the Ashley HomeStore loading dock',
  /** The furniture-loading animation is running. */
  loading: 'Loading furniture\u2026',
  /** Delivering — a live "— N m" suffix is appended while active. */
  deliver: 'Deliver the furniture to the marked home',
  /** Bed empty after a full load: come back for more. */
  return: 'Nice work \u2014 return to the Ashley HomeStore for your next load',
};

/**
 * Create the HUD: reads its DOM elements from index.html and exposes the
 * setters the game loop and the delivery system call. Every setter is a
 * no-op when the value is unchanged, so the DOM is never touched per frame.
 * @returns {{
 *   setObjective: (stateKey: string) => void,
 *   setObjectiveDistance: (meters: number) => void,
 *   setDeliveries: (count: number) => void,
 * }} HUD handle.
 */
export function createHud() {
  const objectiveText = document.getElementById('objective-text');
  const deliveryCount = document.getElementById('delivery-count');
  let currentKey = '';
  /** True while the banner shows a live-distance line, not a plain state. */
  let textIsLive = false;

  /**
   * Swap the objective banner to a new state's text.
   * @param {string} stateKey Key into OBJECTIVES (e.g. 'goLoad', 'return').
   */
  function setObjective(stateKey) {
    if (!objectiveText) return;
    if (stateKey === currentKey && !textIsLive) return;
    currentKey = stateKey;
    textIsLive = false;
    objectiveText.textContent = OBJECTIVES[stateKey] ?? '';
  }

  /**
   * Show the deliver banner with a live distance readout, refreshed every
   * frame while a delivery is active (no-op unless the rounded metres change).
   * @param {number} meters Distance from the truck to the beaconed home.
   */
  function setObjectiveDistance(meters) {
    if (!objectiveText) return;
    const text = `${OBJECTIVES.deliver} \u2014 ${Math.round(meters)} m`;
    if (textIsLive && objectiveText.textContent === text) return;
    currentKey = 'deliver';
    textIsLive = true;
    objectiveText.textContent = text;
  }

  /**
   * Update the delivery counter pill.
   * @param {number} count Deliveries completed this shift.
   */
  function setDeliveries(count) {
    if (deliveryCount) deliveryCount.textContent = String(count);
  }

  return { setObjective, setObjectiveDistance, setDeliveries };
}
