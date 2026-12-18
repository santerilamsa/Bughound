// The ports of the two e2e builds (see playwright.config.ts). Unusual on
// purpose, so they never clash with `pnpm dev` on port 3000.

/** Every bug flag off: the shop must work correctly. */
export const CLEAN_PORT = 4100;
/** Every bug flag on: each planted bug must really show up. */
export const BUGS_PORT = 4101;
