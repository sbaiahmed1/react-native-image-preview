#pragma once

namespace imagepreview {

// Settled when the amplitude of a position animation is below this many points.
constexpr double kSettlePosition = 0.25;
// Settled when the amplitude of a scale or progress animation is below this.
constexpr double kSettleUnit = 0.0005;

// Displacement from rest t seconds after release, for a spring with the given response in seconds and damping ratio (clamped to at most 1).
double springValue(double x0, double v0, double t, double response, double damping);

// Velocity of the same spring at time t.
double springVelocity(double x0, double v0, double t, double response, double damping);

// Upper bound of the distance from rest at any time from t on.
double springAmplitude(double x0, double v0, double t, double response, double damping);

// Distance travelled t seconds after release, decelerating by ratePerMs every millisecond.
double decayOffset(double v0, double ratePerMs, double t);

// Velocity t seconds after release.
double decayVelocity(double v0, double ratePerMs, double t);

// Distance shown for an overshoot past an edge, with the sign of the overshoot.
double rubberBand(double overshoot, double dimension, double constant);

// Farthest an edge can show past its limit, just short of the dimension.
double rubberBandReach(double dimension);

// Overshoot that shows as the given distance past an edge.
double inverseRubberBand(double shown, double dimension, double constant);

}  // namespace imagepreview
