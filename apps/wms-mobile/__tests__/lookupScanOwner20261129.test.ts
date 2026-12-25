import {createStorage,createMemoryBackend} from '../src/storage/storage';
import {createLookupScanService,parseLookupScanResult,LOOKUP_SCAN_PATH} from '../src/services/wms/lookupScan';
import {lookupScanJournal,type LookupScanScope,type LookupScanIntent} from '../src/features/lookup/lookupScanJournal';
import {createLookupScanOwner} from '../src/features/lookup/lookupScanOwner';
import {lookupScanObservation} from '../src/scanner/lookupObservation';
import {approvedWriteFor,allowsIdempotencyKey,allowsIfMatch} from '../src/api/writeGate';
import type {ApiResponse,RequestOptions} from '../src/api/client';
const scope:LookupScanScope={actorId:'01a19a47-c4e4-703b-b137-3751c3a7aca6',authSessionId:'11111111-1111-4111-8111-111111111111',warehouseId:'01a06f33-6bff-70b8-a089-3c68a83b11a8',origin:'https://khohoanamdev.lptech.info.vn',profile:'dev-test'};
const target='01a07c56-2718-7033-a529-8c7a956ad3db',event='adf66592-f360-4439-a32c-e597c5ee48cb';
const observation=lookupScanObservation(Date.parse('2026-11-29T09:00:00Z'),'CAMERA',false,Date.parse('2026-11-29T09:00:03Z'),'qr');
function reply(intent:LookupScanIntent,state='SUCCEEDED'):ApiResponse<any> {
 const unknown=state==='UNKNOWN';
 return {status:200,data:{success:state!=='REJECTED',meta:{contract:'mini-app-lookup-scan-v1',revision:'lookup-scan-record-r1',request_id:intent.requestId,
  owner_revision:'lookup-shift-owner-r2',intent_isolation_contract:'lookup-intent-isolation-v1'},data:{
  receipt:{state,request_id:intent.requestId,retry_policy:'CHECK_ONLY',stock_effect:'NONE',...(!unknown?{session_id:intent.body.session_id,
    event_id:state==='SUCCEEDED'?event:null,warehouse_id:scope.warehouseId,version:1,recorded_at:'2026-11-29T09:00:04Z',error_code:state==='REJECTED'?'LOOKUP_TARGET_NOT_FOUND':null}:{})},
  target:state==='SUCCEEDED'?{kind:'SKU',id:target,sku_id:target,read_target:{method:'GET',url:'/api/v1/mini-app/catalog/skus/'+target,requiredQuery:{warehouse_id:scope.warehouseId}}}:null,
 }}};
}
function setup(){
 const store=createStorage(createMemoryBackend()),journal=lookupScanJournal(scope,store);
 let current={...scope};
 const request=jest.fn(),preflight=jest.fn(async()=>{});
 const service=createLookupScanService({client:{request} as any,currentScope:()=>current,preflight});
 return {store,journal,request,preflight,service,owner:createLookupScanOwner(service,journal),changeScope:(v:LookupScanScope)=>{current=v;}};
}
test('rapid double frame persists intent before dispatch and creates exactly one POST',async()=>{
 const x=setup();x.request.mockImplementation(async(options:RequestOptions)=>{
  expect(x.journal.load()!.phase).toBe('DISPATCHED');expect(options.method).toBe('POST');
  const row=x.journal.load()!;expect(options.body).toEqual(row.body);expect(options.headers?.['Idempotency-Key']).toBe(row.requestId);
  expect(options.headers?.['X-Request-ID']).toBe(row.requestId);return reply(row);
 });
 await Promise.all([x.owner.record('D033924',observation),x.owner.record('SECOND',observation)]);
 expect(x.request).toHaveBeenCalledTimes(1);expect(x.owner.snapshot().phase).toBe('SUCCEEDED');
 expect(x.journal.load()!.body.raw_code).toBe('D033924');expect(x.owner.snapshot().result!.target!.id).toBe(target);
});
test('timeout followed by cold reopen uses GET original key only; no POST or new body while unknown',async()=>{
 const x=setup();x.request.mockRejectedValueOnce(Error('timeout after possible commit'))
  .mockImplementationOnce(async()=>reply(x.journal.load()!,'UNKNOWN'));
 await x.owner.record('D033924',observation);const original=x.journal.load()!;expect(x.owner.snapshot().phase).toBe('UNKNOWN');
 const restored=createLookupScanOwner(x.service,lookupScanJournal(scope,x.store));
 await restored.record('MUST-NOT-REPLACE',observation);await restored.submit();expect(x.request).toHaveBeenCalledTimes(2);
 x.request.mockImplementationOnce(async(options:RequestOptions)=>{
  expect(options.method).toBe('GET');expect(options.path).toBe(LOOKUP_SCAN_PATH+'/requests/'+original.requestId);
  expect(options.query).toEqual({warehouse_id:scope.warehouseId});expect(options.body).toBeUndefined();return reply(original);
 });
 await restored.check();expect(restored.snapshot().phase).toBe('SUCCEEDED');expect(x.request).toHaveBeenCalledTimes(3);
 expect(x.journal.load()!.requestId).toBe(original.requestId);expect(x.journal.load()!.body).toEqual(original.body);
});
test('UNKNOWN receipt does not authorize replay or a replacement request',async()=>{
 const x=setup();x.request.mockRejectedValueOnce(Error('offline')).mockImplementationOnce(async()=>reply(x.journal.load()!,'UNKNOWN'));await x.owner.record('D033924',observation);
 const original=x.journal.load()!;x.request.mockResolvedValueOnce(reply(original,'UNKNOWN'));await x.owner.check();
 expect(x.owner.snapshot().phase).toBe('UNKNOWN');await x.owner.submit();await x.owner.record('SECOND',observation);
 expect(x.request.mock.calls.map(c=>c[0].method)).toEqual(['POST','GET','GET']);expect(x.journal.load()!.requestId).toBe(original.requestId);
});
test('preflight failure remains PREPARED and a later user save retains the exact command',async()=>{
 const x=setup();x.preflight.mockRejectedValueOnce(Error('health unavailable'));
 await x.owner.record('D033924',observation);const original=x.journal.load()!;
 expect(x.owner.snapshot().phase).toBe('READY');expect(original.phase).toBe('PREPARED');expect(x.request).not.toHaveBeenCalled();
 x.request.mockImplementationOnce(async()=>reply(original));await x.owner.submit();
 expect(x.request).toHaveBeenCalledTimes(1);expect(x.journal.load()!.requestId).toBe(original.requestId);
});
test('HTTP rejection reads its durable receipt once and shows REJECTED without making the user resolve a known error',async()=>{
 const x=setup();x.request.mockRejectedValueOnce(Error('HTTP422 owner rejection'))
  .mockImplementationOnce(async()=>reply(x.journal.load()!,'REJECTED'));
 await x.owner.record('NOT-A-CATALOG-CODE',observation);
 expect(x.owner.snapshot().phase).toBe('REJECTED');
 expect(x.request.mock.calls.map(c=>c[0].method)).toEqual(['POST','GET']);
 expect(x.request.mock.calls[1][0].path).toBe(LOOKUP_SCAN_PATH+'/requests/'+x.journal.load()!.requestId);
});
test('warehouse change during preflight cannot dispatch a scan to the new scope',async()=>{
 const x=setup();x.preflight.mockImplementationOnce(async()=>x.changeScope({...scope,warehouseId:event}));
 await x.owner.record('D033924',observation);expect(x.request).not.toHaveBeenCalled();expect(x.journal.load()!.phase).toBe('PREPARED');
});
test('definitive REJECTED reconciliation preserves its row and allows a new scan only after user chooses next',async()=>{
 const x=setup();x.request.mockRejectedValueOnce(Error('HTTP422 envelope unavailable')).mockImplementationOnce(async()=>reply(x.journal.load()!,'UNKNOWN'));await x.owner.record('BAD-CODE',observation);
 const original=x.journal.load()!;x.request.mockResolvedValueOnce(reply(original,'REJECTED'));await x.owner.check();
 expect(x.owner.snapshot().phase).toBe('REJECTED');await x.owner.record('SECOND',observation);expect(x.request).toHaveBeenCalledTimes(3);
 x.owner.next();x.request.mockImplementationOnce(async()=>reply(x.journal.load()!));await x.owner.record('D033924',observation);
 expect(x.owner.snapshot().phase).toBe('SUCCEEDED');expect(x.journal.load()!.requestId).not.toBe(original.requestId);
 expect(x.store.keys().some(k=>k.endsWith(original.requestId))).toBe(true);
});
test.each(['key','session','warehouse','target','stock','revision'])('rejects mismatched %s evidence instead of opening a product',part=>{
 const x=setup(),intent=x.journal.prepare('D033924',observation),r=reply(intent);
 if(part==='key')r.data.data.receipt.request_id=event;
 if(part==='session')r.data.data.receipt.session_id=event;
 if(part==='warehouse')r.data.data.receipt.warehouse_id=event;
 if(part==='target')r.data.data.target.read_target.url='https://example.invalid/collect';
 if(part==='stock')r.data.data.receipt.stock_effect='POSTED';
 if(part==='revision')r.data.meta.revision='future-unreviewed';
 expect(()=>parseLookupScanResult(r,intent)).toThrow('chưa khớp yêu cầu gốc');
});
test('write gate grants only exact POST and its idempotency header, with no If-Match or action subpaths',()=>{
 expect(approvedWriteFor('POST',LOOKUP_SCAN_PATH)).toBe('lookup.recordScan');
 expect(allowsIdempotencyKey('POST',LOOKUP_SCAN_PATH)).toBe(true);expect(allowsIfMatch('POST',LOOKUP_SCAN_PATH)).toBe(false);
 for(const method of ['PUT','PATCH','DELETE'])expect(approvedWriteFor(method,LOOKUP_SCAN_PATH)).toBeUndefined();
 for(const suffix of ['/post','/record','/requests/x'])expect(approvedWriteFor('POST',LOOKUP_SCAN_PATH+suffix)).toBeUndefined();
});
test('a successful receipt remains final when current target permission has been removed',async()=>{
 const x=setup();x.request.mockImplementationOnce(async()=>{
  const r=reply(x.journal.load()!);r.data.data.target=null;r.data.meta.target_availability='REDACTED_PERMISSION';return r;
 });
 await x.owner.record('D033924',observation);
 expect(x.owner.snapshot().phase).toBe('SUCCEEDED');expect(x.journal.load()!.phase).toBe('SUCCEEDED');
 expect(x.owner.snapshot().result).toMatchObject({target:null,targetUnavailable:'REDACTED_PERMISSION'});
 await x.owner.submit();await x.owner.check();expect(x.request).toHaveBeenCalledTimes(1);
});
test('an unexplained missing success target is not treated as a permission-redacted target',()=>{
 const x=setup(),intent=x.journal.prepare('D033924',observation),r=reply(intent);r.data.data.target=null;
 expect(()=>parseLookupScanResult(r,intent)).toThrow();
});
test('explicit independent scan retains the old UNKNOWN verbatim and restores it on the next entry',async()=>{
 const x=setup();x.request.mockRejectedValueOnce(Error('uncertain')).mockImplementationOnce(async()=>reply(x.journal.load()!,'UNKNOWN'));
 await x.owner.record('PENDING-ORIGINAL',observation);const original=x.journal.load()!,frozen=JSON.stringify(original);
 x.owner.defer();expect(x.owner.snapshot().phase).toBe('IDLE');expect(x.journal.get(original.requestId)).toEqual(original);
 x.request.mockImplementationOnce(async()=>reply(x.journal.load()!));await x.owner.record('D033924',observation);
 const completed=x.journal.load()!;expect(completed.requestId).not.toBe(original.requestId);expect(completed.phase).toBe('SUCCEEDED');
 expect(JSON.stringify(x.journal.get(original.requestId))).toBe(frozen);expect(x.journal.pending().map(r=>r.requestId)).toEqual([original.requestId]);
 const reopened=createLookupScanOwner(x.service,lookupScanJournal(scope,x.store));expect(reopened.snapshot().phase).toBe('UNKNOWN');
 expect(reopened.snapshot().intent!.requestId).toBe(original.requestId);expect(x.request.mock.calls.filter(c=>c[0].method==='POST')).toHaveLength(2);
});
test('deferral does not create a replacement key for the same pending code',async()=>{
 const x=setup();x.request.mockRejectedValueOnce(Error('uncertain')).mockImplementationOnce(async()=>reply(x.journal.load()!,'UNKNOWN'));
 await x.owner.record('SN-QA-PENDING',observation);const original=x.journal.load()!;x.owner.defer();
 await expect(x.owner.record('sn-qa-pending',observation)).rejects.toThrow('Mã này đang có lượt chờ');
 expect(x.journal.load()!.requestId).toBe(original.requestId);expect(x.request).toHaveBeenCalledTimes(2);
});

test.each(['both','owner','policy'])('an old or incomplete %s capability cannot authorize independent intent',async(part)=>{
 const x=setup();x.request.mockRejectedValueOnce(Error('uncertain')).mockImplementationOnce(async()=>{
  const r=reply(x.journal.load()!,'UNKNOWN');
  if(part!=='policy')delete r.data.meta.owner_revision;
  if(part!=='owner')delete r.data.meta.intent_isolation_contract;
  return r;
 });
 await x.owner.record('PENDING',observation);const original=x.journal.load()!;
 x.owner.defer();await x.owner.record('NEW',observation);
 expect(x.owner.snapshot().phase).toBe('UNKNOWN');expect(x.journal.load()!.requestId).toBe(original.requestId);
 expect(x.request).toHaveBeenCalledTimes(2);
});
