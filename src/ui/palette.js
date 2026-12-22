/**
 * ASHLEYCRAFT brand palette — the single source of truth for the brand
 * colours. Every canvas texture and 3D material in the game imports its hex
 * from here; the CSS side mirrors the same hex through the `:root` custom
 * properties at the top of index.html's style block (a static page with no
 * build step cannot share one file across CSS and JS, so the two spots name
 * each other and must be kept in step — the JS file is authoritative).
 *
 * Decision log #16 (DESIGN.md): primary orange #F68C2C supersedes the older
 * Ashley-yellow accent; charcoal #363534 is the near-black anchor.
 */

/** Primary brand orange, as a 0xRRGGBB integer for THREE.Color/materials. */
export const ASHLEY_ORANGE = 0xf68c2c;
/** Primary brand orange, as a CSS string for canvas 2D fills. */
export const ASHLEY_ORANGE_CSS = '#f68c2c';
/** Lighter orange tint for secondary accents (eyebrows, sub-lines). */
export const ASHLEY_ORANGE_SOFT_CSS = '#f8a75e';
/** Brand charcoal (near-black), as a 0xRRGGBB integer for materials. */
export const ASHLEY_CHARCOAL = 0x363534;
/** Brand charcoal, as a CSS string for canvas 2D fills. */
export const ASHLEY_CHARCOAL_CSS = '#363534';
/** Sign ink — the near-black the older signage used, kept for frames. */
export const ASHLEY_INK = 0x17181a;
/** Sign ink, as a CSS string for canvas 2D fills. */
export const ASHLEY_INK_CSS = '#17181a';
