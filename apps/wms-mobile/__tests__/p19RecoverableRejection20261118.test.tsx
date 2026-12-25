import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { AppProviders } from '../src/app/App';
import { P19NativeFlow } from '../src/features/warranty/p19/P19NativeFlow';
import { createP19NativeController } from '../src/features/warranty/p19/p19NativeController';
import type { P19Scope } from '../src/features/warranty/p19/p19Types';
import { linkedServer, scope, id } from './fixtures/p19LinkedServer';

const staleAlert = 'Chưa xác minh được dữ liệu hoặc điều kiện xuất linh kiện.';
let tree: Renderer.ReactTestRenderer | undefined;
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
});

function setup(hold: { code?: string; save?: boolean } = {}) {
  const server = linkedServer();
  const currentScope = { ...scope, permissions: [...scope.permissions] } as P19Scope;
  let sequence = 20;
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const waiting = new Promise<void>(resolve => { started = resolve; });
  const controller = createP19NativeController({
    getScope: () => currentScope,
    caseId: id(4),
    presentation: { caseLabel: 'BH-20261118082417', status: 'CHECKING' },
    uuid: () => id(++sequence),
    offlineRequest: async call => {
      const response = await server.request(call);
      if ((hold.code && call.path.endsWith('/resolve-code') && call.body?.raw_code === hold.code) ||
          (hold.save && call.method === 'PUT')) {
        started();
        await gate;
      }
      return response;
    },
  });
  server.options.resolvers = {
    'BOX-COV-004': {
      resolved: false, eligible_for_issue: false, eligible_for_component_issue: false,
      eligibility_code: 'COMPONENT_BOX_EMPTY', eligibility_message: 'Hộp đã hết linh kiện.',
    },
    'BOX-RPTW-001': {
      resolved: false, eligible_for_issue: false, eligible_for_component_issue: false,
      eligibility_code: 'COMPONENT_SKU_INACTIVE', eligibility_message: 'Linh kiện đã ngừng hoạt động.',
    },
    'BOX-COV-001': {
      resolved: false, eligible_for_issue: false, eligible_for_component_issue: false,
      eligibility_code: 'COMPONENT_SKU_INACTIVE', eligibility_message: 'Linh kiện đã ngừng hoạt động.',
    },
    'BOX-SEED-0001': { available_qty: 38 },
  };
  return { controller, server, currentScope, release, waiting };
}

async function rejected(h: ReturnType<typeof setup>) {
  await h.controller.initialize();
  expect((await h.controller.flow.scan('BOX-COV-004')).kind).toBe('invalid');
  expect(h.controller.snapshot().error?.code).toBe('COMPONENT_BOX_EMPTY');
}

test('verified BOX resolve clears only the earlier rejection and retains held codes', async () => {
  const h = setup();
  await h.controller.initialize();
  await h.controller.flow.scan('ITEM1');
  const held = h.controller.snapshot().lines;
  for (const raw of ['BOX-COV-004', 'BOX-RPTW-001', 'BOX-COV-001']) {
    expect((await h.controller.flow.scan(raw)).kind).toBe('invalid');
    expect(h.controller.snapshot().error).not.toBeNull();
  }
  expect((await h.controller.flow.scan('BOX-SEED-0001')).kind).toBe('quantity');
  expect(h.controller.snapshot().error).toBeNull();
  expect(h.controller.snapshot().pending?.available).toBe(38);
  expect(h.controller.snapshot().lines).toEqual(held);
  expect(h.server.writes).toBe(0);
});

test('accepted quantity clears its prior recoverable rejection without dropping held codes', async () => {
  const h = setup();
  await h.controller.initialize();
  await h.controller.flow.scan('ITEM1');
  await h.controller.flow.scan('BOX-SEED-0001');
  expect(h.controller.flow.quantity(39).kind).toBe('invalid');
  expect(h.controller.snapshot().error?.code).toBe('COMPONENT_BOX_INSUFFICIENT');
  expect(h.controller.snapshot().counts).toEqual({ codes: 1, quantity: 1 });
  expect(h.controller.flow.quantity(1).kind).toBe('accepted');
  expect(h.controller.snapshot().error).toBeNull();
  expect(h.controller.snapshot().lines.map(row => [row.code, row.quantity])).toEqual([
    ['ITEM1', 1], ['BOX-SEED-0001', 1],
  ]);
  expect(h.controller.snapshot().pending).toBeNull();
  expect(h.server.writes).toBe(0);
});

