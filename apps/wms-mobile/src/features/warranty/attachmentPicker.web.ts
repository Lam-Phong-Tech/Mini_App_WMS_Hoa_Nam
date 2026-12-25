import {
  ATTACHMENT_LIMITS,
  validateAttachment,
  type AttachmentCounts,
} from './warrantyPolicy';
import {
  inferWarrantyAttachmentMimeFromName,
  normalizeWarrantyAttachmentFileName,
} from '../documents/p12/attachmentUploadPolicy';
import type { AttachmentFile } from '../../services/wms/warrantyWrite';

export interface PickedAttachment {
  readonly file: AttachmentFile;
  readonly bytes: number;
  readonly seconds?: number;
  readonly isVideo: boolean;
}

export type PickOutcome =
  | { readonly kind: 'picked'; readonly items: readonly PickedAttachment[] }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'partial'; readonly items: readonly PickedAttachment[]; readonly rejected: readonly string[] };

const GENERIC_VIDEO_MIMES = new Set(['video/x-m4v', 'application/mp4']);

function resolveWebMediaType(rawMime: string, rawName: string): string {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  const inferred = inferWarrantyAttachmentMimeFromName(rawName);
  if ((!base || base === 'application/octet-stream' || GENERIC_VIDEO_MIMES.has(base)) && inferred) {
    return inferred;
  }
  return base || inferred || 'application/octet-stream';
}

function probeVideoDurationSeconds(uri: string): Promise<number | undefined> {
  if (typeof document === 'undefined') return Promise.resolve(undefined);
  return new Promise(resolve => {
    try {
      const video = document.createElement('video');
      if (typeof video.addEventListener !== 'function') {
        resolve(undefined);
        return;
      }
      let settled = false;
      const done = (value?: number) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          video.removeAttribute('src');
          if (typeof video.load === 'function') video.load();
        } catch {
          // Ignore cleanup failures on mock DOM.
        }
        resolve(value);
      };
      const timer = setTimeout(() => done(undefined), 1200);
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        const d = Number.isFinite(video.duration) && video.duration > 0 ? Math.ceil(video.duration) : undefined;
        done(d);
      };
      video.onerror = () => done(undefined);
      video.src = uri;
    } catch {
      resolve(undefined);
    }
  });
}

async function toPicked(file: File): Promise<PickedAttachment> {
  const rawName = file.name || 'attachment-' + String(Date.now());
  const type = resolveWebMediaType(file.type || '', rawName);
  const normalizedName = normalizeWarrantyAttachmentFileName(rawName, type);
  const rawBlobMime = (file.type || '').split(';')[0].trim().toLowerCase();
  const normalizedBlob =
    type !== 'application/octet-stream' &&
    rawBlobMime !== type &&
    typeof file.slice === 'function'
      ? file.slice(0, file.size, type)
      : file;
  const uri = URL.createObjectURL(normalizedBlob);
  const isVideo = ATTACHMENT_LIMITS.videoTypes.includes(type);
  const seconds = isVideo ? await probeVideoDurationSeconds(uri) : undefined;
  return {
    file: { uri, name: normalizedName, type, blob: normalizedBlob },
    bytes: file.size,
    seconds,
    isVideo,
  };
}

function filterByLimits(candidates: readonly PickedAttachment[], counts: AttachmentCounts): { accepted: PickedAttachment[]; rejected: string[] } {
  const accepted: PickedAttachment[] = [];
  const rejected: string[] = [];
  let images = counts.images;
  let videos = counts.videos;
  for (const candidate of candidates) {
    const problem = validateAttachment(
      {
        mimeType: candidate.file.type,
        bytes: candidate.bytes,
        seconds: candidate.seconds,
      },
      { images, videos },
    );
    if (problem !== undefined) {
      rejected.push(candidate.file.name + ': ' + problem);
      continue;
    }
    accepted.push(candidate);
    if (candidate.isVideo) videos += 1;
    else images += 1;
  }
  return { accepted, rejected };
}

function selectFiles(capture: boolean, multiple: boolean): Promise<readonly File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = capture
      ? 'image/*'
      : 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm';
    input.multiple = multiple;
    if (capture) input.setAttribute('capture', 'environment');
    input.addEventListener('change', () => resolve(Array.from(input.files ?? [])), { once: true });
    input.addEventListener('cancel', () => resolve([]), { once: true });
    input.click();
  });
}

async function choose(counts: AttachmentCounts, capture: boolean): Promise<PickOutcome> {
  const remaining = Math.max(0, ATTACHMENT_LIMITS.maxImages - counts.images + (ATTACHMENT_LIMITS.maxVideos - counts.videos));
  if (remaining === 0) return { kind: 'error', message: 'Hồ sơ đã đủ số ảnh và video cho phép.' };
  try {
    const files = await selectFiles(capture, !capture && remaining > 1);
    if (files.length === 0) return { kind: 'cancelled' };
    const picked = await Promise.all(files.map(toPicked));
    const { accepted, rejected } = filterByLimits(picked, counts);
    return rejected.length === 0 ? { kind: 'picked', items: accepted } : { kind: 'partial', items: accepted, rejected };
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : 'Không mở được bộ chọn tệp.' };
  }
}

export function pickFromLibrary(counts: AttachmentCounts): Promise<PickOutcome> {
  return choose(counts, false);
}

export function captureAttachment(counts: AttachmentCounts): Promise<PickOutcome> {
  return choose(counts, true);
}
