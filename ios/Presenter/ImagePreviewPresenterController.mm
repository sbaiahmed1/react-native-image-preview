#import "ImagePreviewPresenterController.h"

#import <React/RCTModalHostViewComponentView.h>
#import <react/renderer/components/modal/ModalHostViewShadowNode.h>

#include <vector>

using namespace facebook::react;

static const int64_t kRetryDelay = 100 * NSEC_PER_MSEC;

// Private in React Native. It keeps the status bar as the app had it until JS changes it.
@interface RCTFabricModalHostViewController (ImagePreview)
- (void)captureStatusBarAppearance;
@end

// The view of React Native's own Modal, for the controller that shows it.
static RCTModalHostViewComponentView *ModalOfController(UIViewController *controller)
{
  if (![controller isKindOfClass:RCTFabricModalHostViewController.class]) {
    return nil;
  }
  id modal = ((RCTFabricModalHostViewController *)controller).delegate;
  return [modal isKindOfClass:RCTModalHostViewComponentView.class] ? modal : nil;
}

struct ModalBelow {
  UIViewController *controller;
  // React Native uses the view of a closed modal again, with another tag.
  NSInteger tag;
};

// How far the newest request is.
enum class RequestPhase {
  // Nothing is asked for.
  Ended,
  // To be shown, and nobody has been told yet.
  Asked,
  Shown,
  // Taken down for a moment. It comes back without telling anyone.
  Away,
  // To be taken down. Its end is told when it is off the screen.
  Ending,
};

@implementation ImagePreviewPresenterController {
  RequestPhase _phase;
  NSInteger _request;
  BOOL _visible;
  BOOL _viewerKnows;
  // React Native's own modals below this controller, the lowest first.
  std::vector<ModalBelow> _modalsBelow;
  // A picture of the viewer over the window, for the frame in which a modal below closes.
  UIView *_cover;
  BOOL _isWaitingForTransition;
  BOOL _isRetryScheduled;
  BOOL _isStatusBarHidden;
}

@dynamic delegate;

- (instancetype)init
{
  if (self = [super init]) {
    self.modalPresentationStyle = UIModalPresentationOverFullScreen;
    // Only seen when something else takes the controller down with an animation.
    self.modalTransitionStyle = UIModalTransitionStyleCrossDissolve;
    self.modalPresentationCapturesStatusBarAppearance = YES;
    // The superclass starts with none, and UIKit crashes on that. These are the defaults of UIKit.
    self.supportedInterfaceOrientations = UIDevice.currentDevice.userInterfaceIdiom == UIUserInterfaceIdiomPhone
        ? UIInterfaceOrientationMaskAllButUpsideDown
        : UIInterfaceOrientationMaskAll;
  }
  return self;
}

- (void)loadView
{
  [super loadView];
  self.view.accessibilityViewIsModal = YES;
}

#pragma mark - What is asked for

- (BOOL)isRequested
{
  return _phase == RequestPhase::Asked || _phase == RequestPhase::Shown || _phase == RequestPhase::Away;
}

- (void)setVisible:(BOOL)visible request:(NSInteger)request
{
  if (request > _request || (visible && !_visible)) {
    if (visible) {
      // The request before this one ends here, also when it is still on the screen or on its way out.
      [self endRequest];
    }
    _phase = RequestPhase::Asked;
    _viewerKnows = NO;
  }
  _visible = visible;
  _request = MAX(_request, request);
  if (!visible && _phase != RequestPhase::Ended) {
    _phase = RequestPhase::Ending;
  }
  [self updatePresentation];
}

- (void)hide
{
  [self setVisible:NO request:_request];
}

- (void)setViewer:(id<ImagePreviewPresentedViewer>)viewer
{
  if (_viewer == viewer) {
    return;
  }
  _viewer = viewer;
  _viewerKnows = NO;
  [self setStatusBarHidden:NO];
  // Not at once, because the commit that brings the viewer can bring a new request too.
  [self updateSoon];
}

- (void)viewerDidClose
{
  if (self.isRequested) {
    _phase = RequestPhase::Ending;
  }
  [self updatePresentation];
}

