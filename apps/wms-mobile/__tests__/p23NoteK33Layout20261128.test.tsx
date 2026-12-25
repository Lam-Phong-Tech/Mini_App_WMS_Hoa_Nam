/** Isolated presentation/source regressions; native screenshots are a separate gate. */
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {P23RecordedSessionDetail} from '../src/features/history/P23Presentation';
import {p23V4Evidence,p23V4Events,type P23V4Link} from '../src/services/wms/p23V4Projection';
import {p23R2Detail} from './fixtures/p23R2';
const rights=['history.read','inventory.view','inventory.trace','iam.user.view','documents.read','outbound.view'];
const id=(n:number)=>'66666666-6666-4666-8666-'+String(n).padStart(12,'0');
const text=(v:any):string=>v==null?'':typeof v==='string'||typeof v==='number'?String(v):Array.isArray(v)?v.map(text).join(''):text(v.children);
const fixture=()=>{
 const d=p23R2Detail(),b=d.batch;
 return {batch:{id:b.sessionId,number:null,sourceType:b.sourceType,status:null,createdAt:b.createdAt,startedAt:null,endedAt:null,counts:d.counts},
  evidence:p23V4Evidence(b,b.warehouseId,rights),events:p23V4Events(d.events,b.sessionId,b.warehouseId,rights).map(e=>({...e,id:e.activityId,action:'SCAN',time:e.time??null})),
  latestEvent:null,latestEventStatus:b.latestEventStatus,total:1,availableTotal:1,hasMore:false,nextCursor:null,nextPage:null,meta:{},timezone:'Asia/Ho_Chi_Minh'};
};
let tree:Renderer.ReactTestRenderer|undefined;
async function mount(data=fixture(),onRead=jest.fn(),onOpen=jest.fn()){
 await act(async()=>{tree=Renderer.create(<ThemeProvider><P23RecordedSessionDetail data={data} onRead={onRead} onOpenRelated={onOpen}/></ThemeProvider>);});return {data,onRead,onOpen};
}
async function tap(label:string){await act(async()=>tree!.root.findAll(n=>n.props.accessibilityLabel===label&&typeof n.props.onPress==='function')[0].props.onPress());}
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;});
test('Note business layout uses valid/rejected/issued in one group, recorded codes and related owners',async()=>{
 await mount();const all=text(tree!.toJSON());
 expect(all).toContain('Mã đã ghi nhận');expect(all).toContain('Liên quan');
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.valid'}).children)).toBe('1Mã hợp lệ');
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.rejected'}).children)).toBe('0Mã bị từ chối');
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.issued'}).children)).toBe('—Linh kiện đã xuấtKhông áp dụng');
 expect(all).toContain('Lượt đọc trùng: 0 · Không cộng vào mã hợp lệ.');
 expect(all).not.toContain('Danh sách mã đã quét');expect(all).not.toContain('Tổng lượt quét');
 expect(tree!.root.findAllByProps({testID:'P23.detail.people'})).toHaveLength(0);
 expect(text(tree!.root.findByProps({testID:'P23.recorded.scanner'}).children)).toBe('Người quétChưa ghi nhận người quét');
 expect(text(tree!.root.findByProps({testID:'P23.recorded.information'}).children)).toContain('Trạng thái phiên');
});

test('visible Note K37 keeps all six source fields on the main page, not behind technical expansion',async()=>{
 const {data}=await mount();
 const main=text(tree!.root.findByProps({testID:'P23.recorded.information'}).children);
 for(const label of ['Thời gian ghi nhận','Người quét','Kho','Trạng thái phiên','Kết quả chứng từ','Phiếu liên quan'])expect(main).toContain(label);
 expect(main).toContain('28/11/2026 09:05:32');
 expect(main).toContain(data.evidence.warehouse.name!);expect(main).toContain(data.evidence.primaryDocument!.number!);
 expect(main).toContain('Chưa ghi nhận người quét');expect(main).toContain('Người ghi nhận phiếu: Người ghi nhận thử (tên hiện tại)');
 expect(main).not.toContain('09:05:30');
 expect(tree!.root.findAllByProps({testID:'P23.detail.technical'})).toHaveLength(0);
});

