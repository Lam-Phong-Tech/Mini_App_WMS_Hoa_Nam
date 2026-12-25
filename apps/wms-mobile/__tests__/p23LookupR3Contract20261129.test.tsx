/** Actual isolated BE test responses. They are never App/DEV delivery evidence. */
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {p23R3Batch,p23R3DetailRoot,p23R3Events,p23R3Evidence,P23_LOOKUP_REVISION} from '../src/services/wms/p23LookupProjection';
import {p23V4Evidence} from '../src/services/wms/p23V4Projection';
import {P23RecordedSessionDetail,P23SessionCard} from '../src/features/history/P23Presentation';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {p23R2Detail} from './fixtures/p23R2';
import {parseLookupScanResult} from '../src/services/wms/lookupScan';
import {createLinkedHistoryRead} from '../src/services/wms/linkedHistoryRead';
import {clearSession,setSession} from '../src/auth/session';
import {createStorage,createMemoryBackend,setAppStorageForTesting} from '../src/storage/storage';
import {context} from './fixtures/p09Mock';
const rights=['history.read','inventory.view','inventory.trace','iam.user.view','sku.view','item_instance.view'];
const fixtures={
 detail:require('./fixtures/lookupR3/DETAIL_R3_LOOKUP.json'),item:require('./fixtures/lookupR3/DETAIL_R3_ITEM_LOOKUP.json'),
 list:require('./fixtures/lookupR3/LIST_R3_LOOKUP.json'),post:require('./fixtures/lookupR3/POST_SUCCEEDED.json'),
 get:require('./fixtures/lookupR3/GET_RECEIPT_SUCCEEDED.json'),rejected:require('./fixtures/lookupR3/GET_RECEIPT_REJECTED.json'),unknown:require('./fixtures/lookupR3/GET_RECEIPT_UNKNOWN.json'),
};
const copy=(v:any)=>JSON.parse(JSON.stringify(v));
const detail=(item=false)=>copy((item?fixtures.item:fixtures.detail).body);
const decode=(body=detail())=>p23R3DetailRoot(body.data.p23,body.meta,body.data.sessionId,body.meta.warehouseId,rights);
const flat=(n:any):string=>typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(flat).join(''):n?.children?flat(n.children):'';
let tree:Renderer.ReactTestRenderer|undefined;
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;clearSession();});
test.each([false,true])('decodes real BE isolated %s ITEM fixture with persisted operator, device times, snapshot and separate resolved count',item=>{
 const d=detail(item),r=decode(d),e=r.events[0];expect(r.row.status).toBe('COMPLETED');
 expect(r.evidence.scanners?.[0].displayName).toBe('Lookup TEST operator');
 expect(r.evidence.lookupObservation?.stockEffect).toBe('NONE');expect(r.evidence.summary.resolvedLookupCodes?.value).toBe(1);
 expect(r.evidence.summary.verifiedValidCodes.value).toBeNull();expect(r.row.counts.accepted).toBe(0);
 expect(e.actor.source).toBe('mini_app_lookup_scan_receipts.actor_id');expect(e.lookupTiming?.decodedAt).toBe(e.scannedAt);
 expect(e.occurredAt).toBe(e.createdAt);expect(e.lookupSnapshot?.kind).toBe(item?'ITEM':'SKU');
 expect(e.quantity).toBeNull();expect(e.acceptanceStatus).toBe('RESOLVED_NOT_ACCEPTED');
});
test('r3 legacy adapter keeps the full r2 source rules and missing facts; r2 decoder itself still rejects r3',()=>{
 const b=p23R2Detail().batch;b.revision=P23_LOOKUP_REVISION;
 const e=p23R3Evidence(b,b.warehouseId,['history.read','inventory.view','inventory.trace','iam.user.view','documents.read','outbound.view']);
 expect(e.scanners).toBeNull();expect(e.scanActivity?.firstScannedAt).toBeNull();expect(e.lookupObservation).toBeUndefined();
 expect(()=>p23V4Evidence(b,b.warehouseId,rights)).toThrow();
});
test.each(['actor-source','actor-name','device-time','snapshot-url','warehouse','admission-count','quantity','revision'])('rejects forged %s without filling another source',kind=>{
 const d=detail(),b=d.data.p23.batch,e=b.latestEvent;
 if(kind==='actor-source')e.actor.source='scan_batches.created_by';
 if(kind==='actor-name')e.actor.currentDirectoryName='Current fallback name';
 if(kind==='device-time')e.deviceTiming.decodedAt=b.startedAt;
 if(kind==='snapshot-url')e.targetSnapshot.readTarget.url='https://example.invalid/collect';
 if(kind==='warehouse')e.targetSnapshot.warehouseId=b.sessionId;
 if(kind==='admission-count')b.summary.verifiedValidCodes.value=1;
 if(kind==='quantity')e.quantity=1;
 if(kind==='revision')b.revision='p23-session-evidence-r999';
 expect(()=>decode(d)).toThrow();
});
test('event actor snapshot name cannot be disclosed after permission removal',()=>{
 const d=detail(),b=d.data.p23.batch;
 expect(()=>p23R3Evidence(b,b.warehouseId,rights.filter(p=>p!=='iam.user.view'))).toThrow();
});
test('detail root cannot substitute counts that disagree with its whole-session projection',()=>{
 const d=detail();d.data.p23.counts={...d.data.p23.counts,total:2,other:2,statusTotals:{RESOLVED:2}};
 expect(()=>decode(d)).toThrow();
});
test('list/detail sends explicit r3 header and separates its cursor scope from r2',async()=>{
 const d=detail(),b=d.data.p23.batch,c:any=context();
 setAppStorageForTesting(createStorage(createMemoryBackend()));
 c.session={...c.session,userId:b.actor.userId,authSessionId:b.sessionId,activeWarehouseId:b.warehouseId};
 c.user={...c.user,id:b.actor.userId,auth_session_id:b.sessionId,active_warehouse_id:b.warehouseId,available_warehouses:[{warehouse_id:b.warehouseId,status:'ACTIVE'}],permissions:rights};setSession(c.session);
 const get=jest.fn(async(path:string)=>path==='/api/v1/health'?{status:200,data:{data:{build:{sha:'a'.repeat(40)}}},header:()=> 'dev-test'}
   :{status:200,data:copy(path.endsWith('/scan-sessions')?fixtures.list.body:d)});
 const api=createLinkedHistoryRead(()=>c,{get} as any,{p23Contract:'supported-v3-v4',p23Revision:P23_LOOKUP_REVISION});
 expect((await api.sessions()).items[0].evidence?.lookupObservation).toBeDefined();
 expect((await api.session(b.sessionId)).events[0].eventId).toBe(b.latestEvent.eventId);
 for(const call of get.mock.calls as any)if(call[0]!=='/api/v1/health')expect(call[1].headers['X-Scan-Session-Revision']).toBe(P23_LOOKUP_REVISION);
 expect(api.scopeKey('P23')).not.toBe(createLinkedHistoryRead(()=>c,{get} as any,{p23Contract:'supported-v3-v4'}).scopeKey('P23'));
});
test('actual success/rejected/unknown receipt samples are read by the writer adapter',()=>{
 for(const key of ['post','get','rejected','unknown'] as const){
  const fixture=fixtures[key],r=fixture.body.data.receipt;
  const intent:any={requestId:r.request_id,scope:{warehouseId:r.warehouse_id??'00000000-0000-4000-8000-000000000001'},body:{session_id:r.session_id??'00000000-0000-4000-8000-000000000002'}};
  expect(parseLookupScanResult({status:fixture.http_status,data:copy(fixture.body)},intent).receipt.state).toBe(r.state);
 }
});
test('main detail exposes operator/start/end/received time and completion without opening technical fields',async()=>{
 const r=decode(),data:any={batch:r.row,evidence:r.evidence,events:r.events.map(e=>({...e,id:e.activityId,action:'SCAN',time:e.time})),meta:{},latestEvent:null,total:1,availableTotal:1,hasMore:false,nextCursor:null};
 await act(async()=>{tree=Renderer.create(<ThemeProvider><P23RecordedSessionDetail data={data} onRead={()=>{}}/></ThemeProvider>);});
 expect(flat(tree!.root.findByProps({testID:'P23.lookup.operator'}).children)).toBe('Lookup TEST operator');
 for(const id of ['P23.lookup.started-at','P23.lookup.ended-at','P23.lookup.decoded-at'])expect(flat(tree!.root.findByProps({testID:id}).children)).toMatch(/29\/11\/2026 \d\d:\d\d:\d\d/);
 expect(flat(tree!.toJSON())).toContain('Hoàn tất');expect(flat(tree!.toJSON())).toContain(r.events[0].lookupSnapshot!.skuName);
 expect(flat(tree!.toJSON())).not.toContain('Chưa ghi nhận người quét');expect(tree!.root.findAllByProps({testID:'P23.detail.technical'})).toHaveLength(0);
});
test('compact list shows full seconds and operator for new lookup, with no fabricated stock admission count',async()=>{
 const d=detail(),row=p23R3Batch(d.data.p23.batch,d.meta.warehouseId,rights);
 await act(async()=>{tree=Renderer.create(<ThemeProvider><P23SessionCard row={row} onOpen={()=>{}}/></ThemeProvider>);});
 const all=flat(tree!.toJSON());expect(all).toContain('Lookup TEST operator');expect(all).toContain('Tra cứu thành công 1 mã');
 expect(all).toMatch(/\d\d:\d\d:\d\d/);expect(all).not.toContain('Mã hợp lệ 0');expect(all).not.toContain('Linh kiện đã xuất');
});
