#import "ImagePreviewChromeComponentView.h"

#import <react/renderer/components/RNImagePreviewSpec/ImagePreviewChromeViewComponentDescriptor.h>

using namespace facebook::react;

@implementation ImagePreviewChromeComponentView

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ImagePreviewChromeViewComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = ImagePreviewChromeViewShadowNode::defaultSharedProps();
  }
  return self;
}

- (void)setVisibility:(CGFloat)visibility
{
  self.alpha = visibility;
  self.userInteractionEnabled = visibility >= 0.5;
}

- (void)prepareForRecycle
{
  [super prepareForRecycle];
  [self setVisibility:1];
}

@end
