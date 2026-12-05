import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {TextInput} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {LoginScreen} from '../src/features/auth/LoginScreen';
import {LoginOtpScreen,type LoginOtpChallenge,type LoginOtpScreenProps} from '../src/features/auth/LoginOtpScreen';
import {SixDigitOtpInput} from '../src/features/auth/SixDigitOtpInput';
import {Button} from '../src/ui/Button';
import {DeviceVerificationRequiredError} from '../src/services/wms/auth';
import {AppError} from '../src/errors/AppError';
import {resetServerClock} from '../src/auth/serverClock';

// Fixtures only: no HTTP, email or account session is used by these component tests.
const challenge:LoginOtpChallenge={kind:'device_verification',token:'fixture-device-challenge',email:'qa@example.test',maskedEmail:'q***@example.test',expiresIn:300};
const trees:Renderer.ReactTestRenderer[]=[];
const originalFetch=global.fetch;
beforeEach(()=>{jest.useFakeTimers();resetServerClock();global.fetch=jest.fn(async()=>{throw Error('No network allowed in OTP UI fixtures');}) as typeof fetch;});
afterEach(()=>{act(()=>trees.splice(0).forEach(tree=>tree.unmount()));global.fetch=originalFetch;jest.useRealTimers();jest.restoreAllMocks();});
async function mount(element:React.ReactElement){let tree!:Renderer.ReactTestRenderer;await act(async()=>{tree=Renderer.create(<SafeAreaProvider><ThemeProvider>{element}</ThemeProvider></SafeAreaProvider>);});trees.push(tree);return tree;}
function button(tree:Renderer.ReactTestRenderer,label:string){return tree.root.findAllByType(Button).find(node=>node.props.label===label)!;}
function otp(tree:Renderer.ReactTestRenderer){return tree.root.findByType(SixDigitOtpInput);}
async function screen(props:Partial<LoginOtpScreenProps>={}){return mount(<LoginOtpScreen challenge={challenge} onBack={jest.fn()} onComplete={jest.fn()} {...props}/>);}

test('new device challenge replaces the password form and success waits for verified OTP',async()=>{
  const done=jest.fn(),verify=jest.fn(async()=>({accessToken:'fixture-access'}));
  const login=jest.fn(async()=>{throw new DeviceVerificationRequiredError(challenge.token,challenge.maskedEmail,300);});
  const tree=await mount(<LoginScreen loginFn={login} verifyDeviceOtpFn={verify} onSuccess={done}/>);
  const inputs=tree.root.findAllByType(TextInput);
  await act(async()=>{inputs[0].props.onChangeText(challenge.email);inputs[1].props.onChangeText('fixture-only-password');});
  await act(async()=>{button(tree,'Đăng nhập').props.onPress();});
  expect(tree.root.findAllByType(LoginOtpScreen)).toHaveLength(1);
  expect(tree.root.findAllByType(TextInput).every(input=>input.props.secureTextEntry!==true)).toBe(true);
  expect(done).not.toHaveBeenCalled();
  await act(async()=>{otp(tree).props.onChangeText('123456');});
  await act(async()=>{button(tree,'Xác nhận OTP').props.onPress();});
  expect(verify).toHaveBeenCalledWith({deviceToken:challenge.token,code:'123456'});
  expect(done).toHaveBeenCalledTimes(1);
  expect(global.fetch).not.toHaveBeenCalled();
});

test('incomplete OTP stays disabled and six-digit paste fills all native cells',async()=>{
  const verify=jest.fn();const tree=await screen({verifyDeviceOtpFn:verify});
  expect(button(tree,'Xác nhận OTP').props.disabled).toBe(true);
  const first=tree.root.findAllByType(TextInput).find(input=>input.props.testID==='otp-cell-1')!;
  await act(async()=>{first.props.onChangeText('123456');});
  expect(tree.root.findAllByType(TextInput).filter(input=>/^otp-cell-/.test(input.props.testID??'')).map(input=>input.props.value)).toEqual(['1','2','3','4','5','6']);
  expect(button(tree,'Xác nhận OTP').props.disabled).toBe(false);
  expect(verify).not.toHaveBeenCalled();
});

