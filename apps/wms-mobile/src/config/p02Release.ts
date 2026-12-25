/** DEV read candidate after health/ancestry checks; BA/production remain pending. */
import { getCurrentEnvironment } from './env';
import { captureSessionScope, isSessionScopeCurrent } from '../auth/session';
import { AppError } from '../errors/AppError';
import { wmsFetch } from '../api/wmsFetch';
import { DEV_RUNTIME_POLICY } from './runtimePolicy';
import { readRuntimeIdentity, ReadRuntimeIdentityError } from './readRuntimeIdentity';
export const P02_CONTRACT = 'mini-app-p02-v2';
export const P02_SOURCE_COMMIT = '701e93522010664e623f18605d79d59ae6316c37';
export const P02_RELEASE = Object.freeze({
  status: 'IMPLEMENTED_PENDING_BA_AND_LIVE_TEST',
  devSummaryEnabled: true,
  runtimePolicy: DEV_RUNTIME_POLICY,
  // Historical evidence only; a compatible deployment need not have this SHA.
  runtimeSha: '49bceda27ebc6a2de83d43342f8216860b3d708a',
  productionEnabled: false,
});
export function p02DevReadEnabled() {
  const e = getCurrentEnvironment();
  return (
    P02_RELEASE.devSummaryEnabled &&
    e.name === 'dev-test' &&
    e.expectedTier === 'dev-test' &&
    e.apiBaseUrl === 'https://khohoanamdev.lptech.info.vn'
  );
}
export async function verifyP02Runtime(fetchImpl: typeof fetch = wmsFetch, signal?: AbortSignal) {
  if (!p02DevReadEnabled())
    throw new AppError({
      kind: 'blocked_by_gate',
      code: 'P02_DEV_CLOSED',
      message: 'KPI P02 chưa mở trong môi trường này.',
    });
  const owner = captureSessionScope();
  try {
    await readRuntimeIdentity({ origin: getCurrentEnvironment().apiBaseUrl,
      tier: 'dev-test', policy: DEV_RUNTIME_POLICY, fetchImpl, signal, scopeGeneration: owner.generation,
      load: async sharedSignal => {
        const response = await fetchImpl(getCurrentEnvironment().apiBaseUrl + '/api/v1/health', {
          headers: { Accept: 'application/json', 'X-WMS-Client-Tier': 'dev-test' }, signal: sharedSignal,
        });
        const body = await response.json();
        return { accepted: response.ok && !response.redirected, sha: body?.data?.build?.sha,
          tier: response.headers.get('X-WMS-Deployment-Tier') };
      } });
    if (!isSessionScopeCurrent(owner))
      throw new AppError({ kind: 'cancelled', message: 'Phiên đã thay đổi.' });
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof ReadRuntimeIdentityError && error.reason === 'cancelled')
      throw new AppError({ kind: 'cancelled', message: 'Yêu cầu đã bị hủy.' });
    if (error instanceof ReadRuntimeIdentityError && error.reason === 'mismatch')
      throw new AppError({
        kind: 'blocked_by_gate',
        code: 'P02_RUNTIME_MISMATCH',
        message: 'Không xác minh được định danh môi trường DEV/TEST cho KPI P02.',
      });
    if (error instanceof ReadRuntimeIdentityError && error.originalCause instanceof AppError) throw error.originalCause;
    throw new AppError({
      kind: 'blocked_by_gate',
      code: 'P02_RUNTIME_UNAVAILABLE',
      message: 'Chưa xác minh được bản DEV cho KPI.',
    });
  }
}
