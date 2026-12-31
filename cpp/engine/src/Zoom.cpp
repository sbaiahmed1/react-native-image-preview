#include "Zoom.h"

#include <algorithm>
#include <cmath>

#include "Layout.h"
#include "Physics.h"

namespace imagepreview {

namespace {

// Scales this close to 1 count as fit.
constexpr double kFitTolerance = 0.01;
// The scale has to be this far beyond a limit to pass it. Rounding alone moves it by less.
constexpr double kPastLimit = 0.001;
// It has to come back inside by this share of the limit to pass it again. Fingers that tremble move it by less.
constexpr double kBackInside = 0.02;

}  // namespace

void Zoom::configure(const Config& c) {
  response_ = c.zoomSpringResponse;
  rubberConstant_ = c.rubberBandConstant;
  rubberLimit_ = c.zoomRubberLimit;
  closeScale_ = c.pinchCloseScale;
  velocityWindow_ = c.velocityWindow;
  decelerationRate_ = c.decelerationRate;
  nearFitSnap_ = c.nearFitSnap;
}

void Zoom::setPage(int32_t page, const FitInfo& info, Size viewport) {
  page_ = page;
  info_ = info;
  viewport_ = viewport;
  resetToFit();
}

bool Zoom::setLayout(const FitInfo& info, Size viewport, float pushed) {
  const Rect a = info_.fit;
  const Rect b = info.fit;
  const bool sameFit = a.x == b.x && a.y == b.y && a.width == b.width && a.height == b.height;
  if (sameFit && info.maxScale == info_.maxScale && viewport.width == viewport_.width &&
      viewport.height == viewport_.height) {
    return false;
  }
  jumpToTarget();
  double loX, hiX, loY, hiY;
  bounds(scale_, loX, hiX, loY, hiY);
  const bool pushesHigh = pushed > 0 && tx_ >= hiX - kSettlePosition;
  const bool pushesLow = pushed < 0 && tx_ <= loX + kSettlePosition;
  // The picture sits in the middle of the old box, at this share of its new size.
  const double inner = b.width > 0 && b.height > 0 ? std::min(a.width / b.width, a.height / b.height) : 1;
  const double px = (viewport_.width / 2 - tx_) / scale_ - (a.width - b.width * inner) / 2;
  const double py = (viewport_.height / 2 - ty_) / scale_ - (a.height - b.height * inner) / 2;
  info_ = info;
  viewport_ = viewport;
  pinching_ = false;
  panning_ = false;
  scale_ = std::clamp(scale_, 1.0, std::max(1.0, static_cast<double>(info_.maxScale)));
  raw_ = scale_;
  if (atFit() || a.width <= 0 || b.width <= 0) {
    resetToFit();
    return true;
  }
  const Vec2 t = clampedTranslation(Vec2{static_cast<float>(viewport_.width / 2 - px / inner * scale_),
                                         static_cast<float>(viewport_.height / 2 - py / inner * scale_)},
                                    scale(), info_.fit, viewport_);
  bounds(scale_, loX, hiX, loY, hiY);
  tx_ = pushesHigh ? hiX : pushesLow ? loX : t.x;
  ty_ = t.y;
  return true;
}

bool Zoom::reshape(const FitInfo& info, Shown before, double time) {
  if (info.fit.width == info_.fit.width && info.fit.height == info_.fit.height) return false;
  // An animation that waits for its first frame still does.
  if (animating()) time = std::max(time, xSpring_.t0);
  const bool glides = xSpring_.mode == Motion::Mode::Decay || ySpring_.mode == Motion::Mode::Decay;
  const auto end = [](const Motion& m, double value) { return m.mode == Motion::Mode::Spring ? m.target : value; };
  const double scale = end(scaleSpring_, scale_);
  // The change takes no photo below fit, where the backdrop fades, except on its way to a larger size.
  const BoxChange change = changeOf(info_.fit, info.fit, before, 1 / std::max({1.0, scale_, scale}));
  const double x = end(xSpring_, tx_) + change.x * scale;
  const double y = end(ySpring_, ty_) + change.y * scale;
  const double speed = speedOf(scaleSpring_, time);
  const double speedX = speedOf(xSpring_, time) + change.x * speed;
  const double speedY = speedOf(ySpring_, time) + change.y * speed;
  const double goal = scale * change.ratio;
  const double most = std::max(1.0, static_cast<double>(info.maxScale));
  const double target = staysZoomed() && goal - 1 >= nearFitSnap_ ? std::min(goal, most) : 1;
  info_ = info;
  tx_ += change.x * scale_;
  ty_ += change.y * scale_;
  scale_ *= change.ratio;
  // A scale that the new limit cuts is cut around the middle of the screen.
  const double cut = target / goal;
  const Vec2 middle{viewport_.width / 2, viewport_.height / 2};
  const Vec2 to{static_cast<float>(middle.x + (x - middle.x) * cut), static_cast<float>(middle.y + (y - middle.y) * cut)};
  const Vec2 place = clampedTranslation(to, static_cast<float>(target), info_.fit, viewport_);
  startSprings(target, place.x, place.y, speed * change.ratio, speedX, speedY, time);
  if (glides) {
    double loX, hiX, loY, hiY;
    bounds(target, loX, hiX, loY, hiY);
    startAxis(xSpring_, tx_, speedX, loX, hiX, time);
    startAxis(ySpring_, ty_, speedY, loY, hiY, time);
  }
  if (remainingDistance(time) < kSettlePosition) land();
  return true;
}

void Zoom::jumpToTarget() {
  const double k = 1000 * std::log(std::clamp(decelerationRate_, 1e-6, 0.999999));
  auto land = [k](Motion& m, double& value) {
    if (m.mode == Motion::Mode::Spring) value = m.target;
    if (m.mode == Motion::Mode::Decay) value = std::clamp(m.from - m.v0 / k, m.lo, m.hi);
    m.mode = Motion::Mode::Idle;
  };
  land(scaleSpring_, scale_);
  land(xSpring_, tx_);
  land(ySpring_, ty_);
  raw_ = scale_;
}

void Zoom::resetToFit() {
  scale_ = 1;
  raw_ = 1;
  tx_ = info_.fit.x;
  ty_ = info_.fit.y;
  pinching_ = false;
  panning_ = false;
  stop();
}

double Zoom::shownScale(double raw) const {
  const double hi = std::max(1.0, static_cast<double>(info_.maxScale));
  if (raw > hi) return hi * (1 + rubberBand(raw / hi - 1, rubberLimit_, rubberConstant_));
  if (raw < 1) return 1 + rubberBand(raw - 1, rubberLimit_, rubberConstant_);
  return raw;
}

double Zoom::rawFromShown(double shown) const {
  const double hi = std::max(1.0, static_cast<double>(info_.maxScale));
  if (shown > hi) return hi * (1 + inverseRubberBand(shown / hi - 1, rubberLimit_, rubberConstant_));
  if (shown < 1) return 1 + inverseRubberBand(shown - 1, rubberLimit_, rubberConstant_);
  return shown;
}

void Zoom::bounds(double scale, double& loX, double& hiX, double& loY, double& hiY) const {
  const double w = info_.fit.width * scale;
  const double h = info_.fit.height * scale;
  if (w <= viewport_.width) {
    loX = hiX = (viewport_.width - w) / 2;
  } else {
    loX = viewport_.width - w;
    hiX = 0;
  }
  if (h <= viewport_.height) {
    loY = hiY = (viewport_.height - h) / 2;
  } else {
    loY = viewport_.height - h;
    hiY = 0;
  }
}

double Zoom::shownAxis(double raw, double lo, double hi, double dimension) const {
  if (raw > hi) return hi + rubberBand(raw - hi, dimension, rubberConstant_);
  if (raw < lo) return lo + rubberBand(raw - lo, dimension, rubberConstant_);
  return raw;
}

double Zoom::rawAxis(double shown, double lo, double hi, double dimension) const {
  if (shown > hi) return hi + inverseRubberBand(shown - hi, dimension, rubberConstant_);
  if (shown < lo) return lo + inverseRubberBand(shown - lo, dimension, rubberConstant_);
  return shown;
}

void Zoom::beginPinch(Vec2 centroid, float distance, bool closes) {
  stop();
  pinchStartRaw_ = rawFromShown(scale_);
  // A pinch that begins again at the scale it had keeps its speed.
  if (!pinching_ || std::abs(pinchStartRaw_ - raw_) > kPastLimit) historySize_ = 0;
  pinching_ = true;
  closes_ = closes;
  panning_ = false;
  raw_ = pinchStartRaw_;
  passedLimit_ = pastLimit();
  pinchStartDistance_ = std::max(1.0f, distance);
  const double x = (centroid.x - tx_) / scale_;
  const double y = (centroid.y - ty_) / scale_;
  pinchX_ = std::clamp(x, 0.0, static_cast<double>(info_.fit.width));
  pinchY_ = std::clamp(y, 0.0, static_cast<double>(info_.fit.height));
  pinchGapX_ = (x - pinchX_) * scale_;
  pinchGapY_ = (y - pinchY_) * scale_;
}

bool Zoom::pinchTo(Vec2 centroid, float distance, double time) {
  if (!pinching_) return false;
  const double depth = closeDepth();
  const double progress = std::min(closeLimit_, depth);
  raw_ = std::max(1e-3, pinchStartRaw_ * std::max(1.0f, distance) / pinchStartDistance_);
  scale_ = shownScale(raw_);
  // A pinch that starts on a photo below fit that did not fade catches up as the fingers move.
  closeLimit_ = closes_ ? progress + std::abs(closeDepth() - depth) : progress;
  const int32_t past = pastLimit();
  const bool passes = past != 0 && past != passedLimit_;
  const bool back = passedLimit_ < 0 ? raw_ >= 1 + kBackInside : raw_ <= info_.maxScale * (1 - kBackInside);
  if (past != 0 || back) passedLimit_ = past;
  double loX, hiX, loY, hiY;
  bounds(scale_, loX, hiX, loY, hiY);
  const double reachX = rubberBandReach(viewport_.width);
  const double reachY = rubberBandReach(viewport_.height);
  // Content this far out is off screen, and the pan that follows can hold it no further.
  tx_ = std::clamp(centroid.x - pinchGapX_ - pinchX_ * scale_, loX - reachX, hiX + reachX);
  ty_ = std::clamp(centroid.y - pinchGapY_ - pinchY_ * scale_, loY - reachY, hiY + reachY);
  const bool increases = historySize_ == 0 || time > historyTime_[(historyHead_ + kHistory - 1) % kHistory];
  if (increases && std::isfinite(time)) {
    historyTime_[historyHead_] = time;
    historyRaw_[historyHead_] = raw_;
    historyHead_ = (historyHead_ + 1) % kHistory;
    historySize_ = std::min(historySize_ + 1, kHistory);
  }
  return passes;
}

int32_t Zoom::pastLimit() const {
  if (raw_ < 1 - kPastLimit) return -1;
  return raw_ > info_.maxScale + kPastLimit ? 1 : 0;
}

double Zoom::rawScaleVelocity(double time) const {
  double n = 0;
  double st = 0;
  double sr = 0;
  for (int32_t i = 0; i < historySize_; i++) {
    const int32_t k = (historyHead_ + kHistory - 1 - i) % kHistory;
    if (historyTime_[k] < time - velocityWindow_) break;
    n += 1;
    st += historyTime_[k];
    sr += historyRaw_[k];
  }
  if (n < 2) return 0;
  const double mt = st / n;
  const double mr = sr / n;
  double stt = 0;
  double str = 0;
  for (int32_t i = 0; i < static_cast<int32_t>(n); i++) {
    const int32_t k = (historyHead_ + kHistory - 1 - i) % kHistory;
    stt += (historyTime_[k] - mt) * (historyTime_[k] - mt);
    str += (historyTime_[k] - mt) * (historyRaw_[k] - mr);
  }
  return stt < 1e-12 ? 0 : str / stt;
}

void Zoom::beginPan(PagerSides sides, bool afterPinch) {
  double loX, hiX, loY, hiY;
  bounds(scale_, loX, hiX, loY, hiY);
  const double past = tx_ > hiX ? tx_ - hiX : tx_ < loX ? tx_ - loX : 0;
  const bool onPagerSide = (past > 0 && sides.positive) || (past < 0 && sides.negative);
  bandedSide_ = !afterPinch ? 0 : past > 0 ? 1 : past < 0 ? -1 : 0;
  heldPast_ = !afterPinch && onPagerSide ? past : 0;
  rebasePan(0, sides);
}

void Zoom::rebasePan(float carriedExcess, PagerSides sides) {
  stop();
  pinching_ = false;
  panning_ = true;
  double loX, hiX, loY, hiY;
  bounds(scale_, loX, hiX, loY, hiY);
  const bool toPager = carriedExcess > 0 ? sides.positive : sides.negative;
  const double shownX = toPager ? tx_ : tx_ + carriedExcess;
  panRawX_ = heldPast_ != 0 ? shownX : rawAxis(shownX, loX, hiX, viewport_.width);
  if (toPager) panRawX_ += carriedExcess;
  panRawY_ = rawAxis(ty_, loY, hiY, viewport_.height);
}

float Zoom::panBy(Vec2 delta, PagerSides sides) {
  if (!panning_) return 0;
  double loX, hiX, loY, hiY;
  bounds(scale_, loX, hiX, loY, hiY);
  const double rawX = panRawX_ + delta.x;
  const bool cameBack = bandedSide_ > 0 ? rawX <= hiX : rawX >= loX;
  if (cameBack) bandedSide_ = 0;
  // Content held past an edge only comes back.
  if (heldPast_ > 0) heldPast_ = std::clamp(rawX - hiX, 0.0, heldPast_);
  if (heldPast_ < 0) heldPast_ = std::clamp(rawX - loX, heldPast_, 0.0);
  const double high = hiX + std::max(0.0, heldPast_);
  const double low = loX + std::min(0.0, heldPast_);
  float excess = 0;
  if (rawX > high && sides.positive && bandedSide_ <= 0) {
    tx_ = high;
    excess = static_cast<float>(rawX - high);
  } else if (rawX < low && sides.negative && bandedSide_ >= 0) {
    tx_ = low;
    excess = static_cast<float>(rawX - low);
  } else if (heldPast_ != 0) {
    tx_ = std::clamp(rawX, low, high);
  } else {
    tx_ = shownAxis(rawX, loX, hiX, viewport_.width);
    // A page that turns up on this side later does not take the pull over.
    bandedSide_ = rawX > hiX ? 1 : rawX < loX ? -1 : 0;
  }
  ty_ = shownAxis(panRawY_ + delta.y, loY, hiY, viewport_.height);
  return excess;
}

bool Zoom::beganAtEdge(float direction, PagerSides sides) const {
  double loX, hiX, loY, hiY;
  bounds(scale_, loX, hiX, loY, hiY);
  if (direction > 0) return sides.positive && bandedSide_ <= 0 && panRawX_ >= hiX - kSettlePosition;
  return sides.negative && bandedSide_ >= 0 && panRawX_ <= loX + kSettlePosition;
}

void Zoom::endPan(Vec2 velocity, bool handedOff, Vec2 focus, double time) {
  panning_ = false;
  heldPast_ = 0;
  const double hi = std::max(1.0, static_cast<double>(info_.maxScale));
  if (scale_ < 1 || scale_ > hi || nearFit()) {
    settle(focus, 0, time);
    return;
  }
  stop();
  double loX, hiX, loY, hiY;
  bounds(scale_, loX, hiX, loY, hiY);
  startAxis(xSpring_, tx_, handedOff ? 0 : velocity.x, loX, hiX, time);
  startAxis(ySpring_, ty_, velocity.y, loY, hiY, time);
}

void Zoom::startAxis(Motion& m, double value, double velocity, double lo, double hi, double time) const {
  m = Motion{};
  if (value > hi || value < lo) {
    m = Motion{Motion::Mode::Spring, value, std::clamp(value, lo, hi), velocity, time, lo, hi};
  } else if (hi > lo && velocity != 0) {
    m = Motion{Motion::Mode::Decay, value, value, velocity, time, lo, hi};
  }
}

void Zoom::settle(Vec2 focus, double scaleVelocity, double time) {
  pinching_ = false;
  panning_ = false;
  double target = std::clamp(scale_, 1.0, std::max(1.0, static_cast<double>(info_.maxScale)));
  if (target - 1 < nearFitSnap_) target = 1;
  const double px = (focus.x - tx_) / scale_;
  const double py = (focus.y - ty_) / scale_;
  const Vec2 t = clampedTranslation(
      Vec2{static_cast<float>(focus.x - px * target), static_cast<float>(focus.y - py * target)},
      static_cast<float>(target), info_.fit, viewport_);
  const double v = target == scale_ ? 0 : scaleVelocity;
  startSprings(target, t.x, t.y, v, -px * v, -py * v, time);
}

bool Zoom::nearFit() const { return scale_ != 1 && std::abs(scale_ - 1) < nearFitSnap_; }

bool Zoom::outOfBounds() const {
  const double hi = std::max(1.0, static_cast<double>(info_.maxScale));
  if (scale_ < 1 || scale_ > hi) return true;
  double loX, hiX, loY, hiY;
  bounds(scale_, loX, hiX, loY, hiY);
  const double e = kSettlePosition;
  return tx_ < loX - e || tx_ > hiX + e || ty_ < loY - e || ty_ > hiY + e;
}

bool Zoom::settleIfNeeded(Vec2 focus, double time) {
  if (animating() || pinching_ || panning_ || !(outOfBounds() || nearFit())) return false;
  settle(focus, 0, time);
  return true;
}

void Zoom::animateTo(float scale, Vec2 focus, double time) {
  stop();
  pinching_ = false;
  panning_ = false;
  const double px = (focus.x - tx_) / scale_;
  const double py = (focus.y - ty_) / scale_;
  const Vec2 t = clampedTranslation(Vec2{static_cast<float>(focus.x - px * scale), static_cast<float>(focus.y - py * scale)},
                                    scale, info_.fit, viewport_);
  startSprings(scale, t.x, t.y, 0, 0, 0, time);
}

void Zoom::startSprings(double scale, double tx, double ty, double scaleVelocity, double txVelocity,
                        double tyVelocity, double time) {
  using Mode = Motion::Mode;
  scaleSpring_ = Motion{Mode::Spring, scale_, scale, scaleVelocity, time, 0, 0};
  xSpring_ = Motion{Mode::Spring, tx_, tx, txVelocity, time, 0, 0};
  ySpring_ = Motion{Mode::Spring, ty_, ty, tyVelocity, time, 0, 0};
}

void Zoom::zoomAround(float scale, Vec2 focus) {
  stop();
  pinching_ = false;
  panning_ = false;
  const double px = (focus.x - tx_) / scale_;
  const double py = (focus.y - ty_) / scale_;
  scale_ = std::clamp(static_cast<double>(scale), 1.0, std::max(1.0, static_cast<double>(info_.maxScale)));
  raw_ = scale_;
  const Vec2 t = clampedTranslation(Vec2{static_cast<float>(focus.x - px * scale_), static_cast<float>(focus.y - py * scale_)},
                                    this->scale(), info_.fit, viewport_);
  tx_ = t.x;
  ty_ = t.y;
}

void Zoom::scrollBy(Vec2 delta) {
  stop();
  const Vec2 t = clampedTranslation(Vec2{static_cast<float>(tx_ + delta.x), static_cast<float>(ty_ + delta.y)}, scale(),
                                    info_.fit, viewport_);
  tx_ = t.x;
  ty_ = t.y;
}

float Zoom::targetScale() const {
  return static_cast<float>(scaleSpring_.mode == Motion::Mode::Spring ? scaleSpring_.target : scale_);
}

void Zoom::stop() {
  scaleSpring_.mode = Motion::Mode::Idle;
  xSpring_.mode = Motion::Mode::Idle;
  ySpring_.mode = Motion::Mode::Idle;
}

void Zoom::land() {
  auto end = [](Motion& m, double& value) {
    if (m.mode == Motion::Mode::Spring) value = m.target;
    m.mode = Motion::Mode::Idle;
  };
  end(scaleSpring_, scale_);
  end(xSpring_, tx_);
  end(ySpring_, ty_);
  raw_ = scale_;
}

double Zoom::motionLeft(const Motion& m, double time) const {
  const double t = std::max(0.0, time - m.t0);
  if (m.mode == Motion::Mode::Spring) return springAmplitude(m.from - m.target, m.v0, t, response_, 1);
  if (m.mode != Motion::Mode::Decay) return 0;
  const double k = 1000 * std::log(std::clamp(decelerationRate_, 1e-6, 0.999999));
  return std::abs(decayVelocity(m.v0, decelerationRate_, t) / k);
}

float Zoom::remainingDistance(double time) const {
  const double scale = motionLeft(scaleSpring_, time);
  const double x = motionLeft(xSpring_, time) + scale * info_.fit.width;
  const double y = motionLeft(ySpring_, time) + scale * info_.fit.height;
  return static_cast<float>(std::max(x, y));
}

double Zoom::speedOf(const Motion& m, double time) const {
  const double t = std::max(0.0, time - m.t0);
  if (m.mode == Motion::Mode::Spring) return springVelocity(m.from - m.target, m.v0, t, response_, 1);
  return m.mode == Motion::Mode::Decay ? decayVelocity(m.v0, decelerationRate_, t) : 0;
}

bool Zoom::stepMotion(Motion& m, double& value, double time, double threshold) const {
  m.t0 = std::min(m.t0, time);
  const double t = time - m.t0;
  if (m.mode == Motion::Mode::Decay) {
    const double k = 1000 * std::log(std::clamp(decelerationRate_, 1e-6, 0.999999));
    const double position = m.from + decayOffset(m.v0, decelerationRate_, t);
    if (position > m.hi || position < m.lo) {
      const double bound = position > m.hi ? m.hi : m.lo;
      const double hit = std::log(std::max(1e-9, 1 + (bound - m.from) * k / m.v0)) / k;
      m = Motion{Motion::Mode::Spring, bound, bound, decayVelocity(m.v0, decelerationRate_, hit), m.t0 + hit, m.lo, m.hi};
      return stepMotion(m, value, time, threshold);
    }
    if (std::abs(decayVelocity(m.v0, decelerationRate_, t) / k) < threshold) {
      value = std::clamp(m.from - m.v0 / k, m.lo, m.hi);
      m.mode = Motion::Mode::Idle;
      return true;
    }
    value = position;
    return false;
  }
  if (m.mode != Motion::Mode::Spring) return true;
  const double x0 = m.from - m.target;
  if (springAmplitude(x0, m.v0, t, response_, 1) < threshold) {
    value = m.target;
    m.mode = Motion::Mode::Idle;
    return true;
  }
  value = m.target + springValue(x0, m.v0, t, response_, 1);
  return false;
}

bool Zoom::step(double time) {
  if (!animating()) return false;
  const bool s = !scaleSpring_.active() || stepMotion(scaleSpring_, scale_, time, kSettleUnit);
  const bool x = !xSpring_.active() || stepMotion(xSpring_, tx_, time, kSettlePosition);
  const bool y = !ySpring_.active() || stepMotion(ySpring_, ty_, time, kSettlePosition);
  raw_ = scale_;
  return s && x && y;
}

bool Zoom::atFit() const { return std::abs(scale_ - 1) < kFitTolerance; }

bool Zoom::staysZoomed() const { return targetScale() - 1 >= kFitTolerance; }

bool Zoom::animating() const { return scaleSpring_.active() || xSpring_.active() || ySpring_.active(); }

bool Zoom::springing() const {
  using Mode = Motion::Mode;
  return scaleSpring_.mode == Mode::Spring || xSpring_.mode == Mode::Spring || ySpring_.mode == Mode::Spring;
}

double Zoom::closeDepth() const {
  const double span = 1 - closeScale_;
  return span > 0 ? std::clamp((1 - rawFromShown(scale_)) / span, 0.0, 1.0) : 0;
}

float Zoom::closeProgress() const { return static_cast<float>(std::min(closeLimit_, closeDepth())); }

}  // namespace imagepreview
