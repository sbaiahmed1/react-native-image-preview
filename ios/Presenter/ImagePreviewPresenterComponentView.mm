#import "ImagePreviewPresenterComponentView.h"

#import <react/renderer/components/RNImagePreviewSpec/ImagePreviewPresenterViewComponentDescriptor.h>

using namespace facebook::react;

@implementation ImagePreviewPresenterComponentView

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ImagePreviewPresenterViewComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = ImagePreviewPresenterViewShadowNode::defaultSharedProps();
  }
  return self;
}

@end
