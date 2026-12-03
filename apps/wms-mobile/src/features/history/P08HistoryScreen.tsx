import {P08_STATUS_GROUP_LABELS,type P08StatusGroup} from '../../services/wms/p08StatusGroups';
import { P08_HISTORY_PAINTS } from '../../theme/reference/presenterPaints';
import {P08_REFERENCE} from '../../theme/reference/p08Layout';
import { P08_RECORDED_STEP_CHECK_XML } from '../../theme/reference/presenterArtwork';
import {HN_UI} from '../../theme/uiKitV3';
import {HN_OPERATIONS} from '../../ui/hnHomeTokens';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import { Page } from '../../ui/Page';
import { Box } from '../../ui/Box';
import {
  P08Text as Text,
  P08Badge as Badge,
  P08OperationIcon,
  P08_OPERATIONS,
  P08ControlIcon,
} from './P08Presentation';
import { Button } from '../../ui/Button';
import { HistoryFilterBar } from './HistoryFilterBar';
import { Dialog } from '../../ui/Dialog';
import type { BadgeTone } from '../../ui/Badge';
import { FilterChipRow } from '../../ui/FilterChipRow';
import { AppIcon, type AppIconName } from '../../ui/AppIcon';
import { messageForUser } from '../../errors/AppError';
import { P15PermissionScreen } from '../system/P15Screen';
import { useHardwareBack } from '../../app/useHardwareBack';
import { useTheme } from '../../theme/ThemeProvider';
import { RecordTimeBadge } from '../../ui/RecordTimeBadge';
import { STOCK_WAITING_WEB_LABEL } from '../../ui/stockWorkflowLabels';
import { vietnamTimeParts } from '../../time/vietnamTime';
import {
  createP08History,
  p08ContextKey,
  p08Identity,
} from '../../services/wms/p08History';
import type {
  P08Context,
  P08Event,
  P08Filters,
  P08HistoryService,
  P08PageMeta,
  P08Source,
} from '../../services/wms/p08Types';
import { createP08Controller, type P08State } from './p08HistoryController';
import { p08DateLabel, p08QuickDate, p08TimeLabel } from './p08Dates';
import { P08FilterDialog } from './P08FilterDialog';
import { P08LiveSessionPresentation } from './P08LiveSessionPresentation';
import {P08VerifiedSession} from './P08VerifiedSession';
import {createP09Service} from '../../services/wms/p09Warranty';
import {useP08WarrantyActors} from './useP08WarrantyActors';
import {formatP08HistoryTimestampCode} from './p08SequenceIndex';
import {
  formatDocumentDateCode,
  extractDocumentTimeSuffix,
} from '../documents/p12/P12DocumentRow';
import {
  historyAction,
  historyStatus,
  historySource,
} from './historyPresentation';
import {p08DetailSummary} from './p08DetailSummary';
import {copyNfcIdentifier as copyIdentifier} from '../../native/nfc';

export interface P08HistoryScreenProps {
  context: P08Context;
  service?: P08HistoryService;
  retainedState?: { current: P08State | undefined };
  initialFilters?: P08Filters;
  initialMode?: 'records' | 'summary';
  initialRecordId?: string;
  /** Mount-only entry context for an unselected parent record. */
  initialDetailTab?: 'info' | 'timeline';
  onBack: () => void;
  onHome?: () => void;
  onOpenDocument: (
    kind: 'inbound' | 'outbound',
    id: string,
    tab?: 'files',
  ) => void;
  onOpenNfc?: (recordId: string, activityId: string) => void;
  onOpenWarranty?: (id: string, tab?: 'files') => void;
  onOpenSession?: (sessionId: string) => void;
  /** Real platform Clipboard in runtime; explicit IO seam for component tests. */
  copyText?: (value:string)=>Promise<void>;
}
const names = {
  S01: 'Lịch sử',
  S02: 'Chi tiết lịch sử',
  S03: 'Phiên quét',
  S04: 'Hoạt động theo ngày',
};
const businesses = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'INBOUND', label: 'Nhập kho' },
  { key: 'OUTBOUND', label: 'Xuất kho' },
  { key: 'WARRANTY', label: 'Bảo hành' },
  { key: 'NFC', label: 'NFC' },
  { key: 'SCAN', label: 'Quét' },
  { key: 'OTHER', label: 'Khác' },
];
/** The approved P08 list filter has five visible business choices.
 * SCAN/OTHER remain readable in records and summary drill-down, but do not
 * create extra horizontal chips that are absent from the canonical panel.
 */
const listBusinesses = businesses.filter(item =>
  ['ALL', 'INBOUND', 'OUTBOUND', 'WARRANTY', 'NFC'].includes(item.key),
);
type BusinessKey = (typeof businesses)[number]['key'];
const presentation: Record<
  Exclude<BusinessKey, 'ALL'>,
  { icon: AppIconName; color: string; soft: string }
