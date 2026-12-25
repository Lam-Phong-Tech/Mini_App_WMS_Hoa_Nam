import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {P23SessionDetail,P23SessionCard} from '../src/features/history/P23Presentation';
import {p23V4Evidence,p23V4Events} from '../src/services/wms/p23V4Projection';
import {p23RelatedNavigation} from '../src/features/history/p23RelatedNavigation';
import {p23R2Detail} from './fixtures/p23R2';
const rights=['history.read','inventory.view','inventory.trace','iam.user.view','documents.read','outbound.view'];
let tree:Renderer.ReactTestRenderer|undefined;
const text=(value:any):string=>value==null?'':typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):text(value.children);
const fixture=()=>{
 const d=p23R2Detail(),b=d.batch,w=b.warehouseId;
 return {batch:{id:b.sessionId,number:null,sourceType:b.sourceType,status:b.status,createdAt:b.createdAt,startedAt:b.startedAt,endedAt:b.endedAt,counts:d.counts},
  evidence:p23V4Evidence(b,w,rights),events:p23V4Events(d.events,b.sessionId,w,rights).map(e=>({...e,id:e.activityId,action:'SCAN',time:e.time??null})),
  latestEvent:null,latestEventStatus:b.latestEventStatus,total:1,availableTotal:1,hasMore:false,nextCursor:null,nextPage:null,meta:{},timezone:'Asia/Ho_Chi_Minh'};
};
const tap=async(label:string)=>act(async()=>tree!.root.findAll(n=>n.props.accessibilityLabel===label&&typeof n.props.onPress==='function')[0].props.onPress());
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;});
test('real decoder output renders recorder/current name separately from missing scanner and creator snapshot',async()=>{
 const data=fixture();await act(async()=>{tree=Renderer.create(<ThemeProvider><P23SessionDetail data={data} onRead={()=>{}}/></ThemeProvider>);});
 expect(text(tree!.root.findByProps({testID:'P23.detail.scanners'}).children)).toBe('Chưa ghi nhận người quét');
 expect(text(tree!.root.findByProps({testID:'P23.detail.recorders'}).children)).toBe('Người ghi nhận phiếu: Người ghi nhận thử (tên hiện tại)');
 expect(text(tree!.toJSON())).toContain('Người tạo phiên: Chưa có tên lưu tại thời điểm tạo');
});
test('VALID=1 and accepted=0 render correctly without manufacturing formal start/end or original scan range',async()=>{
 const data=fixture();await act(async()=>{tree=Renderer.create(<ThemeProvider><P23SessionDetail data={data} onRead={()=>{}}/></ThemeProvider>);});
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.valid'}).children)).toBe('1Mã hợp lệ');
 expect(text(tree!.root.findByProps({testID:'P23.detail.metric.duplicate'}).children)).toBe('0Mã trùng');
 expect(text(tree!.root.findByProps({testID:'P23.detail.session-status'}).children)).toBe('Đã ghi nhận lượt quét');
 expect(text(tree!.toJSON())).toContain('Chờ xử lý trên Web');expect(text(tree!.toJSON())).toContain('Ghi nhận 09:05:32');
 expect(text(tree!.toJSON())).not.toContain('09:05:30');
 await tap('Thông tin kỹ thuật phiên quét');const all=text(tree!.toJSON());
 expect(all).toContain('Mốc nguồn scanned_at: 28/11/2026 09:05:30');
 expect(all).toContain('Thời điểm sự kiện (occurred_at): Chưa ghi nhận');
 expect(all).toContain('Không áp dụng');expect(all).not.toContain('Bắt đầu phiên');expect(all).not.toContain('Kết thúc phiên');
});
test('code reader and related document use exact decoded identities; technical SKU ID never turns into current SKU text',async()=>{
 const data=fixture(),onRead=jest.fn(),onOpen=jest.fn();await act(async()=>{tree=Renderer.create(<ThemeProvider><P23SessionDetail data={data} onRead={onRead} onOpenRelated={onOpen}/></ThemeProvider>);});
 await tap('Đọc mã đã ghi nhận QR-UAT-R2-001');expect(onRead).toHaveBeenCalledWith('QR-UAT-R2-001');
 await tap('Xem chứng từ liên quan');expect(onOpen).toHaveBeenCalledWith(data.evidence.primaryDocument);
 expect(text(tree!.toJSON())).not.toContain(p23R2Detail().events[0].resolvedReference.skuId);
 await tap('Thông tin kỹ thuật phiên quét');expect(text(tree!.toJSON())).toContain('SKU ID tham chiếu dòng phiếu: '+p23R2Detail().events[0].resolvedReference.skuId);
 expect(text(tree!.toJSON())).toContain('Serial/SKU lưu tại thời điểm quét chưa được ghi nhận.');
});
test('non-component compact cards do not display a made-up component total',async()=>{
 const d=fixture();await act(async()=>{tree=Renderer.create(<ThemeProvider><P23SessionCard row={{...d.batch,evidence:d.evidence}} onOpen={()=>{}}/></ThemeProvider>);});
 const all=text(tree!.toJSON());expect(all).toContain('LS-20261128');expect(all).toContain('#090532');
 expect(all).toContain('Mã hợp lệ 1');expect(all).not.toContain('Linh kiện đã xuất');
 expect(all).toContain('Phiếu: Chờ xử lý trên Web');
});
test('related route permits nullable version reads but never a foreign warehouse, guessed path or revoked document permission',()=>{
 const d=fixture(),link=d.evidence.primaryDocument!,related=d.evidence.relatedDocuments,w=link.warehouseId;
 expect(p23RelatedNavigation(link,related,w,rights)).toEqual({owner:'document',target:{kind:'outbound',id:link.id,warehouseId:w}});
 const nullable={...link,version:null};expect(p23RelatedNavigation(nullable,[nullable],w,rights)?.owner).toBe('document');
 expect(p23RelatedNavigation(link,related,d.batch.id,rights)).toBeUndefined();
 expect(p23RelatedNavigation(link,related,w,rights.filter(p=>p!=='documents.read'))).toBeUndefined();
 expect(p23RelatedNavigation({...link,readTarget:{...link.readTarget,path:link.readTarget.path+'/record'}},related,w,rights)).toBeUndefined();
 expect(p23RelatedNavigation(link,[],w,rights)).toBeUndefined();
});
