/**
 * Stand-in for zmp-sdk in the single-file web preview (npm run build:web-preview).
 * That build folds the lazy SDK import into the main bundle, and evaluating the
 * real SDK there starts its native login, which fails outside Zalo. The preview
 * never has the Zalo bridge, so loadNativeZaloSdk never reads this module.
 */
export {};
