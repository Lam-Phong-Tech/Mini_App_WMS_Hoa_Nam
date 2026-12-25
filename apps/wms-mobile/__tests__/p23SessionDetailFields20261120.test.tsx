import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Text} from '../src/ui/Text';
import {RecordTimeBadge} from '../src/ui/RecordTimeBadge';
import {P23SessionCard,P23SessionDetail,P23Status} from '../src/features/history/P23Presentation';
import type {LinkedHistoryRead} from '../src/services/wms/linkedHistoryRead';
import type {P23V4Actor,P23V4Evidence,P23V4Event} from '../src/services/wms/p23V4Projection';
import {clearSession,setSession} from '../src/auth/session';
import {createMemoryBackend,createStorage,setAppStorageForTesting} from '../src/storage/storage';

type Detail=Awaited<ReturnType<LinkedHistoryRead['session']>>;
type V4Detail=Omit<Detail,'events'>&{events:Array<P23V4Event&{id:string;action:string;time:string|null}>};
const id=(n:number)=>`47474747-4747-4474-8474-${String(n).padStart(12,'0')}`;
const actor=(n:number,name:string|null):P23V4Actor=>({userId:id(n),displayName:name,source:'scan_events.created_by',displayNameStatus:name?'PERSISTED_EVENT_SNAPSHOT':'NOT_RECORDED'});
function detail():V4Detail{
 const summary=(value:number|null,unit:string,status:string)=>({value,unit,status,source:'approved-test-source'});
 const evidence:P23V4Evidence={contract:'mini-app-p23-read-v4',summary:{verifiedValidCodes:summary(1,'UNIQUE_CODE','VERIFIED_PERSISTED_RESULTS'),explicitRejectedAttempts:summary(0,'ATTEMPT','RECORDED_RESULTS'),duplicateAttempts:summary(0,'ATTEMPT','RECORDED_RESULTS'),issuedComponentQuantity:summary(1,'COMPONENT_UNIT','VERIFIED_POSTED_LEDGER')},
 primaryDocument:{kind:'COMPONENT_ISSUE',id:id(20),number:'CID-TEST-001',status:'POSTED',version:1,warehouseId:id(3),readTarget:{method:'GET',path:'/api/v1/mini-app/warranty-component-issues/'+id(20),query:{warehouse_id:id(3)},ownerPermissionRechecked:true}},relatedDocuments:[],scanners:[actor(5,'Người quét thực A'),actor(6,null)],creator:{userId:id(7),displayName:null},warehouse:{warehouseId:id(3),name:'Kho nguồn',code:null,nameStatus:'CURRENT_DIRECTORY_NOT_HISTORICAL_SNAPSHOT'},fieldSources:{}};
 evidence.relatedDocuments=[evidence.primaryDocument!];
 const event=(n:number,at:string|null,who:P23V4Actor):P23V4Event&{id:string;action:string;time:string|null}=>({eventId:id(n),activityId:'SCAN:'+id(n),sessionId:id(1),id:'SCAN:'+id(n),status:'VALID',createdAt:at,occurredAt:at,time:at,action:'SCAN',displayCode:'RAW-CODE-'+n,codeType:'BARCODE',quantity:1,actor:who,acceptanceStatus:'VERIFIED_PERSISTED_RESULT',fieldSources:{},relatedDocument:null});
 return {batch:{id:id(1),number:null,sourceType:'COMPONENT_ISSUE',status:null,createdAt:'2026-11-19T14:51:10Z',startedAt:'2026-11-19T15:00:01Z',endedAt:'2026-11-20T00:01:02Z',counts:{accepted:1,duplicate:0,explicitRejected:0,issuedQuantity:null}},evidence,
 latestEvent:{id:id(99),status:'VALID',occurredAt:'2026-11-21T01:02:03Z',actor:'Tác nhân sự kiện mới nhất',rawCode:null,reason:null,serial:null,sku:null,issuedQuantity:null},latestEventStatus:'RECORDED',events:[event(11,'2026-11-19T14:51:11Z',actor(8,'Người từng lượt A')),event(12,'2026-11-20T00:01:02Z',actor(9,null))],total:2,availableTotal:2,hasMore:false,nextCursor:null,nextPage:null,meta:{},timezone:'Asia/Ho_Chi_Minh'};
}
let tree:Renderer.ReactTestRenderer|undefined;
beforeEach(()=>{setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();setSession({accessToken:'synthetic-test-only',userId:id(100),authSessionId:id(101),userName:'VIEWER_MUST_NOT_BE_SCANNER'});});
function text(v:any):string{return v==null?'':typeof v==='string'||typeof v==='number'?String(v):Array.isArray(v)?v.map(text).join(''):text(v.children);}
async function mount(data=detail(),onRead=jest.fn()){await act(async()=>{tree=Renderer.create(<ThemeProvider><P23SessionDetail data={data} onRead={onRead}/></ThemeProvider>);});const technical=tree!.root.findAll(n=>n.props.accessibilityLabel==='Thông tin kỹ thuật phiên quét'&&typeof n.props.onPress==='function')[0];if(technical)await act(async()=>technical.props.onPress());return {data,onRead};}
function meta(label:string){const n=tree!.root.findByProps({testID:'P23.detail.technical'}).findAllByType(Text).find(v=>v.props.children===label);expect(n).toBeDefined();return text(n!.parent!.children).slice(label.length);}
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;clearSession();jest.restoreAllMocks();});

