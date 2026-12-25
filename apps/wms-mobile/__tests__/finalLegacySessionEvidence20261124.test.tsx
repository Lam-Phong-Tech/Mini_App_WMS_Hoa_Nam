import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {P23SessionDetail,P23SessionCard} from '../src/features/history/P23Presentation';
import {id} from './fixtures/p09Mock';
import {p23CountsFixture} from './fixtures/p23V3';
import {useP23CurrentActorReference} from '../src/features/history/useP23CurrentActorReference';
import {clearSession,setSession} from '../src/auth/session';
import {context,deferred} from './fixtures/p09Mock';
import {createMemoryBackend,createStorage,setAppStorageForTesting} from '../src/storage/storage';
import {Text} from '../src/ui/Text';

const content=(n:any):string=>n==null?'':typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(content).join(''):content(n.children);
function fixture():any{
 const counts={...p23CountsFixture(),total:3,duplicate:1,other:2,explicitRejected:1,statusTotals:{RESOLVED:1,REJECTED:1,DUPLICATE:1},countStatus:'AVAILABLE_RETAINED_EVENTS'};
 return {batch:{id:id(6),number:null,sourceType:'INBOUND',status:null,createdAt:'2026-11-24T01:00:00Z',startedAt:null,endedAt:null,counts},
  latestEvent:{id:id(7),occurredAt:'2026-11-24T02:03:04Z',actor:null,rawCode:null,reason:null,serial:null,sku:null,status:'RESOLVED',issuedQuantity:null},latestEventStatus:'AVAILABLE_RETAINED_EVENTS',
  events:[{id:'SCAN:'+id(7),eventId:id(7),action:'SCAN',status:'RESOLVED',time:'2026-11-24T02:03:04Z'}],hasMore:false,nextCursor:null};
}
let tree:Renderer.ReactTestRenderer|undefined;
beforeEach(()=>{setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();setSession(context().session!);});
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;clearSession();});
async function mount(data:any,extra:any={}){await act(async()=>{tree=Renderer.create(<ThemeProvider><P23SessionDetail data={data} onRead={()=>{}} {...extra}/></ThemeProvider>);});}

test('legacy recorded time is visible in the main event with its own label, never becomes scanned/start/end time',async()=>{
 const data=fixture(),before=JSON.stringify(data);await mount(data);
 const text=content(tree!.toJSON());
 expect(text).toContain('Ghi nhận gần nhất: 24/11/2026 09:03:04');
 expect(content(tree!.root.findByProps({testID:'P23.detail.event-time.SCAN:'+id(7)}).children)).toContain('Ghi nhận 09:03:04');
 expect(text).not.toContain('Giờ quét 09:03:04');expect(JSON.stringify(data)).toBe(before);
});

test('legacy retained events are counted as recorded attempts; RESOLVED is never a unique valid code or posted quantity',async()=>{
 const data=fixture();await mount(data);
 expect(content(tree!.root.findByProps({testID:'P23.detail.metric.total'}).children)).toContain('3Lượt đã ghi nhận');
 expect(content(tree!.root.findByProps({testID:'P23.detail.metric.valid'}).children)).toContain('—Mã hợp lệ');
 expect(content(tree!.root.findByProps({testID:'P23.detail.metric.duplicate'}).children)).toContain('1Lượt trùng');
 expect(content(tree!.toJSON())).not.toContain('Đã ghi sổ');expect(data.batch.counts.accepted).toBe(0);
});

test('missing or partial count provenance stays unknown even with a zero value',async()=>{
 const data=fixture();data.batch.counts={...data.batch.counts,total:0,duplicate:0,countStatus:'SOURCE_UNAVAILABLE'};await mount(data);
 expect(content(tree!.root.findByProps({testID:'P23.detail.metric.total'}).children)).toContain('—Lượt đã ghi nhận');
});

test('legacy list reports recorded attempts without substituting them for unique valid codes',async()=>{
 const data=fixture();await act(async()=>{tree=Renderer.create(<ThemeProvider><P23SessionCard row={data.batch} onOpen={()=>{}}/></ThemeProvider>);});
 const text=content(tree!.toJSON());expect(text).toContain('Lượt đã ghi nhận 3 · Trùng 1');expect(text).not.toContain('Mã hợp lệ 3');
});

