#import "ImagePreviewTouchRecognizer.h"

#import <React/RCTSurfaceTouchHandler.h>
#import <UIKit/UIGestureRecognizerSubclass.h>

#include <algorithm>
#include <cmath>

using imagepreview::Claim;
using imagepreview::PointerPhase;
using imagepreview::PointerSample;

// A pan of UIKit begins this far from where the finger landed, counted to the side or up and down.
static const CGFloat kPanDistance = 10;
// A scroll view that has less than this left is at its end, because its offsets are rounded to pixels.
static const CGFloat kScrollEnd = 0.5;

namespace {

struct Finger {
  UITouch *touch;
  CGPoint landing;
  // As last fed.
  PointerSample sample;
};

enum class Verdict {
  Feed,
  // Not yet, because a pan in the page can still begin.
  Wait,
  // The content keeps the finger.
  GiveUp,
};

} // namespace

static UIScrollView *ScrollViewOfPan(UIGestureRecognizer *recognizer)
{
  if (![recognizer.view isKindOfClass:UIScrollView.class]) {
    return nil;
  }
  auto *scrollView = (UIScrollView *)recognizer.view;
  return scrollView.panGestureRecognizer == recognizer ? scrollView : nil;
}

// Whether a finger that moves this way, in the coordinates of the scroll view, has something to scroll.
static BOOL CanScroll(UIScrollView *scrollView, CGPoint way, BOOL isSideways)
{
  UIEdgeInsets insets = scrollView.adjustedContentInset;
  CGPoint offset = scrollView.contentOffset;
  CGSize size = scrollView.bounds.size;
  CGSize content = scrollView.contentSize;
  if (isSideways) {
    return way.x > 0 ? offset.x > kScrollEnd - insets.left
                     : offset.x < content.width + insets.right - size.width - kScrollEnd;
  }
  return way.y > 0 ? offset.y > kScrollEnd - insets.top
                   : offset.y < content.height + insets.bottom - size.height - kScrollEnd;
}

static BOOL HasLeft(UITouch *touch)
{
  return touch.phase == UITouchPhaseEnded || touch.phase == UITouchPhaseCancelled;
}

static void CancelReactTouches(UIView *view)
{
  for (UIView *current = view; current != nil; current = current.superview) {
    for (UIGestureRecognizer *recognizer in current.gestureRecognizers) {
      if ([recognizer isKindOfClass:RCTSurfaceTouchHandler.class]) {
        // Turned off, it sends touchcancel for the fingers that are down, and hears no more of them.
        recognizer.enabled = NO;
        recognizer.enabled = YES;
        return;
      }
    }
  }
}

@interface ImagePreviewTouchRecognizer () <UIGestureRecognizerDelegate>
@end

@implementation ImagePreviewTouchRecognizer {
  __weak id<ImagePreviewTouchTarget> _touchTarget;
  // In the order in which they landed.
  std::vector<Finger> _fingers;
  // Taken by something else while they were down.
  std::vector<__weak UITouch *> _lostFingers;
  int32_t _lastId;
  // Used again for every event.
  std::vector<PointerSample> _moves;
  std::vector<PointerSample> _samples;
  BOOL _hasFed;
  // Whether a finger has moved without the engine, which would take its lift for a tap.
  BOOL _hasWaited;
  // Whether React still has to lose fingers of this gesture.
  BOOL _owesReactCancel;
}

- (instancetype)initWithTouchTarget:(id<ImagePreviewTouchTarget>)target
{
  if (self = [super initWithTarget:nil action:nil]) {
    _touchTarget = target;
    self.delegate = self;
    // Until the gesture begins, the content of a page gets its touches as if nothing else was there. Then UIKit cancels them.
    self.delaysTouchesEnded = NO;
    [self addTarget:self action:@selector(cancelReactIfOwed)];
  }
  return self;
}

- (BOOL)isRecognized
{
  return self.state == UIGestureRecognizerStateBegan || self.state == UIGestureRecognizerStateChanged;
}

