/**
 * Build identity, injected by `define` in vite.config.ts. Guarded with `typeof` so unit
 * tests (which do not go through that define) import this without blowing up.
 */
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

export const APP_BUILD_TIME: string | null =
  typeof __APP_BUILD_TIME__ !== 'undefined' ? __APP_BUILD_TIME__ : null;
