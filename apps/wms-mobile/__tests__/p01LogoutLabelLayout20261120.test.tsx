/** Renderer/Inter metric contracts, not Android layout or Oppo pixel proof.
 * Font-scale inputs exercise the current locked-scale policy, not enlarged text.
 */
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {StyleSheet,Text as NativeText,ActivityIndicator} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {SessionConfirmationScreen} from '../src/features/auth/SessionConfirmationScreen';
import {Button} from '../src/ui/Button';
import {Box} from '../src/ui/Box';
import {clearSession,setSession} from '../src/auth/session';
import {createMemoryBackend,createStorage,setAppStorageForTesting} from '../src/storage/storage';
import type {CurrentUser} from '../src/services/wms/types';

let mockWidth=390,mockFontScale=1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions',()=>({__esModule:true,default:()=>({width:mockWidth,height:900,scale:3,fontScale:mockFontScale})}));
const {createCanvas,GlobalFonts}=require('@napi-rs/canvas');
const path=require('path');
GlobalFonts.registerFromPath(path.resolve(__dirname,'../android/app/src/main/res/font/inter_bold.ttf'),'LogoutLayoutBold');
GlobalFonts.registerFromPath(path.resolve(__dirname,'../android/app/src/main/res/font/inter_semibold.ttf'),'LogoutLayoutSemibold');
const metrics=createCanvas(2,2).getContext('2d');
const uid='49000000-0000-4000-8000-000000000001',family='49000000-0000-4000-8000-000000000002',warehouse='49000000-0000-4000-8000-000000000003';
const user:CurrentUser={id:uid,auth_session_id:family,name:'QA layout',active_warehouse_id:warehouse,warehouse_context:{status:'READY'},available_warehouses:[{warehouse_id:warehouse,status:'ACTIVE',name:'Kho QA'}],permissions:['inventory.view']};
let tree:Renderer.ReactTestRenderer|undefined;
let settle:(()=>void)|undefined;
let settleUser:(()=>void)|undefined;
beforeEach(()=>{setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();setSession({accessToken:'offline-fixture',userId:uid,authSessionId:family,activeWarehouseId:warehouse});});
afterEach(async()=>{await act(async()=>{tree?.unmount();settle?.();settleUser?.();});tree=undefined;settle=undefined;settleUser=undefined;clearSession();});
async function mount(pendingUser=false){
 const pending=new Promise<void>(resolve=>{settle=resolve;});const logout=jest.fn(()=>pending),start=jest.fn(),continued=jest.fn(),loggedOut=jest.fn();
 const userRead=new Promise<CurrentUser>(resolve=>{settleUser=()=>resolve(user);});
 const fetchUser=jest.fn(()=>pendingUser?userRead:Promise.resolve(user));
 await act(async()=>{tree=Renderer.create(<SafeAreaProvider><ThemeProvider><SessionConfirmationScreen
   restoring={pendingUser} fetchUser={fetchUser} fetchShift={async()=>null} fetchWarehouses={async()=>({items:[{id:warehouse,name:'Kho QA',status:'ACTIVE'}]})}
   logoutFn={logout} startShift={start} onContinue={continued} onLoggedOut={loggedOut}/></ThemeProvider></SafeAreaProvider>);});
 return {logout,start,continued,loggedOut,fetchUser};
}
const logoutButton=()=>tree!.root.findAllByType(Button).find(n=>n.props.accessibilityLabel==='Đăng xuất')!;
function host(button=logoutButton()){return button.find(n=>typeof n.type==='string'&&typeof n.props.onClick==='function');}
function click(button=logoutButton()){host(button).props.onClick({nativeEvent:{},currentTarget:1,target:1,stopPropagation:jest.fn()});}
function boundedLabel(button:Renderer.ReactTestInstance,label:string){
 const text=button.findAllByType(NativeText).find(n=>n.props.children===label)!;
 expect(text).toBeDefined();
 const textStyle=StyleSheet.flatten(text.props.style),buttonStyle=StyleSheet.flatten(host(button).props.style);
 expect(textStyle).toMatchObject({flexShrink:1,minWidth:0,textAlign:'center'});
 expect(buttonStyle.maxWidth).toBe('100%');
 expect(buttonStyle.height).toBeUndefined();expect(buttonStyle.maxHeight).toBeUndefined();
 expect(textStyle.width).toBeUndefined();expect(textStyle.height).toBeUndefined();
 expect(text.props.allowFontScaling).toBe(false);
 return {text,textStyle,buttonStyle};
}
function measureCaption(label:string,fontSize:number,fontWeight:string){
 metrics.font=`${fontWeight} ${fontSize}px ${fontWeight==='700'?'LogoutLayoutBold':'LogoutLayoutSemibold'}`;
 return metrics.measureText(label);
}
function assertCompleteLabel(label:string){
 const button=logoutButton();expect(button).toBeDefined();
 const {text,textStyle,buttonStyle}=boundedLabel(button,label);
 expect(text.props.numberOfLines).toBe(1);expect(text.props.adjustsFontSizeToFit).toBe(true);expect(text.props.minimumFontScale).toBe(0.9);
 const card=StyleSheet.flatten(tree!.root.findByType(Box).props.style);
 const inner=mockWidth-2*(card.marginHorizontal??0)-2*(card.paddingHorizontal??0)-2*(card.borderWidth??0)-2*(buttonStyle.paddingHorizontal??0)-2*(buttonStyle.borderWidth??0);
 const measured=measureCaption(label,textStyle.fontSize,textStyle.fontWeight);
 // The idle icon has an explicit size. Native spinner width is not measured
 // by this renderer, so busy checks cover caption metrics only, not row layout.
 const iconWidth=button.props.loading?0:button.props.leading.props.size;
 expect(measured.width).toBeLessThan(inner-iconWidth-(iconWidth?buttonStyle.gap??0:0));
 expect(measured.actualBoundingBoxAscent+measured.actualBoundingBoxDescent).toBeLessThanOrEqual(textStyle.lineHeight);
}

