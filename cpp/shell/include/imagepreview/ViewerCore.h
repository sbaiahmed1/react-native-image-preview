#pragma once

#include <cstdint>
#include <vector>

#include "imagepreview/Engine.h"

namespace imagepreview {

// One page React has mounted. id stays the same for as long as React keeps the page's view.
struct MountedPage {
  int32_t id;
  int32_t index;
  Size content;  // The photo's own size, 0 while unknown.
  int32_t zoomable;
  Rect contentFrame;  // Where React laid the content out in the page.
};

// Where a page's container goes.
struct PageBox {
  int32_t index;
  float pageX;  // Where the page's left edge shows on the screen.
  Rect bounds;  // The part that shows, in the coordinates React laid the content out in.
  float x;      // Where the top left corner of bounds shows in the page.
  float y;
  float scaleX;
  float scaleY;
  float cornerRadius;  // In bounds coordinates.
  int32_t clips;       // Whether content outside bounds must not show.
};

// Everything a shell draws for one frame. Kotlin and TypeScript read it by word.
struct ShellFrame {
  int32_t currentIndex;
  int32_t pageCount;
  PageBox pages[3];  // Only the first pageCount are in use. The others are empty and have the index of the first photo.
  float backdropOpacity;
  float chromeOpacity;
  float contentOpacity;
  float pagerPosition;
  float scale;  // The scale and translation of the current page.
  float translateX;
  float translateY;
  float dismissProgress;
  float transitionProgress;
  int32_t transitionPhase;
  int32_t claim;
  int32_t needsFrame;
};

static_assert(sizeof(ShellFrame) == 200, "ShellFrame layout is shared with Kotlin and TypeScript");

// The gesture engine together with the pages React has mounted. It works out where every page goes, so a shell only applies the numbers.
class ViewerCore {
 public:
  explicit ViewerCore(Platform platform);

  // Takes the touches, commands and frame times.
  Engine& engine();

  void setViewport(Size size, Insets insets, bool rtl);
  // Takes the pages React has mounted after a commit. The first call also tells the engine how many photos there are and which one shows first.
  void syncPages(int32_t itemCount, int32_t initialIndex, const MountedPage* pages, int32_t count);
  // Rebuilt from the engine on every call.
  const ShellFrame& frame();

 private:
  // The part of React's layout that belongs in the fit rect of a page, or the fit rect itself when React has not laid the page out yet.
  Rect contentFrame(int32_t index, const Rect& fit) const;
  PageBox boxOf(const PageTransform& page) const;

  Engine engine_;
  std::vector<MountedPage> pages_;
  bool hasItems_ = false;
  ShellFrame frame_{};
};

}  // namespace imagepreview
