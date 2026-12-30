#pragma once

#include <react/renderer/graphics/Float.h>

#ifdef RN_SERIALIZABLE_STATE
#include <folly/dynamic.h>
#endif

namespace facebook::react {

// How far native has moved the strip of pages, so measure() finds a page where it shows.
class ImagePreviewViewerViewState final {
 public:
  ImagePreviewViewerViewState() = default;

  explicit ImagePreviewViewerViewState(Float stripOffset_)
      : stripOffset(stripOffset_) {}

#ifdef RN_SERIALIZABLE_STATE
  ImagePreviewViewerViewState(
      const ImagePreviewViewerViewState & /*previousState*/,
      folly::dynamic data)
      : stripOffset(static_cast<Float>(data["stripOffset"].getDouble())) {}

  folly::dynamic getDynamic() const {
    return folly::dynamic::object("stripOffset", stripOffset);
  }
#endif

  Float stripOffset{0};
};

} // namespace facebook::react
