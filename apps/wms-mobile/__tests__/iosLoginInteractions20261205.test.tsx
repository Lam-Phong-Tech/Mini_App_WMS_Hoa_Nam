import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {Platform,TextInput,StyleSheet} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {ForgotPasswordLink} from '../src/features/auth/ForgotPasswordLink';
import {LoginScreen} from '../src/features/auth/LoginScreen';
// Resolve RN's lazy native component before per-test focus timing starts.
const NativeInput=TextInput;
const os=Object.getOwnPropertyDescriptor(Platform,'OS');
const version=Object.getOwnPropertyDescriptor(Platform,'Version');
const setOs=(value:string)=>Object.defineProperty(Platform,'OS',{configurable:true,value});
afterAll(()=>{if(os)Object.defineProperty(Platform,'OS',os);});
afterEach(()=>{if(version)Object.defineProperty(Platform,'Version',version);jest.restoreAllMocks();});
async function mount(element:React.ReactElement){let tree!:Renderer.ReactTestRenderer;await act(async()=>{tree=Renderer.create(<SafeAreaProvider><ThemeProvider>{element}</ThemeProvider></SafeAreaProvider>);});return tree;}
beforeAll(async()=>{
 // Resolve cold, lazily transformed RN/SVG components before the timed focus
 // assertions. On a slow cloud disk this dependency setup exceeded5s, while
 // the same unchanged tests passed in CI. Keep focus tests at their5s budget.
 setOs('ios');const login=jest.fn(async()=>{throw Error('Fixture warmup never authenticates');});
 const tree=await mount(<LoginScreen loginFn={login}/>);
 expect(login).not.toHaveBeenCalled();act(()=>tree.unmount());
},30000);
test('forgot-password navigation belongs to text; the blank row has no handler',async()=>{
 const onPress=jest.fn();const tree=await mount(<ForgotPasswordLink onPress={onPress}/>);
 const row=tree.root.findAll(n=>n.props.testID==='P01.forgot.row').at(-1)!;
 expect(row.props.onPress).toBeUndefined();
 const text=tree.root.findAll(n=>n.props.testID==='P01.forgot.label'&&typeof n.props.onPress==='function').at(-1)!;
 act(()=>text.props.onPress());expect(onPress).toHaveBeenCalledTimes(1);
 act(()=>tree.unmount());
});
test('forgot-password text cannot navigate during a locked login',async()=>{
 const onPress=jest.fn();const tree=await mount(<ForgotPasswordLink onPress={onPress} disabled/>);
 const labels=tree.root.findAll(n=>n.props.testID==='P01.forgot.label');
 expect(labels.every(n=>n.props.onPress===undefined)).toBe(true);expect(onPress).not.toHaveBeenCalled();act(()=>tree.unmount());
});
test('four iOS password focus events keep the same field without manual reveal scroll or auth submission',async()=>{
 setOs('ios');const login=jest.fn(async()=>{throw Error('Unexpected authentication submission');});
 const tree=await mount(<LoginScreen loginFn={login}/>);
 const raf=jest.spyOn(global,'requestAnimationFrame');raf.mockClear();
 const original=tree.root.findAllByType(NativeInput)[1];
 for(let i=0;i<4;i++){
  await act(async()=>{original.props.onFocus?.({nativeEvent:{target:42}});});
  expect(tree.root.findAllByType(NativeInput)[1]).toBe(original);
 }
 expect(raf).not.toHaveBeenCalled();expect(login).not.toHaveBeenCalled();act(()=>tree.unmount());
});

test('iOS focus ring keeps its clipped native container present before and after focus',async()=>{
 setOs('ios');const tree=await mount(<LoginScreen/>);
 const input=tree.root.findAllByType(NativeInput)[1];
 const field=()=>{
  let node:Renderer.ReactTestInstance|null=input.parent;
  while(node){const style=StyleSheet.flatten(node.props.style);if(style?.overflow==='hidden')return style;node=node.parent;}
  throw new Error('Native input frame missing');
 };
 const before=field();expect(before.outlineWidth).toBeGreaterThan(0);expect(before.outlineColor).toBe('transparent');
 await act(async()=>{input.props.onFocus?.({nativeEvent:{target:42}});});
 const after=field();expect(after.outlineWidth).toBe(before.outlineWidth);expect(after.outlineColor).not.toBe('transparent');
 await act(async()=>{input.props.onBlur?.({nativeEvent:{target:42}});});
 expect(field().outlineWidth).toBe(before.outlineWidth);act(()=>tree.unmount());
});

test.each([['18.7.12',8],['26.5',0]])('iOS %s uses its own placeholder metrics while retaining the full native field frame',async(iosVersion,bottom)=>{
 setOs('ios');Object.defineProperty(Platform,'Version',{configurable:true,value:iosVersion});
 const tree=await mount(<LoginScreen/>);
 const fields=tree.root.findAllByType(NativeInput);
 for(const input of fields){const style=StyleSheet.flatten(input.props.style);expect(style.height).toBe('100%');expect(style.paddingBottom??style.paddingVertical??0).toBe(bottom);}
 act(()=>tree.unmount());
});
