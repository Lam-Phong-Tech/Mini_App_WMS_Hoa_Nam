import { NotificationDeliveryController } from '../src/features/notifications/delivery/controller';
import type { NotificationPreferenceScope } from '../src/features/notifications/delivery/types';

const id = (n: number) => `81818181-8181-4818-8818-${String(n).padStart(12, '0')}`;
const a = { userId: id(1), authSessionId: id(2) };
const familyB = { ...a, authSessionId: id(3) };
const actorB = { userId: id(4), authSessionId: id(5) };
const key = (s: NotificationPreferenceScope) => `${s.userId}/${s.authSessionId}`;
function fixture() {
  let current = a;
  let active: NotificationPreferenceScope | undefined;
  let revision = 0;
  let marker: any = null;
  let consent = false;
  let permission = 'granted';
  let promptResponse = 'granted';
  let prompted = false;
  const choices = new Map<string, boolean>();
  const effects: string[] = [];
  const states: any[] = [];
  const cap: any = { enabled: true, configurationStatus: 'CONFIGURED', selfTestEnabled: false, platforms: ['ANDROID'] };
  let registry: any = { exists: false, registrationId: null, bindingVersion: 0, active: false, state: 'UNBOUND', owner: '' };
  const snapshot = (s: NotificationPreferenceScope) => ({ ...s, enabled: choices.get(s.userId) ?? true,
    revision, active: !!active && key(active) === key(s), channelId: 'hn_operations_v2', channelImportance: 4 });
  const platform: any = {
    platform: 'ANDROID',
    activatePreference: async (s: NotificationPreferenceScope) => {
      if (!active || key(active) !== key(s)) { active = { ...s }; revision++; consent = false; }
      if (!choices.has(s.userId)) choices.set(s.userId, true);
      return snapshot(s);
    },
    readPreference: async (s: NotificationPreferenceScope) => snapshot(s),
    setPreference: async (s: NotificationPreferenceScope, enabled: boolean) => {
      if (!active || key(active) !== key(s)) throw Error('stale native scope');
      if (choices.get(s.userId) !== enabled) { choices.set(s.userId, enabled); revision++; consent = false; }
      return snapshot(s);
    },
    support: async () => permission,
    requestPermission: async (options?: { automatic?: boolean }) => {
      if (options?.automatic && prompted) return permission;
      prompted = true; effects.push('PROMPT');
      if (promptResponse === 'granted') permission = 'granted';
      return promptResponse;
    },
    identity: async () => ({ installationId: id(6), proof: 'A'.repeat(43) }),
    getBinding: async () => marker,
    storeBinding: async (b: any, pref: any) => {
      if (!pref || !active || key(pref) !== key(active) || pref.revision !== revision || !choices.get(pref.userId)) return false;
      marker = b; consent = true; effects.push('STORE'); return true;
    },
    clearBinding: async (b: any) => {
      if (marker?.registrationId !== b.registrationId || marker?.bindingVersion !== b.bindingVersion) return false;
      marker = null; consent = false; revision++; effects.push('CLEAR'); return true;
    },
    token: async () => { effects.push('TOKEN'); return 'SYNTHETIC-FCM-TOKEN'; },
    readTestIntent: async () => null,
    onMessage: () => () => {}, onClick: () => () => {},
  };
  const read = (s: NotificationPreferenceScope) => ({ ...registry,
    ownership: !registry.exists ? 'UNBOUND' : registry.owner === key(s) ? 'OWN' : 'OTHER_SESSION' });
  function create(s = current) {
    current = s;
    let live = true;
    const service: any = {
      capabilities: async () => cap,
      read: async () => read(s),
      register: async (_i: any, _t: string, version: number) => {
        effects.push('PUT ' + version);
        if (!registry.active || registry.owner !== key(s)) registry = { exists: true, registrationId: id(20 + version), bindingVersion: version + 1, active: true, state: 'ACTIVE', owner: key(s) };
        return read(s);
      },
      unregister: async (_i: any, version: number) => {
        effects.push('UNREGISTER ' + version);
        registry = { ...registry, active: false, bindingVersion: version + 1, state: 'REVOKED' }; return read(s);
      },
      readTest: async () => { effects.push('GET_TEST'); throw Error('old receipt hidden'); },
      test: async () => { effects.push('POST_TEST'); throw Error('no TEST allowed'); },
    };
    const c = new NotificationDeliveryController(platform, service, {
      preferenceScope: s, isCurrent: () => live && key(current) === key(s), onState: state => states.push(state),
      onSignal: async () => {}, onOpen: async () => {},
    });
    return { c, service, invalidateView: () => { live = false; } };
  }
  return { platform, cap, effects, states, choices, create, marker: () => marker, consent: () => consent,
    permission: (value: string, response = 'granted') => { permission = value; promptResponse = response; } };
}

