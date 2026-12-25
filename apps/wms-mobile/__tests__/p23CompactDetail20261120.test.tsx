import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {P23SessionDetail} from '../src/features/history/P23Presentation';
import {Text} from '../src/ui/Text';
import type {LinkedHistoryRead} from '../src/services/wms/linkedHistoryRead';
import type {P23V4Event,P23V4Evidence} from '../src/services/wms/p23V4Projection';

type Detail=Omit<Awaited<ReturnType<LinkedHistoryRead['session']>>,'events'>&{events:Array<P23V4Event&{id:string;action:string;time:string|null;serial?:string|null}>};
const id=(n:number)=>`49000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function fixture():Detail{
 const actor={userId:id(2),displayName:null,currentDirectoryName:'Người chọn thực',source:'component_issue_items.selected_by',displayNameStatus:'NOT_RECORDED'};
 const metric=(value:number|null,status:string,unit:string)=>({value,status,unit,source:'isolated-recorded-source'});
 const link:P23V4Evidence['primaryDocument']={kind:'COMPONENT_ISSUE',id:id(5),number:'CID-TEST-0049',status:'POSTED',version:1,warehouseId:id(6),readTarget:{method:'GET',path:'/api/v1/mini-app/warranty-component-issues/'+id(5),query:{warehouse_id:id(6)},ownerPermissionRechecked:true}};
 return {batch:{id:id(1),number:null,sourceType:'COMPONENT_ISSUE_DOCUMENT',status:null,createdAt:'2026-11-19T21:51:10+07:00',startedAt:null,endedAt:null,counts:{accepted:0,duplicate:0,explicitRejected:0,total:1}},evidence:{contract:'mini-app-p23-read-v4',summary:{verifiedValidCodes:metric(1,'VERIFIED_PERSISTED_RESULTS','UNIQUE_CODE'),duplicateAttempts:metric(0,'RECORDED_RESULTS','ATTEMPT'),explicitRejectedAttempts:metric(0,'RECORDED_RESULTS','ATTEMPT'),issuedComponentQuantity:metric(1,'VERIFIED_POSTED_LEDGER','COMPONENT_UNIT')},primaryDocument:link,relatedDocuments:[link],scanners:[actor],creator:{userId:id(3),displayName:null,currentDirectoryName:'Người tạo riêng'},scanActivity:{eventCount:1,firstScannedAt:'2026-11-19T21:51:09+07:00',lastScannedAt:'2026-11-19T21:51:09+07:00',status:'RECORDED_SCAN_EVENTS'},warehouse:{warehouseId:id(6),name:'Kho thực',code:null,nameStatus:'CURRENT_DIRECTORY_NOT_HISTORICAL_SNAPSHOT'},fieldSources:{}},events:[{id:'SCAN:'+id(4),eventId:id(4),activityId:'SCAN:'+id(4),sessionId:id(1),action:'SCAN',status:'VALID',time:'2026-11-19T21:51:10+07:00',createdAt:'2026-11-19T21:51:10+07:00',occurredAt:'2026-11-19T21:51:10+07:00',scannedAt:'2026-11-19T21:51:09+07:00',displayCode:null,codeType:null,quantity:1,actor,acceptanceStatus:'VERIFIED_VALID_CODE',fieldSources:{},relatedDocument:link}],latestEvent:null,latestEventStatus:'RECORDED',total:1,availableTotal:1,hasMore:false,nextCursor:null,nextPage:null,meta:{},timezone:'Asia/Ho_Chi_Minh'};
}
let tree:Renderer.ReactTestRenderer|undefined;
const text=(v:any):string=>v==null?'':typeof v==='string'||typeof v==='number'?String(v):Array.isArray(v)?v.map(text).join(''):text(v.children);
async function mount(data=fixture(),onRead=jest.fn()){await act(async()=>{tree=Renderer.create(<ThemeProvider><P23SessionDetail data={data} onRead={onRead}/></ThemeProvider>);});return {data,onRead};}
const tap=async(label:string)=>act(async()=>tree!.root.findAll(n=>n.props.accessibilityLabel===label&&typeof n.props.onPress==='function')[0].props.onPress());
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;});

test('compact initial view has real total/valid/duplicate metrics and hides technical UUID until explicitly expanded',async()=>{
 const data=fixture(),before=JSON.stringify(data);await mount(data);
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.total'}).children)).toBe('1Tổng lượt quét');
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.valid'}).children)).toBe('1Mã hợp lệ');
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.duplicate'}).children)).toBe('0Mã trùng');
 expect(tree!.root.findAllByProps({testID:'P23.session.id'})).toHaveLength(0);expect(text(tree!.toJSON())).not.toContain(id(1));
 await tap('Thông tin kỹ thuật phiên quét');expect(tree!.root.findByProps({testID:'P23.session.id'}).props.children).toBe(id(1));expect(JSON.stringify(data)).toBe(before);
});

test('recorded scan range is labelled as observed scans and never invents formal start/end or completion from POSTED',async()=>{
 const data=fixture();await mount(data);const content=text(tree!.toJSON());
 expect(content).toContain('Thời gian quét gốc chưa được ghi nhận');expect(content).toContain('19/11/2026 21:51:09');expect(content).not.toContain('Bắt đầu phiên');expect(content).not.toContain('Kết thúc phiên');
 expect(tree!.root.findByProps({testID:'P23.detail.session-status'}).findByType(Text).props.children).toBe('Đã ghi nhận lượt quét');
 expect(text(tree!.root.findByProps({testID:'P23.detail.related'}).children)).toContain('CID-TEST-0049');expect(text(tree!.root.findByProps({testID:'P23.detail.related'}).children)).toContain('Đã ghi sổ');expect(content).toContain('Kết quả chứng từ tách biệt trạng thái phiên');expect(content).not.toContain('Hoàn thành');expect(data.batch.status).toBeNull();expect(data.batch.startedAt).toBeNull();expect(data.batch.endedAt).toBeNull();
});

test('actor identity comes from recorded selector, creator remains separate, and a missing actor uses its own UID or honest absence',async()=>{
 const data=fixture();await mount(data);const people=text(tree!.root.findByProps({testID:'P23.detail.people'}).children);
 expect(people).toContain('Người chọn thực (tên hiện tại)');expect(people).toContain('Người tạo phiên');expect(people).toContain('Người tạo riêng (tên hiện tại)');
 data.evidence!.scanners![0].currentDirectoryName=null;await act(async()=>tree!.update(<ThemeProvider><P23SessionDetail data={data} onRead={()=>{}}/></ThemeProvider>));expect(text(tree!.root.findByProps({testID:'P23.detail.people'}).children)).toContain('ID tài khoản: '+id(2));
 data.evidence!.scanners=null;await act(async()=>tree!.update(<ThemeProvider><P23SessionDetail data={data} onRead={()=>{}}/></ThemeProvider>));expect(text(tree!.root.findByProps({testID:'P23.detail.scanners'}).children)).toBe('Chưa ghi nhận người quét');
});

test('event cards preserve exact authorized code/serial/time and reader callback, without borrowing creation time as a scan clock',async()=>{
 const data=fixture();data.events[0].displayCode='QA-AUTHORIZED-CODE-0049';data.events[0].serial='QA-SERIAL-0049';const {onRead}=await mount(data);const event=tree!.root.findByProps({testID:'P23.session.event.SCAN:'+id(4)});
 expect(text(event.children)).toContain('QA-SERIAL-0049');expect(text(event.children)).toContain('Ghi nhận 21:51:10');expect(text(event.children)).toContain('Hợp lệ');await tap('Đọc mã đã ghi nhận QA-AUTHORIZED-CODE-0049');expect(onRead).toHaveBeenCalledWith('QA-AUTHORIZED-CODE-0049');
 data.events[0].scannedAt=null;await act(async()=>tree!.update(<ThemeProvider><P23SessionDetail data={data} onRead={onRead}/></ThemeProvider>));expect(text(tree!.root.findByProps({testID:'P23.detail.event-time.SCAN:'+id(4)}).children)).toBe('Ghi nhận 21:51:10');
});

test('missing code and partial source stay honest while known actor/quantity remain available in expanded facts',async()=>{
 const data=fixture();data.evidence!.scanActivity={eventCount:null,firstScannedAt:null,lastScannedAt:null,status:'PARTIAL_SOURCE'};await mount(data);
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.total'}).children)).toBe('—Tổng lượt quét');expect(text(tree!.toJSON())).toContain('Mã chưa được cung cấp');expect(text(tree!.toJSON())).not.toMatch(/LK-202609|BOX-LK-202609|HN12345/);
 await tap('Thông tin kỹ thuật phiên quét');expect(text(tree!.toJSON())).toContain('Số lượng ghi nhận: 1');expect(text(tree!.toJSON())).toContain('Người chọn thực (tên hiện tại)');
});

test.each([null,'2026-11-19 21:51:09'])('a missing/unqualified scan range %s does not use creation/latest/viewer clock as a replacement',async value=>{
 const data=fixture();data.evidence!.scanActivity={eventCount:1,firstScannedAt:value,lastScannedAt:value,status:'RECORDED_SCAN_EVENTS'};await mount(data);
 expect(text(tree!.root.findByProps({testID:'P23.detail.scan-range'}).children)).toContain('Chưa xác minh thời gian quét');expect(text(tree!.root.findByProps({testID:'P23.detail.scan-range'}).children)).not.toContain('21:51:10');
});
