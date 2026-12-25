import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { AppProviders } from '../src/app/App';
import { P04Frame, P04Action } from '../src/features/inbound/P04Frame';
import { P04Icon } from '../src/features/inbound/P04Icon';
import { P05ReviewContent } from '../src/features/outbound/P05ReviewContent';
import { P05ResultContent } from '../src/features/outbound/P05ResultContent';
import { P05CreateNativeFlow } from '../src/features/outbound/P05CreateNativeFlow';
import { createP05CreateOwner } from '../src/features/outbound/p05CreateOwner';
import { Button } from '../src/ui/Button';
import { HN_UI } from '../src/theme/uiKitV3';
import { createMemoryBackend, createStorage } from '../src/storage/storage';

let tree: Renderer.ReactTestRenderer | undefined;

afterEach(async () => {
  jest.restoreAllMocks();
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
});

test('P05 Web uses compact header and action heights while keeping native metrics intact', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P04Frame
          assetPack
          title="Xuất kho"
          step={1}
          onBack={() => undefined}
          footer={<P04Action label="Bắt đầu soạn hàng" onPress={() => undefined} />}
        >
          <View />
        </P04Frame>
      </AppProviders>,
    );
  });

  const btn = tree!.root.findByType(Button);
  const btnStyle = StyleSheet.flatten(btn.props.style) as { minHeight?: number };
  expect(btnStyle.minHeight).toBe(44);
  const header = tree!.root.findByProps({ accessibilityRole: 'header' });
  expect(StyleSheet.flatten(header.props.style).fontSize).toBe(18);
});

test('P05ReviewContent only highlights scanned count green when complete, not while missing items', async () => {
  const accepted = [
    {
      raw: 'RAW-1',
      itemId: 'i1',
      skuId: 's1',
      sku: 'SKU-1',
      skuName: 'SP 1',
      source: 'MANUAL' as const,
      quantity: 1 as const,
    },
  ];
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P05ReviewContent
          documentNo="PX-0005"
          warehouse="Kho A"
          recipient="Đại lý A"
          phone="0901234567"
          address="Hà Nội"
          group="Nhóm A"
          planned={10}
          accepted={accepted}
        />
      </AppProviders>,
    );
  });

  const qtyCard = tree!.root.findByProps({ testID: 'p05-review-quantity' });
  const countNode = qtyCard
    .findAllByType(Text)
    .find(node => node.props.children === 1)!;
  expect(StyleSheet.flatten(countNode.props.style).color).toBe(HN_UI.textPrimary);

  await act(async () => {
    tree!.update(
      <AppProviders>
        <P05ReviewContent
          documentNo="PX-0005"
          warehouse="Kho A"
          recipient="Đại lý A"
          phone="0901234567"
          address="Hà Nội"
          group="Nhóm A"
          planned={1}
          accepted={accepted}
        />
      </AppProviders>,
    );
  });
  const completeNode = qtyCard
    .findAllByType(Text)
    .filter(node => node.props.children === 1)[1]!;
  expect(StyleSheet.flatten(completeNode.props.style).color).toBe(HN_UI.success);
});

test('P05ResultContent avoids double sheet+body padding on web', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P05ResultContent
          documentNo="PX-0005"
          warehouseName="Kho A"
          count={10}
          planned={10}
          sentAt="2026-11-12T10:00:00Z"
          current={null}
          onRead={() => undefined}
        />
      </AppProviders>,
    );
  });
  const body = tree!.root.findByProps({ testID: 'p05-result-content' });
  expect(StyleSheet.flatten(body.props.style).padding).toBe(2);
  const monitor = tree!.root
    .findAllByType(P04Icon)
    .find(i => i.props.name === 'monitor')!;
  expect(monitor.props.size).toBe(26);
});

test('P05CreateNativeFlow Step 1 omits "Đang soạn" label before draft version exists', async () => {
  const storage = createStorage(createMemoryBackend());
  const owner = createP05CreateOwner({ storage });
  owner.initialize = jest.fn(async () => true);
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P05CreateNativeFlow owner={owner} onExit={() => undefined} />
      </AppProviders>,
    );
  });
  expect(JSON.stringify(tree!.toJSON())).not.toContain('Đang soạn');
});
