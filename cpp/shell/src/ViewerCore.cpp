#include "imagepreview/ViewerCore.h"

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <utility>

namespace imagepreview {

namespace {

// The most an edge can be off through rounding, in points. React Native puts every edge on a whole pixel, and the fit rect does not.
constexpr double kRounding = 1;
// Shapes count as the same up to this factor, because a small thumbnail is rounded to whole pixels.
constexpr double kSameShape = 1.01;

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

Size sidesOf(const Rect& r) { return Size{r.width, r.height}; }

// The size of a page. An index outside the list has no size, so its fit rect is the whole page.
Size pageSizeOf(const Engine& engine) { return sidesOf(engine.fitInfo(-1).fit); }

// Whether React gave the content a place. React Native can hand out layouts with numbers that are not finite.
bool hasPlace(const Rect& r) { return std::isfinite(r.x) && std::isfinite(r.y) && isKnown(sidesOf(r)); }

// Whether React gave the photo a size.
bool hasOwnSize(const MountedPage& page) { return page.fillsPage == 0 && isKnown(page.content); }

// What two rects share, without an area when that is nothing.
Rect overlap(const Rect& a, const Rect& b) {
  const float x = std::max(a.x, b.x);
  const float y = std::max(a.y, b.y);
  return Rect{x, y, std::min(a.x + a.width, b.x + b.width) - x, std::min(a.y + a.height, b.y + b.height) - y};
}

// How many pictures of its thumbnail fit into a photo side by side and one above the other.
struct Pictures {
  double across;
  double down;

