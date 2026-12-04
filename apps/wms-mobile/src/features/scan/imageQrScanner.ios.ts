/**
 * Quét QR/barcode từ ảnh chọn sẵn.
 *
 * iOS dùng bộ chọn ảnh hệ thống và Vision đóng gói sẵn, xử lý trên thiết bị.
 * Không lấy base64/EXIF, không tải ảnh lên mạng, không ghi log URI hoặc mã quét.
 * Bản Web (`.web.ts`) giữ decoder riêng; các nền tảng native khác vẫn ẩn tác vụ.
 */

import { NativeModules, Platform } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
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
  if (!isLocalQrImage(asset)) throw new Error(INVALID_QR_IMAGE);
  // Discard filename, original path, IDs and any unexpected extra metadata.
  return { uri: asset.uri, type: asset.type };
}

export async function decodeQrImage(input: unknown): Promise<DecodedImageCode> {
  if (!isLocalQrImage(input)) throw new Error(INVALID_QR_IMAGE);
  const decoder = nativeDecoder();
  if (!decoder) {
    throw new Error(
      'Quét QR từ ảnh hiện chưa được hỗ trợ trên ứng dụng cài đặt. Hãy dùng camera hoặc nhập mã thủ công.',
    );
  }
  try {
    return firstImageBarcode(await decoder.decode(input.uri));
  } catch {
    // Native exceptions can contain a private URI. Match Web's public failure.
    throw new Error(IMAGE_CODE_NOT_FOUND);
  }
}
