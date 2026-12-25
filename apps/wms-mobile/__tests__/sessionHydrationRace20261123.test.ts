const mockRead=jest.fn();
jest.mock('../src/auth/secureRefreshToken',()=>({readSecureRefreshToken:()=>mockRead(),writeSecureRefreshToken:jest.fn(async()=>undefined),clearSecureRefreshToken:jest.fn(async()=>undefined)}));
import { clearSession, getSession, hydrateSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting } from '../src/storage/storage';
const base={accessToken:'fixture-original',userId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',authSessionId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',activeWarehouseId:'cccccccc-cccc-4ccc-8ccc-cccccccccccc'};
function deferred<T>(){let resolve!:(v:T)=>void;const promise=new Promise<T>(yes=>{resolve=yes;});return{promise,resolve};}
beforeEach(()=>{setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();mockRead.mockReset();});
afterEach(()=>clearSession());
test.each(['token','warehouse'] as const)('late hydration cannot roll back a newer same-family %s revision',async field=>{
  setSession(base);const read=deferred<string>();mockRead.mockReturnValue(read.promise);
  const old=hydrateSession();
  const latest=field==='token'?{...base,accessToken:'fixture-newer-access',issuedAtMs:200,expiresAtMs:400}:{...base,activeWarehouseId:'dddddddd-dddd-4ddd-8ddd-dddddddddddd'};
  setSession(latest);const bytes=getAppStorage().getString('auth.session');read.resolve('fixture-old-read');
  await old.catch(()=>undefined);
  expect(getSession()).toEqual(latest);expect(getAppStorage().getString('auth.session')).toBe(bytes);
});
test('external public-record replacement cancels the old hydration and retains the newer persisted record',async()=>{
  setSession(base);const read=deferred<string>();mockRead.mockReturnValue(read.promise);
  const old=hydrateSession();getAppStorage().setObject('auth.session',{...base,accessToken:'fixture-external-newer'});
  const bytes=getAppStorage().getString('auth.session');read.resolve('fixture-old-read');
  const result=await old.then(()=>({kind:'fulfilled'}),error=>error);
  expect(result).toMatchObject({kind:'cancelled'});expect(getAppStorage().getString('auth.session')).toBe(bytes);
});
