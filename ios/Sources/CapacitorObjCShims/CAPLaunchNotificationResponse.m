#import <UIKit/UIKit.h>
#import <Capacitor/Capacitor-Swift.h>

// The SwiftUI template creates the bridge when SwiftUI first renders CapacitorView, after UIKit has delivered the
// response to a notification tap that launched the app. Register a stand-in notification center delegate as soon as
// the app finishes launching, before any scene connects, so the bridge's router can pick that response up later.
@interface CAPLaunchNotificationResponse : NSObject
@end

@implementation CAPLaunchNotificationResponse

+ (void)load {
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    __block id observer = [[NSNotificationCenter defaultCenter] addObserverForName:UIApplicationDidFinishLaunchingNotification
                                                                            object:nil
                                                                             queue:nil
                                                                        usingBlock:^(NSNotification *note) {
      [[NSNotificationCenter defaultCenter] removeObserver:observer];
      [CAPNotificationRouter holdLaunchResponse];
    }];
  });
}

@end
