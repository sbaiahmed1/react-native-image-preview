#pragma once

#include <limits>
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
constexpr double kForever = std::numeric_limits<double>::infinity();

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
  // When the viewer was open, for a touch that began before that. Until then nothing moves with a finger.
  double heldUntil = -kForever;
};

struct EngineState {
  Platform platform;
  Config config;
  Size viewport{0, 0};
  Insets insets{0, 0, 0, 0};
  bool rtl = false;
  bool reduceMotion = false;
  std::vector<Item> items;
  // The index last reported, or -1 while a page turn runs over a list that changed.
  int32_t settledIndex = 0;
  Output output{};
  Event events[kMaxEvents]{};
  int32_t eventCount = 0;
  Vec2 releaseVelocity{0, 0};
  double lastTime = 0;
  double touchTime = 0;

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
  bool landsOnTarget = false;
  // The photo a close drag moves, which a command can page away from while it springs back.
  int32_t dismissPage = 0;
  bool backActive = false;
  // What the running back gesture last reported, and what shows: more while a cancelled one still springs back.
  float backInput = 0;
  float backProgress = 0;
  bool backSpringing = false;
  float backFrom = 0;
  double backT0 = 0;
  // How a zoomed photo leaves while two fingers already zoom the next one.
  PageTransform leaving{-1, 1, 0, 0};
  int32_t driverId = -1;
  // Where the travel of that finger counts from.
  Vec2 anchor{0, 0};
  // How far a finger went before its gesture was claimed, since the viewer was open. That moves nothing, but the direction of a release counts it.
  Vec2 lead{0, 0};
  float panExcess = 0;
  // Whether a pinch or a close drag passed the point where a release closes the viewer, and has not come back from it.
  bool pastClosePoint = false;
  bool zoomCaught = false;
  // Whether the last zoom is a command's. Fingers take it over once they make the photo larger.
  bool zoomedByCommand = false;
  // How many times larger the moves of the fingers have made the photo, counted from its smallest since they landed or since the last command.
  float fingerGrowth = 1;
  bool open = false;
  bool closing = false;
  bool closed = false;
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
  Pose withBack(const Pose& pose) const;
  Pose triggerPose(const TriggerRect& trigger) const;
  bool inputLocked() const;
  // Whether the fingers are zooming or panning the photo.
  bool zoomGesture() const;
  // Whether the photo springs to fit without having been zoomed, as it does when it gets its size. For fingers and the chrome it is at fit already.
  bool takesItsSize() const;
  bool openingFlight() const;
  // Whether the viewer opens under Reduce Motion, where the photo only fades in.
  bool fadesIn() const;
  // Whether so little of the open flight is left that a finger or a command ends it.
  bool nearlyOpen() const;
  double advanceClock(double time);
  void advanceFrameClock(double time);
  void setZoomPage(int32_t i);
  PagerSides pagerSides() const;
  void resetForOpen();
  // Lands the open flight and sends Opened.
  void landOpening();
  void step(double time);
  void openFrom(const TriggerRect& trigger, double time);
  void openPlain(double time);
  void openAtOnce();
  void onBack(BackPhase phase, float progress, double time);
  // Ends a back gesture and springs what it shows back to rest.
  void releaseBack(double time);
  void stepBack(double time);
  void stepTransition(double time);
  void settlePager();
  // Starts the zoom and the close drag over when the strip rests on another page than theirs.
  void arriveAt(int32_t page);
  // Sends IndexChanged when the page the strip goes to is not the one last reported.
  void reportIndex();
  void finishClose();
  // Ends the viewer: nothing moves, reports or asks for frames until the next open.
  void emitClosed();
  void onViewport(Size size, Insets insets);
  void onItems(int32_t count, int32_t index, bool currentReplaced);
  // The current photo goes on with what it is doing under its new number.
  void renumberItems(int32_t count, int32_t index);
  // Shows another photo at fit, whatever was going on.
  void replaceItems(int32_t count, int32_t index);
  void onItemSize(int32_t index, Size size, Shown before);
  void onItemZoomable(int32_t index, bool zoomable);
  // Keeps an open or close flight continuous when the current item had box as its fit box until now. before says what a person saw of it.
  void reshapeFlight(const Rect& box, Shown before);
  void onCommand(Command command, int32_t argument, double time);
  // Animates to a page. A zoomed photo returns to fit on its way out, so it never covers the one coming in.
  void slideTo(int32_t target);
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
  // Stops what a finger can catch where it is and returns whether anything was visibly moving. Between two pages that is only the strip.
  bool interrupt(double time);
  void stepPager(double time);
  void stepZoom(double time);
  // Ends a zoom animation that looks finished.
  void landFinishedZoom(double time);
  void startPaging(int32_t id);
  bool pagerAtRest() const;
  bool zoomableItem() const;
  // Whether the fingers have not been given a job yet.
  bool undecided() const;
  bool canZoom() const;
  // Whether the two fingers that are down can zoom the current photo, which the strip or a close drag may still be moving.
  bool canPinch() const;
  // A point on screen as the current photo's zoom sees it, without a strip or a close drag that moves on its own.
  Vec2 toPhoto(Vec2 point) const;
  void startPinch();
  void movePinch(double time);
  // Keeps the photo under the fingers that zoom or pan it while a strip or a close drag still moves below it.
  void followFingers();
  // Whether the fingers pinch the photo and a release would close the viewer now.
  bool pinchCloses(double time) const;
  void endPinch(double time);
  // Follows a finger from where it is now.
  void startPan(int32_t id, bool afterPinch);
  // Goes on with a running pinch, pan or one-finger zoom after the layout changed under it.
  void restartZoomGesture();
  void movePan();
  void endPan(Vec2 velocity, Vec2 focus, double time);
  // Whether the strip takes the release of a pan at a point: the finger ends out past the edge, counted from where it landed.
  bool pushesStrip(float velocityX, Vec2 point) const;
  void doubleTap(double time);
  void moveOneFingerZoom(double time);
  // Called when fingers or a trackpad have zoomed the photo from a scale.
  void fingersZoomed(float from);
  void requestClose(CloseReason reason, Vec2 velocity);
  void startDismiss(int32_t id);
  void moveDismiss();
  // Reports when a gesture passes the close point or comes back from it. closes says whether a release would close now, and back whether the gesture is well away from that again.
  void trackClosePoint(bool closes, bool back, CloseReason reason, float value);
  void startClose(double time);
  void stepDismiss(double time);
  void emitSingleTap(double time);
  void syncChrome(double time);
  void onChildClaimed(bool claimed);
  void restoreInterrupted(Vec2 focus, double time);
};

}  // namespace imagepreview