test.each([null,id(1)])('detail shares the approved PQ creation alias/time badge with list and retains the exact canonical UUID (%s)',async number=>{
 const data=detail();data.batch.number=number;const original=JSON.stringify(data);await mount(data);
 expect(tree!.root.findByProps({testID:'P23.session.title'}).props.children).toBe('LS-20261119');
 expect(tree!.root.findByProps({testID:'P23.session.id'}).props.children).toBe(id(1));
 expect(tree!.root.findByType(RecordTimeBadge).props.suffix).toBe('#215110');expect(JSON.stringify(data)).toBe(original);
 const detailBadge=tree!.root.findByType(RecordTimeBadge).props.suffix;await act(async()=>tree!.update(<ThemeProvider><P23SessionCard row={data.batch} onOpen={()=>{}}/></ThemeProvider>));
 expect(tree!.root.findByType(RecordTimeBadge).props.suffix).toBe(detailBadge);
});
test.each([null,'2026-11-19 14:51:10','2026-02-30T14:51:10Z'])('unknown/unqualified creation %s never uses latest/start/viewer-clock to generate a LS alias',async createdAt=>{
 jest.spyOn(Date,'now').mockReturnValue(Date.parse('2099-01-02T03:04:05Z'));const data=detail();data.batch.createdAt=createdAt;await mount(data);
 expect(tree!.root.findByProps({testID:'P23.session.title'}).props.children).toBe('Phiên chưa có mã');expect(tree!.root.findAllByType(RecordTimeBadge)).toHaveLength(0);
 expect(tree!.root.findByProps({testID:'P23.session.id'}).props.children).toBe(id(1));expect(text(tree!.toJSON())).not.toContain('2099');
});
test('detail exposes source creation/latest activity and separates both persisted start/end dates without inferring session status',async()=>{
 await mount();expect(meta('Ngày tạo phiên')).toBe('19/11/2026 21:51:10');expect(meta('Bắt đầu phiên')).toBe('19/11/2026 22:00:01');expect(meta('Kết thúc phiên')).toBe('20/11/2026 07:01:02');expect(meta('Hoạt động mới nhất')).toBe('21/11/2026 08:02:03');
 expect(meta('Trạng thái phiên')).toBe('Đã ghi nhận lượt quét');expect(meta('Kết quả chứng từ')).toBe('Đã ghi sổ');
});
test('scanner row retains verified names and known account IDs; creator is labelled separately',async()=>{
 await mount();expect(meta('Người quét')).toContain('Người quét thực A');expect(meta('Người quét')).toContain('ID tài khoản: '+id(6));expect(meta('Người quét')).not.toContain(id(7));expect(meta('Người tạo phiên')).toBe('ID tài khoản: '+id(7));
});
test('no scanner names/IDs means unknown; creator and latest-event actor never become aggregate scanners',async()=>{
 const data=detail();data.evidence!.scanners=[];await mount(data);expect(meta('Người quét')).toBe('Chưa ghi nhận người quét');expect(meta('Người quét')).not.toContain(id(7));expect(meta('Người quét')).not.toContain('Tác nhân sự kiện mới nhất');expect(meta('Người quét')).not.toContain('VIEWER_MUST_NOT_BE_SCANNER');
});
test('each recorded event shows its own real actor and full instant; opening a code retains the exact raw value',async()=>{
 const {onRead}=await mount();
 const first=tree!.root.findByProps({testID:'P23.session.event.SCAN:'+id(11)}),second=tree!.root.findByProps({testID:'P23.session.event.SCAN:'+id(12)});
 expect(text(first.children)).toContain('19/11/2026 21:51:11');expect(text(first.children)).toContain('Người từng lượt A');expect(text(first.children)).not.toContain(id(9));
 expect(text(second.children)).toContain('20/11/2026 07:01:02');expect(text(second.children)).toContain('ID tài khoản: '+id(9));expect(text(second.children)).not.toContain('Người từng lượt A');
 await act(async()=>first.findAll(n=>n.props.accessibilityLabel==='Đọc mã đã ghi nhận RAW-CODE-11'&&typeof n.props.onPress==='function')[0].props.onPress());expect(onRead).toHaveBeenCalledWith('RAW-CODE-11');
});
test('empty events cannot manufacture SCANNING; actual persisted SCANNING remains displayed',async()=>{
 const data=detail();data.events=[];await mount(data);expect(meta('Trạng thái phiên')).toBe('Đã ghi nhận lượt quét');expect(text(tree!.toJSON())).not.toContain('Đang quét');
 await act(async()=>tree!.unmount());tree=undefined;data.batch.status='SCANNING';await mount(data);expect(meta('Trạng thái phiên')).toBe('Chờ xử lý trên Web');expect(data.batch.status).toBe('SCANNING');
});