> = {
  INBOUND: { icon: 'inbound', color: HN_UI.success, soft: HN_UI.successSoft },
  OUTBOUND: { icon: 'outbound', color: HN_UI.textLink, soft: HN_UI.canvas },
  WARRANTY: { icon: 'warranty', color: HN_UI.warning, soft: HN_UI.warningSoft },
  NFC: { icon: 'nfc', color: HN_OPERATIONS.nfc.ink, soft: HN_OPERATIONS.nfc.soft },
  SCAN: { icon: 'scan', color: HN_UI.textLink, soft: HN_UI.canvas },
  OTHER: { icon: 'document', color: HN_UI.textMuted, soft: HN_UI.canvas },
};
const styles = StyleSheet.create({
  searchRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  searchField: { flex: 1, minWidth: 0 },
  filterButton: {
    width: 50,
    height: 50,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateBar: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  listMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  /** P08 reference cards use a quiet one-pixel boundary. Box elevation is a
   * shared default, so neutralize it locally rather than changing every board.
   */
  flatCard: {
    elevation: 0,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
  },
  eventCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBubble: {
    width: 56,
    height: 56,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  eventMain: { flex: 1, minWidth: 0, gap: 2 },
  eventSide: { alignItems: 'flex-end', gap: 7, maxWidth: 150 },
  eventLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  eventTitle: { flex: 1, minWidth: 0 },
  eventTime: { flexShrink: 0, textAlign: 'right', paddingTop: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  infoRows: { gap: 0 },
  detailDocCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: P08_HISTORY_PAINTS.linkedCardSurface,
    borderWidth: 1,
    borderColor: P08_HISTORY_PAINTS.linkedCardBorder,
    marginBottom: 10,
  },
  detailDocText: {
    fontSize: 15,
    fontWeight: '600',
    color: P08_HISTORY_PAINTS.linkTextAndIcon,
  },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: P08_HISTORY_PAINTS.warningSurface,
    borderWidth: 1,
    borderColor: P08_HISTORY_PAINTS.warningEmphasis,
  },
  pendingBannerTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: P08_HISTORY_PAINTS.pendingTitle,
  },
  pendingBannerSub: {
    fontSize: 12,
    color: P08_HISTORY_PAINTS.warningTextAndIcon,
    marginTop: 2,
  },
  scanSessionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: P08_HISTORY_PAINTS.linkedCardSurface,
    borderWidth: 1,
    borderColor: P08_HISTORY_PAINTS.linkedCardBorder,
    marginTop: 14,
  },
  scanSessionText: {
    fontSize: 15,
    fontWeight: '600',
    color: P08_HISTORY_PAINTS.linkTextAndIcon,
  },
  latestCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: P08_HISTORY_PAINTS.cardBorder,
    backgroundColor: P08_HISTORY_PAINTS.cardSurface,
  },
  latestIconBg: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: P08_HISTORY_PAINTS.warningEmphasis,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteCard: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: P08_HISTORY_PAINTS.linkedCardSurface,
    borderWidth: 1,
    borderColor: P08_HISTORY_PAINTS.cardBorder,
    gap: 6,
  },
  detailHero: {flexDirection:'row',alignItems:'center',gap:12},
  detailIdentity: {flex:1,minWidth:0,gap:3},
  detailDocument: {flexDirection:'row',alignItems:'center',gap:10,padding:10,borderRadius:8,backgroundColor:HN_UI.canvas},
  detailCopy: {minWidth:48,minHeight:48,alignItems:'center',justifyContent:'center'},
  detailNote: {padding:12,borderRadius:8,backgroundColor:HN_UI.canvas,gap:6},
  detailLink: {borderWidth:1,borderColor:P08_HISTORY_PAINTS.linkedCardBorder,backgroundColor:P08_HISTORY_PAINTS.linkedCardSurface,borderRadius:12,paddingVertical:10,paddingHorizontal:14,minHeight:48},
  detailLinkLabel: {flex:1,textAlign:'left',color:P08_HISTORY_PAINTS.linkTextAndIcon},
  sessionHeroCard: {
    backgroundColor: P08_HISTORY_PAINTS.cardSurface,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: P08_HISTORY_PAINTS.cardBorder,
    gap: 8,
  },
  sessionPurpleIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: P08_HISTORY_PAINTS.sessionIconSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  completedBadge: {
    backgroundColor: P08_HISTORY_PAINTS.successSurface,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  sessionInfoCard: {
    backgroundColor: P08_HISTORY_PAINTS.cardSurface,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: P08_HISTORY_PAINTS.cardBorder,
    gap: 12,
  },
  sessionStatTile: {
    flex: 1,
    backgroundColor: P08_HISTORY_PAINTS.statSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: P08_HISTORY_PAINTS.cardBorder,
    paddingVertical: 14,
    alignItems: 'center',
  },
  sessionStatWarningTile: {
    backgroundColor: P08_HISTORY_PAINTS.warningSurface,
    borderColor: P08_HISTORY_PAINTS.warningBorder,
  },
  scannedCodeCard: {
    backgroundColor: P08_HISTORY_PAINTS.cardSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: P08_HISTORY_PAINTS.cardBorder,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  scannedIndexBubble: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: P08_HISTORY_PAINTS.indexSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scannedIndexWarning: {
    backgroundColor: P08_HISTORY_PAINTS.warningEmphasis,
  },
  scannedIndexText: {
    fontSize: 13,
    fontWeight: '600',
    color: P08_HISTORY_PAINTS.indexText,
  },
  scannedStatusBadge: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusBadgeSuccess: {
    backgroundColor: P08_HISTORY_PAINTS.successSurface,
  },
  statusBadgeWarning: {
    backgroundColor: P08_HISTORY_PAINTS.warningSurface,
  },
  statusBadgeError: {
    backgroundColor: P08_HISTORY_PAINTS.errorSurface,
  },
  scannedStatusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  sessionNoticeBanner: {
    backgroundColor: P08_HISTORY_PAINTS.noticeSurface,
    borderWidth: 1,
    borderColor: P08_HISTORY_PAINTS.noticeBorder,
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 6,
  },
  sessionListButton: {
    borderWidth: 1,
    borderColor: P08_HISTORY_PAINTS.noticeBorder,
    backgroundColor: P08_HISTORY_PAINTS.cardSurface,
    borderRadius: 12,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sessionListButtonText: {
    color: P08_HISTORY_PAINTS.linkTextAndIcon,
    fontWeight: '600',
    fontSize: 15,
  },
  infoRow: {
    minHeight: 42,
    paddingVertical: 9,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderColor: HN_UI.border,
  },
  infoRowLast: { borderBottomWidth: 0 },
  infoLabel: { width: 110, flexShrink: 0 },
  infoValue: { flex: 1, minWidth: 0 },
  timeline: { gap: 0 },
  timelineRow: { flexDirection: 'row', gap: 12, minHeight: 76 },
  timelineRail: { width: 28, alignItems: 'center', position: 'relative' },
  timelineDot: { width: 28, height: 28, borderRadius: 14 },
  timelineLine: { width: 2.5, flex: 1, minHeight: 42 },
  timelineBody: { flex: 1, minWidth: 0, paddingBottom: 16, gap: 3 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', margin: -5 },
  metricCell: { width: '50%', padding: 5 },
  metricTile: { minHeight: 88, borderRadius: 12, padding: 12, gap: 4 },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', margin: -5 },
  summaryCell: { width: '33.333%', padding: 5 },
  summaryTile: { minHeight: 96, borderRadius: 12, padding: 12, gap: 4 },
  summaryIcon: { alignSelf: 'flex-end' },
  summaryTotalIcon: {color:HN_UI.onBrand,fontSize:24,lineHeight:26},
  whiteText: { color: HN_UI.onBrand },
  groupList: { gap: 0 },
  groupRow: {
    minHeight: 58,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  groupIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1, minWidth: 0 },
});
function businessLabel(key: string): string {
  return businesses.find(item => item.key === key)?.label ?? key;
}
function eventPresentation(event: P08Event) {
  const key = (
    presentation[event.business as Exclude<BusinessKey, 'ALL'>]
      ? event.business
      : event.source === 'SCAN'
      ? 'SCAN'
      : 'OTHER'
  ) as Exclude<BusinessKey, 'ALL'>;
  const operation =
    P08_OPERATIONS[key as keyof typeof P08_OPERATIONS] ?? P08_OPERATIONS.OTHER;
  return {
    ...presentation[key],
    color: operation.ink,
    soft: operation.soft,
    label: businessLabel(key),
  };
}
function statusTone(status: string | null): BadgeTone {
  const value = status?.toUpperCase() ?? '';
  if (/FAILED|REJECTED|ERROR|CANCEL/.test(value)) return 'danger';
  if (/PENDING|SCANNING|CHECKING|DUPLICATE|WAIT/.test(value)) return 'warning';
  if (/VALID|ACCEPTED|POSTED|RECEIVED|SUCCESS|COMPLETE|RESOLVED/.test(value))
    return 'success';
  return 'primary';
}
function compactRecord(recordId: string): string {
  const identity = p08Identity(recordId);
  return `${historySource(identity.source)} · ${identity.uuid
    .slice(0, 8)
    .toUpperCase()}`;
}
function groupSource(business: string): P08Source | undefined {
  return business === 'INBOUND' || business === 'OUTBOUND'
    ? 'DOCUMENT'
    : business === 'OTHER'
    ? undefined
    : (business as P08Source);
}
function recordedActor(event: P08Event | null | undefined, supplements: Readonly<Record<string, string>> = {}): string {
  return typeof event?.actorName === 'string' && event.actorName.trim()
    ? event.actorName.trim()
    : (event ? supplements[event.activityId] : undefined) ?? '—';
}
function currentActivityStatus(event: P08Event): { label: string; tone: BadgeTone } {
  const h = event.documentWebHandoff;
  let status = event.status;
  if (status !== 'POSTED' && event.source === 'DOCUMENT' && h?.latestActivityId === event.activityId) {
    if (h.canonicalStatus === 'POSTED') status = 'POSTED';
    else if (['DRAFT', 'SCANNING'].includes(status ?? '') && h.availability === 'RECORDED' &&
      h.waitingForWeb === true && ['DRAFT', 'SCANNING'].includes(h.canonicalStatus))
      return { label: STOCK_WAITING_WEB_LABEL, tone: 'warning' };
  }
  return { label: historyStatus(status), tone: statusTone(status) };
}
export function P08HistoryScreen({
  context,
  service,
  retainedState,
  onBack,
  onHome,
  onOpenDocument,
  onOpenWarranty,
  onOpenNfc,
  onOpenSession,
  initialFilters,
  initialMode,
  initialRecordId,
  initialDetailTab,
  copyText=copyIdentifier,
}: P08HistoryScreenProps): React.ReactElement {
  const compactHistoryCard = useWindowDimensions().width < 420;
  const theme = useTheme(),
    contextRef = useRef(context);
  contextRef.current = context;
  const api = useMemo(
    () => service ?? createP08History(() => contextRef.current),
    [service],
  );
  // Entry values, not parent object identity, distinguish a real route intent.
  const entryIntent = JSON.stringify([
    initialMode ?? 'records', initialRecordId ?? null,
    initialFilters?.source ?? 'ALL', initialFilters?.business ?? 'ALL',
    initialFilters?.date_mode ?? 'ALL', initialFilters?.date ?? null,
    initialFilters?.from ?? null, initialFilters?.to ?? null,
    initialFilters?.status ?? '',initialFilters?.status_group??'', initialFilters?.keyword ?? '',
  ]);
  const committedEntryIntent = useRef(entryIntent);
  useEffect(() => { committedEntryIntent.current = entryIntent; }, [entryIntent]);
  const seedState = useMemo(() => {
    // A changed entry intent starts its own read owner, not a cached prior target.
    if (committedEntryIntent.current !== entryIntent) return undefined;
    const s = retainedState?.current;
    if (!s) return undefined;
    if (initialRecordId && (s.current.panel !== 'S02' || s.current.recordId !== initialRecordId)) return undefined;
    if (initialMode !== 'summary' && s.current.panel === 'S04') {
      return undefined;
    }
    if (initialMode === 'summary' && s.current.panel !== 'S04') {
      return undefined;
    }
    if (
      initialFilters?.source === 'DOCUMENT' &&
      s.current.filters.source !== 'DOCUMENT'
    ) {
      return undefined;
    }
    return s;
  }, [api, retainedState, initialMode, initialRecordId, initialFilters?.source, entryIntent]);
  const controller = useMemo(
    () => createP08Controller(api, seedState),
    [api, seedState, entryIntent],
  );
  const sessionRouteOwner = useRef({ controller, onOpenSession });
  sessionRouteOwner.current = { controller, onOpenSession };
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [state, setState] = useState(controller.snapshot());
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterSection, setFilterSection] = useState<
    'all' | 'dates' | 'status'
  >('all');
  type HistorySort = 'ORIGINAL' | 'NEWEST' | 'OLDEST';
  const [sortMode, setSortMode] = useState<HistorySort>('ORIGINAL');
  const [tempSortMode, setTempSortMode] = useState<HistorySort>('ORIGINAL');
  const [sortOpen, setSortOpen] = useState(false);
  const [copyNotice,setCopyNotice]=useState<string>();
  const [copyPending,setCopyPending]=useState(false);
  const copyOperation=useRef(0),copyBusy=useRef(false);
  const [tab, setTab] = useState<'info' | 'timeline' | 'attachments'>(() =>
    initialRecordId && !retainedState?.current ? initialDetailTab ?? 'info' : 'info',
  );
  const scope = p08ContextKey(context);
  const v = state.scope === api.scopeKey() ? state.current : undefined;
  const copyOwner=JSON.stringify([scope,v?.panel,v?.recordId,v?.detail?.selectedActivity?.activityId,v?.detail?.selectedActivity?.label]);
  useEffect(()=>{copyOperation.current++;copyBusy.current=false;setCopyPending(false);setCopyNotice(undefined);},[controller,copyOwner]);
  const warrantyActorsRead = useMemo(() => createP09Service(() => contextRef.current), []);
  const warrantyActors = useP08WarrantyActors(warrantyActorsRead,
    v?.panel === 'S02' && !v.loading && !v.error ? v.detail : undefined, context);
  useEffect(() => {
    const off = controller.subscribe(() => setState(controller.snapshot()));
    // A replacement owner may already have valid restored metadata and do no GET.
    setState(controller.snapshot());
    const snap = controller.snapshot().current;
    if ((!snap.meta && !snap.loading) || (initialMode !== 'summary' && snap.panel === 'S04')) {
      if (initialRecordId) {
        controller.record(
          initialRecordId,
          initialFilters,
        );
      } else if (initialMode === 'summary') {
        controller.summaryRoot(initialFilters);
      } else if (
        initialMode === 'records' ||
        initialFilters?.source === 'DOCUMENT'
      ) {
        const targetSource = initialFilters?.source ?? 'ALL';
        controller.recordsRoot(
          initialFilters ?? {
            date_mode: 'ALL',
            source: targetSource,
          },
        );
      } else if (initialFilters) {
        controller.filters(initialFilters);
      } else {
        controller.recordsRoot({ date_mode: 'ALL', source: 'ALL' });
      }
    }
    return () => {
      controller.refreshScope();
      if (retainedState) {
        const currentSnap = controller.snapshot();
        if (currentSnap.current.panel !== 'S04') {
          retainedState.current = currentSnap;
        } else {
          retainedState.current = undefined;
        }
      }
      off();
    };
  }, [controller, retainedState, initialMode, initialFilters, initialRecordId]);
  // Only replacement/unmount ends this controller, not equal entry-prop rerenders.
  useEffect(() => () => controller.dispose(), [controller]);
  useEffect(() => {
    controller.refreshScope();
    setFilterOpen(false);
    setSortOpen(false);
  }, [controller, scope]);
  const back = () => {
    if(copyNotice){setCopyNotice(undefined);return true;}
    if (sortOpen) {
      setSortOpen(false);
      return true;
    }
    if (filterOpen) {
      setFilterOpen(false);
      return true;
    }
    if (controller.back()) return true;
    onBack();
    return true;
  };
  useHardwareBack(back);
  if (!v)
    return (
      <Page title="Lịch sử" onBack={onBack}>
        <Text>Cần xác nhận lại phiên và kho làm việc.</Text>
      </Page>
    );
  // A trusted WMS/local admission code is required; an edge/parse403 is not RBAC.
  const permissionDenied =
    v.error?.kind === 'http' &&
    v.error.status === 403 &&
    ['HISTORY_READ_FORBIDDEN', 'PERMISSION_DENIED', 'FORBIDDEN'].includes(
      v.error.code ?? '',
    );
  if (permissionDenied)
    return (
      <P15PermissionScreen
        ownerKey={scope}
        isCurrent={() =>
          p08ContextKey(contextRef.current) === scope &&
          controller.snapshot().scope === api.scopeKey()
        }
        actionLabel="đọc lịch sử"
        onBack={() => {
          back();
        }}
        onHome={onHome}
      />
    );
  const rawRows =
    v.panel === 'S01'
      ? v.rows
      : v.panel === 'S02'
      ? v.detail?.events || []
      : v.batch?.events || [];
  const rows =
    v.panel !== 'S01' || sortMode === 'ORIGINAL'
      ? rawRows
      : [...rawRows].sort((a, b) => {
          const timeA = a.time ? new Date(a.time).getTime() : 0;
          const timeB = b.time ? new Date(b.time).getTime() : 0;
          return sortMode === 'NEWEST' ? timeB - timeA : timeA - timeB;
        });
  const paging = v.meta as P08PageMeta | undefined;
  const partial =
    v.meta && (v.meta.statusGroups ? !v.meta.statusGroups.totalComplete :
    Object.values(v.meta.sources).some(s =>
      ['PARTIAL', 'UNAVAILABLE'].includes(s.status),
    ));
  const documentUnavailable = v.meta?.sources.DOCUMENT.status === 'UNAVAILABLE';
  const documentScope =
    v.filters.source === 'DOCUMENT' ||
    v.filters.business === 'INBOUND' ||
    v.filters.business === 'OUTBOUND';
  const verifiedWarehouseName =
    context.user?.available_warehouses?.find(
      warehouse =>
        warehouse.warehouse_id === context.session?.activeWarehouseId,
    )?.name?.trim();
  const warehouseName = verifiedWarehouseName || 'Kho hiện tại';
  const dateText =
    v.filters.date_mode === 'ALL'
      ? 'Tất cả ngày'
      : v.filters.date_mode === 'DATE'
      ? p08DateLabel(v.filters.date)
      : `${p08DateLabel(v.filters.from)} – ${p08DateLabel(v.filters.to)}`;
  let compactDateText =
    v.filters.date_mode === 'RANGE' ? 'Khoảng ngày' : dateText;
  if (v.filters.date_mode === 'RANGE' && v.meta?.timezone) {
    try {
      for (const days of [7, 30, 90] as const) {
        const quick = p08QuickDate(days, v.meta.timezone);
        if (
          quick.date_mode === 'RANGE' &&
          quick.from === v.filters.from &&
          quick.to === v.filters.to
        )
          compactDateText = `${days} ngày gần đây`;
      }
    } catch {
      /* Keep the exact range in its accessible label if the clock is unverified. */
    }
  }
  function openFilter(section: 'all' | 'dates' | 'status' = 'all') {
    Keyboard.dismiss();
    setFilterSection(section);
    setFilterOpen(true);
  }
  async function copyDocumentCode(value:string){
    if(copyBusy.current||!value.trim()||value==='—'||v?.panel!=='S02'||!v.detail?.selectedActivity)return;
    Keyboard.dismiss();
    const owner=api.scopeKey(),record=v.detail.recordId,activity=v.detail.selectedActivity.activityId;
    const operation=++copyOperation.current;copyBusy.current=true;setCopyPending(true);setCopyNotice(undefined);
    let message='Đã sao chép mã chứng từ.';
    try{await copyText(value);}catch{message='Chưa sao chép được mã chứng từ. Vui lòng thử lại.';}
    if(!mounted.current||copyOperation.current!==operation)return;
    copyBusy.current=false;setCopyPending(false);
    const current=controller.snapshot().current;
    if(sessionRouteOwner.current.controller===controller&&api.scopeKey()===owner&&current.panel==='S02'&&
      current.detail?.recordId===record&&current.detail.selectedActivity?.activityId===activity&&current.detail.selectedActivity.label?.trim()===value)
      setCopyNotice(message);
  }
  const groupedStatusLabel=v.filters.status_group&&v.filters.status_group!=='ALL'?P08_STATUS_GROUP_LABELS[v.filters.status_group as P08StatusGroup]:undefined;
  const hasReadConditions=!!v.filters.keyword||!!v.filters.status||!!groupedStatusLabel||v.filters.date_mode!=='ALL';
  const clearReadConditions=()=>{
    Keyboard.dismiss();
    // Search/date/status are temporary read conditions. Retain the selected
    // business and authorized source axis, including DOCUMENT-only entry.
    controller.filters({date_mode:'ALL',source:v.filters.source,business:v.filters.business});
  };
  const openOwner = (e: P08Event) => {
    if (
      e.detail.canOpen &&
      e.source === 'DOCUMENT' &&
      ['INBOUND', 'OUTBOUND'].includes(e.business)
    )
      onOpenDocument(
        e.business === 'INBOUND' ? 'inbound' : 'outbound',
        p08Identity(e.recordId).uuid,
      );
  };
  const eventCard = (e: P08Event, press = false) => {
    const item = eventPresentation(e);
    // A qualified external document identity is not a timestamp-only number.
    // Preserve any such identity; never special-case one QA fixture value.
    const qualifiedDocumentCode = /^(?:PN|PX)-\d{14}-.+$/iu.test(e.label?.trim() ?? '');
    const missingSourceTime = e.timeStatus !== 'SOURCE_TIMESTAMP' || !vietnamTimeParts(e.time);
    // The shared formatter has a viewer-clock fallback. Missing source times
    // retain the source label, never a generated date/clock badge on any panel.
    const formatted = missingSourceTime ? null : formatP08HistoryTimestampCode(e.time, e.label);
    const historyCode = !formatted
      ? e.label?.trim() || 'Chưa ghi nhận mã hoạt động'
      : qualifiedDocumentCode
      ? e.label
      : formatted.code;
    const timeSuffix = !formatted || qualifiedDocumentCode
      ? null
      : formatted.timeSuffix;
    const action = historyAction(e.action);
    const instant =
      e.time && v.meta
        ? p08TimeLabel(e.time, v.meta.timezone)
        : 'Chưa ghi nhận';
    const time =
      press && /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/.test(instant)
        ? instant.slice(0, 16)
        : instant;
    const businessText = press
      ? e.business === 'NFC'
        ? 'Quét NFC'
        : e.business === 'SCAN'
        ? 'Quét mã'
        : item.label
      : action;
    const rawDocRef = e.label?.trim() || compactRecord(e.recordId);
    const docRef = formatDocumentDateCode(rawDocRef);
    const warehouseRef = verifiedWarehouseName || 'Chưa ghi nhận kho';
    const line3 = press
      ? `${docRef} | ${warehouseRef}`
      : (verifiedWarehouseName ? formatDocumentDateCode(verifiedWarehouseName) : docRef);
    const status=currentActivityStatus(e);
    const waiting=status.label===STOCK_WAITING_WEB_LABEL;
    const listInk=waiting?P08_REFERENCE.waitingInk:status.tone==='success'?P08_REFERENCE.linkedInk:status.tone==='primary'?P08_REFERENCE.processingInk:undefined;
    const listSoft=waiting?P08_REFERENCE.waitingSoft:status.tone==='success'?P08_REFERENCE.linkedSoft:status.tone==='primary'?P08_REFERENCE.processingSoft:undefined;
    const badge=<Badge label={status.label} tone={status.tone}
      ink={press?listInk:undefined} soft={press?listSoft:undefined}
      style={press?{borderRadius:9,paddingHorizontal:waiting?6:9,paddingVertical:waiting?4:5}:undefined}
      labelStyle={press?{fontSize:waiting?14:15,lineHeight:waiting?17.5:18.75,fontWeight:'400'}:undefined}/>;
    const title=<Text variant="cardTitle" numberOfLines={2}
      style={[styles.eventTitle,{color:press?P08_REFERENCE.codeText:P08_HISTORY_PAINTS.headingText,fontWeight:press?'600':'bold'},press&&{flex:0,fontSize:19,lineHeight:26.6}]}>{historyCode}</Text>;
    return (
      <Box
        card
        padding="md"
        key={e.activityId}
        style={[styles.flatCard, styles.eventCard,press&&{minHeight:105,padding:10,borderColor:P08_REFERENCE.cardBorder},press&&compactHistoryCard&&{alignItems:'flex-start'}]}
      >
        <View style={[styles.iconBubble, { backgroundColor: item.soft },press&&compactHistoryCard&&{width:44,height:44}]}>
          <P08OperationIcon business={e.business} />
        </View>
        <View style={[styles.eventMain,press&&{gap:0}]}>
          <View style={[styles.eventLine,press&&{gap:6},press&&compactHistoryCard&&{flexDirection:'column',alignItems:'stretch'}]}>
            {press?<View style={[{flex:1,minWidth:0,gap:4},compactHistoryCard&&{flex:0}]}>{title}{timeSuffix?<RecordTimeBadge suffix={timeSuffix}/>:null}</View>:title}
            <Text variant="caption" tone="muted" style={[styles.eventTime,press&&{fontSize:14,lineHeight:18.9,color:P08_REFERENCE.timeText},press&&compactHistoryCard&&{textAlign:'left',paddingTop:0}]}>
              {time}
            </Text>
          </View>
          {!press && timeSuffix ? (
            <View style={[styles.eventLine, { alignItems: 'center' }]}>
              <RecordTimeBadge suffix={timeSuffix} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {badge}
              </View>
            </View>
          ) : null}
          <View style={[styles.eventLine, { alignItems: 'center' },press&&{marginTop:3,gap:10},press&&compactHistoryCard&&{flexDirection:'column',alignItems:'flex-start',gap:4}]}>
            <Text style={[styles.flex, { color: press?P08_REFERENCE.businessText:P08_HISTORY_PAINTS.headingText },press&&{fontSize:17,lineHeight:24.65,fontWeight:'500'},press&&compactHistoryCard&&{flex:0}]}>
              {businessText}
            </Text>
            {press || !timeSuffix ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {badge}
              </View>
            ) : null}
          </View>
          <Text variant="caption" tone="muted" numberOfLines={1} style={press?{marginTop:4,fontSize:15,lineHeight:21.75,color:P08_REFERENCE.referenceText}:undefined}>
            {line3}
          </Text>
        </View>
        {press?<P08ControlIcon name="chevron" width={16} height={28} color={P08_REFERENCE.chevron}/>:null}
      </Box>
    );
  };
  const infoRow = (label: string, value: React.ReactNode, last = false,icon?:AppIconName) => (
    <View style={[styles.infoRow, last && styles.infoRowLast]} key={label}>
      {icon ? <AppIcon name={icon} size={18} color={theme.colors.textMuted}/> : null}
      <Text variant="caption" tone="muted" style={styles.infoLabel}>
        {label}
      </Text>
      <View style={styles.infoValue}>
        {typeof value === 'string' ? <Text numberOfLines={2} ellipsizeMode="tail">{value}</Text> : value}
      </View>
    </View>
  );
  const documentLink=()=>{
    const detail=v.detail;
    const target=detail?.recordTarget?.detail;
    if(target && (target.kind!=='warranty'||onOpenWarranty)) return (
      <Button label="Xem chứng từ" variant="secondary" style={styles.detailLink} labelStyle={styles.detailLinkLabel}
        leading={<AppIcon name="document" color={P08_HISTORY_PAINTS.linkTextAndIcon}/>} trailing={<P08ControlIcon name="chevron" color={P08_HISTORY_PAINTS.linkTextAndIcon}/>}
        onPress={()=>{if(target.kind==='warranty')onOpenWarranty?.(target.id);else onOpenDocument(target.kind,target.id);}}/>
    );
    if(detail && !detail.recordTarget && detail.selectedActivity?.detail.canOpen && detail.selectedActivity.source==='DOCUMENT') return (
      <Button label="Xem chứng từ" variant="secondary" style={styles.detailLink} labelStyle={styles.detailLinkLabel}
        leading={<AppIcon name="document" color={P08_HISTORY_PAINTS.linkTextAndIcon}/>} trailing={<P08ControlIcon name="chevron" color={P08_HISTORY_PAINTS.linkTextAndIcon}/>}
        onPress={()=>openOwner(detail.selectedActivity!)}/>
    );
    return null;
  };
  return (
    <>
      <Page
        title={
          v.panel === 'S01' && v.filters.source === 'DOCUMENT'
            ? 'Lịch sử nhập / xuất'
            : v.panel === 'S03'
            ? 'Phiên quét'
            : names[v.panel]
        }
        headerVariant="history"
        onBack={back}
        scroll
        initialScrollY={v.scrollY}
        onScrollPositionChange={y => {
          controller.scroll(y);
          if (retainedState) retainedState.current = controller.snapshot();
        }}
        onPullRefresh={() => {
          controller.load();
        }}
        refreshing={v.loading && !!v.meta}
      >
        {v.panel === 'S01' || v.panel === 'S04' ? (
          <HistoryFilterBar
            referenceLayout={v.panel === 'S01' ? 'P08' : undefined}
            showInlineSelectors={v.panel !== 'S04'}
            keyword={v.filters.keyword ?? ''}
            placeholder="Tìm theo mã phiếu, serial, người thao tác"
            onKeywordChange={keyword =>
              controller.filters({ ...v.filters, keyword })
            }
            onFilter={() => openFilter()}
            onDates={() => openFilter('dates')}
            onStatus={() => openFilter('status')}
            statusLabel={
              groupedStatusLabel?groupedStatusLabel:v.filters.status
                ? historyStatus(v.filters.status)
                : 'Tất cả trạng thái'
            }
            sortLabel={v.panel === 'S01' ? (sortMode === 'ORIGINAL' ? 'Thứ tự ban đầu' : sortMode === 'NEWEST' ? 'Mới nhất' : 'Cũ nhất') : undefined}
            onSort={v.panel === 'S01' ? () => { setTempSortMode(sortMode); setSortOpen(true); } : undefined}
            filtered={v.panel==='S01'?hasReadConditions:!!groupedStatusLabel||!!v.filters.status || v.filters.date_mode !== 'ALL'}
            onClear={v.panel==='S01'?clearReadConditions:undefined}
            dateLabel={v.panel === 'S04' ? dateText : compactDateText}
            dateButtonLabel={`Thời gian: ${dateText}`}
            total={v.meta?.total}
            resultLabel={v.meta?.statusGroups&&!v.meta.statusGroups.totalComplete?'Chưa xác định tổng':undefined}
            loading={v.loading}
            showSort={v.panel === 'S01'}
            status={
              groupedStatusLabel||v.filters.status ? (
                <Badge label={groupedStatusLabel??historyStatus(v.filters.status??null)} tone="primary" />
              ) : undefined
            }
            tabs={
              v.panel === 'S01' ? (
                <FilterChipRow
                  variant="p08-reference"
                  chips={v.filters.source === 'DOCUMENT'
                    ? listBusinesses.filter(item =>
                        ['ALL', 'INBOUND', 'OUTBOUND'].includes(item.key),
                      )
                    : listBusinesses}
                  activeKey={v.filters.business ?? 'ALL'}
                  onSelect={business =>
                    controller.filters({
                      ...v.filters,
                      business: business as P08Filters['business'],
                    })
                  }
                />
              ) : undefined
            }
          />
        ) : null}
        {v.error ? (
          <Box card padding="lg" gap="sm" style={styles.flatCard}>
            <Text variant="cardTitle">
              {v.error.kind === 'blocked_by_gate'
                ? 'Chưa mở kết nối lịch sử'
                : v.error.kind==='config'&&['P08_STATUS_GROUP_NOT_APPLICABLE','P08_STATUS_GROUP_UNAVAILABLE'].includes(v.error.code??'')
                ? 'Bộ lọc cần chọn lại'
                : v.error.status === 503 && documentScope
                ? 'Nguồn chứng từ chưa khả dụng'
                : permissionDenied
                ? 'Không có quyền đọc lịch sử'
                : v.error.status === 404
                ? 'Không tìm thấy đúng định danh'
                : 'Không tải được lịch sử'}
            </Text>
            <Text>
              {permissionDenied
                ? 'Nguồn này chưa được cấp quyền đọc.'
                : v.error.status === 503 && documentScope
                ? 'WMS chưa có ánh xạ kho hợp lệ cho lịch sử nhập/xuất. Không thể kết luận kho không có chứng từ.'
                : v.error.status === 404
                ? 'Không có định danh này trong nguồn được phép.'
                : messageForUser(v.error)}
            </Text>
            {v.error.kind === 'blocked_by_gate' ? null : (
              <Button
                label="Thử lại"
                disabled={v.loading}
                onPress={() => {
                  controller.load();
                }}
              />
            )}
            {v.meta ? (
              <Text>
                Đang xem dữ liệu của lần đọc trước trong cùng phạm vi.
              </Text>
            ) : null}
          </Box>
        ) : null}
        {v.loading ? (
          <View accessibilityLiveRegion="polite">
            <ActivityIndicator color={theme.colors.primary} />
            <Text>Đang đọc lịch sử…</Text>
          </View>
        ) : null}
        {partial ? (
          <Box card padding="lg" style={styles.flatCard}>
            <Text tone="warning">
              {documentUnavailable
                ? 'Dữ liệu một phần: lịch sử chứng từ chưa khả dụng; đang hiển thị các nguồn WMS đọc được.'
                : 'Dữ liệu chưa đầy đủ. Chỉ hiển thị hoạt động của nguồn khả dụng.'}
            </Text>
          </Box>
        ) : null}
        {v.panel === 'S02' && v.detail ? (
          (() => {
            const heroEvent = v.detail.selectedActivity;
            const heroPres = heroEvent ? eventPresentation(heroEvent) : null;
            const heroTitle =
              heroPres?.label ??
              (v.detail.recordId.startsWith('WARRANTY:')
                ? 'Bảo hành'
                : v.detail.recordId.startsWith('SCAN:')
                ? 'Phiên quét'
                : v.detail.recordId.startsWith('NFC:')
                ? 'Thẻ NFC'
                : 'Chứng từ');
            const heroFormatted = heroEvent && heroEvent.timeStatus==='SOURCE_TIMESTAMP' && vietnamTimeParts(heroEvent.time)
              ? formatP08HistoryTimestampCode(heroEvent.time, heroEvent.label)
              : null;
            const heroSubtitle = heroEvent
              ? heroFormatted?.code ?? (heroEvent.label?.trim() || '—')
              : 'Chưa chọn hoạt động';
            const heroTimeSuffix = heroFormatted?.timeSuffix ?? null;
            const docCode = heroEvent?.label?.trim() || '—';
            const heroStatus = heroEvent?.status ?? null;
            const showPendingBanner =
              heroEvent?.source === 'DOCUMENT' &&
              currentActivityStatus(heroEvent).label === STOCK_WAITING_WEB_LABEL;
            const submissionConfirmed = heroEvent?.documentWebHandoff?.availability === 'RECORDED' &&
              heroEvent.documentWebHandoff.waitingForWeb === true &&
              heroEvent.documentWebHandoff.latestActivityId === heroEvent.activityId;
            const latestSummary = p08DetailSummary(v.detail.recordId, v.detail.events, v.meta);
            const opDisplay = recordedActor(heroEvent, warrantyActors);
            // Only an explicit event join or the canonical SCAN parent identifies a batch.
            const sessionCandidate = heroEvent?.scanSessionId ||
              (v.detail.recordId.startsWith('SCAN:')
                ? p08Identity(v.detail.recordId).uuid
                : undefined);
            let resolvedSessionId: string | undefined;
            if (sessionCandidate) {
              try {
                resolvedSessionId = p08Identity('SCAN:' + sessionCandidate).uuid;
              } catch {
                // A malformed join is not permission to choose another session.
              }
            }
            return (
              <>
                <View testID="P08.detail.hero">
                  <Box card padding="md" style={[styles.flatCard, { gap: 12 }]}>
                    <View style={styles.detailHero}>
                      <View
                        style={[
                          styles.iconBubble,
                          { backgroundColor: heroPres?.soft ?? HN_UI.canvas },
                        ]}
                      >
                        <P08OperationIcon
                          business={heroEvent?.business ?? 'OTHER'}
                        />
                      </View>
                      <View style={styles.detailIdentity}>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                          }}
                        >
                          <Text
                            variant="cardTitle"
                            numberOfLines={1}
                            style={{ color: P08_HISTORY_PAINTS.headingText, fontWeight: 'bold', flex: 1 }}
                          >
                            {heroTitle}
                          </Text>
                          <Badge
                            label={heroEvent ? currentActivityStatus(heroEvent).label : historyStatus(heroStatus)}
                            tone={heroEvent ? currentActivityStatus(heroEvent).tone : statusTone(heroStatus)}
                          />
                        </View>
                        <Text variant="caption" tone="muted" numberOfLines={2}>
                          {heroSubtitle}
                        </Text>
                        {heroTimeSuffix ? (
                          <RecordTimeBadge suffix={heroTimeSuffix} style={{ marginTop: 4 }} />
                        ) : null}
                      </View>
                    </View>
                    <View style={styles.detailDocument}>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text variant="caption" tone="muted">
                          Chứng từ liên quan
                        </Text>
                        <Text
                          variant="cardTitle"
                          numberOfLines={2}
                          style={{ fontSize: 15, color: P08_HISTORY_PAINTS.headingText }}
                        >
                          {formatDocumentDateCode(docCode)}
                        </Text>
                        {extractDocumentTimeSuffix(docCode, heroEvent?.time) ? (
                          <View
                            style={{
                              alignSelf: 'flex-start',
                              backgroundColor: P08_HISTORY_PAINTS.recordTimeSurface,
                              borderRadius: 4,
                              paddingHorizontal: 6,
                              paddingVertical: 2,
                              marginTop: 2,
                              shadowColor: P08_HISTORY_PAINTS.recordTimeShadow,
                              shadowOffset: { width: 0, height: 1 },
                              shadowOpacity: 0.25,
                              shadowRadius: 1.5,
                              elevation: 2,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 12,
                                lineHeight: 16,
                                fontWeight: '700',
                                color: P08_HISTORY_PAINTS.recordTimeText,
                              }}
                            >
                              {extractDocumentTimeSuffix(docCode, heroEvent?.time)}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Sao chép mã chứng từ"
                        accessibilityHint={docCode==='—'?'Chưa có mã chứng từ để sao chép':'Sao chép nguyên mã từ dữ liệu chứng từ, gồm cả phần giờ phút giây nếu có'}
                        accessibilityState={{ disabled: copyPending||docCode==='—'||!docCode.trim(),busy:copyPending }}
                        disabled={copyPending||docCode==='—'||!docCode.trim()}
                        onPress={()=>{void copyDocumentCode(docCode);}}
                        style={styles.detailCopy}
                      >
                        <AppIcon
                          name="copy"
                          size={18}
                          color={docCode==='—'?theme.colors.textMuted:P08_HISTORY_PAINTS.linkTextAndIcon}
                        />
                      </Pressable>
                    </View>
                  </Box>
                </View>

                {documentLink()}

                {showPendingBanner ? (
                  <View style={styles.pendingBanner}>
                    <AppIcon name="alert" size={18} color={P08_HISTORY_PAINTS.warningTextAndIcon} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pendingBannerTitle}>
                        {submissionConfirmed ? 'Phiếu đã gửi, chưa ghi sổ.' : 'Phiếu chờ xử lý trên Web.'}
                      </Text>
                      <Text style={styles.pendingBannerSub}>
                        {submissionConfirmed ? 'Chờ xử lý trên Web.' : 'Xem chứng từ để theo dõi xử lý.'}
                      </Text>
                    </View>
                  </View>
                ) : null}

                <FilterChipRow
                  variant="history-tabs"
                  chips={[
                    { key: 'info', label: 'Thông tin' },
                    { key: 'timeline', label: 'Dòng thời gian' },
                    { key: 'attachments', label: 'Đính kèm' },
                  ]}
                  activeKey={tab}
                  onSelect={key => setTab(key as typeof tab)}
                />
                {tab === 'info' ? (
                  <>
                    <Text
                      variant="cardTitle"
                      style={{
                        marginTop: 4,
                        fontSize: 16,
                        fontWeight: 'bold',
                        color: P08_HISTORY_PAINTS.headingText,
                      }}
                    >
                      Thông tin ghi nhận
                    </Text>
                    <View testID="P08.detail.info">
                      <Box
                        card
                        padding="md"
                        style={[styles.flatCard, styles.infoRows]}
                      >
                        {infoRow('Kho', warehouseName, false, 'warehouse')}
                        {infoRow(
                          'Người thao tác',
                          opDisplay,
                          false,
                          'user',
                        )}
                        {infoRow(
                          'Thời gian',
                          heroEvent?.time && v.meta
                            ? p08TimeLabel(heroEvent.time, v.meta.timezone)
                            : 'Chưa ghi nhận',
                          true,
                          'clock',
                        )}
                      </Box>
                      {heroEvent?.fieldSources?.actorName.status === 'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT' ? (
                        <Text variant="caption" tone="muted">Hiển thị tên hiện tại của người đã thao tác.</Text>
                      ) : null}
                    </View>

                    <View style={styles.noteCard}>
                      <Text
                        style={{
                          fontSize: 15,
                          fontWeight: 'bold',
                          color: P08_HISTORY_PAINTS.headingText,
                        }}
                      >
                        Ghi chú
                      </Text>
                      <Text
                        style={{
                          fontSize: 14,
                          color: P08_HISTORY_PAINTS.detailText,
                          lineHeight: 20,
                        }}
                      >
                        {heroEvent?.note?.trim() || '—'}
                      </Text>
                    </View>

                    {heroEvent?.ownerNote ? (
                      <View style={styles.noteCard} testID="P08.detail.ownerNote">
                        <Text style={{fontSize: 15, fontWeight: 'bold', color: P08_HISTORY_PAINTS.headingText}}>Ghi chú phiếu hiện hành</Text>
                        <Text style={{fontSize: 14, color: P08_HISTORY_PAINTS.detailText, lineHeight: 20}}>{heroEvent.ownerNote.value}</Text>
                        <Text variant="caption" tone="muted">Thông tin hiện tại của phiếu, tách riêng ghi chú lịch sử.</Text>
                      </View>
                    ) : null}

                    <View testID="P08.detail.latest" style={{gap: 10}}>
                      {heroEvent ? <>
                      <Text variant="cardTitle" style={{fontSize: 16, fontWeight: '700', color: P08_HISTORY_PAINTS.headingText}}>
                        {latestSummary.coverage === 'COMPLETE' ? 'Hoạt động gần nhất' : 'Hoạt động trong phần đã tải'}
                      </Text>
                      {latestSummary.coverage !== 'COMPLETE' ? <Text variant="caption" tone="muted">{latestSummary.loaded} hoạt động đã tải.</Text> : null}
                      {latestSummary.event ? (
                        <Pressable style={styles.latestCard} accessibilityRole="button" accessibilityLabel="Xem dòng thời gian" onPress={() => setTab('timeline')}>
                          <View style={styles.latestIconBg}>
                            <AppIcon name="clock" size={21} color={P08_HISTORY_PAINTS.warningTextAndIcon} />
                          </View>
                          <View style={{flex: 1, gap: 4}}>
                            <Text style={{fontSize: 14, fontWeight: '600', color: P08_HISTORY_PAINTS.headingText}}>
                              {historyAction(latestSummary.event.action)}
                            </Text>
                            <Text variant="caption" tone="muted">
                              {latestSummary.event.time && v.meta ? p08TimeLabel(latestSummary.event.time, v.meta.timezone) : 'Chưa ghi nhận thời gian'}
                            </Text>
                            <Text variant="caption" tone="muted">
                              {recordedActor(latestSummary.event, warrantyActors) === '—' ? 'Chưa ghi nhận người thao tác' : recordedActor(latestSummary.event, warrantyActors)}
                            </Text>
                          </View>
                        </Pressable>
                      ) : <Text tone="muted">Chưa có hoạt động được ghi nhận.</Text>}
                      </> : <Text tone="muted">{v.detail.events.length} hoạt động đã tải.</Text>}
                    </View>
                    {resolvedSessionId ? (
                      <Button
                        label="Xem phiên quét"
                        variant="secondary"
                        style={styles.detailLink}
                        labelStyle={styles.detailLinkLabel}
                        leading={<AppIcon name="scan" color={P08_HISTORY_PAINTS.linkTextAndIcon}/>}
                        trailing={<P08ControlIcon name="chevron" color={P08_HISTORY_PAINTS.linkTextAndIcon}/>}
                        onPress={() => {
                          const latest = controller.snapshot();
                          if (!mounted.current || sessionRouteOwner.current.controller !== controller ||
                            sessionRouteOwner.current.onOpenSession !== onOpenSession ||
                            latest.scope !== state.scope || api.scopeKey() !== state.scope ||
                            p08ContextKey(contextRef.current) !== state.scope ||
                            latest.current.panel !== 'S02' || latest.current.recordId !== v.recordId ||
                            latest.current.activityId !== v.activityId || latest.current.detail !== v.detail ||
                            latest.current.meta !== v.meta || latest.current.loading || latest.current.error ||
                            v.loading || v.error) return;
                          // Opted-in evidence supplies a P08 GET target, not a P23/P03 session identity.
                          if (heroEvent?.scanSessionReadTarget) controller.session(resolvedSessionId);
                          else if (onOpenSession) onOpenSession(resolvedSessionId);
                          else controller.session(resolvedSessionId);
                        }}
                      />
                    ) : null}
                  </>
                ) : null}
                {tab === 'timeline' ? (
                  <>
                    {!v.detail.selectedActivity ? (
                      <Text tone="muted">Chưa chọn hoạt động</Text>
                    ) : null}
                    <Text
                      variant="cardTitle"
                      style={{
                        marginTop: 4,
                        fontSize: 16,
                        fontWeight: 'bold',
                        color: P08_HISTORY_PAINTS.headingText,
                      }}
                    >
                      Lịch sử thao tác
                    </Text>
                    <Box
                      card
                      padding="md"
                      style={[
                        styles.flatCard,
                        styles.timeline,
                        {
                          backgroundColor: P08_HISTORY_PAINTS.cardSurface,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: P08_HISTORY_PAINTS.cardBorder,
                          padding: 16,
                        },
                      ]}
                    >
                      {(() => {
                        type TimelineStepItem = {
                          key: string;
                          title: string;
                          timeLabel: string;
                          actor: string;
                          recorded: boolean;
                          isCurrent: boolean;
                          connected: boolean;
                          badge?: { label: string; bg: string; color: string };
                        };
                        // The event page is evidence of these events only, not missing milestones
                        // or the parent's latest event. Each actor/time belongs to its own row.
                        const steps: TimelineStepItem[] = rows.map((event, idx) => ({
                          key: event.activityId,
                          title: historyAction(event.action),
                          timeLabel: event.time && v.meta
                            ? p08TimeLabel(event.time, v.meta.timezone).replace(' ', ' · ')
                            : 'Chưa ghi nhận',
                          actor: recordedActor(event, warrantyActors),
                          recorded: true,
                          isCurrent: false,
                          connected: idx < rows.length - 1,
                        }));

                        if (steps.length === 0) {
                          return (
                            <Text tone="muted">
                              Chưa có hoạt động được ghi nhận.
                            </Text>
                          );
                        }

                        return steps.map((step, index) => {
                          const isLast = index === steps.length - 1;
                          return (
                            <View
                              style={styles.timelineRow}
                              key={step.key}
                            >
                              <View style={styles.timelineRail}>
                                {!isLast && (
                                  <View
                                    style={[
                                      styles.timelineLine,
                                      {
                                        position: 'absolute',
                                        top: 24,
                                        bottom: 0,
                                        width: 2.5,
                                        backgroundColor: step.connected ? P08_HISTORY_PAINTS.connectedStepLine : P08_HISTORY_PAINTS.pendingStepLineAndBorder,
                                      },
                                    ]}
                                  />
                                )}
                                <View
                                  style={[
                                    styles.timelineDot,
                                    {
                                      width: 28,
                                      height: 28,
                                      borderRadius: 14,
                                      backgroundColor: step.recorded ? P08_HISTORY_PAINTS.recordedStepSurface : P08_HISTORY_PAINTS.pendingStepSurface,
                                      borderWidth: step.recorded ? 0 : 2,
                                      borderColor: step.recorded ? 'transparent' : P08_HISTORY_PAINTS.pendingStepLineAndBorder,
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      zIndex: 2,
                                    },
                                  ]}
                                >
                                  {step.recorded ? (
                                    <SvgXml
                                      width={16}
                                      height={16}
                                      xml={P08_RECORDED_STEP_CHECK_XML}
                                    />
                                  ) : (
                                    <View
                                      style={{
                                        width: 8,
                                        height: 8,
                                        borderRadius: 4,
                                        backgroundColor: P08_HISTORY_PAINTS.pendingStepDot,
                                      }}
                                    />
                                  )}
                                </View>
                              </View>
                              <View
                                style={[
                                  styles.timelineBody,
                                  { paddingBottom: isLast ? 0 : 20 },
                                ]}
                              >
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: 6,
                                  }}
                                >
                                  <Text
                                    style={{
                                      fontSize: 15,
                                      fontWeight: 'bold',
                                      color: P08_HISTORY_PAINTS.headingText,
                                    }}
                                  >
                                    {step.title}
                                  </Text>
                                  {step.isCurrent ? (
                                    <View
                                      style={{
                                        backgroundColor: P08_HISTORY_PAINTS.latestStepSurface,
                                        borderRadius: 6,
                                        paddingHorizontal: 8,
                                        paddingVertical: 2,
                                      }}
                                    >
                                      <Text
                                        style={{
                                          color: P08_HISTORY_PAINTS.latestStepText,
                                          fontSize: 12,
                                          fontWeight: '600',
                                        }}
                                      >
                                        Mốc mới nhất
                                      </Text>
                                    </View>
                                  ) : null}
                                  {step.badge ? (
                                    <View
                                      style={{
                                        backgroundColor: step.badge.bg,
                                        borderRadius: 6,
                                        paddingHorizontal: 8,
                                        paddingVertical: 2,
                                      }}
                                    >
                                      <Text
                                        style={{
                                          color: step.badge.color,
                                          fontSize: 12,
                                          fontWeight: '600',
                                        }}
                                      >
                                        {step.badge.label}
                                      </Text>
                                    </View>
                                  ) : null}
                                </View>
                                <Text
                                  style={{
                                    fontSize: 13,
                                    color: P08_HISTORY_PAINTS.secondaryText,
                                    marginTop: 2,
                                  }}
                                >
                                  {step.timeLabel}
                                </Text>
                                {step.actor ? (
                                  <Text
                                    style={{ fontSize: 13, color: P08_HISTORY_PAINTS.secondaryText }}
                                  >
                                    {step.actor}
                                  </Text>
                                ) : null}
                              </View>
                            </View>
                          );
                        });
                      })()}
                    </Box>
                  </>
                ) : null}
            {tab === 'attachments' ? (
              <Box
                card
                padding="lg"
                gap="sm"
                align="center"
                style={styles.flatCard}
              >
                <AppIcon
                  name="document"
                  color={theme.colors.textMuted}
                  size={30}
                />
                <Text variant="cardTitle">Tệp đính kèm</Text>
                <Text variant="caption" tone="muted">
                  Tệp chỉ được đọc tại màn chủ sở hữu sau khi kiểm tra lại
                  quyền.
                </Text>
                {v.detail.recordTarget?.attachments &&
                v.detail.recordTarget.detail &&
                (v.detail.recordTarget.detail.kind !== 'warranty' ||
                  onOpenWarranty) ? (
                  <Button
                    label="Mở tệp tại chứng từ"
                    onPress={() => {
                      const target = v.detail!.recordTarget!.detail!;
                      if (target.kind === 'warranty')
                        onOpenWarranty?.(target.id, 'files');
                      else onOpenDocument(target.kind, target.id, 'files');
                    }}
                  />
                ) : !v.detail.recordTarget &&
                  v.detail.selectedActivity?.attachments.canOpen &&
                  v.detail.selectedActivity.source === 'DOCUMENT' &&
                  ['INBOUND', 'OUTBOUND'].includes(
                    v.detail.selectedActivity.business,
                  ) ? (
                  <Button
                    label="Mở tệp tại chứng từ"
                    onPress={() => {
                      const event = v.detail!.selectedActivity!;
                      onOpenDocument(
                        event.business === 'INBOUND' ? 'inbound' : 'outbound',
                        p08Identity(event.recordId).uuid,
                        'files',
                      );
                    }}
                  />
                ) : (
                  <Text tone="muted">Nguồn chưa cấp liên kết đọc tệp.</Text>
                )}
              </Box>
            ) : null}



            {v.detail.selectedActivity?.source === 'NFC' && onOpenNfc ? (
              <Button
                label="Xem thao tác NFC"
                onPress={() => {
                  const event = v.detail!.selectedActivity!;
                  onOpenNfc(event.recordId, event.activityId);
                }}
              />
            ) : null}
              </>
            );
          })()
        ) : null}
        {v.panel === 'S03' && v.batch ? (
          v.batch.sessionProjection ? <P08VerifiedSession data={v.batch.sessionProjection} context={context}
            disabled={v.loading || !!v.error} warehouseName={verifiedWarehouseName}
            onOpenDocument={onOpenDocument} onOpenWarranty={onOpenWarranty}/> :
            <P08LiveSessionPresentation batch={v.batch} warehouseName={verifiedWarehouseName} sourceState={v.meta?.sources.SCAN.status}
              hasMore={paging?.hasMore ?? false} loading={v.loading} hasError={!!v.error} renderEvent={eventCard}/>
        ) : v.panel === 'S03' && !v.loading && !v.error ? (
          <Text tone="muted">Chưa có dữ liệu phiên quét.</Text>
        ) : null}
        {v.panel === 'S01' && rows.length>0
          ? <View style={{gap:10}}>{rows.map(e => (
              <Pressable
                key={e.activityId}
                testID={'P08.activity.'+e.activityId}
                accessibilityRole="button"
                accessibilityLabel="Xem chi tiết"
                onPress={() => {
                  setTab('info');
                  controller.detail(e);
                }}
              >
                {eventCard(e, true)}
              </Pressable>
            ))}</View>
          : null}
        {v.panel === 'S04' && v.summary ? (
          <>
            <Box card padding="lg" gap="md" style={styles.flatCard}>
              <Text variant="cardTitle">Tổng quan hoạt động</Text>
              <Text variant="caption" tone="muted">
                {dateText} · {warehouseName}
              </Text>
              <View style={styles.summaryGrid}>
                {v.summary.groups
                  .filter(group => group.business !== 'OTHER')
                  .map(group => {
                    const source = groupSource(group.business);
                    const sourceState = source
                      ? v.meta?.sources[source].status
                      : undefined;
                    const excluded =
                      sourceState === 'FORBIDDEN' ||
                      sourceState === 'NOT_REQUESTED' ||
                      sourceState === 'UNAVAILABLE' ||
                      (group.business === 'INBOUND' &&
                        !context.user?.permissions?.includes('inbound.view')) ||
                      (group.business === 'OUTBOUND' &&
                        !context.user?.permissions?.includes('outbound.view'));
                    const item = eventPresentation({
                      business: group.business,
                      source:
                        group.business === 'INBOUND' ||
                        group.business === 'OUTBOUND'
                          ? 'DOCUMENT'
                          : (group.business as P08Source),
                    } as P08Event);
                    return (
                      <View style={styles.summaryCell} key={group.business}>
                        <View
                          style={[
                            styles.summaryTile,
                            { backgroundColor: item.soft },
                          ]}
                        >
                          <View style={styles.summaryIcon}>
                            <P08OperationIcon
                              business={group.business}
                              size={23}
                            />
                          </View>
                          <Text variant="metric">
                            {excluded ? '—' : group.availableTotal}
                          </Text>
                          <Text variant="caption">{item.label}</Text>
                        </View>
                      </View>
                    );
                  })}
                <View style={styles.summaryCell}>
                  <View
                    style={[
                      styles.summaryTile,
                      { backgroundColor: theme.colors.primary },
                    ]}
                  >
                    <View style={styles.summaryIcon}>
                      <Text accessible={false} style={styles.summaryTotalIcon}>Σ</Text>
                    </View>
                    <Text variant="metric" style={styles.whiteText}>
                      {v.summary.grandTotal ?? v.summary.availableTotal}
                    </Text>
                    <Text variant="caption" style={styles.whiteText}>
                      {v.summary.grandTotal === null ? 'Khả dụng' : 'Tổng cộng'}
                    </Text>
                  </View>
                </View>
              </View>
              <Text variant="caption" tone="muted">
                Phần khả dụng: {v.summary.availableTotal} hoạt động; không phải
                số lượng hàng hay tổng số phiếu.
              </Text>
            </Box>
            <Box card padding="lg" gap="sm" style={styles.flatCard}>
              <View style={styles.listMeta}>
                <Text variant="cardTitle">Danh sách hoạt động</Text>
                <Badge
                  label={v.summary.grandTotal===null?`Khả dụng ${v.summary.availableTotal}`:`Tổng ${v.summary.grandTotal}`}
                  tone="primary"
                />
              </View>
              <View style={styles.groupList}>
                {v.summary.groups
                  .filter(
                    group =>
                      group.business !== 'OTHER' || group.availableTotal > 0,
                  )
                  .map(group => {
                    const src = groupSource(group.business);
                    const sourceState = src
                      ? v.meta?.sources[src].status
                      : undefined;
                    const excluded =
                      sourceState === 'FORBIDDEN' ||
                      sourceState === 'NOT_REQUESTED' ||
                      sourceState === 'UNAVAILABLE' ||
                      (group.business === 'INBOUND' &&
                        !context.user?.permissions?.includes('inbound.view')) ||
                      (group.business === 'OUTBOUND' &&
                        !context.user?.permissions?.includes('outbound.view'));
                    const item =
                      presentation[
                        (presentation[
                          group.business as Exclude<BusinessKey, 'ALL'>
                        ]
                          ? group.business
                          : 'OTHER') as Exclude<BusinessKey, 'ALL'>
                      ];
                    const forbidden =
                      sourceState === 'FORBIDDEN' ||
                      (group.business === 'INBOUND' &&
                        !context.user?.permissions?.includes('inbound.view')) ||
                      (group.business === 'OUTBOUND' &&
                        !context.user?.permissions?.includes('outbound.view'));
                    return (
                      <Pressable
                        key={group.business}
                        accessibilityRole="button"
                        accessibilityLabel={`Xem ${businessLabel(
                          group.business,
                        )}`}
                        accessibilityState={{ disabled: excluded }}
                        disabled={excluded}
                        onPress={() => controller.drilldown(group.business)}
                        style={[
                          styles.groupRow,
                          { borderColor: theme.colors.divider },
                        ]}
                      >
                        <View
                          style={[
                            styles.groupIcon,
                            { backgroundColor: item.soft },
                          ]}
                        >
                          <P08OperationIcon
                            business={group.business}
                            size={24}
                          />
                        </View>
                        <Text style={styles.flex}>
                          {businessLabel(group.business)}
                        </Text>
                        {excluded ? (
                          <Badge
                            label={
                              forbidden ? 'Không có quyền' : 'Chưa khả dụng'
                            }
                            tone={forbidden ? 'danger' : 'warning'}
                          />
                        ) : (
                          <Badge
                            label={`${group.availableTotal} hoạt động`}
                            tone={group.business==='INBOUND'?'success':group.business==='WARRANTY'?'warning':group.business==='OTHER'||group.business==='SCAN'?'neutral':'primary'}
                            ink={group.business==='NFC'?HN_OPERATIONS.nfc.ink:undefined}
                            soft={group.business==='NFC'?HN_OPERATIONS.nfc.soft:undefined}
                          />
                        )}
                        <AppIcon
                          name="chevron-right"
                          color={theme.colors.textMuted}
                          size={17}
                        />
                      </Pressable>
                    );
                  })}
              </View>
            </Box>
          </>
        ) : null}
        {!v.loading &&
        !v.error &&
        v.meta &&
        v.panel === 'S01' &&
        !rows.length ? (
          partial || (documentScope&&documentUnavailable)?<Box card padding="lg" style={styles.flatCard}>
            <Text>
              {v.filters.keyword ||
              v.filters.status ||
              v.filters.date_mode !== 'ALL' ||
              (v.filters.business && v.filters.business !== 'ALL') ||
              (v.filters.source && v.filters.source !== 'ALL')
                ? documentScope && documentUnavailable
                  ? 'Nguồn chứng từ chưa được đọc; chưa thể kết luận không có chứng từ.'
                  : 'Không có hoạt động khớp bộ lọc.'
                : 'Nguồn đã đọc không có hoạt động.'}
            </Text>
          </Box>:<>
            <View style={{borderWidth:1,borderColor:P08_REFERENCE.dateBorder,borderRadius:12,backgroundColor:P08_REFERENCE.canvas,paddingHorizontal:18,paddingVertical:28,alignItems:'center'}}>
              <View style={{marginTop:0.8125}}><P08ControlIcon name="history" size={28} color={P08_REFERENCE.tabText}/></View>
              <Text style={{width:'100%',textAlign:'center',marginTop:12,marginBottom:12,fontSize:21,lineHeight:29.4,fontWeight:'700',color:'#243F56'}}>Không có kết quả phù hợp</Text>
              <Text style={{width:'100%',textAlign:'center',fontSize:16,lineHeight:24,color:'#59728A'}}>Bạn có thể bỏ từ khóa, ngày và trạng thái. Loại nghiệp vụ đang chọn được giữ nguyên.</Text>
            </View>
            {hasReadConditions?<Pressable accessibilityRole="button" accessibilityLabel="Bỏ điều kiện lọc" onPress={clearReadConditions}
              style={{marginTop:2,minHeight:44,paddingVertical:1,paddingHorizontal:6,borderWidth:1,borderColor:'#D9E9F9',borderRadius:10,backgroundColor:'#EFF8FF',alignItems:'center',justifyContent:'center'}}>
              <Text style={{textAlign:'center',fontSize:18,lineHeight:24.3,color:'#006A90'}}>Bỏ điều kiện lọc</Text>
            </Pressable>:null}
          </>
        ) : null}
        {v.panel !== 'S04' && paging?.hasMore ? (
          <Button
            label="Tải thêm hoạt động"
            disabled={v.loading}
            onPress={() => {
              controller.load(true);
            }}
          />
        ) : null}
      </Page>
      <P08FilterDialog
        visible={filterOpen}
        referenceLayout={Platform.OS !== 'web' && v.panel === 'S01' &&
          (v.filters.source ?? 'ALL') === 'ALL' && filterSection === 'all'}
        statusGroups={v.meta?.statusGroups}
        subtitle={
          v.panel === 'S04'
            ? 'Hoạt động theo ngày'
            : filterSection === 'dates'
            ? undefined
            : listBusinesses.find(
                b => b.key === (v.filters.business ?? 'ALL'),
              )?.label ?? 'Tất cả'
        }
        isSummary={v.panel === 'S04'}
        section={filterSection}
        sourcesVisible={v.filters.source !== 'DOCUMENT' && v.panel !== 'S04'}
        statusOptions={[
          ...new Set(
            rows
              .map(row => row.status)
              .filter((value): value is string => !!value),
          ),
        ]}
        filters={v.filters}
        timezone={v.meta?.timezone}
        onCancel={() => setFilterOpen(false)}
        onApply={filters => {
          setFilterOpen(false);
          controller.filters(filters);
        }}
      />
      <Dialog visible={!!copyNotice} title="Sao chép mã chứng từ" message={copyNotice}
        onDismiss={()=>setCopyNotice(undefined)}
        footer={<Button label="Đóng" variant="secondary" onPress={()=>setCopyNotice(undefined)}/>}/>
      <Dialog
        visible={sortOpen}
        title="Sắp xếp lịch sử"
        showCloseButton={true}
        panelMaxWidth={400}
        onDismiss={() => setSortOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', width: '100%' }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hủy"
              onPress={() => setSortOpen(false)}
              style={{
                paddingVertical: 10,
                paddingHorizontal: 20,
                backgroundColor: P08_HISTORY_PAINTS.sortCancelSurface,
                borderColor: P08_HISTORY_PAINTS.sortCancelBorder,
                borderWidth: 1,
                borderRadius: 8,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: P08_HISTORY_PAINTS.sortSelectionAccent, fontWeight: 'bold', fontSize: 14 }}>Hủy</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Xong"
              onPress={() => {
                setSortMode(tempSortMode);
                setSortOpen(false);
              }}
              style={{
                paddingVertical: 10,
                paddingHorizontal: 20,
                backgroundColor: P08_HISTORY_PAINTS.sortSelectionAccent,
                borderRadius: 8,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: P08_HISTORY_PAINTS.sortActionText, fontWeight: 'bold', fontSize: 14 }}>Áp dụng</Text>
            </Pressable>
          </View>
        }
      >
        <View style={{ gap: 10, paddingVertical: 4 }}>
          {[
            { id: 'ORIGINAL', label: 'Thứ tự ban đầu' },
            { id: 'NEWEST', label: 'Mới nhất', testHint: 'Mới nhất trước' },
            { id: 'OLDEST', label: 'Cũ nhất' },
          ].map(opt => {
            const selected = tempSortMode === opt.id;
            return (
              <Pressable
                key={opt.id}
                accessibilityRole="radio"
                accessibilityLabel={opt.testHint || opt.label}
                accessibilityState={{ selected }}
                onPress={() => setTempSortMode(opt.id as HistorySort)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: selected ? P08_HISTORY_PAINTS.sortSelectionAccent : P08_HISTORY_PAINTS.sortChoiceBorder,
                  backgroundColor: selected ? P08_HISTORY_PAINTS.sortSelectedSurface : P08_HISTORY_PAINTS.sortChoiceSurface,
                }}
              >
                <View
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 9,
                    borderWidth: 2,
                    borderColor: selected ? P08_HISTORY_PAINTS.sortSelectionAccent : P08_HISTORY_PAINTS.sortRadioBorder,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginRight: 12,
                  }}
                >
                  {selected && (
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        backgroundColor: P08_HISTORY_PAINTS.sortSelectionAccent,
                      }}
                    />
                  )}
                </View>
                <Text style={{ fontSize: 15, color: selected ? P08_HISTORY_PAINTS.sortSelectionAccent : P08_HISTORY_PAINTS.sortChoiceText, fontWeight: selected ? '600' : 'normal' }}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Dialog>
    </>
  );
}
