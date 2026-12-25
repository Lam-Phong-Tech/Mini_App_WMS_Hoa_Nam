/**
 * Exact strings extracted from the existing presenters in the bounded R5 audit.
 * Each group is scoped to the source component and role named below. These are
 * current presentation references, not a new palette or a change to UI Kit v3.
 * Preserve case, alpha, gradients, borders and shadows when consuming them.
 * Provenance and per-use equivalence: R5/presenter-paints-fix.json.
 */

/** features/dev/DevPanelRendererP01P04.tsx */
export const DEV_PANEL_PAINTS = Object.freeze({
  fallbackText: "#FFFFFF",
} satisfies Record<string, string>);

/** features/documents/p12/P12Screen.tsx */
export const P12_TIMELINE_PAINTS = Object.freeze({
  latestMarkerSurface: "#fff0d5",
  latestMarkerText: "#875400",
} satisfies Record<string, string>);

/** features/documents/p12/styles.ts */
export const P12_RECORD_TIME_PAINTS = Object.freeze({
  badgeSurface: "#00597E",
  badgeShadow: "#000000",
  badgeText: "#FFFFFF",
} satisfies Record<string, string>);

/** features/history/HistoryFilterBar.tsx */
export const HISTORY_FILTER_BAR_PAINTS = Object.freeze({
  activeFilterTextAndIcon: "#006B8F",
} satisfies Record<string, string>);

/** features/history/HistoryHubScreen.tsx */
export const HISTORY_HUB_PAINTS = Object.freeze({
  eyebrowText: "#006B8F",
} satisfies Record<string, string>);

/** features/history/P08FilterDialog.tsx */
export const P08_FILTER_PAINTS = Object.freeze({
  selectionAccent: "#006B8F",
  surface: "#FFFFFF",
  helperText: "#718096",
  sectionTitle: "#1A3B4D",
  choiceBorder: "#E2E8F0",
  selectedChoiceSurface: "#EBF5FA",
  choiceText: "#2D3748",
  radioBorder: "#BACAD6",
  onAction: "#FFFFFF",
} satisfies Record<string, string>);

/** P08.S01 .p08-quick-ranges, final-a23199ef8256; separate from generic pickers. */
export const P08_REFERENCE_QUICK_PAINTS=Object.freeze({
  surface:'#F7FAFC',selectedSurface:'#E9F6FA',border:'#D6E4ED',
  selectedBorder:'#007399',text:'#345471',selectedText:'#005577',
});

/** features/history/P08HistoryScreen.tsx */
export const P08_HISTORY_PAINTS = Object.freeze({
  linkedCardSurface: "#F0F8FA",
  linkedCardBorder: "#D1E9F2",
  linkTextAndIcon: "#006B8F",
  warningSurface: "#FFFBEB",
  warningEmphasis: "#FEF3C7",
  pendingTitle: "#92400E",
  warningTextAndIcon: "#B45309",
  cardBorder: "#E2E8F0",
  cardSurface: "#FFFFFF",
  sessionIconSurface: "#F3E8FF",
  successSurface: "#ECFDF5",
  statSurface: "#F8FAFC",
  warningBorder: "#FDE68A",
  indexSurface: "#F1F5F9",
  indexText: "#475467",
  errorSurface: "#FEF2F2",
  noticeSurface: "#F0F9FF",
  noticeBorder: "#BAE6FD",
  headingText: "#1A3B4D",
  mutedIcon: "#94A3B8",
  recordTimeSurface: "#00597E",
  recordTimeShadow: "#000000",
  detailText: "#2D3748",
  connectedStepLine: "#16A34A",
  pendingStepLineAndBorder: "#CBD5E1",
  recordedStepSurface: "#DCFCE7",
  latestStepSurface: "#FFF0D5",
  latestStepText: "#875400",
  secondaryText: "#718096",
  sortCancelSurface: "#EBF6FB",
  sortCancelBorder: "#CCE5F2",
  sortSelectionAccent: "#0B6E8C",
  sortChoiceSurface: "#fff",
  sortChoiceBorder: "#D0D7DE",
  sortSelectedSurface: "#E8F5F8",
  sortRadioBorder: "#999",
  sortChoiceText: "#333",
  recordTimeText: "#FFFFFF",
  pendingStepSurface: "#FFFFFF",
  pendingStepDot: "#94A3B8",
  sortActionText: "#fff",
} satisfies Record<string, string>);

/** features/history/P08SessionsView.tsx */
export const P08_SESSION_PAINTS = Object.freeze({
  sessionIcon: "#7E22CE",
  secondaryTextAndIcon: "#667085",
  warningText: "#B45309",
  errorText: "#B91C1C",
  successText: "#047857",
  noticeIcon: "#0284C7",
  placeholderTextAndIcon: "#94A3B8",
  surface: "#FFFFFF",
  listSecondaryTextAndIcon: "#64748B",
  borderAndDivider: "#E2E8F0",
  sessionIconSurface: "#F3E8FF",
  primaryText: "#1A3B4D",
  successSurface: "#ECFDF5",
  statSurface: "#F8FAFC",
  statWarningSurface: "#FFFBEB",
  statWarningBorder: "#FDE68A",
  inactiveControlSurface: "#F1F5F9",
  warningSurface: "#FEF3C7",
  indexText: "#475467",
  errorSurface: "#FEF2F2",
  noticeSurface: "#F0F9FF",
  noticeBorder: "#BAE6FD",
  noticeText: "#0369A1",
  sessionListLink: "#006B8F",
  activeControlSurface: "#004D61",
  controlLabel: "#334155",
  onActiveControl: "#FFFFFF",
} satisfies Record<string, string>);

