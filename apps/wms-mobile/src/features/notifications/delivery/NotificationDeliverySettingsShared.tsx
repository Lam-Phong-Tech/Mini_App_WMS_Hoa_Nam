import React, { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Dialog } from '../../../ui/Dialog';
import { Button } from '../../../ui/Button';
import { Text } from '../../../ui/Text';
import { HN_UI } from '../../../theme/uiKitV3';
import type { NotificationDeliveryModel } from './useNotificationDelivery';
export function NotificationDeliverySettings({
  model,
}: {
  model: NotificationDeliveryModel;
}) {
  const [visible, setVisible] = useState(false),
    [supportExpanded, setSupportExpanded] = useState(false),
    s = model.state,
    busy =
      s.phase === 'checking' ||
      s.phase === 'busy' ||
      model.diagnosticBusy === true,
    enabled = s.preferenceEnabled ?? !!s.canDisable,
    switchDisabled =
      busy || (!s.preferenceSupported && !enabled && s.phase === 'unavailable'),
    systemBlocked =
      enabled && (s.permission === 'denied' || s.channelImportance === 0);
  const close = () => {
    setVisible(false);
    setSupportExpanded(false);
  };
  let status: string;
  if (s.preferenceEnabled === false || (!enabled && s.phase === 'off'))
    status = 'Đã tắt thông báo trên thiết bị này.';
  else if (systemBlocked)
    status =
      'Hệ thống đang chặn thông báo. Mở cài đặt để cho phép nhận thông báo.';
  else if (s.phase === 'checking' || s.phase === 'busy')
    status = 'Đang cập nhật thông báo…';
  else if (enabled && s.permission === 'default')
    status = 'Cần cấp quyền hệ thống để nhận thông báo.';
  else if (s.phase === 'unavailable' || s.phase === 'error')
    status =
      'Chưa thể kết nối dịch vụ thông báo. Ứng dụng sẽ kiểm tra lại khi mở.';
  else if (enabled && s.phase === 'ready')
    status = 'Đã sẵn sàng nhận thông báo hệ thống.';
  else if (enabled) status = 'Đang chuẩn bị nhận thông báo hệ thống.';
  else status = 'Đã tắt thông báo trên thiết bị này.';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Thông báo thiết bị"
        onPress={() => {
          setSupportExpanded(false);
          setVisible(true);
        }}
        style={{
          minWidth: 48,
          minHeight: 48,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <Text style={{ color: HN_UI.onBrand, fontSize: 14 }}>Thiết bị</Text>
      </Pressable>
      <Dialog visible={visible} title="Thông báo hệ thống" onDismiss={close}
        footer={<Button label="Đóng" variant="secondary" onPress={close} />}>
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text>Thông báo hệ thống</Text>
              <Text>{enabled ? 'Bật' : 'Tắt'}</Text>
            </View>
            <Switch
              accessibilityLabel="Thông báo hệ thống"
              value={enabled}
              disabled={switchDisabled}
              onValueChange={value => {
                if (switchDisabled) return;
                if (value) model.enable();
                else model.disable();
              }}
            />
          </View>
          <Text accessibilityLiveRegion="polite">{status}</Text>
          {(systemBlocked || (enabled && s.permission === 'default')) &&
            model.openSettings && (
              <Button
                label="Mở cài đặt hệ thống"
                variant="secondary"
                onPress={model.openSettings}
                disabled={busy}
              />
            )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Thông tin hỗ trợ"
            accessibilityState={{ expanded: supportExpanded }}
            onPress={() => setSupportExpanded(value => !value)}
            style={{ minHeight: 48, justifyContent: 'center' }}
          >
            <Text style={{ color: HN_UI.primary }}>
              Thông tin hỗ trợ {supportExpanded ? '▴' : '▾'}
            </Text>
          </Pressable>
          {supportExpanded && (
            <View style={{ gap: 12 }}>
              <Text accessibilityLiveRegion="polite">{s.message}</Text>
              {s.receipt && <Text>Mã đối chiếu: {s.receipt.requestKey}</Text>}
              {!s.receipt && s.historicalTestReference && <View style={{gap: 4}}>
                <Text selectable>Mã yêu cầu cũ trên máy: {s.historicalTestReference.requestKey}</Text>
                <Text selectable>Đăng ký gốc: {s.historicalTestReference.registrationId} · v{s.historicalTestReference.bindingVersion}</Text>
                <Text>Chưa xác minh tài khoản/phiên sở hữu yêu cầu cũ. Đây không phải biên nhận gửi thành công.</Text>
              </View>}
              {(s.canReconcile || (s.canDisable && s.selfTestEnabled)) && (
                <Button
                  label={
                    s.receipt || s.canReconcile
                      ? 'Đối chiếu lần gửi thử'
                      : 'Gửi thử đến thiết bị này'
                  }
                  onPress={model.selfTest}
                  disabled={busy}
                />
              )}
              <Button
                label="Kiểm tra lại"
                variant="secondary"
                onPress={model.refresh}
                disabled={busy}
              />
              {model.diagnose && (
                <Button
                  label="Chẩn đoán FCM (chỉ đọc)"
                  variant="secondary"
                  onPress={model.diagnose}
                  disabled={busy}
                />
              )}
              {model.diagnosticMessage && (
                <Text accessibilityLiveRegion="polite">
                  {model.diagnosticMessage}
                </Text>
              )}
            </View>
          )}
        </View>
      </Dialog>
    </>
  );
}
