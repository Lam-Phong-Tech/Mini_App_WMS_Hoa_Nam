jest.mock('../src/auth/session', () => {
  const real=jest.requireActual('../src/auth/session');
  return {...real,hydrateSession:jest.fn(async()=>real.getSession())};
});
jest.mock('../src/auth/tokenRefresh',()=>({...jest.requireActual('../src/auth/tokenRefresh'),recoverAfterRestart:()=>({outcome:'clean'})}));
jest.mock('../src/auth/useForegroundSessionCheck',()=>({useForegroundSessionCheck:()=>{}}));

import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {AppShell} from '../src/app/AppShell';
import {LoginScreen} from '../src/features/auth/LoginScreen';
import {ForgotPasswordFlow} from '../src/features/auth/ForgotPasswordFlow';
import {AccountRecoverySupportFlow} from '../src/features/auth/AccountRecoverySupportFlow';
import * as recovery from '../src/services/wms/p14Recovery';
import * as auth from '../src/services/wms/auth';
import {SixDigitOtpInput} from '../src/features/auth/SixDigitOtpInput';
import {Button} from '../src/ui/Button';
import {Input} from '../src/ui/Input';
import {clearSession,getSession} from '../src/auth/session';
import {resetShiftState} from '../src/shift/shiftState';
import {createMemoryBackend,createStorage,setAppStorageForTesting} from '../src/storage/storage';
import {setTierCheckForTesting} from '../src/services/wms/tierCheck';

test('TC01 DEV Login keeps the existing email OTP owner despite support configuration, with explicit OTP request only',async()=>{
  setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();resetShiftState();
  setTierCheckForTesting({status:'matched',expected:'dev-test',reported:'dev-test'});
  // Isolated intake seam: exercise the actual route/form without live HTTP.
  const operationId='14000000-0000-4000-8000-000000000001';
  const prepare=jest.fn(async(username:string)=>Object.freeze({operationId,proof:'Q'.repeat(43),username}));
  const receipt={operationId,state:'RECEIVED' as const,receivedAt:'2026-11-19T06:00:00Z',expiresAt:'2026-11-20T06:00:00Z',accountAccessGranted:false as const,receiptScope:'SUPPORT_INTAKE_ONLY' as const};
  const submit=jest.fn(async(_command:recovery.RecoveryCommand)=>receipt);
  const check=jest.fn(async()=>receipt);
  const supportFactory=jest.spyOn(recovery,'createP14RecoveryService').mockReturnValue({prepare,submit,check});
  const forgot=jest.spyOn(auth,'forgotPassword').mockResolvedValue(undefined);
  const verify=jest.spyOn(auth,'verifyPasswordOtp').mockRejectedValue(Error('No OTP verification in entry test'));
  const reset=jest.spyOn(auth,'resetPassword').mockRejectedValue(Error('No password change in entry test'));
  let tree!:Renderer.ReactTestRenderer;
  try {
    await act(async()=>{tree=Renderer.create(<AppProviders><AppShell/></AppProviders>);await new Promise(resolve=>setTimeout(resolve,20));});
    await act(async()=>{tree.root.findByType(LoginScreen).props.onForgotPassword();await new Promise(resolve=>setTimeout(resolve,20));});
    expect(tree.root.findAllByType(AccountRecoverySupportFlow)).toHaveLength(0);
    expect(tree.root.findAllByType(ForgotPasswordFlow)).toHaveLength(1);
    expect(tree.root.findByType(Input).props.label).toBe('Email tài khoản*');
    expect(tree.root.findAllByType(Button).some(b=>b.props.label==='Gửi mã OTP')).toBe(true);
    expect(supportFactory).not.toHaveBeenCalled();
    expect(forgot).not.toHaveBeenCalled();expect(verify).not.toHaveBeenCalled();expect(reset).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();expect(submit).not.toHaveBeenCalled();expect(check).not.toHaveBeenCalled();
    await act(async()=>tree.root.findByType(Input).props.onChangeText('unit@example.invalid'));
    expect(forgot).not.toHaveBeenCalled();
    const send=tree.root.findAllByType(Button).find(b=>b.props.label==='Gửi mã OTP');
    expect(send).toBeDefined();await act(async()=>send!.props.onPress());
    expect(forgot).toHaveBeenCalledTimes(1);expect(forgot.mock.calls[0][0]).toBe('unit@example.invalid');
    expect(tree.root.findAllByType(SixDigitOtpInput)).toHaveLength(1);
    expect(JSON.stringify(tree.toJSON())).toContain('Bước 2/3');
    expect(verify).not.toHaveBeenCalled();expect(reset).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();expect(submit).not.toHaveBeenCalled();expect(check).not.toHaveBeenCalled();
    await act(async()=>tree.root.findByType(ForgotPasswordFlow).props.onBack());
    expect(tree.root.findAllByType(LoginScreen)).toHaveLength(1);expect(getSession()).toBeUndefined();
    expect(global.fetch).not.toHaveBeenCalled();
  } finally {
    if(tree)await act(async()=>tree.unmount());clearSession();resetShiftState();
    jest.restoreAllMocks();
  }
});
