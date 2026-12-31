#include <algorithm>
#include <cmath>

#include "../src/Physics.h"
#include "imagepreview/Engine.h"
#include "imagepreview/ViewerCore.h"

using namespace imagepreview;

namespace {

constexpr int32_t kScratchSamples = 64;
// The numbers of one mounted page, in the order of the struct.
constexpr int32_t kPageNumbers = 10;
constexpr int32_t kScratchPages = 64;
constexpr int32_t kScratchNumbers = std::max(kScratchSamples * 4, kScratchPages * kPageNumbers);

// What takePosition returned, and the position it filled.
struct TakenPosition {
  int32_t isNew;
  Position position;
};

struct Handle {
  ViewerCore core;
  Engine& engine = core.engine();
  double scratch[kScratchNumbers]{};
  FitInfo fit{};
  Vec2 velocity{};
  TakenPosition taken{};
  Rect pictureRect{};

  explicit Handle(Platform platform) : core(platform) {}
};

Platform toPlatform(int32_t value) {
  return value == 1 ? Platform::Android : value == 2 ? Platform::Web : Platform::IOS;
}

bool fitsInt32(double value) { return std::isfinite(value) && std::abs(value) <= 2147483647.0; }

Thumbnail toThumbnail(float px, float py, float pw, float ph, float vx, float vy, float vw, float vh, float radius) {
  return Thumbnail{Rect{px, py, pw, ph}, Rect{vx, vy, vw, vh}, radius};
}

TriggerRect toTrigger(float dx, float dy, float dw, float dh, float cx, float cy, float cw, float ch, float radius) {
  return TriggerRect{Rect{dx, dy, dw, dh}, Rect{cx, cy, cw, ch}, radius};
}

}  // namespace

