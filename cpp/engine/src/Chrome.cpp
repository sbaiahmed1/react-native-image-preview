#include "Chrome.h"

#include <algorithm>
#include <cmath>

namespace imagepreview {

void Chrome::configure(const Config& c) { duration_ = c.chromeAnimationDuration; }

void Chrome::reset() {
  userHidden_ = false;
  zoomHidden_ = false;
  zoomed_ = false;
  fingersZoomed_ = false;
  pinched_ = false;
  value_ = 1;
  from_ = 1;
  to_ = 1;
  animating_ = false;
}

void Chrome::toggle(double time) {
  if (target() > 0) {
    userHidden_ = true;
  } else {
    userHidden_ = false;
    zoomHidden_ = false;
  }
  retarget(time);
}

void Chrome::forgetTap(double time) {
  if (!userHidden_) return;
  userHidden_ = false;
  zoomHidden_ = fingersZoomed_;
  retarget(time);
}

void Chrome::setZoomed(bool zoomed, bool byFingers, double time) {
  const bool hides = zoomed && byFingers && !fingersZoomed_;
  if (zoomed == zoomed_ && !hides) return;
  zoomed_ = zoomed;
  fingersZoomed_ = hides;
  zoomHidden_ = hides;
  retarget(time);
}

void Chrome::setPinched(bool pinched, double time) {
  pinched_ = pinched;
  retarget(time);
}

void Chrome::retarget(double time) {
  const double target = this->target();
  if (target == to_) return;
  from_ = value_;
  to_ = target;
  t0_ = time;
  animating_ = from_ != to_;
}

bool Chrome::step(double time) {
  if (!animating_) return false;
  const double span = std::abs(to_ - from_) * duration_;
  t0_ = std::min(t0_, time);
  const double t = time - t0_;
  if (span <= 0 || t >= span) {
    value_ = to_;
    animating_ = false;
    return true;
  }
  value_ = from_ + (to_ - from_) * (t / span);
  return false;
}

}  // namespace imagepreview
