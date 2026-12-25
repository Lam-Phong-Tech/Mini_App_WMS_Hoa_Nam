/** Captured sanitized GET metadata; synthetic owner only, no writer or network. */
import React from 'react';
import Renderer from 'react-test-renderer';
import { TextInput } from 'react-native';
import { AppProviders } from '../src/app/App';
import { decodePasswordPolicy, decodeSecurityContract, validateSecurityPasswords } from '../src/contracts/p11Security';
import { P11PasswordScreen } from '../src/features/profile/P11SecurityScreens';
import { P11FormContent } from '../src/features/profile/P11Presentation';
import { decodeProfile } from '../src/services/wms/profile';
import { securityContextFromProfile } from '../src/services/wms/security';
import { clearSession, getSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting } from '../src/storage/storage';
import { USER_ID, FAMILY, OTHER, profileResponse } from './fixtures/p10Contract';
import { passwordPolicy } from './fixtures/p11Policy';

const captured = require('./fixtures/p11LiveSecurity20261118.json');
const contract = (): any => JSON.parse(JSON.stringify(captured.security_contract));
const policy = () => decodeSecurityContract(contract())!;
const values = (newPassword: string) => ({ currentPassword: 'synthetic-old', newPassword, newPasswordConfirmation: newPassword });
const user = (security = contract()) => {
  const response = profileResponse();
  response.data.meta.security_contract = security;
  return decodeProfile(response);
};
let tree: Renderer.ReactTestRenderer | undefined;

beforeEach(() => {
  clearSession();
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession({ accessToken: 'offline-only', userId: USER_ID, authSessionId: FAMILY });
});
afterEach(async () => {
  await Renderer.act(async () => { tree?.unmount(); });
  tree = undefined;
  clearSession();
});

test('sanitized live v2 contract loads under the original owner without changing release readiness', () => {
  expect(decodeSecurityContract(contract())).toBeDefined();
  const context = securityContextFromProfile(user());
  expect(context).toMatchObject({ productionReady: false, contractVersion: 'p11-existing-routes-v1', policy: {
    version: 'p11-password-v2-bcrypt', minLength: 8, maxLength: 64, maxUtf8Bytes: 72,
    compositionRules: ['UPPERCASE', 'LOWERCASE', 'DIGIT', 'SPECIAL'],
    maxAgeDays: 90, historyLimit: 5, systemIssuedPermanent: true,
  } });
  expect(getSession()?.authSessionId).toBe(FAMILY);
});

test.each(['bcrypt', 'argon2id'])('legacy v1 %s retains its empty composition policy', hasher => {
  expect(decodePasswordPolicy(passwordPolicy(hasher))).toMatchObject({
    version: 'p11-password-v1-' + hasher, compositionRules: [], maxLength: 128,
  });
});

test.each([
  { version: 'p11-password-v3-bcrypt' },
  { version: 'p11-password-v2-argon2id', hasher: 'argon2id' },
  { hasher: 'argon2id' },
  { composition_rules: [] },
  { composition_rules: ['UPPERCASE', 'UNKNOWN_RULE'] },
  { composition_rules: ['uppercase'] },
  { composition_rules: ['UPPERCASE', 'UPPERCASE'] },
  { max_age_days: -1 },
  { history_limit: -1 },
  { system_issued_permanent: 'true' },
  { max_utf8_bytes: undefined },
  { nul_allowed: true },
])('unsupported v2 policy fails closed: %j', change => {
  const c = contract();
  Object.assign(c.password_policy, change);
  expect(decodeSecurityContract(c)).toBeUndefined();
  expect(() => securityContextFromProfile(user(c))).toThrow();
});

