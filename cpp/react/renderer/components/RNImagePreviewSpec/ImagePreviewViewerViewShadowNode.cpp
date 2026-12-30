#include "ImagePreviewViewerViewShadowNode.h"

#include <react/renderer/graphics/Transform.h>

namespace facebook::react {

const char ImagePreviewViewerViewComponentName[] = "ImagePreviewViewerView";

Point ImagePreviewViewerViewShadowNode::getContentOriginOffset(
    bool includeTransform) const {
  const auto transform =
      includeTransform ? getTransform() : Transform::Identity();
  // w is 0 because a translation of the viewer itself is counted already.
  const auto offset = transform *
      Vector{.x = -getStateData().stripOffset, .y = 0, .z = 0, .w = 0};
  return {.x = offset.x, .y = offset.y};
}

} // namespace facebook::react
