jest.mock('../src/shift/p04Admission', () => ({verifyP04Admission: jest.fn(async () => ({shiftId:'00000000-0000-4000-8000-000000000009'}))}));
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {apiClient} from '../src/api/client';
import {AppError} from '../src/errors/AppError';
import {clearSession, setSession} from '../src/auth/session';
import {createStorage, createMemoryBackend, setAppStorageForTesting, getAppStorage} from '../src/storage/storage';
import {createP09Service} from '../src/services/wms/p09Warranty';
import * as history from '../src/services/wms/linkedHistoryRead';
import {createP19EntryController} from '../src/features/warranty/p19/p19Entry';
import {p19OriginalRecovery, p19LocalPendingTasks} from '../src/features/warranty/p19/p19OriginalRecovery';
import {retainP19Owner} from '../src/features/warranty/p19/p19OwnerRegistry';
import {p19LinkedJournal} from '../src/features/warranty/p19/p19LinkedJournal';
import {P21ResumeScreen} from '../src/features/warranty/P21ResumeScreen';
import {AppProviders} from '../src/app/App';
import {linkedServer, scope, id} from './fixtures/p19LinkedServer';
import type {P19Scope} from '../src/features/warranty/p19/p19Types';
import type {P08Context} from '../src/services/wms/p08Types';

let tree: Renderer.ReactTestRenderer | undefined;
beforeEach(() => {setAppStorageForTesting(createStorage(createMemoryBackend())); clearSession();});
afterEach(async () => {if (tree) await act(() => tree!.unmount()); tree=undefined; jest.restoreAllMocks(); clearSession();});
async function setup(retain=true) {
  const server=linkedServer(), calls: any[]=[];
  const fault: {check?: unknown; context?: unknown; health?: unknown}={};
  const session={accessToken:'mock-not-live',userId:scope.actorId,authSessionId:scope.authSessionId,activeWarehouseId:scope.warehouseId};
  setSession(session);
  const context={session,user:{id:scope.actorId,auth_session_id:scope.authSessionId,active_warehouse_id:scope.warehouseId,
    warehouse_context:{status:'READY'},available_warehouses:[{warehouse_id:scope.warehouseId,name:'Kho TEST',status:'ACTIVE'}],
    permissions:[...scope.permissions],canonical_profile:{status:'ACTIVE'}}} as unknown as P08Context;
  jest.spyOn(apiClient,'request').mockImplementation(async (options: any) => {
    calls.push(options);
    if(options.path==='/api/v1/health') {
      if(fault.health) throw fault.health;
      return {status:200,data:{success:true,data:{build:{sha:'a'.repeat(40)}}},header:(n: string)=>n.toLowerCase()==='x-wms-deployment-tier'?'dev-test':undefined} as any;
    }
    if(options.path.includes('/requests/') && fault.check) throw fault.check;
    if(options.path.endsWith('/p03/context') && fault.context) throw fault.context;
    const result=await server.request({...options,live:true,credentials:'NATIVE_AUTH_CLIENT'});
    return {status:result.status,data:result.body,header:(n: string)=>n.toLowerCase()==='etag'?result.etag:undefined} as any;
  });
  const service=createP09Service(()=>context);
  const controller=createP19EntryController(service,{warranty_case_id:id(4),status:'CHECKING',version:1,
    ownerScope:{source:'P09_META',policy:'PERSISTED_WARRANTY_OWNER_BEFORE_TOTAL',warehouseId:scope.warehouseId}} as any);
  expect(await controller.initialize()).toBe(true);
  expect((await controller.flow.scan('ITEM1')).kind).toBe('accepted');
  expect(await controller.flow.prepareReview()).toBe(true);
  server.options.lose='RECORD';
  expect((await controller.flow.post()).kind).toBe('unknown');
  controller.leave(); if(retain) retainP19Owner(service,id(4),controller);
  const before=controller.checkpoint() as any, journal=p19LinkedJournal(before.scope as P19Scope,id(4));
  const task=p19LocalPendingTasks(service,id(4))[0];
  expect(task).toBeDefined();
  const original=p19OriginalRecovery(service,task)!;
  return {server,calls,fault,context,service,controller,journal,before,task,original};
}
function unchanged(h: Awaited<ReturnType<typeof setup>>, callStart: number) {
  const after=h.journal.load().checkpoint as any;
  expect(after.pending).toEqual(h.before.pending);
  expect(after.draftId).toBe(h.before.draftId); expect(after.scanSessionId).toBe(h.before.scanSessionId);
  expect(after.scope).toEqual(h.before.scope); expect(after.draftVersion).toBe(h.before.draftVersion);
  expect(after.savedSnapshot).toEqual(h.before.savedSnapshot); expect(after.unknown).toBe(true);
  expect(h.calls.slice(callStart).every(c=>c.method==='GET')).toBe(true);
  expect(h.calls.filter(c=>c.path.endsWith('/record'))).toHaveLength(1);
  expect(h.server.writes).toBe(2); expect(h.server.balances.get(id(11))).toBe(19);
}
const rawSecret='Bearer secret-token; password=NEVER-SHOW; Authorization: private';
const content=(n: any): string=>n==null?'':typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(content).join(''):content(n.children);
const text=()=>content(tree!.toJSON());
async function press(label: string) {
  const n=tree!.root.findAll(n=>typeof n.props.onPress==='function' && (n.props.accessibilityLabel===label||n.props.label===label))[0];
  expect(n).toBeDefined(); expect(n.props.disabled).not.toBe(true);
  await act(async()=>{await n.props.onPress();});
}

