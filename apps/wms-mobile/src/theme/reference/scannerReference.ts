/**
 * Source-scoped paints for the user's 2026-11-07 request to match all 91
 * published Scanner prototype panels. These are reference presentation values,
 * not replacements for the generated UI Kit or a backend/visual acceptance.
 */
export const SCANNER_REFERENCE_PROFILE = Object.freeze({
  id: 'scanner-published-91-panels-494x950',
  source: Object.freeze({
    kind: 'published-prototype',
    url: 'https://duc-nguyen98.github.io/ScannerHNApp/review/',
    runtime: 'docs/review/runtime/flows',
    panelCount: 91,
    requestedAt: '2026-11-07',
  }),
  frame: Object.freeze({width: 494, height: 950}),
  sources: Object.freeze({
    auth: 'flows/auth-session/style.css',
    webRoles: 'flows/home/style.css',
    waiting: 'flows/shared/waiting-web.css',
    reviewTotals: 'flows/shared/flow-guidance.css',
    countedTabs: 'flows/shared/detail-tabs.css',
    historyIntro: 'flows/history/warranty-session.css',
    componentScan: 'flows/warranty-components/issue.css',
    metadata: 'source-audit/P12-PLUS-OWNER-VISUAL-FINAL.json',
    warrantyResult: 'source-audit/P09-RESULT-STYLE-ADDENDUM.json',
  }),
});

type ScannerReferencePaint = `#${string}` | `rgba(${string})` | 'white';
type ScannerReferenceGroups = Readonly<Record<string, Readonly<Record<string, ScannerReferencePaint>>>>;

/** Exact existing paint strings; consumers retain their existing platform guards. */
export const SCANNER_REFERENCE_COLORS = Object.freeze({
  // User's anchored P04 dropdown sample: flows/inbound/style.css lines 165–209.
  dropdown: Object.freeze({
    expandedBorder: '#6a8c9e', expandedSurface: '#f5fafc', line: '#aac6d8',
    hover: '#f0f6fa', selected: '#e8f4fa', selectedInk: '#005d80', ink: '#294963',
    focus: '#6a8c9e', focusSurface: '#edf5f9', check: '#00638c', code: '#58768e',
    searchSurface: '#f5f9fc', count: '#315777', rule: '#e6eef5',
  }),
  auth: Object.freeze({
    mottoInk: '#9bb3c2',
    mottoAccent: '#05b7d8',
    footerInk: '#7285a1',
    footerRule: '#cad7df',
  }),
  webRoles: Object.freeze({
    canvas: '#f1f7f9',
    selected: '#eef9fb',
    textPrimary: '#08354e',
    textSecondary: '#486791',
    textMuted: '#597586',
    textLink: '#005577',
    border: '#e2ebf0',
    primary: '#00597b',
    primaryHover: '#006b8c',
    secondaryForeground: '#00597b',
  }),
  home: Object.freeze({scanAction: '#007399'}),
  dialog: Object.freeze({scrim: 'rgba(0,0,0,0.8)'}),
  waiting: Object.freeze({
    ink: '#12384e',
    muted: '#527186',
    line: '#dce9ef',
    noticeSurface: '#eaf5fa',
    noticeInk: '#276b86',
    sentSurface: '#eef9f2',
    sentLine: '#c7e8d6',
    sentInk: '#176c47',
    currentSurface: '#fff5e6',
    currentLine: '#eedbbb',
    currentInk: '#87580e',
    inboundIconSurface: '#eaf7f2',
    inboundIconInk: '#0d6b60',
    outboundIconSurface: '#edf4ff',
    outboundIconInk: '#225fa2',
  }),
  reviewTotals: Object.freeze({
    surface: '#f7fbfe',
    line: '#dce9ef',
    label: '#526b7d',
    value: '#203f60',
  }),
  countedTabs: Object.freeze({
    surface: '#eaf1f7',
    ink: '#42658f',
    selectedInk: '#006887',
  }),
  metadata: Object.freeze({
    stockLabel: '#5171ac',
    stockValue: '#061570',
    warrantyLabel: '#526e99',
    warrantyValue: '#061568',
  }),
  history: Object.freeze({introInk: '#527186', uidCopySurface: 'white'}),
  componentScan: Object.freeze({line: '#dce9ef', ink: '#0c6286', surface: 'white'}),
} as const satisfies ScannerReferenceGroups);
