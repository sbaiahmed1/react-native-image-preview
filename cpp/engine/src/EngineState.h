#pragma once

#include <vector>

#include "Pointers.h"
#include "imagepreview/Engine.h"

namespace imagepreview {

constexpr int32_t kMaxEvents = 64;

struct Item {
  Size size{0, 0};
  bool zoomable = true;
};

// What the current touch sequence is doing.
enum class Gesture {
  None,
  Pending,
  Claimed,
  Passive,
  LongPressed,
};

struct TapState {
  bool pending = false;
  double upTime = 0;
  Vec2 point{0, 0};
  bool secondTap = false;
  bool multiTouch = false;
  bool longPressArmed = false;
  double longPressAt = 0;
  Vec2 downPoint{0, 0};
};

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
  double lastTime = 0;

  PointerTracker pointers;
  Gesture gesture = Gesture::None;
  double gestureSince = 0;
  TapState taps;

  explicit EngineState(Platform p);

  void applyConfig();
  int32_t itemCount() const;
  FitInfo fitFor(int32_t i) const;
  PageTransform restingTransform(int32_t i) const;
  Rect contentRect(int32_t i) const;
  void emit(EventType type, int32_t index, CloseReason reason, float value, float x, float y);
  bool needsFrame() const;
  void updateOutput();

  void onPointer(PointerPhase phase, const PointerSample* samples, int32_t count);
  void onDown(const PointerSample& sample);
  void onMove(const PointerSample* samples, int32_t count);
  void onUp(const PointerSample& sample);
  void onCancel();
  void onTap(const PointerSample& sample);
  void decideClaim();
  void processTimers(double time);
  void emitSingleTap();
};

}  // namespace imagepreview
