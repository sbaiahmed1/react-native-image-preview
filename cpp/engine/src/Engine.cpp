#include "imagepreview/Engine.h"

#include <algorithm>
#include <vector>

#include "Layout.h"

namespace imagepreview {

namespace {

constexpr int32_t kMaxEvents = 64;

struct Item {
  Size size{0, 0};
  bool zoomable = true;
};

}  // namespace

struct EngineState {
  Platform platform;
  Config config;
  Size viewport{0, 0};
  Insets insets{0, 0, 0, 0};
  bool rtl = false;
  bool reduceMotion = false;
  std::vector<Item> items;
  int32_t index = 0;
  Output output{};
  Event events[kMaxEvents]{};
  int32_t eventCount = 0;
  Vec2 releaseVelocity{0, 0};

  explicit EngineState(Platform p) : platform(p), config(defaultConfig(p)) { updateOutput(); }

  int32_t itemCount() const { return static_cast<int32_t>(items.size()); }

  FitInfo fitFor(int32_t i) const {
    const Size size = i >= 0 && i < itemCount() ? items[static_cast<size_t>(i)].size : Size{0, 0};
    return computeFit(viewport, size, config);
  }

  PageTransform restingTransform(int32_t i) const {
    const Rect fit = fitFor(i).fit;
    return PageTransform{i, 1, fit.x, fit.y};
  }

  void updateOutput() {
    Output& o = output;
    o.pagerPosition = static_cast<float>(index);
    o.currentIndex = index;
    o.mountedCount = 0;
    if (itemCount() > 0) {
      const int32_t first = std::max(0, index - 1);
      const int32_t last = std::min(itemCount() - 1, index + 1);
      for (int32_t i = first; i <= last; i++) o.pages[o.mountedCount++] = restingTransform(i);
    }
    o.dismissProgress = 0;
    o.backdropOpacity = 1;
    o.chromeVisibility = 1;
    o.contentOpacity = 1;
    o.transitionPhase = TransitionPhase::None;
    o.transitionProgress = 0;
    o.clipRect = Rect{0, 0, 0, 0};
    o.cornerRadius = 0;
    o.claim = Claim::Undecided;
    o.needsFrame = 0;
  }
};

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

void Engine::setConfig(const Config& config) { state_->config = config; }

const Config& Engine::config() const { return state_->config; }

void Engine::setViewport(Size size, Insets insets) {
  state_->viewport = size;
  state_->insets = insets;
  state_->updateOutput();
}

void Engine::setLayoutDirection(bool rtl) { state_->rtl = rtl; }

void Engine::setReduceMotion(bool reduceMotion) { state_->reduceMotion = reduceMotion; }

void Engine::setItems(int32_t count, int32_t index) {
  EngineState& s = *state_;
  s.items.resize(static_cast<size_t>(std::max(count, 0)));
  s.index = s.itemCount() == 0 ? 0 : std::clamp(index, 0, s.itemCount() - 1);
  s.updateOutput();
}

void Engine::setItemSize(int32_t index, Size size) {
  EngineState& s = *state_;
  if (index < 0 || index >= s.itemCount()) return;
  s.items[static_cast<size_t>(index)].size = size;
  s.updateOutput();
}

void Engine::setItemZoomable(int32_t index, bool zoomable) {
  EngineState& s = *state_;
  if (index < 0 || index >= s.itemCount()) return;
  s.items[static_cast<size_t>(index)].zoomable = zoomable;
}

void Engine::pointer(PointerPhase, const PointerSample*, int32_t) {}

void Engine::childClaimed(bool) {}

void Engine::openFrom(const TriggerRect&, double) {}

void Engine::openWithoutTrigger(double) {}

void Engine::setCloseTarget(const TriggerRect*) {}

void Engine::command(Command, int32_t, double) {}

void Engine::back(BackPhase, float, double) {}

void Engine::wheel(float, float, float, float, bool, double) {}

bool Engine::frame(double) {
  state_->updateOutput();
  return false;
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
