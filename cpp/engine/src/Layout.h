#pragma once

#include "imagepreview/Engine.h"

namespace imagepreview {

// Contain fit centered in the viewport, with the zoom levels derived from it.
FitInfo computeFit(Size viewport, Size item, const Config& config);

// Keeps content of the given scale from showing a gap on an axis where it is larger than the viewport, and centers it where it is smaller.
Vec2 clampedTranslation(Vec2 translate, float scale, const Rect& fit, Size viewport);

}  // namespace imagepreview
