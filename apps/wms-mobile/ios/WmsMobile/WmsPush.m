#import "WmsPush.h"
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <UserNotifications/UserNotifications.h>
#import <Security/Security.h>
#import <FirebaseCore/FirebaseCore.h>
#import <FirebaseMessaging/FirebaseMessaging.h>

static NSString * const HNPushPrefix = @"hn.push.ios.v1.";
static NSString * const HNPushService = @"vn.info.lptech.wmshoanam.push-installation";
static __weak RCTEventEmitter *HNPushEmitter;
static BOOL HNHasListeners = NO;
static BOOL HNForegroundReady = NO;
static BOOL HNConfigured = NO;
static BOOL HNAPNSReady = NO;
static BOOL HNAsking = NO;
static NSMutableArray *HNPermissionWaiters;
static NSMutableArray *HNTokenWaiters;
static NSUInteger HNTokenGeneration = 0;

static NSUserDefaults *HNDefaults(void) { return NSUserDefaults.standardUserDefaults; }
static NSString *HNKey(NSString *name) { return [HNPushPrefix stringByAppendingString:name]; }
static NSDictionary *HNDict(id value) { return [value isKindOfClass:NSDictionary.class] ? value : nil; }
static BOOL HNString(id v, NSUInteger max) { return [v isKindOfClass:NSString.class] && [v length]>0 && [v length]<=max; }
static BOOL HNUUID(id v) {return HNString(v,36) && [v length]==36 && [[NSUUID alloc] initWithUUIDString:v]!=nil;}
static BOOL HNNumber(id v) {return [v isKindOfClass:NSNumber.class] && isfinite([v doubleValue]) && [v doubleValue]>=0 && floor([v doubleValue])==[v doubleValue] && [v doubleValue]<=9007199254740991.0;}
static NSDictionary *HNBinding(id value) {
  NSDictionary *v=HNDict(value);
  return HNUUID(v[@"registrationId"]) && HNNumber(v[@"bindingVersion"]) && [v[@"bindingVersion"] doubleValue]>=1
    ? @{ @"registrationId":v[@"registrationId"], @"bindingVersion":v[@"bindingVersion"] } : nil;
}
static BOOL HNSame(id a,id b) {NSDictionary *aa=HNBinding(a),*bb=HNBinding(b);return aa && bb && [aa isEqual:bb];}
static BOOL HNScope(id v) {return HNDict(v) && HNString(v[@"userId"],128) && HNString(v[@"authSessionId"],128);}
static BOOL HNSameScope(id a,id b) {return HNScope(a)&&HNScope(b)&&[a[@"userId"] isEqual:b[@"userId"]]&&[a[@"authSessionId"] isEqual:b[@"authSessionId"]];}
static NSDictionary *HNActive(void) {return HNDict([HNDefaults() objectForKey:HNKey(@"active")]);}
static void HNEmit(NSString *name,id value) {if(HNHasListeners && HNPushEmitter) [HNPushEmitter sendEventWithName:name body:value?:NSNull.null];}
static void HNClearLocalBinding(void) {
  [HNDefaults() removeObjectForKey:HNKey(@"binding")];
  [HNDefaults() removeObjectForKey:HNKey(@"click")];
  [UNUserNotificationCenter.currentNotificationCenter removeAllDeliveredNotifications];
}
static NSDictionary *HNPreference(NSDictionary *scope) {
  NSDictionary *stored=HNDict([HNDefaults() objectForKey:HNKey([@"preference." stringByAppendingString:scope[@"userId"]])]);
  NSDictionary *active=HNActive();
  return @{ @"userId":scope[@"userId"],@"authSessionId":scope[@"authSessionId"],
    @"enabled":stored[@"enabled"]?([stored[@"enabled"] boolValue]?@YES:@NO):@YES,@"revision":stored[@"revision"]?:@0,
    @"active":HNSameScope(scope,active)?@YES:@NO };
}
static BOOL HNReceivingEnabled(void) {
  NSDictionary *scope=HNActive();if(!HNScope(scope))return NO;
  NSDictionary *pref=HNPreference(scope);return [pref[@"active"] boolValue]&&[pref[@"enabled"] boolValue];
}
static void HNFinishTokens(NSString *token);
static void HNStopRemoteRegistration(void) {
  HNAPNSReady=NO;HNFinishTokens(nil);
  if(HNConfigured)FIRMessaging.messaging.autoInitEnabled=NO;
  [UIApplication.sharedApplication unregisterForRemoteNotifications];
}
static NSDictionary *HNPayload(NSDictionary *input,BOOL allowExpired) {
  if(!HNDict(input) || ![@[@"notification-delivery-v1",@"notification-delivery-v2"] containsObject:input[@"contract"]])return nil;
  for(NSString *key in @[@"delivery_id",@"recipient_id",@"registration_id"])if(!HNUUID(input[key]))return nil;
  NSString *version=input[@"binding_version"],*expiry=input[@"expires_at"];
  if(!HNString(version,16) || [version rangeOfString:@"^[1-9][0-9]*$" options:NSRegularExpressionSearch].location==NSNotFound || version.doubleValue>9007199254740991.0 || !HNString(expiry,64))return nil;
  NSISO8601DateFormatter *f=[NSISO8601DateFormatter new];f.formatOptions=NSISO8601DateFormatWithInternetDateTime|NSISO8601DateFormatWithFractionalSeconds;
  NSDate *date=[f dateFromString:expiry];if(!date){f.formatOptions=NSISO8601DateFormatWithInternetDateTime;date=[f dateFromString:expiry];}
  if(!date || (!allowExpired && date.timeIntervalSinceNow<=0))return nil;
  NSDictionary *binding=@{@"registrationId":input[@"registration_id"],@"bindingVersion":@(version.doubleValue)};
  NSDictionary *active=HNActive();
  if(!HNScope(active) || !HNSame(binding,[HNDefaults() objectForKey:HNKey(@"binding")]))return nil;
  NSDictionary *pref=HNPreference(active);if(![pref[@"active"] boolValue] || ![pref[@"enabled"] boolValue])return nil;
  NSMutableDictionary *out=[NSMutableDictionary new];
  for(NSString *key in @[@"contract",@"delivery_id",@"recipient_id",@"registration_id",@"binding_version",@"expires_at",@"title",@"body",@"message",@"doc_no",@"document_no",@"warehouse_name",@"event_key",@"severity",@"created_at"]){
    id value=input[key];if(value){if(!HNString(value,2048))return nil;out[key]=value;}
  }
  return out;
}
static NSString *HNPermission(UNNotificationSettings *settings) {
  switch(settings.authorizationStatus){
    case UNAuthorizationStatusNotDetermined:return @"default";
    case UNAuthorizationStatusDenied:return @"denied";
    case UNAuthorizationStatusAuthorized:case UNAuthorizationStatusProvisional:case UNAuthorizationStatusEphemeral:return @"granted";
  }
  return @"unsupported";
}
static void HNFinishTokens(NSString *token) {
  NSArray *waiters=[HNTokenWaiters copy];[HNTokenWaiters removeAllObjects];++HNTokenGeneration;
  for(NSDictionary *w in waiters){RCTPromiseResolveBlock resolve=w[@"resolve"];RCTPromiseRejectBlock reject=w[@"reject"];
    if(HNString(token,4096))resolve(token);else reject(@"PUSH_TOKEN_NOT_READY",@"Thông báo thiết bị chưa sẵn sàng. Thử lại khi mở ứng dụng.",nil);}
}
static void HNFetchToken(void) {
  if(!HNConfigured || !HNAPNSReady || !HNReceivingEnabled() || !FIRMessaging.messaging.APNSToken)return;
  NSUInteger generation=HNTokenGeneration;NSData *apns=[FIRMessaging.messaging.APNSToken copy];
  [FIRMessaging.messaging tokenWithCompletion:^(NSString *token,NSError *error){dispatch_async(dispatch_get_main_queue(),^{
    if(generation!=HNTokenGeneration || !HNAPNSReady || !HNReceivingEnabled() || ![apns isEqual:FIRMessaging.messaging.APNSToken])return;
    HNFinishTokens(error?nil:token);
  });}];
}

