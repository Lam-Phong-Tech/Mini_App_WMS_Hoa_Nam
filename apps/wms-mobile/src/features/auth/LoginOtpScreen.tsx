import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useHardwareBack } from '../../app/useHardwareBack';
import { serverNow } from '../../auth/serverClock';
import {
  classifyLoginOtpError,
  resendDeviceOtp,
  resendStepUp,
  verifyDeviceOtp,
  verifyStepUp,
  type StepUpMethod,
} from '../../services/wms/auth';
import { HN_UI } from '../../theme/uiKitV3';
import { SCANNER_ARIAL_FAMILY } from '../../theme/scannerTypography';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { ScannerIcon } from '../../ui/ScannerIcon';
import { Text } from '../../ui/Text';
import { P14RecoveryIcon } from './P14RecoveryIcon';
import { SixDigitOtpInput } from './SixDigitOtpInput';

export type LoginOtpChallenge =
  | {
      readonly kind: 'device_verification';
      readonly token: string;
      readonly maskedEmail: string;
      readonly email: string;
      readonly expiresIn: number;
    }
  | {
      readonly kind: 'step_up';
      readonly token: string;
      readonly method: StepUpMethod;
      readonly maskedEmail: string;
      readonly email: string;
      readonly expiresIn: number;
    };

export type LoginOtpResult =
  | { readonly kind: 'authenticated' }
  | {
      readonly kind: 'step_up_verified';
      readonly stepUpToken: string;
      readonly email: string;
      readonly passwordAttemptsLeft: number;
      readonly expiresIn: number;
    };

export interface LoginOtpScreenProps {
  readonly challenge: LoginOtpChallenge;
  readonly onBack: () => void;
  readonly onComplete: (result: LoginOtpResult) => void;
  readonly verifyDeviceOtpFn?: typeof verifyDeviceOtp;
  readonly resendDeviceOtpFn?: typeof resendDeviceOtp;
  readonly verifyStepUpFn?: typeof verifyStepUp;
  readonly resendStepUpFn?: typeof resendStepUp;
}

const DEFAULT_RESEND_COOLDOWN_SECONDS = 60;

function formatMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    width: '100%',
    maxWidth: 494,
    alignSelf: 'center',
    backgroundColor: HN_UI.surface,
  },
  keyboard: {
    flex: 1,
    backgroundColor: HN_UI.surface,
  },
  header: {
    backgroundColor: HN_UI.shell,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  backButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: HN_UI.onBrand,
    fontWeight: '700',
    fontFamily: SCANNER_ARIAL_FAMILY,
    flexShrink: 1,
  },
  timerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: HN_UI.surfaceHover,
  },
  timerChipText: {
    color: HN_UI.primary,
    fontWeight: '700',
    fontFamily: SCANNER_ARIAL_FAMILY,
  },
  scrollContent: {
    flexGrow: 1,
  },
  badgeCircle: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: HN_UI.selected,
    alignSelf: 'flex-start',
  },
  heading: {
    color: HN_UI.textPrimary,
    fontWeight: '700',
    fontFamily: SCANNER_ARIAL_FAMILY,
  },
  subtitle: {
    color: HN_UI.textSecondary,
    fontFamily: SCANNER_ARIAL_FAMILY,
  },
  deliveryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: HN_UI.canvas,
    borderWidth: 1,
    borderColor: HN_UI.border,
  },
  deliveryCopy: {
    flex: 1,
    minWidth: 0,
  },
  deliveryLabel: {
    color: HN_UI.textSecondary,
    fontFamily: SCANNER_ARIAL_FAMILY,
  },
  deliveryValue: {
    color: HN_UI.textPrimary,
    fontWeight: '700',
    fontFamily: SCANNER_ARIAL_FAMILY,
  },
  footer: {
    backgroundColor: HN_UI.surface,
    borderTopWidth: 1,
    borderTopColor: HN_UI.border,
  },
  backLinkButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backLinkLabel: {
    color: HN_UI.textLink,
    fontWeight: '700',
    fontFamily: SCANNER_ARIAL_FAMILY,
  },
});