test('verified UNIT acceptance supersedes a recoverable rejection', async () => {
  const h = setup();
  await rejected(h);
  expect((await h.controller.flow.scan('ITEM1')).kind).toBe('accepted');
  expect(h.controller.snapshot().error).toBeNull();
  expect(h.controller.snapshot().counts).toEqual({ codes: 1, quantity: 1 });
});

test('another rejection replaces the old reason and stays visible without verified success', async () => {
  const h = setup();
  await rejected(h);
  expect((await h.controller.flow.scan('BOX-RPTW-001')).kind).toBe('invalid');
  expect(h.controller.snapshot().error?.code).toBe('COMPONENT_SKU_INACTIVE');
  h.controller.flow.cancelQuantity();
  expect(h.controller.snapshot().error?.code).toBe('COMPONENT_SKU_INACTIVE');
  expect(h.controller.snapshot().counts.codes).toBe(0);
});

test('a fresh guard error arriving during a valid resolve is not erased by its completion', async () => {
  const h = setup({ code: 'ITEM2' });
  await rejected(h);
  const resolving = h.controller.flow.scan('ITEM2');
  await h.waiting;
  expect(h.controller.flow.quantity(1).kind).toBe('invalid');
  const fresh = h.controller.snapshot().error;
  expect(fresh?.code).toBe('P19_WRITE_LOCKED');
  h.release();
  expect((await resolving).kind).toBe('accepted');
  expect(h.controller.snapshot().error).toEqual(fresh);
});

test('late valid response in an old scope neither clears the rejection nor adds a held code', async () => {
  const h = setup({ code: 'ITEM2' });
  await h.controller.initialize();
  await h.controller.flow.scan('ITEM1');
  await h.controller.flow.scan('BOX-COV-004');
  const before = h.controller.snapshot();
  const resolving = h.controller.flow.scan('ITEM2');
  await h.waiting;
  h.currentScope.authSessionId = id(99);
  h.release();
  expect((await resolving).kind).toBe('stale');
  expect(h.controller.snapshot().error).toEqual(before.error);
  expect(h.controller.snapshot().lines).toEqual(before.lines);
});

test('valid resolve does not hide an unverified response error', async () => {
  const h = setup();
  await h.controller.initialize();
  (h.server.options as { resolvePatch: Record<string, unknown> | null }).resolvePatch = {
    warehouse_id: id(99),
  };
  expect((await h.controller.flow.scan('ITEM1')).kind).toBe('invalid');
  const unverified = h.controller.snapshot().error;
  expect(unverified?.code).toBe('P19_RESPONSE_INVALID');
  h.server.options.resolvePatch = null;
  expect((await h.controller.flow.scan('ITEM2')).kind).toBe('accepted');
  expect(h.controller.snapshot().error).toEqual(unverified);
});

test.each([403, 500])('valid resolve does not dismiss an earlier HTTP %s failure as a code rejection', async status => {
  const h = setup();
  await h.controller.initialize();
  (h.server.options as {
    responsePatch: ((response: any, call: any) => void) | null;
  }).responsePatch = (response: any, call: any) => {
    if (call.path.endsWith('/resolve-code')) {
      response.status = status;
      response.body = { success: false, error: { code: 'TEST_TRANSPORT_FAILURE' } };
    }
  };
  expect((await h.controller.flow.scan('ITEM1')).kind).toBe('invalid');
  const failure = h.controller.snapshot().error;
  expect(failure?.code).toBe('TEST_TRANSPORT_FAILURE');
  h.server.options.responsePatch = null;
  expect((await h.controller.flow.scan('ITEM2')).kind).toBe('accepted');
  expect(h.controller.snapshot().error).toEqual(failure);
});