test('validated summary on a compact card remains visible when raw ACCEPTED is zero',async()=>{
 const data=detail();data.batch.counts.accepted=0;const row={...data.batch,evidence:data.evidence,latestEvent:data.latestEvent,latestEventStatus:data.latestEventStatus};const original=JSON.stringify(row);
 await act(async()=>{tree=Renderer.create(<ThemeProvider><P23SessionCard row={row} onOpen={()=>{}}/></ThemeProvider>);});
 expect(text(tree!.toJSON())).toContain('Mã hợp lệ 1');expect(text(tree!.toJSON())).toContain('Linh kiện đã xuất 1');expect(text(tree!.toJSON())).toContain('Phiếu: Đã ghi sổ');expect(JSON.stringify(row)).toBe(original);
});
test('workflow may show a verified posted document while the persisted session status stays unrecorded',async()=>{
 const data=detail();data.batch.counts.accepted=0;const original=JSON.stringify(data);await mount(data);
 expect(meta('Trạng thái phiên')).toBe('Đã ghi nhận lượt quét');expect(tree!.root.findAllByType(P23Status)[0].props.displayLabel).toBe(meta('Trạng thái phiên'));
 const labels=tree!.root.findAllByType(Text);expect(labels.some(n=>n.props.children==='Tiến trình ghi nhận')).toBe(false);expect(labels.findIndex(n=>n.props.testID==='P23.detail.scanners')).toBeLessThan(labels.findIndex(n=>n.props.testID==='P23.session.id'));
 expect(data.batch.status).toBeNull();expect(JSON.stringify(data)).toBe(original);
});
test('workflow positive verified scan evidence is distinct from raw ACCEPTED and does not infer endedAt',async()=>{
 const data=detail();data.evidence!.primaryDocument=null;data.batch.counts.accepted=0;data.batch.endedAt=null;await mount(data);
 expect(meta('Trạng thái phiên')).toBe('Đã ghi nhận lượt quét');expect(tree!.root.findAllByType(Text).some(n=>n.props.children==='Kết thúc phiên')).toBe(false);expect(meta('Bắt đầu phiên')).toBe('19/11/2026 22:00:01');expect(data.batch.status).toBeNull();expect(data.batch.endedAt).toBeNull();
});
test('workflow partial or unknown zero metrics cannot claim a session has no scans',async()=>{
 const data=detail();data.evidence!.primaryDocument=null;data.evidence!.summary.verifiedValidCodes={value:null,unit:'UNIQUE_CODE',status:'PARTIAL_SOURCE',source:'scan_events'};data.evidence!.summary.duplicateAttempts={value:null,unit:'ATTEMPT',status:'PARTIAL_SOURCE',source:'scan_events'};data.evidence!.summary.explicitRejectedAttempts={value:null,unit:'ATTEMPT',status:'PARTIAL_SOURCE',source:'scan_events'};data.batch.counts.accepted=0;data.batch.counts.total=0;data.events=[];data.latestEventStatus='PARTIAL_SOURCE';await mount(data);
 expect(text(tree!.toJSON())).toContain('Chưa xác minh dữ liệu phiên');expect(text(tree!.toJSON())).not.toContain('Chưa có lượt quét');expect(text(tree!.toJSON())).not.toContain('Đang quét');
});
test('workflow keeps an actual persisted batch status ahead of a related posted document',async()=>{
 const data=detail();data.batch.status='SCANNING';await mount(data);expect(meta('Trạng thái phiên')).toBe('Chờ xử lý trên Web');expect(data.batch.status).toBe('SCANNING');expect(text(tree!.toJSON())).not.toContain('Phiếu: Đã ghi sổ');
});

