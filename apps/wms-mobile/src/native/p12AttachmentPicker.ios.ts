import { NativeModules, Platform } from 'react-native';
import {launchImageLibrary} from 'react-native-image-picker';
import type { DocumentSelection } from '../features/documents/p12/attachmentUploadPolicy';
import {normalizeWarrantyAttachmentFileName} from '../features/documents/p12/attachmentUploadPolicy';
import {AppError} from '../errors/AppError';
import {selectedFileMime} from './selectedFileMime';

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
    let response:Awaited<ReturnType<typeof launchImageLibrary>>;
    try {
      response = await launchImageLibrary({mediaType:'photo',selectionLimit:1,
        includeBase64:false,includeExtra:false,assetRepresentationMode:'compatible',
        maxWidth:2048,maxHeight:2048,quality:0.9});
    } catch {
      throw new AppError({kind:'config',code:'P12_PHOTO_PICKER_UNAVAILABLE',message:'Không mở được thư viện ảnh trên iPhone. Hãy mở lại ứng dụng rồi chọn ảnh.'});
    }
    if (signal?.aborted || response.didCancel) return undefined;
    if (response.errorCode) throw new AppError({kind:'config',code:'P12_PHOTO_PICKER_FAILED',message:response.errorCode==='permission'?'iPhone chưa cho phép chọn ảnh. Kiểm tra quyền Ảnh của Hoa Nam trong Cài đặt.':'Không mở được thư viện ảnh trên iPhone. Vui lòng chọn lại.'});
    const asset=response.assets?.[0];
    if (!asset) return undefined;
    const mime=selectedFileMime(asset.type);
    if (!mimes.includes(mime))
      throw new AppError({kind:'config',code:'P12_PHOTO_UNSUPPORTED',message:'Ảnh chưa có định dạng được hỗ trợ. Chọn ảnh JPEG, PNG hoặc WebP.'});
    if (!asset.uri || !/^file:\/\/\/[^?#\r\n]+$/i.test(asset.uri) ||
      !Number.isSafeInteger(asset.fileSize) || !asset.fileSize || asset.fileSize>20*1024*1024)
      throw new AppError({kind:'config',code:'P12_PHOTO_SOURCE_INVALID',message:'Chưa đọc được tệp ảnh đã chọn hoặc ảnh vượt 20 MB. Hãy chọn lại ảnh từ thư viện.'});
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
