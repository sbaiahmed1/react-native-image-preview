#import <React/RCTViewComponentView.h>

NS_ASSUME_NONNULL_BEGIN

// Holds what the app shows above the photos.
@interface ImagePreviewChromeComponentView : RCTViewComponentView

// From 0 to 1. The chrome takes no touches while less than half of it is there.
- (void)setVisibility:(CGFloat)visibility;

@end

NS_ASSUME_NONNULL_END