test('verified current directory names are qualified separately and never replace a persisted snapshot or another recorded ID',async()=>{
 const data=detail();data.evidence!.scanners![0].currentDirectoryName='Tên thư mục mới A';data.evidence!.scanners![1].currentDirectoryName='Tên thư mục B';data.evidence!.creator.currentDirectoryName='Người tạo riêng';
 await mount(data);expect(meta('Người quét')).toContain('Người quét thực A');expect(meta('Người quét')).not.toContain('Tên thư mục mới A');expect(meta('Người quét')).toContain('Tên thư mục B (tên hiện tại)');expect(meta('Người quét')).not.toContain('Người tạo riêng');expect(meta('Người tạo phiên')).toBe('Người tạo riêng (tên hiện tại)');
});

test('recorded scan range and count remain distinct from creation and unavailable lifecycle timestamps',async()=>{
 const data=detail();data.batch.startedAt=null;data.batch.endedAt=null;data.evidence!.scanActivity={eventCount:1,firstScannedAt:'2026-11-19T21:51:09.973780+07:00',lastScannedAt:'2026-11-19T21:51:09.973780+07:00',status:'RECORDED_SCAN_EVENTS'};
 await mount(data);expect(meta('Số lượt quét đã ghi nhận')).toBe('1');expect(meta('Lượt quét đầu tiên')).toBe('19/11/2026 21:51:09');expect(meta('Lượt quét gần nhất')).toBe('19/11/2026 21:51:09');expect(meta('Ngày tạo phiên')).toBe('19/11/2026 21:51:10');expect(tree!.root.findAllByType(Text).some(n=>n.props.children==='Bắt đầu phiên'||n.props.children==='Kết thúc phiên')).toBe(false);expect(data.batch.startedAt).toBeNull();expect(data.batch.endedAt).toBeNull();
});

