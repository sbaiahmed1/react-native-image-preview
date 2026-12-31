#import "ImagePreviewViewerComponentView.h"
#import "../Presenter/ImagePreviewPresenterController.h"
#import "ImagePreviewChromeComponentView.h"
#import "ImagePreviewFrameClock.h"
#import "ImagePreviewPageComponentView.h"
#import "ImagePreviewStripComponentView.h"
#import "ImagePreviewTouchRecognizer.h"
#import "ImagePreviewViewerEvents.h"

#import <React/RCTConversions.h>
#import <React/RCTMountingTransactionObserving.h>
#import <React/RCTUtils.h>
#import <React/UIView+React.h>
#import <react/renderer/components/RNImagePreviewSpec/ComponentDescriptors.h>
#import <react/renderer/components/RNImagePreviewSpec/RCTComponentViewHelpers.h>

#include <imagepreview/ViewerCore.h>

#include <cmath>
#include <memory>
#include <unordered_map>
#include <vector>

using namespace facebook::react;

// No photo fills the screen at this many times its fit size, so a double tap always takes the scale of the app.
static const double kNeverFills = 1e9;

namespace {

// An event of the engine, with the revision of the list its index counts in.
struct EngineEvent {
  imagepreview::Event event;
  int32_t revision;
};

// Everything that starts over when React Native uses the view for another viewer.
struct ViewerSession {
  imagepreview::ViewerCore core{imagepreview::Platform::IOS};
  // As last drawn.
  imagepreview::ShellFrame frame{};
  bool hasFrame = false;
  // Whether React is changing the views, from the start of a commit until all of it is mounted.
  bool isMounting = true;
  // Whether the viewer opens as soon as it has a size.
  bool wantsOpen = false;
  // Whether a close came while React was changing the views, and waits for the end of that.
  bool wantsClose = false;
  bool isSendingEvents = false;
  // Whether the frame event of the end of a motion has to go out once more.
  bool owesFrameEvent = false;
  std::vector<EngineEvent> events;
  std::vector<imagepreview::MountedPage> mountedPages;
  // The number of each photo by its key, also of those that React has unmounted.
  std::unordered_map<std::string, int32_t> photoIds;
  // JS starts from none.
  UIEdgeInsets sentInsets = UIEdgeInsetsZero;
};

} // namespace

static imagepreview::Config ConfigFromProps(const ImagePreviewViewerViewProps &props)
{
  auto config = imagepreview::defaultConfig(imagepreview::Platform::IOS);
  config.pageGap = props.pageGap;
  config.swipeToCloseEnabled = props.swipeToClose;
  config.pinchToCloseEnabled = props.pinchToClose;
  config.tapTogglesChrome = props.tapTogglesChrome;
  if (props.doubleTapScale > 0) {
    config.doubleTapScale = props.doubleTapScale;
    config.doubleTapFillRatio = kNeverFills;
  }
  return config;
}

// Whether two configs are the same in all that the props can change.
static bool HaveSameOptions(const imagepreview::Config &a, const imagepreview::Config &b)
{
  return a.pageGap == b.pageGap && a.swipeToCloseEnabled == b.swipeToCloseEnabled &&
      a.pinchToCloseEnabled == b.pinchToCloseEnabled && a.tapTogglesChrome == b.tapTogglesChrome &&
      a.doubleTapScale == b.doubleTapScale && a.doubleTapFillRatio == b.doubleTapFillRatio;
}

// Null for a page that is not on the strip now.
static const imagepreview::PageBox *BoxOfPage(const imagepreview::ShellFrame &frame, int32_t index)
{
  for (int32_t i = 0; i < frame.pageCount; i++) {
    if (frame.pages[i].index == index) {
      return &frame.pages[i];
    }
  }
  return nullptr;
}

// Whether the photos move. Under a finger they do without frames of their own.
static bool IsMoving(const imagepreview::ShellFrame &frame)
{
  return frame.needsFrame != 0 || frame.claim == static_cast<int32_t>(imagepreview::Claim::Claimed);
}

