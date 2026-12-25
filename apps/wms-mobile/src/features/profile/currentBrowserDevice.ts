export interface CurrentBrowserDevice { model?: string; marketingName?: string; os?: string; app?: string }
/** Google Play public device catalog, snapshot 2026-11-09. Ambiguous models omitted.
 * Source: https://storage.googleapis.com/play_public/supported_devices.csv
 * The lookup runs locally and only augments the verified current browser session. */
export async function lookupDeviceMarketingName(model: string): Promise<string | undefined> {
  try {
    const catalog = (await import('./googlePlayDeviceCatalog.json')).default as Record<string, string>;
    return Object.hasOwn(catalog, model.toLowerCase()) ? catalog[model.toLowerCase()] : undefined;
  } catch { return undefined; }
}
/** Browser high-entropy hints describe this browser only, never other sessions. */
export async function readCurrentBrowserDevice(nav: {userAgentData?: {getHighEntropyValues(keys: string[]): Promise<Record<string, unknown>>}}): Promise<CurrentBrowserDevice> {
  if (!nav.userAgentData?.getHighEntropyValues) return {};
  try {
    const value = await nav.userAgentData.getHighEntropyValues(['model', 'platform', 'platformVersion']);
    const model = typeof value.model === 'string' && /^[A-Za-z0-9 _.-]{2,80}$/.test(value.model.trim()) ? value.model.trim() : undefined;
    const platform = typeof value.platform === 'string' && /^[A-Za-z0-9 ._-]{2,40}$/.test(value.platform) ? value.platform : undefined;
    const version = typeof value.platformVersion === 'string' && /^\d+(?:\.\d+){0,3}$/.test(value.platformVersion) && !/^0(?:\.0)*$/.test(value.platformVersion) ? value.platformVersion : undefined;
    const marketingName = model ? await lookupDeviceMarketingName(model) : undefined;
    return { model, marketingName, os: platform ? `${platform}${version ? ' ' + version : ''}` : undefined };
  } catch { return {}; }
}
