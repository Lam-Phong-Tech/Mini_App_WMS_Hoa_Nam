import {timelineActorReference,timelineMilestoneActorReference} from '../src/features/documents/p12/timeline';
const creator='12000000-0000-4000-8000-000000000001';
const scanner='12000000-0000-4000-8000-000000000002';
test('an event uses its exact recorded account ID rather than the creator or viewer',()=>{
  expect(timelineActorReference({id:scanner,name_snapshot:null},{[creator]:'Người tạo',[scanner]:'Người thực hiện'}))
    .toEqual({name:'Người thực hiện',kind:'ACCOUNT_ID_REFERENCE',actorId:scanner});
});
test('the own event snapshot is preferred and remains distinguishable from account references',()=>{
  expect(timelineActorReference({id:scanner,name_snapshot:'Tên đã lưu khi thao tác'},{[scanner]:'Tên tài khoản hiện tại'}))
    .toEqual({name:'Tên đã lưu khi thao tác',kind:'EVENT_SNAPSHOT',actorId:scanner});
});
test('missing actor identity never falls back to a viewer/creator name',()=>{
  expect(timelineActorReference({id:null,name_snapshot:null},{[creator]:'Người tạo',[scanner]:'Người xem'})).toBeNull();
  expect(timelineActorReference({id:scanner,name_snapshot:null},{[creator]:'Người tạo'})).toBeNull();
});
test('actor names inherited from a prototype are not an admitted account reference',()=>{
  expect(timelineActorReference({user_id:scanner},Object.create({[scanner]:'Untrusted inherited value'}))).toBeNull();
});
test('an owned event directory label is an account reference only with its actor ID and source marker',()=>{
  const actor={user_id:scanner,display_name:'Người thao tác bảo hành',display_name_status:'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT',display_name_source:'app_user.display_name'};
  expect(timelineActorReference(actor)).toEqual({name:actor.display_name,kind:'ACCOUNT_ID_REFERENCE',actorId:scanner});
  expect(timelineActorReference({...actor,user_id:null})).toBeNull();
  expect(timelineActorReference({...actor,display_name_source:'unverified'})).toBeNull();
  expect(timelineActorReference({...actor,id:creator})).toBeNull();
});
test('an explicit milestone actor cannot fall back to a different owner creator',()=>{
  const doc:any={id:creator,type:'outbound',source:{created_by:creator},actorReferenceNames:{[creator]:'Người tạo'}};
  expect(timelineMilestoneActorReference(doc,'created',{id:scanner,name_snapshot:null})).toBeNull();
});
test('posting actor comes from a unique recorded owner post event, never from document creator',()=>{
  const history={stock_document_id:creator,action:'post_issue',to_status:'POSTED',changed_by:scanner};
  const doc:any={id:creator,type:'outbound',source:{created_by:creator,status_history:[history]},actorReferenceNames:{[creator]:'Người tạo',[scanner]:'Người ghi sổ'}};
  expect(timelineMilestoneActorReference(doc,'posted',undefined)).toEqual({name:'Người ghi sổ',kind:'ACCOUNT_ID_REFERENCE',actorId:scanner});
  doc.source.status_history=[history,{...history,changed_by:creator}];
  expect(timelineMilestoneActorReference(doc,'posted',undefined)).toBeNull();
  doc.source.status_history=[{...history,stock_document_id:scanner}];
  expect(timelineMilestoneActorReference(doc,'posted',undefined)).toBeNull();
});
