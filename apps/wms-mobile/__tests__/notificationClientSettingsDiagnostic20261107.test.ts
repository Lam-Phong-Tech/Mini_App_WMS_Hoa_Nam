import { collectNativeDiagnostic } from '../src/features/notifications/delivery/diagnostic';

const owner = { userId: 'actor-A', authSessionId: 'family-A' };
test('support diagnostic reports effective client settings read-only without activating or registering', async () => {
  const binding = { registrationId: 'fixture-binding', bindingVersion: 5 };
  const platform: any = { platform: 'ANDROID', identity: async () => ({ installationId: 'fixture-installation', proof: 'PRIVATE_PROOF' }),
    support: async () => 'granted', getBinding: async () => binding,
    readPreference: jest.fn(async () => ({ ...owner, enabled: true, revision: 3, active: true, channelId: 'hn_operations_v2', channelImportance: 4 })),
    activatePreference: jest.fn(), setPreference: jest.fn(), storeBinding: jest.fn(), requestPermission: jest.fn() };
  const service: any = { diagnose: async () => ({ registration_id: binding.registrationId, binding_version: 5 }), register: jest.fn() };
  const report = await collectNativeDiagnostic(platform, service, () => true, owner);
  expect(report?.client_settings).toEqual({ preference_enabled: true, preference_active: true, preference_revision: 3,
    system_permission: 'granted', channel_id: 'hn_operations_v2', channel_importance: 4, local_binding_matches_server: true });
  expect(platform.readPreference).toHaveBeenCalledWith(owner);
  for (const action of [platform.activatePreference, platform.setPreference, platform.storeBinding, platform.requestPermission, service.register]) expect(action).not.toHaveBeenCalled();
  expect(JSON.stringify(report)).not.toContain('PRIVATE_PROOF');
});
