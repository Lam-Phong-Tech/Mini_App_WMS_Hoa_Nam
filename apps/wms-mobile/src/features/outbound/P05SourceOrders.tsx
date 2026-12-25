import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {ScannerNativeText as Text} from '../../ui/ScannerNativeText';
import {Input} from '../../ui/Input';
import {HN_UI} from '../../theme/uiKitV3';
import {OPERATION_PALETTE} from '../../theme/operationPalette';
import {P04Action, P04Frame, P04Info} from '../inbound/P04Frame';
import {P04Icon} from '../inbound/P04Icon';
import {formatDocumentTimestamp, parseDocumentTimestamp} from '../../services/wms/documentTimestamps';
import type {Snapshot, Source} from './linked/types';

export interface P05SourcePreview {
  id: string;
  loading: boolean;
  source?: Source;
  error?: string;
}
const styles = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', gap: 10},
  grow: {flex: 1, minWidth: 0},
  card: {padding: 14, borderWidth: 1, borderColor: HN_UI.border,
    borderRadius: 12, backgroundColor: HN_UI.surface, gap: 8, marginBottom: 10},
  title: {fontSize: 15, lineHeight: 21, fontWeight: '700', color: HN_UI.textPrimary},
  text: {fontSize: 13, lineHeight: 20, color: HN_UI.textPrimary},
  muted: {fontSize: 12, lineHeight: 18, color: HN_UI.textMuted},
  icon: {padding: 10, borderRadius: 10, backgroundColor: OPERATION_PALETTE.outbound.soft},
  badge: {alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 6, backgroundColor: OPERATION_PALETTE.outbound.soft},
  label: {color: OPERATION_PALETTE.outbound.ink, fontSize: 11, lineHeight: 17},
  tabs: {flexDirection: 'row', gap: 8, marginBottom: 12},
  tab: {flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderBottomWidth: 2, borderBottomColor: HN_UI.border},
  selected: {borderBottomColor: HN_UI.primary},
  field: {paddingVertical: 10, gap: 4, borderBottomWidth: 1, borderBottomColor: HN_UI.border},
  page: {flex: 1, minWidth: 0, minHeight: 44},
  searchAction: {minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center'},
  searchText: {fontSize: 13, lineHeight: 19, color: HN_UI.textLink, fontWeight: '600'},
});

function SourceField({label, value}: {label: string; value: string | null | undefined}) {
  return <View style={styles.field}>
    <Text style={styles.muted}>{label}</Text>
    <Text selectable style={styles.text}>{value?.trim() || 'Chưa có trên phiếu'}</Text>
  </View>;
}

