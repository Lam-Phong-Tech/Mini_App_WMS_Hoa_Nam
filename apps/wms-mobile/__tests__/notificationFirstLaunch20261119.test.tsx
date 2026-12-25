jest.mock('../src/navigation/RootNavigator',()=>({RootNavigator:()=>null}));
jest.mock('../src/sync/bootstrap',()=>({initDataLayer:jest.fn()}));
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {AppState, NativeModules, PermissionsAndroid, Platform} from 'react-native';
import App from '../src/app/App';

const originalVersion=Platform.Version;
const originalAppState=AppState.currentState;
let tree:Renderer.ReactTestRenderer|undefined;
beforeEach(()=>{
  jest.replaceProperty(Platform,'OS','android');
  Object.defineProperty(Platform,'Version',{configurable:true,value:33});
  // These cases exercise a foreground launch. Unknown cold state has its own regression.
  Object.defineProperty(AppState,'currentState',{configurable:true,writable:true,value:'active'});
});
afterEach(async()=>{
  if(tree) await act(async()=>tree!.unmount()); tree=undefined;
  delete NativeModules.HnNotificationPush;
  Object.defineProperty(Platform,'Version',{configurable:true,value:originalVersion});
  Object.defineProperty(AppState,'currentState',{configurable:true,writable:true,value:originalAppState});
  jest.restoreAllMocks();
  expect(global.fetch).not.toHaveBeenCalled();
});
async function launch(){await act(async()=>{tree=Renderer.create(<App/>);});}
test('first Android launch asks before login and granted permission survives subsequent launches',async()=>{
  let granted=false;
  const support=jest.fn(async()=>granted?'granted':'default');
  const claimPermissionPrompt=jest.fn(async()=>true);
  NativeModules.HnNotificationPush={support,claimPermissionPrompt};
  const request=jest.spyOn(PermissionsAndroid,'request').mockImplementation(async()=>{
    granted=true;return PermissionsAndroid.RESULTS.GRANTED;
  });
  await launch();expect(request).toHaveBeenCalledTimes(1);
  await act(async()=>tree!.unmount());await launch();
  // Reopening records the existing grant idempotently, without another OS ask.
  expect(request).toHaveBeenCalledTimes(1);expect(claimPermissionPrompt).toHaveBeenCalledTimes(2);
});
test('declined first prompt is not repeated on the next app launch',async()=>{
  let claimed=false;
  NativeModules.HnNotificationPush={support:async()=>'default',claimPermissionPrompt:async()=>{
    if(claimed)return false;claimed=true;return true;
  }};
  const request=jest.spyOn(PermissionsAndroid,'request').mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);
  await launch();expect(request).toHaveBeenCalledTimes(1);
  await act(async()=>tree!.unmount());await launch();expect(request).toHaveBeenCalledTimes(1);
});
test('Web app boot does not automatically ask browser notification permission',async()=>{
  jest.replaceProperty(Platform,'OS','web');
  const support=jest.fn(async()=>'default');NativeModules.HnNotificationPush={support};
  await launch();expect(support).not.toHaveBeenCalled();
});
test('native readiness failure cannot replace the login screen with an unhandled error',async()=>{
  NativeModules.HnNotificationPush={support:async()=>{throw Error('Unavailable');}};
  await expect(launch()).resolves.toBeUndefined();
});