test('recorded events with missing scan clocks retain the count without substituting batch creation time',async()=>{
 const data=detail();data.evidence!.scanActivity={eventCount:1,firstScannedAt:null,lastScannedAt:null,status:'RECORDED_SCAN_EVENTS'};await mount(data);
 expect(meta('Số lượt quét đã ghi nhận')).toBe('1');expect(meta('Lượt quét đầu tiên')).toBe('Chưa ghi nhận');expect(meta('Lượt quét gần nhất')).toBe('Chưa ghi nhận');
});

test.each(['PARTIAL_SOURCE',undefined] as const)('partial/legacy scan activity %s never turns raw zero or an empty page into a no-scans conclusion',async status=>{
 const data=detail();data.evidence!.primaryDocument=null;for(const metric of Object.values(data.evidence!.summary))metric.value=null;data.events=[];data.batch.counts.accepted=0;data.evidence!.scanActivity=status?{eventCount:null,firstScannedAt:null,lastScannedAt:null,status}:undefined;await mount(data);
 expect(meta('Trạng thái phiên')).toBe('Chưa xác minh dữ liệu phiên');expect(meta('Số lượt quét đã ghi nhận')).toBe('Chưa xác minh');expect(text(tree!.toJSON())).not.toContain('Chưa có lượt quét');
});

test.each([['NO_RECORDED_SCANS',0,'Chưa có lượt quét'],['RECORDED_SCAN_EVENTS',1,'Đã ghi nhận lượt quét']] as const)('complete activity %s supports a workflow label without manufacturing a batch lifecycle',async(status,eventCount,label)=>{
 const data=detail();data.evidence!.primaryDocument=null;for(const metric of Object.values(data.evidence!.summary))metric.value=null;data.evidence!.scanActivity={status,eventCount,firstScannedAt:null,lastScannedAt:null};data.events=[];await mount(data);
 expect(meta('Trạng thái phiên')).toBe(label);expect(tree!.root.findAllByType(P23Status)[0].props.displayLabel).toBe(label);expect(data.batch.status).toBeNull();
});

test('per-event source scannedAt and creation time stay distinct; current labels belong to recorders',async()=>{
 const data=detail();const event=data.events[0];if(!('actor' in event))throw new Error('Expected typed v4 event');event.scannedAt='2026-11-19T21:51:09.973780+07:00';event.actor.displayName=null;event.recorderReference={userId:id(8),displayName:null,source:'component_issue_items.selected_by',displayNameStatus:'HISTORICAL_SNAPSHOT_NOT_RECORDED',role:'SOURCE_DOCUMENT_RECORDER_NOT_EVENT_SCANNER',evidenceId:id(30),currentDirectoryName:'Người ghi nhận hiện tại'};await mount(data);
 const row=tree!.root.findByProps({testID:'P23.session.event.SCAN:'+id(11)});expect(text(row.children)).toContain('Mốc nguồn scanned_at: 19/11/2026 21:51:09');expect(text(row.children)).toContain('Thời điểm ghi nhận: 19/11/2026 21:51:11');expect(text(row.children)).toContain('Người ghi nhận hiện tại (tên hiện tại)');expect(text(row.children)).not.toContain('VIEWER_MUST_NOT_BE_SCANNER');
});

test('explicitly absent event scan clocks are not replaced by event or batch creation timestamps',async()=>{
 const data=detail();const event=data.events[0];if(!('actor' in event))throw new Error('Expected typed v4 event');event.scannedAt=null;await mount(data);
 const row=tree!.root.findByProps({testID:'P23.session.event.SCAN:'+id(11)});expect(text(row.children)).toContain('Mốc nguồn scanned_at: Chưa ghi nhận');expect(text(row.children)).toContain('Thời điểm ghi nhận: 19/11/2026 21:51:11');
});

