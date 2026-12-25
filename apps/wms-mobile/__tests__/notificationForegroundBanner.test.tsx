import React from 'react';
import { Platform } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import * as session from '../src/auth/session';
import {
  ForegroundNotification,
  publishForegroundNotification,
} from '../src/features/notifications/delivery/ForegroundNotification';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('Android foreground signals create no React overlay or overlay session subscription', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const subscribe = jest.spyOn(session, 'subscribeSession');
  const opened: string[] = [];
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<ForegroundNotification />);
  });
  try {
    await act(async () => {
      publishForegroundNotification(() => opened.push('opened'));
    });
    expect(tree.toJSON()).toBeNull();
    expect(subscribe).not.toHaveBeenCalled();
    expect(opened).toEqual([]);
  } finally {
    await act(async () => tree.unmount());
  }
});

test.each(['web', 'ios'] as const)(
  '%s foreground signal shows generic feedback and opens only after explicit click',
  async platform => {
    jest.replaceProperty(Platform, 'OS', platform);
    const opened: string[] = [];
    let tree!: Renderer.ReactTestRenderer;
    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <></>
        </AppProviders>,
      );
    });
    try {
      await act(async () => {
        publishForegroundNotification(() => opened.push('opened'));
      });
      expect(opened).toEqual([]);
      const button = tree.root.findAll(
        n =>
          n.props.accessibilityLabel === 'Xem thông báo mới' &&
          typeof n.props.onPress === 'function',
      )[0];
      expect(button).toBeDefined();
      await act(async () => button.props.onPress());
      expect(opened).toEqual(['opened']);
      expect(
        tree.root.findAll(
          n => n.props.accessibilityLabel === 'Xem thông báo mới',
        ),
      ).toHaveLength(0);
    } finally {
      await act(async () => tree.unmount());
    }
  },
);

test('non-Android foreground feedback still expires without opening the notification', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  jest.useFakeTimers();
  const opened: string[] = [];
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <ThemeProvider>
        <ForegroundNotification />
      </ThemeProvider>,
    );
  });
  try {
    await act(async () => {
      publishForegroundNotification(() => opened.push('opened'));
    });
    expect(JSON.stringify(tree.toJSON())).toContain('Xem thông báo mới');
    await act(async () => jest.advanceTimersByTime(10000));
    expect(tree.toJSON()).toBeNull();
    expect(opened).toEqual([]);
  } finally {
    await act(async () => tree.unmount());
  }
});

test('foreground notifications are shown FIFO and a late update cannot revive a dismissed notice', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  jest.useFakeTimers();
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(<ThemeProvider><ForegroundNotification /></ThemeProvider>); });
  try {
    let updateFirst!: (v: {title: string; body: string}) => void;
    await act(async () => {
      updateFirst = publishForegroundNotification(() => {}, {title:'Đầu tiên', body:'Một'});
      publishForegroundNotification(() => {}, {title:'Thứ hai', body:'Hai'});
      publishForegroundNotification(() => {}, {title:'Thứ ba', body:'Ba'});
    });
    expect(JSON.stringify(tree.toJSON())).toContain('Đầu tiên');
    expect(JSON.stringify(tree.toJSON())).not.toContain('Thứ hai');
    await act(async () => { tree.root.findByProps({accessibilityLabel:'Đóng thông báo mới'}).props.onPress(); });
    expect(JSON.stringify(tree.toJSON())).toContain('Thứ hai');
    await act(async () => updateFirst({title:'Trễ', body:'Không hiện lại'}));
    expect(JSON.stringify(tree.toJSON())).toContain('Thứ hai');
    await act(async () => jest.advanceTimersByTime(10000));
    expect(JSON.stringify(tree.toJSON())).toContain('Thứ ba');
    await act(async () => jest.advanceTimersByTime(10000));
    expect(tree.toJSON()).toBeNull();
  } finally { await act(async () => tree.unmount()); }
});

test('queued detail updates retain their place in arrival order', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(<ThemeProvider><ForegroundNotification /></ThemeProvider>); });
  try {
    let updateSecond!: (value: {title: string; body: string}) => void;
    await act(async () => {
      publishForegroundNotification(() => {}, {title:'Một', body:'A'});
      updateSecond = publishForegroundNotification(() => {}, {title:'Hai', body:'B'});
      updateSecond({title:'Hai đã xác thực', body:'B mới'});
    });
    expect(JSON.stringify(tree.toJSON())).toContain('Một');
    await act(async () => tree.root.findByProps({accessibilityLabel:'Đóng thông báo mới'}).props.onPress());
    expect(JSON.stringify(tree.toJSON())).toContain('Hai đã xác thực');
  } finally { await act(async () => tree.unmount()); }
});