- (void)cancel
{
  if (!_fingers.empty()) {
    self.enabled = NO;
    self.enabled = YES;
  }
  // UIKit says nothing to a recognizer that has lost already.
  if (!_fingers.empty()) {
    [self loseFingers];
  }
}

// UIKit calls this for a new state, when everyone has had the event.
- (void)cancelReactIfOwed
{
  if (_owesReactCancel && self.isRecognized) {
    _owesReactCancel = NO;
    CancelReactTouches(self.view);
  }
}

// Not on the spot, because something in the page can still win this event, and React may not have heard of its fingers yet.
- (void)cancelReactAfterEvent
{
  _owesReactCancel = YES;
  [self lookAfterEvent];
}

// UIKit can hold back the start of the gesture until the finger lifts, and the end of one that has lost until the winner is done.
- (void)lookAfterEvent
{
  __weak __typeof(self) weakSelf = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    [weakSelf eventHasEnded];
  });
}

- (void)eventHasEnded
{
  if (self.state == UIGestureRecognizerStateFailed && !_fingers.empty()) {
    [self loseFingers];
  }
  [self cancelReactIfOwed];
}

#pragma mark - Who gets the fingers

- (BOOL)isInPage:(UIGestureRecognizer *)recognizer
{
  return recognizer.view != nil && recognizer.view != self.view && [_touchTarget isContent:recognizer.view];
}

- (BOOL)gestureRecognizer:(UIGestureRecognizer *)gestureRecognizer shouldReceiveTouch:(UITouch *)touch
{
  return [_touchTarget isContent:touch.view];
}

// A scroll view in a page waits until the direction of the drag is known, which takes no longer than its own pan does. One that glides is caught at once.
- (BOOL)shouldBeRequiredToFailByGestureRecognizer:(UIGestureRecognizer *)otherGestureRecognizer
{
  UIScrollView *scrollView = ScrollViewOfPan(otherGestureRecognizer);
  return scrollView != nil && !scrollView.isDecelerating && [self isInPage:otherGestureRecognizer];
}

// UIKit asks this when something else begins.
- (BOOL)canBePreventedByGestureRecognizer:(UIGestureRecognizer *)preventingGestureRecognizer
{
  [self lookAfterEvent];
  return [super canBePreventedByGestureRecognizer:preventingGestureRecognizer];
}

// At its end a scroll view leaves a drag to the side to the strip, and a pull down to the close, as on a sheet. A push up at the end is a habit of readers, so it never closes.
- (BOOL)scrollView:(UIScrollView *)scrollView keeps:(CGPoint)way of:(const Finger &)finger
{
  CGPoint from = [scrollView convertPoint:finger.landing fromView:self.view];
  CGPoint to = [scrollView convertPoint:CGPointMake(finger.landing.x + way.x, finger.landing.y + way.y)
                               fromView:self.view];
  CGPoint inside = CGPointMake(to.x - from.x, to.y - from.y);
  BOOL isSideways = std::abs(way.x) > std::abs(way.y);
  if (CanScroll(scrollView, inside, isSideways)) {
    return YES;
  }
  if (isSideways) {
    return NO;
  }
  if (way.y > 0) {
    return scrollView.refreshControl != nil;
  }
  return CanScroll(scrollView, CGPointMake(0, -inside.y), NO) ||
      (scrollView.bounces && scrollView.alwaysBounceVertical);
}

- (Verdict)verdictFor:(const Finger &)finger
{
  static const double slop = imagepreview::defaultConfig(imagepreview::Platform::IOS).touchSlop;
  CGPoint place = [finger.touch locationInView:self.view];
  CGPoint way = CGPointMake(place.x - finger.landing.x, place.y - finger.landing.y);
  if (std::hypot(way.x, way.y) <= slop) {
    return Verdict::Feed;
  }
  // Until a pan can begin the finger can still turn, and nobody would take it when the recognizer gave up before that.
  BOOL isBeforePans = std::max(std::abs(way.x), std::abs(way.y)) < kPanDistance;
  for (UIGestureRecognizer *other in finger.touch.gestureRecognizers) {
    UIScrollView *scrollView = ScrollViewOfPan(other);
    // With two fingers the engine says first whether it zooms the page. The state of this pan says nothing, because one that UIKit makes wait can already say that it has begun.
    BOOL canScroll = scrollView != nil && _fingers.size() == 1;
    BOOL canPan = scrollView == nil && [other isKindOfClass:UIPanGestureRecognizer.class] &&
        other.state == UIGestureRecognizerStatePossible;
    if ((!canScroll && !canPan) || ![self isInPage:other]) {
      continue;
    }
    if (isBeforePans) {
      return Verdict::Wait;
    }
    if (scrollView != nil && [self scrollView:scrollView keeps:way of:finger]) {
      return Verdict::GiveUp;
    }
  }
  return Verdict::Feed;
}

