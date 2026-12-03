import { P23_TIMELINE_PAINTS } from '../../theme/reference/presenterPaints';
import {HN_UI} from '../../theme/uiKitV3';
/** P23 presentation only. All values remain owner-supplied read projections. */
import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { FilterChipRow } from '../../ui/FilterChipRow';
import { Text } from '../../ui/Text';
import { AppIcon, type AppIconName } from '../../ui/AppIcon';
import { HN_HOME, HN_OPERATIONS } from '../../ui/hnHomeTokens';
import { colors } from '../../theme/tokens';
import type { P09Case, P09Event } from '../../services/wms/p09Warranty';
import type {
  ScanSessionRow,
  LinkedHistoryRead,
  P23CurrentActorReference,
  P23CurrentCreatorReference,
} from '../../services/wms/linkedHistoryRead';
import {
  historyCount,
  historyInstant,
  historyStatus,
  historySource,
  historyAction,
  historyDay,
  historyClock,
} from './historyPresentation';
import {
  formatDocumentDateCode,
  extractDocumentTimeSuffix,
} from '../documents/p12/P12DocumentRow';
import { RecordTimeBadge } from '../../ui/RecordTimeBadge';
import { Input } from '../../ui/Input';
import { ScannerIcon } from '../../ui/ScannerIcon';
import {BoardGradient} from '../../ui/BoardGradient';
import {P08ControlIcon} from './P08Presentation';
import {STOCK_WAITING_WEB_LABEL} from '../../ui/stockWorkflowLabels';
import type { HistoryFilterBar } from './HistoryFilterBar';
import { formatP08HistoryTimestampCode } from './p08SequenceIndex';

export const p23Styles = StyleSheet.create({
  sessionList: { gap: 0 },
  sessionCard: { borderWidth: 1, borderColor: colors.divider,
    padding: 18, gap: 0, marginBottom: 14, backgroundColor: colors.surface, borderRadius: 12 },
  sessionDayHeading: {flexDirection:'row',alignItems:'baseline',justifyContent:'space-between',gap:12,marginTop:16,marginBottom:12},
  sessionDayText: {fontSize:16,lineHeight:24,fontWeight:'700',color:HN_HOME.ink,flex:1,minWidth:0},
  sessionDayCount: {fontSize:13,lineHeight:19.5,color:HN_HOME.muted,flexShrink:1},
  sessionType: {flexDirection:'row',alignItems:'center',gap:12,flex:1,minWidth:0},
  sessionTypeTitle: {fontSize:16,lineHeight:24,fontWeight:'700',color:HN_HOME.ink,flex:1,minWidth:0},
  sessionCodeBlock: {gap:4,marginTop:10,minWidth:0},
  sessionCardTime: {fontSize:14,lineHeight:21,color:HN_HOME.muted,marginTop:10},
  sessionCardLine: {fontSize:14,lineHeight:21,color:HN_HOME.muted,marginTop:10},
  sessionCardEnd: {flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:12,marginTop:10},
  sessionTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  sessionIdentity: { flex: 1, minWidth: 0, gap: 2 },
  sessionTitle: { fontSize: 16, lineHeight: 24, fontWeight: '700', color: HN_HOME.ink },
  sessionTime: { fontSize: 11, lineHeight: 16, color: HN_HOME.muted,
    textAlign: 'right', flexShrink: 1, maxWidth: '43%' },
  sessionBody: { marginLeft: 41, gap: 6, minWidth: 0 },
  sessionSource: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 19, color: HN_HOME.ink },
  sessionSummary: { fontSize: 12, lineHeight: 18, color: HN_HOME.muted },
  sessionOperation: { width: 32, height: 36, borderRadius: 9 },
  compactControls: { gap: 10 },
  compactSearchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  compactInput: { fontSize:16,lineHeight:24,color:'#083653',paddingVertical:0 },
  compactFilter: { width:54,height:50,borderRadius:10,overflow:'hidden',
    alignItems: 'center', justifyContent: 'center', backgroundColor: HN_UI.primary },
  compactDate: { flex:1,minWidth:0,minHeight:44,flexDirection:'row',alignItems:'center',gap:8,
    paddingHorizontal:6,borderRadius:8 },
  compactControlText: { fontSize:16,lineHeight:24,color:'#527186' },
  compactSummaryRow:{flexDirection:'row',alignItems:'center',gap:12,marginBottom:4},
  compactMeta: { minHeight: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  compactTabs: { flexGrow: 0, minWidth: 0 },
  compactTabContent: { flexGrow:1,gap:6,minHeight:44 },
  compactTab: { minWidth:44,minHeight:44,paddingHorizontal:15,overflow:'hidden',
    borderRadius:9,alignItems:'center',justifyContent:'center',backgroundColor:'#F3F9FB' },
  compactTabText: { fontSize:16,lineHeight:20,color:'#12384E' },
  stack: { gap: 14 },
  controls: { gap: 8 },
  counts: { alignItems: 'flex-end', maxWidth: '48%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  fill: { flex: 1, minWidth: 0 },
  muted: { fontSize: 14, lineHeight: 21, color: HN_HOME.muted },
  small: { fontSize: 12, lineHeight: 18, color: HN_HOME.muted },
  body: { fontSize: 16, lineHeight: 24, color: HN_HOME.ink },
  title: {
    fontSize: 20,
    lineHeight: 27,
    fontWeight: '700',
    color: HN_HOME.ink,
  },
  heading: {
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '700',
    color: HN_HOME.ink,
  },
  card: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: 12,
    padding: 18,
    gap: 12,
    backgroundColor: colors.surface,
  },
  badge: {
    maxWidth: '56%',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: { fontSize: 12, lineHeight: 17, flexShrink: 1 },
  viewed: { fontSize: 11, lineHeight: 17, color: HN_HOME.blue },
  searchRow: { flexDirection: 'row', gap: 12 },
  search: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: HN_UI.borderControl,
    borderRadius: 10,
    backgroundColor: HN_UI.canvas,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: 50,
    paddingVertical: 0,
    fontSize: 16,
    color: HN_HOME.ink,
  },
  tap: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filter: {
    width: 54,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: HN_HOME.blue,
  },
  filterDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: HN_UI.surface,
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
  },
  controlLink: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  controlText: { fontSize: 14, lineHeight: 21, color: HN_HOME.blue },
  dateButton: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
  },
  tabs: { flexGrow: 1, flexDirection: 'row', gap: 6 },
  tab: {
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: 15,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: HN_UI.canvas,
  },
  tabActive: { backgroundColor: HN_UI.primary },
  tabText: { color: HN_HOME.ink, fontSize: 15, lineHeight: 22 },
  tabActiveText: { color: HN_UI.onBrand, fontWeight: '700' },
  tabsScroll: { flexGrow: 0, minHeight: 44 },
  operation: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: {
    minHeight: 80,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: colors.divider,
    backgroundColor: colors.surface,
  },
  actionTitle: {
    fontSize: 16,
    lineHeight: 23,
    color: HN_HOME.ink,
    fontWeight: '700',
  },
  notice: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.surfaceSubtle,
  },
  timeline: { gap: 0 },
  event: { flexDirection: 'row', gap: 14 },
  rail: { width: 30, alignItems: 'center' },
  dot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  line: { width: 2.5, flex: 1, minHeight: 20, backgroundColor: P23_TIMELINE_PAINTS.connectedLine },
  eventBody: { flex: 1, minWidth: 0, gap: 7, paddingBottom: 26 },
  eventTitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: HN_HOME.ink,
  },
  latest: {
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: colors.primarySoft,
  },
  latestText: { fontSize: 12, lineHeight: 18, color: HN_HOME.blue },
  reader: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 2,
  },
  readerMeasure: {
    position: 'absolute',
    opacity: 0,
    top: 0,
    left: 0,
    right: 0,
    zIndex: -1,
  },
  metricRow: {
    flexDirection: 'row',
    paddingVertical: 18,
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  metric: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
  },
  metricBorder: { borderLeftWidth: 1, borderColor: colors.divider },
  metricValue: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '700',
    color: HN_UI.textLink,
  },
  metricLabel: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    color: HN_HOME.muted,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderColor: colors.divider,
  },
  metaLast: { borderBottomWidth: 0 },
  metaLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 21,
    color: HN_HOME.muted,
  },
  metaValue: {
    flex: 1.4,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'right',
    fontWeight: '600',
    color: HN_HOME.ink,
  },
  eventCard: {
    gap: 8,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: colors.divider,
  },
  detailCard: {padding:12,gap:10,borderWidth:1,borderColor:colors.divider,borderRadius:12,backgroundColor:colors.surface},
  detailHero: {flexDirection:'row',alignItems:'center',gap:10},
  detailGlyph: {width:36,height:40,borderRadius:10,alignItems:'center',justifyContent:'center',backgroundColor:HN_OPERATIONS.nfc.soft},
  detailName: {fontSize:16,lineHeight:22,fontWeight:'700',color:HN_HOME.ink},
  detailText: {fontSize:13,lineHeight:19,color:HN_HOME.ink},
  detailSmall: {fontSize:11,lineHeight:16,color:HN_HOME.muted},
  detailPerson: {flexDirection:'row',alignItems:'flex-start',gap:9,paddingVertical:5},
  detailDivider: {borderTopWidth:1,borderColor:colors.divider,paddingTop:9},
  detailTimes: {flexDirection:'row',gap:12},
  detailMetrics: {flexDirection:'row',gap:8},
  detailMetric: {flex:1,minWidth:0,padding:10,borderWidth:1,borderColor:colors.divider,borderRadius:10,alignItems:'center',gap:3,backgroundColor:colors.surface},
  detailMetricValue: {fontSize:23,lineHeight:29,fontWeight:'700',color:HN_HOME.ink},
  detailEvent: {flexDirection:'row',gap:9,padding:11,borderWidth:1,borderColor:colors.divider,borderRadius:11,backgroundColor:colors.surface},
  detailOrdinal: {width:24,height:24,borderRadius:12,backgroundColor:HN_UI.canvas,alignItems:'center',justifyContent:'center'},
  detailRelated: {flexDirection:'row',gap:9,padding:12,borderWidth:1,borderColor:colors.divider,borderRadius:11,backgroundColor:colors.primarySoft},
  recordedIdentity:{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:3},
  recordedReload:{minHeight:38,paddingHorizontal:12,borderWidth:1,borderColor:colors.divider,borderRadius:8,backgroundColor:colors.surface},
  recordedMetrics:{flexDirection:'row',paddingVertical:16,borderWidth:1,borderColor:colors.divider,borderRadius:10,backgroundColor:colors.surface},
  recordedMetric:{flex:1,minWidth:0,paddingHorizontal:7,alignItems:'center',gap:4},
  recordedMetricBorder:{borderLeftWidth:1,borderColor:colors.divider},
  recordedMetricValue:{fontSize:24,lineHeight:31,fontWeight:'700',color:HN_UI.primary},
  recordedSection:{gap:8},
  recordedHeading:{fontSize:16,lineHeight:22,fontWeight:'700',color:HN_HOME.ink},
  recordedCodes:{paddingHorizontal:12,borderWidth:1,borderColor:colors.divider,borderRadius:10,backgroundColor:colors.surface},
  recordedCode:{paddingVertical:12,gap:6},
  recordedCodeBorder:{borderBottomWidth:1,borderColor:colors.divider},
  recordedLink:{minHeight:62,padding:10,flexDirection:'row',alignItems:'center',gap:10,borderWidth:1,borderColor:colors.divider,borderRadius:10,backgroundColor:colors.surface},
  recordedLinkIcon:{width:36,height:36,borderRadius:8,alignItems:'center',justifyContent:'center'},
});
const s = p23Styles;

