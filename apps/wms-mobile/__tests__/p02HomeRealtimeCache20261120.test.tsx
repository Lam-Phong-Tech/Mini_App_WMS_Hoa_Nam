import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {useHomeSummary, type UseHomeSummaryDeps} from '../src/features/home/useHomeSummary';
import {setSession, clearSession, getSession} from '../src/auth/session';
import {createStorage, createMemoryBackend, setAppStorageForTesting} from '../src/storage/storage';
import {AppError} from '../src/errors/AppError';

const warehouse='11111111-1111-4111-8111-111111111111';
const user={id:'actor-1',auth_session_id:'family-1',active_warehouse_id:warehouse,
  warehouse_scope_ids:[warehouse],permissions:['warehouse.view','inbound.view','outbound.view','warranty.view'],name:'QA'};
const stock={warehouseId:warehouse,authorizationScope:'GLOBAL' as const,inbound:{pending:3,posted:2},outbound:{pending:4,posted:1},warranty:{open:2,ownershipComplete:true}};
const shiftState={phase:'UNVERIFIED' as const,verificationEpoch:0};
const deferred=<T,>()=>{let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {promise,resolve};};
const recent=[{id:'doc-a',number:'PN-20261120123456',type:'inbound' as const,status:'POSTED',createdAt:'2026-11-20T05:34:56Z'}];
let current!:ReturnType<typeof useHomeSummary>;
let tree:Renderer.ReactTestRenderer|undefined;
function config(extra:UseHomeSummaryDeps={}):UseHomeSummaryDeps{return {
  readSession:getSession,readSharedShift:()=>shiftState,
  capabilities:{stockSummary:true,warehouseListFilter:true,stableCreatedAtSort:true,warrantyWarehouseScope:false,recentAggregate:true},
  fetchUser:jest.fn(async()=>user),fetchWarehouse:jest.fn(async()=>({id:warehouse,name:'QA Warehouse',status:'ACTIVE'})),
  fetchStockSummary:jest.fn(async()=>stock),fetchShift:jest.fn(async()=>null),fetchUnread:jest.fn(async()=>8),
  fetchRecentDocuments:jest.fn(async()=>recent),fetchActiveDrafts:jest.fn(async()=>({scope:{actorId:user.id,authSessionId:user.auth_session_id,warehouseId:warehouse},limit:10,total:0,reached:false,items:[]})),...extra,
};}
function Harness({deps,retained}:{deps:UseHomeSummaryDeps;retained?:any}){
  current=useHomeSummary(deps,{key:'home-owner',retained} as any);return null;
}
async function mount(deps:UseHomeSummaryDeps,retained?:any){await act(async()=>{tree=Renderer.create(<Harness deps={deps} retained={retained}/>);});}
async function unmount(){await act(async()=>tree?.unmount());tree=undefined;}
beforeEach(()=>{setAppStorageForTesting(createStorage(createMemoryBackend()));setSession({accessToken:'test-only',userId:user.id,authSessionId:user.auth_session_id,activeWarehouseId:warehouse});});
afterEach(async()=>{await unmount();clearSession();jest.restoreAllMocks();});

test('fresh identity and warehouse become usable while optional recent/unread reads are pending',async()=>{
  const slow=deferred<number>();const docs=deferred<typeof recent>();
  await mount(config({fetchUnread:()=>slow.promise,fetchRecentDocuments:()=>docs.promise}));
  expect(current.user?.id).toBe(user.id);
  expect(current.warehouse?.name).toBe('QA Warehouse');
  expect(current.summary.pendingApproval).toBe(7);
  expect(current.refreshing).toBe(false);
  expect((current as any).revalidating).toBe(true);
  expect(current.recentVerified).toBe(false);
  await act(async()=>docs.resolve(recent));
  expect(current.summary.recent).toEqual(recent);
  expect(current.recentVerified).toBe(true);
  await act(async()=>slow.resolve(8));
  expect((current as any).revalidating).toBe(false);
});

