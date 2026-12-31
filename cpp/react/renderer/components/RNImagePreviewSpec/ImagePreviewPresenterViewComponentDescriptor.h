#pragma once

#include "ImagePreviewPresenterViewShadowNode.h"

#include <react/renderer/core/ConcreteComponentDescriptor.h>

namespace facebook::react {

class ImagePreviewPresenterViewComponentDescriptor final
    : public ConcreteComponentDescriptor<ImagePreviewPresenterViewShadowNode> {
 public:
  using ConcreteComponentDescriptor::ConcreteComponentDescriptor;

 protected:
  void adopt(ShadowNode &shadowNode) const override {
    const auto &presenter =
        static_cast<const ImagePreviewPresenterViewShadowNode &>(shadowNode);
    const auto &size = presenter.getStateData().size;

    // Native can only send the size after the first commit. Until then the style decides.
    if (size.width > 0 && size.height > 0) {
      presenter.setSize(size);
    }
    presenter.setPositionType(YGPositionTypeAbsolute);

    ConcreteComponentDescriptor::adopt(shadowNode);
  }
};

} // namespace facebook::react