test.each([false,true])('current failed receipt GET rejects recovery with safe code/status; retained=%s',async retain=>{
  const h=await setup(retain); const at=h.calls.length;
  h.fault.check=new AppError({kind:'http',status:503,code:'P19_RUNTIME_UNVERIFIED',message:rawSecret});
  await expect(h.original.check()).rejects.toMatchObject({code:'P19_RUNTIME_UNVERIFIED',status:503});
  unchanged(h,at);
});

test('verified WMS UNKNOWN clears the stale lost-POST error and keeps exact original intent',async()=>{
  const h=await setup(), at=h.calls.length; h.server.options.unknown=true;
  expect(h.controller.snapshot().error).not.toBeNull();
  expect((await h.original.check()).outcome).toBe('UNKNOWN');
  expect(h.controller.snapshot().error).toBeNull(); unchanged(h,at);
  const get=h.calls.find(c=>c.path.endsWith('/requests/'+h.before.pending.key));
  expect(get).toMatchObject({method:'GET',path:'/api/v1/mini-app/drafts/'+h.before.draftId+'/requests/'+h.before.pending.key,
    query:{warehouse_id:scope.warehouseId,operation:'COMPONENT_ISSUE',scan_session_id:h.before.scanSessionId,command:'RECORD'}});
});

test('valid UNKNOWN after a failed check clears the fresh diagnostic rather than reusing it',async()=>{
  const h=await setup(), at=h.calls.length;
  h.fault.check=new AppError({kind:'timeout',message:rawSecret});
  await expect(h.original.check()).rejects.toMatchObject({code:'P19_CHECK_TIMEOUT'});
  h.fault.check=undefined; h.server.options.unknown=true;
  expect((await h.original.check()).outcome).toBe('UNKNOWN');
  expect(h.controller.snapshot().error).toBeNull(); unchanged(h,at);
});

test.each(['network','blocked_by_gate','parse'] as const)('current %s failure is not projected as a verified WMS UNKNOWN',async kind=>{
  const h=await setup(), at=h.calls.length;
  h.fault.check=new AppError({kind,message:rawSecret,code:kind==='blocked_by_gate'?'P19_RUNTIME_UNVERIFIED':undefined});
  await expect(h.original.check()).rejects.toBeInstanceOf(AppError); unchanged(h,at);
});

