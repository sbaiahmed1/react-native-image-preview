#include <algorithm>
#include <cmath>

#include "EngineState.h"

namespace imagepreview {

namespace {

float distance(Vec2 a, Vec2 b) { return std::hypot(a.x - b.x, a.y - b.y); }

Vec2 midpoint(Vec2 a, Vec2 b) { return Vec2{(a.x + b.x) / 2, (a.y + b.y) / 2}; }

// Motion with less than this many points left looks finished, so a touch ends it instead of catching it.
constexpr float kLandOnTouch = 4;
// One-finger zoom drives the pinch math with a virtual finger distance around this base.
constexpr float kOneFingerBase = 1000;
// How far a scale and a close drag have to come back from the close point to count as back. Fingers that tremble move them by less.
constexpr double kPinchBack = 0.02;
constexpr double kDragBack = 4;
// Fingers zoom the photo from this growth on. A smaller one counts as moving it.
constexpr float kLarger = 1.02f;

}  // namespace

void EngineState::onPointer(PointerPhase phase, const PointerSample* samples, int32_t count) {
  if (count > 0) {
    touchTime = samples[0].time;
    advanceClock(touchTime);
  }
  processTimers(lastTime);
  switch (phase) {
    case PointerPhase::Down:
      for (int32_t i = 0; i < count; i++) onDown(samples[i]);
      break;
    case PointerPhase::Move:
      onMove(samples, count);
      break;
    case PointerPhase::Up:
      for (int32_t i = 0; i < count; i++) onUp(samples[i]);
      break;
    case PointerPhase::Cancel:
      onCancel();
      break;
  }
  updateOutput();
}

void EngineState::onDown(const PointerSample& s) {
  if (closing) return;
  if (nearlyOpen()) landOpening();
  const bool first = pointers.count() == 0;
  if (!pointers.down(s)) {
    if (pointers.tracked(s.id)) onMove(&s, 1);
    return;
  }
  if (!first) {
    taps.longPressArmed = false;
    taps.multiTouch = true;
    // Two fingers only zoom the photo, so the strip and a close drag finish their way under them.
    if (undecided()) {
      pager.resume(lastTime);
      dismiss.resume(lastTime);
    } else if (gesture == Gesture::Panning) {
      pager.cancelDrag(lastTime);
      startPinch();
    }
    return;
  }
  const Vec2 point{s.x, s.y};
  gesture = Gesture::Pending;
  gestureSince = s.time;
  taps.multiTouch = false;
  taps.downPoint = point;
  taps.secondTap = false;
  taps.heldUntil = openingFlight() ? kForever : -kForever;
  if (openingFlight()) {
    taps.caughtMotion = true;
    taps.longPressArmed = false;
    return;
  }
  taps.caughtMotion = interrupt(lastTime);
  if (taps.pending) {
    taps.pending = false;
    const bool inTime = s.time - taps.upTime <= config.doubleTapTimeout;
    if (inTime && distance(point, taps.point) <= config.tapSlop && canZoom()) {
      taps.secondTap = true;
    } else if (!taps.silent) {
      emitSingleTap(lastTime);
    }
  }
  taps.longPressArmed = true;
  taps.longPressAt = lastTime + config.longPressDuration;
}

void EngineState::onMove(const PointerSample* samples, int32_t count) {
  for (int32_t i = 0; i < count; i++) pointers.move(samples[i]);
  if (undecided() && nearlyOpen() && pointers.maxTravel() > config.touchSlop) landOpening();
  // A finger that moves while the viewer opens goes on with its last moments. What it did before them is over.
  if (undecided()) pointers.countFrom(std::min(taps.heldUntil, touchTime - config.velocityWindow));
  if (undecided() && !openingFlight() && pointers.maxDistance() > config.touchSlop) {
    taps.longPressArmed = false;
    decideClaim();
  }
  switch (gesture) {
    case Gesture::Paging:
      pager.dragBy(pointers.position(driverId).x - anchor.x);
      break;
    case Gesture::Pinching:
      movePinch(touchTime);
      break;
    case Gesture::Panning:
      movePan();
      break;
    case Gesture::OneFingerZoom:
      moveOneFingerZoom(touchTime);
      break;
    case Gesture::Dismissing:
      moveDismiss();
      break;
    default:
      break;
  }
}

bool EngineState::pagerAtRest() const {
  return !pager.animating() && pager.position() == static_cast<float>(pager.index());
}

bool EngineState::undecided() const { return gesture == Gesture::Pending || gesture == Gesture::LongPressed; }

bool EngineState::zoomableItem() const {
  const int32_t i = currentIndex();
  return i >= 0 && i < itemCount() && items[static_cast<size_t>(i)].zoomable;
}

bool EngineState::canZoom() const {
  return zoomableItem() && pagerAtRest() && !dismiss.active() && zoom.page() == currentIndex();
}

bool EngineState::canPinch() const {
  if (!zoomableItem() || pager.dragging() || dismiss.dragging()) return false;
  if (zoom.page() == currentIndex()) return true;
  // The photo that comes in has to be under the fingers, and the one that leaves back from its close drag or pinch.
  const float x = midpoint(pointers.position(pointers.idAt(0)), pointers.position(pointers.idAt(1))).x - pager.pushed();
  return x >= 0 && x <= viewport.width && !dismiss.active() && zoom.closeProgress() == 0;
}

Vec2 EngineState::toPhoto(Vec2 p) const {
  const Vec2 c = dismiss.center();
  if (pager.animating()) p.x -= pager.pushed();
  if (dismiss.active() && dismissPage == currentIndex()) {
    const float s = dismiss.shrink();
    const Vec2 o = dismiss.offset();
    p = Vec2{c.x + (p.x - o.x - c.x) / s, c.y + (p.y - o.y - c.y) / s};
  }
  return p;
}

void EngineState::decideClaim() {
  if (pointers.count() == 2) {
    // A pinch on the photo that comes in waits until that photo is under the fingers.
    if (canPinch()) {
      startPinch();
    } else if (!zoomableItem()) {
      gesture = Gesture::Passive;
    }
    return;
  }
  const int32_t id = pointers.idAt(0);
  const Vec2 p = pointers.position(id);
  const Vec2 from = pointers.origin(id);
  const bool horizontal = std::abs(p.x - from.x) > std::abs(p.y - from.y);
  // Nothing moved with the finger before the viewer was open, so a release does not count that part.
  pointers.countFrom(taps.heldUntil);
  const Vec2 open = pointers.origin(id);
  lead = Vec2{p.x - open.x, p.y - open.y};
  if (!pagerAtRest()) {
    // A zoomed photo caught on its way back goes on with the push that moved the strip.
    if (zoom.page() == currentIndex() && zoom.staysZoomed()) {
      startPan(id, false);
    } else {
      startPaging(id);
    }
    return;
  }
  const bool atFit = zoom.atFit() || takesItsSize();
  if (dismiss.active() && atFit) {
    startDismiss(id);
    return;
  }
  if (!atFit && zoom.page() == currentIndex()) {
    startPan(id, false);
    return;
  }
  if (taps.secondTap && !horizontal && canZoom()) {
    zoomCaught = false;
    gesture = Gesture::OneFingerZoom;
    driverId = id;
    anchor = p;
    zoom.beginPinch(taps.downPoint, kOneFingerBase, false);
    moveOneFingerZoom(touchTime);
    return;
  }
  if (horizontal) {
    startPaging(id);
  } else if (config.swipeToCloseEnabled) {
    startDismiss(id);
  } else {
    gesture = Gesture::Passive;
  }
}

void EngineState::startDismiss(int32_t id) {
  gesture = Gesture::Dismissing;
  driverId = id;
  anchor = pointers.position(id);
  dismissPage = currentIndex();
  dismiss.begin();
  pastClosePoint = dismiss.closes();
  moveDismiss();
}

void EngineState::moveDismiss() {
  const Vec2 p = pointers.position(driverId);
  dismiss.dragBy(Vec2{p.x - anchor.x, p.y - anchor.y});
  const bool back = dismiss.distance() <= dismiss.commitDistance() - kDragBack;
  trackClosePoint(dismiss.closes(), back, CloseReason::Swipe, dismiss.progress());
}

void EngineState::trackClosePoint(bool closes, bool back, CloseReason reason, float value) {
  const bool past = closes || (pastClosePoint && !back);
  if (past == pastClosePoint) return;
  pastClosePoint = past;
  emit(EventType::CloseThreshold, currentIndex(), reason, value, 0, 0);
}

void EngineState::startPaging(int32_t id) {
  gesture = Gesture::Paging;
  driverId = id;
  anchor = pointers.position(id);
  pager.beginDrag();
}

void EngineState::startPinch() {
  lead = Vec2{0, 0};
  const int32_t a = pointers.idAt(0);
  const int32_t b = pointers.idAt(1);
  if (zoom.page() != currentIndex()) {
    const Vec2 t = zoom.translate();
    leaving = PageTransform{zoom.page(), zoom.scale(), t.x, t.y};
  }
  arriveAt(currentIndex());
  reportIndex();
  const Vec2 pa = toPhoto(pointers.position(a));
  const Vec2 pb = toPhoto(pointers.position(b));
  zoom.beginPinch(midpoint(pa, pb), distance(pa, pb), config.pinchToCloseEnabled);
  pastClosePoint = zoom.rawScale() < config.pinchCloseScale;
  zoomCaught = false;
  gesture = Gesture::Pinching;
  fingerGrowth = 1;
  movePinch(touchTime);
}

void EngineState::movePinch(double time) {
  const Vec2 pa = toPhoto(pointers.position(pointers.idAt(0)));
  const Vec2 pb = toPhoto(pointers.position(pointers.idAt(1)));
  const float from = zoom.scale();
  const bool passesLimit = zoom.pinchTo(midpoint(pa, pb), distance(pa, pb), time);
  fingersZoomed(from);
  const double scale = zoom.rawScale();
  if (passesLimit) emit(EventType::ZoomLimit, currentIndex(), CloseReason::None, static_cast<float>(scale), 0, 0);
  if (config.pinchToCloseEnabled) {
    const bool back = scale >= config.pinchCloseScale + kPinchBack;
    trackClosePoint(scale < config.pinchCloseScale, back, CloseReason::Pinch, static_cast<float>(scale));
  }
}

void EngineState::followFingers() {
  if (gesture == Gesture::Pinching) movePinch(touchTime);
  if (gesture == Gesture::Panning) movePan();
}

void EngineState::moveOneFingerZoom(double time) {
  const float dy = pointers.position(driverId).y - anchor.y;
  const float apart = static_cast<float>(kOneFingerBase * std::exp(dy * config.oneFingerZoomRate));
  const float from = zoom.scale();
  if (zoom.pinchTo(taps.downPoint, apart, time)) {
    emit(EventType::ZoomLimit, currentIndex(), CloseReason::None, static_cast<float>(zoom.rawScale()), 0, 0);
  }
  fingersZoomed(from);
}

void EngineState::fingersZoomed(float from) {
  fingerGrowth = std::max(1.0f, fingerGrowth * zoom.scale() / from);
  if (fingerGrowth > kLarger) zoomedByCommand = false;
}

void EngineState::doubleTap(double time) {
  if (!canZoom()) return;
  const float target = zoom.atFit() || takesItsSize() ? fitFor(currentIndex()).doubleTapScale : 1;
  if (target > 1) zoomedByCommand = false;
  zoom.animateTo(target, taps.downPoint, time);
}

PagerSides EngineState::pagerSides() const {
  // A strip that moves on its own takes no push, and neither does one under a photo that still springs back.
  if (pager.animating() || dismiss.active()) return PagerSides{false, false};
  const int32_t i = currentIndex();
  const bool hasPrevious = i - 1 >= 0;
  const bool hasNext = i + 1 < itemCount();
  return rtl ? PagerSides{hasNext, hasPrevious} : PagerSides{hasPrevious, hasNext};
}

void EngineState::startPan(int32_t id, bool afterPinch) {
  gesture = Gesture::Panning;
  driverId = id;
  anchor = toPhoto(pointers.position(id));
  panExcess = 0;
  zoomCaught = false;
  dismiss.resume(lastTime);
  zoom.beginPan(pagerSides(), afterPinch);
  const float pushed = pager.pushed();
  if (pushed != 0 && !pager.animating()) {
    zoom.rebasePan(pushed, pagerSides());
    pager.beginPush();
  }
  movePan();
}

void EngineState::restartZoomGesture() {
  if (gesture == Gesture::Panning) {
    startPan(driverId, false);
  } else if (gesture == Gesture::Pinching) {
    startPinch();
  } else if (gesture == Gesture::OneFingerZoom) {
    anchor = pointers.position(driverId);
    zoom.beginPinch(taps.downPoint, kOneFingerBase, false);
  }
}

void EngineState::movePan() {
  const Vec2 p = toPhoto(pointers.position(driverId));
  panExcess = zoom.panBy(Vec2{p.x - anchor.x, p.y - anchor.y}, pagerSides());
  if (panExcess != 0 && !pager.dragging()) pager.beginPush();
  if (pager.dragging()) pager.dragBy(panExcess);
}

bool EngineState::pushesStrip(float velocityX, Vec2 point) const {
  if (panExcess != 0) return panExcess * (panExcess + lead.x) > 0;
  // A quick flick can end with the move that claimed it, before it moved the strip.
  const float way = lead.x + toPhoto(point).x - anchor.x;
  return velocityX * way > 0 && zoom.beganAtEdge(velocityX, pagerSides());
}

void EngineState::endPan(Vec2 velocity, Vec2 focus, double time) {
  const bool handedOff = pushesStrip(velocity.x, focus);
  if (handedOff) {
    if (!pager.dragging()) pager.beginPush();
    pager.release(velocity.x, 0, time);
  } else if (pager.dragging()) {
    pager.cancelDrag(time);
  }
  zoom.endPan(velocity, handedOff, focus, time);
  panExcess = 0;
  if (!zoom.animating()) emit(EventType::ZoomSettled, zoom.page(), CloseReason::None, zoom.scale(), 0, 0);
}

bool EngineState::pinchCloses(double time) const {
  if (gesture != Gesture::Pinching || !config.pinchToCloseEnabled) return false;
  const double raw = zoom.rawScale();
  const bool shrinkingFast = raw < 1 && zoom.rawScaleVelocity(time) < -config.pinchCloseVelocity;
  return raw < config.pinchCloseScale || shrinkingFast;
}

void EngineState::endPinch(double time) {
  if (pinchCloses(time)) {
    requestClose(CloseReason::Pinch, Vec2{0, 0});
    return;
  }
  gestureSince = time;
  const int32_t id = pointers.idAt(0);
  startPan(id, true);
}

void EngineState::requestClose(CloseReason reason, Vec2 velocity) {
  // Whoever asks for a close waits until it has ended, also when that was before.
  if (closed) emitClosed();
  if (closing) return;
  closing = true;
  closePending = true;
  closeReason = reason;
  closeVelocity = velocity;
  hasCloseTarget = false;
  gesture = Gesture::Locked;
  taps.pending = false;
  taps.secondTap = false;
  // The strip finishes its settle under the close, so the page meets its thumbnail. A photo it leaves goes on shrinking.
  if (zoom.page() == pager.index()) zoom.stop();
  pager.cancelDrag(lastTime);
  pager.resume(lastTime);
  reportIndex();
  emit(EventType::CloseRequested, currentIndex(), reason, 0, 0, 0);
}

void EngineState::landFinishedZoom(double time) {
  stepZoom(time);
  if (!zoom.animating() || zoom.remainingDistance(time) >= kLandOnTouch) return;
  zoom.land();
  emit(EventType::ZoomSettled, zoom.page(), CloseReason::None, zoom.scale(), 0, 0);
}

bool EngineState::interrupt(double time) {
  stepPager(time);
  if (pager.animating() && pager.remainingDistance(time) < kLandOnTouch) {
    pager.jumpToTarget();
    settlePager();
  }
  landFinishedZoom(time);
  stepDismiss(time);
  if (dismiss.animating() && dismiss.remainingDistance(time) < kLandOnTouch) dismiss.reset();
  // Between two pages a finger can only move the strip, so a photo goes on back to fit or from its close drag.
  if (pager.animating()) {
    pager.stop();
    if (zoom.animating() && zoom.staysZoomed()) {
      zoomCaught = true;
      zoom.stop();
    }
    return true;
  }
  const bool catches = zoom.animating() && !takesItsSize();
  const bool moving = catches || dismiss.animating();
  if (catches) {
    zoomCaught = true;
    zoom.stop();
  }
  dismiss.stop();
  return moving;
}

void EngineState::onUp(const PointerSample& s) {
  if (!pointers.tracked(s.id)) return;
  const bool still = pointers.maxTravel() <= config.touchSlop;
  const bool tap = gesture == Gesture::Pending && !taps.multiTouch && still;
  releaseVelocity = pointers.release(s, gestureSince);
  if (pointers.count() > 0) {
    if (gesture == Gesture::Pinching) {
      endPinch(s.time);
    } else if (gesture == Gesture::OneFingerZoom && s.id == driverId) {
      zoom.settle(taps.downPoint, 0, s.time);
      gesture = Gesture::Passive;
    } else if ((gesture == Gesture::Paging || gesture == Gesture::Panning || gesture == Gesture::Dismissing) &&
               s.id == driverId) {
      driverId = pointers.idAt(0);
      anchor = pointers.position(driverId);
      if (gesture == Gesture::Paging) {
        pager.rebase();
      } else if (gesture == Gesture::Dismissing) {
        dismiss.rebase();
      } else {
        anchor = toPhoto(anchor);
        zoom.rebasePan(panExcess, pagerSides());
      }
    }
    return;
  }
  if (tap) onTap(s);
  switch (gesture) {
    case Gesture::Paging:
      pager.release(releaseVelocity.x, lead.x, s.time);
      break;
    case Gesture::Panning:
      endPan(releaseVelocity, Vec2{s.x, s.y}, s.time);
      break;
    case Gesture::Dismissing:
      if (dismiss.release(releaseVelocity, lead, s.time)) requestClose(CloseReason::Swipe, releaseVelocity);
      break;
    case Gesture::Pinching:
    case Gesture::OneFingerZoom:
      zoom.settle(gesture == Gesture::OneFingerZoom ? taps.downPoint : Vec2{s.x, s.y}, 0, s.time);
      break;
    default:
      break;
  }
  restoreInterrupted(Vec2{s.x, s.y}, s.time);
  if (gesture != Gesture::Locked) gesture = Gesture::None;
  taps.longPressArmed = false;
}

void EngineState::onTap(const PointerSample& s) {
  if (taps.secondTap) {
    taps.secondTap = false;
    doubleTap(s.time);
    return;
  }
  taps.point = taps.downPoint;
  if (!zoomableItem()) {
    if (!taps.caughtMotion) emitSingleTap(lastTime);
    return;
  }
  taps.pending = true;
  taps.silent = taps.caughtMotion;
  taps.upTime = s.time;
}

void EngineState::restoreInterrupted(Vec2 focus, double time) {
  const bool caught = zoomCaught;
  zoomCaught = false;
  if (closing) return;
  pager.resume(time);
  dismiss.resume(time);
  const bool started = zoom.settleIfNeeded(focus, time);
  if (caught && !started && !zoom.animating()) {
    emit(EventType::ZoomSettled, zoom.page(), CloseReason::None, zoom.scale(), 0, 0);
  }
}

void EngineState::onChildClaimed(bool claimed) {
  if (claimed && undecided()) {
    gesture = Gesture::Declined;
    taps.longPressArmed = false;
  }
  updateOutput();
}

void EngineState::onCancel() {
  switch (gesture) {
    case Gesture::Paging:
      pager.cancelDrag(lastTime);
      break;
    case Gesture::Panning:
    case Gesture::Pinching:
    case Gesture::OneFingerZoom:
      if (pager.dragging()) pager.cancelDrag(lastTime);
      zoom.settle(Vec2{viewport.width / 2, viewport.height / 2}, 0, lastTime);
      break;
    case Gesture::Dismissing:
      dismiss.cancel(lastTime);
      break;
    default:
      break;
  }
  restoreInterrupted(Vec2{viewport.width / 2, viewport.height / 2}, lastTime);
  pointers.clear();
  if (gesture != Gesture::Locked) gesture = Gesture::None;
  taps = TapState{};
}

void EngineState::processTimers(double time) {
  if (taps.pending && time >= taps.upTime + config.doubleTapTimeout) {
    taps.pending = false;
    if (!taps.silent) emitSingleTap(time);
  }
  if (gesture == Gesture::Pending && taps.longPressArmed && pointers.count() == 1 && time >= taps.longPressAt) {
    taps.longPressArmed = false;
    gesture = Gesture::LongPressed;
    const Vec2 p = pointers.position(pointers.idAt(0));
    emit(EventType::LongPress, currentIndex(), CloseReason::None, 0, p.x, p.y);
  }
}

void EngineState::emitSingleTap(double time) {
  const int32_t i = currentIndex();
  const Rect r = contentRect(i);
  const Vec2 p = taps.point;
  const bool inside = p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
  emit(EventType::SingleTap, i, CloseReason::None, inside ? 1 : 0, p.x, p.y);
  if (config.tapTogglesChrome && zoomableItem()) chrome.toggle(time);
}

}  // namespace imagepreview
