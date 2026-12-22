#include "Dismiss.h"

#include <algorithm>
#include <cmath>

#include "Physics.h"

namespace imagepreview {

namespace {

float length(Vec2 v) { return std::hypot(v.x, v.y); }

}  // namespace

void Dismiss::configure(const Config& c) {
  commitFraction_ = c.dismissCommitFraction;
  commitVelocity_ = c.dismissCommitVelocity;
  directionVelocity_ = c.dismissDirectionVelocity;
  shrinkAmount_ = c.dismissShrink;
  flySpeed_ = c.dismissFlySpeed;
  springResponse_ = c.dismissSpringResponse;
  springDamping_ = c.dismissSpringDamping;
  chromeFade_ = c.chromeFadeDistance;
  backdropFactor_ = c.backdropFadeFactor;
}

void Dismiss::setViewport(Size viewport) { viewport_ = viewport; }

float Dismiss::distance() const { return length(offset_); }

float Dismiss::commitDistance() const { return static_cast<float>(std::max(0.0f, viewport_.height) * commitFraction_); }

float Dismiss::progress() const {
  const float commit = commitDistance();
  if (commit <= 0) return 0;
  return std::min(1.0f, distance() / commit);
}

float Dismiss::shrink() const { return static_cast<float>(1 - shrinkAmount_ * progress()); }

float Dismiss::backdrop(float points) const {
  const double span = commitDistance() * backdropFactor_;
  if (span <= 0) return 1;
  return static_cast<float>(1 - std::min(1.0, points / span));
}

float Dismiss::chrome() const {
  if (chromeFade_ <= 0) return distance() > 0 ? 0.0f : 1.0f;
  return static_cast<float>(1 - std::min(1.0, distance() / chromeFade_));
}

void Dismiss::begin() {
  springing_ = false;
  frozen_ = false;
  flying_ = false;
  dragging_ = true;
  dragStart_ = offset_;
}

void Dismiss::dragBy(Vec2 delta) {
  if (!dragging_) return;
  offset_ = Vec2{dragStart_.x + delta.x, dragStart_.y + delta.y};
}

void Dismiss::rebase() { dragStart_ = offset_; }

float Dismiss::outward(Vec2 velocity, Vec2 lead) const {
  const Vec2 way{lead.x + offset_.x, lead.y + offset_.y};
  const float d = length(way);
  return d > 0 ? (velocity.x * way.x + velocity.y * way.y) / d : length(velocity);
}

bool Dismiss::release(Vec2 velocity, Vec2 lead, double time) {
  if (!dragging_) return false;
  dragging_ = false;
  if (progress() >= 1 || outward(velocity, lead) > commitVelocity_) return true;
  springing_ = true;
  from_ = offset_;
  v0_ = velocity;
  t0_ = time;
  return false;
}

void Dismiss::cancel(double time) {
  dragging_ = false;
  springing_ = true;
  frozen_ = false;
  from_ = offset_;
  v0_ = Vec2{0, 0};
  t0_ = time;
}

void Dismiss::stop() {
  if (!springing_) return;
  springing_ = false;
  frozen_ = true;
}

void Dismiss::resume(double time) {
  if (!frozen_ || dragging_) return;
  cancel(time);
}

void Dismiss::flyOut(Vec2 velocity, Vec2 lead, double time) {
  dragging_ = false;
  springing_ = false;
  frozen_ = false;
  flying_ = true;
  const float d = distance();
  const float speed = length(velocity);
  if (outward(velocity, lead) > directionVelocity_ && speed > 0) {
    flyDirection_ = Vec2{velocity.x / speed, velocity.y / speed};
  } else if (d > 0) {
    flyDirection_ = Vec2{offset_.x / d, offset_.y / d};
  } else {
    flyDirection_ = Vec2{0, 1};
  }
  flySpeedNow_ = std::max(static_cast<double>(speed), flySpeed_);
  const double diagonal = std::hypot(viewport_.width, viewport_.height);
  flyExitTime_ = flySpeedNow_ > 0 ? diagonal / flySpeedNow_ : 0;
  from_ = offset_;
  t0_ = time;
  flyProgress_ = 0;
}

void Dismiss::reset() {
  offset_ = Vec2{0, 0};
  dragStart_ = Vec2{0, 0};
  dragging_ = false;
  springing_ = false;
  frozen_ = false;
  flying_ = false;
  flyProgress_ = 0;
}

void Dismiss::finishFly() {
  if (!flying_) return;
  flying_ = false;
  flyProgress_ = 1;
}

float Dismiss::flyProgress(double time) const {
  if (!flying_) return flyProgress_;
  if (flyExitTime_ <= 0) return 1;
  return static_cast<float>(std::clamp((time - t0_) / flyExitTime_, 0.0, 1.0));
}

float Dismiss::remainingDistance(double time) const {
  if (!springing_) return 0;
  const double t = std::max(0.0, time - t0_);
  const double ax = springAmplitude(from_.x, v0_.x, t, springResponse_, springDamping_);
  const double ay = springAmplitude(from_.y, v0_.y, t, springResponse_, springDamping_);
  return static_cast<float>(std::hypot(ax, ay));
}

bool Dismiss::step(double time, const Rect& contentRect) {
  t0_ = std::min(t0_, time);
  const double t = time - t0_;
  if (springing_) {
    if (remainingDistance(time) < kSettlePosition) {
      offset_ = Vec2{0, 0};
      springing_ = false;
      return true;
    }
    offset_ = Vec2{static_cast<float>(springValue(from_.x, v0_.x, t, springResponse_, springDamping_)),
                   static_cast<float>(springValue(from_.y, v0_.y, t, springResponse_, springDamping_))};
    return false;
  }
  if (flying_) {
    const bool outside = contentRect.x > viewport_.width || contentRect.x + contentRect.width < 0 ||
                         contentRect.y > viewport_.height || contentRect.y + contentRect.height < 0;
    if (outside) {
      flying_ = false;
      flyProgress_ = 1;
      return true;
    }
    offset_ = Vec2{static_cast<float>(from_.x + flyDirection_.x * flySpeedNow_ * t),
                   static_cast<float>(from_.y + flyDirection_.y * flySpeedNow_ * t)};
  }
  return false;
}

}  // namespace imagepreview
