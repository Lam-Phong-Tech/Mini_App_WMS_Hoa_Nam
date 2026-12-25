import {createApiClient} from '../src/api/client';
import * as runtime from '../src/config/p12Release';
import {clearSession} from '../src/auth/session';
import {createStorage,createMemoryBackend,setAppStorageForTesting} from '../src/storage/storage';
const environment={name:'dev-test' as const,label:'QA',apiBaseUrl:'https://khohoanamdev.lptech.info.vn',expectedTier:'dev-test' as const,environmentClassVerified:true,wmsGateApproved:false,behindEdgeProxy:false,requestTimeoutMs:1000};
const log={debug:jest.fn(),info:jest.fn(),warn:jest.fn(),error:jest.fn()};
beforeEach(()=>{setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();});
afterEach(()=>jest.restoreAllMocks());
const response=()=>({ok:true,status:200,headers:{get:()=>null},text:async()=>JSON.stringify({success:true,data:[]})}) as any;

test('already-aborted read never dispatches a transport or retries',async()=>{
  const controller=new AbortController();controller.abort();const fetchImpl=jest.fn(async()=>response());
  const api=createApiClient({environment,fetchImpl,log,getSession:()=>undefined});
  await expect(api.get('/api/v1/auth/me',{signal:controller.signal})).rejects.toMatchObject({kind:'cancelled'});
  expect(fetchImpl).not.toHaveBeenCalled();
});

test('navigation cancellation while a runtime preflight waits cannot dispatch the delayed document GET',async()=>{
  let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
  const verify=jest.spyOn(runtime,'verifyP12Runtime').mockImplementation(()=>gate);
  const controller=new AbortController();const fetchImpl=jest.fn(async()=>response());
  const api=createApiClient({environment,fetchImpl,log,getSession:()=>undefined});
  const request=api.get('/api/v1/mini-app/documents',{p12Read:true,signal:controller.signal});
  expect(verify).toHaveBeenCalledTimes(1);
  expect(verify).toHaveBeenCalledWith(expect.any(Function),environment,controller.signal);
  controller.abort();release();
  await expect(request).rejects.toMatchObject({kind:'cancelled'});
  expect(fetchImpl).not.toHaveBeenCalled();
});
