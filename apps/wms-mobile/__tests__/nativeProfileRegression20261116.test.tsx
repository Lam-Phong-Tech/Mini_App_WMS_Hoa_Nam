import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg from 'react-native-svg';
import { AppProviders } from '../src/app/App';
import { P10Frame, P10Gradient } from '../src/features/profile/P10Frame';
import { P22Frame } from '../src/features/history/P22Frame';
import { HN_UI } from '../src/theme/uiKitV3';
import { createApiClient } from '../src/api/client';
import { getCurrentEnvironment } from '../src/config/env';
import { clearSession, getSession, setSession } from '../src/auth/session';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import {
  deleteCurrentAvatar,
  uploadCurrentAvatar,
  profileCommandBlocked,
} from '../src/services/wms/profile';
import { FAMILY, USER_ID, profileResponse } from './fixtures/p10Contract';

let tree: Renderer.ReactTestRenderer | undefined;
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession({
    accessToken: 'fixture-access',
    userId: USER_ID,
    authSessionId: FAMILY,
  });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  clearSession();
});

test.each(['POST', 'DELETE'] as const)(
  'native avatar %s preserves the strong profile version through the real API client',
  async method => {
    const requests: RequestInit[] = [];
    const fetchImpl = jest.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/api/v1/health'))
          return {
            ok: true,
            redirected: false,
            headers: { get: () => 'dev-test' },
            json: async () => ({ data: { build: { sha: 'a'.repeat(40) } } }),
          } as unknown as Response;
        requests.push(init!);
        const identity =
          (init!.headers as Record<string, string>)['Accept-Encoding'] ===
          'identity';
        const fixture = profileResponse(8);
        // A compressing proxy may weaken the strong ETag unless native opts out.
        return {
          ok: true,
          status: 200,
          headers: {
            get: (name: string) =>
              name.toLowerCase() === 'etag'
                ? identity
                  ? '"8"'
                  : 'W/"8"'
                : null,
          },
          text: async () => JSON.stringify(fixture.data),
        } as unknown as Response;
      },
    );
    const client = createApiClient({
      environment: getCurrentEnvironment(),
      fetchImpl: fetchImpl as typeof fetch,
      getSession,
      log: { debug() {}, info() {}, warn() {}, error() {} },
    });
    const deps = { request: client.request };
    const updated =
      method === 'POST'
        ? await uploadCurrentAvatar(
            {
              file: {
                uri: 'content://fixture/avatar',
                name: 'avatar.jpg',
                type: 'image/jpeg',
              },
              bytes: 100,
            },
            '7',
            undefined,
            deps,
          )
        : await deleteCurrentAvatar('7', deps);
    expect(updated.version).toBe('8');
    expect(requests).toHaveLength(1);
    expect(requests[0].headers).toEqual(
      expect.objectContaining({
        'If-Match': '"7"',
        'Accept-Encoding': 'identity',
      }),
    );
    if (method === 'POST') {
      expect(requests[0].body).toBeInstanceOf(FormData);
      expect(
        (requests[0].headers as Record<string, string>)['Content-Type'],
      ).toBeUndefined();
    }
  },
);

test('history uses one native background across the status inset and title', async () => {
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P22Frame
          title="Lịch sử thao tác"
          onBack={() => {}}
          footerLabel="Về Trang chủ"
        >
          <View />
        </P22Frame>
      </AppProviders>,
    );
  });
  const header = tree!.root
    .findAllByType(SafeAreaView)
    .find(node => node.props.edges.includes('top'))!;
  expect(StyleSheet.flatten(header.props.style).backgroundColor).toBe(
    HN_UI.shell,
  );
  // No percentage-sized SVG is needed to paint this solid header.
  expect(
    header.findAllByType(Svg).filter(svg => svg.props.width === '100%'),
  ).toHaveLength(0);
});

test('profile status inset sits inside the painted header and owns its icon style', async () => {
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P10Frame panel="S01" title="Tài khoản của tôi">
          <View />
        </P10Frame>
      </AppProviders>,
    );
  });
  expect(tree!.root.findByType(StatusBar).props.barStyle).toBe('light-content');
  const header = tree!.root.findByProps({ testID: 'p10-header' });
  expect(header.findByType(P10Gradient)).toBeDefined();
  expect(header.findByType(SafeAreaView).props.edges).toContain('top');
});

test('a failed health preflight does not lock an avatar command that was never sent', async () => {
  const fetchImpl = jest.fn(async (_input: RequestInfo | URL) => {
    throw new TypeError('Network request failed');
  });
  const client = createApiClient({
    environment: getCurrentEnvironment(),
    fetchImpl: fetchImpl as typeof fetch,
    getSession,
    log: { debug() {}, info() {}, warn() {}, error() {} },
  });
  await expect(
    deleteCurrentAvatar('7', { request: client.request }),
  ).rejects.toMatchObject({
    kind: 'blocked_by_gate',
    code: 'P10_DEV_RUNTIME_UNAVAILABLE',
  });
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  expect(fetchImpl.mock.calls[0][0]).toMatch(/\/api\/v1\/health$/);
  expect(profileCommandBlocked('profile')).toBe(false);
});