- (void)endRequest
{
  if (_phase != RequestPhase::Ended) {
    _phase = RequestPhase::Ended;
    [self.delegate presenterDidHideRequest:_request];
  }
}

#pragma mark - Presentation

// Takes the next step to what is asked for, and comes back every 100 ms until UIKit is there.
- (void)updatePresentation
{
  BOOL isUp = self.presentingViewController != nil;
  BOOL waitsForModal = !isUp && [self closeModalsLeftBehind];
  if (_phase == RequestPhase::Shown && !isUp) {
    // Something else has taken the controller down. That ends the request, unless it was a modal that wanted to close.
    _phase = waitsForModal ? RequestPhase::Away : RequestPhase::Ending;
  }
  if (_phase == RequestPhase::Ending && !isUp) {
    [self endRequest];
  }

  UIWindow *window = self.isRequested ? [self.delegate hostWindow] : nil;
  // When something else is taking the controller down, that ends the request.
  if (_phase == RequestPhase::Shown && window == nil && !self.isBeingDismissed) {
    _phase = RequestPhase::Away;
  }

  // UIKit can need some frames to take the view away, so it hides first.
  self.viewIfLoaded.hidden = window == nil || (self.isBeingDismissed && _phase != RequestPhase::Shown);
  if (window == nil) {
    [self removeCover];
  }

  if (_phase == RequestPhase::Shown) {
    [self tellViewer];
    return;
  }
  if (isUp) {
    if (![self waitsForTransitionOf:self]) {
      if (window != nil) {
        [self didComeUp];
        return;
      }
      [self takeDown:self];
    }
  } else if (!waitsForModal) {
    if (window == nil) {
      return;
    }
    [self presentInWindow:window];
  }
  [self retryLater];
}

- (void)didComeUp
{
  BOOL isFirstTime = _phase == RequestPhase::Asked;
  _phase = RequestPhase::Shown;
  [self removeCover];
  if (isFirstTime) {
    [self.delegate presenterDidShowRequest:_request];
  }
  [self tellViewer];
}

- (void)tellViewer
{
  id<ImagePreviewPresentedViewer> viewer = self.viewer;
  if (viewer != nil && !_viewerKnows) {
    _viewerKnows = YES;
    [viewer presenterDidShow];
  }
}

- (void)presentInWindow:(UIWindow *)window
{
  UIViewController *presenter = window.rootViewController;
  BOOL isAboveLeaving = NO;
  while (presenter.presentedViewController != nil && !presenter.presentedViewController.isBeingDismissed) {
    presenter = presenter.presentedViewController;
    if ([presenter isKindOfClass:ImagePreviewPresenterController.class]) {
      // Another viewer that is about to go would take this one along.
      isAboveLeaving = isAboveLeaving || !((ImagePreviewPresenterController *)presenter).isRequested;
    }
  }
  // The screen of the presenter can still be sliding in, and the viewer would cover that.
  if ([self waitsForTransitionOf:presenter] || [self waitsForTransitionOf:[self.delegate reactViewController]] ||
      isAboveLeaving) {
    return;
  }

  // Once for a request, because the viewer can have hidden the status bar when it comes back.
  if (_phase == RequestPhase::Asked && [self respondsToSelector:@selector(captureStatusBarAppearance)]) {
    [self captureStatusBarAppearance];
  }
  [presenter presentViewController:self
                          animated:NO
                        completion:^{
                          [self updateSoon];
                        }];
  [self findModalsBelow];
}

// Takes down the controller and everything above it.
- (void)takeDown:(UIViewController *)controller
{
  UIViewController *presenter = controller.presentingViewController;
  // UIKit would take down the presenter when the controller is on its way out already.
  if (presenter == nil || controller.isBeingDismissed) {
    return;
  }
  // A controller that is asked itself only takes down what is above it.
  UIViewController *asked = presenter.presentedViewController == controller ? presenter : controller;
  [asked dismissViewControllerAnimated:NO
                            completion:^{
                              // UIKit also calls back when it has done nothing, and then the next try has to wait.
                              if (controller.presentingViewController == nil) {
                                [self updateSoon];
                              }
                            }];
}

