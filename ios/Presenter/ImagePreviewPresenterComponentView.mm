#import "ImagePreviewPresenterComponentView.h"
#import "ImagePreviewPresenterController.h"

#import <React/RCTConversions.h>
#import <React/RCTMountingTransactionObserving.h>
#import <React/UIView+React.h>
#import <react/renderer/components/RNImagePreviewSpec/ImagePreviewPresenterViewComponentDescriptor.h>
#import <react/renderer/components/modal/ModalHostViewShadowNode.h>

using namespace facebook::react;

@interface ImagePreviewPresenterComponentView () <ImagePreviewPresenterDelegate, RCTMountingTransactionObserving>
@end

@implementation ImagePreviewPresenterComponentView {
  ImagePreviewPresenterController *_controller;
  ImagePreviewPresenterViewShadowNode::ConcreteState::Shared _state;
  // As last sent. The state only gets it with a later commit.
  facebook::react::Size _sentSize;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ImagePreviewPresenterViewComponentDescriptor>();
}

// UIKit can still be busy with the controller when React is done with this view.
+ (BOOL)shouldBeRecycled
{
  return NO;
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = ImagePreviewPresenterViewShadowNode::defaultSharedProps();
    _controller = [ImagePreviewPresenterController new];
    _controller.delegate = self;
  }
  return self;
}

#pragma mark - Presentation

- (void)updateController
{
  UIWindow *window = [self hostWindow];
  // The controller reports its own size while it is on the screen.
  if (window != nil && _controller.presentingViewController == nil) {
    // At once when it is about to show, so the content never shows at another size.
    [self updateContentSize:window.bounds.size
                 updateMode:static_cast<const ImagePreviewPresenterViewProps &>(*_props).visible
                     ? EventQueue::UpdateMode::unstable_Immediate
                     : EventQueue::UpdateMode::Asynchronous];
  }
  // Read after the size, because that can mount a newer commit on the spot.
  const auto &props = static_cast<const ImagePreviewPresenterViewProps &>(*_props);
  [_controller setVisible:props.visible request:props.request];
}

- (void)updateContentSize:(CGSize)size updateMode:(EventQueue::UpdateMode)updateMode
{
  auto contentSize = RCTSizeFromCGSize(size);
  // A copy, because the update can replace the state of this view.
  auto state = _state;
  if (state == nullptr || size.width <= 0 || size.height <= 0) {
    return;
  }
  // A size that is only on its way comes too late for content that is about to show.
  BOOL canWait = updateMode == EventQueue::UpdateMode::Asynchronous;
  if (_sentSize == contentSize && (canWait || state->getData().size == contentSize)) {
    return;
  }
  _sentSize = contentSize;
  state->updateState(ImagePreviewPresenterViewState{contentSize}, updateMode);
}

- (std::shared_ptr<const ImagePreviewPresenterViewEventEmitter>)presenterEventEmitter
{
  return std::static_pointer_cast<const ImagePreviewPresenterViewEventEmitter>(_eventEmitter);
}

#pragma mark - UIView

- (void)didMoveToWindow
{
  [super didMoveToWindow];
  // On the next turn, because a view that moves to another parent has no window for a moment.
  __weak __typeof(self) weakSelf = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    [weakSelf updateController];
  });
}

// The content is in the controller, so this view takes no touches from the app.
- (UIView *)hitTest:(CGPoint)point withEvent:(UIEvent *)event
{
  return nil;
}

#pragma mark - ImagePreviewPresenterDelegate

- (UIWindow *)hostWindow
{
  if (self.window != nil) {
    return self.window;
  }
  UIViewController *controller = [self reactViewController];
  while (controller.parentViewController != nil) {
    controller = controller.parentViewController;
  }
  if (controller == nil || ![self isDescendantOfView:controller.view]) {
    return nil;
  }
  // UIKit takes the views below a full screen modal out of their window, so the modal knows the window.
  while (controller != nil && controller.viewIfLoaded.window == nil) {
    controller = controller.presentedViewController;
  }
  return controller.view.window;
}

