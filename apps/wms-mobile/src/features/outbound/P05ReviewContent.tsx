import {SCANNER_REFERENCE_COLORS} from '../../theme/reference/scannerReference';
import {HN_UI} from '../../theme/uiKitV3';
import { ScannerNativeText as Text } from '../../ui/ScannerNativeText';
// User approved P05 S02/S03 presentation repair on 13/10/2026.
// P05 S03 review presentation shared by manual-create and source-linked flows.
// It reads owner snapshot props only; no API, storage, or record action lives here.
import React, { useMemo, useState } from 'react';
import { Image,Platform,Pressable, StyleSheet, View, type TextStyle } from 'react-native';
import { P04Icon } from '../inbound/P04Icon';
import { P04Info, p04 } from '../inbound/P04Frame';
import type { AcceptedCode, SourceLine } from './linked/types';
import { HN_OPERATIONS } from '../../ui/hnHomeTokens';
import { P05TextMeasure } from './P05TextMeasure';
import {SCANNER_COLORS} from '../../ui/ScannerPalette';
import {scannerAssets} from '../../theme/scannerAssets';

type ReviewGroup = {
  id: string;
  label: string;
  code: string;
  planned?: number;
  codes: string[];
};
const web = Platform.OS === 'web';
const styles = StyleSheet.create({
  reviewTotals: { backgroundColor: SCANNER_REFERENCE_COLORS.reviewTotals.surface, borderWidth: 1, borderColor: SCANNER_REFERENCE_COLORS.reviewTotals.line, borderRadius: 10, paddingVertical: web ? 10 : 14, paddingHorizontal: web ? 12 : 16, marginBottom: web ? 10 : 18, flexDirection: 'row', gap: web ? 8 : 12 },
  reviewTotalLabel: { fontSize: web ? 12 : 14, lineHeight: web ? 17 : 21, color: SCANNER_REFERENCE_COLORS.reviewTotals.label },
  reviewTotalValue: { fontSize: web ? 16 : 20, lineHeight: web ? 22 : 28, color: SCANNER_REFERENCE_COLORS.reviewTotals.value, marginTop: web ? 2 : 4, fontWeight: '700' },
  card: {
    borderWidth: 1,
    borderColor: HN_UI.border,
    borderRadius: 10,
    backgroundColor: HN_UI.surface,
    overflow: 'hidden',
  },
  row: {
    minHeight: web ? 38 : 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: web ? 8 : 10,
    paddingHorizontal: 10,
    paddingVertical: web ? 5 : 6,
    borderBottomWidth: 1,
    borderBottomColor: HN_UI.border,
  },
  last: { borderBottomWidth: 0 },
  tile: {
    width: web ? 28 : 30,
    height: web ? 28 : 30,
    borderRadius: 8,
    backgroundColor: HN_OPERATIONS.documents.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
    flexDirection: 'row',
    alignItems: 'center',
  },
  stackedBody: { flex: 1, minWidth: 0, flexDirection: 'column', alignItems: 'stretch' },
  stackedValue: { flex: 1, minWidth: 0, width: '100%' },
  metadataLabel: {
    width: web ? 96 : 112,
    flexShrink: 1,
    color: web?SCANNER_REFERENCE_COLORS.metadata.stockLabel:HN_UI.textMuted,
    fontSize: web?12.5:14,
    lineHeight: web?18:21,
  },
  metadataValue: { flex: 1, minWidth: 0 },
  value: { color: web?SCANNER_REFERENCE_COLORS.metadata.stockValue:HN_UI.textPrimary, fontSize: web?13.5:14, lineHeight: web?19:21, fontWeight: '600' },
  quantity: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: HN_UI.border,
    borderRadius: 10,
    backgroundColor: HN_UI.surface,
    overflow: 'hidden',
  },
  quantityCell: { flex: 1, minWidth: 0, minHeight: web ? 58 : 76, padding: web ? 10 : 12, gap: 2 },
  quantityDivider: { width: 1, backgroundColor: HN_UI.surfaceSunken },
  quantityLabel: { color: HN_UI.textMuted, fontSize: web ? 12.5 : 14, lineHeight: web ? 18 : 21 },
  quantityAmount: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    columnGap: 5,
  },
  quantityValue: {
    color: HN_UI.textPrimary,
    fontSize: web ? 22 : 26,
    lineHeight: web ? 27 : 32,
    fontWeight: '700',
  },
  completeQuantity: { color: HN_UI.success },
  warning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: web ? 10 : 12,
    padding: web ? 10 : 14,
    borderRadius: 10,
    backgroundColor: HN_UI.warningSoft,
  },
  warningBody: { flex: 1, minWidth: 0, gap: 4 },
  warningTitle: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '700',
    color: HN_UI.warning,
  },
  warningText: { fontSize: 13, lineHeight: 20, color: HN_UI.warning },
  groupCard: {
    borderWidth: 1,
    borderColor: HN_UI.border,
    borderRadius: 10,
    backgroundColor: HN_UI.surface,
    overflow: 'hidden',
  },
  groupHeader: {
    minHeight: web ? 50 : 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: web ? 8 : 10,
    padding: web ? 8 : 10,
    borderBottomWidth: 1,
    borderBottomColor: HN_UI.border,
  },
  groupBody: { flex: 1, minWidth: 0, gap: 2 },
  nfcAction: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 10,
    paddingBottom: 8,
  },
  groupCount: { minWidth: 58, flexShrink: 1, gap: 3, alignItems: 'flex-end' },
  groupCountLabel: { color: HN_UI.textMuted, fontSize: 13, lineHeight: 19 },
  groupCode: { color: HN_UI.textMuted, fontSize: 12, lineHeight: 18 },
  codeLine: {
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: HN_UI.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  codeText: {
    color: HN_UI.textPrimary,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '600',
    flex: 1,
  },
  expand: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  listHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  listTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: web ? 14.5 : 16,
    lineHeight: web ? 20 : 24,
    fontWeight: '700',
    color: HN_UI.textPrimary,
  },
  edit: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: HN_OPERATIONS.outbound.soft,
  },
  editText: {
    color: HN_OPERATIONS.outbound.ink,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600',
  },
  inactive: { opacity: 0.5 },
  expandText: {
    color: HN_UI.textLink,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600',
  },
  note: {
    color: HN_UI.textMuted,
    fontSize: 13,
    lineHeight: 20,
    padding: 12,
    borderWidth: 1,
    borderColor: HN_UI.border,
    borderRadius: 10,
    backgroundColor: HN_UI.canvas,
  },
});

