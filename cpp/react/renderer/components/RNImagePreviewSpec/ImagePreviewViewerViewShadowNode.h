#pragma once

#include "ImagePreviewViewerViewState.h"

#include <react/renderer/components/RNImagePreviewSpec/EventEmitters.h>
#include <react/renderer/components/RNImagePreviewSpec/Props.h>
#include <react/renderer/components/view/ConcreteViewShadowNode.h>

namespace facebook::react {

extern const char ImagePreviewViewerViewComponentName[];

class ImagePreviewViewerViewShadowNode final
    : public ConcreteViewShadowNode<
          ImagePreviewViewerViewComponentName,
          ImagePreviewViewerViewProps,
          ImagePreviewViewerViewEventEmitter,
          ImagePreviewViewerViewState> {
 public:
  using ConcreteViewShadowNode::ConcreteViewShadowNode;

  Point getContentOriginOffset(bool includeTransform) const override;
};

} // namespace facebook::react
