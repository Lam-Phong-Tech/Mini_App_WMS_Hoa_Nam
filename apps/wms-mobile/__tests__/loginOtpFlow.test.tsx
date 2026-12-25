import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { TextInput } from 'react-native';

import { AppProviders } from '../src/app/App';
import { createApiClient, isGateExemptAuthPath } from '../src/api/client';
import { ENVIRONMENTS } from '../src/config/env';
import { clearSession, getSession } from '../src/auth/session';
import { resetServerClock } from '../src/auth/serverClock';
import {
  AppError,
  attachAuthErrorMeta,
  messageForUser,
} from '../src/errors/AppError';
import { LoginOtpScreen } from '../src/features/auth/LoginOtpScreen';
import { LoginScreen } from '../src/features/auth/LoginScreen';
import { SixDigitOtpInput } from '../src/features/auth/SixDigitOtpInput';
import {
  classifyLoginError,
  classifyLoginOtpError,
  DeviceVerificationRequiredError,
  login,
  resendDeviceOtp,
  resendStepUp,
  StepUpRequiredError,
  verifyDeviceOtp,
  verifyStepUp,
} from '../src/services/wms/auth';
import {
  hasLeadingZeroBits,
  sha256Bytes,
  solvePowChallenge,
} from '../src/services/wms/loginPow';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { Button } from '../src/ui/Button';

const environment = {
  ...ENVIRONMENTS['dev-test'],
  wmsGateApproved: false,
} as const;

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  const normalized = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => normalized[name.toLowerCase()] ?? null,
    } as unknown as Headers,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

beforeEach(() => {
  clearSession();
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  resetServerClock();
});

describe('loginPow SHA-256 solver', () => {
  it('solves leading-zero-bits challenge compatible with Laravel hash()', async () => {
    const challenge = {
      challenge_id: 'ch-1',
      nonce: 'abc-nonce',
      difficulty: 8,
      algorithm: 'sha256-leading-zero-bits',
      expires_in: 120,
    };
    const solved = await solvePowChallenge(challenge, { maxSolveMs: 2000 });
    expect(solved).toBeDefined();
    expect(solved?.challenge_id).toBe('ch-1');
    const digest = sha256Bytes(`abc-nonce:${solved!.solution}`);
    expect(hasLeadingZeroBits(digest, 8)).toBe(true);
  });

  it('returns undefined cleanly when difficulty exceeds cap', async () => {
    const solved = await solvePowChallenge({
      challenge_id: 'ch-2',
      nonce: 'abc-nonce',
      difficulty: 30,
    });
    expect(solved).toBeUndefined();
  });
});

