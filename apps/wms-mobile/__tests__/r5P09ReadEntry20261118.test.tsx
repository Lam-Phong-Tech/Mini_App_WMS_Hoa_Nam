jest.mock('../src/features/warranty/useWarrantyTransition', () => ({useWarrantyTransition: jest.fn()}));
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {WarrantyCaseDetail} from '../src/features/warranty/WarrantyCaseDetail';
import {P09Action} from '../src/features/warranty/P09Presentation';
import {useWarrantyTransition} from '../src/features/warranty/useWarrantyTransition';
import {clearSession, setSession} from '../src/auth/session';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import {caseRow, context, deferred, envelope, harness, id, pageMeta} from './fixtures/p09Mock';
import {AppError} from '../src/errors/AppError';
let tree: Renderer.ReactTestRenderer;
const open = jest.fn(); const receipt = jest.fn(); const write = jest.fn();
const action = () => tree.root.findAllByType(P09Action).find(n => n.props.label === 'Xem lịch sử phiếu linh kiện');
async function mount(capability = true, parts?: Promise<unknown>, links: unknown[] = []) {
  const row = {...caseRow(), capabilities: {posted_component_issues_read: capability}};
  const h = harness(o => o.path.endsWith('/'+id(4)) ? envelope(row) : o.path.endsWith('/component-issues') ?
    parts ?? envelope(links,{...pageMeta,total:links.length}) : envelope([], {...pageMeta,total:0}));
  await act(async () => {tree = Renderer.create(<AppProviders><WarrantyCaseDetail service={h.service} warrantyCase={row} componentPresentation={{}} initialTab="parts" onBack={()=>{}} onOpenComponent={receipt} {...{onOpenComponentHistory: open}} /></AppProviders>);});
  return h;
}
beforeEach(() => {jest.clearAllMocks(); setAppStorageForTesting(createStorage(createMemoryBackend())); setSession(context().session!); (useWarrantyTransition as jest.Mock).mockReturnValue({phase:'idle',busy:false,run:write,handover:write});});
afterEach(async () => {if(tree) await act(async () => tree.unmount()); clearSession();});
test('authorized successful empty parts read opens exact case-only history with no per-receipt or write operation', async () => {
  const h = await mount(); expect(action()).toBeDefined(); expect(action()!.props.disabled).not.toBe(true);
  await act(async () => action()!.props.onPress()); expect(open).toHaveBeenCalledWith(id(4)); expect(receipt).not.toHaveBeenCalled(); expect(write).not.toHaveBeenCalled();
  expect(h.calls.every(c => c.method === 'GET')).toBe(true);
});
test('absent capability does not invent permission to open history', async () => {await mount(false); expect(!action() || action()!.props.disabled).toBe(true); expect(open).not.toHaveBeenCalled();});
test('pending or denied parts reads cannot open even though case detail is authorized', async () => {
  const gate=deferred<unknown>(); await mount(true,gate.promise); expect(!action() || action()!.props.disabled).toBe(true);
  await act(async()=>gate.reject(new AppError({kind:'http',status:403,message:'Denied parts'})));
  expect(!action() || action()!.props.disabled).toBe(true); expect(open).not.toHaveBeenCalled();
});
test.each(['sending','unknown','saved-unloaded'] as const)('retained history callback cannot leave a %s command', async phase => {
  const h=await mount(); const old=action()!.props.onPress;
  (useWarrantyTransition as jest.Mock).mockReturnValue({phase,busy:phase==='sending',run:write,handover:write});
  await act(async()=>tree.update(<AppProviders><WarrantyCaseDetail service={h.service} warrantyCase={caseRow()} initialTab="parts" onBack={()=>{}} {...{onOpenComponentHistory:open}} /></AppProviders>));
  await act(async()=>old()); expect(open).not.toHaveBeenCalled();
});
test('old callback cannot open after service permission/owner change before a render', async()=>{
  const h=await mount();const old=action()!.props.onPress;
  h.setContext({...context(),user:{...context().user!,permissions:[]}});
  await act(async()=>old());expect(open).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();
});
test('case-only history stays separate from an actual per-receipt open action',async()=>{
  const link={component_issue_document_id:id(67),warranty_case_id:id(4),status:'POSTED',can_open:true,
    detail_url:'/api/v1/mini-app/warranty-component-issues/'+id(67)};
  await mount(true,undefined,[link]);
  expect(action()!.props.disabled).toBe(false);
  const perReceipt=tree.root.findAllByType(P09Action).find(n=>n.props.label==='Mở phiếu linh kiện')!;
  await act(async()=>perReceipt.props.onPress());expect(receipt).toHaveBeenCalledWith(link);expect(open).not.toHaveBeenCalled();
  expect(action()!.props.disabled).toBe(false);
  await act(async()=>action()!.props.onPress());expect(open).toHaveBeenCalledWith(id(4));expect(write).not.toHaveBeenCalled();
});
test('a same-identity new auth generation cannot reuse an old successful case read',async()=>{
  const h=await mount(); const old=action()!.props.onPress;
  await act(async()=>{clearSession();setSession(context().session!);});
  await act(async()=>tree.update(<AppProviders><WarrantyCaseDetail service={h.service} warrantyCase={caseRow()} initialTab="parts" onBack={()=>{}} {...{onOpenComponentHistory:open}} /></AppProviders>));
  await act(async()=>{old();action()!.props.onPress();});expect(open).not.toHaveBeenCalled();
});
