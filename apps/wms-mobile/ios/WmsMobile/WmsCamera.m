#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <AVFoundation/AVFoundation.h>
#import <Vision/Vision.h>
#import <React/RCTBridgeModule.h>

@interface WmsMediaPermissions : NSObject <RCTBridgeModule>
@end
@implementation WmsMediaPermissions
RCT_EXPORT_MODULE(WmsMediaPermissions)
+ (BOOL)requiresMainQueueSetup {return NO;}
- (NSString *)status {
  if(![AVCaptureDevice defaultDeviceWithMediaType:AVMediaTypeVideo])return @"unavailable";
  AVAuthorizationStatus status=[AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeVideo];
  if(status==AVAuthorizationStatusAuthorized)return @"granted";
  if(status==AVAuthorizationStatusNotDetermined)return @"denied";
  return @"blocked";
}
RCT_REMAP_METHOD(cameraStatus, cameraStatus:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {resolve([self status]);}
RCT_REMAP_METHOD(requestCamera, requestCamera:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if([AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeVideo]!=AVAuthorizationStatusNotDetermined){resolve([self status]);return;}
  [AVCaptureDevice requestAccessForMediaType:AVMediaTypeVideo completionHandler:^(BOOL granted){resolve([self status]);}];
}
@end

@interface HNImageQrScanner : NSObject <RCTBridgeModule>
@end
@implementation HNImageQrScanner
RCT_EXPORT_MODULE(HNImageQrScanner)
+ (BOOL)requiresMainQueueSetup {return NO;}
RCT_REMAP_METHOD(decode, decodeUri:(NSString *)uri resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSURL *url=[NSURL URLWithString:uri];NSString *path=url.URLByResolvingSymlinksInPath.path;
  NSString *temp=[NSURL fileURLWithPath:NSTemporaryDirectory()].URLByResolvingSymlinksInPath.path;
  NSString *cache=[NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject.URLByResolvingSymlinksInPath.path;
  if(!url.isFileURL || url.query.length || url.fragment.length || !([path hasPrefix:[temp stringByAppendingString:@"/"]] || [path hasPrefix:[cache stringByAppendingString:@"/"]])){reject(@"QR_IMAGE_INVALID",@"Ảnh chưa được chọn trên thiết bị.",nil);return;}
  NSNumber *bytes=nil;NSError *error=nil;[url getResourceValue:&bytes forKey:NSURLFileSizeKey error:&error];
  if(error || !bytes.unsignedLongLongValue || bytes.unsignedLongLongValue>20*1024*1024){reject(@"QR_IMAGE_INVALID",@"Ảnh trống hoặc vượt giới hạn.",nil);return;}
  UIImage *image=[UIImage imageWithContentsOfFile:path];
  if(!image || image.size.width*image.scale*image.size.height*image.scale>36000000){reject(@"QR_IMAGE_INVALID",@"Không đọc được ảnh nguồn.",nil);return;}
  VNDetectBarcodesRequest *request=[VNDetectBarcodesRequest new];
  request.symbologies=@[VNBarcodeSymbologyQR,VNBarcodeSymbologyAztec,VNBarcodeSymbologyDataMatrix,VNBarcodeSymbologyPDF417,
    VNBarcodeSymbologyCode128,VNBarcodeSymbologyCode39,VNBarcodeSymbologyCode93,VNBarcodeSymbologyEAN13,VNBarcodeSymbologyEAN8,VNBarcodeSymbologyUPCE,VNBarcodeSymbologyITF14];
  VNImageRequestHandler *handler=[[VNImageRequestHandler alloc] initWithURL:url options:@{}];
  if(![handler performRequests:@[request] error:&error]){reject(@"QR_IMAGE_DECODE_FAILED",@"Không đọc được mã trong ảnh.",nil);return;}
  NSDictionary *formats=@{VNBarcodeSymbologyQR:@"QR_CODE",VNBarcodeSymbologyAztec:@"AZTEC",VNBarcodeSymbologyDataMatrix:@"DATA_MATRIX",VNBarcodeSymbologyPDF417:@"PDF_417",VNBarcodeSymbologyCode128:@"CODE_128",VNBarcodeSymbologyCode39:@"CODE_39",VNBarcodeSymbologyCode93:@"CODE_93",VNBarcodeSymbologyEAN13:@"EAN_13",VNBarcodeSymbologyEAN8:@"EAN_8",VNBarcodeSymbologyUPCE:@"UPC_E",VNBarcodeSymbologyITF14:@"ITF"};
  NSMutableArray *rows=[NSMutableArray new];for(VNBarcodeObservation *item in request.results){
    if(item.payloadStringValue.length)[rows addObject:@{@"rawValue":item.payloadStringValue,@"format":formats[item.symbology]?:@"UNKNOWN"}];}
  resolve(rows);
}
@end
