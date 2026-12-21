#include "imagepreview/Engine.h"

#include <algorithm>
#include <cmath>

#include "EngineState.h"
#include "Layout.h"

namespace imagepreview {

EngineState::EngineState(Platform p) : platform(p), config(defaultConfig(p)) {
  applyConfig();
  updateOutput();
}

void EngineState::applyConfig() {
  pointers.configure(config.velocityWindow, config.velocityStaleTime);
  pager.configure(config);
  zoom.configure(config);
  dismiss.configure(config);
  updateLayout();
}

void EngineState::updateLayout() {
  pager.setLayout(viewport.width + static_cast<float>(config.pageGap), itemCount(), rtl);
  dismiss.setViewport(viewport);
  if (zoom.page() != settledIndex) {
    zoom.setPage(settledIndex, fitFor(settledIndex), viewport);
  } else {
    zoom.setLayout(fitFor(settledIndex), viewport);
  }
}

int32_t EngineState::itemCount() const { return static_cast<int32_t>(items.size()); }

int32_t EngineState::currentIndex() const { return pager.index(); }

void EngineState::stepPager(double time) {
  if (pager.step(time) && pager.index() != settledIndex) {
    settledIndex = pager.index();
    zoom.setPage(settledIndex, fitFor(settledIndex), viewport);
    emit(EventType::IndexChanged, settledIndex, CloseReason::None, 0, 0, 0);
  }
}

void EngineState::startClose(double time) {
  closePending = false;
  phase = TransitionPhase::Closing;
  transitionProgress = 0;
  if (closeReason == CloseReason::Swipe) dismiss.flyOut(closeVelocity, time);
}

void EngineState::stepDismiss(double time) {
  const bool wasFlying = dismiss.flying();
  if (dismiss.step(time, contentRect(currentIndex())) && wasFlying) {
    transitionProgress = 1;
    emit(EventType::Closed, currentIndex(), closeReason, 0, 0, 0);
  } else if (dismiss.flying()) {
    transitionProgress = dismiss.flyProgress(time);
  }
}

void EngineState::stepZoom(double time) {
  if (zoom.step(time)) emit(EventType::ZoomSettled, zoom.page(), CloseReason::None, zoom.scale(), 0, 0);
}

FitInfo EngineState::fitFor(int32_t i) const {
  const Size size = i >= 0 && i < itemCount() ? items[static_cast<size_t>(i)].size : Size{0, 0};
  return computeFit(viewport, size, config);
}

PageTransform EngineState::restingTransform(int32_t i) const {
  PageTransform t{i, 1, 0, 0};
  if (i == zoom.page()) {
    const Vec2 z = zoom.translate();
    t = PageTransform{i, zoom.scale(), z.x, z.y};
  } else {
    const Rect fit = fitFor(i).fit;
    t = PageTransform{i, 1, fit.x, fit.y};
  }
  if (i == currentIndex() && dismiss.active()) {
    const float s = dismiss.shrink();
    const Vec2 c = dismiss.center();
    const Vec2 o = dismiss.offset();
    t.translateX = c.x * (1 - s) + o.x + t.translateX * s;
    t.translateY = c.y * (1 - s) + o.y + t.translateY * s;
    t.scale *= s;
  }
  return t;
}

Rect EngineState::contentRect(int32_t i) const {
  const PageTransform t = restingTransform(i);
  const Rect fit = fitFor(i).fit;
  return Rect{t.translateX, t.translateY, fit.width * t.scale, fit.height * t.scale};
}

void EngineState::emit(EventType type, int32_t eventIndex, CloseReason reason, float value, float x, float y) {
  if (eventCount >= kMaxEvents) return;
  events[eventCount++] = Event{type, eventIndex, reason, value, x, y};
}

bool EngineState::needsFrame() const {
  const bool waitingForLongPress = gesture == Gesture::Pending && taps.longPressArmed && pointers.count() == 1;
  return taps.pending || waitingForLongPress || pager.animating() || zoom.animating() || dismiss.animating() ||
         closePending;
}

void EngineState::updateOutput() {
  Output& o = output;
  o.pagerPosition = pager.position();
  o.currentIndex = currentIndex();
  o.mountedCount = 0;
  if (itemCount() > 0) {
    const int32_t center = std::clamp(static_cast<int32_t>(std::lround(pager.position())), 0, itemCount() - 1);
    const int32_t first = std::max(0, center - 1);
    const int32_t last = std::min(itemCount() - 1, center + 1);
    for (int32_t i = first; i <= last; i++) o.pages[o.mountedCount++] = restingTransform(i);
  }
  o.dismissProgress = std::max(zoom.closeProgress(), dismiss.progress());
  o.backdropOpacity = dismiss.backdrop();
  o.chromeVisibility = dismiss.chrome();
  o.contentOpacity = 1;
  o.transitionPhase = phase;
  o.transitionProgress = transitionProgress;
  o.clipRect = Rect{0, 0, 0, 0};
  o.cornerRadius = 0;
  const bool claimed = gesture == Gesture::Paging || gesture == Gesture::Pinching || gesture == Gesture::Panning ||
                       gesture == Gesture::OneFingerZoom || gesture == Gesture::Dismissing;
  o.claim = claimed ? Claim::Claimed : Claim::Undecided;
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
  };
  constexpr int32_t count = static_cast<int32_t>(sizeof(fields) / sizeof(fields[0]));
  if (key < 0 || key >= count) return false;
  if (key == 34) {
    c.swipeToCloseEnabled = value != 0;
  } else if (key == 35) {
    c.pinchToCloseEnabled = value != 0;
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
}

const Config& Engine::config() const { return state_->config; }

void Engine::setViewport(Size size, Insets insets) {
  state_->viewport = size;
  state_->insets = insets;
  state_->updateLayout();
  state_->updateOutput();
}

void Engine::setLayoutDirection(bool rtl) {
  state_->rtl = rtl;
  state_->updateLayout();
}

void Engine::setReduceMotion(bool reduceMotion) { state_->reduceMotion = reduceMotion; }

void Engine::setItems(int32_t count, int32_t index) {
  EngineState& s = *state_;
  s.items.resize(static_cast<size_t>(std::max(count, 0)));
  s.updateLayout();
  s.pager.goTo(index, false, s.lastTime);
  s.settledIndex = s.pager.index();
  s.updateOutput();
}

void Engine::setItemSize(int32_t index, Size size) {
  EngineState& s = *state_;
  if (index < 0 || index >= s.itemCount()) return;
  s.items[static_cast<size_t>(index)].size = size;
  s.updateLayout();
  s.updateOutput();
}

void Engine::setItemZoomable(int32_t index, bool zoomable) {
  EngineState& s = *state_;
  if (index < 0 || index >= s.itemCount()) return;
  s.items[static_cast<size_t>(index)].zoomable = zoomable;
}

void Engine::pointer(PointerPhase phase, const PointerSample* samples, int32_t count) {
  state_->onPointer(phase, samples, samples != nullptr ? std::max(count, 0) : 0);
}

void Engine::childClaimed(bool) {}

void Engine::openFrom(const TriggerRect&, double) {}

void Engine::openWithoutTrigger(double) {}

void Engine::setCloseTarget(const TriggerRect*) {}

void Engine::command(Command, int32_t, double) {}

void Engine::back(BackPhase, float, double) {}

void Engine::wheel(float, float, float, float, bool, double) {}

bool Engine::frame(double time) {
  EngineState& s = *state_;
  if (std::isfinite(time)) s.lastTime = time;
  s.processTimers(s.lastTime);
  if (s.closePending) s.startClose(s.lastTime);
  s.stepPager(s.lastTime);
  s.stepZoom(s.lastTime);
  s.stepDismiss(s.lastTime);
  s.updateOutput();
  return s.needsFrame();
}

const Output& Engine::output() const { return state_->output; }

int32_t Engine::eventCount() const { return state_->eventCount; }

const Event& Engine::eventAt(int32_t index) const {
  return state_->events[std::clamp(index, 0, kMaxEvents - 1)];
}

void Engine::clearEvents() { state_->eventCount = 0; }

FitInfo Engine::fitInfo(int32_t index) const { return state_->fitFor(index); }

Vec2 Engine::lastReleaseVelocity() const { return state_->releaseVelocity; }

}  // namespace imagepreview