test.each([
  ['valid', 'Abcdef1!', true],
  ['Unicode uppercase', 'Ábcdef1!', true],
  ['Unicode letters are not special', 'Ábcdefg1', false],
  ['missing uppercase', 'abcdef1!', false],
  ['missing lowercase', 'ABCDEF1!', false],
  ['missing digit', 'Abcdefg!', false],
  ['missing special', 'Abcdefg1', false],
  ['space is not special', 'Abcdef1 ', false],
  ['seven characters', 'Abcde1!', false],
  ['64 characters', 'Aa1!' + 'x'.repeat(60), true],
  ['65 characters', 'Aa1!' + 'x'.repeat(61), false],
  ['72 UTF8 bytes', 'Aa1!' + 'é'.repeat(34), true],
  ['73 UTF8 bytes', 'Aa1!' + 'é'.repeat(34) + 'x', false],
  ['72 UTF8 emoji bytes', 'Aa1!' + '😀'.repeat(17), true],
  ['73 UTF8 emoji bytes', 'Aa1!' + '😀'.repeat(17) + 'x', false],
  ['NUL', 'Abcdef1!\0', false],
  ['unpaired surrogate', 'Abcdef1!\ud800', false],
] as const)('v2 composition/character/byte boundary: %s', (_name, value, valid) => {
  const decoded = policy();
  expect(decoded).toBeDefined();
  expect(!validateSecurityPasswords(values(value), decoded).newPassword).toBe(valid);
});

test('v2 confirmation stays exact and rule arrays cannot change after decoding', () => {
  const c = contract(), decoded = decodeSecurityContract(c)!;
  expect(decoded).toBeDefined();
  c.password_policy.composition_rules.length = 0;
  expect(Object.isFrozen(decoded.compositionRules)).toBe(true);
  expect(validateSecurityPasswords(values('abcdef1!'), decoded).newPassword).toBeDefined();
  expect(validateSecurityPasswords({ ...values('Abcdef1!'), newPasswordConfirmation: 'Abcdef1! ' }, decoded).newPasswordConfirmation).toBeDefined();
});

test('v2 policy loads the empty form and actual hints without entering credentials or invoking a writer', async () => {
  const me = user(), before = getAppStorage().keys();
  const writer = jest.fn(async (): Promise<never> => { throw Error('Writer forbidden in readiness test'); });
  await Renderer.act(async () => {
    tree = Renderer.create(<AppProviders><P11PasswordScreen user={me} fetchUser={async () => me}
      onBack={() => {}} changePasswordFn={writer} /></AppProviders>);
  });
  expect(tree!.root.findByType(P11FormContent).props.policy).toMatchObject({ version: 'p11-password-v2-bcrypt' });
  expect(tree!.root.findAllByType(TextInput).every(field => field.props.value === '' && field.props.editable)).toBe(true);
  const output = JSON.stringify(tree!.toJSON());
  for (const hint of ['8 đến 64', '72 byte UTF-8', 'chữ hoa', 'chữ thường', 'chữ số', 'ký tự đặc biệt', '90 ngày', '5 mật khẩu'])
    expect(output).toContain(hint);
  expect(output).not.toContain('Chưa có chính sách mật khẩu hợp lệ');
  expect(writer).not.toHaveBeenCalled();
  expect(getAppStorage().keys()).toEqual(before);
});

test('v2 metadata cannot authorize a different auth family', () => {
  expect(() => securityContextFromProfile({ ...user(), auth_session_id: OTHER })).toThrow();
});

test('loading v2 policy preserves an existing UNKNOWN password marker and disabled empty form', async () => {
  const me = user(), store = getAppStorage();
  const key = 'p11-command-uncertain/v1/' + USER_ID + '/password';
  const marker = { schema: 'p11-uncertain-v1', actorId: USER_ID, authSessionId: FAMILY, action: 'password', state: 'UNKNOWN' };
  store.setObject(key, marker);
  const writer = jest.fn(async (): Promise<never> => { throw Error('Writer forbidden'); });
  await Renderer.act(async () => {
    tree = Renderer.create(<AppProviders><P11PasswordScreen user={me} fetchUser={async () => me}
      onBack={() => {}} changePasswordFn={writer} /></AppProviders>);
  });
  expect(tree!.root.findByType(P11FormContent).props.policy).toMatchObject({ version: 'p11-password-v2-bcrypt' });
  expect(tree!.root.findAllByType(TextInput).every(field => field.props.value === '' && !field.props.editable)).toBe(true);
  expect(tree!.root.findByProps({ accessibilityLabel: 'Cập nhật mật khẩu' }).props.disabled).toBe(true);
  expect(store.getObject(key)).toEqual(marker);
  expect(writer).not.toHaveBeenCalled();
});
