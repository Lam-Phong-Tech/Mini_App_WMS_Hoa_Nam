import { P06_PRINT_PAINTS } from '../../theme/reference/presenterPaints';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { P06Card } from '../../services/wms/p06Catalog';
import { HN_UI } from '../../theme/uiKitV3';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { ScannerNativeText as Text } from '../../ui/ScannerNativeText';
import { P06Icon, useP06Design } from './P06Design';
import { p06CardLabel } from './p06LookupFlow';

export type P06PrintLabelSize = '50x30' | '70x40' | '100x75';

const LABEL_SIZES: readonly { id: P06PrintLabelSize; label: string }[] = [
  { id: '50x30', label: '50 × 30 mm' },
  { id: '70x40', label: '70 × 40 mm' },
  { id: '100x75', label: '100 × 75 mm' },
];

const QUICK_COPIES = [1, 2, 5, 10] as const;

export interface P06PrintLabelDialogProps {
  visible: boolean;
  card?: P06Card;
  onDismiss: () => void;
}

export function P06PrintLabelDialog({
  visible,
  card,
  onDismiss,
}: P06PrintLabelDialogProps) {
  const { px } = useP06Design();
  const [size, setSize] = useState<P06PrintLabelSize>('50x30');
  const [copies, setCopies] = useState(1);
  const [queuedNote, setQueuedNote] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setCopies(1);
      setQueuedNote(null);
    }
  }, [visible, card?.sku_id, card?.item_id]);

  if (!card) return null;

  const displayCode = p06CardLabel(card);
  const sizeLabel = LABEL_SIZES.find(item => item.id === size)?.label ?? size;
  const barcodePayload = card.serial_number
    ? `SKU:${card.sku_code} · SN:${card.serial_number}`
    : card.item_code
    ? `HN1|SKU=${card.sku_code}|ITEM=${card.item_code}`
    : `SKU=${card.sku_code}`;

  const adjustCopies = (next: number) => {
    setQueuedNote(null);
    setCopies(Math.max(1, Math.min(99, next)));
  };

  const handlePreparePrint = () => {
    setQueuedNote(
      `Đã chuẩn bị mẫu ${copies} tem (${sizeLabel}) cho mã ${displayCode}. Hãy kết nối máy in để xuất tem trực tiếp.`,
    );
  };

  return (
    <Dialog
      visible={visible}
      title="In tem nhãn sản phẩm"
      panelMaxWidth={430}
      onDismiss={onDismiss}
      footer={
        <View style={styles.footerRow}>
          <View style={styles.footerBtn}>
            <Button
              label="Đóng"
              variant="secondary"
              onPress={onDismiss}
              style={{ borderRadius: px(12) }}
            />
          </View>
          <View style={styles.footerBtn}>
            <Button
              label="Chuẩn bị in"
              onPress={handlePreparePrint}
              primaryPaint={P06_PRINT_PAINTS.selectionAccent}
              style={{ borderRadius: px(12) }}
            />
          </View>
        </View>
      }
    >
      <View style={{ gap: px(12) }}>
        <View style={[styles.printerBanner, { borderRadius: px(10), padding: px(10) }]}>
          <P06Icon name="printer" size={px(20)} color={P06_PRINT_PAINTS.printerWarningIcon} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.bannerTitle, { fontSize: px(13) }]}>
              Máy in chưa kết nối
            </Text>
            <Text style={[styles.bannerSub, { fontSize: px(12) }]}>
              Đã mở cấu hình tem nhãn; chức năng gửi lệnh trực tiếp sẽ kích hoạt khi kết nối máy in.
            </Text>
          </View>
        </View>

        <View style={[styles.previewCard, { borderRadius: px(12), padding: px(12) }]}>
          <View style={styles.previewHeader}>
            <Text style={[styles.previewTag, { fontSize: px(11) }]}>
              XEM TRƯỚC TEM ({sizeLabel})
            </Text>
            <Text style={[styles.previewTag, { fontSize: px(11) }]}>
              x{copies} bản
            </Text>
          </View>
          <Text
            style={[styles.previewCode, { fontSize: px(17) }]}
            numberOfLines={1}
          >
            {displayCode}
          </Text>
          <Text
            style={[styles.previewName, { fontSize: px(14) }]}
            numberOfLines={2}
          >
            {card.sku_name}
          </Text>
          <Text style={[styles.previewMeta, { fontSize: px(12) }]} numberOfLines={1}>
            SKU: {card.sku_code}
            {card.serial_number ? `  |  SN: ${card.serial_number}` : ''}
          </Text>
          <View style={[styles.barcodeBox, { borderRadius: px(8), marginTop: px(8) }]}>
            <Text style={[styles.barcodeText, { fontSize: px(11) }]} numberOfLines={1}>
              {barcodePayload}
            </Text>
          </View>
        </View>

        <View style={{ gap: px(6) }}>
          <Text style={[styles.sectionLabel, { fontSize: px(13) }]}>
            Khổ giấy tem
          </Text>
          <View style={styles.chipRow}>
            {LABEL_SIZES.map(item => {
              const active = item.id === size;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  onPress={() => {
                    setSize(item.id);
                    setQueuedNote(null);
                  }}
                  style={[
                    styles.choiceChip,
                    { borderRadius: px(9), paddingVertical: px(7), paddingHorizontal: px(10) },
                    active && styles.choiceChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      { fontSize: px(13) },
                      active && styles.choiceChipTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={{ gap: px(6) }}>
          <View style={styles.copiesHeader}>
            <Text style={[styles.sectionLabel, { fontSize: px(13) }]}>
              Số lượng bản in
            </Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Giảm số lượng tem"
                onPress={() => adjustCopies(copies - 1)}
                style={[styles.stepBtn, { borderRadius: px(8) }]}
              >
                <Text style={styles.stepBtnText}>-</Text>
              </Pressable>
              <Text testID="p06-print-copies" style={[styles.stepValue, { fontSize: px(15) }]}>
                {copies}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tăng số lượng tem"
                onPress={() => adjustCopies(copies + 1)}
                style={[styles.stepBtn, { borderRadius: px(8) }]}
              >
                <Text style={styles.stepBtnText}>+</Text>
              </Pressable>
            </View>
          </View>
          <View style={styles.chipRow}>
            {QUICK_COPIES.map(qty => {
              const active = copies === qty;
              return (
                <Pressable
                  key={qty}
                  accessibilityRole="button"
                  onPress={() => adjustCopies(qty)}
                  style={[
                    styles.choiceChip,
                    { borderRadius: px(9), paddingVertical: px(6), paddingHorizontal: px(12) },
                    active && styles.choiceChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      { fontSize: px(13) },
                      active && styles.choiceChipTextActive,
                    ]}
                  >
                    {qty} tem
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {queuedNote && (
          <View
            testID="p06-print-ready-note"
            style={[styles.readyNote, { borderRadius: px(10), padding: px(10) }]}
          >
            <Text style={[styles.readyNoteText, { fontSize: px(13) }]}>
              {queuedNote}
            </Text>
          </View>
        )}
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  footerBtn: {
    flex: 1,
    minWidth: 0,
  },
  printerBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: HN_UI.warningSoft,
    borderWidth: 1,
    borderColor: P06_PRINT_PAINTS.printerWarningBorder,
  },
  bannerTitle: {
    fontWeight: '700',
    color: P06_PRINT_PAINTS.printerWarningText,
  },
  bannerSub: {
    color: P06_PRINT_PAINTS.printerWarningText,
    marginTop: 2,
    lineHeight: 17,
  },
  previewCard: {
    backgroundColor: HN_UI.surface,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: HN_UI.borderControl,
    gap: 3,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  previewTag: {
    fontWeight: '700',
    color: HN_UI.textSecondary,
  },
  previewCode: {
    fontWeight: '700',
    color: HN_UI.textPrimary,
  },
  previewName: {
    fontWeight: '600',
    color: HN_UI.textPrimary,
  },
  previewMeta: {
    color: HN_UI.textSecondary,
  },
  barcodeBox: {
    backgroundColor: HN_UI.canvas,
    borderWidth: 1,
    borderColor: HN_UI.border,
    paddingVertical: 6,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  barcodeText: {
    color: HN_UI.textPrimary,
    fontWeight: '600',
  },
  sectionLabel: {
    fontWeight: '700',
    color: HN_UI.textPrimary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choiceChip: {
    backgroundColor: HN_UI.canvas,
    borderWidth: 1,
    borderColor: HN_UI.border,
  },
  choiceChipActive: {
    backgroundColor: P06_PRINT_PAINTS.selectedChoiceSurface,
    borderColor: P06_PRINT_PAINTS.selectionAccent,
  },
  choiceChipText: {
    color: HN_UI.textPrimary,
    fontWeight: '500',
  },
  choiceChipTextActive: {
    color: P06_PRINT_PAINTS.selectionAccent,
    fontWeight: '700',
  },
  copiesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderWidth: 1,
    borderColor: HN_UI.border,
    backgroundColor: HN_UI.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 18,
    fontWeight: '700',
    color: HN_UI.textLink,
  },
  stepValue: {
    minWidth: 26,
    textAlign: 'center',
    fontWeight: '700',
    color: HN_UI.textPrimary,
  },
  readyNote: {
    backgroundColor: HN_UI.successSoft,
    borderWidth: 1,
    borderColor: P06_PRINT_PAINTS.readyNoteBorder,
  },
  readyNoteText: {
    color: HN_UI.success,
    fontWeight: '600',
    lineHeight: 18,
  },
});
