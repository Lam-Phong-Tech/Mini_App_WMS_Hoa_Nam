import {NativeModules,Platform} from 'react-native';
import {launchImageLibrary} from 'react-native-image-picker';
import {pickP12Attachment} from '../src/native/p12AttachmentPicker.ios';
import {hashAttachmentFile,uploadOwnerAttachment} from '../src/services/wms/warrantyWrite';
import {profileErrorMessage,validateAvatarSelection,PROFILE_AVATAR_MIMES} from '../src/services/wms/profile';
import {toPicked} from '../src/features/warranty/attachmentPicker';
import {setSession,clearSession} from '../src/auth/session';
import {createMemoryBackend,createStorage,setAppStorageForTesting} from '../src/storage/storage';

// Resolve the same iOS wrapper Metro uses. Only the native bridge is mocked.
jest.mock('../src/native/p12Files',()=>jest.requireActual('../src/native/p12Files.ios'));
const originalOs=Object.getOwnPropertyDescriptor(Platform,'OS');
const originalDocuments=NativeModules.P12Documents;
const originalFetch=global.fetch;
beforeEach(()=>{
 setAppStorageForTesting(createStorage(createMemoryBackend()));
 Object.defineProperty(Platform,'OS',{configurable:true,value:'ios'});
 NativeModules.P12Documents={hashFile:jest.fn(async()=>({sha256:'a'.repeat(64),bytes:128}))};
 global.fetch=jest.fn(async()=>{throw Error('Native file preflight must not use fetch/Blob.arrayBuffer');}) as typeof fetch;
 (launchImageLibrary as jest.Mock).mockReset();
});
afterEach(()=>{clearSession();if(originalOs)Object.defineProperty(Platform,'OS',originalOs);NativeModules.P12Documents=originalDocuments;global.fetch=originalFetch;jest.restoreAllMocks();});

test('iPhone SDK image/jpg selection becomes canonical JPEG and validates as an avatar',async()=>{
 (launchImageLibrary as jest.Mock).mockResolvedValue({assets:[{uri:'file:///private/tmp/qa-image.jpg',fileName:'qa-image.jpg',type:'image/jpg',fileSize:128}]});
 const selected=await pickP12Attachment(PROFILE_AVATAR_MIMES);
 expect(selected?.file.type).toBe('image/jpeg');
 expect(await validateAvatarSelection(selected!)).toEqual({mime:'image/jpeg',name:'qa-image.jpg'});
 expect(global.fetch).not.toHaveBeenCalled();
});

test('unsupported photo selection has a specific safe error instead of the generic account message',async()=>{
 (launchImageLibrary as jest.Mock).mockResolvedValue({assets:[{uri:'file:///private/tmp/qa.gif',fileName:'qa.gif',type:'image/gif',fileSize:128}]});
 const error=await pickP12Attachment(PROFILE_AVATAR_MIMES).then(()=>undefined,cause=>cause);
 expect(error).toMatchObject({code:'P12_PHOTO_UNSUPPORTED'});
 expect(profileErrorMessage(error)).not.toBe('Không xử lý được thông tin tài khoản.');
 expect(global.fetch).not.toHaveBeenCalled();
});

test('the warranty media picker uses the same JPEG alias normalization',()=>{
 expect(toPicked({uri:'file:///private/tmp/qa-image.jpg',fileName:'qa-image.jpg',type:'image/jpg',fileSize:128})?.file.type).toBe('image/jpeg');
});

test.each(['application/pdf','image/jpeg','video/mp4'])('iOS %s hashes actual selected URI through the native module without browser Blob APIs',async type=>{
 const file={uri:'file:///private/tmp/qa-selected-source',name:'qa-selected-source',type};
 await expect(hashAttachmentFile(file)).resolves.toBe('a'.repeat(64));
 expect(NativeModules.P12Documents.hashFile).toHaveBeenCalledWith(file.uri);
 expect(global.fetch).not.toHaveBeenCalled();
});

test('native source refusal is kept as a failure; no alternate read or upload follows',async()=>{
 const refusal=Object.assign(new Error('Tệp chưa được chọn trong ứng dụng.'),{code:'P12_FILE_FORBIDDEN'});
 NativeModules.P12Documents.hashFile.mockRejectedValue(refusal);
 await expect(hashAttachmentFile({uri:'file:///not-owned/qa.pdf',name:'qa.pdf',type:'application/pdf'})).rejects.toBe(refusal);
 expect(global.fetch).not.toHaveBeenCalled();
});

const parent='11111111-1111-4111-8111-111111111111',warehouse='22222222-2222-4222-8222-222222222222';
function ownerSession(){setSession({accessToken:'QA_FIXTURE_ONLY',userId:'33333333-3333-4333-8333-333333333333',authSessionId:'44444444-4444-4444-8444-444444444444',activeWarehouseId:warehouse});}
const key='55555555-5555-4555-8555-555555555555';
test('iOS owner upload rejects changed bytes before dispatch and retains the original request identity',async()=>{
 ownerSession();const client={request:jest.fn()};
 await expect(uploadOwnerAttachment('inbound',parent,{uri:'file:///private/tmp/qa.pdf',name:'qa.pdf',type:'application/pdf'},
  {warehouseId:warehouse,idempotencyKey:key,expectedSha256:'b'.repeat(64)},client)).rejects.toMatchObject({code:'P18_FILE_CHANGED'});
 expect(client.request).not.toHaveBeenCalled();expect(global.fetch).not.toHaveBeenCalled();
});
test.each([['inbound','application/pdf',16*1024*1024],['warranty','video/mp4',301*1024*1024]] as const)('iOS %s enforces owner byte limit from the native source before dispatch',async(owner,type,bytes)=>{
 ownerSession();NativeModules.P12Documents.hashFile.mockResolvedValue({sha256:'a'.repeat(64),bytes});const client={request:jest.fn()};
 await expect(uploadOwnerAttachment(owner,parent,{uri:'file:///private/tmp/qa-source',name:'qa-source',type},
  {warehouseId:warehouse,idempotencyKey:key,expectedSha256:'a'.repeat(64)},client)).rejects.toMatchObject({code:'P18_FILE_TOO_LARGE'});
 expect(client.request).not.toHaveBeenCalled();expect(global.fetch).not.toHaveBeenCalled();
});
