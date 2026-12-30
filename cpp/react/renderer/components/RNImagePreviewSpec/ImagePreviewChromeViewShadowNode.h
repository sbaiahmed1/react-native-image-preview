#pragma once

#include "ImagePreviewChromeViewState.h"

#include <react/renderer/components/RNImagePreviewSpec/EventEmitters.h>
#include <react/renderer/components/RNImagePreviewSpec/Props.h>
#include <react/renderer/components/view/ConcreteViewShadowNode.h>

namespace facebook::react {

extern const char ImagePreviewChromeViewComponentName[];

class ImagePreviewChromeViewShadowNode final
    : public ConcreteViewShadowNode<
          ImagePreviewChromeViewComponentName,
          ImagePreviewChromeViewProps,
          ImagePreviewChromeViewEventEmitter,
          ImagePreviewChromeViewState> {
 public:
  using ConcreteViewShadowNode::ConcreteViewShadowNode;

  Point getContentOriginOffset(bool includeTransform) const override;
};

} // namespace facebook::react
