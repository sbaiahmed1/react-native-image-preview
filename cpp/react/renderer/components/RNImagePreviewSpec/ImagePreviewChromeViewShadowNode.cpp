#include "ImagePreviewChromeViewShadowNode.h"

namespace facebook::react {

const char ImagePreviewChromeViewComponentName[] = "ImagePreviewChromeView";

// The viewer counts the offset of the strip for all its children. The chrome does not move with the strip, so it takes the offset back.
Point ImagePreviewChromeViewShadowNode::getContentOriginOffset(
    bool /*includeTransform*/) const {
  return {.x = getStateData().stripOffset, .y = 0};
}

} // namespace facebook::react
