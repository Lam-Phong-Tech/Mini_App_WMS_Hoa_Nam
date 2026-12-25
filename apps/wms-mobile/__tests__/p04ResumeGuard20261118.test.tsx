// Real owner, resume panel and Android Back callbacks; isolated memory transport.
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { BackHandler } from 'react-native';
import { AppProviders } from '../src/app/App';
import { resetHardwareBackForTest } from '../src/app/useHardwareBack';
import { P04NativeFlow } from '../src/features/inbound/P04NativeFlow';
import { createP04Flow, type P04Run } from '../src/features/inbound/p04Flow';
import { P03Dialog } from '../src/features/scan/P03Dialog';
import { createMemoryBackend, createStorage } from '../src/storage/storage';
import {
  createP04ReviewService,
  P04_REVIEW_SESSION,
} from '../src/web/p04ReviewService';
import type { Session } from '../src/auth/session';
import type { RequestOptions } from '../src/api/client';

// Hardware/camera rendering is separate; owner and P03 presentation stay real.
jest.mock('../src/features/scan/BusinessScanScreen', () => ({
  BusinessScanScreen: (props: object) =>
    require('react').createElement('ScannerOwnerSeam', props),
}));

let tree: Renderer.ReactTestRenderer | undefined;
beforeEach(() => {
  resetHardwareBackForTest();
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockReturnValue({ remove: jest.fn() });
  jest.mocked(global.fetch).mockClear();
});
afterEach(() => {
  if (tree) act(() => tree!.unmount());
  tree = undefined;
  resetHardwareBackForTest();
  jest.restoreAllMocks();
  expect(global.fetch).not.toHaveBeenCalled();
});

async function mountRestored() {
  const storage = createStorage(createMemoryBackend());
  const calls: RequestOptions[] = [];
  const service = createP04ReviewService({ calls });
  let session: Session | undefined = { ...P04_REVIEW_SESSION };
  const getSession = () => session;
  const first = createP04Flow({ service, storage, getSession });
  expect(await first.begin()).toBe(true);
  first.metadata({
    ...first.snapshot().run!.ui,
    name: 'Retained P04',
    note: 'Held owner work',
  });
  expect(await first.next()).toBe(true);
  await first.scan('HN1|SKU=DCJZ2090i|ITEM=RESUME-KEPT', 'MANUAL');
  first.dispose();
  const exit = jest.fn();
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P04NativeFlow
          service={service}
          storage={storage}
          getSession={getSession}
          onExit={exit}
        />
      </AppProviders>,
    );
  });
  const dialog = () => tree!.root.findByType(P03Dialog);
  const journal = () =>
    storage.getObject<P04Run>(
      storage.keys().find((key) => key.startsWith('p04.runs.v1/'))!,
    )!;
  expect(dialog().props.visible).toBe(true);
  expect(dialog().props.panel).toBe('S02');
  return {
    calls,
    dialog,
    journal,
    exit,
    changeSession: () => {
      session = {
        ...P04_REVIEW_SESSION,
        authSessionId: P04_REVIEW_SESSION.userId,
      };
    },
  };
}

function hardwareBack() {
  const registration = jest
    .mocked(BackHandler.addEventListener)
    .mock.calls.find(([event]) => event === 'hardwareBackPress');
  if (!registration) throw new Error('P04 did not register Android Back');
  const event: Parameters<typeof registration[1]>[0] = {
    type: 'hardwareBackPress',
    timeStamp: 1,
  };
  return registration[1](event);
}

test.each(['Tiếp tục phiếu', 'Back', 'Hủy', 'Android Back'])(
  'restored P04 %s safely rejects session change and renders its message',
  async (action) => {
    const f = await mountRestored(),
      original = f.journal(),
      before = f.calls.length;
    f.changeSession();
    act(() => {
      if (action === 'Android Back') expect(hardwareBack()).toBe(true);
      else if (action === 'Back') f.dialog().props.onBack();
      else
        f.dialog()
          .props.actions.find(
            (item: { label: string }) => item.label === action,
          )
          .onPress();
    });

    expect(f.dialog().props.visible).toBe(true);
    expect(f.dialog().props.panel).toBe('S02');
    expect(f.dialog().props.message).toContain('Phiên hoặc kho đã thay đổi');
    expect(JSON.stringify(tree!.toJSON())).toContain(
      'Phiên hoặc kho đã thay đổi',
    );
    const retained = f.journal();
    expect(retained.scope).toEqual(original.scope);
    expect(retained.identity).toEqual(original.identity);
    expect(retained.ui).toEqual(original.ui);
    expect(retained.items).toEqual(original.items);
    expect(retained.saveReceipt).toEqual(original.saveReceipt);
    expect(retained.pending).toEqual(original.pending);
    expect(retained.closed).toBe(false);
    expect(f.calls).toHaveLength(before);
    expect(f.exit).not.toHaveBeenCalled();
  },
);

test.each(['Tiếp tục phiếu', 'Android Back'])(
  'restored P04 %s still resumes unchanged owner without a business request',
  async (action) => {
    const f = await mountRestored(),
      original = f.journal(),
      before = f.calls.length;
    act(() => {
      if (action === 'Android Back') expect(hardwareBack()).toBe(true);
      else
        f.dialog()
          .props.actions.find(
            (item: { label: string }) => item.label === action,
          )
          .onPress();
    });
    expect(f.dialog().props.visible).toBe(false);
    expect(f.journal().scope).toEqual(original.scope);
    expect(f.journal().ui).toEqual(original.ui);
    expect(f.journal().items).toEqual(original.items);
    expect(f.calls).toHaveLength(before);
    expect(f.exit).not.toHaveBeenCalled();
  },
);
