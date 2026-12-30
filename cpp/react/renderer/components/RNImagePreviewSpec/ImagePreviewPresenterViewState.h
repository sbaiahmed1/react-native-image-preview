#pragma once

#include <react/renderer/graphics/Float.h>
#include <react/renderer/graphics/Size.h>

#ifdef RN_SERIALIZABLE_STATE
#include <folly/dynamic.h>
#endif

namespace facebook::react {

// The size of the screen the content of the presenter is shown on, 0 until native has sent it.
class ImagePreviewPresenterViewState final {
 public:
  ImagePreviewPresenterViewState() = default;

  explicit ImagePreviewPresenterViewState(Size size_) : size(size_) {}

#ifdef RN_SERIALIZABLE_STATE
  ImagePreviewPresenterViewState(
      const ImagePreviewPresenterViewState &previousState,
      folly::dynamic data)
      : size(previousState.size) {
    if (auto width = data.get_ptr("width")) {
      size.width = static_cast<Float>(width->getDouble());
    }
    if (auto height = data.get_ptr("height")) {
      size.height = static_cast<Float>(height->getDouble());
    }
  }

  folly::dynamic getDynamic() const {
    return folly::dynamic::object("width", size.width)("height", size.height);
  }
#endif

  Size size{};
};

} // namespace facebook::react