- (Verdict)verdict
{
  auto verdict = Verdict::Feed;
  for (const auto &finger : _fingers) {
    verdict = std::max(verdict, [self verdictFor:finger]);
  }
  return verdict;
}

// Something in the page has the fingers now, or the system.
- (void)loseFingers
{
  for (const auto &finger : _fingers) {
    _lostFingers.push_back(finger.touch);
  }
  _fingers.clear();
  [self feedCancel];
  [self finishEvent];
}

// New fingers wait until these have lifted, so what has them keeps the screen for itself.
- (BOOL)hasLostFingerBefore:(NSSet<UITouch *> *)touches
{
  // Nothing says that UIKit makes a new object for a new finger.
  std::erase_if(_lostFingers, [touches](UITouch *touch) {
    return touch == nil || HasLeft(touch) || [touches containsObject:touch];
  });
  return !_lostFingers.empty();
}

#pragma mark - What the engine gets

- (Claim)feed:(PointerPhase)phase
{
  _hasFed = YES;
  return [_touchTarget feedPhase:phase samples:_samples];
}

// UIKit calls more than one method for an event in which fingers do different things, and it is drawn once.
- (void)finishEvent
{
  if (_hasFed) {
    _hasFed = NO;
    [_touchTarget touchesDidChange];
  }
}

- (PointerSample)sampleOf:(UITouch *)touch id:(int32_t)pointerId
{
  CGPoint place = [touch locationInView:self.view];
  return {pointerId, static_cast<float>(place.x), static_cast<float>(place.y), touch.timestamp};
}

// Feeds all fingers once for each time at which one of them moved, and returns what the engine says to the last.
- (Claim)feedMoves
{
  std::sort(_moves.begin(), _moves.end(), [](const auto &a, const auto &b) { return a.time < b.time; });
  auto claim = Claim::Undecided;
  for (auto move = _moves.begin(); move != _moves.end();) {
    const double time = move->time;
    for (; move != _moves.end() && move->time == time; move++) {
      for (auto &finger : _fingers) {
        if (finger.sample.id == move->id) {
          finger.sample = *move;
        }
      }
    }
    _samples.clear();
    for (const auto &finger : _fingers) {
      _samples.push_back({finger.sample.id, finger.sample.x, finger.sample.y, time});
    }
    claim = [self feed:PointerPhase::Move];
  }
  return claim;
}

- (void)takeMovesOf:(UIEvent *)event
{
  _moves.clear();
  for (const auto &finger : _fingers) {
    if (finger.touch.phase != UITouchPhaseMoved) {
      continue;
    }
    NSTimeInterval last = finger.sample.time;
    for (UITouch *touch in [event coalescedTouchesForTouch:finger.touch]) {
      if (touch.timestamp > last) {
        _moves.push_back([self sampleOf:touch id:finger.sample.id]);
        last = touch.timestamp;
      }
    }
    // UIKit lists the touch itself last, but does not have to list any.
    if (finger.touch.timestamp > last) {
      _moves.push_back([self sampleOf:finger.touch id:finger.sample.id]);
    }
  }
  if (_moves.empty()) {
    return;
  }
  if (self.isRecognized) {
    [self feedMoves];
    self.state = UIGestureRecognizerStateChanged;
    return;
  }
  const auto verdict = [self verdict];
  if (verdict == Verdict::Wait) {
    _hasWaited = YES;
    return;
  }
  const auto claim = verdict == Verdict::Feed ? [self feedMoves] : Claim::Declined;
  if (claim == Claim::Claimed) {
    self.state = UIGestureRecognizerStateBegan;
    [self cancelReactAfterEvent];
  } else if (claim == Claim::Declined) {
    self.state = UIGestureRecognizerStateFailed;
    [self loseFingers];
  }
}

