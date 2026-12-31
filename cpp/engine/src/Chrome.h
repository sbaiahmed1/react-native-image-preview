#pragma once

#include "imagepreview/Engine.h"

namespace imagepreview {

// Base visibility of the controls: hidden by the user with a tap, by fingers that zoom above fit or pinch below it, animated linearly.
class Chrome {
 public:
  void configure(const Config& config);
  void reset();
  // A single tap shows the chrome when it is hidden and hides it when it is shown.
  void toggle(double time);
  // Forgets a tap that hid the chrome. The zoom and a pinch can still hide it.
  void forgetTap(double time);
  // Fingers that zoom a photo above fit hide the chrome until it is back at fit or a tap shows it. A zoom by a command leaves it, because the button for the next one is in it.
  void setZoomed(bool zoomed, bool byFingers, double time);
  // A pinch below fit hides the chrome whatever a tap decided, which counts again after it.
  void setPinched(bool pinched, double time);
  // Advances to time and returns true when the animation ends during this step.
  bool step(double time);

  // Whether the photo was zoomed above fit and has not come back.
  bool zoomed() const { return zoomed_; }
  float visibility() const { return static_cast<float>(value_); }
  bool animating() const { return animating_; }

 private:
  void retarget(double time);
  double target() const { return userHidden_ || zoomHidden_ || pinched_ ? 0 : 1; }

  double duration_ = 0.2;
  bool userHidden_ = false;
  bool zoomHidden_ = false;
  bool zoomed_ = false;
  bool fingersZoomed_ = false;
  bool pinched_ = false;
  double value_ = 1;
  double from_ = 1;
  double to_ = 1;
  double t0_ = 0;
  bool animating_ = false;
};

}  // namespace imagepreview
