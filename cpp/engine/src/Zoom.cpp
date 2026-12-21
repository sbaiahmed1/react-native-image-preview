#include "Zoom.h"

#include <algorithm>
#include <cmath>

#include "Layout.h"
#include "Physics.h"

namespace imagepreview {

namespace {

// Keeps an inverted rubber band finite when the shown value sits at the band's limit.
constexpr double kInverseLimit = 0.999;

double inverseRubber(double shown, double dimension, double constant) {
  if (dimension <= 0 || shown == 0) return 0;
  const double y = std::min(std::abs(shown), dimension * kInverseLimit);
  const double x = y * dimension / (constant * (dimension - y));
  return shown < 0 ? -x : x;
}

}  // namespace

void Zoom::configure(const Config& c) {
  response_ = c.zoomSpringResponse;
  rubberConstant_ = c.rubberBandConstant;
  rubberLimit_ = c.zoomRubberLimit;
  closeScale_ = c.pinchCloseScale;
  velocityWindow_ = c.velocityWindow;
}

void Zoom::setPage(int32_t page, const FitInfo& info, Size viewport) {
  page_ = page;
  info_ = info;
  viewport_ = viewport;
  resetToFit();
}

void Zoom::setLayout(const FitInfo& info, Size viewport) {
  info_ = info;
  viewport_ = viewport;
  if (atFit() && !animating() && !pinching_ && !panning_) {
    resetToFit();
    return;
  }
  const Vec2 t = clampedTranslation(translate(), scale(), info_.fit, viewport_);
  tx_ = t.x;
  ty_ = t.y;
}

void Zoom::resetToFit() {
  scale_ = 1;
  raw_ = 1;
  tx_ = info_.fit.x;
  ty_ = info_.fit.y;
  pinching_ = false;
  panning_ = false;
  stop();
  settleProgress0_ = 0;
  settleScale0_ = 1;
}

double Zoom::shownScale(double raw) const {
  const double hi = std::max(1.0, static_cast<double>(info_.maxScale));
  if (raw > hi) return hi * (1 + rubberBand(raw / hi - 1, rubberLimit_, rubberConstant_));
  if (raw < 1) return 1 + rubberBand(raw - 1, rubberLimit_, rubberConstant_);
  return raw;
}

double Zoom::rawFromShown(double shown) const {
  const double hi = std::max(1.0, static_cast<double>(info_.maxScale));
  if (shown > hi) return hi * (1 + inverseRubber(shown / hi - 1, rubberLimit_, rubberConstant_));
  if (shown < 1) return 1 + inverseRubber(shown - 1, rubberLimit_, rubberConstant_);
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
  if (shown > hi) return hi + inverseRubber(shown - hi, dimension, rubberConstant_);
  if (shown < lo) return lo + inverseRubber(shown - lo, dimension, rubberConstant_);
  return shown;
}

void Zoom::beginPinch(Vec2 centroid, float distance) {
  stop();
  pinching_ = true;
  panning_ = false;
  pinchStartRaw_ = rawFromShown(scale_);
  raw_ = pinchStartRaw_;
  pinchStartDistance_ = std::max(1.0f, distance);
  pinchContentPoint_ = Vec2{static_cast<float>((centroid.x - tx_) / scale_), static_cast<float>((centroid.y - ty_) / scale_)};
  historyHead_ = 0;
  historySize_ = 0;
}

void Zoom::pinchTo(Vec2 centroid, float distance, double time) {
  if (!pinching_) return;
  raw_ = std::max(1e-3, pinchStartRaw_ * std::max(1.0f, distance) / pinchStartDistance_);
  scale_ = shownScale(raw_);
  tx_ = centroid.x - pinchContentPoint_.x * scale_;
  ty_ = centroid.y - pinchContentPoint_.y * scale_;
  const bool increases = historySize_ == 0 || time > historyTime_[(historyHead_ + kHistory - 1) % kHistory];
  if (increases && std::isfinite(time)) {
    historyTime_[historyHead_] = time;
    historyRaw_[historyHead_] = raw_;
    historyHead_ = (historyHead_ + 1) % kHistory;
    historySize_ = std::min(historySize_ + 1, kHistory);
  }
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

void Zoom::beginPan(Vec2) {
  stop();
  pinching_ = false;
  panning_ = true;
  double loX, hiX, loY, hiY;
  bounds(scale_, loX, hiX, loY, hiY);
  panRawX_ = rawAxis(tx_, loX, hiX, viewport_.width);
  panRawY_ = rawAxis(ty_, loY, hiY, viewport_.height);
}

void Zoom::panBy(Vec2 delta) {
  if (!panning_) return;
  double loX, hiX, loY, hiY;
  bounds(scale_, loX, hiX, loY, hiY);
  tx_ = shownAxis(panRawX_ + delta.x, loX, hiX, viewport_.width);
  ty_ = shownAxis(panRawY_ + delta.y, loY, hiY, viewport_.height);
}

void Zoom::settle(Vec2 focus, double scaleVelocity, double time) {
  settleProgress0_ = closeProgress();
  settleScale0_ = scale_;
  pinching_ = false;
  panning_ = false;
  const double target = std::clamp(scale_, 1.0, std::max(1.0, static_cast<double>(info_.maxScale)));
  const double px = (focus.x - tx_) / scale_;
  const double py = (focus.y - ty_) / scale_;
  const Vec2 t = clampedTranslation(
      Vec2{static_cast<float>(focus.x - px * target), static_cast<float>(focus.y - py * target)},
      static_cast<float>(target), info_.fit, viewport_);
  const double v = target == scale_ ? 0 : scaleVelocity;
  startSprings(target, t.x, t.y, v, -px * v, -py * v, time);
}

void Zoom::animateTo(float scale, Vec2 focus, double time) {
  stop();
  pinching_ = false;
  panning_ = false;
  settleProgress0_ = 0;
  settleScale0_ = scale_;
  const double px = (focus.x - tx_) / scale_;
  const double py = (focus.y - ty_) / scale_;
  const Vec2 t = clampedTranslation(Vec2{static_cast<float>(focus.x - px * scale), static_cast<float>(focus.y - py * scale)},
                                    scale, info_.fit, viewport_);
  startSprings(scale, t.x, t.y, 0, 0, 0, time);
}

void Zoom::startSprings(double scale, double tx, double ty, double scaleVelocity, double txVelocity,
                        double tyVelocity, double time) {
  scaleSpring_ = Spring{true, scale_, scale, scaleVelocity, time};
  xSpring_ = Spring{true, tx_, tx, txVelocity, time};
  ySpring_ = Spring{true, ty_, ty, tyVelocity, time};
}

void Zoom::stop() {
  scaleSpring_.active = false;
  xSpring_.active = false;
  ySpring_.active = false;
}

bool Zoom::stepSpring(Spring& s, double& value, double time, double threshold) const {
  if (!s.active) return true;
  const double t = std::max(0.0, time - s.t0);
  const double x0 = s.from - s.target;
  if (springAmplitude(x0, s.v0, t, response_, 1) < threshold) {
    value = s.target;
    s.active = false;
    return true;
  }
  value = s.target + springValue(x0, s.v0, t, response_, 1);
  return false;
}

bool Zoom::step(double time) {
  if (!animating()) return false;
  const bool s = stepSpring(scaleSpring_, scale_, time, kSettleUnit);
  const bool x = stepSpring(xSpring_, tx_, time, kSettlePosition);
  const bool y = stepSpring(ySpring_, ty_, time, kSettlePosition);
  raw_ = scale_;
  return s && x && y;
}

bool Zoom::atFit() const { return std::abs(scale_ - 1) < 0.01; }

bool Zoom::animating() const { return scaleSpring_.active || xSpring_.active || ySpring_.active; }

float Zoom::closeProgress() const {
  const double span = 1 - closeScale_;
  if (span <= 0) return 0;
  if ((pinching_ || panning_) && raw_ < 1) return static_cast<float>(std::clamp((1 - raw_) / span, 0.0, 1.0));
  if (animating() && scale_ < 1 && settleScale0_ < 1) {
    return static_cast<float>(settleProgress0_ * std::clamp((1 - scale_) / (1 - settleScale0_), 0.0, 1.0));
  }
  return 0;
}

}  // namespace imagepreview
