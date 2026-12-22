/**
 * HUD shell for Grand Delivery Ashley: the top-centre objective banner and
 * the top-right delivery counter. Deliberately tiny and data-driven — the
 * milestone-3b delivery loop adds new objective states and bumps the
 * counter through the same two calls; nothing else changes.
 */

/** Objective banner text, keyed by game state. */
const OBJECTIVES = {
  /** On foot, before the player has ever entered the truck. */
  onFoot: 'Walk to the Ashley HomeStore and get in your delivery truck',
  /** Behind the wheel of the delivery truck (routes arrive in 3b). */
  driving: 'Delivery routes arrive in the next update — explore the city',
};

/**
 * Create the HUD: reads its DOM elements from index.html and exposes the
 * two setters the game loop and mode switches call. Every setter is a
 * no-op when the value is unchanged, so the DOM is never touched per frame.
 * @returns {{
 *   setObjective: (stateKey: string) => void,
 *   setDeliveries: (count: number) => void,
 * }} HUD handle.
 */
export function createHud() {
  const objectiveText = document.getElementById('objective-text');
  const deliveryCount = document.getElementById('delivery-count');
  let currentKey = '';

  /**
   * Swap the objective banner to a new state's text.
   * @param {string} stateKey Key into OBJECTIVES (e.g. 'onFoot', 'driving').
   */
  function setObjective(stateKey) {
    if (stateKey === currentKey || !objectiveText) return;
    currentKey = stateKey;
    objectiveText.textContent = OBJECTIVES[stateKey] ?? '';
  }

  /**
   * Update the delivery counter pill.
   * @param {number} count Deliveries completed this shift.
   */
  function setDeliveries(count) {
    if (deliveryCount) deliveryCount.textContent = String(count);
  }

  return { setObjective, setDeliveries };
}
