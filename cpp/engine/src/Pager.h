#pragma once

#include "imagepreview/Engine.h"

namespace imagepreview {

// The strip of pages: drag from a base page, settle spring, rubber band at both ends, mirrored in right to left.
class Pager {
 public:
  void configure(const Config& config);
  void setLayout(float stride, int32_t count, bool rtl);
  // Renumbers the pages after the list changed: the target page is now at index. A drag or settle goes on, unless no page is left on screen.
  void reindex(int32_t count, int32_t index);

  void beginDrag();
  // Starts a drag that counts from the page at rest, for a zoomed photo pushed past its edge.
  void beginPush();
  // Moves the strip by dx points of finger travel from where the drag began.
  void dragBy(float dx);
  // Follows a new finger from the current position, within the same drag.
  void rebase();
  // Picks the target page from the drag and the finger velocity in points per second, then settles. The direction of the drag also counts lead, the points the finger went before it.
  void release(float velocityX, float lead, double time);
  // Springs back to the page the drag started from.
  void cancelDrag(double time);
  void goTo(int32_t index, bool animated, double time);
  // Puts the strip on its target page and ends any drag or settle.
  void jumpToTarget();
  // Freezes a running settle where its last step left it, keeping its target.
  void stop();
  // Continues a frozen settle toward its target.
  void resume(double time);
  // Advances to time and returns true when it lands on its target page during this step.
  bool step(double time);
  // Upper bound in points of the distance a running settle still travels from time on.
  float remainingDistance(double time) const;

  float position() const { return static_cast<float>(position_); }
  int32_t index() const { return target_; }
  // Where the left edge of any page shows on the screen, exact in a long list too.
  float pageX(int32_t index) const;
  // Points the strip shows away from its page at rest, in the direction of the finger.
  float pushed() const { return pageX(target_); }
  bool animating() const { return animating_; }
  bool dragging() const { return dragging_; }

 private:
  void settleTo(int32_t target, double velocity, double time);
  // Goes on with a drag from the shown position, after its pages or their width changed.
  void reanchor();
  double velocityAt(double time) const;
  double shown(double raw) const;
  double rawFromShown(double shown) const;

  double commitFraction_ = 0.3333;
  double commitVelocity_ = 650;
  double response_ = 0.3;
  double rubberConstant_ = 0.55;

  double stride_ = 0;
  int32_t count_ = 0;
  bool rtl_ = false;

  double position_ = 0;
  double raw_ = 0;
  int32_t target_ = 0;
  int32_t base_ = 0;
  double dragOrigin_ = 0;
  double dragStart_ = 0;
  double dragTravel_ = 0;
  bool dragging_ = false;
  bool frozen_ = false;
  bool animating_ = false;
  double from_ = 0;
  double v0_ = 0;
  double t0_ = 0;
};

}  // namespace imagepreview
