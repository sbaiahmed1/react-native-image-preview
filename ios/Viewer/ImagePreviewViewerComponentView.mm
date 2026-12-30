#import "ImagePreviewViewerComponentView.h"

#import <react/renderer/components/RNImagePreviewSpec/ImagePreviewViewerViewComponentDescriptor.h>

using namespace facebook::react;

@implementation ImagePreviewViewerComponentView

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ImagePreviewViewerViewComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = ImagePreviewViewerViewShadowNode::defaultSharedProps();
  }
  return self;
}

@end
