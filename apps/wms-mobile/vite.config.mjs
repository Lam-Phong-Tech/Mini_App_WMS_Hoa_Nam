import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { preserveP14StrongEtag } from './scripts/p14-proxy-transport.mjs';
import {build as buildWorker} from 'esbuild';

const wmsProxy = {
  configure: preserveP14StrongEtag,
  target: 'https://khohoanamdev.lptech.info.vn',
  changeOrigin: true,
  secure: true,
  // The browser calls /wms-api/api/v1/auth, not the upstream /api/v1/auth.
  // Preserve HttpOnly/Secure/SameSite while scoping refresh cookies to the
  // fixed local proxy path; never expose the cookie to JavaScript or its body.
  cookiePathRewrite: { '/api/v1/auth': '/wms-api/api/v1/auth' },
  cookieDomainRewrite: '',
  rewrite: path => path.replace(/^\/wms-api/, ''),
};

/**
 * Target web của chính app React Native. API đi qua Vite proxy để browser
 * không bị CORS, nhưng target vẫn là DEV/TEST Green giống APK hiện hành.
 */
export default defineConfig({
  worker: { format: 'es' },
  plugins: [react(),{
    name:'hn-notification-worker',
    async closeBundle(){await buildWorker({entryPoints:['src/web/notification-worker.ts'],bundle:true,format:'iife',platform:'browser',target:'es2020',minify:true,outfile:'web-dist/firebase-messaging-sw.js'});},
  }],
  // Dự án gốc có PostCSS/Tailwind dành cho Mini App. Bản web của mobile
  // không dùng Tailwind; khai báo rỗng để Vite không kế thừa cấu hình đó.
  css: {
    postcss: {
      plugins: [],
    },
  },
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: 'react-native-web' },
      // `react-native-svg` imports this private React Native module to resolve
      // image assets. On Web, React Native Web exposes the equivalent registry
      // under its public package tree; mapping it here keeps the same SVG paths
      // on Web and Android without bundling React Native internals into Vite.
      {
        find: '@react-native/assets-registry/registry',
        replacement: 'react-native-web/dist/modules/AssetRegistry',
      },
      {
        find: 'react-native-camera-kit',
        replacement: fileURLToPath(new URL('./src/web/camera-kit.tsx', import.meta.url)),
      },
    ],
    extensions: [
      '.web.tsx',
      '.web.ts',
      '.web.jsx',
      '.web.js',
      '.mjs',
      '.js',
      '.mts',
      '.ts',
      '.jsx',
      '.tsx',
      '.json',
    ],
  },
  // React Native được thay hoàn toàn bởi react-native-web ở target web. Nếu
  // Vite tối ưu trực tiếp package native, esbuild sẽ gặp Flow syntax trong
  // source nội bộ của React Native trước khi alias có hiệu lực.
  optimizeDeps: {
    // Archive/review copies in handoff/.tmp must not become dependency scan roots.
    // Review pages can still discover their dependencies when opened explicitly.
    entries: ['index.html'],
    // Prebundle the web SVG entry (including its CommonJS parser), not native Flow.
    esbuildOptions: {
      resolveExtensions: ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'],
    },
    // `react-native-safe-area-context` publishes platform siblings such as
    // `NativeSafeAreaProvider.web.js`. Esbuild dependency prebundling ignores
    // the configured `.web.*` extension priority, so let Vite resolve this
    // package on demand together with the React Native alias instead.
    exclude: ['react-native', 'react-native-safe-area-context'],
  },
  server: {
    host: '127.0.0.1',
    port: 5175,
    strictPort: true,
    proxy: { '/wms-api': wmsProxy },
  },
  preview: {
    host: '127.0.0.1',
    port: 5175,
    strictPort: true,
    proxy: { '/wms-api': wmsProxy },
  },
  build: {
    outDir: 'web-dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Keep all app screens in one shared bundle on Web (warmed on boot)
        // instead of ~28 tiny hashed chunks that 404 in open tabs after deploy.
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (
            (normalized.includes('/src/features/') ||
              normalized.includes('/src/navigation/')) &&
            !normalized.includes('googlePlayDeviceCatalog.json') &&
            !normalized.includes('imageQrScanner.web') &&
            !normalized.includes('notificationPush.web') &&
            !normalized.includes('p18Preview.web')
          ) {
            return 'app-screens';
          }
        },
      },
    },
  },
});
