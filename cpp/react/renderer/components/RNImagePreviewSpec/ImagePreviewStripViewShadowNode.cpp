#include "ImagePreviewStripViewShadowNode.h"

namespace facebook::react {

const char ImagePreviewStripViewComponentName[] = "ImagePreviewStripView";

Point ImagePreviewStripViewShadowNode::getContentOriginOffset(
    bool /*includeTransform*/) const {
  return {.x = -getStateData().stripOffset, .y = 0};
}

} // namespace facebook::react
