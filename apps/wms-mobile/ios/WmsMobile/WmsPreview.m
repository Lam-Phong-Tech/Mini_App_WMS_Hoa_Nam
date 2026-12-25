#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <PDFKit/PDFKit.h>
#import <React/RCTBridgeModule.h>

@interface P18Preview : NSObject <RCTBridgeModule>
@property(nonatomic,strong) NSMutableDictionary<NSString *,NSDictionary *> *documents;
@end
@implementation P18Preview
RCT_EXPORT_MODULE(P18Preview)
+ (BOOL)requiresMainQueueSetup {return NO;}
- (instancetype)init {if((self=[super init]))_documents=[NSMutableDictionary new];return self;}
- (NSURL *)root {
  NSURL *cache=[NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  NSURL *root=[cache URLByAppendingPathComponent:@"p18-previews" isDirectory:YES];
  [NSFileManager.defaultManager createDirectoryAtURL:root withIntermediateDirectories:YES attributes:nil error:nil];return root;
}
- (BOOL)dimensions:(CGSize)size {return isfinite(size.width)&&isfinite(size.height)&&size.width>0&&size.height>0&&size.width<100000&&size.height<100000;}
RCT_REMAP_METHOD(open, openData:(NSString *)encoded mime:(NSString *)mime resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  if(![@[@"application/pdf",@"image/png",@"image/jpeg",@"image/webp"] containsObject:mime] || encoded.length>(20*1024*1024/3+1)*4){reject(@"P18_PREVIEW_INVALID",@"Tệp không phù hợp để xem.",nil);return;}
  NSData *data=[[NSData alloc] initWithBase64EncodedString:encoded options:0];if(!data.length||data.length>20*1024*1024){reject(@"P18_PREVIEW_INVALID",@"Tệp trống hoặc vượt giới hạn.",nil);return;}
  PDFDocument *pdf=nil;UIImage *image=nil;CGSize size;NSUInteger pages=1;
  if([mime isEqualToString:@"application/pdf"]){pdf=[[PDFDocument alloc] initWithData:data];pages=pdf.pageCount;
    if(!pdf || pdf.isEncrypted || pages<1 || pages>10000){reject(@"P18_PREVIEW_UNAVAILABLE",@"Không đọc được tài liệu PDF.",nil);return;}size=[[pdf pageAtIndex:0] boundsForBox:kPDFDisplayBoxMediaBox].size;
  }else{image=[UIImage imageWithData:data];size=CGSizeMake(image.size.width*image.scale,image.size.height*image.scale);
    if(!image || size.width*size.height>36000000){reject(@"P18_PREVIEW_UNAVAILABLE",@"Không đọc được ảnh nguồn.",nil);return;}}
  if(![self dimensions:size]){reject(@"P18_PREVIEW_INVALID",@"Kích thước tệp chưa hợp lệ.",nil);return;}
  NSString *key=[NSUUID.UUID.UUIDString lowercaseString];NSURL *dir=[[self root] URLByAppendingPathComponent:key isDirectory:YES];
  NSError *error=nil;if(![NSFileManager.defaultManager createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:&error]){reject(@"P18_PREVIEW_FAILED",@"Không chuẩn bị được bản xem.",error);return;}
  NSMutableDictionary *record=[@{@"directory":dir,@"mime":mime,@"bytes":@(data.length),@"pages":@(pages)} mutableCopy];
  NSMutableDictionary *reply=[@{@"id":key,@"mime":mime,@"bytes":@(data.length),@"pages":@(pages),@"width":@(ceil(size.width)),@"height":@(ceil(size.height))} mutableCopy];
  if(pdf)record[@"pdf"]=pdf;
  else{NSURL *uri=[dir URLByAppendingPathComponent:@"source.png"];if(![UIImagePNGRepresentation(image) writeToURL:uri options:NSDataWritingAtomic error:&error]){reject(@"P18_PREVIEW_FAILED",@"Không chuẩn bị được ảnh xem.",error);return;}record[@"imageURL"]=uri;reply[@"uri"]=uri.absoluteString;}
  self.documents[key]=record;resolve(reply);
}
RCT_REMAP_METHOD(render, renderDocument:(NSString *)key page:(NSInteger)number width:(double)requested resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSDictionary *record=self.documents[key];PDFDocument *pdf=record[@"pdf"];
  if(!record || !pdf || number<1 || number>pdf.pageCount || !isfinite(requested)){reject(@"P18_PAGE_INVALID",@"Trang ngoài phạm vi tài liệu.",nil);return;}
  PDFPage *page=[pdf pageAtIndex:(NSUInteger)number-1];CGRect bounds=[page boundsForBox:kPDFDisplayBoxMediaBox];
  if(![self dimensions:bounds.size]){reject(@"P18_PAGE_INVALID",@"Kích thước trang chưa hợp lệ.",nil);return;}
  CGFloat width=round(MAX(200,MIN(1800,requested))),height=ceil(width*bounds.size.height/bounds.size.width);
  if(width*height>18000000 || height>18000){reject(@"P18_PAGE_TOO_LARGE",@"Trang quá lớn để xem trên thiết bị.",nil);return;}
  UIGraphicsBeginImageContextWithOptions(CGSizeMake(width,height),YES,1);CGContextRef context=UIGraphicsGetCurrentContext();
  if(!context){UIGraphicsEndImageContext();reject(@"P18_PAGE_FAILED",@"Không dựng được trang.",nil);return;}
  [UIColor.whiteColor setFill];UIRectFill(CGRectMake(0,0,width,height));CGContextTranslateCTM(context,0,height);CGContextScaleCTM(context,width/bounds.size.width,-width/bounds.size.width);CGContextTranslateCTM(context,-bounds.origin.x,-bounds.origin.y);
  [page drawWithBox:kPDFDisplayBoxMediaBox toContext:context];UIImage *image=UIGraphicsGetImageFromCurrentImageContext();UIGraphicsEndImageContext();
  NSData *png=UIImagePNGRepresentation(image);NSURL *uri=[record[@"directory"] URLByAppendingPathComponent:[NSString stringWithFormat:@"page-%ld-%ld.png",(long)number,(long)width]];NSError *error=nil;
  if(!png.length || ![png writeToURL:uri options:NSDataWritingAtomic error:&error]){reject(@"P18_PAGE_FAILED",@"Không lưu được trang xem.",error);return;}
  resolve(@{@"uri":uri.absoluteString,@"width":@((NSInteger)width),@"height":@((NSInteger)height)});
}
RCT_EXPORT_METHOD(close:(NSString *)key) {
  NSDictionary *record=self.documents[key];if(!record)return;NSURL *dir=record[@"directory"],*root=[self root];
  [self.documents removeObjectForKey:key];
  if([[dir URLByDeletingLastPathComponent].path isEqualToString:root.path]) [NSFileManager.defaultManager removeItemAtURL:dir error:nil];
}
@end
