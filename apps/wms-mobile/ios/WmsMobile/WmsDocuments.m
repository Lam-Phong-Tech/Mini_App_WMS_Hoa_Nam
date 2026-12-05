#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <CommonCrypto/CommonDigest.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTUtils.h>

static const NSUInteger HNDocumentLimit=20*1024*1024;
static NSURL *HNDocumentRoot(void) {
  NSURL *url=[NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:@"p12-documents"] isDirectory:YES];
  [NSFileManager.defaultManager createDirectoryAtURL:url withIntermediateDirectories:YES attributes:nil error:nil];return url;
}

@interface P12Documents : NSObject <RCTBridgeModule,UIDocumentPickerDelegate,UIDocumentInteractionControllerDelegate>
@property(nonatomic,strong) UIDocumentPickerViewController *picker;
@property(nonatomic,strong) UIDocumentInteractionController *preview;
@property(nonatomic,copy) RCTPromiseResolveBlock pendingResolve;
@property(nonatomic,copy) RCTPromiseRejectBlock pendingReject;
@property(nonatomic,copy) NSString *operation;
@property(nonatomic,strong) NSArray<NSString *> *mimes;
@property(nonatomic,strong) NSMutableSet<NSString *> *selectedURLs;
@property(nonatomic,assign) NSUInteger exportedBytes;
- (void)cancel;
@end
@implementation P12Documents
RCT_EXPORT_MODULE(P12Documents)
+ (BOOL)requiresMainQueueSetup {return YES;}
- (dispatch_queue_t)methodQueue {return dispatch_get_main_queue();}
- (instancetype)init {if((self=[super init]))_selectedURLs=[NSMutableSet new];return self;}
- (void)clearPending {self.picker=nil;self.pendingResolve=nil;self.pendingReject=nil;self.operation=nil;self.mimes=nil;self.exportedBytes=0;}
- (BOOL)begin:(NSString *)kind resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  if(self.pendingResolve){reject(@"P12_PICKER_BUSY",@"Bộ chọn tài liệu đang mở.",nil);return NO;}
  if(!RCTPresentedViewController()){reject(@"P12_PICKER_UNAVAILABLE",@"Chưa mở được bộ chọn tài liệu.",nil);return NO;}
  self.operation=kind;self.pendingResolve=resolve;self.pendingReject=reject;return YES;
}
- (BOOL)ownedURL:(NSURL *)url {
  if(!url.isFileURL || url.query.length || url.fragment.length)return NO;
  NSString *path=url.URLByResolvingSymlinksInPath.path;
  NSString *temp=[NSURL fileURLWithPath:NSTemporaryDirectory()].URLByResolvingSymlinksInPath.path;
  NSString *cache=[NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject.URLByResolvingSymlinksInPath.path;
  return [path hasPrefix:[temp stringByAppendingString:@"/"]] || [path hasPrefix:[cache stringByAppendingString:@"/"]] || [self.selectedURLs containsObject:url.absoluteString];
}
RCT_REMAP_METHOD(pickAttachment, pickAttachment:(NSArray<NSString *> *)mimes resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSMutableArray<UTType *> *types=[NSMutableArray new];
  if(!mimes.count || mimes.count>20){reject(@"P12_MIME_INVALID",@"Loại tài liệu chưa hợp lệ.",nil);return;}
  for(NSString *mime in mimes){UTType *type=[UTType typeWithMIMEType:mime];if(!type){reject(@"P12_MIME_INVALID",@"Loại tài liệu chưa được hỗ trợ.",nil);return;}[types addObject:type];}
  if(![self begin:@"pick" resolve:resolve reject:reject])return;
  self.mimes=[mimes copy];self.picker=[[UIDocumentPickerViewController alloc] initForOpeningContentTypes:types asCopy:YES];
  self.picker.delegate=self;self.picker.allowsMultipleSelection=NO;[RCTPresentedViewController() presentViewController:self.picker animated:YES completion:nil];
}
RCT_REMAP_METHOD(save, saveBytes:(NSString *)encoded name:(NSString *)name mime:(NSString *)mime resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(encoded.length>(HNDocumentLimit/3+1)*4 || !name.length || ![name isEqualToString:name.lastPathComponent] || [name rangeOfCharacterFromSet:NSCharacterSet.controlCharacterSet].location!=NSNotFound){reject(@"P12_SAVE_INVALID",@"Tệp lưu chưa hợp lệ.",nil);return;}
  NSData *data=[[NSData alloc] initWithBase64EncodedString:encoded options:0];if(!data.length || data.length>HNDocumentLimit){reject(@"P12_SAVE_INVALID",@"Tệp trống hoặc vượt giới hạn.",nil);return;}
  if(![self begin:@"save" resolve:resolve reject:reject])return;
  NSURL *dir=[HNDocumentRoot() URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];
  [NSFileManager.defaultManager createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];NSURL *file=[dir URLByAppendingPathComponent:name];
  NSError *error=nil;if(![data writeToURL:file options:NSDataWritingAtomic error:&error]){RCTPromiseRejectBlock fail=self.pendingReject;[self clearPending];fail(@"P12_SAVE_FAILED",@"Không chuẩn bị được tệp lưu.",error);return;}
  self.exportedBytes=data.length;self.picker=[[UIDocumentPickerViewController alloc] initForExportingURLs:@[file] asCopy:YES];self.picker.delegate=self;
  [RCTPresentedViewController() presentViewController:self.picker animated:YES completion:nil];
}
- (void)documentPicker:(UIDocumentPickerViewController *)controller didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
  if(controller!=self.picker || !self.pendingResolve)return;
  RCTPromiseResolveBlock resolve=self.pendingResolve;RCTPromiseRejectBlock reject=self.pendingReject;NSURL *source=urls.firstObject;
  if(!source.isFileURL){[self clearPending];reject(@"P12_URI_INVALID",@"Vị trí tài liệu chưa hợp lệ.",nil);return;}
  BOOL access=[source startAccessingSecurityScopedResource];NSError *error=nil;NSNumber *size=nil;
  [source getResourceValue:&size forKey:NSURLFileSizeKey error:&error];
  if([self.operation isEqualToString:@"save"]){NSUInteger expected=self.exportedBytes;
    [self.selectedURLs addObject:source.absoluteString];if(access)[source stopAccessingSecurityScopedResource];[self clearPending];
    if(error || size.unsignedLongLongValue!=expected){reject(@"P12_SAVE_VERIFY_FAILED",@"Chưa xác minh được tệp đã lưu.",error);return;}resolve(@{@"uri":source.absoluteString,@"bytes":@(expected)});return;}
  UTType *type=nil;[source getResourceValue:&type forKey:NSURLContentTypeKey error:&error];NSString *mime=type.preferredMIMEType;
  if(!mime.length)mime=[UTType typeWithFilenameExtension:source.pathExtension].preferredMIMEType;
  if(error || !size.unsignedLongLongValue || size.unsignedLongLongValue>HNDocumentLimit || ![self.mimes containsObject:mime]){
    if(access)[source stopAccessingSecurityScopedResource];[self clearPending];reject(@"P12_PICK_INVALID",@"Tệp chọn chưa khớp loại hoặc kích thước cho phép.",error);return;}
  NSURL *dir=[HNDocumentRoot() URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];[NSFileManager.defaultManager createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
  NSURL *copy=[dir URLByAppendingPathComponent:source.lastPathComponent];BOOL copied=[NSFileManager.defaultManager copyItemAtURL:source toURL:copy error:&error];
  if(access)[source stopAccessingSecurityScopedResource];[self clearPending];
  if(!copied){reject(@"P12_PICK_COPY_FAILED",@"Không chuẩn bị được tệp đã chọn.",error);return;}
  [self.selectedURLs addObject:copy.absoluteString];resolve(@{@"uri":copy.absoluteString,@"name":copy.lastPathComponent,@"mime":mime,@"bytes":size});
}
- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller {
  if(controller!=self.picker || !self.pendingResolve)return;RCTPromiseResolveBlock resolve=self.pendingResolve;RCTPromiseRejectBlock reject=self.pendingReject;BOOL save=[self.operation isEqualToString:@"save"];
  [self clearPending];if(save)reject(@"P12_SAVE_CANCELLED",@"Đã đóng lượt lưu chứng từ.",nil);else resolve([NSNull null]);
}
RCT_EXPORT_METHOD(cancelAttachmentPick) {[self cancel];}
RCT_EXPORT_METHOD(cancel) {
  if(!self.pendingResolve)return;UIDocumentPickerViewController *picker=self.picker;
  RCTPromiseResolveBlock resolve=self.pendingResolve;RCTPromiseRejectBlock reject=self.pendingReject;BOOL save=[self.operation isEqualToString:@"save"];
  [self clearPending];[picker dismissViewControllerAnimated:YES completion:nil];if(save)reject(@"P12_SAVE_CANCELLED",@"Đã đóng lượt lưu chứng từ.",nil);else resolve([NSNull null]);
}
RCT_REMAP_METHOD(hashFile, hashFile:(NSString *)uri resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSURL *url=[NSURL URLWithString:uri];if(![self ownedURL:url]){reject(@"P12_FILE_FORBIDDEN",@"Tệp chưa được chọn trong ứng dụng.",nil);return;}
  // Picker ownership is checked on this module's main queue. Stream/hash the
  // immutable selected URL on a worker so large videos do not block warehouse UI.
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
  BOOL access=[url startAccessingSecurityScopedResource];NSNumber *size=nil;NSError *error=nil;[url getResourceValue:&size forKey:NSURLFileSizeKey error:&error];
  // Highest existing owner contract: warranty videos up to 300 MiB. The caller
  // still applies each owner's smaller limit using these actual streamed bytes.
  if(error || !size.unsignedLongLongValue || size.unsignedLongLongValue>300ULL*1024*1024){if(access)[url stopAccessingSecurityScopedResource];reject(@"P12_FILE_INVALID",@"Tệp trống hoặc vượt giới hạn.",error);return;}
  NSInputStream *stream=[NSInputStream inputStreamWithURL:url];[stream open];CC_SHA256_CTX ctx;CC_SHA256_Init(&ctx);uint8_t buffer[65536];NSUInteger bytes=0;NSInteger count;
  while((count=[stream read:buffer maxLength:sizeof(buffer)])>0){CC_SHA256_Update(&ctx,buffer,(CC_LONG)count);bytes+=(NSUInteger)count;}
  NSError *readError=stream.streamError;[stream close];if(access)[url stopAccessingSecurityScopedResource];
  if(count<0 || readError || bytes!=size.unsignedLongLongValue){reject(@"P12_FILE_HASH_FAILED",@"Chưa đọc đủ tệp nguồn.",readError);return;}
  unsigned char hash[CC_SHA256_DIGEST_LENGTH];CC_SHA256_Final(hash,&ctx);NSMutableString *hex=[NSMutableString new];for(int i=0;i<CC_SHA256_DIGEST_LENGTH;i++)[hex appendFormat:@"%02x",hash[i]];
  resolve(@{@"sha256":hex,@"bytes":@(bytes),@"offMainThread":[NSThread isMainThread]?@NO:@YES});
  });
}
RCT_REMAP_METHOD(open, openFile:(NSString *)uri resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSURL *url=[NSURL URLWithString:uri];if(![self ownedURL:url] || !RCTPresentedViewController()){reject(@"P12_FILE_FORBIDDEN",@"Tệp chưa sẵn sàng để mở.",nil);return;}
  [url startAccessingSecurityScopedResource];self.preview=[UIDocumentInteractionController interactionControllerWithURL:url];self.preview.delegate=self;
  BOOL opened=[self.preview presentPreviewAnimated:YES];if(!opened){[url stopAccessingSecurityScopedResource];self.preview=nil;}resolve(@(opened));
}
- (UIViewController *)documentInteractionControllerViewControllerForPreview:(UIDocumentInteractionController *)controller {return RCTPresentedViewController();}
- (void)documentInteractionControllerDidEndPreview:(UIDocumentInteractionController *)controller {[controller.URL stopAccessingSecurityScopedResource];if(self.preview==controller)self.preview=nil;}
@end
