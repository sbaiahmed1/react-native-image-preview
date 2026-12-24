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

void Pager::setLayout(float width, float gap, int32_t count, bool rtl) {
  const double before = stride_;
  width_ = width;
  stride_ = std::max(0.0f, width + gap);
  count_ = std::max(0, count);
  rtl_ = rtl;
  // The finger's travel is another share of a page now.
  if (stride_ != before) reanchor();
  const int32_t last = std::max(0, count_ - 1);
  if (index() > last) restAt(last);
}

void Pager::reindex(int32_t count, int32_t index) {
  const int32_t moved = index - this->index();
  count_ = std::max(0, count);
  int32_t* end = beside_;
  for (const int32_t page : beside_) {
    // A page that left the list stands beside no other one any more.
    if (page + moved >= 0 && page + moved < count_) *end++ = page + moved;
  }
  sideBySide(end);
  shiftBy(placeOf(index) - target_);
  if (position_ <= -1 || position_ >= lastPlace() + 1) {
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
  const double last = lastPlace();
  if (stride_ <= 0) return std::clamp(raw, 0.0, last);
  if (raw < 0) return -rubberBand(-raw * stride_, stride_, rubberConstant_) / stride_;
  if (raw > last) return last + rubberBand((raw - last) * stride_, stride_, rubberConstant_) / stride_;
  return raw;
}

double Pager::rawFromShown(double shown) const {
  const double last = lastPlace();
  if (stride_ <= 0) return shown;
  if (shown < 0) return -inverseRubberBand(-shown * stride_, stride_, rubberConstant_) / stride_;
  if (shown > last) return last + inverseRubberBand((shown - last) * stride_, stride_, rubberConstant_) / stride_;
  return shown;
}

int32_t Pager::pageAt(int32_t place) const {
  const int32_t at = std::clamp(place - beside_[0], 0, 2);
  return beside_[at] + place - beside_[0] - at;
}

int32_t Pager::placeOf(int32_t page) const {
  const int32_t at = page < beside_[1] ? 0 : page < beside_[2] ? 1 : 2;
  return beside_[0] + at + page - beside_[at];
}

bool Pager::isLeftOut(int32_t page) const {
  return page > beside_[0] && page < beside_[2] && page != beside_[1];
}

int32_t Pager::nearestPlace() const {
  return std::clamp(static_cast<int32_t>(std::lround(position_)), 0, lastPlace());
}

bool Pager::shows(int32_t place) const { return std::abs(place - position_) * stride_ < width_; }

void Pager::sideBySide(int32_t* end) {
  if (end == beside_) *end++ = 0;
  for (; end != beside_ + 3; end++) *end = end[-1] + 1;
}

void Pager::shiftBy(int32_t places) {
  target_ += places;
  base_ += places;
  position_ += places;
  raw_ += places;
  dragOrigin_ += places;
  dragStart_ += places;
  from_ += places;
}

void Pager::lineUp(int32_t page) {
  const int32_t place = nearestPlace();
  const int32_t next = place + (position_ < place ? -1 : 1);
  const int32_t stays = pageAt(place);
  int32_t other = shows(next) ? pageAt(next) : stays;
  if (page > std::min(stays, other) && page < std::max(stays, other)) other = stays;
  beside_[0] = stays;
  beside_[1] = other;
  beside_[2] = page;
  std::sort(beside_, beside_ + 3);
  sideBySide(std::unique(beside_, beside_ + 3));
  shiftBy(placeOf(stays) - place);
}

void Pager::beginDrag() {
  // A drag that catches the strip further from its target counts from the next page on its way.
  if (std::abs(target_ - position_) > 1) {
    const double next = target_ > position_ ? std::ceil(position_) : std::floor(position_);
    target_ = std::clamp(static_cast<int32_t>(next), 0, lastPlace());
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

float Pager::position() const {
  const double place = std::floor(position_);
  const int32_t before = pageAt(static_cast<int32_t>(place));
  const int32_t after = pageAt(static_cast<int32_t>(place) + 1);
  return static_cast<float>(before + (position_ - place) * (after - before));
}

int32_t Pager::pageBeside(int32_t places) const {
  const int32_t place = nearestPlace() + places;
  return place < 0 || place > lastPlace() ? -1 : pageAt(place);
}

float Pager::pageX(int32_t index) const {
  const double place = isLeftOut(index) ? position_ + count_ : placeOf(index);
  return static_cast<float>((rtl_ ? position_ - place : place - position_) * stride_);
}

void Pager::dragBy(float dx) {
  if (!dragging_ || stride_ <= 0) return;
  dragTravel_ = dx;
  const double forward = rtl_ ? 1 : -1;
  double raw = dragStart_ + forward * dx / stride_;
  if (base_ - 1 >= 0) raw = std::max(raw, static_cast<double>(base_ - 1));
  if (base_ + 1 <= lastPlace()) raw = std::min(raw, static_cast<double>(base_ + 1));
  raw_ = raw;
  position_ = shown(raw);
  lineUp(pageAt(base_));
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
  target = std::clamp(target, std::max(0, base_ - 1), std::min(lastPlace(), base_ + 1));
  while (target != base_ && std::abs(target - position_) >= kMaxSettleTravel) target += target > base_ ? -1 : 1;
  const bool inRange = position_ >= 0 && position_ <= lastPlace();
  const double velocity = inRange && stride_ > 0 ? forwardVelocity / stride_ : 0;
  const int32_t page = pageAt(target);
  lineUp(page);
  settleTo(placeOf(page), velocity, time);
}

void Pager::cancelDrag(double time) {
  if (!dragging_) return;
  dragging_ = false;
  settleTo(base_, 0, time);
}

bool Pager::isBesideTarget(int32_t page) const {
  return !isLeftOut(page) && std::abs(placeOf(page) - target_) <= 1;
}

void Pager::goTo(int32_t index, bool animated, double time) {
  const int32_t page = std::clamp(index, 0, std::max(0, count_ - 1));
  if (!animated) {
    restAt(page);
    return;
  }
  dragging_ = false;
  frozen_ = false;
  // A page beside the target is on the strip already. When it even shows, a target that does not show yet is left out.
  if (!isBesideTarget(page) || shows(placeOf(page))) lineUp(page);
  settleTo(placeOf(page), animating_ ? velocityAt(time) : 0, time);
}

void Pager::jumpToTarget() { restAt(index()); }

void Pager::restAt(int32_t page) {
  sideBySide(beside_);
  target_ = page;
  position_ = page;
  raw_ = page;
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
