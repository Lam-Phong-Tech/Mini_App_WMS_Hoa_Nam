import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppState} from 'react-native';
import {AppProviders} from '../src/app/App';
import {apiClient, type ApiResponse} from '../src/api/client';
import {TIER_RESPONSE_HEADER} from '../src/config/deployment';
import {BusinessScanScreen} from '../src/features/scan/BusinessScanScreen';
import {Button} from '../src/ui/Button';
import {CodeInput} from '../src/ui/CodeInput';
import {checkDeploymentTier, resetTierCheckForTesting} from '../src/services/wms/tierCheck';

jest.mock('../src/scanner/useCameraPermission', () => ({
  useCameraPermission: () => ({state:'granted',request:jest.fn()}),
}));
jest.mock('../src/navigation/useIsScreenFocused', () => ({useIsScreenFocused:() => true}));

let tree:Renderer.ReactTestRenderer|undefined;
const code='SN-PN-COV-P00103-004';
const scan=jest.fn();
const response=(tier?:string):ApiResponse<unknown> => ({status:200,data:{},header:n => n===TIER_RESPONSE_HEADER?tier:undefined});
beforeEach(() => {resetTierCheckForTesting();AppState.currentState='active';scan.mockReset();scan.mockResolvedValue({accepted:true});});
afterEach(async () => {if(tree)await act(async()=>tree!.unmount());tree=undefined;jest.restoreAllMocks();resetTierCheckForTesting();});
async function failHealth(){await checkDeploymentTier({get:async()=>{throw Error('offline');}});}
async function mount(inbound=false){
  const context={documentRef:'QA_RETRY',documentNumber:'PX-20261128194848',typeLabel:inbound?'Nhập kho':'Xuất kho',warehouseName:'QA warehouse',supplierName:'QA recipient',codes:[],attempts:[],planned:1,viewState:{manual:true,rawInput:code}};
  await act(async()=>{tree=Renderer.create(<AppProviders><BusinessScanScreen title={inbound?'Nhập kho':'Xuất kho'} documentName="QA_RETRY" sessionLabel="QA" stepLabel="Bước 2/3" scannedCount={0} layout="board" {...(inbound?{p04Context:context}:{p05Context:context})} onScan={scan} onBack={()=>{}} onDone={()=>{}}/></AppProviders>);});
}
function button(label:string){return tree!.root.findAllByType(Button).find(n=>n.props.label===label);}
test.each([false,true])('board recovery (%s inbound) reads health once, retains input and never dispatches a code implicitly',async inbound=>{
  await failHealth();let finish!:(r:ApiResponse<unknown>)=>void;
  const get=jest.spyOn(apiClient,'get').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}) as ReturnType<typeof apiClient.get>);
  await mount(inbound);expect(get).not.toHaveBeenCalled();
  await act(async()=>button('Kiểm tra mã')!.props.onPress());
  expect(scan).not.toHaveBeenCalled();
  const retry=button('Kết nối lại');expect(retry).toBeDefined();expect(retry!.props.disabled).toBe(false);
  await act(()=>{retry!.props.onPress();retry!.props.onPress();});
  expect(get).toHaveBeenCalledTimes(1);expect(get).toHaveBeenCalledWith('/api/v1/health',{timeoutMs:8000});
  expect(button('Kết nối lại')!.props.disabled).toBe(true);expect(scan).not.toHaveBeenCalled();
  expect(tree!.root.findByType(CodeInput).props.value).toBe(code);
  await act(async()=>finish(response('dev-test')));
  expect(button('Kết nối lại')).toBeUndefined();expect(scan).not.toHaveBeenCalled();
  expect(JSON.stringify(tree!.toJSON())).not.toContain('Chưa gọi được máy chủ để xác định môi trường.');
  expect(tree!.root.findByType(CodeInput).props.value).toBe(code);
  await act(async()=>button('Kiểm tra mã')!.props.onPress());
  expect(scan.mock.calls).toEqual([[code,'MANUAL']]);
});
test.each([undefined,'customer-production'])('a read returning %s keeps the scanner blocked and offers no automatic repeat',async reported=>{
  await failHealth();const get=jest.spyOn(apiClient,'get').mockResolvedValue(response(reported));
  await mount();expect(button('Kết nối lại')).toBeDefined();await act(async()=>button('Kết nối lại')!.props.onPress());
  expect(get).toHaveBeenCalledTimes(1);expect(button('Kết nối lại')).toBeUndefined();
  expect(JSON.stringify(tree!.toJSON())).toContain('Sai môi trường');
  expect(tree!.root.findByType(CodeInput).props.value).toBe(code);
  await act(async()=>button('Kiểm tra mã')!.props.onPress());expect(scan).not.toHaveBeenCalled();
});
test('another transport failure stays recoverable and leaves the entered code untouched',async()=>{
  await failHealth();const get=jest.spyOn(apiClient,'get').mockRejectedValue(Error('still offline'));
  await mount();await act(async()=>button('Kết nối lại')!.props.onPress());
  expect(get).toHaveBeenCalledTimes(1);expect(button('Kết nối lại')!.props.disabled).toBe(false);
  expect(tree!.root.findByType(CodeInput).props.value).toBe(code);expect(scan).not.toHaveBeenCalled();
});