const narrowCases=[[360,1],[360,1.3],[360,1.5],[390,1],[390,1.3],[390,1.5]];

test.each(narrowCases)('main logout preserves Inter caption metrics and fitting at %idp/system fontScale%s (scaling locked)',async(width,fontScale)=>{
 mockWidth=width;mockFontScale=fontScale;const api=await mount();assertCompleteLabel('Đăng xuất');
 expect(api.logout).not.toHaveBeenCalled();expect(api.start).not.toHaveBeenCalled();expect(api.continued).not.toHaveBeenCalled();
 await act(async()=>click());assertCompleteLabel('Đang đăng xuất');expect(api.logout).toHaveBeenCalledTimes(1);expect(api.loggedOut).toHaveBeenCalledTimes(1);
 expect(host().props.accessibilityState).toEqual({disabled:true,busy:true});expect(logoutButton().findAllByType(ActivityIndicator)).toHaveLength(1);
 await act(async()=>{click();click();});expect(api.logout).toHaveBeenCalledTimes(1);expect(api.start).not.toHaveBeenCalled();
});

test.each(narrowCases)('pending restore uses the default bounded logout label at %idp/system fontScale%s (scaling locked)',async(width,fontScale)=>{
 mockWidth=width;mockFontScale=fontScale;const api=await mount(true);
 const branch=tree!.root.findAllByProps({testID:'P01.session.restore-loading'})[0];
 expect(branch).toBeDefined();
 const button=branch.findByType(Button);
 const {text,textStyle,buttonStyle}=boundedLabel(button,'Đăng xuất');
 expect(text.props.numberOfLines).toBeUndefined();expect(text.props.adjustsFontSizeToFit).toBeUndefined();
 expect(textStyle.fontSize).toBe(14);expect(textStyle.lineHeight).toBe(20);
 const restoringStyle=StyleSheet.flatten(branch.props.style);
 const available=width-2*restoringStyle.padding-2*buttonStyle.paddingHorizontal-2*buttonStyle.borderWidth;
 const measured=measureCaption('Đăng xuất',textStyle.fontSize,textStyle.fontWeight);
 // Available parent capacity, not an assertion about intrinsic native width.
 expect(measured.width).toBeLessThan(available);
 expect(measured.actualBoundingBoxAscent+measured.actualBoundingBoxDescent).toBeLessThanOrEqual(textStyle.lineHeight);
 expect(api.fetchUser).toHaveBeenCalledTimes(1);
 expect(api.logout).not.toHaveBeenCalled();expect(api.start).not.toHaveBeenCalled();expect(api.continued).not.toHaveBeenCalled();
 await act(async()=>click(button));
 boundedLabel(button,'Đăng xuất');
 expect(host(button).props.accessibilityLabel).toBe('Đăng xuất');
 expect(host(button).props.accessibilityState).toEqual({disabled:true,busy:true});
 expect(button.findAllByType(ActivityIndicator)).toHaveLength(1);
 await act(async()=>{click(button);click(button);});
 expect(api.logout).toHaveBeenCalledTimes(1);expect(api.start).not.toHaveBeenCalled();expect(api.continued).not.toHaveBeenCalled();
});

test('fitting a scoped action label does not force the unrelated default Button into a single-line policy',async()=>{
 await act(async()=>{tree=Renderer.create(<ThemeProvider><Button label="Nhãn mặc định có thể nhiều dòng" onPress={jest.fn()}/></ThemeProvider>);});
 expect(tree!.root.findByType(NativeText).props.numberOfLines).toBeUndefined();
});
