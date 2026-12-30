#import "ImagePreviewPageComponentView.h"

#import <React/RCTConversions.h>
#import <react/renderer/components/RNImagePreviewSpec/ComponentDescriptors.h>

using namespace facebook::react;

@implementation ImagePreviewPageComponentView {
  // Has the content of React, whose own views are never transformed.
  UIView *_container;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ImagePreviewPageViewComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = ImagePreviewPageViewShadowNode::defaultSharedProps();
    // A layout from before a turn of the screen must not cover the next page.
    self.clipsToBounds = YES;
    _container = [UIView new];
    _container.layer.anchorPoint = CGPointZero;
    [self addSubview:_container];
  }
  return self;
}

- (const ImagePreviewPageViewProps &)pageProps
{
  return static_cast<const ImagePreviewPageViewProps &>(*_props);
}

- (const std::string &)photo
{
  return [self pageProps].photo;
}

- (imagepreview::MountedPage)mountedPageWithId:(int32_t)photoId
{
  const auto &props = [self pageProps];
  CGRect frame = _container.subviews.firstObject.frame;
  return {
      .id = photoId,
      .index = props.index,
      .content = {static_cast<float>(props.contentWidth), static_cast<float>(props.contentHeight)},
      .zoomable = props.zoomable,
      .fillsPage = props.fillsPage,
      .contentFrame =
          {static_cast<float>(frame.origin.x),
           static_cast<float>(frame.origin.y),
           static_cast<float>(frame.size.width),
           static_cast<float>(frame.size.height)},
  };
}

- (void)applyBox:(const imagepreview::PageBox &)box
{
  const auto &bounds = box.bounds;
  _container.bounds = CGRectMake(bounds.x, bounds.y, bounds.width, bounds.height);
  _container.center = CGPointMake(box.x, box.y);
  _container.transform = CGAffineTransformMakeScale(box.scaleX, box.scaleY);
  _container.layer.cornerRadius = box.cornerRadius;
  _container.layer.masksToBounds = box.clips != 0;
}

#pragma mark - RCTComponentViewProtocol

- (void)mountChildComponentView:(UIView<RCTComponentViewProtocol> *)childComponentView index:(NSInteger)index
{
  [_container insertSubview:childComponentView atIndex:index];
}

- (void)unmountChildComponentView:(UIView<RCTComponentViewProtocol> *)childComponentView index:(NSInteger)index
{
  [childComponentView removeFromSuperview];
}

- (void)updateLayoutMetrics:(const LayoutMetrics &)layoutMetrics
           oldLayoutMetrics:(const LayoutMetrics &)oldLayoutMetrics
{
  // React lays the pages out side by side, and the strip has moved them since.
  LayoutMetrics metrics = layoutMetrics;
  metrics.frame.origin = RCTPointFromCGPoint(self.frame.origin);
  [super updateLayoutMetrics:metrics oldLayoutMetrics:oldLayoutMetrics];
}

- (void)prepareForRecycle
{
  [super prepareForRecycle];
  self.frame = CGRectZero;
  self.hidden = NO;
  [self applyBox:{.scaleX = 1, .scaleY = 1}];
}

@end
