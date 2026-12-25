import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {AccountRecoverySupportFlow} from '../src/features/auth/AccountRecoverySupportFlow';
import {Input} from '../src/ui/Input';
import {Button} from '../src/ui/Button';
import {Dialog} from '../src/ui/Dialog';
import {RecoveryRequestError, type RecoveryCommand, type RecoveryReceipt} from '../src/services/wms/p14Recovery';
import {resetHardwareBackForTest} from '../src/app/useHardwareBack';

const command: RecoveryCommand = {operationId:'13900000-0000-4000-8000-000000000001', proof:'A'.repeat(43), username:'SUPPORT-UNIT'};
const receipt: RecoveryReceipt = {operationId:command.operationId, state:'RECEIVED', receivedAt:'2026-11-19T04:00:00Z', expiresAt:'2026-11-20T04:00:00Z', accountAccessGranted:false, receiptScope:'SUPPORT_INTAKE_ONLY'};
let tree:Renderer.ReactTestRenderer|undefined;
const output=()=>JSON.stringify(tree!.toJSON());
const deferred=<T,>()=>{let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return{resolve,promise};};
function service(){return {
  prepare:jest.fn<Promise<RecoveryCommand>,[string]>(async()=>({...command})),
  submit:jest.fn<Promise<RecoveryReceipt>,[RecoveryCommand,AbortSignal?]>(async()=>receipt),
  check:jest.fn<Promise<RecoveryReceipt>,[RecoveryCommand,AbortSignal?]>(async()=>receipt),
};}
async function mount(api:ReturnType<typeof service>, extra:Record<string,unknown>={}){
  await act(async()=>{tree=Renderer.create(<AppProviders>{React.createElement(AccountRecoverySupportFlow,{service:api,onBack:jest.fn(),onDone:jest.fn(),...extra} as any)}</AppProviders>);});
}
const button=(label:string)=>tree!.root.findAllByType(Button).find(n=>n.props.label===label)!;
async function enter(){await act(async()=>tree!.root.findByType(Input).props.onChangeText(command.username));}
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;resetHardwareBackForTest();});

test('retained UNKNOWN reentry checks the identical original command and proof without a second prepare/POST',async()=>{
  const api=service(),retained:any={};
  api.submit.mockRejectedValueOnce(new RecoveryRequestError('RECOVERY_NETWORK_UNKNOWN','Chưa xác minh kết quả',{uncertain:true}));
  await mount(api,{retained,ownerKey:'family-A'});await enter();
  await act(async()=>button('Gửi yêu cầu hỗ trợ').props.onPress());
  expect(retained.current.command).toEqual(command);
  const original=retained.current.command;
  await act(async()=>tree!.unmount());tree=undefined;
  await mount(api,{retained,ownerKey:'family-A'});
  expect(button('Kiểm tra kết quả')).toBeDefined();
  await act(async()=>button('Kiểm tra kết quả').props.onPress());
  expect(api.prepare).toHaveBeenCalledTimes(1);expect(api.submit).toHaveBeenCalledTimes(1);
  expect(api.check).toHaveBeenCalledWith(original,expect.any(AbortSignal));
  expect(api.check.mock.calls[0][0]).toBe(original);expect(output()).toContain('Yêu cầu đã tiếp nhận');
  expect(output()).not.toContain(command.proof);
});

test('a retained RECEIVED receipt and an old submit callback cannot dispatch another support request',async()=>{
  const api=service(),retained:any={};await mount(api,{retained,ownerKey:'family-A'});await enter();
  const old=button('Gửi yêu cầu hỗ trợ').props.onPress;
  await act(async()=>old());await act(async()=>old());
  expect(api.submit).toHaveBeenCalledTimes(1);
  await act(async()=>tree!.unmount());tree=undefined;await mount(api,{retained,ownerKey:'family-A'});
  expect(output()).toContain('Yêu cầu đã tiếp nhận');expect(api.prepare).toHaveBeenCalledTimes(1);
  expect(api.submit).toHaveBeenCalledTimes(1);
});

test('current-owner admission fences old submit and text callbacks after scope loss',async()=>{
  const api=service();let current=true;
  await mount(api,{isCurrent:()=>current,ownerKey:'family-A'});await enter();
  const submit=button('Gửi yêu cầu hỗ trợ').props.onPress,input=tree!.root.findByType(Input).props.onChangeText;
  current=false;
  await act(async()=>{input('FOREIGN-OWNER');submit();});
  expect(api.prepare).not.toHaveBeenCalled();expect(api.submit).not.toHaveBeenCalled();
  expect(tree!.root.findByType(Input).props.value).toBe(command.username);
});

test('replacing a mounted owner key cannot make its retained old submit callback current again',async()=>{
  const api=service();await mount(api,{ownerKey:'family-A'});await enter();
  const submit=button('Gửi yêu cầu hỗ trợ').props.onPress;
  await act(async()=>tree!.update(<AppProviders>{React.createElement(AccountRecoverySupportFlow,{service:api,onBack:jest.fn(),onDone:jest.fn(),ownerKey:'family-B',isCurrent:()=>true} as any)}</AppProviders>));
  await act(async()=>submit());expect(api.prepare).not.toHaveBeenCalled();expect(api.submit).not.toHaveBeenCalled();
});

