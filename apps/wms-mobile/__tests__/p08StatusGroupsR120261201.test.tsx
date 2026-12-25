/** Isolated BE HTTP fixtures. These tests do not claim live/native acceptance. */
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {createP08MockHistory,p08Scope} from '../src/services/wms/p08History';
import {parseP08StatusGroups,parseP08StatusGroupEvidence,P08_STATUS_GROUP_HEADER,P08_STATUS_GROUP_CONTRACT} from '../src/services/wms/p08StatusGroups';
import {context} from './fixtures/p08Mock';
import {P08FilterDialog} from '../src/features/history/P08FilterDialog';
import {P08HistoryScreen} from '../src/features/history/P08HistoryScreen';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Button} from '../src/ui/Button';
import {createP08Controller} from '../src/features/history/p08HistoryController';
import {harness,event,meta} from './fixtures/p08Mock';
import {AppError} from '../src/errors/AppError';
import type {P08Event,P08Filters} from '../src/services/wms/p08Types';
import {p08StatusReadMetadata} from '../src/services/wms/p08ReadEvidence';
jest.setTimeout(30000);
const clone=<T,>(v:T):T=>JSON.parse(JSON.stringify(v));
const load=(driver:string,name:string)=>clone(require('./fixtures/p08StatusGroupsR1/'+driver+'/'+name+'.json'));
function ctx(f:any){const c=context(),w=f.body.meta.warehouseId;return {...c,session:{...c.session!,activeWarehouseId:w},user:{...c.user!,active_warehouse_id:w,available_warehouses:[{warehouse_id:w,status:'ACTIVE'}]}};}
function filters(f:any):P08Filters{
 const s=f.body.meta.status_group_scope;return {date_mode:'ALL',source:s.source,business:s.business,status_group:f.body.meta.status_group_selection,...(s.raw_status?{status:s.raw_status}:{})};
}
function normalized(e:any):P08Event{
 const h=e.document_web_handoff;return {...e,...(h?{documentWebHandoff:{documentId:h.document_id,warehouseId:h.warehouse_id,latestActivityId:h.latest_activity_id,canonicalStatus:h.canonical_status,currentVersion:h.current_document_version,availability:h.availability,waitingForWeb:h.current_waiting_for_web}}:{})};
}
const records=['DISCOVERY_200','ALL_PARTIAL_SOURCE_200','WAITING_WEB_RECORDS_200','WAITING_WEB_PARTIAL_NULL_TOTAL_200','WAITING_WEB_PAGE_1_200','POSTED_DOCUMENT_RECORDED_200','NFC_LINKED_200','SCAN_ACCEPTANCE_200','LOOKUP_OBSERVATION_RECORDED_200','LOOKUP_IDENTITY_MISMATCH_PARTIAL_200','WARRANTY_PROCESSING_EVENT_200','STATUS_AND_EVENT_EVIDENCE_200'];

