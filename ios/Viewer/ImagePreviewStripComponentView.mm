#import "ImagePreviewStripComponentView.h"

#import <react/renderer/components/RNImagePreviewSpec/ImagePreviewStripViewComponentDescriptor.h>

using namespace facebook::react;

@implementation ImagePreviewStripComponentView

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ImagePreviewStripViewComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = ImagePreviewStripViewShadowNode::defaultSharedProps();
  }
  return self;
}

@end
