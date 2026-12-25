import React from 'react';
import { Switch } from 'react-native';
import R, { act } from 'react-test-renderer';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { NotificationDeliverySettings } from '../src/features/notifications/delivery/NotificationDeliverySettings';
import type { NotificationDeliveryModel } from '../src/features/notifications/delivery/useNotificationDelivery';
import { Button } from '../src/ui/Button';
import {Dialog} from '../src/ui/Dialog';

const base: NotificationDeliveryModel = {
  state: { phase: 'ready', message: 'Request-ID INTERNAL', canDisable: true },
  enable: () => {},
  disable: () => {},
  refresh: () => {},
  selfTest: () => {},
};
async function press(tree: R.ReactTestRenderer, label: string) {
  await act(async () => {
    tree.root
      .findAll(
        n =>
          n.props.accessibilityLabel === label &&
          typeof n.props.onPress === 'function',
      )[0]
      .props.onPress();
  });
}
async function mount(model: NotificationDeliveryModel) {
  let tree!: R.ReactTestRenderer;
  await act(async () => {
    tree = R.create(
      <ThemeProvider>
        <NotificationDeliverySettings model={model} />
      </ThemeProvider>,
    );
  });
  await press(tree, 'Thông báo thiết bị');
  return tree;
}

test('an unresolved local request reference is visible only in support and never labelled a successful receipt', async () => {
  const tree = await mount({...base, state: {...base.state,
    historicalTestReference: {requestKey: 'LOCAL-OLD-KEY', registrationId: 'OLD-BINDING', bindingVersion: 2}}});
  try {
    expect(JSON.stringify(tree.toJSON())).not.toContain('LOCAL-OLD-KEY');
    await press(tree, 'Thông tin hỗ trợ');
    const view = JSON.stringify(tree.toJSON());
    expect(view).toContain('LOCAL-OLD-KEY');
    expect(view).toContain('OLD-BINDING');
    expect(view).toContain('Chưa xác minh tài khoản/phiên sở hữu yêu cầu cũ');
    expect(view).not.toContain('Mã đối chiếu:');
  } finally {await act(async () => tree.unmount());}
});

test('primary settings hide historical TEST and diagnostics until support is expanded', async () => {
  const actions: string[] = [];
  const tree = await mount({
    ...base,
    state: {
      ...base.state,
      canReconcile: true,
      selfTestEnabled: false,
      receipt: { requestKey: 'RECEIPT-KEY' } as any,
    },
    diagnose: () => actions.push('diagnose'),
    diagnosticMessage: 'Request-ID DIAGNOSTIC',
  });
  try {
    const primary = JSON.stringify(tree.toJSON());
    expect(primary).not.toContain('INTERNAL');
    expect(primary).not.toContain('RECEIPT-KEY');
    expect(primary).not.toContain('DIAGNOSTIC');
    expect(tree.root.findAllByType(Button).map(n => n.props.label)).toEqual([
      'Đóng',
    ]);
    const disclosure = () =>
      tree.root.findAll(
        n =>
          n.props.accessibilityLabel === 'Thông tin hỗ trợ' &&
          typeof n.props.onPress === 'function',
      )[0];
    expect(disclosure().props.accessibilityState.expanded).toBe(false);
    expect(actions).toEqual([]);
    await press(tree, 'Thông tin hỗ trợ');
    expect(disclosure().props.accessibilityState.expanded).toBe(true);
    const support = JSON.stringify(tree.toJSON());
    expect(support).toContain('INTERNAL');
    expect(support).toContain('RECEIPT-KEY');
    expect(support).toContain('DIAGNOSTIC');
    expect(tree.root.findAllByType(Button).map(n => n.props.label)).toEqual([
      'Đối chiếu lần gửi thử',
      'Kiểm tra lại',
      'Chẩn đoán FCM (chỉ đọc)',
      'Đóng',
    ]);
    await press(tree, 'Đóng');
    await press(tree, 'Thông báo thiết bị');
    expect(disclosure().props.accessibilityState.expanded).toBe(false);
    expect(JSON.stringify(tree.toJSON())).not.toContain('RECEIPT-KEY');
    expect(actions).toEqual([]);
  } finally {
    await act(async () => tree.unmount());
  }
});

test('saved ON remains switchable OFF when the backend is unavailable', async () => {
  const actions: string[] = [];
  const tree = await mount({
    ...base,
    state: {
      phase: 'unavailable',
      message: 'Request-ID BACKEND',
      canDisable: false,
      preferenceSupported: true,
      preferenceEnabled: true,
      permission: 'granted',
    },
    disable: () => actions.push('disable'),
  });
  try {
    const toggle = tree.root.findByType(Switch);
    expect(toggle.props.accessibilityLabel).toBe('Thông báo hệ thống');
    expect(toggle.props.value).toBe(true);
    expect(toggle.props.disabled).toBe(false);
    expect(JSON.stringify(tree.toJSON())).toContain(
      'Chưa thể kết nối dịch vụ thông báo',
    );
    await act(async () => toggle.props.onValueChange(false));
    expect(actions).toEqual(['disable']);
  } finally {
    await act(async () => tree.unmount());
  }
});

