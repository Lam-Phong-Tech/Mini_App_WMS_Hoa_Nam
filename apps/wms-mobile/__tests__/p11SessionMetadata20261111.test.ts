import { parseSessionInfo } from '../src/features/profile/P11SecurityScreens';

test('unavailable session metadata never becomes a sample device or location', () => {
  const result = parseSessionInfo({deviceLabel: null, userAgent: null, location: null} as any);
  expect(result).toEqual({name: 'Chưa có thông tin thiết bị', os: null, location: 'Chưa có thông tin vị trí', app: 'Chưa xác minh ứng dụng'});
});
test('session metadata uses the values actually returned and only parses supplied versions', () => {
  const result = parseSessionInfo({deviceLabel: 'Điện thoại kho', userAgent: 'Mozilla/5.0 (Linux; Android 13; Mobile)', location: 'TP.HCM'} as any);
  expect(result.name).toBe('Điện thoại kho');
  expect(result.os).toBe('Android');
  expect(result.location).toBe('TP.HCM');
});

import { readCurrentBrowserDevice } from '../src/features/profile/currentBrowserDevice';
test('browser model and platform version use current browser hints', async () => {
  const nav = {userAgentData: {getHighEntropyValues: async () => ({model:'2206122SC',platform:'Android',platformVersion:'13.0.0'})}};
  expect(await readCurrentBrowserDevice(nav)).toEqual({model:'2206122SC',marketingName:'Xiaomi 12S Pro',os:'Android 13.0.0'});
  expect(await readCurrentBrowserDevice({})).toEqual({});
});

test('unknown or ambiguous models do not acquire a made-up device name', async () => {
  const { lookupDeviceMarketingName } = await import('../src/features/profile/currentBrowserDevice');
  expect(await lookupDeviceMarketingName('not-a-real-device-code-xyz')).toBeUndefined();
  expect(await lookupDeviceMarketingName('2210132G')).toBe('Xiaomi 13 Pro');
});
