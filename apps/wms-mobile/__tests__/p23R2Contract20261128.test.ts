/** R2 isolated source/permission regressions, not real delivery or DB evidence. */
import {p23V4Evidence,p23V4Events,p23V4ListMeta} from '../src/services/wms/p23V4Projection';
import {createLinkedHistoryRead} from '../src/services/wms/linkedHistoryRead';
import {p23R2Detail} from './fixtures/p23R2';
import {context} from './fixtures/p09Mock';
import {setSession,clearSession} from '../src/auth/session';
import {createMemoryBackend,createStorage,setAppStorageForTesting} from '../src/storage/storage';
const rights=['history.read','inventory.view','inventory.trace','iam.user.view','documents.read','outbound.view'];
const revision='p23-session-evidence-r2',contract='mini-app-p23-read-v4';
const batch=()=>p23R2Detail().batch;
const event=()=>p23R2Detail().events[0];
const decode=(b:any,permissions=rights)=>p23V4Evidence(b,b.warehouseId,permissions);
const events=(e:any[],permissions=rights)=>p23V4Events(e,batch().sessionId,batch().warehouseId,permissions);
afterEach(()=>clearSession());

test('R2 records a separate source recorder, never invents a scanner or historical creator name',()=>{
 const b=decode(batch());
 expect(b.scanners).toBeNull();expect(b.creator.displayName).toBeNull();
 expect((b as any).recorders[0]).toMatchObject({role:'SOURCE_DOCUMENT_RECORDER_NOT_EVENT_SCANNER',currentDirectoryName:'Người ghi nhận thử',displayName:null});
 expect((b as any).revision).toBe(revision);
});
test('R2 preserves three separate timestamps and keeps occurredAt null',()=>{
 const e:any=events([event()])[0];
 expect(e.createdAt).toBe('2026-11-28T02:05:32.000000Z');
 expect(e.time).toBe(e.createdAt);expect(e.occurredAt).toBeNull();
 expect(e.scannedAt).toBe('2026-11-28T02:05:30.822033Z');
 expect(e.fieldSources.scannedAt.semanticRole).toBe('SOURCE_SCANNED_AT_COLUMN_NOT_ORIGINAL_CLIENT_SCAN_TIME');
});
test('source scanned_at range is retained separately while original and formal times stay null',()=>{
 const b:any=decode(batch());
 expect(b.scanActivity.firstScannedAt).toBeNull();expect(b.scanActivity.lastScannedAt).toBeNull();
 expect(b.scanActivity.recordedSourceTimestampRange.first).toBe('2026-11-28T02:05:30.822033Z');
 expect(b.scanActivity.physicalScanRangeStatus).toBe('NOT_ESTABLISHED_BY_LEGACY_PRODUCER');
});
test('safe recorded code, positive source quantity and owner-line UUID are distinct from missing SKU snapshots',()=>{
 const e:any=events([event()])[0];expect(e.displayCode).toBe('QR-UAT-R2-001');expect(e.quantity).toBe(1);
 expect(e.resolvedReference.skuId).toBe(event().resolvedReference.skuId);
 expect(e.sku).toBeNull();expect(e.serial).toBeNull();expect(e.codeType).toBeNull();
});
test('VALID remains verified valid, legacy ACCEPTED remains zero, non-component quantity stays unknown',()=>{
 const b=decode(batch()),e=events([event()])[0];
 expect(b.summary.verifiedValidCodes.value).toBe(1);expect(batch().counts.accepted).toBe(0);
 expect(e.status).toBe('VALID');expect(e.acceptanceStatus).toBe('VERIFIED_VALID_CODE_NOT_ACCEPTED');
 expect(b.summary.issuedComponentQuantity).toMatchObject({value:null,status:'NOT_APPLICABLE'});
});
test.each(['p23-session-evidence-r1','p23-session-evidence-r3',undefined])('unsupported/missing batch revision %s fails closed',rev=>{
 const b=batch();b.revision=rev;expect(()=>decode(b)).toThrow();
});
test('nullable persisted owner version remains null, not zero or a write grant',()=>{
 const b=batch();for(const l of [b.primaryDocument,...b.relatedDocuments]){l.version=null;l.fieldSources.version.status='NOT_RECORDED';}
 const d=decode(b);expect(d.primaryDocument?.version).toBeNull();
 b.primaryDocument.version=0;expect(()=>decode(b)).toThrow();
});
test.each(['createdAt','occurredAt','scannedAt'])('timestamp source %s cannot be swapped to profile/another clock',key=>{
 const e=event();e.fieldSources[key].source='app_user.created_at';expect(()=>events([e])).toThrow();
});
test('time alias cannot be changed to source scanned_at or current viewer time',()=>{
 const e=event();e.time=e.scannedAt;expect(()=>events([e])).toThrow();
});
test.each(['2026-11-28 02:05:32','2026-02-30T02:05:32Z'])('invalid or timezone-free createdAt %s is refused',value=>{
 const e=event();e.createdAt=value;e.time=value;expect(()=>events([e])).toThrow();
});
test('physical range cannot be filled from DB source timestamps',()=>{
 const b=batch();b.scanActivity.firstScannedAt=b.scanActivity.recordedSourceTimestampRange.first;
 b.scanActivity.lastScannedAt=b.scanActivity.recordedSourceTimestampRange.last;expect(()=>decode(b)).toThrow();
});
test.each(['actor','recorderReference'])('wrong %s role cannot turn recorder into scanner',key=>{
 const e=event();e[key].role=key==='actor'?'SOURCE_DOCUMENT_RECORDER_NOT_EVENT_SCANNER':'EVENT_ACTOR_NOT_BATCH_CREATOR';
 expect(()=>events([e])).toThrow();
});
test('recorder directory name requires permission and exact recorded subject ID',()=>{
 expect(()=>events([event()],rights.filter(p=>p!=='iam.user.view'))).toThrow();
 const e=event();e.recorderReference.fieldSources.currentDirectoryName.subjectUserId=e.eventId;
 expect(()=>events([e])).toThrow();
});
test('redacted/unavailable current directory labels remain null',()=>{
 for(const status of ['REDACTED_PERMISSION','SOURCE_UNAVAILABLE','NOT_RECORDED']){
  const e=event();e.recorderReference.currentDirectoryName=null;e.recorderReference.fieldSources.currentDirectoryName.status=status;
  expect((events([e],rights.filter(p=>p!=='iam.user.view'))[0] as any).recorderReference.currentDirectoryName).toBeNull();
 }
});
test('current directory name cannot become an event actor snapshot',()=>{
 const e=event();e.actor={...e.actor,userId:e.recorderReference.userId,source:'scan_events.actor_id',currentDirectoryName:'Current only'};
 expect(()=>events([e])).toThrow();
});
test.each(['https://private.invalid/x','TOKEN_PRIVATE','person@example.invalid'])('unsafe identifier %s is refused',code=>{
 const e=event();e.displayCode=code;expect(()=>events([e])).toThrow();
});
test.each(['ITEM','ITEM_INSTANCE','BOX','CONTAINER','SKU'])('persisted owner target %s is retained without changing its meaning',type=>{
 const e=event();e.resolvedReference.objectType=type;
 if(type==='SKU')e.resolvedReference.objectId=e.resolvedReference.skuId;
 expect((events([e])[0] as any).resolvedReference.objectType).toBe(type);
});
test('verified numeric legacy display code does not require inventing a missing code-type snapshot',()=>{
 const e=event();e.displayCode='123456789012';
 expect(events([e])[0]).toMatchObject({displayCode:'123456789012',codeType:null});
 const unverified=event();unverified.displayCode='123456789012';unverified.relatedDocument=null;unverified.resolvedReference=null;unverified.recorderReference=null;unverified.acceptanceStatus='NOT_VERIFIED_ACCEPTANCE';
 expect(()=>events([unverified])).toThrow();
});
test('unsafe source quantity is null with its reason; it never becomes zero or a positive issued total',()=>{
 const b=batch();b.summary.issuedComponentQuantity.status='SOURCE_QUANTITY_UNSAFE';
 expect(decode(b).summary.issuedComponentQuantity).toMatchObject({value:null,status:'SOURCE_QUANTITY_UNSAFE'});
 b.summary.issuedComponentQuantity.value=1;expect(()=>decode(b)).toThrow();
});
test('code disclosure and owner links still enforce independent permissions',()=>{
 expect(()=>events([event()],rights.filter(p=>p!=='inventory.trace'))).toThrow();
 expect(()=>decode(batch(),rights.filter(p=>p!=='documents.read'))).toThrow();
});
test.each(['ACCEPTED','RESOLVED'])('acceptance cannot be asserted just by changing status to %s',status=>{
 const e=event();e.status=status;expect(()=>events([e])).toThrow();
});
test('a resolved result can remain resolved without being counted accepted',()=>{
 const e=event();e.status='RESOLVED';e.acceptanceStatus='RESOLVED_NOT_ACCEPTED';
 expect(events([e])[0].status).toBe('RESOLVED');
});
test('quantity and SKU text cannot be manufactured from defaults/current catalog',()=>{
 const e=event();e.quantity=0;expect(()=>events([e])).toThrow();
 const e2=event();e2.sku='CURRENT-CATALOG-SKU';expect(()=>events([e2])).toThrow();
});
test('partial/null totals remain distinct from available counts',()=>{
 expect(()=>p23V4ListMeta({contract,revision,countUnit:'SCAN_SESSION',scopePolicy:'PERSISTED_BATCH_WAREHOUSE_BEFORE_DEDUP_FILTER_TOTAL',coverage:'PARTIAL_SOURCE',total:null,availableTotal:7})).not.toThrow();
 expect(()=>p23V4ListMeta({contract,revision,countUnit:'SCAN_SESSION',scopePolicy:'PERSISTED_BATCH_WAREHOUSE_BEFORE_DEDUP_FILTER_TOTAL',coverage:'PARTIAL_SOURCE',total:0,availableTotal:7})).toThrow();
});
test('exact GET route, current warehouse and recorded relation cannot be replaced by a guessed URL',()=>{
 const b=batch();b.primaryDocument.readTarget.method='POST';expect(()=>decode(b)).toThrow();
 const b2=batch();b2.primaryDocument.readTarget.path+='/record';expect(()=>decode(b2)).toThrow();
 const b3=batch();b3.primaryDocument.readTarget.query.warehouse_id=b3.sessionId;expect(()=>decode(b3)).toThrow();
});

