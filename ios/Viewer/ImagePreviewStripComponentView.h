#import <React/RCTViewComponentView.h>

NS_ASSUME_NONNULL_BEGIN

// Holds the pages side by side.
@interface ImagePreviewStripComponentView : RCTViewComponentView

// Tells React's measure() how far the pages have moved to the left. Costs a commit when it is another offset than before.
- (void)setOffset:(double)offset;

@end

NS_ASSUME_NONNULL_END
