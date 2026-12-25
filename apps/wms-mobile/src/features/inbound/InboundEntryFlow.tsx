import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useHardwareBack } from '../../app/useHardwareBack';
import { OPERATION_PALETTE } from '../../theme/operationPalette';
import { HN_UI } from '../../theme/uiKitV3';
import { ScannerNativeText as Text } from '../../ui/ScannerNativeText';
import { P04Frame } from './P04Frame';
import { P04Icon } from './P04Icon';
import { P04NativeFlow } from './P04NativeFlow';
import { PlannedReceiptNativeFlow } from './PlannedReceiptNativeFlow';

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: HN_UI.border,
    borderRadius: 12,
    backgroundColor: HN_UI.surface,
  },
  icon: {
    padding: 10,
    borderRadius: 10,
    backgroundColor: OPERATION_PALETTE.inbound.soft,
  },
  body: { flex: 1, minWidth: 0, gap: 4 },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: HN_UI.textPrimary,
  },
  hint: { fontSize: 13, lineHeight: 19, color: HN_UI.textSecondary },
});
type Mode = 'choose' | 'planned' | 'free';

function Chooser({
  onChoose,
  onExit,
}: {
  onChoose: (mode: Mode) => void;
  onExit: () => void;
}) {
  useHardwareBack(() => {
    onExit();
    return true;
  });
  return (
    <P04Frame
      assetPack
      appearance="warehouse"
      title="Chọn cách nhập kho"
      onBack={onExit}
      footer={null}
    >
      {(
        [
          {
            mode: 'planned',
            icon: 'document',
            title: 'Nhận hàng theo phiếu',
            hint: 'Quét đối chiếu với phiếu đã lập trên Web, xem ngay đủ hay thiếu.',
          },
          {
            mode: 'free',
            icon: 'scan',
            title: 'Nhập tự do',
            hint: 'Tạo phiếu mới trên máy quét, hoặc làm tiếp phiếu đang dở.',
          },
        ] as const
      ).map(item => (
        <Pressable
          key={item.mode}
          accessibilityRole="button"
          accessibilityLabel={item.title}
          onPress={() => onChoose(item.mode)}
          style={styles.card}
        >
          <View style={styles.icon}>
            <P04Icon
              name={item.icon}
              size={26}
              color={OPERATION_PALETTE.inbound.ink}
            />
          </View>
          <View style={styles.body}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.hint}>{item.hint}</Text>
          </View>
          <P04Icon name="chevron-right" size={18} />
        </Pressable>
      ))}
    </P04Frame>
  );
}

/**
 * Cửa vào Nhập kho. Làm tiếp nháp, tạo nháp mới, mở từ chứng từ hoặc quay lại
 * kết quả đều đi thẳng vào luồng nhập tự do như trước.
 */
export function InboundEntryFlow(
  props: React.ComponentProps<typeof P04NativeFlow>,
): React.ReactElement {
  const [mode, setMode] = useState<Mode>(
    props.returnDocumentId ||
      props.resumeDraftId ||
      props.startNewDraft ||
      props.initialSeed
      ? 'free'
      : 'choose',
  );
  if (mode === 'planned')
    return <PlannedReceiptNativeFlow onExit={() => setMode('choose')} />;
  if (mode === 'free') return <P04NativeFlow {...props} />;
  return <Chooser onChoose={setMode} onExit={props.onExit} />;
}
