#import "ImagePreviewStripComponentView.h"

#import <react/renderer/components/RNImagePreviewSpec/ImagePreviewStripViewComponentDescriptor.h>

using namespace facebook::react;

@implementation ImagePreviewStripComponentView {
  ImagePreviewStripViewShadowNode::ConcreteState::Shared _state;
  // As last sent. The state only gets it with a later commit.
  double _offset;
}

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

- (void)setOffset:(double)offset
{
  if (_state == nullptr || offset == _offset) {
    return;
  }
  _offset = offset;
  _state->updateState(ImagePreviewStripViewState{offset});
}

- (void)updateState:(const State::Shared &)state oldState:(const State::Shared &)oldState
{
  _state = std::static_pointer_cast<const ImagePreviewStripViewShadowNode::ConcreteState>(state);
  if (oldState == nullptr) {
    // React can keep the strip when it makes a new view for it.
    _offset = _state->getData().stripOffset;
  }
}

- (void)prepareForRecycle
{
  [super prepareForRecycle];
  _state.reset();
  self.alpha = 1;
}

@end