@interface ImagePreviewViewerComponentView () <
    ImagePreviewFrameClockDelegate,
    ImagePreviewPresentedViewer,
    ImagePreviewTouchTarget,
    RCTImagePreviewViewerViewViewProtocol,
    RCTMountingTransactionObserving>
@end

@implementation ImagePreviewViewerComponentView {
  UIView *_backdrop;
  ImagePreviewStripComponentView *_strip;
  ImagePreviewChromeComponentView *_chrome;
  // As of the last commit.
  NSArray<ImagePreviewPageComponentView *> *_pages;
  __weak ImagePreviewPresenterController *_presenter;
  ImagePreviewFrameClock *_clock;
  ImagePreviewTouchRecognizer *_touches;
  std::unique_ptr<ViewerSession> _session;
  BOOL _isInBackground;
  // Whether UIKit gives the screen another size, which is the only time its animation moves the photos.
  BOOL _isTurning;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ImagePreviewViewerViewComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = ImagePreviewViewerViewShadowNode::defaultSharedProps();
    _session = std::make_unique<ViewerSession>();
    _backdrop = [UIView new];
    _backdrop.userInteractionEnabled = NO;
    [self addSubview:_backdrop];
    _clock = [ImagePreviewFrameClock new];
    _clock.delegate = self;
    _touches = [[ImagePreviewTouchRecognizer alloc] initWithTouchTarget:self];
    [self addGestureRecognizer:_touches];
    [self observeApp];
  }
  return self;
}

- (const ImagePreviewViewerViewProps &)viewerProps
{
  return static_cast<const ImagePreviewViewerViewProps &>(*_props);
}

// Null once React has taken the view away.
- (std::shared_ptr<const imagepreview::ViewerEmitter>)emitter
{
  return std::static_pointer_cast<const imagepreview::ViewerEmitter>(_eventEmitter);
}

#pragma mark - What the engine gets

- (void)updateConfig
{
  auto &engine = _session->core.engine();
  const auto config = ConfigFromProps([self viewerProps]);
  if (!HaveSameOptions(config, engine.config())) {
    engine.setConfig(config);
    [self takeEvents];
  }
}

- (void)updateReduceMotion
{
  const auto reduceMotion = [self viewerProps].reduceMotion;
  BOOL isOn = reduceMotion == ImagePreviewViewerViewReduceMotion::System
      ? UIAccessibilityIsReduceMotionEnabled()
      : reduceMotion == ImagePreviewViewerViewReduceMotion::Always;
  _session->core.engine().setReduceMotion(isOn);
}

- (void)updateViewport
{
  CGSize size = self.bounds.size;
  UIEdgeInsets insets = self.safeAreaInsets;
  _session->core.setViewport(
      {static_cast<float>(size.width), static_cast<float>(size.height)},
      {static_cast<float>(insets.top),
       static_cast<float>(insets.left),
       static_cast<float>(insets.bottom),
       static_cast<float>(insets.right)},
      _layoutMetrics.layoutDirection == LayoutDirection::RightToLeft);
  [self takeEvents];
}

- (void)syncPages
{
  NSMutableArray<ImagePreviewPageComponentView *> *pages = [NSMutableArray new];
  auto &photoIds = _session->photoIds;
  auto &mountedPages = _session->mountedPages;
  mountedPages.clear();
  for (UIView *view in _strip.subviews) {
    if (![view isKindOfClass:ImagePreviewPageComponentView.class]) {
      continue;
    }
    auto *page = (ImagePreviewPageComponentView *)view;
    const auto photo = photoIds.try_emplace([page photo], static_cast<int32_t>(photoIds.size())).first;
    mountedPages.push_back([page mountedPageWithId:photo->second]);
    [pages addObject:page];
  }
  _pages = pages;

  const auto &props = [self viewerProps];
  const imagepreview::Commit commit{
      .revision = props.revision,
      .listRevision = props.listRevision,
      .itemCount = props.itemCount,
      .focusIndex = props.focusIndex,
      .jumpRevision = props.jumpRevision,
      .jumpAnimated = props.jumpAnimated,
  };
  _session->core.syncPages(
      commit, mountedPages.data(), static_cast<int32_t>(mountedPages.size()), CACurrentMediaTime());
  [self takeEvents];
}