test('late prepare after owner loss never dispatches, and double press reserves one command only',async()=>{
  const api=service(),pending=deferred<RecoveryCommand>();let current=true;
  api.prepare.mockImplementation(()=>pending.promise);await mount(api,{isCurrent:()=>current});await enter();
  const submit=button('Gửi yêu cầu hỗ trợ').props.onPress;
  await act(async()=>{submit();submit();});expect(api.prepare).toHaveBeenCalledTimes(1);
  current=false;await act(async()=>pending.resolve({...command}));expect(api.submit).not.toHaveBeenCalled();
});

test('in-flight unmount retains check-only intent; late receipt cannot publish into another entry',async()=>{
  const api=service(),pending=deferred<RecoveryReceipt>(),retained:any={};
  api.submit.mockImplementation(()=>pending.promise);await mount(api,{retained,ownerKey:'family-A'});await enter();
  await act(async()=>button('Gửi yêu cầu hỗ trợ').props.onPress());
  await act(async()=>tree!.unmount());tree=undefined;
  expect(retained.current.uncertain).toBe(true);
  await act(async()=>pending.resolve(receipt));
  expect(retained.current.receipt).toBeUndefined();
  await mount(api,{retained,ownerKey:'family-A'});expect(button('Kiểm tra kết quả')).toBeDefined();
  expect(api.submit).toHaveBeenCalledTimes(1);
});

test('held UNKNOWN rejects old input callbacks and freezes the prepared command object',async()=>{
  const api=service(),retained:any={};
  api.submit.mockRejectedValueOnce(new RecoveryRequestError('RECOVERY_NETWORK_UNKNOWN','Chưa xác minh',{uncertain:true}));
  await mount(api,{retained,ownerKey:'family-A'});await enter();
  const input=tree!.root.findByType(Input).props.onChangeText;
  await act(async()=>button('Gửi yêu cầu hỗ trợ').props.onPress());
  await act(async()=>input('REPLACED'));
  expect(tree!.root.findByType(Input).props.value).toBe(command.username);
  expect(Object.isFrozen(retained.current.command)).toBe(true);
  expect(retained.current.command).toEqual(command);
});

test('foreign retained proof is never adopted, overwritten, checked or resubmitted',async()=>{
  const api=service(),retained:any={current:{ownerKey:'foreign',username:'OTHER',command:{...command},uncertain:true}};
  const original=JSON.stringify(retained.current);await mount(api,{retained,ownerKey:'family-A'});
  await act(async()=>{tree!.root.findByType(Input).props.onChangeText('ATTEMPT');button('Gửi yêu cầu hỗ trợ').props.onPress();});
  expect(api.prepare).not.toHaveBeenCalled();expect(api.submit).not.toHaveBeenCalled();expect(api.check).not.toHaveBeenCalled();
  expect(JSON.stringify(retained.current)).toBe(original);expect(output()).not.toContain('OTHER');
});

test('authenticated caller receives its own Back label and late Back cannot navigate after scope loss',async()=>{
  const api=service(),back=jest.fn();let current=true;
  await mount(api,{returnLabel:'Về Cá nhân',onBack:back,onDone:back,isCurrent:()=>current});await enter();
  await act(async()=>button('Gửi yêu cầu hỗ trợ').props.onPress());
  const done=button('Về Cá nhân');expect(done).toBeDefined();const old=done.props.onPress;
  expect(output()).not.toContain('Về Đăng nhập');current=false;await act(async()=>old());expect(back).not.toHaveBeenCalled();
});

test('normal UNKNOWN Back asks before leaving and preserves the exact held intent for reentry',async()=>{
  const api=service(),retained:any={},back=jest.fn();
  api.submit.mockRejectedValueOnce(new RecoveryRequestError('RECOVERY_NETWORK_UNKNOWN','Chưa xác minh',{uncertain:true}));
  await mount(api,{retained,ownerKey:'family-A',returnLabel:'Về Cá nhân',onBack:back});await enter();
  await act(async()=>button('Gửi yêu cầu hỗ trợ').props.onPress());const original=JSON.stringify(retained.current);
  const header=tree!.root.findAll(n=>n.props.accessibilityLabel==='Về Cá nhân'&&typeof n.props.onPress==='function')[0];
  expect(header).toBeDefined();
  await act(async()=>header.props.onPress());expect(back).not.toHaveBeenCalled();
  expect(tree!.root.findByType(Dialog).props.visible).toBe(true);
  await act(async()=>button('Về Cá nhân').props.onPress());expect(back).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(retained.current)).toBe(original);expect(api.submit).toHaveBeenCalledTimes(1);expect(api.check).not.toHaveBeenCalled();
});

test('a retained header Back callback cannot leave while support submission is busy',async()=>{
  const api=service(),pending=deferred<RecoveryReceipt>(),back=jest.fn();
  api.submit.mockImplementation(()=>pending.promise);await mount(api,{onBack:back});await enter();
  const header=tree!.root.findAll(n=>n.props.accessibilityLabel==='Về Đăng nhập'&&typeof n.props.onPress==='function')[0];
  expect(header).toBeDefined();const old=header.props.onPress;
  await act(async()=>button('Gửi yêu cầu hỗ trợ').props.onPress());
  await act(async()=>old());expect(back).not.toHaveBeenCalled();
  await act(async()=>pending.resolve(receipt));expect(output()).toContain('Yêu cầu đã tiếp nhận');
});