test('pending SAVE cannot be cleared or edited by another scan or quantity addition', async () => {
  const h = setup({ save: true });
  await h.controller.initialize();
  await h.controller.flow.scan('ITEM1');
  const saving = h.controller.flow.prepareReview();
  await h.waiting;
  const pending = h.controller.snapshot();
  try {
    expect(pending.busy).toBe(true);
    expect(pending.request?.command).toBe('SAVE');
    expect((await h.controller.flow.scan('ITEM2')).kind).toBe('invalid');
    expect(h.controller.flow.quantity(1).kind).toBe('invalid');
    expect(h.controller.snapshot().request).toEqual(pending.request);
    expect(h.controller.snapshot().lines).toEqual(pending.lines);
    expect(h.controller.snapshot().error).not.toBeNull();
  } finally {
    h.release();
    await saving;
  }
});

test('UNKNOWN SAVE preserves its original request, warning and held codes after blocked edits', async () => {
  const h = setup();
  await h.controller.initialize();
  await h.controller.flow.scan('ITEM1');
  (h.server.options as any).lose = 'SAVE';
  await h.controller.flow.prepareReview();
  const unknown = h.controller.snapshot();
  expect(unknown.unknown).toBe(true);
  expect((await h.controller.flow.scan('ITEM2')).kind).toBe('invalid');
  expect(h.controller.flow.quantity(1).kind).toBe('invalid');
  expect(h.controller.snapshot().unknown).toBe(true);
  expect(h.controller.snapshot().error).not.toBeNull();
  expect(h.controller.snapshot().request).toEqual(unknown.request);
  expect(h.controller.snapshot().lines).toEqual(unknown.lines);
  expect(h.server.writes).toBe(1);
});

async function press(label: string) {
  await act(async () => {
    const button = tree!.root.findAllByProps({ accessibilityLabel: label })
      .find(node => typeof node.props.onPress === 'function');
    if (!button || button.props.disabled) throw Error('Unavailable ' + label);
    await button.props.onPress();
  });
}
async function field(label: string, value: string) {
  await act(async () => {
    tree!.root.findAllByType(TextInput)
      .find(node => node.props.accessibilityLabel === label)!.props.onChangeText(value);
  });
}
const text = () => JSON.stringify(tree!.toJSON());

test('live-sequence regression: rejected BOX alerts clear on valid resolve/add while fresh quantity errors remain', async () => {
  const h = setup();
  await act(async () => {
    tree = Renderer.create(<AppProviders>
      <P19NativeFlow controller={h.controller} scanAvailable={false} onBack={() => {}} />
    </AppProviders>);
    await h.controller.initialize();
  });
  await press('Nhập tay');
  for (const raw of ['BOX-COV-004', 'BOX-RPTW-001', 'BOX-COV-001']) {
    await field('Mã linh kiện hoặc mã hộp', raw);
    await press('Kiểm tra mã');
    expect(h.controller.snapshot().error).not.toBeNull();
    await press('Sửa mã vừa nhập');
    expect(text()).toContain(staleAlert);
  }
  await field('Mã linh kiện hoặc mã hộp', 'BOX-SEED-0001');
  await press('Kiểm tra mã');
  expect(text()).not.toContain(staleAlert);
  expect(h.controller.snapshot().pending?.available).toBe(38);
  await field('Số lượng linh kiện cần xuất', '39');
  expect(text()).toContain('Số lượng vượt phần còn có thể chọn của hộp trong phiếu.');
  const confirm = tree!.root.findAllByProps({ accessibilityLabel: 'Xác nhận số lượng' })
    .find(node => typeof node.props.onPress === 'function')!;
  expect(confirm.props.disabled).toBe(true);
  expect(h.controller.snapshot().counts.codes).toBe(0);
  await field('Số lượng linh kiện cần xuất', '1');
  await press('Xác nhận số lượng');
  expect(text()).not.toContain(staleAlert);
  expect(h.controller.snapshot().error).toBeNull();
  expect(h.controller.snapshot().counts).toEqual({ codes: 1, quantity: 1 });
  expect(h.controller.snapshot().lines[0].code).toBe('BOX-SEED-0001');
  expect(h.server.writes).toBe(0);
});