// Reads the events right after the call that made them, because the next one can bring another revision.
- (void)takeEvents
{
  auto &engine = _session->core.engine();
  for (int32_t i = 0; i < engine.eventCount(); i++) {
    const auto &event = engine.eventAt(i);
    if (event.type == imagepreview::EventType::Closed) {
      _session->wantsOpen = false;
    }
    _session->events.push_back({event, _session->core.revision()});
  }
  engine.clearEvents();
}

- (void)runCommand:(imagepreview::Command)command
{
  auto &engine = _session->core.engine();
  if (engine.isOpen()) {
    engine.command(command, 0, CACurrentMediaTime());
    [self render];
  }
}

- (void)openIfWanted
{
  if (!_session->wantsOpen || CGRectIsEmpty(self.bounds)) {
    return;
  }
  _session->wantsOpen = false;
  auto &engine = _session->core.engine();
  // One that is open already was only taken off the screen, and shows again as soon as the presenter does.
  if (engine.isOpen() || [self viewerProps].openAnimation == ImagePreviewViewerViewOpenAnimation::None) {
    engine.openAtOnce();
  } else {
    engine.openWithoutTrigger(CACurrentMediaTime());
  }
  [self takeEvents];
}

#pragma mark - What the engine says

// To be called after every call to the engine.
- (void)render
{
  if (_session->isMounting) {
    return;
  }
  [self takeEvents];
  const auto frame = _session->core.frame();
  BOOL wasMoving = IsMoving(_session->frame);
  BOOL isNew = !_session->hasFrame || !imagepreview::isSameFrameEvent(frame, _session->frame);
  _session->frame = frame;
  _session->hasFrame = true;
  _session->owesFrameEvent = !IsMoving(frame) && (isNew || wasMoving || _session->owesFrameEvent);
  [self updateClock];

  // One transaction, so what the presenter and a worklet do for an event shows in the same frame.
  [CATransaction begin];
  if (_isTurning) {
    [self placeLayers];
  } else {
    [self placeLayersWithoutAnimation];
  }
  if (UIView.inheritedAnimationDuration > 0) {
    // What a worklet moves must not join an animation of UIKit.
    [UIView performWithoutAnimation:^{
      [self sendAllWithFrameEvent:isNew];
    }];
  } else {
    [self sendAllWithFrameEvent:isNew];
  }
  [CATransaction commit];
}

- (void)placeLayersWithoutAnimation
{
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  [UIView performWithoutAnimation:^{
    [self placeLayers];
  }];
  [CATransaction commit];
}

- (void)placeLayers
{
  const auto &frame = _session->frame;
  const auto &mountedPages = _session->mountedPages;
  CGRect bounds = self.bounds;
  _backdrop.frame = bounds;
  _backdrop.alpha = frame.backdropOpacity;
  _strip.alpha = frame.contentOpacity;
  // A finger that lands while the viewer goes away presses nothing in a page.
  _strip.userInteractionEnabled = !_session->core.engine().closePending() &&
      frame.transitionPhase != static_cast<int32_t>(imagepreview::TransitionPhase::Closing);
  [_chrome setVisibility:frame.chromeOpacity];
  for (NSUInteger i = 0; i < _pages.count; i++) {
    ImagePreviewPageComponentView *page = _pages[i];
    const auto *box = BoxOfPage(frame, mountedPages[i].index);
    // In a turn a page that appears beside the photo would be on the screen until the animation has ended.
    BOOL shows = box != nullptr && (!page.hidden || std::abs(box->pageX) < bounds.size.width || !self.isInTurn);
    if (shows) {
      page.frame = CGRectMake(box->pageX, 0, bounds.size.width, bounds.size.height);
      [page applyBox:*box];
      if (page.hidden) {
        // It has no place on the screen that an animation could start from.
        [page stopMoving];
      }
    }
    page.hidden = !shows;
  }
}

