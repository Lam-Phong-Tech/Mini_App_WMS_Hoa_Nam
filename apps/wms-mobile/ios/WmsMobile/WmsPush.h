#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN
@interface HnNotificationPushCoordinator : NSObject
+ (void)start;
+ (BOOL)configured;
#if HN_IOS_UI_REGRESSION
+ (NSDictionary *)policyRegression;
#endif
+ (void)registered:(NSData *)token;
+ (void)registrationFailed;
@end
NS_ASSUME_NONNULL_END
