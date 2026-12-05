import { NativeModules, Platform } from 'react-native';
import { AppError } from '../errors/AppError';
import { sha256Bytes } from '../services/wms/loginPow';

const UUID4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TOKEN = /^n1\.[A-Za-z0-9_-]{43}$/;
const HASH = /^[0-9a-f]{64}$/;
export const NATIVE_DEVICE_TRUST_CONTRACT = 'native-device-trust-v1';
export interface NativeDeviceTrustRecord {
  contract: typeof NATIVE_DEVICE_TRUST_CONTRACT;
  account_key: string;
  user_id: string;
  client_device_id: string;
  installation_id: string;
  token: string;
  expires_at: string;
}
interface SecureDeviceModule {
  getDeviceIdentity(): Promise<string>;
  getDeviceTrust(accountKey: string): Promise<string | null>;
  setDeviceTrust(accountKey: string, value: string): Promise<void>;
  clearDeviceTrust(accountKey: string): Promise<void>;
}
const native = () => Platform.OS === 'ios' || Platform.OS === 'android';
function bridge(): SecureDeviceModule {
  const value = NativeModules.WmsSecureSession as
    | SecureDeviceModule
    | undefined;
  if (
    !value ||
    [
      'getDeviceIdentity',
      'getDeviceTrust',
      'setDeviceTrust',
      'clearDeviceTrust',
    ].some(k => typeof value[k as keyof SecureDeviceModule] !== 'function')
  )
    throw new AppError({
      kind: 'config',
      code: 'SECURE_DEVICE_MODULE_UNAVAILABLE',
      message:
        'Bản cài thiếu kho xác minh thiết bị. Cập nhật ứng dụng để đăng nhập.',
    });
  return value;
}
export function nativeTrustAccountKey(email: string): string {
  // PHP strtolower semantics for the email index; never persist the email itself.
  const normalized = email.trim().replace(/[A-Z]/g, c => c.toLowerCase());
  return Array.from(sha256Bytes(normalized), b =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}
function readRecord(value: unknown): NativeDeviceTrustRecord | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined;
  const r = value as NativeDeviceTrustRecord;
  return r.contract === NATIVE_DEVICE_TRUST_CONTRACT &&
    HASH.test(r.account_key) &&
    UUID.test(r.user_id) &&
    UUID4.test(r.client_device_id) &&
    UUID.test(r.installation_id) &&
    TOKEN.test(r.token) &&
    typeof r.expires_at === 'string' &&
    /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(r.expires_at) &&
    Number.isFinite(Date.parse(r.expires_at))
    ? {
        contract: r.contract,
        account_key: r.account_key,
        user_id: r.user_id,
        client_device_id: r.client_device_id,
        installation_id: r.installation_id,
        token: r.token,
        expires_at: r.expires_at,
      }
    : undefined;
}
export async function nativeAuthHeaders(
  email?: string,
): Promise<Record<string, string>> {
  if (!native()) return {};
  const module = bridge(),
    id = (await module.getDeviceIdentity()).toLowerCase();
  if (!UUID4.test(id))
    throw new AppError({
      kind: 'config',
      code: 'DEVICE_IDENTITY_INVALID',
      message: 'Không đọc được định danh thiết bị bảo mật.',
    });
  const headers: Record<string, string> = {
    'X-WMS-Token-Transport': 'body',
    'X-Device-Id': id,
    'X-Client-Platform': Platform.OS.toUpperCase(),
    'X-Client-Type': 'app',
    'X-Device-Label': Platform.OS === 'ios' ? 'Hoa Nam iOS' : 'Hoa Nam Android',
  };
  if (email !== undefined) {
    const key = nativeTrustAccountKey(email),
      encoded = await module.getDeviceTrust(key);
    if (encoded) {
      let record: NativeDeviceTrustRecord | undefined;
      try {
        record = readRecord(JSON.parse(encoded));
      } catch {}
      if (
        record &&
        record.account_key === key &&
        record.client_device_id === id
      )
        headers['X-WMS-Device-Trust'] = record.token;
      else await module.clearDeviceTrust(key);
    }
  }
  return headers;
}
/** Validate owner and installation before accepting an optional server-issued credential. */
export async function nativeTrustFromAuthResponse(
  raw: unknown,
  userId: string | undefined,
): Promise<NativeDeviceTrustRecord | undefined> {
  const data = (raw as { data?: Record<string, unknown> } | null)?.data;
  if (!data || data.native_device_trust === undefined) return undefined;
  const record = readRecord(data.native_device_trust),
    user = data.user as { email?: unknown } | undefined;
  if (
    !native() ||
    !record ||
    record.user_id !== userId ||
    typeof user?.email !== 'string' ||
    record.account_key !== nativeTrustAccountKey(user.email) ||
    record.client_device_id !==
      (await bridge().getDeviceIdentity()).toLowerCase()
  )
    throw new AppError({
      kind: 'parse',
      code: 'NATIVE_DEVICE_TRUST_CONTRACT_INVALID',
      message: 'Phản hồi xác minh thiết bị không khớp tài khoản hoặc thiết bị.',
    });
  return record;
}
let trustQueue: Promise<void> = Promise.resolve();
/** Optional remember-device persistence; it never writes the public session/MMKV. */
export function saveNativeDeviceTrust(
  record: NativeDeviceTrustRecord,
  ownsSession: () => boolean,
): Promise<void> {
  const work = async () => {
    if (ownsSession())
      await bridge().setDeviceTrust(record.account_key, JSON.stringify(record));
  };
  const next = trustQueue.then(work, work);
  trustQueue = next.catch(() => undefined);
  return next;
}