describe('BE commit 29a4640d + 4ec401ff auth client and service contracts', () => {
  it('exempts new pre-session auth OTP/PoW paths from write gate cleanly', () => {
    expect(isGateExemptAuthPath('/api/v1/auth/device/verify')).toBe(true);
    expect(isGateExemptAuthPath('/api/v1/auth/device/resend')).toBe(true);
    expect(isGateExemptAuthPath('/api/v1/auth/step-up/verify')).toBe(true);
    expect(isGateExemptAuthPath('/api/v1/auth/step-up/resend')).toBe(true);
    expect(isGateExemptAuthPath('/api/v1/auth/login/pow-challenge')).toBe(true);
    expect(isGateExemptAuthPath('/api/v1/auth/device/verify-extra')).toBe(false);
  });

  it('extracts attempts_left on 422 DEVICE_OTP_INVALID via apiClient', async () => {
    const fetcher = jest.fn(async () =>
      jsonResponse(422, {
        success: false,
        error_code: 'DEVICE_OTP_INVALID',
        message: 'Mã xác minh thiết bị không hợp lệ hoặc đã hết hạn.',
        error: {
          code: 'DEVICE_OTP_INVALID',
          message: 'Mã xác minh thiết bị không hợp lệ hoặc đã hết hạn.',
          details: { attempts_left: 3 },
        },
      }),
    );
    const client = createApiClient({ environment, fetchImpl: fetcher });
    try {
      await client.request({
        path: '/api/v1/auth/device/verify',
        method: 'POST',
        body: { device_token: 'tok', code: '000000' },
      });
      throw new Error('Expected throw');
    } catch (error) {
      const classified = classifyLoginOtpError(error);
      expect(classified.attemptsLeft).toBe(3);
      expect(classified.message).toContain('Còn 3 lần thử');
    }
  });

  it('428 POW_REQUIRED does not show optimistic locking copy in messageForUser', () => {
    const err = new AppError({
      kind: 'http',
      status: 428,
      code: 'POW_REQUIRED',
      message: 'Vui lòng xác minh thiết bị trước khi tiếp tục đăng nhập.',
    });
    const text = messageForUser(err);
    expect(text).toContain('xác minh thiết bị');
    expect(text).not.toContain('Dữ liệu trên WMS đã thay đổi');
  });

  it('preserves 403 ACCESS_DENIED first-login 7-day lock copy from commit 29a4640d', () => {
    const msg =
      'Tài khoản đã bị khoá do không đăng nhập lần đầu trong vòng 7 ngày kể từ khi được cấp. Vui lòng liên hệ quản trị viên để được cấp lại mật khẩu.';
    const err = new AppError({
      kind: 'http',
      status: 403,
      code: 'ACCESS_DENIED',
      message: msg,
    });
    expect(classifyLoginError(err)).toEqual({
      kind: 'blocked',
      message: msg,
    });
  });

  it('login throws DeviceVerificationRequiredError and hides deviceToken from enumeration', async () => {
    const post = jest.fn(async () => ({
      success: true,
      data: {
        device_verification_required: true,
        device_token: 'secret-device-token',
        masked_email: 't***o@example.test',
        expires_in: 300,
      },
    }));
    await expect(
      login({ email: 'thukho@example.test', password: 'secret' }, { post }),
    ).rejects.toMatchObject({
      name: 'DeviceVerificationRequiredError',
      maskedEmail: 't***o@example.test',
      expiresIn: 300,
    });
    try {
      await login({ email: 'thukho@example.test', password: 'secret' }, { post });
    } catch (err) {
      expect(err).toBeInstanceOf(DeviceVerificationRequiredError);
      expect(JSON.stringify(err)).not.toContain('secret-device-token');
    }
  });

  it('login throws StepUpRequiredError with method email or mfa', async () => {
    const post = jest.fn(async () => ({
      success: true,
      data: {
        step_up_required: true,
        step_up_token: 'secret-step-up-token',
        method: 'email',
        masked_email: 'u***1@example.test',
        expires_in: 300,
      },
    }));
    try {
      await login({ email: 'user1@example.test', password: 'secret' }, { post });
      throw new Error('Expected StepUpRequiredError');
    } catch (err) {
      expect(err).toBeInstanceOf(StepUpRequiredError);
      expect((err as StepUpRequiredError).method).toBe('email');
      expect((err as StepUpRequiredError).maskedEmail).toBe('u***1@example.test');
      expect(JSON.stringify(err)).not.toContain('secret-step-up-token');
    }
  });

  it('login solves 428 POW_REQUIRED automatically and retries with pow solution', async () => {
    const post = jest
      .fn()
      .mockImplementationOnce(async () => {
        const err = new AppError({
          kind: 'http',
          status: 428,
          code: 'POW_REQUIRED',
          message: 'Vui lòng xác minh thiết bị trước khi tiếp tục đăng nhập.',
        });
        attachAuthErrorMeta(err, {
          powChallenge: {
            challenge_id: 'pow-123',
            nonce: 'pow-nonce',
            difficulty: 4,
            algorithm: 'sha256-leading-zero-bits',
            expires_in: 120,
          },
        });
        throw err;
      })
      .mockImplementationOnce(async (_path: string, body: unknown) => {
        const b = body as { pow?: { challenge_id: string; solution: number } };
        expect(b.pow?.challenge_id).toBe('pow-123');
        expect(typeof b.pow?.solution).toBe('number');
        return {
          success: true,
          data: {
            access_token: 'pow-access-token',
            refresh_token: 'pow-refresh-token',
            expires_in: 3600,
            user: { id: 'u1', display_name: 'Thu Kho' },
          },
        };
      });

    const session = await login(
      { email: 'pow@example.test', password: 'secret' },
      { post },
    );
    expect(session.accessToken).toBe('pow-access-token');
    expect(getSession()?.accessToken).toBe('pow-access-token');
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('verifyDeviceOtp persists session and resendDeviceOtp returns refreshed ttl', async () => {
    const post = jest
      .fn()
      .mockResolvedValueOnce({
        success: true,
        data: { resent: true, expires_in: 300 },
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          access_token: 'device-access',
          refresh_token: 'device-refresh',
          expires_in: 3600,
          user: { id: 'u2', name: 'Nhan vien A' },
        },
      });

    const resent = await resendDeviceOtp('dev-tok', { post });
    expect(resent).toEqual({ resent: true, expiresIn: 300 });
    expect(post).toHaveBeenCalledWith('/api/v1/auth/device/resend', {
      device_token: 'dev-tok',
    });

    const session = await verifyDeviceOtp(
      { deviceToken: 'dev-tok', code: '123456' },
      { post },
    );
    expect(session.accessToken).toBe('device-access');
    expect(getSession()?.accessToken).toBe('device-access');
  });

  it('verifyStepUp and resendStepUp call exact BE endpoints', async () => {
    const post = jest
      .fn()
      .mockResolvedValueOnce({
        success: true,
        data: { expires_in: 300 },
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          step_up_verified: true,
          password_attempts_left: 3,
          expires_in: 300,
        },
      });

    expect(await resendStepUp('step-tok', { post })).toEqual({ expiresIn: 300 });
    expect(
      await verifyStepUp({ stepUpToken: 'step-tok', code: '654321' }, { post }),
    ).toEqual({
      stepUpVerified: true,
      passwordAttemptsLeft: 3,
      expiresIn: 300,
    });
  });
});

