import { AppError } from '../../../errors/AppError';
import {
  decodeRegistration,
  deliveryRecord,
  deliveryUuid,
  recordedInstant,
} from './parse';
import {
  DELIVERY_CONTRACT,
  type DeliveryRuntimeIdentity,
  type DeliveryService,
  type InstallationIdentity,
  type NativeDeliveryDiagnostic,
  type PushPlatform,
  type NotificationPreferenceScope,
} from './types';

export const ANDROID_CANARY_CONTRACT =
  'notification-delivery-android-canary-v1';
export const NATIVE_DIAGNOSTIC_LOG_PREFIX = 'HN_FCM_CANARY_DIAGNOSTIC_V1 ';
export const NATIVE_DIAGNOSTIC_FAILURE_LOG_PREFIX = 'HN_FCM_DIAGNOSTIC_FAILURE_V1 ';

function invalid(requestId?: unknown, status?: number): never {
  throw new AppError({
    kind: 'parse',
    code: 'NOTIFICATION_DIAGNOSTIC_INVALID',
    message: 'Chưa xác minh được chẩn đoán của đúng thiết bị và phiên này.',
    requestId: deliveryUuid(requestId) ? requestId as string : undefined,
    status,
  });
}

/** Construct an allowlist, never export the raw API response or request identity. */
export function nativeDiagnosticReport(
  response: {
    data: unknown;
    etag: string | undefined;
    meta: Record<string, unknown>;
    status: number;
    runtime: DeliveryRuntimeIdentity | void;
  },
  identity: InstallationIdentity,
  owner: { userId?: string; authSessionId?: string },
): NativeDeliveryDiagnostic {
  const data = deliveryRecord(response.data),
    diagnostic = deliveryRecord(data.canary_diagnostic);
  const registration = decodeRegistration(data, response.etag),
    runtime = response.runtime,
    meta = response.meta;
  if (
    response.status !== 200 ||
    !runtime ||
    runtime.tier !== 'dev-test' ||
    runtime.origin !== 'https://khohoanamdev.lptech.info.vn' ||
    !/^[a-f0-9]{40}$/i.test(runtime.sha) ||
    !deliveryUuid(meta.request_id) ||
    !recordedInstant(meta.timestamp) ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(
      meta.timestamp,
    ) ||
    !owner.userId ||
    !owner.authSessionId ||
    diagnostic.actor_id !== owner.userId ||
    diagnostic.auth_session_id !== owner.authSessionId ||
    diagnostic.installation_id !== identity.installationId ||
    diagnostic.contract !== ANDROID_CANARY_CONTRACT ||
    typeof diagnostic.proof_fingerprint !== 'string' ||
    !/^[a-f0-9]{64}$/.test(diagnostic.proof_fingerprint) ||
    diagnostic.proof_status !==
      (registration.exists
        ? 'SERVER_PROOF_VERIFIED'
        : 'UNBOUND_CLIENT_PROPOSED') ||
    diagnostic.hardware_attestation !== 'NOT_PROVIDED' ||
    typeof diagnostic.canary_active !== 'boolean' ||
    diagnostic.diagnostic_only !== true ||
    diagnostic.max_window_seconds !== 1200
  )
    invalid(meta.request_id, response.status);
  if (registration.ownership === 'OTHER_SESSION')
    throw new AppError({
      kind: 'blocked_by_gate',
      code: 'NOTIFICATION_DIAGNOSTIC_OTHER_SESSION',
      status: response.status,
      requestId: meta.request_id as string,
      message: 'Đăng ký thông báo thuộc phiên đăng nhập khác.',
    });
  return {
    schema: 'hn-fcm-native-diagnostic-v1',
    contract: DELIVERY_CONTRACT,
    http_status: 200,
    request_id: meta.request_id,
    timestamp: meta.timestamp,
    runtime: { sha: runtime.sha, tier: runtime.tier, origin: runtime.origin },
    installation_id: identity.installationId,
    registration_id: registration.registrationId,
    binding_version: registration.bindingVersion,
    etag: response.etag!,
    ownership: registration.ownership,
    active: registration.active,
    canary_diagnostic: {
      contract: ANDROID_CANARY_CONTRACT,
      actor_id: owner.userId,
      auth_session_id: owner.authSessionId,
      installation_id: identity.installationId,
      proof_fingerprint: diagnostic.proof_fingerprint,
      proof_status:
        diagnostic.proof_status as NativeDeliveryDiagnostic['canary_diagnostic']['proof_status'],
      hardware_attestation: 'NOT_PROVIDED',
      canary_active: diagnostic.canary_active,
      diagnostic_only: true,
      max_window_seconds: 1200,
    },
  };
}

