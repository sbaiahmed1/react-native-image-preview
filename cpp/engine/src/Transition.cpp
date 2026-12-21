#include "Transition.h"

#include <algorithm>

#include "Physics.h"

namespace imagepreview {

namespace {

// A flight bent later than this lands on its new end at once.
constexpr double kMinRemaining = 0.001;

float lerp(float a, float b, double p) { return static_cast<float>(a + (b - a) * p); }

}  // namespace

Pose scaledAround(const Pose& pose, Vec2 center, float factor) {
  Pose p = pose;
  p.translateX = center.x * (1 - factor) + pose.translateX * factor;
  p.translateY = center.y * (1 - factor) + pose.translateY * factor;
  p.scale = pose.scale * factor;
  return p;
}

Pose reshaped(const Pose& pose, const Rect& before, const Rect& after) {
  if (before.width <= 0 || before.height <= 0 || after.width <= 0 || after.height <= 0) return pose;
  const float width = before.width * pose.scale;
  const float height = before.height * pose.scale;
  Pose p = pose;
  p.scale = std::min(width / after.width, height / after.height);
  if (p.scale <= 0) return pose;
  p.translateX = pose.translateX + (width - after.width * p.scale) / 2;
  p.translateY = pose.translateY + (height - after.height * p.scale) / 2;
  const float ratio = pose.scale / p.scale;
  p.clip = Rect{pose.clip.x * ratio + (pose.translateX - p.translateX) / p.scale,
                pose.clip.y * ratio + (pose.translateY - p.translateY) / p.scale, pose.clip.width * ratio,
                pose.clip.height * ratio};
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
  t0_ = std::min(t0_, time);
  const double t = time - t0_;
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

void Transition::retarget(const Pose& now, const Pose& to) {
  if (!animating_) return;
  const double left = std::max(kMinRemaining, 1 - progress_);
  auto start = [left](float value, float end) { return static_cast<float>(end + (value - end) / left); };
  from_.scale = start(now.scale, to.scale);
  from_.translateX = start(now.translateX, to.translateX);
  from_.translateY = start(now.translateY, to.translateY);
  from_.clip = Rect{start(now.clip.x, to.clip.x), start(now.clip.y, to.clip.y), start(now.clip.width, to.clip.width),
                    start(now.clip.height, to.clip.height)};
  to_ = to;
  apply(progress_);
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
