import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {notificationPush} from '../src/native/notificationPush';

const originalVersion = Platform.Version;
afterEach(() => {
  delete NativeModules.HnNotificationPush;
  Object.defineProperty(Platform, 'Version', {configurable:true, value:originalVersion});
  jest.restoreAllMocks();
});
test('the shipped Android project enables its configured notification module without an extra export flag', () => {
  const properties = readFileSync(resolve(__dirname, '../android/gradle.properties'), 'utf8');
  const defaults = Object.fromEntries(properties.split(/\r?\n/).filter(line=>!/^\s*[#!]/.test(line))
    .map(line=>line.match(/^\s*([^=\s]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m=>[m![1],m![2]]));
  expect(defaults.hnNotificationDevTest).toBe('true');
});
test('first automatic prompt grants once; later restores keep the OS grant without asking again', async () => {
  Object.defineProperty(Platform, 'Version', {configurable:true, value:33});
  let granted = false, claimed = false;
  const support = jest.fn(async () => granted ? 'granted' : 'default');
  const claimPermissionPrompt = jest.fn(async () => {
    if (claimed) return false;
    claimed = true; return true;
  });
  const request = jest.spyOn(PermissionsAndroid,'request').mockImplementation(async () => {
    granted = true; return PermissionsAndroid.RESULTS.GRANTED;
  });
  NativeModules.HnNotificationPush = {support, claimPermissionPrompt};
  for (let i=0;i<4;i++) expect(await notificationPush.requestPermission({automatic:true})).toBe('granted');
  expect(request).toHaveBeenCalledTimes(1);
  expect(claimPermissionPrompt).toHaveBeenCalledTimes(1);
});
test('concurrent automatic restores share the persistent claim and cannot open two OS prompts', async () => {
  Object.defineProperty(Platform, 'Version', {configurable:true, value:33});
  let claimed = false;
  const request = jest.spyOn(PermissionsAndroid,'request').mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);
  NativeModules.HnNotificationPush = {support:async ()=>'default', claimPermissionPrompt:async () => {
    if(claimed) return false; claimed=true; return true;
  }};
  await Promise.all([1,2,3].map(()=>notificationPush.requestPermission({automatic:true})));
  expect(request).toHaveBeenCalledTimes(1);
  await notificationPush.requestPermission({automatic:true});
  expect(request).toHaveBeenCalledTimes(1);
});
