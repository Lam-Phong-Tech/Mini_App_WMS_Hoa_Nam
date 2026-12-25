/** Real bootstrap/repositories with isolated memory storage; no device or server. */
import { initDataLayer, resetDataLayerForTesting } from '../src/sync/bootstrap';
import { createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting } from '../src/storage/storage';
import { createOutbox } from '../src/sync/outbox';

beforeEach(()=>{setAppStorageForTesting(createStorage(createMemoryBackend()));resetDataLayerForTesting();});
afterEach(()=>resetDataLayerForTesting());

test.each([undefined,1,2])('startup migration from schema%s retains journal keys and unsent operations without dispatching them', version=>{
  const store=getAppStorage(); if(version!==undefined)store.setNumber('schema.version',version);
  const journals={
    'work-shift.start.pending':{key:'original-start-key',outcome:'UNKNOWN',body:{warehouse_id:'retained-warehouse'}},
    'shift.end.check-only:retained-owner':{key:'original-end-key',scope:{actorId:'retained-actor'},outcome:'UNKNOWN'},
    'p04.runs.v1/retained-inbound':{scope:{actorId:'retained-actor'},pending:{key:'original-save-key',body:{note:'Giữ nguyên'},outcome:'UNKNOWN'}},
    'workflow.drafts.v1':[{id:'retained-outbound',kind:'outbound',status:'DRAFT',payload:{codes:['SN-RETAINED']}}],
  };
  for(const[key,value]of Object.entries(journals))store.setObject(key,value);
  const bytes=Object.fromEntries(Object.keys(journals).map(key=>[key,store.getString(key)]));
  const outbox=createOutbox({storage:store});
  const pending=outbox.enqueue({kind:'INBOUND_RECEIPT_DRAFT',payload:{source:'fixture pending',note:'Giữ nguyên'}});
  const unknown=outbox.enqueue({kind:'INBOUND_RECEIPT_DRAFT',payload:{source:'fixture unknown',note:'Giữ nguyên'}});
  outbox.transition(unknown.id,'unknown');
  const unknownBefore=outbox.get(unknown.id),pendingBefore=outbox.get(pending.id);
  const send=jest.fn(async()=>undefined);
  const data=initDataLayer(send);
  expect(send).not.toHaveBeenCalled(); expect(data.recoveredOnStart).toBe(0);
  expect(data.outbox.get(pending.id)).toEqual(pendingBefore);
  expect(data.outbox.get(unknown.id)).toEqual(unknownBefore);
  for(const[key,value]of Object.entries(bytes))expect(store.getString(key)).toBe(value);
  expect(store.getNumber('schema.version')).toBe(version===2?2:1);
});

test('process restart converts only syncing to unknown while retaining original payload, ID and idempotency key',()=>{
  const store=getAppStorage(),outbox=createOutbox({storage:store});
  const entry=outbox.enqueue({kind:'INBOUND_RECEIPT_DRAFT',payload:{codes:['SN-FIXTURE'],note:'Dữ liệu chưa rõ kết quả'}});
  outbox.transition(entry.id,'syncing');const before=outbox.get(entry.id)!;
  const send=jest.fn(async()=>undefined);const data=initDataLayer(send);
  const after=data.outbox.get(entry.id)!;
  expect(data.recoveredOnStart).toBe(1);expect(send).not.toHaveBeenCalled();
  expect(after.state).toBe('unknown');expect(after.payload).toEqual(before.payload);
  expect(after.id).toBe(before.id);expect(after.idempotencyKey).toBe(before.idempotencyKey);
  expect(after.attemptCount).toBe(before.attemptCount);
});
