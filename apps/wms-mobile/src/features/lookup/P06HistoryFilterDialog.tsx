import { P06_HISTORY_FILTER_PAINTS } from '../../theme/reference/presenterPaints';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { serverNow } from '../../auth/serverClock';
import { SCANNER_ARIAL_FAMILY } from '../../theme/scannerTypography';
import { HN_UI } from '../../theme/uiKitV3';
import { formatVietnamDateValue, vietnamDateKey } from '../../time/vietnamTime';
import { Dialog } from '../../ui/Dialog';
import { ScannerNativeText as Text } from '../../ui/ScannerNativeText';
import type { P06Event, P06Source } from '../../services/wms/p06Catalog';
import { P06Icon } from './P06Design';

export type P06HistoryFilterType = 'ALL' | 'RECEIPT' | 'ISSUE' | 'WARRANTY';
export type P06HistoryDatePreset = 1 | 7 | 30 | 90;

export interface P06HistoryFilterState {
  readonly type: P06HistoryFilterType;
  readonly fromDate: string;
  readonly toDate: string;
  readonly preset: P06HistoryDatePreset | null;
}

export const DEFAULT_P06_HISTORY_FILTER: P06HistoryFilterState = {
  type: 'ALL',
  fromDate: '',
  toDate: '',
  preset: null,
};

const BRAND_TEAL = P06_HISTORY_FILTER_PAINTS.selectionAccent;
const BRAND_TEAL_SOFT = P06_HISTORY_FILTER_PAINTS.selectedSurface;
const WEEK_DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
const PERIOD_OPTIONS: readonly { days: P06HistoryDatePreset; label: string }[] = [
  { days: 1, label: 'Hôm nay' },
  { days: 7, label: '7 ngày' },
  { days: 30, label: '30 ngày' },
  { days: 90, label: '90 ngày' },
];
const TYPE_OPTIONS: readonly { id: P06HistoryFilterType; label: string }[] = [
  { id: 'ALL', label: 'Tất cả loại giao dịch' },
  { id: 'RECEIPT', label: 'Nhập kho' },
  { id: 'ISSUE', label: 'Xuất kho' },
  { id: 'WARRANTY', label: 'Bảo hành' },
];

export function p06HistorySourceForType(type: P06HistoryFilterType): P06Source {
  if (type === 'WARRANTY') return 'WARRANTY';
  if (type === 'RECEIPT' || type === 'ISSUE') return 'LEDGER';
  return 'ALL';
}

export function p06HistoryTypeLabel(type: P06HistoryFilterType): string {
  return (
    TYPE_OPTIONS.find(option => option.id === type)?.label ??
    'Tất cả loại giao dịch'
  );
}

export function p06HistoryTodayYmd(nowEpochMs = serverNow()): string {
  return vietnamDateKey(nowEpochMs) ?? vietnamDateKey(Date.now()) ?? '';
}

export function p06ShiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = String(shifted.getUTCFullYear()).padStart(4, '0');
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function p06PresetRange(
  preset: P06HistoryDatePreset,
  nowEpochMs = serverNow(),
): { fromDate: string; toDate: string } {
  const toDate = p06HistoryTodayYmd(nowEpochMs);
  const fromDate =
    preset === 1 ? toDate : p06ShiftYmd(toDate, -(preset - 1));
  return { fromDate, toDate };
}

export function p06DetectPreset(
  fromDate: string,
  toDate: string,
  nowEpochMs = serverNow(),
): P06HistoryDatePreset | null {
  if (!fromDate || !toDate) return null;
  for (const preset of [1, 7, 30, 90] as const) {
    const range = p06PresetRange(preset, nowEpochMs);
    if (range.fromDate === fromDate && range.toDate === toDate) {
      return preset;
    }
  }
  return null;
}