test('default ON registers normal Android on open without an enable button and preserves current binding on reopen', async () => {
  const f = fixture(); const first = f.create();
  await first.c.refresh();
  expect(f.effects).toEqual(['TOKEN', 'PUT 0', 'STORE']);
  expect(f.states.at(-1)).toMatchObject({ phase: 'ready', preferenceSupported: true, preferenceEnabled: true });
  const marker = f.marker(); first.c.dispose();
  const reopened = f.create(); await reopened.c.refresh();
  expect(f.marker()).toEqual(marker);
  expect(f.effects.filter(x => x === 'POST_TEST')).toEqual([]);
  reopened.c.dispose();
});
test('saved OFF remains OFF across app reopen and never requests permission, token or registration', async () => {
  const f = fixture(); const first = f.create(); await first.c.refresh(); await first.c.disable();
  expect(f.consent()).toBe(false); expect(f.choices.get(a.userId)).toBe(false); first.c.dispose();
  f.effects.length = 0; const reopened = f.create(); await reopened.c.refresh();
  expect(f.effects).toEqual([]); expect(f.states.at(-1)).toMatchObject({ phase: 'off', preferenceEnabled: false });
  reopened.c.dispose();
});
test('saved ON rebinds a new v1 family automatically without replaying historical TEST', async () => {
  const f = fixture(); const first = f.create(); await first.c.refresh(); first.c.dispose();
  const next = f.create(familyB); await next.c.refresh();
  expect(f.effects).toEqual(['TOKEN', 'PUT 0', 'STORE', 'TOKEN', 'PUT 1', 'STORE']);
  expect(f.marker().bindingVersion).toBe(2); expect(f.consent()).toBe(true);
  expect(f.states.at(-1).phase).toBe('ready'); next.c.dispose();
});
test('choices remain per-account: one account OFF does not override another account default ON', async () => {
  const f = fixture(); const first = f.create(); await first.c.refresh(); await first.c.disable(); first.c.dispose();
  f.effects.length = 0; const other = f.create(actorB); await other.c.refresh();
  expect(f.choices.get(a.userId)).toBe(false); expect(f.choices.get(actorB.userId)).toBe(true);
  expect(f.effects).toContain('STORE'); expect(f.states.at(-1).preferenceEnabled).toBe(true); other.c.dispose();
});
test('automatic open asks OS permission once when needed; later explicit ON can request it again', async () => {
  const f = fixture(); f.permission('default', 'denied'); const first = f.create(); await first.c.refresh(); first.c.dispose();
  const second = f.create(); await second.c.refresh();
  expect(f.effects.filter(x => x === 'PROMPT')).toHaveLength(1);
  expect(f.effects.some(x => x.startsWith('PUT'))).toBe(false);
  f.permission('default', 'granted'); await second.c.enable();
  expect(f.effects.filter(x => x === 'PROMPT')).toHaveLength(2); expect(f.states.at(-1).phase).toBe('ready'); second.c.dispose();
});
test('backend unavailable or canary mode never triggers automatic permission or registration', async () => {
  for (const patch of [{ enabled: false }, { selfTestEnabled: true }]) {
    const f = fixture(); f.permission('default'); Object.assign(f.cap, patch);
    const instance = f.create(); await instance.c.refresh(); expect(f.effects).toEqual([]); instance.c.dispose();
  }
});
test('OFF during token acquisition prevents automatic normal PUT', async () => {
  const f = fixture();
  f.platform.token = async () => { f.effects.push('TOKEN'); await f.platform.setPreference(a, false); return 'SYNTHETIC-FCM-TOKEN'; };
  const instance = f.create(); await instance.c.refresh();
  expect(f.effects).toEqual(['TOKEN']); expect(f.marker()).toBeNull(); expect(f.consent()).toBe(false);
  expect(f.states.at(-1).preferenceEnabled).toBe(false); instance.c.dispose();
});
test('OFF while registration is pending cannot publish native consent and exact OWN result is retired', async () => {
  const f = fixture(); const instance = f.create(); const original = instance.service.register;
  instance.service.register = async (...args: any[]) => { const result = await original(...args); await f.platform.setPreference(a, false); return result; };
  await instance.c.refresh();
  expect(f.effects).toEqual(['TOKEN', 'PUT 0', 'UNREGISTER 1']);
  expect(f.marker()).toBeNull(); expect(f.consent()).toBe(false); expect(f.states.at(-1).preferenceEnabled).toBe(false); instance.c.dispose();
});
test('native CAS refusal after an OFF race never reports ready or stores a marker', async () => {
  const f = fixture();
  f.platform.storeBinding = async () => { await f.platform.setPreference(a, false); return false; };
  const instance = f.create(); await instance.c.refresh();
  expect(f.consent()).toBe(false); expect(f.marker()).toBeNull();
  expect(f.states.at(-1).phase).not.toBe('ready'); expect(f.effects).toContain('UNREGISTER 1'); instance.c.dispose();
});
test('an unchanged ON preference with a failed native commit does not loop registration', async () => {
  jest.useFakeTimers();
  const f = fixture(); const instance = f.create();
  f.platform.storeBinding = async () => false;
  try {
    await instance.c.refresh();
    expect(f.effects).toEqual(['TOKEN', 'PUT 0']);
    expect(jest.getTimerCount()).toBe(0);
  } finally { instance.c.dispose(); jest.useRealTimers(); }
});
test('history receipt404 never blocks remembered ON in a new family or causes TEST replay', async () => {
  const f = fixture(); const first = f.create(); await first.c.refresh();
  const historical = { requestKey: id(9), binding: { ...f.marker() } };
  f.platform.readTestIntent = async () => historical;
  first.c.dispose(); const next = f.create(familyB); await next.c.refresh();
  expect(f.effects).toEqual(['TOKEN', 'PUT 0', 'STORE', 'TOKEN', 'PUT 1', 'STORE']);
  expect(await f.platform.readTestIntent()).toEqual(historical);
  next.c.dispose();
});
test('failed choice persistence does not falsely claim OFF or clear a working subscription', async () => {
  const f = fixture(); const instance = f.create(); await instance.c.refresh();
  f.effects.length = 0;
  f.platform.setPreference = async () => { throw Error('storage unavailable'); };
  await instance.c.disable();
  expect(f.effects).toEqual([]); expect(f.consent()).toBe(true);
  expect(f.states.at(-1)).toMatchObject({ phase: 'error', preferenceEnabled: true });
  instance.c.dispose();
});
test('a mismatched native OFF acknowledgement cannot be treated as a saved OFF choice', async () => {
  const f = fixture(); const instance = f.create(); await instance.c.refresh();
  f.effects.length = 0;
  f.platform.setPreference = async () => f.platform.readPreference(a);
  await instance.c.disable();
  expect(f.effects).toEqual([]); expect(f.consent()).toBe(true);
  expect(f.states.at(-1)).toMatchObject({ phase: 'error', preferenceEnabled: true });
  instance.c.dispose();
});
test('preference-enabled controller disposal keeps a valid shared binding for background and same-family remount', async () => {
  const f = fixture(); const instance = f.create(); await instance.c.refresh();
  const marker = f.marker(); f.effects.length = 0; instance.invalidateView(); instance.c.dispose();
  expect(f.effects).toEqual([]); expect(f.marker()).toEqual(marker); expect(f.consent()).toBe(true);
});
test('OFF while support is resolving prevents an automatic OS permission prompt', async () => {
  const f = fixture(); f.permission('default'); let reads = 0;
  f.platform.support = async () => { if (++reads === 2) await f.platform.setPreference(a, false); return 'default'; };
  const instance = f.create(); await instance.c.refresh();
  expect(f.effects).toEqual([]); expect(f.states.at(-1).preferenceEnabled).toBe(false); instance.c.dispose();
});
test('OFF during permission resolution prevents token acquisition even if OS grant succeeds', async () => {
  const f = fixture(); f.permission('default');
  f.platform.requestPermission = async () => { f.effects.push('PROMPT'); await f.platform.setPreference(a, false); return 'granted'; };
  const instance = f.create(); await instance.c.refresh();
  expect(f.effects).toEqual(['PROMPT']); expect(f.states.at(-1).preferenceEnabled).toBe(false); instance.c.dispose();
});
