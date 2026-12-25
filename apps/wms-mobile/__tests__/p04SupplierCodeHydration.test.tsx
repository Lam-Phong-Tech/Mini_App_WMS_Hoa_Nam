import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {P04NativeFlow} from '../src/features/inbound/P04NativeFlow';
import {InboundCreateScreen} from '../src/features/inbound/InboundCreateScreen';
import {BusinessScanScreen} from '../src/features/scan/BusinessScanScreen';
import {createStorage,createMemoryBackend} from '../src/storage/storage';
import {createP04ReviewService,P04_REVIEW_SESSION} from '../src/web/p04ReviewService';
import {setTierCheckForTesting,resetTierCheckForTesting} from '../src/services/wms/tierCheck';
import type {P04Supplier} from '../src/features/inbound/p04Directory';
let tree:Renderer.ReactTestRenderer|undefined;
const supplierA='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const supplierB='ffffffff-ffff-4fff-8fff-ffffffffffff';
const item=(id:string,code:string):P04Supplier=>({id,code,name:'Current catalog name must not replace draft snapshot',status:'ACTIVE',version:1,updated_at:'2026-11-07T01:00:00Z'});
beforeEach(()=>setTierCheckForTesting({status:'matched',expected:'dev-test'}));
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;resetTierCheckForTesting();});
async function mount(loader:(warehouseId:string,supplierId:string,signal?:AbortSignal)=>Promise<P04Supplier|undefined>){
  const service=createP04ReviewService();const save=jest.spyOn(service,'save');
  await act(async()=>{tree=Renderer.create(<AppProviders><P04NativeFlow onExit={()=>undefined} service={service}
    storage={createStorage(createMemoryBackend())} getSession={()=>P04_REVIEW_SESSION} supplierMetadataLoader={loader}/></AppProviders>);});
  return {save};
}
async function choose(id:string,name:string){
  const create=tree!.root.findByType(InboundCreateScreen);
  await act(async()=>create.props.onChange({...create.props.draft,inboundCategory:'PRODUCT',supplierId:id,supplierName:name}));
  await act(async()=>tree!.root.findByType(InboundCreateScreen).props.onContinue());
}
test('old draft code hydration preserves the selected UUID/name and does not trigger another SAVE',async()=>{
  let finish!:(value:P04Supplier)=>void;
  const {save}=await mount(()=>new Promise(resolve=>{finish=resolve;}));
  await choose(supplierA,'Name captured in draft');
  const before=save.mock.calls.length;
  await act(async()=>{finish(item(supplierA,'NCC-001'));});
  const context=tree!.root.findByType(BusinessScanScreen).props.p04Context;
  expect(context.supplierCode).toBe('NCC-001');
  expect(context.supplierName).toBe('Name captured in draft');
  expect(save.mock.calls.length).toBe(before);
});
test('a late code response for the previous supplier never appears under the new selection',async()=>{
  const pending=new Map<string,(value:P04Supplier)=>void>();
  const {save}=await mount((_warehouse,id)=>new Promise(resolve=>pending.set(id,resolve)));
  await choose(supplierA,'Draft A');
  await act(async()=>tree!.root.findByType(BusinessScanScreen).props.onBack());
  await choose(supplierB,'Draft B');
  const before=save.mock.calls.length;
  await act(async()=>pending.get(supplierB)?.(item(supplierB,'NCC-002')));
  await act(async()=>pending.get(supplierA)?.(item(supplierA,'NCC-001')));
  const context=tree!.root.findByType(BusinessScanScreen).props.p04Context;
  expect(context.supplierCode).toBe('NCC-002');
  expect(context.supplierName).toBe('Draft B');
  expect(save.mock.calls.length).toBe(before);
});
