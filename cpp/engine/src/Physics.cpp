#include "Physics.h"

#include <algorithm>
#include <cmath>

namespace imagepreview {

namespace {

constexpr double kPi = 3.14159265358979323846;
// Past this many time constants the spring is exactly at rest, so long gaps never produce denormals.
constexpr double kRestExponent = 50;
// Damping ratios above this use the critically damped form, which stays exact near 1.
constexpr double kCriticalThreshold = 0.999;
// Keeps an inverted rubber band finite when the shown value sits at the band's limit.
constexpr double kInverseLimit = 0.999;

struct SpringParams {
  double omega;
  double damping;
  double decay;
};

SpringParams params(double response, double damping) {
  const double omega = 2 * kPi / std::max(response, 1e-6);
  const double zeta = std::clamp(damping, 0.05, 1.0);
  return SpringParams{omega, zeta, zeta * omega};
}

double safeRate(double ratePerMs) { return std::clamp(ratePerMs, 1e-6, 0.999999); }

}  // namespace

double springValue(double x0, double v0, double t, double response, double damping) {
  const SpringParams p = params(response, damping);
  if (p.decay * t > kRestExponent) return 0;
  const double e = std::exp(-p.decay * t);
  if (p.damping > kCriticalThreshold) return (x0 + (v0 + p.omega * x0) * t) * std::exp(-p.omega * t);
  const double wd = p.omega * std::sqrt(1 - p.damping * p.damping);
  return e * (x0 * std::cos(wd * t) + (v0 + p.decay * x0) / wd * std::sin(wd * t));
}

double springVelocity(double x0, double v0, double t, double response, double damping) {
  const SpringParams p = params(response, damping);
  if (p.decay * t > kRestExponent) return 0;
  if (p.damping > kCriticalThreshold) {
    const double b = v0 + p.omega * x0;
    return (b - p.omega * (x0 + b * t)) * std::exp(-p.omega * t);
  }
  const double wd = p.omega * std::sqrt(1 - p.damping * p.damping);
  const double a = x0;
  const double b = (v0 + p.decay * x0) / wd;
  const double c = std::cos(wd * t);
  const double s = std::sin(wd * t);
  return std::exp(-p.decay * t) * ((b * wd - p.decay * a) * c - (a * wd + p.decay * b) * s);
}

double springAmplitude(double x0, double v0, double t, double response, double damping) {
  const SpringParams p = params(response, damping);
  if (p.decay * t > kRestExponent) return 0;
  if (p.damping > kCriticalThreshold) {
    const double b = std::abs(v0 + p.omega * x0);
    const double peak = t >= 1 / p.omega ? t * std::exp(-p.omega * t) : 1 / (p.omega * std::exp(1.0));
    return std::abs(x0) * std::exp(-p.omega * t) + b * peak;
  }
  const double wd = p.omega * std::sqrt(1 - p.damping * p.damping);
  const double b = (v0 + p.decay * x0) / wd;
  return std::exp(-p.decay * t) * std::sqrt(x0 * x0 + b * b);
}

double decayOffset(double v0, double ratePerMs, double t) {
  const double k = 1000 * std::log(safeRate(ratePerMs));
  return v0 * (std::exp(k * std::max(t, 0.0)) - 1) / k;
}

double decayVelocity(double v0, double ratePerMs, double t) {
  const double k = 1000 * std::log(safeRate(ratePerMs));
  return v0 * std::exp(k * std::max(t, 0.0));
}

double rubberBand(double overshoot, double dimension, double constant) {
  if (dimension <= 0 || overshoot == 0) return 0;
  const double magnitude = (1 - 1 / (std::abs(overshoot) * constant / dimension + 1)) * dimension;
  return overshoot < 0 ? -magnitude : magnitude;
}

double rubberBandReach(double dimension) { return std::max(0.0, dimension) * kInverseLimit; }

double inverseRubberBand(double shown, double dimension, double constant) {
  if (dimension <= 0 || constant <= 0 || shown == 0) return 0;
  const double y = std::min(std::abs(shown), rubberBandReach(dimension));
  const double x = y * dimension / (constant * (dimension - y));
  return shown < 0 ? -x : x;
}

}  // namespace imagepreview
