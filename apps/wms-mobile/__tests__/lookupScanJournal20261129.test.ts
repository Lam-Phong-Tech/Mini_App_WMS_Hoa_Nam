import {createStorage,createMemoryBackend} from '../src/storage/storage';
import {lookupScanJournal,type LookupScanScope} from '../src/features/lookup/lookupScanJournal';
import {lookupScanObservation} from '../src/scanner/lookupObservation';
const scope:LookupScanScope={actorId:'01a19a47-c4e4-703b-b137-3751c3a7aca6',authSessionId:'11111111-1111-4111-8111-111111111111',warehouseId:'01a06f33-6bff-70b8-a089-3c68a83b11a8',origin:'https://khohoanamdev.lptech.info.vn',profile:'dev-test'};
const ids=['22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555'];
const observation=lookupScanObservation(1000,'CAMERA',false,2000,'qr');
test('unknown request survives reconstruction with exact key, session, raw input and device times; cannot replace it',()=>{
 const store=createStorage(createMemoryBackend());let n=0;
 const one=lookupScanJournal(scope,store);const intent=one.prepare('HN1|SKU=D033924|ITEM=SN-QA',observation,()=>ids[n++]!);
 one.phase(intent.requestId,'DISPATCHED');one.phase(intent.requestId,'UNKNOWN');
 const restored=lookupScanJournal(scope,store);expect(restored.load()).toEqual({...intent,phase:'UNKNOWN'});
 expect(()=>restored.prepare('ANOTHER',observation)).toThrow('Có lượt quét đang chờ');
 expect(restored.load()!.body.device_timing.ended_at).toBe(observation.observedAt);
});
test('actor/family/warehouse/origin/profile changes cannot take over an existing intent',()=>{
 const store=createStorage(createMemoryBackend());let n=0;const original=lookupScanJournal(scope,store).prepare('D033924',observation,()=>ids[n++]!);
 for(const key of ['actorId','authSessionId','warehouseId','origin','profile'] as const){
  const other={...scope,[key]:key==='origin'?'https://example.invalid':key==='profile'?'customer-production':ids[3]};
  expect(lookupScanJournal(other,store).load()).toBeUndefined();
 }
 expect(lookupScanJournal(scope,store).load()).toEqual(original);
});
test('successful and rejected history rows remain in storage when a new intent is prepared',()=>{
 const store=createStorage(createMemoryBackend());let n=0;const journal=lookupScanJournal(scope,store);
 const first=journal.prepare('D033924',observation,()=>ids[n++]!);journal.phase(first.requestId,'SUCCEEDED');
 const oldKey=store.keys().find(k=>k.endsWith(first.requestId))!;
 journal.prepare('D032102',observation,()=>ids[n++]!);
 expect(store.has(oldKey)).toBe(true);expect(JSON.parse(store.getString(oldKey)!).phase).toBe('SUCCEEDED');
});
test('corruption fails closed without removing any stored request',()=>{
 const store=createStorage(createMemoryBackend());let n=0;const journal=lookupScanJournal(scope,store);const first=journal.prepare('D033924',observation,()=>ids[n++]!);
 const key=store.keys().find(k=>k.endsWith(first.requestId))!;store.setString(key,'{broken');
 expect(()=>lookupScanJournal(scope,store).load()).toThrow('chưa đọc được');expect(store.getString(key)).toBe('{broken');
});
test('a late result updates its own retained row without taking over the current independent intent',()=>{
 const store=createStorage(createMemoryBackend());let n=0;const journal=lookupScanJournal(scope,store);
 const first=journal.prepare('PENDING-ORIGINAL',observation,()=>ids[n++]!);journal.phase(first.requestId,'UNKNOWN');
 const second=journal.prepare('D033924',observation,()=>ids[n++]!,first.requestId);
 journal.phase(first.requestId,'SUCCEEDED');expect(journal.load()!.requestId).toBe(second.requestId);
 expect(journal.get(first.requestId)!.phase).toBe('SUCCEEDED');expect(journal.pending().map(r=>r.requestId)).toEqual([second.requestId]);
});