extern "C" {

Handle* ipv_create(int32_t platform) { return new Handle(toPlatform(platform)); }

void ipv_destroy(Handle* h) { delete h; }

void ipv_set_config(Handle* h, int32_t key, double value) {
  Config config = h->engine.config();
  if (setConfigValue(config, key, value)) h->engine.setConfig(config);
}

void ipv_set_viewport(Handle* h, float width, float height, float top, float left, float bottom, float right) {
  h->engine.setViewport(Size{width, height}, Insets{top, left, bottom, right});
}

void ipv_set_rtl(Handle* h, int32_t rtl) { h->engine.setLayoutDirection(rtl != 0); }

void ipv_set_reduce_motion(Handle* h, int32_t reduce) { h->engine.setReduceMotion(reduce != 0); }

void ipv_set_items(Handle* h, int32_t count, int32_t index, int32_t replaced) {
  h->engine.setItems(count, index, replaced != 0);
}

void ipv_set_item_size(Handle* h, int32_t index, float width, float height) {
  h->engine.setItemSize(index, Size{width, height});
}

void ipv_set_item_zoomable(Handle* h, int32_t index, int32_t zoomable) {
  h->engine.setItemZoomable(index, zoomable != 0);
}

double* ipv_scratch(Handle* h) { return h->scratch; }

void ipv_pointer(Handle* h, int32_t phase, int32_t count) {
  PointerSample samples[kScratchSamples];
  int32_t n = 0;
  for (int32_t i = 0; i < std::clamp(count, 0, kScratchSamples); i++) {
    const double* s = h->scratch + i * 4;
    if (!fitsInt32(s[0])) continue;
    samples[n++] = PointerSample{static_cast<int32_t>(s[0]), static_cast<float>(s[1]), static_cast<float>(s[2]), s[3]};
  }
  h->engine.pointer(static_cast<PointerPhase>(std::clamp(phase, 0, 3)), samples, n);
}

void ipv_child_claimed(Handle* h, int32_t claimed) { h->engine.childClaimed(claimed != 0); }

void ipv_open_from(Handle* h, float dx, float dy, float dw, float dh, float cx, float cy, float cw, float ch,
                   float radius, double time) {
  h->engine.openFrom(toTrigger(dx, dy, dw, dh, cx, cy, cw, ch, radius), time);
}

void ipv_open_plain(Handle* h, double time) { h->engine.openWithoutTrigger(time); }

void ipv_open_at_once(Handle* h) { h->engine.openAtOnce(); }

int32_t ipv_is_open(Handle* h) { return h->engine.isOpen() ? 1 : 0; }

void ipv_set_close_target(Handle* h, int32_t has, float dx, float dy, float dw, float dh, float cx, float cy,
                          float cw, float ch, float radius) {
  if (has == 0) {
    h->engine.setCloseTarget(nullptr);
    return;
  }
  const TriggerRect target = toTrigger(dx, dy, dw, dh, cx, cy, cw, ch, radius);
  h->engine.setCloseTarget(&target);
}

void ipv_finish_close(Handle* h) { h->engine.finishClose(); }

void ipv_command(Handle* h, int32_t command, int32_t argument, double time) {
  h->engine.command(static_cast<Command>(std::clamp(command, 0, 7)), argument, time);
}

void ipv_back(Handle* h, int32_t phase, float progress, double time) {
  h->engine.back(static_cast<BackPhase>(std::clamp(phase, 0, 3)), progress, time);
}

void ipv_wheel(Handle* h, float dx, float dy, float x, float y, int32_t pinch, double time) {
  h->engine.wheel(dx, dy, x, y, pinch != 0, time);
}

int32_t ipv_frame(Handle* h, double time) { return h->engine.frame(time) ? 1 : 0; }

const Output* ipv_output(Handle* h) { return &h->engine.output(); }

int32_t ipv_output_size() { return static_cast<int32_t>(sizeof(Output)); }

int32_t ipv_event_size() { return static_cast<int32_t>(sizeof(Event)); }

int32_t ipv_event_count(Handle* h) { return h->engine.eventCount(); }

const Event* ipv_event_ptr(Handle* h, int32_t index) { return &h->engine.eventAt(index); }

void ipv_clear_events(Handle* h) { h->engine.clearEvents(); }

const FitInfo* ipv_fit_info(Handle* h, int32_t index) {
  h->fit = h->engine.fitInfo(index);
  return &h->fit;
}

const Vec2* ipv_release_velocity(Handle* h) {
  h->velocity = h->engine.lastReleaseVelocity();
  return &h->velocity;
}

void ipv_core_set_viewport(Handle* h, float width, float height, int32_t rtl) {
  h->core.setViewport(Size{width, height}, Insets{0, 0, 0, 0}, rtl != 0);
}

// Takes the pages from the scratch memory.
void ipv_core_sync_pages(Handle* h, int32_t revision, int32_t list_revision, int32_t item_count, int32_t focus_index,
                         int32_t jump_revision, int32_t jump_animated, double time, int32_t count) {
  MountedPage pages[kScratchPages];
  int32_t n = 0;
  for (int32_t i = 0; i < std::clamp(count, 0, kScratchPages); i++) {
    const double* p = h->scratch + i * kPageNumbers;
    if (!fitsInt32(p[0]) || !fitsInt32(p[1])) continue;
    const auto length = [p](int32_t k) { return static_cast<float>(p[k]); };
    pages[n++] = MountedPage{static_cast<int32_t>(p[0]),
                             static_cast<int32_t>(p[1]),
                             Size{length(2), length(3)},
                             p[4] != 0 ? 1 : 0,
                             p[5] != 0 ? 1 : 0,
                             Rect{length(6), length(7), length(8), length(9)}};
  }
  h->core.syncPages(Commit{revision, list_revision, item_count, focus_index, jump_revision, jump_animated}, pages, n,
                    time);
}

const TakenPosition* ipv_core_take_position(Handle* h) {
  h->taken = TakenPosition{};
  if (h->core.takePosition(h->taken.position)) h->taken.isNew = 1;
  return &h->taken;
}

int32_t ipv_core_revision(Handle* h) { return h->core.revision(); }

// Not a number while there is none.
double ipv_core_strip_offset(Handle* h) {
  double offset = 0;
  return h->core.stripOffset(offset) ? offset : std::nan("");
}

const ShellFrame* ipv_core_frame(Handle* h) { return &h->core.frame(); }

int32_t ipv_core_frame_size() { return static_cast<int32_t>(sizeof(ShellFrame)); }

void ipv_core_open_from(Handle* h, float px, float py, float pw, float ph, float vx, float vy, float vw, float vh,
                        float radius, double time) {
  h->core.openFrom(toThumbnail(px, py, pw, ph, vx, vy, vw, vh, radius), time);
}

void ipv_core_set_close_target(Handle* h, int32_t has, float px, float py, float pw, float ph, float vx, float vy,
                               float vw, float vh, float radius) {
  const Thumbnail target = toThumbnail(px, py, pw, ph, vx, vy, vw, vh, radius);
  h->core.setCloseTarget(has != 0 ? &target : nullptr);
}

void ipv_core_set_picture(Handle* h, int32_t index, float width, float height) {
  h->core.setPicture(index, Size{width, height});
}

void ipv_core_set_drawn(Handle* h, int32_t index, float width, float height) {
  h->core.setDrawn(index, Size{width, height});
}

const Rect* ipv_core_picture_rect(Handle* h, int32_t index) {
  h->pictureRect = h->core.pictureRect(index);
  return &h->pictureRect;
}

double ipv_math_spring(double x0, double v0, double t, double response, double damping) {
  return springValue(x0, v0, t, response, damping);
}

double ipv_math_spring_amplitude(double x0, double v0, double t, double response, double damping) {
  return springAmplitude(x0, v0, t, response, damping);
}

double ipv_math_decay(double v0, double rate, double t) { return decayOffset(v0, rate, t); }

double ipv_math_rubber(double x, double dimension, double constant) { return rubberBand(x, dimension, constant); }

}  // extern "C"
