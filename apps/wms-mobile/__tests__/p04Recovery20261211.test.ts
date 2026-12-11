import {createP04Flow} from '../src/features/inbound/p04Flow';
import {createMemoryBackend,createStorage} from '../src/storage/storage';
import {parseP04Recovery,P04_RECOVERY_CONTRACT} from '../src/services/wms/p04Recovery';
import {createP04Service} from '../src/services/wms/p04Inbound';
import {AppError} from '../src/errors/AppError';

const uuid=(n:number)=>`${String(n).padStart(8,'0')}-1111-4111-8111-111111111111`;
const old={actorId:uuid(1),authSessionId:uuid(2),warehouseId:uuid(3)};
const observer={...old,authSessionId:uuid(4)};
const id={documentId:uuid(5),scanSessionId:uuid(6)};
const intent={key:uuid(7),command:'RECORD' as const,version:3};
function envelope(i:any=intent,outcome='SUCCEEDED') {
 const recorded=i.command==='RECORD';
 const receipt={actor_id:old.actorId,auth_session_id:old.authSessionId,request_id:i.key,document_id:id.documentId,
   scan_session_id:id.scanSessionId,warehouse_id:old.warehouseId,operation:'INBOUND',command:i.command,version:i.version+1,outcome:'SUCCEEDED',committed_at:'2026-12-11T03:32:18Z'};
 const check=['VALIDATE','REVIEW'].includes(i.command);
 return {success:true,meta:{contract:'mini-app-p04-v1',recovery_contract:P04_RECOVERY_CONTRACT},data:{actor_id:old.actorId,observer_auth_session_id:observer.authSessionId,
   original_auth_session_id:old.authSessionId,warehouse_id:old.warehouseId,document_id:id.documentId,scan_session_id:id.scanSessionId,operation:'INBOUND',request_id:i.key,command:i.command,request_version:i.version,
   outcome:check?'READ_ONLY_NOT_RECORDED':outcome,resolved:check||outcome==='SUCCEEDED',receipt:check||outcome==='UNKNOWN'?null:receipt,
   document:{document_id:id.documentId,scan_session_id:id.scanSessionId,actor_id:old.actorId,auth_session_id:old.authSessionId,warehouse_id:old.warehouseId,operation:'INBOUND',status:recorded?'RECORDED':'DRAFT',version:i.version+1,last_request_id:i.key,business_document_id:recorded?uuid(8):null,document_no:'PN-TEST-ONLY'},
   record_result:recorded?{data:{document_id:uuid(8),doc_no:'PN-TEST-ONLY',draft_id:id.documentId,record_status:'RECORDED',posted:false,status:'SCANNING',stock_effect:'NONE'},receipt,business_status:'POSTED',posted_on_web:true}:null,
   read_only:true,mutation_allowed:false,retry:'NONE',cancel_allowed:false,check_result_recorded:false,stock_effect:'NONE',observed_at:'2026-12-11T04:41:00Z'}};
}
const parsed=(i:any=intent,outcome='SUCCEEDED')=>parseP04Recovery(envelope(i,outcome),observer,old,id,i);
function fixture(i:any=intent) {
 const storage=createStorage(createMemoryBackend());
 let session:any={userId:observer.actorId,authSessionId:observer.authSessionId,activeWarehouseId:observer.warehouseId};
 const retained:any={id:id.documentId,identity:id,scope:old,ui:{step:0,name:'Saved fixture',codes:[],note:''},items:[],rows:[],closed:true,updatedAt:1};
 if(['VALIDATE','REVIEW'].includes(i.command))retained.ownerChecks=[{command:i.command,requestId:i.key,shiftId:uuid(9),version:i.version,body:{},outcome:'UNKNOWN'}];
 else retained.pending={command:i.command,key:i.key,version:i.version,body:{warehouse_id:old.warehouseId,scan_session_id:id.scanSessionId},outcome:'UNKNOWN'};
 const key='p04.runs.v1/'+id.documentId;storage.setObject(key,retained);
 const service:any={live:false,context:jest.fn(async()=>({actor_id:observer.actorId,auth_session_id:observer.authSessionId,active_warehouse_id:observer.warehouseId,warehouse_context:{status:'READY'},warehouse_status:'ACTIVE',available_warehouses:[]})),types:jest.fn(async()=>[]),
  recovery:jest.fn(async()=>parsed(i)),detail:jest.fn(),reconcile:jest.fn(),save:jest.fn(),record:jest.fn(),cancel:jest.fn()};
 const flow=createP04Flow({storage,service,getSession:()=>session,checkDraftLimit:jest.fn(async()=>undefined)});
 return {storage,key,service,flow,setSession:(s:any)=>{session=s;}};
}
beforeEach(()=>jest.clearAllMocks());
test('closed old-family pending binds a read-only recovery target and exact original intent',async()=>{
 const f=fixture();expect(await f.flow.begin(undefined,undefined,undefined,true)).toBe(false);
 expect(f.flow.snapshot().recovery).toMatchObject({runId:id.documentId,status:'REQUIRED'});
 expect(await f.flow.recoverBlocking()).toBe(true);
 expect(f.service.recovery).toHaveBeenCalledWith(observer,old,id,intent);
 const kept:any=f.storage.getObject(f.key);
 expect(kept.pending).toBeUndefined();expect(kept.scope).toEqual(old);
 expect(kept.completed[0].request.key).toBe(intent.key);expect(kept.recoveryHistory[0].intent.outcome).toBe('UNKNOWN');
 expect(kept.result.postedOnWeb).toBe(true);expect(f.flow.snapshot().recovery?.status).toBe('RESOLVED');
 expect(await f.flow.begin(undefined,undefined,undefined,true)).toBe(true);
 for(const name of ['save','record','cancel','reconcile'])expect(f.service[name]).not.toHaveBeenCalled();
 expect(global.fetch).not.toHaveBeenCalled();f.flow.dispose();
});
test('POSTED alone does not resolve an unknown original key',async()=>{
 const f=fixture();f.service.recovery.mockResolvedValue(parsed(intent,'UNKNOWN'));
 const before=f.storage.getString(f.key);await f.flow.begin(undefined,undefined,undefined,true);await f.flow.recoverBlocking();
 expect(f.flow.snapshot().recovery?.status).toBe('UNRESOLVED');expect(f.storage.getString(f.key)).toBe(before);
 expect(await f.flow.begin(undefined,undefined,undefined,true)).toBe(false);expect(f.service.record).not.toHaveBeenCalled();f.flow.dispose();
});
test.each(['VALIDATE','REVIEW'])('retired %s keeps original UNKNOWN and never fabricates successful code acceptance',async command=>{
 const i={...intent,command};const f=fixture(i);await f.flow.begin(undefined,undefined,undefined,true);await f.flow.recoverBlocking();
 const kept:any=f.storage.getObject(f.key);expect(kept.ownerChecks[0].outcome).toBe('FAILED');expect(kept.recoveryHistory[0].intent.outcome).toBe('UNKNOWN');
 expect(kept.recoveryHistory[0].proof.outcome).toBe('READ_ONLY_NOT_RECORDED');expect(kept.result).toBeUndefined();expect(kept.scope).toEqual(old);
 expect(f.service.record).not.toHaveBeenCalled();f.flow.dispose();
});
test.each(['auth','network','parse'])('%s error keeps every journal byte',async kind=>{
 const f=fixture();f.service.recovery.mockRejectedValue(new AppError({kind:kind as any,message:'Fixture read failed'}));
 const before=f.storage.getString(f.key);await f.flow.begin(undefined,undefined,undefined,true);expect(await f.flow.recoverBlocking()).toBe(false);
 expect(f.storage.getString(f.key)).toBe(before);expect(f.service.save).not.toHaveBeenCalled();f.flow.dispose();
});
test('account change during response cannot retire old intent',async()=>{
 const f=fixture();f.service.recovery.mockImplementation(async()=>{f.setSession({userId:uuid(99),authSessionId:uuid(98),activeWarehouseId:old.warehouseId});return parsed();});
 const before=f.storage.getString(f.key);await f.flow.begin(undefined,undefined,undefined,true);expect(await f.flow.recoverBlocking()).toBe(false);
 expect(f.storage.getString(f.key)).toBe(before);f.flow.dispose();
});
test('concurrent journal edit is not overwritten',async()=>{
 const f=fixture();f.service.recovery.mockImplementation(async()=>{const r:any=f.storage.getObject(f.key);r.ui.note='User saved concurrently';f.storage.setObject(f.key,r);return parsed();});
 await f.flow.begin(undefined,undefined,undefined,true);expect(await f.flow.recoverBlocking()).toBe(false);
 const kept:any=f.storage.getObject(f.key);expect(kept.ui.note).toBe('User saved concurrently');expect(kept.pending.key).toBe(intent.key);f.flow.dispose();
});
test.each(['actor_id','observer_auth_session_id','original_auth_session_id','warehouse_id','document_id','scan_session_id','request_id','command','request_version','retry','mutation_allowed','resolved'])('decoder rejects wrong %s',field=>{
 const b:any=envelope();b.data[field]=typeof b.data[field]==='boolean'?!b.data[field]:field==='request_version'?99:'wrong';
 expect(()=>parseP04Recovery(b,observer,old,id,intent)).toThrow();
});
test.each(['request_id','version','auth_session_id','scan_session_id'])('decoder rejects wrong original receipt %s',field=>{
 const b:any=envelope();b.data.receipt[field]=field==='version'?99:uuid(99);expect(()=>parseP04Recovery(b,observer,old,id,intent)).toThrow();
});
test('service uses only GET query and observer scope, never mutation headers or old authentication',async()=>{
 const client:any={request:jest.fn(async()=>({status:200,data:envelope()}))};
 const service=createP04Service(client,()=>({userId:observer.actorId,authSessionId:observer.authSessionId,activeWarehouseId:observer.warehouseId} as any));
 await service.recovery(observer,old,id,intent);
 const req=client.request.mock.calls[0][0];expect(req.path).toBe('/api/v1/mini-app/inbound/drafts/'+id.documentId+'/recovery');
 expect(req.method).toBeUndefined();expect(req.body).toBeUndefined();expect(req.headers).toBeUndefined();
 expect(req.query).toMatchObject({original_auth_session_id:old.authSessionId,request_id:intent.key,request_version:3,command:'RECORD'});
});
