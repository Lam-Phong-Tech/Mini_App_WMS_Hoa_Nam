import { NotificationDeliveryController } from '../src/features/notifications/delivery/controller';
import {AppError} from '../src/errors/AppError';

const id = (n: number) =>
  `60606060-6060-4606-8606-${String(n).padStart(12, '0')}`;
const originalBinding = { registrationId: id(2), bindingVersion: 1 };
const nextBinding = { registrationId: id(3), bindingVersion: 3 };
const originalIntent = { requestKey: id(4), binding: originalBinding };
function fixture() {
  let marker: any = originalBinding;
  let current = true;
  let registration: any = {
    exists: true,
    ...originalBinding,
    bindingVersion: 2,
    active: false,
    ownership: 'OWN',
    state: 'REVOKED',
  };
  let receipt: any = {
    requestKey: id(4),
    ...originalBinding,
    recipientId: id(5),
    deliveryId: id(6),
    state: 'PROVIDER_ACCEPTED',
    providerAcceptedAt: '2026-11-06T05:00:00Z',
  };
  const effects: string[] = [];
  const states: any[] = [];
  const capabilities: any = {
    enabled: true,
    configurationStatus: 'CONFIGURED',
    platforms: ['ANDROID', 'WEB'],
    selfTestEnabled: false,
  };
  const platform: any = {
    platform: 'ANDROID',
    support: async () => 'granted',
    identity: async () => ({ installationId: id(1), proof: 'A'.repeat(43) }),
    getBinding: async () => marker,
    readTestIntent: async () => originalIntent,
    storeTestIntent: async () => effects.push('REWRITE_INTENT'),
    newRequestKey: async () => {
      effects.push('NEW_TEST_KEY');
      return id(9);
    },
    requestPermission: async () => {
      effects.push('PERMISSION');
      return 'granted';
    },
    token: async () => {
      effects.push('TOKEN');
      return 'SYNTHETIC-NORMAL-TOKEN';
    },
    storeBinding: async (b: any) => {
      marker = b;
      effects.push('STORE_BINDING');
    },
    clearBinding: async () => {
      effects.push('CLEAR_BINDING');
      return true;
    },
    onMessage: () => () => {},
    onClick: () => () => {},
  };
  const service: any = {
    capabilities: async () => capabilities,
    read: async () => registration,
    readTest: async (_identity: any, key: string) => {
      effects.push('GET_TEST ' + key);
      return receipt;
    },
    register: async (_i: any, _token: string, version: number) => {
      effects.push('PUT ' + version);
      registration = {
        exists: true,
        ...nextBinding,
        bindingVersion: version + 1,
        active: true,
        ownership: 'OWN',
        state: 'ACTIVE',
      };
      return registration;
    },
    unregister: async (_i: any, version: number) => {
      effects.push('DELETE ' + version);
      registration = { ...registration, active: false, state: 'REVOKED', bindingVersion: version + 1 };
      return registration;
    },
    test: async () => effects.push('POST_TEST'),
  };
  const c = new NotificationDeliveryController(platform, service, {
    isCurrent: () => current,
    onState: s => states.push(s),
    onSignal: async () => {},
    onOpen: async () => {},
  });
  return {
    c,
    platform,
    service,
    capabilities,
    effects,
    states,
    marker: () => marker,
    setMarker: (b: any) => (marker = b),
    setReceipt: (patch: any) => (receipt = { ...receipt, ...patch }),
    setRegistration: (patch: any) =>
      (registration = { ...registration, ...patch }),
    changeOwner: () => (current = false),
  };
}

const writes = (effects: string[]) =>
  effects.filter(effect => !effect.startsWith('GET_TEST'));

test('unavailable historical receipt exposes its original reference without replay or current-owner attribution', async () => {
  const f = fixture();
  f.service.readTest = async (_i: unknown, key: string) => {
    f.effects.push('GET_TEST ' + key);
    throw new AppError({kind: 'http', status: 404, message: 'Not in this scope'});
  };
  await f.c.refresh();
  await f.c.selfTest();
  expect(f.states.at(-1).historicalTestReference).toEqual({requestKey: id(4), ...originalBinding});
  expect(f.states.at(-1).message).toContain('không khả dụng trong tài khoản/phiên hiện tại');
  expect(f.states.at(-1).receipt).toBeUndefined();
  expect(writes(f.effects)).toEqual([]);
  expect(await f.platform.readTestIntent()).toEqual(originalIntent);
  f.c.dispose();
});

