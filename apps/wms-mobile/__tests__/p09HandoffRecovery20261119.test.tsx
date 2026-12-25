import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {AppError} from '../src/errors/AppError';
import {clearSession,setSession} from '../src/auth/session';
import {P09Recovery} from '../src/features/warranty/P09Support';
import {p09CommandOwner} from '../src/features/warranty/p09Controller';
import {createP09Service} from '../src/services/wms/p09Warranty';
import {getAppStorage} from '../src/storage/storage';
import {createP09CommandOwner} from '../src/features/warranty/p09Controller';
import {p09RecoveryJournal} from '../src/features/warranty/p09RecoveryJournal';
import {WarrantyCaseDetail} from '../src/features/warranty/WarrantyCaseDetail';
import {createStorage,createMemoryBackend,setAppStorageForTesting} from '../src/storage/storage';
import {caseRow,context,deferred,envelope,fields,harness,id,pageMeta,receipt,resolved} from './fixtures/p09Mock';
import type {P09Command} from '../src/services/wms/p09Warranty';
const identity={mode:'IDENTIFIED' as const,resolved};
const meta={scope_policy:'PERSISTED_WARRANTY_OWNER_BEFORE_TOTAL'};
const notFound=(requestId=id(20))=>({request_id:requestId,state:'NOT_FOUND',error_code:'REQUEST_NOT_RECORDED',
  retry_policy:'NEW_REQUEST_ALLOWED',may_create_new_request:true,operation:null,warranty_case_id:null,
  warranty_case_code:null,case_no:null,version:null,status:null,http_status:null,completed_at:null,
  stock_effect:'NONE',movement_created:false});
let tree:Renderer.ReactTestRenderer|undefined;
beforeEach(()=>{setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();setSession(context().session!);});
afterEach(async()=>{if(tree)await act(()=>tree!.unmount());tree=undefined;clearSession();});
async function lost() {
  const response={body:envelope({receipt:notFound()},meta)};
  let posts=0;
  const h=harness(o=>{
    if(o.method==='POST') {posts++;if(posts===1)throw new AppError({kind:'timeout',message:'offline simulated lost response'});
      return envelope({receipt:receipt('SUCCEEDED',{request_id:o.headers?.['X-Request-ID']})});}
    if(o.path.includes('/warranty-requests/'))return response.body;
    return envelope(caseRow());
  });
  const store=createStorage(createMemoryBackend()),journal=p09RecoveryJournal(h.service,store),owner=createP09CommandOwner(h.service,journal);
  await owner.confirm(()=>h.service.prepareCreate(identity,fields));
  expect(owner.snapshot().phase).toBe('unknown');
  const original=owner.snapshot().command!,bytes=JSON.stringify(original);
  return{h,response,owner,journal,store,original,bytes,posts:()=>posts};
}

test('complete owner-bound NOT_FOUND is terminal only after original GET; next write needs explicit confirm and both fresh IDs',async()=>{
  const t=await lost();await t.owner.reconcile();
  expect(t.owner.snapshot()).toMatchObject({phase:'failed',receipt:{state:'NOT_FOUND',may_create_new_request:true}});
  expect(t.owner.snapshot().command).toBe(t.original);expect(JSON.stringify(t.original)).toBe(t.bytes);
  expect(t.h.calls.map(o=>o.method)).toEqual(['POST','GET']);expect(t.posts()).toBe(1);
  await t.owner.confirm(()=>t.h.service.prepareCreate(identity,fields));
  const next=t.h.calls.find((o,i)=>i>0&&o.method==='POST')!;
  expect(next.headers?.['Idempotency-Key']).not.toBe(t.original.idempotencyKey);
  expect(next.headers?.['X-Request-ID']).not.toBe(t.original.requestId);
  expect(t.owner.snapshot().phase).toBe('succeeded');expect(t.posts()).toBe(2);
  expect(JSON.stringify(t.original)).toBe(t.bytes);
});

test.each(['FAILED','NOT_FOUND'] as const)('retained old prepare cannot POST the previous command after verified %s',async state=>{
  const t=await lost();if(state==='FAILED')t.response.body=envelope({receipt:receipt('FAILED',{may_create_new_request:true,movement_created:false})},meta) as any;
  await t.owner.reconcile();expect(t.owner.snapshot().phase).toBe('failed');
  await expect(t.owner.confirm(()=>t.original)).rejects.toMatchObject({code:'P09_NEW_REQUEST_IDENTITIES_REQUIRED'});
  expect(t.posts()).toBe(1);expect(t.owner.snapshot().command).toBe(t.original);expect(JSON.stringify(t.original)).toBe(t.bytes);
});