function MetadataRow({
  label,
  value,
  icon,
  last,
  onRead,
}: {
  label: string;
  value: string;
  icon: string;
  last?: boolean;
  onRead?: (label: string, value: string) => void;
}) {
  const [truncated, setTruncated] = useState(false);
  const stacked = label === 'Ghi chú' || label === 'Địa chỉ giao';
  return (
    <View style={[styles.row, stacked && { alignItems: 'flex-start', paddingVertical: 10 }, last && styles.last]}>
      <View style={styles.tile}>
        <P04Icon name={icon} assetPack size={20} color={SCANNER_COLORS.metadata} />
      </View>
      <View style={[styles.rowBody, stacked && styles.stackedBody]}>
        <Text style={[styles.metadataLabel, stacked && { width: 'auto' }]}>{label}</Text>
        <View style={stacked ? styles.stackedValue : styles.metadataValue}>
          <Text selectable numberOfLines={2} style={styles.value}>
            {value || 'Chưa xác minh'}
          </Text>
          <P05TextMeasure
            value={value}
            style={styles.value}
            lineHeight={styles.value.lineHeight}
            onTruncated={setTruncated}
          />
          {truncated && onRead && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Xem đầy đủ ${label}`}
              onPress={() => onRead(label, value)}
              style={styles.expand}
            >
              <Text style={styles.expandText}>Xem đầy đủ</Text>
            </Pressable>
          )}
        </View>
      </View>
      {icon === 'warehouse' && (
        <P04Icon name="lock" size={16} color={HN_UI.textSecondary} />
      )}
    </View>
  );
}

function ProductText({
  value,
  label,
  style,
  lineHeight,
  onRead,
}: {
  value: string;
  label: string;
  style: TextStyle;
  lineHeight: number;
  onRead?: (label: string, value: string) => void;
}) {
  const [truncated, setTruncated] = useState(false);
  return (
    <View>
      <Text selectable numberOfLines={2} style={style}>
        {value}
      </Text>
      <P05TextMeasure
        value={value}
        style={style}
        lineHeight={lineHeight}
        onTruncated={setTruncated}
      />
      {truncated && onRead && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Xem đầy đủ ${label}`}
          onPress={() => onRead(label, value)}
          style={styles.expand}
        >
          <Text style={styles.expandText}>Xem đầy đủ</Text>
        </Pressable>
      )}
    </View>
  );
}