test('pending verification blocks double submit and back navigation',async()=>{
  let resolve!:()=>void;const done=jest.fn(),back=jest.fn();
  const verify=jest.fn(()=>new Promise<any>(finish=>{resolve=()=>finish({accessToken:'fixture-access'});}));
  const tree=await screen({verifyDeviceOtpFn:verify,onBack:back,onComplete:done});
  await act(async()=>{otp(tree).props.onChangeText('123456');});
  const submit=button(tree,'Xác nhận OTP').props.onPress;
  act(()=>{submit();submit();});
  expect(verify).toHaveBeenCalledTimes(1);expect(otp(tree).props.editable).toBe(false);
  const backAction=tree.root.findAll(node=>node.props.accessibilityLabel==='Quay lại đăng nhập'&&typeof node.props.onPress==='function').at(-1)!;
  act(()=>backAction.props.onPress());expect(back).not.toHaveBeenCalled();expect(done).not.toHaveBeenCalled();
  await act(async()=>resolve());expect(done).toHaveBeenCalledTimes(1);
});

test('wrong OTP displays an error without authenticating and accepts a corrected entry',async()=>{
  const done=jest.fn(),verify=jest.fn().mockRejectedValueOnce(new AppError({kind:'http',status:422,code:'DEVICE_CODE_INVALID',message:'Fixture invalid code'})).mockResolvedValueOnce({accessToken:'fixture-access'});
  const tree=await screen({verifyDeviceOtpFn:verify,onComplete:done});
  await act(async()=>{otp(tree).props.onChangeText('000000');});
  await act(async()=>{button(tree,'Xác nhận OTP').props.onPress();});
  expect(tree.root.findAll(node=>node.props.testID==='P01.otp.error').length).toBeGreaterThan(0);expect(done).not.toHaveBeenCalled();
  await act(async()=>{otp(tree).props.onChangeText('123456');});
  await act(async()=>{button(tree,'Xác nhận OTP').props.onPress();});
  expect(done).toHaveBeenCalledWith({kind:'authenticated'});
});

test('expired OTP disables input and requires returning to login',async()=>{
  const verify=jest.fn(),resend=jest.fn(),back=jest.fn();const tree=await screen({challenge:{...challenge,expiresIn:2},verifyDeviceOtpFn:verify,resendDeviceOtpFn:resend,onBack:back});
  await act(async()=>jest.advanceTimersByTime(3000));
  expect(otp(tree).props.editable).toBe(false);expect(tree.root.findAllByType(Button).map(node=>node.props.label)).toEqual(['Quay lại đăng nhập']);
  act(()=>button(tree,'Quay lại đăng nhập').props.onPress());expect(back).toHaveBeenCalledTimes(1);expect(verify).not.toHaveBeenCalled();expect(resend).not.toHaveBeenCalled();
});

test('successful resend clears prior input and enforces its cooldown',async()=>{
  const resend=jest.fn(async()=>({resent:true,expiresIn:300}));const tree=await screen({resendDeviceOtpFn:resend});
  await act(async()=>{otp(tree).props.onChangeText('123456');});
  await act(async()=>{button(tree,'Gửi lại mã OTP').props.onPress();});
  expect(resend).toHaveBeenCalledWith(challenge.token);expect(otp(tree).props.value).toBe('');expect(button(tree,'Gửi lại mã (60s)').props.disabled).toBe(true);
  await act(async()=>jest.advanceTimersByTime(60000));
  expect(button(tree,'Gửi lại mã OTP').props.disabled).toBe(false);expect(resend).toHaveBeenCalledTimes(1);
});

test('leaving an OTP screen ignores a late completion',async()=>{
  let resolve!:()=>void;const done=jest.fn();const verify=jest.fn(()=>new Promise<any>(finish=>{resolve=()=>finish({accessToken:'fixture-access'});}));
  const tree=await screen({verifyDeviceOtpFn:verify,onComplete:done});
  await act(async()=>{otp(tree).props.onChangeText('123456');});
  act(()=>button(tree,'Xác nhận OTP').props.onPress());
  act(()=>{tree.unmount();trees.splice(trees.indexOf(tree),1);});
  await act(async()=>resolve());expect(done).not.toHaveBeenCalled();
});