/** features/history/P23Presentation.tsx */
export const P23_TIMELINE_PAINTS = Object.freeze({
  connectedLine: "#4ADE80",
  recordedDotSurface: "#DCFCE7",
  recordedDotCheck: "#15803D",
} satisfies Record<string, string>);

/** features/history/P23WarrantySessionsScreen.tsx */
export const P23_FILTER_PAINTS = Object.freeze({
  calendarBorder: "#CBD5E1",
  calendarSurface: "#F8FAFC",
  monthNavigationSurface: "#FFFFFF",
  selectionAccent: "#0061CB",
  statusControlSurface: "#F0F8FF",
  selectedStatusSurface: "#EBF5FB",
  selectedDayText: "#FFFFFF",
} satisfies Record<string, string>);

/** P23.S03 default range/status picker, measured at 494x950 in final-a23199ef8256.
 * Kept separate from the warranty picker and P08 grouped-status presentation. */
export const P23_SESSION_FILTER_PAINTS = Object.freeze({
  action: '#006D91', selection: '#007E9F', selectedSurface: '#EAF7FC',
  ink: '#243F56', helper: '#59728A', border: '#D3E6F5',
  controlBorder: '#D6E4ED', field: '#F6FBFF', surface: '#FFFFFF', footer: '#FCFEFF',
  close: '#527594', overlay: 'rgba(9,40,57,0.5)',
});

/** features/inbound/P04ScanPresentation.tsx */
export const P04_SCAN_PAINTS = Object.freeze({
  outboundProgressTrack: "#DCE6EE",
  activeFilterBorder: "#5B88A8",
  activeFilterSurface: "#EAF2F8",
} satisfies Record<string, string>);

/** features/lookup/P06HistoryFilterDialog.tsx */
export const P06_HISTORY_FILTER_PAINTS = Object.freeze({
  selectionAccent: "#006B8F",
  selectedSurface: "#EBF5FA",
  secondaryText: "#64748B",
  fieldBorder: "#D0D7DE",
  controlLabel: "#334155",
  radioCardBorder: "#E2E8F0",
  radioBorder: "#94A3B8",
  cancelBorder: "#CBD5E1",
  disabledDayText: "#CBD5E1",
} satisfies Record<string, string>);

/** features/lookup/P06LookupScreen.tsx */
export const P06_LOOKUP_PAINTS = Object.freeze({
  noticeSurface: "#F0F9FF",
  noticeBorder: "#BAE6FD",
  noticeText: "#0369A1",
  selectedSurface: "#E6F4F8",
  primaryAction: "#006B8F",
  secondaryActionText: "#475467",
} satisfies Record<string, string>);

/** features/lookup/P06PrintLabelDialog.tsx */
export const P06_PRINT_PAINTS = Object.freeze({
  selectionAccent: "#006B8F",
  printerWarningIcon: "#B45309",
  printerWarningBorder: "#FDE68A",
  printerWarningText: "#92400E",
  selectedChoiceSurface: "#E6F4F8",
  readyNoteBorder: "#BBF7D0",
} satisfies Record<string, string>);

/** features/nfc/P07Frame.tsx */
export const P07_FRAME_PAINTS = Object.freeze({
  surface: "#fcfeff",
  disabledActionSurface: "#CCD5DF",
  onAction: "#FFFFFF",
} satisfies Record<string, string>);

/** features/nfc/P07NativeFlow.tsx */
export const P07_NATIVE_PAINTS = Object.freeze({
  radarOuterHaloBackground: "radial-gradient(circle, rgba(56, 148, 209, 0.08) 60%, rgba(56, 148, 209, 0) 100%)",
  radarMiddleHaloBackground: "radial-gradient(circle, rgba(56, 148, 209, 0.14) 55%, rgba(56, 148, 209, 0.02) 100%)",
  radarInnerHaloBackground: "radial-gradient(circle, rgba(56, 148, 209, 0.20) 50%, rgba(56, 148, 209, 0.04) 100%)",
  radarRingBorder: "2px solid rgba(40, 140, 210, 0.55)",
  radarReaderSurface: "#ffffff",
  radarReaderBorder: "3.5px solid #063455",
  radarReaderShadow: "0 4px 14px rgba(6, 52, 85, 0.08)",
  radarActivityDot: "#3894D1",
  radarReaderInk: "#063455",
  warehouseSurface: "#F3F8FC",
  warehouseIcon: "#0064ED",
  warehouseChevron: "#597CA7",
  changeProductText: "#274C6B",
  readInstructionText: "#061568",
  readHintText: "#5474a1",
  assignmentConflictSurface: "#FEF3F2",
  assignmentConflictBorder: "#FECDCA",
  assignmentConflictTitle: "#B42318",
  assignmentConflictDescription: "#7A271A",
  unlinkActionSurface: "#D92D20",
  unlinkActionText: "#FFFFFF",
} satisfies Record<string, string>);

