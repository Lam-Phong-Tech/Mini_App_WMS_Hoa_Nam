import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {AppState,PermissionsAndroid,Platform} from 'react-native';
import {Camera} from 'react-native-camera-kit';
import {AppProviders} from '../src/app/App';
import {LookupScanScreen} from '../src/features/lookup/LookupScanScreen';
import {lookupScanJournal,lookupScanScope,type LookupScanIntent} from '../src/features/lookup/lookupScanJournal';
import {lookupScanObservation} from '../src/scanner/lookupObservation';
import {createLookupScanService} from '../src/services/wms/lookupScan';
import {createStorage,createMemoryBackend,setAppStorageForTesting} from '../src/storage/storage';
import {clearSession,setSession} from '../src/auth/session';
import {setTierCheckForTesting,resetTierCheckForTesting} from '../src/services/wms/tierCheck';
import {Button} from '../src/ui/Button';
import {context,id} from './fixtures/p09Mock';

let tree:Renderer.ReactTestRenderer|undefined;
const originalState=AppState.currentState;
const onRecorded=jest.fn(),onBack=jest.fn();
const time=Date.parse('2026-11-29T09:00:00Z');
const observation=lookupScanObservation(time,'CAMERA',false,time+2000,'qr');
const button=(name:string)=>tree!.root.findAllByType(Button).find(n=>n.props.label===name)!;
const flat=(n:any):string=>typeof n==='string'?n:Array.isArray(n)?n.map(flat).join(''):n?.children?flat(n.children):'';
function success(row:LookupScanIntent){return {status:201,data:{success:true,meta:{contract:'mini-app-lookup-scan-v1',revision:'lookup-scan-record-r1',request_id:row.requestId},data:{
 receipt:{state:'SUCCEEDED',request_id:row.requestId,session_id:row.body.session_id,event_id:id(6),warehouse_id:row.scope.warehouseId,version:1,recorded_at:'2026-11-29T09:00:04Z',error_code:null,retry_policy:'CHECK_ONLY',stock_effect:'NONE'},
 target:{kind:'SKU',id:id(8),sku_id:id(8),read_target:{method:'GET',url:'/api/v1/mini-app/catalog/skus/'+id(8),requiredQuery:{warehouse_id:row.scope.warehouseId}}},
}}};}
beforeEach(()=>{
 jest.clearAllMocks();jest.replaceProperty(Platform,'OS','android');AppState.currentState='active';
 jest.spyOn(PermissionsAndroid,'check').mockResolvedValue(true);
 setAppStorageForTesting(createStorage(createMemoryBackend()));setSession(context().session!);setTierCheckForTesting({status:'matched',expected:'dev-test'});
});
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;clearSession();resetTierCheckForTesting();jest.restoreAllMocks();AppState.currentState=originalState;});
test('a real camera callback leaves camera during save and opens exact target only after matched receipt',async()=>{
 const journal=lookupScanJournal(lookupScanScope());let finish!:(r:any)=>void;
 const request=jest.fn(()=>new Promise(resolve=>{finish=resolve;}));
 const service=createLookupScanService({client:{request} as any,preflight:async()=>{}});
 await act(async()=>{tree=Renderer.create(<AppProviders><LookupScanScreen journal={journal} service={service} onBack={onBack} onRecorded={onRecorded}/></AppProviders>);});
 const read=tree!.root.findByType(Camera).props.onReadCode;
 await act(async()=>{read({nativeEvent:{codeStringValue:'D033924',codeFormat:'qr'}});read({nativeEvent:{codeStringValue:'D033924',codeFormat:'qr'}});});
 expect(request).toHaveBeenCalledTimes(1);expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
 expect(flat(tree!.toJSON())).toContain('Đang lưu phiên tra cứu');expect(onRecorded).not.toHaveBeenCalled();
 const row=journal.load()!;await act(async()=>finish(success(row)));
 expect(onRecorded).toHaveBeenCalledTimes(1);expect(onRecorded.mock.calls[0][0].result.target.id).toBe(id(8));
 expect(onRecorded.mock.calls[0][0].intent.requestId).toBe(row.requestId);
});
test('a restored uncertain intent offers GET check only, with no automatic POST or replacement camera',async()=>{
 const journal=lookupScanJournal(lookupScanScope());const row=journal.prepare('D033924',observation);journal.phase(row.requestId,'UNKNOWN');
 const request=jest.fn().mockResolvedValue(success(row));const service=createLookupScanService({client:{request} as any,preflight:async()=>{}});
 await act(async()=>{tree=Renderer.create(<AppProviders><LookupScanScreen journal={journal} service={service} onBack={onBack} onRecorded={onRecorded}/></AppProviders>);});
 expect(request).not.toHaveBeenCalled();expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
 expect(button('Kiểm tra kết quả')).toBeDefined();expect(button('Lưu lượt quét')).toBeUndefined();
 await act(async()=>button('Kiểm tra kết quả').props.onPress());
 expect(request).toHaveBeenCalledTimes(1);expect(request.mock.calls[0][0].method).toBe('GET');expect(onRecorded).toHaveBeenCalledTimes(1);
});
test('failed preflight remains a same-key save, never announces success',async()=>{
 const journal=lookupScanJournal(lookupScanScope());const request=jest.fn();
 const service=createLookupScanService({client:{request} as any,preflight:async()=>{throw Error('Health chưa truy cập được');}});
 await act(async()=>{tree=Renderer.create(<AppProviders><LookupScanScreen journal={journal} service={service} onBack={onBack} onRecorded={onRecorded}/></AppProviders>);});
 await act(async()=>tree!.root.findByType(Camera).props.onReadCode({nativeEvent:{codeStringValue:'D033924',codeFormat:'qr'}}));
 expect(request).not.toHaveBeenCalled();expect(onRecorded).not.toHaveBeenCalled();expect(button('Lưu lượt quét')).toBeDefined();
 const key=journal.load()!.requestId;await act(async()=>button('Lưu lượt quét').props.onPress());expect(journal.load()!.requestId).toBe(key);
});
test('only an explicit defer opens a new camera, while its old unknown request remains intact',async()=>{
 const journal=lookupScanJournal(lookupScanScope());const old=journal.prepare('PENDING-ORIGINAL',observation);journal.phase(old.requestId,'UNKNOWN');
 const frozen=JSON.stringify(journal.get(old.requestId));const request=jest.fn().mockResolvedValue({status:200,data:{success:true,
  meta:{contract:'mini-app-lookup-scan-v1',revision:'lookup-scan-record-r1',request_id:id(4),owner_revision:'lookup-shift-owner-r2',intent_isolation_contract:'lookup-intent-isolation-v1'},
  data:{receipt:{state:'UNKNOWN',request_id:old.requestId,retry_policy:'CHECK_ONLY',stock_effect:'NONE'},target:null}}});
 const service=createLookupScanService({client:{request} as any,preflight:async()=>{}});
 await act(async()=>{tree=Renderer.create(<AppProviders><LookupScanScreen journal={journal} service={service} onBack={onBack} onRecorded={onRecorded}/></AppProviders>);});
 expect(tree!.root.findAllByType(Camera)).toHaveLength(0);expect(request).not.toHaveBeenCalled();
 expect(button('Giữ lượt chờ, quét mã khác')).toBeUndefined();
 await act(async()=>button('Kiểm tra kết quả').props.onPress());
 await act(async()=>button('Giữ lượt chờ, quét mã khác').props.onPress());
 expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
 await act(async()=>button('Tiếp tục đối soát lượt này').props.onPress());
 expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
 await act(async()=>button('Giữ lượt chờ, quét mã khác').props.onPress());
 await act(async()=>button('Giữ lượt chờ và quét mã khác').props.onPress());
 expect(tree!.root.findAllByType(Camera)).toHaveLength(1);
 expect(request).toHaveBeenCalledTimes(1);expect(request.mock.calls[0][0].method).toBe('GET');
 expect(JSON.stringify(journal.get(old.requestId))).toBe(frozen);expect(journal.pending()).toHaveLength(1);
});