describe('LoginScreen + LoginOtpScreen flows', () => {
  it('device_verification transitions to OTP screen, supports resend, and completes login', async () => {
    const onSuccess = jest.fn();
    const verifyDeviceOtpFn = jest.fn(async () => ({
      accessToken: 'trusted-access',
    }));
    const resendDeviceOtpFn = jest.fn(async () => ({
      resent: true,
      expiresIn: 300,
    }));

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AppProviders>
          <LoginScreen
            loginFn={async () => {
              throw new DeviceVerificationRequiredError(
                'secret-device-tok',
                'u***a@example.test',
                300,
              );
            }}
            verifyDeviceOtpFn={verifyDeviceOtpFn}
            resendDeviceOtpFn={resendDeviceOtpFn}
            onSuccess={onSuccess}
          />
        </AppProviders>,
      );
    });

    const inputs = tree.root.findAllByType(TextInput);
    await ReactTestRenderer.act(async () => {
      inputs[0].props.onChangeText('usera@example.test');
      inputs[1].props.onChangeText('pw-secret');
    });
    const loginButton = tree.root
      .findAllByType(Button)
      .find(b => b.props.label === 'Đăng nhập')!;
    await ReactTestRenderer.act(async () => {
      await loginButton.props.onPress();
    });

    const otpJson = JSON.stringify(tree.toJSON());
    expect(otpJson).toContain('Xác minh thiết bị');
    expect(otpJson).toContain('u***a@example.test');
    expect(otpJson).not.toContain('secret-device-tok');
    expect(otpJson).not.toContain('pw-secret');

    const resendBtn = tree.root
      .findAllByType(Button)
      .find(b => b.props.label === 'Gửi lại mã OTP')!;
    await ReactTestRenderer.act(async () => {
      await resendBtn.props.onPress();
    });
    expect(resendDeviceOtpFn).toHaveBeenCalledWith('secret-device-tok');
    expect(JSON.stringify(tree.toJSON())).toContain('Đã gửi lại mã OTP mới');
    expect(JSON.stringify(tree.toJSON())).toContain('Gửi lại mã (60s)');

    const otpInput = tree.root.findByType(SixDigitOtpInput);
    await ReactTestRenderer.act(async () => {
      otpInput.props.onChangeText('246810');
    });
    const submitOtpBtn = tree.root
      .findAllByType(Button)
      .find(b => b.props.label === 'Xác nhận OTP')!;
    await ReactTestRenderer.act(async () => {
      await submitOtpBtn.props.onPress();
    });

    expect(verifyDeviceOtpFn).toHaveBeenCalledWith({
      deviceToken: 'secret-device-tok',
      code: '246810',
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => tree.unmount());
  });

  it('step_up email OTP verifies then returns to LoginScreen and sends stepUpToken on password resubmit', async () => {
    const onSuccess = jest.fn();
    let callCount = 0;
    const loginFn = jest.fn(async (creds: { email: string; password: string; stepUpToken?: string }) => {
      callCount++;
      if (callCount === 1) {
        throw new StepUpRequiredError(
          'secret-stepup-tok',
          'email',
          's***p@example.test',
          300,
        );
      }
      expect(creds.stepUpToken).toBe('secret-stepup-tok');
      return { accessToken: 'stepup-ok-access' };
    });
    const verifyStepUpFn = jest.fn(async () => ({
      stepUpVerified: true as const,
      passwordAttemptsLeft: 3,
      expiresIn: 300,
    }));

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AppProviders>
          <LoginScreen
            loginFn={loginFn}
            verifyStepUpFn={verifyStepUpFn}
            onSuccess={onSuccess}
          />
        </AppProviders>,
      );
    });

    let inputs = tree.root.findAllByType(TextInput);
    await ReactTestRenderer.act(async () => {
      inputs[0].props.onChangeText('stepup@example.test');
      inputs[1].props.onChangeText('secret-pass');
    });
    await ReactTestRenderer.act(async () => {
      await tree.root
        .findAllByType(Button)
        .find(b => b.props.label === 'Đăng nhập')!
        .props.onPress();
    });

    expect(JSON.stringify(tree.toJSON())).toContain('Xác minh bảo mật');
    await ReactTestRenderer.act(async () => {
      tree.root.findByType(SixDigitOtpInput).props.onChangeText('112233');
    });
    await ReactTestRenderer.act(async () => {
      await tree.root
        .findAllByType(Button)
        .find(b => b.props.label === 'Xác nhận OTP')!
        .props.onPress();
    });

    expect(verifyStepUpFn).toHaveBeenCalledWith({
      stepUpToken: 'secret-stepup-tok',
      code: '112233',
    });
    const backToLoginJson = JSON.stringify(tree.toJSON());
    expect(backToLoginJson).toContain('Xác minh bảo mật thành công');
    expect(backToLoginJson).toContain('còn 3 lượt thử');

    inputs = tree.root.findAllByType(TextInput);
    expect(inputs[0].props.value).toBe('stepup@example.test');
    expect(inputs[1].props.value).toBe('');
    await ReactTestRenderer.act(async () => {
      inputs[1].props.onChangeText('secret-pass');
    });
    await ReactTestRenderer.act(async () => {
      await tree.root
        .findAllByType(Button)
        .find(b => b.props.label === 'Đăng nhập')!
        .props.onPress();
    });

    expect(loginFn).toHaveBeenCalledTimes(2);
    expect(loginFn).toHaveBeenLastCalledWith({
      email: 'stepup@example.test',
      password: 'secret-pass',
      stepUpToken: 'secret-stepup-tok',
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => tree.unmount());
  });

  it('LoginOtpScreen handles STEP_UP_LOCKED (423) and MFA step-up mode cleanly', async () => {
    const onBack = jest.fn();
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AppProviders>
          <LoginOtpScreen
            challenge={{
              kind: 'step_up',
              token: 'mfa-step-tok',
              method: 'mfa',
              maskedEmail: '',
              email: 'mfa@example.test',
              expiresIn: 300,
            }}
            onBack={onBack}
            onComplete={jest.fn()}
            verifyStepUpFn={async () => {
              throw new AppError({
                kind: 'http',
                status: 423,
                code: 'STEP_UP_LOCKED',
                message: 'Phiên xác minh bảo mật đã bị khoá.',
              });
            }}
          />
        </AppProviders>,
      );
    });

    expect(tree.root.findAllByType(SixDigitOtpInput)).toHaveLength(0);
    expect(
      tree.root.findAllByType(Button).find(b => b.props.label === 'Gửi lại mã OTP'),
    ).toBeUndefined();

    const mfaInput = tree.root.findByType(TextInput);
    await ReactTestRenderer.act(async () => {
      mfaInput.props.onChangeText('999999');
    });
    await ReactTestRenderer.act(async () => {
      await tree.root
        .findAllByType(Button)
        .find(b => b.props.label === 'Xác nhận OTP')!
        .props.onPress();
    });

    const jsonAfterLock = JSON.stringify(tree.toJSON());
    expect(jsonAfterLock).toContain('Phiên xác minh bảo mật đã bị khoá.');
    const backBtn = tree.root
      .findAllByType(Button)
      .find(b => b.props.label === 'Quay lại đăng nhập');
    expect(backBtn).toBeDefined();
    await ReactTestRenderer.act(async () => backBtn!.props.onPress());
    expect(onBack).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => tree.unmount());
  });
});
