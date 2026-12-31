#import "ImagePreviewPageComponentView.h"

#import <React/RCTConversions.h>
#import <react/renderer/components/RNImagePreviewSpec/ComponentDescriptors.h>

using namespace facebook::react;

static void EndNewFrameAnimations(UIView *view)
{
  for (UIView *child in view.subviews) {
    CALayer *layer = child.layer;
    for (NSString *key in layer.animationKeys) {
      BOOL isFrame = [key hasPrefix:@"position"] || [key hasPrefix:@"bounds"];
      CAAnimation *animation = [layer animationForKey:key];
      // One that has been on the screen has a begin time, and one that repeats is no part of a turn. Both go on.
      if (isFrame && animation.beginTime == 0 && animation.repeatCount == 0) {
        [layer removeAnimationForKey:key];
      }
    }
    EndNewFrameAnimations(child);
  }
}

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
    self.hidden = YES;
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
  // The viewer says where a page is and whether it shows. React can have laid it out for another size of the screen.
  LayoutMetrics metrics = layoutMetrics;
  metrics.frame = RCTRectFromCGRect(self.frame);
  BOOL isHidden = self.hidden;
  [super updateLayoutMetrics:metrics oldLayoutMetrics:oldLayoutMetrics];
  self.hidden = isHidden;
}

- (void)stopMoving
{
  [self.layer removeAllAnimations];
  [_container.layer removeAllAnimations];
}

- (void)settleContent
{
  [UIView performWithoutAnimation:^{
    [self->_container layoutIfNeeded];
  }];
  EndNewFrameAnimations(_container);
}

- (void)prepareForRecycle
{
  [super prepareForRecycle];
  self.frame = CGRectZero;
  self.hidden = YES;
  [self applyBox:{.scaleX = 1, .scaleY = 1}];
  [self stopMoving];
}

@end
