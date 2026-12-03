import {SCANNER_REFERENCE_COLORS} from '../../theme/reference/scannerReference';
import {HN_UI} from '../../theme/uiKitV3';
import { ScannerNativeText as Text } from '../../ui/ScannerNativeText';
// shared/waiting-web.mjs S04: monitor, two steps and four historical source rows.
// Both P05 owners retain their own receipt/current/UNKNOWN policies.
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { P04Icon } from '../inbound/P04Icon';
import { formatP04DateTime } from '../inbound/p04Date';
import type { CurrentDocument } from './linked/types';
import { ThemeProvider } from '../../theme/ThemeProvider';
import {WaitingWebSteps} from '../inbound/WaitingWebSteps';

// A second tap on the S03 send position must not activate the S04 Home button
// that replaces it. This short presentation guard never sends/retries a request.
export function useP05ResultActions(step: number, documentId?: string | null) {
  const [readyId, setReadyId] = useState<string | null>(null);
  useEffect(() => {
    setReadyId(null);
    if (step !== 4 || !documentId) return;
    const timer = setTimeout(() => setReadyId(documentId), 350);
    return () => clearTimeout(timer);
  }, [step, documentId]);
  return step === 4 && !!documentId && readyId === documentId;
}

const web = Platform.OS === 'web';
const styles = StyleSheet.create({
  body: { gap: 0, padding: web ? 2 : 20 },
  hero: { alignItems: 'center', gap: web ? 10 : 14, paddingTop: web ? 4 : 12, paddingBottom: web ? 14 : 22 },
  operationIcon: {
    width: web ? 46 : 56,
    height: web ? 46 : 56,
    borderRadius: web ? 10 : 12,
    backgroundColor: SCANNER_REFERENCE_COLORS.waiting.outboundIconSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successCenter: {
    width: web ? 46 : 56,
    height: web ? 46 : 56,
    borderRadius: web ? 23 : 28,
    backgroundColor: HN_UI.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  explanationTitle: {
    fontSize: web ? 14.5 : 16,
    lineHeight: web ? 20 : 23,
    fontWeight: '700',
    color: HN_UI.warning,
  },
  heading: { fontFamily:web?"Public Sans":undefined,
    fontSize: web ? 20 : 26,
    lineHeight: web ? 27 : 35.1,
    fontWeight: '600',
    color: SCANNER_REFERENCE_COLORS.waiting.ink,
    textAlign: 'center',
    marginTop: web ? 4 : 8,
  },
  noteText: { fontFamily:web?"Public Sans":undefined,
    color: SCANNER_REFERENCE_COLORS.waiting.muted,
    fontSize: web ? 13.5 : 16,
    lineHeight: web ? 20 : 26.4,
    textAlign: 'center',
  },
  summary: {
    paddingVertical: web ? 4 : 6,
    paddingHorizontal: web ? 14 : 20,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: SCANNER_REFERENCE_COLORS.waiting.line,
    backgroundColor: HN_UI.surface,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: web ? 10 : 14,
    paddingVertical: web ? 10 : 14,
    borderBottomWidth: 1,
    borderBottomColor: HN_UI.border,
  },
  lastRow: { borderBottomWidth: 0 },
  label: { fontFamily:web?"Public Sans":undefined,
    width: web ? 104 : 135,
    flexShrink: 1,
    fontSize: web ? 13.5 : 15,
    lineHeight: web ? 19 : 22.5,
    color: SCANNER_REFERENCE_COLORS.waiting.muted,
  },
  valueArea: { flex: 1, minWidth: 0 },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: HN_UI.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    alignSelf: 'flex-end',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
    backgroundColor: HN_UI.warningSoft,
  },
  value: { fontFamily:web?"Public Sans":undefined,
    fontSize: web ? 13.5 : 15,
    lineHeight: web ? 19 : 22.5,
    fontWeight: '600',
    color: SCANNER_REFERENCE_COLORS.waiting.ink,
    textAlign: 'right',
  },
  measure: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 0,
    overflow: 'hidden',
  },
  read: { minHeight: 44, alignSelf: 'flex-end', justifyContent: 'center' },
  readText: {
    color: HN_UI.textLink,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600',
  },
  explanation: {
    marginTop: web ? 12 : 18,
    padding: web ? 12 : 16,
    borderRadius: 12,
    backgroundColor: SCANNER_REFERENCE_COLORS.waiting.noticeSurface,
    flexDirection:'row',
    alignItems:'flex-start',
    gap:10,
  },
  explanationText: { fontFamily:web?"Public Sans":undefined, color: SCANNER_REFERENCE_COLORS.waiting.noticeInk, fontSize: web ? 13 : 14, lineHeight: web ? 19 : 22.4 },
  current: {
    marginTop: web ? 10 : 12,
    padding: web ? 10 : 12,
    borderWidth: 1,
    borderColor: HN_UI.border,
    borderRadius: 10,
    gap: 4,
  },
  currentText: { fontFamily:web?"Public Sans":undefined, fontSize: web ? 13 : 14, lineHeight: web ? 19 : 22, color: HN_UI.textPrimary },
  error: { fontFamily:Platform.OS==="web"?"Public Sans":undefined, fontSize: 13, lineHeight: 20, color: HN_UI.danger },
});
function SummaryRow({
  label,
  value,
  last,
  onRead,
}: {
  label: string;
  value: string;
  last?: boolean;
  onRead: (label: string, value: string) => void;
}) {
  const [truncated, setTruncated] = useState(false);
  return (
    <View
      testID={`p05-result-row-${label}`}
      style={[styles.summaryRow, last && styles.lastRow]}
    >
      <Text style={styles.label}>{label}</Text>
      <View
        style={styles.valueArea}
      >
        <Text selectable numberOfLines={2} style={[styles.value,label==='Trạng thái'&&styles.statusBadge,label==='Trạng thái'&&value==='Chờ xử lý trên Web'&&{color:HN_UI.warning}]}>
          {value}
        </Text>
        <View
          accessible={false}
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={styles.measure}
        >
          <Text
            accessible={false}
            aria-hidden
            style={styles.value}
            onTextLayout={event =>
              setTruncated(event.nativeEvent.lines.length > 2)
            }
            // RN Web does not emit onTextLayout. Measure its rendered height
            // at the same width; Android retains the native line-count event.
            onLayout={
              Platform.OS === 'web'
                ? event =>
                    setTruncated(
                      event.nativeEvent.layout.height >
                        styles.value.lineHeight * 2 + 1,
                    )
                : undefined
            }
          >
            {value}
          </Text>
        </View>
        {truncated && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Xem đầy đủ ${label}`}
            onPress={() => onRead(label, value)}
            style={styles.read}
          >
            <Text style={styles.readText}>Xem đầy đủ</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
export function P05ResultContent(
  props: React.ComponentProps<typeof P05ResultContentBody>,
) {
  return (
    <ThemeProvider
      fontFamily={Platform.OS==='web'?'Public Sans':undefined}
    >
      <P05ResultContentBody {...props} />
    </ThemeProvider>
  );
}
function P05ResultContentBody({
  documentNo,
  warehouseName,
  recipient,
  count,
  planned,
  sentAt,
  current,
  currentError,
  onRead,
}: {
  documentNo: string | null | undefined;
  warehouseName: string | null | undefined;
  recipient?: string | null;
  count: number;
  planned?: number;
  sentAt: string | null | undefined;
  current: CurrentDocument | null;
  currentError?: string;
  onRead: (label: string, value: string) => void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const postedOnWeb = current?.status === 'POSTED';
  const laterStatus =
    current && current.status !== 'SCANNING'
      ? {
          POSTED: 'Đã ghi sổ trên Web',
          CANCELLED: 'Phiếu đã hủy',
          REVERSED: 'Phiếu đã đảo',
          DRAFT: 'Nháp trên Web',
        }[current.status]
      : null;
  const validCount = Number.isSafeInteger(count) && count >= 0;
  const validPlanned = typeof planned === 'number' && Number.isSafeInteger(planned) && planned >= 0;
  const rows: readonly (readonly [string, string])[] = [
    ['Mã phiếu', documentNo || 'Chưa xác minh'],
    ['Kho', warehouseName || 'Chưa xác minh'],
    [
      'Đã ghi nhận',
      validCount
        ? `${count} mã`
        : 'Chưa xác minh',
    ],
    [
      'Thời gian gửi',
      formatP04DateTime(sentAt ?? undefined) || 'Chưa xác minh thời gian',
    ],
  ];
  const isWeb = Platform.OS === 'web';
  return (
    <View testID="p05-result-content" style={[styles.body, isWeb && { padding: 2 }]}>
      <View style={[styles.hero, isWeb && { gap: 10, paddingTop: 4, paddingBottom: 14 }]}>
        <View testID="p05-result-operation-icon" style={[styles.operationIcon, isWeb && { width: 46, height: 46, borderRadius: 10 }]}>
          <P04Icon name="monitor" size={isWeb ? 26 : 34} color={SCANNER_REFERENCE_COLORS.waiting.outboundIconInk} />
        </View>
        <Text accessibilityRole="header" style={[styles.heading, isWeb && { fontSize: 20, lineHeight: 27, marginTop: 4 }]}>
          Đã gửi phiếu xuất
        </Text>
        {laterStatus && !postedOnWeb && <Text style={styles.currentText}>Tại thời điểm gửi phiếu</Text>}
        <WaitingWebSteps postedOnWeb={postedOnWeb}/>
        <Text style={styles.noteText}>{postedOnWeb ? 'Đã ghi sổ trên Web.' : laterStatus ? 'Khi gửi: Chưa ghi sổ · Chưa đổi tồn.' : 'Chưa ghi sổ · Chưa đổi tồn.'}</Text>
      </View>
      <View testID="p05-result-summary" style={styles.summary}>
        {rows.map(([label, value], index) => (
          <SummaryRow
            key={label}
            label={label}
            value={value}
            last={index === rows.length - 1}
            onRead={onRead}
          />
        ))}
      </View>
      <View style={styles.explanation}>
        <Text style={styles.explanationText}>
          {postedOnWeb ? 'Trạng thái ghi sổ đã được đọc lại từ Web.' : 'Tồn kho chỉ cập nhật sau khi phiếu được ghi sổ thành công trên Web.'}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Thông tin bổ sung của phiếu"
        accessibilityState={{expanded: detailsOpen}}
        onPress={() => setDetailsOpen(open => !open)}
        style={styles.current}
      >
        <Text style={styles.readText}>{detailsOpen ? 'Thu gọn thông tin bổ sung' : 'Thông tin bổ sung'}</Text>
      </Pressable>
      {detailsOpen && <View testID="p05-result-extra" style={styles.current}>
        <SummaryRow label="Người nhận" value={recipient || 'Chưa xác minh'} onRead={onRead}/>
        <SummaryRow label="Số lượng kế hoạch" value={validPlanned ? `${planned} sản phẩm` : 'Chưa xác minh'} last onRead={onRead}/>
      </View>}
      {laterStatus && (
        <View style={styles.current}>
          <Text style={styles.currentText}>
            Trạng thái hiện tại: {laterStatus}
          </Text>
          <Text style={styles.currentText}>
            Đã đọc trạng thái mới nhất từ Web.
          </Text>
        </View>
      )}
      {currentError ? (
        <View style={styles.current}>
          <Text style={styles.error}>{currentError}</Text>
        </View>
      ) : null}
    </View>
  );
}