export function p06HistoryDateChipLabel(
  filter: P06HistoryFilterState,
): string {
  if (!filter.fromDate && !filter.toDate) return 'Tất cả ngày';
  if (filter.preset === 1) return 'Hôm nay';
  if (filter.preset === 7) return '7 ngày';
  if (filter.preset === 30) return '30 ngày';
  if (filter.preset === 90) return '90 ngày';
  const fromText = filter.fromDate
    ? formatVietnamDateValue(filter.fromDate, filter.fromDate)
    : '';
  const toText = filter.toDate
    ? formatVietnamDateValue(filter.toDate, filter.toDate)
    : '';
  if (fromText && toText) {
    return filter.fromDate === filter.toDate
      ? fromText
      : `${fromText} - ${toText}`;
  }
  return fromText ? `Từ ${fromText}` : `Đến ${toText}`;
}

export function p06IsHistoryFilterActive(
  filter: P06HistoryFilterState,
): boolean {
  return filter.type !== 'ALL' || Boolean(filter.fromDate || filter.toDate);
}

export function filterP06TimelineEvents(
  events: readonly P06Event[],
  filter: P06HistoryFilterState,
): P06Event[] {
  const hasDateBound = Boolean(filter.fromDate || filter.toDate);
  return events.filter(event => {
    if (filter.type === 'WARRANTY' && event.source !== 'WARRANTY') {
      return false;
    }
    if (
      filter.type === 'RECEIPT' &&
      !(event.source === 'LEDGER' && event.event_type === 'RECEIPT')
    ) {
      return false;
    }
    if (
      filter.type === 'ISSUE' &&
      !(
        event.source === 'LEDGER' &&
        (event.event_type === 'ISSUE' || event.event_type === 'COMPONENT_ISSUE')
      )
    ) {
      return false;
    }
    if (hasDateBound) {
      const eventYmd = event.occurred_at
        ? vietnamDateKey(event.occurred_at)
        : null;
      if (!eventYmd) return false;
      if (filter.fromDate && eventYmd < filter.fromDate) return false;
      if (filter.toDate && eventYmd > filter.toDate) return false;
    }
    return true;
  });
}

function monthCells(year: number, month: number): { ymd: string; day: number }[] {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const offset = firstDow === 0 ? 6 : firstDow - 1;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: { ymd: string; day: number }[] = [];
  for (let i = 0; i < offset; i++) cells.push({ ymd: '', day: 0 });
  const ym = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ ymd: `${ym}-${String(d).padStart(2, '0')}`, day: d });
  }
  while (cells.length % 7 !== 0) cells.push({ ymd: '', day: 0 });
  return cells;
}