export function p23WarrantyStatus(status: string | null | undefined): string {
  return status === 'COMPLETED' ? 'Chờ bàn giao' : historyStatus(status);
}
export function P23Status({
  value,
  warranty = false,
  displayLabel,
  testID,
  completedLookup = false,
  listReference = false,
  documentStatus = false,
}: {
  value: string | null | undefined;
  warranty?: boolean;
  displayLabel?: string;
  testID?: string;
  completedLookup?: boolean;
  listReference?: boolean;
  documentStatus?: boolean;
}) {
  const waitingDocument=documentStatus&&historyStatus(value)===STOCK_WAITING_WEB_LABEL;
  const tone = waitingDocument
    ? {backgroundColor:colors.warningSoft,color:colors.warningText}
    : (documentStatus&&value==='POSTED') || (completedLookup && value === 'COMPLETED') || [
    'RETURNED',
    'ACCEPTED',
    'VALID',
    'SUCCESS',
    'SUCCEEDED',
  ].includes(value ?? '')
    ? { backgroundColor: colors.successSoft, color: colors.successText }
    : ['REJECTED', 'FAILED', 'ERROR'].includes(value ?? '')
    ? { backgroundColor: colors.dangerSoft, color: colors.dangerText }
    : ['COMPLETED', 'PENDING', 'UNKNOWN', 'WAITING_APPROVAL'].includes(
        value ?? '',
      )
    ? { backgroundColor: colors.warningSoft, color: colors.warningText }
    : { backgroundColor: colors.primarySoft, color: HN_HOME.blue };
  return (
    <View style={[s.badge, { backgroundColor: tone.backgroundColor },listReference&&{maxWidth:'48%'}]}>
      <Text testID={testID} style={[s.badgeText, { color: tone.color }]}>
        {displayLabel??(warranty
          ? p23WarrantyStatus(value)
          : value
          ? historyStatus(value)
          : 'Chưa ghi nhận')}
      </Text>
    </View>
  );
}

export function P23Tabs({
  chips,
  activeKey,
  onSelect,
  compact = false,
}: {
  chips: readonly { key: string; label: string }[];
  activeKey: string;
  onSelect(key: string): void;
  compact?: boolean;
}) {
  if (compact) return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      style={s.compactTabs} contentContainerStyle={s.compactTabContent}>
      {chips.map(chip => <Pressable key={chip.key} accessibilityRole="button" accessibilityLabel={chip.label}
        accessibilityState={{selected: chip.key === activeKey}} onPress={() => onSelect(chip.key)}
        style={[s.compactTab, chip.key === activeKey && s.tabActive]}>
        {chip.key===activeKey?<BoardGradient id={'p23-source-'+chip.key} start="#007EAA" end="#034865" angle={120}/>:null}
        <Text numberOfLines={1} style={[s.compactTabText, chip.key === activeKey && s.tabActiveText]}>{chip.label}</Text>
      </Pressable>)}
    </ScrollView>
  );
  return (
    <FilterChipRow
      chips={chips}
      activeKey={activeKey}
      onSelect={onSelect}
      variant={chips.length > 4 ? 'history-wrap' : 'history'}
    />
  );
}

/** P23-only controls; the owner supplies all query/filter/count semantics. */
export function P23ListFilters(props: React.ComponentProps<typeof HistoryFilterBar>) {
  const {keyword, placeholder, searchLabel, onKeywordChange, onSubmit, submitLabel,
    onFilter, filterLabel, filtered, tabs, dateLabel, dateButtonLabel, onDates,
    total, loading, onReload, reloadLabel = 'Tải lại dữ liệu', onClear, meta} = props;
  return <View style={s.compactControls}>
    <View style={s.compactSearchRow}>
      <Input fieldHeight={50} containerStyle={s.fill} inputStyle={s.compactInput}
        fieldStyle={{borderRadius:10,paddingHorizontal:12,gap:10,backgroundColor:'#F0F7FF',borderColor:'#D6E4ED'}}
        accessibilityLabel={searchLabel} placeholder={placeholder} value={keyword} maxLength={200}
        quietFocus autoCorrect={false} autoCapitalize="none" returnKeyType="search"
        onChangeText={onKeywordChange} onSubmitEditing={() => {Keyboard.dismiss(); onSubmit?.();}}
        leftAdornment={<Pressable accessibilityRole="button" accessibilityLabel={submitLabel}
          onPress={() => {Keyboard.dismiss(); onSubmit?.();}}><P08ControlIcon name="search" reference size={28} color="#12384E"/></Pressable>}
        rightAdornment={keyword ? <Pressable accessibilityRole="button" accessibilityLabel="Xóa từ khóa" hitSlop={8}
          onPress={() => onKeywordChange('')}><AppIcon name="close" size={16} color={HN_UI.textMuted}/></Pressable> : undefined}/>
      <Pressable accessibilityRole="button" accessibilityLabel={filterLabel} style={s.compactFilter}
        onPress={() => {Keyboard.dismiss(); onFilter();}}>
        <BoardGradient id="p23-filter" start="#007EAA" end="#034865" angle={120}/>
        <P08ControlIcon name="filter" size={28} color={HN_UI.onBrand}/>{filtered ? <View style={s.filterDot}/> : null}
      </Pressable>
    </View>
    {tabs}
    <View style={s.compactSummaryRow}><Pressable accessibilityRole="button" accessibilityLabel={dateButtonLabel} style={s.compactDate}
      onPress={() => {Keyboard.dismiss(); onDates();}}>
      <AppIcon name="calendar" size={22} color="#527186"/>
      <Text numberOfLines={1} style={[s.compactControlText, s.fill]}>{dateLabel}</Text>
    </Pressable>
    <View style={[s.compactMeta,{flexShrink:1,minHeight:44}]}>
      <Text style={s.small}>{total != null ? `${total} kết quả` : loading ? 'Đang tải' : 'Tổng chưa xác định'}</Text>
      <View style={s.row}>
        {onClear && filtered ? <Pressable accessibilityRole="button" accessibilityLabel="Xóa bộ lọc" style={s.controlLink}
          onPress={onClear}><Text style={s.small}>Xóa lọc</Text></Pressable> : null}
        {onReload ? <Pressable accessibilityRole="button" accessibilityLabel={reloadLabel} disabled={loading} style={s.controlLink}
          onPress={onReload}><Text style={s.small}>{loading ? 'Đang tải…' : 'Tải lại'}</Text></Pressable> : null}
      </View>
    </View></View>
    {meta}
  </View>;
}

