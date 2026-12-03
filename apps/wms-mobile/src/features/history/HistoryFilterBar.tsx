import { HISTORY_FILTER_BAR_PAINTS } from '../../theme/reference/presenterPaints';
import {HN_UI} from '../../theme/uiKitV3';
import React from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Input } from '../../ui/Input';
import { AppIcon } from '../../ui/AppIcon';
import {ScannerIcon} from '../../ui/ScannerIcon';
import { P08Text as Text, P08Badge, P08ControlIcon } from './P08Presentation';
import {P08_REFERENCE} from '../../theme/reference/p08Layout';
import {BoardGradient} from '../../ui/BoardGradient';

/** Shared read controls. The owner retains query, status and paging semantics. */
export function HistoryFilterBar({
  keyword,
  placeholder,
  searchLabel = 'Tìm hoạt động',
  onKeywordChange,
  onSubmit,
  submitLabel = 'Áp dụng tìm kiếm',
  onFilter,
  filterLabel = 'Bộ lọc ngày và trạng thái',
  filtered = false,
  tabs,
  dateLabel,
  dateButtonLabel,
  onDates,
  statusLabel,
  onStatus,
  onSort,
  total,
  loading = false,
  resultLabel,
  status,
  onReload,
  reloadLabel = 'Tải lại dữ liệu',
  onClear,
  meta,
  showSort = true,
  sortLabel,
  referenceLayout,
  showInlineSelectors = true,
}: {
  keyword: string;
  placeholder: string;
  searchLabel?: string;
  onKeywordChange(value: string): void;
  onSubmit?(): void;
  submitLabel?: string;
  onFilter(): void;
  filterLabel?: string;
  filtered?: boolean;
  tabs?: React.ReactNode;
  dateLabel: string;
  dateButtonLabel?: string;
  onDates(): void;
  /** Note-row compact selectors are opt-in; other owners retain their controls. */
  statusLabel?: string;
  onStatus?(): void;
  onSort?(): void;
  total?: number | null;
  loading?: boolean;
  resultLabel?: string;
  status?: React.ReactNode;
  onReload?(): void;
  reloadLabel?: string;
  onClear?(): void;
  meta?: React.ReactNode;
  showSort?: boolean;
  sortLabel?: string;
  referenceLayout?: 'P08';
  /** The combined filter dialog retains both fields for dialog-only owners. */
  showInlineSelectors?: boolean;
}) {
  const p08=referenceLayout==='P08';
  const clearAction=onClear&&filtered?<Pressable accessibilityRole="button"
    accessibilityLabel={p08?'Xóa lọc':'Xóa bộ lọc'}
    style={[s.action,p08&&{minHeight:44,paddingVertical:6}]}
    onPress={()=>{Keyboard.dismiss();onClear();}}>
    <Text variant="caption" style={p08?{fontSize:15,lineHeight:20.25,color:P08_REFERENCE.dateText}:undefined}>Xóa lọc</Text>
  </Pressable>:null;
  return (
    <View style={[s.stack,p08&&{gap:12}]}>
      <View style={s.searchRow}>
        <Input
          fieldHeight={p08?50:48}
          containerStyle={s.fill}
          accessibilityLabel={searchLabel}
          placeholder={placeholder}
          value={keyword}
          maxLength={200}
          quietFocus
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          underlineColorAndroid="transparent"
          inputStyle={[s.input,p08&&{fontSize:17,lineHeight:22.95,color:P08_REFERENCE.tabText}]}
          fieldStyle={[s.field,p08&&{borderRadius:10,backgroundColor:P08_REFERENCE.input,borderColor:P08_REFERENCE.inputBorder}]}
          onChangeText={onKeywordChange}
          onSubmitEditing={() => {
            Keyboard.dismiss();
            onSubmit?.();
          }}
          leftAdornment={
            onSubmit ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={submitLabel}
                onPress={onSubmit}
              >
                <P08ControlIcon name="search" size={24} />
              </Pressable>
            ) : (
              <P08ControlIcon name="search" reference={p08} size={p08?28:24} color={p08?P08_REFERENCE.tabText:undefined}/>
            )
          }
          rightAdornment={
            keyword && !p08 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Xóa từ khóa"
                hitSlop={8}
                onPress={() => onKeywordChange('')}
              >
                <AppIcon name="close" color={HN_UI.textMuted} size={18} />
              </Pressable>
            ) : undefined
          }
        />
        <Pressable
          style={[s.filter,p08&&{height:50,borderRadius:10,overflow:'hidden'}]}
          accessibilityRole="button"
          accessibilityLabel={filterLabel}
          onPress={() => {
            Keyboard.dismiss();
            onFilter();
          }}
        >
          {p08?<BoardGradient id="p08-filter" angle={120} start={P08_REFERENCE.filterStart} end={P08_REFERENCE.filterEnd}/>:null}
          {p08?<P08ControlIcon name="filter" color={HN_UI.onBrand} size={28}/>:<ScannerIcon name="funnel" color={HN_UI.onBrand} size={25} />}
          {filtered && !p08 ? <View style={s.dot} /> : null}
        </Pressable>
      </View>
      {tabs}
      {showInlineSelectors ? <View style={[s.selectorRow,p08&&{marginBottom:-4}]}>
        <Pressable
          style={[s.date, s.fill, onStatus && !sortLabel && s.compactDate,p08&&{minHeight:44,borderRadius:10,paddingHorizontal:12,gap:8,backgroundColor:P08_REFERENCE.date,borderColor:P08_REFERENCE.dateBorder}]}
          accessibilityRole="button"
          accessibilityLabel={dateButtonLabel ?? `Ngày: ${dateLabel}`}
          onPress={() => {
            Keyboard.dismiss();
            onDates();
          }}
        >
          {p08?<P08ControlIcon name="calendar" color={P08_REFERENCE.dateText} size={22}/>:<AppIcon name="calendar" color={HN_UI.textMuted} size={onStatus && !sortLabel ? 19 : 22} />}
          <Text
            variant={onStatus && !sortLabel ? 'caption' : 'body'}
            numberOfLines={1}
            style={[s.fill,p08&&{fontSize:16,lineHeight:21.6,color:P08_REFERENCE.dateText}]}
          >
            {dateLabel}
          </Text>
          {!onStatus || sortLabel ? status : null}
          {p08?null:<P08ControlIcon name="down" color={HN_UI.textMuted} size={16} />}
        </Pressable>
        {onStatus && !sortLabel ? (
          <Pressable
            style={[s.date, s.fill, s.compactDate]}
            accessibilityRole="button"
            accessibilityLabel={`Trạng thái: ${
              statusLabel ?? 'Tất cả trạng thái'
            }`}
            onPress={() => {
              Keyboard.dismiss();
              onStatus();
            }}
          >
            <Text variant="caption" numberOfLines={1} style={s.fill}>
              {statusLabel ?? 'Tất cả trạng thái'}
            </Text>
            <P08ControlIcon name="down" color={HN_UI.textMuted} size={16} />
          </Pressable>
        ) : null}
        {showSort && onSort && !sortLabel ? (
          <Pressable
            style={s.sort}
            accessibilityRole="button"
            accessibilityLabel="Sắp xếp: Mới nhất trước"
            onPress={() => {
              Keyboard.dismiss();
              onSort();
            }}
          >
            <P08ControlIcon name="sort" color={HN_UI.textPrimary} size={22} />
          </Pressable>
        ) : null}
      </View> : filtered ? <Text variant="caption"
        accessibilityLabel={`Điều kiện lọc đang áp dụng: ${dateLabel}; ${statusLabel ?? 'Tất cả trạng thái'}`}>
        {dateLabel} · {statusLabel ?? 'Tất cả trạng thái'}
      </Text> : null}
      <View style={[s.metaRow,p08&&{minHeight:44}]}>
        {total != null || p08 && !!resultLabel ? (
          p08?<View accessible accessibilityLabel={resultLabel ?? `${total} kết quả`} style={{flexDirection:'row',gap:5,minHeight:30,paddingVertical:4,paddingHorizontal:10,borderRadius:9,borderWidth:1,borderColor:P08_REFERENCE.dateBorder,backgroundColor:P08_REFERENCE.date}}>{resultLabel?<Text style={{fontSize:14,lineHeight:20,color:P08_REFERENCE.dateText}}>{resultLabel}</Text>:<><Text style={{fontSize:15,lineHeight:20,fontWeight:'600',color:P08_REFERENCE.dateText}}>{total}</Text><Text style={{fontSize:14,lineHeight:20,color:P08_REFERENCE.dateText}}>kết quả</Text></>}</View>:<P08Badge label={resultLabel ?? `${total} kết quả`} />
        ) : loading ? (
          <P08Badge label="Đang tải" />
        ) : (
          <View />
        )}
        <View style={s.actions}>
          {p08?clearAction:null}
          {onSort && sortLabel ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Sắp xếp: ${sortLabel}`}
              onPress={() => {
                Keyboard.dismiss();
                onSort();
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4,...(p08?{minHeight:44,paddingHorizontal:6}:{}) }}
            >
              <Text style={{ color: p08?P08_REFERENCE.sortText:HISTORY_FILTER_BAR_PAINTS.activeFilterTextAndIcon, fontWeight: p08?'400':'bold', fontSize: p08?16:13,lineHeight:p08?21.6:undefined }}>
                {sortLabel}
              </Text>
              <P08ControlIcon name="down" color={p08?P08_REFERENCE.sortText:HISTORY_FILTER_BAR_PAINTS.activeFilterTextAndIcon} size={p08?18:14} />
            </Pressable>
          ) : null}
          {p08?null:clearAction}
          {onReload ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={reloadLabel}
              style={s.action}
              disabled={loading}
              onPress={onReload}
            >
              <Text variant="caption">{loading ? 'Đang tải…' : 'Tải lại'}</Text>
            </Pressable>
          ) : showSort && !onSort ? (
            <Text variant="caption" tone="muted">
              Mới nhất trước
            </Text>
          ) : null}
        </View>
      </View>
      {meta}
    </View>
  );
}
const s = StyleSheet.create({
  stack: { gap: 10 },
  fill: { flex: 1, minWidth: 0 },
  searchRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  input: { fontSize: 16, color: HN_UI.textPrimary },
  field: {
    backgroundColor: HN_UI.input,
    borderRadius: 8,
    borderColor: HN_UI.inputBorder,
    paddingHorizontal: 12,
    gap: 10,
  },
  filter: {
    width: 54,
    height: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: HN_UI.primary,
    ...(Platform.OS === 'web'
      ? { backgroundImage: `linear-gradient(120deg,${HN_UI.primary},${HN_UI.primary})` }
      : {}),
  },
  dot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: HN_UI.surface,
  },
  date: {
    minHeight: 48,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: HN_UI.inputBorder,
    backgroundColor: HN_UI.input,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  selectorRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  compactDate: {
    minHeight: 44,
    paddingHorizontal: 9,
    gap: 6,
    borderColor: HN_UI.inputBorder,
  },
  sort: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderColor: HN_UI.inputBorder,
    backgroundColor: HN_UI.input,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaRow: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  action: { minHeight: 32, justifyContent: 'center' },
});
