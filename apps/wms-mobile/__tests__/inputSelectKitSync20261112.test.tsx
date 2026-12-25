import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AppProviders } from '../src/app/App';
import { clearSession, setSession } from '../src/auth/session';
import { Input } from '../src/ui/Input';
import { Select } from '../src/ui/Select';
import { Dialog } from '../src/ui/Dialog';
import { Sheet } from '../src/ui/Sheet';
import { Text } from '../src/ui/Text';
import { UI_KIT_COLORS } from '../src/theme/uiKitV3';
import { P09Action } from '../src/features/warranty/P09Presentation';
import { WarrantyCaseDetail } from '../src/features/warranty/WarrantyCaseDetail';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
import { caseRow as p09CaseRow, envelope as p09Envelope, harness as p09Harness, id as p09Id, pageMeta as p09PageMeta } from './fixtures/p09Mock';

const root = resolve(__dirname, '..');

beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession({
    accessToken: 'offline-token',
    userId: p09Id(1),
    authSessionId: p09Id(2),
    activeWarehouseId: p09Id(3),
  });
});

afterEach(() => {
  clearSession();
});

test('global.css uses flush 2px focus glow on inputs/selects instead of protruding 5px outline-offset ring', () => {
  const css = readFileSync(resolve(root, 'src/web/global.css'), 'utf8');
  expect(css).toContain('-webkit-text-size-adjust: 100%');
  expect(css).toContain('input:focus');
  expect(css).toContain('textarea[data-hn-input]');
  expect(css).toContain("[data-hn-select='field'][data-hn-disabled='false']:focus-visible");
  const focusWithinBlock = css.slice(
    css.indexOf(":where(div):has(> [data-hn-input='inner']:not([data-hn-quiet='true'])[data-hn-disabled='false']):focus-within"),
    css.indexOf(':where(div):has(> [data-hn-input=\'inner\'][data-hn-quiet=\'true\']'),
  );
  expect(focusWithinBlock).toContain('outline: none !important');
  expect(focusWithinBlock).not.toContain('outline-offset: 3px');
  expect(focusWithinBlock).not.toContain('outline-offset:3px');
  expect(focusWithinBlock).toContain('box-shadow: 0 0 0 2px');
});

test('Input uses >=6px gap and multiline defaults to minHeight>=88 with top alignment instead of locked 48px height', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <Input
          label="Ghi chú"
          helperText="Không bắt buộc · 0/200"
          multiline
          value=""
          onChangeText={() => undefined}
        />
      </AppProviders>,
    );
  });
  try {
    const outer = tree.root.findAllByType(View)[0];
    expect(StyleSheet.flatten(outer.props.style).gap).toBeGreaterThanOrEqual(6);
    const frame = tree.root.findAllByType(View).find(n => StyleSheet.flatten(n.props.style)?.borderWidth === 1)!;
    const frameStyle = StyleSheet.flatten(frame.props.style);
    expect(frameStyle.height).toBeUndefined();
    expect(frameStyle.minHeight).toBeGreaterThanOrEqual(88);
    expect(frameStyle.overflow).toBe('hidden');
    const ti = tree.root.findByType(TextInput);
    expect(ti.props.textAlignVertical).toBe('top');
  } finally {
    await act(async () => tree.unmount());
  }
});

