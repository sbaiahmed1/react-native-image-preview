#pragma once

#include "imagepreview/Engine.h"

namespace imagepreview {

// Everything an open or close moves: the current page transform, its clip in content coordinates, the corner radius in points, and the fades.
struct Pose {
  float scale;
  float translateX;
  float translateY;
  Rect clip;
  float cornerRadius;
  float backdrop;
  float chrome;
  float opacity;
};

// Scales a pose around a point, keeping its clip in content coordinates.
Pose scaledAround(const Pose& pose, Vec2 center, float factor);

// Moves the pose of an open or close from a start to an end, by a spring that carries velocity or by a linear timed fade.
class Transition {
 public:
  void configure(const Config& config);

  // Spring flight, with the chrome held back until late in an opening.
  void startSpring(TransitionPhase phase, const Pose& from, const Pose& to, double progressVelocity, double time);
  void startTimed(TransitionPhase phase, const Pose& from, const Pose& to, double duration, double time);
  // Advances to time and returns true when it lands on its end pose.
  bool step(double time);
  // Lands on the end pose at once.
  void finish();
  // Hands the outputs back to the gestures.
  void clear();

  bool owns() const { return phase_ != TransitionPhase::None; }
  bool animating() const { return animating_; }
  TransitionPhase phase() const { return phase_; }
  float progress() const { return static_cast<float>(progress_); }
  const Pose& pose() const { return pose_; }

 private:
  void apply(double p);

  double response_ = 0.35;
  double chromeDelay_ = 0.6;

  TransitionPhase phase_ = TransitionPhase::None;
  bool animating_ = false;
  bool timed_ = false;
  double duration_ = 0;
  double v0_ = 0;
  double t0_ = 0;
  double progress_ = 0;
  Pose from_{};
  Pose to_{};
  Pose pose_{};
};

}  // namespace imagepreview