test('full display-alias reader preserves the visible seconds while never claiming a persisted batch number',async()=>{
 const {onRead}=await mount();await tap('Đọc đầy đủ mã phiên LS-20261128 #090532');
 expect(onRead).toHaveBeenCalledWith('LS-20261128 #090532');
});

test('missing information stays visible with source availability rather than viewer time or creator as scanner',async()=>{
 const data=fixture();data.evidence.latestEvent=null;data.evidence.scanners=null;data.evidence.recorders=null;
 data.evidence.primaryDocument=null;data.evidence.relatedDocuments=[];data.evidence.warehouse.name=null;
 data.latestEvent=null;await mount(data);
 expect(text(tree!.root.findByProps({testID:'P23.recorded.time'}).children)).toBe('Thời gian ghi nhậnChưa ghi nhận');
 expect(text(tree!.root.findByProps({testID:'P23.recorded.scanner'}).children)).toBe('Người quétChưa ghi nhận người quét');
 expect(text(tree!.root.findByProps({testID:'P23.recorded.document-result'}).children)).toBe('Kết quả chứng từChưa có chứng từ đã xác minh');
 expect(text(tree!.root.findByProps({testID:'P23.recorded.related-number'}).children)).toBe('Phiếu liên quanChưa có mã phiếu đã xác minh');
});
test('code clock and quantity stay recorded facts; current recorder name never becomes scanner',async()=>{
 const {onRead}=await mount();const all=text(tree!.toJSON());
 expect(all).toContain('Ghi nhận 09:05:32 · Hợp lệ · SL 1');
 expect(all).toContain('Người ghi nhận phiếu: Người ghi nhận thử (tên hiện tại)');
 expect(all).not.toContain('09:05:30');
 await tap('Đọc mã đã ghi nhận QR-UAT-R2-001');expect(onRead).toHaveBeenCalledWith('QR-UAT-R2-001');
 await tap('Thông tin kỹ thuật phiên quét');
 expect(text(tree!.root.findByProps({testID:'P23.detail.scanners'}).children)).toBe('Chưa ghi nhận người quét');
 expect(text(tree!.toJSON())).toContain('Mốc nguồn scanned_at: 28/11/2026 09:05:30');
 expect(text(tree!.toJSON())).toContain('Thời điểm sự kiện (occurred_at): Chưa ghi nhận');
 expect(text(tree!.toJSON())).toContain('Mốc nguồn không xác nhận thời gian quét trên thiết bị.');
});
test('technical identity and missing original lifecycle stay accessible without a large empty default hero',async()=>{
 const {data}=await mount();expect(text(tree!.toJSON())).toContain('LS-20261128');expect(text(tree!.toJSON())).toContain('#090532');
 expect(text(tree!.toJSON())).not.toContain(data.batch.id);
 await tap('Thông tin kỹ thuật phiên quét');expect(tree!.root.findByProps({testID:'P23.session.id'}).props.children).toBe(data.batch.id);
 expect(text(tree!.toJSON())).toContain('Bắt đầu phiênChưa ghi nhận');expect(text(tree!.toJSON())).toContain('Kết thúc phiênChưa ghi nhận');
 await tap('Thông tin kỹ thuật phiên quét');expect(text(tree!.toJSON())).not.toContain(data.batch.id);
});
test('related warranty and component cards have their own exact decoded targets and prototype labels',async()=>{
 const data=fixture(),w=data.evidence.warehouse.warehouseId;
 const link=(kind:'WARRANTY'|'COMPONENT_ISSUE',n:number,number:string):P23V4Link=>({kind,id:id(n),number,status:kind==='WARRANTY'?'REPAIRING':'POSTED',version:null,warehouseId:w,
  readTarget:{method:'GET',path:'/api/v1/mini-app/'+(kind==='WARRANTY'?'warranty-cases':'warranty-component-issues')+'/'+id(n),query:{warehouse_id:w},ownerPermissionRechecked:true}});
 const warranty=link('WARRANTY',21,'BH-TEST'),component=link('COMPONENT_ISSUE',22,'CID-TEST');
 data.evidence.relatedDocuments=[component,warranty];data.evidence.primaryDocument=component;
 data.evidence.summary.issuedComponentQuantity={value:3,unit:'COMPONENT_UNIT',status:'VERIFIED_POSTED_LEDGER',source:'POSTED_ITEMS_MATCH_NEGATIVE_OWNER_LEDGER'};
 const {onOpen}=await mount(data);expect(text(tree!.toJSON())).toContain('Hồ sơ bảo hành');expect(text(tree!.toJSON())).toContain('Phiếu xuất đã xác minh');
 expect(text(tree!.toJSON()).indexOf('Hồ sơ bảo hành')).toBeLessThan(text(tree!.toJSON()).indexOf('Phiếu xuất đã xác minh'));
 expect(data.evidence.relatedDocuments).toEqual([component,warranty]);
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.issued'}).children)).toBe('3Linh kiện đã xuất');
 await tap('Hồ sơ bảo hành BH-TEST');expect(onOpen).toHaveBeenLastCalledWith(warranty);
 await tap('Xem chứng từ liên quan');expect(onOpen).toHaveBeenLastCalledWith(component);
 expect(text(tree!.root.findByProps({testID:'P23.recorded.notice'}).children)).toBe('Kết quả xuất dựa trên nguồn xác nhận; kết thúc phiên không tự đồng nghĩa đã xuất.');
});
test('unknown/partial metrics, quantities and code snapshots are not replaced by legacy counts or default1',async()=>{
 const data=fixture();data.evidence.summary.verifiedValidCodes.value=null;data.evidence.summary.verifiedValidCodes.status='PARTIAL_SOURCE';
 data.evidence.summary.explicitRejectedAttempts.value=null;data.evidence.summary.explicitRejectedAttempts.status='PARTIAL_SOURCE';
 data.evidence.summary.issuedComponentQuantity.value=null;data.evidence.summary.issuedComponentQuantity.status='NOT_POSTED';
 data.events[0].quantity=null;data.events[0].displayCode=null;const {onRead}=await mount(data);const all=text(tree!.toJSON());
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.valid'}).children)).toBe('—Mã hợp lệ');
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.rejected'}).children)).toBe('—Mã bị từ chối');
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.issued'}).children)).toBe('—Linh kiện đã xuất');
 expect(all).toContain('Mã chưa được cung cấp');expect(all).not.toContain('SL 1');expect(onRead).not.toHaveBeenCalled();
});
test('scope-safe replacement renders the new source only, preserving no previous code or quantity',async()=>{
 const {data,onRead,onOpen}=await mount();await tap('Thông tin kỹ thuật phiên quét');const next=fixture();next.batch.id=id(30);next.events=[];
 await act(async()=>tree!.update(<ThemeProvider><P23RecordedSessionDetail data={next} onRead={onRead} onOpenRelated={onOpen}/></ThemeProvider>));
 expect(text(tree!.toJSON())).not.toContain(data.batch.id);expect(text(tree!.toJSON())).not.toContain('QR-UAT-R2-001');expect(text(tree!.toJSON())).not.toContain('SL 1');
});
test('parent-controlled facts keep the default Note page free of extra technical actions',async()=>{
 const data=fixture();await act(async()=>{tree=Renderer.create(<ThemeProvider><P23RecordedSessionDetail data={data} onRead={()=>{}} technicalVisible={false}/></ThemeProvider>);});
 expect(text(tree!.toJSON())).not.toContain('Thông tin kỹ thuật phiên quét');expect(text(tree!.toJSON())).not.toContain(data.batch.id);
 await act(async()=>tree!.update(<ThemeProvider><P23RecordedSessionDetail data={data} onRead={()=>{}} technicalVisible={true}/></ThemeProvider>));
 expect(tree!.root.findByProps({testID:'P23.session.id'}).props.children).toBe(data.batch.id);
});
