import fixtures from './fixtures/fcmContentPolicyR4.json';
import {decodePushPayload} from '../src/features/notifications/delivery/parse';
import {receiveBackgroundPush} from '../src/web/notificationWorkerHandler';

const route = {contract: 'notification-delivery-v1',
  delivery_id: '11111111-1111-4111-8111-111111111111',
  recipient_id: '22222222-2222-4222-8222-222222222222',
  registration_id: '33333333-3333-4333-8333-333333333333', binding_version: '32',
  expires_at: '2099-01-01T00:00:00Z'};

test.each(fixtures)('PHP producer $name optional pair parses without altering the protected recipient', fixture => {
  const payload = decodePushPayload({...route, ...fixture.fields});
  expect(payload?.content).toEqual(fixture.fields);
  expect(payload?.recipientId).toBe(route.recipient_id);
  expect(payload?.registrationId).toBe(route.registration_id);
  expect(payload?.bindingVersion).toBe(32);
});

test.each(fixtures)('Web worker renders PHP producer $name content without a secondary API fallback', async fixture => {
  const show = jest.fn(async () => {}), resolveContent = jest.fn(async () => {throw new Error('Must not need content lookup');});
  const claim = jest.fn(async () => true);
  await receiveBackgroundPush({data: {...route, ...fixture.fields}}, {claim, show, resolveContent});
  expect(claim).toHaveBeenCalledTimes(1);
  expect(resolveContent).not.toHaveBeenCalled();
  expect(show).toHaveBeenCalledWith(fixture.fields.title, expect.objectContaining({body: fixture.fields.body, tag: 'hn:' + route.recipient_id}));
});

test('optional display fields do not permit unrecognized routing or private payload fields', () => {
  expect(decodePushPayload({...route, ...fixtures[0].fields, customer_phone: 'TEST-ONLY'})).toBeUndefined();
  expect(decodePushPayload({...route, ...fixtures[0].fields, registration_id: 'not-an-owner-id'})).toBeUndefined();
});
