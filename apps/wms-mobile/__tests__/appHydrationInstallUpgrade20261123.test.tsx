/** Isolated secure-store/renderer cases; no device, local server or live login. */
const mockSecureRead = jest.fn();
const mockSecureWrite = jest.fn();
jest.mock('../src/auth/secureRefreshToken', () => ({
  readSecureRefreshToken: (...args: unknown[]) => mockSecureRead(...args),
  writeSecureRefreshToken: (...args: unknown[]) => mockSecureWrite(...args),
  clearSecureRefreshToken: jest.fn(async () => undefined),
}));
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { AppShell } from '../src/app/AppShell';
import { Button } from '../src/ui/Button';
import { clearSession, getSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting } from '../src/storage/storage';
import { resetServerClock } from '../src/auth/serverClock';
import { resetShiftState } from '../src/shift/shiftState';
import { resetTierCheckForTesting, setTierCheckForTesting } from '../src/services/wms/tierCheck';
import * as queries from '../src/services/wms/queries';
import * as shifts from '../src/services/wms/workShift';
import { apiClient } from '../src/api/client';
import { seedInstallUpgradeJournals } from '../test-utils/installUpgradeJournals';

let tree: Renderer.ReactTestRenderer | undefined;
let retainedBytes: Record<string,string> = {};
const owner = { userId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',authSessionId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',activeWarehouseId:'cccccccc-cccc-4ccc-8ccc-cccccccccccc' };
const never = () => new Promise<never>(() => undefined);
function deferred<T>() { let resolve!: (value:T)=>void; const promise=new Promise<T>(yes=>{resolve=yes;}); return {promise,resolve}; }
const rendered = () => JSON.stringify(tree!.toJSON());
async function mount(saved=true) {
  if (saved) setSession({ accessToken:'fixture-public-access', ...owner });
  const store=getAppStorage(); store.setObject('p04.runs.v1/held',{pending:{key:'original-key',body:{note:'Giữ nguyên'},outcome:'UNKNOWN'}});
  const bytes=store.getString('p04.runs.v1/held');
  retainedBytes=seedInstallUpgradeJournals(owner);
  await act(async()=>{tree=Renderer.create(<AppProviders><AppShell/></AppProviders>);});
  return bytes;
}
async function retry() {
  const button=tree!.root.findAllByType(Button).find(n=>n.props.label==='Thử lại');
  expect(button).toBeDefined(); await act(async()=>button!.props.onPress());
}
beforeEach(()=>{
  jest.useFakeTimers(); setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();resetServerClock();resetShiftState();
  mockSecureRead.mockReset().mockImplementation(never);
  mockSecureWrite.mockReset().mockResolvedValue(undefined);retainedBytes={};
  setTierCheckForTesting({status:'matched',expected:'dev-test',reported:'dev-test'});
  jest.spyOn(queries,'fetchCurrentUser').mockImplementation(never);
  jest.spyOn(shifts,'fetchCurrentWorkShift').mockImplementation(never);
  jest.spyOn(apiClient,'get').mockImplementation(never);
});
afterEach(async()=>{await act(async()=>tree?.unmount());tree=undefined;for(const[key,bytes]of Object.entries(retainedBytes))expect(getAppStorage().getString(key)).toBe(bytes);clearSession();resetShiftState();resetServerClock();resetTierCheckForTesting();jest.restoreAllMocks();jest.clearAllTimers();jest.useRealTimers();});

test('fresh install with empty auth goes to Login without reading secure credentials or changing retained work',async()=>{
  const bytes=await mount(false);
  expect(rendered()).toContain('Đăng nhập để bắt đầu phiên làm việc');
  expect(mockSecureRead).not.toHaveBeenCalled();
  expect(getAppStorage().getString('p04.runs.v1/held')).toBe(bytes);
});

test('upgrade secure read cannot leave the startup screen waiting forever; timeout preserves data and keeps business admission closed',async()=>{
  const bytes=await mount(); await act(async()=>jest.advanceTimersByTime(15000));
  expect(rendered()).toContain('Chưa khôi phục được phiên đăng nhập');
  expect(rendered()).not.toContain('Đăng nhập để bắt đầu phiên làm việc');
  expect(tree!.root.findAllByType(Button).some(n=>n.props.label==='Thử lại')).toBe(true);
  expect(mockSecureRead).toHaveBeenCalledTimes(1);
  expect(queries.fetchCurrentUser).not.toHaveBeenCalled();
  expect(shifts.fetchCurrentWorkShift).not.toHaveBeenCalled();
  expect(apiClient.get).not.toHaveBeenCalled();
  expect(getSession()).toMatchObject(owner);
  expect(getAppStorage().getString('p04.runs.v1/held')).toBe(bytes);
});

test('retry while the original secure read is pending waits for that same read; it does not issue duplicate credential operations',async()=>{
  const read=deferred<string>();mockSecureRead.mockReturnValue(read.promise);
  const bytes=await mount(); await act(async()=>jest.advanceTimersByTime(15000)); await retry();
  expect(mockSecureRead).toHaveBeenCalledTimes(1);
  await act(async()=>read.resolve('fixture-secure-refresh'));
  expect(rendered()).toContain('Đang khôi phục ca làm việc');
  expect(queries.fetchCurrentUser).toHaveBeenCalledTimes(1);
  expect(shifts.fetchCurrentWorkShift).not.toHaveBeenCalled();
  expect(getAppStorage().getString('p04.runs.v1/held')).toBe(bytes);
});

