#pragma once

#include <react/renderer/graphics/Float.h>

#ifdef RN_SERIALIZABLE_STATE
#include <folly/dynamic.h>
#endif

namespace facebook::react {

// The room the keyboard takes, and the offset of the strip, which moves the pages but not the chrome.
class ImagePreviewChromeViewState final {
 public:
  ImagePreviewChromeViewState() = default;

  ImagePreviewChromeViewState(Float bottomPadding_, Float stripOffset_)
      : bottomPadding(bottomPadding_), stripOffset(stripOffset_) {}

#ifdef RN_SERIALIZABLE_STATE
  ImagePreviewChromeViewState(
      const ImagePreviewChromeViewState & /*previousState*/,
      folly::dynamic data)
      : bottomPadding(static_cast<Float>(data["bottomPadding"].getDouble())),
        stripOffset(static_cast<Float>(data["stripOffset"].getDouble())) {}

  folly::dynamic getDynamic() const {
    return folly::dynamic::object("bottomPadding", bottomPadding)(
        "stripOffset", stripOffset);
  }
#endif

  Float bottomPadding{0};
  Float stripOffset{0};
};

} // namespace facebook::react
