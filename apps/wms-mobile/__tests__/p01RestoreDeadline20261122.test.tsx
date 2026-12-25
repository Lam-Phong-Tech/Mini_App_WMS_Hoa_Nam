import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {StyleSheet, Text as NativeText} from 'react-native';
import {AppProviders} from '../src/app/App';
import {
  SessionConfirmationScreen,
  type SessionConfirmationScreenProps,
} from '../src/features/auth/SessionConfirmationScreen';
import {Button} from '../src/ui/Button';
import {AppError} from '../src/errors/AppError';
import {clearSession, setSession} from '../src/auth/session';
import {resetShiftState} from '../src/shift/shiftState';
import {
  createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting,
} from '../src/storage/storage';
import type {ReadOptions} from '../src/services/wms/readOnlyClient';
import type {CurrentUser, Page, Warehouse} from '../src/services/wms/types';
import type {WorkShift} from '../src/services/wms/workShift';

const warehouseId = '11111111-1111-4111-8111-111111111111';
const user: CurrentUser = {
  id: '22222222-2222-4222-8222-222222222222',
  auth_session_id: '33333333-3333-4333-8333-333333333333',
  active_warehouse_id: warehouseId,
  warehouse_context: {status: 'READY'},
  name: 'Tài khoản đã xác minh',
};
const shift: WorkShift = {
  shift_id: '44444444-4444-4444-8444-444444444444',
  actor_id: user.id!, auth_session_id: user.auth_session_id!,
  warehouse_id: warehouseId, status: 'ACTIVE', preview_ready: true,
  started_at: '2026-11-22T09:00:00+07:00',
};
const retained = {
  'work-shift.start.pending': JSON.stringify({
    actorId: user.id, authSessionId: user.auth_session_id,
    warehouseId, idempotencyKey: '55555555-5555-4555-8555-555555555555',
    body: {warehouse_id: warehouseId}, outcome: 'UNKNOWN',
  }),
  'shift.end.check-only:retained-original': '{"outcome":"UNKNOWN","key":"original-end"}',
  'business.UNKNOWN': '{"body":{"original":true},"key":"original-business"}',
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: Error) => void;
  const promise = new Promise<T>((yes, no) => {resolve = yes; reject = no;});
  return {promise, resolve, reject};
}
let tree: Renderer.ReactTestRenderer | undefined;
let scheduled: jest.SpyInstance, cleared: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers();
  scheduled = jest.spyOn(global, 'setTimeout');
  cleared = jest.spyOn(global, 'clearTimeout');
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession({accessToken: 'offline-only', userId: user.id,
    authSessionId: user.auth_session_id, activeWarehouseId: warehouseId});
  resetShiftState();
  Object.entries(retained).forEach(([key, value]) => getAppStorage().setString(key, value));
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  clearSession();
  resetShiftState();
  jest.restoreAllMocks();
  jest.clearAllTimers();
  jest.useRealTimers();
});
async function mount(overrides: Partial<Omit<SessionConfirmationScreenProps,
  'onContinue' | 'onIdentityResolved' | 'onLoggedOut'>> = {}) {
  const me = deferred<CurrentUser>();
  const current = deferred<WorkShift | null>();
  const catalog = deferred<Page<Warehouse>>();
  const signals: AbortSignal[] = [];
  const remember = (options?: ReadOptions) => {
    if (options?.signal) signals.push(options.signal);
  };
  const fetchUser = jest.fn((options?: ReadOptions) => {remember(options); return me.promise;});
  const fetchShift = jest.fn((options?: ReadOptions) => {remember(options); return current.promise;});
  const fetchWarehouses = jest.fn((options?: ReadOptions) => {remember(options); return catalog.promise;});
  const onContinue = jest.fn(), onIdentityResolved = jest.fn(), onLoggedOut = jest.fn();
  const startShift = jest.fn(), switchContext = jest.fn();
  const logoutFn = jest.fn(() => new Promise<never>(() => {}));
  const props = {fetchUser, fetchShift, fetchWarehouses, startShift,
    switchContext, logoutFn, onContinue, onIdentityResolved, onLoggedOut,
    restoring: true, contextEnabled: true, ...overrides};
  await act(async () => {
    tree = Renderer.create(<AppProviders><SessionConfirmationScreen {...props}/></AppProviders>);
  });
  return {me, current, catalog, signals, ...props};
}
const text = () => JSON.stringify(tree!.toJSON());
const button = (label: string) => tree!.root.findAllByType(Button)
  .find(node => node.props.label === label)!;
const startButton = () => tree!.root.findAllByType(Button)
  .find(node => node.props.accessibilityLabel === 'Bắt đầu ca')!;
const loading = () => tree!.root.findAll(node =>
  node.props.testID === 'P01.session.restore-loading').length > 0;
