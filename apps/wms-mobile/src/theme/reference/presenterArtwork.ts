/**
 * Complete original presenter SVG strings, moved without editing their XML.
 * These do not replace generated kit icons, ScannerIcon or glyph adapters.
 */

/** features/history/P08HistoryScreen.tsx:1364 */
export const P08_RECORDED_STEP_CHECK_XML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4 10-10"/></svg>`;

/** features/nfc/P07NativeFlow.tsx:86 */
export const P07_RADAR_ARTWORK_XML = `
<svg width="100%" height="194" viewBox="0 0 412 194" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="p07_halo3" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#3894D1" stop-opacity="0.10" />
      <stop offset="65%" stop-color="#3894D1" stop-opacity="0.04" />
      <stop offset="100%" stop-color="#3894D1" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="p07_halo2" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#3894D1" stop-opacity="0.18" />
      <stop offset="70%" stop-color="#3894D1" stop-opacity="0.08" />
      <stop offset="100%" stop-color="#3894D1" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="p07_halo1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#3894D1" stop-opacity="0.28" />
      <stop offset="65%" stop-color="#3894D1" stop-opacity="0.12" />
      <stop offset="100%" stop-color="#3894D1" stop-opacity="0" />
    </radialGradient>

    <linearGradient id="p07_phoneFade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="white" />
      <stop offset="70%" stop-color="white" />
      <stop offset="100%" stop-color="white" stop-opacity="0" />
    </linearGradient>
    <mask id="p07_phoneMask">
      <rect x="0" y="0" width="412" height="194" fill="url(#p07_phoneFade)" />
    </mask>
  </defs>

  <!-- Concentric halos behind phone (exact center cx=206, cy=94) -->
  <circle cx="206" cy="94" r="140" fill="url(#p07_halo3)" />
  <circle cx="206" cy="94" r="104" fill="url(#p07_halo2)" />
  <circle cx="206" cy="94" r="72" fill="url(#p07_halo1)" />

  <!-- Radiating ripple waves (hiệu ứng toả ra) -->
  <circle cx="206" cy="94" r="44" fill="none" stroke="#3894D1" stroke-width="2.5">
    <animate attributeName="r" values="44;142" dur="3s" repeatCount="indefinite" begin="0s" />
    <animate attributeName="opacity" values="0.8;0" dur="3s" repeatCount="indefinite" begin="0s" />
    <animate attributeName="stroke-width" values="2.5;0.6" dur="3s" repeatCount="indefinite" begin="0s" />
  </circle>
  <circle cx="206" cy="94" r="44" fill="none" stroke="#3894D1" stroke-width="2.5">
    <animate attributeName="r" values="44;142" dur="3s" repeatCount="indefinite" begin="1s" />
    <animate attributeName="opacity" values="0.8;0" dur="3s" repeatCount="indefinite" begin="1s" />
    <animate attributeName="stroke-width" values="2.5;0.6" dur="3s" repeatCount="indefinite" begin="1s" />
  </circle>
  <circle cx="206" cy="94" r="44" fill="none" stroke="#3894D1" stroke-width="2.5">
    <animate attributeName="r" values="44;142" dur="3s" repeatCount="indefinite" begin="2s" />
    <animate attributeName="opacity" values="0.8;0" dur="3s" repeatCount="indefinite" begin="2s" />
    <animate attributeName="stroke-width" values="2.5;0.6" dur="3s" repeatCount="indefinite" begin="2s" />
  </circle>

  <!-- Phone group with fade mask at bottom -->
  <g mask="url(#p07_phoneMask)">
    <!-- Phone body: flat bottom, top corners rounded rx=17 -->
    <path d="M 158,194 L 158,41 A 17,17 0 0,1 175,24 L 237,24 A 17,17 0 0,1 254,41 L 254,194 Z" fill="#FFFFFF" stroke="#063455" stroke-width="3.5" />
    
    <!-- Speaker notch -->
    <rect x="193" y="36" width="26" height="4.5" rx="2.25" fill="#3894D1" />

    <!-- NFC Logo -->
    <g transform="translate(190, 64)">
      <path d="M7 23V9c0-.6.4-1 1-1h.4c.4 0 .7.2.9.6L16 22V9" stroke="#063455" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M20 11.5a6 6 0 0 1 0 9" stroke="#063455" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M24 8a11 11 0 0 1 0 16" stroke="#063455" stroke-width="2.6" stroke-linecap="round"/>
    </g>

    <!-- NFC Text -->
    <text x="206" y="114" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif" font-weight="800" font-size="15" fill="#063455" letter-spacing="0.6">NFC</text>
  </g>
</svg>
`;
