#pragma once

#include "imagepreview/Engine.h"

namespace imagepreview {

// Tracks up to two pointers by id with a short history for release velocity.
class PointerTracker {
 public:
  static constexpr int32_t kMaxPointers = 2;
  // Reaches back further than the velocity window at up to 780 touches a second.
  static constexpr int32_t kHistory = 64;

  void configure(double velocityWindow, double velocityStaleTime);

  // Returns false when the id is already down or two pointers are already down.
  bool down(const PointerSample& sample);
  // Returns false for an id that is not tracked.
  bool move(const PointerSample& sample);
  // Records the lift, returns the pointer's velocity from samples taken at or after since (0 when the finger paused before lifting, at most 8000 points per second), and forgets it.
  Vec2 release(const PointerSample& sample, double since);
  void clear();

  int32_t count() const;
  bool tracked(int32_t id) const;
  // Id of the active pointer at the given order, the earliest down first.
  int32_t idAt(int32_t order) const;
  Vec2 position(int32_t id) const;
  // Where the way of a pointer counts from: its down point, unless countFrom moved it on.
  Vec2 origin(int32_t id) const;
  // Counts the way of every active pointer from where it was at a time. One that went down later keeps its down point.
  void countFrom(double time);
  // How far any active pointer is from its origin now.
  float maxDistance() const;
  // Farthest any active pointer has moved from its down point.
  float maxTravel() const;
  // Least squares velocity over the window before releaseTime, 0 when the newest sample is stale.
  Vec2 velocity(int32_t id, double releaseTime, double since) const;

 private:
  struct Sample {
    float x;
    float y;
    double time;
  };

  struct Pointer {
    bool active = false;
    int32_t id = 0;
    int64_t order = 0;
    Vec2 down{0, 0};
    Vec2 origin{0, 0};
    Vec2 last{0, 0};
    float travel = 0;
    Sample history[kHistory]{};
    int32_t head = 0;
    int32_t size = 0;
  };

  Pointer* find(int32_t id);
  const Pointer* find(int32_t id) const;
  static void record(Pointer& pointer, const PointerSample& sample);

  Pointer pointers_[kMaxPointers]{};
  int64_t nextOrder_ = 0;
  double window_ = 0.08;
  double stale_ = 0.04;
};

}  // namespace imagepreview
