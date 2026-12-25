import {p08Query} from '../src/services/wms/p08History';
import {P08_STATUS_GROUP_KEYS,P08_STATUS_GROUP_CONTRACT,P08_STATUS_GROUP_HEADER} from '../src/services/wms/p08StatusGroups';
const warehouse='10000000-0000-4000-8000-000000000003';
test('R1 retains exact raw status semantics and has an independent opt-in identity',()=>{
 const q=new URLSearchParams(p08Query('records',warehouse,{date_mode:'ALL',status:'SCANNING'}));
 expect(q.get('status')).toBe('SCANNING');expect(q.has('status_group')).toBe(false);
 expect(P08_STATUS_GROUP_CONTRACT).toBe('p08-status-groups-v1');expect(P08_STATUS_GROUP_HEADER).toBe('X-History-Status-Contract');
});
test.each([...P08_STATUS_GROUP_KEYS,'ALL'])('serializes group %s separately on list and summary',group=>{
 for(const operation of ['records','summary'] as const){const q=new URLSearchParams(p08Query(operation,warehouse,{date_mode:'ALL',status_group:group}));expect(q.get('status_group')).toBe(group);expect(q.has('status')).toBe(false);}
});
test.each(['resolved','SUCCESS','WAITING_WEB,POSTED','',null])('rejects undefined group meaning %p',status_group=>{
 expect(()=>p08Query('records',warehouse,{date_mode:'ALL',status_group})).toThrow();
});
test('raw and group conflict is rejected, and owner detail/session routes cannot inherit a group',()=>{
 expect(()=>p08Query('records',warehouse,{date_mode:'ALL',status:'POSTED',status_group:'RECORDED'})).toThrow();
 expect(()=>p08Query('records',warehouse,{date_mode:'ALL',status:'',status_group:'ALL'})).toThrow();
 for(const operation of ['detail','session'] as const)expect(()=>p08Query(operation,warehouse,{status_group:'RECORDED'})).toThrow();
});
