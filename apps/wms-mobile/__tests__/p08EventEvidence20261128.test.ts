import {context,event,id,meta,harness} from './fixtures/p08Mock';
import {p08Scope,createP08MockHistory} from '../src/services/wms/p08History';
import {parseP08EventEvidence,assertP08EventEvidenceMeta,P08_EVENT_EVIDENCE_HEADER} from '../src/services/wms/p08EventEvidence';
import {p08ReadEvidenceMetadata} from '../src/services/wms/p08ReadEvidence';
import type {P08Meta} from '../src/services/wms/p08Types';
import {evidenceContext,evidenceEvent} from './fixtures/p08EventEvidenceMock';
const parse = (raw:any,c=evidenceContext(),m=meta()) => parseP08EventEvidence(raw,raw,p08Scope(c),m);
test('event actor is distinct from viewer, owner note stays separate from missing event note and exact batch target is retained',()=>{
  const raw=evidenceEvent(),r=parse(raw);
  expect(r.actorId).toBe(id(42));expect(r.actorId).not.toBe(context().session!.userId);
  expect(r.actorName).toBe(raw.actorName);expect(r.note).toBeNull();
  expect(r.ownerNote).toEqual({value:raw.ownerNote,documentId:id(9),version:2,observedAt:meta().snapshot.observed_at});
  expect(r.scanSessionReadTarget).toEqual(raw.scanSessionReadTarget);
});
test.each([
  ['actor name uses caller/creator rather than event identity',(r:any)=>r.fieldSources.actorName.identitySource='stock_documents.created_by'],
  ['event actor has no persisted event source',(r:any)=>r.fieldSources.actorId.source='scan_batch.created_by'],
  ['current owner note belongs to another parent',(r:any)=>r.fieldSources.ownerNote.documentId=id(99)],
  ['owner note observation belongs to another response',(r:any)=>r.fieldSources.ownerNote.observedAt='2026-10-09T08:00:00+07:00'],
  ['owner note has a fabricated version',(r:any)=>r.fieldSources.ownerNote.version=0],
  ['owner note has invalid source time',(r:any)=>r.fieldSources.ownerNote.observedAt='2026-02-30T08:00:00Z'],
  ['event note filled from owner note',(r:any)=>{r.note=r.ownerNote;r.fieldSources.note.source='stock_documents.note';}],
  ['batch target uses another warehouse',(r:any)=>r.scanSessionReadTarget.query.warehouse_id=id(99)],
  ['batch target changes method',(r:any)=>r.scanSessionReadTarget.method='POST'],
  ['batch target forwards an absolute host',(r:any)=>r.scanSessionReadTarget.path='https://example.invalid'+r.scanSessionReadTarget.path],
  ['batch target uses another batch',(r:any)=>r.scanSessionReadTarget.path='/api/v1/mini-app/history/scan-sessions/'+id(99)],
  ['batch relationship is P03 session',(r:any)=>r.fieldSources.scanSessionId.source=['draft.scan_session_id']],
  ['batch relationship uses timestamp guess',(r:any)=>r.fieldSources.scanSessionId.relation='SAME_TIME'],
])('%s is rejected',(_name,change)=>{const r=evidenceEvent();change(r);expect(()=>parse(r)).toThrow();});
test('missing event actor does not acquire a directory name, including scan rows',()=>{
  const r:any=evidenceEvent();r.actorId=null;r.actorName=null;
  r.fieldSources.actorId={status:'NOT_RECORDED_IN_EVENT',source:'document_status_history.changed_by'};
  r.fieldSources.actorName={status:'NOT_RECORDED_IN_EVENT',source:null};
  expect(parse(r).actorName).toBeNull();r.actorName='Viewer';expect(()=>parse(r)).toThrow();
});
test.each(['iam.user.view','documents.read','inventory.view'])('positive evidence cannot bypass revoked %s',(permission)=>{
  const c=evidenceContext();c.user={...c.user!,permissions:c.user!.permissions!.filter(p=>p!==permission)};
  expect(()=>parse(evidenceEvent(),c)).toThrow();
});
test('redacted directory and absent batch remain null with explicit reasons',()=>{
  const c=evidenceContext();c.user={...c.user!,permissions:c.user!.permissions!.filter(p=>p!=='iam.user.view')};
  const r:any=evidenceEvent();r.actorName=null;r.fieldSources.actorName.status='REDACTED_DIRECTORY_PERMISSION';r.fieldSources.actorName.source=null;
  r.scanSessionId=null;r.scanSessionReadTarget=null;r.fieldSources.scanSessionId={status:'MULTIPLE_CANONICAL_BATCHES',source:null};
  expect(parse(r,c)).toMatchObject({actorName:null,scanSessionId:null,scanSessionReadTarget:null});
});
test('scan event batch is its persisted parent; VALID is preserved without accepted reinterpretation',()=>{
  const r:any={...event(10,'SCAN',19),actorId:null,actorName:null,note:null,ownerNote:null,scanSessionId:id(19),
    scanSessionReadTarget:evidenceEvent().scanSessionReadTarget,status:'VALID',
    fieldSources:Object.fromEntries(['actorId','actorName','note','ownerNote','scanSessionId'].map(k=>[k,{status:'NOT_SUPPORTED_FOR_SOURCE',source:null}]))};
  r.fieldSources.actorId={status:'NOT_RECORDED_IN_EVENT_OR_SOURCE',source:null};
  r.fieldSources.actorName={status:'NOT_RECORDED_IN_EVENT_OR_SOURCE',source:null};
  r.fieldSources.scanSessionId={status:'PERSISTED_EVENT_BATCH',source:'scan_events.scan_batch_id'};
  expect(parse(r).actorName).toBeNull();expect(r.status).toBe('VALID');
  r.recordId='SCAN:'+id(99);expect(()=>parse(r)).toThrow();
});
test('enriched GET sends exact header, requires both markers and preserves explicit null selection',async()=>{
  const h=harness((b)=>{
    b.meta.event_evidence_contract='p08-event-evidence-v1';b.meta.event_evidence_revision='p08-event-evidence-r1';
    if(Array.isArray(b.data))b.data=b.data.map((e:any)=>({...e,...evidenceEvent(),activityId:e.activityId,eventId:e.eventId}));
    else {b.data.events=[evidenceEvent()];if(b.data.selectedActivity)b.data.selectedActivity=evidenceEvent();}
  });
  h.setContext(evidenceContext());const api=createP08MockHistory(h.readContext,h.client,{eventEvidence:true});
  await expect(api.records({date_mode:'ALL'})).resolves.toMatchObject({data:expect.arrayContaining([expect.objectContaining({actorId:id(42)})])});
  expect((h.calls[0].options as any).headers).toEqual({[P08_EVENT_EVIDENCE_HEADER]:'p08-event-evidence-v1'});
  const d=await api.detail('DOCUMENT:'+id(9));expect(d.data.selectedActivity).toBeNull();
});
test.each([{}, {event_evidence_contract:'p08-event-evidence-v1'},
  {event_evidence_contract:'p08-event-evidence-v1',event_evidence_revision:'r0'}])('old or mismatched meta cannot hydrate opted-in fields: %j',async(fields)=>{
  expect(()=>assertP08EventEvidenceMeta({...meta(),...fields} as P08Meta)).toThrow();
  const h=harness(b=>Object.assign(b.meta,fields));h.setContext(evidenceContext());
  await expect(createP08MockHistory(h.readContext,h.client,{eventEvidence:true}).records({date_mode:'ALL'})).rejects.toMatchObject({code:'P08_EVENT_EVIDENCE_INVALID'});
});
test('summary remains the existing read contract without the event enrichment header',async()=>{
  const h=harness();const api=createP08MockHistory(h.readContext,h.client,{eventEvidence:true});
  await api.summary({date_mode:'ALL'});expect((h.calls[0].options as any).headers).toBeUndefined();
});
test('DEV receipt contains HTTP/Request-ID and field statuses, not names, notes, raw bodies, owner IDs or credentials',()=>{
  const raw=evidenceEvent(),r=parse(raw),m=meta();m.event_evidence_contract='p08-event-evidence-v1';m.event_evidence_revision='p08-event-evidence-r1';
  const receipt=p08ReadEvidenceMetadata('detail',{status:200,data:{secret:'BODY_SECRET'},header:()=>id(88)},m,{selectedActivity:{...raw,...r}});
  expect(receipt.requestId).toBe(id(88));expect(receipt.selectedFieldStates?.ownerNote).toBe('CURRENT_OWNER_VALUE_NOT_EVENT_SNAPSHOT');
  const wire=JSON.stringify(receipt);for(const secret of [raw.ownerNote,raw.actorName,id(42),id(9),'BODY_SECRET'])expect(wire).not.toContain(secret);
});
