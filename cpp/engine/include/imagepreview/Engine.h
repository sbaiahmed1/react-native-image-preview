#pragma once

#include <cstdint>
#include <memory>

namespace imagepreview {

struct Vec2 {
  float x;
  float y;
};

struct Size {
  float width;
  float height;
};

// Whether both sides are finite and above 0. Content without such a size fills its page.
bool isKnown(Size size);

struct Rect {
  float x;
  float y;
  float width;
  float height;
};

struct Insets {
  float top;
  float left;
  float bottom;
  float right;
};

enum class Platform : int32_t { IOS = 0, Android = 1, Web = 2 };

enum class PointerPhase : int32_t { Down = 0, Move = 1, Up = 2, Cancel = 3 };

// Down and Up carry the changed pointer, Move carries every active pointer at one time.
struct PointerSample {
  int32_t id;
  float x;
  float y;
  double time;
};

enum class Command : int32_t {
  Next = 0,
  Previous = 1,
  GoTo = 2,
  ZoomIn = 3,
  ZoomOut = 4,
  ResetZoom = 5,
  Close = 6,
  JumpTo = 7,
};

enum class BackPhase : int32_t { Start = 0, Progress = 1, Cancel = 2, Commit = 3 };

enum class EventType : int32_t {
  IndexChanged = 1,
  ZoomSettled = 2,
  CloseRequested = 3,
  Opened = 4,
  Closed = 5,
  SingleTap = 6,
  LongPress = 7,
  ZoomLimit = 8,
  CloseThreshold = 9,
};

enum class CloseReason : int32_t { None = 0, Swipe = 1, Pinch = 2, Back = 3, Command = 4 };

enum class TransitionPhase : int32_t { None = 0, Opening = 1, Closing = 2 };

// Declined means that the fingers do nothing until all of them have lifted, so a shell can leave them to the content of a page.
enum class Claim : int32_t { Undecided = 0, Claimed = 1, Declined = 2 };

// Rects in viewport coordinates.
struct TriggerRect {
  Rect drawn;
  Rect clip;
  float cornerRadius;
};

// A fit point p shows at (translateX, translateY) + p * scale in page coordinates.
struct PageTransform {
  int32_t index;
  float scale;
  float translateX;
  float translateY;
};

struct Output {
  // The index of the photo on the screen. Between two photos it runs evenly from one index to the other, also when a slide leaves out those in between, so only Engine::pageX says where a page shows.
  float pagerPosition;
  int32_t currentIndex;
  int32_t mountedCount;
  // The photos side by side around the middle of the screen.
  PageTransform pages[3];
  float dismissProgress;
  float backdropOpacity;
  float chromeVisibility;
  float contentOpacity;
  TransitionPhase transitionPhase;
  float transitionProgress;
  Rect clipRect;
  float cornerRadius;
  Claim claim;
  int32_t needsFrame;
};

static_assert(sizeof(Output) == 112, "Output layout is shared with TypeScript");

struct Event {
  EventType type;
  int32_t index;
  CloseReason reason;
  float value;
  float x;
  float y;
};

static_assert(sizeof(Event) == 24, "Event layout is shared with TypeScript");

struct FitInfo {
  Rect fit;
  float fillScale;
  float maxScale;
  float doubleTapScale;
};

// What a person saw of a photo before its size changed.
enum class Shown : int32_t {
  InBox = 0,     // All of it, as large as its old fit box has room for.
  OverPage = 1,  // All of it, as large as the page has room for, because its layout knew no size.
  Crop = 2,      // Only its middle, as large as the old fit box, in the picture of its thumbnail.
};

// Lengths in points, times in seconds, velocities in points per second.
struct Config {
  double touchSlop = 10;
  double tapSlop = 20;
  double doubleTapTimeout = 0.25;
  double longPressDuration = 0.5;
  double pageGap = 20;
  double pagerCommitFraction = 0.3333;
  double pagerCommitVelocity = 650;
  double pagerSpringResponse = 0.3;
  double zoomSpringResponse = 0.3;
  double doubleTapFillRatio = 1.25;
  double doubleTapScale = 2.5;
  double maxScaleFit = 4;
  double maxScaleFill = 2;
  double zoomRubberLimit = 0.5;
  double rubberBandConstant = 0.55;
  double decelerationRate = 0.998;
  double pinchCloseScale = 0.75;
  double pinchCloseVelocity = 1.5;
  double nearFitSnap = 0.03;
  double dismissCommitFraction = 0.25;
  double dismissCommitVelocity = 1000;
  double dismissDirectionVelocity = 500;
  double dismissShrink = 0.2;
  double dismissFlySpeed = 2500;
  double dismissSpringResponse = 0.4;
  double dismissSpringDamping = 0.86;
  double chromeFadeDistance = 50;
  double backdropFadeFactor = 1.5;
  double transitionSpringResponse = 0.35;
  double chromeDelayFraction = 0.6;
  double reduceMotionFadeDuration = 0.2;
  double backShrink = 0.1;
  double oneFingerZoomRate = 0.008;
  double chromeAnimationDuration = 0.2;
  bool swipeToCloseEnabled = true;
  bool pinchToCloseEnabled = true;
  double velocityWindow = 0.08;
  double velocityStaleTime = 0.04;
  double wheelZoomRate = 0.01;
  bool tapTogglesChrome = true;
};

Config defaultConfig(Platform platform);

// Sets one field by its index in the Config declaration order. Returns false for an unknown key.
bool setConfigValue(Config& config, int32_t key, double value);

struct EngineState;

class Engine {
 public:
  explicit Engine(Platform platform);
  ~Engine();
  Engine(const Engine&) = delete;
  Engine& operator=(const Engine&) = delete;

