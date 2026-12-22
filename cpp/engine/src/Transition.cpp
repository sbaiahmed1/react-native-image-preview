#include "Transition.h"

#include <algorithm>
#include <cmath>

#include "Physics.h"

namespace imagepreview {

namespace {

// What a bend leaves of the way is measured against a usual flight, at least this many points.
constexpr double kUsualWay = 500;

float lerp(float a, float b, double p) { return static_cast<float>(a + (b - a) * p); }

// Points the farthest corner of the photo moves between two poses of an opening, which shows all of it in the end.
double travel(const Pose& from, const Pose& to) {
  const auto corner = [&](double x, double y) {
    return std::hypot(from.translateX + x * from.scale - to.translateX - x * to.scale,
                      from.translateY + y * from.scale - to.translateY - y * to.scale);
  };
  return std::max(corner(0, 0), corner(to.clip.width, to.clip.height));
}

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
  bentAt_ = 0;
  way_ = std::max(kUsualWay, travel(from, to));
  stretch_ = 1;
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
  bentAt_ = 0;
  stretch_ = 1;
  apply(0);
}

void Transition::apply(double p) {
  progress_ = p;
  const double moved = bentAt_ < 1 ? (p - bentAt_) / (1 - bentAt_) : 1;
  pose_.scale = lerp(from_.scale, to_.scale, moved);
  pose_.translateX = lerp(from_.translateX, to_.translateX, moved);
  pose_.translateY = lerp(from_.translateY, to_.translateY, moved);
  pose_.clip = Rect{lerp(from_.clip.x, to_.clip.x, moved), lerp(from_.clip.y, to_.clip.y, moved),
                    lerp(from_.clip.width, to_.clip.width, moved), lerp(from_.clip.height, to_.clip.height, moved)};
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
  if (springAmplitude(-1, v0_, t, response_, 1) * stretch_ < kSettleUnit) {
    animating_ = false;
    apply(1);
    return true;
  }
  apply(std::clamp(1 + springValue(-1, v0_, t, response_, 1), 0.0, 1.0));
  return false;
}

void Transition::retarget(const Pose& now, const Pose& to) {
  if (!animating_) return;
  from_.scale = now.scale;
  from_.translateX = now.translateX;
  from_.translateY = now.translateY;
  from_.clip = now.clip;
  to_ = to;
  bentAt_ = progress_;
  // A close ends on time, because the app is waiting under it.
  const bool opens = phase_ == TransitionPhase::Opening && !timed_ && bentAt_ < 1;
  if (opens) stretch_ = std::max(1.0, travel(now, to) / (way_ * (1 - bentAt_)));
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
