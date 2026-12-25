import { NativeModules, Platform } from 'react-native';
import type { DocumentSelection } from '../features/documents/p12/attachmentUploadPolicy';

interface PickerBridge {
  pickAttachment(
    mimes: readonly string[],
  ): Promise<{ uri: string; name: string; mime: string; bytes: number } | null>;
  cancelAttachmentPick(): void;
}
/** Android Storage Access Framework: explicit selection, no storage permission. */
export async function pickP12Attachment(
  mimes: readonly string[],
  signal?: AbortSignal,
): Promise<DocumentSelection | undefined> {
  if (signal?.aborted) return undefined;
  const bridge = NativeModules.P12Documents as PickerBridge | undefined;
  if (Platform.OS !== 'android' || !bridge?.pickAttachment)
    throw new Error(
      'Thiết bị chưa có bộ chọn tài liệu. Cập nhật ứng dụng để chọn tệp.',
    );
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (value?: DocumentSelection, error?: unknown) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve(value);
    };
    const abort = () => {
      bridge.cancelAttachmentPick();
      finish();
    };
    signal?.addEventListener('abort', abort);
    bridge.pickAttachment(mimes).then(
      row => {
        if (settled) return;
        if (!row) return finish();
        if (
          !row.uri.startsWith('content://') ||
          !row.name.trim() ||
          !mimes.includes(row.mime) ||
          !Number.isSafeInteger(row.bytes) ||
          row.bytes <= 0
        )
          return finish(
            undefined,
            new Error('Tệp được chọn chưa có thông tin hợp lệ.'),
          );
        finish({
          file: { uri: row.uri, name: row.name, type: row.mime },
          bytes: row.bytes,
        });
      },
      error => finish(undefined, error),
    );
  });
}
