import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '../../../ui/Text';
import { HN_UI } from '../../../theme/uiKitV3';
import {
  useAttachmentUpload,
  type AttachmentUploadProps,
} from './useAttachmentUpload';
export type { AttachmentUploadProps };

export function AttachmentUpload(props: AttachmentUploadProps) {
  const upload = useAttachmentUpload(props);
  const disabled = props.enabled === false || upload.busy || upload.blocked;
  const status = {
    idle: '',
    picking: 'Đang chọn tệp…',
    hashing: 'Đang kiểm tra tệp…',
    uploading: 'Đang tải tệp lên…',
    reconciling: 'Đang đối chiếu kết quả…',
  }[upload.phase];
  const action = (label: string, onPress: () => void, unavailable = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: unavailable }}
      disabled={unavailable}
      onPress={onPress}
      style={[styles.button, unavailable && styles.disabled]}
    >
      <Text style={[styles.buttonText, unavailable && styles.disabledText]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={styles.card} testID="attachment-upload">
      <Text style={styles.title}>Tải tài liệu lên</Text>
      <Text style={styles.helper}>
        {props.owner === 'warranty'
          ? 'Ảnh JPEG, PNG, WebP · Tối đa 10 MB/tệp.'
          : 'PDF, JPEG, PNG, WebP · Tối đa 15 MB/tệp.'}
      </Text>
      {upload.selected && (
        <Text style={styles.filename}>
          {upload.selected.file.name} ·{' '}
          {(upload.selected.bytes / 1024).toFixed(1)} KB
        </Text>
      )}
      {upload.busy && (
        <View style={styles.progress} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={HN_UI.primary} />
          <Text style={styles.helper}>{status}</Text>
        </View>
      )}
      {!!upload.unknown.length && (
        <Text style={styles.helper}>
          Có yêu cầu đang chờ xác nhận. Đối chiếu trước khi tải thêm tệp.
        </Text>
      )}
      {upload.error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {upload.error}
        </Text>
      )}
      {upload.notice && (
        <Text accessibilityLiveRegion="polite" style={styles.helper}>
          {upload.notice}
        </Text>
      )}
      <View style={styles.actions}>
        {upload.unknown.length ? (
          action('Đối chiếu tải tệp', upload.reconcile, Boolean(disabled))
        ) : (
          <>
            {action(
              upload.selected ? 'Chọn tệp khác' : 'Chọn tệp',
              upload.choose,
              Boolean(disabled),
            )}
            {upload.selected &&
              action('Tải lên', upload.upload, Boolean(disabled))}
          </>
        )}
        {(upload.selected || (upload.busy && upload.phase !== 'reconciling')) &&
          action(
            upload.busy ? 'Dừng chờ tải tệp' : 'Bỏ tệp đã chọn',
            upload.cancel,
          )}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: HN_UI.border,
    borderRadius: 10,
    backgroundColor: HN_UI.surface,
  },
  title: { fontSize: 15, fontWeight: '700', color: HN_UI.textPrimary },
  helper: {
    fontSize: 13,
    lineHeight: 19,
    color: HN_UI.textSecondary,
    flexShrink: 1,
  },
  filename: { fontSize: 14, lineHeight: 20, color: HN_UI.textPrimary },
  error: { fontSize: 13, lineHeight: 19, color: HN_UI.danger },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: HN_UI.selected,
  },
  buttonText: { fontSize: 13, fontWeight: '700', color: HN_UI.primary },
  disabled: { backgroundColor: HN_UI.disabled },
  disabledText: { color: HN_UI.disabledForeground },
});
