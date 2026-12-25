import {p23V4Evidence,p23V4Events} from '../src/services/wms/p23V4Projection';
import {p23R2Detail} from './fixtures/p23R2';
import {id} from './fixtures/p09Mock';

const permissions=['history.read','inventory.view','inventory.trace','iam.user.view','documents.read','outbound.view'];
const scanTime='2026-10-15T03:45:56.123000Z';
const directory=(userId:string|null,status='CURRENT_DIRECTORY_FOR_RECORDED_ID')=>({source:'app_user.display_name',status,subjectUserId:userId});
function event():any {
 const e=p23R2Detail().events[0];
 return {...e,scannedAt:scanTime,fieldSources:{...e.fieldSources,scannedAt:{...e.fieldSources.scannedAt,source:e.sourceTable+'.scanned_at',status:'RECORDED'}},
  recorderReference:{...e.recorderReference,userId:id(12),currentDirectoryName:'Người ghi nhận đúng ID',fieldSources:{currentDirectoryName:directory(id(12))}}};
}
function batch():any {
 const b=p23R2Detail().batch;
 return {...b,recorders:[event().recorderReference],actor:{...b.actor,currentDirectoryName:'Người tạo riêng',fieldSources:{currentDirectoryName:directory(b.actor.userId)}},
  scanActivity:{...b.scanActivity,eventCount:1,firstScannedAt:null,lastScannedAt:null,status:'RECORDED_SCAN_EVENTS',recordedSourceTimestampRange:{...b.scanActivity.recordedSourceTimestampRange,first:scanTime,last:scanTime}}};
}

test('R2 source timestamp range stays distinct from original scan range; recorder names retain exact recorded IDs',()=>{
  const b=batch();const decoded=p23V4Evidence(b,b.warehouseId,permissions);
  expect(decoded.scanActivity).toEqual(b.scanActivity);
  expect(decoded.creator.currentDirectoryName).toBe('Người tạo riêng');
  expect(decoded.scanners).toBeNull();expect(decoded.recorders?.[0]).toMatchObject({userId:id(12),displayName:null,currentDirectoryName:'Người ghi nhận đúng ID'});
  expect(decoded.recorders?.[0].userId).not.toBe(decoded.creator.userId);
  const e=event();const actual=p23V4Events([e],e.sessionId,b.warehouseId,permissions)[0];
  expect(actual.scannedAt).toBe(scanTime);expect(actual.occurredAt).toBe(e.occurredAt);
  expect(actual.actor.displayName).toBeNull();expect(actual.actor.currentDirectoryName).toBeUndefined();expect(actual.recorderReference?.currentDirectoryName).toBe('Người ghi nhận đúng ID');
});
test('current directory names require separate permission',()=>{
  const e=event(),b=batch();
  expect(()=>p23V4Events([e],e.sessionId,b.warehouseId,['history.read','inventory.view','inventory.trace'])).toThrow();
  expect(()=>p23V4Evidence(b,b.warehouseId,['history.read','inventory.view','inventory.trace'])).toThrow();
});
test('a directory name cannot be assigned to a different actor ID',()=>{
  const e=event();e.recorderReference.fieldSources.currentDirectoryName.subjectUserId=id(13);
  expect(()=>p23V4Events([e],e.sessionId,batch().warehouseId,permissions)).toThrow();
});
test.each(['2026-10-15 03:45:56','2026-02-30T03:45:56Z'])('unqualified or invalid scannedAt is rejected: %s',time=>{
  const e=event();e.scannedAt=time;
  expect(()=>p23V4Events([e],e.sessionId,batch().warehouseId,permissions)).toThrow();
});
test('a scan clock cannot be sourced from a creator/profile field',()=>{
  const e=event();e.fieldSources.scannedAt.source='app_user.created_at';
  expect(()=>p23V4Events([e],e.sessionId,batch().warehouseId,permissions)).toThrow();
});
test.each([
  {eventCount:1,firstScannedAt:scanTime,lastScannedAt:scanTime,status:'NO_RECORDED_SCANS'},
  {eventCount:1,firstScannedAt:scanTime,lastScannedAt:scanTime,status:'PARTIAL_SOURCE'},
  {eventCount:1,firstScannedAt:'2026-10-15T03:46:00Z',lastScannedAt:scanTime,status:'RECORDED_SCAN_EVENTS'},
])('inconsistent activity evidence fails closed',activity=>{
  const b=batch();b.scanActivity={...b.scanActivity,...activity};
  expect(()=>p23V4Evidence(b,b.warehouseId,permissions)).toThrow();
});
test('known recorded events without scan timestamps never fall back to batch creation time',()=>{
  const b=batch();b.scanActivity.firstScannedAt=null;b.scanActivity.lastScannedAt=null;b.scanActivity.timestampCoverage='MISSING_OR_PARTIAL_SCANNED_AT';b.scanActivity.recordedSourceTimestampRange.first=null;b.scanActivity.recordedSourceTimestampRange.last=null;
  const d=p23V4Evidence(b,b.warehouseId,permissions);
  expect(d.scanActivity?.eventCount).toBe(1);expect(d.scanActivity?.firstScannedAt).toBeNull();expect(d.scanActivity?.lastScannedAt).toBeNull();
});
test('R2 null scanner remains separate and a redacted recorder label stays null',()=>{
  const b:any=p23R2Detail().batch;
  expect(p23V4Evidence(b,b.warehouseId,permissions).scanners).toBeNull();
  const e=event();e.recorderReference.currentDirectoryName=null;e.recorderReference.fieldSources.currentDirectoryName=directory(id(12),'REDACTED_PERMISSION');
  expect(p23V4Events([e],e.sessionId,b.warehouseId,permissions.filter(p=>p!=='iam.user.view'))[0].recorderReference?.currentDirectoryName).toBeNull();
});