test('native read receipt exposes finite decoded classifications, never search/cursor/body content',()=>{
 const f=load('postgres','WAITING_WEB_RECORDS_200'),cap=parseP08StatusGroups(f.body.meta,p08Scope(ctx(f)),filters(f));
 const e=normalized(f.body.data[0]);e.statusGroupEvidence=parseP08StatusGroupEvidence(f.body.data[0].status_group_evidence,e,f.body.meta,cap!);
 const privateText='PRIVATE_TEST_FREE_TEXT',opaque='PRIVATE_TEST_CURSOR';
 const d=p08StatusReadMetadata('records',{status:200,data:{privateText}} as any,
  {...meta(),statusGroups:cap}, {...filters(f),keyword:privateText,cursor:opaque},[{...e,note:privateText}]);
 expect(d.query).toMatchObject({dateMode:'ALL',keywordPresent:true,cursorPresent:true});
 expect(d.decodedRowCount).toBe(1);expect(d.decodedClassifications).toEqual([{source:'DOCUMENT',groups:['WAITING_WEB'],classification:'VERIFIED'}]);
 for(const secret of [privateText,opaque,e.recordId,e.activityId])expect(JSON.stringify(d)).not.toContain(secret);
});
describe.each(['sqlite','postgres'])('R1 final %s wire fixtures',driver=>{
 test.each(records)('%s keeps raw status and source fields independent',name=>{
  const f=load(driver,name),m=f.body.meta,cap=parseP08StatusGroups(m,p08Scope(ctx(f)),filters(f));expect(cap).toBeDefined();
  for(const raw of f.body.data){const e=normalized(raw),before=clone(e);const axis=parseP08StatusGroupEvidence(raw.status_group_evidence,e,m,cap!);expect(e).toEqual(before);expect(axis.observedAt).toBe(m.snapshot.observed_at);}
  if(m.total===null){expect(cap!.totalComplete).toBe(false);expect(cap!.availableTotal).toBe(m.availableTotal);}
 });
});
const response=(f:any)=>({status:f.http_status,data:clone(f.body),headers:Object.fromEntries(Object.entries(f.headers).map(([k,v]:any)=>[k,v[0]]))});
test('discovery and selected group remain separate query axes with complete-row evidence',async()=>{
 const d=load('sqlite','DISCOVERY_200'),f=load('sqlite','WAITING_WEB_RECORDS_200');let c=ctx(d);
 const calls:{url:URL;headers:any}[]=[];
 const get=jest.fn(async(url:string,options:any)=>{const u=new URL(url,'https://mock.invalid');calls.push({url:u,headers:options.headers});return response(u.searchParams.has('status_group')?f:d);});
 const api=createP08MockHistory(()=>c,{get} as any,{statusGroups:true});const base={date_mode:'ALL' as const,business:'INBOUND' as const};
 const discovery=await api.records(base);expect(discovery.meta.statusGroups?.options).toHaveLength(4);
 const selected=await api.records({...base,status_group:'WAITING_WEB'});expect(selected.data).toHaveLength(1);expect(selected.data[0].status).toBe('SCANNING');expect(selected.data[0].statusGroupEvidence?.groups).toEqual(['WAITING_WEB']);
 expect(calls).toHaveLength(2);expect(calls[0].url.searchParams.has('status_group')).toBe(false);expect(calls[1].url.searchParams.get('status_group')).toBe('WAITING_WEB');
 for(const call of calls){expect(call.url.searchParams.has('status')).toBe(false);expect(call.headers[P08_STATUS_GROUP_HEADER]).toBe(P08_STATUS_GROUP_CONTRACT);}
 // A changed family cannot reuse a previous capability. The next call performs
 // fresh discovery, not a group request based on the old family's cache.
 c={...c,session:{...c.session!,authSessionId:'20000000-0000-4000-8000-000000000002'},user:{...c.user!,auth_session_id:'20000000-0000-4000-8000-000000000002'}};
 await expect(api.records({...base,status_group:'WAITING_WEB'})).rejects.toBeDefined();
 expect(calls[2].url.searchParams.has('status_group')).toBe(false);expect(calls[2].url.pathname.endsWith('/summary')).toBe(true);
});
test('a server ignoring the selected group cannot return its unfiltered data as a successful selection',async()=>{
 const d=load('sqlite','DISCOVERY_200'),c=ctx(d),get=jest.fn(async()=>response(d));
 const api=createP08MockHistory(()=>c,{get} as any,{statusGroups:true});
 await api.records({date_mode:'ALL',business:'INBOUND'});
 await expect(api.records({date_mode:'ALL',business:'INBOUND',status_group:'WAITING_WEB'})).rejects.toMatchObject({code:'P08_STATUS_GROUP_RESPONSE_INVALID'});
 expect(get).toHaveBeenCalledTimes(2);
});
test('legacy exact status remains usable and a wire property cannot spoof a normalized capability',async()=>{
 const f=load('sqlite','LEGACY_RAW_STATUS_200');f.body.meta.statusGroups={contract:P08_STATUS_GROUP_CONTRACT,selection:'RECORDED'};
 const get=jest.fn(async(_url:string)=>response(f)),api=createP08MockHistory(()=>ctx(f),{get} as any);
 const result=await api.records({date_mode:'ALL',status:'SCANNING'});expect(result.meta.statusGroups).toBeUndefined();expect(result.data[0].status).toBe('SCANNING');
 const q=new URL(get.mock.calls[0][0],'https://mock.invalid');expect(q.searchParams.get('status')).toBe('SCANNING');expect(q.searchParams.has('status_group')).toBe(false);
});
test.each(['HISTORY_STATUS_MEMBERSHIP_STALE','HISTORY_CURSOR_INVALID','HISTORY_CURSOR_SCOPE_MISMATCH'])('%s clears an append and retries page one with the same filters',async code=>{
 const rows=[event()],m={...meta(),hasMore:true,nextCursor:'opaque',limit:20};
 const read=jest.fn().mockResolvedValueOnce({data:rows,meta:m}).mockRejectedValueOnce(new AppError({kind:'http',status:422,code,message:'stale'})).mockResolvedValueOnce({data:rows,meta:{...m,hasMore:false,nextCursor:null}});
 const controller=createP08Controller({...harness().api,records:read});const f:P08Filters={date_mode:'ALL',business:'INBOUND',status_group:'WAITING_WEB'};
 controller.filters(f);await Promise.resolve();expect(controller.snapshot().current.rows).toHaveLength(1);
 await controller.load(true);expect(controller.snapshot().current).toMatchObject({filters:f,rows:[],scrollY:0,error:{code}});expect(controller.snapshot().current.meta).toBeUndefined();
 await controller.load();expect(read.mock.calls[2][0]).toEqual(f);expect(read.mock.calls[2][1].cursor).toBeUndefined();expect(controller.snapshot().current.rows).toHaveLength(1);controller.dispose();
});
test.each(['status_filter_revision','status_group_scope','status_group_options','status_group_coverage','status_group_membership_revision'])('marker without %s is insufficient',field=>{
 const f=load('sqlite','DISCOVERY_200');delete f.body.meta[field];expect(()=>parseP08StatusGroups(f.body.meta,p08Scope(ctx(f)),filters(load('sqlite','DISCOVERY_200')))).toThrow();
});
test.each(['warehouse','source','business','selection','total','option','revision'])('rejects mismatched %s instead of showing unfiltered group results',field=>{
 const f=load('sqlite','WAITING_WEB_RECORDS_200'),c=ctx(f),query=filters(f),m=f.body.meta;
 if(field==='warehouse')m.status_group_scope.warehouse_id='20000000-0000-4000-8000-000000000003';
 if(field==='source')m.status_group_scope.source='NFC';if(field==='business')m.status_group_scope.business='OUTBOUND';
 if(field==='selection')m.status_group_selection='ALL';if(field==='total')m.total=null;
 if(field==='option')m.status_group_options[1]=clone(m.status_group_options[0]);if(field==='revision')m.status_group_membership_revision='not-a-digest';
 expect(()=>parseP08StatusGroups(m,p08Scope(c),query)).toThrow();
});
test('LOOKUP RESOLVED never becomes ACCEPTED and the response snapshot is not a scan time',()=>{
 const f=load('sqlite','LOOKUP_OBSERVATION_RECORDED_200'),m=f.body.meta,raw=f.body.data[0],e=normalized(raw),cap=parseP08StatusGroups(m,p08Scope(ctx(f)),filters(f))!;
 parseP08StatusGroupEvidence(raw.status_group_evidence,e,m,cap);expect(e.status).toBe('RESOLVED');expect(e.time).toBe(raw.time);
 expect(()=>parseP08StatusGroupEvidence(raw.status_group_evidence,{...e,status:'ACCEPTED'},m,cap)).toThrow();
 expect(()=>parseP08StatusGroupEvidence({...raw.status_group_evidence,observed_at:'1900-01-01T00:00:00Z'},e,m,cap)).toThrow();
});
test('WAITING_WEB cannot promote another event, owner version or unverified membership',()=>{
 const f=load('sqlite','WAITING_WEB_RECORDS_200'),m=f.body.meta,raw=f.body.data[0],e=normalized(raw),cap=parseP08StatusGroups(m,p08Scope(ctx(f)),filters(f))!;
 for(const patch of [{latest_activity_id:null},{current_owner_version:999},{classification_status:'NOT_ESTABLISHED',groups:[],kind:null,basis:null}])expect(()=>parseP08StatusGroupEvidence({...raw.status_group_evidence,...patch},e,m,cap)).toThrow();
});
let tree:Renderer.ReactTestRenderer|undefined;
afterEach(async()=>{if(tree){await act(async()=>tree!.unmount());tree=undefined;}});
async function dialog(cap?:any){const apply=jest.fn();await act(async()=>{tree=Renderer.create(<ThemeProvider><P08FilterDialog visible referenceLayout filters={{date_mode:'ALL',business:'INBOUND'}} timezone="Asia/Ho_Chi_Minh" onCancel={()=>{}} onApply={apply} statusGroups={cap} semanticStatusContract="p08-status-groups-v1"/></ThemeProvider>);});return apply;}
const radio=(label:string)=>tree!.root.findAll(x=>x.props.accessibilityRole==='radio'&&x.props.accessibilityLabel===label&&typeof x.props.onPress==='function')[0];
test('unsupported groups remain visible and disabled; dates can still be applied',async()=>{
 const apply=await dialog();for(const label of ['Chờ xử lý trên Web','Đang xử lý','Đã ghi nhận']){const n=radio(label);expect(n.props.disabled).toBe(true);await act(async()=>n.props.onPress());}
 expect(JSON.stringify(tree!.toJSON())).toContain('Nhóm trạng thái chưa khả dụng.');expect(JSON.stringify(tree!.toJSON())).not.toContain('Bạn vẫn có thể lọc theo ngày.');
 const button=tree!.root.findAllByType(Button).find(x=>x.props.label==='Áp dụng')!;await act(async()=>button.props.onPress());expect(apply).toHaveBeenCalledTimes(1);expect(apply.mock.calls[0][0].status_group).toBeUndefined();expect(apply.mock.calls[0][0].status).toBeUndefined();
});
test('only applicable options emit status_group, including after changing the date range',async()=>{
 const f=load('sqlite','DISCOVERY_200'),cap=parseP08StatusGroups(f.body.meta,p08Scope(ctx(f)),{date_mode:'ALL',business:'INBOUND'});
 const apply=await dialog(cap);expect(radio('Chờ xử lý trên Web').props.disabled).toBe(false);expect(radio('Đang xử lý').props.disabled).toBe(true);expect(radio('Đã liên kết')).toBeUndefined();
 await act(async()=>radio('Chờ xử lý trên Web').props.onPress());const days=tree!.root.findAll(x=>x.props.accessibilityLabel==='90 ngày'&&typeof x.props.onPress==='function')[0];await act(async()=>days.props.onPress());
 await act(async()=>tree!.root.findAllByType(Button).find(x=>x.props.label==='Áp dụng')!.props.onPress());expect(apply).toHaveBeenCalledTimes(1);expect(apply.mock.calls[0][0]).toMatchObject({status_group:'WAITING_WEB',date_mode:'RANGE'});expect(apply.mock.calls[0][0].status).toBeUndefined();
});
test('empty verified subset with unknown membership shows an unknown total, never an empty-success zero',async()=>{
 const f=load('sqlite','WAITING_WEB_PARTIAL_NULL_TOTAL_200'),c=ctx(f),query=filters(f),cap=parseP08StatusGroups(f.body.meta,p08Scope(c),query)!;
 const api={...harness().api,scopeKey:()=>JSON.stringify(p08Scope(c)),records:jest.fn(async()=>({data:[],meta:{...f.body.meta,statusGroups:cap}}))};
 await act(async()=>{tree=Renderer.create(<ThemeProvider><P08HistoryScreen context={c} service={api} initialFilters={query} onBack={()=>{}} onOpenDocument={()=>{}}/></ThemeProvider>);});
 const text=JSON.stringify(tree!.toJSON());expect(text).toContain('Chưa xác định tổng');expect(text).not.toContain('Không có kết quả phù hợp');expect(text).not.toContain('0 kết quả');
});
