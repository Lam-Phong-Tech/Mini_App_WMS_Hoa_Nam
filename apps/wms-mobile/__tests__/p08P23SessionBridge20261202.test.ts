/** Contract fixtures only; not real Android, DEV or scan evidence. */
import {createP08MockHistory} from '../src/services/wms/p08History';
import {p23SessionProjection} from '../src/services/wms/p23SessionProjection';
import {P23_LOOKUP_REVISION} from '../src/services/wms/p23LookupProjection';
import {context, meta} from './fixtures/p08Mock';
const source=require('./fixtures/lookupR3/DETAIL_R3_LOOKUP.json');
const copy=(value:any)=>JSON.parse(JSON.stringify(value));
const rights=['history.read','inventory.view','inventory.trace','iam.user.view','sku.view','item_instance.view'];
function setup(edit:(body:any)=>void=()=>{}) {
  const raw=copy(source.body),sid=raw.data.sessionId,wh=raw.meta.warehouseId;
  const ctx:any=context();ctx.session.activeWarehouseId=wh;
  ctx.user.active_warehouse_id=wh;
  ctx.user.available_warehouses=[{warehouse_id:wh,status:'ACTIVE'}];ctx.user.permissions=[...new Set([...ctx.user.permissions,...rights])];
  const counts=raw.data.p23.counts;
  const body={success:true,data:{sessionId:sid,sessionType:'SCAN_BATCH',sourceTables:['scan_batches'],
    total:counts.total,accepted:counts.accepted,duplicate:counts.duplicate,other:counts.other,statusTotals:counts.statusTotals,
    quantity:null,quantityStatus:'NOT_RECORDED_IN_SCAN_EVIDENCE',acceptedStatusValues:['ACCEPTED'],duplicateStatusValues:['DUPLICATE'],
    events:[],p23:raw.data.p23},meta:{...meta(true),warehouseId:wh,total:counts.total,
      event_evidence_contract:'p08-event-evidence-v1',event_evidence_revision:'p08-event-evidence-r1',
      p23_contract:raw.meta.p23_contract,p23_revision:raw.meta.p23_revision}};
  edit(body);
  const get=jest.fn(async()=>({status:200,data:body}));
  return {sid,wh,raw,body,get,api:createP08MockHistory(()=>ctx,{get} as any,{eventEvidence:true,sessionEvidence:true})};
}
test('P08 same-owner session read negotiates r3 and retains verified scanner, times, codes and resolved-vs-accepted distinction',async()=>{
  const h=setup(),result=await h.api.session(h.sid),projection=result.data.sessionProjection!;
  expect(h.get.mock.calls).toHaveLength(1);
  const [path,options]=h.get.mock.calls[0] as unknown as [string,any];
  expect(path).toContain('/history/scan-sessions/'+h.sid+'?warehouse_id='+h.wh);
  expect(options.headers['X-Scan-Session-Contract']).toBe('mini-app-p23-read-v4');
  expect(options.headers['X-Scan-Session-Revision']).toBe(P23_LOOKUP_REVISION);
  expect(options.headers['X-History-Status-Contract']).toBeUndefined();
  expect(options.headers['X-Read-Fields-Contract']).toBeUndefined();
  expect(projection.batch.id).toBe(h.sid);
  expect(projection.evidence.scanners?.[0].displayName).toBe('Lookup TEST operator');
  expect(projection.batch.startedAt).toBe(h.raw.data.p23.batch.startedAt);
  expect(projection.events[0].displayCode).toBe(h.raw.data.p23.events[0].displayCode);
  expect(result.data.accepted).toBe(0);expect(projection.evidence.summary.verifiedValidCodes.value).toBeNull();
  expect(projection.evidence.summary.resolvedLookupCodes?.value).toBe(1);
});
test.each(['missing','contract','revision','session','warehouse','actor','counts'])(
  'rejects %s instead of quietly rendering missing fields or another owner',async(kind)=>{
    const h=setup(body=>{
      if(kind==='missing')delete body.data.p23;
      if(kind==='contract')body.meta.p23_contract='mini-app-p23-read-v3';
      if(kind==='revision')body.meta.p23_revision='p23-session-evidence-r2';
      if(kind==='session')body.data.p23.batch.sessionId=body.meta.warehouseId;
      if(kind==='warehouse')body.data.p23.batch.warehouseId=body.data.sessionId;
      if(kind==='actor')body.data.p23.batch.latestEvent.actor.source='scan_batches.created_by';
      if(kind==='counts')body.data.p23.counts.total=999;
    });
    await expect(h.api.session(h.sid)).rejects.toMatchObject({kind:'parse'});
  });
test('shared source parsers reject r3 evidence passed as r2',()=>{
  const h=setup();expect(()=>p23SessionProjection(h.raw.data.p23,h.raw.meta,h.sid,h.wh,rights,'p23-session-evidence-r2')).toThrow();
});
