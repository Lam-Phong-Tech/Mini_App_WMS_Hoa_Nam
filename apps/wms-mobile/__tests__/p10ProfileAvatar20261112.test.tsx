import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Platform } from 'react-native';
import { AppProviders } from '../src/app/App';
import { clearSession, getSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
import { approvedWriteFor, allowsIfMatch, usesMultipart } from '../src/api/writeGate';
import { isP10CommandOrSessions } from '../src/config/p10Release';
import { p10DevTestPath } from '../src/config/p10DevTest';
import { mapCurrentUser } from '../src/services/wms/queries';
import {
  uploadCurrentAvatar,
  deleteCurrentAvatar,
  type ProfileServiceDeps,
} from '../src/services/wms/profile';
import { ProfileScreen } from '../src/features/profile/ProfileScreen';
import { useAvatarSource, clearCachedWebAvatars } from '../src/features/profile/useAvatarSource';
import { USER_ID, FAMILY, profileResponse } from './fixtures/p10Contract';

function avatarProfileResponse(version = 7, updatedAt = '2026-11-12T09:00:00Z') {
  const base = profileResponse(version);
  return {
    ...base,
    data: {
      ...base.data,
      data: {
        ...base.data.data,
        avatar: {
          mime_type: 'image/png',
          size: 1234,
          updated_at: updatedAt,
          url: '/api/v1/auth/me/avatar',
        },
      },
      meta: {
        ...base.data.meta,
        profile_contract: {
          ...base.data.meta.profile_contract,
          avatar: {
            supported: true,
            max_bytes: 2097152,
            mime_types: ['image/png', 'image/jpeg', 'image/webp'],
            private_read: 'GET /api/v1/auth/me/avatar',
            upload: 'POST /api/v1/auth/me/avatar',
          },
        },
      },
    },
  };
}

beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearCachedWebAvatars();
  clearSession();
  setSession({
    accessToken: 'fixture-access',
    refreshToken: 'fixture-refresh',
    userId: USER_ID,
    authSessionId: FAMILY,
    issuedAtMs: Date.UTC(2026, 10, 12, 9, 0),
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  clearCachedWebAvatars();
  clearSession();
});

test('gates and policy allow POST and DELETE /api/v1/auth/me/avatar with If-Match and multipart', () => {
  expect(approvedWriteFor('POST', '/api/v1/auth/me/avatar')).toBe('profile.uploadAvatar');
  expect(approvedWriteFor('DELETE', '/api/v1/auth/me/avatar')).toBe('profile.deleteAvatar');
  expect(allowsIfMatch('POST', '/api/v1/auth/me/avatar')).toBe(true);
  expect(allowsIfMatch('DELETE', '/api/v1/auth/me/avatar')).toBe(true);
  expect(usesMultipart('POST', '/api/v1/auth/me/avatar')).toBe(true);
  expect(isP10CommandOrSessions('POST', '/api/v1/auth/me/avatar')).toBe(true);
  expect(isP10CommandOrSessions('DELETE', '/api/v1/auth/me/avatar')).toBe(true);
  expect(p10DevTestPath('POST', '/api/v1/auth/me/avatar')).toBe(true);
  expect(p10DevTestPath('DELETE', '/api/v1/auth/me/avatar')).toBe(true);
});

test('mapCurrentUser maps BE avatar metadata into cache-busted avatar_url', () => {
  const mapped = mapCurrentUser({
    user_id: USER_ID,
    display_name: 'Thủ kho A',
    avatar: {
      mime_type: 'image/jpeg',
      size: 2048,
      updated_at: '2026-11-12T09:15:00Z',
      url: '/api/v1/auth/me/avatar',
    },
  });
  expect(mapped.avatar_url).toBe('/api/v1/auth/me/avatar?v=2026-11-12T09%3A15%3A00Z');
  expect(mapped.avatar).toEqual({
    mime_type: 'image/jpeg',
    size: 2048,
    updated_at: '2026-11-12T09:15:00Z',
    url: '/api/v1/auth/me/avatar',
  });
});

test('uploadCurrentAvatar validates, normalizes extension from PNG magic bytes, and POSTs FormData with If-Match', async () => {
  const seen: any[] = [];
  const request: NonNullable<ProfileServiceDeps['request']> = async options => {
    seen.push(options);
    return avatarProfileResponse(8, '2026-11-12T09:20:00Z') as any;
  };
  const pngMagic = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const updated = await uploadCurrentAvatar(
    {
      file: {
        uri: 'browser-file:avatar',
        name: 'avatar_photo_no_ext',
        type: 'image/jpeg',
        blob: new Blob([pngMagic], { type: 'image/png' }),
      },
      bytes: pngMagic.length,
    },
    '7',
    { displayName: 'Tên mới' },
    { request },
  );

  expect(seen).toHaveLength(1);
  expect(seen[0].path).toBe('/api/v1/auth/me/avatar');
  expect(seen[0].method).toBe('POST');
  expect(seen[0].headers).toEqual({ 'If-Match': '"7"' });
  const form = seen[0].body as FormData;
  expect(form).toBeInstanceOf(FormData);
  const uploadedFile = form.get('avatar') as File;
  expect(uploadedFile.name).toBe('avatar_photo_no_ext.png');
  expect(form.get('display_name')).toBe('Tên mới');
  expect(updated.version).toBe('8');
  expect(updated.avatar_url).toBe('/api/v1/auth/me/avatar?v=2026-11-12T09%3A20%3A00Z');

  // Oversized file is rejected locally before dispatching.
  await expect(
    uploadCurrentAvatar(
      {
        file: { uri: 'browser-file:big', name: 'big.png', type: 'image/png' },
        bytes: 2 * 1024 * 1024 + 1,
      },
      '8',
      undefined,
      { request },
    ),
  ).rejects.toMatchObject({ code: 'INVALID_AVATAR' });
  expect(seen).toHaveLength(1);
});

test('deleteCurrentAvatar sends DELETE with If-Match', async () => {
  const seen: any[] = [];
  const request: NonNullable<ProfileServiceDeps['request']> = async options => {
    seen.push(options);
    const base = profileResponse(9);
    (base.data.data as any).avatar = null;
    return base as any;
  };
  const updated = await deleteCurrentAvatar('8', { request });
  expect(seen[0]).toEqual({
    path: '/api/v1/auth/me/avatar',
    method: 'DELETE',
    headers: { 'If-Match': '"8"' },
  });
  expect(updated.avatar).toBeNull();
  expect(updated.avatar_url).toBeUndefined();
});

test('ProfileScreen allows picking avatar, previews locally, uploads on save, and updates session', async () => {
  const pngMagic = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const initialUser = {
    id: USER_ID,
    name: 'Nguyễn Văn Kho',
    email: 'kho@hoanam.vn',
    phone: '0901234567',
    role: 'Thủ kho',
    permissions: ['inbound.view'],
    warehouse_scope_ids: [],
    version: '7',
    etag: '"7"',
    profile_meta: {
      profile_contract: {
        avatar: { supported: true, max_bytes: 2097152 },
      },
    },
  };
  const pickAvatarFn = jest.fn(async () => ({
    file: {
      uri: 'content://media/external/images/123',
      name: 'avatar.png',
      type: 'image/png',
      blob: new Blob([pngMagic], { type: 'image/png' }),
    },
    bytes: pngMagic.length,
  }));
  const uploadAvatarFn = jest.fn(async () => ({
    ...initialUser,
    version: '8',
    etag: '"8"',
    avatar_url: '/api/v1/auth/me/avatar?v=2026-11-12T09%3A30%3A00Z',
  }));

  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <ProfileScreen
          fetchUser={async () => initialUser}
          pickAvatarFn={pickAvatarFn}
          uploadAvatarFn={uploadAvatarFn}
        />
      </AppProviders>,
    );
    await Promise.resolve();
    await Promise.resolve();
  });

  try {
    await act(async () => {
      tree.root.findByProps({ accessibilityLabel: 'Chỉnh sửa hồ sơ. Cập nhật tên hiển thị và số điện thoại' }).props.onPress();
    });
    expect(JSON.stringify(tree.toJSON())).not.toContain('Chưa hỗ trợ thay ảnh đại diện');

    await act(async () => {
      tree.root.findByProps({ accessibilityLabel: 'Thay đổi ảnh đại diện' }).props.onPress();
      await Promise.resolve();
    });
    expect(pickAvatarFn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(tree.toJSON())).toContain('avatar.png');

    await act(async () => {
      tree.root.findByProps({ accessibilityLabel: 'Lưu thay đổi' }).props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(uploadAvatarFn).toHaveBeenCalledTimes(1);
    expect(getSession()?.avatarUrl).toBe('/api/v1/auth/me/avatar?v=2026-11-12T09%3A30%3A00Z');
  } finally {
    await act(async () => tree.unmount());
  }
});