@interface HnNotificationPushCoordinator () <UNUserNotificationCenterDelegate,FIRMessagingDelegate>
@end
@implementation HnNotificationPushCoordinator
+ (instancetype)shared {static HnNotificationPushCoordinator *instance;static dispatch_once_t once;dispatch_once(&once,^{instance=[self new];});return instance;}
+ (BOOL)configured {return HNConfigured;}
+ (void)start {
  NSAssert(NSThread.isMainThread,@"Push startup must be on main thread");
  NSString *path=[NSBundle.mainBundle pathForResource:@"GoogleService-Info" ofType:@"plist"];
  FIROptions *options=path?[[FIROptions alloc] initWithContentsOfFile:path]:nil;
  if(!options || ![options.projectID isEqual:@"hoa-nam-scanner-devtest"] || ![options.GCMSenderID isEqual:@"57106079765"] ||
    ![options.bundleID isEqual:@"vn.info.lptech.wmshoanam"] || ![NSBundle.mainBundle.bundleIdentifier isEqual:options.bundleID] ||
    ![options.googleAppID isEqual:@"1:57106079765:ios:bca7c864fa98cebc60ee1c"])return;
  if(!FIRApp.defaultApp)[FIRApp configureWithOptions:options];
  HNConfigured=YES;FIRMessaging.messaging.autoInitEnabled=HNReceivingEnabled();FIRMessaging.messaging.delegate=[self shared];
  UNUserNotificationCenter.currentNotificationCenter.delegate=[self shared];
  [UNUserNotificationCenter.currentNotificationCenter getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *settings){
    if([HNPermission(settings) isEqual:@"granted"]){dispatch_async(dispatch_get_main_queue(),^{
      if(HNReceivingEnabled()){FIRMessaging.messaging.autoInitEnabled=YES;[UIApplication.sharedApplication registerForRemoteNotifications];}
    });}
  }];
}
#if HN_IOS_UI_REGRESSION
+ (NSDictionary *)policyRegression {
  NSAssert(NSThread.isMainThread,@"QA policy probe must be on main thread");
  NSDictionary *before=HNDefaults().dictionaryRepresentation;
  NSMutableDictionary *saved=[NSMutableDictionary new];
  for(NSString *key in before)if([key hasPrefix:HNPushPrefix])saved[key]=before[key];
  NSDictionary *scope=@{@"userId":@"QA_NATIVE_NO_ACCOUNT",@"authSessionId":@"QA_NATIVE_NO_SESSION"};
  NSDictionary *binding=@{@"registrationId":@"11111111-1111-4111-8111-111111111111",@"bindingVersion":@1};
  [HNDefaults() setObject:scope forKey:HNKey(@"active")];[HNDefaults() setObject:binding forKey:HNKey(@"binding")];
  [HNDefaults() setObject:@{@"enabled":@YES,@"revision":@0} forKey:HNKey(@"preference.QA_NATIVE_NO_ACCOUNT")];
  NSISO8601DateFormatter *formatter=[NSISO8601DateFormatter new];
  NSDictionary *packet=@{@"contract":@"notification-delivery-v1",@"delivery_id":@"22222222-2222-4222-8222-222222222222",@"recipient_id":@"33333333-3333-4333-8333-333333333333",@"registration_id":binding[@"registrationId"],@"binding_version":@"1",@"expires_at":[formatter stringFromDate:[NSDate dateWithTimeIntervalSinceNow:60]]};
  NSMutableDictionary *checks=[NSMutableDictionary new];
  checks[@"validPacketAccepted"]=@(HNPayload(packet,NO)!=nil);
  NSMutableDictionary *changed=[packet mutableCopy];changed[@"registration_id"]=@"44444444-4444-4444-8444-444444444444";
  checks[@"foreignBindingRejected"]=@(HNPayload(changed,NO)==nil);
  changed=[packet mutableCopy];changed[@"binding_version"]=@"2";checks[@"staleVersionRejected"]=@(HNPayload(changed,NO)==nil);
  changed=[packet mutableCopy];changed[@"expires_at"]=[formatter stringFromDate:[NSDate dateWithTimeIntervalSinceNow:-60]];
  checks[@"expiredDisplayRejected"]=@(HNPayload(changed,NO)==nil);checks[@"expiredTapStillOwnerBound"]=@(HNPayload(changed,YES)!=nil);
  [HNDefaults() setObject:@{@"enabled":@NO,@"revision":@1} forKey:HNKey(@"preference.QA_NATIVE_NO_ACCOUNT")];
  checks[@"offSuppressesDisplayAndTap"]=@(HNPayload(packet,NO)==nil&&HNPayload(packet,YES)==nil);
  checks[@"offDisablesRegistration"]=@(!HNReceivingEnabled());
  [HNDefaults() removeObjectForKey:HNKey(@"active")];checks[@"loggedOutDisablesRegistration"]=@(!HNReceivingEnabled());checks[@"loggedOutRejected"]=@(HNPayload(packet,YES)==nil);
  for(NSString *key in HNDefaults().dictionaryRepresentation)if([key hasPrefix:HNPushPrefix])[HNDefaults() removeObjectForKey:key];
  for(NSString *key in saved)[HNDefaults() setObject:saved[key] forKey:key];
  for(NSString *key in [checks.allKeys copy])checks[key]=[checks[key] boolValue]?@YES:@NO;
  return checks;
}
#endif
+ (void)registered:(NSData *)token {
  if(!HNConfigured || !HNReceivingEnabled()){[UIApplication.sharedApplication unregisterForRemoteNotifications];return;}
  HNAPNSReady=YES;FIRMessaging.messaging.APNSToken=token;HNFetchToken();
}
+ (void)registrationFailed {HNAPNSReady=NO;HNFinishTokens(nil);}
- (void)messaging:(FIRMessaging *)messaging didReceiveRegistrationToken:(NSString *)fcmToken {
  dispatch_async(dispatch_get_main_queue(),^{if(HNAPNSReady&&HNReceivingEnabled()&&HNString(fcmToken,4096)){HNEmit(@"HnNotificationToken",NSNull.null);HNFetchToken();}});
}
- (void)userNotificationCenter:(UNUserNotificationCenter *)center willPresentNotification:(UNNotification *)notification withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler {
  dispatch_async(dispatch_get_main_queue(),^{
    NSDictionary *payload=HNPayload(notification.request.content.userInfo,NO);
    if(!payload){completionHandler(UNNotificationPresentationOptionNone);return;}
    HNEmit(@"HnNotificationMessage",payload);
    completionHandler(HNForegroundReady&&HNHasListeners?UNNotificationPresentationOptionNone:(UNNotificationPresentationOptionBanner|UNNotificationPresentationOptionList|UNNotificationPresentationOptionSound));
  });
}
- (void)userNotificationCenter:(UNUserNotificationCenter *)center didReceiveNotificationResponse:(UNNotificationResponse *)response withCompletionHandler:(void (^)(void))completionHandler {
  dispatch_async(dispatch_get_main_queue(),^{
    if([response.actionIdentifier isEqual:UNNotificationDefaultActionIdentifier]){
      NSDictionary *payload=HNPayload(response.notification.request.content.userInfo,YES);
      if(payload){[HNDefaults() setObject:payload forKey:HNKey(@"click")];HNEmit(@"HnNotificationClick",NSNull.null);}
    }
    completionHandler();
  });
}
@end

