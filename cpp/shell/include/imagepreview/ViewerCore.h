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
  int32_t fillsPage;  // Whether the content has no shape of its own and fills the page, as a custom page does. A photo whose size is not known yet does not.
  Rect contentFrame;  // Where React laid the content out in the page.
};

// What a commit of React says about the list.
struct Commit {
  int32_t revision;      // Starts at 1 and grows with every change of the list and with every jump. A first commit with 0 counts as taken, and the viewer stays empty.
  int32_t listRevision;  // The revision that last changed the list. The first list counts too, so it is never below 1.
  int32_t itemCount;
  int32_t focusIndex;    // The photo to show first, the one to go to when the photo on screen has left the list, and where a jump goes.
  int32_t jumpRevision;  // The revision that asked for the last jump, 0 for none.
  int32_t jumpAnimated;
};

// Where the viewer is. React chooses the pages it mounts from it.
struct Position {
  int32_t index;       // The photo the viewer shows or moves to.
  int32_t revision;    // The last revision the viewer has taken.
  int32_t settled;     // Whether the strip rests on that photo.
  int32_t firstShown;  // The first and the last photo on the screen, in the list of that revision. Nothing between them shows, because a slide to a far photo leaves those out. Both are the same one at rest, and index when nothing shows.
  int32_t lastShown;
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
  PageBox pages[3];  // Only the first pageCount are in use, the others are empty and have the index of the first photo. A shell hides every mounted page that is not one of them, and cuts each page off at its own edges.
  float backdropOpacity;  // The three opacities are 0 before the viewer opens and after it has closed.
  float chromeOpacity;
  float contentOpacity;
  float pagerPosition;  // For a page indicator. Between two photos it runs evenly from one index to the other, also when a slide leaves out those in between.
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

// A thumbnail on the screen. Both rects are in viewport coordinates. It counts as none when a rect has no area, a number is not finite, or nothing of the picture shows.
struct Thumbnail {
  Rect picture;        // Where its whole picture is drawn, also the parts that its view cuts off.
  Rect visible;        // What shows of that view, which can be more than the picture.
  float cornerRadius;  // Of the visible part.
};

// The gesture engine together with the pages React has mounted. It works out where every page goes, so a shell only applies the numbers.
class ViewerCore {
 public:
  explicit ViewerCore(Platform platform);

  // Takes the touches, commands and frame times.
  Engine& engine();

  void setViewport(Size size, Insets insets, bool rtl);
  // Takes what React says about the list and the pages it has mounted, after every commit, and changes what frame() returns. With the last revision only the pages count. With a new list the viewer stays with its photo wherever that is now. If the photo was not mounted at the last call, it moves as far as the nearest page that stayed, which can end at a photo beside it, or to focusIndex when no page stayed. A commit with the same list only moves the strip when it asks for a jump, whichever pages are gone. A new jump starts at time, on the clock of the touches.
  void syncPages(const Commit& commit, const MountedPage* pages, int32_t count, double time);
  // Opens the current photo from its thumbnail, or like Engine::openWithoutTrigger when that counts as none. setViewport and a syncPages with the page of this photo have to come first. A picture whose shape is off by more than 1 percent counts as the largest crop of its shape from the middle of the photo, or of the page for content that fills it.
  void openFrom(const Thumbnail& thumbnail, double time);
  // Where the close lands, or null when there is no thumbnail. Counts only between CloseRequested and the next frame. The photo lands there whatever size it gets on the way.
  void setCloseTarget(const Thumbnail* thumbnail);
  // The size of the thumbnail's picture, for a page that shows it without a flight. The two calls above take it from their thumbnail. A photo has the shape of its picture until its size is known or it has drawn. The page keeps the picture through commits until React unmounts it, and a page that is not mounted takes none.
  void setPicture(int32_t index, Size picture);
  // The content of a page has drawn, so from now on a person sees the photo itself, and a later size does not move it. image is the size of the image the shell found in the content, or 0 when it only knows that something shows, which keeps a size from before. It counts as the photo's size as long as React gives none, and React's layout still fills the page then. With no size from either, the photo fills the page from then on, as its layout does. A shell calls it in the frame in which the content starts to fade in, and again when the content shows an image of another size. When a commit brings the content together with its size, syncPages comes first, because until this call a person sees the picture, and that is what stays in place. The page keeps it like the picture. The photo can start to move from the picture's place to its own, so a shell reads frame() after this call too.
  void setDrawn(int32_t index, Size image);
  // Fills position and returns true when the photo or the revision is another one than at the last true, or when the strip rests there now and did not at the last true. Without photos there is no position. A shell asks after every syncPages and after every frame, because a jump without an animation needs no frame.
  bool takePosition(Position& position);
  // Fills offset with how far the strip has moved the pages to the left of where React laid them out, which is negative right to left, and returns true while the strip rests. A shell gives it to React's measure() when it is another one than before. From the start of a close there is none, because it would cost the flight a commit.
  bool stripOffset(double& offset) const;
  // The last revision taken. The index of an event counts in its list, as long as a shell reads the events after every call.
  int32_t revision() const;
  // Rebuilt from the engine on every call.
  const ShellFrame& frame();
  // Where the thumbnail's picture goes until the photo has drawn, in the coordinates of PageBox::bounds. Without an area when the page has no picture. It can change with every call above that takes something, but not with the frames of a flight.
  Rect pictureRect(int32_t index) const;

 private:
  // A mounted page with what a shell measured for its photo.
  struct Page : MountedPage {
    Size picture;  // Of its thumbnail, 0 for none.
    Size found;    // Of the image in its content, 0 for none.
    bool drawn;    // Whether a person sees the content, and not the picture.
  };

  // Finds the current photo in the list of a new revision, with the pages of the commit before, and tells the engine. Returns whether the viewer starts over, at another photo or at a new place of the strip.
  bool takeList(const Commit& commit, const std::vector<Page>& before);
  // The page of a photo by its number, or null when it is not there.
  static const Page* pageOf(const std::vector<Page>& pages, int32_t id);
  // The size the engine takes for a photo: the one React gives, the one a shell found, the one of its picture until the content has drawn, or none.
  static Size sizeOf(const Page& page);
  // What a person saw of a photo that had the shape of box until now and gets another one. before is its page as it was, or null for a photo that is new in its place.
  static Shown shownOf(const Page* before, Size box, Size shape);
  // Gives the engine that size. A close that is on its way still lands on its thumbnail then.
  void tellSize(const Page& page, const Page* before);
  // Keeps the picture for the current photo and finds the photo around it. Every number is 0 for a thumbnail that counts as none, which the engine takes for none too.
  TriggerRect takeThumbnail(const Thumbnail& thumbnail);
  // Where all of the current photo would be drawn around the picture of a thumbnail.
  TriggerRect photoAround(const Thumbnail& thumbnail) const;
  // Whether any part of a photo is on the screen. The strip can be off its place with nothing but the gap beside the current page in view.
  bool shows(int32_t index) const;
  // The part of React's layout that stands for the whole photo, or where the photo fits while React has not laid the page out.
  Rect photoRect(int32_t index) const;
  PageBox boxOf(const PageTransform& page) const;

  Engine engine_;
  std::vector<Page> pages_;
  int32_t itemCount_ = 0;
  int32_t revision_ = 0;
  // Where the last close lands, if the engine has a target for it.
  Thumbnail closeThumbnail_{};
  // The position as last taken.
  Position position_{};
  ShellFrame frame_{};
};

}  // namespace imagepreview