test('malformed success-shaped receipt response remains pending with a parser diagnostic',async()=>{
  const h=await setup(), at=h.calls.length;
  (h.server.options as any).responsePatch=(r: any,c: any)=>{if(c.path.includes('/requests/'))r.body.data.scan_session_id=id(999);};
  await expect(h.original.check()).rejects.toMatchObject({code:'P19_CHECK_IDENTITY'}); unchanged(h,at);
});

test('local current-owner context read failure produces only a safe recovery error',async()=>{
  const h=await setup(), at=h.calls.length;
  h.fault.context=new AppError({kind:'http',status:403,code:'P19_SCOPE_CHANGED',message:rawSecret});
  await expect(h.original.check()).rejects.toMatchObject({code:'P19_SCOPE_CHANGED'}); unchanged(h,at);
});

test('token-like code/message and untyped HTTP status are redacted, not copied to the UI',async()=>{
  const h=await setup();
  h.fault.check=Object.assign(new Error(rawSecret),{code:'AUTHORIZATION_BEARER_PRIVATE_TOKEN_1234567890_'+ 'X'.repeat(80),status:'503',headers:{Authorization:rawSecret},body:rawSecret});
  let failure: any; try{await h.original.check();}catch(e){failure=e;}
  expect(failure).toBeInstanceOf(AppError); expect(failure.code).toBe('P19_CHECK_FAILED'); expect(failure.status).toBeUndefined();
  expect(failure.message).not.toMatch(/secret-token|NEVER-SHOW|Bearer|Authorization|PRIVATE_TOKEN/);
  expect(failure.message.length).toBeLessThan(400); expect(failure.code.length).toBeLessThanOrEqual(64);
});

test('strict SUCCEEDED receipt still opens only the original verified business result, without another POST',async()=>{
  const h=await setup(), at=h.calls.length;
  const result=await h.original.check();
  expect(result.outcome).toBe('SUCCEEDED'); expect(result.receipt?.requestId).toBe(h.before.pending.key);
  expect(result.businessId).toBe([...h.server.results.keys()][0]);
  expect(h.calls.slice(at).every(c=>c.method==='GET')).toBe(true);
  expect(h.calls.filter(c=>c.path.endsWith('/record'))).toHaveLength(1); expect(h.server.writes).toBe(2);
});

test('normal P21 Notice shows safe check failure, then a genuine UNKNOWN removes it without changing pending',async()=>{
  const h=await setup(), at=h.calls.length;
  jest.spyOn(history,'createLinkedHistoryRead').mockReturnValue({scopeKey:()=> 'P21-test-owner',
    tasks:async()=>({items:[],total:0,hasMore:false,nextPage:null}),task:async()=>h.task} as any);
  h.fault.check=new AppError({kind:'http',status:503,code:'P19_RUNTIME_UNVERIFIED',message:rawSecret});
  await act(async()=>{tree=Renderer.create(<AppProviders><P21ResumeScreen context={h.context} service={h.service} onBack={jest.fn()} onOpenResult={jest.fn()}/></AppProviders>);});
  await press('Xem checkpoint'); await press('Kiểm tra kết quả yêu cầu cũ');
  expect(text()).toContain('Chưa kiểm tra được kết quả'); expect(text()).toContain('P19_RUNTIME_UNVERIFIED'); expect(text()).toContain('HTTP 503');
  expect(text()).not.toMatch(/secret-token|NEVER-SHOW|Bearer|Authorization/);
  h.fault.check=undefined; h.server.options.unknown=true;
  await press('Kiểm tra kết quả xuất');
  expect(text()).toContain('Đang chờ xác định kết quả'); expect(text()).not.toContain('P19_RUNTIME_UNVERIFIED'); expect(text()).not.toContain('HTTP 503');
  expect(text()).not.toContain('Mở kết quả đã xác minh'); unchanged(h,at);
});