const advance = async (ms: number) => {await act(async () => {jest.advanceTimersByTime(ms);});};
function expectReadTimersCleared() {
  const timers = scheduled.mock.calls.flatMap((args, index) =>
    args[1] === 15000 ? [scheduled.mock.results[index]!.value] : []);
  expect(timers.length).toBeGreaterThan(0);
  timers.forEach(timer => expect(cleared).toHaveBeenCalledWith(timer));
}
function expectNoCommands(v: Awaited<ReturnType<typeof mount>>) {
  expect(v.startShift).not.toHaveBeenCalled();
  expect(v.switchContext).not.toHaveBeenCalled();
  Object.entries(retained).forEach(([key, value]) =>
    expect(getAppStorage().getString(key)).toBe(value));
}

test.each(['identity', 'current'] as const)(
  'whole read bootstrap leaves a never-settling %s stage after 15 seconds', async phase => {
    const v = await mount();
    if (phase === 'current') await act(async () => v.me.resolve(user));
    await advance(14999);
    expect(loading()).toBe(true);
    await advance(1);
    expect(loading()).toBe(false);
    expect(text()).toContain(phase === 'identity'
      ? 'Chưa xác minh được tài khoản' : 'Chưa xác minh được ca làm việc');
    expect(button('Thử lại')).toBeDefined();
    expect(startButton().props.disabled).toBe(true);
    expect(v.onContinue).not.toHaveBeenCalled();
    expect(v.signals.length).toBeGreaterThan(0);
    expect(v.signals.every(signal => signal.aborted)).toBe(true);
    expectNoCommands(v);
  },
);

test('identity and current share one deadline instead of receiving 15 seconds each', async () => {
  const v = await mount();
  await advance(10000);
  await act(async () => v.me.resolve(user));
  await advance(5000);
  expect(loading()).toBe(false);
  expect(text()).toContain('Chưa xác minh được ca làm việc');
  expectNoCommands(v);
});

test.each(['identity', 'current'] as const)(
  'deadline phase error wins when the %s transport rejects immediately on abort', async phase => {
    const abortingRead = (options?: ReadOptions) => new Promise<never>((_, reject) => {
      options?.signal?.addEventListener('abort', () =>
        reject(new AppError({kind: 'cancelled', message: 'Transport aborted'})));
    });
    const v = await mount(phase === 'identity'
      ? {fetchUser: abortingRead} : {fetchShift: abortingRead});
    if (phase === 'current') await act(async () => v.me.resolve(user));
    await advance(15000);
    expect(loading()).toBe(false);
    expect(text()).toContain(phase === 'identity'
      ? 'Chưa xác minh được tài khoản' : 'Chưa xác minh được ca làm việc');
    expect(startButton().props.disabled).toBe(true);
    expectNoCommands(v);
  },
);

test('late identity after timeout cannot publish identity or start further reads', async () => {
  const v = await mount();
  await advance(15000);
  await act(async () => v.me.resolve({...user, name: 'Danh tính đến muộn'}));
  expect(v.onIdentityResolved).not.toHaveBeenCalled();
  expect(v.fetchShift).not.toHaveBeenCalled();
  expect(v.fetchWarehouses).not.toHaveBeenCalled();
  expect(v.onContinue).not.toHaveBeenCalled();
  expect(text()).not.toContain('Danh tính đến muộn');
  expectNoCommands(v);
});

test('two immediate retries keep only the latest read and ignore late older identities', async () => {
  const first = deferred<CurrentUser>(), second = deferred<CurrentUser>(), latest = deferred<CurrentUser>();
  const signals: AbortSignal[] = [];
  let readIndex = 0;
  const fetchUser = jest.fn((options?: ReadOptions) => {
    if (options?.signal) signals.push(options.signal);
    return [first, second, latest][readIndex++]!.promise;
  });
  const v = await mount({fetchUser});
  await advance(15000);
  expect(button('Thử lại')).toBeDefined();
  const retry = button('Thử lại').props.onPress;
  await act(async () => {retry(); retry();});
  await act(async () => {
    first.resolve({...user, name: 'Ancienne identité'});
    second.resolve({...user, name: 'Superseded identity'});
  });
  expect(loading()).toBe(true);
  expect(v.onIdentityResolved).not.toHaveBeenCalled();
  expect(v.fetchShift).not.toHaveBeenCalled();
  await advance(14999);
  expect(loading()).toBe(true);
  await act(async () => {latest.resolve({...user, name: 'Latest identity'}); v.current.resolve(null);});
  expect(loading()).toBe(false);
  expect(text()).toContain('Latest identity');
  expect(text()).not.toContain('Superseded identity');
  expect(v.onIdentityResolved).toHaveBeenCalledTimes(1);
  expect(v.onContinue).not.toHaveBeenCalled();
  expect(signals.map(signal => signal.aborted)).toEqual([true, true, false]);
  expectReadTimersCleared();
  expectNoCommands(v);
});

