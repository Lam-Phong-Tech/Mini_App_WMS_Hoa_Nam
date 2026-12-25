/** Sao chép mã theo thao tác của người dùng. */
import { NativeModules } from 'react-native';
import { AppError } from '../errors/AppError';

export async function copyIdentifier(value: string): Promise<void> {
  const native = NativeModules.WmsClipboard as
    | { copyIdentifier(text: string): Promise<void> }
    | undefined;
  try {
    if (!native) throw new Error('CLIPBOARD_MODULE_UNAVAILABLE');
    await native.copyIdentifier(value);
  } catch (error) {
    throw new AppError({
      kind: 'unknown',
      code: 'CLIPBOARD_UNAVAILABLE',
      message: 'Không thể sao chép mã.',
      cause: error,
    });
  }
}