test('normal enrollment is explicit and preserves the historical TEST without replay or journal replacement', async () => {
  const f = fixture();
  await f.c.refresh();
  expect(f.states.at(-1)).toMatchObject({
    phase: 'off',
    canEnrollNormal: true,
    canReconcile: true,
    selfTestEnabled: false,
  });
  expect(writes(f.effects)).toEqual([]);
  await f.c.enable();
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 2', 'STORE_BINDING']);
  expect(f.marker()).toEqual(nextBinding);
  expect(await f.platform.readTestIntent()).toEqual(originalIntent);
  expect(f.states.at(-1)).toMatchObject({
    phase: 'ready',
    canEnrollNormal: false,
    selfTestEnabled: false,
  });
  await f.c.selfTest();
  expect(f.effects.at(-1)).toBe('GET_TEST ' + id(4));
  expect(f.states.at(-1).receipt).toMatchObject(originalIntent.binding);
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 2', 'STORE_BINDING']);
  f.c.dispose();
});

test.each([
  'UNKNOWN',
  'PENDING',
  'RETRYABLE',
  'CONFIGURATION_ERROR',
  'SOURCE_UNAVAILABLE',
])(
  'historical TEST %s stays immutable while an explicit normal enrollment proceeds independently',
  async state => {
    const f = fixture();
    f.setReceipt({ state, providerAcceptedAt: null });
    await f.c.refresh();
    expect(writes(f.effects)).toEqual([]);
    expect(f.states.at(-1).canEnrollNormal).toBe(true);
    await f.c.enable();
    expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 2', 'STORE_BINDING']);
    expect(f.states.at(-1).phase).toBe('ready');
    await f.c.selfTest();
    expect(f.effects.at(-1)).toBe('GET_TEST ' + id(4));
    expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 2', 'STORE_BINDING']);
    expect(await f.platform.readTestIntent()).toEqual(originalIntent);
    f.c.dispose();
  },
);

test.each([
  { requestKey: id(9) },
  { registrationId: id(9) },
  { bindingVersion: 2 },
  { deliveryId: null },
  { providerAcceptedAt: null },
])(
  'an unverified historical receipt is never consulted to admit a normal enrollment: %j',
  async patch => {
    const f = fixture();
    f.setReceipt(patch);
    await f.c.refresh();
    await f.c.enable();
    expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 2', 'STORE_BINDING']);
    expect(f.effects.some(effect => effect.startsWith('GET_TEST'))).toBe(false);
    expect(f.states.at(-1).phase).toBe('ready');
    f.c.dispose();
  },
);

test.each([
  { ownership: 'OTHER_SESSION' },
  { active: true, state: 'ACTIVE' },
  { registrationId: id(9) },
  { bindingVersion: 1 },
  { state: 'REPLACED' },
])('current proven registry permits explicit normal re-enrollment: %j', async patch => {
  const f = fixture();
  f.setRegistration(patch);
  await f.c.refresh();
  expect(writes(f.effects)).toEqual([]);
  await f.c.enable();
  const version = patch.bindingVersion ?? 2;
  expect(writes(f.effects)).toEqual(patch.active
    ? ['TOKEN', 'DELETE ' + version, 'PUT ' + (version + 1), 'STORE_BINDING']
    : ['TOKEN', 'PUT ' + version, 'STORE_BINDING']);
  expect(f.states.at(-1).phase).toBe('ready');
  expect(await f.platform.readTestIntent()).toEqual(originalIntent);
  f.c.dispose();
});

test.each([
  { enabled: false },
  { selfTestEnabled: true },
  { platforms: ['WEB'] },
])(
  'OFF and canary-only configurations do not admit business transition: %j',
  async patch => {
    const f = fixture();
    Object.assign(f.capabilities, patch);
    await f.c.refresh();
    await f.c.enable();
    expect(f.effects).toEqual([]);
    expect(f.states.at(-1).phase).toBe('unavailable');
    f.c.dispose();
  },
);

test('historical receipt 404 does not block explicit normal enrollment or replay the old request', async () => {
  const f = fixture();
  f.service.readTest = async () => {
    throw Error('original family is not this family');
  };
  await f.c.refresh();
  await f.c.enable();
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 2', 'STORE_BINDING']);
  expect(f.states.at(-1).phase).toBe('ready');
  expect(await f.platform.readTestIntent()).toEqual(originalIntent);
  f.c.dispose();
});

test('a different local marker cannot be replaced using stale cleanup evidence', async () => {
  const f = fixture();
  f.setMarker(nextBinding);
  await f.c.refresh();
  await f.c.enable();
  expect(writes(f.effects)).toEqual([]);
  expect(f.marker()).toEqual(nextBinding);
  f.c.dispose();
});

