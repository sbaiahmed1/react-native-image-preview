#pragma once

#include "imagepreview/Engine.h"

namespace imagepreview {

// Swipe to close: the drag offset with its shrink and fades, the spring back, and the fly out when there is no thumbnail to land on.
class Dismiss {
 public:
  void configure(const Config& config);
  void setViewport(Size viewport);

  // Starts a drag from the current offset.
  void begin();
  // Sets the offset to where the drag began plus delta.
  void dragBy(Vec2 delta);
  // Restarts the drag from the current offset, for a new finger taking over.
  void rebase();
  // Returns true when the release commits the close, otherwise springs back with the velocity. The direction of the drag also counts lead, the way the finger went before it.
  bool release(Vec2 velocity, Vec2 lead, double time);
  // Springs back to rest without committing.
  void cancel(double time);
  // Freezes a spring back where its last step left it.
  void stop();
  // Continues a frozen spring back.
  void resume(double time);
  // Flies the content out of the viewport along the velocity, or along the drag when the release was slow.
  void flyOut(Vec2 velocity, Vec2 lead, double time);
  void reset();
  // Ends a fly out where it is.
  void finishFly();
  // Advances to time and returns true when a spring back lands, or when the fly out left the viewport with the content rect of the last step.
  bool step(double time, const Rect& contentRect);

  Vec2 offset() const { return offset_; }
  float distance() const;
  float commitDistance() const;
  float progress() const;
  // Whether the photo is far enough out that a release closes the viewer, whatever the speed.
  bool closes() const { return progress() >= 1; }
  float shrink() const;
  // What a drag of that many points leaves of the backdrop, from 1 to 0.
  float backdrop(float points) const;
  float chrome() const;
  bool active() const { return dragging_ || springing_ || frozen_ || flying_ || offset_.x != 0 || offset_.y != 0; }
  bool dragging() const { return dragging_; }
  bool animating() const { return springing_ || flying_; }
  bool flying() const { return flying_; }
  float flyProgress(double time) const;
  // Upper bound in points of the distance a running spring back still travels from time on.
  float remainingDistance(double time) const;
  // Point the content shrinks around.
  Vec2 center() const { return Vec2{viewport_.width / 2, viewport_.height / 2}; }

 private:
  // Speed along the drag and the way before it, or the speed itself when the finger went nowhere.
  float outward(Vec2 velocity, Vec2 lead) const;

  double commitFraction_ = 0.25;
  double commitVelocity_ = 1000;
  double directionVelocity_ = 500;
  double shrinkAmount_ = 0.2;
  double flySpeed_ = 2500;
  double springResponse_ = 0.4;
  double springDamping_ = 0.86;
  double chromeFade_ = 50;
  double backdropFactor_ = 1.5;

  Size viewport_{0, 0};
  Vec2 offset_{0, 0};
  Vec2 dragStart_{0, 0};
  bool dragging_ = false;
  bool springing_ = false;
  bool frozen_ = false;
  bool flying_ = false;
  Vec2 from_{0, 0};
  Vec2 v0_{0, 0};
  double t0_ = 0;
  Vec2 flyDirection_{0, 0};
  double flySpeedNow_ = 0;
  double flyExitTime_ = 0;
  float flyProgress_ = 0;
};

}  // namespace imagepreview
