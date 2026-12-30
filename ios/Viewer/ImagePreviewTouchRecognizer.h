#import <UIKit/UIKit.h>

#include <imagepreview/Engine.h>

#include <vector>

NS_ASSUME_NONNULL_BEGIN

// Takes the fingers that are on the pages.
@protocol ImagePreviewTouchTarget <NSObject>

// Whether a view shows the pages, and is not part of the chrome above them.
- (BOOL)isContent:(UIView *)view;

// Gives the engine what the fingers did at one time, and returns whether it takes them.
- (imagepreview::Claim)feedPhase:(imagepreview::PointerPhase)phase
                         samples:(const std::vector<imagepreview::PointerSample> &)samples;

// Called after all of an event of UIKit has been fed, and once more when UIKit gives its fingers to something in the page.
- (void)touchesDidChange;

@end

// Feeds the fingers on the pages to the engine, and decides with UIKit who gets them.
@interface ImagePreviewTouchRecognizer : UIGestureRecognizer

- (instancetype)initWithTouchTarget:(id<ImagePreviewTouchTarget>)target NS_DESIGNATED_INITIALIZER;
- (instancetype)initWithTarget:(nullable id)target action:(nullable SEL)action NS_UNAVAILABLE;
- (nullable instancetype)initWithCoder:(NSCoder *)coder NS_UNAVAILABLE;

// Takes the fingers away from the engine, as the system does for a call.
- (void)cancel;

@end

NS_ASSUME_NONNULL_END
