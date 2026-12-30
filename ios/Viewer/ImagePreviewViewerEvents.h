#import <UIKit/UIKit.h>

#include <imagepreview/ViewerCore.h>
#include <react/renderer/components/RNImagePreviewSpec/EventEmitters.h>

namespace imagepreview {

using ViewerEmitter = facebook::react::ImagePreviewViewerViewEventEmitter;

// JS only gets the newest of several frames, and a worklet gets each of them.
void sendFrame(const ViewerEmitter &emitter, const ShellFrame &frame);

// Whether the event of two frames says the same. A layout of React changes a frame, and often nothing of this.
bool isSameFrameEvent(const ShellFrame &a, const ShellFrame &b);

// revision is the one of the list that the index of the event counts in.
void sendEvent(const ViewerEmitter &emitter, const Event &event, int32_t revision);

void sendPosition(const ViewerEmitter &emitter, const Position &position);

void sendInsets(const ViewerEmitter &emitter, UIEdgeInsets insets);

} // namespace imagepreview
