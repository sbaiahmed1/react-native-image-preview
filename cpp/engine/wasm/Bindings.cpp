#include <algorithm>
#include <cmath>

#include "../src/Physics.h"
#include "imagepreview/Engine.h"

using namespace imagepreview;

namespace {

constexpr int32_t kScratchSamples = 64;

struct Handle {
  Engine engine;
  double scratch[kScratchSamples * 4]{};
  FitInfo fit{};
  Vec2 velocity{};

  explicit Handle(Platform platform) : engine(platform) {}
};

Platform toPlatform(int32_t value) {
  return value == 1 ? Platform::Android : value == 2 ? Platform::Web : Platform::IOS;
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
    if (!std::isfinite(s[0]) || std::abs(s[0]) > 2147483647.0) continue;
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

void ipv_set_close_target(Handle* h, int32_t has, float dx, float dy, float dw, float dh, float cx, float cy,
                          float cw, float ch, float radius) {
  if (has == 0) {
    h->engine.setCloseTarget(nullptr);
    return;
  }
  const TriggerRect target = toTrigger(dx, dy, dw, dh, cx, cy, cw, ch, radius);
  h->engine.setCloseTarget(&target);
}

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

double ipv_math_spring(double x0, double v0, double t, double response, double damping) {
  return springValue(x0, v0, t, response, damping);
}

double ipv_math_spring_amplitude(double x0, double v0, double t, double response, double damping) {
  return springAmplitude(x0, v0, t, response, damping);
}

double ipv_math_decay(double v0, double rate, double t) { return decayOffset(v0, rate, t); }

double ipv_math_rubber(double x, double dimension, double constant) { return rubberBand(x, dimension, constant); }

}  // extern "C"