- (void)boundsDidChange:(CGRect)newBounds
{
  // Not at once, because UIKit is in the middle of a layout, and its animation must not move what React lays out.
  [self updateContentSize:newBounds.size updateMode:EventQueue::UpdateMode::Asynchronous];
  _controller.screenSize = newBounds.size;
  [_controller.viewer presenterDidResize];
}

- (void)presenterDidShowRequest:(NSInteger)request
{
  if (auto eventEmitter = [self presenterEventEmitter]) {
    eventEmitter->onShow({.request = static_cast<int>(request)});
  }
}

- (void)presenterDidHideRequest:(NSInteger)request
{
  if (auto eventEmitter = [self presenterEventEmitter]) {
    eventEmitter->onHidden({.request = static_cast<int>(request)});
  }
}

- (void)presenterDidRequestClose
{
  if (auto eventEmitter = [self presenterEventEmitter]) {
    eventEmitter->onRequestClose({});
  }
}

#pragma mark - RCTComponentViewProtocol

- (void)updateState:(const State::Shared &)state oldState:(const State::Shared &)oldState
{
  _state = std::static_pointer_cast<const ImagePreviewPresenterViewShadowNode::ConcreteState>(state);
}

- (void)updateLayoutMetrics:(const LayoutMetrics &)layoutMetrics
           oldLayoutMetrics:(const LayoutMetrics &)oldLayoutMetrics
{
  [super updateLayoutMetrics:layoutMetrics oldLayoutMetrics:oldLayoutMetrics];
  _controller.contentSize = RCTCGSizeFromSize(layoutMetrics.frame.size);
}

- (void)mountChildComponentView:(UIView<RCTComponentViewProtocol> *)childComponentView index:(NSInteger)index
{
  [_controller.view insertSubview:childComponentView atIndex:index];
}

- (void)unmountChildComponentView:(UIView<RCTComponentViewProtocol> *)childComponentView index:(NSInteger)index
{
  [childComponentView removeFromSuperview];
}

- (void)invalidate
{
  [super invalidate];
  // The controller finishes on its own, and is gone once UIKit has let go of it.
  _controller.delegate = nil;
  [_controller hide];
  _controller = nil;
}

#pragma mark - RCTMountingTransactionObserving

// Before the commit, because UIKit closes the viewer in place of a modal below it that closes in the commit.
- (void)mountingTransactionWillMount:(const MountingTransaction &)transaction
                withSurfaceTelemetry:(const SurfaceTelemetry &)surfaceTelemetry
{
  if (!_controller.isRequested) {
    return;
  }
  NSMutableIndexSet *closingModals = [NSMutableIndexSet new];
  for (const auto &mutation : transaction.getMutations()) {
    BOOL isDeleted = mutation.type == ShadowViewMutation::Delete;
    if (!isDeleted && mutation.type != ShadowViewMutation::Update) {
      continue;
    }
    const auto &shadowView = isDeleted ? mutation.oldChildShadowView : mutation.newChildShadowView;
    if (shadowView.tag == self.tag) {
      if (isDeleted) {
        [_controller hide];
        return;
      }
      const auto &props = static_cast<const ImagePreviewPresenterViewProps &>(*shadowView.props);
      if (!props.visible) {
        [_controller setVisible:NO request:props.request];
        return;
      }
    } else if (shadowView.componentHandle == ModalHostViewShadowNode::Handle()) {
      if (isDeleted || !static_cast<const ModalHostViewProps &>(*shadowView.props).visible) {
        [closingModals addIndex:shadowView.tag];
      }
    }
  }
  [_controller closeModalsBelowWithTags:closingModals];
}

// After the whole commit, so that a sheet that closes in it is no longer the topmost controller.
- (void)mountingTransactionDidMount:(const MountingTransaction &)transaction
               withSurfaceTelemetry:(const SurfaceTelemetry &)surfaceTelemetry
{
  [self updateController];
}

@end
