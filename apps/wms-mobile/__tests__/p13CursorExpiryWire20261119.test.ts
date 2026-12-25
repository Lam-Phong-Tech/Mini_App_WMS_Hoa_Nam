import {fetchNotifications,P13_CONTRACT} from '../src/services/wms/notifications';
import {clearSession,setSession} from '../src/auth/session';
import {createStorage,createMemoryBackend,setAppStorageForTesting} from '../src/storage/storage';
const id=(n:number)=>'13710000-0000-4000-8000-'+String(n).padStart(12,'0');
const client=(expiry:unknown,present=true)=>({get:jest.fn(async()=>({status:200,data:{success:true,data:[{id:id(1),title:null,body:null,severity:null,read_at:null,created_at:null,event_key:null,subject:null}],meta:{contract:P13_CONTRACT,projection_revision:'p13-notifications-r2',count_unit:'NOTIFICATION_RECIPIENT',pagination_mode:'keyset',per_page:10,total:20,has_more:true,next_cursor:'opaque-next',...(present?{cursor_expires_at:expiry}:{})}}}))} as any);
beforeEach(()=>{setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();setSession({accessToken:'test-only',userId:id(10),authSessionId:id(11),activeWarehouseId:id(12)});});
afterEach(()=>clearSession());
test('preserves the server absolute deadline instead of inventing a client TTL',async()=>{
 const value='2026-11-19T02:15:00Z';const p=await fetchNotifications({perPage:10},client(value));
 expect((p as any).cursorExpiresAtMs).toBe(Date.parse(value));
});
test('an older server with no deadline remains readable without an invented expiry',async()=>{
 const p=await fetchNotifications({perPage:10},client(undefined,false));expect((p as any).cursorExpiresAtMs).toBeUndefined();
});
test.each(['yesterday','2026-11-19 02:15:00',1234,{}])('rejects malformed or timezone-ambiguous published deadline %p',async value=>{
 await expect(fetchNotifications({perPage:10},client(value))).rejects.toMatchObject({code:'P13_INVALID_RESPONSE'});
});