  // Whether the picture is only a crop of the photo.
  bool isCrop() const { return across > 1 || down > 1; }
};

// The picture is all of the photo when the shapes are the same, and otherwise the largest crop of its shape. So one of the two is 1.
Pictures picturesIn(Size photo, Size picture) {
  if (!isKnown(photo) || !isKnown(picture)) return Pictures{1, 1};
  // How many times as wide as the picture the photo is at the same height.
  const double wider = static_cast<double>(photo.width) / photo.height * picture.height / picture.width;
  if (std::max(wider, 1 / wider) <= kSameShape) return Pictures{1, 1};
  return Pictures{std::max(1.0, wider), std::max(1.0, 1 / wider)};
}

// A rect of this size around the middle of another one.
Rect centeredOn(const Rect& r, double width, double height) {
  return Rect{static_cast<float>(r.x + (r.width - width) / 2), static_cast<float>(r.y + (r.height - height) / 2),
              static_cast<float>(width), static_cast<float>(height)};
}

}  // namespace

ViewerCore::ViewerCore(Platform platform) : engine_(platform) {}

Engine& ViewerCore::engine() { return engine_; }

void ViewerCore::setViewport(Size size, Insets insets, bool rtl) {
  engine_.setLayoutDirection(rtl);
  engine_.setViewport(size, insets);
}

void ViewerCore::syncPages(const Commit& commit, const MountedPage* pages, int32_t count, double time) {
  const std::vector<Page> before = std::exchange(pages_, std::vector<Page>());
  for (int32_t i = 0; i < count; i++) {
    const Page* old = pageOf(before, pages[i].id);
    Page page{pages[i], Size{0, 0}, Size{0, 0}, false};
    if (old != nullptr) page = Page{pages[i], old->picture, old->found, old->drawn};
    pages_.push_back(page);
  }
  const int32_t lastRevision = std::exchange(revision_, commit.revision);
  const bool isNew = commit.revision != lastRevision;
  const bool hadItems = itemCount_ > 0;
  // In a commit with the same list a missing page says nothing about its photo.
  const bool startsOver = isNew && commit.listRevision > lastRevision && takeList(commit, before);
  for (const Page& page : pages_) {
    // The engine can still have the size of another photo at this index when it starts over.
    tellSize(page, startsOver ? nullptr : pageOf(before, page.id));
    engine_.setItemZoomable(page.index, page.zoomable != 0);
  }
  // A list that was empty starts at the photo of the jump.
  if (isNew && hadItems && commit.jumpRevision > lastRevision) {
    engine_.command(commit.jumpAnimated != 0 ? Command::GoTo : Command::JumpTo, commit.focusIndex, time);
  }
}

bool ViewerCore::takeList(const Commit& commit, const std::vector<Page>& before) {
  const int32_t current = engine_.output().currentIndex;
  // The current page tells where its photo is now. When it was not mounted, the nearest page that stayed does.
  const Page* guide = nullptr;
  for (const Page& page : before) {
    if (page.index != current && pageOf(pages_, page.id) == nullptr) continue;
    if (guide == nullptr || std::abs(page.index - current) < std::abs(guide->index - current)) guide = &page;
  }
  const Page* now = guide != nullptr ? pageOf(pages_, guide->id) : nullptr;
  bool replaced = now == nullptr;
  const int32_t index = replaced ? commit.focusIndex : current + now->index - guide->index;
  // The strip can only go on when the other photos on screen are still in the same place beside the current one.
  for (const Page& page : before) {
    if (page.index == current || !shows(page.index)) continue;
    const Page* other = pageOf(pages_, page.id);
    if (other == nullptr || other->index - index != page.index - current) replaced = true;
  }
  // A drag that runs starts over from where it shows when the engine gets a list, so it only gets one that differs.
  if (replaced || index != current || commit.itemCount != itemCount_) {
    engine_.setItems(commit.itemCount, index, replaced);
  }
  itemCount_ = commit.itemCount;
  return replaced;
}

void ViewerCore::openFrom(const Thumbnail& thumbnail, double time) { engine_.openFrom(takeThumbnail(thumbnail), time); }

void ViewerCore::setCloseTarget(const Thumbnail* thumbnail) {
  // At any other time the picture would only change the shape of the photo.
  if (!engine_.closePending()) return;
  closeThumbnail_ = thumbnail != nullptr ? *thumbnail : Thumbnail{};
  const TriggerRect target = takeThumbnail(closeThumbnail_);
  engine_.setCloseTarget(&target);
}

TriggerRect ViewerCore::takeThumbnail(const Thumbnail& thumbnail) {
  const Rect& picture = thumbnail.picture;
  const Rect shows = overlap(picture, thumbnail.visible);
  const bool counts = hasPlace(picture) && hasPlace(thumbnail.visible) && hasPlace(shows);
  if (!counts || !std::isfinite(thumbnail.cornerRadius)) return TriggerRect{};
  setPicture(engine_.output().currentIndex, sidesOf(picture));
  return photoAround(thumbnail);
}

TriggerRect ViewerCore::photoAround(const Thumbnail& thumbnail) const {
  const Rect& picture = thumbnail.picture;
  const Pictures n = picturesIn(sidesOf(engine_.fitInfo(engine_.output().currentIndex).fit), sidesOf(picture));
  const Rect photo = centeredOn(picture, picture.width * n.across, picture.height * n.down);
  // Around a crop the view could show parts of the photo that the thumbnail does not have. Around a whole photo there is nothing, and the view keeps its round corners.
  const Rect clip = n.isCrop() ? overlap(picture, thumbnail.visible) : thumbnail.visible;
  return TriggerRect{photo, clip, thumbnail.cornerRadius};
}

void ViewerCore::setPicture(int32_t index, Size picture) {
  for (Page& page : pages_) {
    if (page.index != index) continue;
    const Page before = page;
    page.picture = picture;
    tellSize(page, &before);
  }
}

void ViewerCore::setDrawn(int32_t index, Size image) {
  for (Page& page : pages_) {
    if (page.index != index) continue;
    const Page before = page;
    if (isKnown(image)) page.found = image;
    page.drawn = true;
    tellSize(page, &before);
  }
}

bool ViewerCore::takePosition(Position& position) {
  const Output& o = engine_.output();
  const int32_t index = o.currentIndex;
  Position now{index, revision_, engine_.pageX(index) == 0 ? 1 : 0, index, index};
  const float width = pageSizeOf(engine_).width;
  const auto onScreen = [&](int32_t i) { return std::abs(engine_.pageX(o.pages[i].index)) < width; };
  for (int32_t i = 0; i < o.mountedCount; i++) {
    if (onScreen(i)) now.lastShown = o.pages[i].index;
  }
  for (int32_t i = o.mountedCount - 1; i >= 0; i--) {
    if (onScreen(i)) now.firstShown = o.pages[i].index;
  }
  const bool isNew =
      now.index != position_.index || now.revision != position_.revision || now.settled > position_.settled;
  if (itemCount_ == 0 || !isNew) return false;
  position_ = now;
  position = now;
  return true;
}

bool ViewerCore::stripOffset(double& offset) const {
  const Output& o = engine_.output();
  const Size page = pageSizeOf(engine_);
  const bool closes = engine_.closePending() || o.transitionPhase == TransitionPhase::Closing;
  if (!isKnown(page) || closes || engine_.pageX(o.currentIndex) != 0) return false;
  const bool rtl = engine_.pageX(1) < engine_.pageX(0);
  // Not from pageX, which is a float and off by a point after some ten thousand photos.
  const double moved = o.currentIndex * std::max(0.0, page.width + engine_.config().pageGap);
  offset = rtl ? -moved : moved;
  return true;
}

int32_t ViewerCore::revision() const { return revision_; }

const ShellFrame& ViewerCore::frame() {
  const Output& o = engine_.output();
  const PageTransform current = engine_.pageTransform(o.currentIndex);
  frame_ = ShellFrame{};
  frame_.currentIndex = o.currentIndex;
  frame_.pageCount = o.mountedCount;
  for (int32_t i = 0; i < o.mountedCount; i++) frame_.pages[i] = boxOf(o.pages[i]);
  if (engine_.isOpen()) {
    frame_.backdropOpacity = o.backdropOpacity;
    frame_.chromeOpacity = o.chromeVisibility;
    frame_.contentOpacity = o.contentOpacity;
  }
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

Rect ViewerCore::pictureRect(int32_t index) const {
  for (const Page& page : pages_) {
    if (page.index != index || !isKnown(page.picture)) continue;
    const Rect photo = photoRect(index);
    const Pictures n = picturesIn(sidesOf(engine_.fitInfo(index).fit), page.picture);
    return centeredOn(photo, photo.width / n.across, photo.height / n.down);
  }
  return Rect{};
}

Rect ViewerCore::photoRect(int32_t index) const {
  const Rect fit = engine_.fitInfo(index).fit;
  for (const Page& page : pages_) {
    if (page.index != index || !hasPlace(page.contentFrame)) continue;
    if (hasOwnSize(page)) return page.contentFrame;
    // React lays content without a size out over the whole page and the photo is in the middle of it, so an older layout is not scaled.
    return centeredOn(page.contentFrame, fit.width, fit.height);
  }
  return fit;
}

const ViewerCore::Page* ViewerCore::pageOf(const std::vector<Page>& pages, int32_t id) {
  for (const Page& page : pages) {
    if (page.id == id) return &page;
  }
  return nullptr;
}

Size ViewerCore::sizeOf(const Page& page) {
  if (page.fillsPage != 0) return Size{0, 0};
  if (isKnown(page.content)) return page.content;
  if (isKnown(page.found)) return page.found;
  // Content that has drawn is where React laid it out, which is all over the page.
  return page.drawn ? Size{0, 0} : page.picture;
}

Shown ViewerCore::shownOf(const Page* before, Size box, Size shape) {
  if (before == nullptr) return Shown::InBox;
  if (before->drawn) return hasOwnSize(*before) ? Shown::InBox : Shown::OverPage;
  // The picture turns out to be a crop of a photo that had its shape until now.
  const Size picture = before->picture;
  const bool turns = picturesIn(shape, picture).isCrop() && !picturesIn(box, picture).isCrop();
  return turns ? Shown::Crop : Shown::InBox;
}

void ViewerCore::tellSize(const Page& page, const Page* before) {
  const Size size = sizeOf(page);
  const Size box = sidesOf(engine_.fitInfo(page.index).fit);
  const Size shape = isKnown(size) ? size : pageSizeOf(engine_);
  engine_.setItemSize(page.index, size, shownOf(before, box, shape));
  const Size now = sidesOf(engine_.fitInfo(page.index).fit);
  const bool stays = before != nullptr && now.width == box.width && now.height == box.height;
  if (stays || page.index != engine_.output().currentIndex || !engine_.hasCloseTarget()) return;
  const TriggerRect target = photoAround(closeThumbnail_);
  engine_.setCloseTarget(&target);
}

bool ViewerCore::shows(int32_t index) const {
  const float width = pageSizeOf(engine_).width;
  const PageTransform page = engine_.pageTransform(index);
  const float pageX = engine_.pageX(index);
  const float left = pageX + page.translateX;
  const float right = left + engine_.fitInfo(index).fit.width * page.scale;
  // A zoomed photo is cut off at the edges of its page.
  return std::max(left, pageX) < width && std::min(right, pageX + width) > 0;
}

PageBox ViewerCore::boxOf(const PageTransform& page) const {
  const Output& o = engine_.output();
  const Rect fit = engine_.fitInfo(page.index).fit;
  const Rect frame = photoRect(page.index);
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
