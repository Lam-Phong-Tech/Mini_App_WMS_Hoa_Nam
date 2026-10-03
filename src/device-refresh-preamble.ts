export {};

/*
 * The Zalo Device wrapper imports Vite modules directly into its WebView.
 * Unlike Vite's own index.html it does not always run the React Refresh
 * preamble before the first transformed React module.  Make that bridge a
 * no-op in Device mode so the app can mount; live refresh is deliberately
 * disabled for that transport in vite.config.mts.
 */
declare global {
  interface Window {
    __vite_plugin_react_preamble_installed__?: boolean;
    $RefreshReg$?: (type: unknown, id: string) => void;
    $RefreshSig$?: () => <T>(type: T) => T;
  }
}

if (!window.__vite_plugin_react_preamble_installed__) {
  window.$RefreshReg$ = () => undefined;
  window.$RefreshSig$ = () => <T>(type: T) => type;
  window.__vite_plugin_react_preamble_installed__ = true;
}