test('verified source-document recorder stays separate from a missing physical scanner',async()=>{
 const data=detail();data.evidence!.scanners=null;
 const recorder={...actor(8,null),userId:id(8),source:'component_issue_items.selected_by',role:'SOURCE_DOCUMENT_RECORDER_NOT_EVENT_SCANNER' as const,evidenceId:id(20),currentDirectoryName:'Người ghi chứng từ'};
 data.evidence!.recorders=[recorder];const event=data.events[0];event.actor={userId:null,displayName:null,source:null,displayNameStatus:'NOT_RECORDED'};event.recorderReference=recorder;await mount(data);
 expect(meta('Người ghi nhận phiếu')).toContain('Người ghi chứng từ');expect(meta('Người quét')).toBe('Chưa ghi nhận người quét');expect(text(tree!.root.findByProps({testID:'P23.session.event.SCAN:'+id(11)}).children)).toContain('Người ghi nhận phiếu: Người ghi chứng từ');
});

test('compact card shows one verified summary; raw attempts and latest activity remain in detail without mutating source identity',async()=>{
 const data=detail();data.batch.counts={...data.batch.counts,accepted:0,duplicate:2,explicitRejected:3};const original=JSON.stringify(data),open=jest.fn();
 await act(async()=>{tree=Renderer.create(<ThemeProvider><P23SessionCard row={{...data.batch,evidence:data.evidence,latestEvent:data.latestEvent}} onOpen={open}/></ThemeProvider>);});
 const list=text(tree!.toJSON());expect(list).toContain('Mã hợp lệ 1 · Linh kiện đã xuất 1');expect(list).toContain('Phiếu: Đã ghi sổ');expect(list).not.toContain('Được chấp nhận');expect(list).not.toContain('Sự kiện mới nhất:');expect(list).not.toContain('21/11/2026 08:02:03');
 await act(async()=>tree!.root.findAll(n=>n.props.testID==='P23.session.'+data.batch.id&&typeof n.props.onPress==='function')[0].props.onPress());expect(open).toHaveBeenCalledTimes(1);
 await act(async()=>tree!.update(<ThemeProvider><P23SessionDetail data={data} onRead={()=>{}}/></ThemeProvider>));
 await act(async()=>tree!.root.findAll(n=>n.props.accessibilityLabel==='Thông tin kỹ thuật phiên quét'&&typeof n.props.onPress==='function')[0].props.onPress());
 expect(text(tree!.toJSON())).toContain('Lượt đọc: Được chấp nhận 0 · Trùng 2 · Từ chối có nguồn 3');expect(meta('Hoạt động mới nhất')).toBe('21/11/2026 08:02:03');expect(tree!.root.findByProps({testID:'P23.session.id'}).props.children).toBe(data.batch.id);expect(JSON.stringify(data)).toBe(original);
});

test('missing code notice does not deny recorded actors or quantities and never supplies a code reader target',async()=>{
 const data=detail();data.events.forEach(event=>{event.displayCode=null;});const original=JSON.stringify(data);const {onRead}=await mount(data);const content=text(tree!.toJSON());
 expect(content).toContain('Mã của các lượt đã tải chưa có nguồn được duyệt.');expect(content).not.toContain('Mã gốc, người thao tác và số lượng từng lượt');expect(content).toContain('Người từng lượt A');expect(content).toContain('Số lượng ghi nhận: 1');expect(content).toContain('ID tài khoản: '+id(9));expect(onRead).not.toHaveBeenCalled();expect(tree!.root.findAll(n=>typeof n.props.accessibilityLabel==='string'&&n.props.accessibilityLabel.startsWith('Đọc mã đã ghi nhận '))).toHaveLength(0);expect(JSON.stringify(data)).toBe(original);
});