/** features/nfc/P07OutboundProductScreen.tsx */
export const P07_OUTBOUND_PRODUCT_PAINTS = Object.freeze({
  waitingSurface: "#E0F2FE",
  waitingText: "#0369A1",
  issuedSurface: "#DCFCE7",
  issuedText: "#15803D",
  approvalSurface: "#FEF3C7",
  approvalText: "#B45309",
  cancelledSurface: "#FEE2E2",
  cancelledText: "#B91C1C",
  cardAndControlSurface: "#FFFFFF",
  loadMoreSurface: "#F1F5F9",
  headerSubtitle: "rgba(255, 255, 255, 0.82)",
  bodyAndThumbnailSurface: "#F8FAFC",
  bannerSurface: "#EFF6FF",
  bannerBorder: "#BFDBFE",
  bannerText: "#1D4ED8",
  border: "#E2E8F0",
  inactiveTabText: "#64748B",
  cardShadow: "#000",
  placeholderTextAndChevron: "#94A3B8",
  headerIcon: "#FFFFFF",
  headerTitle: "#FFFFFF",
  selectedTabText: "#FFFFFF",
} satisfies Record<string, string>);

/** features/notifications/P13WebQueuePresentation.tsx */
export const P13_QUEUE_PAINTS = Object.freeze({
  productTableSurface: "#F0F7FB",
  productTableRule: "#DCEAF4",
} satisfies Record<string, string>);

/** features/outbound/P05FormChoice.tsx */
export const P05_FORM_CHOICE_PAINTS = Object.freeze({
  radioBorder: "#BACAD6",
  radioDot: "#FFFFFF",
  selectedSurface: "#EAF4F8",
} satisfies Record<string, string>);

/** features/profile/P11Presentation.tsx */
export const P11_SESSION_PAINTS = Object.freeze({
  headingAndDeviceText: "#092e64",
  activeBadgeSurface: "#dcf6e5",
  activeBadgeText: "#006c28",
  osText: "#4e6992",
  networkIcon: "#264e79",
} satisfies Record<string, string>);

/** features/warranty/P09Presentation.tsx */
export const P09_PRESENTATION_PAINTS = Object.freeze({
  completedStatusSurface: "#FEF3C7",
  completedStatusText: "#B45309",
  returnedStatusSurface: "#DCFCE7",
  returnedStatusText: "#15803D",
  photoSurface: "#F3F4F6",
} satisfies Record<string, string>);

/** features/warranty/p19/P19NativeFlow.tsx */
export const P19_NATIVE_PAINTS = Object.freeze({
  badgeSurface: "#E8F3FA",
} satisfies Record<string, string>);

/** features/warranty/WarrantyCaseDetail.tsx */
export const P09_CASE_DETAIL_PAINTS = Object.freeze({
  cancelNoticeSurface: "#FEF2F2",
  transitionNoticeSurface: "#FFFBEB",
  cancelNoticeBorder: "#FECACA",
  transitionNoticeBorder: "#FDE68A",
  transitionNoticeAccent: "#F59E0B",
  transitionAndUpdateIcon: "#D97706",
  transitionNoticeTitle: "#B45309",
  badgeSurface: "#E8F3FA",
  linkedDocumentSurface: "#EDF6FB",
  linkedDocumentBorder: "#BAE0F3",
  linkedDocumentText: "#006699",
  updateIconSurface: "#FEF3C7",
  updateSummarySurface: "#F8FAFC",
  updateSummaryBorder: "#E2E8F0",
} satisfies Record<string, string>);

/** features/warranty/WarrantyIntakeScreen.tsx */
export const P09_INTAKE_PAINTS = Object.freeze({
  radioBorder: "#BACAD6",
} satisfies Record<string, string>);

/** features/warranty/WarrantyListScreen.tsx */
export const P09_LIST_PAINTS = Object.freeze({
  countSurface: "#F1F5F9",
  countText: "#64748B",
  selectedCountSurface: "#CCE5F2",
} satisfies Record<string, string>);

/** ui/BottomNav.tsx */
export const BOTTOM_NAV_PAINTS = Object.freeze({
  topRule: "#E2E8F0",
  elevationShadow: "#000000",
} satisfies Record<string, string>);

/** ui/RecordTimeBadge.tsx */
export const RECORD_TIME_BADGE_PAINTS = Object.freeze({
  webShadow: "0 1px 3px rgba(0, 0, 0, 0.25)",
  surface: "#00597E",
  nativeShadow: "#000000",
  text: "#FFFFFF",
} satisfies Record<string, string>);