@interface HnNotificationPush : RCTEventEmitter <RCTBridgeModule>
@end
@implementation HnNotificationPush
RCT_EXPORT_MODULE(HnNotificationPush)
+ (BOOL)requiresMainQueueSetup {return YES;}
- (dispatch_queue_t)methodQueue {return dispatch_get_main_queue();}
- (NSArray<NSString *> *)supportedEvents {return @[@"HnNotificationToken",@"HnNotificationMessage",@"HnNotificationClick"];}
- (void)startObserving {HNPushEmitter=self;HNHasListeners=YES;}
- (void)stopObserving {if(HNPushEmitter==self){HNPushEmitter=nil;HNHasListeners=NO;HNForegroundReady=NO;}}
RCT_EXPORT_METHOD(setForegroundMessageListenerReady:(BOOL)ready) {HNForegroundReady=ready;}
RCT_REMAP_METHOD(support,support:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(!HNConfigured){resolve(@"not-configured");return;}
  [UNUserNotificationCenter.currentNotificationCenter getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *s){resolve(HNPermission(s));}];
}
RCT_REMAP_METHOD(requestPermission,permission:(BOOL)automatic resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(!HNConfigured){resolve(@"not-configured");return;}
  [UNUserNotificationCenter.currentNotificationCenter getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *s){dispatch_async(dispatch_get_main_queue(),^{
    NSString *status=HNPermission(s);
    if(![status isEqual:@"default"]){if([status isEqual:@"granted"]&&HNReceivingEnabled()){FIRMessaging.messaging.autoInitEnabled=YES;[UIApplication.sharedApplication registerForRemoteNotifications];}resolve(status);return;}
    if(HNAsking){[HNPermissionWaiters addObject:[resolve copy]];return;}
    if(UIApplication.sharedApplication.applicationState!=UIApplicationStateActive || (automatic && [HNDefaults() boolForKey:HNKey(@"permissionPrompted")])){resolve(@"default");return;}
    HNAsking=YES;HNPermissionWaiters=[NSMutableArray arrayWithObject:[resolve copy]];
    [HNDefaults() setBool:YES forKey:HNKey(@"permissionPrompted")];
    [UNUserNotificationCenter.currentNotificationCenter requestAuthorizationWithOptions:(UNAuthorizationOptionAlert|UNAuthorizationOptionBadge|UNAuthorizationOptionSound) completionHandler:^(BOOL granted,NSError *error){dispatch_async(dispatch_get_main_queue(),^{
      NSArray *waiters=[HNPermissionWaiters copy];HNAsking=NO;HNPermissionWaiters=nil;
      if(error){[HNDefaults() removeObjectForKey:HNKey(@"permissionPrompted")];}
      if(granted&&HNReceivingEnabled()){FIRMessaging.messaging.autoInitEnabled=YES;[UIApplication.sharedApplication registerForRemoteNotifications];}
      for(RCTPromiseResolveBlock waiter in waiters)waiter(error?@"default":(granted?@"granted":@"denied"));
    });}];
  });}];
}
RCT_REMAP_METHOD(identity,identity:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSDictionary *query=@{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,(__bridge id)kSecAttrService:HNPushService,(__bridge id)kSecAttrAccount:@"installation"};
  NSMutableDictionary *read=[query mutableCopy];read[(__bridge id)kSecReturnData]=@YES;CFTypeRef result=NULL;
  OSStatus status=SecItemCopyMatching((__bridge CFDictionaryRef)read,&result);
  NSData *data=CFBridgingRelease(result);
  if(status==errSecSuccess && [HNDefaults() boolForKey:HNKey(@"installed")]){
    NSDictionary *value=HNDict(data?[NSJSONSerialization JSONObjectWithData:data options:0 error:nil]:nil);
    NSString *proof=value[@"proof"];
    if(HNUUID(value[@"installationId"]) && HNString(proof,43) && proof.length==43 && [proof rangeOfString:@"^[A-Za-z0-9_-]{43}$" options:NSRegularExpressionSearch].location!=NSNotFound){resolve(value);return;}
    reject(@"PUSH_IDENTITY_INVALID",@"Định danh thông báo chưa hợp lệ.",nil);return;
  }
  if(status!=errSecSuccess && status!=errSecItemNotFound){reject(@"PUSH_IDENTITY_READ",@"Không đọc được định danh thông báo.",nil);return;}
  unsigned char random[32];if(SecRandomCopyBytes(kSecRandomDefault,sizeof(random),random)!=errSecSuccess){reject(@"PUSH_ENTROPY",@"Không tạo được định danh thông báo.",nil);return;}
  NSString *proof=[[[[NSData dataWithBytes:random length:sizeof(random)] base64EncodedStringWithOptions:0] stringByReplacingOccurrencesOfString:@"+" withString:@"-"] stringByReplacingOccurrencesOfString:@"/" withString:@"_"];
  proof=[proof stringByReplacingOccurrencesOfString:@"=" withString:@""];
  NSDictionary *value=@{@"installationId":NSUUID.UUID.UUIDString.lowercaseString,@"proof":proof};
  NSData *bytes=[NSJSONSerialization dataWithJSONObject:value options:0 error:nil];
  NSDictionary *attrs=@{(__bridge id)kSecValueData:bytes};
  status=SecItemUpdate((__bridge CFDictionaryRef)query,(__bridge CFDictionaryRef)attrs);
  if(status==errSecItemNotFound){NSMutableDictionary *add=[query mutableCopy];[add addEntriesFromDictionary:attrs];add[(__bridge id)kSecAttrAccessible]=(__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;add[(__bridge id)kSecAttrSynchronizable]=@NO;status=SecItemAdd((__bridge CFDictionaryRef)add,NULL);}
  if(status!=errSecSuccess){reject(@"PUSH_IDENTITY_WRITE",@"Không lưu được định danh thông báo.",nil);return;}
  [HNDefaults() setBool:YES forKey:HNKey(@"installed")];resolve(value);
}
RCT_REMAP_METHOD(token,token:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(!HNConfigured){reject(@"PUSH_NOT_CONFIGURED",@"Thông báo chưa được cấu hình.",nil);return;}
  if(!HNReceivingEnabled()){reject(@"PUSH_PREFERENCE_OFF",@"Thông báo đang tắt hoặc phiên đã thay đổi.",nil);return;}
  NSDictionary *preference=HNPreference(HNActive());
  [UNUserNotificationCenter.currentNotificationCenter getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *settings){dispatch_async(dispatch_get_main_queue(),^{
    if(!HNReceivingEnabled() || !HNSameScope(preference,HNActive()) || ![preference[@"revision"] isEqual:HNPreference(HNActive())[@"revision"]]){
      reject(@"PUSH_PREFERENCE_CHANGED",@"Phiên hoặc lựa chọn thông báo đã thay đổi.",nil);return;
    }
    if(![HNPermission(settings) isEqual:@"granted"]){reject(@"PUSH_PERMISSION",@"Cần cấp quyền thông báo trong cài đặt.",nil);return;}
    if(!HNTokenWaiters)HNTokenWaiters=[NSMutableArray new];
    [HNTokenWaiters addObject:@{@"resolve":[resolve copy],@"reject":[reject copy]}];
    NSUInteger generation=HNTokenGeneration;
    FIRMessaging.messaging.autoInitEnabled=YES;[UIApplication.sharedApplication registerForRemoteNotifications];HNFetchToken();
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,15*NSEC_PER_SEC),dispatch_get_main_queue(),^{if(generation==HNTokenGeneration)HNFinishTokens(nil);});
  });}];
}
RCT_REMAP_METHOD(activatePreference,activate:(NSDictionary *)scope resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(!HNScope(scope)){reject(@"PUSH_SCOPE",@"Phiên thông báo chưa hợp lệ.",nil);return;}
  if(!HNSameScope(scope,HNActive())){HNStopRemoteRegistration();HNClearLocalBinding();[HNDefaults() setObject:@{@"userId":scope[@"userId"],@"authSessionId":scope[@"authSessionId"]} forKey:HNKey(@"active")];}
  resolve(HNPreference(scope));
}
RCT_REMAP_METHOD(readPreference,readPreference:(NSDictionary *)scope resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(!HNScope(scope)){reject(@"PUSH_SCOPE",@"Phiên thông báo chưa hợp lệ.",nil);return;}resolve(HNPreference(scope));
}
RCT_REMAP_METHOD(setPreference,setPreference:(NSDictionary *)scope resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(!HNScope(scope)||!HNSameScope(scope,HNActive())||![scope[@"enabled"] isKindOfClass:NSNumber.class]){reject(@"PUSH_SCOPE",@"Phiên thông báo đã thay đổi.",nil);return;}
  NSDictionary *previous=HNPreference(scope);double revision=[previous[@"revision"] doubleValue]+1;
  if(revision>9007199254740991.0){reject(@"PUSH_VERSION",@"Cài đặt thông báo cần kiểm tra.",nil);return;}
  BOOL enabled=[scope[@"enabled"] boolValue];
  [HNDefaults() setObject:@{@"enabled":@(enabled),@"revision":@(revision)} forKey:HNKey([@"preference." stringByAppendingString:scope[@"userId"]])];
  if(!enabled){HNStopRemoteRegistration();HNClearLocalBinding();}resolve(HNPreference(scope));
}
RCT_REMAP_METHOD(deactivatePreference,deactivate:(NSDictionary *)scope resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(HNSameScope(scope,HNActive())){HNStopRemoteRegistration();HNClearLocalBinding();[HNDefaults() removeObjectForKey:HNKey(@"active")];}resolve(nil);
}
RCT_REMAP_METHOD(getBinding,binding:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  resolve(HNBinding([HNDefaults() objectForKey:HNKey(@"binding")])?:NSNull.null);
}
RCT_REMAP_METHOD(storeBinding,storeBinding:(NSDictionary *)value resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSDictionary *binding=HNBinding(value),*scope=HNDict(value[@"preference"]),*current=HNScope(scope)?HNPreference(scope):nil;
  if(!binding||!current||!HNSameScope(scope,HNActive())||![current[@"active"] boolValue]||![current[@"enabled"] boolValue]||![scope[@"active"] boolValue]||![scope[@"enabled"] boolValue]||![scope[@"revision"] isEqual:current[@"revision"]]){resolve(@NO);return;}
  [HNDefaults() setObject:binding forKey:HNKey(@"binding")];resolve(@YES);
}
RCT_REMAP_METHOD(clearBinding,clearBinding:(NSDictionary *)expected resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  BOOL matches=HNSame(expected,[HNDefaults() objectForKey:HNKey(@"binding")]);if(matches)HNClearLocalBinding();resolve(matches?@YES:@NO);
}
RCT_REMAP_METHOD(newRequestKey,newKey:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {resolve(NSUUID.UUID.UUIDString.lowercaseString);}
RCT_REMAP_METHOD(consumeClick,click:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSDictionary *payload=HNPayload([HNDefaults() objectForKey:HNKey(@"click")],YES);[HNDefaults() removeObjectForKey:HNKey(@"click")];resolve(payload?:NSNull.null);
}
RCT_REMAP_METHOD(openNotificationSettings,settings:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSString *target=UIApplicationOpenSettingsURLString;
  if(@available(iOS 15.4,*))target=UIApplicationOpenNotificationSettingsURLString;
  [UIApplication.sharedApplication openURL:[NSURL URLWithString:target] options:@{} completionHandler:^(BOOL ok){resolve(ok?@YES:@NO);}];
}
RCT_REMAP_METHOD(readTestIntent,readTest:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {resolve(HNDict([HNDefaults() objectForKey:HNKey(@"testIntent")])?:NSNull.null);}
RCT_REMAP_METHOD(storeTestIntent,storeTest:(NSDictionary *)value resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSDictionary *binding=HNBinding(value[@"binding"]),*old=HNDict([HNDefaults() objectForKey:HNKey(@"testIntent")]);
  if(!binding||!HNUUID(value[@"requestKey"])||!HNSame(binding,[HNDefaults() objectForKey:HNKey(@"binding")])||(old && ![old isEqual:value])){reject(@"PUSH_TEST_SCOPE",@"Giữ yêu cầu gửi thử gốc để đối soát.",nil);return;}
  [HNDefaults() setObject:@{@"requestKey":value[@"requestKey"],@"binding":binding} forKey:HNKey(@"testIntent")];resolve(nil);
}
@end
