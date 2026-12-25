import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {resetPassword, FORGOT_PASSWORD_PATH, VERIFY_OTP_PATH, RESET_PASSWORD_PATH} from '../src/services/wms/auth';
import {ForgotPasswordFlow} from '../src/features/auth/ForgotPasswordFlow';
import {AppProviders} from '../src/app/App';
import {Input} from '../src/ui/Input';
import {Button} from '../src/ui/Button';
import {SixDigitOtpInput} from '../src/features/auth/SixDigitOtpInput';
import {P11FormContent} from '../src/features/profile/P11Presentation';
import {clearSession} from '../src/auth/session';

beforeEach(() => clearSession());
afterEach(() => clearSession());

const input = (password: string) => ({email:'fixture@example.invalid',resetToken:'test-only-reset',newPassword:password,newPasswordConfirmation:password});

describe('P14 public reset policy matches backend PasswordPolicy', () => {
  it.each(['Àé1!Àé12','Aa1!'+'x'.repeat(60)])('sends a valid Unicode or 64-character password unchanged', async password => {
    const post=jest.fn(async()=>({success:true,data:null}));
    const clearLocalSession=jest.fn(async()=>undefined);
    await resetPassword(input(password),{post,clearLocalSession});
    expect(post).toHaveBeenCalledWith(RESET_PASSWORD_PATH,expect.objectContaining({new_password:password,new_password_confirmation:password}));
    expect(clearLocalSession).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['Aa1!'+'x'.repeat(61),'64 ký tự'],
    ['Valid-Pass!','chữ số'],
    ['Valid Pass1!','khoảng trắng'],
    ['Valid\u00a0Pass1!','khoảng trắng'],
    ['Valid\tPass1!','khoảng trắng'],
  ])('blocks rejected input before POST or session mutation', async (password,message) => {
    const post=jest.fn();const clearLocalSession=jest.fn(async()=>undefined);
    await expect(resetPassword(input(password),{post,clearLocalSession})).rejects.toThrow(message);
    expect(post).not.toHaveBeenCalled();expect(clearLocalSession).not.toHaveBeenCalled();
  });
  it('shows the same 8–64 and full composition policy at the new-password step',async()=>{
    const post=jest.fn(async(path:string)=>path===VERIFY_OTP_PATH?{success:true,data:{reset_token:'test-only-reset',expires_in:600}}:{success:true,data:null});
    let tree:Renderer.ReactTestRenderer|undefined;
    try {
      await act(()=>{tree=Renderer.create(<AppProviders><ForgotPasswordFlow onBack={jest.fn()} onDone={jest.fn()} deps={{post}}/></AppProviders>);});
      await act(()=>tree!.root.findByType(Input).props.onChangeText('fixture@example.invalid'));
      await act(async()=>tree!.root.findAllByType(Button).find(x=>x.props.label==='Gửi mã OTP')!.props.onPress());
      await act(()=>tree!.root.findByType(SixDigitOtpInput).props.onChangeText('123456'));
      await act(async()=>tree!.root.findAllByType(Button).find(x=>x.props.label==='Xác nhận OTP')!.props.onPress());
      expect(post.mock.calls.map(x=>x[0])).toEqual([FORGOT_PASSWORD_PATH,VERIFY_OTP_PATH]);
      const form=tree!.root.findByType(P11FormContent);
      expect(form.props.policy).toMatchObject({minLength:8,maxLength:64});
      expect(form.props.policyHint).toContain('chữ số');
      expect(form.props.policyHint).toContain('không chứa khoảng trắng');
    } finally {if(tree)await act(()=>tree!.unmount());}
  });
});