test('saved OFF overrides an old binding and enabling never replays historical TEST', async () => {
  const actions: string[] = [];
  const tree = await mount({
    ...base,
    state: {
      phase: 'off',
      message: 'Đăng ký cũ đã hủy',
      canDisable: true,
      preferenceSupported: true,
      preferenceEnabled: false,
      canEnrollNormal: true,
      canReconcile: true,
      selfTestEnabled: false,
    },
    enable: () => actions.push('enroll-business'),
    selfTest: () => actions.push('read-old-test'),
  });
  try {
    const toggle = tree.root.findByType(Switch);
    expect(toggle.props.value).toBe(false);
    expect(toggle.props.disabled).toBe(false);
    expect(JSON.stringify(tree.toJSON())).toContain('Tắt');
    expect(actions).toEqual([]);
    await act(async () => toggle.props.onValueChange(true));
    expect(actions).toEqual(['enroll-business']);
    await press(tree, 'Thông tin hỗ trợ');
    const buttons = tree.root.findAllByType(Button);
    const history = buttons.find(
      n => n.props.label === 'Đối chiếu lần gửi thử',
    );
    expect(history).toBeDefined();
    expect(
      buttons.some(n => n.props.label === 'Gửi thử đến thiết bị này'),
    ).toBe(false);
    await act(async () => history!.props.onPress());
    expect(actions).toEqual(['enroll-business', 'read-old-test']);
  } finally {
    await act(async () => tree.unmount());
  }
});

test.each([
  { phase: 'checking' as const, diagnosticBusy: false },
  { phase: 'busy' as const, diagnosticBusy: false },
  { phase: 'ready' as const, diagnosticBusy: true },
])(
  'switch prevents controller reentry during $phase / diagnostic=$diagnosticBusy',
  async ({ phase, diagnosticBusy }) => {
    const actions: string[] = [];
    const tree = await mount({
      ...base,
      state: {
        ...base.state,
        phase,
        preferenceSupported: true,
        preferenceEnabled: true,
      },
      diagnosticBusy,
      disable: () => actions.push('disable'),
    });
    try {
      const toggle = tree.root.findByType(Switch);
      expect(toggle.props.disabled).toBe(true);
      await act(async () => toggle.props.onValueChange(false));
      expect(actions).toEqual([]);
    } finally {
      await act(async () => tree.unmount());
    }
  },
);

test.each([
  { permission: 'denied' as const, channelImportance: 4 },
  { permission: 'granted' as const, channelImportance: 0 },
])(
  'OS blocking is distinct from saved ON ($permission / $channelImportance)',
  async ({ permission, channelImportance }) => {
    const actions: string[] = [];
    const tree = await mount({
      ...base,
      state: {
        ...base.state,
        preferenceSupported: true,
        preferenceEnabled: true,
        permission,
        channelImportance,
      },
      openSettings: () => actions.push('settings'),
    });
    try {
      expect(tree.root.findByType(Switch).props.value).toBe(true);
      expect(JSON.stringify(tree.toJSON())).toContain('đang chặn thông báo');
      await press(tree, 'Mở cài đặt hệ thống');
      expect(actions).toEqual(['settings']);
    } finally {
      await act(async () => tree.unmount());
    }
  },
);

test.each(['off', 'busy'] as const)(
  'saved ON with default permission offers settings recovery while %s',
  async phase => {
    const actions: string[] = [];
    const tree = await mount({
      ...base,
      state: {
        phase,
        message: 'Cần quyền hệ thống',
        canDisable: false,
        preferenceSupported: true,
        preferenceEnabled: true,
        permission: 'default',
      },
      openSettings: () => actions.push('settings'),
      enable: () => actions.push('enable'),
      disable: () => actions.push('disable'),
    });
    try {
      expect(tree.root.findByType(Switch).props.value).toBe(true);
      const recovery = tree.root
        .findAllByType(Button)
        .find(n => n.props.label === 'Mở cài đặt hệ thống');
      expect(recovery).toBeDefined();
      expect(recovery!.props.disabled).toBe(phase === 'busy');
      expect(actions).toEqual([]);
      if (phase === 'off') {
        expect(JSON.stringify(tree.toJSON())).toContain(
          'Cần cấp quyền hệ thống',
        );
        await press(tree, 'Mở cài đặt hệ thống');
        expect(actions).toEqual(['settings']);
      }
    } finally {
      await act(async () => tree.unmount());
    }
  },
);

test('legacy models derive the switch from binding and preserve capability gating', async () => {
  const tree = await mount({
    ...base,
    state: {
      phase: 'unavailable',
      message: 'Web unavailable',
      canDisable: false,
    },
  });
  try {
    expect(tree.root.findByType(Switch).props.value).toBe(false);
    expect(tree.root.findByType(Switch).props.disabled).toBe(true);
  } finally {
    await act(async () => tree.unmount());
  }
});

test('long support details leave Close in the fixed dialog footer', async () => {
  const tree = await mount({...base, diagnosticMessage: 'Read-only diagnostic '.repeat(60),
    state: {...base.state, historicalTestReference: {requestKey: 'OLD-KEY', registrationId: 'OLD-BINDING', bindingVersion: 1}}});
  try {
    await press(tree, 'Thông tin hỗ trợ');
    const footer = tree.root.findByType(Dialog).props.footer as React.ReactElement<any>;
    expect(React.isValidElement(footer)).toBe(true);
    expect(footer.type).toBe(Button);expect(footer.props.label).toBe('Đóng');
    await act(async () => footer.props.onPress());
    expect(tree.root.findByType(Dialog).props.visible).toBe(false);
    await press(tree, 'Thông báo thiết bị');
    expect(JSON.stringify(tree.toJSON())).not.toContain('OLD-KEY');
  } finally {await act(async () => tree.unmount());}
});
