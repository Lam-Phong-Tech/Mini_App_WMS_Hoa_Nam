import {parseStockDetail} from '../src/features/documents/p12/contract';
import * as m from './fixtures/p12Protocol';

const contract='p12-scan-activity-reference-v1';
function fixture(type:'inbound'|'outbound'='inbound') {
  const b=m.detail(m.stock(type,type==='inbound'?10:11),type) as any;
  b.meta.p12.scan_activity_reference_contract=contract;
  b.data.p12.scan_activity_reference={contract,document_id:b.data.id,warehouse_id:m.warehouse,source:type.toUpperCase(),
    availability:'RECORDED',total:1,entries:[{id:m.id(710),line_id:m.id(711),scan_event_id:m.id(712),
      kind:type==='inbound'?'CAPTURE':'MATCH',occurred_at:'2026-11-19T13:43:43.639025Z',
      timestamp_source:type==='inbound'?'inbound_scan_entries.captured_at':'outbound_item_matches.matched_at',
      actor_id:m.id(101),actor_field:type==='inbound'?'captured_by':'matched_by',current_actor_name:'Recorded checker',
      actor_name_status:'CURRENT_DIRECTORY_FOR_RECORDED_ID',raw_payload:'DO_NOT_EXPORT'}]};
  return b;
}
const decode=(b:any,type:'inbound'|'outbound'='inbound',rights=['iam.user.view'])=>parseStockDetail(b,type,b.data.id,m.warehouse,{origin:'https://p12.invalid',rights}) as any;

test.each(['inbound','outbound'] as const)('%s exposes only exact owned scan references without inventing CHECKED',type=>{
  const b=fixture(type),d=decode(b,type);
  expect(d.scanActivityReference.entries[0]).toMatchObject({actorId:m.id(101),currentActorName:'Recorded checker',occurredAt:'2026-11-19T13:43:43.639025Z'});
  expect(d.scanActivityReference.entries[0]).not.toHaveProperty('raw_payload');
  expect(d.source.p12).not.toHaveProperty('scan_activity_reference');
  expect(d.p12).not.toHaveProperty('scan_activity_reference');
  expect(d.p12.timeline.milestones.checked.availability).toBe('SOURCE_MAPPING_PENDING');
});
test('actor permission redacts a current label while preserving its exact recorded ID',()=>{
  const d=decode(fixture(),'inbound',[]);
  expect(d.scanActivityReference.entries[0]).toMatchObject({actorId:m.id(101),currentActorName:null,actorNameStatus:'REDACTED_PERMISSION'});
});
test.each([
  ['foreign document',(x:any)=>{x.document_id=m.id(999);}],
  ['foreign warehouse',(x:any)=>{x.warehouse_id=m.id(999);}],
  ['foreign source',(x:any)=>{x.source='OUTBOUND';}],
  ['wrong timestamp field',(x:any)=>{x.entries[0].timestamp_source='stock_documents.posted_at';}],
  ['wrong actor field',(x:any)=>{x.entries[0].actor_field='created_by';}],
  ['unqualified time',(x:any)=>{x.entries[0].occurred_at='2026-11-19 20:43:43';}],
  ['name without actor',(x:any)=>{x.entries[0].actor_id=null;}],
  ['nonstring actor status',(x:any)=>{x.entries[0].actor_name_status={toString:null};}],
  ['duplicate entry',(x:any)=>{x.entries.push({...x.entries[0]});x.total=2;}],
])('%s optional metadata cannot replace or fail the parent',(_label,mutate)=>{
  const b=fixture();mutate(b.data.p12.scan_activity_reference);let d:any;
  expect(()=>{d=decode(b);}).not.toThrow();
  expect(d.scanActivityReference).toBeNull();expect(d.scanActivityReferenceIssue).toBe('INVALID');
  expect(d.id).toBe(b.data.id);expect(d.p12.timeline).not.toBeNull();
});
test('missing source time stays null and a missing actor never becomes the viewer or document creator',()=>{
  const b=fixture();Object.assign(b.data.p12.scan_activity_reference.entries[0],{occurred_at:null,actor_id:null,current_actor_name:null,actor_name_status:'NOT_RECORDED'});
  expect(decode(b).scanActivityReference.entries[0]).toMatchObject({occurredAt:null,actorId:null,currentActorName:null});
});
