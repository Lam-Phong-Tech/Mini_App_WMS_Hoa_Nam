/** Isolated login/OTP audit. All identities, credentials and replies are synthetic. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text as NativeText, TextInput} from 'react-native';
import {AppProviders} from '../src/app/App';
import {LoginScreen} from '../src/features/auth/LoginScreen';
import {LoginOtpScreen} from '../src/features/auth/LoginOtpScreen';
import {SixDigitOtpInput} from '../src/features/auth/SixDigitOtpInput';
import {Button} from '../src/ui/Button';
import {AppError} from '../src/errors/AppError';
import {
  DEVICE_RESEND_PATH, DEVICE_VERIFY_PATH, LOGIN_PATH,
  STEP_UP_VERIFY_PATH, login, resendDeviceOtp, verifyDeviceOtp, verifyStepUp,
} from '../src/services/wms/auth';
import {clearSession, getSession, persistSession} from '../src/auth/session';
import {clearSecureRefreshToken, readSecureRefreshToken} from '../src/auth/secureRefreshToken';
import {recordServerTime, resetServerClock} from '../src/auth/serverClock';
import {
  createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting,
} from '../src/storage/storage';

const actor = 'install-audit-actor';
const family = 'install-audit-new-family';
const warehouse = '11111111-1111-4111-8111-111111111111';
const otpFixture = '123456';
const journalSeed = {
  'work-shift.start.pending': '{"outcome":"UNKNOWN","key":"original-start","body":{"warehouse_id":"original-warehouse"}}',
  'shift.end.check-only:original-family': '{"outcome":"UNKNOWN","key":"original-end"}',
  'business.UNKNOWN': '{"key":"original-business","body":{"quantity":2}}',
  'draft:upgrade-retained': '{"lines":[{"quantity":3}],"revision":7}',
};
function authenticated(owner = actor, authFamily = family) {
  return {success: true, data: {
    access_token: 'synthetic-access-' + authFamily,
    refresh_token: 'synthetic-refresh-' + authFamily,
    token_type: 'bearer', expires_in: 3600,
    user: {id: owner, auth_session_id: authFamily, active_warehouse_id: warehouse,
      name: 'Fixture employee'},
  }};
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: Error) => void;
  const promise = new Promise<T>((yes, no) => {resolve = yes; reject = no;});
  return {promise, resolve, reject};
}
let tree: Renderer.ReactTestRenderer | undefined;
beforeEach(async () => {
  jest.useFakeTimers({now: Date.UTC(2026, 10, 23, 2)});
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  await clearSecureRefreshToken();
  resetServerClock();
  Object.entries(journalSeed).forEach(([key, value]) => getAppStorage().setString(key, value));
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  clearSession();
  await clearSecureRefreshToken();
  resetServerClock();
  jest.clearAllTimers();
  jest.useRealTimers();
});
function expectJournalsUnchanged() {
  Object.entries(journalSeed).forEach(([key, value]) =>
    expect(getAppStorage().getString(key)).toBe(value));
}
async function seedUpgrade() {
  await persistSession({accessToken: 'synthetic-old-access', refreshToken: 'synthetic-old-refresh',
    userId: 'old-upgrade-actor', authSessionId: 'old-upgrade-family',
    activeWarehouseId: '22222222-2222-4222-8222-222222222222'});
}
async function mountLogin(options: {
  expiresIn?: number;
  resendResult?: {resent: boolean; expires_in: number; message?: string};
  resendPending?: ReturnType<typeof deferred<unknown>>;
} = {}) {
  const verification = deferred<unknown>();
  const paths: string[] = [];
  const post = async (path: string, _body: unknown) => {
    paths.push(path);
    if (path === LOGIN_PATH) return {success: true, data: {
      device_verification_required: true, device_token: 'synthetic-device-challenge',
      masked_email: 'f***@example.test', expires_in: options.expiresIn ?? 2,
    }};
    if (path === DEVICE_VERIFY_PATH) return verification.promise;
    if (path === DEVICE_RESEND_PATH)
      return options.resendPending ? options.resendPending.promise
        : {success: true, data: options.resendResult ?? {resent: true, expires_in: 300}};
    throw new Error('Unexpected isolated auth route');
  };
  const successOwners: Array<string | undefined> = [];
  const onSuccess = jest.fn(() => {successOwners.push(getSession()?.authSessionId);});
  await act(async () => {
    tree = Renderer.create(<AppProviders><LoginScreen
      loginFn={credentials => login(credentials, {post})}
      verifyDeviceOtpFn={input => verifyDeviceOtp(input, {post})}
      resendDeviceOtpFn={token => resendDeviceOtp(token, {post})}
      onSuccess={onSuccess}
    /></AppProviders>);
  });
  const inputs = tree!.root.findAllByType(TextInput);
  await act(async () => {
    inputs[0]!.props.onChangeText('fixture@example.test');
    inputs[1]!.props.onChangeText('synthetic-password-only');
  });
  await act(async () => action('Đăng nhập').props.onPress());
  expect(tree!.root.findAllByType(LoginOtpScreen)).toHaveLength(1);
  return {verification, paths, onSuccess, successOwners};
}
const action = (label: string) => tree!.root.findAllByType(Button)
  .find(node => node.props.label === label)!;
const advance = async (ms: number) => {await act(async () => {jest.advanceTimersByTime(ms);});};
async function enterCode() {
  await act(async () => tree!.root.findByType(SixDigitOtpInput).props.onChangeText(otpFixture));
}
function renderedText() {
  return tree!.root.findAllByType(NativeText)
    .map(node => typeof node.props.children === 'string' ? node.props.children : '').join('\n');
}

test.each(['fresh', 'upgrade'] as const)(
  '%s untrusted-device completion publishes the new identity before success without adopting old work',
  async install => {
    if (install === 'upgrade') await seedUpgrade();
    const before = getSession();
    const v = await mountLogin();
    expect(getSession()).toBe(before);
    expect(v.onSuccess).not.toHaveBeenCalled();
    expectJournalsUnchanged();
    await enterCode();
    await act(async () => action('Xác nhận OTP').props.onPress());
    expect(getSession()).toBe(before);
    await act(async () => v.verification.resolve(authenticated()));
    expect(v.onSuccess).toHaveBeenCalledTimes(1);
    expect(v.successOwners).toEqual([family]);
    expect(getSession()).toMatchObject({userId: actor, authSessionId: family, activeWarehouseId: warehouse});
    expect(await readSecureRefreshToken()).toBe('synthetic-refresh-' + family);
    const publicSession = getAppStorage().getObject<Record<string, unknown>>('auth.session');
    expect(publicSession).toMatchObject({userId: actor, authSessionId: family, activeWarehouseId: warehouse});
    expect(publicSession).not.toHaveProperty('refreshToken');
    expect(v.paths).toEqual([LOGIN_PATH, DEVICE_VERIFY_PATH]);
    expectJournalsUnchanged();
  },
);

test('expired OTP rejection leaves the upgrade owner and original journals intact', async () => {
  await seedUpgrade();
  const before = getSession();
  const v = await mountLogin();
  await enterCode();
  await act(async () => action('Xác nhận OTP').props.onPress());
  await act(async () => v.verification.reject(new AppError({
    kind: 'http', status: 422, code: 'DEVICE_TOKEN_EXPIRED', message: 'Fixture challenge expired',
  })));
  expect(action('Quay lại đăng nhập')).toBeDefined();
  expect(getSession()).toBe(before);
  expect(await readSecureRefreshToken()).toBe('synthetic-old-refresh');
  expect(v.onSuccess).not.toHaveBeenCalled();
  expectJournalsUnchanged();
});

test('OTP single-flight blocks a second verify and resend within the same event turn', async () => {
  const v = await mountLogin();
  await enterCode();
  const verify = action('Xác nhận OTP').props.onPress;
  const resend = action('Gửi lại mã OTP').props.onPress;
  await act(async () => {verify(); verify(); resend();});
  expect(v.paths).toEqual([LOGIN_PATH, DEVICE_VERIFY_PATH]);
  expect(v.onSuccess).not.toHaveBeenCalled();
  expectJournalsUnchanged();
});

test('expiry during pending verification must not expose an enabled Back that lets a late login replace the form', async () => {
  const v = await mountLogin({expiresIn: 1});
  await enterCode();
  await act(async () => action('Xác nhận OTP').props.onPress());
  await advance(1000);
  const back = action('Quay lại đăng nhập');
  const wasEnabled = !back.props.disabled && !back.props.loading;
  if (wasEnabled) await act(async () => back.props.onPress());
  const leftOtp = tree!.root.findAllByType(LoginOtpScreen).length === 0;
  await act(async () => v.verification.resolve(authenticated()));
  expectJournalsUnchanged();
  // Preserve completion of the already dispatched auth without leaving its UI.
  expect({backEnabledWhilePending: wasEnabled, leftOtp,
    sessionPublishedAfterLeaving: leftOtp && getSession()?.authSessionId === family})
    .toEqual({backEnabledWhilePending: false, leftOtp: false, sessionPublishedAfterLeaving: false});
  expect(v.onSuccess).toHaveBeenCalledTimes(1);
  expect(getSession()?.authSessionId).toBe(family);
});

test('a suspended OTP timer must recheck the real deadline before dispatching verification', async () => {
  const v = await mountLogin({expiresIn: 1});
  await enterCode();
  // Model a paused JS interval and a tap before its first resumed tick.
  jest.setSystemTime(Date.now() + 2000);
  await act(async () => action('Xác nhận OTP').props.onPress());
  expect(v.paths).toEqual([LOGIN_PATH]);
  expect(v.onSuccess).not.toHaveBeenCalled();
  expectJournalsUnchanged();
});

test('resent:false must not announce a new OTP or extend the challenge lifetime', async () => {
  const v = await mountLogin({expiresIn: 1, resendResult: {resent: false, expires_in: 300}});
  await act(async () => action('Gửi lại mã OTP').props.onPress());
  const announcedSent = renderedText().includes('Đã gửi lại mã OTP mới');
  await advance(1000);
  const expiredAtOriginalDeadline = !!action('Quay lại đăng nhập');
  expect(v.paths).toEqual([LOGIN_PATH, DEVICE_RESEND_PATH]);
  expect(v.onSuccess).not.toHaveBeenCalled();
  expectJournalsUnchanged();
  expect({announcedSent, expiredAtOriginalDeadline})
    .toEqual({announcedSent: false, expiredAtOriginalDeadline: true});
});

test('an unmounted OTP completion cannot overwrite a later explicit login family', async () => {
  await seedUpgrade();
  const v = await mountLogin();
  await enterCode();
  await act(async () => action('Xác nhận OTP').props.onPress());
  await act(async () => tree!.unmount());
  tree = undefined;
  await login({email: 'later@example.test', password: 'synthetic-later-password'}, {
    post: async () => authenticated('later-explicit-actor', 'later-explicit-family'),
  });
  const later = getSession();
  await act(async () => v.verification.resolve(authenticated()));
  expect(getSession()).toBe(later);
  expect(getSession()?.authSessionId).toBe('later-explicit-family');
  expect(v.onSuccess).not.toHaveBeenCalled();
  expectJournalsUnchanged();
});

test('expiry during pending resend keeps terminal Back latched until that resend settles', async () => {
  const pending = deferred<unknown>();
  const v = await mountLogin({expiresIn: 1, resendPending: pending});
  await act(async () => action('Gửi lại mã OTP').props.onPress());
  await advance(1000);
  const back = action('Quay lại đăng nhập');
  const disabledWhilePending = back.props.disabled === true;
  // The handler must guard the current latch even if a stale event reaches it.
  await act(async () => back.props.onPress());
  const stayedOnOtp = tree!.root.findAllByType(LoginOtpScreen).length === 1;
  await act(async () => pending.resolve({success: true, data: {resent: false, expires_in: 300}}));
  expect({disabledWhilePending, stayedOnOtp}).toEqual({disabledWhilePending: true, stayedOnOtp: true});
  expect(action('Quay lại đăng nhập').props.disabled).not.toBe(true);
  expect(v.paths).toEqual([LOGIN_PATH, DEVICE_RESEND_PATH]);
  expect(v.onSuccess).not.toHaveBeenCalled();
  expectJournalsUnchanged();
});

test('a Back event captured before verification still obeys the synchronous in-flight latch', async () => {
  const v = await mountLogin();
  await enterCode();
  const verify = action('Xác nhận OTP').props.onPress;
  const back = tree!.root.findAll(node =>
    node.props.accessibilityLabel === 'Đổi tài khoản hoặc quay lại đăng nhập')
    .find(node => typeof node.props.onPress === 'function')!.props.onPress;
  await act(async () => {verify(); back();});
  expect(tree!.root.findAllByType(LoginOtpScreen)).toHaveLength(1);
  expect(v.paths).toEqual([LOGIN_PATH, DEVICE_VERIFY_PATH]);
  expectJournalsUnchanged();
});

test('a suspended timer cannot dispatch resend after the current challenge deadline', async () => {
  const v = await mountLogin({expiresIn: 1});
  jest.setSystemTime(Date.now() + 2000);
  await act(async () => action('Gửi lại mã OTP').props.onPress());
  expect(v.paths).toEqual([LOGIN_PATH]);
  expectJournalsUnchanged();
});

test('OTP dispatch expiry follows the existing server clock when new metadata advances it', async () => {
  const v = await mountLogin({expiresIn: 1});
  await enterCode();
  recordServerTime(new Date(Date.now() + 5000).toISOString());
  await act(async () => action('Xác nhận OTP').props.onPress());
  expect(v.paths).toEqual([LOGIN_PATH]);
  expectJournalsUnchanged();
});

test('resent:false preserves entered OTP and uses safe local feedback', async () => {
  const v = await mountLogin({expiresIn: 300,
    resendResult: {resent: false, expires_in: 300, message: 'Synthetic raw backend detail'}});
  await enterCode();
  await act(async () => action('Gửi lại mã OTP').props.onPress());
  expect(tree!.root.findByType(SixDigitOtpInput).props.value).toBe(otpFixture);
  expect(renderedText()).not.toContain('Đã gửi lại mã OTP mới');
  expect(renderedText()).not.toContain('Synthetic raw backend detail');
  expect(action('Gửi lại mã OTP').props.disabled).toBe(false);
  expect(v.paths).toEqual([LOGIN_PATH, DEVICE_RESEND_PATH]);
  expectJournalsUnchanged();
});

test('MFA step-up also checks current expiry before dispatching a backup code', async () => {
  const paths: string[] = [];
  const onComplete = jest.fn();
  await act(async () => {
    tree = Renderer.create(<AppProviders><LoginOtpScreen
      challenge={{kind: 'step_up', token: 'synthetic-step-challenge', method: 'mfa',
        email: 'fixture@example.test', maskedEmail: '', expiresIn: 1}}
      onBack={() => undefined} onComplete={onComplete}
      verifyStepUpFn={input => verifyStepUp(input, {post: async path => {
        paths.push(path);
        return {success: true, data: {step_up_verified: true, password_attempts_left: 3, expires_in: 300}};
      }})}
    /></AppProviders>);
  });
  await act(async () => tree!.root.findByType(TextInput).props.onChangeText('backup-code'));
  jest.setSystemTime(Date.now() + 2000);
  await act(async () => action('Xác nhận OTP').props.onPress());
  expect(paths).not.toContain(STEP_UP_VERIFY_PATH);
  expect(onComplete).not.toHaveBeenCalled();
  expectJournalsUnchanged();
});
