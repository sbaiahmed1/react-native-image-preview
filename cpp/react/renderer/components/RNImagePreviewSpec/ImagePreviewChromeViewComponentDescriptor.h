#pragma once

#include "ImagePreviewChromeViewShadowNode.h"

#include <react/renderer/core/ConcreteComponentDescriptor.h>

namespace facebook::react {

class ImagePreviewChromeViewComponentDescriptor final
    : public ConcreteComponentDescriptor<ImagePreviewChromeViewShadowNode> {
 public:
  using ConcreteComponentDescriptor::ConcreteComponentDescriptor;

 protected:
  void adopt(ShadowNode &shadowNode) const override {
    const auto &chrome =
        static_cast<const ImagePreviewChromeViewShadowNode &>(shadowNode);
    chrome.setPadding({.bottom = chrome.getStateData().bottomPadding});

    ConcreteComponentDescriptor::adopt(shadowNode);
  }
};

} // namespace facebook::react
