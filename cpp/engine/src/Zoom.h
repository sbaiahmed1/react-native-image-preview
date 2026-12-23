#pragma once

#include "imagepreview/Engine.h"

namespace imagepreview {

// Horizontal sides where a pan past the edge moves the pager. The other sides rubber band.
struct PagerSides {
  bool positive;
  bool negative;
};

// Zoom and pan of the current page: what the fingers ask for, what is shown with rubber band, and the animations back into bounds.
class Zoom {
 public:
  void configure(const Config& config);
  // Moves the zoom to another page at fit.
  void setPage(int32_t page, const FitInfo& info, Size viewport);
  // Takes a new viewport for the same page, keeping the scale relative to fit (clamped to the new limits) and the content point at the viewport center, or the edge that pushes the strip by pushed points. Ends a running pinch or pan and returns true when anything changed.
  bool setLayout(const FitInfo& info, Size viewport, float pushed);
  // Takes another fit box for the same photo, and what a person sees of it stays in place. An animation that runs at time goes on from there with its speed to where it was going, within the new limits, and a photo at rest springs into them from time on. A photo that would end smaller than fit takes its place at once. Returns true when the box changed, and then a running pinch or pan has to begin again.
  bool reshape(const FitInfo& info, Shown before, double time);
  // Puts a running animation on its end value and stops it.
  void jumpToTarget();
  int32_t page() const { return page_; }
  // The same photo under another number.
  void renumber(int32_t page) { page_ = page; }

  // Starts a pinch with the content point under centroid pinned to the centroid. A pinch beside the content zooms it around its nearest point. closes says whether it can close the viewer.
  void beginPinch(Vec2 centroid, float distance, bool closes);
  // Follows the fingers. Returns whether the scale passes fit or the maximum, once until it has come back well inside.
  bool pinchTo(Vec2 centroid, float distance, double time);
  // Scale change per second over the last moments of the pinch.
  double rawScaleVelocity(double time) const;

  // Starts a pan from the shown state. Content that a pinch left past an edge stays on a rubber band there until it comes back. Content caught past an edge on a pager side keeps that distance, and only new travel goes to the pager.
  void beginPan(PagerSides sides, bool afterPinch);
  // Follows a new finger from the shown state, counting the excess the pager holds. The content takes over excess on a side that has no page any more.
  void rebasePan(float carriedExcess, PagerSides sides);
  // Follows the finger by delta points from where the pan began. Past an edge on a pager side, the content stays at the edge and the excess is returned for the pager.
  float panBy(Vec2 delta, PagerSides sides);
  // Whether the running pan began without room left in a direction where a push goes to the pager.
  bool beganAtEdge(float direction, PagerSides sides) const;
  // Ends a pan: glides with velocity and bounces at the edges, or springs back into bounds. When the pager took the release, the x axis only springs back into bounds.
  void endPan(Vec2 velocity, bool handedOff, Vec2 focus, double time);

  // Springs scale and translation into bounds around focus, carrying the scale velocity. A scale near fit lands on fit.
  void settle(Vec2 focus, double scaleVelocity, double time);
  // Settles when the content rests out of bounds or close to fit, and returns whether it started.
  bool settleIfNeeded(Vec2 focus, double time);
  // Animates to scale with the content point under focus staying there, clamped to the edges.
  void animateTo(float scale, Vec2 focus, double time);
  // Sets the scale at once within the limits, keeping the content point under focus there.
  void zoomAround(float scale, Vec2 focus);
  // Moves the content by delta at once, kept within bounds.
  void scrollBy(Vec2 delta);
  // Freezes any animation where its last step left it.
  void stop();
  // Ends an animation that looks finished: a spring lands on its target, a glide stays where it is.
  void land();
  // Upper bound in points of how far the edges of the content still move from time on.
  float remainingDistance(double time) const;
  void resetToFit();
  // Advances to time and returns true when an animation came to rest during this step.
  bool step(double time);

  float scale() const { return static_cast<float>(scale_); }
  // Where a running scale animation ends, or the scale itself.
  float targetScale() const;
  Vec2 translate() const { return Vec2{static_cast<float>(tx_), static_cast<float>(ty_)}; }
  double rawScale() const { return raw_; }
  bool atFit() const;
  // Whether the photo is zoomed once its animations end.
  bool staysZoomed() const;
  bool animating() const;
  // Whether an animation is on its way to a fixed end, unlike a glide.
  bool springing() const;
  // Whether the photo is below fit, over the maximum or past an edge.
  bool outOfBounds() const;
  float maxScale() const { return info_.maxScale; }
  // Close progress from 0 to 1 while the scale is below fit. It follows the scale, whatever moves that.
  float closeProgress() const;

 private:
  // A spring toward target, or a decay that turns into a spring at the first bound it reaches.
  struct Motion {
    enum class Mode { Idle, Spring, Decay };
    Mode mode = Mode::Idle;
    double from = 0;
    double target = 0;
    double v0 = 0;
    double t0 = 0;
    double lo = 0;
    double hi = 0;
    bool active() const { return mode != Mode::Idle; }
  };

  bool nearFit() const;
  double shownScale(double raw) const;
  double rawFromShown(double shown) const;
  // How far the scale is below fit, as a share of the way to where a pinch closes.
  double closeDepth() const;
  // The limit the scale is past: -1 for fit, 1 for the maximum, 0 for none.
  int32_t pastLimit() const;
  void bounds(double scale, double& loX, double& hiX, double& loY, double& hiY) const;
  double shownAxis(double raw, double lo, double hi, double dimension) const;
  double rawAxis(double shown, double lo, double hi, double dimension) const;
  void startSprings(double scale, double tx, double ty, double scaleVelocity, double txVelocity, double tyVelocity,
                    double time);
  bool stepMotion(Motion& motion, double& value, double time, double threshold) const;
  double speedOf(const Motion& motion, double time) const;
  double motionLeft(const Motion& motion, double time) const;
  void startAxis(Motion& motion, double value, double velocity, double lo, double hi, double time) const;

  double response_ = 0.3;
  double rubberConstant_ = 0.55;
  double rubberLimit_ = 0.5;
  double closeScale_ = 0.75;
  double velocityWindow_ = 0.08;
  double decelerationRate_ = 0.998;
  double nearFitSnap_ = 0.03;

  int32_t page_ = -1;
  FitInfo info_{Rect{0, 0, 0, 0}, 1, 1, 1};
  Size viewport_{0, 0};

  double scale_ = 1;
  double raw_ = 1;
  double tx_ = 0;
  double ty_ = 0;

  bool pinching_ = false;
  bool closes_ = false;
  // The most closeProgress() can be. Only a pinch that can close the viewer raises it.
  double closeLimit_ = 0;
  // The limit the pinch passed and has not come back from, as in pastLimit().
  int32_t passedLimit_ = 0;
  double pinchStartRaw_ = 1;
  double pinchStartDistance_ = 1;
  double pinchX_ = 0;
  double pinchY_ = 0;
  double pinchGapX_ = 0;
  double pinchGapY_ = 0;
  static constexpr int32_t kHistory = 32;
  double historyTime_[kHistory]{};
  double historyRaw_[kHistory]{};
  int32_t historyHead_ = 0;
  int32_t historySize_ = 0;

  bool panning_ = false;
  double panRawX_ = 0;
  double panRawY_ = 0;
  // Side where the content is out on a rubber band, 1 or -1, and how far past an edge a pan holds it.
  int32_t bandedSide_ = 0;
  double heldPast_ = 0;

  Motion scaleSpring_;
  Motion xSpring_;
  Motion ySpring_;
};

}  // namespace imagepreview