function setup(edit?:(body:any)=>void){
 setAppStorageForTesting(createStorage(createMemoryBackend()));
 const c:any=context(),b=batch();c.session={...c.session,userId:b.actor.userId,authSessionId:b.sessionId,activeWarehouseId:b.warehouseId};
 c.user={...c.user,id:b.actor.userId,auth_session_id:b.sessionId,active_warehouse_id:b.warehouseId,available_warehouses:[{warehouse_id:b.warehouseId,status:'ACTIVE'}],permissions:rights};setSession(c.session);
 const get=jest.fn(async(path:string)=>{
  if(path==='/api/v1/health')return {status:200,data:{data:{build:{sha:'a'.repeat(40)}}},header:()=> 'dev-test'};
  const body=path.endsWith('/scan-sessions')?{success:true,data:[batch()],meta:{contract,revision,countUnit:'SCAN_SESSION',warehouseId:b.warehouseId,scopePolicy:'PERSISTED_BATCH_WAREHOUSE_BEFORE_DEDUP_FILTER_TOTAL',coverage:'SUPPORTED_PERSISTED_BATCHES',total:1,availableTotal:1,hasMore:false,nextCursor:null}}
   :{success:true,data:{sessionId:b.sessionId,events:[{SHOULD_NOT_BE_PARSED:'legacy-redacted-events'}],p23:p23R2Detail()},meta:{contract:'mini-app-p08-v1',p23_contract:contract,p23_revision:revision,warehouseId:b.warehouseId,total:1,availableTotal:1,hasMore:false,nextCursor:null}};
  edit?.(body);return {status:200,data:body};
 });
 return {api:createLinkedHistoryRead(()=>c,{get} as any,{p23Contract:'supported-v3-v4'}),get,c,b};
}
test('production negotiation uses R2 root events/summary and ignores legacy P08 events',async()=>{
 const {api,get,b}=setup();expect((await api.sessions()).items[0].evidence?.summary.verifiedValidCodes.value).toBe(1);
 const d=await api.session(b.sessionId);expect((d.events[0] as any).createdAt).toBe(event().createdAt);
 expect(d.events[0].time).toBe(event().createdAt);
 expect(d.events[0].eventId).toBe(event().eventId);
 for(const call of get.mock.calls as any)if(call[0]!=='/api/v1/health')expect(call[1].headers).toEqual({'X-Scan-Session-Contract':contract});
});
test.each(['meta','root','batch','summary'])('inconsistent %s selector is rejected without retry or fallback',async which=>{
 const {api,get,b}=setup(body=>{
  if(!body.data.p23)return;
  if(which==='meta')body.meta.p23_revision='p23-session-evidence-r1';
  if(which==='root')body.data.p23.revision='p23-session-evidence-r1';
  if(which==='batch')body.data.p23.batch.revision='p23-session-evidence-r1';
  if(which==='summary')body.data.p23.summary.verifiedValidCodes.value=0;
 });
 await expect(api.session(b.sessionId)).rejects.toThrow();expect(get.mock.calls.filter(([p])=>p!=='/api/v1/health')).toHaveLength(1);
});
test('representation mode and R2 revision are part of cursor/retained UI scope',()=>{
 const {api,c}=setup();const v3=createLinkedHistoryRead(()=>c,{} as any);
 expect(api.scopeKey('P23')).not.toBe(v3.scopeKey('P23'));expect(api.scopeKey('P23')).toContain(revision);
});
test('a mixed 20-row legacy page decodes every supported owner target without hiding rows',async()=>{
 const types=['ITEM','ITEM_INSTANCE','BOX','CONTAINER','SKU'];
 const {api}=setup(body=>{
  if(!Array.isArray(body.data))return;
  body.data=Array.from({length:20},(_,i)=>{
   const b=batch(),session='55555555-5555-4555-8555-'+String(i+1).padStart(12,'0'),eventId='44444444-4444-4444-8444-'+String(i+1).padStart(12,'0');
   b.sessionId=session;b.latestEvent.sessionId=session;b.latestEvent.eventId=eventId;b.latestEvent.activityId='SCAN:'+eventId;
   b.latestEvent.resolvedReference.objectType=types[i%types.length];
   if(b.latestEvent.resolvedReference.objectType==='SKU')b.latestEvent.resolvedReference.objectId=b.latestEvent.resolvedReference.skuId;
   return b;
  });body.meta.total=20;body.meta.availableTotal=20;
 });
 const page=await api.sessions();expect(page.items).toHaveLength(20);
 expect(page.items.map(row=>row.evidence?.latestEvent?.resolvedReference?.objectType)).toEqual(Array.from({length:20},(_,i)=>types[i%types.length]));
});
test('unsupported target variants fail with a fixed diagnostic check and never expose values or silently drop rows',()=>{
 const e=event();e.resolvedReference.objectType='PRIVATE_UNSUPPORTED_VALUE';
 try{events([e]);throw new Error('Expected rejection');}catch(error:any){
  expect(error.code).toBe('P23_V4_EVIDENCE_INVALID');expect(error.cause).toEqual({p23SourceCheck:'RESOLVED_REFERENCE'});
  expect(JSON.stringify(error.cause)).not.toContain('PRIVATE_UNSUPPORTED_VALUE');
 }
});