test.each(['requestId','idempotencyKey'] as const)('reusing only %s is rejected before a new write or journal transition',async reuse=>{
  const t=await lost();await t.owner.reconcile();expect(t.owner.snapshot().phase).toBe('failed');
  const before=t.store.getString(t.store.keys()[0]);
  const fresh=t.h.service.prepareCreate(identity,fields);
  const forged={...fresh,[reuse]:t.original[reuse],headers:{...fresh.headers,
    ...(reuse==='requestId'?{'X-Request-ID':t.original.requestId}:{'Idempotency-Key':t.original.idempotencyKey})}} as P09Command;
  await expect(t.owner.confirm(()=>forged)).rejects.toMatchObject({code:'P09_NEW_REQUEST_IDENTITIES_REQUIRED'});
  expect(t.posts()).toBe(1);expect(t.owner.snapshot().command).toBe(t.original);
  expect(t.store.getString(t.store.keys()[0])).toBe(before);
});

test.each([
  ['request id',{request_id:id(99)}],['error code',{error_code:'OTHER'}],['retry',{retry_policy:'SAME_REQUEST_ONLY'}],
  ['may new',{may_create_new_request:false}],['effect',{stock_effect:'DECREASE'}],['movement',{movement_created:true}],
  ['operation',{operation:'CREATE'}],['case',{warranty_case_id:id(4)}],['case alias',{case_no:'BH-OTHER'}],
  ['version',{version:1}],['status',{status:'DRAFT'}],['HTTP',{http_status:200}],['completed',{completed_at:'2026-11-18T00:00:00Z'}],
] as const)('inconsistent NOT_FOUND %s keeps the exact request check-only',async(_name,patch)=>{
  const t=await lost();t.response.body=envelope({receipt:{...notFound(),...patch}},meta) as any;
  await t.owner.reconcile();expect(t.owner.snapshot().phase).toBe('unknown');
  expect(t.owner.snapshot().command).toBe(t.original);expect(JSON.stringify(t.original)).toBe(t.bytes);
  await expect(t.owner.confirm(()=>t.h.service.prepareCreate(identity,fields))).rejects.toThrow();expect(t.posts()).toBe(1);
});

test.each(['operation','warranty_case_id','version','status','http_status','completed_at','stock_effect','movement_created','may_create_new_request'] as const)('missing NOT_FOUND proof field %s never unlocks writing',async field=>{
  const t=await lost(),proof:Record<string,unknown>={...notFound()};delete proof[field];
  t.response.body=envelope({receipt:proof},meta) as any;await t.owner.reconcile();
  expect(t.owner.snapshot().phase).toBe('unknown');expect(t.owner.snapshot().command).toBe(t.original);expect(t.posts()).toBe(1);
});

test.each([
  ['contract',{contract:'other'}],['warehouse',{warehouse_id:id(90)}],['policy',{scope_policy:'OTHER'}],
  ['missing policy',{scope_policy:undefined}],['actor',{actor_id:id(90)}],['auth family',{auth_session_id:id(90)}],
] as const)('NOT_FOUND requires original scope metadata: %s',async(_name,change)=>{
  const t=await lost();t.response.body=envelope({receipt:notFound()},{...meta,...change}) as any;
  await t.owner.reconcile();expect(t.owner.snapshot().phase).toBe('unknown');expect(t.owner.snapshot().command).toBe(t.original);expect(t.posts()).toBe(1);
});

test('NOT_FOUND with no meta is not terminal proof',async()=>{
  const t=await lost();t.response.body={success:true,data:{receipt:notFound()}} as any;
  await t.owner.reconcile();expect(t.owner.snapshot().phase).toBe('unknown');expect(t.posts()).toBe(1);
});

test.each(['UNKNOWN','PROCESSING'] as const)('%s never gains a new-write permission from a forged flag',async state=>{
  const t=await lost();t.response.body=envelope({receipt:receipt(state,{may_create_new_request:true})},meta) as any;
  await t.owner.reconcile();expect(t.owner.snapshot().phase).toBe('unknown');
  await expect(t.owner.confirm(()=>t.h.service.prepareCreate(identity,fields))).rejects.toThrow();expect(t.posts()).toBe(1);
});

