#include "imagepreview/ViewerCore.h"

#include <cmath>

namespace imagepreview {

namespace {

// The most an edge can be off through rounding, in points. React Native puts every edge on a whole pixel, and the fit rect does not.
constexpr double kRounding = 1;

// One axis of a rect.
struct Span {
  double start;
  double length;

  double end() const { return start + length; }
};

// One axis of a box: the part of React's layout that shows, where that starts on the page, and how many times larger it shows.
struct Axis {
  float start;
  float length;
  float place;
  float scale;
};

// Works out one axis for content that React laid out at frame and the engine at fit.
Axis axisOf(Span clip, Span fit, Span frame, bool rounded, double translate, double scale) {
  // An empty screen has an empty fit box, which shrinks the content to nothing.
  if (fit.length <= 0) {
    return Axis{static_cast<float>(frame.start), static_cast<float>(frame.length), static_cast<float>(translate), 0};
  }
  // Rounding moves an edge by the same at every scale, so at rest the content is exactly where React put it.
  const double startShift = rounded ? frame.start - fit.start : 0;
  const double endShift = rounded ? frame.end() - fit.end() : 0;
  const double stretch = (fit.length * scale + endShift - startShift) / frame.length;
  // The clip takes the same share of React's layout as of the fit box.
  const double start = clip.start / fit.length * frame.length;
  const double length = clip.length / fit.length * frame.length;
  return Axis{static_cast<float>(frame.start + start), static_cast<float>(length),
              static_cast<float>(translate + startShift + start * stretch), static_cast<float>(stretch)};
}

// Whether a layout only differs from the fit rect by rounding. More than that is a layout for another screen size.
bool isRounded(const Rect& frame, const Rect& fit) {
  const auto near = [](double a, double b) { return std::abs(a - b) <= kRounding; };
  return near(frame.x, fit.x) && near(frame.y, fit.y) && near(frame.x + frame.width, fit.x + fit.width) &&
         near(frame.y + frame.height, fit.y + fit.height);
}

// Whether React gave the content a place. React Native can hand out layouts with numbers that are not finite.
bool hasPlace(const Rect& r) { return std::isfinite(r.x) && std::isfinite(r.y) && isKnown(Size{r.width, r.height}); }

}  // namespace

ViewerCore::ViewerCore(Platform platform) : engine_(platform) {}

Engine& ViewerCore::engine() { return engine_; }

void ViewerCore::setViewport(Size size, Insets insets, bool rtl) {
  engine_.setLayoutDirection(rtl);
  engine_.setViewport(size, insets);
}

void ViewerCore::syncPages(int32_t itemCount, int32_t initialIndex, const MountedPage* pages, int32_t count) {
  pages_.assign(pages, pages + count);
  if (!hasItems_) engine_.setItems(itemCount, initialIndex);
  hasItems_ = true;
  for (const MountedPage& page : pages_) {
    engine_.setItemSize(page.index, page.content);
    engine_.setItemZoomable(page.index, page.zoomable != 0);
  }
}

const ShellFrame& ViewerCore::frame() {
  const Output& o = engine_.output();
  const PageTransform current = engine_.pageTransform(o.currentIndex);
  frame_ = ShellFrame{};
  frame_.currentIndex = o.currentIndex;
  frame_.pageCount = o.mountedCount;
  for (int32_t i = 0; i < o.mountedCount; i++) frame_.pages[i] = boxOf(o.pages[i]);
  frame_.backdropOpacity = o.backdropOpacity;
  frame_.chromeOpacity = o.chromeVisibility;
  frame_.contentOpacity = o.contentOpacity;
  frame_.pagerPosition = o.pagerPosition;
  frame_.scale = current.scale;
  frame_.translateX = current.translateX;
  frame_.translateY = current.translateY;
  frame_.dismissProgress = o.dismissProgress;
  frame_.transitionProgress = o.transitionProgress;
  frame_.transitionPhase = static_cast<int32_t>(o.transitionPhase);
  frame_.claim = static_cast<int32_t>(o.claim);
  frame_.needsFrame = o.needsFrame;
  return frame_;
}

Rect ViewerCore::contentFrame(int32_t index, const Rect& fit) const {
  for (const MountedPage& page : pages_) {
    if (page.index != index || !hasPlace(page.contentFrame)) continue;
    const Rect& r = page.contentFrame;
    if (isKnown(page.content)) return r;
    // Content without a size has no shape to keep, so an older layout is not scaled and shows around its middle.
    return Rect{r.x + (r.width - fit.width) / 2, r.y + (r.height - fit.height) / 2, fit.width, fit.height};
  }
  return fit;
}

PageBox ViewerCore::boxOf(const PageTransform& page) const {
  const Output& o = engine_.output();
  const Rect fit = engine_.fitInfo(page.index).fit;
  const Rect frame = contentFrame(page.index, fit);
  const bool rounded = isRounded(frame, fit);
  const bool clips = page.index == o.currentIndex && o.transitionPhase != TransitionPhase::None;
  const Rect clip = clips ? o.clipRect : Rect{0, 0, fit.width, fit.height};
  const Axis horizontal = axisOf(Span{clip.x, clip.width}, Span{fit.x, fit.width}, Span{frame.x, frame.width}, rounded,
                                 page.translateX, page.scale);
  const Axis vertical = axisOf(Span{clip.y, clip.height}, Span{fit.y, fit.height}, Span{frame.y, frame.height}, rounded,
                               page.translateY, page.scale);
  PageBox box{};
  box.index = page.index;
  box.pageX = engine_.pageX(page.index);
  box.bounds = Rect{horizontal.start, vertical.start, horizontal.length, vertical.length};
  box.x = horizontal.place;
  box.y = vertical.place;
  box.scaleX = horizontal.scale;
  box.scaleY = vertical.scale;
  if (clips && box.scaleX > 0) box.cornerRadius = o.cornerRadius / box.scaleX;
  box.clips = clips ? 1 : 0;
  return box;
}

}  // namespace imagepreview
