#include "Layout.h"

#include <algorithm>
#include <cmath>

namespace imagepreview {

namespace {

float clampAxis(float translate, float shown, float viewport) {
  if (shown <= viewport) return (viewport - shown) / 2;
  return std::clamp(translate, viewport - shown, 0.0f);
}

}  // namespace

bool isKnown(Size size) {
  const auto known = [](float side) { return std::isfinite(side) && side > 0; };
  return known(size.width) && known(size.height);
}

FitInfo computeFit(Size viewport, Size item, const Config& config) {
  const double vw = viewport.width;
  const double vh = viewport.height;
  if (!isKnown(viewport)) return FitInfo{Rect{0, 0, 0, 0}, 1, 1, 1};
  Rect fit{0, 0, viewport.width, viewport.height};
  if (isKnown(item)) {
    const double s = std::min(vw / item.width, vh / item.height);
    // The place comes from the rounded sides, so all sizes of one shape get the same rect.
    const float w = static_cast<float>(item.width * s);
    const float h = static_cast<float>(item.height * s);
    fit = Rect{static_cast<float>((vw - w) / 2), static_cast<float>((vh - h) / 2), w, h};
  }
  const double fill = std::max(vw / fit.width, vh / fit.height);
  const double maxScale = std::max(config.maxScaleFit, config.maxScaleFill * fill);
  const double doubleTap = fill >= config.doubleTapFillRatio ? fill : config.doubleTapScale;
  return FitInfo{fit, static_cast<float>(fill), static_cast<float>(maxScale), static_cast<float>(doubleTap)};
}

BoxChange changeOf(const Rect& from, const Rect& to, Shown before, double least) {
  const double wide = static_cast<double>(from.width) / to.width;
  const double high = static_cast<double>(from.height) / to.height;
  double ratio = std::max(least, before == Shown::Crop ? std::max(wide, high) : std::min(wide, high));
  // A box without an area says nothing about another one.
  if (before == Shown::OverPage || !std::isfinite(ratio) || ratio <= 0) ratio = 1;
  return BoxChange{ratio, (from.width - to.width * ratio) / 2, (from.height - to.height * ratio) / 2};
}

Vec2 clampedTranslation(Vec2 translate, float scale, const Rect& fit, Size viewport) {
  return Vec2{clampAxis(translate.x, fit.width * scale, viewport.width),
              clampAxis(translate.y, fit.height * scale, viewport.height)};
}

}  // namespace imagepreview