export function P05ReviewContent({
  documentNo,
  title: _title,
  warehouse,
  recipient,
  phone,
  address,
  group,
  planned,
  accepted,
  note,
  sourceLines,
  planComplete,
  onRead,
  onAssignNfc: _onAssignNfc,
  nfcDisabled: _nfcDisabled = false,
  onEditDelivery: _onEditDelivery,
  editDisabled: _editDisabled = false,
}: {
  documentNo?: string | null;
  title?: string;
  warehouse: string;
  recipient: string;
  phone: string;
  address: string;
  group: string;
  planned: number;
  accepted: AcceptedCode[];
  note?: string;
  onRead?: (label: string, value: string) => void;
  sourceLines?: readonly SourceLine[];
  planComplete?: boolean;
  onAssignNfc?: (rawCode: string, productLabel: string) => void;
  nfcDisabled?: boolean;
  onEditDelivery?: () => void;
  editDisabled?: boolean;
}) {
  const [showCodes, setShowCodes] = useState(false);
  const groups = useMemo<ReviewGroup[]>(() => {
    const map = new Map<string, ReviewGroup>();
    for (const line of sourceLines ?? []) {
      const current = map.get(line.sku_id);
      if (current) current.planned = (current.planned ?? 0) + line.planned_qty;
      else
        map.set(line.sku_id, {
          id: line.sku_id,
          label: line.sku_name || line.sku_code,
          code: line.sku_code,
          planned: line.planned_qty,
          codes: [],
        });
    }
    for (const code of accepted) {
      const key = code.skuId || code.sku;
      const current = map.get(key) ?? {
        id: key,
        label: code.skuName || code.sku || 'Sản phẩm',
        code: code.sku || 'Chưa xác minh',
        codes: [],
      };
      current.codes.push(code.raw);
      map.set(key, current);
    }
    if (!map.size && accepted.length)
      return [
        {
          id: 'all',
          label: group || 'Nhóm hàng',
          code: group || 'Chưa xác minh',
          codes: accepted.map(c => c.raw),
        },
      ];
    return [...map.values()];
  }, [accepted, group, sourceLines]);
  const complete =
    accepted.length === planned &&
    planComplete !== false &&
    (!sourceLines ||
      groups.every(
        g => g.planned !== undefined && g.codes.length === g.planned,
      ));
  const details = [
    ['Mã phiếu', documentNo || 'Chưa được cấp', 'document'],
    ['Kho xuất', warehouse, 'house'],
    ['Người nhận', recipient, 'user'],
    ['Số điện thoại', phone, 'phone'],
    ['Địa chỉ giao', address, 'pin'],
    ['Nhóm hàng', group, 'tag'],
  ].filter(Boolean) as [string, string, string][];
  const knownQuantity = accepted.every(code => typeof code.quantity === 'number' && Number.isFinite(code.quantity));
  const knownSku = accepted.every(code => !!(code.skuId || code.sku));
  const totals = [
    ['Loại phiếu', 'Xuất kho'],
    ['Số lượng', knownQuantity ? String(accepted.reduce((sum, code) => sum + code.quantity, 0)) : '—'],
    ['Số SKU', knownSku ? String(new Set(accepted.map(code => code.skuId || code.sku)).size) : '—'],
  ];
  return (
    <>
      <View style={p04.heading}>
        <Text style={p04.h2}>Kiểm tra phiếu xuất</Text>
        <Text style={p04.hint}>
          Xem lại thông tin, số lượng và danh sách sản phẩm trước khi gửi lên Web
        </Text>
      </View>
      <View testID="p05-review-totals" style={styles.reviewTotals}>
        {totals.map(([label, value], index) => <View key={label} style={{ flex: index === 0 ? 1.4 : 1, minWidth: 0 }}>
          <Text style={styles.reviewTotalLabel}>{label}</Text><Text style={styles.reviewTotalValue}>{value}</Text>
        </View>)}
      </View>
      <View testID="p05-review-metadata" style={styles.card}>
        {details.map((r, i) => (
          <MetadataRow
            key={r[0]}
            label={r[0]}
            value={r[1]}
            icon={r[2]}
            last={i === details.length - 1}
            onRead={onRead}
          />
        ))}
      </View>
      {_onEditDelivery ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sửa thông tin giao hàng"
          disabled={_editDisabled}
          onPress={_onEditDelivery}
          style={[styles.edit, _editDisabled && styles.inactive]}
        >
          <Text style={styles.editText}>Sửa thông tin giao hàng</Text>
        </Pressable>
      ) : null}
      <View testID="p05-review-quantity" style={styles.quantity}>
        <View style={styles.quantityCell}>
          <Text style={styles.quantityLabel}>Số lượng yêu cầu</Text>
          <View style={styles.quantityAmount}>
            <Text style={styles.quantityValue}>{planned}</Text>
            <Text style={styles.quantityLabel}>sản phẩm</Text>
          </View>
        </View>
        <View style={styles.quantityDivider} />
        <View style={styles.quantityCell}>
          <Text style={styles.quantityLabel}>Số lượng đã soạn</Text>
          <View style={styles.quantityAmount}>
            <Text
              style={[
                styles.quantityValue,
                complete && styles.completeQuantity,
              ]}
            >
              {accepted.length}
            </Text>
            <Text style={styles.quantityLabel}>sản phẩm</Text>
          </View>
        </View>
      </View>
      {complete ? (
        <P04Info title="Đã đủ số lượng">
          Kiểm tra thông tin và mã đã soạn trước khi gửi phiếu.
        </P04Info>
      ) : (
        <View testID="p05-review-incomplete" style={styles.warning}>
          <P04Icon name="alert-solid" size={27} color={HN_UI.warning} />
          <View style={styles.warningBody}>
            <Text style={styles.warningTitle}>
              {accepted.length < planned
                ? `Còn thiếu ${planned - accepted.length} sản phẩm`
                : 'Chưa khớp kế hoạch từng SKU'}
            </Text>
            <Text style={styles.warningText}>
              {sourceLines
                ? 'Số lượng từng SKU phải khớp phiếu nguồn trước khi gửi.'
                : 'Cần soạn đủ số lượng trước khi gửi duyệt.'}
            </Text>
          </View>
        </View>
      )}
      <View style={styles.listHeading}>
        <Text style={styles.listTitle}>Danh sách sản phẩm đã soạn</Text>
        {!!accepted.length && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              showCodes ? 'Thu gọn mã đã soạn' : 'Xem tất cả mã đã soạn'
            }
            onPress={() => setShowCodes(v => !v)}
            style={styles.expand}
          >
            <Text style={styles.expandText}>
              {showCodes ? 'Thu gọn' : 'Xem tất cả →'}
            </Text>
          </Pressable>
        )}
      </View>
      <View testID="p05-review-groups" style={styles.groupCard}>
        {groups.map(g => (
          <View key={g.id}>
            <Pressable
              testID={`p05-review-group-${g.id}`}
              style={styles.groupHeader}
              accessibilityRole="button"
              accessibilityLabel={`Thông tin sản phẩm ${g.code} · ${g.label}`}
              disabled={!onRead}
              onPress={() => onRead?.('Thông tin sản phẩm', `${g.code}\n${g.label}`)}
            >
              <View style={[styles.tile, { backgroundColor: HN_UI.canvas, width: 38, height: 38 }]}>
                <Image
                  source={scannerAssets.outboundProductSample}
                  accessible={false}
                  resizeMode="contain"
                  style={{ width: 38, height: 38 }}
                />
              </View>
              <View style={styles.groupBody}>
                <ProductText
                  value={g.label}
                  label={`Sản phẩm ${g.code}`}
                  style={styles.value}
                  lineHeight={styles.value.lineHeight}
                  onRead={onRead}
                />
                <ProductText
                  value={g.code}
                  label={`SKU ${g.code}`}
                  style={styles.groupCode}
                  lineHeight={18}
                  onRead={onRead}
                />
                <ProductText
                  value={g.codes[0] || 'Chưa có mã đã soạn'}
                  label={`Mã sản phẩm ${g.code}`}
                  style={styles.groupCode}
                  lineHeight={18}
                  onRead={onRead}
                />
              </View>
              <View style={styles.groupCount}>
                <Text style={styles.groupCountLabel}>Số lượng</Text>
                <Text style={styles.value}>
                  {g.planned === undefined
                    ? g.codes.length
                    : `${g.codes.length}/${g.planned}`}
                </Text>
              </View>
            </Pressable>

            {showCodes &&
              g.codes.map(raw => (
                <View key={raw} style={styles.codeLine}>
                  <P04Icon name="check" size={16} color={HN_UI.success} />
                  <View style={styles.groupBody}>
                    <ProductText
                      value={raw}
                      label={`Mã đã soạn ${g.code}`}
                      style={styles.value}
                      lineHeight={styles.value.lineHeight}
                      onRead={onRead}
                    />
                  </View>
                </View>
              ))}
          </View>
        ))}
        {!groups.length && (
          <Text style={styles.note}>Chưa có mã được xác minh.</Text>
        )}
      </View>
      {note ? (
        <View style={styles.card}>
          <MetadataRow
            label="Ghi chú"
            value={note}
            icon="document"
            last
            onRead={onRead}
          />
        </View>
      ) : null}
    </>
  );
}
