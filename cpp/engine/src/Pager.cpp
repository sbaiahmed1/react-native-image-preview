#include "Pager.h"

#include <algorithm>
#include <cmath>

#include "Physics.h"

namespace imagepreview {

namespace {

// A release never settles further than this many pages from where the strip is shown.
constexpr double kMaxSettleTravel = 1.5;

}  // namespace

void Pager::configure(const Config& c) {
  commitFraction_ = c.pagerCommitFraction;
  commitVelocity_ = c.pagerCommitVelocity;
  response_ = c.pagerSpringResponse;
  rubberConstant_ = c.rubberBandConstant;
}

void Pager::setLayout(float stride, int32_t count, bool rtl) {
  const double before = stride_;
  stride_ = std::max(0.0f, stride);
  count_ = std::max(0, count);
  rtl_ = rtl;
  // The finger's travel is another share of a page now.
  if (stride_ != before) reanchor();
  const int32_t last = std::max(0, count_ - 1);
  if (target_ > last) {
    target_ = last;
    jumpToTarget();
  }
}

void Pager::reindex(int32_t count, int32_t index) {
  const int32_t by = index - target_;
  target_ = index;
  base_ += by;
  position_ += by;
  raw_ += by;
  dragOrigin_ += by;
  dragStart_ += by;
  from_ += by;
  count_ = std::max(0, count);
  if (position_ <= -1 || position_ >= count_) {
    jumpToTarget();
  } else {
    reanchor();
  }
}

void Pager::reanchor() {
  if (!dragging_ || stride_ <= 0) return;
  raw_ = rawFromShown(position_);
  dragStart_ = raw_ - (rtl_ ? 1 : -1) * dragTravel_ / stride_;
}

double Pager::shown(double raw) const {
  const double last = std::max(0, count_ - 1);
  if (stride_ <= 0) return std::clamp(raw, 0.0, last);
  if (raw < 0) return -rubberBand(-raw * stride_, stride_, rubberConstant_) / stride_;
  if (raw > last) return last + rubberBand((raw - last) * stride_, stride_, rubberConstant_) / stride_;
  return raw;
}

double Pager::rawFromShown(double shown) const {
  const double last = std::max(0, count_ - 1);
  if (stride_ <= 0) return shown;
  if (shown < 0) return -inverseRubberBand(-shown * stride_, stride_, rubberConstant_) / stride_;
  if (shown > last) return last + inverseRubberBand((shown - last) * stride_, stride_, rubberConstant_) / stride_;
  return shown;
}

void Pager::beginDrag() {
  // A drag that catches a jump over several pages counts from the next page on its way.
  if (std::abs(target_ - position_) > 1) {
    const double next = target_ > position_ ? std::ceil(position_) : std::floor(position_);
    target_ = static_cast<int32_t>(std::clamp(next, 0.0, std::max(0.0, count_ - 1.0)));
  }
  animating_ = false;
  frozen_ = false;
  dragging_ = true;
  base_ = target_;
  raw_ = rawFromShown(position_);
  dragOrigin_ = raw_;
  dragStart_ = raw_;
  dragTravel_ = 0;
}

void Pager::beginPush() {
  beginDrag();
  dragOrigin_ = base_;
  dragStart_ = base_;
}

float Pager::pageX(int32_t index) const {
  return static_cast<float>((rtl_ ? position_ - index : index - position_) * stride_);
}

void Pager::dragBy(float dx) {
  if (!dragging_ || stride_ <= 0) return;
  dragTravel_ = dx;
  const double forward = rtl_ ? 1 : -1;
  double raw = dragStart_ + forward * dx / stride_;
  if (base_ - 1 >= 0) raw = std::max(raw, static_cast<double>(base_ - 1));
  if (base_ + 1 <= count_ - 1) raw = std::min(raw, static_cast<double>(base_ + 1));
  raw_ = raw;
  position_ = shown(raw);
}

void Pager::rebase() {
  if (!dragging_) return;
  dragStart_ = raw_;
  dragTravel_ = 0;
}

void Pager::release(float velocityX, float lead, double time) {
  if (!dragging_) return;
  dragging_ = false;
  const double forwardVelocity = (rtl_ ? 1 : -1) * velocityX;
  const double leadPages = stride_ > 0 ? (rtl_ ? 1 : -1) * lead / stride_ : 0;
  const double offset = position_ - base_;
  int32_t target = base_;
  if (std::abs(forwardVelocity) > commitVelocity_) {
    const bool forward = forwardVelocity > 0;
    const double dragged = leadPages + raw_ - dragOrigin_;
    const bool reverses = forward ? dragged < 0 : dragged > 0;
    // A fling along the drag moves one page from the base, a fling against it lands on the nearest page its way.
    if (!reverses) {
      target = base_ + (forward ? 1 : -1);
    } else {
      target = static_cast<int32_t>(forward ? std::ceil(leadPages + position_) : std::floor(leadPages + position_));
    }
  } else if (offset > commitFraction_) {
    target = base_ + 1;
  } else if (offset < -commitFraction_) {
    target = base_ - 1;
  }
  target = std::clamp(target, std::max(0, base_ - 1), std::min(std::max(0, count_ - 1), base_ + 1));
  while (target != base_ && std::abs(target - position_) >= kMaxSettleTravel) target += target > base_ ? -1 : 1;
  const bool inRange = position_ >= 0 && position_ <= std::max(0, count_ - 1);
  const double velocity = inRange && stride_ > 0 ? forwardVelocity / stride_ : 0;
  settleTo(target, velocity, time);
}

void Pager::cancelDrag(double time) {
  if (!dragging_) return;
  dragging_ = false;
  settleTo(base_, 0, time);
}

void Pager::goTo(int32_t index, bool animated, double time) {
  const int32_t target = std::clamp(index, 0, std::max(0, count_ - 1));
  dragging_ = false;
  frozen_ = false;
  if (animated) {
    settleTo(target, animating_ ? velocityAt(time) : 0, time);
  } else {
    target_ = target;
    jumpToTarget();
  }
}

void Pager::jumpToTarget() {
  position_ = target_;
  raw_ = target_;
  dragging_ = false;
  animating_ = false;
  frozen_ = false;
}

void Pager::stop() {
  if (!animating_) return;
  animating_ = false;
  frozen_ = true;
}

void Pager::resume(double time) {
  if (!frozen_ || dragging_) return;
  settleTo(target_, 0, time);
}

void Pager::settleTo(int32_t target, double velocity, double time) {
  target_ = target;
  frozen_ = false;
  from_ = position_;
  v0_ = velocity;
  t0_ = time;
  animating_ = true;
}

double Pager::velocityAt(double time) const {
  return springVelocity(from_ - target_, v0_, std::max(0.0, time - t0_), response_, 1);
}

float Pager::remainingDistance(double time) const {
  if (!animating_) return 0;
  const double t = std::max(0.0, time - t0_);
  return static_cast<float>(springAmplitude(from_ - target_, v0_, t, response_, 1) * stride_);
}

bool Pager::step(double time) {
  if (!animating_) return false;
  t0_ = std::min(t0_, time);
  const double t = time - t0_;
  const double x0 = from_ - target_;
  const double amplitude = springAmplitude(x0, v0_, t, response_, 1) * stride_;
  if (amplitude < kSettlePosition || stride_ <= 0) {
    jumpToTarget();
    return true;
  }
  position_ = target_ + springValue(x0, v0_, t, response_, 1);
  raw_ = position_;
  return false;
}

}  // namespace imagepreview
