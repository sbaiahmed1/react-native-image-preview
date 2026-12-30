#include "imagepreview/Engine.h"

#include <algorithm>
#include <cmath>

#include "EngineState.h"
#include "Layout.h"
#include "Physics.h"

namespace imagepreview {

namespace {

// A close with no thumbnail to land on fades out while shrinking to this scale.
constexpr float kFadeCloseScale = 0.95f;
constexpr double kFadeCloseDuration = 0.2;
// An open with no thumbnail grows from this scale while fading in.
constexpr float kPlainOpenScale = 0.95f;
// Predictive back fades the backdrop by this much at full progress.
constexpr float kBackBackdropFade = 0.5f;
// Above this scale the page counts as zoomed and the chrome hides.
constexpr float kZoomedScale = 1.01f;
// Above this close progress a pinch hides the chrome too. Rounding alone makes far less.
constexpr float kPinchedProgress = 0.004f;
// Zoom in and zoom out commands multiply or divide the scale by this step.
constexpr float kZoomStep = 1.5f;
// A finger or a command ends the open flight when this share of its way is left.
constexpr float kLandOpenShare = 0.05f;
// A frame this many seconds behind the clock means an input carried a wrong time.
constexpr double kClockReset = 1;

bool finiteRect(const Rect& r) {
  return std::isfinite(r.x) && std::isfinite(r.y) && std::isfinite(r.width) && std::isfinite(r.height);
}

// A trigger the engine can fly from: finite, with a drawn rect that has an area.
bool usableTrigger(const TriggerRect& t) {
  return finiteRect(t.drawn) && finiteRect(t.clip) && std::isfinite(t.cornerRadius) && t.drawn.width > 0 &&
         t.drawn.height > 0;
}

float sanitizedSide(float value) { return std::isfinite(value) && value > 0 ? value : 0; }

}  // namespace

EngineState::EngineState(Platform p) : platform(p), config(defaultConfig(p)) {
  applyConfig();
  updateOutput();
}

void EngineState::applyConfig() {
  pointers.configure(config.velocityWindow, config.velocityStaleTime);
  pager.configure(config);
  zoom.configure(config);
  dismiss.configure(config);
  transition.configure(config);
  chrome.configure(config);
  // No time comes with a config, so the fade starts with the next frame.
  if (!config.tapTogglesChrome && !closing) chrome.forgetTap(kForever);
  updateLayout();
}

void EngineState::updateLayout() {
  pager.setLayout(viewport.width, static_cast<float>(config.pageGap), itemCount(), rtl);
  dismiss.setViewport(viewport);
  if (zoom.page() < 0) {
    setZoomPage(pager.index());
    return;
  }
  const bool wasAnimating = zoom.animating();
  const float pushed = zoom.page() == pager.index() ? pager.pushed() : 0;
  if (!zoom.setLayout(fitFor(zoom.page()), viewport, pushed)) return;
  if (wasAnimating && !closing) emit(EventType::ZoomSettled, zoom.page(), CloseReason::None, zoom.scale(), 0, 0);
  restartZoomGesture();
}

int32_t EngineState::itemCount() const { return static_cast<int32_t>(items.size()); }

int32_t EngineState::currentIndex() const { return pager.index(); }

void EngineState::setZoomPage(int32_t i) {
  zoom.setPage(i, fitFor(i), viewport);
  zoomCaught = false;
}

void EngineState::stepPager(double time) {
  if (pager.step(time)) settlePager();
}

void EngineState::arriveAt(int32_t page) {
  if (zoom.page() == page) return;
  setZoomPage(page);
  dismiss.reset();
}

void EngineState::settlePager() {
  leaving.index = -1;
  arriveAt(pager.index());
  reportIndex();
}

void EngineState::reportIndex() {
  if (pager.index() == settledIndex) return;
  settledIndex = pager.index();
  emit(EventType::IndexChanged, settledIndex, CloseReason::None, 0, 0, 0);
}

void EngineState::emitClosed() {
  open = false;
  closed = true;
  pager.jumpToTarget();
  emit(EventType::Closed, currentIndex(), closeReason, 0, 0, 0);
}

void EngineState::landOpening() {
  transition.clear();
  taps.heldUntil = std::min(taps.heldUntil, lastTime);
  emit(EventType::Opened, currentIndex(), CloseReason::None, 0, 0, 0);
}

void EngineState::finishClose() {
  finishCloseNow = false;
  if (dismiss.flying()) {
    dismiss.finishFly();
    transitionProgress = 1;
    emitClosed();
  } else if (transition.animating() && transition.phase() == TransitionPhase::Closing) {
    transition.finish();
    emitClosed();
  }
}

void EngineState::onViewport(Size size, Insets newInsets) {
  insets = newInsets;
  // Hiding a bar changes only the insets, and nothing here depends on them.
  if (size.width == viewport.width && size.height == viewport.height) return;
  viewport = size;
  if (pager.animating()) {
    pager.jumpToTarget();
    settlePager();
  }
  if (zoom.animating()) {
    zoom.jumpToTarget();
    emit(EventType::ZoomSettled, zoom.page(), CloseReason::None, zoom.scale(), 0, 0);
  }
  if (closing) {
    if (openingFlight()) transition.clear();
    finishCloseNow = true;
  } else {
    if (!dismiss.dragging()) dismiss.reset();
    if (openingFlight()) landOpening();
  }
  updateLayout();
  updateOutput();
}

void EngineState::onCommand(Command command, int32_t argument, double time) {
  advanceClock(time);
  if (command == Command::Close) {
    requestClose(CloseReason::Command, Vec2{0, 0});
    updateOutput();
    return;
  }
  if (pointers.count() > 0) return;
  if (nearlyOpen()) landOpening();
  if (inputLocked()) return;
  // The strip goes on from where it is now, not from where the last frame drew it.
  stepPager(lastTime);
  const Vec2 center{viewport.width / 2, viewport.height / 2};
  switch (command) {
    case Command::Next:
    case Command::Previous: {
      const int32_t target = pager.index() + (command == Command::Next ? 1 : -1);
      if (target >= 0 && target < itemCount()) slideTo(target);
      break;
    }
    case Command::GoTo:
      slideTo(std::clamp(argument, 0, std::max(0, itemCount() - 1)));
      break;
    case Command::JumpTo:
      pager.goTo(argument, false, lastTime);
      settlePager();
      break;
    case Command::ZoomIn:
    case Command::ZoomOut:
      if (canZoom()) {
        const float base = zoom.targetScale();
        const float target = command == Command::ZoomIn ? base * kZoomStep : base / kZoomStep;
        zoom.animateTo(std::clamp(target, 1.0f, std::max(1.0f, zoom.maxScale())), center, lastTime);
        zoomedByCommand = true;
        fingerGrowth = 1;
      }
      break;
    case Command::ResetZoom:
      if (canZoom()) zoom.animateTo(1, center, lastTime);
      break;
    case Command::Close:
      break;
  }
  updateOutput();
}

void EngineState::slideTo(int32_t target) {
  if (target != pager.index() && zoom.targetScale() > 1) {
    zoom.animateTo(1, Vec2{viewport.width / 2, viewport.height / 2}, lastTime);
  }
  pager.goTo(target, true, lastTime);
}

void EngineState::onWheel(float deltaX, float deltaY, float x, float y, bool pinch, double time) {
  advanceClock(time);
  const bool finite = std::isfinite(deltaX) && std::isfinite(deltaY) && std::isfinite(x) && std::isfinite(y);
  if (!finite || inputLocked() || pointers.count() > 0 || !canZoom()) return;
  landFinishedZoom(lastTime);
  // The wheel has no release that would bring the photo back, so it waits for a running spring. A pinch takes over within bounds.
  if (zoom.springing() && (!pinch || zoom.outOfBounds())) return;
  if (pinch) {
    const float from = zoom.scale();
    zoom.zoomAround(static_cast<float>(from * std::exp(-deltaY * config.wheelZoomRate)), Vec2{x, y});
    fingersZoomed(from);
  } else if (!zoom.atFit()) {
    zoom.scrollBy(Vec2{-deltaX, -deltaY});
  }
  updateOutput();
}

void EngineState::onItems(int32_t count, int32_t index, bool currentReplaced) {
  const bool hadItems = itemCount() > 0;
  const Rect before = fitFor(currentIndex()).fit;
  const int32_t reported = settledIndex;
  const bool stillThere = hadItems && !closed && !currentReplaced && index >= 0 && index < count;
  if (stillThere) {
    renumberItems(count, index);
  } else {
    replaceItems(count, index);
  }
  reshapeFlight(before, Shown::InBox);
  const bool changed = settledIndex >= 0 && settledIndex != reported;
  if (hadItems && (changed || currentReplaced)) {
    emit(EventType::IndexChanged, settledIndex, CloseReason::None, 0, 0, 0);
  }
  updateOutput();
}

void EngineState::renumberItems(int32_t count, int32_t index) {
  const int32_t by = index - currentIndex();
  const bool turning = settledIndex != currentIndex();
  if (by > 0) items.insert(items.begin(), static_cast<size_t>(by), Item{});
  if (by < 0) items.erase(items.begin(), items.begin() - by);
  items.resize(static_cast<size_t>(count));
  pager.reindex(count, index);
  dismissPage += by;
  if (dismissPage < 0 || dismissPage >= count) dismiss.reset();
  zoom.renumber(zoom.page() + by);
  if (leaving.index >= 0) leaving.index += by;
  if (zoom.page() < 0 || zoom.page() >= count) setZoomPage(index);
  if (!turning || pagerAtRest()) {
    settledIndex = index;
  } else if (by != 0) {
    // The photo it leaves may be gone, so a page turn is only reported when it lands.
    settledIndex = -1;
  }
  updateLayout();
  // A push toward a page that left the list goes back to the photo.
  const PagerSides sides = pagerSides();
  const bool lost = panExcess > 0 ? !sides.positive : panExcess < 0 && !sides.negative;
  if (gesture == Gesture::Panning && lost) restartZoomGesture();
}

void EngineState::replaceItems(int32_t count, int32_t index) {
  // The photo under the fingers is gone, so they do nothing until they lift.
  if (gesture == Gesture::Paging || zoomGesture()) gesture = Gesture::Passive;
  leaving.index = -1;
  items.resize(static_cast<size_t>(std::max(count, 0)));
  updateLayout();
  pager.goTo(index, false, lastTime);
  settledIndex = pager.index();
  setZoomPage(settledIndex);
  dismissPage = settledIndex;
  if (!dismiss.dragging() && !closing) dismiss.reset();
}

void EngineState::onItemSize(int32_t index, Size size, Shown before) {
  if (index < 0 || index >= itemCount()) return;
  const Rect box = fitFor(currentIndex()).fit;
  items[static_cast<size_t>(index)].size = size;
  if (index == zoom.page()) {
    const bool wasAnimating = zoom.animating();
    const bool wasZoomed = zoom.staysZoomed();
    const float scale = zoom.scale();
    // Under a flight the photo is at fit at once.
    const bool flies = transition.owns() && !fadesIn();
    // A close starts with the next frame, from the scale that a photo below fit has now.
    const bool startsClose = closePending && scale < 1 && index == pager.index();
    // A photo that closes keeps its scale whatever size it gets, like one that was drawn over its page.
    const bool closes = startsClose || pinchCloses(lastTime);
    const Shown shown = flies ? Shown::InBox : closes ? Shown::OverPage : before;
    // No time comes with a size, so a photo at rest starts to move with the next frame.
    if (zoom.reshape(fitFor(index), shown, wasAnimating ? lastTime : kForever)) restartZoomGesture();
    if (startsClose) zoom.stop();
    // A zoomed photo under a finger that rests waits for the release, which takes it into its limits.
    const bool waits = pointers.count() > 0 && wasZoomed && !wasAnimating && zoom.animating() && !zoom.atFit();
    if (waits) {
      zoomCaught = true;
      zoom.stop();
    }
    const bool settled = !waits && !zoom.animating() && !zoomGesture() && (wasAnimating || zoom.scale() != scale);
    if (settled && !closing) emit(EventType::ZoomSettled, index, CloseReason::None, zoom.scale(), 0, 0);
  }
  reshapeFlight(box, before);
  updateOutput();
}

void EngineState::reshapeFlight(const Rect& box, Shown before) {
  const Rect fit = fitFor(currentIndex()).fit;
  if (!transition.animating() || (box.width == fit.width && box.height == fit.height)) return;
  const BoxChange change = changeOf(box, fit, before);
  const Pose end = landsOnTarget ? triggerPose(closeTarget) : reshaped(transition.end(), change);
  transition.retarget(reshaped(transition.pose(), change), openingFlight() ? fitPose() : end);
}

void EngineState::onItemZoomable(int32_t index, bool zoomable) {
  if (index < 0 || index >= itemCount()) return;
  items[static_cast<size_t>(index)].zoomable = zoomable;
  if (zoomable || closing || index != zoom.page() || takesItsSize()) return;
  const bool touched = zoomGesture();
  if (touched) {
    gesture = Gesture::Passive;
    pager.cancelDrag(lastTime);
  }
  if (zoom.atFit() && !zoom.animating() && !touched) return;
  setZoomPage(index);
  emit(EventType::ZoomSettled, index, CloseReason::None, 1, 0, 0);
  updateOutput();
}

void EngineState::startClose(double time) {
  closePending = false;
  phase = TransitionPhase::Closing;
  transitionProgress = 0;
  landsOnTarget = hasCloseTarget && !reduceMotion;
  const Pose from = currentPose();
  if (reduceMotion) {
    Pose to = from;
    to.opacity = 0;
    to.backdrop = 0;
    to.chrome = 0;
    transition.startTimed(TransitionPhase::Closing, from, to, config.reduceMotionFadeDuration, time);
  } else if (landsOnTarget) {
    const Pose to = triggerPose(closeTarget);
    const double dx = to.translateX - from.translateX;
    const double dy = to.translateY - from.translateY;
    const double span = dx * dx + dy * dy;
    const double velocity = span > 0 ? std::max(0.0, (closeVelocity.x * dx + closeVelocity.y * dy) / span) : 0;
    transition.startSpring(TransitionPhase::Closing, from, to, velocity, time);
  } else if (closeReason == CloseReason::Swipe) {
    dismiss.flyOut(closeVelocity, lead, time);
  } else {
    Pose to = scaledAround(from, dismiss.center(), kFadeCloseScale);
    to.opacity = 0;
    to.backdrop = 0;
    to.chrome = 0;
    transition.startTimed(TransitionPhase::Closing, from, to, kFadeCloseDuration, time);
  }
}

void EngineState::stepTransition(double time) {
  if (!transition.step(time)) return;
  if (transition.phase() == TransitionPhase::Opening) {
    landOpening();
  } else {
    emitClosed();
  }
}

void EngineState::releaseBack(double time) {
  backActive = false;
  backInput = 0;
  backSpringing = backProgress > 0;
  backFrom = backProgress;
  backT0 = time;
}

void EngineState::stepBack(double time) {
  float left = 0;
  if (backSpringing) {
    backT0 = std::min(backT0, time);
    const double t = time - backT0;
    backSpringing = springAmplitude(backFrom, 0, t, config.transitionSpringResponse, 1) >= kSettleUnit;
    if (backSpringing) left = static_cast<float>(springValue(backFrom, 0, t, config.transitionSpringResponse, 1));
  }
  backProgress = std::max(backInput, left);
}

void EngineState::onBack(BackPhase backPhase, float progress, double time) {
  time = advanceClock(time);
  if (closing) return;
  switch (backPhase) {
    case BackPhase::Start:
      if (backActive) releaseBack(time);
      backActive = true;
      break;
    case BackPhase::Progress:
      if (!backActive || !std::isfinite(progress)) break;
      backInput = std::clamp(progress, 0.0f, 1.0f);
      stepBack(time);
      break;
    case BackPhase::Cancel:
      if (backActive) releaseBack(time);
      break;
    case BackPhase::Commit:
      requestClose(CloseReason::Back, Vec2{0, 0});
      break;
  }
  updateOutput();
}

double EngineState::advanceClock(double time) {
  if (std::isfinite(time)) lastTime = std::max(lastTime, time);
  return lastTime;
}

void EngineState::advanceFrameClock(double time) {
  if (std::isfinite(time) && time < lastTime - kClockReset) {
    lastTime = time;
    taps.upTime = std::min(taps.upTime, time);
    taps.longPressAt = std::min(taps.longPressAt, time + config.longPressDuration);
    if (taps.heldUntil < kForever) taps.heldUntil = std::min(taps.heldUntil, time);
  }
  advanceClock(time);
}

bool EngineState::openingFlight() const {
  return transition.owns() && transition.phase() == TransitionPhase::Opening;
}

bool EngineState::fadesIn() const { return openingFlight() && transition.timed(); }

bool EngineState::nearlyOpen() const {
  return openingFlight() && !closing && transition.left() <= kLandOpenShare;
}

bool EngineState::inputLocked() const {
  return closing || openingFlight();
}

bool EngineState::zoomGesture() const {
  return gesture == Gesture::Pinching || gesture == Gesture::Panning || gesture == Gesture::OneFingerZoom;
}

bool EngineState::takesItsSize() const {
  return zoom.page() == currentIndex() && zoom.scale() > kZoomedScale && !zoom.staysZoomed() && !chrome.zoomed();
}

void EngineState::resetForOpen() {
  if (closing && !closed) emitClosed();
  open = true;
  closing = false;
  closed = false;
  closePending = false;
  finishCloseNow = false;
  closeReason = CloseReason::None;
  hasCloseTarget = false;
  phase = TransitionPhase::None;
  transitionProgress = 0;
  transition.clear();
  dismiss.reset();
  pager.jumpToTarget();
  settledIndex = pager.index();
  setZoomPage(settledIndex);
  pointers.clear();
  gesture = Gesture::None;
  taps = TapState{};
  leaving.index = -1;
  backActive = false;
  backSpringing = false;
  backInput = 0;
  backProgress = 0;
  chrome.reset();
}

void EngineState::openFrom(const TriggerRect& trigger, double time) {
  if (!usableTrigger(trigger)) {
    openPlain(time);
    return;
  }
  time = advanceClock(time);
  resetForOpen();
  const Pose to = fitPose();
  if (reduceMotion) {
    Pose from = to;
    from.opacity = 0;
    from.backdrop = 0;
    from.chrome = 0;
    transition.startTimed(TransitionPhase::Opening, from, to, config.reduceMotionFadeDuration, time);
  } else {
    transition.startSpring(TransitionPhase::Opening, triggerPose(trigger), to, 0, time);
  }
  updateOutput();
}

void EngineState::openPlain(double time) {
  time = advanceClock(time);
  resetForOpen();
  const Pose to = fitPose();
  Pose from = reduceMotion ? to : scaledAround(to, dismiss.center(), kPlainOpenScale);
  from.opacity = 0;
  from.backdrop = 0;
  from.chrome = 0;
  if (reduceMotion) {
    transition.startTimed(TransitionPhase::Opening, from, to, config.reduceMotionFadeDuration, time);
  } else {
    transition.startSpring(TransitionPhase::Opening, from, to, 0, time);
  }
  updateOutput();
}

void EngineState::openAtOnce() {
  resetForOpen();
  emit(EventType::Opened, currentIndex(), CloseReason::None, 0, 0, 0);
  updateOutput();
}

void EngineState::stepDismiss(double time) {
  const bool wasFlying = dismiss.flying();
  if (dismiss.step(time, contentRect(currentIndex())) && wasFlying) {
    transitionProgress = 1;
    emitClosed();
  } else if (dismiss.flying()) {
    transitionProgress = dismiss.flyProgress(time);
  }
}

void EngineState::syncChrome(double time) {
  if (closing) return;
  const bool pinching = gesture == Gesture::Pinching;
  const bool zoomed = zoom.page() == currentIndex() && zoom.scale() > kZoomedScale && !takesItsSize();
  const bool pinched = pinching && zoom.closeProgress() > kPinchedProgress;
  // Two fingers only ever hide the chrome. Whether it comes back is decided when one lifts.
  if (zoomed || !pinching) chrome.setZoomed(zoomed, !zoomedByCommand, time);
  if (pinched || !pinching) chrome.setPinched(pinched, time);
}

void EngineState::stepZoom(double time) {
  if (zoom.step(time) && !closing) emit(EventType::ZoomSettled, zoom.page(), CloseReason::None, zoom.scale(), 0, 0);
}

FitInfo EngineState::fitFor(int32_t i) const {
  const Size size = i >= 0 && i < itemCount() ? items[static_cast<size_t>(i)].size : Size{0, 0};
  return computeFit(viewport, size, config);
}

PageTransform EngineState::gestureTransform(int32_t i) const {
  PageTransform t{i, 1, 0, 0};
  if (i == zoom.page()) {
    const Vec2 z = zoom.translate();
    t = PageTransform{i, zoom.scale(), z.x, z.y};
  } else if (i == leaving.index) {
    t = leaving;
  } else {
    const Rect fit = fitFor(i).fit;
    t = PageTransform{i, 1, fit.x, fit.y};
  }
  if (i == dismissPage && dismiss.active()) {
    const float s = dismiss.shrink();
    const Vec2 c = dismiss.center();
    const Vec2 o = dismiss.offset();
    t.translateX = c.x * (1 - s) + o.x + t.translateX * s;
    t.translateY = c.y * (1 - s) + o.y + t.translateY * s;
    t.scale *= s;
  }
  if (backProgress > 0) {
    const float s = static_cast<float>(1 - config.backShrink * backProgress);
    const Vec2 c = dismiss.center();
    t.translateX = c.x * (1 - s) + t.translateX * s;
    t.translateY = c.y * (1 - s) + t.translateY * s;
    t.scale *= s;
  }
  return t;
}

PageTransform EngineState::restingTransform(int32_t i) const {
  if (i == currentIndex() && transition.owns()) {
    const Pose p = currentPose();
    return PageTransform{i, p.scale, p.translateX, p.translateY};
  }
  return gestureTransform(i);
}

Pose EngineState::fitPose() const {
  const Rect fit = fitFor(currentIndex()).fit;
  return Pose{1, fit.x, fit.y, Rect{0, 0, fit.width, fit.height}, 0, 1, 1, 1};
}

Pose EngineState::gesturePose() const {
  const int32_t i = currentIndex();
  const PageTransform t = gestureTransform(i);
  const Rect fit = fitFor(i).fit;
  // A pinch below fit takes as much of the backdrop as a close drag with the same progress.
  const float pinched = zoom.closeProgress() * dismiss.commitDistance();
  const float backdrop =
      dismiss.backdrop(dismiss.distance()) * dismiss.backdrop(pinched) * (1 - kBackBackdropFade * backProgress);
  return Pose{t.scale, t.translateX, t.translateY, Rect{0, 0, fit.width, fit.height}, 0, backdrop, dismiss.chrome(), 1};
}

Pose EngineState::currentPose() const {
  if (!transition.owns()) return gesturePose();
  if (!openingFlight()) return transition.pose();
  if (!fadesIn()) return withBack(transition.pose());
  // Only the fades count, so the photo is where it rests or springs to.
  const Pose& fade = transition.pose();
  Pose p = gesturePose();
  p.backdrop *= fade.backdrop;
  p.chrome *= fade.chrome;
  p.opacity = fade.opacity;
  return p;
}

// A back gesture shows on the open flight too, so landing does not add it all at once.
Pose EngineState::withBack(const Pose& pose) const {
  Pose p = scaledAround(pose, dismiss.center(), static_cast<float>(1 - config.backShrink * backProgress));
  p.backdrop *= 1 - kBackBackdropFade * backProgress;
  return p;
}

Pose EngineState::triggerPose(const TriggerRect& trigger) const {
  const Rect fit = fitFor(currentIndex()).fit;
  const float s = fit.width > 0 && trigger.drawn.width > 0 ? trigger.drawn.width / fit.width : 1;
  const Rect& d = trigger.drawn;
  const Rect& c = trigger.clip;
  const Rect clip{(c.x - d.x) / s, (c.y - d.y) / s, c.width / s, c.height / s};
  return Pose{s, d.x, d.y, clip, std::max(0.0f, trigger.cornerRadius), 0, 0, 1};
}

Rect EngineState::contentRect(int32_t i) const {
  const PageTransform t = restingTransform(i);
  const Rect fit = fitFor(i).fit;
  return Rect{t.translateX, t.translateY, fit.width * t.scale, fit.height * t.scale};
}

void EngineState::emit(EventType type, int32_t eventIndex, CloseReason reason, float value, float x, float y) {
  if (eventCount >= kMaxEvents || (closed && type != EventType::Closed)) return;
  events[eventCount++] = Event{type, eventIndex, reason, value, x, y};
}

bool EngineState::needsFrame() const {
  if (closed) return false;
  const bool waitingForLongPress = gesture == Gesture::Pending && taps.longPressArmed && pointers.count() == 1;
  return taps.pending || waitingForLongPress || pager.animating() || zoom.animating() || dismiss.animating() ||
         closePending || transition.animating() || backSpringing || chrome.animating();
}

void EngineState::step(double time) {
  processTimers(time);
  if (closePending) startClose(time);
  if (finishCloseNow) finishClose();
  if (closed) return;
  stepPager(time);
  stepZoom(time);
  stepDismiss(time);
  stepBack(time);
  stepTransition(time);
  chrome.step(time);
}

void EngineState::updateOutput() {
  followFingers();
  syncChrome(lastTime);
  Output& o = output;
  o.pagerPosition = pager.position();
  o.currentIndex = currentIndex();
  o.mountedCount = 0;
  if (itemCount() > 0) {
    for (const int32_t places : {-1, 0, 1}) {
      const int32_t i = pager.pageBeside(places);
      if (i >= 0) o.pages[o.mountedCount++] = restingTransform(i);
    }
  }
  const Pose pose = currentPose();
  o.dismissProgress = std::max(zoom.closeProgress(), dismiss.progress());
  o.backdropOpacity = pose.backdrop;
  o.chromeVisibility = chrome.visibility() * pose.chrome;
  o.contentOpacity = pose.opacity;
  o.transitionPhase = transition.owns() ? transition.phase() : phase;
  o.transitionProgress = transition.owns() ? transition.progress() : transitionProgress;
  o.clipRect = pose.clip;
  o.cornerRadius = pose.cornerRadius;
  const bool claimed = gesture == Gesture::Paging || gesture == Gesture::Pinching || gesture == Gesture::Panning ||
                       gesture == Gesture::OneFingerZoom || gesture == Gesture::Dismissing;
  const bool declined = gesture == Gesture::Declined || gesture == Gesture::Passive;
  o.claim = claimed ? Claim::Claimed : declined ? Claim::Declined : Claim::Undecided;
  o.needsFrame = needsFrame() ? 1 : 0;
}

Config defaultConfig(Platform platform) {
  Config config;
  if (platform == Platform::Android) {
    config.touchSlop = 8;
    config.doubleTapTimeout = 0.30;
  }
  return config;
}

bool setConfigValue(Config& c, int32_t key, double value) {
  double* const fields[] = {
      &c.touchSlop,
      &c.tapSlop,
      &c.doubleTapTimeout,
      &c.longPressDuration,
      &c.pageGap,
      &c.pagerCommitFraction,
      &c.pagerCommitVelocity,
      &c.pagerSpringResponse,
      &c.zoomSpringResponse,
      &c.doubleTapFillRatio,
      &c.doubleTapScale,
      &c.maxScaleFit,
      &c.maxScaleFill,
      &c.zoomRubberLimit,
      &c.rubberBandConstant,
      &c.decelerationRate,
      &c.pinchCloseScale,
      &c.pinchCloseVelocity,
      &c.nearFitSnap,
      &c.dismissCommitFraction,
      &c.dismissCommitVelocity,
      &c.dismissDirectionVelocity,
      &c.dismissShrink,
      &c.dismissFlySpeed,
      &c.dismissSpringResponse,
      &c.dismissSpringDamping,
      &c.chromeFadeDistance,
      &c.backdropFadeFactor,
      &c.transitionSpringResponse,
      &c.chromeDelayFraction,
      &c.reduceMotionFadeDuration,
      &c.backShrink,
      &c.oneFingerZoomRate,
      &c.chromeAnimationDuration,
      nullptr,
      nullptr,
      &c.velocityWindow,
      &c.velocityStaleTime,
      &c.wheelZoomRate,
      nullptr,
  };
  constexpr int32_t count = static_cast<int32_t>(sizeof(fields) / sizeof(fields[0]));
  if (key < 0 || key >= count) return false;
  if (key == 34) {
    c.swipeToCloseEnabled = value != 0;
  } else if (key == 35) {
    c.pinchToCloseEnabled = value != 0;
  } else if (key == 39) {
    c.tapTogglesChrome = value != 0;
  } else {
    *fields[key] = value;
  }
  return true;
}

Engine::Engine(Platform platform) : state_(new EngineState(platform)) {}

Engine::~Engine() = default;

void Engine::setConfig(const Config& config) {
  state_->config = config;
  state_->applyConfig();
  state_->updateOutput();
}

const Config& Engine::config() const { return state_->config; }

void Engine::setViewport(Size size, Insets insets) {
  state_->onViewport(Size{sanitizedSide(size.width), sanitizedSide(size.height)}, insets);
}

void Engine::setLayoutDirection(bool rtl) {
  state_->rtl = rtl;
  state_->updateLayout();
}

void Engine::setReduceMotion(bool reduceMotion) { state_->reduceMotion = reduceMotion; }

void Engine::setItems(int32_t count, int32_t index, bool currentReplaced) {
  state_->onItems(count, index, currentReplaced);
}

void Engine::setItemSize(int32_t index, Size size, Shown before) { state_->onItemSize(index, size, before); }

void Engine::setItemZoomable(int32_t index, bool zoomable) { state_->onItemZoomable(index, zoomable); }

void Engine::pointer(PointerPhase phase, const PointerSample* samples, int32_t count) {
  EngineState& s = *state_;
  const int32_t total = samples != nullptr ? std::max(count, 0) : 0;
  if (total == 0) {
    s.onPointer(phase, nullptr, 0);
    return;
  }
  constexpr int32_t kChunk = 64;
  PointerSample clean[kChunk];
  for (int32_t start = 0; start < total; start += kChunk) {
    int32_t n = 0;
    for (int32_t i = start; i < std::min(total, start + kChunk); i++) {
      PointerSample p = samples[i];
      if (!std::isfinite(p.time)) p.time = s.lastTime;
      if (!std::isfinite(p.x) || !std::isfinite(p.y)) {
        if (phase == PointerPhase::Down || !s.pointers.tracked(p.id)) continue;
        const Vec2 last = s.pointers.position(p.id);
        p.x = last.x;
        p.y = last.y;
      }
      clean[n++] = p;
    }
    if (n > 0 || phase == PointerPhase::Cancel) s.onPointer(phase, clean, n);
  }
}

void Engine::childClaimed(bool claimed) { state_->onChildClaimed(claimed); }

void Engine::openFrom(const TriggerRect& trigger, double time) { state_->openFrom(trigger, time); }

void Engine::openWithoutTrigger(double time) { state_->openPlain(time); }

void Engine::openAtOnce() { state_->openAtOnce(); }

bool Engine::isOpen() const { return state_->open; }

void Engine::setCloseTarget(const TriggerRect* target) {
  EngineState& s = *state_;
  const bool usable = target != nullptr && usableTrigger(*target);
  if (s.closePending) s.hasCloseTarget = usable;
  if (!usable || !s.hasCloseTarget) return;
  s.closeTarget = *target;
  if (!s.closePending && s.landsOnTarget) s.transition.retarget(s.transition.pose(), s.triggerPose(*target));
}

bool Engine::closePending() const { return state_->closePending; }

bool Engine::hasCloseTarget() const { return state_->hasCloseTarget; }

void Engine::finishClose() {
  EngineState& s = *state_;
  if (!s.closing || s.closed) return;
  if (s.closePending) s.startClose(s.lastTime);
  s.finishClose();
  s.updateOutput();
}

void Engine::command(Command command, int32_t argument, double time) {
  state_->onCommand(command, argument, time);
}

void Engine::back(BackPhase phase, float progress, double time) { state_->onBack(phase, progress, time); }

void Engine::wheel(float deltaX, float deltaY, float x, float y, bool pinch, double time) {
  state_->onWheel(deltaX, deltaY, x, y, pinch, time);
}

bool Engine::frame(double time) {
  EngineState& s = *state_;
  s.advanceFrameClock(time);
  if (!s.closed) s.step(s.lastTime);
  s.updateOutput();
  return s.needsFrame();
}

const Output& Engine::output() const { return state_->output; }

PageTransform Engine::pageTransform(int32_t index) const { return state_->restingTransform(index); }

float Engine::pageX(int32_t index) const { return state_->pager.pageX(index); }

int32_t Engine::eventCount() const { return state_->eventCount; }

const Event& Engine::eventAt(int32_t index) const {
  return state_->events[std::clamp(index, 0, kMaxEvents - 1)];
}

void Engine::clearEvents() { state_->eventCount = 0; }

FitInfo Engine::fitInfo(int32_t index) const { return state_->fitFor(index); }

Vec2 Engine::lastReleaseVelocity() const { return state_->releaseVelocity; }

}  // namespace imagepreview
