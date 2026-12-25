import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {clearSession,setSession} from '../src/auth/session';
import {createP09CommandOwner,p09CommandOwner} from '../src/features/warranty/p09Controller';
import {p09RecoveryJournal} from '../src/features/warranty/p09RecoveryJournal';
import {P09Recovery} from '../src/features/warranty/P09Support';
import {createP09Service,type P09Command} from '../src/services/wms/p09Warranty';
import {createMemoryBackend,createStorage,setAppStorageForTesting} from '../src/storage/storage';
import {context,harness,id,fields,resolved,envelope,receipt} from './fixtures/p09Mock';
let tree:Renderer.ReactTestRenderer|undefined;
const identity={mode:'IDENTIFIED' as const,resolved};
beforeEach(()=>{setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();setSession(context().session!);});
afterEach(async()=>{if(tree)await act(()=>tree!.unmount());tree=undefined;clearSession();});
async function failedOwner(){
  const h=harness(o=>envelope({receipt:receipt('FAILED',{request_id:o.headers?.['X-Request-ID'],may_create_new_request:true,http_status:422})}));
  const store=createStorage(createMemoryBackend()),journal=p09RecoveryJournal(h.service,store),owner=createP09CommandOwner(h.service,journal);
  await owner.confirm(()=>h.service.prepareCreate(identity,fields));expect(owner.snapshot().phase).toBe('failed');
  const original=owner.snapshot(),bytes=store.getString(store.keys()[0]);return{h,store,journal,owner,original,bytes};
}
function preserved(t:Awaited<ReturnType<typeof failedOwner>>){
  expect(t.owner.snapshot()).toBe(t.original);expect(t.owner.snapshot().command).toBe(t.original.command);
  expect(t.owner.snapshot().receipt).toBe(t.original.receipt);expect(t.owner.snapshot().phase).toBe('failed');
  expect(t.store.getString(t.store.keys()[0])).toBe(t.bytes);
  expect(t.h.calls.filter(o=>o.method==='POST')).toHaveLength(1);
}
function foreignContext(){const c=context();return{...c,session:{...c.session!,activeWarehouseId:id(98)},user:{...c.user!,active_warehouse_id:id(98),available_warehouses:[{warehouse_id:id(98),status:'ACTIVE'}]}};}

test('peer01: never-sent command issued under foreign warehouse cannot replace original FAILED journal',async()=>{
  const t=await failedOwner();t.h.setContext(foreignContext());const foreign=t.h.service.prepareCreate(identity,fields);t.h.setContext(context());
  expect(foreign.requestId).not.toBe(t.original.command?.requestId);
  await expect(t.owner.confirm(()=>foreign)).rejects.toThrow();preserved(t);
});

test('unowned factory clone leaves original proof and ID reservation intact; actual issued fresh command still works',async()=>{
  const t=await failedOwner(),valid=t.h.service.prepareCreate(identity,fields);
  await expect(t.owner.confirm(()=>({...valid}))).rejects.toThrow();preserved(t);
  await t.owner.confirm(()=>valid);
  expect(t.owner.snapshot().command).toBe(valid);expect(t.owner.snapshot().phase).toBe('failed');
  expect(t.h.calls.filter(o=>o.method==='POST')).toHaveLength(2);
});

test('GET-only restored factory output cannot replace original terminal command or journal',async()=>{
  const t=await failedOwner(),fresh=t.h.service.prepareCreate(identity,fields);
  const restored=t.h.service.restoreForReconcile({...fresh,body:{item_id:resolved.item_id}});
  await expect(t.owner.confirm(()=>restored)).rejects.toThrow();preserved(t);
});

test.each([undefined,null,{}])('invalid factory output is rejected before original state or journal mutation: %s',async value=>{
  const t=await failedOwner();await expect(t.owner.confirm(()=>value as P09Command)).rejects.toThrow();preserved(t);
});

test.each(['warehouse','permissions','generation'] as const)('factory changes current %s: original command/receipt/phase/journal remain untouched',async change=>{
  const t=await failedOwner();
  const factory=()=>{
    if(change==='warehouse'){t.h.setContext(foreignContext());return t.h.service.prepareCreate(identity,fields);}
    const fresh=t.h.service.prepareCreate(identity,fields);
    if(change==='permissions'){const c=context();t.h.setContext({...c,user:{...c.user!,permissions:['warranty.view']}});}
    if(change==='generation'){clearSession();setSession(context().session!);}
    return fresh;
  };
  await expect(t.owner.confirm(factory)).rejects.toThrow();t.h.setContext(context());preserved(t);
});

test('same-context command from another service is not admitted into this owner',async()=>{
  const t=await failedOwner();const other=harness();other.service.prepareCreate(identity,fields);
  const foreign=other.service.prepareCreate(identity,fields);
  await expect(t.owner.confirm(()=>foreign)).rejects.toThrow();preserved(t);
});

