import { getAppStorage } from '../src/storage/storage';
import { initialInboundDraft } from '../src/features/inbound/inboundDraft';
import { parseWorkShift, type WorkShift } from '../src/services/wms/workShift';

/** Valid retained protocol fixtures, never installed on a real device. */
export function seedInstallUpgradeJournals(ids: {userId:string;authSessionId:string;activeWarehouseId:string}) {
  const store=getAppStorage();
  const owner={actorId:ids.userId,authSessionId:ids.authSessionId,warehouseId:ids.activeWarehouseId};
  const foreign={...owner,authSessionId:'dddddddd-dddd-4ddd-8ddd-dddddddddddd'};
  const shift:WorkShift={shift_id:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',actor_id:owner.actorId,
    auth_session_id:owner.authSessionId,warehouse_id:owner.warehouseId,status:'ACTIVE',
    started_at:'2026-11-23T01:00:00Z',preview_ready:true,version:3,ended_at:null,tracking_contract:'p14-shift-v1',
    lifecycle:{contract:'p01-p14-lifecycle-v1',mode:'ENABLED',tracking_status:'TRACKED',end_supported:true,
      end_unavailable_reason:null,end_readiness:'REQUIRES_CLOSE_CHECK_AND_LOCAL_CLEAN',owner_coverage:'PARTIAL_EXPLICIT_OWNER_PROTOCOLS',local_state_verified:false,legacy_upgrade_allowed:false}};
  parseWorkShift(shift,'offline-retained-fixture');
  const draftId='11111111-1111-4111-8111-111111111111',scanId='22222222-2222-4222-8222-222222222222';
  const foreignStartKey='33333333-3333-4333-8333-333333333333';
  const rows={
    'work-shift.start.pending':{...owner,idempotencyKey:'44444444-4444-4444-8444-444444444444',body:{warehouse_id:owner.warehouseId},outcome:'UNKNOWN'},
    ['work-shift.start.retained:'+foreignStartKey]:{...foreign,idempotencyKey:foreignStartKey,body:{warehouse_id:foreign.warehouseId},outcome:'UNKNOWN'},
    ['shift.end.check-only:'+JSON.stringify(owner)]:{key:'55555555-5555-4555-8555-555555555555',version:3,shift},
    ['shift.end.check-only:'+JSON.stringify(foreign)]:{key:'66666666-6666-4666-8666-666666666666',version:3,shift:{...shift,auth_session_id:foreign.authSessionId}},
    ['p04.runs.v1/'+draftId]:{id:draftId,identity:{documentId:draftId,scanSessionId:scanId},scope:owner,
      ui:{...initialInboundDraft,warehouseId:owner.warehouseId,name:'Phiếu giữ nguyên'},items:[],rows:[],closed:false,updatedAt:1795399200000,
      pending:{command:'SAVE',key:'77777777-7777-4777-8777-777777777777',version:0,outcome:'UNKNOWN',
        body:{warehouse_id:owner.warehouseId,scan_session_id:scanId,inbound_type:'receipt',supplier_id:null,name:'Phiếu giữ nguyên',note:'Không phát lại',items:[]}}},
  };
  for(const[key,value]of Object.entries(rows))store.setObject(key,value);
  return Object.fromEntries(Object.keys(rows).map(key=>[key,store.getString(key)!]));
}