export function LoginOtpScreen({
  challenge,
  onBack,
  onComplete,
  verifyDeviceOtpFn = verifyDeviceOtp,
  resendDeviceOtpFn = resendDeviceOtp,
  verifyStepUpFn = verifyStepUp,
  resendStepUpFn = resendStepUp,
}: LoginOtpScreenProps): React.ReactElement {
  const { width } = useWindowDimensions();
  const s = Math.min(width, 494) / 494;
  const aliveRef = useRef(true);
  const inFlightRef = useRef(false);

  const [code, setCode] = useState('');
  const [busyAction, setBusyAction] = useState<'verify' | 'resend' | undefined>();
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [resentNotice, setResentNotice] = useState<string | undefined>();
  const [locked, setLocked] = useState(false);
  const [clockMs, setClockMs] = useState(() => serverNow());
  const [deadlineMs, setDeadlineMs] = useState(
    () => serverNow() + Math.max(1, challenge.expiresIn) * 1000,
  );
  const [resendUntilMs, setResendUntilMs] = useState<number | undefined>();
  const [verifyUntilMs, setVerifyUntilMs] = useState<number | undefined>();

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // Reset local inputs whenever BE issues a fresh challenge token.
  useEffect(() => {
    const now = serverNow();
    setCode('');
    setBusyAction(undefined);
    setErrorMessage(undefined);
    setResentNotice(undefined);
    setLocked(false);
    setClockMs(now);
    setDeadlineMs(now + Math.max(1, challenge.expiresIn) * 1000);
    setResendUntilMs(undefined);
    setVerifyUntilMs(undefined);
    inFlightRef.current = false;
  }, [challenge]);

  const ttlSecondsLeft = Math.max(0, Math.ceil((deadlineMs - clockMs) / 1000));
  const resendCooldownSecs =
    resendUntilMs !== undefined
      ? Math.max(0, Math.ceil((resendUntilMs - clockMs) / 1000))
      : 0;
  const verifyCooldownSecs =
    verifyUntilMs !== undefined
      ? Math.max(0, Math.ceil((verifyUntilMs - clockMs) / 1000))
      : 0;
  const expired = ttlSecondsLeft <= 0;
  const terminalBlocked = locked || expired;

  useEffect(() => {
    const timer = setInterval(() => {
      if (!aliveRef.current) return;
      const now = serverNow();
      setClockMs(now);
      setResendUntilMs(prev => (prev !== undefined && now >= prev ? undefined : prev));
      setVerifyUntilMs(prev => (prev !== undefined && now >= prev ? undefined : prev));
    }, 1000);
    return () => clearInterval(timer);
  }, [challenge]);

  const busy = busyAction !== undefined;
  const isEmailOtp =
    challenge.kind === 'device_verification' || challenge.method === 'email';
  const canResend = isEmailOtp;
  const targetEmailDisplay = challenge.maskedEmail || challenge.email;

  const handleBack = useCallback(() => {
    if (busy || inFlightRef.current) return true;
    onBack();
    return true;
  }, [busy, onBack]);

  useHardwareBack(handleBack);

  const handleCodeChange = useCallback((next: string) => {
    setCode(next);
    setErrorMessage(undefined);
    setResentNotice(undefined);
  }, []);

  const canSubmitCode = isEmailOtp
    ? code.trim().length === 6
    : code.trim().length > 0 && code.trim().length <= 16;

  const handleVerify = useCallback(async () => {
    const now = serverNow();
    setClockMs(now);
    if (
      inFlightRef.current ||
      locked || now >= deadlineMs ||
      (verifyUntilMs !== undefined && now < verifyUntilMs) ||
      !canSubmitCode
    ) {
      return;
    }
    inFlightRef.current = true;
    setBusyAction('verify');
    setErrorMessage(undefined);
    setResentNotice(undefined);

    try {
      if (challenge.kind === 'device_verification') {
        await verifyDeviceOtpFn({
          deviceToken: challenge.token,
          code: code.trim(),
        });
        if (!aliveRef.current) return;
        setCode('');
        onComplete({ kind: 'authenticated' });
        return;
      }

      const verified = await verifyStepUpFn({
        stepUpToken: challenge.token,
        code: code.trim(),
      });
      if (!aliveRef.current) return;
      setCode('');
      onComplete({
        kind: 'step_up_verified',
        stepUpToken: challenge.token,
        email: challenge.email,
        passwordAttemptsLeft: verified.passwordAttemptsLeft,
        expiresIn: verified.expiresIn,
      });
    } catch (error) {
      if (!aliveRef.current) return;
      const failure = classifyLoginOtpError(error);
      setErrorMessage(failure.message);
      if (failure.locked) {
        setLocked(true);
      }
      if (failure.expired) {
        const expiredAt = serverNow();
        setDeadlineMs(expiredAt);
        setClockMs(expiredAt);
      }
      if (failure.rateLimited && failure.retryAfterSeconds) {
        const now = serverNow();
        setVerifyUntilMs(now + failure.retryAfterSeconds * 1000);
        setClockMs(now);
      }
    } finally {
      inFlightRef.current = false;
      if (aliveRef.current) setBusyAction(undefined);
    }
  }, [
    canSubmitCode,
    challenge,
    code,
    deadlineMs,
    locked,
    onComplete,
    verifyUntilMs,
    verifyDeviceOtpFn,
    verifyStepUpFn,
  ]);

  const handleResend = useCallback(async () => {
    const now = serverNow();
    setClockMs(now);
    if (
      !canResend ||
      inFlightRef.current ||
      locked || now >= deadlineMs ||
      (resendUntilMs !== undefined && now < resendUntilMs)
    ) {
      return;
    }
    inFlightRef.current = true;
    setBusyAction('resend');
    setErrorMessage(undefined);
    setResentNotice(undefined);

    try {
      const result =
        challenge.kind === 'device_verification'
          ? await resendDeviceOtpFn(challenge.token)
          : await resendStepUpFn(challenge.token);
      if (!aliveRef.current) return;
      const now = serverNow();
      setClockMs(now);
      if ('resent' in result && result.resent === false) {
        setErrorMessage('Chưa gửi được mã OTP mới. Giữ mã hiện tại và thử lại sau.');
        return;
      }
      setCode('');
      setDeadlineMs(now + Math.max(1, result.expiresIn) * 1000);
      setResendUntilMs(now + DEFAULT_RESEND_COOLDOWN_SECONDS * 1000);
      setResentNotice(`Đã gửi lại mã OTP mới tới ${targetEmailDisplay}.`);
    } catch (error) {
      if (!aliveRef.current) return;
      const failure = classifyLoginOtpError(error);
      setErrorMessage(failure.message);
      if (failure.locked) {
        setLocked(true);
      }
      if (failure.expired) {
        const expiredAt = serverNow();
        setDeadlineMs(expiredAt);
        setClockMs(expiredAt);
      }
      if (failure.rateLimited && failure.retryAfterSeconds) {
        const now = serverNow();
        setResendUntilMs(now + failure.retryAfterSeconds * 1000);
        setClockMs(now);
      }
    } finally {
      inFlightRef.current = false;
      if (aliveRef.current) setBusyAction(undefined);
    }
  }, [
    canResend,
    challenge,
    deadlineMs,
    locked,
    resendUntilMs,
    resendDeviceOtpFn,
    resendStepUpFn,
    targetEmailDisplay,
  ]);

  const headerTitle =
    challenge.kind === 'device_verification'
      ? 'Xác minh thiết bị'
      : 'Xác minh bảo mật';
  const heading =
    challenge.kind === 'device_verification'
      ? 'Xác minh thiết bị mới'
      : challenge.method === 'mfa'
      ? 'Nhập mã xác thực hai bước'
      : 'Xác thực mã OTP bảo mật';
  const subtitle =
    challenge.kind === 'device_verification'
      ? 'Thiết bị này chưa được tin cậy. Nhập mã OTP 6 chữ số vừa được gửi về email để hoàn tất đăng nhập.'
      : challenge.method === 'mfa'
      ? 'Hệ thống yêu cầu xác minh bổ sung. Nhập mã 6 chữ số từ ứng dụng xác thực hoặc mã dự phòng.'
      : 'Hệ thống phát hiện nhiều lần thử đăng nhập không thành công. Nhập mã OTP 6 chữ số vừa gửi về email để mở lượt đăng nhập.';

  const verifyButtonLabel =
    verifyCooldownSecs > 0
      ? `Thử lại sau ${verifyCooldownSecs}s`
      : 'Xác nhận OTP';

  const buttonPresentation = {
    style: {
      minHeight: Math.max(48, 54 * s),
      borderRadius: 12 * s,
      paddingVertical: 12 * s,
    },
    labelStyle: {
      fontSize: 16 * s,
      lineHeight: 22 * s,
      fontWeight: '700' as const,
      fontFamily: SCANNER_ARIAL_FAMILY,
    },
  };

  return (
    <SafeAreaView
      testID="P01.otp.screen"
      edges={['top', 'bottom']}
      style={styles.safe}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboard}
      >
        <View
          style={[
            styles.header,
            {
              minHeight: 58 * s,
              paddingHorizontal: 14 * s,
              paddingVertical: 10 * s,
              gap: 10 * s,
            },
          ]}
        >
          <View style={[styles.headerLeft, { gap: 6 * s }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quay lại đăng nhập"
              disabled={busy}
              onPress={handleBack}
              style={styles.backButton}
            >
              <ScannerIcon
                name="arrow-left"
                color={HN_UI.onBrand}
                size={22 * s}
              />
            </Pressable>
            <Text
              numberOfLines={1}
              style={[
                styles.headerTitle,
                { fontSize: 18 * s, lineHeight: 24 * s },
              ]}
            >
              {headerTitle}
            </Text>
          </View>
          <View
            testID="P01.otp.timer"
            style={[
              styles.timerChip,
              {
                borderRadius: 999,
                paddingHorizontal: 10 * s,
                paddingVertical: 5 * s,
                gap: 5 * s,
              },
            ]}
          >
            <ScannerIcon name="clock" color={HN_UI.primary} size={14 * s} />
            <Text
              style={[
                styles.timerChipText,
                { fontSize: 13 * s, lineHeight: 16 * s },
              ]}
            >
              {expired ? 'Hết hạn' : formatMmSs(ttlSecondsLeft)}
            </Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingHorizontal: 22 * s, paddingTop: 24 * s, paddingBottom: 20 * s, gap: 18 * s },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[
              styles.badgeCircle,
              { width: 64 * s, height: 64 * s, borderRadius: 32 * s },
            ]}
          >
            <P14RecoveryIcon kind="shield" size={30 * s} color={HN_UI.primary} />
          </View>

          <View style={{ gap: 8 * s }}>
            <Text
              style={[
                styles.heading,
                { fontSize: 22 * s, lineHeight: 28 * s },
              ]}
            >
              {heading}
            </Text>
            <Text
              style={[
                styles.subtitle,
                { fontSize: 15 * s, lineHeight: 22 * s },
              ]}
            >
              {subtitle}
            </Text>
          </View>

          {isEmailOtp && targetEmailDisplay ? (
            <View
              testID="P01.otp.delivery"
              style={[
                styles.deliveryCard,
                { borderRadius: 14 * s, padding: 14 * s, gap: 12 * s },
              ]}
            >
              <ScannerIcon name="mail" color={HN_UI.primary} size={22 * s} />
              <View style={[styles.deliveryCopy, { gap: 2 * s }]}>
                <Text
                  style={[
                    styles.deliveryLabel,
                    { fontSize: 13 * s, lineHeight: 18 * s },
                  ]}
                >
                  Mã xác minh đã gửi tới email
                </Text>
                <Text
                  style={[
                    styles.deliveryValue,
                    { fontSize: 16 * s, lineHeight: 22 * s },
                  ]}
                >
                  {targetEmailDisplay}
                </Text>
              </View>
            </View>
          ) : null}

          {errorMessage ? (
            <View testID="P01.otp.error">
              <Banner
                tone="danger"
                title="Xác minh chưa thành công"
                message={errorMessage}
              />
            </View>
          ) : null}

          {expired && !errorMessage ? (
            <View testID="P01.otp.expired">
              <Banner
                tone="danger"
                title="Phiên xác minh đã hết hạn"
                message="Vui lòng quay lại màn hình đăng nhập để nhận phiên xác minh mới."
              />
            </View>
          ) : null}

          {resentNotice ? (
            <View testID="P01.otp.resent-banner">
              <Banner tone="success" title={resentNotice} />
            </View>
          ) : null}

          {isEmailOtp ? (
            <SixDigitOtpInput
              value={code}
              onChangeText={handleCodeChange}
              editable={!busy && !terminalBlocked}
              scale={s}
              onSubmit={() => {
                void handleVerify();
              }}
            />
          ) : (
            <Input
              label="Mã xác thực"
              placeholder="Nhập mã 6 số hoặc mã dự phòng"
              value={code}
              onChangeText={handleCodeChange}
              editable={!busy && !terminalBlocked}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={16}
              returnKeyType="done"
              onSubmitEditing={() => {
                void handleVerify();
              }}
            />
          )}
        </ScrollView>

        <View
          testID="P01.otp.actions"
          style={[
            styles.footer,
            {
              paddingHorizontal: 22 * s,
              paddingTop: 14 * s,
              paddingBottom: 18 * s,
              gap: 10 * s,
            },
          ]}
        >
          {terminalBlocked ? (
            <Button
              {...buttonPresentation}
              label="Quay lại đăng nhập"
              disabled={busy}
              onPress={handleBack}
            />
          ) : (
            <>
              <Button
                {...buttonPresentation}
                label={verifyButtonLabel}
                loading={busyAction === 'verify'}
                disabled={busy || verifyCooldownSecs > 0 || !canSubmitCode}
                onPress={() => {
                  void handleVerify();
                }}
              />
              {canResend ? (
                <Button
                  {...buttonPresentation}
                  variant="secondary"
                  label={
                    resendCooldownSecs > 0
                      ? `Gửi lại mã (${resendCooldownSecs}s)`
                      : 'Gửi lại mã OTP'
                  }
                  loading={busyAction === 'resend'}
                  disabled={busy || resendCooldownSecs > 0}
                  onPress={() => {
                    void handleResend();
                  }}
                />
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đổi tài khoản hoặc quay lại đăng nhập"
                disabled={busy}
                onPress={handleBack}
                style={styles.backLinkButton}
              >
                <Text
                  style={[
                    styles.backLinkLabel,
                    { fontSize: 14 * s, lineHeight: 20 * s },
                  ]}
                >
                  Quay lại đăng nhập
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
