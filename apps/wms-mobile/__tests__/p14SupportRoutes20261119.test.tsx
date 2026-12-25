jest.mock('../src/auth/session',()=>{const real=jest.requireActual('../src/auth/session');return{...real,hydrateSession:jest.fn(async()=>real.getSession())};});
jest.mock('../src/auth/tokenRefresh',()=>({...jest.requireActual('../src/auth/tokenRefresh'),recoverAfterRestart:()=>({outcome:'clean'})}));
jest.mock('../src/auth/useForegroundSessionCheck',()=>({useForegroundSessionCheck:()=>{}}));
jest.mock('../src/features/home/HomeScreen',()=>({HomeScreen:()=>null}));
jest.mock('../src/features/profile/ProfileScreen',()=>({ProfileScreen:()=>null}));
jest.mock('../src/features/auth/LoginScreen',()=>({LoginScreen:()=>null}));
jest.mock('../src/features/auth/SessionConfirmationScreen',()=>({SessionConfirmationScreen:()=>null}));
jest.mock('../src/features/auth/ForgotPasswordFlow',()=>({ForgotPasswordFlow:()=>null}));
jest.mock('../src/config/p14Release',()=>({...jest.requireActual('../src/config/p14Release'),p14DevEnabled:jest.fn(()=>true)}));
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {AppShell} from '../src/app/AppShell';
import {LoginScreen} from '../src/features/auth/LoginScreen';
import {SessionConfirmationScreen} from '../src/features/auth/SessionConfirmationScreen';
import {ProfileScreen} from '../src/features/profile/ProfileScreen';
import {ForgotPasswordFlow} from '../src/features/auth/ForgotPasswordFlow';
import {AccountRecoverySupportFlow} from '../src/features/auth/AccountRecoverySupportFlow';
import {Button} from '../src/ui/Button';
import {BottomNav} from '../src/ui/BottomNav';
import {clearSession,setSession,getSession} from '../src/auth/session';
import {createMemoryBackend,createStorage,setAppStorageForTesting} from '../src/storage/storage';
import {setTierCheckForTesting} from '../src/services/wms/tierCheck';
import {resetShiftState} from '../src/shift/shiftState';
import {p14DevEnabled} from '../src/config/p14Release';
import {context,id} from './fixtures/p08Mock';
import * as profileNavigation from '../src/features/profile/profileNavigation';
let tree:Renderer.ReactTestRenderer|undefined;
const storage=()=>createStorage(createMemoryBackend());
let memory:ReturnType<typeof storage>;
const marker='{"original":"UNIT-PENDING-UNKNOWN","key":"UNCHANGED"}';
const entry=()=>tree!.root.findAllByType(Button).find(n=>n.props.label==='Hỗ trợ truy cập');
async function mount(authenticated=false){
  if(authenticated)setSession(context().session!);
  await act(async()=>{tree=Renderer.create(<AppProviders><AppShell/></AppProviders>);});
  if(authenticated)await act(async()=>{
    const p=tree!.root.findByType(SessionConfirmationScreen).props;p.onIdentityResolved(context().user);
    p.onContinue({shift_id:id(8),actor_id:id(1),auth_session_id:id(2),warehouse_id:id(3),status:'ACTIVE',version:1,started_at:'2026-11-19T00:00:00Z',ended_at:null,preview_ready:true} as any);
  });
}
async function profile(){await act(async()=>tree!.root.findAllByType(BottomNav).at(-1)!.props.onSelect('profile'));}
beforeEach(()=>{memory=storage();setAppStorageForTesting(memory);clearSession();resetShiftState();jest.mocked(p14DevEnabled).mockReturnValue(true);setTierCheckForTesting({status:'matched',expected:'dev-test',reported:'dev-test'});memory.setString('p14-unit-protected-original',marker);});
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;clearSession();expect(memory.getString('p14-unit-protected-original')).toBe(marker);jest.restoreAllMocks();});

test('DEV public forgot-password entry uses email OTP owner rather than support, without auth change or automatic API',async()=>{
  await mount();await act(async()=>tree!.root.findByType(LoginScreen).props.onForgotPassword());
  expect(tree!.root.findAllByType(AccountRecoverySupportFlow)).toHaveLength(0);
  expect(tree!.root.findAllByType(ForgotPasswordFlow)).toHaveLength(1);expect(getSession()).toBeUndefined();
  expect(global.fetch).not.toHaveBeenCalled();
});
test('outside DEV support configuration the same email OTP owner is preserved',async()=>{
  jest.mocked(p14DevEnabled).mockReturnValue(false);await mount();await act(async()=>tree!.root.findByType(LoginScreen).props.onForgotPassword());
  expect(tree!.root.findAllByType(ForgotPasswordFlow)).toHaveLength(1);expect(tree!.root.findAllByType(AccountRecoverySupportFlow)).toHaveLength(0);
});
test('Profile does not add support access outside the real Web layout, and keeps the same pending family',async()=>{
  await mount(true);const before=JSON.stringify(getSession());await profile();
  expect(entry()).toBeUndefined();expect(tree!.root.findAllByType(ProfileScreen)).toHaveLength(1);
  expect(tree!.root.findAllByType(AccountRecoverySupportFlow)).toHaveLength(0);
  expect(JSON.stringify(getSession())).toBe(before);expect(memory.getString('p14-unit-protected-original')).toBe(marker);
});

test('Profile editor and security panels keep their existing routes without an extra support action',async()=>{
  await mount(true);await profile();const panel=tree!.root.findByType(ProfileScreen).props.onPanelChange;
  await act(async()=>panel('S02'));expect(entry()).toBeUndefined();
  await act(async()=>panel('dependency'));expect(entry()).toBeUndefined();
  await act(async()=>panel('S01'));expect(entry()).toBeUndefined();
});

test('old Profile footer cannot navigate a replacement login family',async()=>{
  await mount(true);await profile();const oldFooter=tree!.root.findAllByType(BottomNav).at(-1)!.props.onSelect;
  await act(async()=>setSession({...getSession()!,authSessionId:id(99)}));
  await act(async()=>oldFooter('history'));
  expect(tree!.root.findAllByType(SessionConfirmationScreen)).toHaveLength(1);
  expect(tree!.root.findAllByType(AccountRecoverySupportFlow)).toHaveLength(0);
  expect(getSession()!.authSessionId).toBe(id(99));
});

test('a deferred Profile tab exit stays bound to its original family after a new family is admitted',async()=>{
  await mount(true);await profile();let confirm!:(()=>void);
  jest.spyOn(profileNavigation,'requestProfileNavigation').mockImplementation(proceed=>{confirm=proceed;return true;});
  await act(async()=>tree!.root.findAllByType(BottomNav).at(-1)!.props.onSelect('history'));expect(typeof confirm).toBe('function');
  await act(async()=>setSession({...getSession()!,authSessionId:id(99)}));
  await act(async()=>{
    const p=tree!.root.findByType(SessionConfirmationScreen).props;
    p.onIdentityResolved({...context().user!,auth_session_id:id(99)});
    p.onContinue({shift_id:id(98),actor_id:id(1),auth_session_id:id(99),warehouse_id:id(3),status:'ACTIVE',version:1,started_at:'2026-11-19T00:00:00Z',ended_at:null,preview_ready:true} as any);
  });
  const currentTab=tree!.root.findAllByType(BottomNav).at(-1)!.props.activeKey;
  await act(async()=>confirm());expect(tree!.root.findAllByType(BottomNav).at(-1)!.props.activeKey).toBe(currentTab);
  expect(tree!.root.findAllByType(AccountRecoverySupportFlow)).toHaveLength(0);
});
