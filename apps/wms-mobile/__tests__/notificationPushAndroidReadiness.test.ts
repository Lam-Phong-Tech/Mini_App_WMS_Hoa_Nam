import { DeviceEventEmitter, NativeModules } from 'react-native';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { notificationPush } from '../src/native/notificationPush';

afterEach(() => {
  delete NativeModules.HnNotificationPush;
});

test('only active message subscriptions admit foreground delivery, including mixed listener cleanup', async () => {
  const readiness: boolean[] = [];
  const received: unknown[] = [];
  NativeModules.HnNotificationPush = {
    addListener: () => {},
    removeListeners: () => {},
    consumeClick: async () => null,
    setForegroundMessageListenerReady: (ready: boolean) =>
      readiness.push(ready),
  };
  const stopToken = notificationPush.onTokenChange!(() => {});
  const stopClick = notificationPush.onClick(() => {});
  expect(readiness).toEqual([]);
  const stopFirst = notificationPush.onMessage(d => received.push(d));
  const stopSecond = notificationPush.onMessage(d => received.push(d));
  try {
    expect(readiness).toEqual([true]);
    stopToken();
    stopClick();
    stopFirst();
    stopFirst();
    expect(readiness).toEqual([true]);
    DeviceEventEmitter.emit('HnNotificationMessage', { hint: 'fixture' });
    expect(received).toEqual([{ hint: 'fixture' }]);
    stopSecond();
    expect(readiness).toEqual([true, false]);
    DeviceEventEmitter.emit('HnNotificationMessage', { hint: 'after-dispose' });
    expect(received).toEqual([{ hint: 'fixture' }]);
  } finally {
    stopFirst();
    stopSecond();
    stopToken();
    stopClick();
  }
});

test('missing native module creates no foreground admission state for a later bridge', () => {
  delete NativeModules.HnNotificationPush;
  const stopMissing = notificationPush.onMessage(() => {});
  const readiness: boolean[] = [];
  NativeModules.HnNotificationPush = {
    addListener: () => {},
    removeListeners: () => {},
    setForegroundMessageListenerReady: (ready: boolean) =>
      readiness.push(ready),
  };
  const stop = notificationPush.onMessage(() => {});
  try {
    stopMissing();
    expect(readiness).toEqual([true]);
    stop();
    expect(readiness).toEqual([true, false]);
  } finally {
    stop();
  }
});

const nativeSource = (name: string) =>
  readFileSync(
    resolve(
      __dirname,
      '../android/app/src/main/java/vn/info/lptech/wmshoanam/notifications',
      name,
    ),
    'utf8',
  );

// Node cannot run NotificationManager/ReactContext. These narrow integration
// contracts cover the native half; device presentation still needs Android QA.
test('native readiness refuses an explicitly blocked operations channel', () => {
  const module = nativeSource('PushModule.kt');
  const service = nativeSource('HnMessagingService.kt');
  expect(module).toMatch(/val channel=PushChannels\.selected\(ctx\)/);
  expect(module).toMatch(
    /channel\.importance==NotificationManager\.IMPORTANCE_NONE\)return "denied"/,
  );
  expect(service).toMatch(/PushChannels\.selected\(this,create=true\)/);
  expect(service).toMatch(/NotificationCompat\.Builder\(this,channel\.id\)/);
});

test('native foreground handoff keeps JS readiness without suppressing the system notification', () => {
  const module = nativeSource('PushModule.kt');
  const service = nativeSource('HnMessagingService.kt');
  expect(module).toMatch(
    /name\s*==\s*"HnNotificationMessage"\s*&&\s*!\w+\.foregroundMessageListenerReady\)\s*return false/,
  );
  expect(module).toMatch(/foregroundMessageListenerReady\s*=\s*false/);
  expect(service).not.toMatch(
    /if\(PushModule\.emit\("HnNotificationMessage",p,true\)\)return/,
  );
  expect(service).toMatch(
    /PushModule\.emit\("HnNotificationMessage",p,true\)[\s\S]*?manager\.notify\(/,
  );
});