test('late current and warehouse replies cannot replace a successful retry presentation', async () => {
  const oldCurrent = deferred<WorkShift | null>(), newCurrent = deferred<WorkShift | null>();
  const oldCatalog = deferred<Page<Warehouse>>();
  const v = await mount({
    fetchUser: jest.fn().mockResolvedValue(user),
    fetchShift: jest.fn().mockReturnValueOnce(oldCurrent.promise).mockReturnValueOnce(newCurrent.promise),
    fetchWarehouses: jest.fn().mockReturnValueOnce(oldCatalog.promise)
      .mockResolvedValue({items: [{id: warehouseId, name: 'Kho của lần đọc mới', status: 'ACTIVE'}]}),
  });
  await advance(15000);
  expect(button('Thử lại')).toBeDefined();
  await act(async () => button('Thử lại').props.onPress());
  await act(async () => newCurrent.resolve(null));
  expect(text()).toContain('Kho của lần đọc mới');
  await act(async () => {
    oldCurrent.resolve(shift);
    oldCatalog.resolve({items: [{id: warehouseId, name: 'Kho đến muộn', status: 'ACTIVE'}]});
  });
  expect(text()).toContain('Kho của lần đọc mới');
  expect(text()).not.toContain('Kho đến muộn');
  expect(v.onContinue).not.toHaveBeenCalled();
  expectNoCommands(v);
});

test.each(['identity', 'current'] as const)(
  'late %s after timeout alone cannot admit Home or update presentation', async phase => {
    const v = await mount();
    if (phase === 'current') await act(async () => v.me.resolve(user));
    const identityCalls = v.onIdentityResolved.mock.calls.length;
    await advance(15000);
    const timedOutView = text();
    await act(async () => {
      v.me.resolve({...user, name: 'Late user'});
      v.current.resolve(shift);
      v.catalog.resolve({items: [{id: warehouseId, name: 'Late warehouse'}]});
    });
    expect(text()).toBe(timedOutView);
    expect(v.onContinue).not.toHaveBeenCalled();
    expect(v.onIdentityResolved).toHaveBeenCalledTimes(identityCalls);
    expectNoCommands(v);
  },
);

test.each([
  ['logout', 'identity'], ['logout', 'current'],
  ['unmount', 'identity'], ['unmount', 'current'],
] as const)('%s cancels the deadline and fences late %s replies', async (exit, phase) => {
  const v = await mount();
  if (phase === 'current') await act(async () => v.me.resolve(user));
  const identityCalls = v.onIdentityResolved.mock.calls.length;
  if (exit === 'logout') {
    const press = button('Đăng xuất').props.onPress;
    await act(async () => {press(); press();});
    expect(v.logoutFn).toHaveBeenCalledTimes(1);
    expect(v.onLoggedOut).toHaveBeenCalledTimes(1);
  } else {
    await act(async () => tree!.unmount());
    tree = undefined;
  }
  expectReadTimersCleared();
  expect(v.signals.length).toBeGreaterThan(0);
  expect(v.signals.every(signal => signal.aborted)).toBe(true);
  await advance(20000);
  await act(async () => {
    v.me.resolve(user); v.current.resolve(shift);
    v.catalog.resolve({items: [{id: warehouseId, name: 'Late warehouse'}]});
  });
  expect(v.onContinue).not.toHaveBeenCalled();
  expect(v.onIdentityResolved).toHaveBeenCalledTimes(identityCalls);
  expectNoCommands(v);
});

test('exact READY ACTIVE proof admits once and clears the read deadline without commands', async () => {
  const v = await mount();
  await act(async () => {v.me.resolve(user); v.current.resolve(shift);});
  expect(v.onContinue).toHaveBeenCalledTimes(1);
  expect(v.onContinue).toHaveBeenCalledWith(shift);
  expectReadTimersCleared();
  await advance(20000);
  expect(text()).not.toContain('Chưa xác minh được');
  expectNoCommands(v);
});

test('READY current:null reveals explicit confirmation and preserves original UNKNOWN journals', async () => {
  const v = await mount();
  await act(async () => {v.me.resolve(user); v.current.resolve(null);});
  expect(loading()).toBe(false);
  expect(startButton().props.disabled).toBe(false);
  expect(v.onContinue).not.toHaveBeenCalled();
  expectReadTimersCleared();
  expectNoCommands(v);
});