test('native avatar read keeps version outside the strict backend query and binds the cache to the account family', async () => {
  const prevOs = Platform.OS;
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  let resolved: ReturnType<typeof useAvatarSource>;
  function Harness() {
    resolved = useAvatarSource('/api/v1/auth/me/avatar?v=123');
    return null;
  }
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(async () => {
      tree = Renderer.create(<Harness />);
    });
    expect(resolved).toMatchObject({
      uri: expect.stringMatching(/\/api\/v1\/auth\/me\/avatar#.+$/),
      headers: expect.objectContaining({
        Authorization: 'Bearer fixture-access',
      }),
    });
    const uri = (resolved as { uri: string }).uri;
    const parsed = new URL(uri);
    // The deployed P10 avatar endpoint rejects every query key, including v.
    expect(parsed.search).toBe('');
    expect(decodeURIComponent(parsed.hash)).toContain(USER_ID);
    expect(decodeURIComponent(parsed.hash)).toContain(FAMILY);
    expect(decodeURIComponent(parsed.hash)).toContain('123');
  } finally {
    if (tree) await act(async () => tree.unmount());
    Object.defineProperty(Platform, 'OS', { value: prevOs, configurable: true });
  }
});

test('native private avatar cache distinguishes new versions without changing the HTTP target', async () => {
  const prevOs = Platform.OS;
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  let resolved: ReturnType<typeof useAvatarSource>;
  function Harness({ version }: { version: string }) {
    resolved = useAvatarSource('/api/v1/auth/me/avatar?v=' + version);
    return null;
  }
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(async () => { tree = Renderer.create(<Harness version="first" />); });
    const first = (resolved as { uri: string }).uri;
    await act(async () => { tree.update(<Harness version="second" />); });
    const second = (resolved as { uri: string }).uri;
    expect(first).not.toBe(second);
    expect(first.split('#')[0]).toBe(second.split('#')[0]);
    expect(new URL(second).search).toBe('');
    await act(async () => {
      setSession({ ...getSession()!, authSessionId: '33333333-3333-4333-8333-333333333333' });
    });
    const nextFamily = (resolved as { uri: string }).uri;
    expect(nextFamily).not.toBe(second);
    expect(nextFamily.split('#')[0]).toBe(second.split('#')[0]);
  } finally {
    if (tree) await act(async () => tree.unmount());
    Object.defineProperty(Platform, 'OS', { value: prevOs, configurable: true });
  }
});

