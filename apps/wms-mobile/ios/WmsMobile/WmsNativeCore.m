#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <Security/Security.h>
#import <React/RCTBridgeModule.h>
#import "WmsPush.h"

#if HN_IOS_UI_REGRESSION
@import CoreImage;
// This module is compiled only in the owned simulator evidence build. It is
// absent from the production archive and never reads warehouse/account data.
@interface WmsIOSRegressionEvidence : NSObject <RCTBridgeModule>
@end
@implementation WmsIOSRegressionEvidence
RCT_EXPORT_MODULE(WmsIOSRegressionEvidence)
+ (BOOL)requiresMainQueueSetup {return NO;}
RCT_REMAP_METHOD(write, writeStage:(NSString *)stage metrics:(NSDictionary *)metrics resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(![@[@"controls",@"dialog-wide",@"dialog-narrow",@"vision",@"push-policy",@"auth-keyboard"] containsObject:stage] || ![NSJSONSerialization isValidJSONObject:metrics]) {
    reject(@"QA_INVALID",@"Invalid evidence stage",nil);return;
  }
  NSData *data=[NSJSONSerialization dataWithJSONObject:metrics options:0 error:nil];
  if(data.length>65536){reject(@"QA_LIMIT",@"Evidence limit",nil);return;}
  NSURL *cache=[NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  [NSFileManager.defaultManager createDirectoryAtURL:cache withIntermediateDirectories:YES attributes:nil error:nil];
  BOOL ok=[data writeToURL:[cache URLByAppendingPathComponent:[NSString stringWithFormat:@"ios-ui-%@.json",stage]] options:NSDataWritingAtomic error:nil];
  if(!ok){reject(@"QA_WRITE",@"Evidence write failed",nil);return;}resolve(@YES);
}
RCT_REMAP_METHOD(notificationPolicy, policy:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  dispatch_async(dispatch_get_main_queue(),^{resolve([HnNotificationPushCoordinator policyRegression]);});
}
RCT_REMAP_METHOD(waitForCapture, waitForStageCapture:(NSString *)stage resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(![@[@"controls",@"dialog-wide",@"dialog-narrow",@"vision",@"push-policy",@"auth-keyboard"] containsObject:stage]){reject(@"QA_INVALID",@"Invalid evidence stage",nil);return;}
  NSURL *cache=[NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  NSURL *ack=[cache URLByAppendingPathComponent:[NSString stringWithFormat:@"ios-ui-%@.captured",stage]];
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
    for(NSUInteger tick=0;tick<400;tick++){
      if([NSFileManager.defaultManager fileExistsAtPath:ack.path]){resolve(@YES);return;}
      [NSThread sleepForTimeInterval:0.1];
    }
    reject(@"QA_CAPTURE_TIMEOUT",@"Native screenshot acknowledgement timed out",nil);
  });
}
RCT_REMAP_METHOD(prepareQrFixture, prepareQrFixture:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSData *payload=[@"HN-IOS-QA-OPTICAL-20261204" dataUsingEncoding:NSUTF8StringEncoding];
  CIFilter *filter=[CIFilter filterWithName:@"CIQRCodeGenerator"];
  [filter setValue:payload forKey:@"inputMessage"];[filter setValue:@"M" forKey:@"inputCorrectionLevel"];
  CIImage *image=[filter.outputImage imageByApplyingTransform:CGAffineTransformMakeScale(12,12)];
  CGRect extent=CGRectInset(image.extent,-48,-48);
  CIImage *white=[[CIImage imageWithColor:[CIColor colorWithRed:1 green:1 blue:1]] imageByCroppingToRect:extent];
  image=[image imageByCompositingOverImage:white];
  CIContext *context=[CIContext contextWithOptions:@{kCIContextUseSoftwareRenderer:@YES}];
  CGImageRef cg=[context createCGImage:image fromRect:extent];
  if(!cg){reject(@"QA_QR_IMAGE",@"Cannot create optical fixture",nil);return;}
  NSData *data=UIImagePNGRepresentation([UIImage imageWithCGImage:cg]);CGImageRelease(cg);
  NSURL *cache=[NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  NSURL *url=[cache URLByAppendingPathComponent:@"ios-ui-qr-proof.png"];
  if(![data writeToURL:url options:NSDataWritingAtomic error:nil]){reject(@"QA_QR_WRITE",@"Cannot prepare optical fixture",nil);return;}
  resolve(url.absoluteString);
}
@end
#endif

static NSString * const HNKeychainService = @"vn.info.lptech.wmshoanam.session";

@interface WmsSecureSession : NSObject <RCTBridgeModule>
@end

@interface WmsBuildDiagnostics : NSObject <RCTBridgeModule>
@end
@implementation WmsBuildDiagnostics
RCT_EXPORT_MODULE(WmsBuildDiagnostics)
+ (BOOL)requiresMainQueueSetup {return NO;}
RCT_EXPORT_METHOD(recordReadiness:(NSDictionary *)modules) {
  NSArray *names=@[@"WmsSecureSession",@"P14RecoveryEntropy",@"P12Documents",@"P18Preview",@"WmsNfc",@"WmsMediaPermissions",@"HNImageQrScanner"];
  if(modules.count!=names.count)return;NSMutableDictionary *checked=[NSMutableDictionary new];
  for(NSString *name in names){id value=modules[name];if(![value isKindOfClass:NSNumber.class] || ([value intValue]!=0&&[value intValue]!=1))return;checked[name]=@([value boolValue]);}
  NSDictionary *record=@{@"modules":checked,@"physicalNfcConfigured":@NO,@"pushConfigured":@([HnNotificationPushCoordinator configured]),
    @"bundleId":NSBundle.mainBundle.bundleIdentifier?:@"",@"version":[NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleShortVersionString"]?:@""};
  NSData *data=[NSJSONSerialization dataWithJSONObject:record options:0 error:nil];
  NSURL *cache=[NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  if(![NSFileManager.defaultManager createDirectoryAtURL:cache withIntermediateDirectories:YES attributes:nil error:nil])return;
  [data writeToURL:[cache URLByAppendingPathComponent:@"ios-bridge-readiness.json"] options:NSDataWritingAtomic error:nil];
}
@end
@implementation WmsSecureSession
RCT_EXPORT_MODULE(WmsSecureSession)
+ (BOOL)requiresMainQueueSetup { return NO; }
- (NSDictionary *)query {
  return @{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,
    (__bridge id)kSecAttrService:HNKeychainService, (__bridge id)kSecAttrAccount:@"refresh-token"};
}
RCT_REMAP_METHOD(getRefreshToken, getToken:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSMutableDictionary *q=[[self query] mutableCopy];q[(__bridge id)kSecReturnData]=@YES;
  q[(__bridge id)kSecMatchLimit]=(__bridge id)kSecMatchLimitOne;
  CFTypeRef result=NULL;OSStatus status=SecItemCopyMatching((__bridge CFDictionaryRef)q,&result);
  if(status==errSecItemNotFound){resolve([NSNull null]);return;}
  if(status!=errSecSuccess){reject(@"SECURE_SESSION_READ_FAILED",@"Không đọc được phiên bảo mật.",nil);return;}
  NSData *bytes=CFBridgingRelease(result);NSString *token=[[NSString alloc] initWithData:bytes encoding:NSUTF8StringEncoding];
  if(!token){reject(@"SECURE_SESSION_READ_FAILED",@"Phiên bảo mật chưa hợp lệ.",nil);return;}resolve(token);
}
RCT_REMAP_METHOD(setRefreshToken, setToken:(NSString *)token resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSData *bytes=[token dataUsingEncoding:NSUTF8StringEncoding];
  if(!bytes.length || bytes.length>32768){reject(@"SECURE_SESSION_INVALID",@"Phiên bảo mật chưa hợp lệ.",nil);return;}
  NSDictionary *q=[self query];NSDictionary *attrs=@{(__bridge id)kSecValueData:bytes};
  OSStatus status=SecItemUpdate((__bridge CFDictionaryRef)q,(__bridge CFDictionaryRef)attrs);
  if(status==errSecItemNotFound){NSMutableDictionary *item=[q mutableCopy];[item addEntriesFromDictionary:attrs];
    item[(__bridge id)kSecAttrAccessible]=(__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;
    item[(__bridge id)kSecAttrSynchronizable]=@NO;status=SecItemAdd((__bridge CFDictionaryRef)item,NULL);}
  if(status!=errSecSuccess){reject(@"SECURE_SESSION_WRITE_FAILED",@"Không lưu được phiên bảo mật.",nil);return;}resolve(nil);
}
RCT_REMAP_METHOD(clearRefreshToken, clearToken:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  OSStatus status=SecItemDelete((__bridge CFDictionaryRef)[self query]);
  if(status!=errSecSuccess && status!=errSecItemNotFound){reject(@"SECURE_SESSION_CLEAR_FAILED",@"Không xóa được phiên bảo mật.",nil);return;}resolve(nil);
}
@end

@interface P14RecoveryEntropy : NSObject <RCTBridgeModule>
@end
@implementation P14RecoveryEntropy
RCT_EXPORT_MODULE(P14RecoveryEntropy)
+ (BOOL)requiresMainQueueSetup { return NO; }
RCT_REMAP_METHOD(createIdentity, createIdentity:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  unsigned char bytes[32];if(SecRandomCopyBytes(kSecRandomDefault,sizeof(bytes),bytes)!=errSecSuccess){
    reject(@"RECOVERY_ENTROPY_UNAVAILABLE",@"Không tạo được mã bảo vệ yêu cầu.",nil);return;}
  NSString *proof=[[[[NSData dataWithBytes:bytes length:sizeof(bytes)] base64EncodedStringWithOptions:0]
    stringByReplacingOccurrencesOfString:@"+" withString:@"-"] stringByReplacingOccurrencesOfString:@"/" withString:@"_"];
  proof=[proof stringByReplacingOccurrencesOfString:@"=" withString:@""];
  resolve(@{@"operationId":[NSUUID.UUID.UUIDString lowercaseString],@"proof":proof});
}
@end

// Lists/history stay available. Physical NFC is explicitly not configured in this first iOS beta.
// Never invent a hardware UID or claim an iPhone lacks NFC hardware.
@interface WmsNfc : NSObject <RCTBridgeModule>
@end
@implementation WmsNfc
RCT_EXPORT_MODULE(WmsNfc)
+ (BOOL)requiresMainQueueSetup { return YES; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }
RCT_REMAP_METHOD(copyIdentifier, copyIdentifier:(NSString *)value resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(!value.length || value.length>4096){reject(@"COPY_INVALID",@"Mã sao chép chưa hợp lệ.",nil);return;}
  UIPasteboard.generalPasteboard.string=value;resolve(nil);
}
RCT_REMAP_METHOD(getStatus, getStatus:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {resolve(@{@"status":@"unavailable"});}
RCT_REMAP_METHOD(readTag, readTag:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {reject(@"NFC_IOS_NOT_CONFIGURED",@"Đọc thẻ NFC chưa được cấu hình trong bản iOS thử nghiệm này.",nil);}
RCT_REMAP_METHOD(writeNdefText, writeText:(NSString *)payload resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {reject(@"NFC_IOS_NOT_CONFIGURED",@"Ghi thẻ NFC chưa được cấu hình trong bản iOS thử nghiệm này.",nil);}
RCT_REMAP_METHOD(writeNdefTextToTag, writeText:(NSString *)payload expectedUid:(NSString *)uid remainingMs:(double)remaining resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {reject(@"NFC_IOS_NOT_CONFIGURED",@"Ghi thẻ NFC chưa được cấu hình trong bản iOS thử nghiệm này.",nil);}
RCT_EXPORT_METHOD(cancel) {}
@end