  void setConfig(const Config& config);
  const Config& config() const;

  // Insets are stored for the shells and not used by the engine yet, so a call with the same size leaves everything running.
  void setViewport(Size size, Insets insets);
  void setLayoutDirection(bool rtl);
  void setReduceMotion(bool reduceMotion);
  // index says where the item at output().currentIndex is now, which during a page turn is the page it turns to. That item keeps its zoom, gesture or animation. Pass currentReplaced when it is gone, or when another photo on screen left the list or moved by another number: the strip jumps to index, at fit, and IndexChanged fires. After Closed, index is the item to open next.
  void setItems(int32_t count, int32_t index, bool currentReplaced = false);
  // What a person sees of the photo stays where it is, and before says what that was. A flight, the fingers and an animation go on from there, and a zoomed photo springs into its new limits, but under a finger only once that lifts, and then a ZoomSettled always follows. A photo below fit keeps its middle and its scale instead when its pinch would close the viewer now, and when a close starts with the next frame, so it changes its size at once and the close goes on. A photo at fit that is larger than its new fit box springs back to fit, which ends with a ZoomSettled of 1, and a smaller one takes its place at once. The scale of a zoomed photo counts from its new box, so a ZoomSettled tells the new one even when the photo does not move. A photo that a page turn brings in takes its size at once.
  void setItemSize(int32_t index, Size size, Shown before = Shown::InBox);
  void setItemZoomable(int32_t index, bool zoomable);

  // Outputs change on every input, not only on frames, so shells apply them after each call.
  void pointer(PointerPhase phase, const PointerSample* samples, int32_t count);
  void childClaimed(bool claimed);

  void openFrom(const TriggerRect& trigger, double time);
  void openWithoutTrigger(double time);
  // Shows the viewer without an animation, also one that has closed. Sends Opened.
  void openAtOnce();
  // Whether the viewer shows, from the start of an opening until Closed.
  bool isOpen() const;
  // Where the close lands. Counts only between CloseRequested and the next frame, which starts the close. A close that got a target takes another one until it ends, because a photo that changes its shape meets the thumbnail in another place.
  void setCloseTarget(const TriggerRect* target);
  // Whether a close waits for that target.
  bool closePending() const;
  // Whether the last close got one.
  bool hasCloseTarget() const;
  // Ends a running close at once, for a viewer that nobody sees. Closed comes without another frame.
  void finishClose();
  // GoTo and JumpTo take the index as argument, the others ignore it. GoTo leaves out the photos in between, so a far photo slides in like the next one. Every Close is followed by a Closed, also when the viewer has closed already or opens again in the middle, and two that come while it closes share one.
  void command(Command command, int32_t argument, double time);
  void back(BackPhase phase, float progress, double time);
  void wheel(float deltaX, float deltaY, float x, float y, bool pinch, double time);

  // Advances to the time the next frame shows. Returns whether more frames are needed. Time never runs backward: an earlier time counts as the latest one seen, unless it is over a second behind, which means an input carried a wrong time.
  bool frame(double time);

  const Output& output() const;
  // How any page is drawn now, also one that the output does not list because the strip is not there yet.
  PageTransform pageTransform(int32_t index) const;
  // Where the left edge of any page shows on the screen. The current page is at 0 when nothing moves, and a page that a slide leaves out is far outside.
  float pageX(int32_t index) const;
  int32_t eventCount() const;
  const Event& eventAt(int32_t index) const;
  void clearEvents();
  FitInfo fitInfo(int32_t index) const;
  Vec2 lastReleaseVelocity() const;

 private:
  std::unique_ptr<EngineState> state_;
};

}  // namespace imagepreview
