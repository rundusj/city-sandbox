/**
 * Thin DOM helpers for the loading indicator, control hint and failure
 * message. Kept dependency-free so the inline bootstrap script in
 * index.html can import it before the 3D engine is downloaded.
 */

/** @returns {HTMLElement | null} Element by id, or null when missing. */
function byId(id) {
  return document.getElementById(id);
}

/**
 * Show the plain-English failure screen (never a black screen).
 * @param {string} message Human-readable explanation of what went wrong.
 */
export function showFatal(message) {
  hideLoader();
  const card = byId('fatal');
  const text = byId('fatal-text');
  if (text && message) text.textContent = message;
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
