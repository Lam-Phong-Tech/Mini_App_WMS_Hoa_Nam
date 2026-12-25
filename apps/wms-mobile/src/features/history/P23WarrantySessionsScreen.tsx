import { P23_FILTER_PAINTS } from '../../theme/reference/presenterPaints';
import { Input } from '../../ui/Input';
import { HnHomeIcon } from '../../ui/HnHomeIcon';
import { HN_UI, UI_KIT_METRICS } from '../../theme/uiKitV3';
import { todayVietnamIso, formatVietnamDateValue } from '../../time/vietnamTime';
import {SCANNER_REFERENCE_COLORS} from '../../theme/reference/scannerReference';
import {ThemeProvider} from '../../theme/ThemeProvider';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { HistoryFilterBar } from './HistoryFilterBar';
import { p08CalendarDays, p08DateLabel } from './p08Dates';

function promptWebDatePicker(initialDate: string, onSelect: (date: string) => void) {
  // Keep browser-only date input types local; the native compiler has no DOM lib.
  const browserDocument = (globalThis as typeof globalThis & {
    document?: {
      createElement(tag: 'input'): {
        type: string;
        value: string;
        style: Record<string, string>;
        onchange?: () => void;
        onblur?: () => void;
        remove(): void;
        click(): void;
        showPicker?(): void;
      };
      body: { appendChild(input: unknown): void };
    };
  }).document;
  if (!browserDocument) return;
  const input = browserDocument.createElement('input');
  input.type = 'date';
  input.value = initialDate;
  input.style.position = 'fixed';
  input.style.top = '0px';
  input.style.left = '0px';
  input.style.opacity = '0';
  input.style.pointerEvents = 'none';
  input.style.zIndex = '999999';
  browserDocument.body.appendChild(input);

  input.onchange = () => {
    if (input.value) {
      onSelect(input.value);
    }
    input.remove();
  };
  input.onblur = () => {
    setTimeout(() => input.remove(), 500);
  };
  if (typeof input.showPicker === 'function') {
    input.showPicker();
  } else {
    input.click();
  }
}

function shiftMonth(monthIso: string, step: number): string {
  const at = new Date(monthIso + '-01T00:00:00Z');
  at.setUTCMonth(at.getUTCMonth() + step);
  return at.toISOString().slice(0, 7);
}
import { Text } from '../../ui/Text';
import { Button } from '../../ui/Button';
import { toAppError, type AppError } from '../../errors/AppError';
import {
  createLinkedHistoryRead,
  type ScanSessionRow,
} from '../../services/wms/linkedHistoryRead';
import {
  createP09Service,
  type P09Case,
  type P09Filters,
  type P09Event,
} from '../../services/wms/p09Warranty';
import type { P08Context } from '../../services/wms/p08Types';
import { useOwnerRead } from './useOwnerRead';
import {useP23CurrentActorReference} from './useP23CurrentActorReference';
import { useHardwareBack } from '../../app/useHardwareBack';
import { captureSessionScope,isSessionScopeCurrent } from '../../auth/session';
import type {OwnerDocumentTarget} from '../../app/ownerNavigation';
import type {P23V4Link} from '../../services/wms/p23V4Projection';
import {p23RelatedNavigation} from './p23RelatedNavigation';
import { HistoryFrame } from './HistoryFrame';
import {
  P23CaseCard,
  P23SessionCard,
  p23SessionDayGroups,
  P23WarrantyDetail,
  P23RecordedSessionDetail,
  P23Tabs,
  P23ListFilters,
  p23Styles as s,
  p23WarrantyStatus,
} from './P23Presentation';
import {
  historyCount as show,
  historyInstant as instant,
  historyStatus,
  historySource,
  historyDay,
} from './historyPresentation';
import { P08FilterDialog } from './P08FilterDialog';
import { Dialog } from '../../ui/Dialog';
import type { P08Filters } from '../../services/wms/p08Types';
import { verifiedHistoryPage, type HistoryWindow } from './historyPaging';
const canRetainHistory = (error?: AppError) =>
  !error ||
  ['network', 'timeout'].includes(error.kind) ||
  (error.kind === 'http' && (error.status ?? 0) >= 500);
