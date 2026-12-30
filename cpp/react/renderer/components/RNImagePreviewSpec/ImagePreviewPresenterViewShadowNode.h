#pragma once

#include "ImagePreviewPresenterViewState.h"

#include <react/renderer/components/RNImagePreviewSpec/EventEmitters.h>
#include <react/renderer/components/RNImagePreviewSpec/Props.h>
#include <react/renderer/components/view/ConcreteViewShadowNode.h>

namespace facebook::react {

extern const char ImagePreviewPresenterViewComponentName[];

class ImagePreviewPresenterViewShadowNode final
    : public ConcreteViewShadowNode<
          ImagePreviewPresenterViewComponentName,
          ImagePreviewPresenterViewProps,
          ImagePreviewPresenterViewEventEmitter,
          ImagePreviewPresenterViewState> {
 public:
  using ConcreteViewShadowNode::ConcreteViewShadowNode;

  static ShadowNodeTraits BaseTraits() {
    auto traits = ConcreteViewShadowNode::BaseTraits();
    // The content measures itself on the presenter, not in the app's root view.
    traits.set(ShadowNodeTraits::Trait::RootNodeKind);
    // The view presents something elsewhere, so it stays when it is off the screen itself.
    traits.set(ShadowNodeTraits::Trait::Unstable_uncullableView);
    return traits;
  }
};

} // namespace facebook::react
