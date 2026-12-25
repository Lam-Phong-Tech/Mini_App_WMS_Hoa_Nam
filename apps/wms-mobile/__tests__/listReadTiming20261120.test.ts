import {createApiClient} from '../src/api/client';
import {startListReadTiming} from '../src/api/listReadTiming';
import {clearSession} from '../src/auth/session';
import {createStorage,createMemoryBackend,setAppStorageForTesting} from '../src/storage/storage';

beforeEach(()=>{setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();});
afterEach(()=>jest.restoreAllMocks());
test('slow identity read emits only a fixed route alias and elapsed time without changing the response',async()=>{
  const clock=jest.spyOn(performance,'now').mockReturnValue(0);
  const warn=jest.fn();const log={debug:jest.fn(),info:jest.fn(),warn,error:jest.fn()};
  const fetchImpl=jest.fn(async()=>{clock.mockReturnValue(2100);return {ok:true,status:200,headers:{get:()=>null},text:async()=>JSON.stringify({data:{display_name:'private-name'}})} as any;});
  const api=createApiClient({environment:{name:'dev-test',label:'QA',apiBaseUrl:'https://example.invalid',expectedTier:'dev-test',environmentClassVerified:false,wmsGateApproved:false,behindEdgeProxy:false,requestTimeoutMs:1000},fetchImpl,log,getSession:()=>({accessToken:'private-access-token'})});
  const result=await api.get('/api/v1/auth/me',{query:{search:'private-search'}});
  expect(result.status).toBe(200);expect(fetchImpl).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith('WMS_SLOW_LIST_READ',{source:'IDENTITY',elapsedMs:2100});
  expect(JSON.stringify(warn.mock.calls)).not.toMatch(/private|Bearer|Authorization|query|display_name/);
});

test('slow failed GET is measured but no request is retried or error body logged',async()=>{
  const clock=jest.spyOn(performance,'now').mockReturnValue(0);const warn=jest.fn();
  const fetchImpl=jest.fn(async()=>{clock.mockReturnValue(2300);throw new TypeError('private-network-detail');});
  const api=createApiClient({environment:{name:'dev-test',label:'QA',apiBaseUrl:'https://example.invalid',expectedTier:'dev-test',environmentClassVerified:false,wmsGateApproved:false,behindEdgeProxy:false,requestTimeoutMs:1000},fetchImpl,log:{debug:jest.fn(),info:jest.fn(),warn,error:jest.fn()},getSession:()=>undefined});
  await expect(api.get('/api/v1/auth/me')).rejects.toMatchObject({kind:'network'});
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith('WMS_SLOW_LIST_READ',{source:'IDENTITY',elapsedMs:2300});
  expect(JSON.stringify(warn.mock.calls)).not.toContain('private-network-detail');
});

test('fast reads, commands and dynamic detail paths emit no list telemetry',()=>{
  const clock=jest.spyOn(performance,'now').mockReturnValue(0);const warn=jest.fn();
  const commands=startListReadTiming({warn},'POST','/api/v1/auth/me');
  const details=startListReadTiming({warn},'GET','/api/v1/mini-app/inbound-documents/private-id');
  const fast=startListReadTiming({warn},'GET','/api/v1/auth/me');
  clock.mockReturnValue(999);fast();clock.mockReturnValue(5000);commands();details();
  expect(warn).not.toHaveBeenCalled();
});

test('slow timing is emitted once and a broken diagnostic sink cannot fail the original caller',()=>{
  const clock=jest.spyOn(performance,'now').mockReturnValue(0);const warn=jest.fn(()=>{throw Error('sink down');});
  const finish=startListReadTiming({warn},'GET','/api/v1/mini-app/documents');clock.mockReturnValue(2000);
  expect(()=>{finish();finish();}).not.toThrow();expect(warn).toHaveBeenCalledTimes(1);
});

test('without a monotonic clock wall-clock jumps do not create fabricated slow reads',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'performance');
  const date=jest.spyOn(Date,'now').mockReturnValue(100000);const warn=jest.fn();
  Object.defineProperty(globalThis,'performance',{value:undefined,configurable:true});
  try {const finish=startListReadTiming({warn},'GET','/api/v1/auth/me');date.mockReturnValue(160050);finish();expect(warn).not.toHaveBeenCalled();}
  finally {if(descriptor)Object.defineProperty(globalThis,'performance',descriptor);}
});
