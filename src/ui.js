/**
 * Thin DOM helpers for the loading indicator, control hint, title screen
 * and failure message. Kept dependency-free so the inline bootstrap script
 * in index.html can import it before the 3D engine is downloaded.
 */

/** @returns {HTMLElement | null} Element by id, or null when missing. */
function byId(id) {
  return document.getElementById(id);
}

/**
 * Show the plain-English failure screen (never a black screen). Hides the
 * title overlay if it is still up — the failure card must own the screen.
 * @param {string} message Human-readable explanation of what went wrong.
 * @param {string} [detail] Optional technical reason, shown in small print to aid diagnosis.
 */
export function showFatal(message, detail = '') {
  hideLoader();
  hideTitle();
  const card = byId('fatal');
  const text = byId('fatal-text');
  if (text && message) {
    text.textContent = detail ? `${message} — technical reason: ${detail}` : message;
  }
  if (card) card.classList.remove('hidden');
}

/** Hide the "Building the city…" loading overlay. */
export function hideLoader() {
  const loader = byId('loading');
  if (loader) loader.classList.add('hidden');
}

/**
 * Show or hide the controls hint pill.
 * @param {boolean} visible Whether the hint should be on screen.
 */
export function showHint(visible) {
  const hint = byId('hint');
  if (hint) hint.classList.toggle('hidden', !visible);
}

/**
 * Swap the controls hint pill's text (used to make the pill contextual:
 * walking, near a car, or driving). No-ops when the text is unchanged so
 * the DOM is not touched every frame.
 * @param {string} text Full line to display inside the pill.
 */
export function setHintText(text) {
  const hint = byId('hint');
  if (hint && hint.textContent !== text) hint.textContent = text;
}

/**
 * Wire the title screen. The overlay is visible in index.html from the first
 * paint (it doubles as the loading cover); the START SHIFT button hides it
 * and hands off to the existing click-to-lock flow. Skipped entirely for
 * `?skipTitle=1`, which automated render gates and tests use.
 * @param {() => void} onStart Called when the player starts their shift —
 *   main.js uses it to request pointer lock through the normal input flow.
 */
export function setupTitle(onStart) {
  const skip = new URLSearchParams(window.location.search).has('skipTitle');
  if (skip) {
    hideTitle();
    return;
  }
  const start = byId('start-shift');
  if (start) {
    start.addEventListener('click', () => {
      hideTitle();
      onStart();
    });
  }
}

/** Hide the title overlay (START SHIFT was clicked, or it was skipped). */
export function hideTitle() {
  const title = byId('title');
  if (title) title.classList.add('hidden');
}