test('mutation response cannot masquerade as a GET-only NOT_FOUND proof',async()=>{
  const h=harness(()=>envelope({receipt:notFound()},meta)),o=createP09CommandOwner(h.service);
  await o.confirm(()=>h.service.prepareCreate(identity,fields));expect(o.snapshot().phase).toBe('unknown');expect(h.calls).toHaveLength(1);
});

test.each(['actor','session','warehouse','generation'] as const)('late GET after %s change cannot publish a terminal negative receipt',async change=>{
  const pending=deferred<unknown>();let reading=false;
  const h=harness(o=>{if(o.method==='POST')throw Error('lost');reading=true;return pending.promise;});
  const o=createP09CommandOwner(h.service);await o.confirm(()=>h.service.prepareCreate(identity,fields));
  const checking=o.reconcile();while(!reading)await Promise.resolve();const c=context();
  if(change==='actor')h.setContext({...c,session:{...c.session!,userId:id(98)},user:{...c.user!,id:id(98)}});
  if(change==='session')h.setContext({...c,session:{...c.session!,authSessionId:id(98)},user:{...c.user!,auth_session_id:id(98)}});
  if(change==='warehouse')h.setContext({...c,session:{...c.session!,activeWarehouseId:id(98)}});
  if(change==='generation'){clearSession();setSession(c.session!);}
  pending.resolve(envelope({receipt:notFound()},meta));await checking;
  expect(o.snapshot().phase).toBe('unknown');expect(h.calls.filter(o=>o.method==='POST')).toHaveLength(1);
});

test('restart retains original GET-only identity and neutral proof fields; another explicit GET is required before a new write',async()=>{
  const t=await lost();await t.owner.reconcile();expect(t.owner.snapshot().phase).toBe('failed');
  const saved=t.journal.load()!;expect(saved.receipt).toMatchObject({state:'NOT_FOUND',stock_effect:'NONE',movement_created:false,retry_policy:'NEW_REQUEST_ALLOWED'});
  const h=harness(o=>envelope({receipt:notFound(saved.command.requestId)},meta));
  const restored=createP09CommandOwner(h.service,p09RecoveryJournal(h.service,t.store));
  expect(restored.snapshot().phase).toBe('unknown');expect(restored.snapshot().command?.requestId).toBe(t.original.requestId);
  await expect(h.service.send(restored.snapshot().command!)).rejects.toMatchObject({code:'P09_RECOVERY_CHECK_ONLY'});
  expect(h.calls).toHaveLength(0);await restored.reconcile();expect(restored.snapshot().phase).toBe('failed');
  expect(h.calls.map(o=>o.method)).toEqual(['GET']);
  expect(t.store.getString(t.store.keys()[0])).not.toMatch(/customer_name|customer_phone|offline-token|accessToken|description/);
});

const currentActor={user_id:id(1),user_id_source:'warranty_event.created_by',display_name:'Nhân viên TEST',
  display_name_status:'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT',display_name_source:'app_user.display_name'};
const allText=()=>JSON.stringify(tree!.toJSON());
async function showActor(actor:Record<string,unknown>) {
  const row=caseRow(),h=harness(o=>o.path.endsWith('/events')?envelope([{event_id:id(90),warranty_case_id:id(4),actor,
    event_at:'2026-11-18T00:00:00Z',from_status:null,to_status:'RECEIVED',message:null,message_redacted:true}],{...pageMeta,total:1})
    :o.path.endsWith('/'+id(4))?envelope(row):envelope([],{...pageMeta,total:0}));
  await act(async()=>{tree=Renderer.create(<AppProviders><WarrantyCaseDetail service={h.service} warrantyCase={row} initialTab="events" onBack={()=>{}}/></AppProviders>);});
  return h;
}

test('known event actor directory tuple is labeled current directory, never historical snapshot, in the real timeline UI',async()=>{
  const h=await showActor(currentActor);
  expect(allText()).toContain('Nhân viên TEST');expect(allText()).toContain('Tên danh bạ hiện tại');
  expect(allText()).toContain('không phải bản chụp lịch sử');
  expect(h.calls.every(o=>o.method==='GET')).toBe(true);
});

