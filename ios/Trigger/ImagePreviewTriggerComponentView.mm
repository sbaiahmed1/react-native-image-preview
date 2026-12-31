#import "ImagePreviewTriggerComponentView.h"

#import <react/renderer/components/RNImagePreviewSpec/ComponentDescriptors.h>

using namespace facebook::react;

@implementation ImagePreviewTriggerComponentView

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ImagePreviewTriggerViewComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = ImagePreviewTriggerViewShadowNode::defaultSharedProps();
  }
  return self;
}

@end
