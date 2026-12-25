import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { APP_VERSION } from '../src/api/userAgent';
import * as deviceReader from '../src/features/profile/currentDevice';
import { P11SessionsScreen } from '../src/features/profile/P11SecurityScreens';
import { P11SessionCard } from '../src/features/profile/P11Presentation';
import { clearSession, setSession } from '../src/auth/session';
import {
  captureSecurityOwner,
  decodeSecuritySessions,
} from '../src/services/wms/security';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { FAMILY, USER_ID, sessionsResponse } from './fixtures/p10Contract';

test('Android reads model and OS from native constants without a browser API', async () => {
  const hints = jest.fn();
  const info = await deviceReader.readCurrentDevice(
    { OS: 'android', constants: { Model: '2210132G', Release: '14' } },
    { userAgentData: { getHighEntropyValues: hints } },
  );
  expect(info).toEqual({
    model: '2210132G',
    marketingName: 'Xiaomi 13 Pro',
    os: 'Android 14',
    app: `Quản lý kho ${APP_VERSION} (Android)`,
  });
  expect(hints).not.toHaveBeenCalled();
});

test('missing native metadata does not invent a model or Android version', async () => {
  const info = await deviceReader.readCurrentDevice({
    OS: 'android',
    constants: {},
  });
  expect(info.model).toBeUndefined();
  expect(info.marketingName).toBeUndefined();
  expect(info.os).toBe('Android');
});

test('only the verified current session receives local device information', async () => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession({
    accessToken: 'fixture-access',
    userId: USER_ID,
    authSessionId: FAMILY,
  });
  const readDevice = jest
    .spyOn(deviceReader, 'readCurrentDevice')
    .mockResolvedValue({
      model: 'NativeModel',
      os: 'Android 14',
      app: 'Quản lý kho Android',
    });
  const response = sessionsResponse();
  response.data.data.push({
    ...response.data.data[0],
    id: '55555555-5555-4555-8555-555555555555',
    auth_session_id: FAMILY,
    session_id: FAMILY,
    is_current: true,
    can_revoke: false,
  });
  const fetchSessionsFn = jest.fn(async () =>
    decodeSecuritySessions(response, captureSecurityOwner()),
  );
  let tree: Renderer.ReactTestRenderer | undefined;
  try {
    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <P11SessionsScreen
            onBack={() => {}}
            fetchSessionsFn={fetchSessionsFn}
          />
        </AppProviders>,
      );
    });
    const cards = tree!.root.findAllByType(P11SessionCard);
    expect(cards.find(card => card.props.current)?.props).toMatchObject({
      name: 'Mã thiết bị: NativeModel',
      os: 'Android 14',
      app: 'Quản lý kho Android',
    });
    expect(cards.find(card => !card.props.current)?.props).toMatchObject({
      name: 'Chưa có thông tin thiết bị',
      os: null,
      app: 'Chưa xác minh ứng dụng',
    });
    expect(fetchSessionsFn).toHaveBeenCalledTimes(1);
  } finally {
    if (tree) await act(async () => tree!.unmount());
    readDevice.mockRestore();
    clearSession();
  }
});
