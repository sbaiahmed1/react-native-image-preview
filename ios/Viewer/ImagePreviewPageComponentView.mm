#import "ImagePreviewPageComponentView.h"

#import <react/renderer/components/RNImagePreviewSpec/ComponentDescriptors.h>

using namespace facebook::react;

@implementation ImagePreviewPageComponentView

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ImagePreviewPageViewComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = ImagePreviewPageViewShadowNode::defaultSharedProps();
  }
  return self;
}

@end
