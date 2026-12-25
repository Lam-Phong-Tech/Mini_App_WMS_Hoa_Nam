import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Platform, StyleSheet } from 'react-native';
import { AppProviders } from '../src/app/App';
import { createP04Flow } from '../src/features/inbound/p04Flow';
import { InboundCreateScreen } from '../src/features/inbound/InboundCreateScreen';
import { InboundReviewScreen } from '../src/features/inbound/InboundReviewScreen';
import { InboundResultScreen } from '../src/features/inbound/InboundResultScreen';
import { P04ScanPresentation } from '../src/features/inbound/P04ScanPresentation';
import { P04Frame } from '../src/features/inbound/P04Frame';
import { initialInboundDraft } from '../src/features/inbound/inboundDraft';
import { createMemoryBackend, createStorage } from '../src/storage/storage';
import { createP04ReviewService, P04_REVIEW_SESSION } from '../src/web/p04ReviewService';

jest.mock('../src/services/geo/useGeo', () => ({
  useProvinces: () => ({ items: [], phase: 'ready', reload: jest.fn() }),
  useWards: () => ({ items: [], phase: 'ready', reload: jest.fn() }),
}));

let tree: Renderer.ReactTestRenderer | undefined;

afterEach(async () => {
  if (tree) {
    await act(async () => {
      tree?.unmount();
    });
    tree = undefined;
  }
  jest.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    tree = Renderer.create(<AppProviders>{element}</AppProviders>);
  });
}

test('P04Frame caps web width at 494px without stretching full tablet/desktop', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  await mount(
    <P04Frame assetPack step={1} footer={null}>
      {null}
    </P04Frame>,
  );
  const frame = tree!.root.findByProps({ testID: 'P04.S01' });
  const flat = StyleSheet.flatten(frame.props.style);
  expect(flat.maxWidth).toBe(494);
});

test('p04Flow allows shortening an over-200 note while blocking equal/longer over-limit edits', async () => {
  const storage = createStorage(createMemoryBackend());
  const service = createP04ReviewService();
  const longNote = 'A'.repeat(210);
  const flow = createP04Flow({
    service,
    storage,
    getSession: () => P04_REVIEW_SESSION,
  });
  await flow.begin(undefined, { supplierId: null, note: longNote });
  const ui = flow.snapshot().run!.ui;
  expect(flow.metadata({ ...ui, note: longNote })).toBe(false);
  expect(flow.metadata({ ...ui, note: 'A'.repeat(211) })).toBe(false);
  expect(flow.metadata({ ...ui, note: 'A'.repeat(209) })).toBe(true);
  expect(flow.snapshot().run!.ui.note).toHaveLength(209);
  flow.dispose();
});

test('S01 avoids infinite warehouse loading text when warehouseId is bound without name', async () => {
  await mount(
    <InboundCreateScreen
      draft={{ ...initialInboundDraft, warehouseId: 'w-1', warehouseName: undefined }}
      supplierLoader={jest.fn(async () => ({ items: [], total: 0 }))}
      onChange={jest.fn()}
      onContinue={jest.fn()}
    />,
  );
  const out = JSON.stringify(tree!.toJSON());
  expect(out).not.toContain('Đang xác minh kho…');
  expect(out).toContain('Chưa xác nhận kho');
});

test.each(['inbound', 'outbound'] as const)('S02 keeps the %s camera frame responsive at its shared aspect ratio', async operation => {
  await mount(
    <P04ScanPresentation
      operation={operation}
      attempts={[]}
      quantity={0}
      codeCount={0}
      manual={false}
      filter="all"
      all={false}
      busy={false}
      tools={null}
      footer={null}
      onBack={jest.fn()}
      onFilter={jest.fn()}
      onAll={jest.fn()}
      onContext={jest.fn()}
    />,
  );
  const cam = tree!.root.findByProps({ testID: 'p04-camera-frame' });
  const flat = StyleSheet.flatten(cam.props.style);
  expect(flat.width).toBe('100%');
  expect(typeof flat.height).not.toBe('number');
  expect(flat.minHeight).toBe(200);
  expect(flat.aspectRatio).toBeCloseTo(16 / 9, 5);
});

test('S03 exposes desktop delete button without spamming onViewChange on initial mount', async () => {
  const onRemove = jest.fn();
  const onViewChange = jest.fn();
  const draft = {
    ...initialInboundDraft,
    warehouseId: 'w-1',
    warehouseName: 'Kho A',
    codes: [
      {
        key: 'k-1',
        raw: 'HN1|SKU=SKU-A|ITEM=IT-1',
        sku: 'SKU-A',
        item: 'IT-1',
        quantity: 1,
        source: 'MANUAL' as const,
        at: 10,
      },
    ],
  };
  await mount(
    <InboundReviewScreen
      draft={draft}
      documentRef="PN-0001"
      onRemoveNewestSku={onRemove}
      onViewChange={onViewChange}
      onRecord={jest.fn()}
    />,
  );
  expect(onViewChange).not.toHaveBeenCalled();
  const del = tree!.root.findByProps({
    accessibilityLabel: 'Xoá mã mới nhất của SKU-A',
  });
  await act(async () => {
    del.props.onPress({ stopPropagation: jest.fn() });
  });
  expect(onRemove).toHaveBeenCalledWith('SKU-A');
});

test('S04 removes double horizontal padding cleanly', async () => {
  await mount(
    <InboundResultScreen
      documentName="PN-0001"
      documentRef="PN-0001"
      warehouseName="Kho A"
      codeCount={2}
      outcome="posted"
      onHome={jest.fn()}
      onNext={jest.fn()}
    />,
  );
  const summary = tree!.root.findByProps({ testID: 'p04-result-summary' });
  expect(StyleSheet.flatten(summary.props.style).paddingHorizontal).toBe(14);
});
