import { AppError } from '../errors/AppError';

export async function copyIdentifier(value: string): Promise<void> {
  if (!globalThis.navigator?.clipboard)
    throw new AppError({ kind: 'config', message: 'Không thể sao chép mã.' });
  await globalThis.navigator.clipboard.writeText(value);
}
