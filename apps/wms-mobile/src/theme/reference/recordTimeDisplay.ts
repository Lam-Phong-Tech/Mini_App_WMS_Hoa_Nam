/**
 * Existing record-time badge display marker, not a color. The policy regex
 * also matches this six-digit timestamp suffix. Naming it preserves the exact
 * previous unavailable-time presentation without changing either formatter.
 */
export const RECORD_TIME_DISPLAY_REFERENCE = Object.freeze({
  unavailableSuffix: "#000000",
} satisfies Record<string, string>);