const diagnosticErrorCodes = new Set([
  'NOTIFICATION_DIAGNOSTIC_INVALID', 'NOTIFICATION_DIAGNOSTIC_OTHER_SESSION',
  'NOTIFICATION_CANARY_DIAGNOSTIC_DENIED', 'NOTIFICATION_INSTALLATION_PROOF_REQUIRED',
  'NOTIFICATION_DELIVERY_STALE_SCOPE', 'NOTIFICATION_DELIVERY_NOT_READY',
  'NOTIFICATION_DELIVERY_INVALID_RESPONSE', 'AUTH_SESSION_REQUIRED',
  'AUTH_SESSION_REPLACED', 'AUTH_SESSION_EXPIRED', 'RESOURCE_NOT_FOUND',
  'ENVIRONMENT_MISMATCH', 'UNAUTHENTICATED',
]);
export function nativeDiagnosticFailureReport(error: unknown) {
  const value = error instanceof AppError ? error : undefined;
  const status = value?.status;
  const requestId = value?.requestId;
  return {
    schema: 'hn-fcm-native-diagnostic-failure-v1' as const,
    kind: value?.kind ?? 'unknown',
    code: value?.code && diagnosticErrorCodes.has(value.code) ? value.code : 'UNCLASSIFIED_ERROR',
    ...(typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599
      ? { http_status: status } : {}),
    ...(deliveryUuid(requestId) ? { request_id: requestId as string } : {}),
  };
}
export function nativeDiagnosticFailureMessage(report: ReturnType<typeof nativeDiagnosticFailureReport>): string {
  const message = report.code === 'NOTIFICATION_DIAGNOSTIC_OTHER_SESSION'
    ? 'Đăng ký thông báo thuộc phiên đăng nhập khác. Cần đăng ký cho phiên hiện tại.'
    : report.code === 'NOTIFICATION_DIAGNOSTIC_INVALID' || report.code === 'NOTIFICATION_DELIVERY_INVALID_RESPONSE'
      ? 'Dữ liệu chẩn đoán chưa khớp hợp đồng máy chủ.'
      : 'Chưa xác minh được chẩn đoán thông báo.';
  return message + ' Mã lỗi: ' + report.code +
    (report.request_id ? ' · Request-ID ' + report.request_id : '');
}

/** Explicit OFF action. Identity can be local; this never asks permission or registers. */
export async function collectNativeDiagnostic(
  platform: PushPlatform,
  service: DeliveryService,
  isCurrent: () => boolean,
  owner?: NotificationPreferenceScope,
): Promise<NativeDeliveryDiagnostic | undefined> {
  if (platform.platform !== 'ANDROID' || !service.diagnose)
    throw new AppError({
      kind: 'config',
      message: 'Chẩn đoán này chỉ dành cho ứng dụng Android DEV/TEST.',
    });
  if (!isCurrent()) return;
  const identity = await platform.identity();
  if (!isCurrent()) return;
  const report = await service.diagnose(identity);
  if (!isCurrent()) return;
  if (owner && platform.readPreference) {
    const preference = await platform.readPreference(owner);
    if (!isCurrent()) return;
    const permission = await platform.support();
    if (!isCurrent()) return;
    const marker = await platform.getBinding();
    if (!isCurrent()) return;
    return {
      ...report,
      client_settings: {
        preference_enabled: preference.enabled,
        preference_active: preference.active,
        preference_revision: preference.revision,
        system_permission: permission,
        channel_id: preference.channelId ?? null,
        channel_importance: preference.channelImportance ?? null,
        local_binding_matches_server: marker?.registrationId === report.registration_id && marker?.bindingVersion === report.binding_version,
      },
    };
  }
  return report;
}
