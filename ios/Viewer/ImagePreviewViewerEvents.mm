#import "ImagePreviewViewerEvents.h"

namespace imagepreview {

static std::string nameOf(CloseReason reason)
{
  switch (reason) {
    case CloseReason::Swipe:
      return "swipe";
    case CloseReason::Pinch:
      return "pinch";
    case CloseReason::Back:
      return "back";
    case CloseReason::None:
    case CloseReason::Command:
      return "command";
  }
}

void sendFrame(const ViewerEmitter &emitter, const ShellFrame &frame)
{
  const ViewerEmitter::OnFrame event{
      .position = frame.pagerPosition,
      .index = frame.currentIndex,
      .scale = frame.scale,
      .translateX = frame.translateX,
      .translateY = frame.translateY,
      .dismissProgress = frame.dismissProgress,
      .chromeVisibility = frame.chromeOpacity,
      .transitionProgress = frame.transitionProgress,
  };
  // The generated onFrame would queue every frame for JS.
  emitter.dispatchUniqueEvent("frame", [event](facebook::jsi::Runtime &runtime) {
    auto payload = facebook::jsi::Object(runtime);
    payload.setProperty(runtime, "position", event.position);
    payload.setProperty(runtime, "index", event.index);
    payload.setProperty(runtime, "scale", event.scale);
    payload.setProperty(runtime, "translateX", event.translateX);
    payload.setProperty(runtime, "translateY", event.translateY);
    payload.setProperty(runtime, "dismissProgress", event.dismissProgress);
    payload.setProperty(runtime, "chromeVisibility", event.chromeVisibility);
    payload.setProperty(runtime, "transitionProgress", event.transitionProgress);
    return payload;
  });
}

bool isSameFrameEvent(const ShellFrame &a, const ShellFrame &b)
{
  return a.pagerPosition == b.pagerPosition && a.currentIndex == b.currentIndex && a.scale == b.scale &&
      a.translateX == b.translateX && a.translateY == b.translateY && a.dismissProgress == b.dismissProgress &&
      a.chromeOpacity == b.chromeOpacity && a.transitionProgress == b.transitionProgress;
}

void sendEvent(const ViewerEmitter &emitter, const Event &event, int32_t revision)
{
  switch (event.type) {
    case EventType::IndexChanged:
      emitter.onIndexChange({.index = event.index, .revision = revision});
      break;
    case EventType::ZoomSettled:
      emitter.onZoomSettled({.index = event.index, .revision = revision, .scale = event.value});
      break;
    case EventType::CloseRequested:
      emitter.onCloseRequest({.index = event.index, .revision = revision, .reason = nameOf(event.reason)});
      break;
    case EventType::Opened:
      emitter.onOpened({});
      break;
    case EventType::Closed:
      emitter.onClosed({.index = event.index, .revision = revision});
      break;
    case EventType::SingleTap:
      emitter.onTap({.onContent = event.value != 0});
      break;
    case EventType::LongPress:
      emitter.onLongPress({.index = event.index, .revision = revision, .x = event.x, .y = event.y});
      break;
    case EventType::ZoomLimit:
    case EventType::CloseThreshold:
      break;
  }
}

void sendPosition(const ViewerEmitter &emitter, const Position &position)
{
  emitter.onPosition({
      .index = position.index,
      .revision = position.revision,
      .settled = position.settled != 0,
      .firstShown = position.firstShown,
      .lastShown = position.lastShown,
  });
}

void sendInsets(const ViewerEmitter &emitter, UIEdgeInsets insets)
{
  emitter.onInsetsChange(
      {.top = insets.top, .left = insets.left, .bottom = insets.bottom, .right = insets.right});
}

} // namespace imagepreview
