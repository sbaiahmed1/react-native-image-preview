#include "Pointers.h"

#include <algorithm>
#include <cmath>

namespace imagepreview {

namespace {

// Android's maximum fling speed. Two samples at almost the same time can measure far more.
constexpr float kMaxSpeed = 8000;

Vec2 capped(Vec2 v) {
  const float speed = std::hypot(v.x, v.y);
  return speed > kMaxSpeed ? Vec2{v.x * kMaxSpeed / speed, v.y * kMaxSpeed / speed} : v;
}

}  // namespace

void PointerTracker::configure(double velocityWindow, double velocityStaleTime) {
  window_ = velocityWindow;
  stale_ = velocityStaleTime;
}

PointerTracker::Pointer* PointerTracker::find(int32_t id) {
  for (Pointer& p : pointers_) {
    if (p.active && p.id == id) return &p;
  }
  return nullptr;
}

const PointerTracker::Pointer* PointerTracker::find(int32_t id) const {
  for (const Pointer& p : pointers_) {
    if (p.active && p.id == id) return &p;
  }
  return nullptr;
}

void PointerTracker::record(Pointer& p, const PointerSample& s) {
  p.last = Vec2{s.x, s.y};
  p.travel = std::max(p.travel, std::hypot(s.x - p.down.x, s.y - p.down.y));
  const bool increases = p.size == 0 || s.time > p.history[(p.head + kHistory - 1) % kHistory].time;
  if (!increases || !std::isfinite(s.time)) return;
  p.history[p.head] = Sample{s.x, s.y, s.time};
  p.head = (p.head + 1) % kHistory;
  p.size = std::min(p.size + 1, kHistory);
}

bool PointerTracker::down(const PointerSample& s) {
  if (find(s.id) != nullptr) return false;
  for (Pointer& p : pointers_) {
    if (p.active) continue;
    p = Pointer{};
    p.active = true;
    p.id = s.id;
    p.order = nextOrder_++;
    p.down = Vec2{s.x, s.y};
    p.origin = p.down;
    record(p, s);
    return true;
  }
  return false;
}

bool PointerTracker::move(const PointerSample& s) {
  Pointer* p = find(s.id);
  if (p == nullptr) return false;
  record(*p, s);
  return true;
}

Vec2 PointerTracker::release(const PointerSample& s, double since) {
  Pointer* p = find(s.id);
  if (p == nullptr) return Vec2{0, 0};
  const bool paused = p->size > 0 && s.time - p->history[(p->head + kHistory - 1) % kHistory].time > stale_;
  record(*p, s);
  const Vec2 v = paused ? Vec2{0, 0} : capped(velocity(s.id, s.time, since));
  p->active = false;
  return v;
}

void PointerTracker::clear() {
  for (Pointer& p : pointers_) p.active = false;
}

int32_t PointerTracker::count() const {
  int32_t n = 0;
  for (const Pointer& p : pointers_) n += p.active ? 1 : 0;
  return n;
}

bool PointerTracker::tracked(int32_t id) const { return find(id) != nullptr; }

int32_t PointerTracker::idAt(int32_t order) const {
  const Pointer* first = nullptr;
  const Pointer* second = nullptr;
  for (const Pointer& p : pointers_) {
    if (!p.active) continue;
    if (first == nullptr || p.order < first->order) {
      second = first;
      first = &p;
    } else {
      second = &p;
    }
  }
  const Pointer* chosen = order == 0 ? first : second;
  return chosen != nullptr ? chosen->id : -1;
}

Vec2 PointerTracker::position(int32_t id) const {
  const Pointer* p = find(id);
  return p != nullptr ? p->last : Vec2{0, 0};
}

Vec2 PointerTracker::origin(int32_t id) const {
  const Pointer* p = find(id);
  return p != nullptr ? p->origin : Vec2{0, 0};
}

void PointerTracker::countFrom(double time) {
  for (Pointer& p : pointers_) {
    if (!p.active) continue;
    for (int32_t i = 0; i < p.size; i++) {
      const Sample& s = p.history[(p.head + kHistory - 1 - i) % kHistory];
      if (s.time > time) continue;
      p.origin = Vec2{s.x, s.y};
      break;
    }
  }
}

float PointerTracker::maxDistance() const {
  float distance = 0;
  for (const Pointer& p : pointers_) {
    if (p.active) distance = std::max(distance, std::hypot(p.last.x - p.origin.x, p.last.y - p.origin.y));
  }
  return distance;
}

float PointerTracker::maxTravel() const {
  float travel = 0;
  for (const Pointer& p : pointers_) {
    if (p.active) travel = std::max(travel, p.travel);
  }
  return travel;
}

Vec2 PointerTracker::velocity(int32_t id, double releaseTime, double since) const {
  const Pointer* p = find(id);
  if (p == nullptr || p->size < 2) return Vec2{0, 0};
  const Sample& newest = p->history[(p->head + kHistory - 1) % kHistory];
  if (releaseTime - newest.time > stale_) return Vec2{0, 0};
  const double start = std::max(releaseTime - window_, since);
  double n = 0;
  double st = 0;
  double sx = 0;
  double sy = 0;
  for (int32_t i = 0; i < p->size; i++) {
    const Sample& s = p->history[(p->head + kHistory - 1 - i) % kHistory];
    if (s.time < start) break;
    n += 1;
    st += s.time;
    sx += s.x;
    sy += s.y;
  }
  if (n < 2) return Vec2{0, 0};
  const double mt = st / n;
  const double mx = sx / n;
  const double my = sy / n;
  double stt = 0;
  double stx = 0;
  double sty = 0;
  for (int32_t i = 0; i < static_cast<int32_t>(n); i++) {
    const Sample& s = p->history[(p->head + kHistory - 1 - i) % kHistory];
    const double dt = s.time - mt;
    stt += dt * dt;
    stx += dt * (s.x - mx);
    sty += dt * (s.y - my);
  }
  if (stt < 1e-12) return Vec2{0, 0};
  return Vec2{static_cast<float>(stx / stt), static_cast<float>(sty / stt)};
}

}  // namespace imagepreview