export function P06HistoryFilterDialog({
  visible,
  productCode,
  value,
  onDismiss,
  onApply,
}: {
  visible: boolean;
  productCode?: string;
  value: P06HistoryFilterState;
  onDismiss: () => void;
  onApply: (next: P06HistoryFilterState) => void;
}) {
  const [draft, setDraft] = useState<P06HistoryFilterState>(value);
  const [pickingField, setPickingField] = useState<'from' | 'to' | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const [y, m] = p06HistoryTodayYmd().split('-').map(Number);
    return { year: y || 2026, month: m || 1 };
  });
  const [dateError, setDateError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setDraft(value);
    setPickingField(null);
    setDateError('');
  }, [visible, value]);

  const todayYmd = useMemo(
    () => p06HistoryTodayYmd(),
    // Re-evaluate today when dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible],
  );

  const openCalendar = (field: 'from' | 'to') => {
    const seed =
      (field === 'from' ? draft.fromDate : draft.toDate) ||
      draft.fromDate ||
      draft.toDate ||
      todayYmd;
    const [y, m] = seed.split('-').map(Number);
    if (y && m) setCalendarMonth({ year: y, month: m });
    setDateError('');
    setPickingField(field);
  };

  const applyCalendarDay = (ymd: string) => {
    if (!pickingField || ymd > todayYmd) return;
    let nextFrom = draft.fromDate;
    let nextTo = draft.toDate;
    if (pickingField === 'from') {
      nextFrom = ymd;
      if (nextTo && nextFrom > nextTo) nextTo = ymd;
    } else {
      nextTo = ymd;
      if (nextFrom && nextTo < nextFrom) nextFrom = ymd;
    }
    setDraft({
      ...draft,
      fromDate: nextFrom,
      toDate: nextTo,
      preset: p06DetectPreset(nextFrom, nextTo),
    });
    setDateError('');
    setPickingField(null);
  };

  const clearPickedField = () => {
    if (!pickingField) return;
    const nextFrom = pickingField === 'from' ? '' : draft.fromDate;
    const nextTo = pickingField === 'to' ? '' : draft.toDate;
    setDraft({
      ...draft,
      fromDate: nextFrom,
      toDate: nextTo,
      preset: p06DetectPreset(nextFrom, nextTo),
    });
    setDateError('');
    setPickingField(null);
  };

  const stepMonth = (delta: number) => {
    const d = new Date(Date.UTC(calendarMonth.year, calendarMonth.month - 1 + delta, 1));
    setCalendarMonth({
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
    });
  };

  const activePickedYmd =
    pickingField === 'from'
      ? draft.fromDate
      : pickingField === 'to'
      ? draft.toDate
      : '';

  const cells = useMemo(
    () => monthCells(calendarMonth.year, calendarMonth.month),
    [calendarMonth.year, calendarMonth.month],
  );
  const rows = useMemo(() => {
    const chunked: { ymd: string; day: number }[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      chunked.push(cells.slice(i, i + 7));
    }
    return chunked;
  }, [cells]);

  const handleSelectPreset = (preset: P06HistoryDatePreset) => {
    const range = p06PresetRange(preset);
    setDateError('');
    setDraft({
      ...draft,
      fromDate: range.fromDate,
      toDate: range.toDate,
      preset,
    });
  };

  const handleReset = () => {
    setDateError('');
    setPickingField(null);
    setDraft(DEFAULT_P06_HISTORY_FILTER);
  };

  const handleApply = () => {
    if (draft.fromDate && draft.toDate && draft.fromDate > draft.toDate) {
      setDateError('Từ ngày không được lớn hơn Đến ngày.');
      return;
    }
    onApply({
      ...draft,
      preset: p06DetectPreset(draft.fromDate, draft.toDate),
    });
  };

  const dateInputLabel = (ymd: string) =>
    ymd ? formatVietnamDateValue(ymd, ymd) : 'Tất cả ngày';

  return (
    <Dialog
      visible={visible}
      showCloseButton={true}
      panelMaxWidth={428}
      title="Bộ lọc lịch sử giao dịch"
      headerAccessory={
        productCode ? (
          <Text numberOfLines={1} style={styles.productCode}>
            {productCode}
          </Text>
        ) : undefined
      }
      onDismiss={onDismiss}
      footer={
        pickingField ? (
          <View style={styles.footerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Xóa ngày đã chọn"
              onPress={clearPickedField}
              style={styles.cancelButton}
            >
              <Text style={styles.cancelButtonText}>Xóa ngày</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quay lại bộ lọc"
              onPress={() => setPickingField(null)}
              style={styles.primaryFooterButton}
            >
              <Text style={styles.primaryFooterButtonText}>Xong</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.footerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đặt lại"
              onPress={handleReset}
              style={styles.primaryFooterButton}
            >
              <Text style={styles.primaryFooterButtonText}>Đặt lại</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hủy"
              onPress={onDismiss}
              style={styles.cancelButton}
            >
              <Text style={styles.cancelButtonText}>Hủy</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Áp dụng"
              onPress={handleApply}
              style={styles.primaryFooterButton}
            >
              <Text style={styles.primaryFooterButtonText}>Áp dụng</Text>
            </Pressable>
          </View>
        )
      }
    >
      {pickingField ? (
        <View style={styles.calendarCard}>
          <Text style={styles.sectionTitle}>
            {pickingField === 'from' ? 'Chọn từ ngày' : 'Chọn đến ngày'}
          </Text>
          <View style={styles.calendarHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tháng trước"
              onPress={() => stepMonth(-1)}
              style={styles.monthNavButton}
            >
              <Text style={styles.monthNavText}>‹</Text>
            </Pressable>
            <Text style={styles.calendarMonthTitle}>
              Tháng {String(calendarMonth.month).padStart(2, '0')}/{calendarMonth.year}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tháng sau"
              onPress={() => stepMonth(1)}
              style={styles.monthNavButton}
            >
              <Text style={styles.monthNavText}>›</Text>
            </Pressable>
          </View>
          <View style={styles.weekRow}>
            {WEEK_DAYS.map(day => (
              <View key={day} style={styles.weekCell}>
                <Text style={styles.weekText}>{day}</Text>
              </View>
            ))}
          </View>
          {rows.map((row, rowIndex) => (
            <View key={`row-${rowIndex}`} style={styles.weekRow}>
              {row.map((cell, cellIndex) => {
                if (!cell.ymd) {
                  return <View key={`empty-${rowIndex}-${cellIndex}`} style={styles.dayCell} />;
                }
                const disabled = cell.ymd > todayYmd;
                const selected = cell.ymd === activePickedYmd;
                const isToday = cell.ymd === todayYmd;
                return (
                  <Pressable
                    key={cell.ymd}
                    accessibilityRole="button"
                    accessibilityLabel={`Ngày ${formatVietnamDateValue(cell.ymd, cell.ymd)}`}
                    accessibilityState={{ disabled, selected }}
                    disabled={disabled}
                    onPress={() => applyCalendarDay(cell.ymd)}
                    style={[
                      styles.dayCell,
                      selected && styles.dayCellSelected,
                      !selected && isToday && styles.dayCellToday,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        disabled && styles.dayTextDisabled,
                        selected && styles.dayTextSelected,
                      ]}
                    >
                      {cell.day}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.body}>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Khoảng thời gian</Text>
            <View style={styles.presetGrid}>
              <View style={styles.presetRow}>
                {PERIOD_OPTIONS.slice(0, 2).map(period => {
                  const selected = draft.preset === period.days;
                  return (
                    <Pressable
                      key={period.days}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => handleSelectPreset(period.days)}
                      style={[
                        styles.presetButton,
                        selected && styles.presetButtonSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetText,
                          selected && styles.presetTextSelected,
                        ]}
                      >
                        {period.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.presetRow}>
                {PERIOD_OPTIONS.slice(2, 4).map(period => {
                  const selected = draft.preset === period.days;
                  return (
                    <Pressable
                      key={period.days}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => handleSelectPreset(period.days)}
                      style={[
                        styles.presetButton,
                        selected && styles.presetButtonSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetText,
                          selected && styles.presetTextSelected,
                        ]}
                      >
                        {period.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.dateFields}>
              <View style={styles.dateFieldGroup}>
                <Text style={styles.fieldLabel}>Từ ngày</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Chọn từ ngày"
                  onPress={() => openCalendar('from')}
                  style={styles.dateField}
                >
                  <Text
                    style={[
                      styles.dateFieldText,
                      !draft.fromDate && styles.dateFieldPlaceholder,
                    ]}
                  >
                    {dateInputLabel(draft.fromDate)}
                  </Text>
                  <P06Icon name="calendar" size={18} color={BRAND_TEAL} />
                </Pressable>
              </View>

              <View style={styles.dateFieldGroup}>
                <Text style={styles.fieldLabel}>Đến ngày</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Chọn đến ngày"
                  onPress={() => openCalendar('to')}
                  style={styles.dateField}
                >
                  <Text
                    style={[
                      styles.dateFieldText,
                      !draft.toDate && styles.dateFieldPlaceholder,
                    ]}
                  >
                    {dateInputLabel(draft.toDate)}
                  </Text>
                  <P06Icon name="calendar" size={18} color={BRAND_TEAL} />
                </Pressable>
              </View>
            </View>
            {Boolean(dateError) && (
              <Text style={styles.errorText}>{dateError}</Text>
            )}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Loại giao dịch</Text>
            {TYPE_OPTIONS.map(option => {
              const selected = draft.type === option.id;
              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, checked: selected }}
                  onPress={() =>
                    setDraft({
                      ...draft,
                      type: option.id,
                    })
                  }
                  style={[
                    styles.radioCard,
                    selected && styles.radioCardSelected,
                  ]}
                >
                  <View
                    style={[
                      styles.radioOuter,
                      selected && styles.radioOuterSelected,
                    ]}
                  >
                    {selected && <View style={styles.radioInner} />}
                  </View>
                  <Text
                    style={[
                      styles.radioLabel,
                      selected && styles.radioLabelSelected,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  productCode: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    color: P06_HISTORY_FILTER_PAINTS.secondaryText,
    marginTop: 2,
  },
  body: {
    gap: 16,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: HN_UI.textPrimary,
  },
  presetGrid: {
    gap: 8,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetButton: {
    flex: 1,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: P06_HISTORY_FILTER_PAINTS.fieldBorder,
    backgroundColor: HN_UI.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  presetButtonSelected: {
    borderColor: BRAND_TEAL,
    backgroundColor: BRAND_TEAL_SOFT,
  },
  presetText: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    color: P06_HISTORY_FILTER_PAINTS.controlLabel,
    fontWeight: '500',
  },
  presetTextSelected: {
    color: BRAND_TEAL,
    fontWeight: '600',
  },
  dateFields: {
    gap: 10,
  },
  dateFieldGroup: {
    gap: 4,
  },
  fieldLabel: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    color: P06_HISTORY_FILTER_PAINTS.secondaryText,
  },
  dateField: {
    width: '100%',
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: P06_HISTORY_FILTER_PAINTS.fieldBorder,
    backgroundColor: HN_UI.canvas,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dateFieldText: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 14,
    lineHeight: 20,
    color: HN_UI.textPrimary,
  },
  dateFieldPlaceholder: {
    color: P06_HISTORY_FILTER_PAINTS.secondaryText,
  },
  errorText: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    color: HN_UI.danger,
  },
  radioCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: P06_HISTORY_FILTER_PAINTS.radioCardBorder,
    backgroundColor: HN_UI.canvas,
  },
  radioCardSelected: {
    borderColor: BRAND_TEAL,
    backgroundColor: BRAND_TEAL_SOFT,
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: P06_HISTORY_FILTER_PAINTS.radioBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  radioOuterSelected: {
    borderColor: BRAND_TEAL,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: BRAND_TEAL,
  },
  radioLabel: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 14,
    lineHeight: 20,
    color: P06_HISTORY_FILTER_PAINTS.controlLabel,
  },
  radioLabelSelected: {
    color: BRAND_TEAL,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  primaryFooterButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: BRAND_TEAL,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  primaryFooterButtonText: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: HN_UI.onBrand,
  },
  cancelButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: P06_HISTORY_FILTER_PAINTS.cancelBorder,
    backgroundColor: HN_UI.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  cancelButtonText: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: P06_HISTORY_FILTER_PAINTS.controlLabel,
  },
  calendarCard: {
    gap: 8,
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthNavButton: {
    minWidth: 36,
    minHeight: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: P06_HISTORY_FILTER_PAINTS.fieldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNavText: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 18,
    color: BRAND_TEAL,
    fontWeight: '700',
  },
  calendarMonthTitle: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 14,
    fontWeight: '700',
    color: HN_UI.textPrimary,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  weekCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
  },
  weekText: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 12,
    color: P06_HISTORY_FILTER_PAINTS.secondaryText,
    fontWeight: '600',
  },
  dayCell: {
    flex: 1,
    minHeight: 36,
    margin: 1,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCellToday: {
    borderWidth: 1,
    borderColor: BRAND_TEAL,
  },
  dayCellSelected: {
    backgroundColor: BRAND_TEAL,
  },
  dayText: {
    fontFamily: SCANNER_ARIAL_FAMILY,
    fontSize: 13,
    color: HN_UI.textPrimary,
  },
  dayTextDisabled: {
    color: P06_HISTORY_FILTER_PAINTS.disabledDayText,
  },
  dayTextSelected: {
    color: HN_UI.onBrand,
    fontWeight: '700',
  },
});
