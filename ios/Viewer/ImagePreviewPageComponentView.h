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

@end

NS_ASSUME_NONNULL_END