test('a late secure reply after timeout does not automatically leave the recovery panel or request business context',async()=>{
  const read=deferred<string>();mockSecureRead.mockReturnValue(read.promise);
  const bytes=await mount(); await act(async()=>jest.advanceTimersByTime(15000));
  await act(async()=>read.resolve('fixture-secure-refresh'));
  expect(rendered()).toContain('Chưa khôi phục được phiên đăng nhập');
  expect(queries.fetchCurrentUser).not.toHaveBeenCalled();
  expect(getAppStorage().getString('p04.runs.v1/held')).toBe(bytes);
});

test('a rejected secure read offers safe retry and does not silently route to Login or remove the saved family',async()=>{
  mockSecureRead.mockRejectedValueOnce(new Error('fixture secure read failure'));
  const bytes=await mount();
  expect(rendered()).toContain('Chưa khôi phục được phiên đăng nhập');
  expect(rendered()).not.toContain('Đăng nhập để bắt đầu phiên làm việc');
  expect(getSession()).toMatchObject(owner);
  expect(getAppStorage().getString('p04.runs.v1/held')).toBe(bytes);
});

test('retry after a settled secure-store failure reads again and still requires fresh identity/current verification',async()=>{
  mockSecureRead.mockRejectedValueOnce(new Error('fixture read failed')).mockResolvedValueOnce('fixture-refreshed-secure-value');
  const bytes=await mount(); await retry();
  expect(mockSecureRead).toHaveBeenCalledTimes(2);
  expect(rendered()).toContain('Đang khôi phục ca làm việc');
  expect(queries.fetchCurrentUser).toHaveBeenCalledTimes(1);
  expect(shifts.fetchCurrentWorkShift).not.toHaveBeenCalled();
  expect(getSession()).toMatchObject(owner);
  expect(getAppStorage().getString('p04.runs.v1/held')).toBe(bytes);
});

test('retry after a timed-out read has already settled re-reads the secure store instead of adopting a cached stale result',async()=>{
  const first=deferred<string>();mockSecureRead.mockReturnValueOnce(first.promise).mockResolvedValueOnce('fixture-current-secure-value');
  const bytes=await mount();await act(async()=>jest.advanceTimersByTime(15000));
  await act(async()=>first.resolve('fixture-earlier-secure-value'));
  expect(queries.fetchCurrentUser).not.toHaveBeenCalled();
  await retry();expect(mockSecureRead).toHaveBeenCalledTimes(2);
  expect(getSession()!.refreshToken).toBe('fixture-current-secure-value');
  expect(getAppStorage().getString('p04.runs.v1/held')).toBe(bytes);
});

test('unmount while secure restoration is pending prevents a late reply from starting auth or shift reads',async()=>{
  const read=deferred<string>();mockSecureRead.mockReturnValue(read.promise);
  const bytes=await mount();await act(async()=>tree!.unmount());tree=undefined;
  await act(async()=>{jest.advanceTimersByTime(15000);read.resolve('fixture-late-secure-value');});
  expect(queries.fetchCurrentUser).not.toHaveBeenCalled();
  expect(shifts.fetchCurrentWorkShift).not.toHaveBeenCalled();
  expect(apiClient.get).not.toHaveBeenCalled();
  expect(getAppStorage().getString('p04.runs.v1/held')).toBe(bytes);
});

test('pending legacy credential migration stays single-flight across timeout and repeated Retry',async()=>{
  const write=deferred<void>();mockSecureWrite.mockReturnValue(write.promise);
  setSession({accessToken:'fixture-legacy-access',...owner});
  getAppStorage().setObject('auth.session',{...getSession(),refreshToken:'fixture-legacy-refresh'});
  const original=getAppStorage().getString('auth.session');
  await mount(false);await act(async()=>jest.advanceTimersByTime(15000));
  await retry();await act(async()=>jest.advanceTimersByTime(15000));await retry();
  expect(mockSecureWrite).toHaveBeenCalledTimes(1);expect(mockSecureRead).not.toHaveBeenCalled();
  expect(getAppStorage().getString('auth.session')).toBe(original);
  await act(async()=>write.resolve());
  expect(mockSecureWrite).toHaveBeenCalledTimes(1);
  expect(getAppStorage().getObject<Record<string,unknown>>('auth.session')!.refreshToken).toBeUndefined();
  expect(rendered()).toContain('Đang khôi phục ca làm việc');
});

test('a rejected legacy migration retains plaintext until an explicit successful retry persists it securely',async()=>{
  mockSecureWrite.mockRejectedValueOnce(new Error('fixture secure write rejected')).mockResolvedValueOnce(undefined);
  setSession({accessToken:'fixture-legacy-access',...owner});
  getAppStorage().setObject('auth.session',{...getSession(),refreshToken:'fixture-legacy-refresh'});
  const original=getAppStorage().getString('auth.session');await mount(false);
  expect(rendered()).toContain('Chưa khôi phục được phiên đăng nhập');
  expect(getAppStorage().getString('auth.session')).toBe(original);
  await retry();expect(mockSecureWrite).toHaveBeenCalledTimes(2);expect(mockSecureRead).not.toHaveBeenCalled();
  expect(getAppStorage().getObject<Record<string,unknown>>('auth.session')!.refreshToken).toBeUndefined();
});