test('private avatar normalization does not erase unsupported server query filters', async () => {
  const prevOs = Platform.OS;
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  let resolved: ReturnType<typeof useAvatarSource>;
  function Harness() {
    resolved = useAvatarSource('/api/v1/auth/me/avatar?v=123&actor=another');
    return null;
  }
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(async () => { tree = Renderer.create(<Harness />); });
    expect((resolved as { uri: string }).uri).toContain('?v=123&actor=another');
  } finally {
    if (tree) await act(async () => tree.unmount());
    Object.defineProperty(Platform, 'OS', { value: prevOs, configurable: true });
  }
});

test('web avatar read requests the strict endpoint and retains versioned local cache identity', async () => {
  const prevOs = Platform.OS;
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(() => new Promise(() => {}));
  function Harness({ version }: { version: string }) {
    useAvatarSource('/api/v1/auth/me/avatar?v=' + version);
    return null;
  }
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(async () => { tree = Renderer.create(<Harness version="first" />); });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(new URL(String(fetchSpy.mock.calls[0][0])).search).toBe('');
    await act(async () => { tree.update(<Harness version="second" />); });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[1][0]).toBe(fetchSpy.mock.calls[0][0]);
  } finally {
    if (tree) await act(async () => tree.unmount());
    Object.defineProperty(Platform, 'OS', { value: prevOs, configurable: true });
  }
});
