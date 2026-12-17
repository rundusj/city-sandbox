/**
 * Keyboard + mouse input. Produces raw key state and consumed mouse deltas;
 * interpreting them (movement, camera orbit) is left to the other systems.
 * @param {HTMLElement} domElement Element to capture the pointer on
 *   (the renderer's canvas).
 * @returns {{
 *   keys: Set<string>,
 *   consumeMouseDelta: () => {dx:number, dy:number},
 *   isLocked: boolean,
 * }} Input handles.
 */
export function createInput(domElement) {
  const keys = new Set();
  let mouseDX = 0;
  let mouseDY = 0;
  let locked = false;

  const onKeyDown = (event) => {
    if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
    keys.add(event.code);
  };
  const onKeyUp = (event) => keys.delete(event.code);
  /** Clear held keys when the tab loses focus so the player never walks on. */
  const onBlur = () => keys.clear();
  const onMouseMove = (event) => {
    if (!locked) return;
    mouseDX += event.movementX;
    mouseDY += event.movementY;
  };
  const onLockChange = () => {
    locked = document.pointerLockElement === domElement;
    if (!locked) {
      mouseDX = 0;
      mouseDY = 0;
    }
  };
  const onClick = () => {
    if (locked) return;
    try {
      const request = domElement.requestPointerLock();
      if (request && typeof request.catch === 'function') request.catch(() => {});
    } catch {
      // Pointer lock is unavailable; the game stays playable without look.
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('mousemove', onMouseMove);
  document.addEventListener('pointerlockchange', onLockChange);
  domElement.addEventListener('click', onClick);

  return {
    keys,
    /** Read and clear the accumulated mouse movement since the last frame. */
    consumeMouseDelta() {
      const delta = { dx: mouseDX, dy: mouseDY };
      mouseDX = 0;
      mouseDY = 0;
      return delta;
    },
    get isLocked() {
      return locked;
    },
  };
}
