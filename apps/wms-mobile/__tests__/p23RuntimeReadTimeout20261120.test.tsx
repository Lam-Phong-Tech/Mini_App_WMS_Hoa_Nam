import {createLinkedHistoryRead} from '../src/services/wms/linkedHistoryRead';
import {verifyP12Runtime} from '../src/config/p12Release';
import {ENVIRONMENTS} from '../src/config/env';
import {setSession,clearSession} from '../src/auth/session';
import {createStorage,createMemoryBackend,setAppStorageForTesting} from '../src/storage/storage';
import {context} from './fixtures/p09Mock';
const sha='a'.repeat(40);
beforeEach(()=>{jest.useFakeTimers();setAppStorageForTesting(createStorage(createMemoryBackend()));setSession(context().session!);});
afterEach(()=>{clearSession();jest.useRealTimers();});

test('P23 retains its original20-second client budget and accepts a valid nine-second health read',async()=>{
  const original=context();const ctx={...original,session:original.session!,user:{...original.user!,permissions:[...original.user!.permissions!,'history.read','inventory.view']}};
  const dataRead=new Error('EXPECTED_BUSINESS_GET');
  const get=jest.fn(async(path:string)=>{
    if(path==='/api/v1/health')return await new Promise<any>(resolve=>setTimeout(()=>resolve({status:200,data:{data:{build:{sha}}},header:()=> 'dev-test'}),9000));
    throw dataRead;
  });
  const api=createLinkedHistoryRead(()=>ctx,{get} as any);
  const result=api.sessions().then(()=>undefined,error=>error);
  await jest.advanceTimersByTimeAsync(9000);
  expect(await result).toBe(dataRead);
  expect(get.mock.calls.filter(([path])=>path!=='/api/v1/health')).toHaveLength(1);
});

test('P12 keeps its original eight-second runtime proof timeout',async()=>{
  const fetcher=jest.fn(async()=>await new Promise<any>(resolve=>setTimeout(()=>resolve({ok:true,redirected:false,headers:{get:()=> 'dev-test'},json:async()=>({data:{build:{sha}}})}),9000))) as unknown as typeof fetch;
  const result=verifyP12Runtime(fetcher,ENVIRONMENTS['dev-test']).then(()=>undefined,error=>error);
  await jest.advanceTimersByTimeAsync(8001);
  expect(await result).toMatchObject({code:'P12_RUNTIME_UNAVAILABLE'});
});
