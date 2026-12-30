#pragma once

// On Android this file takes the place of the generated one, so it names every component.
#include <react/renderer/componentregistry/ComponentDescriptorProviderRegistry.h>
#include <react/renderer/components/RNImagePreviewSpec/ImagePreviewChromeViewComponentDescriptor.h>
#include <react/renderer/components/RNImagePreviewSpec/ImagePreviewPresenterViewComponentDescriptor.h>
#include <react/renderer/components/RNImagePreviewSpec/ImagePreviewStripViewComponentDescriptor.h>
#include <react/renderer/components/RNImagePreviewSpec/ShadowNodes.h>
#include <react/renderer/core/ConcreteComponentDescriptor.h>

namespace facebook::react {

using ImagePreviewViewerViewComponentDescriptor =
    ConcreteComponentDescriptor<ImagePreviewViewerViewShadowNode>;
using ImagePreviewPageViewComponentDescriptor =
    ConcreteComponentDescriptor<ImagePreviewPageViewShadowNode>;
using ImagePreviewTriggerViewComponentDescriptor =
    ConcreteComponentDescriptor<ImagePreviewTriggerViewShadowNode>;

void RNImagePreviewSpec_registerComponentDescriptorsFromCodegen(
    std::shared_ptr<const ComponentDescriptorProviderRegistry> registry);

} // namespace facebook::react
