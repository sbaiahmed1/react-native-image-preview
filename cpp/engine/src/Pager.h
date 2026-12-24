#pragma once

#include <algorithm>

#include "imagepreview/Engine.h"

namespace imagepreview {

// The strip of pages: drag from a base page, settle spring, rubber band at both ends, mirrored in right to left. A slide to a far page leaves out those between it and the ones on the screen, so they stand side by side until the strip rests.
class Pager {
 public:
  void configure(const Config& config);
  void setLayout(float width, float gap, int32_t count, bool rtl);
  // Renumbers the pages after the list changed: the target page is now at index, and those side by side move with it. A drag or settle goes on, unless no page is left on screen.
  void reindex(int32_t count, int32_t index);

  void beginDrag();
  // Starts a drag that counts from the page at rest, for a zoomed photo pushed past its edge.
  void beginPush();
  // Moves the strip by dx points of finger travel from where the drag began.
  void dragBy(float dx);
  // Follows a new finger from the current position, within the same drag.
  void rebase();
  // Picks the target page from the drag and the finger velocity in points per second, then settles. The direction of the drag also counts lead, the points the finger went before it.
  void release(float velocityX, float lead, double time);
  // Springs back to the page the drag started from.
  void cancelDrag(double time);
  // Goes on to a page beside the target. Any other page comes in beside those on the screen, which stay where they are and keep their speed.
  void goTo(int32_t index, bool animated, double time);
  // Puts the strip on its target page and ends any drag or settle.
  void jumpToTarget();
  // Freezes a running settle where its last step left it, keeping its target.
  void stop();
  // Continues a frozen settle toward its target.
  void resume(double time);
  // Advances to time and returns true when it lands on its target page during this step.
  bool step(double time);
  // Upper bound in points of the distance a running settle still travels from time on.
  float remainingDistance(double time) const;

  // Where the strip is, in page numbers. They run evenly from one page to the one beside it, also when that one is far away in the list.
  float position() const;
  int32_t index() const { return pageAt(target_); }
  // The page this many places after the one that shows most, or -1 when the strip has none there.
  int32_t pageBeside(int32_t places) const;
  // Where the left edge of any page shows on the screen, exact in a long list too. A page that is left out is as far away as the list is long.
  float pageX(int32_t index) const;
  // Points the strip shows away from its page at rest, in the direction of the finger.
  float pushed() const { return pageX(index()); }
  bool animating() const { return animating_; }
  bool dragging() const { return dragging_; }

 private:
  // The strip counts in places. They are the page numbers up to the first of the three pages side by side, and after that every page has the place after the one before it.
  int32_t pageAt(int32_t place) const;
  int32_t placeOf(int32_t page) const;
  bool isLeftOut(int32_t page) const;
  int32_t lastPlace() const { return placeOf(std::max(0, count_ - 1)); }
  // The place of the page that shows most.
  int32_t nearestPlace() const;
  // Whether any part of the page at a place is on the screen. With nothing but the gap beside another page in view it is not.
  bool shows(int32_t place) const;
  // Whether the strip has this page at its target or right beside it.
  bool isBesideTarget(int32_t page) const;
  // Leaves only the pages that show and this one side by side, and nothing that shows moves. A page from between two that show takes the place of the one that shows less.
  void lineUp(int32_t page);
  // Puts the first pages side by side, up to end, and those after the last of them.
  void sideBySide(int32_t* end);
  // Moves the strip and everything it counts from by this many places.
  void shiftBy(int32_t places);
  // Puts the strip at rest on a page, with nothing left out.
  void restAt(int32_t page);
  void settleTo(int32_t target, double velocity, double time);
  // Goes on with a drag from the shown position, after its pages or their width changed.
  void reanchor();
  double velocityAt(double time) const;
  double shown(double raw) const;
  double rawFromShown(double shown) const;

  double commitFraction_ = 0.3333;
  double commitVelocity_ = 650;
  double response_ = 0.3;
  double rubberConstant_ = 0.55;

  double width_ = 0;
  double stride_ = 0;
  int32_t count_ = 0;
  bool rtl_ = false;

  // Three pages side by side, in the order of the list. Nothing is left out while they follow each other there.
  int32_t beside_[3]{0, 1, 2};

  // The positions below are places.
  double position_ = 0;
  double raw_ = 0;
  int32_t target_ = 0;
  int32_t base_ = 0;
  double dragOrigin_ = 0;
  double dragStart_ = 0;
  double dragTravel_ = 0;
  bool dragging_ = false;
  bool frozen_ = false;
  bool animating_ = false;
  double from_ = 0;
  double v0_ = 0;
  double t0_ = 0;
};

}  // namespace imagepreview