test('Select matches Input label/disabled/error tokens and wraps long option text cleanly', async () => {
  const original = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  let tree!: Renderer.ReactTestRenderer;
  const trigger = () =>
    tree.root.findAll(
      n => typeof n.props.onPress === 'function' && String(n.props.accessibilityLabel ?? '').startsWith('Phường/Xã: '),
    )[0];
  try {
    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <Select
            label="Phường/Xã"
            disabled
            disabledPlaceholder="Chọn tỉnh/thành trước"
            options={[{ value: '1', label: 'Phường Nguyễn Trung Trực, Quận Ba Đình, Hà Nội — tên rất dài' }]}
            onChange={() => undefined}
          />
        </AppProviders>,
      );
    });
    const label = tree.root.findAllByType(Text).find(n => n.props.children === 'Phường/Xã')!;
    expect(StyleSheet.flatten(label.props.style).fontSize).toBe(14);
    expect(trigger().props.dataSet).toMatchObject({ hnSelect: 'field', hnDisabled: 'true' });
    expect(StyleSheet.flatten(trigger().props.style).borderColor).toBe(UI_KIT_COLORS['action.disabled.border']);

    await act(async () => {
      tree.update(
        <AppProviders>
          <Select
            label="Phường/Xã"
            value="1"
            options={[{ value: '1', label: 'Phường Nguyễn Trung Trực, Quận Ba Đình, Hà Nội — tên rất dài' }]}
            onChange={() => undefined}
          />
        </AppProviders>,
      );
    });
    await act(async () => {
      trigger().props.onPress();
    });
    const optionText = tree.root
      .findAllByType(Text)
      .find(n => n.props.children === 'Phường Nguyễn Trung Trực, Quận Ba Đình, Hà Nội — tên rất dài' && StyleSheet.flatten(n.props.style)?.flexShrink === 1);
    expect(optionText).toBeDefined();
    expect(StyleSheet.flatten(optionText!.props.style).flex).toBe(1);
  } finally {
    await act(async () => tree?.unmount());
    Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
  }
});

test('Dialog and Sheet add scroll breathing room so focus rings are not clipped on edges', async () => {
  let dTree!: Renderer.ReactTestRenderer;
  let sTree!: Renderer.ReactTestRenderer;
  await act(async () => {
    dTree = Renderer.create(
      <AppProviders>
        <Dialog visible title="Test" onDismiss={() => undefined}>
          <Input label="A" value="" onChangeText={() => undefined} />
        </Dialog>
      </AppProviders>,
    );
    sTree = Renderer.create(
      <AppProviders>
        <Sheet visible title="Test" onDismiss={() => undefined}>
          <Input label="B" value="" onChangeText={() => undefined} />
        </Sheet>
      </AppProviders>,
    );
  });
  try {
    expect(StyleSheet.flatten(dTree.root.findByType(ScrollView).props.contentContainerStyle).paddingHorizontal).toBeGreaterThanOrEqual(2);
    expect(StyleSheet.flatten(sTree.root.findByType(ScrollView).props.contentContainerStyle).paddingHorizontal).toBeGreaterThanOrEqual(2);
  } finally {
    await act(async () => {
      dTree.unmount();
      sTree.unmount();
    });
  }
});

test('WarrantyCaseDetail Cập nhật xử lý multiline inputs expand cleanly with non-cramped typography', async () => {
  const caseData = {
    ...p09CaseRow(),
    status: 'REPAIRING' as const,
  };
  const h = p09Harness((o: { path: string }) =>
    o.path.endsWith('/' + caseData.warranty_case_id)
      ? p09Envelope(caseData)
      : p09Envelope([], { ...p09PageMeta, total: 0 }),
  );
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <WarrantyCaseDetail
          service={h.service}
          warrantyCase={caseData}
          onBack={jest.fn()}
        />
      </AppProviders>,
    );
  });
  try {
    const updateBtn = tree.root
      .findAllByType(P09Action)
      .find(n => n.props.label === 'Cập nhật xử lý')!;
    await act(async () => {
      updateBtn.props.onPress();
    });
    const inputs = tree.root.findAllByType(Input);
    expect(inputs).toHaveLength(2);
    for (const inp of inputs) {
      expect(inp.props.multiline).toBe(true);
      expect(inp.props.fieldHeight).toBeGreaterThanOrEqual(96);
      expect(StyleSheet.flatten(inp.props.inputStyle).fontSize).toBe(15);
    }
  } finally {
    await act(async () => tree.unmount());
  }
});