const stacks=[
  'Validation failed\n    at WarrantyController.store (/srv/private/STACK_CANARY.php:42:9)',
  '#0 /srv/private/STACK_CANARY.php(42): WarrantyController->store()',
  'File "/srv/private/STACK_CANARY.py", line 42, in submit',
  '    at com.example.STACK_CANARY.store(WarrantyController.java:42)',
  'ErrorException: failure in /srv/private/STACK_CANARY.php on line 42',
  'Failed at C:\\private\\STACK_CANARY.ts:42:9',
];
const safeField='Chọn một sản phẩm hợp lệ.';
async function submission(extra:Record<string,unknown>,message:string,errors:Record<string,unknown>){
  const c=context();let seq=19;const calls:any[]=[];
  const service=createP09Service(()=>c,{assertConnected:()=>{},newId:()=>id(++seq),client:{request:async(o:any)=>{
    calls.push(o);return{status:422,data:{...envelope({receipt:receipt('FAILED',{request_id:o.headers['X-Request-ID'],may_create_new_request:true,http_status:422,error_code:'VALIDATION_ERROR'})}),success:false,message,errors},header:()=>undefined} as any;
  }}});
  const store=createStorage(createMemoryBackend());setAppStorageForTesting(store);const owner=p09CommandOwner(service);
  await owner.confirm(()=>service.prepareCreate(identity,{...fields,...extra}));expect(owner.snapshot().phase).toBe('failed');
  await act(async()=>{tree=Renderer.create(<AppProviders><P09Recovery service={service} onBack={()=>{}}/></AppProviders>);});
  return{owner,store,calls,text:JSON.stringify(tree!.toJSON())};
}

test.each(stacks)('peer02 shared sanitizer removes ordinary stack/diagnostic message: %s',async unsafe=>{
  const t=await submission({},unsafe,{item_id:[safeField]});
  expect(t.text).toContain(safeField);expect(t.text).not.toContain('STACK_CANARY');
  expect(t.owner.snapshot().error?.message).not.toContain('STACK_CANARY');
  expect(t.store.getString(t.store.keys()[0])).not.toContain('STACK_CANARY');expect(t.calls).toHaveLength(1);
});

test.each(stacks)('shared sanitizer removes stack-shaped field error but retains the safe friendly field: %s',async unsafe=>{
  const t=await submission({},'Kiểm tra thông tin tiếp nhận.',{item_id:[safeField],customer_phone:[unsafe]});
  expect(t.text).toContain(safeField);expect(t.text).toContain('Kiểm tra thông tin tiếp nhận.');
  expect(t.text).not.toContain('STACK_CANARY');expect(JSON.stringify(t.owner.snapshot().error?.fieldErrors)).not.toContain('STACK_CANARY');
});

test.each([
  ['customer_address','Địa chỉ khách hàng'],['accessories_received','Phụ kiện kèm theo'],['received_condition','Tình trạng tiếp nhận'],
] as const)('peer03 current wire field %s has friendly FAILED feedback tied to the supplied body',async(field,label)=>{
  const msg='Thông tin TEST cần được sửa.';const t=await submission({[field]:'Offline field input'},'Kiểm tra thông tin tiếp nhận.',{[field]:[msg]});
  expect(t.owner.snapshot().command?.body[field]).toBe('Offline field input');
  expect(t.text).toContain(msg);expect(t.text).toContain(label);expect(t.text).not.toContain(field);
  expect(t.owner.snapshot().error?.fieldErrors?.[label]).toEqual([msg]);
  expect(t.store.getString(t.store.keys()[0])).not.toMatch(/Offline field input|Thông tin TEST|fieldErrors|message/);
});

test.each(['customer_address','accessories_received','received_condition'] as const)('unsupplied %s feedback cannot be adopted from another body',async field=>{
  const t=await submission({},'Kiểm tra thông tin tiếp nhận.',{[field]:['UNSUPPLIED_CANARY'],item_id:[safeField],unknown_payload:['UNKNOWN_CANARY']});
  expect(t.owner.snapshot().command?.body).not.toHaveProperty(field);expect(t.text).not.toContain('UNSUPPLIED_CANARY');
  expect(t.text).not.toContain('UNKNOWN_CANARY');expect(t.text).toContain(safeField);
});


test('already-attempted same-service factory command cannot replace original recovery proof',async()=>{
  const t=await failedOwner(),used=t.h.service.prepareCreate(identity,fields);
  await t.h.service.send(used);const posts=t.h.calls.filter(o=>o.method==='POST').length;
  await expect(t.owner.confirm(()=>used)).rejects.toThrow();
  expect(t.owner.snapshot()).toBe(t.original);expect(t.store.getString(t.store.keys()[0])).toBe(t.bytes);
  expect(t.h.calls.filter(o=>o.method==='POST')).toHaveLength(posts);
});