test.each([
  ['status',{display_name_status:'UNKNOWN'}],['source',{display_name_source:'customer.name'}],
  ['ID',{user_id:null}],['ID source',{user_id_source:'another_table.user_id'}],
] as const)('actor metadata with an unsupported %s never receives the current-directory label',async(_name,patch)=>{
  await showActor({...currentActor,...patch});expect(allText()).not.toContain('Tên danh bạ hiện tại');
  expect(allText()).not.toContain('Nhân viên TEST');
});

test('legacy actor fallback remains readable without inventing current or historical provenance',async()=>{
  await showActor({user_id:id(1),display_name:'Legacy employee'});
  expect(allText()).toContain('Legacy employee');expect(allText()).not.toContain('Tên danh bạ hiện tại');
});


test('old confirmation remains invalid after the next issue succeeds, without replacing the latest journal',async()=>{
  const t=await lost();await t.owner.reconcile();await t.owner.confirm(()=>t.h.service.prepareCreate(identity,fields));
  expect(t.owner.snapshot().phase).toBe('succeeded');const latest=t.owner.snapshot().command,before=t.store.getString(t.store.keys()[0]);
  await expect(t.owner.confirm(()=>t.original)).rejects.toMatchObject({code:'P09_NEW_REQUEST_IDENTITIES_REQUIRED'});
  expect(t.owner.snapshot().command).toBe(latest);expect(t.store.getString(t.store.keys()[0])).toBe(before);expect(t.posts()).toBe(2);
});

test('a command already dispatched cannot bypass the controller and replay through service.send after NOT_FOUND',async()=>{
  const t=await lost();await t.owner.reconcile();
  await expect(t.h.service.send(t.original)).rejects.toMatchObject({code:'P09_COMMAND_ALREADY_SENT'});
  expect(t.posts()).toBe(1);expect(t.owner.snapshot().command).toBe(t.original);
});

test.each(['X-Request-ID','Idempotency-Key'] as const)('retained old %s header is rejected even with fresh command properties',async header=>{
  const t=await lost();await t.owner.reconcile();const next=t.h.service.prepareCreate(identity,fields);
  const mixed={...next,headers:{...next.headers,[header]:t.original.headers[header]}};
  await expect(t.owner.confirm(()=>mixed)).rejects.toMatchObject({code:'P09_NEW_REQUEST_IDENTITIES_REQUIRED'});expect(t.posts()).toBe(1);
});


function rejectedSubmission(unsafe=false) {
  const ctx=context(),calls:any[]=[];let seq=19;
  const proof=receipt('FAILED',{request_id:id(20),warranty_case_id:null,version:null,status:null,http_status:422,
    error_code:'VALIDATION_ERROR',may_create_new_request:true,movement_created:false});
  const failure={success:false,data:{receipt:proof},message:unsafe?'Bearer secret-value password=DO_NOT_SHOW':'Sản phẩm cụ thể không hợp lệ.',
    errors:unsafe?{item_id:['Authorization: Bearer secret-value'],access_token:['DO_NOT_SHOW']}:{item_id:['Không tìm thấy sản phẩm hợp lệ.']},
    meta:{contract:'mini-app-p09-v1',warehouse_id:id(3),...meta}};
  const service=createP09Service(()=>ctx,{assertConnected:()=>{},newId:()=>id(++seq),client:{request:async(o:any)=>{
    calls.push(o);return{status:o.method==='GET'?200:422,data:o.method==='GET'?envelope({receipt:proof},meta):failure,header:()=>undefined} as any;
  }}});
  const owner=p09CommandOwner(service);return{service,owner,calls};
}

test('current FAILED 422 keeps friendly submission message and field errors in the existing recovery UI only',async()=>{
  const t=rejectedSubmission();await t.owner.confirm(()=>t.service.prepareCreate(identity,fields));
  expect(t.owner.snapshot().phase).toBe('failed');
  expect(t.owner.snapshot().error).toMatchObject({status:422,code:'VALIDATION_ERROR',fieldErrors:{'Sản phẩm':['Không tìm thấy sản phẩm hợp lệ.']}});
  await act(async()=>{tree=Renderer.create(<AppProviders><P09Recovery service={t.service} onBack={()=>{}}/></AppProviders>);});
  expect(allText()).toContain('Sản phẩm cụ thể không hợp lệ.');expect(allText()).toContain('Không tìm thấy sản phẩm hợp lệ.');
  expect(allText()).not.toContain('item_id');
  const raw=getAppStorage().getString(getAppStorage().keys()[0])!;
  expect(raw).not.toMatch(/Sản phẩm cụ thể|Không tìm thấy|fieldErrors|customer_name|customer_phone|description/);
  expect(t.calls).toHaveLength(1);
});

