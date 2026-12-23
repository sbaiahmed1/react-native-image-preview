#pragma once

#include <cstdint>
#include <vector>

#include "imagepreview/Engine.h"

namespace imagepreview {

// One page React has mounted.
struct MountedPage {
  int32_t id;  // The number the shell gave the photo's key. It stays the same for as long as the viewer is open, also when React unmounts the page and mounts it again.
  int32_t index;
  Size content;  // The photo's own size, 0 while unknown.
  int32_t zoomable;
  Rect contentFrame;  // Where React laid the content out in the page.
};

// What a commit of React says about the list.
struct Commit {
  int32_t revision;      // Starts at 1 and grows with every change of the list and with every jump. A first commit with 0 counts as taken, and the viewer stays empty.
  int32_t itemCount;
  int32_t focusIndex;    // The photo to show first, the one to go to when the photo on screen has left the list, and where a jump goes.
  int32_t jumpRevision;  // The revision that asked for the last jump, 0 for none.
  int32_t jumpAnimated;
};

// Where the viewer is. React chooses the pages it mounts from it.
struct Position {
  int32_t index;     // The photo the viewer shows or moves to.
  int32_t revision;  // The last revision the viewer has taken.
  int32_t settled;   // Whether the strip rests on that photo.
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
  // Takes what React says about the list and the pages it has mounted, after every commit, and changes what frame() returns. With the last revision only the pages count. With another one the viewer stays with its photo wherever that is now. If the photo was not mounted at the last call, it moves as far as the nearest page that stayed, which can end at a photo beside it, or to focusIndex when no page stayed. A new jump starts at time, on the clock of the touches.
  void syncPages(const Commit& commit, const MountedPage* pages, int32_t count, double time);
  // Fills position and returns true when the photo or the revision is another one than at the last true, or when the strip rests there now and did not at the last true. Without photos there is no position. A shell asks after every syncPages and after every frame, because a jump without an animation needs no frame.
  bool takePosition(Position& position);
  // The last revision taken. The index of an event counts in its list, as long as a shell reads the events after every call.
  int32_t revision() const;
  // Rebuilt from the engine on every call.
  const ShellFrame& frame();

 private:
  // Finds the current photo in the list of a new revision, with the pages of the commit before, and tells the engine.
  void takeList(const Commit& commit, const std::vector<MountedPage>& before);
  // The page of a photo by its number, or null when it is not mounted.
  const MountedPage* pageOf(int32_t id) const;
  // Whether any part of a photo is on the screen. The strip can be off its place with nothing but the gap beside the current page in view.
  bool shows(int32_t index) const;
  // The part of React's layout that belongs in the fit rect of a page, or the fit rect itself when React has not laid the page out yet.
  Rect contentFrame(int32_t index, const Rect& fit) const;
  PageBox boxOf(const PageTransform& page) const;

  Engine engine_;
  std::vector<MountedPage> pages_;
  int32_t itemCount_ = 0;
  int32_t revision_ = 0;
  // The position as last taken.
  Position position_{};
  ShellFrame frame_{};
};

}  // namespace imagepreview