// Whether UIKit still moves the viewer to its new size.
- (BOOL)isInTurn
{
  return _isTurning || self.layer.animationKeys.count > 0;
}

- (void)updateClock
{
  _clock.running = !_isInBackground && (_session->frame.needsFrame != 0 || _session->owesFrameEvent);
}

- (void)frameClockDidTick:(CFTimeInterval)time
{
  if (_session->frame.needsFrame != 0) {
    _session->core.engine().frame(time);
    [self render];
    return;
  }
  // The last frame event of a motion goes out twice, because a commit of React can undo what a worklet did for the first.
  _session->owesFrameEvent = false;
  [self updateClock];
  [self sendFrame];
}

#pragma mark - Events

// Nothing after this may count on the viewer, because a worklet can mount the next commit in the middle of an event.
- (void)sendAllWithFrameEvent:(BOOL)hasFrameEvent
{
  double offset = 0;
  if (_session->core.stripOffset(offset)) {
    [_strip setOffset:offset];
  }
  if (hasFrameEvent) {
    [self sendFrame];
  }
  [self sendEvents];
  [self sendPosition];
  [self sendInsets];
}

- (void)sendEvents
{
  // An event that comes while another one is sent waits for its turn.
  if (_session->isSendingEvents) {
    return;
  }
  _session->isSendingEvents = true;
  for (size_t i = 0; i < _session->events.size(); i++) {
    const EngineEvent next = _session->events[i];
    // Unless the viewer has opened again since.
    if (next.event.type == imagepreview::EventType::Closed && !_session->core.engine().isOpen()) {
      [_presenter viewerDidClose];
    }
    if (const auto emitter = [self emitter]) {
      imagepreview::sendEvent(*emitter, next.event, next.revision);
    }
  }
  _session->events.clear();
  _session->isSendingEvents = false;
}

- (void)sendPosition
{
  const auto emitter = [self emitter];
  imagepreview::Position position{};
  if (emitter != nullptr && _session->core.takePosition(position)) {
    imagepreview::sendPosition(*emitter, position);
  }
}

- (void)sendInsets
{
  const auto emitter = [self emitter];
  UIEdgeInsets insets = self.safeAreaInsets;
  // Without a window there are none, and that is no news.
  if (emitter != nullptr && self.window != nil && !UIEdgeInsetsEqualToEdgeInsets(insets, _session->sentInsets)) {
    _session->sentInsets = insets;
    imagepreview::sendInsets(*emitter, insets);
  }
}

#pragma mark - ImagePreviewTouchTarget

- (BOOL)isContent:(UIView *)view
{
  return [view isDescendantOfView:self] && !(_chrome != nil && [view isDescendantOfView:_chrome]);
}

- (imagepreview::Claim)feedPhase:(imagepreview::PointerPhase)phase
                         samples:(const std::vector<imagepreview::PointerSample> &)samples
{
  auto &engine = _session->core.engine();
  engine.pointer(phase, samples.data(), static_cast<int32_t>(samples.size()));
  return engine.output().claim;
}

- (void)touchesDidChange
{
  [self render];
}

#pragma mark - UIView

- (void)layoutSubviews
{
  [super layoutSubviews];
  [self viewportDidChange];
}

- (void)safeAreaInsetsDidChange
{
  [super safeAreaInsetsDidChange];
  [self viewportDidChange];
}

- (void)viewportDidChange
{
  // The end of the commit does the same, with the pages that belong to the new size.
  if (_session->isMounting) {
    return;
  }
  [self updateViewport];
  [self openIfWanted];
  [self render];
}

#pragma mark - App

