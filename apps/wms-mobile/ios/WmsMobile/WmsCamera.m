#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <AVFoundation/AVFoundation.h>
#import <Vision/Vision.h>
#import <CoreML/CoreML.h>
#import <CoreImage/CoreImage.h>
#import <TargetConditionals.h>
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
  NSArray *wanted=@[VNBarcodeSymbologyQR,VNBarcodeSymbologyAztec,VNBarcodeSymbologyDataMatrix,VNBarcodeSymbologyPDF417,
    VNBarcodeSymbologyCode128,VNBarcodeSymbologyCode39,VNBarcodeSymbologyCode93,VNBarcodeSymbologyEAN13,VNBarcodeSymbologyEAN8,VNBarcodeSymbologyUPCE,VNBarcodeSymbologyITF14];
  NSArray *supported=[request supportedSymbologiesAndReturnError:&error];
  NSMutableArray *admitted=[NSMutableArray new];for(NSString *type in wanted)if([supported containsObject:type])[admitted addObject:type];
  if(error || !admitted.count){reject(@"QR_IMAGE_UNSUPPORTED",@"Thiết bị chưa có bộ đọc mã từ ảnh phù hợp.",nil);return;}
  request.symbologies=admitted;
#if TARGET_OS_SIMULATOR
  // Virtual Macs have no iPhone GPU/Neural Engine. Select only compute devices
  // Vision itself advertises; the barcode algorithm and real-pixel assertion stay unchanged.
  if(@available(iOS 17.0,*)){
    NSDictionary *stages=[request supportedComputeStageDevicesAndReturnError:nil];
    for(VNComputeStage stage in stages)for(id<MLComputeDeviceProtocol> device in stages[stage]){
      if([device isKindOfClass:MLCPUComputeDevice.class]){[request setComputeDevice:device forComputeStage:stage];break;}
    }
  }else{
    request.usesCPUOnly=YES;
  }
#endif
  VNImageRequestHandler *handler=[[VNImageRequestHandler alloc] initWithURL:url options:@{}];
  BOOL visionCompleted=[handler performRequests:@[request] error:&error];
  NSDictionary *formats=@{VNBarcodeSymbologyQR:@"QR_CODE",VNBarcodeSymbologyAztec:@"AZTEC",VNBarcodeSymbologyDataMatrix:@"DATA_MATRIX",VNBarcodeSymbologyPDF417:@"PDF_417",VNBarcodeSymbologyCode128:@"CODE_128",VNBarcodeSymbologyCode39:@"CODE_39",VNBarcodeSymbologyCode93:@"CODE_93",VNBarcodeSymbologyEAN13:@"EAN_13",VNBarcodeSymbologyEAN8:@"EAN_8",VNBarcodeSymbologyUPCE:@"UPC_E",VNBarcodeSymbologyITF14:@"ITF"};
  NSMutableArray *rows=[NSMutableArray new];
  if(visionCompleted)for(VNBarcodeObservation *item in request.results){
    if(item.payloadStringValue.length)[rows addObject:@{@"rawValue":item.payloadStringValue,@"format":formats[item.symbology]?:@"UNKNOWN"}];
  }
  if(!rows.count){
    // A second on-device QR detector handles images for which Vision returns
    // no payload. It reads the same validated pixels; never synthesizes a code.
    CIImage *pixels=[CIImage imageWithContentsOfURL:url options:@{kCIImageApplyOrientationProperty:@YES}];
    CIContext *context=nil;
#if TARGET_OS_SIMULATOR
    context=[CIContext contextWithOptions:@{kCIContextUseSoftwareRenderer:@YES}];
#endif
    CIDetector *detector=[CIDetector detectorOfType:CIDetectorTypeQRCode context:context options:@{CIDetectorAccuracy:CIDetectorAccuracyHigh}];
    if(pixels&&detector)for(CIFeature *feature in [detector featuresInImage:pixels]){
      if(![feature isKindOfClass:CIQRCodeFeature.class])continue;
      NSString *code=((CIQRCodeFeature *)feature).messageString;
      if(code.length)[rows addObject:@{@"rawValue":code,@"format":@"QR_CODE"}];
    }
  }
  if(!visionCompleted&&!rows.count){
    NSString *category=[error.domain isEqual:VNErrorDomain]?@"VISION":[error.domain isEqual:NSOSStatusErrorDomain]?@"OS_STATUS":[error.domain isEqual:NSCocoaErrorDomain]?@"COCOA":[error.domain isEqual:NSPOSIXErrorDomain]?@"POSIX":@"OTHER";
    NSError *safe=[NSError errorWithDomain:@"WmsImageQr" code:error.code userInfo:@{NSLocalizedDescriptionKey:@"Không đọc được mã trong ảnh.",@"decoderDomain":category,@"decoderCode":@(error.code)}];
    reject(@"QR_IMAGE_DECODE_FAILED",@"Không đọc được mã trong ảnh.",safe);return;
  }
  resolve(rows);
}
@end