test('FAILED field-error projection drops token-like messages/unknown fields and never persists them',async()=>{
  const t=rejectedSubmission(true);await t.owner.confirm(()=>t.service.prepareCreate(identity,fields));
  expect(t.owner.snapshot().phase).toBe('failed');expect(t.owner.snapshot().error).toBeDefined();
  await act(async()=>{tree=Renderer.create(<AppProviders><P09Recovery service={t.service} onBack={()=>{}}/></AppProviders>);});
  expect(allText()).not.toMatch(/secret-value|DO_NOT_SHOW|Bearer|Authorization|access_token|item_id/);
  expect(getAppStorage().getString(getAppStorage().keys()[0])).not.toMatch(/secret-value|DO_NOT_SHOW|fieldErrors|message/);
});

test('restored FAILED receipt retains original identity but does not fabricate old form errors',async()=>{
  const t=rejectedSubmission();await t.owner.confirm(()=>t.service.prepareCreate(identity,fields));
  const old=t.owner.snapshot().command!;
  const restored=createP09CommandOwner(t.service,p09RecoveryJournal(t.service));
  expect(restored.snapshot().phase).toBe('unknown');expect(restored.snapshot().command?.requestId).toBe(old.requestId);
  expect(restored.snapshot().error).toBeUndefined();await restored.reconcile();
  expect(restored.snapshot().phase).toBe('failed');expect(restored.snapshot().error).toBeUndefined();
  expect(t.calls.map(o=>o.method)).toEqual(['POST','GET']);
});


test('NOT_FOUND from a non-200 receipt GET is not terminal evidence',async()=>{
  const service=createP09Service(context,{assertConnected:()=>{},newId:()=>id(20),client:{request:async()=>({
    status:201,data:envelope({receipt:notFound()},meta),header:()=>undefined,
  }) as any}});
  const c=service.prepareCreate(identity,fields);
  await expect(service.reconcile(c)).rejects.toMatchObject({code:'P09_NOT_FOUND_SCOPE_INVALID'});
});

test('known current-directory actor is qualified in the result panel while its full value remains selectable',async()=>{
  const row={...caseRow(),status:'CHECKING' as const,version:3};
  const h=harness(o=>o.method==='PATCH'?envelope({receipt:receipt('SUCCEEDED',{operation:'UPDATE',request_id:o.headers?.['X-Request-ID'],version:3,status:'CHECKING'})})
    :o.path.endsWith('/events')?envelope([{event_id:id(90),warranty_case_id:id(4),actor:currentActor,event_at:'2026-11-18T00:00:00Z',
      from_status:'RECEIVED',to_status:'CHECKING',message:null,message_redacted:true}],{...pageMeta,total:1})
    :o.path.endsWith('/'+id(4))?envelope(row):envelope([],{...pageMeta,total:0}));
  await p09CommandOwner(h.service).confirm(()=>h.service.prepareUpdate(caseRow(),{status:'CHECKING',note:'Offline software test'}));
  await act(async()=>{tree=Renderer.create(<AppProviders><WarrantyCaseDetail service={h.service} warrantyCase={row} onBack={()=>{}}/></AppProviders>);});
  expect(tree!.root.findAll(n=>n.props.testID==='P09.S04').length).toBeGreaterThan(0);
  expect(allText()).toContain('Nhân viên TEST');expect(allText()).toContain('Tên danh bạ hiện tại');
  expect(allText()).toContain('không phải bản chụp lịch sử');
  const value=tree!.root.findAll(n=>n.props.children==='Nhân viên TEST'&&n.props.selectable)[0];
  expect(value).toBeDefined();expect(value.props.numberOfLines??0).toBe(0);
  expect(h.calls.filter(o=>o.method==='PATCH')).toHaveLength(1);
});