- (void)observeApp
{
  _isInBackground = RCTSharedApplication().applicationState == UIApplicationStateBackground;
  NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
  [center addObserver:self
             selector:@selector(appDidEnterBackground)
                 name:UIApplicationDidEnterBackgroundNotification
               object:nil];
  [center addObserver:self
             selector:@selector(appWillEnterForeground)
                 name:UIApplicationWillEnterForegroundNotification
               object:nil];
  [center addObserver:self
             selector:@selector(updateReduceMotion)
                 name:UIAccessibilityReduceMotionStatusDidChangeNotification
               object:nil];
}

- (void)appDidEnterBackground
{
  _isInBackground = YES;
  [_touches cancel];
  // Nobody sees the rest of a close, and JS waits for its end.
  _session->core.engine().finishClose();
  [self render];
}

// The first frame after a pause ends every motion, because the time went on.
- (void)appWillEnterForeground
{
  _isInBackground = NO;
  [self updateClock];
}

#pragma mark - ImagePreviewPresentedViewer

- (void)findPresenter
{
  UIViewController *controller = [self reactViewController];
  if (![controller isKindOfClass:ImagePreviewPresenterController.class]) {
    controller = nil;
  }
  if (_presenter == controller) {
    return;
  }
  [self leavePresenter];
  _presenter = (ImagePreviewPresenterController *)controller;
  _presenter.viewer = self;
}

- (void)leavePresenter
{
  if (_presenter.viewer == self) {
    _presenter.viewer = nil;
  }
  _presenter = nil;
}

// React answers a new size of the screen later, so a viewer that fills the presenter takes that size itself. Any other has the frame of React, also after a turn in which it did fill.
- (void)fillPresenter
{
  UIView *superview = self.superview;
  UIView *screen = _presenter.viewIfLoaded;
  // Not the bounds of the screen, because React Native can mount a commit between a new frame of UIKit and its layout pass.
  CGRect all = {CGPointZero, _presenter.screenSize};
  if (CGRectIsEmpty(all)) {
    return;
  }
  // Compared in the numbers of React, because the screen can turn again before React answers.
  CGRect frame = RCTCGRectFromRect(_layoutMetrics.frame);
  CGRect laidOut = [superview convertRect:frame toView:screen];
  if (CGRectEqualToRect(laidOut, CGRect{CGPointZero, _presenter.contentSize})) {
    frame = [superview convertRect:all fromView:screen];
  }
  self.center = CGPointMake(CGRectGetMidX(frame), CGRectGetMidY(frame));
  self.bounds = CGRect{CGPointZero, frame.size};
}

- (void)presenterDidShow
{
  _session->wantsOpen = true;
  if (!_session->isMounting) {
    [self openIfWanted];
    [self render];
  }
}

// The engine rests after a new size, so the animation of UIKit only leads from one place to the other.
- (void)presenterDidResize
{
  if (_session->isMounting) {
    return;
  }
  // The screen turns under the fingers, and the photo has to rest for the animation.
  [_touches cancel];
  // From here on, because new bounds can bring new insets, and those draw on the spot.
  _isTurning = YES;
  [self fillPresenter];
  [self updateViewport];
  [self openIfWanted];
  [self render];
  _isTurning = NO;
}

- (void)closeFromPresenter
{
  [self close];
}

#pragma mark - Commands

- (void)handleCommand:(const NSString *)commandName args:(const NSArray *)args
{
  RCTImagePreviewViewerViewHandleCommand(self, commandName, args);
}

- (void)close
{
  if (_session->isMounting) {
    [self closeAfterCommit];
    return;
  }
  auto &engine = _session->core.engine();
  BOOL isSeen = engine.isOpen() && !_isInBackground;
  engine.command(imagepreview::Command::Close, 0, CACurrentMediaTime());
  if (!isSeen) {
    engine.finishClose();
  }
  [self render];
}

// The presenter can get its request later in the commit than the viewer, and would show a viewer that has closed already.
- (void)closeAfterCommit
{
  _session->wantsClose = true;
  dispatch_async(dispatch_get_main_queue(), ^{
    // False again when the view has been used for another viewer since.
    if (self->_session->wantsClose) {
      self->_session->wantsClose = false;
      [self close];
    }
  });
}

