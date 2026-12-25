import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {AppState} from 'react-native';
import {useForegroundSessionCheck} from '../src/auth/useForegroundSessionCheck';
import {setSession,clearSession,getSession} from '../src/auth/session';
import {createMemoryBackend,createStorage,setAppStorageForTesting} from '../src/storage/storage';
import {SessionExpiredScreen} from '../src/features/auth/StatusScreen';
import {AppProviders} from '../src/app/App';
let tree:Renderer.ReactTestRenderer;
const originalState = AppState.currentState;
afterEach(async()=>{if(tree)await act(async()=>tree.unmount());jest.restoreAllMocks();clearSession();AppState.currentState=originalState;jest.useRealTimers();});
test('TC05 checks immediately and each active minute, single-flight, paused in background and cleaned up',async()=>{
 jest.useFakeTimers();AppState.currentState='active';
 setAppStorageForTesting(createStorage(createMemoryBackend()));setSession({accessToken:'fixture'});
 let changed!:(s:string)=>void,done!:()=>void;const remove=jest.fn();
 jest.spyOn(AppState,'addEventListener').mockImplementation((_event,callback)=>{changed=callback as (s:string)=>void;return{remove};});
 const check=jest.fn(()=>new Promise<void>(r=>{done=r;}));
 function Harness(){useForegroundSessionCheck(true,check);return null;}
 await act(async()=>{tree=Renderer.create(<Harness/>);});expect(check).toHaveBeenCalledTimes(1);
 await act(async()=>{jest.advanceTimersByTime(120000);changed('background');changed('active');});expect(check).toHaveBeenCalledTimes(1);
 await act(async()=>done());
 await act(async()=>jest.advanceTimersByTime(59999));expect(check).toHaveBeenCalledTimes(1);
 await act(async()=>jest.advanceTimersByTime(1));expect(check).toHaveBeenCalledTimes(2);
 await act(async()=>done());
 await act(async()=>{changed('background');jest.advanceTimersByTime(180000);});expect(check).toHaveBeenCalledTimes(2);
 await act(async()=>changed('active'));expect(check).toHaveBeenCalledTimes(3);
 await act(async()=>done());await act(async()=>tree.unmount());expect(remove).toHaveBeenCalled();
 await act(async()=>jest.advanceTimersByTime(120000));expect(check).toHaveBeenCalledTimes(3);
});
test('TC05 temporary check failures keep the current session and allow a later heartbeat',async()=>{
 jest.useFakeTimers();AppState.currentState='active';
 setAppStorageForTesting(createStorage(createMemoryBackend()));setSession({accessToken:'fixture'});
 const check=jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
 function Harness(){useForegroundSessionCheck(true,check);return null;}
 await act(async()=>{tree=Renderer.create(<Harness/>);});
 await act(async()=>jest.advanceTimersByTime(60000));expect(check).toHaveBeenCalledTimes(2);
 expect(getSession()?.accessToken).toBe('fixture');
});
test('TC05 a new local family starts its own heartbeat while an old check is pending',async()=>{
 jest.useFakeTimers();AppState.currentState='active';
 setAppStorageForTesting(createStorage(createMemoryBackend()));setSession({accessToken:'fixture-A',userId:'actor',authSessionId:'family-A'});
 let done!:()=>void;
 const check=jest.fn().mockImplementationOnce(()=>new Promise<void>(r=>{done=r;})).mockResolvedValue(undefined);
 function Harness(){useForegroundSessionCheck(true,check);return null;}
 await act(async()=>{tree=Renderer.create(<Harness/>);});expect(check).toHaveBeenCalledTimes(1);
 await act(async()=>setSession({accessToken:'fixture-B',userId:'actor',authSessionId:'family-B'}));expect(check).toHaveBeenCalledTimes(2);
 await act(async()=>done());
 await act(async()=>jest.advanceTimersByTime(60000));expect(check).toHaveBeenCalledTimes(3);
 await act(async()=>clearSession());
 await act(async()=>jest.advanceTimersByTime(120000));expect(check).toHaveBeenCalledTimes(3);
});
test('TC05 replacement screen tells user to log in explicitly and not replay retained data',async()=>{
 await act(async()=>{tree=Renderer.create(<AppProviders><SessionExpiredScreen reasonCode="AUTH_SESSION_REPLACED" onRelogin={()=>undefined}/></AppProviders>);});
 const body=JSON.stringify(tree.toJSON());expect(body).toContain('Phiên đăng nhập đã được thay thế');expect(body).toContain('không tự gửi lại');expect(body).not.toContain('Phiên đăng nhập đã hết hạn');
});