// What the fingers held goes back to its place, from now on.
- (void)feedCancel
{
  _samples.assign(1, {.time = CACurrentMediaTime()});
  [self feed:PointerPhase::Cancel];
}

// A finger that the system takes, as it does with a palm, counts as lifted while another one goes on.
- (void)takeLifts
{
  BOOL hasLifted = NO;
  _samples.clear();
  for (auto finger = _fingers.begin(); finger != _fingers.end();) {
    if (!HasLeft(finger->touch)) {
      finger++;
      continue;
    }
    hasLifted = hasLifted || finger->touch.phase == UITouchPhaseEnded;
    _samples.push_back([self sampleOf:finger->touch id:finger->sample.id]);
    finger = _fingers.erase(finger);
  }
  if (_samples.empty()) {
    return;
  }
  BOOL isNoTap = _hasWaited && !self.isRecognized;
  if (!_fingers.empty() || (hasLifted && !isNoTap)) {
    [self feed:PointerPhase::Up];
  } else {
    [self feedCancel];
  }
}

#pragma mark - UIGestureRecognizer

- (void)touchesBegan:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event
{
  [super touchesBegan:touches withEvent:event];
  BOOL wasRecognized = self.isRecognized;
  // Fingers that leave in the same event make room first, because the engine follows two.
  [self takeMovesOf:event];
  [self takeLifts];
  if (self.state == UIGestureRecognizerStateFailed) {
    return;
  }
  if (_fingers.empty()) {
    _hasWaited = NO;
    _owesReactCancel = NO;
    if ([self hasLostFingerBefore:touches]) {
      for (UITouch *touch in touches) {
        _lostFingers.push_back(touch);
      }
      self.state = UIGestureRecognizerStateFailed;
      return;
    }
  }
  _samples.clear();
  for (UITouch *touch in touches) {
    const auto sample = [self sampleOf:touch id:++_lastId];
    _fingers.push_back({touch, CGPointMake(sample.x, sample.y), sample});
    _samples.push_back(sample);
  }
  [self feed:PointerPhase::Down];
  if (wasRecognized) {
    // UIKit calls again for a changed state.
    self.state = UIGestureRecognizerStateChanged;
    [self cancelReactAfterEvent];
  }
  [self finishEvent];
}

- (void)touchesMoved:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event
{
  [super touchesMoved:touches withEvent:event];
  [self takeMovesOf:event];
  [self takeLifts];
  [self finishEvent];
}

- (void)touchesEnded:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event
{
  [super touchesEnded:touches withEvent:event];
  [self takeMovesOf:event];
  [self takeLifts];
  if (_fingers.empty() && self.state != UIGestureRecognizerStateFailed) {
    self.state = self.isRecognized ? UIGestureRecognizerStateEnded : UIGestureRecognizerStateFailed;
  }
  [self finishEvent];
}

- (void)touchesCancelled:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event
{
  [super touchesCancelled:touches withEvent:event];
  if (_fingers.empty()) {
    return;
  }
  // UIKit also takes them all when the recognizer is turned off or leaves the window, and then they can still be down.
  BOOL hasLostAll = std::all_of(_fingers.begin(), _fingers.end(), [touches](const Finger &finger) {
    return [touches containsObject:finger.touch];
  });
  if (hasLostAll) {
    self.state = self.isRecognized ? UIGestureRecognizerStateCancelled : UIGestureRecognizerStateFailed;
    [self loseFingers];
  } else {
    [self takeLifts];
    [self finishEvent];
  }
}

// For a recognizer that lost its fingers to another one UIKit calls nothing but this.
- (void)reset
{
  [super reset];
  if (!_fingers.empty()) {
    [self loseFingers];
  }
}

@end