test('a normal binding survives restart with its immutable historical TEST journal', async () => {
  const f = fixture();
  f.setMarker(nextBinding);
  f.setRegistration({ ...nextBinding, active: true, state: 'ACTIVE' });
  f.service.register = async (_i: any, _token: string, version: number) => {
    f.effects.push('PUT ' + version);
    return {
      exists: true,
      ...nextBinding,
      active: true,
      ownership: 'OWN',
      state: 'ACTIVE',
    };
  };
  await f.c.refresh();
  expect(f.states.at(-1)).toMatchObject({
    phase: 'ready',
    canEnrollNormal: false,
    canReconcile: true,
    selfTestEnabled: false,
  });
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 3', 'STORE_BINDING']);
  expect(await f.platform.readTestIntent()).toEqual(originalIntent);
  f.c.dispose();
});

test('an already enrolled current OWN normal binding does not depend on access to another family historical TEST', async () => {
  const f = fixture();
  f.setMarker(nextBinding);
  f.setRegistration({ ...nextBinding, active: true, state: 'ACTIVE' });
  f.service.readTest = async () => {
    throw Error('historical receipt belongs to an earlier family');
  };
  f.service.register = async (_i: any, _token: string, version: number) => {
    f.effects.push('PUT ' + version);
    return {
      exists: true,
      ...nextBinding,
      active: true,
      ownership: 'OWN',
      state: 'ACTIVE',
    };
  };
  await f.c.refresh();
  expect(f.states.at(-1)).toMatchObject({
    phase: 'ready',
    selfTestEnabled: false,
  });
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 3', 'STORE_BINDING']);
  await f.c.selfTest();
  expect(f.states.at(-1).phase).toBe('ready');
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 3', 'STORE_BINDING']);
  expect(await f.platform.readTestIntent()).toEqual(originalIntent);
  f.c.dispose();
});

test('stale expected-version rejection never retries the normal PUT or rewrites the TEST journal', async () => {
  const f = fixture();
  f.service.register = async (_i: any, _token: string, version: number) => {
    f.effects.push('PUT ' + version);
    throw Error('412 NOTIFICATION_BINDING_STALE');
  };
  await f.c.refresh();
  await f.c.enable();
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 2']);
  expect(f.marker()).toEqual(originalBinding);
  expect(await f.platform.readTestIntent()).toEqual(originalIntent);
  expect(f.states.at(-1).phase).toBe('error');
  f.c.dispose();
});

test('denied consent prevents normal enrollment after verified cleanup', async () => {
  const f = fixture();
  f.platform.support = async () => 'default';
  f.platform.requestPermission = async () => {
    f.effects.push('DENIED_PERMISSION');
    return 'denied';
  };
  await f.c.refresh();
  await f.c.enable();
  expect(writes(f.effects)).toEqual(['DENIED_PERMISSION']);
  expect(f.marker()).toEqual(originalBinding);
  f.c.dispose();
});

test('enable checks fresh capabilities before admitting the historical TEST transition', async () => {
  const f = fixture();
  await f.c.refresh();
  f.effects.length = 0;
  f.service.capabilities = async () => ({ ...f.capabilities, enabled: false });
  await f.c.enable();
  expect(f.effects).toEqual([]);
  expect(f.states.at(-1).phase).toBe('unavailable');
  f.c.dispose();
});

test('changed registry or owner after cleanup verification never takes over another family', async () => {
  const f = fixture();
  await f.c.refresh();
  f.platform.token = async () => {
    f.effects.push('TOKEN');
    f.setRegistration({ ownership: 'OTHER_SESSION', bindingVersion: 3 });
    return 'SYNTHETIC-NORMAL-TOKEN';
  };
  await f.c.enable();
  expect(writes(f.effects)).toEqual(['TOKEN']);
  expect(f.marker()).toEqual(originalBinding);
  f.c.dispose();
});

test('an ACTIVE foreign-family registration is replaced only by explicit normal PUT without foreign DELETE', async () => {
  const f = fixture();
  f.setRegistration({ ownership: 'OTHER_SESSION', active: true, state: 'ACTIVE' });
  await f.c.refresh();
  expect(writes(f.effects)).toEqual([]);
  await f.c.enable();
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 2', 'STORE_BINDING']);
  expect(await f.platform.readTestIntent()).toEqual(originalIntent);
  f.c.dispose();
});

