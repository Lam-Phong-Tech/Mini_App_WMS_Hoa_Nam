/** Local image/decoder boundary shared by the Android scanner adapter. */
export interface LocalQrImage {
  readonly uri: string;
  readonly type: string;
}

export const IMAGE_CODE_NOT_FOUND =
  'Không tìm thấy QR/Barcode trong ảnh. Hãy chọn ảnh rõ nét hơn.';
export const INVALID_QR_IMAGE = 'Chỉ chọn tệp hình ảnh để quét QR/Barcode.';

export function isLocalQrImage(value: unknown): value is LocalQrImage {
  if (typeof value !== 'object' || value === null) return false;
  const image = value as Partial<LocalQrImage>;
  return (
    typeof image.type === 'string' &&
    image.type.startsWith('image/') &&
    image.type.length > 6 &&
    typeof image.uri === 'string' &&
    (/^file:\/\/\/[^?#\r\n]+$/i.test(image.uri) ||
      /^content:\/\/[^/?#\s]+\/[^\r\n]+$/i.test(image.uri))
  );
}

/** Preserve detector order: Web also returns its first nonblank raw value. */
export function firstImageBarcode(result: unknown): { code: string; format: string } {
  if (Array.isArray(result)) {
    for (const value of result) {
      if (value === null || typeof value !== 'object') continue;
      const { rawValue, format } = value as { rawValue?: unknown; format?: unknown };
      if (typeof rawValue === 'string' && rawValue.trim() !== '') {
        return {
          code: rawValue.trim(),
          format: typeof format === 'string' ? format : 'UNKNOWN',
        };
      }
    }
  }
  throw new Error(IMAGE_CODE_NOT_FOUND);
}
