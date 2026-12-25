/** Mock HTTP enrichment only, never live release or DB evidence. */
import {context,event,id,meta} from './p08Mock';
export const evidenceContext = () => {
  const c=context();c.user={...c.user!,permissions:[...c.user!.permissions!,'iam.user.view']};return c;
};
export const evidenceEvent = () => ({...event(),actorId:id(42),actorName:'Recorded actor current name',note:null,
  ownerNote:'CURRENT_OWNER_NOTE_PRIVATE_MARKER',scanSessionId:id(19),
  scanSessionReadTarget:{method:'GET',path:'/api/v1/mini-app/history/scan-sessions/'+id(19),query:{warehouse_id:id(3)}},
  fieldSources:{
    actorId:{status:'PERSISTED_EVENT_ACTOR',source:'document_status_history.changed_by'},
    actorName:{status:'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT',source:'app_user.display_name',identitySource:'document_status_history.changed_by'},
    note:{status:'NOT_RECORDED_IN_EVENT',source:'document_status_history.note'},
    ownerNote:{status:'CURRENT_OWNER_VALUE_NOT_EVENT_SNAPSHOT',source:'stock_documents.note',documentId:id(9),version:2,observedAt:meta().snapshot.observed_at},
    scanSessionId:{status:'VERIFIED_OWNER_DOCUMENT_BATCH',source:['scan_batch.source_type/source_id/warehouse_id'],relation:'BATCH_SOURCE_TYPE_AND_SOURCE_ID_TO_EVENT_OWNER_NOT_EVENT_FK_OR_P03_SESSION'},
  },
});
export const evidenceScanEvent = () => ({...event(10,'SCAN',19),actorId:null,actorName:null,note:null,ownerNote:null,
  scanSessionId:id(19),scanSessionReadTarget:evidenceEvent().scanSessionReadTarget,
  fieldSources:{
    actorId:{status:'NOT_RECORDED_IN_EVENT_OR_SOURCE',source:null},
    actorName:{status:'NOT_RECORDED_IN_EVENT_OR_SOURCE',source:null},
    note:{status:'NOT_SUPPORTED_FOR_SOURCE',source:null},
    ownerNote:{status:'NOT_SUPPORTED_FOR_SOURCE',source:null},
    scanSessionId:{status:'PERSISTED_EVENT_BATCH',source:'scan_events.scan_batch_id'},
  },
});