test('single REQUIRED warehouse resolves to explicit CTA without auto context, current or commands', async () => {
  const v = await mount();
  await act(async () => v.me.resolve({...user, active_warehouse_id: null,
    warehouse_context: {status: 'REQUIRED'}, available_warehouses: [
      {warehouse_id: warehouseId, status: 'ACTIVE', name: 'Kho được cấp'},
    ]}));
  expect(loading()).toBe(false);
  expect(startButton().props.disabled).toBe(false);
  expect(v.fetchShift).not.toHaveBeenCalled();
  expect(v.onContinue).not.toHaveBeenCalled();
  expectReadTimersCleared();
  expectNoCommands(v);
});

test.each([
  {actor_id: 'foreign-actor'}, {auth_session_id: 'foreign-family'},
  {warehouse_id: 'foreign-warehouse'}, {preview_ready: false},
  {status: 'ENDED' as const},
])('deadline handling retains exact shift admission for %j', async wrong => {
  const v = await mount();
  await act(async () => {v.me.resolve(user); v.current.resolve({...shift, ...wrong});});
  expect(loading()).toBe(false);
  expect(startButton().props.disabled).toBe(true);
  expect(v.onContinue).not.toHaveBeenCalled();
  expectReadTimersCleared();
  expectNoCommands(v);
});

test('pending same-owner END still fences START after read timeout and successful null retry', async () => {
  const endKey = 'shift.end.check-only:' + JSON.stringify({
    actorId: user.id, authSessionId: user.auth_session_id, warehouseId,
  });
  getAppStorage().setString(endKey, '{"outcome":"UNKNOWN","key":"same-owner-end"}');
  const v = await mount();
  await advance(15000);
  expect(button('Thử lại')).toBeDefined();
  await act(async () => button('Thử lại').props.onPress());
  await act(async () => {v.me.resolve(user); v.current.resolve(null);});
  expect(startButton().props.disabled).toBe(true);
  expect(getAppStorage().getString(endKey)).toBe('{"outcome":"UNKNOWN","key":"same-owner-end"}');
  expectNoCommands(v);
});

test('stale read retry cannot reset the explicit START latch or create a second command', async () => {
  const pendingStart = deferred<WorkShift>();
  const v = await mount({startShift: jest.fn(() => pendingStart.promise)});
  await advance(15000);
  expect(button('Thử lại')).toBeDefined();
  const staleRetry = button('Thử lại').props.onPress;
  await act(async () => staleRetry());
  await act(async () => {v.me.resolve(user); v.current.resolve(null);});
  const pressStart = startButton().props.onPress;
  await act(async () => {pressStart(); pressStart(); staleRetry();});
  expect(v.startShift).toHaveBeenCalledTimes(1);
  expect(v.fetchUser).toHaveBeenCalledTimes(2);
  expectReadTimersCleared();
  expect(v.onContinue).not.toHaveBeenCalled();
  expect(getAppStorage().getObject('work-shift.start.pending')).toMatchObject({
    idempotencyKey: '55555555-5555-4555-8555-555555555555',
    body: {warehouse_id: warehouseId}, outcome: 'IN_FLIGHT',
  });
});

test('restoring logout has a bounded full-width action region and normal complete multiline label', async () => {
  await mount();
  const action = button('Đăng xuất');
  const region = action.parent!;
  const bounds = StyleSheet.flatten(region.props.style);
  expect(bounds.width).toBe('100%');
  expect(bounds.maxWidth).toBeGreaterThanOrEqual(240);
  expect(bounds.maxWidth).toBeLessThanOrEqual(400);
  expect(StyleSheet.flatten(action.props.style).width).toBe('100%');
  expect(action.props.fitLabel).not.toBe(true);
  const label = action.findAllByType(NativeText).find(node => node.props.children === 'Đăng xuất')!;
  expect(label.props.numberOfLines).toBeUndefined();
  expect(label.props.adjustsFontSizeToFit).not.toBe(true);
});

test('a settled read failure stays recoverable and releases its deadline', async () => {
  const v = await mount();
  await act(async () => v.me.reject(new AppError({kind: 'network', message: 'Offline'})));
  expect(loading()).toBe(false);
  expect(button('Thử lại')).toBeDefined();
  expect(startButton().props.disabled).toBe(true);
  expectReadTimersCleared();
  expectNoCommands(v);
});

test('a synchronously throwing injected identity read cannot leave an unhandled cancellation', async () => {
  const v = await mount({fetchUser: () => {
    throw new AppError({kind: 'network', message: 'Synchronous read failure'});
  }});
  await new Promise<void>(resolve =>
    jest.requireActual<typeof import('timers')>('timers').setImmediate(resolve));
  expect(loading()).toBe(false);
  expect(button('Thử lại')).toBeDefined();
  expect(v.onIdentityResolved).not.toHaveBeenCalled();
  expectReadTimersCleared();
  expectNoCommands(v);
});
