import { AppError } from '../src/errors/AppError';
import { nativeDiagnosticFailureReport, nativeDiagnosticFailureMessage } from '../src/features/notifications/delivery/diagnostic';

const rid = '70707070-7070-4707-8707-000000000009';
test('failed diagnostic exports only allowlisted status/code/request ID and no private error data', () => {
  const error = new AppError({ kind: 'http', status: 403, code: 'NOTIFICATION_INSTALLATION_PROOF_REQUIRED', requestId: rid,
    message: 'PRIVATE_MESSAGE', route: '/private/PRIVATE_ROUTE?proof=PRIVATE_PROOF', cause: { token: 'PRIVATE_TOKEN' } });
  const report = nativeDiagnosticFailureReport(error);
  expect(report).toEqual({ schema: 'hn-fcm-native-diagnostic-failure-v1', kind: 'http', code: error.code, http_status: 403, request_id: rid });
  expect(JSON.stringify(report)).not.toContain('PRIVATE_');
  expect(nativeDiagnosticFailureMessage(report)).toContain(rid);
});
test('a verified foreign-session binding is reported without becoming a successful diagnostic', () => {
  const report = nativeDiagnosticFailureReport(new AppError({ kind: 'blocked_by_gate', status: 200,
    code: 'NOTIFICATION_DIAGNOSTIC_OTHER_SESSION', requestId: rid, message: 'PRIVATE_MESSAGE' }));
  expect(report.code).toBe('NOTIFICATION_DIAGNOSTIC_OTHER_SESSION');
  expect(nativeDiagnosticFailureMessage(report)).toContain('phiên đăng nhập khác');
  expect(nativeDiagnosticFailureMessage(report)).toContain(rid);
});
test('unknown errors and untrusted diagnostic fields cannot leak into a support report', () => {
  const report = nativeDiagnosticFailureReport(new AppError({ kind: 'unknown', status: 900,
    code: 'PRIVATE_SECRET', requestId: 'PRIVATE_ID', message: 'PRIVATE_MESSAGE' }));
  expect(report).toEqual({ schema: 'hn-fcm-native-diagnostic-failure-v1', kind: 'unknown', code: 'UNCLASSIFIED_ERROR' });
  expect(JSON.stringify(report)).not.toContain('PRIVATE_');
  expect(nativeDiagnosticFailureReport({ token: 'PRIVATE_TOKEN' })).toEqual(report);
});
