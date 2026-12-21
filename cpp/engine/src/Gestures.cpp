#include <cmath>

#include "EngineState.h"

namespace imagepreview {

namespace {

float distance(Vec2 a, Vec2 b) { return std::hypot(a.x - b.x, a.y - b.y); }

}  // namespace

void EngineState::onPointer(PointerPhase phase, const PointerSample* samples, int32_t count) {
  if (count > 0 && std::isfinite(samples[0].time)) lastTime = samples[0].time;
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
  const bool first = pointers.count() == 0;
  if (!pointers.down(s)) {
    if (pointers.tracked(s.id)) onMove(&s, 1);
    return;
  }
  if (!first) {
    taps.longPressArmed = false;
    taps.multiTouch = true;
    return;
  }
  interrupt(s.time);
  const Vec2 point{s.x, s.y};
  taps.secondTap = false;
  if (taps.pending) {
    taps.pending = false;
    if (s.time - taps.upTime <= config.doubleTapTimeout && distance(point, taps.point) <= config.tapSlop) {
      taps.secondTap = true;
    } else {
      emitSingleTap();
    }
  }
  gesture = Gesture::Pending;
  gestureSince = s.time;
  taps.multiTouch = false;
  taps.downPoint = point;
  taps.longPressArmed = true;
  taps.longPressAt = s.time + config.longPressDuration;
}

void EngineState::onMove(const PointerSample* samples, int32_t count) {
  for (int32_t i = 0; i < count; i++) pointers.move(samples[i]);
  if (gesture == Gesture::Pending && pointers.maxTravel() > config.touchSlop) {
    taps.longPressArmed = false;
    decideClaim();
  }
  if (gesture == Gesture::Paging) pager.dragBy(pointers.position(driverId).x - anchor.x);
}

void EngineState::decideClaim() {
  if (pointers.count() != 1) {
    gesture = Gesture::Passive;
    return;
  }
  const int32_t id = pointers.idAt(0);
  const Vec2 p = pointers.position(id);
  const Vec2 d = pointers.downPosition(id);
  if (std::abs(p.x - d.x) > std::abs(p.y - d.y)) {
    startPaging(id);
  } else {
    gesture = Gesture::Passive;
  }
}

void EngineState::startPaging(int32_t id) {
  gesture = Gesture::Paging;
  driverId = id;
  anchor = pointers.downPosition(id);
  pager.beginDrag();
}

void EngineState::interrupt(double time) {
  stepPager(time);
  pager.stop();
}

void EngineState::onUp(const PointerSample& s) {
  if (!pointers.tracked(s.id)) return;
  const bool tap = gesture == Gesture::Pending && !taps.multiTouch && pointers.maxTravel() < config.tapSlop;
  releaseVelocity = pointers.release(s, gestureSince);
  if (pointers.count() > 0) {
    if (gesture == Gesture::Paging && s.id == driverId) {
      driverId = pointers.idAt(0);
      anchor = pointers.position(driverId);
      pager.rebase();
    }
    return;
  }
  if (tap) {
    onTap(s);
  }
  if (gesture == Gesture::Paging) {
    pager.release(releaseVelocity.x, s.time);
  } else {
    pager.resume(s.time);
  }
  gesture = Gesture::None;
  taps.longPressArmed = false;
}

void EngineState::onTap(const PointerSample& s) {
  if (taps.secondTap) {
    taps.secondTap = false;
    return;
  }
  taps.pending = true;
  taps.upTime = s.time;
  taps.point = taps.downPoint;
}

void EngineState::onCancel() {
  if (gesture == Gesture::Paging) {
    pager.cancelDrag(lastTime);
  } else {
    pager.resume(lastTime);
  }
  pointers.clear();
  gesture = Gesture::None;
  taps = TapState{};
}

void EngineState::processTimers(double time) {
  if (taps.pending && time >= taps.upTime + config.doubleTapTimeout) {
    taps.pending = false;
    emitSingleTap();
  }
  if (gesture == Gesture::Pending && taps.longPressArmed && pointers.count() == 1 && time >= taps.longPressAt) {
    taps.longPressArmed = false;
    gesture = Gesture::LongPressed;
    const Vec2 p = pointers.position(pointers.idAt(0));
    emit(EventType::LongPress, currentIndex(), CloseReason::None, 0, p.x, p.y);
  }
}

void EngineState::emitSingleTap() {
  const Rect r = contentRect(currentIndex());
  const Vec2 p = taps.point;
  const bool inside = p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
  emit(EventType::SingleTap, currentIndex(), CloseReason::None, inside ? 1 : 0, p.x, p.y);
}

}  // namespace imagepreview