/** Reads only until the user explicitly chooses a source for the linked owner. */
export function P05SourceOrders({state, query, onQuery, onSearch, onPage,
  onInspect, onSelect, onBack, preview, tab, onTab, notices, onRetry}: {
  state: Snapshot;
  query: string;
  onQuery: (value: string) => void;
  onSearch: () => void;
  onPage: (page: number) => void;
  onInspect: (id: string) => void;
  onSelect: (id: string) => void;
  onBack: () => void;
  preview: P05SourcePreview | null;
  tab: 'info' | 'products';
  onTab: (value: 'info' | 'products') => void;
  notices?: React.ReactNode;
  onRetry: () => void;
}) {
  const source = preview?.source;
  const loading = state.busy || state.sources.loading;
  const canSelect = !!source && !preview?.loading && !preview?.error &&
    source.source_document_id === preview?.id &&
    source.warehouse_id === state.context?.active_warehouse_id &&
    state.context?.warehouse_context.status === 'READY' &&
    state.context.permissions.read === true &&
    !state.busy && !state.unknown && !state.pending && !state.error &&
    state.context?.permissions.save === true && state.context.permissions.record === true;
  const warehouse = state.context?.available_warehouses.find(w =>
    w.warehouse_id === state.context?.active_warehouse_id)?.name;
  const canRead = state.context?.permissions.read === true;
  const search = () => {if (!loading && canRead) onSearch();};
  return <P04Frame assetPack appearance="warehouse" title={preview ? 'Chi tiết phiếu xuất' : 'Phiếu xuất kho'}
    onBack={onBack} footer={preview ? <P04Action label="Chọn phiếu này"
      disabled={!canSelect} loading={state.busy}
      onPress={() => { if (canSelect && source) onSelect(source.source_document_id); }}/>
      : <Text style={styles.muted}>Chọn phiếu có sẵn để xem và lấy hàng.</Text>}>
    {preview ? <>
      {preview.loading && <P04Info title="Đang đọc thông tin phiếu xuất…"/>}
      {preview.error && <P04Info title="Chưa đọc được phiếu xuất"
        actions={<P04Action label="Đọc lại phiếu" secondary onPress={() => onInspect(preview.id)}/>}
      >{preview.error}</P04Info>}
      {source && <>
        <View style={styles.card}>
          <Text selectable style={styles.title}>{source.doc_no}</Text>
          <Text style={styles.muted}>{formatDocumentTimestamp(parseDocumentTimestamp(source.created_at), {seconds: true})}</Text>
          <View style={styles.badge}><Text style={styles.label}>Chờ lấy hàng</Text></View>
        </View>
        <View style={styles.tabs} accessibilityRole="tablist">
          {(['info', 'products'] as const).map(value => <Pressable key={value}
            accessibilityRole="tab" accessibilityState={{selected: tab === value}}
            onPress={() => onTab(value)} style={[styles.tab, tab === value && styles.selected]}>
            <Text style={styles.text}>{value === 'info' ? 'Thông tin' : `Sản phẩm (${source.planned_total_qty})`}</Text>
          </Pressable>)}
        </View>
        {tab === 'info' ? <View style={styles.card}>
          <SourceField label="Kho xuất" value={warehouse ?? source.warehouse_id}/>
          <SourceField label="Người nhận" value={source.recipient.name}/>
          <SourceField label="Số điện thoại" value={source.recipient.phone}/>
          <SourceField label="Địa chỉ giao hàng" value={source.recipient.address}/>
          <SourceField label="Ghi chú" value={source.note}/>
          <Text style={styles.muted}>Thông tin lấy từ phiếu đã chọn, không cần nhập lại.</Text>
        </View> : source.lines.map(line => <View key={line.line_id} style={styles.card}>
          <Text style={styles.title}>{line.sku_name}</Text>
          <Text selectable style={styles.text}>SKU: {line.sku_code}</Text>
          <Text style={styles.muted}>Cần lấy: {line.planned_qty} · Đã quét: {line.scanned_qty}</Text>
        </View>)}
      </>}
    </> : <>
      <Text style={styles.muted}>Kho xuất: {warehouse ?? 'Chưa xác minh kho'}</Text>
      <Input accessibilityLabel="Tìm phiếu xuất" placeholder="Mã phiếu, người nhận…" value={query}
        maxLength={200} onChangeText={onQuery} returnKeyType="search" onSubmitEditing={search}
        editable={canRead} leftAdornment={<P04Icon name="search" size={20}/>}
        rightAdornment={<Pressable accessibilityRole="button" accessibilityLabel="Tìm kiếm phiếu xuất"
          disabled={loading || !canRead} accessibilityState={{disabled: loading || !canRead}}
          onPress={search} style={styles.searchAction}><Text style={[styles.searchText,
            (loading || !canRead) && {color: HN_UI.textMuted}]}>Tìm</Text></Pressable>}/>
      {state.context?.permissions.read === false && <P04Info title="Chưa có quyền xem phiếu xuất">
        Tài khoản chưa được cấp quyền xem phiếu xuất tại kho này.
      </P04Info>}
      <View style={[styles.badge, {marginVertical: 10}]}><Text style={styles.label}>Chờ lấy hàng</Text></View>
      <Text accessibilityLiveRegion="polite" style={styles.muted}>{loading
        ? 'Đang tải phiếu xuất…' : state.sources.error ? 'Chưa xác minh được danh sách phiếu' : state.sources.meta
          ? `${state.sources.meta.total} phiếu · Trang ${state.sources.meta.page}/${state.sources.meta.last_page}`
          : 'Chưa có danh sách phiếu'}</Text>
      {!state.context && !state.busy && !state.error && <P04Action label="Tải phiếu xuất" secondary onPress={onRetry}/>}
      {state.sources.error && <P04Info title="Chưa tải được danh sách phiếu"
        actions={<P04Action label="Thử lại" secondary disabled={loading} onPress={onSearch}/>}
      >{state.sources.error.message}</P04Info>}
      {!loading && !state.sources.error && state.sources.meta && state.sources.items.length === 0 &&
        <P04Info title="Chưa có phiếu chờ lấy hàng" actions={<P04Action label="Tải lại danh sách" secondary compact
          onPress={search} disabled={loading || !canRead}/>}>Danh sách chỉ gồm phiếu chờ lấy hàng còn hiệu lực tại kho đang làm việc.</P04Info>}
      {!state.sources.loading && !state.sources.error && state.sources.items.map(item =>
        <Pressable key={item.source_document_id} accessibilityRole="button"
          accessibilityLabel={`Xem phiếu ${item.doc_no}`} disabled={state.busy}
          accessibilityState={{disabled: state.busy}}
          onPress={() => onInspect(item.source_document_id)} style={[styles.card, styles.row]}>
          <View style={styles.icon}><P04Icon name="up" size={24} color={OPERATION_PALETTE.outbound.ink}/></View>
          <View style={styles.grow}>
            <Text selectable style={styles.title}>{item.doc_no}</Text>
            <Text numberOfLines={2} style={styles.text}>{item.recipient.name ?? 'Chưa có người nhận trên phiếu'}</Text>
            <Text style={styles.muted}>{item.lines.length} SKU · {item.planned_total_qty} sản phẩm</Text>
            <Text style={styles.muted}>{formatDocumentTimestamp(parseDocumentTimestamp(item.created_at), {seconds: true})}</Text>
          </View>
          <P04Icon name="chevron-right" size={18}/>
        </Pressable>)}
      {!!state.sources.meta && state.sources.meta.last_page > 1 && <View style={styles.row}>
        <P04Action label="Trước" compact secondary style={styles.page}
          disabled={loading || state.sources.meta.page <= 1}
          onPress={() => onPage(state.sources.meta!.page - 1)}/>
        <P04Action label="Sau" compact secondary style={styles.page}
          disabled={loading || state.sources.meta.page >= state.sources.meta.last_page}
          onPress={() => onPage(state.sources.meta!.page + 1)}/>
      </View>}
    </>}
    {notices}
  </P04Frame>;
}
