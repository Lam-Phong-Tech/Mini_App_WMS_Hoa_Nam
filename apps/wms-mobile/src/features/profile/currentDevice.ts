import { Platform } from 'react-native';
import { APP_VERSION } from '../../api/userAgent';
import {
  readCurrentBrowserDevice,
  lookupDeviceMarketingName,
  type CurrentBrowserDevice,
} from './currentBrowserDevice';

interface DeviceRuntime {
  readonly OS: string;
  readonly constants?: unknown;
}
type BrowserDeviceSource = Parameters<typeof readCurrentBrowserDevice>[0];

/** Local display data for the verified current session only. No device IDs,
 * permissions, HTTP calls or metadata about another login are collected. */
export async function readCurrentDevice(
  runtime: DeviceRuntime = Platform,
  browser?: BrowserDeviceSource,
): Promise<CurrentBrowserDevice> {
  if (runtime.OS === 'android') {
    const constants = runtime.constants as
      | { Model?: unknown; Release?: unknown }
      | undefined;
    const rawModel = constants?.Model;
    const model =
      typeof rawModel === 'string' &&
      /^[A-Za-z0-9 _().-]{2,100}$/.test(rawModel.trim())
        ? rawModel.trim()
        : undefined;
    const rawRelease = constants?.Release;
    const release =
      typeof rawRelease === 'string' && /^\d+(?:\.\d+){0,3}$/.test(rawRelease)
        ? rawRelease
        : undefined;
    return {
      model,
      marketingName: model ? await lookupDeviceMarketingName(model) : undefined,
      os: release ? `Android ${release}` : 'Android',
      app: `Quản lý kho ${APP_VERSION} (Android)`,
    };
  }
  if (runtime.OS === 'web') {
    const source =
      browser ??
      (typeof navigator === 'undefined'
        ? {}
        : (navigator as unknown as BrowserDeviceSource));
    return {
      ...(await readCurrentBrowserDevice(source)),
      app: `Quản lý kho ${APP_VERSION} (Web)`,
    };
  }
  return {};
}
