import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {P17ScanExceptions,type P17View} from '../src/features/scan/P17ScanExceptions';
import {p05RejectedObservation} from '../src/features/outbound/linked/p05-exceptions';
import {resetHardwareBackForTest} from '../src/app/useHardwareBack';
let tree:Renderer.ReactTestRenderer|undefined;
afterEach(()=>{act(()=>tree?.unmount());tree=undefined;resetHardwareBackForTest();});
function render(data:unknown,readVerified=true){
 const observed=p05RejectedObservation('D210108','qa-event',data,readVerified);
 const view:P17View={panel:'P17.S02',...observed,context:{documentNo:'PX-QA',acceptedCodeCount:0}};
 act(()=>{tree=Renderer.create(<P17ScanExceptions scopeKey="qa-current" view={view} isCurrent={()=>true} onBack={()=>{}} onScanOther={()=>{}}/>);});
 return {observed,text:JSON.stringify(tree!.toJSON())};
}
test('confirmed not-found with no holder shows its public cause instead of claiming a permission denial',()=>{
 const r=render({eligibility_code:'PHYSICAL_CODE_NOT_FOUND'});
 expect(r.observed.relatedDocument).toBeNull();
 expect(r.text).toContain('Không tìm thấy mã trong nguồn dữ liệu đang dùng.');
 expect(r.text).not.toContain('chưa được cấp quyền xem');
 expect(r.observed.product).toEqual({code:null,name:null,sku:null});
});
test('a local selected-group mismatch remains a public validation cause without inventing a holder',()=>{
 const r=render({eligibility_code:'SKU_GROUP_NOT_SELECTED',item_unique:'ITEM-KNOWN',sku_name:'Known product',sku_code:'SKU-KNOWN'});
 expect(r.observed.reasonCode).toBe('SKU_GROUP_NOT_SELECTED');
 expect(r.observed.relatedDocument).toBeNull();
 expect(r.text).toContain('Sản phẩm không thuộc nhóm hàng đã chọn.');
 expect(r.text).not.toContain('chưa được cấp quyền xem');
});
test.each(['PHYSICAL_CODE_NOT_FOUND','SKU_GROUP_NOT_SELECTED'])(
 'explicit redacted holder stays hidden even with public reason %s',code=>{
 const r=render({eligibility_code:code,reservation:{redacted:true,doc_no:'PX-PRIVATE-MUST-STAY-HIDDEN',document_id:'00000000-0000-4000-8000-000000000009'}});
 expect(r.observed.relatedDocument).toEqual({kind:'redacted'});
 expect(r.text).toContain('chưa được cấp quyền xem');
 expect(r.text).not.toContain('PX-PRIVATE-MUST-STAY-HIDDEN');
 });
test('unknown holder for an actual reservation conflict is still unavailable, not treated as no-match',()=>{
 const r=render({eligibility_code:'ITEM_ALREADY_MATCHED'});
 expect(r.observed.relatedDocument).toEqual({kind:'unavailable'});
 expect(r.text).not.toContain('Không tìm thấy mã trong nguồn dữ liệu đang dùng.');
});