test('automatic normal renewal cannot become a new enrollment when registry ownership changes', async () => {
  const f = fixture();
  f.setMarker(nextBinding);
  f.setRegistration({ ...nextBinding, active: true, state: 'ACTIVE' });
  let capabilityReads = 0;
  f.service.capabilities = async () => {
    if (++capabilityReads > 1) f.setRegistration({ registrationId: id(7), bindingVersion: 4, ownership: 'OTHER_SESSION', active: true, state: 'ACTIVE' });
    return f.capabilities;
  };
  await f.c.refresh();
  expect(writes(f.effects)).toEqual([]);
  expect(f.states.at(-1)).toMatchObject({ phase: 'off', canEnrollNormal: true, canDisable: false });
  await f.c.enable();
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 4', 'STORE_BINDING']);
  f.c.dispose();
});

test('automatic renewal respects a marker cleared while obtaining the token', async () => {
  const f = fixture();
  f.setMarker(nextBinding);
  f.setRegistration({ ...nextBinding, active: true, state: 'ACTIVE' });
  f.platform.token = async () => { f.effects.push('TOKEN'); f.setMarker(null); return 'SYNTHETIC-NORMAL-TOKEN'; };
  await f.c.refresh();
  expect(writes(f.effects)).toEqual(['TOKEN']);
  expect(f.marker()).toBeNull();
  expect(f.states.at(-1).phase).toBe('off');
  f.c.dispose();
});

test('automatic renewal does not publish a returned binding after concurrent opt-out', async () => {
  const f = fixture();
  f.setMarker(nextBinding);
  f.setRegistration({ ...nextBinding, active: true, state: 'ACTIVE' });
  f.service.register = async (_i: any, _token: string, version: number) => {
    f.effects.push('PUT ' + version);
    f.setMarker(null);
    return { exists: true, ...nextBinding, bindingVersion: version + 1, active: true, ownership: 'OWN', state: 'ACTIVE' };
  };
  await f.c.refresh();
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 3']);
  expect(f.marker()).toBeNull();
  expect(f.states.at(-1).phase).toBe('off');
  f.c.dispose();
});

test('automatic renewal never requests notification permission without a user action', async () => {
  const f = fixture();
  f.setMarker(nextBinding);
  f.setRegistration({ ...nextBinding, active: true, state: 'ACTIVE' });
  let reads = 0;
  f.platform.support = async () => ++reads === 1 ? 'granted' : 'default';
  await f.c.refresh();
  expect(writes(f.effects)).toEqual([]);
  f.c.dispose();
});

test('lost normal PUT response is reconciled by registry GET without retrying PUT', async () => {
  const f = fixture();
  f.service.register = async (_i: any, _token: string, version: number) => {
    f.effects.push('PUT ' + version);
    f.setRegistration({ ...nextBinding, bindingVersion: version + 1, active: true, state: 'ACTIVE', ownership: 'OWN' });
    throw Error('response lost');
  };
  await f.c.refresh();
  await f.c.enable();
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 2', 'STORE_BINDING']);
  expect(f.states.at(-1).phase).toBe('ready');
  expect(await f.platform.readTestIntent()).toEqual(originalIntent);
  f.c.dispose();
});

test('a failed proven registry read blocks enrollment before token or PUT', async () => {
  const f = fixture();
  f.service.read = async () => { throw Error('403 proof not verified'); };
  await f.c.refresh();
  await f.c.enable();
  expect(writes(f.effects)).toEqual([]);
  f.c.dispose();
});

test('normal enrollment cannot reuse the historical TEST binding', async () => {
  const f = fixture();
  f.service.register = async (_i: any, _token: string, version: number) => {
    f.effects.push('PUT ' + version);
    return { exists: true, ...originalBinding, bindingVersion: version + 1, active: true, state: 'ACTIVE', ownership: 'OWN' };
  };
  await f.c.refresh();
  await f.c.enable();
  expect(writes(f.effects)).toEqual(['TOKEN', 'PUT 2']);
  expect(f.marker()).toEqual(originalBinding);
  expect(f.states.at(-1).phase).toBe('error');
  f.c.dispose();
});

test('owner change during current registry verification discards transition', async () => {
  const f = fixture();
  f.service.read = async () => {
    f.changeOwner();
    return {
      exists: true, ...originalBinding, bindingVersion: 2,
      active: false, ownership: 'OWN', state: 'REVOKED',
    };
  };
  await f.c.refresh();
  await f.c.enable();
  expect(writes(f.effects)).toEqual([]);
  expect(f.marker()).toEqual(originalBinding);
  f.c.dispose();
});
