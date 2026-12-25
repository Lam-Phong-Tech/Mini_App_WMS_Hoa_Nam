import {AppError} from '../errors/AppError';
import type {ScanSource} from './scanPayload';

/** A device observation, never a substitute for a server timestamp or actor. */
export interface LookupScanObservation {
  inputMethod: 'CAMERA' | 'IMAGE' | 'MANUAL';
  codeType: 'QR' | 'BARCODE' | null;
  startedAt: string;
  observedAt: string;
  clockSource: 'DEVICE_WALL_CLOCK';
}

export function lookupScanObservation(
  startedAtMs: number,
  source: ScanSource,
  fromImage: boolean,
  observedAtMs = Date.now(),
  observedFormat?: string,
): LookupScanObservation {
  if (![startedAtMs,observedAtMs].every(Number.isSafeInteger) ||
      observedAtMs < startedAtMs ||
      ![startedAtMs,observedAtMs].every(v => Number.isFinite(new Date(v).getTime()))) {
    throw new AppError({kind:'config',code:'LOOKUP_DEVICE_CLOCK_CHANGED',
      message:'Giờ thiết bị đã thay đổi. Mở lại màn quét để ghi nhận thời gian chính xác.'});
  }
  return {
    inputMethod: fromImage ? 'IMAGE' : source === 'MANUAL' ? 'MANUAL' : 'CAMERA',
    codeType: source === 'MANUAL' ? null : lookupCodeType(observedFormat),
    startedAt: new Date(startedAtMs).toISOString(),
    observedAt: new Date(observedAtMs).toISOString(),
    clockSource: 'DEVICE_WALL_CLOCK',
  };
}

function lookupCodeType(value?: string): 'QR' | 'BARCODE' | null {
  const format=value?.toUpperCase().replace(/[^A-Z0-9]/g,'');
  if (format==='QR'||format==='QRCODE') return 'QR';
  return format&&['CODE128','CODE39','CODE93','EAN13','EAN8','UPCA','UPCE'].includes(format)?'BARCODE':null;
}
