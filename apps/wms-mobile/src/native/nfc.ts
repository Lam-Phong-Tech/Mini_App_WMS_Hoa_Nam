/** Cầu nối TypeScript cho NFC Android. Không có fallback giả lập trên thiết bị không NFC. */

import { NativeModules } from 'react-native';
import { AppError } from '../errors/AppError';

export type NfcAvailability =
  | 'available'
  | 'disabled'
  | 'unsupported'
  | 'unavailable';

export interface NativeNfcTag {
  readonly hardwareUid: string;
  readonly rawCode?: string;
  readonly hasNdefData?: boolean;
  readonly ndefEvidence?:
    | 'EMPTY_NDEF'
    | 'NONEMPTY_NDEF'
    | 'UNAVAILABLE'
    | 'FORMATTABLE_UNVERIFIED'
    | 'UNSUPPORTED';
}

export interface WrittenNfcTag {
  readonly hardwareUid: string;
  readonly writtenPayload: string;
}

interface WmsNfcModule {
  copyIdentifier(value: string): Promise<void>;
  getStatus(): Promise<{ status: NfcAvailability }>;
  readTag(): Promise<NativeNfcTag>;
  writeNdefText(payload: string): Promise<WrittenNfcTag>;
  writeNdefTextToTag(
    payload: string,
    expectedUid: string,
    remainingMs: number,
  ): Promise<WrittenNfcTag>;
  cancel(): void;
}
export async function copyNfcIdentifier(value: string): Promise<void> {
  try {
    await module().copyIdentifier(value);
  } catch (error) {
    rethrowNative(error);
  }
}

function module(): WmsNfcModule {
  const native = NativeModules.WmsNfc as WmsNfcModule | undefined;
  if (native === undefined) {
    throw new AppError({
      kind: 'config',
      code: 'NFC_MODULE_UNAVAILABLE',
      message: 'Bản cài này chưa có mô-đun NFC. Cập nhật ứng dụng rồi thử lại.',
    });
  }
  return native;
}

function rethrowNative(error: unknown): never {
  if (error instanceof AppError) throw error;
  const value = error as { message?: unknown; code?: unknown } | undefined;
  throw new AppError({
    kind: 'unknown',
    code: typeof value?.code === 'string' ? value.code : undefined,
    message:
      typeof value?.message === 'string'
        ? value.message
        : 'Không thể dùng NFC trên thiết bị này.',
    cause: error,
  });
}

export async function getNfcAvailability(): Promise<NfcAvailability> {
  try {
    return (await module().getStatus()).status;
  } catch (error) {
    return rethrowNative(error);
  }
}

export async function readNfcTag(): Promise<NativeNfcTag> {
  try {
    const value = await module().readTag();
    if (!value || typeof value.hardwareUid !== 'string' || !value.hardwareUid.trim())
      throw new AppError({ kind: 'config', code: 'NFC_UID_UNAVAILABLE', message: 'Chưa đọc được UID thật của thẻ.' });
    if (value.rawCode !== undefined && typeof value.rawCode !== 'string')
      throw new AppError({ kind: 'config', code: 'NFC_TAG_CONTENT_UNVERIFIED', message: 'Dữ liệu NDEF chưa được xác minh.' });
    const populated = value.hasNdefData === true ||
      value.ndefEvidence === 'NONEMPTY_NDEF' || (value.rawCode ?? '').length > 0;
    const empty = value.ndefEvidence === 'EMPTY_NDEF' && value.hasNdefData === false;
    return {
      hardwareUid: value.hardwareUid,
      ...(value.rawCode === undefined ? {} : { rawCode: value.rawCode }),
      ...(value.ndefEvidence === undefined ? {} : { ndefEvidence: value.ndefEvidence }),
      ...(populated ? { hasNdefData: true } : empty ? { hasNdefData: false } : {}),
    };
  } catch (error) {
    return rethrowNative(error);
  }
}

/** Native reader opens when readNfcTag runs; Web overrides to retain user activation. */
export function beginNfcRead(): void {}

/** Check before reservation/WRITING, not after a known unsupported write. */
export async function assertNfcAssignmentWritable(): Promise<void> {
  if (typeof module().writeNdefTextToTag !== 'function')
    throw new AppError({
      kind: 'config',
      code: 'NFC_MODULE_UNAVAILABLE',
      message: 'Cần cập nhật APK có kiểm tra UID trước ghi.',
    });
}

export async function writeNfcText(payload: string): Promise<WrittenNfcTag> {
  try {
    return await module().writeNdefText(payload);
  } catch (error) {
    return rethrowNative(error);
  }
}

export async function writeNfcTextToTag(
  payload: string,
  expectedUid: string,
  remainingMs: number,
): Promise<WrittenNfcTag> {
  try {
    const native = module();
    if (typeof native.writeNdefTextToTag !== 'function') {
      throw new AppError({
        kind: 'config',
        code: 'NFC_MODULE_UNAVAILABLE',
        message: 'Cần cập nhật APK có kiểm tra UID trước ghi.',
      });
    }
    return await native.writeNdefTextToTag(payload, expectedUid, remainingMs);
  } catch (error) {
    return rethrowNative(error);
  }
}

export function cancelNfc(): void {
  try {
    module().cancel();
  } catch {
    // Màn hình đang rời đi; native module không có cũng không còn thao tác chờ để huỷ.
  }
}
