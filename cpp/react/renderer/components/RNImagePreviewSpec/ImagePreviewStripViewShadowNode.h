#pragma once

#include "ImagePreviewStripViewState.h"

#include <react/renderer/components/RNImagePreviewSpec/EventEmitters.h>
#include <react/renderer/components/RNImagePreviewSpec/Props.h>
#include <react/renderer/components/view/ConcreteViewShadowNode.h>

namespace facebook::react {

extern const char ImagePreviewStripViewComponentName[];

class ImagePreviewStripViewShadowNode final
    : public ConcreteViewShadowNode<
          ImagePreviewStripViewComponentName,
          ImagePreviewStripViewProps,
          ImagePreviewStripViewEventEmitter,
          ImagePreviewStripViewState> {
 public:
  using ConcreteViewShadowNode::ConcreteViewShadowNode;

  Point getContentOriginOffset(bool includeTransform) const override;
};

} // namespace facebook::react
