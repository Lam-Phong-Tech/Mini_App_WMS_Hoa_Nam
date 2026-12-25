if (typeof window !== 'undefined' && typeof (window as any).global === 'undefined') {
  (window as any).global = window;
}

import '../theme/lockFontScaling';
import { AppRegistry } from 'react-native';
import App from '../app/App';
import { reloadForStaleChunk } from '../errors/chunkReload';
import { type FixedFrameHost, mountFixedAppFrame } from './fixedAppFrame';
import { createRoot } from 'react-dom/client';
import { AuditVisualApp } from './AuditVisualApp';
import './global.css';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', event => {
    if (reloadForStaleChunk(false)) {
      event.preventDefault();
    }
  });

  const lockPortraitOrientation = () => {
    try {
      const orientation = (window.screen?.orientation || (window.screen as any)?.mozOrientation || (window.screen as any)?.msOrientation) as any;
      if (orientation && typeof orientation.lock === 'function') {
        orientation.lock('portrait-primary').catch(() => {
          orientation.lock('portrait').catch(() => {});
        });
      }
    } catch {}
  };

  lockPortraitOrientation();
  window.addEventListener('DOMContentLoaded', lockPortraitOrientation);
  window.addEventListener('pointerdown', lockPortraitOrientation, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      lockPortraitOrientation();
    }
  });
}

const appName = 'WmsMobile';
const rootTag = document.getElementById('root')!;
const root = document.documentElement;

// Tự động phát hiện thiết bị di động (Chrome Android, iOS) hoặc màn hình hẹp để chạy trực tiếp app,
// tránh bọc trong iframe làm mất quyền Camera.
const isMobileDevice =
  typeof navigator !== 'undefined' &&
  (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent,
  ) ||
    window.innerWidth <= 768);

const pageUrl = new URL(window.location.href);
const isAudit = pageUrl.searchParams.get('view') === 'audit';

const innerFrame =
  isAudit ||
  isMobileDevice ||
  pageUrl.searchParams.get('hn-frame') === '1';

root.style.height = '100%';
document.body.style.height = '100%';
document.body.style.margin = '0';
document.body.style.background = 'var(--hn-bg-canvas)';

if (isAudit) {
  root.dataset.hnFrame = 'inner';
  document.body.dataset.hnFrame = 'inner';
  rootTag.style.width = '100%';
  rootTag.style.height = '100%';
  rootTag.style.display = 'flex';
  createRoot(rootTag).render(<AuditVisualApp />);
} else if (innerFrame) {
  root.dataset.hnFrame = 'inner';
  document.body.dataset.hnFrame = 'inner';
  rootTag.style.width = '100%';
  rootTag.style.height = '100%';
  rootTag.style.display = 'flex';
  AppRegistry.registerComponent(appName, () => App);
  AppRegistry.runApplication(appName, {
    rootTag,
    initialProps: {},
  });
  // Warm the shared screen bundle immediately after boot so switching tabs or
  // flows later in an open browser tab never hits deleted deploy chunk hashes.
  setTimeout(() => {
    void import('../features/inbound/InboundEntryFlow').catch(() => undefined);
  }, 250);
} else {
  root.dataset.hnFrame = 'host';
  document.body.dataset.hnFrame = 'host';
  const mounted = mountFixedAppFrame(
    rootTag as unknown as FixedFrameHost<HTMLIFrameElement>,
    () => document.createElement('iframe'),
    window.location.href,
    window.innerWidth,
    window.innerHeight,
    new URL(import.meta.url).pathname.split('/').pop(),
  );
  const update = () => mounted.update(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', update, false);
  window.visualViewport?.addEventListener('resize', update, false);
}