- (void)zoomIn
{
  [self runCommand:imagepreview::Command::ZoomIn];
}

- (void)zoomOut
{
  [self runCommand:imagepreview::Command::ZoomOut];
}

- (void)resetZoom
{
  [self runCommand:imagepreview::Command::ResetZoom];
}

- (void)sendFrame
{
  const auto emitter = [self emitter];
  if (emitter != nullptr && !_session->isMounting) {
    imagepreview::sendFrame(*emitter, _session->frame);
  }
}

#pragma mark - RCTComponentViewProtocol

- (void)mountChildComponentView:(UIView<RCTComponentViewProtocol> *)childComponentView index:(NSInteger)index
{
  if ([childComponentView isKindOfClass:ImagePreviewStripComponentView.class]) {
    _strip = (ImagePreviewStripComponentView *)childComponentView;
  } else if ([childComponentView isKindOfClass:ImagePreviewChromeComponentView.class]) {
    _chrome = (ImagePreviewChromeComponentView *)childComponentView;
  }
  // The backdrop is below everything that React mounts.
  [_backdrop.superview insertSubview:childComponentView atIndex:index + 1];
}

- (void)unmountChildComponentView:(UIView<RCTComponentViewProtocol> *)childComponentView index:(NSInteger)index
{
  if (childComponentView == _strip) {
    _strip = nil;
  } else if (childComponentView == _chrome) {
    _chrome = nil;
  }
  [childComponentView removeFromSuperview];
}

- (void)prepareForRecycle
{
  [super prepareForRecycle];
  [self startOver];
}

- (void)invalidate
{
  [super invalidate];
  [self startOver];
}

- (void)startOver
{
  _clock.running = NO;
  [self leavePresenter];
  _pages = nil;
  _session = std::make_unique<ViewerSession>();
}

#pragma mark - RCTMountingTransactionObserving

- (void)mountingTransactionWillMount:(const MountingTransaction &)transaction
                withSurfaceTelemetry:(const SurfaceTelemetry &)surfaceTelemetry
{
  _session->isMounting = true;
}

// The props of a commit are read here and not when they are set, because one mount can hold two commits.
- (void)mountingTransactionDidMount:(const MountingTransaction &)transaction
               withSurfaceTelemetry:(const SurfaceTelemetry &)surfaceTelemetry
{
  const auto &backdropColor = [self viewerProps].backdropColor;
  UIColor *color = backdropColor ? RCTUIColorFromSharedColor(backdropColor) : UIColor.blackColor;
  [UIView performWithoutAnimation:^{
    self->_backdrop.backgroundColor = color;
  }];
  // Beside a viewer that is smaller than the screen the next page would show.
  self.clipsToBounds = YES;
  [self findPresenter];
  if (_presenter == nil && _session->core.revision() == 0) {
    // Nobody tells a viewer without a presenter that it is on the screen.
    _session->wantsOpen = true;
  }
  [self fillPresenter];
  // Only now, so that the engine never gets a size of React that the screen has left behind.
  _session->isMounting = false;
  // The size of a turn can come with the commit itself, for example when there is no presenter.
  _isTurning = UIView.inheritedAnimationDuration > 0 && _session->hasFrame &&
      !CGSizeEqualToSize(self.bounds.size, _backdrop.bounds.size);
  if (_isTurning) {
    // The cancel draws, and this commit can have taken some of the pages away.
    _pages = nil;
    [_touches cancel];
  }
  [self updateConfig];
  [self updateReduceMotion];
  [self updateViewport];
  [self syncPages];
  if (UIView.inheritedAnimationDuration > 0) {
    for (ImagePreviewPageComponentView *page in _pages) {
      [page settleContent];
    }
  }
  [self openIfWanted];
  [self render];
  _isTurning = NO;
}

@end
