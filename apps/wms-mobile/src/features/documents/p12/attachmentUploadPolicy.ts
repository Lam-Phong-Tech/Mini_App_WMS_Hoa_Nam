import type {
  AttachmentFile,
  OwnerAttachmentOwner,
} from '../../../services/wms/warrantyWrite';

export interface DocumentSelection {
  readonly file: AttachmentFile;
  readonly bytes: number;
}
const images = ['image/jpeg', 'image/png', 'image/webp'] as const;
const MIME_DEFAULT_EXT: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
const MIME_ALLOWED_EXTS: Readonly<Record<string, readonly string[]>> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'application/pdf': ['pdf'],
};
export function inferAttachmentMimeFromName(name: string): string {
  const ext = name.trim().toLowerCase().split('.').pop() ?? '';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'pdf') return 'application/pdf';
  return '';
}

const WARRANTY_VIDEO_EXT_BY_MIME: Readonly<Record<string, string>> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

const WARRANTY_VIDEO_ALLOWED_EXTS: Readonly<Record<string, readonly string[]>> = {
  'video/mp4': ['mp4'],
  'video/quicktime': ['mov'],
  'video/webm': ['webm'],
};

/** Suy đoán MIME cho đính kèm bảo hành (hỗ trợ cả ảnh và video MP4/MOV/WEBM). */
export function inferWarrantyAttachmentMimeFromName(name: string): string {
  const imageOrPdf = inferAttachmentMimeFromName(name);
  if (imageOrPdf && imageOrPdf !== 'application/pdf') return imageOrPdf;
  const ext = name.trim().toLowerCase().split('.').pop() ?? '';
  if (ext === 'mp4' || ext === 'm4v') return 'video/mp4';
  if (ext === 'mov') return 'video/quicktime';
  if (ext === 'webm') return 'video/webm';
  return '';
}

/** Chuẩn hoá đuôi tệp đính kèm bảo hành khớp với MIME ảnh/video thực tế. */
export function normalizeWarrantyAttachmentFileName(
  name: string,
  mime: string,
): string {
  const normalizedMime = mime.split(';')[0].trim().toLowerCase();
  const defaultVideoExt = WARRANTY_VIDEO_EXT_BY_MIME[normalizedMime];
  if (!defaultVideoExt) {
    return normalizeAttachmentFileName(name, normalizedMime);
  }
  const clean = name.trim().replace(/[\\/]/g, '_') || 'video';
  const dot = clean.lastIndexOf('.');
  const stem = (dot > 0 ? clean.slice(0, dot) : clean).trim() || 'video';
  const ext = dot > 0 ? clean.slice(dot + 1).toLowerCase() : '';
  const allowed = WARRANTY_VIDEO_ALLOWED_EXTS[normalizedMime] ?? [defaultVideoExt];
  return allowed.includes(ext)
    ? `${stem}.${ext}`
    : `${stem}.${defaultVideoExt}`;
}

/** Nhận diện magic bytes video MP4 (`ftyp`), MOV (`ftypqt  `) và WebM (`0x1A45DFA3`). */
export function detectWarrantyMagicAttachmentMime(
  bytes: Uint8Array,
): string | undefined {
  const imageOrPdf = detectMagicAttachmentMime(bytes);
  if (imageOrPdf) return imageOrPdf;
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return 'video/webm';
  }
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 && // f
    bytes[5] === 0x74 && // t
    bytes[6] === 0x79 && // y
    bytes[7] === 0x70 // p
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === 'qt  ') return 'video/quicktime';
    return 'video/mp4';
  }
  return undefined;
}
export function detectMagicAttachmentMime(bytes: Uint8Array): string | undefined {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return undefined;
}
export function normalizeAttachmentFileName(name: string, mime: string): string {
  const trimmed = name.trim() || 'chung-tu';
  const expectedExt = MIME_DEFAULT_EXT[mime.toLowerCase()];
  if (!expectedExt) return trimmed;
  const dot = trimmed.lastIndexOf('.');
  const currentExt = dot > 0 ? trimmed.slice(dot + 1).toLowerCase() : '';
  const allowed = MIME_ALLOWED_EXTS[mime.toLowerCase()] ?? [];
  if (allowed.includes(currentExt)) return trimmed;
  const base = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  return `${base || 'chung-tu'}.${expectedExt}`;
}
/** The generic document picker offers images for warranty. Its existing media
 * flow owns video duration/quota checks; this picker cannot measure duration. */
export function documentUploadMimes(
  owner: OwnerAttachmentOwner,
): readonly string[] {
  return owner === 'warranty' ? images : ['application/pdf', ...images];
}
export function validateDocumentSelection(
  owner: OwnerAttachmentOwner,
  item: DocumentSelection,
): string | undefined {
  if (!documentUploadMimes(owner).includes(item.file.type.toLowerCase()))
    return (
      'API chưa hỗ trợ định dạng này. Chọn ' +
      (owner === 'warranty'
        ? 'ảnh JPEG, PNG hoặc WebP.'
        : 'PDF, JPEG, PNG hoặc WebP.')
    );
  if (!Number.isSafeInteger(item.bytes) || item.bytes <= 0)
    return 'Chưa xác minh được dung lượng tệp hoặc tệp rỗng.';
  const maxMiB = owner === 'warranty' ? 10 : 15;
  if (item.bytes > maxMiB * 1024 * 1024)
    return 'Dung lượng tối đa ' + maxMiB + ' MB mỗi tệp.';
  if (!item.file.name.trim() || !item.file.uri)
    return 'Thiếu tên hoặc đường dẫn tệp.';
  return undefined;
}
