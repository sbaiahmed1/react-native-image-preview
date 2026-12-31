#pragma once

#include "imagepreview/Engine.h"

namespace imagepreview {

// Contain fit centered in the viewport, with the zoom levels derived from it.
FitInfo computeFit(Size viewport, Size item, const Config& config);

// What a new fit box does to a photo when what a person sees of it stays where it is. The photo is ratio times as large around the same middle, so its corner moves by x and y times the scale it had.
struct BoxChange {
  double ratio;
  double x;
  double y;
};

// The change from one fit box to another, with a ratio that is not below least.
BoxChange changeOf(const Rect& from, const Rect& to, Shown before, double least = 0);

// Keeps content of the given scale from showing a gap on an axis where it is larger than the viewport, and centers it where it is smaller.
Vec2 clampedTranslation(Vec2 translate, float scale, const Rect& fit, Size viewport);

}  // namespace imagepreview