test('a qualified current directory reference belongs to the exact latest event and cannot masquerade as a historical scanner snapshot',async()=>{
 const data=fixture();data.latestEvent.actorReference={userId:id(2),source:'PERSISTED_EVENT_ACTOR'};
 const ref={eventId:id(7),userId:id(2),name:'Tên người ghi nhận hiện tại',source:'CURRENT_DIRECTORY_FOR_PERSISTED_EVENT_ACTOR'};
 await mount(data,{latestActorReference:ref});const text=content(tree!.root.findByProps({testID:'P23.detail.people'}).children);
 expect(text).toContain(ref.name);expect(text).toContain('Người ghi nhận gần nhất');expect(text).toContain('tên hiện tại');
 await act(async()=>tree!.update(<ThemeProvider><P23SessionDetail data={data} onRead={()=>{}} {...{latestActorReference:{...ref,eventId:id(99)}} as any}/></ThemeProvider>));
 expect(content(tree!.root.findByProps({testID:'P23.detail.people'}).children)).not.toContain(ref.name);
});

function Probe({api,data,owner}:{api:any;data:any;owner:string}){
 const {reference:value}=useP23CurrentActorReference(api,data,owner);
 return <Text>{data?.batch.id??'list'}|{value?.name??'no-reference'}</Text>;
}

test('optional directory lookup cannot return an old event label after changing the selected detail',async()=>{
 const first=fixture(),second=fixture();first.latestEvent.actorReference={userId:id(55),source:'PERSISTED_EVENT_ACTOR'};
 second.batch.id=id(66);second.latestEvent={...second.latestEvent,id:id(77),actorReference:{userId:id(56),source:'PERSISTED_EVENT_ACTOR'}};
 const one=deferred(),two=deferred(),api={currentEventActorReference:jest.fn().mockReturnValueOnce(one.promise).mockReturnValueOnce(two.promise)};
 await act(async()=>{tree=Renderer.create(<Probe api={api} data={first} owner="owner1"/>);});
 await act(async()=>tree!.update(<Probe api={api} data={second} owner="owner1"/>));
 await act(async()=>one.resolve({name:'OLD_EVENT_NAME'}));expect(content(tree!.toJSON())).not.toContain('OLD_EVENT_NAME');
 await act(async()=>two.resolve({name:'CURRENT_EVENT_NAME'}));expect(content(tree!.toJSON())).toContain('CURRENT_EVENT_NAME');
 expect(api.currentEventActorReference).toHaveBeenCalledTimes(2);
});

test('directory failure preserves the verified session, and a list or v4 detail performs no directory crawl',async()=>{
 const data=fixture();data.latestEvent.actorReference={userId:id(55),source:'PERSISTED_EVENT_ACTOR'};
 const api={currentEventActorReference:jest.fn().mockRejectedValue(new Error('offline'))};
 await act(async()=>{tree=Renderer.create(<Probe api={api} data={data} owner="owner1"/>);});
 expect(content(tree!.toJSON())).toContain(data.batch.id+'|no-reference');
 await act(async()=>tree!.update(<Probe api={api} data={undefined} owner="owner1"/>));
 await act(async()=>tree!.update(<Probe api={api} data={{...data,evidence:{}}} owner="owner1"/>));
 expect(api.currentEventActorReference).toHaveBeenCalledTimes(1);
});

test('a current creator reference is visibly qualified and never fills the scanner field',async()=>{
 const data=fixture();data.batch.creatorReference={userId:id(55),source:'PERSISTED_BATCH_CREATOR'};
 const creator={sessionId:data.batch.id,userId:id(55),name:'Tên người tạo hiện tại',source:'CURRENT_DIRECTORY_FOR_PERSISTED_BATCH_CREATOR'};
 await mount(data,{latestCreatorReference:creator});
 expect(content(tree!.root.findByProps({testID:'P23.detail.creator-reference'}).children)).toContain('Người tạo phiên: '+creator.name+' (tên hiện tại)');
 expect(content(tree!.root.findByProps({testID:'P23.detail.scanners'}).children)).toBe('Chưa ghi nhận người quét');
});