test('warm remount immediately displays same-owner snapshot but always starts fresh reads and gates navigation',async()=>{
  const retained:any={};await mount(config(),retained);expect(current.summary.pendingApproval).toBe(7);await unmount();
  const me=deferred<typeof user>();const warehouseRead=deferred<any>();const fetchUser=jest.fn(()=>me.promise);
  const fetchSummary=jest.fn(async()=>({...stock,inbound:{pending:9,posted:2}}));
  await mount(config({fetchUser,fetchWarehouse:()=>warehouseRead.promise,fetchStockSummary:fetchSummary}),retained);
  expect(current.summary.pendingApproval).toBe(7);
  expect(current.refreshing).toBe(true);
  expect(fetchUser).toHaveBeenCalledTimes(1);
  expect(fetchSummary).not.toHaveBeenCalled();
  await act(async()=>me.resolve(user));
  expect(fetchSummary).toHaveBeenCalledTimes(1);
  expect(current.refreshing).toBe(true);
  await act(async()=>warehouseRead.resolve({id:warehouse,name:'Current Warehouse',status:'ACTIVE'}));
  expect(current.refreshing).toBe(false);
  expect(current.summary.pendingApproval).toBe(13);
});

test.each(['expired','family','warehouse','epoch'] as const)('rejects %s presentation before current identity has arrived',async reason=>{
  const retained:any={};await mount(config(),retained);await unmount();
  if(reason==='expired')jest.spyOn(Date,'now').mockReturnValue(Date.now()+16000);
  if(reason==='family')setSession({...getSession()!,authSessionId:'other-family'});
  if(reason==='warehouse')setSession({...getSession()!,activeWarehouseId:'22222222-2222-4222-8222-222222222222'});
  const epoch=reason==='epoch'?{...shiftState,verificationEpoch:1}:shiftState;
  await mount(config({fetchUser:()=>new Promise(()=>{}),readSharedShift:()=>epoch}),retained);
  expect(current.summary.pendingApproval).toBeUndefined();expect(current.summary.recent).toEqual([]);
  expect(current.warehouse).toBeUndefined();
});

test('fresh permission removal clears cached protected values before slow optional reads complete',async()=>{
  const retained:any={};await mount(config(),retained);await unmount();
  const slow=deferred<number>();await mount(config({fetchUser:async()=>({...user,permissions:[]}),fetchUnread:()=>slow.promise}),retained);
  expect(current.summary.pendingApproval).toBeUndefined();expect(current.summary.recent).toEqual([]);
  expect(current.warehouse).toBeUndefined();
  await act(async()=>slow.resolve(0));
});

test('identity failure clears retained presentation rather than treating it as current success',async()=>{
  const retained:any={};await mount(config(),retained);await unmount();
  await mount(config({fetchUser:async()=>{throw new AppError({kind:'auth',status:401,message:'Need login'});}}),retained);
  expect(current.phase).toBe('error');expect(current.summary.recent).toEqual([]);
  expect(current.summary.pendingApproval).toBeUndefined();expect(retained.current).toBeUndefined();
});

test('failed recent revalidation preserves the last successful age and never renews stale cache',async()=>{
  const retained:any={};await mount(config(),retained);
  const lastGood=current.loadedAt;expect(retained.current).toBeDefined();await unmount();
  const now=Date.now();jest.spyOn(Date,'now').mockReturnValue(now+1000);
  await mount(config({fetchRecentDocuments:async()=>{throw new AppError({kind:'network',message:'Read failed'});}}),retained);
  expect(current.summary.recent).toEqual(recent);
  expect(current.loadedAt).toBe(lastGood);
  expect((current as any).stale).toBe(true);
  expect(retained.current).toBeUndefined();
});

test('old in-flight response cannot refill retained snapshot after session family changes',async()=>{
  const retained:any={};const docs=deferred<typeof recent>();await mount(config({fetchRecentDocuments:()=>docs.promise}),retained);
  await act(async()=>setSession({...getSession()!,authSessionId:'other-family'}));
  await act(async()=>docs.resolve(recent));
  expect(current.summary.recent).toEqual([]);expect(retained.current).toBeUndefined();
});