/** Measure the full source string at the displayed width, never by character count. */
export function P23Readable({
  text,
  label,
  lines = 2,
  onRead,
}: {
  text: string;
  label: string;
  lines?: number;
  onRead(text: string): void;
}) {
  const [overflow, setOverflow] = useState(false);
  useEffect(() => setOverflow(false), [text, lines]);
  return (
    <View style={s.fill}>
      <Text style={s.muted} numberOfLines={lines}>
        {text}
      </Text>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={s.readerMeasure}
      >
        <Text
          style={s.muted}
          onTextLayout={event =>
            setOverflow(event.nativeEvent.lines.length > lines)
          }
        >
          {text}
        </Text>
      </View>
      {overflow ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Đọc đầy đủ ' + label}
          style={s.reader}
          onPress={() => onRead(text)}
        >
          <Text style={s.controlText}>Xem đầy đủ</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function P23CaseCard({
  row,
  viewed,
  onOpen,
}: {
  row: P09Case;
  viewed?: boolean;
  onOpen(): void;
}) {
  const code = row.warranty_case_code ?? row.warranty_case_id;
  const displayCode = formatDocumentDateCode(code);
  const timeSuffix = extractDocumentTimeSuffix(code, row.created_at);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Xem quá trình bảo hành"
      accessibilityHint={[
        code,
        row.sku_name ?? row.manual_product_description ?? 'Sản phẩm chưa ghi nhận',
        'Serial: ' + (row.serial_number ?? '—'),
      ].join('. ')}
      testID={'P23.case.' + row.warranty_case_id}
      style={[s.card, {padding: 12, gap: 6}]}
      onPress={onOpen}
    >
      <View style={s.row}>
        <P23Operation source="WARRANTY" />
        <View style={s.fill}>
          <Text style={[s.title, {fontSize: 17, lineHeight: 23}]}>
            {displayCode}
          </Text>
          {timeSuffix ? (
            <RecordTimeBadge suffix={timeSuffix} />
          ) : null}
        </View>
        <P23Status value={row.status} warranty />
      </View>
      <Text style={[s.body, {fontSize: 15, lineHeight: 21}]} numberOfLines={1} ellipsizeMode="tail">
        {row.sku_name ??
          row.manual_product_description ??
          'Sản phẩm chưa ghi nhận'}
      </Text>
      <Text style={[s.muted, {fontSize: 13, lineHeight: 19}]} numberOfLines={1} ellipsizeMode="tail">
        Serial: {row.serial_number ?? '—'}
      </Text>
      <View style={s.wrap}>
        <Text style={[s.small, s.fill]}>{historyInstant(row.created_at)}</Text>
        {viewed ? <Text style={s.viewed}>Vừa xem</Text> : null}
      </View>
    </Pressable>
  );
}

function P23Operation({ source, compact = false }: { source: string | null; compact?: boolean }) {
  const operation =
    source === 'COMPONENT_ISSUE' || source === 'COMPONENT_ISSUE_DOCUMENT' || source === 'WARRANTY'
      ? 'warranty'
      : ['RECEIPT_DOCUMENT', 'INBOUND'].includes(source ?? '')
      ? 'inbound'
      : ['ISSUE_DOCUMENT', 'OUTBOUND'].includes(source ?? '')
      ? 'outbound'
      : 'lookup';
  const icon: AppIconName =
    operation === 'warranty'
      ? 'wrench'
      : operation === 'inbound'
      ? 'arrow-down'
      : operation === 'outbound'
      ? 'arrow-up'
      : 'scan';
  const paint = compact ? HN_OPERATIONS.nfc : HN_OPERATIONS[operation];
  return (
    <View
      style={[s.operation, compact && s.sessionOperation, { backgroundColor: paint.soft }]}
    >
      <AppIcon name={compact ? 'scan' : icon} color={paint.ink} size={compact ? 20 : 24} />
    </View>
  );
}

function p23SessionDisplayIdentity(row:Pick<ScanSessionRow,'number'|'createdAt'>){
  const rawNumber = row.number?.trim();
  const number = rawNumber && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(rawNumber) ? rawNumber : undefined;
  const created = historyInstant(row.createdAt);
  const validCreated = /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/.test(created);
  // This formatter has a viewer-clock fallback; call only for qualified source time.
  const createdLabel = validCreated ? formatP08HistoryTimestampCode(row.createdAt) : undefined;
  const displayCode = number ? formatDocumentDateCode(number)
    : createdLabel ? createdLabel.code : 'Phiên chưa có mã';
  const numberSuffix = number ? extractDocumentTimeSuffix(number) : '';
  const lookupNumber=number?.match(/^LS-(\d{8})(\d{6})-[A-F0-9]{32}$/i);
  return {number,created,validCreated,displayCode:lookupNumber?'LS-'+lookupNumber[1]:displayCode,
    numberSuffix:lookupNumber?.[2]??numberSuffix,timeSuffix:lookupNumber?.[2]||numberSuffix||createdLabel?.timeSuffix};
}

function p23VerifiedMetric(metric:{value:number|null;status:string;unit:string;source:string}|undefined,status:string,unit:string):number|null{
  return typeof metric?.value==='number'&&Number.isSafeInteger(metric.value)&&metric.value>=0&&metric.status===status&&metric.unit===unit&&!!metric.source.trim()?metric.value:null;
}
function legacyRetainedCount(row:Pick<ScanSessionRow,'counts'|'evidence'>,key:'total'|'duplicate'):number|null{
  const value=row.counts[key];
  return !row.evidence&&row.counts.countStatus==='AVAILABLE_RETAINED_EVENTS'&&row.counts.isConfirmationReceipt===false&&
    typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
}
function p23SessionWorkflow(row:Pick<ScanSessionRow,'status'|'evidence'|'counts'>):string{
  if(row.status)return historyStatus(row.status);
  const retained=legacyRetainedCount(row,'total');
  if(retained!==null)return retained>0?'Đã có ghi nhận':'Chưa có ghi nhận';
  const summary=row.evidence?.summary;
  if((p23VerifiedMetric(summary?.verifiedValidCodes,'VERIFIED_PERSISTED_RESULTS','UNIQUE_CODE')??0)>0||
    (p23VerifiedMetric(summary?.duplicateAttempts,'RECORDED_RESULTS','ATTEMPT')??0)>0||
    (p23VerifiedMetric(summary?.explicitRejectedAttempts,'RECORDED_RESULTS','ATTEMPT')??0)>0)return 'Đã ghi nhận lượt quét';
  const activity=row.evidence?.scanActivity;
  if(activity?.status==='RECORDED_SCAN_EVENTS' && activity.eventCount!==null && activity.eventCount>0)return 'Đã ghi nhận lượt quét';
  if(activity?.status==='NO_RECORDED_SCANS' && activity.eventCount===0)return 'Chưa có lượt quét';
  // Raw ACCEPTED=0 and an empty page/viewport never prove an empty session.
  return 'Chưa xác minh dữ liệu phiên';
}

/** Display-only contiguous groups. Preserve server/page order and canonical IDs. */
export function p23SessionDayGroups(rows:readonly ScanSessionRow[]){
  const groups:{key:string;dateKey:string;label:string;rows:ScanSessionRow[]}[]=[];
  for(const row of rows){
    const identity=p23SessionDisplayIdentity(row);
    const date=identity.validCreated?identity.created.slice(0,10):null;
    const dateKey=date??'unknown';let group=groups.at(-1);
    if(!group||group.dateKey!==dateKey){
      group={key:dateKey+':'+groups.length,dateKey,label:date?'Ngày tạo '+date:'Chưa ghi nhận ngày tạo',rows:[]};groups.push(group);
    }
    group.rows.push(row);
  }
  return groups;
}

export function P23SessionCard({
  row,
  viewed,
  onOpen,
}: {
  row: ScanSessionRow;
  viewed?: boolean;
  onOpen(): void;
}) {
  const {number,created,validCreated,displayCode,numberSuffix,timeSuffix}=p23SessionDisplayIdentity(row);
  const summary=row.evidence?.summary;
  const valid=p23VerifiedMetric(summary?.verifiedValidCodes,'VERIFIED_PERSISTED_RESULTS','UNIQUE_CODE');
  const issued=p23VerifiedMetric(summary?.issuedComponentQuantity,'VERIFIED_POSTED_LEDGER','COMPONENT_UNIT');
  const lookup=row.evidence?.lookupObservation;
  const lookupCount=p23VerifiedMetric(summary?.resolvedLookupCodes,'VERIFIED_SERVER_LOOKUP_RESOLUTION','LOOKUP_OBSERVATION');
  const primary=row.evidence?.primaryDocument;
  const workflow=p23SessionWorkflow(row);
  const started = historyInstant(row.startedAt), ended = historyInstant(row.endedAt);
  const validTime = (value: string) => /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/.test(value);
  const time = lookup&&validTime(started)&&validTime(ended)
    ? `${started.slice(0,10)}\n${started.slice(11)}–${started.slice(0,10)===ended.slice(0,10)?ended.slice(11):ended}`
    :validTime(started) && validTime(ended)
    ? `${started.slice(0,16)}–${started.slice(0,10) === ended.slice(0,10) ? ended.slice(11,16) : ended.slice(0,16)}`
    : validTime(started) ? `Bắt đầu ${started.slice(0,16)}`
    : validCreated ? `Tạo lúc ${created.slice(11,16)}` : 'Thời gian chưa xác minh';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Xem thông tin phiên quét"
      accessibilityHint={`${displayCode}. Mã phiên ${row.id}. ${number ? 'Mã do nguồn cung cấp.' : 'LS và giờ tạo chỉ là nhãn hiển thị, không phải mã nghiệp vụ.'}`}
      testID={'P23.session.' + row.id}
      style={s.sessionCard}
      onPress={onOpen}
    >
      <View style={s.sessionTop}>
        <View style={s.sessionType}>
          <P23Operation source={row.sourceType}/>
          <Text style={s.sessionTypeTitle}>{historySource(row.sourceType)}</Text>
        </View>
        <P23Status value={primary?.status??row.status}
          displayLabel={primary?'Phiếu: '+historyStatus(primary.status):workflow} completedLookup={!!lookup} listReference documentStatus={!!primary}/>
      </View>
      <View style={s.sessionCodeBlock}>
          <Text style={s.sessionTitle}>{displayCode}</Text>
          {timeSuffix ? <View accessible accessibilityLabel={numberSuffix ? 'Hậu tố số phiên do nguồn cung cấp' : `Giờ tạo ${created.slice(11)}; nhãn hiển thị`}>
            <RecordTimeBadge suffix={timeSuffix} scale={0.9}/>
          </View> : null}
      </View>
      <Text style={s.sessionCardTime}>{time}</Text>
      <Text style={s.sessionCardLine}>
        {lookup?`Tra cứu thành công ${historyCount(lookupCount)} mã`
          :!row.evidence?`Lượt đã ghi nhận ${historyCount(legacyRetainedCount(row,'total'))} · Trùng ${historyCount(legacyRetainedCount(row,'duplicate'))}`
          :`Mã hợp lệ ${historyCount(valid)}`+(row.evidence.summary.issuedComponentQuantity.status==='NOT_APPLICABLE'?'':` · Linh kiện đã xuất ${historyCount(issued)}`)}
      </Text>
      {lookup?<Text style={s.sessionCardLine}>Người thao tác: {row.evidence?.scanners?.map(p23SourcePerson).join(', ')||'Chưa ghi nhận'}</Text>:null}
      {primary?<Text style={s.sessionCardLine}>Trạng thái phiên: {workflow}</Text>:null}
      {row.latestEventStatus === 'PARTIAL_SOURCE' ? (
        <Text style={s.small}>
          Nguồn sự kiện chưa đầy đủ; chưa xác định sự kiện mới nhất.
        </Text>
      ) : null}
      <View style={s.sessionCardEnd}>
        <Text style={s.small}>{viewed?'Vừa xem':'Xem chi tiết'}</Text>
        <AppIcon name="chevron-right" size={16} color={HN_HOME.muted}/>
      </View>
    </Pressable>
  );
}

/** Reverse only a fully timed, unambiguous page; unknown times retain source order. */
export function p23TimelineOrder(
  events: readonly P09Event[],
): readonly P09Event[] {
  const times = events.map(event =>
    event.event_at &&
    /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(event.event_at) &&
    /^\d{2}\/\d{2}\/\d{4}/.test(historyInstant(event.event_at))
      ? Date.parse(event.event_at)
      : NaN,
  );
  if (
    times.some(time => !Number.isFinite(time)) ||
    new Set(times).size !== times.length
  )
    return events;
  return [...events].sort(
    (a, b) => Date.parse(b.event_at!) - Date.parse(a.event_at!),
  );
}

export function P23WarrantyDetail({
  record,
  events,
  newestFirst = true,
  meta,
  onComponents,
  onRead,
}: {
  record: P09Case;
  events: readonly P09Event[];
  newestFirst?: boolean;
  meta?: Record<string, unknown>;
  onComponents(caseId: string): void;
  onRead(text: string): void;
}) {
  const timeline = newestFirst ? p23TimelineOrder(events) : events;
  return (
    <>
      <View style={s.card}>
        <View style={s.row}>
          <View style={s.fill}>
            <Text style={s.title} selectable>
              {formatDocumentDateCode(record.warranty_case_code ?? record.warranty_case_id)}
            </Text>
            {(() => {
              const sfx = extractDocumentTimeSuffix(record.warranty_case_code ?? record.warranty_case_id, record.created_at);
              return sfx ? <RecordTimeBadge suffix={sfx} /> : null;
            })()}
          </View>
          <P23Status value={record.status} warranty />
        </View>
        <Text style={s.eventTitle}>
          {record.sku_name ??
            record.manual_product_description ??
            'Sản phẩm chưa ghi nhận'}
        </Text>
        <Text style={s.muted}>Serial:</Text>
        <Text selectable style={s.body}>
          {record.serial_number ?? '—'}
        </Text>
      </View>
      <Text accessibilityRole="header" style={s.heading}>
        Quá trình xử lý
      </Text>
      <View style={s.timeline}>
        {timeline.map((event, index) => (
          <View
            key={event.event_id}
            style={s.event}
            testID={'P23.event.' + event.event_id}
          >
            <View style={s.rail}>
              <View style={[s.dot, { backgroundColor: P23_TIMELINE_PAINTS.recordedDotSurface }]}>
                <Text style={{ color: P23_TIMELINE_PAINTS.recordedDotCheck, fontSize: 15, fontWeight: '700' }}>✓</Text>
              </View>
              <View style={[s.line, index === timeline.length - 1 && { minHeight: 36, flex: 0 }]} />
            </View>
            <View style={s.eventBody}>
              <Text style={s.eventTitle}>
                {event.to_status
                  ? p23WarrantyStatus(event.to_status)
                  : 'Sự kiện đã ghi nhận'}
              </Text>
              {meta?.latest_recorded_event_id === event.event_id ? (
                <View style={s.latest}>
                  <Text style={s.latestText}>Sự kiện mới nhất đã ghi nhận</Text>
                </View>
              ) : null}
              <View style={s.wrap}>
                <Text style={s.small}>{historyInstant(event.event_at)}</Text>
                <Text style={s.small}>
                  {event.actor?.display_name ?? 'Người thao tác chưa ghi nhận'}
                </Text>
              </View>
              <P23Readable
                label="nội dung sự kiện"
                text={
                  event.message_redacted
                    ? 'Nội dung được che theo quyền'
                    : event.message ?? 'Chưa có nội dung sự kiện'
                }
                onRead={onRead}
              />
            </View>
          </View>
        ))}
      </View>
      {record.capabilities?.posted_component_issues_read === true ? (
        <Pressable
          style={s.action}
          accessibilityRole="button"
          accessibilityLabel="Linh kiện đã xuất"
          onPress={() => onComponents(record.warranty_case_id)}
        >
          <P23Operation source="COMPONENT_ISSUE" />
          <View style={s.fill}>
            <Text style={s.actionTitle}>Linh kiện đã xuất</Text>
            <Text style={s.small}>Xem phiếu đã xuất theo hồ sơ</Text>
          </View>
          <AppIcon name="chevron-right" size={20} color={HN_HOME.blue} />
        </Pressable>
      ) : null}
      <View style={s.notice}>
        <Text style={s.muted}>
          Thông tin được xem lại từ hồ sơ bảo hành hiện có.
        </Text>
      </View>
    </>
  );
}

function P23MetaRow({
  label,
  value,
  last = false,
  valueTestID,
}: {
  label: string;
  value: string;
  last?: boolean;
  valueTestID?: string;
}) {
  return (
    <View style={[s.metaRow, last && s.metaLast]}>
      <Text style={s.metaLabel}>{label}</Text>
      <Text selectable testID={valueTestID} style={s.metaValue}>
        {value}
      </Text>
    </View>
  );
}

type SessionDetail = Awaited<ReturnType<LinkedHistoryRead['session']>>;
function p23SourcePerson(actor:unknown):string{
  if(!actor||typeof actor!=='object')return 'Chưa ghi nhận';
  const name='displayName' in actor&&typeof actor.displayName==='string'?actor.displayName.trim():'';
  const userId='userId' in actor&&typeof actor.userId==='string'?actor.userId:'';
  // The owner decoder separately verifies permission and the directory subject ID.
  const directory='currentDirectoryName' in actor&&typeof actor.currentDirectoryName==='string'?actor.currentDirectoryName.trim():'';
  return name || (userId&&directory ? directory+' (tên hiện tại)' : userId ? 'ID tài khoản: '+userId : 'Chưa ghi nhận');
}
function p23KnownInstant(value:string|null|undefined):string{
  return value ? historyInstant(value) : 'Chưa ghi nhận';
}
/** Session evidence is separate from the result of its related business document. */
function p23DetailSessionStatus(batch:ScanSessionRow,evidence:SessionDetail['evidence']):string{
  if(batch.status)return historyStatus(batch.status);
  const retained=legacyRetainedCount({...batch,evidence},'total');
  if(retained!==null)return retained>0?'Đã có ghi nhận':'Chưa có ghi nhận';
  const activity=evidence?.scanActivity,summary=evidence?.summary;
  if(activity?.status==='RECORDED_SCAN_EVENTS'&&(activity.eventCount??0)>0||
    (p23VerifiedMetric(summary?.verifiedValidCodes,'VERIFIED_PERSISTED_RESULTS','UNIQUE_CODE')??0)>0||
    (p23VerifiedMetric(summary?.duplicateAttempts,'RECORDED_RESULTS','ATTEMPT')??0)>0||
    (p23VerifiedMetric(summary?.explicitRejectedAttempts,'RECORDED_RESULTS','ATTEMPT')??0)>0)return 'Đã ghi nhận lượt quét';
  return activity?.status==='NO_RECORDED_SCANS'&&activity.eventCount===0?'Chưa có lượt quét':'Chưa xác minh dữ liệu phiên';
}
function p23QualifiedTime(value:string|null|undefined):string|null{
  const rendered=value?historyInstant(value):'';
  return /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/.test(rendered)?rendered:null;
}
export function P23SessionDetail({data,onRead,onOpenRelated,warehouseName,latestActorReference,latestCreatorReference,latestActorPending=false}:{
  data:Omit<SessionDetail,'events'>&{events:readonly SessionDetail['events'][number][]};
  onRead(text:string):void;
  onOpenRelated?:(link:NonNullable<SessionDetail['evidence']>['relatedDocuments'][number])=>void;
  warehouseName?:string;
  latestActorReference?:P23CurrentActorReference|null;
  latestActorPending?:boolean;
  latestCreatorReference?:P23CurrentCreatorReference|null;
}){
  const [technical,setTechnical]=useState(false);
  const batch=data.batch,evidence=data.evidence,activity=evidence?.scanActivity;
  const hasLegacyActor=!evidence&&!!data.latestEvent?.actorReference;
  const hasLegacyCreator=!evidence&&!hasLegacyActor&&!!batch.creatorReference;
  const currentCreator=hasLegacyCreator&&latestCreatorReference?.source==='CURRENT_DIRECTORY_FOR_PERSISTED_BATCH_CREATOR'&&
    latestCreatorReference.sessionId===batch.id&&latestCreatorReference.userId===batch.creatorReference?.userId?latestCreatorReference:null;
  const latestActor=!evidence&&latestActorReference?.source==='CURRENT_DIRECTORY_FOR_PERSISTED_EVENT_ACTOR'&&
    latestActorReference.eventId===data.latestEvent?.id&&latestActorReference.userId===data.latestEvent?.actorReference?.userId
    ?latestActorReference:null;
  const latestRecorded=!evidence&&data.latestEventStatus==='AVAILABLE_RETAINED_EVENTS'?p23QualifiedTime(data.latestEvent?.occurredAt):null;
  const identity=p23SessionDisplayIdentity(batch),sessionStatus=p23DetailSessionStatus(batch,evidence);
  const scanners=evidence?.scanners?.map(p23SourcePerson).filter(value=>value!=='Chưa ghi nhận');
  const recorders=evidence?.recorders?.map(p23SourcePerson).filter(value=>value!=='Chưa ghi nhận');
  const first=p23QualifiedTime(activity?.firstScannedAt),last=p23QualifiedTime(activity?.lastScannedAt);
  const scanRange=activity?.status==='RECORDED_SCAN_EVENTS'&&first&&last
    ? first+'–'+(first.slice(0,10)===last.slice(0,10)?last.slice(11):last):'Chưa xác minh thời gian quét';
  const total=activity?.status==='PARTIAL_SOURCE'?null:activity?.eventCount??null;
  const metrics=[
    {id:'total',label:evidence?'Tổng lượt quét':'Lượt đã ghi nhận',value:evidence?total:legacyRetainedCount(batch,'total')},
    {id:'valid',label:'Mã hợp lệ',value:p23VerifiedMetric(evidence?.summary.verifiedValidCodes,'VERIFIED_PERSISTED_RESULTS','UNIQUE_CODE')},
    {id:'duplicate',label:evidence?'Mã trùng':'Lượt trùng',value:evidence?p23VerifiedMetric(evidence?.summary.duplicateAttempts,'RECORDED_RESULTS','ATTEMPT'):legacyRetainedCount(batch,'duplicate')},
  ];
  const primary=evidence?.primaryDocument;
  return <>
    <View style={s.detailCard}>
      <View style={s.detailHero}>
        <View style={s.detailGlyph}><AppIcon name="scan" size={21} color={HN_OPERATIONS.nfc.ink}/></View>
        <View style={s.fill}>
          <Text testID="P23.session.title" selectable style={s.detailName}>{identity.displayCode}</Text>
          {identity.timeSuffix?<View accessible accessibilityLabel={identity.numberSuffix?'Hậu tố số phiên do nguồn cung cấp':`Giờ tạo ${identity.created.slice(11)}; nhãn hiển thị`}><RecordTimeBadge suffix={identity.timeSuffix} scale={0.8}/></View>:null}
          <Text style={s.detailSmall}>{historySource(batch.sourceType)}</Text>
        </View>
        <P23Status value={batch.status} displayLabel={sessionStatus} testID="P23.detail.session-status"/>
      </View>
      <Text testID="P23.detail.scan-range" style={s.detailSmall}>{scanRange}</Text>
    </View>
    <View testID="P23.detail.people" style={s.detailCard}>
      <View style={s.detailPerson}>
        <AppIcon name="user" size={16} color={HN_HOME.muted}/>
        <View style={s.fill}>
          <Text testID="P23.detail.scanners" style={[s.detailText,{fontWeight:'600'}]}>{latestActor?.name||scanners?.join('\n')||(hasLegacyActor?(latestActorPending?'Đang đọc tên người ghi nhận…':'Chưa xác minh tên người ghi nhận'):'Chưa ghi nhận người quét')}</Text>
          <Text style={s.detailSmall}>{latestActor?'Người ghi nhận gần nhất · tên hiện tại':hasLegacyActor?'Người ghi nhận gần nhất':'Người quét'}</Text>
          {latestActor?<Text style={s.detailSmall}>Chưa có tên lưu tại thời điểm thao tác.</Text>:null}
          {recorders?.length?<Text testID="P23.detail.recorders" style={s.detailSmall}>Người ghi nhận phiếu: {recorders.join('\n')}</Text>:null}
          {evidence?.creator?<Text style={s.detailSmall}>Người tạo phiên: {evidence.creator.displayName||evidence.creator.currentDirectoryName&&evidence.creator.currentDirectoryName+' (tên hiện tại)'||'Chưa có tên lưu tại thời điểm tạo'}</Text>:null}
          {hasLegacyCreator?<Text testID="P23.detail.creator-reference" style={s.detailSmall}>
            Người tạo phiên: {currentCreator?currentCreator.name+' (tên hiện tại)':latestActorPending?'Đang đọc tên hiện tại…':'Chưa xác minh tên hiện tại'}
          </Text>:null}
        </View>
      </View>
      <View style={[s.detailPerson,s.detailDivider]}><AppIcon name="warehouse" size={16} color={HN_HOME.muted}/><Text style={[s.detailText,s.fill]}>{evidence?.warehouse.name?.trim()||warehouseName?.trim()||'Kho chưa xác minh'}</Text></View>
      <View style={s.detailDivider}>
        {!evidence?<Text style={s.detailSmall}>{latestRecorded?'Ghi nhận gần nhất: '+latestRecorded:'Chưa có mốc ghi nhận đã xác minh'}</Text>:<>
        <Text style={s.detailSmall}>Thời gian quét gốc chưa được ghi nhận</Text>
        <View style={s.detailTimes}>
          <View style={s.fill}><Text style={s.detailText}>{first??'Chưa ghi nhận'}</Text><Text style={s.detailSmall}>Lượt quét đầu tiên</Text></View>
          <View style={s.fill}><Text style={s.detailText}>{last??'Chưa ghi nhận'}</Text><Text style={s.detailSmall}>Lượt quét gần nhất</Text></View>
        </View>
        </>}
      </View>
    </View>
    <View style={s.detailMetrics}>
      {metrics.map(metric=><View key={metric.id} testID={'P23.detail.metric.'+metric.id} style={[s.detailMetric,
        metric.id==='duplicate'?{backgroundColor:'#FFF5DF',borderColor:'#FDE5B5'}:{backgroundColor:'#F0F7FF',borderColor:'#DBEAFE'}]}>
        <Text style={[s.detailMetricValue,{color:metric.id==='duplicate'?'#925800':'#203F60'}]}>{historyCount(metric.value)}</Text>
        <Text style={[s.detailSmall,metric.id==='duplicate'?{color:'#925800'}:null]}>{metric.label}</Text>
      </View>)}
    </View>
    <Text accessibilityRole="header" style={[s.detailText,{fontWeight:'700'}]}>Danh sách mã đã quét</Text>
    {data.events.map((event,index)=>{
      const code='displayCode' in event&&typeof event.displayCode==='string'?event.displayCode:null;
      const serial='serial' in event&&typeof event.serial==='string'&&event.serial.trim()?event.serial:null;
      const actor='actor' in event?event.actor:null;
      const scanned='scannedAt' in event&&typeof event.scannedAt==='string'?p23QualifiedTime(event.scannedAt):null;
      const occurred='occurredAt' in event&&typeof event.occurredAt==='string'?event.occurredAt:null;
      const created='createdAt' in event&&typeof event.createdAt==='string'?event.createdAt:evidence?null:event.time;
      const recorded=p23QualifiedTime(created);
      const recorder='recorderReference' in event?event.recorderReference:null;
      const resolved='resolvedReference' in event&&event.resolvedReference&&typeof event.resolvedReference==='object'?event.resolvedReference:null;
      const skuId=resolved&&'skuId' in resolved&&typeof resolved.skuId==='string'?resolved.skuId:null;
      return <View key={event.id} testID={'P23.session.event.'+event.id} style={s.detailEvent}>
        <View style={s.detailOrdinal}><Text style={s.detailSmall}>{index+1}</Text></View>
        <View style={s.fill}>
          <View style={[s.row,{alignItems:'flex-start'}]}>
            {code?<Pressable accessibilityRole="button" accessibilityLabel={'Đọc mã đã ghi nhận '+code} onPress={()=>onRead(code)} style={s.fill}><Text style={[s.detailText,{fontWeight:'700'}]}>{code}</Text></Pressable>:<Text style={[s.detailText,s.fill,{fontWeight:'700'}]}>Mã chưa được cung cấp</Text>}
            <Text testID={'P23.detail.event-time.'+event.id} accessibilityLabel={recorded?'Thời điểm ghi nhận '+recorded:'Thời điểm ghi nhận chưa có'} style={s.detailSmall}>{recorded?'Ghi nhận '+recorded.slice(11):'Chưa có giờ ghi nhận'}</Text>
          </View>
          {serial?<Text selectable style={s.detailSmall}>{serial}</Text>:null}
          <View style={[s.row,{justifyContent:'space-between'}]}><Text style={[s.detailSmall,s.fill]}>{p23SourcePerson(actor)}</Text><P23Status value={event.status}/></View>
          {recorder?<Text style={s.detailSmall}>Người ghi nhận phiếu: {p23SourcePerson(recorder)}</Text>:null}
          {'quantity' in event&&typeof event.quantity==='number'?<Text style={s.detailSmall}>Số lượng ghi nhận: {event.quantity}</Text>:null}
          {technical?<View style={{gap:3}}>
            <Text style={s.detailSmall}>Thời điểm ghi nhận: {p23KnownInstant(created)}</Text>
            <Text style={s.detailSmall}>Thời điểm sự kiện (occurred_at): {p23KnownInstant(occurred)}</Text>
            <Text style={s.detailSmall}>Mốc nguồn scanned_at: {scanned??'Chưa ghi nhận'}</Text>
            <Text style={s.detailSmall}>Mốc nguồn không xác nhận thời gian quét trên thiết bị.</Text>
            <Text style={s.detailSmall}>Người quét: {p23SourcePerson(actor)}</Text>
            {skuId?<Text selectable style={s.detailSmall}>SKU ID tham chiếu dòng phiếu: {skuId}</Text>:null}
            {evidence?<Text style={s.detailSmall}>Serial/SKU lưu tại thời điểm quét chưa được ghi nhận.</Text>:null}
          </View>:null}
        </View>
      </View>;
    })}
    {!data.events.length?<Text style={s.detailSmall}>Phần nguồn đã tải chưa có bản ghi để hiển thị.</Text>:null}
    <View testID="P23.detail.related" style={s.detailRelated}>
      <AppIcon name="info" size={17} color={HN_HOME.blue}/>
      <View style={s.fill}><Text style={[s.detailText,{color:HN_HOME.blue}]}>{primary?`${primary.number?.trim()||'Chưa ghi nhận mã phiếu'} · ${historyStatus(primary.status)}`:'Chưa có liên kết chứng từ đã xác minh'}</Text>
        <Text style={s.detailSmall}>Kết quả chứng từ tách biệt trạng thái phiên</Text>
      </View>
    </View>
    {primary&&onOpenRelated?<Pressable testID="P23.detail.open-document" accessibilityRole="button" accessibilityLabel="Xem chứng từ liên quan" onPress={()=>onOpenRelated(primary)} style={s.controlLink}><Text style={s.controlText}>Xem chứng từ liên quan</Text></Pressable>:null}
    <Pressable accessibilityRole="button" accessibilityLabel="Thông tin kỹ thuật phiên quét" accessibilityState={{expanded:technical}} onPress={()=>setTechnical(value=>!value)} style={s.tap}>
      <Text style={s.detailSmall}>{technical?'Thu gọn thông tin kỹ thuật':'Thông tin kỹ thuật phiên quét'}</Text>
    </Pressable>
    {technical?<View testID="P23.detail.technical" style={s.detailCard}>
      {!data.events.some(event=>'displayCode' in event&&typeof event.displayCode==='string')?<Text style={s.detailSmall}>Mã của các lượt đã tải chưa có nguồn được duyệt.</Text>:null}
      <Text style={s.detailSmall}>Định danh phiên quét</Text><Text testID="P23.session.id" selectable style={s.detailText}>{batch.id}</Text>
      <Text style={s.detailSmall}>Mã định danh từ nguồn, không phải số phiên.</Text>
      <P23MetaRow label="Ngày tạo phiên" value={p23KnownInstant(batch.createdAt)}/>
      {batch.startedAt?<P23MetaRow label="Bắt đầu phiên" value={p23KnownInstant(batch.startedAt)}/>:null}
      {batch.endedAt?<P23MetaRow label="Kết thúc phiên" value={p23KnownInstant(batch.endedAt)}/>:null}
      <P23MetaRow label="Hoạt động mới nhất" value={p23KnownInstant(evidence?.latestEvent?.createdAt??data.latestEvent?.occurredAt)}/>
      <P23MetaRow label="Số lượt quét đã ghi nhận" value={activity?.eventCount!==null&&activity?.eventCount!==undefined?historyCount(activity.eventCount):'Chưa xác minh'}/>
      <P23MetaRow label="Lượt quét đầu tiên" value={p23KnownInstant(activity?.firstScannedAt)}/>
      <P23MetaRow label="Lượt quét gần nhất" value={p23KnownInstant(activity?.lastScannedAt)}/>
      <P23MetaRow label="Người quét" value={scanners?.join('\n')||'Chưa ghi nhận người quét'}/>
      {recorders?.length?<P23MetaRow label="Người ghi nhận phiếu" value={recorders.join('\n')}/>:null}
      {evidence?.creator?<P23MetaRow label="Người tạo phiên" value={p23SourcePerson(evidence.creator)}/>:null}
      <P23MetaRow label="Kho" value={evidence?.warehouse.name?.trim()||warehouseName?.trim()||'Chưa xác minh'}/>
      <P23MetaRow label="Trạng thái phiên" value={sessionStatus}/>
      <P23MetaRow label="Trạng thái nguồn" value={batch.status?historyStatus(batch.status):'Chưa ghi nhận'}/>
      <P23MetaRow label="Kết quả chứng từ" value={primary?historyStatus(primary.status):'Chưa có nguồn xác minh'}/>
      <P23MetaRow label="Phiếu liên quan" value={primary?.number?.trim()||'Chưa có nguồn xác minh'}/>
      <P23MetaRow label="Mã bị từ chối" value={historyCount(evidence?evidence.summary.explicitRejectedAttempts.value:batch.counts.explicitRejected)}/>
      <P23MetaRow label="Linh kiện đã xuất" value={evidence?.summary.issuedComponentQuantity.status==='NOT_APPLICABLE'?'Không áp dụng':historyCount(evidence?evidence.summary.issuedComponentQuantity.value:batch.counts.issuedQuantity)}/>
      <Text style={s.detailSmall}>Lượt đọc: Được chấp nhận {historyCount(batch.counts.accepted)} · Trùng {historyCount(batch.counts.duplicate)} · Từ chối có nguồn {historyCount(batch.counts.explicitRejected)}</Text>
      {evidence?.relatedDocuments.map(link=><Text key={link.kind+link.id} style={s.detailSmall}>{link.number?.trim()||'Chưa ghi nhận mã phiếu'} · {historyStatus(link.status)}</Text>)}
    </View>:null}
  </>;
}

/** Visible Note K37: identity and source information precede verified metrics and codes. */
export function P23RecordedSessionDetail({data,onRead,onOpenRelated,warehouseName,latestActorReference,latestCreatorReference,latestActorPending=false,technicalVisible}:React.ComponentProps<typeof P23SessionDetail>&{technicalVisible?:boolean}){
  const [localTechnical,setTechnical]=useState(false);
  const technical=technicalVisible??localTechnical;
  const {batch,evidence}=data,summary=evidence?.summary,identity=p23SessionDisplayIdentity(batch);
  const readableIdentity=identity.number??identity.displayCode+(identity.timeSuffix?' #'+identity.timeSuffix.replace(/^#/,''):'');
  const valid=p23VerifiedMetric(summary?.verifiedValidCodes,'VERIFIED_PERSISTED_RESULTS','UNIQUE_CODE');
  const rejected=p23VerifiedMetric(summary?.explicitRejectedAttempts,'RECORDED_RESULTS','ATTEMPT');
  const issued=p23VerifiedMetric(summary?.issuedComponentQuantity,'VERIFIED_POSTED_LEDGER','COMPONENT_UNIT');
  const duplicate=evidence?p23VerifiedMetric(summary?.duplicateAttempts,'RECORDED_RESULTS','ATTEMPT'):legacyRetainedCount(batch,'duplicate');
  const lookup=evidence?.lookupObservation;
  const lookupCount=p23VerifiedMetric(summary?.resolvedLookupCodes,'VERIFIED_SERVER_LOOKUP_RESOLUTION','LOOKUP_OBSERVATION');
  const metrics=lookup?[{id:'lookup',label:'Lượt tra cứu',value:lookupCount},{id:'rejected',label:'Mã bị từ chối',value:rejected},{id:'duplicate',label:'Mã trùng',value:duplicate}]
    :[{id:'valid',label:'Mã hợp lệ',value:valid},{id:'rejected',label:'Mã bị từ chối',value:rejected},{id:'issued',label:'Linh kiện đã xuất',value:issued}];
  const scanners=evidence?.scanners?.map(p23SourcePerson).filter(name=>name!=='Chưa ghi nhận');
  const recorders=evidence?.recorders?.map(p23SourcePerson).filter(name=>name!=='Chưa ghi nhận');
  const legacyActor=!evidence&&latestActorReference?.source==='CURRENT_DIRECTORY_FOR_PERSISTED_EVENT_ACTOR'
    &&latestActorReference.eventId===data.latestEvent?.id&&latestActorReference.userId===data.latestEvent?.actorReference?.userId?latestActorReference:null;
  const legacyCreator=!evidence&&latestCreatorReference?.source==='CURRENT_DIRECTORY_FOR_PERSISTED_BATCH_CREATOR'
    &&latestCreatorReference.sessionId===batch.id&&latestCreatorReference.userId===batch.creatorReference?.userId?latestCreatorReference:null;
  const sourceLinks=evidence?.relatedDocuments??[];
  const primary=evidence?.primaryDocument;
  const recorded=p23QualifiedTime(evidence?evidence.latestEvent?.createdAt:data.latestEvent?.occurredAt);
  const formalStart=p23QualifiedTime(batch.startedAt),formalEnd=p23QualifiedTime(batch.endedAt);
  const timeValue=formalStart&&formalEnd?formalStart+' – '+(formalStart.slice(0,10)===formalEnd.slice(0,10)?formalEnd.slice(11):formalEnd)
    :recorded??'Chưa ghi nhận';
  // Note groups the case first. Preserve the decoded objects and their owner targets.
  const links=[...sourceLinks.filter(link=>link.kind==='WARRANTY'),...sourceLinks.filter(link=>link.kind!=='WARRANTY')];
  return <>
    <View testID="P23.recorded.identity" style={s.detailCard}>
      <View style={[s.row,{alignItems:'flex-start'}]}>
        <View style={s.fill}>
          <Pressable accessibilityRole="button" accessibilityLabel={'Đọc đầy đủ mã phiên '+readableIdentity} onPress={()=>onRead(readableIdentity)}>
            <Text testID="P23.session.title" selectable numberOfLines={2} style={s.detailName}>{identity.displayCode}</Text>
          </Pressable>
          {identity.timeSuffix?<View accessible accessibilityLabel={identity.numberSuffix?'Hậu tố số phiên do nguồn cung cấp':`Giờ tạo ${identity.created.slice(11)}; nhãn hiển thị`}><RecordTimeBadge suffix={identity.timeSuffix} scale={0.8}/></View>:null}
        </View>
        <P23Status value={primary?.status??batch.status} documentStatus={!!primary} completedLookup={!!lookup} listReference
          displayLabel={primary?'Phiếu: '+historyStatus(primary.status):p23DetailSessionStatus(batch,evidence)}/>
      </View>
      <Text style={s.detailSmall}>{historySource(batch.sourceType)} · {historyDay(batch.createdAt)}</Text>
    </View>
    <View testID="P23.recorded.information" style={s.detailCard}>
      <View testID="P23.recorded.time"><P23MetaRow label={formalStart&&formalEnd?'Thời gian':'Thời gian ghi nhận'} value={timeValue}/></View>
      <View testID="P23.recorded.scanner"><P23MetaRow label="Người quét" value={scanners?.join('\n')||'Chưa ghi nhận người quét'} valueTestID={lookup?'P23.lookup.operator':undefined}/></View>
      {recorders?.length?<Text style={s.detailSmall}>Người ghi nhận phiếu: {recorders.join('\n')}</Text>:null}
      {legacyActor?<Text style={s.detailSmall}>Người ghi nhận gần nhất: {legacyActor.name} (tên hiện tại)</Text>:null}
      <View testID="P23.recorded.warehouse"><P23MetaRow label="Kho" value={evidence?.warehouse.name?.trim()||warehouseName?.trim()||'Chưa xác minh'}/></View>
      <View testID="P23.recorded.session-state"><P23MetaRow label="Trạng thái phiên" value={p23DetailSessionStatus(batch,evidence)}/></View>
      <View testID="P23.recorded.document-result"><P23MetaRow label="Kết quả chứng từ" value={lookup?'Không áp dụng':primary?historyStatus(primary.status):'Chưa có chứng từ đã xác minh'}/></View>
      <View testID="P23.recorded.related-number"><P23MetaRow label="Phiếu liên quan" value={lookup?'Không áp dụng':primary?.number?.trim()||'Chưa có mã phiếu đã xác minh'}/></View>
      {lookup?<View testID="P23.lookup.information" style={{gap:6}}>
        <View style={s.row}><View style={s.fill}><Text style={s.detailSmall}>Bắt đầu</Text>
          <Text testID="P23.lookup.started-at" style={s.detailSmall}>{historyInstant(batch.startedAt)}</Text></View>
          <View style={s.fill}><Text style={s.detailSmall}>Kết thúc</Text>
            <Text testID="P23.lookup.ended-at" style={s.detailSmall}>{historyInstant(batch.endedAt)}</Text></View></View>
        <Text testID="P23.lookup.decoded-at" style={s.detailSmall}>Nhận mã: {historyInstant(evidence.latestEvent?.lookupTiming?.decodedAt)}</Text>
        <Text style={s.detailSmall}>Thời gian trên thiết bị · {lookup.inputMethod==='MANUAL'?'Nhập tay':lookup.inputMethod==='IMAGE'?'Quét từ ảnh':lookup.inputMethod==='HARDWARE'?'Máy đọc mã':'Camera'}</Text>
      </View>:null}
    </View>
    <View testID="P23.recorded.metrics" style={s.recordedMetrics}>
      {metrics.map((metric,index)=><View key={metric.id} testID={'P23.detail.metric.'+metric.id} style={[s.recordedMetric,index>0&&s.recordedMetricBorder]}>
        <Text style={s.recordedMetricValue}>{historyCount(metric.value)}</Text><Text style={s.detailSmall}>{metric.label}</Text>
        {metric.id==='issued'&&summary?.issuedComponentQuantity.status==='NOT_APPLICABLE'?<Text style={s.detailSmall}>Không áp dụng</Text>:null}
      </View>)}
    </View>
    <View style={{gap:3}}><Text style={s.detailSmall}>Lượt đọc trùng: {historyCount(duplicate)} · Không cộng vào mã hợp lệ.</Text>
      <Text accessibilityRole="header" style={s.recordedHeading}>Mã đã ghi nhận</Text></View>
    <View testID="P23.recorded.codes" style={s.recordedCodes}>
      {data.events.map((event,index)=>{
        const code='displayCode' in event&&typeof event.displayCode==='string'&&event.displayCode.trim()?event.displayCode:null;
        const created='createdAt' in event&&typeof event.createdAt==='string'?event.createdAt:evidence?null:event.time;
        const recorded=p23QualifiedTime(created);
        const quantity='quantity' in event&&typeof event.quantity==='number'&&Number.isSafeInteger(event.quantity)&&event.quantity>0?event.quantity:null;
        const recorder='recorderReference' in event?event.recorderReference:null;
        const lookupSnapshot=lookup&&evidence?.latestEvent?.eventId===event.eventId?evidence.latestEvent.lookupSnapshot:null;
        return <View key={event.id} testID={'P23.session.event.'+event.id} style={[s.recordedCode,index<data.events.length-1&&s.recordedCodeBorder]}>
          {code?<Pressable accessibilityRole="button" accessibilityLabel={'Đọc mã đã ghi nhận '+code} onPress={()=>onRead(code)}>
            <Text style={[s.detailText,{fontWeight:'700'}]} numberOfLines={2}>{code}</Text>
          </Pressable>:<Text style={[s.detailText,{fontWeight:'700'}]}>Mã chưa được cung cấp</Text>}
          <Text testID={'P23.detail.event-time.'+event.id} accessibilityLabel={recorded?'Thời điểm ghi nhận '+recorded:'Thời điểm ghi nhận chưa có'} style={s.detailSmall}>
            {recorded?'Ghi nhận '+recorded.slice(11):'Chưa có giờ ghi nhận'} · {historyStatus(event.status)}{quantity!==null?' · SL '+quantity:''}
          </Text>
          {recorder?<Text style={s.detailSmall}>Người ghi nhận phiếu: {p23SourcePerson(recorder)}</Text>:null}
          {lookupSnapshot?<><Text style={s.detailSmall} numberOfLines={1}>{lookupSnapshot.skuCode} · {lookupSnapshot.skuName}</Text>
            {lookupSnapshot.serial?<Text style={s.detailSmall}>Serial: {lookupSnapshot.serial}</Text>:null}</>:null}
        </View>;
      })}
      {!data.events.length?<View style={s.recordedCode}><Text style={s.detailSmall}>Phần nguồn đã tải chưa có bản ghi để hiển thị.</Text></View>:null}
    </View>
    <View style={s.recordedSection}>
      <Text accessibilityRole="header" style={s.recordedHeading}>Liên quan</Text>
      {links.map(link=>{
        const warranty=link.kind==='WARRANTY';
        const title=warranty?'Hồ sơ bảo hành':link.kind==='INBOUND'?'Phiếu nhập đã xác minh':'Phiếu xuất đã xác minh';
        const primary=evidence?.primaryDocument?.id===link.id&&evidence.primaryDocument.kind===link.kind;
        return <Pressable key={link.kind+link.id} testID={'P23.recorded.related.'+link.kind+'.'+link.id}
          accessibilityRole="button" accessibilityLabel={primary?'Xem chứng từ liên quan':title+' '+(link.number??'')}
          disabled={!onOpenRelated} onPress={()=>onOpenRelated?.(link)} style={[s.recordedLink,!onOpenRelated&&{opacity:0.55}]}>
          <View style={[s.recordedLinkIcon,{backgroundColor:warranty?HN_OPERATIONS.warranty.soft:HN_OPERATIONS.outbound.soft}]}>
            <AppIcon name={warranty?'wrench':'scan'} size={19} color={warranty?HN_OPERATIONS.warranty.ink:HN_OPERATIONS.outbound.ink}/>
          </View>
          <View style={s.fill}><Text style={[s.detailText,{fontWeight:'600'}]}>{title}</Text>
            <Text style={s.detailSmall} numberOfLines={2}>{link.number?.trim()||'Chưa ghi nhận mã phiếu'} · {historyStatus(link.status)}</Text></View>
          <AppIcon name="chevron-right" size={16} color={HN_HOME.blue}/>
        </Pressable>;
      })}
      {!links.length?<View style={s.detailRelated}><AppIcon name="info" size={17} color={HN_HOME.blue}/><Text style={[s.detailSmall,s.fill]}>Chưa có liên kết chứng từ đã xác minh</Text></View>:null}
    </View>
    <View testID="P23.recorded.notice" style={s.detailRelated}><Text style={[s.detailSmall,{color:HN_HOME.blue}]}>{lookup?'Kết quả tra cứu đã được lưu vào lịch sử.':'Kết quả xuất dựa trên nguồn xác nhận; kết thúc phiên không tự đồng nghĩa đã xuất.'}</Text></View>
    {technicalVisible===undefined?<Pressable accessibilityRole="button" accessibilityLabel="Thông tin kỹ thuật phiên quét" accessibilityState={{expanded:technical}}
      onPress={()=>setTechnical(value=>!value)} style={s.tap}><Text style={s.detailSmall}>{technical?'Thu gọn thông tin kỹ thuật':'Thông tin kỹ thuật phiên quét'}</Text></Pressable>:null}
    {technical?<View testID="P23.detail.technical" style={s.detailCard}>
      <Text style={s.detailSmall}>Định danh phiên quét</Text><Text testID="P23.session.id" selectable style={s.detailText}>{batch.id}</Text>
      <Text style={s.detailSmall}>LS và giờ tạo chỉ là nhãn hiển thị khi nguồn chưa lưu số phiên.</Text>
      <P23MetaRow label="Ngày tạo phiên" value={p23KnownInstant(batch.createdAt)}/>
      <P23MetaRow label="Hoạt động mới nhất" value={p23KnownInstant(evidence?evidence.latestEvent?.createdAt:data.latestEvent?.occurredAt)}/>
      <P23MetaRow label="Bắt đầu phiên" value={p23KnownInstant(batch.startedAt)}/>
      <P23MetaRow label="Kết thúc phiên" value={p23KnownInstant(batch.endedAt)}/>
      <P23MetaRow label="Trạng thái phiên" value={p23DetailSessionStatus(batch,evidence)}/>
      <P23MetaRow label="Trạng thái nguồn" value={batch.status?historyStatus(batch.status):'Chưa ghi nhận'}/>
      <P23MetaRow label="Số lượt đã ghi nhận" value={historyCount(evidence?evidence.scanActivity?.eventCount:legacyRetainedCount(batch,'total'))}/>
      <View testID="P23.detail.people"><Text testID="P23.detail.scanners" style={s.detailSmall}>{scanners?.join('\n')||'Chưa ghi nhận người quét'}</Text>
        {recorders?.length?<Text testID="P23.detail.recorders" style={s.detailSmall}>Người ghi nhận phiếu: {recorders.join('\n')}</Text>:null}
        {legacyActor?<Text style={s.detailSmall}>Người ghi nhận gần nhất: {legacyActor.name} (tên hiện tại)</Text>:null}
        {evidence?.creator?<P23MetaRow label="Người tạo phiên" value={p23SourcePerson(evidence.creator)}/>:legacyCreator?<Text style={s.detailSmall}>Người tạo phiên: {legacyCreator.name} (tên hiện tại)</Text>:latestActorPending?<Text style={s.detailSmall}>Đang đọc tên hiện tại…</Text>:null}
      </View>
      <P23MetaRow label="Kho" value={evidence?.warehouse.name?.trim()||warehouseName?.trim()||'Chưa xác minh'}/>
      <P23MetaRow label="Lượt quét đầu tiên" value={p23KnownInstant(evidence?.scanActivity?.firstScannedAt)}/>
      <P23MetaRow label="Lượt quét gần nhất" value={p23KnownInstant(evidence?.scanActivity?.lastScannedAt)}/>
      <P23MetaRow label="Linh kiện đã xuất" value={summary?.issuedComponentQuantity.status==='NOT_APPLICABLE'?'Không áp dụng':historyCount(issued)}/>
      <Text style={s.detailSmall}>Lượt đọc: Được chấp nhận {historyCount(batch.counts.accepted)} · Trùng {historyCount(batch.counts.duplicate)} · Từ chối có nguồn {historyCount(batch.counts.explicitRejected)}</Text>
      {data.events.map(event=>{
        const created='createdAt' in event&&typeof event.createdAt==='string'?event.createdAt:evidence?null:event.time;
        const occurred='occurredAt' in event&&typeof event.occurredAt==='string'?event.occurredAt:null;
        const scanned='scannedAt' in event&&typeof event.scannedAt==='string'?event.scannedAt:null;
        const resolved='resolvedReference' in event&&event.resolvedReference&&typeof event.resolvedReference==='object'?event.resolvedReference:null;
        const sku=resolved&&'skuId' in resolved&&typeof resolved.skuId==='string'?resolved.skuId:null;
        return <View key={event.id} style={{gap:3}}><Text style={s.detailSmall}>Thời điểm ghi nhận: {p23KnownInstant(created)}</Text>
          <Text style={s.detailSmall}>Thời điểm sự kiện (occurred_at): {p23KnownInstant(occurred)}</Text>
          <Text style={s.detailSmall}>Mốc nguồn scanned_at: {p23KnownInstant(scanned)}</Text>
          <Text style={s.detailSmall}>{lookup?'Giờ nhận mã do thiết bị ghi nhận; giờ sự kiện là thời điểm hệ thống lưu.':'Mốc nguồn không xác nhận thời gian quét trên thiết bị.'}</Text>
          {sku?<Text selectable style={s.detailSmall}>SKU ID tham chiếu dòng phiếu: {sku}</Text>:null}
          {evidence&&!lookup?<Text style={s.detailSmall}>Serial/SKU lưu tại thời điểm quét chưa được ghi nhận.</Text>:null}</View>;
      })}
    </View>:null}
  </>;
}
