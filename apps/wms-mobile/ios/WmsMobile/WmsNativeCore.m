#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <Security/Security.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTUtils.h>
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
  if(![@[@"controls",@"dialog-wide",@"dialog-narrow",@"vision",@"push-policy",@"device-trust",@"auth-align",@"auth-keyboard",@"file-preflight"] containsObject:stage] || ![NSJSONSerialization isValidJSONObject:metrics]) {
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
RCT_REMAP_METHOD(authDeviceProtection, authDeviceProtection:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSDictionary *q=@{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,
    (__bridge id)kSecAttrService:@"vn.info.lptech.wmshoanam.auth-device-trust",
    (__bridge id)kSecAttrAccount:@"trust:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    (__bridge id)kSecReturnAttributes:@YES,(__bridge id)kSecMatchLimit:(__bridge id)kSecMatchLimitOne};
  CFTypeRef result=NULL;OSStatus status=SecItemCopyMatching((__bridge CFDictionaryRef)q,&result);
  // Return only the OS status and protection flags for this synthetic QA item.
  // No value, user account, installation identity or refresh token is exposed.
  if(status!=errSecSuccess){resolve(@{@"readStatus":@(status),@"thisDeviceOnly":@NO,@"notSynchronizable":@NO});return;}
  NSDictionary *attrs=CFBridgingRelease(result);
  resolve(@{@"readStatus":@(status),@"thisDeviceOnly":@([attrs[(__bridge id)kSecAttrAccessible] isEqual:(__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]),
    @"notSynchronizable":[attrs[(__bridge id)kSecAttrSynchronizable] boolValue]?@NO:@YES});
}
RCT_REMAP_METHOD(waitForCapture, waitForStageCapture:(NSString *)stage resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(![@[@"controls",@"dialog-wide",@"dialog-narrow",@"vision",@"push-policy",@"device-trust",@"auth-align",@"auth-keyboard",@"file-preflight"] containsObject:stage]){reject(@"QA_INVALID",@"Invalid evidence stage",nil);return;}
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
RCT_REMAP_METHOD(emptyAuthFieldRects, emptyAuthFieldRects:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  dispatch_async(dispatch_get_main_queue(),^{
    UIWindow *window=RCTPresentedViewController().view.window;
    if(!window){reject(@"QA_WINDOW_UNAVAILABLE",@"Owned QA window unavailable",nil);return;}
    NSMutableArray *fields=[NSMutableArray new];
    NSDictionary *(^rect)(CGRect)=^NSDictionary *(CGRect r){return @{@"x":@(r.origin.x),@"y":@(r.origin.y),@"width":@(r.size.width),@"height":@(r.size.height)};};
    __block void (^visit)(UIView *);
    visit=^(UIView *view){
      if([view isKindOfClass:UITextField.class]){
        UITextField *field=(UITextField *)view;NSString *kind=[field.placeholder isEqualToString:@"Nhập email"]?@"email":[field.placeholder isEqualToString:@"Nhập mật khẩu"]?@"password":nil;
        // This synthetic empty-login inspector never exports an entered value.
        if(kind && field.text.length==0){UIFont *font=field.font;
          CGRect inWindow=[field convertRect:field.bounds toView:window];
          CGRect onScreen=[window convertRect:inWindow toCoordinateSpace:window.screen.coordinateSpace];
          [fields addObject:@{@"kind":kind,@"frame":rect(onScreen),@"frameInWindow":rect(inWindow),
            @"placeholderRect":rect([field placeholderRectForBounds:field.bounds]),@"fontSize":@(font.pointSize),
            @"fontDescender":@(font.descender),@"fontLineHeight":@(font.lineHeight),@"verticalAlignment":@(field.contentVerticalAlignment)}];
        }
      }
      for(UIView *child in view.subviews)visit(child);
    };
    visit(window);visit=nil;
    resolve(@{@"fields":fields,@"window":@{@"width":@(window.screen.bounds.size.width),@"height":@(window.screen.bounds.size.height)},@"windowFrame":rect(window.frame),@"windowBounds":rect(window.bounds),@"safeAreaTop":@(window.safeAreaInsets.top),@"enteredValuesExported":@NO});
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
static NSString * const HNAuthDeviceKeychainService = @"vn.info.lptech.wmshoanam.auth-device-trust";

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
- (NSDictionary *)deviceQuery:(NSString *)account {
  return @{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,
    (__bridge id)kSecAttrService:HNAuthDeviceKeychainService,(__bridge id)kSecAttrAccount:account};
}
- (NSString *)deviceValue:(NSString *)account status:(OSStatus *)status {
  NSMutableDictionary *q=[[self deviceQuery:account] mutableCopy];
  q[(__bridge id)kSecReturnData]=@YES;q[(__bridge id)kSecMatchLimit]=(__bridge id)kSecMatchLimitOne;
  CFTypeRef value=NULL;*status=SecItemCopyMatching((__bridge CFDictionaryRef)q,&value);
  if(*status!=errSecSuccess)return nil;
  NSData *data=CFBridgingRelease(value);
  NSString *text=[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
  if(!text)*status=errSecDecode;return text;
}
- (OSStatus)writeDeviceValue:(NSString *)account text:(NSString *)text {
  NSData *data=[text dataUsingEncoding:NSUTF8StringEncoding];if(!data.length||data.length>4096)return errSecParam;
  NSDictionary *q=[self deviceQuery:account];NSDictionary *attrs=@{(__bridge id)kSecValueData:data};
  OSStatus status=SecItemUpdate((__bridge CFDictionaryRef)q,(__bridge CFDictionaryRef)attrs);
  if(status==errSecItemNotFound){
    NSMutableDictionary *entry=[q mutableCopy];[entry addEntriesFromDictionary:attrs];
    entry[(__bridge id)kSecAttrAccessible]=(__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;
    entry[(__bridge id)kSecAttrSynchronizable]=@NO;status=SecItemAdd((__bridge CFDictionaryRef)entry,NULL);
  }
  return status;
}
- (BOOL)validDeviceAccount:(NSString *)account {
  return [account isKindOfClass:NSString.class]&&[account rangeOfString:@"^[0-9a-f]{64}$" options:NSRegularExpressionSearch].location!=NSNotFound;
}
RCT_REMAP_METHOD(getDeviceIdentity, getDeviceIdentity:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  OSStatus status;NSString *value=[self deviceValue:@"installation-id" status:&status];
  if(status==errSecItemNotFound){
    value=NSUUID.UUID.UUIDString.lowercaseString;status=[self writeDeviceValue:@"installation-id" text:value];
  }
  if(status!=errSecSuccess||![[NSUUID alloc] initWithUUIDString:value]){
    reject(@"DEVICE_IDENTITY_UNAVAILABLE",@"Không đọc được định danh thiết bị bảo mật.",nil);return;
  }
  resolve(value);
}
RCT_REMAP_METHOD(getDeviceTrust, getDeviceTrust:(NSString *)account resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(![self validDeviceAccount:account]){reject(@"DEVICE_TRUST_ACCOUNT_INVALID",@"Chỉ mục tài khoản không hợp lệ.",nil);return;}
  OSStatus status;NSString *value=[self deviceValue:[@"trust:" stringByAppendingString:account] status:&status];
  if(status==errSecItemNotFound){resolve(NSNull.null);return;}
  if(status!=errSecSuccess){reject(@"DEVICE_TRUST_READ_FAILED",@"Không đọc được xác minh thiết bị bảo mật.",nil);return;}
  resolve(value);
}
RCT_REMAP_METHOD(setDeviceTrust, setDeviceTrust:(NSString *)account value:(NSString *)value resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(![self validDeviceAccount:account]||[self writeDeviceValue:[@"trust:" stringByAppendingString:account] text:value]!=errSecSuccess){
    reject(@"DEVICE_TRUST_WRITE_FAILED",@"Không lưu được xác minh thiết bị bảo mật.",nil);return;
  }
  resolve(nil);
}
RCT_REMAP_METHOD(clearDeviceTrust, clearDeviceTrust:(NSString *)account resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(![self validDeviceAccount:account]){reject(@"DEVICE_TRUST_ACCOUNT_INVALID",@"Chỉ mục tài khoản không hợp lệ.",nil);return;}
  OSStatus status=SecItemDelete((__bridge CFDictionaryRef)[self deviceQuery:[@"trust:" stringByAppendingString:account]]);
  if(status!=errSecSuccess&&status!=errSecItemNotFound){reject(@"DEVICE_TRUST_CLEAR_FAILED",@"Không bỏ được xác minh thiết bị bảo mật.",nil);return;}
  resolve(nil);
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
