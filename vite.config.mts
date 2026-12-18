import { defineConfig, loadEnv } from "vite";
import { fileURLToPath, URL } from "node:url";
import zaloMiniApp from "zmp-vite-plugin";
import react from "@vitejs/plugin-react";

const workspaceRoot = fileURLToPath(new URL("./", import.meta.url));

// https://vitejs.dev/config/
export default ({ mode }: { mode: string }) => {
  const environment = loadEnv(mode, workspaceRoot, "VITE_");
  const apiOrigin = environment.VITE_PUBLIC_API_BASE_URL?.trim().replace(/\/$/, "");
  const useDevMock = environment.VITE_USE_DEV_MOCK !== "false";

  return defineConfig({
    // Keep the HTML entry at the workspace root so direct Vite/CI builds and
    // ZMP CLI builds resolve the same document. The ZMP CLI still injects its
    // production assets into www/ through its own build options.
    root: ".",
    envDir: workspaceRoot,
    base: "",
    plugins: [zaloMiniApp(), react()],
    build: {
      // The native host rewrites stylesheet asset paths. Embed only the
      // approved font bytes so text does not depend on a separate font URL;
      // keep all other assets external exactly as before.
      assetsInlineLimit: (filePath) => /\/src\/assets\/fonts\/[^/]+\.(?:ttf|woff2)$/i.test(filePath.replace(/\\/g, "/")),
      // Web preview (npm run build:web-preview): one JS bundle, so the page can
      // be folded into a single HTML file that needs no other requests.
      ...(environment.VITE_MEMORY_ROUTER === "true" ? { rollupOptions: { output: { inlineDynamicImports: true } } } : {}),
    },
    server: {
      // Zalo Device hosts application modules from its own WebView document.
      // A Vite HMR client and React refresh preamble race in that host leaves
      // the native screen on "Đang tải Mini App" indefinitely. Device testing
      // restarts the server for a clean load, so keep HMR off there and allow
      // the Zalo host to read the module graph.
      hmr: false,
      cors: true,
      // Local QA stores Chrome profiles and captured evidence beneath .tmp.
      // They are not source files; watching a locked browser Cookie database
      // aborts Vite before the Mini App can be tested.
      watch: {
        ignored: ["**/.tmp/**", "**/docs/uiux-migration/evidence/**"],
      },
      // ZMP's outer frame listens on :3000, while the Mini App iframe is served
      // from :2999. Proxy non-mock DEV traffic so the iframe never depends on a
      // brittle per-port CORS allowlist. Production builds keep their absolute
      // public API origin and do not use this development-only proxy.
      proxy: {
        // AddressKit (danh mục hành chính) chỉ mở CORS cho tên miền của Casso,
        // nên khi chạy thử app gọi qua máy chủ Vite. Bản Zalo thật dùng proxy
        // của backend (VITE_ADDRESS_KIT_URL) hoặc API P6/P7.
        "/address-kit-proxy": {
          target: "https://production.cas.so",
          changeOrigin: true,
          secure: true,
          rewrite: (path: string) => path.replace(/^\/address-kit-proxy/, "/address-kit"),
        },
        ...(apiOrigin && !useDevMock
          ? {
              "/api": {
                target: apiOrigin,
                changeOrigin: true,
                secure: true,
              },
            }
          : {}),
      },
      fs: {
        allow: [workspaceRoot],
      },
    },
    resolve: {
      alias: {
        "@": "/src",
        // Web preview only: no Zalo bridge there, so keep the SDK (and its
        // automatic native login) out of the single bundle.
        ...(environment.VITE_MEMORY_ROUTER === "true" ? { "zmp-sdk": "/src/services/zmp-sdk-web-preview.ts" } : {}),
      },
    },
  });
};