test.each([404,200,0,600,'503'] as const)('diagnostic admits only a typed integer HTTP status: %s',async status=>{
  const h=await setup(), at=h.calls.length;
  h.fault.check=new AppError({kind:'http',status:status as number,code:'PRIVATE_ACCESS_TOKEN_DO_NOT_COPY',message:rawSecret});
  let error: any; try{await h.original.check();}catch(e){error=e;}
  expect(error).toBeInstanceOf(AppError); expect(error.code).toBe('P19_CHECK_HTTP');
  expect(error.status).toBe(typeof status==='number' && status>=100 && status<=599 ? status : undefined);
  expect(error.message).not.toMatch(/PRIVATE_ACCESS_TOKEN|secret-token|NEVER-SHOW|Bearer|Authorization/);
  unchanged(h,at);
});

test('current health/context preflight failure is visible without dispatching the original receipt GET',async()=>{
  const h=await setup(), at=h.calls.length;
  h.fault.health=new AppError({kind:'blocked_by_gate',code:'P19_RUNTIME_UNVERIFIED',message:rawSecret});
  await expect(h.original.check()).rejects.toMatchObject({code:'P19_RUNTIME_UNVERIFIED'});
  expect(h.calls.slice(at).some(c=>c.path.includes('/requests/'))).toBe(false); unchanged(h,at);
});

test('original transport details expose only the retained shift and trace without dispatch or journal writes',async()=>{
  const h=await setup(), at=h.calls.length, storage=getAppStorage();
  const bindingKey='p19-native-command-shift/v1/'+[scope.actorId,scope.authSessionId,scope.warehouseId,h.before.pending.key].join('/');
  const binding=storage.getObject<any>(bindingKey);
  const before=storage.keys().map(key=>[key,storage.getString(key)]);
  expect(binding.requestId).not.toBe(h.before.pending.key);
  expect((h.original as any).transportIdentity?.()).toEqual({shiftId:binding.shiftId,requestId:binding.requestId});
  expect(storage.keys().map(key=>[key,storage.getString(key)])).toEqual(before);
  expect(h.calls).toHaveLength(at);
  unchanged(h,at);
});

test('original transport details refuse a mismatched saved shift, changed pending or replaced family',async()=>{
  const h=await setup(), storage=getAppStorage();
  const key='p19-native-command-shift/v1/'+[scope.actorId,scope.authSessionId,scope.warehouseId,h.before.pending.key].join('/');
  const binding=storage.getObject<any>(key);
  expect((h.original as any).transportIdentity?.()).toEqual(binding);
  storage.setObject(key,{...binding,shiftId:id(777)});
  expect((h.original as any).transportIdentity?.()).toBeUndefined();
  storage.setObject(key,binding);
  const changed=JSON.parse(JSON.stringify(h.before));changed.pending.key=id(778);h.journal.write(changed);
  expect((h.original as any).transportIdentity?.()).toBeUndefined();
  h.journal.write(h.before);
  setSession({accessToken:'different-mock-not-live',userId:scope.actorId,authSessionId:id(779),activeWarehouseId:scope.warehouseId});
  expect((h.original as any).transportIdentity?.()).toBeUndefined();
});

test('P21 details include original transport identity as read-only support metadata',async()=>{
  const h=await setup(), at=h.calls.length;
  const key='p19-native-command-shift/v1/'+[scope.actorId,scope.authSessionId,scope.warehouseId,h.before.pending.key].join('/');
  const binding=getAppStorage().getObject<any>(key);
  jest.spyOn(history,'createLinkedHistoryRead').mockReturnValue({scopeKey:()=> 'P21-transport-identity',
    tasks:async()=>({items:[],total:0,hasMore:false,nextPage:null}),task:async()=>h.task} as any);
  await act(async()=>{tree=Renderer.create(<AppProviders><P21ResumeScreen context={h.context} service={h.service} onBack={jest.fn()} onOpenResult={jest.fn()}/></AppProviders>);});
  await press('Xem checkpoint'); await press('Chi tiết đối chiếu');
  expect(text()).toContain('ID ca gốc: '+binding.shiftId);
  expect(text()).toContain('Mã trace gốc: '+binding.requestId);
  expect(text()).not.toMatch(/mock-not-live|accessToken|refreshToken|Authorization/);
  unchanged(h,at);
});