export function P23WarrantySessionsScreen(props:React.ComponentProps<typeof P23WarrantySessionsScreenContent>){
  return <ThemeProvider fontFamily={props.kind==='sessions'?(Platform.OS==='web'?'Arial':'Arimo'):Platform.OS==='web'?'Public Sans':undefined}
    referenceFontMetrics={props.kind==='sessions'}><P23WarrantySessionsScreenContent {...props}/></ThemeProvider>;
}
function P23WarrantySessionsScreenContent({
  context,
  kind,
  initialCaseId,
  initialSessionId,
  onBack,
  onComponents,
  onOpenDocument,
  onOpenComponentIssue,
  footer,
}: {
  context: P08Context;
  kind: 'warranty' | 'sessions';
  initialCaseId?: string;
  initialSessionId?: string;
  onBack(): void;
  onComponents(caseId: string): void;
  onOpenDocument?:(target:OwnerDocumentTarget)=>void;
  onOpenComponentIssue?:(caseId:string,documentId:string)=>void;
  footer?: React.ReactNode;
}) {
  const ctx = useRef(context);
  const listScroll = useRef(0);
  ctx.current = context;
  const api = useMemo(() => createLinkedHistoryRead(() => ctx.current, undefined, { p23Contract: 'supported-v3-v4',p23Revision:'p23-session-evidence-r3' }), []),
    warranty = useMemo(() => createP09Service(() => ctx.current), []);
  const [caseId, setCaseId] = useState(initialCaseId),
    [sessionId, setSessionId] = useState(initialSessionId),
    [query, setQuery] = useState(''),
    [draftQuery, setDraftQuery] = useState(''),
    [statusFilter, setStatusFilter] = useState('ALL'),
    [sessionSource, setSessionSource] = useState('ALL'),
    [sessionStatus, setSessionStatus] = useState('ALL'),
    [dates, setDates] = useState<{ from: string; to: string }>(),
    [paging, setPaging] = useState<{ page: number } | { cursor: string }>({
      page: 1,
    }),
    [eventCursor, setEventCursor] = useState<string>();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [draftDates, setDraftDates] = useState<{ from: string; to: string }>();
  const [calendarTarget, setCalendarTarget] = useState<'from' | 'to' | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<string>(todayVietnamIso().slice(0, 7));
  const [statusPickerOpen, setStatusPickerOpen] = useState(true);
  const [draftOptions, setDraftOptions] = useState({
    status: 'ALL',
    field: 'created_at',
    sessionStatus: 'ALL',
  });
  const [viewedCaseId, setViewedCaseId] = useState<string>();
  const [recordedTechnicalVisible,setRecordedTechnicalVisible]=useState(false);
  const [viewedSessionId, setViewedSessionId] = useState<string>();
  const [filterOpen, setFilterOpen] = useState(false),
    [reader, setReader] = useState<{ binding: string; result: ReadData; text: string }>();
  const [caseRows, setCaseRows] = useState<P09Case[]>([]),
    [sessionRows, setSessionRows] = useState<ScanSessionRow[]>([]),
    [rowsBinding, setRowsBinding] = useState('');
  const [pagingBinding, setPagingBinding] = useState('');
  const [eventPaging, setEventPaging] = useState<
      { page: number } | { cursor: string }
    >({ page: 1 }),
    [dateField, setDateField] = useState<
      'created_at' | 'received_at' | 'returned_at'
    >('created_at');
  const scope =
      kind === 'warranty' ? warranty.contextKey() : api.scopeKey('P23'),
    generation = captureSessionScope().generation;
  const listBinding = JSON.stringify([
    scope,
    generation,
    kind,
    query,
    dates,
    dateField,
    statusFilter,
    sessionSource,
    sessionStatus,
  ]);
  const activePaging = pagingBinding === listBinding ? paging : { page: 1 };
  const timelineBinding = JSON.stringify([
    scope,
    generation,
    kind,
    caseId,
    sessionId,
  ]);
  type SessionEvent = Awaited<ReturnType<typeof api.session>>['events'][number];
  const listPages = useRef<{
    binding: string;
    cases?: HistoryWindow<P09Case>;
    sessions?: HistoryWindow<ScanSessionRow>;
  }>({ binding: '' });
  const eventPages = useRef<{
    binding: string;
    cases?: HistoryWindow<P09Event>;
    sessions?: HistoryWindow<SessionEvent>;
  }>({ binding: '' });
  const readKey = JSON.stringify([
    scope,
    generation,
    kind,
    caseId,
    sessionId,
    query,
    statusFilter,
    sessionSource,
    sessionStatus,
    dates,
    dateField,
    activePaging,
    eventPaging,
    eventCursor,
  ]);
  type PageWithWindow<T, P> = Omit<P, 'items'> & {
    items: readonly T[];
    window: HistoryWindow<T>;
  };
  type ReadData = {
    record?: P09Case;
    recordError?: AppError;
    eventsError?: AppError;
    cases?: PageWithWindow<P09Case, Awaited<ReturnType<typeof warranty.list>>>;
    events?: PageWithWindow<
      P09Event,
      Awaited<ReturnType<typeof warranty.events>>
    >;
    sessions?: PageWithWindow<
      ScanSessionRow,
      Awaited<ReturnType<typeof api.sessions>>
    >;
    session?: Omit<Awaited<ReturnType<typeof api.session>>, 'events'> & {
      events: readonly SessionEvent[];
      window: HistoryWindow<SessionEvent>;
    };
  };
  const read = useOwnerRead<ReadData>(readKey, async signal => {
    if (caseId) {
      const [record, events] = await Promise.allSettled([
        warranty.detail(caseId),
        (async () => {
          const result = await warranty.events(caseId, {
            ...eventPaging,
            sort: 'event_at_asc',
            per_page: 20,
          });
          const window = verifiedHistoryPage(
            eventPages.current.binding === timelineBinding
              ? eventPages.current.cases
              : undefined,
            result,
            eventPaging,
            event => event.event_id,
          );
          return { ...result, items: window.items, window };
        })(),
      ]);
      return {
        record: record.status === 'fulfilled' ? record.value : undefined,
        events: events.status === 'fulfilled' ? events.value : undefined,
        recordError:
          record.status === 'rejected' ? toAppError(record.reason) : undefined,
        eventsError:
          events.status === 'rejected' ? toAppError(events.reason) : undefined,
      };
    }
    if (sessionId) {
      const result = await api.session(sessionId, eventCursor, signal);
      const window = verifiedHistoryPage(
        eventPages.current.binding === timelineBinding
          ? eventPages.current.sessions
          : undefined,
        { items: result.events, meta: result },
        { cursor: eventCursor },
        event => event.id,
      );
      return { session: { ...result, events: window.items, window } };
    }
    if (kind === 'warranty') {
      const result = await warranty.list({
        ...activePaging,
        per_page: 20,
        ...(query ? { search: query } : {}),
        ...(statusFilter !== 'ALL'
          ? { status: statusFilter as P09Filters['status'] }
          : {}),
        ...(dates
          ? { date_mode: 'RANGE' as const, date_field: dateField, ...dates }
          : {}),
      } as P09Filters);
      const window = verifiedHistoryPage(
        listPages.current.binding === listBinding
          ? listPages.current.cases
          : undefined,
        result,
        activePaging,
        item => item.warranty_case_id,
      );
      return { cases: { ...result, items: window.items, window } };
    }
    const result = await api.sessions(
      {
        ...activePaging,
        ...(query ? { keyword: query } : {}),
        ...(sessionSource !== 'ALL' ? { source_type: sessionSource } : {}),
        ...(sessionStatus !== 'ALL' ? { status: sessionStatus } : {}),
        ...(dates
          ? { date_mode: 'RANGE', date_field: 'created_at', ...dates }
          : { date_mode: 'ALL' }),
      },
      signal,
    );
    const window = verifiedHistoryPage(
      listPages.current.binding === listBinding
        ? listPages.current.sessions
        : undefined,
      { items: result.items, meta: result },
      activePaging,
      item => item.id,
    );
    return { sessions: { ...result, items: window.items, window } };
  });
  useEffect(() => {
    setReader(undefined);
    setFilterOpen(false);
    setOptionsOpen(false);
    setViewedCaseId(undefined);
    setViewedSessionId(undefined);
  }, [scope, generation]);
  const back = () => {
    if (optionsOpen) {
      setOptionsOpen(false);
      return;
    }
    if (filterOpen) {
      setFilterOpen(false);
      return;
    }
    if (reader) {
      setReader(undefined);
      return;
    }
    if (caseId && !initialCaseId) {
      setCaseId(undefined);
      setEventPaging({ page: 1 });
    } else if (sessionId && !initialSessionId) {
      setSessionId(undefined);
      setEventCursor(undefined);
    } else onBack();
  };
  useHardwareBack(() => {
    back();
    return true;
  });
  const lastList = useRef<
    { binding: string; data: typeof read.data } | undefined
  >(undefined);
  const lastDetail = useRef<
    { binding: string; data: typeof read.data; result: ReadData } | undefined
  >(undefined);
  if (read.data?.cases || read.data?.sessions)
    lastList.current = { binding: listBinding, data: read.data };
  const recoverable = canRetainHistory(read.error);
  if (!recoverable) {
    lastList.current = undefined;
    listPages.current = { binding: '' };
    eventPages.current = { binding: '' };
    lastDetail.current = undefined;
  }
  const priorDetail =
    recoverable && lastDetail.current?.binding === timelineBinding
      ? lastDetail.current.data
      : undefined;
  const protectedDetailError =
    !canRetainHistory(read.data?.recordError) ||
    !canRetainHistory(read.data?.eventsError);
  if (protectedDetailError) lastDetail.current = undefined;
  const detailData =
    read.data ?? (!protectedDetailError ? priorDetail : undefined);
  const timelineEvents =
    detailData?.events ??
    (read.data?.eventsError && !protectedDetailError
      ? priorDetail?.events
      : undefined);
  if (read.data?.record || read.data?.session)
    lastDetail.current = {
      binding: timelineBinding,
      result: read.data,
      data: {
        ...read.data,
        events: protectedDetailError ? read.data.events : timelineEvents,
      },
    };
  const retainedList =
    !caseId &&
    !sessionId &&
    lastList.current?.binding === listBinding &&
    recoverable
      ? lastList.current?.data
      : undefined;
  const cases = read.data?.cases ?? retainedList?.cases;
  const sessions = read.data?.sessions ?? retainedList?.sessions;
  // Capabilities describe the authenticated source, independently of date,
  // keyword, status and page. Retain only this metadata while a new GET runs;
  // business rows still follow their complete filter binding above.
  const sessionCapabilityKey=JSON.stringify([scope,generation,kind,sessionSource]);
  const sessionCapabilities=useRef<{key:string;options:readonly string[]}|undefined>(undefined);
  if(read.data?.sessions)sessionCapabilities.current={key:sessionCapabilityKey,
    options:[...(read.data.sessions.sessionStatusOptions??[])]};
  if(!recoverable||read.error?.code==='P23_FILTER_SOURCE_UNAVAILABLE')sessionCapabilities.current=undefined;
  const sessionStatusOptions=sessionCapabilities.current?.key===sessionCapabilityKey
    ?sessionCapabilities.current.options:[];
  // Source choices are observed categories, not the rows of the current page.
  // An empty keyword/date result must not remove a previously decoded choice.
  // Keep only category codes; business rows still use the full binding above.
  const sourceChoicesKey=JSON.stringify([scope,generation,kind]);
  const observedSessionSources=useRef<{key:string;values:string[]}|undefined>(undefined);
  if(observedSessionSources.current?.key!==sourceChoicesKey||!recoverable)
    observedSessionSources.current={key:sourceChoicesKey,values:[]};
  if(recoverable&&read.data?.sessions)
    observedSessionSources.current.values=[...new Set([
      ...observedSessionSources.current.values,
      ...read.data.sessions.items.map(row=>row.sourceType).filter((value):value is string=>!!value&&value.length<=50),
    ])];
  const sessionSourceChoices=[...new Set(['ALL',sessionSource,'LOOKUP',
    ...(observedSessionSources.current?.key===sourceChoicesKey?observedSessionSources.current.values:[])])];
  const selectSessionSource = (source: string) => {
    setSessionSource(source);
    // Status belongs to its source. Never send LOOKUP's receipt status to legacy batches.
    setSessionStatus('ALL');
    listScroll.current = 0;
  };
  const visibleCaseRows =
    recoverable && rowsBinding === listBinding ? caseRows : [];
  const visibleSessionRows =
    recoverable && rowsBinding === listBinding ? sessionRows : [];
  useEffect(() => {
    setPaging({ page: 1 });
    setEventCursor(undefined);
    setCaseRows([]);
    setSessionRows([]);
  }, [listBinding]);
  useEffect(()=>setRecordedTechnicalVisible(false),[scope,generation,sessionId]);
  useEffect(() => {
    if (caseId || sessionId || draftQuery.trim() === query) return;
    const timer = setTimeout(() => setQuery(draftQuery.trim()), 250);
    return () => clearTimeout(timer);
  }, [draftQuery, query, caseId, sessionId]);
  useEffect(() => {
    if (read.data?.cases) {
      setRowsBinding(listBinding);
      setCaseRows([...read.data.cases.items]);
      listPages.current = {
        binding: listBinding,
        cases: read.data.cases.window,
      };
    }
    if (read.data?.sessions) {
      setRowsBinding(listBinding);
      setSessionRows([...read.data.sessions.items]);
      listPages.current = {
        binding: listBinding,
        sessions: read.data.sessions.window,
      };
    }
    if (read.data?.events)
      eventPages.current = {
        binding: timelineBinding,
        cases: read.data.events.window,
      };
    if (read.data?.session)
      eventPages.current = {
        binding: timelineBinding,
        sessions: read.data.session.window,
      };
  }, [read.data, listBinding, timelineBinding]);
  const record = detailData?.record;
  const sessionData = detailData?.session;
  const latestActorRead=useP23CurrentActorReference(api,sessionData,scope+':'+generation);
  const readerResult = read.data ?? (lastDetail.current?.binding === timelineBinding
    ? lastDetail.current.result : undefined);
  const readerAllowed = recoverable && !protectedDetailError && !!(record || sessionData) && !!readerResult;
  // Retained reads keep their verified result identity. A successful replacement
  // may redact any field, so no copied text reaches even a hidden dialog after it.
  const readerCurrent = readerAllowed && reader?.binding === timelineBinding && reader.result === readerResult;
  const readerText = readerCurrent ? reader?.text : undefined;
  useEffect(() => {
    if (reader && !readerCurrent) setReader(undefined);
  }, [reader, readerCurrent]);
  const openReader = (text: string) => {
    if (readerAllowed && readerResult)
      setReader({ binding: timelineBinding, result: readerResult, text });
  };
  const relatedAuth=captureSessionScope();
  const relatedCurrent=useRef({scope,generation,sessionData,readerAllowed,onOpenDocument,onOpenComponentIssue});
  relatedCurrent.current={scope,generation,sessionData,readerAllowed,onOpenDocument,onOpenComponentIssue};
  const openRelated=(link:P23V4Link)=>{
    const live=relatedCurrent.current;
    if(!readerAllowed||!live.readerAllowed||!isSessionScopeCurrent(relatedAuth)||api.scopeKey('P23')!==scope
      ||live.scope!==scope||live.generation!==generation||live.sessionData!==sessionData
      ||live.onOpenDocument!==onOpenDocument||live.onOpenComponentIssue!==onOpenComponentIssue||!sessionData?.evidence)return;
    const target=p23RelatedNavigation(link,sessionData.evidence.relatedDocuments,context.session?.activeWarehouseId??'',context.user?.permissions??[]);
    if(target?.owner==='document')onOpenDocument?.(target.target);
    else if(target?.owner==='component')onOpenComponentIssue?.(target.caseId,target.documentId);
  };
  const eventsMeta = timelineEvents?.meta as
    | Record<string, unknown>
    | undefined;
  const panel = caseId
    ? 'S02'
    : sessionId
    ? 'S04'
    : kind === 'warranty'
    ? 'S01'
    : 'S03';
  const next = cases?.meta ?? sessions ?? timelineEvents?.meta;

  const openDates = () => {
    setReader(undefined);
    setFilterOpen(true);
  };
  const handleDateChange = (field: 'from' | 'to', isoDate: string) => {
    setDraftDates(prev => {
      const today = todayVietnamIso();
      const currentFrom = prev?.from || today;
      const currentTo = prev?.to || today;
      if (field === 'from') {
        return { from: isoDate, to: currentTo < isoDate ? isoDate : currentTo };
      } else {
        return { from: currentFrom > isoDate ? isoDate : currentFrom, to: isoDate };
      }
    });
  };
  const openOptions = () => {
    setDraftOptions({ status: statusFilter, field: dateField, sessionStatus });
    setDraftDates(dates ?? { from: todayVietnamIso(), to: todayVietnamIso() });
    setCalendarTarget(null);
    setCalendarMonth((dates?.from || todayVietnamIso()).slice(0, 7));
    setStatusPickerOpen(true);
    setOptionsOpen(true);
  };
  const hasConditions =
    !!dates ||
    statusFilter !== 'ALL' ||
    sessionSource !== 'ALL' ||
    sessionStatus !== 'ALL' ||
    dateField !== 'created_at';
  const reload = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Tải lại dữ liệu"
      accessibilityState={{ disabled: read.loading, busy: read.loading }}
      style={[s.controlLink,sessionId&&s.recordedReload]}
      onPress={() => {
        if (!read.loading) read.retry();
      }}
    >
      <Text style={sessionId?s.detailSmall:s.controlText}>
        {read.loading ? 'Đang tải…' : 'Tải lại'}
      </Text>
    </Pressable>
  );
  const showSource = () => {
    if (record)
      openReader(
        [
          'Mã hồ sơ: ' + (record.warranty_case_code ?? record.warranty_case_id),
          'Trạng thái hiện tại: ' + p23WarrantyStatus(record.status),
          'Mốc mới nhất có thời gian đã ghi nhận: ' +
            instant(
              typeof eventsMeta?.latest_recorded_event_at === 'string'
                ? eventsMeta.latest_recorded_event_at
                : null,
            ),
          'Độ đầy đủ sự kiện mới nhất: ' +
            String(eventsMeta?.latest_completeness ?? 'Chưa công bố'),
          'Không có thời gian: ' + show(eventsMeta?.unknown_time_count),
          'Chính sách lưu giữ: ' +
            String(eventsMeta?.retention_status ?? 'Chưa công bố'),
          ...(timelineEvents?.items ?? []).map(event =>
            [
              event.event_id,
              instant(event.event_at),
              event.from_status ? p23WarrantyStatus(event.from_status) : '—',
              '→',
              event.to_status ? p23WarrantyStatus(event.to_status) : '—',
            ].join(' · '),
          ),
        ].join('\n'),
      );
    else if (sessionData)
      openReader(
        [
          'Mã phiên: ' + sessionData.batch.id,
          'Bắt đầu: ' + instant(sessionData.batch.startedAt),
          'Kết thúc: ' + instant(sessionData.batch.endedAt),
          'Trạng thái phiên: ' +
            (sessionData.batch.status
              ? historyStatus(sessionData.batch.status)
              : '—'),
          'Kết quả chứng từ: Chưa có nguồn xác minh',
          'Tổng lượt: ' + show(sessionData.batch.counts.total),
          'Được chấp nhận: ' + show(sessionData.batch.counts.accepted),
          'Đọc trùng: ' + show(sessionData.batch.counts.duplicate),
          'Từ chối có nguồn: ' +
            show(sessionData.batch.counts.explicitRejected),
          'Tổng từ chối: ' + show(sessionData.batch.counts.rejected),
          'Lượng đã xuất: ' + show(sessionData.batch.counts.issuedQuantity),
          'Sự kiện mới nhất toàn nguồn: ' +
            instant(sessionData.latestEvent?.occurredAt),
          'Kết quả gốc: ' +
            (sessionData.latestEvent?.status
              ? historyStatus(sessionData.latestEvent.status)
              : '—'),
          'Mã gốc: ' + (sessionData.latestEvent?.rawCode ?? '—'),
          'Lý do: ' + (sessionData.latestEvent?.reason ?? '—'),
          'Serial: ' + (sessionData.latestEvent?.serial ?? '—'),
          'SKU: ' + (sessionData.latestEvent?.sku ?? '—'),
          'Người thực hiện sự kiện: ' + (sessionData.latestEvent?.actor ?? '—'),
          'Lượng xuất có nguồn: ' +
            show(sessionData.latestEvent?.issuedQuantity),
          ...sessionData.events.map(event =>
            [event.id, instant(event.time), historyStatus(event.status),
              'displayCode' in event && typeof event.displayCode === 'string' ? event.displayCode : undefined,
            ].filter(value => value !== undefined).join(
              ' · ',
            ),
          ),
        ].join('\n'),
      );
  };
  const readNotice=read.loading||read.error||read.data?.eventsError||
    ((retainedList||priorDetail)&&!read.data&&(read.loading||read.error)) ? (
      <View testID="P23.read-notice" accessibilityLiveRegion="polite" style={{gap:12,paddingBottom:4}}>
          {read.loading ? (
            <Text accessibilityLiveRegion="polite">Đang đọc lịch sử…</Text>
          ) : null}
          {(retainedList || priorDetail) &&
          !read.data &&
          (read.loading || read.error) ? (
            <Text tone="muted">Đang giữ kết quả của lần đọc trước.</Text>
          ) : null}
          {read.error ? (
            <Text tone="danger">
              {read.error.message}
              {read.error.requestId ? ' · ' + read.error.requestId : ''}
            </Text>
          ) : null}
          {read.error || read.data?.eventsError ? (
            <Button
              label="Đọc lại từ trang đầu, giữ bộ lọc"
              disabled={read.loading}
              variant="secondary"
              onPress={() => {
                listPages.current = { binding: '' };
                eventPages.current = { binding: '' };
                setPaging({ page: 1 });
                setPagingBinding(listBinding);
                setEventPaging({ page: 1 });
                setEventCursor(undefined);
                read.retry();
              }}
            />
          ) : null}
      </View>
    ):null;
  const SessionListFilters = kind === 'sessions' ? P23ListFilters : HistoryFilterBar;
  const dock = !caseId && !sessionId ? (
    <View testID="P23.dock" style={{flexShrink:0,paddingTop:16,paddingHorizontal:kind === 'sessions'?20:18,paddingBottom:0}}>
      {kind === 'warranty' ? <Text style={{fontSize:14,lineHeight:21,color:SCANNER_REFERENCE_COLORS.history.introInk,marginBottom:12}}>Mở hồ sơ để xem quá trình xử lý và linh kiện đã xuất.</Text> : null}
      {kind==='sessions'?<Text style={{fontSize:14,lineHeight:21,color:'#527186',marginBottom:12}}>Phiên quét và kết quả chứng từ là hai thông tin riêng biệt.</Text>:null}
            <SessionListFilters
              keyword={draftQuery}
              placeholder={
                kind === 'warranty'
                  ? 'Tìm mã hồ sơ hoặc serial'
                  : 'Tìm mã phiên hoặc mã phiếu'
              }
              searchLabel={
                kind === 'warranty'
                  ? 'Mã hồ sơ hoặc serial'
                  : 'Mã phiên quét hoặc nghiệp vụ'
              }
              onKeywordChange={value => {
                listScroll.current = 0;
                setDraftQuery(value);
                if (!value) setQuery('');
              }}
              onSubmit={() => {
                setQuery(draftQuery.trim());
                setPaging({ page: 1 });
                listScroll.current = 0;
              }}
              submitLabel="Áp dụng bộ lọc"
              onFilter={openOptions}
              filterLabel={
                hasConditions
                  ? 'Bộ lọc lịch sử, đang áp dụng'
                  : 'Bộ lọc lịch sử'
              }
              filtered={hasConditions}
              dateLabel={
                dates
                  ? p08DateLabel(dates.from) + ' – ' + p08DateLabel(dates.to)
                  : 'Tất cả ngày'
              }
              dateButtonLabel="Bộ lọc ngày lịch sử"
              onDates={openDates}
              total={kind === 'warranty' ? cases?.meta.total : sessions?.total}
              loading={read.loading}
              onReload={read.retry}
              onClear={() => {
                listScroll.current = 0;
                setDates(undefined);
                setStatusFilter('ALL');
                setSessionSource('ALL');
                setSessionStatus('ALL');
                setDateField('created_at');
              }}
              tabs={
                <>
                  {kind === 'warranty' ? (
                    <P23Tabs
                      chips={[
                        { key: 'ALL', label: 'Tất cả' },
                        { key: 'CHECKING', label: 'Đang kiểm tra' },
                        { key: 'RETURNED', label: 'Đã trả khách' },
                        ...(!['ALL', 'CHECKING', 'RETURNED'].includes(
                          statusFilter,
                        )
                          ? [
                              {
                                key: statusFilter,
                                label: p23WarrantyStatus(statusFilter),
                              },
                            ]
                          : []),
                      ]}
                      activeKey={statusFilter}
                      onSelect={setStatusFilter}
                    />
                  ) : (
                    <>
                      <P23Tabs
                        compact
                        chips={sessionSourceChoices.map(key => ({
                          key,
                          label: key === 'ALL' ? 'Tất cả' : historySource(key),
                        }))}
                        activeKey={sessionSource}
                        onSelect={selectSessionSource}
                      />

                    </>
                  )}
                </>
              }
              meta={
                kind === 'sessions' &&
                sessions?.availableTotal !== sessions?.total ? (
                  <Text style={s.small}>
                    Tổng phiên: {show(sessions?.total)} · Nguồn khả dụng:{' '}
                    {show(sessions?.availableTotal)}
                  </Text>
                ) : undefined
              }
            />
      {kind==='sessions'?readNotice:null}
    </View>
  ) : undefined;
  return (
    <>
      <HistoryFrame
        dock={dock}
        footerOverride={footer}
        appearance="locked-history"
        compactHeader={kind === 'sessions' && !caseId}
        sessionListReference={kind==='sessions'&&!caseId&&!sessionId}
        gradientHeader={kind === 'sessions' && !!sessionId && !caseId}
        title={
          caseId
            ? 'Quá trình bảo hành'
            : sessionId
            ? 'Chi tiết phiên quét'
            : kind === 'warranty'
            ? 'Lịch sử bảo hành'
            : 'Lịch sử phiên quét'
        }
        onBack={back}
        initialScrollY={caseId || sessionId ? 0 : listScroll.current}
        onScrollPositionChange={y => {
          if (!caseId && !sessionId) listScroll.current = y;
        }}
        restoreKey={
          caseId ??
          sessionId ??
          'list:' + listBinding + ':' + JSON.stringify(activePaging)
        }
        footerLabel={
          initialCaseId || initialSessionId
            ? 'Quay lại'
            : caseId
            ? 'Về lịch sử bảo hành'
            : sessionId
            ? 'Về lịch sử phiên quét'
            : 'Về lịch sử thao tác'
        }
      >
        <View testID={'P23.' + panel} style={s.stack}>
          {caseId || sessionId ? (
            <View style={s.controlRow}>
              {sessionId?<Pressable accessibilityRole="button" accessibilityLabel="Thông tin kỹ thuật phiên quét" accessibilityState={{expanded:recordedTechnicalVisible}}
                onPress={()=>setRecordedTechnicalVisible(value=>!value)} style={s.fill}><Text style={s.small}>Thông tin phiên quét</Text></Pressable>
                :<Text style={[s.small,s.fill]}>Thông tin bảo hành</Text>}
              {reload}
            </View>
          ) : null}
          {!caseId && !sessionId && cases ? (
            <>
              {visibleCaseRows.map(row => (
                <P23CaseCard
                  key={row.warranty_case_id}
                  row={row}
                  viewed={viewedCaseId === row.warranty_case_id}
                  onOpen={() => {
                    setViewedCaseId(row.warranty_case_id);
                    setCaseId(row.warranty_case_id);
                    setEventPaging({ page: 1 });
                  }}
                />
              ))}
              {cases.meta.total === 0 ? (
                <Text style={s.muted}>Chưa có hồ sơ trong bộ lọc.</Text>
              ) : null}
            </>
          ) : null}
          {record ? (
            <P23WarrantyDetail
              record={record}
              events={timelineEvents?.items ?? []}
              newestFirst={
                !('cursor' in eventPaging) &&
                eventPaging.page === 1 &&
                !timelineEvents?.meta.hasMore
              }
              meta={eventsMeta}
              onComponents={onComponents}
              onRead={openReader}
            />
          ) : null}
          <>
              {!caseId && !sessionId && sessions ? (
                <>
                  <View style={s.sessionList}>
                  {p23SessionDayGroups(visibleSessionRows).map(group => <View key={group.key}>
                    <View style={s.sessionDayHeading}>
                      <Text style={s.sessionDayText}>{group.label}</Text>
                      <Text style={s.sessionDayCount}>{group.rows.length} phiên đã tải</Text>
                    </View>
                  {group.rows.map(row => (
                      <P23SessionCard
                        key={row.id}
                        row={row}
                        viewed={viewedSessionId === row.id}
                        onOpen={() => {
                          setViewedSessionId(row.id);
                          setSessionId(row.id);
                          setEventCursor(undefined);
                        }}
                      />
                  ))}
                  </View>)}
                  </View>
                  {sessions.total === 0 ? (
                    <Text style={s.muted}>
                      Chưa có phiên trong nguồn và bộ lọc này.
                    </Text>
                  ) : null}
                </>
              ) : null}
              {sessionData ? (
                <>
                  <P23RecordedSessionDetail
                    data={sessionData}
                    technicalVisible={recordedTechnicalVisible}
                    latestActorReference={latestActorRead.reference}
                    latestCreatorReference={latestActorRead.creatorReference}
                    latestActorPending={latestActorRead.loading}
                    onRead={openReader}
                    onOpenRelated={readerAllowed&&!read.loading&&(onOpenDocument||onOpenComponentIssue)?openRelated:undefined}
                    warehouseName={
                      context.user?.active_warehouse_id ===
                      context.session?.activeWarehouseId
                        ? context.user?.available_warehouses?.find(
                            w =>
                              w.warehouse_id ===
                              context.session?.activeWarehouseId,
                          )?.name
                        : undefined
                    }
                  />
                  {sessionData.hasMore ? (
                    <Button
                      label="Trang sự kiện tiếp theo"
                      disabled={read.loading || !!read.error}
                      onPress={() => setEventCursor(sessionData.nextCursor!)}
                    />
                  ) : null}
                </>
              ) : null}
          </>
          {record || (sessionData&&recordedTechnicalVisible) ? (
            <Pressable
              style={s.controlLink}
              accessibilityRole="button"
              accessibilityLabel="Đọc thông tin nguồn"
              disabled={!readerAllowed}
              onPress={showSource}
            >
              <Text style={s.controlText}>Thông tin nguồn</Text>
            </Pressable>
          ) : null}
          {read.data?.recordError ? (
            <Text tone="danger">
              Lỗi thông tin hồ sơ: {read.data.recordError.message}
            </Text>
          ) : null}
          {read.data?.eventsError ? (
            <Text tone="danger">
              Lỗi dòng thời gian: {read.data.eventsError.message}
            </Text>
          ) : null}
          {next?.hasMore ? (
            <Button
              label="Trang tiếp theo"
              disabled={
                read.loading || !!read.error || !!read.data?.eventsError
              }
              onPress={() => {
                const nextPage = next.nextCursor
                  ? { cursor: next.nextCursor }
                  : { page: next.nextPage! };
                if (caseId) setEventPaging(nextPage);
                else {
                  setPagingBinding(listBinding);
                  setPaging(nextPage);
                }
              }}
            />
          ) : null}
          {kind==='sessions'&&!caseId&&!sessionId?null:readNotice}
        </View>
      </HistoryFrame>
      <P08FilterDialog
        visible={filterOpen}
        sourcesVisible={false}
        statusesVisible={false}
        timezone="Asia/Ho_Chi_Minh"
        filters={
          (dates
            ? { date_mode: 'RANGE', ...dates }
            : { date_mode: 'ALL' }) as P08Filters
        }
        onCancel={() => setFilterOpen(false)}
        onApply={f => {
          setDates(
            f.date_mode === 'RANGE'
              ? { from: f.from, to: f.to }
              : f.date_mode === 'DATE'
              ? { from: f.date, to: f.date }
              : undefined,
          );
          setPaging({ page: 1 });
          listScroll.current = 0;
          setFilterOpen(false);
        }}
      />
      <P08FilterDialog
        visible={kind==='sessions' && optionsOpen}
        sessionLayout
        sourcesVisible={false}
        timezone="Asia/Ho_Chi_Minh"
        subtitle="Lịch sử phiên quét"
        statusOptions={sessionStatusOptions}
        filters={{status:sessionStatus==='ALL'?undefined:sessionStatus,
          ...(dates?{date_mode:'RANGE',...dates}:{date_mode:'ALL'})} as P08Filters}
        onCancel={()=>setOptionsOpen(false)}
        onApply={f=>{
          // The dialog checks the current scoped options again before committing.
          setSessionStatus(f.status??'ALL');
          setDates(f.date_mode==='RANGE'?{from:f.from,to:f.to}:
            f.date_mode==='DATE'?{from:f.date,to:f.date}:undefined);
          setOptionsOpen(false);
          listScroll.current=0;
        }}
      />
      <Dialog
        visible={kind==='warranty' && optionsOpen}
        panelMaxWidth={428}
        titleStyle={{ fontSize: 20, lineHeight: 26, fontWeight: '700' }}
        title="Bộ lọc lịch sử"
        message={kind === 'warranty' ? 'Lịch sử bảo hành' : undefined}
        dismissOnBackdrop={false}
        onDismiss={() => setOptionsOpen(false)}
        footer={
          <View style={[s.row, { gap: 10, alignItems: 'center' }]}>
            <Button
              label="Đặt lại"
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: UI_KIT_METRICS.primaryCta,
                height: UI_KIT_METRICS.primaryCta,
                justifyContent: 'center',
              }}
              onPress={() => {
                setDraftOptions({
                  status: 'ALL',
                  field: 'created_at',
                  sessionStatus: 'ALL',
                });
                setDraftDates(undefined);
                setCalendarTarget(null);
              }}
            />
            <Button
              label="Hủy"
              variant="secondary"
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: UI_KIT_METRICS.primaryCta,
                height: UI_KIT_METRICS.primaryCta,
                justifyContent: 'center',
              }}
              onPress={() => setOptionsOpen(false)}
            />
            <Button
              label="Áp dụng"
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: UI_KIT_METRICS.primaryCta,
                height: UI_KIT_METRICS.primaryCta,
                justifyContent: 'center',
              }}
              onPress={() => {
                setStatusFilter(draftOptions.status);
                setDateField(draftOptions.field as typeof dateField);
                setSessionStatus(draftOptions.sessionStatus);
                if (draftDates) setDates(draftDates);
                else setDates(undefined);
                setOptionsOpen(false);
                listScroll.current = 0;
              }}
            />
          </View>
        }
      >
        <View style={[s.stack, { gap: 12 }]}>
          {kind === 'warranty' ? (
            <>
              <Text style={{ fontSize: 16, fontWeight: '700', color: HN_UI.textPrimary }}>
                Khoảng thời gian
              </Text>
              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 13, color: HN_UI.textSecondary }}>Từ ngày</Text>
                <View style={{ position: 'relative', justifyContent: 'center' }}>
                  <Input
                    value={draftDates?.from ? formatVietnamDateValue(draftDates.from) : formatVietnamDateValue(todayVietnamIso())}
                    placeholder="DD/MM/YYYY"
                    fieldHeight={46}
                    editable={false}
                    rightAdornment={
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Chọn từ ngày"
                        onPress={() => {
                          const initial = draftDates?.from || todayVietnamIso();
                          if (Platform.OS === 'web') {
                            promptWebDatePicker(initial, date => handleDateChange('from', date));
                          }
                          setCalendarMonth(initial.slice(0, 7));
                          setCalendarTarget(calendarTarget === 'from' ? null : 'from');
                        }}
                        style={{ padding: 4 }}
                      >
                        <HnHomeIcon name="calendar" size={20} color={HN_UI.textSecondary} />
                      </Pressable>
                    }
                  />
                  {Platform.OS === 'web' && typeof React !== 'undefined' ? (
                    React.createElement('input', {
                      type: 'date',
                      value: draftDates?.from || todayVietnamIso(),
                      'aria-label': 'Từ ngày',
                      onChange: (e: any) => {
                        const val = e?.target?.value;
                        if (val) handleDateChange('from', val);
                      },
                      style: {
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: '100%',
                        opacity: 0,
                        cursor: 'pointer',
                        zIndex: 5,
                      },
                    })
                  ) : null}
                </View>
              </View>
              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 13, color: HN_UI.textSecondary }}>Đến ngày</Text>
                <View style={{ position: 'relative', justifyContent: 'center' }}>
                  <Input
                    value={draftDates?.to ? formatVietnamDateValue(draftDates.to) : formatVietnamDateValue(todayVietnamIso())}
                    placeholder="DD/MM/YYYY"
                    fieldHeight={46}
                    editable={false}
                    rightAdornment={
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Chọn đến ngày"
                        onPress={() => {
                          const initial = draftDates?.to || todayVietnamIso();
                          if (Platform.OS === 'web') {
                            promptWebDatePicker(initial, date => handleDateChange('to', date));
                          }
                          setCalendarMonth(initial.slice(0, 7));
                          setCalendarTarget(calendarTarget === 'to' ? null : 'to');
                        }}
                        style={{ padding: 4 }}
                      >
                        <HnHomeIcon name="calendar" size={20} color={HN_UI.textSecondary} />
                      </Pressable>
                    }
                  />
                  {Platform.OS === 'web' && typeof React !== 'undefined' ? (
                    React.createElement('input', {
                      type: 'date',
                      value: draftDates?.to || todayVietnamIso(),
                      'aria-label': 'Đến ngày',
                      onChange: (e: any) => {
                        const val = e?.target?.value;
                        if (val) handleDateChange('to', val);
                      },
                      style: {
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: '100%',
                        opacity: 0,
                        cursor: 'pointer',
                        zIndex: 5,
                      },
                    })
                  ) : null}
                </View>
              </View>
              {calendarTarget ? (
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: P23_FILTER_PAINTS.calendarBorder,
                    borderRadius: 10,
                    padding: 12,
                    backgroundColor: P23_FILTER_PAINTS.calendarSurface,
                    gap: 8,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Tháng trước"
                      onPress={() =>
                        setCalendarMonth(prev => shiftMonth(prev, -1))
                      }
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        backgroundColor: P23_FILTER_PAINTS.monthNavigationSurface,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: P23_FILTER_PAINTS.calendarBorder,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 16,
                          fontWeight: '700',
                          color: HN_UI.textPrimary,
                        }}
                      >
                        ‹
                      </Text>
                    </Pressable>
                    <Text
                      style={{
                        fontSize: 15,
                        fontWeight: '700',
                        color: HN_UI.textPrimary,
                      }}
                    >
                      {`Tháng ${Number(calendarMonth.slice(5))} / ${calendarMonth.slice(0, 4)}`}
                      {calendarTarget === 'from' ? ' (Từ ngày)' : ' (Đến ngày)'}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Tháng sau"
                      onPress={() =>
                        setCalendarMonth(prev => shiftMonth(prev, 1))
                      }
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        backgroundColor: P23_FILTER_PAINTS.monthNavigationSurface,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: P23_FILTER_PAINTS.calendarBorder,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 16,
                          fontWeight: '700',
                          color: HN_UI.textPrimary,
                        }}
                      >
                        ›
                      </Text>
                    </Pressable>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(d => (
                      <View
                        key={d}
                        style={{
                          width: '14.28%',
                          alignItems: 'center',
                          paddingVertical: 2,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: '600',
                            color: HN_UI.textSecondary,
                          }}
                        >
                          {d}
                        </Text>
                      </View>
                    ))}
                    {p08CalendarDays(calendarMonth).map((dayIso, idx) => {
                      if (!dayIso) {
                        return (
                          <View
                            key={`blank-${idx}`}
                            style={{ width: '14.28%', height: 32 }}
                          />
                        );
                      }
                      const isSelected =
                        dayIso ===
                        (calendarTarget === 'from'
                          ? draftDates?.from
                          : draftDates?.to);
                      const dayNum = Number(dayIso.slice(8));
                      return (
                        <Pressable
                          key={dayIso}
                          accessibilityRole="button"
                          accessibilityLabel={`Chọn ngày ${dayNum}`}
                          onPress={() => {
                            handleDateChange(calendarTarget, dayIso);
                            setCalendarTarget(null);
                          }}
                          style={{
                            width: '14.28%',
                            height: 32,
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 16,
                            backgroundColor: isSelected
                              ? P23_FILTER_PAINTS.selectionAccent
                              : 'transparent',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 13,
                              color: isSelected
                                ? P23_FILTER_PAINTS.selectedDayText
                                : HN_UI.textPrimary,
                              fontWeight: isSelected ? '700' : '400',
                            }}
                          >
                            {dayNum}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}
              <Text style={{ fontSize: 16, fontWeight: '700', color: HN_UI.textPrimary, marginTop: 8 }}>
                Trạng thái
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chọn trạng thái lọc"
                onPress={() => setStatusPickerOpen(!statusPickerOpen)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  minHeight: 46,
                  borderWidth: 1.5,
                  borderColor: P23_FILTER_PAINTS.selectionAccent,
                  backgroundColor: P23_FILTER_PAINTS.statusControlSurface,
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  gap: 10,
                }}
              >
                <Text style={{ color: P23_FILTER_PAINTS.selectionAccent, fontSize: 16 }}>◉</Text>
                <Text style={{ flex: 1, color: P23_FILTER_PAINTS.selectionAccent, fontSize: 15, fontWeight: '600' }}>
                  {draftOptions.status === 'ALL'
                    ? 'Tất cả trạng thái'
                    : p23WarrantyStatus(draftOptions.status)}
                </Text>
                <HnHomeIcon name="chevron" size={18} color={P23_FILTER_PAINTS.selectionAccent} />
              </Pressable>
              {statusPickerOpen ? (
                <View style={{ gap: 6, borderWidth: 1, borderColor: HN_UI.border, borderRadius: 10, padding: 8, backgroundColor: HN_UI.surface }}>
                  {[
                    'ALL',
                    'RECEIVED',
                    'CHECKING',
                    'REPAIRING',
                    'COMPLETED',
                    'RETURNED',
                    'CANCELLED',
                  ].map(key => {
                    const statusLabel = key === 'ALL' ? 'Tất cả trạng thái' : p23WarrantyStatus(key);
                    return (
                      <Pressable
                        key={key}
                        accessibilityRole="button"
                        accessibilityLabel={statusLabel}
                        onPress={() => {
                          setDraftOptions(val => ({ ...val, status: key }));
                          setStatusPickerOpen(false);
                        }}
                        style={{
                          paddingVertical: 8,
                          paddingHorizontal: 10,
                          borderRadius: 6,
                          backgroundColor: draftOptions.status === key ? P23_FILTER_PAINTS.selectedStatusSurface : 'transparent',
                        }}
                      >
                        <Text style={{ fontSize: 14, fontWeight: draftOptions.status === key ? '700' : '400', color: draftOptions.status === key ? P23_FILTER_PAINTS.selectionAccent : HN_UI.textPrimary }}>
                          {statusLabel}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      </Dialog>
      <Dialog
        visible={!!readerText}
        title="Thông tin nguồn"
        message={readerText}
        dismissOnBackdrop={false}
        onDismiss={() => setReader(undefined)}
        footer={<Button label="Đóng" onPress={() => setReader(undefined)} />}
      />
    </>
  );
}
