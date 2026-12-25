/** Real queue/render/owner parsers with isolated reads only; no live acceptance. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppState, type AppStateStatus} from 'react-native';
import {AppProviders} from '../src/app/App';
import {P13WebQueueScreen} from '../src/features/notifications/P13WebQueueScreen';
import {P13WebQueueRow, P13QueueSourceTabs} from '../src/features/notifications/P13WebQueuePresentation';
import type {P13OwnerService} from '../src/features/notifications/p13HandoffOwner';
import {parseWebQueue, webQueueQuery, type WebQueueRow} from '../src/services/wms/p13WebQueue';
import type {BeReleasedReads} from '../src/services/wms/beReleasedReads';
import {WEB_HANDOFF_REVISION} from '../src/services/wms/persistedWebHandoff';
import {parseStockDetail, type Document} from '../src/features/documents/p12/contract';
import {clearSession, setSession} from '../src/auth/session';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import {resetHardwareBackForTest} from '../src/app/useHardwareBack';
import {publishNotificationFreshness} from '../src/features/notifications/delivery/freshness';
import {captureDeliveryOwner} from '../src/features/notifications/delivery/ownerScope';
import {queueBody, queueRow, scope, user, actor, session, warehouse} from './fixtures/beReleasedReads20261024';
import * as p12 from './fixtures/p12Protocol';

jest.mock('@react-native-community/netinfo', () => ({__esModule:true, default:{
  addEventListener:jest.fn(listener => {listener({isConnected:true,isInternetReachable:true,type:'wifi'});return jest.fn();}),
}}));
const name = 'Người tạo từ danh bạ hiện tại 長😀';
let tree:Renderer.ReactTestRenderer|undefined;
const listeners=new Set<(s:AppStateStatus)=>void>();
const originalState=AppState.currentState;
beforeEach(()=>{
  jest.useFakeTimers();setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession({accessToken:'offline-only',userId:actor,authSessionId:session,activeWarehouseId:warehouse});
  resetHardwareBackForTest();AppState.currentState='active';
  jest.spyOn(AppState,'addEventListener').mockImplementation((_event,listener)=>{listeners.add(listener);return{remove:()=>{listeners.delete(listener);}};});
});
afterEach(async()=>{await act(async()=>tree?.unmount());tree=undefined;clearSession();listeners.clear();resetHardwareBackForTest();jest.restoreAllMocks();jest.useRealTimers();AppState.currentState=originalState;});
const text=(n:any):string=>typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(text).join('|'):text(n?.children??[]);
const contents=()=>text(tree!.toJSON());
const rowText=(id:string)=>text(tree!.root.findAllByType(P13WebQueueRow).find(n=>n.props.row.target.id===id));
function rows(count=1,kind:'INBOUND'|'OUTBOUND'='INBOUND',version:number|null=3){
  const raw=Array.from({length:count},(_,i)=>queueRow(kind,10+i));
  if(version!==null)for(const r of raw)Object.assign(r.web_post_handoff!,{
    revision:WEB_HANDOFF_REVISION,document_id:r.id,canonical_status:'SCANNING',
    current_document_version:version,document_version_match:version===3,
    semantics:'PERSISTED_SUBMISSION_INTENT_NOT_WEB_DELIVERY_ACK',
    display_status:{mapping_contract:'p13-web-post-queue-v1',mapping_revision:WEB_HANDOFF_REVISION,value:'WAITING_WEB_POST',label:'Chờ xử lý trên Web'},
  });
  return parseWebQueue(queueBody(webQueueQuery(),raw),scope(),webQueueQuery()).items;
}
function document(row:WebQueueRow,options:{version?:number;lines?:number|null;creator?:'known'|'redacted'|'unavailable'}={}):Document{
  const source={...p12.stock(row.target.kind),id:row.target.id,version:options.version??3,
    src_warehouse_id:row.target.warehouseId,dst_warehouse_id:row.target.warehouseId,created_by:p12.id(701),
    lines:options.lines===null?undefined:Array.from({length:options.lines??3},(_,i)=>({id:p12.id(100+i),qty_planned:1,scanned_qty:1}))};
  const body=p12.detail(source,row.target.kind);
  Object.assign(body.meta.p12,{owner_projection_contract:'p12-owner-projection-v1'});
  body.data.p12.owner_projection={contract:'p12-owner-projection-v1',revision:'p12-owner-projection-r1',
    document_id:row.target.id,warehouse_id:row.target.warehouseId,source:row.target.kind.toUpperCase(),
    supplier:{status:row.target.kind==='outbound'?'NOT_APPLICABLE':'NOT_SELECTED',id:null,name:null,name_status:row.target.kind==='outbound'?'NOT_APPLICABLE':'NOT_SELECTED',version:null,recorded_at:null,source:null},
    creator:{actor_id:p12.id(701),source:'stock_documents.created_by',display_name:null,display_name_status:'HISTORICAL_SNAPSHOT_NOT_RECORDED',role:null,role_status:'HISTORICAL_SNAPSHOT_NOT_RECORDED',
      current_display_name:options.creator==='unavailable'?null:name,
      current_display_name_status:options.creator==='unavailable'?'SOURCE_UNAVAILABLE':'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT',
      current_display_name_source:options.creator==='unavailable'?null:'app_user.display_name'}};
  return parseStockDetail(body,row.target.kind,row.target.id,row.target.warehouseId,{origin:'https://offline-queue.invalid',rights:options.creator==='redacted'?[]:['iam.user.view']});
}
function fixture(initial=rows()){
  let pageRows=initial,ownerScope='owner-scope',queueScope='queue-scope';
  const queue={scopeKey:()=>queueScope,webQueue:jest.fn(async()=>({items:pageRows,total:pageRows.length,facets:{},coverage:'AUTHORIZED_SOURCES_ONLY',statuses:[]}))};
  const owner:P13OwnerService={scopeKey:()=>ownerScope,detail:jest.fn(async(_kind,id)=>document(pageRows.find(r=>r.target.id===id)!)),scans:jest.fn()};
  const context={user:{...user(),display_name:'VIEWER_MUST_NOT_BECOME_CREATOR'}};
  const render=()=> <AppProviders><P13WebQueueScreen context={context as any} service={queue as unknown as BeReleasedReads} ownerService={owner} onBack={jest.fn()} onOpenDocument={jest.fn()}/></AppProviders>;
  return{queue,owner,render,setRows:(next:WebQueueRow[])=>{pageRows=next;},changeScope:()=>{ownerScope='owner-new';queueScope='queue-new';}};
}
async function mount(f:ReturnType<typeof fixture>){await act(async()=>{tree=Renderer.create(f.render());});}
const deferred=<T,>()=>{let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return{promise,resolve};};

test('loaded queue rows hydrate exact-version counts and separately qualified current creator without product scans',async()=>{
  const f=fixture();await mount(f);
  expect(f.owner.detail).toHaveBeenCalledTimes(1);expect(f.owner.scans).not.toHaveBeenCalled();
  const value=rowText(rows()[0].target.id);
  expect(value).toContain(name);expect(value).toContain('Người tạo · hiện tại');
  expect(value).not.toContain('Tên danh bạ hiện tại của người tạo:');
  expect(value).not.toContain('Không phải tên/vai trò tại thời điểm tạo.');
  expect(value).not.toContain('VIEWER_MUST_NOT_BECOME_CREATOR');
  const metadata=tree!.root.findAllByType(P13WebQueueRow)[0].findAll(n=>n.props.testID==='P13.queue.metadata')[0];
  expect(text(metadata)).toContain(name);
  expect(tree!.root.findAllByType(P13WebQueueRow)[0].findAll(n=>n.props.testID==='P13.queue.metadata')[0].findAll(n=>n.props.children==='3').length).toBeGreaterThan(0);
});
test.each(['document','warehouse','version','type'] as const)('foreign %s owner data never supplements the queue',async variant=>{
  const f=fixture(),r=rows()[0],d=document(r);if(variant==='document')d.id=p12.id(999);if(variant==='warehouse')d.warehouseId=p12.id(998);if(variant==='version')d.source.version=4;if(variant==='type')d.type='outbound';
  f.owner.detail=jest.fn(async()=>d);await mount(f);expect(f.owner.detail).toHaveBeenCalledTimes(1);
  expect(contents()).not.toContain(name);expect(contents()).toContain('Chưa xác minh');
});
test('missing published version reads fresh canonical metadata with a current-document qualification, never the old submission version',async()=>{
  const list=rows(1,'INBOUND',null),f=fixture(list);
  f.owner.detail=jest.fn(async()=>document(list[0],{version:9}));
  await mount(f);expect(f.owner.detail).toHaveBeenCalledTimes(1);expect(f.owner.scans).not.toHaveBeenCalled();
  expect(rowText(list[0].target.id)).toContain('Dòng chứng từ hiện tại');expect(rowText(list[0].target.id)).toContain(name);
  const owner=tree!.root.findAllByType(P13WebQueueRow)[0].props.owner;
  expect(owner.metadataReference).toBe('CURRENT_DOCUMENT_REFERENCE');expect(owner.metadataDocumentVersion).toBe(9);
  expect(list[0].handoff.supplied&&list[0].handoff.value.versionAtRecord).toBe(3);
});
test.each([undefined,null,-1,1.5,NaN,'3'])('missing published version cannot use invalid current owner version %s',async version=>{
  const list=rows(1,'INBOUND',null),f=fixture(list),d=document(list[0]);d.source.version=version;
  f.owner.detail=jest.fn(async()=>d);await mount(f);expect(f.owner.detail).toHaveBeenCalledTimes(1);
  expect(contents()).not.toContain(name);expect(contents()).toContain('Chưa xác minh');
});
test.each(['status','document','type','warehouse'] as const)('fresh current reference still rejects a %s mismatch',async mismatch=>{
  const list=rows(1,'INBOUND',null),f=fixture(list),d=document(list[0]);
  if(mismatch==='status')d.rawStatus='POSTED';if(mismatch==='document')d.id=p12.id(998);
  if(mismatch==='type')d.type='outbound';if(mismatch==='warehouse')d.warehouseId=p12.id(997);
  f.owner.detail=jest.fn(async()=>d);await mount(f);expect(f.owner.detail).toHaveBeenCalledTimes(1);
  expect(contents()).not.toContain(name);expect(contents()).toContain('Chưa xác minh');
});
test.each(['redacted','unavailable'] as const)('creator %s is honest and cannot fall back to the viewer or raw aliases',async creator=>{
  const f=fixture();f.owner.detail=jest.fn(async()=>document(rows()[0],{creator}));await mount(f);
  expect(f.owner.detail).toHaveBeenCalledTimes(1);expect(contents()).not.toContain(name);expect(contents()).not.toContain('VIEWER_MUST_NOT_BECOME_CREATOR');
});
test.each([null,0])('unknown lines remain unknown, while authoritative empty lines may be zero: %s',async lines=>{
  const f=fixture();f.owner.detail=jest.fn(async()=>document(rows()[0],{lines}));await mount(f);
  expect(f.owner.detail).toHaveBeenCalledTimes(1);
  const metadata=tree!.root.findAllByType(P13WebQueueRow)[0].findAll(n=>n.props.testID==='P13.queue.metadata')[0];
  expect(metadata.findAll(n=>n.props.children==='0').length>0).toBe(lines===0);
});
test('failed metadata read is attempted once for the same result revision without removing row navigation',async()=>{
  const f=fixture();f.owner.detail=jest.fn(async()=>{throw Error('source unavailable');});await mount(f);
  expect(contents()).toContain('Chưa xác minh');expect(f.owner.detail).toHaveBeenCalledTimes(1);
  await act(async()=>tree!.update(f.render()));expect(f.owner.detail).toHaveBeenCalledTimes(1);
  expect(tree!.root.findAllByType(P13WebQueueRow)).toHaveLength(1);
});
test('a successful same-owner queue replacement hides the old copied creator before new redacted owner read settles',async()=>{
  const f=fixture();await mount(f);expect(contents()).toContain(name);
  const next=deferred<Document>();f.owner.detail=jest.fn(()=>next.promise);
  f.setRows(rows());await act(async()=>{publishNotificationFreshness(captureDeliveryOwner(),0,true);});
  expect(f.owner.detail).toHaveBeenCalledTimes(1);expect(contents()).not.toContain(name);
  await act(async()=>next.resolve(document(rows()[0],{creator:'redacted'})));expect(contents()).not.toContain(name);
});
test('pending background GET retains verified metadata for the same rendered page, then drops it before a new page owner read',async()=>{
  const f=fixture();await mount(f);expect(contents()).toContain(name);
  const pendingPage=deferred<any>(),nextOwner=deferred<Document>();
  f.queue.webQueue.mockImplementationOnce(()=>pendingPage.promise);
  f.owner.detail=jest.fn(()=>nextOwner.promise);
  await act(async()=>{publishNotificationFreshness(captureDeliveryOwner(),0,true);});
  expect(contents()).toContain(name);
  expect(f.owner.detail).not.toHaveBeenCalled();
  await act(async()=>pendingPage.resolve({items:rows(),total:1,facets:{},coverage:'AUTHORIZED_SOURCES_ONLY',statuses:[]}));
  expect(contents()).not.toContain(name);
  expect(contents()).toContain('Đang tải…');
  expect(f.owner.detail).toHaveBeenCalledTimes(1);
  await act(async()=>nextOwner.resolve(document(rows()[0],{creator:'redacted'})));
  expect(contents()).not.toContain(name);
  expect(contents()).not.toContain('Đang tải…');
});
test('late owner completion after scope replacement cannot publish private metadata',async()=>{
  const f=fixture(),pending=deferred<Document>();f.owner.detail=jest.fn().mockImplementationOnce(()=>pending.promise).mockImplementation(async()=>document(rows()[0],{creator:'redacted'}));await mount(f);
  expect(f.owner.detail).toHaveBeenCalledTimes(1);f.changeScope();
  await act(async()=>{tree!.update(f.render());});expect(contents()).not.toContain(name);
  expect((f.owner.detail as jest.Mock).mock.calls[0][2].aborted).toBe(true);
  await act(async()=>pending.resolve(document(rows()[0])));
  expect(contents()).not.toContain(name);
});
test('a complete published projection needs no supplemental owner requests',async()=>{
  const list=rows(),r=list[0];r.projection={available:true,version:3,asOf:'2026-11-19T00:00:00Z',lineCount:7,quantities:[],creator:{id:p12.id(701),name:{supplied:true,value:'Tên lịch sử được ghi nhận'},jobTitle:{supplied:false,status:'NOT_RECORDED'},capturedAt:'2026-11-18T00:00:00Z'}};
  const f=fixture(list);await mount(f);expect(f.owner.detail).not.toHaveBeenCalled();expect(contents()).toContain('Tên lịch sử được ghi nhận');expect(contents()).not.toContain(name);
});
test('loaded row hydration bounds concurrent owner reads and does not spin on rerenders',async()=>{
  const list=rows(9,'INBOUND',null),f=fixture(list),pending=list.map(()=>deferred<Document>());let active=0,max=0;
  f.owner.detail=jest.fn(async(_kind,id)=>{const i=list.findIndex(r=>r.target.id===id);active++;max=Math.max(max,active);try{return await pending[i].promise;}finally{active--;}});
  await mount(f);expect(f.owner.detail).toHaveBeenCalledTimes(4);
  for(let start=0;start<9;start+=4)await act(async()=>{for(let i=start;i<Math.min(start+4,9);i++)pending[i].resolve(document(list[i]));});
  expect(max).toBeLessThanOrEqual(4);expect(f.owner.detail).toHaveBeenCalledTimes(9);expect(f.owner.scans).not.toHaveBeenCalled();
  await act(async()=>tree!.update(f.render()));expect(f.owner.detail).toHaveBeenCalledTimes(9);
});
