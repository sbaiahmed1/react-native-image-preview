#include "Transition.h"

#include <algorithm>

#include "Physics.h"

namespace imagepreview {

namespace {

float lerp(float a, float b, double p) { return static_cast<float>(a + (b - a) * p); }

}  // namespace

Pose scaledAround(const Pose& pose, Vec2 center, float factor) {
  Pose p = pose;
  p.translateX = center.x * (1 - factor) + pose.translateX * factor;
  p.translateY = center.y * (1 - factor) + pose.translateY * factor;
  p.scale = pose.scale * factor;
  return p;
}

void Transition::configure(const Config& c) {
  response_ = c.transitionSpringResponse;
  chromeDelay_ = c.chromeDelayFraction;
}

void Transition::startSpring(TransitionPhase phase, const Pose& from, const Pose& to, double progressVelocity,
                             double time) {
  phase_ = phase;
  animating_ = true;
  timed_ = false;
  v0_ = progressVelocity;
  t0_ = time;
  from_ = from;
  to_ = to;
  apply(0);
}

void Transition::startTimed(TransitionPhase phase, const Pose& from, const Pose& to, double duration, double time) {
  phase_ = phase;
  animating_ = true;
  timed_ = true;
  duration_ = duration;
  t0_ = time;
  from_ = from;
  to_ = to;
  apply(0);
}

void Transition::apply(double p) {
  progress_ = p;
  pose_.scale = lerp(from_.scale, to_.scale, p);
  pose_.translateX = lerp(from_.translateX, to_.translateX, p);
  pose_.translateY = lerp(from_.translateY, to_.translateY, p);
  pose_.clip = Rect{lerp(from_.clip.x, to_.clip.x, p), lerp(from_.clip.y, to_.clip.y, p),
                    lerp(from_.clip.width, to_.clip.width, p), lerp(from_.clip.height, to_.clip.height, p)};
  pose_.cornerRadius = lerp(from_.cornerRadius, to_.cornerRadius, p);
  pose_.backdrop = lerp(from_.backdrop, to_.backdrop, p);
  pose_.opacity = lerp(from_.opacity, to_.opacity, p);
  const bool delayed = phase_ == TransitionPhase::Opening && !timed_ && chromeDelay_ < 1;
  const double chromeP = delayed ? std::clamp((p - chromeDelay_) / (1 - chromeDelay_), 0.0, 1.0) : p;
  pose_.chrome = lerp(from_.chrome, to_.chrome, chromeP);
}

bool Transition::step(double time) {
  if (!animating_) return false;
  const double t = std::max(0.0, time - t0_);
  if (timed_) {
    if (duration_ <= 0 || t >= duration_) {
      animating_ = false;
      apply(1);
      return true;
    }
    apply(t / duration_);
    return false;
  }
  if (springAmplitude(-1, v0_, t, response_, 1) < kSettleUnit) {
    animating_ = false;
    apply(1);
    return true;
  }
  apply(std::clamp(1 + springValue(-1, v0_, t, response_, 1), 0.0, 1.0));
  return false;
}

void Transition::finish() {
  if (!animating_) return;
  animating_ = false;
  apply(1);
}

void Transition::clear() {
  phase_ = TransitionPhase::None;
  animating_ = false;
  progress_ = 0;
}

}  // namespace imagepreview
