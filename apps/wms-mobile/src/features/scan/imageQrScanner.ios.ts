/**
 * Quét QR/barcode từ ảnh chọn sẵn.
 *
 * iOS dùng bộ chọn ảnh hệ thống và Vision đóng gói sẵn, xử lý trên thiết bị.
 * Không lấy base64/EXIF, không tải ảnh lên mạng, không ghi log URI hoặc mã quét.
 * Bản Web (`.web.ts`) giữ decoder riêng; các nền tảng native khác vẫn ẩn tác vụ.
 */

import { NativeModules, Platform } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import {selectedFileMime} from '../../native/selectedFileMime';
import {
  firstImageBarcode,
  IMAGE_CODE_NOT_FOUND,
  INVALID_QR_IMAGE,
  isLocalQrImage,
  type LocalQrImage,
} from './imageQrScannerNative';

export interface DecodedImageCode {
  readonly code: string;
  readonly format: string;
}

interface ImageQrNativeModule {
  decode(uri: string): Promise<unknown>;
}

function nativeDecoder(): ImageQrNativeModule | undefined {
  const module = NativeModules.HNImageQrScanner as ImageQrNativeModule | undefined;
  return Platform.OS === 'ios' && typeof module?.decode === 'function'
    ? module
    : undefined;
}

export const supportsImageQrScan = nativeDecoder() !== undefined;

export async function pickQrImage(): Promise<LocalQrImage | undefined> {
  if (!nativeDecoder()) return undefined;
  let response;
  try {
    response = await launchImageLibrary({
      mediaType: 'photo',
      selectionLimit: 1,
      includeBase64: false,
      includeExtra: false,
      // iPhone originals can be HEIC/48MP. Export a compatible local image
      // within the native decoder's pixel limit, preserving QR detail.
      assetRepresentationMode: 'compatible',
      maxWidth: 4096,
      maxHeight: 4096,
      quality: 1,
    });
  } catch {
    throw new Error('Không mở được bộ chọn ảnh.');
  }
  if (response.didCancel) return undefined;
  if (response.errorCode) throw new Error('Không mở được bộ chọn ảnh.');
  const asset = response.assets?.[0];
  if (asset === undefined) return undefined;
  const normalized={...asset,type:selectedFileMime(asset.type)};
  if (!isLocalQrImage(normalized)) throw new Error(INVALID_QR_IMAGE);
  // Discard filename, original path, IDs and any unexpected extra metadata.
  return { uri: normalized.uri, type: normalized.type };
}

export async function decodeQrImage(input: unknown): Promise<DecodedImageCode> {
  if (!isLocalQrImage(input)) throw new Error(INVALID_QR_IMAGE);
  const decoder = nativeDecoder();
  if (!decoder) {
    throw new Error(
      'Quét QR từ ảnh hiện chưa được hỗ trợ trên ứng dụng cài đặt. Hãy dùng camera hoặc nhập mã thủ công.',
    );
  }
  let decoderStage:'NATIVE_CALL'|'RESULT'='NATIVE_CALL';
  try {
    const result=await decoder.decode(input.uri);
    decoderStage='RESULT';
    return firstImageBarcode(result);
  } catch (error) {
    // Keep the public copy while retaining only finite diagnostic codes. Native
    // messages, paths, stacks and unexpected metadata never cross this boundary.
    const failure = new Error(IMAGE_CODE_NOT_FOUND) as Error & {code?: string; decoderStage?: 'NATIVE_CALL'|'RESULT'; decoderDiagnostic?: {domain: string; code: number}};
    failure.decoderStage=decoderStage;
    if(decoderStage==='RESULT')failure.code='QR_IMAGE_NO_CODE';
    const native = error as {code?: unknown; userInfo?: {decoderDomain?: unknown; decoderCode?: unknown}} | null;
    if (typeof native?.code === 'string' && ['QR_IMAGE_INVALID','QR_IMAGE_DECODE_FAILED','QR_IMAGE_UNSUPPORTED'].includes(native.code)) failure.code = native.code;
    const info = native?.userInfo;
    if (typeof info?.decoderDomain === 'string' && ['VISION','OS_STATUS','COCOA','POSIX','OTHER'].includes(info.decoderDomain) && Number.isSafeInteger(info.decoderCode))
      failure.decoderDiagnostic = {domain: info.decoderDomain, code: info.decoderCode as number};
    throw failure;
  }
}
