/**
 * App bootstrap — gốc cây React.
 *
 * Thứ tự bọc có chủ đích:
 *   SafeAreaProvider  → cung cấp insets cho `Page`
 *   ErrorBoundary     → bắt lỗi của mọi thứ bên trong, kể cả navigator
 *   ThemeProvider     → token cho toàn bộ UI
 *   RootNavigator     → điều hướng
 */

import '../theme/lockFontScaling';
import React from 'react';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorBoundary } from '../errors/ErrorBoundary';
import { ThemeProvider } from '../theme/ThemeProvider';
import { RootNavigator } from '../navigation/RootNavigator';
import { initDataLayer } from '../sync/bootstrap';
import {ForegroundNotification} from '../features/notifications/delivery/ForegroundNotification';
import { notificationPush } from '../native/notificationPush';

/**
 * Cây provider, tách khỏi `App` để test dựng được **một** màn với đúng ngữ cảnh
 * thật (theme, safe area, error boundary) mà không phải kéo theo navigator.
 *
 * Dùng lại cây thật thay vì dựng provider giả trong test: provider giả sẽ trôi
 * xa dần bản thật, và test sẽ xanh trong khi app hỏng.
 */
export function AppProviders({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <ThemeProvider>{children}<ForegroundNotification/></ThemeProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

export default function App(): React.ReactElement {
  // Chạy đúng một lần, trước khi màn đầu tiên đọc dữ liệu:
  // migration schema, rồi dọn bản ghi kẹt ở `syncing` do app bị đóng đột ngột.
  React.useState(initDataLayer);

  React.useEffect(() => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
    let live = true;
    let pending = false;
    let foregroundQueued = false;
    // Foreground retries recover readiness failures, never a completed choice.
    // The native installation claim and shared in-flight request enforce once.
    const ask = (allowFollowUp = true) => {
      if (!live || AppState.currentState !== 'active') return;
      if (pending) { foregroundQueued = true; return; }
      pending = true;
      let terminal = false;
      notificationPush.requestPermission({ automatic: true })
        .then(status => { terminal = status === 'granted' || status === 'denied'; })
        .catch(() => undefined)
        .finally(() => {
          pending = false;
          // An active event can arrive before a readiness rejection settles.
          // Consume one follow-up, never a self-sustaining retry loop.
          const retry = foregroundQueued && allowFollowUp && !terminal;
          foregroundQueued = false;
          if (retry) ask(false);
        });
    };
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') ask();
    });
    ask();
    return () => { live = false; subscription.remove(); };
  }, []);

  return (
    <AppProviders>
      <RootNavigator />
    </AppProviders>
  );
}
