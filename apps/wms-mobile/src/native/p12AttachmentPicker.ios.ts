import { NativeModules, Platform } from 'react-native';
import {launchImageLibrary} from 'react-native-image-picker';
import type { DocumentSelection } from '../features/documents/p12/attachmentUploadPolicy';
import {normalizeWarrantyAttachmentFileName} from '../features/documents/p12/attachmentUploadPolicy';

interface PickerBridge {
  pickAttachment(
    mimes: readonly string[],
  ): Promise<{ uri: string; name: string; mime: string; bytes: number } | null>;
  cancelAttachmentPick(): void;
}
/** iOS document picker: explicit selection, no storage permission. */
export async function pickP12Attachment(
  mimes: readonly string[],
  signal?: AbortSignal,
): Promise<DocumentSelection | undefined> {
  if (signal?.aborted) return undefined;
  if (!mimes.length || mimes.length>20 || mimes.some(m=>typeof m!=='string'))
    throw new Error('Loại tài liệu chưa hợp lệ.');
  // Avatar/image-only requests belong in the iPhone photo library. A document
  // picker cannot export an HEIC photo as a JPEG admitted by the upload API.
  if (Platform.OS === 'ios' && mimes.length > 0 && mimes.every(m=>m.startsWith('image/')) && mimes.includes('image/jpeg')) {
    const response = await launchImageLibrary({mediaType:'photo',selectionLimit:1,
      includeBase64:false,includeExtra:false,assetRepresentationMode:'compatible',
      maxWidth:2048,maxHeight:2048,quality:0.9});
    if (signal?.aborted || response.didCancel) return undefined;
    if (response.errorCode) throw new Error('Không mở được thư viện ảnh trên iPhone.');
    const asset=response.assets?.[0];
    if (!asset) return undefined;
    const mime=asset.type?.toLowerCase().split(';')[0]??'';
    if (!asset.uri || !/^file:\/\/\/[^?#\r\n]+$/i.test(asset.uri) || !mimes.includes(mime) ||
      !Number.isSafeInteger(asset.fileSize) || !asset.fileSize || asset.fileSize>20*1024*1024)
      throw new Error('Ảnh được chọn chưa có định dạng hoặc kích thước hợp lệ.');
    return {file:{uri:asset.uri,name:normalizeWarrantyAttachmentFileName(asset.fileName||'image.jpg',mime),type:mime},bytes:asset.fileSize};
  }
  const bridge = NativeModules.P12Documents as PickerBridge | undefined;
  if (Platform.OS !== 'ios' || !bridge?.pickAttachment)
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
          !row.uri.startsWith('file:///') ||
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
