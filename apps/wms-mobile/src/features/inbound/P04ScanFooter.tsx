import React from 'react';
import { Platform, View, StyleSheet } from 'react-native';
import { P04Action } from './P04Frame';
import { P04Icon } from './P04Icon';
import { ScannerNativeText as Text } from '../../ui/ScannerNativeText';
import { HN_UI } from '../../theme/uiKitV3';
const web = Platform.OS === 'web';
const styles = StyleSheet.create({
  root: { gap: web ? 6 : 8 },
  meta: { alignItems: 'center', gap: 2, paddingBottom: web ? 0 : 2 },
  status: {
    fontSize: web ? 11.5 : 12,
    lineHeight: web ? 16 : 17,
    color: HN_UI.textSecondary,
    textAlign: 'center',
  },
  hint: {
    fontSize: web ? 11.5 : 12,
    lineHeight: web ? 16 : 18,
    color: HN_UI.textSecondary,
    textAlign: 'center',
  },
  row: { flexDirection: 'row', gap: 8 },
  half: { flex: 1, minWidth: 0, paddingHorizontal: 8 },
});
/** Shared current scanner controls. The owner supplies the guarded resume action. */
export function P04ScanFooter({
  operation,
  busy,
  canReview,
  complete = false,
  planned,
  receiptComplete,
  savedPerCode = false,
  codeCount = 0,
  onReview,
  onContinue,
}: {
  operation: 'inbound' | 'outbound';
  busy: boolean;
  canReview: boolean;
  complete?: boolean;
  planned?: number;
  /** Chỉ có khi nhận hàng theo phiếu lập sẵn từ Web. */
  receiptComplete?: boolean;
  /** Soạn thẳng vào phiếu xuất Web: không còn bước gửi cả phiếu. */
  savedPerCode?: boolean;
  codeCount?: number;
  onReview(): void;
  onContinue(): void;
}) {
  const outbound = operation === 'outbound';
  const remaining = planned !== undefined ? Math.max(0, planned - codeCount) : 0;
  return (
    <View style={styles.root}>
      {outbound ? (
        <View style={styles.meta}>
          <Text style={styles.status}>Đang soạn</Text>
          <Text style={styles.hint}>
            {busy
              ? 'Đang kiểm tra mã, vui lòng chờ.'
              : !canReview && codeCount === 0
              ? 'Thêm mã hợp lệ trước khi kiểm tra phiếu.'
              : savedPerCode
              ? remaining === 0
                ? 'Đã đủ số lượng trên phiếu. Kiểm tra lại trước khi kết thúc.'
                : `Mỗi mã hợp lệ được lưu ngay vào phiếu; còn ${remaining} sản phẩm.`
              : complete || (planned !== undefined && remaining === 0)
              ? 'Đã đủ số lượng theo kế hoạch; có thể kiểm tra phiếu để gửi.'
              : planned !== undefined
                ? `Có thể kiểm tra phiếu; cần thêm ${remaining} sản phẩm để gửi.`
                : 'Kiểm tra thông tin và mã quét trước khi gửi.'}
          </Text>
        </View>
      ) : (
        <View style={styles.meta}>
          <Text style={styles.hint}>
            {receiptComplete === undefined
              ? 'Kiểm tra thông tin và mã đã quét trước khi gửi.'
              : receiptComplete
              ? 'Đã đủ số lượng trên phiếu. Kiểm tra lại trước khi kết thúc.'
              : 'Mỗi mã hợp lệ được lưu ngay vào phiếu trên WMS.'}
          </Text>
        </View>
      )}
      <View style={styles.row}>
        <P04Action
          label="Kiểm tra phiếu"
          compact
          secondary={outbound && !complete}
          disabled={!canReview || busy}
          onPress={onReview}
          style={styles.half}
          trailing={
            outbound && !complete ? undefined : (
              <P04Icon name="arrow" size={20} color={HN_UI.onBrand} />
            )
          }
        />
        <P04Action
          label={outbound ? complete ? 'Xem mã đã quét' : 'Tiếp tục soạn' : 'Tiếp tục quét'}
          compact
          secondary={!outbound || complete}
          disabled={busy}
          onPress={onContinue}
          style={styles.half}
          trailing={
            outbound && !complete ? (
              <P04Icon name="arrow" size={20} color={HN_UI.onBrand} />
            ) : undefined
          }
        />
      </View>
    </View>
  );
}
