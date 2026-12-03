import { NativeModules, Platform } from 'react-native';
export const p12SaveTitle = 'Đã lưu chứng từ';
export const p12SaveMessage = 'Đã lưu chứng từ về vị trí bạn chọn.';
interface DocumentsModule {
  save(
    base64: string,
    name: string,
    mime: string,
  ): Promise<{ uri: string; bytes: number }>;
  open(uri: string): Promise<boolean>;
  hashFile(uri: string): Promise<{ sha256: string; bytes: number }>;
  cancel(): void;
}
const module = () => {
  const m = NativeModules.P12Documents as DocumentsModule | undefined;
  if (Platform.OS !== 'android' || !m)
    throw new Error('Chưa có trình lưu chứng từ trên thiết bị này.');
  return m;
};
const saveCancelled = () => Object.assign(new Error('Đã đóng lượt lưu chứng từ.'), {code: 'P12_SAVE_CANCELLED'});
export async function saveP12Binary(blob: Blob, name: string, mime: string, signal?: AbortSignal) {
  const sourceBytes = blob?.size;
  if (!Number.isSafeInteger(sourceBytes) || sourceBytes <= 0)
    throw new Error('Tệp nguồn trống hoặc chưa xác minh được kích thước.');
  if (signal?.aborted) throw saveCancelled();
  const api = module();
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    let settled = false;
    const finish = (error?: Error, value?: string) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve(value!);
    };
    const abort = () => {
      try { reader.abort(); } finally { finish(saveCancelled()); }
    };
    signal?.addEventListener('abort', abort, {once: true});
    reader.onerror = () => finish(new Error('Không đọc được bytes tài liệu.'));
    reader.onload = () => {
      const value = reader.result;
      if (typeof value !== 'string' || !/^data:[^,]*;base64,/i.test(value)) {
        finish(new Error('Bytes tài liệu chưa hợp lệ.'));
        return;
      }
      const encoded = value.slice(value.indexOf(',') + 1);
      const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
      if (!encoded || encoded.length % 4 !== 0 ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) ||
          encoded.length / 4 * 3 - padding !== sourceBytes) {
        finish(new Error('Số bytes đọc được không khớp tệp nguồn.'));
        return;
      }
      finish(undefined, encoded);
    };
    try { reader.readAsDataURL(blob); } catch (error) { finish(error as Error); }
  });
  if (signal?.aborted) throw saveCancelled();
  const cancel = () => api.cancel();
  signal?.addEventListener('abort', cancel, {once: true});
  try {
    const result = await api.save(base64, name, mime);
    if (signal?.aborted) throw saveCancelled();
    if (!Number.isSafeInteger(result.bytes) || result.bytes <= 0 || result.bytes !== sourceBytes)
      throw new Error('Số bytes đã lưu không khớp tệp nguồn.');
    if (typeof result.uri !== 'string' || !/^content:\/\/[^\s/?#]+\/[^\s#]+$/.test(result.uri))
      throw new Error('Vị trí lưu tài liệu chưa được xác minh.');
    return result;
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
}
export const openP12File = (uri: string) => module().open(uri);
export async function hashNativeFile(uri: string) {
  const result = await module().hashFile(uri);
  if (
    !/^[a-f0-9]{64}$/.test(result.sha256) ||
    !Number.isSafeInteger(result.bytes) ||
    result.bytes <= 0
  )
    throw new Error('Chưa xác minh được hash/bytes của tệp nguồn.');
  return result;
}
export const cancelP12Save = () => {
  const m = NativeModules.P12Documents as DocumentsModule | undefined;
  m?.cancel();
};