- (void)findModalsBelow
{
  _modalsBelow.clear();
  UIViewController *controller = self.presentingViewController;
  while (controller != nil) {
    if (RCTModalHostViewComponentView *modal = ModalOfController(controller)) {
      _modalsBelow.insert(_modalsBelow.begin(), {controller, modal.tag});
    }
    controller = controller.presentingViewController;
  }
}

- (void)closeModalsBelowWithTags:(NSIndexSet *)tags
{
  for (const auto &modal : _modalsBelow) {
    if ([tags containsIndex:modal.tag]) {
      if (_phase == RequestPhase::Shown) {
        [self showCover];
        _phase = RequestPhase::Away;
      }
      // Without the animation of the modal, because nobody can see it below the viewer.
      [self takeDown:modal.controller];
      return;
    }
  }
}

- (void)showCover
{
  [self removeCover];
  _cover = [self.view snapshotViewAfterScreenUpdates:NO];
  [self.view.window addSubview:_cover];
}

- (void)removeCover
{
  [_cover removeFromSuperview];
  _cover = nil;
}

// UIKit takes down the viewer in place of a modal below it that React Native closes. This closes the modal.
- (BOOL)closeModalsLeftBehind
{
  std::erase_if(_modalsBelow, [](const ModalBelow &modal) {
    RCTModalHostViewComponentView *view = ModalOfController(modal.controller);
    // A tag of 0 is a modal that was closed before this controller came up.
    BOOL isOpen = modal.tag != 0 && view.tag == modal.tag &&
        static_cast<const ModalHostViewProps &>(*[view props]).visible;
    return isOpen || modal.controller.presentingViewController == nil;
  });
  if (_modalsBelow.empty()) {
    return NO;
  }
  UIViewController *lowest = _modalsBelow.front().controller;
  if (![self waitsForTransitionOf:lowest]) {
    [self takeDown:lowest];
  }
  return YES;
}

// UIKit drops a request during a transition, or carries it out later, when it may not be wanted any more.
- (BOOL)waitsForTransitionOf:(UIViewController *)controller
{
  id<UIViewControllerTransitionCoordinator> coordinator = controller.transitionCoordinator;
  if (coordinator == nil) {
    return controller.isBeingPresented || controller.isBeingDismissed;
  }
  if (!_isWaitingForTransition) {
    _isWaitingForTransition =
        [coordinator animateAlongsideTransition:nil
                                     completion:^(id<UIViewControllerTransitionCoordinatorContext> context) {
                                       self->_isWaitingForTransition = NO;
                                       [self updateSoon];
                                     }];
  }
  return YES;
}

// UIKit still counts a transition as running while it calls back about its end.
- (void)updateSoon
{
  // The blocks hold the controller, so it closes a modal that is left behind also when the view is gone.
  dispatch_async(dispatch_get_main_queue(), ^{
    [self updatePresentation];
  });
}

- (void)retryLater
{
  if (_isRetryScheduled) {
    return;
  }
  _isRetryScheduled = YES;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, kRetryDelay), dispatch_get_main_queue(), ^{
    self->_isRetryScheduled = NO;
    [self removeCover];
    [self updatePresentation];
  });
}

- (void)viewDidDisappear:(BOOL)animated
{
  [super viewDidDisappear:animated];
  self.screenSize = CGSizeZero;
  [self updateSoon];
}

#pragma mark - Accessibility

- (BOOL)accessibilityPerformEscape
{
  id<ImagePreviewPresentedViewer> viewer = self.viewer;
  if (viewer != nil) {
    [viewer closeFromPresenter];
  } else {
    [self.delegate presenterDidRequestClose];
  }
  return YES;
}

#pragma mark - Status bar

- (void)setStatusBarHidden:(BOOL)hidden
{
  if (_isStatusBarHidden == hidden) {
    return;
  }
  _isStatusBarHidden = hidden;
  [UIView animateWithDuration:UINavigationControllerHideShowBarDuration
                   animations:^{
                     [self setNeedsStatusBarAppearanceUpdate];
                   }];
}

- (BOOL)prefersStatusBarHidden
{
  return _isStatusBarHidden || [super prefersStatusBarHidden];
}

- (UIStatusBarAnimation)preferredStatusBarUpdateAnimation
{
  return UIStatusBarAnimationFade;
}

@end
