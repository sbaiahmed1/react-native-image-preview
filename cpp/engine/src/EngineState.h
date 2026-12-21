#pragma once

#include <vector>

#include "Chrome.h"
#include "Dismiss.h"
#include "Pager.h"
#include "Pointers.h"
#include "Transition.h"
#include "Zoom.h"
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
  Passive,
  Paging,
  Pinching,
  Panning,
  OneFingerZoom,
  Dismissing,
  Declined,
  Locked,
  LongPressed,
};

struct TapState {
  bool pending = false;
  double upTime = 0;
  Vec2 point{0, 0};
  bool secondTap = false;
  bool multiTouch = false;
  bool caughtMotion = false;
  bool silent = false;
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
  int32_t settledIndex = 0;
  Output output{};
  Event events[kMaxEvents]{};
  int32_t eventCount = 0;
  Vec2 releaseVelocity{0, 0};
  double lastTime = 0;

  PointerTracker pointers;
  Gesture gesture = Gesture::None;
  double gestureSince = 0;
  TapState taps;
  Pager pager;
  Zoom zoom;
  Dismiss dismiss;
  Transition transition;
  Chrome chrome;
  bool hasCloseTarget = false;
  TriggerRect closeTarget{};
  bool backActive = false;
  float backProgress = 0;
  bool backSpringing = false;
  float backFrom = 0;
  double backT0 = 0;
  int32_t driverId = -1;
  Vec2 anchor{0, 0};
  float panExcess = 0;
  bool zoomCaught = false;
  bool closing = false;
  bool closePending = false;
  bool finishCloseNow = false;
  CloseReason closeReason = CloseReason::None;
  Vec2 closeVelocity{0, 0};
  TransitionPhase phase = TransitionPhase::None;
  float transitionProgress = 0;

  explicit EngineState(Platform p);

  void applyConfig();
  void updateLayout();
  int32_t itemCount() const;
  int32_t currentIndex() const;
  FitInfo fitFor(int32_t i) const;
  PageTransform gestureTransform(int32_t i) const;
  PageTransform restingTransform(int32_t i) const;
  Pose fitPose() const;
  Pose gesturePose() const;
  Pose currentPose() const;
  Pose triggerPose(const TriggerRect& trigger) const;
  bool inputLocked() const;
  bool openingFlight() const;
  double advanceClock(double time);
  void resetForOpen();
  void openFrom(const TriggerRect& trigger, double time);
  void openPlain(double time);
  void onBack(BackPhase phase, float progress, double time);
  void stepBack(double time);
  void stepTransition(double time);
  void settlePager();
  void finishClose();
  void onViewport(Size size, Insets insets);
  void onItems(int32_t count, int32_t index, bool currentReplaced);
  void onItemZoomable(int32_t index, bool zoomable);
  void onCommand(Command command, int32_t argument, double time);
  void onWheel(float deltaX, float deltaY, float x, float y, bool pinch, double time);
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
  // Stops running animations where they are and returns whether anything was moving.
  bool interrupt(double time);
  void stepPager(double time);
  void stepZoom(double time);
  void startPaging(int32_t id);
  bool pagerAtRest() const;
  bool canZoom() const;
  void startPinch(bool fromDown);
  void movePinch(double time);
  void endPinch(double time);
  void startPan(int32_t id, bool fromDown);
  void movePan();
  void endPan(Vec2 velocity, Vec2 focus, double time);
  void doubleTap(double time);
  void moveOneFingerZoom(double time);
  void requestClose(CloseReason reason, Vec2 velocity);
  void startDismiss(int32_t id);
  void moveDismiss();
  void startClose(double time);
  void stepDismiss(double time);
  void emitSingleTap(double time);
  void syncChrome(double time);
  void onChildClaimed(bool claimed);
  void restoreInterrupted(Vec2 focus, double time);
};

}  // namespace imagepreview
