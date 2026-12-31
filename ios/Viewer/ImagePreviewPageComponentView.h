#import <React/RCTViewComponentView.h>

#include <imagepreview/ViewerCore.h>

#include <string>

NS_ASSUME_NONNULL_BEGIN

// Holds the content of one photo or custom page. The viewer places it, whatever React says.
@interface ImagePreviewPageComponentView : RCTViewComponentView

// The key of the photo.
- (const std::string &)photo;

// The page as React has laid it out, with the number of its photo.
- (imagepreview::MountedPage)mountedPageWithId:(int32_t)photoId;

// Moves the content inside the page.
- (void)applyBox:(const imagepreview::PageBox &)box;

// Ends the animations of a turn, which would move a page that appears or a photo that is new in this view.
- (void)stopMoving;

// Gives what React has just laid out its last place. In a turn it would join the animation on its own, while the page moves it as a whole.
- (void)settleContent;

@end

NS_ASSUME_NONNULL_END
