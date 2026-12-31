#pragma once

#include "Layout.h"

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

// The same picture on screen after its fit box changes. The clip stays where it is too.
Pose reshaped(const Pose& pose, const BoxChange& change);

// Moves the pose of an open or close from a start to an end, by a spring that carries velocity or by a linear timed fade.
class Transition {
 public:
  void configure(const Config& config);

  // Spring flight, with the chrome held back until late in an opening.
  void startSpring(TransitionPhase phase, const Pose& from, const Pose& to, double progressVelocity, double time);
  void startTimed(TransitionPhase phase, const Pose& from, const Pose& to, double duration, double time);
  // Advances to time and returns true when it lands on its end pose.
  bool step(double time);
  // Bends a running flight so it goes on from now and ends on to.
  void retarget(const Pose& now, const Pose& to);
  // Lands on the end pose at once.
  void finish();
  // Hands the outputs back to the gestures.
  void clear();

  bool owns() const { return phase_ != TransitionPhase::None; }
  bool animating() const { return animating_; }
  // Whether it is a timed fade and not a spring.
  bool timed() const { return timed_; }
  TransitionPhase phase() const { return phase_; }
  float progress() const { return static_cast<float>(progress_); }
  // Share of the way that is left to see, which a late bend of an opening makes longer than the progress says.
  float left() const { return static_cast<float>((1 - progress_) * stretch_); }
  const Pose& pose() const { return pose_; }
  const Pose& end() const { return to_; }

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
  // Progress at which the photo set off from from_, points its whole way measures, and how much longer a bend made the rest.
  double bentAt_ = 0;
  double way_ = 0;
  double stretch_ = 1;
  Pose from_{};
  Pose to_{};
  Pose pose_{};
};

}  // namespace imagepreview
