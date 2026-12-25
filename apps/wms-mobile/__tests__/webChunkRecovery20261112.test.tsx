import React, { Suspense } from 'react';
import { Platform, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Button } from '../src/ui/Button';
import { ErrorBoundary } from '../src/errors/ErrorBoundary';
import { recoverableLazy } from '../src/errors/recoverableLazy';
import { isStaleChunkError, reloadForStaleChunk } from '../src/errors/chunkReload';

describe('Web stale chunk detection and recovery', () => {
  test('isStaleChunkError matches Vite dynamic import failures only', () => {
    expect(
      isStaleChunkError(
        new TypeError(
          'Failed to fetch dynamically imported module: https://appqr.lptech.info.vn/assets/P04NativeFlow-sUwe27WJ.js',
        ),
      ),
    ).toBe(true);
    expect(isStaleChunkError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isStaleChunkError(new Error('temporary chunk read failure'))).toBe(false);
  });

  test('reloadForStaleChunk reloads once within cooldown on web and allows forced retry', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const reload = jest.fn();

    expect(
      reloadForStaleChunk(false, {
        platformOs: 'web',
        now: 100_000,
        storage,
        reload,
        online: true,
      }),
    ).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    // Within 15s cooldown: skip auto-reload to avoid loops.
    expect(
      reloadForStaleChunk(false, {
        platformOs: 'web',
        now: 105_000,
        storage,
        reload,
        online: true,
      }),
    ).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    // Explicit user Retry button forces reload.
    expect(
      reloadForStaleChunk(true, {
        platformOs: 'web',
        now: 105_000,
        storage,
        reload,
        online: true,
      }),
    ).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  test('ErrorBoundary shows friendly Vietnamese update message when stale chunk error escapes', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const prevOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const Loader = recoverableLazy(async () => {
      throw new TypeError(
        'Failed to fetch dynamically imported module: https://appqr.lptech.info.vn/assets/P04NativeFlow-sUwe27WJ.js',
      );
    });
    let tree!: ReactTestRenderer;
    try {
      await act(async () => {
        tree = create(
          <ErrorBoundary>
            <Suspense fallback={<Text>Loading</Text>}>
              <Loader />
            </Suspense>
          </ErrorBoundary>,
        );
        await Promise.resolve();
      });
      const json = JSON.stringify(tree.toJSON());
      expect(json).toContain('Ứng dụng gặp sự cố');
      expect(json).toContain('Phiên bản Web vừa được cập nhật. Bấm Thử lại để tải bản mới nhất.');
      expect(tree.root.findByType(Button).props.label).toBe('Thử lại');
    } finally {
      if (tree) await act(async () => tree.unmount());
      Object.defineProperty(Platform, 'OS', { value: prevOs, configurable: true });
      consoleError.mockRestore();
    }
  });
});
