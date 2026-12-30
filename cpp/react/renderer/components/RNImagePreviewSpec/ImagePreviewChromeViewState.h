#pragma once

#include <react/renderer/graphics/Float.h>

#ifdef RN_SERIALIZABLE_STATE
#include <folly/dynamic.h>
#endif

namespace facebook::react {

// The room the keyboard takes, in points.
class ImagePreviewChromeViewState final {
 public:
  ImagePreviewChromeViewState() = default;

  explicit ImagePreviewChromeViewState(Float bottomPadding_)
      : bottomPadding(bottomPadding_) {}

#ifdef RN_SERIALIZABLE_STATE
  ImagePreviewChromeViewState(
      const ImagePreviewChromeViewState & /*previousState*/,
      folly::dynamic data)
      : bottomPadding(static_cast<Float>(data["bottomPadding"].getDouble())) {}

  folly::dynamic getDynamic() const {
    return folly::dynamic::object("bottomPadding", bottomPadding);
  }
#endif

  Float bottomPadding{0};
};

} // namespace facebook::react
