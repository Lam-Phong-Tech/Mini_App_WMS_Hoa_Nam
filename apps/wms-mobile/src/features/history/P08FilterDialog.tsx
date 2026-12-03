import {P08_STATUS_GROUP_LABELS,type P08StatusGroups,type P08StatusGroup} from '../../services/wms/p08StatusGroups';
import { P08_FILTER_PAINTS, P08_REFERENCE_QUICK_PAINTS as quickPaint, P23_SESSION_FILTER_PAINTS as sessionPaint } from '../../theme/reference/presenterPaints';
import {HN_UI} from '../../theme/uiKitV3';
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import { Dialog } from '../../ui/Dialog';
import { Button } from '../../ui/Button';
import { FilterChipRow } from '../../ui/FilterChipRow';
import { P08Text as Text } from './P08Presentation';
import { historyStatus } from './historyPresentation';
import { AppIcon } from '../../ui/AppIcon';
import { ThemeProvider, useTheme } from '../../theme/ThemeProvider';
import type { P08Filters, P08Source } from '../../services/wms/p08Types';
import {
  p08CalendarDays,
  p08DateLabel,
  p08PickerBounds,
  p08QuickDate,
  p08ValidDate,
} from './p08Dates';

const styles = StyleSheet.create({
  body: { gap: 20 },
  section: { gap: 12 },
  referenceBody: { gap: 12 },
  referenceSection: { gap: 12 },
  footer: { gap: 10, paddingTop: 16, borderTopWidth: 1 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1, minWidth: 0, paddingHorizontal: 8 },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fieldDisabled: { opacity: 0.6 },
  fill: { flex: 1 },
  centered: { textAlign: 'center' },
  disabledDay: { opacity: 1,backgroundColor:HN_UI.disabled,borderColor:HN_UI.border },
  todayBorder: { borderWidth: 1 },
  selectedText: { color: HN_UI.onBrand },
  rangeDates: { gap: 16 },
  field: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  month: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, padding: 2 },
  day: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
});
type DateField = 'date' | 'from' | 'to';
const referenceStatuses = [
  { key: '', label: 'Tất cả trạng thái' },
  { key: 'WAITING_WEB', label: 'Chờ xử lý trên Web' },
  { key: 'PROCESSING', label: 'Đang xử lý' },
  { key: 'LINKED', label: 'Đã liên kết' },
  { key: 'RECORDED', label: 'Đã ghi nhận' },
];
export function P08FilterDialog({
  visible,
  filters,
  timezone,
  onCancel,
  onApply,
  sourcesVisible = true,
  statusesVisible = true,
  section = 'all',
  statusOptions = [],
  subtitle,
  isSummary = false,
  referenceLayout = false,
  statusGroups,
  sessionLayout = false,
}: {
  visible: boolean;
  filters: P08Filters;
  timezone?: string;
  onCancel: () => void;
  onApply: (value: P08Filters) => void;
  sourcesVisible?: boolean;
  statusesVisible?: boolean;
  section?: 'all' | 'dates' | 'status';
  /** Observed source values only; free exact-status entry remains available. */
  statusOptions?: readonly string[];
  subtitle?: string;
  isSummary?: boolean;
  /** General native history uses the Note K14 range/status composition. */
  referenceLayout?: boolean;
  /** Only a validated same-scope server response can advertise grouped filtering. */
  semanticStatusContract?: string; // Legacy marker is deliberately insufficient.
  statusGroups?: P08StatusGroups;
  /** P23 range/status composition; preserves ALL dates until explicitly picked. */
  sessionLayout?: boolean;
}) {
  const theme = useTheme();
  const safeArea=useSafeAreaInsets();
  const referenceComposition=sessionLayout||referenceLayout;
  const sessionFont=Platform.OS==='android'?'Arimo':Platform.OS==='web'?'Arial':undefined;
  const sessionAction=(sessionLayout||referenceLayout)?{minHeight:48,height:48,paddingVertical:10,borderRadius:10,
    borderWidth:0.8,borderColor:sessionPaint.action,backgroundColor:sessionPaint.action}:undefined;
  const sessionActionLabel=(sessionLayout||referenceLayout)?{fontFamily:sessionFont,fontSize:16,lineHeight:24}:undefined;
  const sectionTitle=referenceComposition?{fontFamily:sessionFont,fontSize:17,lineHeight:24,fontWeight:'600' as const,color:sessionPaint.ink}:undefined;
  const [draft, setDraft] = useState(filters);
  const [date, setDate] = useState(''),
    [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  const [calendar, setCalendar] = useState<DateField>();
  const [month, setMonth] = useState('');
  const [error, setError] = useState<string>();
  const opened = useRef(false);
  let today: string | undefined;
  try {
    if (timezone) {
      const current = p08QuickDate(1, timezone);
      if (current.date_mode === 'DATE') today = current.date;
    }
  } catch {
    /* Invalid or unverified timezone fails closed for calendar shortcuts. */
  }
  useEffect(() => {
    if (!visible) {
      opened.current = false;
      return;
    }
    if (opened.current) return;
    opened.current = true;
    Keyboard.dismiss();
    const rangeFrom = filters.date_mode === 'RANGE' ? filters.from :
      filters.date_mode === 'DATE' ? filters.date : sessionLayout||referenceLayout ? '' : today || '';
    const rangeTo = filters.date_mode === 'RANGE' ? filters.to :
      filters.date_mode === 'DATE' ? filters.date : sessionLayout||referenceLayout ? '' : today || '';
    // Opening a picker is read-only: do not invent Today or broaden its source.
    setDraft(filters);
    setDate(filters.date_mode === 'DATE' ? filters.date : today || '');
    setFrom(rangeFrom);
    setTo(rangeTo);
    setCalendar(undefined);
    setError(undefined);
  }, [visible, filters, today, referenceLayout, section, sourcesVisible, sessionLayout]);
  const groupedStatuses=!sessionLayout&&(referenceLayout||!!statusGroups);
  const groupAvailable=(key:string)=>!!statusGroups&&statusGroups.scope.source===(draft.source??'ALL')&&
    statusGroups.scope.business===(draft.business??'ALL')&&statusGroups.options.some(o=>o.key===key&&o.applicability==='APPLICABLE');
  const choices=groupedStatuses
    ? [...referenceStatuses,...(draft.status?[{key:'raw:'+draft.status,label:historyStatus(draft.status)}]:[])]
    : [{key:'',label:'Tất cả trạng thái'},...statusOptions.map(key=>({key,label:historyStatus(key)}))];
  const close = () => (calendar ? setCalendar(undefined) : onCancel());
  const commit = () => {
    if(sessionLayout && draft.status && !statusOptions.includes(draft.status)) {
      setError('Trạng thái chưa được nguồn đang chọn hỗ trợ. Hãy chọn lại bộ lọc.');
      return;
    }
    if(draft.status_group&&draft.status_group!=='ALL'&&!groupAvailable(draft.status_group)){
      setError('Nhóm trạng thái chưa khả dụng trong nguồn đang chọn. Hãy chọn Tất cả trạng thái hoặc đổi nguồn.');
      return;
    }
    const dates =
      draft.date_mode === 'DATE'
        ? [date]
        : draft.date_mode === 'RANGE'
        ? [from, to]
        : [];
    if (
      dates.some(value => !p08ValidDate(value)) ||
      (draft.date_mode === 'RANGE' && from > to)
    ) {
      setError(
        'Từ ngày phải nhỏ hơn hoặc bằng Đến ngày. Hãy chọn đủ ngày hợp lệ.',
      );
      return;
    }
    if (
      dates.length &&
      (!today ||
        dates.some(
          value => value > today || value < p08PickerBounds(today!, 'date').min,
        ))
    ) {
      setError(
        today
          ? 'Ngày đã chọn nằm ngoài phạm vi cho phép.'
          : 'Chưa xác minh được ngày hiện tại của nguồn lịch sử.',
      );
      return;
    }
    onApply({
      source: draft.source,
      business: draft.business,
      keyword: draft.keyword,
      status: draft.status, status_group:draft.status_group,
      ...(draft.date_mode === 'DATE'
        ? { date_mode: 'DATE', date }
        : draft.date_mode === 'RANGE'
        ? { date_mode: 'RANGE', from, to }
        : { date_mode: 'ALL' }),
    });
  };
  const quick = (days: 1 | 7 | 30 | 90) => {
    if (!timezone || !today) return;
    const selected = p08QuickDate(days, timezone);
    const selectedRange = selected.date_mode === 'DATE'
      ? { date_mode: 'RANGE' as const, from: selected.date, to: selected.date }
      : selected;
    const nextDates = referenceLayout && section === 'all' ? selectedRange : selected;
    setDraft({
      source: draft.source,
      business: draft.business,
      keyword: draft.keyword,
      status: draft.status, status_group:draft.status_group,
      ...nextDates,
    });
    if (selected.date_mode === 'DATE') setDate(selected.date);
    if (nextDates.date_mode === 'RANGE') {
      setFrom(nextDates.from);
      setTo(nextDates.to);
    }
    setError(undefined);
  };
  const reset = () => {
    if((sessionLayout||referenceLayout||isSummary)&&section==='all') {
      setDraft({source:filters.source,business:filters.business,keyword:filters.keyword,date_mode:'ALL'});
      setFrom(''); setTo(''); setCalendar(undefined); setError(undefined);
      return;
    }
    if (section === 'status') {
      setDraft({ ...draft, status: undefined,status_group:undefined });
      setError(undefined);
      return;
    }
    if (!today) return;
    setDate(today);
    setFrom(today);
    setTo(today);
    setDraft({
      source: sourcesVisible && section === 'all' ? 'ALL' : draft.source,
      business: draft.business,
      keyword: draft.keyword,
      status: section === 'dates' ? draft.status : undefined,
      status_group: section === 'dates' ? draft.status_group : undefined,
      date_mode: 'RANGE',
      from: today,
      to: today,
    });
    setError(undefined);
  };
  const pick = (field: DateField) => {
    if (!today) return;
    const value = field === 'from' ? from : field === 'to' ? to : date;
    const bounds = p08PickerBounds(today, field, from, to);
    const selected =
      p08ValidDate(value) && value >= bounds.min && value <= bounds.max
        ? value
        : bounds.max;
    setMonth(selected.slice(0, 7));
    setCalendar(field);
    setError(undefined);
  };
  const field = (key: DateField, label: string, value: string) => (
    <View style={{ gap: referenceComposition?6:theme.spacing.sm }}>
      <Text variant="caption" tone="muted" style={referenceComposition?{fontFamily:sessionFont,fontSize:15,lineHeight:20,color:sessionPaint.helper}:undefined}>
        {label}
      </Text>
      <Pressable
        hitSlop={2}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${p08DateLabel(value)}`}
        accessibilityState={{ disabled: !today }}
        disabled={!today}
        onPress={() => pick(key)}
        style={[
          styles.field,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.divider,
          },
          !today && styles.fieldDisabled,
          referenceComposition&&{height:50,minHeight:50,paddingVertical:0,borderWidth:0.8,borderRadius:12,
            borderColor:sessionPaint.controlBorder,backgroundColor:sessionPaint.field},
        ]}
      >
        <Text style={[styles.fill,referenceComposition&&{fontFamily:sessionFont,fontSize:17,lineHeight:24,color:sessionPaint.ink}]}>{!value && referenceComposition ? 'Tất cả ngày' : p08DateLabel(value)}</Text>
        <AppIcon name="calendar" color={referenceComposition?sessionPaint.action:theme.colors.primary} />
      </Pressable>
    </View>
  );
  const bounds =
    calendar && today ? p08PickerBounds(today, calendar, from, to) : undefined;
  const selected = calendar === 'from' ? from : calendar === 'to' ? to : date;
  const shiftMonth = (step: number) => {
    const at = new Date(month + '-01T00:00:00Z');
    at.setUTCMonth(at.getUTCMonth() + step);
    return at.toISOString().slice(0, 7);
  };
  const dialog = (
    <Dialog
      visible={visible}
      panelTestID={sessionLayout?'P23.session-filter.panel':referenceLayout?'P08.history-filter.panel':undefined}
      panelMaxWidth={referenceComposition ? 434 : 428}
      titleStyle={{ fontSize:22, lineHeight:referenceComposition?30:28,
        ...(referenceComposition?{fontFamily:sessionFont,color:sessionPaint.ink}:{} )}}
      headerAccessoryInTitleColumn={referenceComposition}
      panelStyle={referenceComposition?{padding:0,maxHeight:'100%',borderRadius:18,borderWidth:0.8,borderColor:sessionPaint.border,
        ...(Platform.OS==='web'||(Platform.OS==='android'&&Number(Platform.Version)>=28)
          ?{boxShadow:'0px 16px 50px rgba(6,51,76,0.2)'}:{elevation:12})}:undefined}
      backdropStyle={referenceComposition?{backgroundColor:sessionPaint.overlay,
        // Native Modal spans the system bars. Center in the same App viewport
        // as the reference; asymmetric cutouts must not lift the whole panel.
        marginTop:Platform.OS==='web'?0:safeArea.top,
        marginBottom:Platform.OS==='web'?0:safeArea.bottom}:undefined}
      headerStyle={referenceComposition?{paddingTop:20,paddingHorizontal:20,paddingBottom:18,gap:0}:undefined}
      contentStyle={referenceComposition?{paddingHorizontal:20,paddingTop:0,paddingBottom:20}:undefined}
      footerStyle={referenceComposition?{paddingHorizontal:20,paddingTop:16,paddingBottom:16,borderTopWidth:0.8,
        borderColor:sessionPaint.controlBorder,backgroundColor:sessionPaint.footer,
        borderBottomLeftRadius:17.2,borderBottomRightRadius:17.2}:undefined}
      closeButtonStyle={referenceComposition?{width:44,height:44,minWidth:44,minHeight:44,marginRight:0,borderRadius:9}:undefined}
      closeButtonTextStyle={referenceComposition?{fontFamily:sessionFont,fontSize:28,lineHeight:39.2,fontWeight:'400',color:sessionPaint.close}:undefined}
      footer={
        <View style={styles.actions}>
          {calendar ? (
            <>
              <Button
                label="Hôm nay"
                size={sessionLayout||referenceLayout?'compact':undefined}
                disabled={!today}
                style={styles.action}
                onPress={() => {
                  if (today) setMonth(today.slice(0, 7));
                }}
              />
              <Button
                label="Quay lại"
                size={sessionLayout||referenceLayout?'compact':undefined}
                variant="secondary"
                style={styles.action}
                onPress={() => setCalendar(undefined)}
              />
            </>
          ) : (
            <>
              <Button
                label="Đặt lại"
                size={sessionLayout||referenceLayout?'compact':undefined}
                disabled={section !== 'status' && !today}
                style={[styles.action, { backgroundColor: P08_FILTER_PAINTS.selectionAccent },sessionAction]}
                labelStyle={[{ color: P08_FILTER_PAINTS.onAction },sessionActionLabel]}
                onPress={reset}
              />
              {referenceLayout ? <Pressable
                accessibilityRole="button"
                accessibilityLabel="Hủy"
                onPress={onCancel}
                style={[styles.action, { minHeight: 48, borderWidth: 0.8,borderColor:sessionPaint.controlBorder,borderRadius:10,
                  alignItems: 'center', justifyContent: 'center' }]}
              >
                <Text style={{ fontFamily:sessionFont,fontSize:16,lineHeight:24,color:sessionPaint.ink }}>Hủy</Text>
              </Pressable> : <Button
                label="Hủy"
                size={sessionLayout?'compact':undefined}
                style={[styles.action,sessionAction,sessionLayout&&{backgroundColor:sessionPaint.surface,borderColor:sessionPaint.controlBorder}]}
                labelStyle={sessionLayout?{...sessionActionLabel,color:sessionPaint.ink,fontWeight:'400'}:undefined}
                variant="secondary"
                onPress={onCancel}
              />}
              <Button
                label="Áp dụng"
                size={sessionLayout||referenceLayout?'compact':undefined}
                style={[styles.action, { backgroundColor: P08_FILTER_PAINTS.selectionAccent },sessionAction]}
                labelStyle={[{ color: P08_FILTER_PAINTS.onAction },sessionActionLabel]}
                onPress={commit}
              />
            </>
          )}
        </View>
      }
      title={
        calendar === 'from'
          ? 'Chọn ngày bắt đầu'
          : calendar === 'to'
          ? 'Chọn ngày kết thúc'
          : calendar
          ? 'Chọn ngày'
          : section === 'dates'
          ? 'Chọn thời gian'
          : section === 'status'
          ? 'Chọn trạng thái'
          : 'Bộ lọc lịch sử'
      }
      headerAccessory={
        referenceLayout && error ? (
          <Text tone="danger" accessibilityLiveRegion="polite"
            style={{ fontSize: 13, lineHeight: 20, marginTop: 2, marginBottom: 4 }}>
            {error}
          </Text>
        ) : groupedStatuses&&!statusGroups ? (
          <Text tone="muted" style={{fontSize:13,lineHeight:20,marginTop:2,marginBottom:4}}>
            Nhóm trạng thái chưa khả dụng.
          </Text>
        ) : subtitle ? (
          <Text style={referenceComposition?{fontFamily:sessionFont,fontSize:15,lineHeight:22,color:sessionPaint.helper}:
            { fontSize: 13, color: P08_FILTER_PAINTS.helperText, marginTop: 2, marginBottom: 4 }}>
            {subtitle}
          </Text>
        ) : undefined
      }
      onDismiss={close}
      dismissOnBackdrop={false}
      showCloseButton
    >
      {calendar && bounds ? (
        <View style={[styles.body, referenceLayout && styles.referenceBody,referenceComposition&&{gap:22}]}>
          <View style={styles.month}>
            <Button
              label="‹"
              accessibilityLabel="Tháng trước"
              variant="secondary"
              disabled={shiftMonth(-1) < bounds.min.slice(0, 7)}
              onPress={() => setMonth(shiftMonth(-1))}
            />
            <Text variant="cardTitle">
              Tháng {Number(month.slice(5))} / {month.slice(0, 4)}
            </Text>
            <Button
              label="›"
              accessibilityLabel="Tháng sau"
              variant="secondary"
              disabled={shiftMonth(1) > bounds.max.slice(0, 7)}
              onPress={() => setMonth(shiftMonth(1))}
            />
          </View>
          <View style={styles.grid}>
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(label => (
              <View style={styles.cell} key={label}>
                <Text variant="caption" tone="muted" style={styles.centered}>
                  {label}
                </Text>
              </View>
            ))}
            {p08CalendarDays(month).map((value, i) => {
              const disabled =
                !value || value < bounds.min || value > bounds.max;
              const active = value === selected;
              return (
                <View style={styles.cell} key={value || `blank-${i}`}>
                  {value ? (
                    <Pressable
                      hitSlop={2}
                      accessibilityRole="button"
                      accessibilityLabel={`Chọn ${p08DateLabel(value)}`}
                      accessibilityState={{ disabled, selected: active }}
                      disabled={disabled}
                      onPress={() => {
                        if (disabled) return;
                        if (calendar === 'from') {
                          setFrom(value);
                          if(!to)setTo(value);
                          setDraft(d => ({
                            source: d.source,
                            business: d.business,
                            status: d.status, status_group:d.status_group,
                            keyword: d.keyword,
                            date_mode: 'RANGE',
                            from: value,
                            to: to || value,
                          }));
                        } else if (calendar === 'to') {
                          setTo(value);
                          if(!from)setFrom(value);
                          setDraft(d => ({
                            source: d.source,
                            business: d.business,
                            status: d.status, status_group:d.status_group,
                            keyword: d.keyword,
                            date_mode: 'RANGE',
                            from: from || value,
                            to: value,
                          }));
                        } else {
                          setDate(value);
                          setDraft(d => ({
                            source: d.source,
                            business: d.business,
                            status: d.status, status_group:d.status_group,
                            keyword: d.keyword,
                            date_mode: 'DATE',
                            date: value,
                          }));
                        }
                        setError(undefined);
                        setCalendar(undefined);
                      }}
                      style={[
                        styles.day,
                        {
                          backgroundColor: active
                            ? theme.colors.primary
                            : theme.colors.primarySoft,
                          borderColor: theme.colors.primary,
                        },
                        disabled && styles.disabledDay,
                        value === today && styles.todayBorder,
                      ]}
                    >
                      <Text
                        style={[
                          { color: theme.colors.primaryStrong },
                          active && styles.selectedText,
                          disabled && {color:HN_UI.disabledForeground},
                        ]}
                      >
                        {Number(value.slice(-2))}
                      </Text>
                    </Pressable>
                  ) : (
                    <View style={styles.day} />
                  )}
                </View>
              );
            })}
          </View>
        </View>
      ) : (
        <View style={[styles.body, referenceLayout && styles.referenceBody,referenceComposition&&{gap:22}]}>
          {/* Nguồn hoạt động */}
          {!referenceLayout && sourcesVisible && section !== 'dates' && section !== 'status' ? (
            <View style={[styles.section, referenceLayout && styles.referenceSection]}>
              <Text
                variant="cardTitle"
                style={[{ fontSize: 15, fontWeight: 'bold', color: P08_FILTER_PAINTS.sectionTitle },sectionTitle]}
              >
                Nguồn hoạt động
              </Text>
              <FilterChipRow
                chips={[
                  { key: 'ALL', label: 'Tất cả nguồn' },
                  { key: 'DOCUMENT', label: 'Chứng từ' },
                  { key: 'WARRANTY', label: 'Bảo hành' },
                  { key: 'NFC', label: 'NFC' },
                ]}
                activeKey={draft.source || 'ALL'}
                onSelect={source => {
                  setDraft(d => ({
                    ...d,
                    source: source === 'ALL' ? 'ALL' : (source as P08Source),
                    status: undefined,
                    status_group: undefined,
                  }));
                  setError(undefined);
                }}
              />
            </View>
          ) : null}

          {/* Khoảng thời gian: Chips + 2x2 grid shortcuts + 2 ô Từ ngày - Đến ngày */}
          {section !== 'status' ? (
            <View style={[styles.section, referenceLayout && styles.referenceSection]}>
              <Text
                variant="cardTitle"
                style={[{ fontSize: 15, fontWeight: 'bold', color: P08_FILTER_PAINTS.sectionTitle },sectionTitle]}
              >
                Khoảng thời gian
              </Text>
              {!sessionLayout && !(referenceLayout && section === 'all') ? <FilterChipRow
                chips={[
                  { key: 'ALL', label: 'Tất cả ngày' },
                  { key: 'DATE', label: 'Một ngày' },
                  { key: 'RANGE', label: 'Khoảng ngày' },
                ]}
                activeKey={draft.date_mode || 'ALL'}
                onSelect={mode => {
                  if (mode === 'ALL') {
                    setDraft(d => ({
                      source: d.source,
                      business: d.business,
                      keyword: d.keyword,
                      status: d.status, status_group:d.status_group,
                      date_mode: 'ALL',
                    }));
                  } else if (mode === 'DATE') {
                    if (today) setDate(today);
                    setDraft(d => ({
                      source: d.source,
                      business: d.business,
                      keyword: d.keyword,
                      status: d.status, status_group:d.status_group,
                      date_mode: 'DATE',
                      date: date || today || '',
                    }));
                  } else if (mode === 'RANGE') {
                    if (today) {
                      setFrom(from || today);
                      setTo(to || today);
                    }
                    setDraft(d => ({
                      source: d.source,
                      business: d.business,
                      keyword: d.keyword,
                      status: d.status, status_group:d.status_group,
                      date_mode: 'RANGE',
                      from: from || today || '',
                      to: to || today || '',
                    }));
                  }
                  setError(undefined);
                }}
              /> : null}
              {!sessionLayout ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: referenceLayout ? 8 : 10, marginTop: referenceLayout?0:4 }}>
                {([1, 7, 30, 90] as const).map(days => {
                  const label = days === 1 ? 'Hôm nay' : `${days} ngày`;
                  const expected = referenceLayout && today && timezone ? p08QuickDate(days, timezone) : undefined;
                  const expectedFrom = expected?.date_mode === 'DATE' ? expected.date :
                    expected?.date_mode === 'RANGE' ? expected.from : undefined;
                  const isTodayMode = referenceLayout ? draft.date_mode === 'RANGE' &&
                    from === expectedFrom && to === today : days === 1 && draft.date_mode === 'DATE';
                  return (
                    <Pressable
                      key={days}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected: isTodayMode, disabled: !today }}
                      disabled={!today}
                      onPress={() => quick(days)}
                      style={{
                        width: '48%',
                        flexGrow:referenceLayout?1:undefined,
                        paddingHorizontal:referenceLayout?10:undefined,
                        paddingVertical: referenceLayout ? 8 : 11,
                        minHeight: referenceLayout ? 44 : undefined,
                        borderRadius: referenceLayout?10:8,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: referenceLayout?0.8:1,
                        borderColor: referenceLayout?(isTodayMode?quickPaint.selectedBorder:quickPaint.border):isTodayMode ? P08_FILTER_PAINTS.selectionAccent : P08_FILTER_PAINTS.choiceBorder,
                        backgroundColor: referenceLayout?(isTodayMode?quickPaint.selectedSurface:quickPaint.surface):isTodayMode ? P08_FILTER_PAINTS.selectedChoiceSurface : P08_FILTER_PAINTS.surface,
                      }}
                    >
                      <Text
                        style={{
                          fontSize:referenceLayout?16:14,
                          lineHeight:referenceLayout?22.4:undefined,
                          fontWeight:referenceLayout&&!isTodayMode?'400':'600',
                          color: referenceLayout?(isTodayMode?quickPaint.selectedText:quickPaint.text):isTodayMode ? P08_FILTER_PAINTS.selectionAccent : P08_FILTER_PAINTS.choiceText,
                        }}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View> : null}

              {sessionLayout || (referenceLayout && section === 'all') || draft.date_mode === 'RANGE' ? (
                <View style={{ gap: referenceComposition?14:10, marginTop: sessionLayout?0:4 }}>
                  {field('from', 'Từ ngày', from)}
                  {field('to', 'Đến ngày', to)}
                </View>
              ) : draft.date_mode === 'DATE' ? (
                <View style={{ gap: 10, marginTop: 4 }}>
                  {field('date', 'Ngày', date)}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Trạng thái */}
          {statusesVisible && section !== 'dates' ? (
            <View style={[styles.section, referenceLayout && styles.referenceSection]}>
              <Text
                variant="cardTitle"
                style={[{ fontSize: 15, fontWeight: 'bold', color: P08_FILTER_PAINTS.sectionTitle },sectionTitle]}
              >
                Trạng thái
              </Text>
              <View style={{gap:referenceLayout?8:12}}>{choices.map(opt => {
                const rawChoice=opt.key.startsWith('raw:');
                const disabled=groupedStatuses&&!!opt.key&&!rawChoice&&!groupAvailable(opt.key);
                const checked=groupedStatuses
                  ? rawChoice?draft.status===opt.key.slice(4):!opt.key?!draft.status&&!draft.status_group||!draft.status&&draft.status_group==='ALL':draft.status_group===opt.key
                  : (!draft.status&&!opt.key)||draft.status===opt.key;
                return (
                  <Pressable
                    key={opt.key || 'ALL'}
                    accessibilityRole="radio"
                    accessibilityLabel={opt.label}
                    hitSlop={referenceLayout ? 2 : undefined}
                    accessibilityState={{ checked,disabled }}
                    disabled={disabled}
                    accessibilityHint={disabled?'Nhóm trạng thái chưa áp dụng được cho nguồn đang chọn.':undefined}
                    onPress={() => {
                      if(disabled)return;
                      if(groupedStatuses)setDraft({...draft,status:rawChoice?opt.key.slice(4):undefined,
                        status_group:rawChoice||!opt.key?undefined:opt.key as P08StatusGroup});
                      else setDraft({...draft,status:opt.key||undefined,status_group:undefined});
                      setError(undefined);
                    }}
                    style={{
                      opacity:disabled?0.5:1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingVertical: referenceComposition?11:12,
                      minHeight: referenceComposition?48:undefined,
                      height:referenceComposition?48:undefined,
                      paddingHorizontal: referenceComposition?12:14,
                      borderRadius: 10,
                      borderWidth: referenceComposition?0.8:1,
                      borderColor: referenceComposition?(checked?sessionPaint.selection:sessionPaint.controlBorder):checked ? P08_FILTER_PAINTS.selectionAccent : P08_FILTER_PAINTS.choiceBorder,
                      backgroundColor: referenceComposition?(checked?sessionPaint.selectedSurface:sessionPaint.surface):checked ? P08_FILTER_PAINTS.selectedChoiceSurface : P08_FILTER_PAINTS.surface,
                      gap: 12,
                    }}
                  >
                    <View
                      style={{
                        width: referenceComposition?20:18,
                        height: referenceComposition?20:18,
                        borderRadius: referenceComposition?10:9,
                        borderWidth: referenceComposition?(checked?5.6:1.6):2,
                        backgroundColor:referenceComposition?sessionPaint.surface:undefined,
                        borderColor: referenceComposition?(checked?sessionPaint.selection:P08_FILTER_PAINTS.radioBorder):checked ? P08_FILTER_PAINTS.selectionAccent : P08_FILTER_PAINTS.radioBorder,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {checked && !referenceComposition && (
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: P08_FILTER_PAINTS.selectionAccent,
                          }}
                        />
                      )}
                    </View>
                    <Text
                      style={{
                        fontSize: referenceComposition?17:14,
                        lineHeight:referenceComposition?24:undefined,
                        fontFamily:referenceComposition?sessionFont:undefined,
                        color: referenceComposition?(checked?sessionPaint.selection:sessionPaint.ink):checked ? P08_FILTER_PAINTS.selectionAccent : P08_FILTER_PAINTS.choiceText,
                        fontWeight: referenceComposition?'400':checked ? '600' : 'normal',
                      }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}</View>
            </View>
          ) : null}
          {error && !referenceLayout ? (
            <Text tone="danger" accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
        </View>
      )}
    </Dialog>
  );
  // Text normalizes native board aliases to its provider's family. Opt into
  // the bundled reference face here, rather than changing any global family.
  return sessionLayout||referenceLayout ? <ThemeProvider
    fontFamily={Platform.OS==='web'?'Arial':'Arimo'} referenceFontMetrics>{dialog}</ThemeProvider> : dialog;
}
