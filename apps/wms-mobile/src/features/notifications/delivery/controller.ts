import {
  decodePushPayload,
  decodePushClick,
  deliveryUuid,
} from './parse';
import { AppError } from '../../../errors/AppError';
import type {
  DeliveryBinding,
  DeliveryCapabilities,
  DeliveryService,
  InstallationIdentity,
  PushPlatform,
  Registration,
  SelfTestReceipt,
  PushPermission,
  NotificationPreferenceScope,
  NotificationPreferenceSnapshot,
} from './types';
export interface DeliveryState {
  phase: 'checking' | 'off' | 'ready' | 'busy' | 'unavailable' | 'error';
  message: string;
  selfTestEnabled?: boolean;
  receipt?: SelfTestReceipt;
  historicalTestReference?: {requestKey: string; registrationId: string; bindingVersion: number};
  canDisable?: boolean;
  canReconcile?: boolean;
  canEnrollNormal?: boolean;
  preferenceSupported?: boolean;
  preferenceEnabled?: boolean;
  permission?: PushPermission;
  channelId?: string;
  channelImportance?: number | null;
}
const same = (a: DeliveryBinding | null, b: DeliveryBinding) =>
  a?.registrationId === b.registrationId &&
  a.bindingVersion === b.bindingVersion;
function binding(r: Registration): DeliveryBinding | null {
  return r.active && r.ownership === 'OWN' && r.registrationId
    ? { registrationId: r.registrationId, bindingVersion: r.bindingVersion }
    : null;
}
function readinessFailure(error: unknown): string {
  return error instanceof AppError &&
    error.status === 404 &&
    error.route?.endsWith('/notification-delivery/capabilities')
    ? 'API FCM chưa có trong bản máy chủ đang chạy (404). Chưa thể đăng ký hoặc gửi thử. Danh sách thông báo vẫn dùng bình thường.'
    : 'Chưa xác minh được cấu hình thông báo thiết bị. Chọn Kiểm tra lại trước khi bật hoặc gửi thử.';
}
export class NotificationDeliveryController {
  private disposed = false;
  private busy = false;
  private refreshing = false;
  private identityValue?: InstallationIdentity;
  private owned: DeliveryBinding | null = null;
  private capabilitiesValue?: DeliveryCapabilities;
  private seen = new Set<string>();
  private opened = new Set<string>();
  private stops: (() => void)[] = [];
  private testKey?: string;
  private testBinding?: DeliveryBinding;
  private permissionValue?: PushPermission;
  private normalEnrollmentAvailable = false;
  private preferenceValue?: NotificationPreferenceSnapshot;
  private refreshQueued = false;
  private refreshTimer?: ReturnType<typeof setTimeout>;
  private retriedPreferenceRevision?: number;
  constructor(
    private platform: PushPlatform,
    private service: DeliveryService,
    private effects: {
      isCurrent(): boolean;
      onState(s: DeliveryState): void;
      onSignal(recipientId: string, content?: import('./types').PushContent): Promise<void>;
      onOpen(recipient: string): Promise<void>;
      preferenceScope?: NotificationPreferenceScope;
    },
  ) {
    this.stops = [
      platform.onMessage(d => this.signal(d, false)),
      platform.onClick(d => this.signal(d, true)),
    ];
  }
  private current() {
    return !this.disposed && this.effects.isCurrent();
  }
  private state(s: DeliveryState) {
    if (this.current())
      this.effects.onState({
        ...s,
        ...(this.testKey && this.testBinding ? {historicalTestReference: {
          requestKey: this.testKey, registrationId: this.testBinding.registrationId,
          bindingVersion: this.testBinding.bindingVersion,
        }} : {}),
        ...(this.hasPreferences() ? {
          preferenceSupported: true,
          preferenceEnabled: this.preferenceValue?.enabled,
          permission: this.permissionValue,
          channelId: this.preferenceValue?.channelId,
          channelImportance: this.preferenceValue?.channelImportance,
        } : {}),
        canDisable: !!this.owned,
        canEnrollNormal: this.normalEnrollmentAvailable && s.phase === 'off',
        canReconcile: !!(
          this.testKey &&
          this.testBinding &&
          (this.normalBusinessMode() ||
            (this.owned && same(this.testBinding, this.owned)))
        ),
      });
  }
  private hasPreferences() {
    return this.platform.platform === 'ANDROID' && !!this.effects.preferenceScope &&
      !!this.platform.activatePreference && !!this.platform.readPreference && !!this.platform.setPreference;
  }
  private async loadPreference(activate = false) {
    if (!this.hasPreferences()) return undefined;
    const scope = this.effects.preferenceScope!;
    const value = activate
      ? await this.platform.activatePreference!(scope)
      : await this.platform.readPreference!(scope);
    if (!this.current()) return undefined;
    return this.acceptPreference(value);
  }
  private acceptPreference(value: NotificationPreferenceSnapshot) {
    const scope = this.effects.preferenceScope!;
    if (value.userId !== scope.userId || value.authSessionId !== scope.authSessionId ||
      typeof value.enabled !== 'boolean' || typeof value.active !== 'boolean' ||
      !Number.isSafeInteger(value.revision) || value.revision < 0)
      throw Error('Invalid notification preference');
    this.preferenceValue = value;
    return value;
  }
  private async savePreference(enabled: boolean) {
    const value = await this.platform.setPreference!(this.effects.preferenceScope!, enabled);
    if (!this.current()) return undefined;
    this.acceptPreference(value);
    if (!value.active || value.enabled !== enabled) throw Error('Notification choice was not saved');
    return value;
  }
  private async preferenceCurrent(value?: NotificationPreferenceSnapshot) {
    if (!this.hasPreferences()) return this.current();
    const latest = await this.loadPreference();
    return this.current() && !!value && !!latest && latest.active && latest.enabled && latest.revision === value.revision;
  }
  private queueRefresh() {
    if (!this.hasPreferences() || !this.current()) return;
    this.refreshQueued = true;
    this.scheduleRefresh();
  }
  private scheduleRefresh() {
    if (!this.refreshQueued || this.busy || this.refreshing || !this.current() || this.refreshTimer) return;
    this.refreshQueued = false;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      this.refresh().catch(() => undefined);
    }, 0);
  }
  private async preferenceStopped(result?: Registration, identity?: InstallationIdentity, previous?: NotificationPreferenceSnapshot) {
    this.owned = null;
    if (!this.current()) return;
    const latest = this.preferenceValue;
    if (latest?.active && !latest.enabled && result && identity && binding(result)) {
      try { await this.service.unregister(identity, result.bindingVersion); } catch { /* Local OFF remains authoritative. */ }
    }
    this.state({ phase: 'off', message: latest?.enabled ? 'Đang áp dụng cài đặt thông báo.' : 'Đã lưu lựa chọn tắt thông báo.' });
    if (latest?.active && latest.enabled && previous && latest.revision !== previous.revision &&
      this.retriedPreferenceRevision !== latest.revision) {
      this.retriedPreferenceRevision = latest.revision;
      this.queueRefresh();
    }
  }
  private normalBusinessMode() {
    const cap = this.capabilitiesValue;
    return (
      this.platform.platform === 'ANDROID' &&
      cap?.enabled === true &&
      cap.configurationStatus === 'CONFIGURED' &&
      cap.selfTestEnabled === false &&
      cap.platforms.includes('ANDROID') &&
      this.platform.configurationReady?.(cap) !== false
    );
  }
  private async normalBusinessReadback(): Promise<
    { registration: Registration; needsEnrollment: boolean } | undefined
  > {
    if (!this.normalBusinessMode() || !this.testKey || !this.testBinding)
      return;
    try {
      const i = await this.identity();
      if (!this.current()) return;
      const registration = await this.service.read(i);
      if (!this.current()) return;
      const marker = await this.platform.getBinding();
      if (!this.current()) return;
      const active = binding(registration);
      // An already enrolled normal binding retains its current consent.
      if (
        active &&
        registration.state === 'ACTIVE' &&
        same(marker, active) &&
        registration.registrationId !== this.testBinding.registrationId &&
        registration.bindingVersion > this.testBinding.bindingVersion
      )
        return { registration, needsEnrollment: false };
      // Normal registration has its own published proof/version contract.
      // An earlier family's TEST receipt may intentionally return 404. Keep
      // that journal immutable without using it to gate a separate enrollment.
      if (
        registration.bindingVersion < this.testBinding.bindingVersion ||
        (marker && (
          registration.bindingVersion < marker.bindingVersion ||
          (registration.bindingVersion === marker.bindingVersion &&
            registration.registrationId !== marker.registrationId)
        ))
      ) return;
      return { registration, needsEnrollment: true };
    } catch {
      // A failed authenticated registry read cannot grant enrollment.
    }
  }
  private async identity() {
    return (
      this.identityValue ??
      (this.identityValue = await this.platform.identity())
    );
  }
  private async capabilities() {
    const identity =
      this.platform.platform === 'ANDROID' ? await this.identity() : undefined;
    if (!this.current()) throw new Error('Notification owner changed');
    return this.service.capabilities(identity);
  }
  private async originalTest() {
    const pending = await this.platform.readTestIntent?.();
    if (!this.current()) return;
    if (!pending) return;
    if (
      !deliveryUuid(pending.requestKey) ||
      !deliveryUuid(pending.binding.registrationId) ||
      !Number.isSafeInteger(pending.binding.bindingVersion) ||
      pending.binding.bindingVersion < 1
    )
      throw Error('Invalid pending TEST identity');
    if (
      (this.testKey && this.testKey !== pending.requestKey) ||
      (this.testBinding && !same(this.testBinding, pending.binding))
    )
      throw Error('Pending TEST identity changed');
    this.testKey ??= pending.requestKey;
    this.testBinding ??= pending.binding;
  }
  private blockedOriginalTest() {
    this.normalEnrollmentAvailable = false;
    this.state({
      phase: 'unavailable',
      message: this.normalBusinessMode()
        ? 'Chưa xác minh được lần gửi thử cũ và việc hủy đăng ký. Giữ mã đối chiếu và liên hệ hỗ trợ trước khi bật thông báo nghiệp vụ.'
        : 'Giữ yêu cầu gửi thử gốc để đối chiếu; không đăng ký lại hoặc tạo yêu cầu gửi khác.',
    });
  }
  private requireExplicitEnrollment() {
    this.owned = null;
    this.normalEnrollmentAvailable = this.normalBusinessMode();
    this.state({
      phase: 'off',
      message: 'Đăng ký thiết bị đã thay đổi. Bật thông báo để xác nhận đăng ký cho phiên hiện tại.',
    });
  }
  async refresh() {
    if (!this.current()) return;
    if (this.busy || this.refreshing) { this.queueRefresh(); return; }
    this.refreshing = true;
    // Failed readiness must not retain admission from an earlier response.
    this.capabilitiesValue = undefined;
    this.normalEnrollmentAvailable = false;
    this.state({
      phase: 'checking',
      message: 'Đang kiểm tra thông báo thiết bị…',
    });
    try {
      if (this.hasPreferences()) {
        const preference = await this.loadPreference(true);
        if (!this.current()) return;
        if (!preference?.active || !preference.enabled) {
          this.owned = null;
          this.state({ phase: 'off', message: 'Đã lưu lựa chọn tắt thông báo.' });
          return;
        }
      }
      const support = await this.platform.support();
      this.permissionValue = support;
      if (!this.current()) return;
      if (support === 'unsupported' || support === 'not-configured') {
        this.state({
          phase: 'unavailable',
          message: 'Thiết bị hoặc trình duyệt chưa hỗ trợ thông báo.',
        });
        return;
      }
      this.capabilitiesValue = await this.capabilities();
      const cap = this.capabilitiesValue;
      if (!this.current()) return;
      if (this.hasPreferences() && this.preferenceValue?.enabled && this.normalBusinessMode()) {
        this.refreshing = false;
        await this.enroll('restore');
        return;
      }
      const marker = await this.platform.getBinding();
      if (!this.current()) return;
      if (marker) {
        const own = binding(await this.service.read(await this.identity()));
        if (!this.current()) return;
        this.owned = own && same(own, marker) ? own : null;
      } else this.owned = null;
      if (this.platform.platform === 'ANDROID') {
        await this.originalTest();
        if (!this.current()) return;
        if (this.testKey) {
          if (this.normalBusinessMode()) {
            const verified = await this.normalBusinessReadback();
            if (!this.current()) return;
            if (!verified) {
              this.blockedOriginalTest();
              return;
            }
            this.owned = verified.needsEnrollment ? null : binding(verified.registration);
            if (!verified.needsEnrollment && support === 'granted') {
              this.refreshing = false;
              await this.enroll('renew');
              return;
            }
            this.normalEnrollmentAvailable = verified.needsEnrollment;
            this.state({
              phase: 'off',
              message: verified.needsEnrollment
                ? 'Phiên hiện tại chưa đăng ký thông báo nghiệp vụ. Bật để đăng ký mới trên thiết bị này; lịch sử gửi thử cũ được giữ nguyên.'
                : 'Thông báo bị chặn. Mở cài đặt thiết bị để cho phép.',
              selfTestEnabled: false,
            });
            return;
          }
          if (
            !this.owned ||
            !this.testBinding ||
            !same(this.testBinding, this.owned)
          ) {
            this.blockedOriginalTest();
            return;
          }
          this.state({
            phase: cap.enabled ? 'ready' : 'unavailable',
            message:
              'Đã có yêu cầu gửi thử gốc. Chỉ đối chiếu kết quả, không gửi lại.',
            selfTestEnabled: false,
          });
          return;
        }
      }
      if (
        !cap.enabled ||
        !cap.platforms.includes(this.platform.platform) ||
        this.platform.configurationReady?.(cap) === false
      ) {
        this.state({
          phase: 'unavailable',
          message:
            'Thông báo thiết bị chưa được cấu hình. Danh sách thông báo vẫn dùng bình thường.',
        });
        return;
      }
      if (!this.current()) return;
      if (this.owned && support === 'granted') {
        this.refreshing = false;
        await this.enroll('renew');
        return;
      }
      this.state({
        phase: 'off',
        message:
          support === 'denied'
            ? 'Thông báo bị chặn. Mở cài đặt thiết bị/trình duyệt để cho phép.'
            : 'Bật thông báo cho riêng thiết bị này.',
      });
    } catch (error) {
      this.capabilitiesValue = undefined;
      this.state({
        phase: 'unavailable',
        message: readinessFailure(error),
      });
    } finally {
      this.refreshing = false;
      this.scheduleRefresh();
    }
  }
  async enable() { await this.enroll('explicit'); }
  private async enroll(mode: 'explicit' | 'renew' | 'restore') {
    if (this.busy || this.refreshing || !this.current()) return;
    const explicit = mode === 'explicit';
    const restore = mode === 'restore';
    this.busy = true;
    this.state({ phase: 'busy', message: 'Đang đăng ký thông báo…' });
    const cached = this.capabilitiesValue;
    // On Web, use readiness checked by refresh before the user's gesture.
    try {
      let preference: NotificationPreferenceSnapshot | undefined;
      if (this.hasPreferences()) {
        preference = await this.loadPreference(explicit);
        if (!this.current()) return;
        if (explicit) {
          preference = await this.savePreference(true);
        }
        if (!preference?.active || !preference.enabled) { await this.preferenceStopped(undefined, undefined, preference); return; }
      }
      if (this.platform.platform === 'ANDROID') {
        await this.originalTest();
        if (!this.current()) return;
      }
      const cap =
        this.platform.platform === 'ANDROID' && this.testKey
          ? await this.capabilities()
          : cached ?? (await this.capabilities());
      this.capabilitiesValue = cap;
      if (restore && !this.normalBusinessMode()) {
        this.state({ phase: 'unavailable', message: 'Thông báo nghiệp vụ chưa sẵn sàng trên máy chủ.' });
        return;
      }
      let businessSnapshot: Registration | undefined;
      let needsNormalEnrollment = false;
      if (this.platform.platform === 'ANDROID' && this.testKey) {
        const verified = await this.normalBusinessReadback();
        if (!this.current()) return;
        if (!verified) {
          this.blockedOriginalTest();
          return;
        }
        businessSnapshot = verified.registration;
        needsNormalEnrollment = verified.needsEnrollment;
        this.normalEnrollmentAvailable = needsNormalEnrollment;
        if (!explicit && !restore && needsNormalEnrollment) {
          this.requireExplicitEnrollment();
          return;
        }
      }
      if (
        !cap.enabled ||
        !cap.platforms.includes(this.platform.platform) ||
        this.platform.configurationReady?.(cap) === false
      ) {
        this.state({
          phase: 'unavailable',
          message: 'Thông báo thiết bị chưa được cấu hình đầy đủ.',
        });
        return;
      }
      if (!this.current()) return;
      if (!(await this.preferenceCurrent(preference))) { await this.preferenceStopped(undefined, undefined, preference); return; }
      const earlyPermission =
        explicit && cached?.enabled &&
        cached.platforms.includes(this.platform.platform) &&
        this.platform.configurationReady?.(cached) !== false &&
        this.permissionValue === 'default'
          ? this.platform.requestPermission()
          : undefined;
      let permission = earlyPermission
        ? await earlyPermission
        : await this.platform.support();
      if (!(await this.preferenceCurrent(preference))) { await this.preferenceStopped(undefined, undefined, preference); return; }
      if (permission === 'default' && (explicit || restore))
        permission = restore ? await this.platform.requestPermission({ automatic: true }) : await this.platform.requestPermission();
      this.permissionValue = permission;
      if (!this.current()) return;
      if (permission !== 'granted') {
        this.state({
          phase: permission === 'denied' ? 'off' : 'unavailable',
          message: 'Chưa được cấp quyền thông báo trên thiết bị này.',
        });
        return;
      }
      if (!(await this.preferenceCurrent(preference))) { await this.preferenceStopped(undefined, undefined, preference); return; }
      const i = await this.identity();
      const token = await this.platform.token(cap);
      if (!this.current()) return;
      if (!(await this.preferenceCurrent(preference))) { await this.preferenceStopped(undefined, undefined, preference); return; }
      let before = await this.service.read(i);
      if (!this.current()) return;
      const markerBefore = await this.platform.getBinding();
      if (!this.current()) return;
      if (!explicit && !restore && (!this.owned || !same(binding(before), this.owned) || !same(markerBefore, this.owned))) {
        this.requireExplicitEnrollment();
        return;
      }
      if (
        businessSnapshot &&
        (before.ownership !== businessSnapshot.ownership ||
          before.registrationId !== businessSnapshot.registrationId ||
          before.bindingVersion !== businessSnapshot.bindingVersion ||
          before.active !== businessSnapshot.active ||
          before.state !== businessSnapshot.state)
      ) {
        this.blockedOriginalTest();
        return;
      }
      if (
        (explicit || restore) && before.active &&
        before.ownership === 'OWN' &&
        (needsNormalEnrollment || !markerBefore)
      ) {
        // Explicit consent after a local clear: retire the exact current version
        // before creating a fresh binding. Never resurrect a cleared marker.
        if (!this.current()) return;
        before = await this.service.unregister(i, before.bindingVersion);
        if (!this.current() || before.active)
          throw Error('Opt-out needs reconciliation');
      }
      if (!(await this.preferenceCurrent(preference))) { await this.preferenceStopped(undefined, undefined, preference); return; }
      let result: Registration;
      try {
        result = await this.service.register(
          i,
          token,
          before.bindingVersion,
          this.platform.platform,
        );
      } catch (cause) {
        if (!this.current()) return;
        const read = await this.service.read(i);
        if (!binding(read) || read.bindingVersion <= before.bindingVersion)
          throw cause;
        result = read;
      }
      const b = binding(result);
      if (!this.current()) return;
      if (!b) throw Error('Binding not active');
      if (
        businessSnapshot &&
        this.testBinding &&
        (b.registrationId === this.testBinding.registrationId ||
          b.bindingVersion <= this.testBinding.bindingVersion ||
          (needsNormalEnrollment &&
            b.bindingVersion <= businessSnapshot.bindingVersion))
      )
        throw Error('Normal enrollment must use a fresh binding');
      if (!explicit && !restore && (!this.owned || !same(await this.platform.getBinding(), this.owned))) {
        this.requireExplicitEnrollment();
        return;
      }
      if (!this.current()) return;
      if (!(await this.preferenceCurrent(preference))) { await this.preferenceStopped(result, i, preference); return; }
      const stored = preference ? await this.platform.storeBinding(b, preference) : await this.platform.storeBinding(b);
      if (stored === false) {
        await this.loadPreference();
        await this.preferenceStopped(result, i, preference);
        return;
      }
      this.owned = b;
      if (!this.current()) {
        if (!this.hasPreferences()) await this.platform.clearBinding(b);
        return;
      }
      if (!same(await this.platform.getBinding(), b))
        throw Error('Binding was cleared');
      this.normalEnrollmentAvailable = false;
      this.state({
        phase: 'ready',
        message:
          'Đã đăng ký thiết bị. Gửi thành công chưa đồng nghĩa thông báo đã hiển thị.',
        selfTestEnabled: cap.selfTestEnabled,
      });
    } catch (error) {
      this.state({
        phase: this.capabilitiesValue ? 'error' : 'unavailable',
        message: this.capabilitiesValue
          ? 'Chưa xác minh được đăng ký. Không tự gửi lại; chọn Kiểm tra lại để đối chiếu.'
          : readinessFailure(error),
      });
    } finally {
      this.busy = false;
      this.scheduleRefresh();
    }
  }
  async disable() {
    if (this.busy || !this.current()) return;
    this.busy = true;
    const b = this.owned;
    let choiceSaved = !this.hasPreferences();
    try {
      if (this.hasPreferences()) {
        await this.loadPreference(true);
        if (!this.current()) return;
        await this.savePreference(false);
        if (!this.current()) return;
        choiceSaved = true;
        this.state({ phase: 'busy', message: 'Đang lưu lựa chọn tắt thông báo…' });
      }
      if (!b) { this.state({ phase: 'off', message: 'Đã tắt thông báo trên thiết bị này.' }); return; }
      const cleared = await this.platform.clearBinding(b);
      if (!cleared) {
        this.owned = null;
        this.state({
          phase: 'error',
          message: 'Đăng ký thiết bị đã thay đổi. Chọn Kiểm tra lại.',
        });
        return;
      }
      this.owned = null;
      const i = await this.identity();
      if (!this.current()) return;
      await this.service.unregister(i, b.bindingVersion);
      this.state({
        phase: 'off',
        message: 'Đã tắt thông báo trên thiết bị này.',
      });
    } catch {
      this.state({
        phase: choiceSaved ? 'off' : 'error',
        message: choiceSaved
          ? 'Đã tắt hiển thị trên thiết bị; chưa xác minh được việc hủy đăng ký tại máy chủ.'
          : 'Chưa lưu được lựa chọn thông báo. Vui lòng thử lại.',
      });
    } finally {
      this.busy = false;
    }
  }
  async selfTest() {
    if (
      this.busy ||
      !this.current() ||
      (!this.owned && !(this.normalBusinessMode() && this.testKey))
    )
      return;
    this.busy = true;
    try {
      if (this.platform.platform === 'ANDROID') {
        await this.originalTest();
        if (!this.current()) return;
        if (this.normalBusinessMode() && this.testKey && this.testBinding) {
          const receipt = await this.service.readTest(
            await this.identity(),
            this.testKey,
          );
          if (!this.current()) return;
          if (
            receipt.requestKey !== this.testKey ||
            !same(receipt, this.testBinding)
          )
            throw Error('Historical receipt scope mismatch');
          this.state({
            phase: this.owned
              ? 'ready'
              : this.normalEnrollmentAvailable
              ? 'off'
              : 'unavailable',
            message:
              'Lần gửi thử cũ: ' +
              receipt.state +
              '. Kết quả này không xác nhận thông báo nghiệp vụ đã hiển thị.',
            receipt,
            selfTestEnabled: false,
          });
          return;
        }
        if (this.testBinding && !same(this.owned, this.testBinding)) {
          this.blockedOriginalTest();
          return;
        }
      }
      if (!this.owned) return;
      const b = this.owned,
        i = await this.identity(),
        pending = await this.platform.readTestIntent?.();
      const readOnly =
        !!(pending && same(pending.binding, b)) || !!this.testKey;
      if (!this.capabilitiesValue?.selfTestEnabled && !readOnly) return;
      this.testBinding = b;
      this.testKey ??=
        pending && same(pending.binding, b)
          ? pending.requestKey
          : await this.platform.newRequestKey();
      if (!this.current()) return;
      const key = this.testKey;
      let receipt: SelfTestReceipt;
      if (readOnly) receipt = await this.service.readTest(i, key);
      else {
        await this.platform.storeTestIntent?.({ requestKey: key, binding: b });
        if (!this.current()) return;
        try {
          receipt = await this.service.test(i, b, key);
        } catch {
          receipt = await this.service.readTest(i, key);
        }
      }
      if (!this.current() || !same(await this.platform.getBinding(), b)) return;
      if (receipt.requestKey !== key || !same(receipt, b))
        throw Error('Self-test receipt scope mismatch');
      this.state({
        phase: 'ready',
        message:
          'Trạng thái gửi thử: ' +
          receipt.state +
          '. Kiểm tra thông báo thực tế trên thiết bị.',
        receipt,
        selfTestEnabled: this.capabilitiesValue?.selfTestEnabled === true,
      });
    } catch (error) {
      this.state({
        phase: this.normalBusinessMode() && this.owned ? 'ready' : 'error',
        message:
          error instanceof AppError && error.status === 404
            ? 'Biên nhận lần gửi thử cũ không khả dụng trong tài khoản/phiên hiện tại. Giữ mã gốc để đối soát; không tự gửi lại.'
            : 'Kết quả gửi thử chưa rõ. Giữ mã yêu cầu để đối chiếu; không tự gửi yêu cầu khác.',
      });
    } finally {
      this.busy = false;
    }
  }
  private async signal(data: unknown, click: boolean) {
    const p = click ? decodePushClick(data) : decodePushPayload(data);
    if (!p || !this.current()) return;
    try {
      if (!same(await this.platform.getBinding(), p) || !this.current()) return;
      const current = binding(await this.service.read(await this.identity()));
      if (!current || !same(current, p) || !this.current()) return;
      if (click) {
        if (this.platform.platform === 'ANDROID') {
          const key = JSON.stringify([p.registrationId, p.bindingVersion, p.deliveryId, p.recipientId]);
          if (this.opened.has(key)) return;
          this.opened.add(key);
          if (this.opened.size > 256) this.opened.delete(this.opened.values().next().value!);
        }
        await this.effects.onOpen(p.recipientId);
        return;
      }
      if (this.seen.has(p.deliveryId)) return;
      this.seen.add(p.deliveryId);
      if (this.seen.size > 256)
        this.seen.delete(this.seen.values().next().value!);
      await this.effects.onSignal(p.recipientId, p.content);
    } catch {
      /* A push is a hint; protected P13 remains authoritative. */
    }
  }
  dispose() {
    this.disposed = true;
    clearTimeout(this.refreshTimer);
    this.refreshQueued = false;
    this.stops.forEach(s => s());
    const b = this.owned;
    if (b && !this.hasPreferences() && !this.effects.isCurrent()) this.platform.clearBinding(b).catch(() => undefined);
  }
}
