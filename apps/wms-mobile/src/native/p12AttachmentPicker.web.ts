import {
  inferAttachmentMimeFromName,
  normalizeAttachmentFileName,
  type DocumentSelection,
} from '../features/documents/p12/attachmentUploadPolicy';

interface FileInput {
  type: string;
  accept: string;
  multiple: boolean;
  files: ArrayLike<Blob & { name: string }> | null;
  style: { display?: string };
  onchange: (() => void) | null;
  oncancel: (() => void) | null;
  click(): void;
  remove(): void;
}
export function pickP12Attachment(
  mimes: readonly string[],
  signal?: AbortSignal,
): Promise<DocumentSelection | undefined> {
  if (signal?.aborted) return Promise.resolve(undefined);
  const doc = (
    globalThis as unknown as {
      document?: {
        createElement(tag: 'input'): FileInput;
        body: { appendChild(input: FileInput): void };
      };
    }
  ).document;
  if (!doc?.body)
    return Promise.reject(
      new Error('Trình duyệt chưa sẵn sàng để chọn tài liệu.'),
    );
  return new Promise((resolve, reject) => {
    const input = doc.createElement('input');
    let settled = false;
    const cleanup = () => {
      input.onchange = null;
      input.oncancel = null;
      input.remove();
      signal?.removeEventListener('abort', cancel);
    };
    const finish = (value?: DocumentSelection) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };
    const cancel = () => finish();
    input.type = 'file';
    input.accept = mimes.join(',');
    input.multiple = false;
    input.style.display = 'none';
    input.oncancel = cancel;
    input.onchange = () => {
      const file = input.files?.[0];
      const resolvedType =
        (file?.type ?? '').trim() ||
        (file ? inferAttachmentMimeFromName(file.name) : '');
      finish(
        file
          ? {
              file: {
                uri: 'browser-file:' + file.name,
                name: normalizeAttachmentFileName(file.name, resolvedType),
                type: resolvedType,
                blob: file,
              },
              bytes: file.size,
            }
          : undefined,
      );
    };
    signal?.addEventListener('abort', cancel);
    doc.body.appendChild(input);
    try {
      input.click();
    } catch (error) {
      settled = true;
      cleanup();
      reject(error);
    }
  });
}
