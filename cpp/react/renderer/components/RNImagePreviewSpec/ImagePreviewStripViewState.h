#pragma once

#include <react/renderer/graphics/Float.h>

#ifdef RN_SERIALIZABLE_STATE
#include <folly/dynamic.h>
#endif

namespace facebook::react {

// How far native has moved the pages, in points. Positive to the left, so it is negative when the list runs from right to left.
class ImagePreviewStripViewState final {
 public:
  ImagePreviewStripViewState() = default;

  explicit ImagePreviewStripViewState(Float stripOffset_)
      : stripOffset(stripOffset_) {}

#ifdef RN_SERIALIZABLE_STATE
  ImagePreviewStripViewState(
      const ImagePreviewStripViewState & /*previousState*/,
      folly::dynamic data)
      : stripOffset(static_cast<Float>(data["stripOffset"].getDouble())) {}

  folly::dynamic getDynamic() const {
    return folly::dynamic::object("stripOffset", stripOffset);
  }
#endif

  Float stripOffset{0};
};

} // namespace facebook::react
