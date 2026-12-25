let mockProfile='dev-test';
jest.mock('../src/config/buildProfile',()=>({get BUILD_PROFILE(){return mockProfile;}}));
jest.mock('../src/config/env',()=>({getCurrentEnvironment:jest.fn(()=>({expectedTier:'dev-test',apiBaseUrl:'https://khohoanamdev.lptech.info.vn'}))}));
import {getCurrentEnvironment} from '../src/config/env';
import {notificationDocumentTarget} from '../src/app/ownerNavigation';
const id=(n:number)=>'a0000000-0000-4000-8000-'+String(n).padStart(12,'0');
const subject=()=>({mapping_revision:'p13-notifications-r2',mapping_status:'MAPPED',
 identity_source:'SIGNED_DEV_TEST_READBACK_OWNER',test_context_contract:'notification-dev-readback-v1',business_event_claimed:false,
 requires_subject_revalidation:true,navigation_status:'OWNER_REVALIDATION_REQUIRED',business_type:'OUTBOUND',business_id:id(2),warehouse_id:id(1),
 read_target:{method:'GET',path:'/api/v1/mini-app/outbound-documents/'+id(2),query:{warehouse_id:id(1)}}});
beforeEach(()=>{mockProfile='dev-test';(getCurrentEnvironment as jest.Mock).mockReturnValue({expectedTier:'dev-test',apiBaseUrl:'https://khohoanamdev.lptech.info.vn'});});
test('only the explicit signed diagnostic projection opens a readonly current-warehouse outbound owner',()=>{
 const s=subject();expect(notificationDocumentTarget(s,id(1))).toEqual({kind:'outbound',id:id(2),warehouseId:id(1)});
 expect(s.identity_source).toBe('SIGNED_DEV_TEST_READBACK_OWNER');expect(s.business_event_claimed).toBe(false);
 // No payload.document_id or title/doc-code parsing supplies this route.
 expect(Object.hasOwn(s,'payload')).toBe(false);
});
test('the actual isolated BE response preserves its own provenance and maps without a legacy document payload',()=>{
 const fixture=require('./fixtures/fcmReadback101/isolated-readback-subject.json');
 expect(fixture.evidenceKind).toBe('ISOLATED_NO_REAL_PROVIDER_NOT_LIVE_TEST');
 const s=fixture.subject;
 expect(notificationDocumentTarget(s,s.warehouse_id)).toEqual({kind:'outbound',id:s.business_id,warehouseId:s.warehouse_id});
 expect(s.identity_source).toBe('SIGNED_DEV_TEST_READBACK_OWNER');
 expect(s.business_event_claimed).toBe(false);
});
test.each([
 {test_context_contract:undefined},{test_context_contract:'other'},{business_event_claimed:undefined},{business_event_claimed:true},
 {identity_source:'TITLE'},{identity_source:'SIGNED_UNKNOWN'},{business_type:'INBOUND'},{business_type:'WARRANTY'},
 {mapping_revision:'future'},{mapping_status:'UNMAPPED'},{requires_subject_revalidation:false},{navigation_status:'DIRECT'},
 {business_id:'PX-20261128194848'},{warehouse_id:id(3)},
 {read_target:{method:'POST',path:'/api/v1/mini-app/outbound-documents/'+id(2),query:{warehouse_id:id(1)}}},
 {read_target:{method:'GET',path:'https://other.invalid/api/v1/mini-app/outbound-documents/'+id(2),query:{warehouse_id:id(1)}}},
 {read_target:{method:'GET',path:'/api/v1/mini-app/outbound-documents/'+id(3),query:{warehouse_id:id(1)}}},
 {read_target:{method:'GET',path:'/api/v1/mini-app/outbound-documents/'+id(2),query:{warehouse_id:id(1),token:'not-allowed'}}},
])('rejects incomplete, forged or cross-scope diagnostic mapping %j',patch=>{
 expect(notificationDocumentTarget({...subject(),...patch},id(1))).toBeUndefined();
});
test('a selected-warehouse change cannot reuse the diagnostic target',()=>{
 expect(notificationDocumentTarget(subject(),id(3))).toBeUndefined();expect(notificationDocumentTarget(subject(),undefined)).toBeUndefined();
});
test('production build/origin/tier never admits the DEV diagnostic branch',()=>{
 mockProfile='production';expect(notificationDocumentTarget(subject(),id(1))).toBeUndefined();mockProfile='dev-test';
 (getCurrentEnvironment as jest.Mock).mockReturnValue({expectedTier:'production',apiBaseUrl:'https://khohoanamdev.lptech.info.vn'});
 expect(notificationDocumentTarget(subject(),id(1))).toBeUndefined();
 (getCurrentEnvironment as jest.Mock).mockReturnValue({expectedTier:'dev-test',apiBaseUrl:'https://other.invalid'});
 expect(notificationDocumentTarget(subject(),id(1))).toBeUndefined();
});
